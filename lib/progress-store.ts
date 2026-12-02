"use client";

import { useSyncExternalStore } from "react";
import {
  type History, STORAGE_KEY, localDayKey, millisecondsUntilMidnight, readHistory, restoreCompletedDay, updateToday,
} from "./progress";

type Snapshot = { today: string; history: History };
let snapshot: Snapshot | null = null;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout>;
let storageFailed = false;

function loadHistory() {
  try {
    return readHistory(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return {};
  }
}

function publish(next: Snapshot) {
  snapshot = next;
  listeners.forEach((listener) => listener());
}

function refreshClock() {
  const now = new Date();
  const today = localDayKey(now);
  if (!snapshot) publish({ today, history: loadHistory() });
  else if (today !== snapshot.today) publish({ ...snapshot, today });

  clearTimeout(timer);
  // Recheck periodically for changes to the system clock or timezone.
  timer = setTimeout(refreshClock, Math.min(millisecondsUntilMidnight(now), 60_000));
}

function syncStorage(event: StorageEvent) {
  if (!storageFailed && (event.key === STORAGE_KEY || event.key === null)) {
    publish({ today: localDayKey(new Date()), history: loadHistory() });
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    refreshClock();
    window.addEventListener("focus", refreshClock);
    window.addEventListener("pageshow", refreshClock);
    document.addEventListener("visibilitychange", refreshClock);
    window.addEventListener("storage", syncStorage);
  }

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      clearTimeout(timer);
      window.removeEventListener("focus", refreshClock);
      window.removeEventListener("pageshow", refreshClock);
      document.removeEventListener("visibilitychange", refreshClock);
      window.removeEventListener("storage", syncStorage);
    }
  };
}

export function useProgress() {
  return useSyncExternalStore(subscribe, () => snapshot, () => null);
}

function writableHistory() {
  return storageFailed ? snapshot?.history ?? {} : loadHistory();
}

function saveProgress(today: string, previous: History, history: History) {
  if (history !== previous) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
    } catch {
      storageFailed = true;
    }
  }

  publish({ today, history });
}

export function changeToday(action: number | "reset") {
  const now = new Date();
  const today = localDayKey(now);
  const history = writableHistory();
  const result = updateToday(history, now, action);
  saveProgress(today, history, result.history);
  return { ...result, today };
}

export function restorePastCompletion(key: string) {
  const today = localDayKey(new Date());
  const history = writableHistory();
  const restored = restoreCompletedDay(history, key, today);
  saveProgress(today, history, restored);
  return restored !== history;
}
