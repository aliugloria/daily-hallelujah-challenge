"use client";

import type { KaldiRecognizer, Model } from "vosk-browser/dist/model";

const modelPath = "/voice/vosk-model-small-en-us-0.15.tar.gz";

export type LocalSpeech = {
  stop(): void;
  abort(): void;
};

type SpeechCallbacks = {
  onListening(): void;
  onTranscript(transcript: string, isFinal: boolean): void;
  onError(error: string): void;
  onEnd(): void;
};

export function canUseLocalSpeech() {
  return window.isSecureContext && typeof navigator.mediaDevices?.getUserMedia === "function" &&
    typeof AudioContext === "function" && typeof AudioWorkletNode === "function" &&
    typeof Worker === "function" && typeof WebAssembly === "object";
}

function waitForModel(model: Model, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    model.on("load", (message) => {
      if (message.event === "load" && message.result) resolve();
      else reject(new Error("Voice model could not be loaded"));
    });
    model.on("error", () => reject(new Error("Voice model could not be loaded")));
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
}

function microphoneError(error: unknown) {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError" || error.name === "SecurityError") return "not-allowed";
    if (error.name === "NotFoundError" || error.name === "NotReadableError") return "audio-capture";
  }
  return "local-failed";
}

export function startLocalSpeech(callbacks: SpeechCallbacks): LocalSpeech {
  const controller = new AbortController();
  let stream: MediaStream | undefined;
  let context: AudioContext | undefined;
  let source: MediaStreamAudioSourceNode | undefined;
  let capture: AudioWorkletNode | undefined;
  let model: Model | undefined;
  let recognizer: KaldiRecognizer | undefined;
  let timer: ReturnType<typeof setTimeout>;
  let pendingChunks = 0;
  let flushing = false;
  let stopping = false;

  function abort() {
    if (controller.signal.aborted) return;
    controller.abort();
    clearTimeout(timer);
    capture?.disconnect();
    capture?.port.close();
    source?.disconnect();
    stream?.getTracks().forEach((track) => track.stop());
    if (context) void context.close().catch(() => {});
    model?.terminate();
  }

  function end() {
    if (controller.signal.aborted) return;
    abort();
    callbacks.onEnd();
  }

  function fail(error: string) {
    if (controller.signal.aborted) return;
    abort();
    callbacks.onError(error);
  }

  function stop() {
    if (stopping || controller.signal.aborted) return;
    stopping = true;
    stream?.getTracks().forEach((track) => track.stop());
    clearTimeout(timer);
    if (!capture || !recognizer) {
      end();
      return;
    }

    source?.disconnect();
    capture.port.postMessage("flush");
    timer = setTimeout(end, 4_000);
  }

  async function connect() {
    timer = setTimeout(() => fail("local-failed"), 60_000);
    try {
      context = new AudioContext();
      // Resume during the start gesture, before model loading or a permission prompt.
      const resumed = context.resume();
      void resumed.catch(() => {});
      const microphone = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      if (controller.signal.aborted) {
        microphone.getTracks().forEach((track) => track.stop());
        return;
      }
      stream = microphone;
      stream.getAudioTracks().forEach((track) => track.addEventListener("ended", end, { once: true }));

      const { Model } = await import("vosk-browser");
      if (controller.signal.aborted) return;
      model = new Model(modelPath, -1);
      await Promise.all([
        waitForModel(model, controller.signal),
        context.audioWorklet.addModule("/voice/microphone-worklet.js"),
      ]);
      if (controller.signal.aborted) return;
      // An embedded browser may require another gesture to unblock audio.
      clearTimeout(timer);
      timer = setTimeout(() => fail("audio-suspended"), 3_000);
      await resumed;
      if (controller.signal.aborted) return;
      model.on("error", () => fail("local-failed"));

      const rate = context.sampleRate;
      recognizer = new model.KaldiRecognizer(rate);
      recognizer.on("partialresult", (message) => {
        pendingChunks--;
        if (!stopping && message.event === "partialresult") {
          callbacks.onTranscript(message.result.partial, false);
        }
      });
      recognizer.on("result", (message) => {
        const flushed = flushing && pendingChunks === 0;
        if (!flushed) pendingChunks--;
        if (message.event === "result") callbacks.onTranscript(message.result.text, true);
        if (flushed) end();
      });
      recognizer.on("error", () => fail("local-failed"));

      capture = new AudioWorkletNode(context, "microphone-capture", {
        channelCount: 1,
        channelCountMode: "explicit",
      });
      const engine = recognizer;
      let receivedAudio = false;
      capture.port.onmessage = ({ data }) => {
        if (data instanceof Float32Array) {
          pendingChunks++;
          engine.acceptWaveformFloat(data, rate);
          if (!receivedAudio && !stopping) {
            receivedAudio = true;
            clearTimeout(timer);
            callbacks.onListening();
          }
        } else if (data === "flushed") {
          flushing = true;
          engine.retrieveFinalResult();
        }
      };
      capture.onprocessorerror = () => fail("local-failed");
      source = context.createMediaStreamSource(stream);
      source.connect(capture);
      capture.connect(context.destination);
      clearTimeout(timer);
      timer = setTimeout(() => fail("audio-capture"), 3_000);
    } catch (error) {
      fail(microphoneError(error));
    }
  }

  void connect();
  return { stop, abort };
}
