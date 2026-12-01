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
