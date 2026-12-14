export const DAILY_GOAL = 100;
export const GRACE_END_HOUR = 6;

export const STORAGE_KEY = "hallelujah-challenge:v1";

type Day = { count: number; celebrated: boolean };
export type History = Record<string, Day>;

const emptyDay: Day = { count: 0, celebrated: false };

export function localDayKey(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${String(date.getFullYear()).padStart(4, "0")}-${month}-${day}`;
}

export function dateFromKey(key: string) {
  const [year, month, day] = key.split("-").map(Number);
  const date = new Date(0);
  date.setHours(12, 0, 0, 0);
  date.setFullYear(year, month - 1, day);
  return date;
}

export function millisecondsUntilMidnight(now: Date) {
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);
  return midnight.getTime() - now.getTime();
}

export function graceDay(history: History, now: Date) {
  if (now.getHours() >= GRACE_END_HOUR) return null;
  const yesterday = dateFromKey(localDayKey(now));
  yesterday.setDate(yesterday.getDate() - 1);
  const day = localDayKey(yesterday);
  return countOn(history, day) < DAILY_GOAL ? day : null;
}

export function formatProgressDay(day: string) {
  return dateFromKey(day).toLocaleDateString("en-US", { month: "long", day: "numeric" });
}

export function readHistory(raw: string | null): History {
  if (!raw) return {};

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};

  const history: History = {};
  for (const [key, entry] of Object.entries(parsed)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || localDayKey(dateFromKey(key)) !== key) continue;
    if (!entry || typeof entry !== "object" || !Number.isFinite(entry.count)) continue;

    const count = Math.min(DAILY_GOAL, Math.max(0, Math.trunc(entry.count)));
    history[key] = { count, celebrated: count === DAILY_GOAL || entry.celebrated === true };
  }
  return history;
}

export function countOn(history: History, key: string) {
  return history[key]?.count ?? 0;
}

export function canRestoreCompletedDay(history: History, key: string, today: string) {
  const day = history[key];
  return key < today && day?.celebrated === true && day.count === DAILY_GOAL - 1;
}

export function restoreCompletedDay(history: History, key: string, today: string): History {
  if (!canRestoreCompletedDay(history, key, today)) return history;
  return { ...history, [key]: { count: DAILY_GOAL, celebrated: true } };
}

export function updateToday(history: History, now: Date, action: number | "reset") {
  return updateDay(history, localDayKey(now), action);
}

export function updateDay(history: History, key: string, action: number | "reset") {
  const previous = history[key] ?? emptyDay;
  const count = action === "reset"
    ? 0
    : Math.min(DAILY_GOAL, Math.max(0, previous.count + action));
  const reachedGoal = count === DAILY_GOAL && previous.count < DAILY_GOAL;
  const firstCompletion = reachedGoal && !previous.celebrated;
  return {
    history: count === previous.count ? history : {
      ...history,
      [key]: { count, celebrated: previous.celebrated || firstCompletion },
    },
    added: Math.max(0, count - previous.count),
    reachedGoal,
    firstCompletion,
  };
}

export function currentStreak(history: History, today: string) {
  const date = dateFromKey(today);
  if (countOn(history, today) < DAILY_GOAL) date.setDate(date.getDate() - 1);

  let streak = 0;
  while (countOn(history, localDayKey(date)) === DAILY_GOAL) {
    streak++;
    date.setDate(date.getDate() - 1);
  }
  return streak;
}

export function allTimeTotal(history: History) {
  return Object.values(history).reduce((sum, day) => sum + day.count, 0);
}

export function bestStreak(history: History) {
  const completedDays = Object.keys(history).filter((key) => countOn(history, key) === DAILY_GOAL).sort();
  let previousDay: string | undefined;
  let run = 0;
  let best = 0;

  for (const key of completedDays) {
    const yesterday = dateFromKey(key);
    yesterday.setDate(yesterday.getDate() - 1);
    run = previousDay === localDayKey(yesterday) ? run + 1 : 1;
    best = Math.max(best, run);
    previousDay = key;
  }

  return best;
}
