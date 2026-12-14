"use client";

import { useSyncExternalStore } from "react";
import {
  type History, GRACE_END_HOUR, STORAGE_KEY, graceDay, localDayKey, millisecondsUntilMidnight, readHistory, restoreCompletedDay, updateDay,
} from "./progress";
import {
  cloudHistory, cloudStatus, getLocalValue, queueCloudChange, queueCloudImport, refreshCloudProgress, startCloudProgress,
} from "./cloud-progress";

type Snapshot = { today: string; history: History; graceDay: string | null };
let snapshot: Snapshot | null = null;
let syncSnapshot: (NonNullable<ReturnType<typeof cloudStatus>> & { canImport: boolean }) | null = null;
let guestHistory: History | undefined;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout>;
let storageFailed = false;

function publish() {
  const now = new Date();
  const today = localDayKey(now);
  const history = cloudHistory();
  const local = guestHistory ??= readHistory(getLocalValue(STORAGE_KEY));
  const displayedHistory = history ?? local;
  snapshot = history === null ? null : { today, history: displayedHistory, graceDay: graceDay(displayedHistory, now) };
  const sync = cloudStatus();
  syncSnapshot = sync ? { ...sync, canImport: !sync.imported && Object.keys(local).length > 0 } : null;
  listeners.forEach((listener) => listener());
}

function refreshClock() {
  const now = new Date();
  const today = localDayKey(now);
  if (!snapshot || today !== snapshot.today || snapshot.graceDay !== graceDay(snapshot.history, now)) publish();
  if (!document.hidden) void refreshCloudProgress();

  clearTimeout(timer);
  // Recheck periodically for changes to the system clock or timezone.
  const cutoff = new Date(now);
  cutoff.setHours(GRACE_END_HOUR, 0, 0, 0);
  const untilCutoff = cutoff > now ? cutoff.getTime() - now.getTime() : Infinity;
  timer = setTimeout(refreshClock, Math.min(millisecondsUntilMidnight(now), untilCutoff, 60_000));
}

function syncStorage(event: StorageEvent) {
  if (!storageFailed && (event.key === STORAGE_KEY || event.key === null)) {
    guestHistory = readHistory(getLocalValue(STORAGE_KEY));
    publish();
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    startCloudProgress(publish);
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

export function useProgressSync() {
  return useSyncExternalStore(subscribe, () => syncSnapshot, () => null);
}

function writableGuestHistory() {
  if (!guestHistory || !storageFailed) guestHistory = readHistory(getLocalValue(STORAGE_KEY));
  return guestHistory;
}

export function importBrowserProgress() {
  return queueCloudImport(writableGuestHistory());
}

function saveGuestProgress(previous: History, history: History) {
  if (history !== previous) {
    guestHistory = history;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
    } catch {
      storageFailed = true;
    }
  }
  publish();
}

export function changeProgress(day: string, action: number | "reset") {
  const cloud = cloudHistory();
  const history = cloud ?? writableGuestHistory();
  const result = updateDay(history, day, cloud === null ? 0 : action);
  if (result.history !== history) {
    if (cloud) queueCloudChange(day, action);
    else saveGuestProgress(history, result.history);
  }
  return result;
}

export function restorePastCompletion(key: string) {
  const today = localDayKey(new Date());
  const cloud = cloudHistory();
  if (cloud === null) return false;
  const history = cloud ?? writableGuestHistory();
  const restored = restoreCompletedDay(history, key, today);
  if (restored === history) return false;
  if (cloud) return queueCloudChange(key, "restore");
  saveGuestProgress(history, restored);
  return true;
}
