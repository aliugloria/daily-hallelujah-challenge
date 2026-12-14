"use client";

import Link from "next/link";
import { useState } from "react";
import {
  allTimeTotal,
  bestStreak,
  canRestoreCompletedDay,
  countOn,
  currentStreak,
  DAILY_GOAL,
  dateFromKey,
  GRACE_END_HOUR,
  localDayKey,
} from "../lib/progress";
import { restorePastCompletion, useProgress } from "../lib/progress-store";
import { ChevronLeft } from "lucide-react";

const weekdays = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];
const monthFormatter = new Intl.DateTimeFormat("en", {
  month: "long",
  year: "numeric",
});
const dateFormatter = new Intl.DateTimeFormat("en", {
  month: "long",
  day: "numeric",
  year: "numeric",
});
const numberFormatter = new Intl.NumberFormat("en");

function MonthArrow({ direction }: { direction: "previous" | "next" }) {
  return (
    <svg
      aria-hidden="true"
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={direction === "previous" ? "m10 3-5 5 5 5" : "m6 3 5 5-5 5"} />
    </svg>
  );
}

export function Calendar() {
  const progress = useProgress();
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  const [restoreMessage, setRestoreMessage] = useState("");
  const month =
    selectedMonth ?? (progress ? `${progress.today.slice(0, 7)}-01` : null);
  const first = month ? dateFromKey(month) : null;
  const leadingDays = first ? (first.getDay() + 6) % 7 : 0;
  const last = first ? new Date(first) : null;
  last?.setMonth(last.getMonth() + 1, 0);
  const days = last?.getDate() ?? 0;
  const recoverableDays = progress && month
    ? Object.keys(progress.history).filter((key) =>
        key.slice(0, 7) === month.slice(0, 7) && canRestoreCompletedDay(progress.history, key, progress.today),
      ).sort()
    : [];
  const streak = progress ? currentStreak(progress.history, progress.today) : 0;
  const stats = [
    { label: "current streak", value: streak },
    {
      label: "best streak",
      value: progress ? bestStreak(progress.history) : 0,
    },
    {
      label: "total hallelujahs",
      value: progress ? allTimeTotal(progress.history) : 0,
    },
  ];

  function shiftMonth(delta: number) {
    if (!month) return;
    const next = dateFromKey(month);
    next.setMonth(next.getMonth() + delta);
    const key = localDayKey(next);
    setSelectedMonth(key === `${progress?.today.slice(0, 7)}-01` ? null : key);
  }

  return (
    <main className="calendar-page mx-auto w-full">
      <Link className="text-link flex items-center gap-3" href="/">
       <ChevronLeft /> Back to today
      </Link>


      <h1>
        {streak} {streak === 1 ? "day" : "days"} of praise
      </h1>

      <p className="empty:sr-only mb-4 text-sm text-gold" role="status">{restoreMessage}</p>


      <div className="calendar-layout grid items-start">
        <section aria-labelledby="calendar-month">
          <div className="month-bar flex items-center justify-between gap-3">
            <h2 id="calendar-month" aria-live="polite">
              {first ? monthFormatter.format(first) : "Calendar"}
            </h2>
            <div className="flex gap-2">
              <button
                className="arrow-button"
                aria-label="Previous month"
                type="button"
                disabled={!first}
                onClick={() => shiftMonth(-1)}
              >
                <MonthArrow direction="previous" />
              </button>
              <button
                className="arrow-button"
                aria-label="Next month"
                type="button"
                disabled={!first}
                onClick={() => shiftMonth(1)}
              >
                <MonthArrow direction="next" />
              </button>
            </div>
          </div>
          <div
            className="calendar-grid grid grid-cols-7 text-center"
            aria-hidden="true"
          >
            {weekdays.map((day) => (
              <span className="weekday" key={day}>
                {day.slice(0, 2)}
              </span>
            ))}
          </div>
          <ol
            className="calendar-grid grid grid-cols-7 text-center"
            role="list"
          >
            {month &&
              Array.from({ length: days }, (_, index) => {
                const day = index + 1;
                const key = `${month.slice(0, 7)}-${String(day).padStart(2, "0")}`;
                const complete = progress
                  ? countOn(progress.history, key) === DAILY_GOAL
                  : false;
                const today = key === progress?.today;
                return (
                  <li
                    key={key}
                    className="calendar-day"
                    data-complete={complete}
                    aria-current={today ? "date" : undefined}
                    style={
                      index === 0
                        ? { gridColumnStart: leadingDays + 1 }
                        : undefined
                    }
                  >
                    <time dateTime={key}>
                      <span aria-hidden="true">{day}</span>
                      <span className="sr-only">
                        {dateFormatter.format(dateFromKey(key))}
                        {complete ? ", complete" : ""}
                      </span>
                    </time>
                  </li>
                );
              })}
          </ol>
          {recoverableDays.length > 0 && (
            <ul className="mt-4 grid gap-2">
              {recoverableDays.map((key) => {
                const date = dateFormatter.format(dateFromKey(key));
                return (
                  <li key={key} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/20 bg-navy/90 p-4">
                    <p className="text-sm text-muted">{date} reached {DAILY_GOAL} and is now at {DAILY_GOAL - 1}.</p>
                    <button
                      className="outline-button"
                      type="button"
                      aria-label={`Restore completion for ${date}`}
                      onClick={() => setRestoreMessage(
                        restorePastCompletion(key) ? `Restored ${date} to ${DAILY_GOAL}.` : "This day is no longer eligible to restore.",
                      )}
                    >
                      Restore completion
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>



        <aside className="total-card rounded-xl bg-white/5 backdrop-blur-2xl " aria-label="Praise statistics">
          <dl className="grid gap-6">
            {stats.map(({ label, value }) => (
              <div key={label} className="grid">
                <dt className="row-start-2">{label}</dt>
                <dd className="total-number row-start-1">
                  {numberFormatter.format(value)}
                </dd>
              </div>
            ))}
          </dl>
          <p className="calendar-legend">Gold days are complete.</p>
          <div className="calendar-legend border-t border-white/15 pt-4">
            <p className="font-semibold text-paper">Midnight grace period</p>
            <p className="mt-1 font-semibold text-gold">
              12:00 a.m. to {GRACE_END_HOUR}:00 a.m. local time ({GRACE_END_HOUR} hours)
            </p>
            <p className="mt-3">
              If yesterday is incomplete, tap <strong>Start listening</strong> during this window
              and choose <strong>Finish yesterday</strong> or <strong>Start today</strong>.
            </p>
            <p className="mt-2">
              At {GRACE_END_HOUR}:00 a.m., new rounds count toward today. A round you started
              before the cutoff stays on the date you chose.
            </p>
          </div>
        </aside>
      </div>
    </main>
  );
}
