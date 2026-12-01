"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { playCelebrationSound, playQueuedVictorySound, stopCelebrationSound, useCelebrationSound } from "../lib/celebration-sound";
import { startFallingConfetti } from "../lib/confetti";
import { countOn, currentStreak, DAILY_GOAL } from "../lib/progress";
import { useProgress } from "../lib/progress-store";
import { CelebrationSoundToggle } from "./celebration-sound-toggle";

export function Completion() {
  const progress = useProgress();
  const { playbackBlocked } = useCelebrationSound();
  const router = useRouter();
  const confettiCanvas = useRef<HTMLCanvasElement>(null);
  const ready = progress !== null;
  const today = progress?.today;
  const complete = progress !== null && countOn(progress.history, progress.today) === DAILY_GOAL;
  const streak = progress ? currentStreak(progress.history, progress.today) : 0;

  useEffect(() => {
    if (!ready) return;
    if (!complete) {
      stopCelebrationSound();
      router.replace("/");
      return;
    }

    if (today) playQueuedVictorySound(today);
    if (confettiCanvas.current) return startFallingConfetti(confettiCanvas.current);
  }, [ready, complete, today, router]);

  if (!complete) return null;

  return (
    <main className="completion-content mx-auto flex flex-col items-center text-center">
      <canvas ref={confettiCanvas} aria-hidden="true" className="pointer-events-none fixed inset-0 z-10 h-full w-full" />
      <div className="mb-4 self-end sm:absolute sm:right-8 sm:top-8">
        <CelebrationSoundToggle victory />
      </div>
      <span className="pill">Today is complete</span>
      <div className="hero-number" aria-hidden="true">{DAILY_GOAL}</div>
      <h1>Hallelujah!</h1>
      <p>{DAILY_GOAL} hallelujahs today. {streak} {streak === 1 ? "day" : "days"} in a row. See you tomorrow.</p>
      {playbackBlocked && (
        <button className="outline-button mb-4" type="button" onClick={() => playCelebrationSound("completion")}>
          Play celebration sound
        </button>
      )}
      <Link className="primary-button" href="/calendar/" onNavigate={() => stopCelebrationSound()}>See my calendar</Link>
      <Link className="text-link" href="/" onNavigate={() => stopCelebrationSound()}>Back to today</Link>
    </main>
  );
}
