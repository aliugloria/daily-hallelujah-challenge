import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { createKeywordSpotter } from "@sherpaw/kws/node";
import { hallelujahKeywords, keywordSearchPaths } from "../lib/hallelujah-keywords";
import metadata from "../lib/keyword-model-metadata.json";

test("the packaged English model can decode microphone PCM without counting silence", async () => {
  const data = await readFile(new URL("../public/voice/zipformer-en.data", import.meta.url));
  const spotter = await createKeywordSpotter({
    model: { data, metadata },
    keywords: hallelujahKeywords,
    maxActivePaths: keywordSearchPaths,
    signal: AbortSignal.timeout(10_000),
  });
  try {
    assert.deepEqual(await spotter.processAudio(new Float32Array(48_000), 48_000), []);
    await spotter.reset();
    assert.deepEqual(await spotter.processAudio(new Float32Array(16_000), 16_000), []);
  } finally {
    spotter.dispose();
  }
});
