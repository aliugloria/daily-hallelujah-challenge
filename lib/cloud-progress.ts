"use client";

import type { Session } from "@supabase/supabase-js";
import { DAILY_GOAL, type History, localDayKey, restoreCompletedDay, updateDay } from "./progress";
import { getSupabaseClient, isSupabaseConfigured } from "./supabase";

type Change = { day: string; today: string; action: "add" | "undo" | "reset" | "restore"; amount: number };
type Operation = { id: string; created: number } & ({ change: Change } | { history: History });
type Status = "loading" | "syncing" | "synced" | "error";
type Account = {
  session: Session;
  history: History | null;
  queue: Operation[];
  running: boolean;
  imported: boolean;
  status: Status;
};

const prefix = "hallelujah-challenge:sync:v1:";
let account: Account | null = null;
let onChange: () => void;
let initialized = false;
let authReady = !isSupabaseConfigured;
let lastOperationTime = 0;
let listening = false;

function accountKey(id: string) {
  return prefix + id + ":";
}

function operationKey(id: string, operation: Operation) {
  return accountKey(id) + "operation:" + operation.id;
}

export function getLocalValue(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function setLocalValue(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Progress can still sync while storage is unavailable.
  }
}

function readQueue(id: string): Operation[] {
  const operations: Operation[] = [];
  try {
    const start = accountKey(id) + "operation:";
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index);
      if (!key?.startsWith(start)) continue;
      const raw = getLocalValue(key);
      if (raw) operations.push(JSON.parse(raw) as Operation);
    }
  } catch {
    // Previously read operations can still be retried.
  }
  return operations.sort((a, b) => a.created - b.created || a.id.localeCompare(b.id));
}

export function startCloudProgress(notify: () => void) {
  onChange = notify;
  if (initialized) return;
  initialized = true;
  const client = getSupabaseClient();
  if (!client) return;

  client.auth.onAuthStateChange((_event, session) => {
    authReady = true;
    if (session && account?.session.user.id === session.user.id) {
      account.session = session;
      return;
    }
    account = session ? {
      session, history: null, queue: readQueue(session.user.id), running: false,
      imported: getLocalValue(accountKey(session.user.id) + "imported") === "true",
      status: "loading",
    } : null;
    onChange();
    // Supabase holds its auth lock during this callback.
    if (account) setTimeout(refreshCloudProgress, 0);
  });
  window.addEventListener("online", refreshCloudProgress);
}

export function cloudHistory() {
  if (!authReady) return null;
  if (!account) return undefined;
  if (!account.history) return null;
  return account.queue.reduce((history, operation) => {
    if (!("change" in operation)) return history;
    const { day, today, action, amount } = operation.change;
    if (action === "restore") return restoreCompletedDay(history, day, today);
    return updateDay(history, day, action === "reset" ? "reset" : action === "undo" ? -1 : amount).history;
  }, account.history);
}

export function cloudStatus() {
  return account ? {
    status: account.status,
    imported: account.imported,
    importing: account.queue.some((operation) => "history" in operation),
  } : null;
}

export function queueCloudChange(day: string, action: number | "reset" | "restore") {
  // Normal writes replay against the round's selected day, including after midnight.
  const today = action === "restore" ? localDayKey(new Date()) : day;
  return enqueue({ change: {
    day, today,
    action: typeof action === "number" ? (action > 0 ? "add" : "undo") : action,
    amount: typeof action === "number" && action > 0 ? Math.min(DAILY_GOAL, action) : 1,
  } });
}

export function queueCloudImport(history: History) {
  if (!account || account.imported || account.queue.some((operation) => "history" in operation) || !Object.keys(history).length) {
    return false;
  }
  if (getLocalValue(accountKey(account.session.user.id) + "imported") === "true") {
    account.imported = true;
    onChange();
    return false;
  }
  return enqueue({ history });
}

function enqueue(payload: { change: Change } | { history: History }) {
  if (!account) return false;
  lastOperationTime = Math.max(Date.now(), lastOperationTime + 1, (account.queue.at(-1)?.created ?? 0) + 1);
  const operation = { ...payload, id: crypto.randomUUID(), created: lastOperationTime };
  setLocalValue(operationKey(account.session.user.id, operation), JSON.stringify(operation));
  account.queue.push(operation);
  if (!listening) void refreshCloudProgress();
  onChange();
  return true;
}

export function setProgressSyncListening(active: boolean) {
  if (listening === active) return;
  // Keep confirmed counts in the durable queue while the microphone is active.
  listening = active;
  if (!active) void refreshCloudProgress();
}

export async function refreshCloudProgress() {
  const active = account;
  if (listening || !active || active.running) return;
  const client = getSupabaseClient();
  if (!client) return;
  active.running = true;
  const accountId = active.session.user.id;
  const requestToken = () => "Bearer " + active.session.access_token;

  try {
    do {
      while (!listening && account === active && active.queue.length) {
        if (active.status !== "syncing") {
          active.status = "syncing";
          onChange();
        }
        const operation = active.queue[0];
        if ("change" in operation) {
          const { day, today, action, amount } = operation.change;
          const { data, error } = await client.rpc("apply_progress", {
            p_operation_id: operation.id, p_day: day, p_today: today, p_action: action, p_amount: amount,
          }).setHeader("Authorization", requestToken());
          if (error) throw error;
          if (active.history) {
            active.history = { ...active.history, [day]: { count: data.count, celebrated: data.celebrated } };
          }
        } else {
          const { error } = await client.rpc("import_progress", {
            p_operation_id: operation.id, p_history: operation.history,
          }).setHeader("Authorization", requestToken());
          if (error) throw error;
          setLocalValue(accountKey(accountId) + "imported", "true");
          active.imported = true;
        }
        setLocalValue(operationKey(accountId, operation), null);
        active.queue.shift();
        if (account === active) onChange();
      }
      if (listening || account !== active) return;

      const history: History = {};
      const pageSize = 500;
      for (let start = 0; ; start += pageSize) {
        const { data, error } = await client.from("daily_progress").select("day,count,celebrated")
          .eq("user_id", accountId).order("day").range(start, start + pageSize - 1)
          .setHeader("Authorization", requestToken());
        if (error) throw error;
        if (listening || account !== active) return;
        for (const { day, count, celebrated } of data) history[day] = { count, celebrated };
        if (data.length < pageSize) break;
      }
      active.history = history;
    } while (active.queue.length);
    active.status = "synced";
  } catch {
    active.status = "error";
  } finally {
    active.running = false;
    if (account === active) onChange();
  }
}
