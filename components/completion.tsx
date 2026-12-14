"use client";

import { ArrowRight, Check, ChevronLeft, Flame } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import {
  playCelebrationSound,
  playQueuedVictorySound,
  stopCelebrationSound,
  useCelebrationSound,
} from "../lib/celebration-sound";
import { startFallingConfetti } from "../lib/confetti";
import { countOn, currentStreak, DAILY_GOAL, formatProgressDay } from "../lib/progress";
import { useProgress } from "../lib/progress-store";
import { CelebrationSoundToggle } from "./celebration-sound-toggle";

export function Completion() {
  const progress = useProgress();
  const { playbackBlocked } = useCelebrationSound();
  const router = useRouter();
  const requestedDay = useSearchParams().get("day");
  const confettiCanvas = useRef<HTMLCanvasElement>(null);
  const ready = progress !== null;
  const today = progress?.today;
  const day = requestedDay ?? today;
  const complete = Boolean(progress && day && /^\d{4}-\d{2}-\d{2}$/.test(day)
    && day <= progress.today && countOn(progress.history, day) === DAILY_GOAL);
  const dayLabel = complete && day && day !== today ? formatProgressDay(day) : null;
  const streak = progress ? currentStreak(progress.history, progress.today) : 0;

  useEffect(() => {
    if (!ready) return;
    if (!complete) {
      stopCelebrationSound();
      router.replace("/");
      return;
    }

    if (day) playQueuedVictorySound(day);
    if (confettiCanvas.current)
      return startFallingConfetti(confettiCanvas.current);
  }, [ready, complete, day, router]);

  if (!complete) return null;

  return (
    <main className="completion-content">
      <canvas
        ref={confettiCanvas}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-10 h-full w-full"
      />
      <div className="completion-panel">
        <div className="completion-toolbar">
          <p className="completion-status">
            <Check size={16} aria-hidden="true" />
            {dayLabel ?? "Today"} is complete
          </p>
          <CelebrationSoundToggle victory />
        </div>

        <div className="completion-medal">
          <span className="completion-number">{DAILY_GOAL}</span>
          <span>hallelujahs {dayLabel ? `for ${dayLabel}` : "today"}</span>
        </div>

        <h1>Hallelujah!</h1>
        <p className="completion-streak">
          <Flame size={18} aria-hidden="true" />
          {streak} {streak === 1 ? "day" : "days"} in a row
        </p>

        <div className="completion-actions">
          {playbackBlocked && (
            <button
              className="outline-button"
              type="button"
              onClick={() => playCelebrationSound("completion")}
            >
              Play celebration sound
            </button>
          )}
          <Link
            className="primary-button"
            href="/calendar/"
            onNavigate={() => stopCelebrationSound()}
          >
            See my calendar
            <ArrowRight size={18} aria-hidden="true" />
          </Link>
          <Link
            className="text-link"
            href="/"
            onNavigate={() => stopCelebrationSound()}
          >
            <ChevronLeft size={16} aria-hidden="true" />
            Back to today
          </Link>
        </div>
      </div>
    </main>
  );
}
