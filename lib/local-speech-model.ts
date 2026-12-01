"use client";

import type { KeywordSpotter } from "@sherpaw/kws";
import { hallelujahKeywords, keywordSearchPaths } from "./hallelujah-keywords";
import metadata from "./keyword-model-metadata.json";

let model: KeywordSpotter | undefined;
let preparation: { controller: AbortController; result: Promise<KeywordSpotter> } | undefined;

export function preparedLocalSpeechModel() {
  return model;
}

export function discardLocalSpeechModel() {
  preparation?.controller.abort();
  preparation = undefined;
  model?.dispose();
  model = undefined;
}

export function prepareLocalSpeechModel(): Promise<KeywordSpotter> {
  if (model) return Promise.resolve(model);
  if (preparation) return preparation.result;

  const controller = new AbortController();
  const { signal } = controller;
  const timer = setTimeout(() => controller.abort(new DOMException("Voice model setup timed out", "TimeoutError")), 60_000);
  const result = (async () => {
    const [{ createKeywordSpotter }, response] = await Promise.all([
      import("@sherpaw/kws"),
      fetch("/voice/zipformer-en.data", { signal }),
    ]);
    if (!response.ok) throw new Error("Could not download the voice model");
    const data = await response.arrayBuffer();
    const spotter = await createKeywordSpotter({
      model: { data, metadata },
      keywords: hallelujahKeywords,
      maxActivePaths: keywordSearchPaths,
      signal,
    });
    if (signal.aborted) {
      spotter.dispose();
      signal.throwIfAborted();
    }
    model = spotter;
    return spotter;
  })().catch((error) => {
    controller.abort();
    throw error;
  }).finally(() => {
    clearTimeout(timer);
    if (preparation?.controller === controller) preparation = undefined;
  });
  preparation = { controller, result };
  return result;
}
