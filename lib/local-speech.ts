"use client";

import type { KaldiRecognizer, Model } from "vosk-browser/dist/model";

const modelPath = "/voice/vosk-model-small-en-us-0.15.tar.gz";
const startupBufferSeconds = 8;

export type LocalSpeech = {
  stop(): void;
  abort(): void;
};

type SpeechCallbacks = {
  onPreparing(): void;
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
  let audioTimer: ReturnType<typeof setTimeout>;
  const startupAudio: Float32Array[] = [];
  let bufferedSamples = 0;
  let receivedAudio = false;
  let pendingChunks = 0;
  let flushing = false;
  let stopping = false;

  function abort() {
    if (controller.signal.aborted) return;
    controller.abort();
    clearTimeout(timer);
    clearTimeout(audioTimer);
    startupAudio.length = 0;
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

  function markReady() {
    clearTimeout(timer);
    callbacks.onListening();
  }

  function sendToRecognizer(engine: KaldiRecognizer, samples: Float32Array, rate: number) {
    pendingChunks++;
    engine.acceptWaveformFloat(samples, rate);
  }

  async function loadRecognizer(rate: number) {
    const { Model } = await import("vosk-browser");
    if (controller.signal.aborted) return;
    model = new Model(modelPath, -1);
    await waitForModel(model, controller.signal);
    if (controller.signal.aborted) return;

    model.on("error", () => fail("local-failed"));
    const engine = new model.KaldiRecognizer(rate);
    engine.on("partialresult", (message) => {
      pendingChunks--;
      if (!stopping && message.event === "partialresult") {
        callbacks.onTranscript(message.result.partial, false);
      }
    });
    engine.on("result", (message) => {
      const flushed = flushing && pendingChunks === 0;
      if (!flushed) pendingChunks--;
      if (message.event === "result") callbacks.onTranscript(message.result.text, true);
      if (flushed) end();
    });
    engine.on("error", () => fail("local-failed"));

    recognizer = engine;
    for (const samples of startupAudio) sendToRecognizer(engine, samples, rate);
    startupAudio.length = 0;
    bufferedSamples = 0;
    if (receivedAudio) markReady();
  }

  async function startCapture(audioContext: AudioContext, microphone: MediaStream, resumed: Promise<void>) {
    await audioContext.audioWorklet.addModule("/voice/microphone-worklet.js");
    if (controller.signal.aborted) return;
    audioTimer = setTimeout(() => fail("audio-suspended"), 3_000);
    await resumed;
    if (controller.signal.aborted) return;
    clearTimeout(audioTimer);

    const rate = audioContext.sampleRate;
    capture = new AudioWorkletNode(audioContext, "microphone-capture", {
      channelCount: 1,
      channelCountMode: "explicit",
    });
    capture.port.onmessage = ({ data }) => {
      if (data instanceof Float32Array) {
        if (recognizer) {
          sendToRecognizer(recognizer, data, rate);
        } else {
          // Keep recent audio through cold starts without buffering indefinitely.
          startupAudio.push(data);
          bufferedSamples += data.length;
          while (bufferedSamples > rate * startupBufferSeconds) {
            bufferedSamples -= startupAudio.shift()!.length;
          }
        }
        if (!receivedAudio && !stopping) {
          receivedAudio = true;
          clearTimeout(audioTimer);
          if (recognizer) markReady();
          else callbacks.onPreparing();
        }
      } else if (data === "flushed" && recognizer) {
        flushing = true;
        recognizer.retrieveFinalResult();
      }
    };
    capture.onprocessorerror = () => fail("local-failed");
    source = audioContext.createMediaStreamSource(microphone);
    source.connect(capture);
    capture.connect(audioContext.destination);
    audioTimer = setTimeout(() => fail("audio-capture"), 3_000);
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

      await Promise.all([
        startCapture(context, microphone, resumed),
        loadRecognizer(context.sampleRate),
      ]);
    } catch (error) {
      fail(microphoneError(error));
    }
  }

  void connect();
  return { stop, abort };
}
