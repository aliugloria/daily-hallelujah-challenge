import assert from "node:assert/strict";
import { test } from "node:test";
import {
  allTimeTotal, bestStreak, countOn, currentStreak, graceDay, localDayKey, millisecondsUntilMidnight, readHistory, restoreCompletedDay, updateDay, updateToday,
} from "../lib/progress";

test("rolls the active count over at local midnight and preserves yesterday", () => {
  const before = new Date(2026, 11, 31, 23, 59, 59, 900);
  const after = new Date(before.getTime() + millisecondsUntilMidnight(before));
  assert.equal(millisecondsUntilMidnight(before), 100);
  assert.equal(localDayKey(before), "2026-12-31");
  assert.equal(localDayKey(after), "2027-01-01");

  const { history } = updateToday({}, before, 17);
  assert.equal(countOn(history, localDayKey(after)), 0);
  const next = updateToday(history, after, 1);
  assert.equal(countOn(next.history, "2026-12-31"), 17);
  assert.equal(countOn(next.history, "2027-01-01"), 1);
  assert.equal(allTimeTotal(next.history), 18);
});

test("offers an incomplete yesterday from midnight up to, but not including, 6 a.m.", () => {
  const midnight = new Date(2027, 0, 1);
  const beforeCutoff = new Date(2027, 0, 1, 5, 59, 59, 999);
  const cutoff = new Date(2027, 0, 1, 6);
  const history = { "2026-12-31": { count: 38, celebrated: false } };

  assert.equal(graceDay(history, midnight), "2026-12-31");
  assert.equal(graceDay({}, midnight), "2026-12-31");
  assert.equal(graceDay(history, beforeCutoff), "2026-12-31");
  assert.equal(graceDay(history, cutoff), null);
  assert.equal(graceDay(updateDay(history, "2026-12-31", 62).history, midnight), null);
});

test("the chosen date can reach its goal after the cutoff and leave today available", () => {
  const start = new Date(2026, 11, 14, 5, 59);
  const finish = new Date(2026, 11, 14, 6, 3);
  const day = graceDay({}, start);
  assert.ok(day);
  const partial = updateDay({}, day, 40).history;
  assert.equal(graceDay(partial, finish), null);

  const completed = updateDay(partial, day, 60);
  assert.equal(completed.firstCompletion, true);
  assert.equal(countOn(completed.history, "2026-12-13"), 100);
  assert.equal(countOn(completed.history, "2026-12-14"), 0);
  const today = updateToday(completed.history, finish, 100);
  assert.equal(today.firstCompletion, true);
  assert.equal(currentStreak(today.history, "2026-12-14"), 2);
  assert.equal(allTimeTotal(today.history), 200);
});

test("caps additions and keeps the first-completion marker after undo and reset", () => {
  const now = new Date(2026, 10, 30);
  const full = updateToday({}, now, 103);
  assert.equal(full.added, 100);
  assert.equal(full.firstCompletion, true);
  assert.equal(updateToday(full.history, now, 1).added, 0);

  const undone = updateToday(full.history, now, -1);
  assert.equal(countOn(undone.history, "2026-11-30"), 99);
  const completedAgain = updateToday(undone.history, now, 1);
  assert.equal(completedAgain.reachedGoal, true);
  assert.equal(completedAgain.firstCompletion, false);

  const reset = updateToday(full.history, now, "reset");
  assert.equal(countOn(reset.history, "2026-11-30"), 0);
  const persistedReset = readHistory(JSON.stringify(reset.history));
  assert.equal(updateToday(persistedReset, now, 100).firstCompletion, false);
});

test("counts consecutive completed days while giving an unfinished today a grace period", () => {
  const history = readHistory(JSON.stringify({
    "2026-11-28": { count: 100 },
    "2026-11-29": { count: 100 },
    "2026-11-30": { count: 100 },
    "2026-12-01": { count: 12 },
  }));
  assert.equal(currentStreak({}, "2026-11-30"), 0);
  assert.equal(currentStreak(history, "2026-11-30"), 3);
  assert.equal(currentStreak(history, "2026-12-01"), 3);
  assert.equal(currentStreak(history, "2026-12-02"), 0);
  assert.equal(currentStreak(updateToday(history, new Date(2026, 11, 1), 88).history, "2026-12-01"), 4);
});

test("restoring a past day after one undo reconnects the streak", () => {
  const yesterday = new Date(2026, 11, 1);
  const today = new Date(2026, 11, 2);
  const completed = updateToday({}, yesterday, 100);
  const undone = updateToday(completed.history, yesterday, -1);
  const { history } = updateToday(undone.history, today, 100);
  const saved = readHistory(JSON.stringify(history));

  const restored = restoreCompletedDay(saved, "2026-12-01", "2026-12-02");
  assert.equal(currentStreak(restored, "2026-12-02"), 2);
  assert.equal(bestStreak(restored), 2);
  assert.equal(allTimeTotal(restored), 200);
  assert.equal(restored["2026-12-01"].celebrated, true);
  assert.equal(restoreCompletedDay(restored, "2026-12-01", "2026-12-02"), restored);
});

test("restore requires a past day with a saved completion and exactly one missing count", () => {
  const history = {
    "2026-11-28": { count: 99, celebrated: false },
    "2026-11-29": { count: 0, celebrated: true },
    "2026-11-30": { count: 98, celebrated: true },
    "2026-12-02": { count: 99, celebrated: true },
    "2026-12-03": { count: 99, celebrated: true },
  };
  for (const day of Object.keys(history)) {
    assert.equal(restoreCompletedDay(history, day, "2026-12-02"), history);
  }
});

test("loads valid records from malformed storage and clamps out-of-range counts", () => {
  assert.deepEqual(readHistory(null), {});
  assert.deepEqual(readHistory("{invalid json"), {});
  assert.deepEqual(readHistory("[]"), {});
  assert.deepEqual(readHistory(JSON.stringify({
    "2026-02-29": { count: 3 },
    "2026-11-28": { count: "100" },
    "2026-11-29": { count: -3 },
    "2026-11-30": { count: 500 },
  })), {
    "2026-11-29": { count: 0, celebrated: false },
    "2026-11-30": { count: 100, celebrated: true },
  });
});

test("finds the longest completed run across years, independent of the current streak", () => {
  const history = readHistory(JSON.stringify({
    "2027-01-04": { count: 100 },
    "2027-01-02": { count: 100 },
    "2026-12-31": { count: 100 },
    "2027-01-03": { count: 99, celebrated: true },
    "2027-01-01": { count: 100 },
  }));

  assert.equal(bestStreak({}), 0);
  assert.equal(bestStreak(history), 3);
  assert.equal(currentStreak(history, "2027-01-04"), 1);
});
