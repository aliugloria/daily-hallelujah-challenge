"use client";

import type { Model } from "vosk-browser/dist/model";
import type { ModelMessage } from "vosk-browser/dist/interfaces";

const modelPath = "/voice/vosk-model-small-en-us-0.15.tar.gz";
let model: Model | undefined;
let preparation: { controller: AbortController; result: Promise<Model> } | undefined;

export function preparedLocalSpeechModel() {
  return model?.ready ? model : undefined;
}

export function discardLocalSpeechModel() {
  preparation?.controller.abort();
  preparation = undefined;
  model?.terminate();
  model = undefined;
}

export function prepareLocalSpeechModel(): Promise<Model> {
  const ready = preparedLocalSpeechModel();
  if (ready) return Promise.resolve(ready);
  if (preparation) return preparation.result;

  const controller = new AbortController();
  const { signal } = controller;
  const timer = setTimeout(() => controller.abort(new DOMException("Voice model setup timed out", "TimeoutError")), 60_000);
  const result = (async () => {
    const { Model } = await import("vosk-browser");
    signal.throwIfAborted();
    const loadingModel = new Model(modelPath, -1);
    // Vosk 0.0.8's terminate message assumes its model has already finished loading.
    const worker = (loadingModel as unknown as { worker?: Worker }).worker;
    try {
      await new Promise<void>((resolve, reject) => {
        const fail = () => reject(new Error("Voice model could not be loaded"));
        loadingModel.addEventListener("load", (event) => {
          const message = (event as CustomEvent<ModelMessage>).detail;
          if (message.event === "load" && message.result) resolve();
          else fail();
        }, { once: true, signal });
        loadingModel.addEventListener("error", fail, { once: true, signal });
        worker?.addEventListener("error", fail, { once: true, signal });
        signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      });
      signal.throwIfAborted();
      model = loadingModel;
      return loadingModel;
    } catch (error) {
      if (worker) worker.terminate();
      else loadingModel.terminate();
      throw error;
    }
  })().finally(() => {
    clearTimeout(timer);
    controller.abort();
    if (preparation?.controller === controller) preparation = undefined;
  });
  preparation = { controller, result };
  return result;
}
