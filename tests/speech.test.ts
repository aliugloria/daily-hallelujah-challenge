import assert from "node:assert/strict";
import { test } from "node:test";
import { countHallelujahs, createSpeechCounter } from "../lib/speech";

const segment = (transcript: string, isFinal = false) => ({ 0: { transcript }, isFinal });

test("matches the allowed spellings as whole words, case-insensitively", () => {
  assert.equal(countHallelujahs("Oh, HALLELUJAH! (halleluyah), alleluia."), 3);
  assert.equal(countHallelujahs("hallelujahs prehallelujah hallelujah2 héalleluia alleluia_live"), 0);
  assert.equal(countHallelujahs("hallelujah—hallelujah"), 2);
  assert.equal(countHallelujahs(""), 0);
});

test("counts split spellings and back-to-back words in a single transcript", () => {
  assert.equal(countHallelujahs("Halle lujah, aleluya, HALLELUJAHHH, hallelujahhallelujah"), 5);
  assert.equal(countHallelujahs("hallelujah".repeat(100)), 100);
  assert.equal(countHallelujahs("prehallelujahhallelujah hallelujahalleluia2"), 0);
});

test("uses the strongest alternative once while moving interim counts into the final total", () => {
  const count = createSpeechCounter();
  const alternative = (isFinal: boolean) => ({
    0: { transcript: "hello Leah" },
    1: { transcript: "hallelujah alleluia" },
    2: { transcript: "hallelujah" },
    length: 3,
    isFinal,
  });
  assert.deepEqual(count({ resultIndex: 0, results: [alternative(false)] }), { added: 0, pending: 2 });
  assert.deepEqual(count({ resultIndex: 0, results: [alternative(true)] }), { added: 2, pending: 0 });
  assert.deepEqual(count({ resultIndex: 0, results: [alternative(true)] }), { added: 0, pending: 0 });
});

test("deduplicates growing Android results and preserves separate identical results", () => {
  const count = createSpeechCounter({ cumulative: true });
  const first = segment("hallelujah", true);
  const second = segment("hallelujah hallelujah", true);
  assert.deepEqual(count({ resultIndex: 0, results: [first] }), { added: 1, pending: 0 });
  assert.deepEqual(count({ resultIndex: 1, results: [first, { ...second, isFinal: false }] }), { added: 0, pending: 1 });
  assert.deepEqual(count({ resultIndex: 1, results: [first, second] }), { added: 1, pending: 0 });
  assert.deepEqual(count({ resultIndex: 2, results: [first, second, second] }), { added: 2, pending: 0 });
});

test("commits a revised interim transcript once, even if the final event is repeated", () => {
  const count = createSpeechCounter();
  assert.deepEqual(count({ resultIndex: 0, results: [segment("hallelujah hallelujah")] }), {
    added: 0,
    pending: 2,
  });
  assert.deepEqual(count({ resultIndex: 0, results: [segment("hello hallelujah")] }), {
    added: 0,
    pending: 1,
  });
  const results = [segment("hello hallelujah", true)];
  assert.deepEqual(count({ resultIndex: 0, results }), { added: 1, pending: 0 });
  assert.equal(count({ resultIndex: 0, results }).added, 0);
});

test("handles a removed interim segment and counts repeated words in new final segments", () => {
  const count = createSpeechCounter();
  const first = segment("hallelujah", true);
  assert.deepEqual(count({ resultIndex: 0, results: [first, segment("alleluia"), segment("hallelujah")] }), {
    added: 1,
    pending: 2,
  });
  assert.deepEqual(count({ resultIndex: 1, results: [first] }), { added: 0, pending: 0 });
  assert.equal(count({ resultIndex: 1, results: [first, segment("hallelujah hallelujah", true)] }).added, 2);
  assert.equal(createSpeechCounter()({ resultIndex: 0, results: [first] }).added, 1);
});

test("does not commit interim words revised to unrelated speech", () => {
  const count = createSpeechCounter();
  assert.equal(count({ resultIndex: 0, results: [segment("alleluia")] }).pending, 1);
  assert.deepEqual(count({
    resultIndex: 0,
    results: [segment("hello Leah", true)],
  }), { added: 0, pending: 0 });
});
