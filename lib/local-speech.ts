"use client";

import type { KeywordSpotter } from "@sherpaw/kws";

export type LocalSpeech = {
  stop(): void;
  abort(): void;
};

type SpeechCallbacks = {
  onListening(): void;
  onCount(count: number): void;
  onError(error: string): void;
  onEnd(): void;
};

export function canUseLocalSpeech() {
  return window.isSecureContext && typeof navigator.mediaDevices?.getUserMedia === "function" &&
    typeof AudioContext === "function" && typeof AudioWorkletNode === "function" &&
    typeof Worker === "function" && typeof WebAssembly === "object";
}

function microphoneError(error: unknown) {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError" || error.name === "SecurityError") return "not-allowed";
    if (error.name === "NotFoundError" || error.name === "NotReadableError") return "audio-capture";
  }
  return "local-failed";
}

export function startLocalSpeech(model: KeywordSpotter, callbacks: SpeechCallbacks): LocalSpeech {
  const controller = new AbortController();
  let stream: MediaStream | undefined;
  let context: AudioContext | undefined;
  let source: MediaStreamAudioSourceNode | undefined;
  let capture: AudioWorkletNode | undefined;
  let timer: ReturnType<typeof setTimeout>;
  let audioTimer: ReturnType<typeof setTimeout>;
  let receivedAudio = false;
  const queuedAudio: Float32Array[] = [];
  let queuedSamples = 0;
  let processing = false;
  let flushing = false;
  let stopping = false;

  function abort() {
    if (controller.signal.aborted) return;
    controller.abort();
    clearTimeout(timer);
    clearTimeout(audioTimer);
    capture?.disconnect();
    capture?.port.close();
    source?.disconnect();
    stream?.getTracks().forEach((track) => track.stop());
    if (context) void context.close().catch(() => {});
    queuedAudio.length = 0;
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
    if (!capture) {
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

  function queueSamples(samples: Float32Array, rate: number) {
    queuedAudio.push(samples);
    queuedSamples += samples.length;
    if (queuedSamples > rate * 2) {
      fail("local-lagging");
      return;
    }
    void drainAudio(rate);
  }

  async function drainAudio(rate: number) {
    if (processing || controller.signal.aborted) return;
    processing = true;
    try {
      while (queuedSamples && !controller.signal.aborted) {
        const samples = new Float32Array(queuedSamples);
        let offset = 0;
        for (const chunk of queuedAudio) {
          samples.set(chunk, offset);
          offset += chunk.length;
        }
        queuedAudio.length = 0;
        queuedSamples = 0;

        const detections = await model.processAudio(samples, rate);
        if (!controller.signal.aborted && detections.length) callbacks.onCount(detections.length);
      }
      if (flushing) end();
    } catch {
      fail("local-failed");
    } finally {
      processing = false;
    }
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
        if (!receivedAudio && !stopping) {
          receivedAudio = true;
          clearTimeout(audioTimer);
          markReady();
        }
        queueSamples(data, rate);
      } else if (data === "flushed") {
        flushing = true;
        // Let the streaming model finish decoding the final syllable.
        queueSamples(new Float32Array(Math.ceil(rate * 0.5)), rate);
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
      // Resume during the start gesture, before the permission prompt.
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

      await model.reset();
      if (controller.signal.aborted) return;
      await startCapture(context, microphone, resumed);
    } catch (error) {
      fail(microphoneError(error));
    }
  }

  void connect();
  return { stop, abort };
}
