import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("../public/voice/microphone-worklet.js", import.meta.url), "utf8");
const blockSize = 2048;

function captureMicrophone() {
  const blocks: Float32Array[] = [];
  let Processor: (new () => { process(inputs: Float32Array[][]): boolean }) | undefined;

  runInNewContext(source, {
    AudioWorkletProcessor: class {
      port = { postMessage: (samples: Float32Array) => blocks.push(samples) };
    },
    registerProcessor: (_name: string, implementation: typeof Processor) => {
      Processor = implementation;
    },
  });

  assert.ok(Processor);
  const processor = new Processor();
  return (samples: Float32Array) => {
    processor.process([[samples]]);
    const block = blocks.shift();
    assert.ok(block);
    return block;
  };
}

test("brings up quiet speech quickly even after a pause", () => {
  const capture = captureMicrophone();
  const quiet = new Float32Array(blockSize).fill(0.006);
  assert.ok(capture(quiet)[511] > quiet[511] * 3);
  const veryLow = new Float32Array(blockSize).fill(0.0005);
  assert.equal(capture(veryLow)[0], veryLow[0]);
  assert.ok(capture(quiet)[511] > quiet[511] * 3);
});

test("limits boost when a louder sound follows quiet audio", () => {
  const capture = captureMicrophone();
  capture(new Float32Array(blockSize).fill(0.006));
  const transient = new Float32Array(blockSize).fill(0.006);
  transient[0] = 0.8;

  assert.ok(capture(transient)[0] <= 0.921);
});
