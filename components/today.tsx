"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useHallelujahCounter } from "../hooks/useHallelujahCounter";
import { queueVictorySound, setCelebrationSoundListening, stopCelebrationSound } from "../lib/celebration-sound";
import { celebrateCounts } from "../lib/confetti";
import { countOn, currentStreak, DAILY_GOAL } from "../lib/progress";
import { changeToday, useProgress } from "../lib/progress-store";
import { CelebrationSoundToggle } from "./celebration-sound-toggle";

function MicrophoneIcon() {
  return (
    <svg
      aria-hidden="true"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="9" y="2" width="6" height="13" rx="3" />
      <path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-3 0h6" />
    </svg>
  );
}

export function Today() {
  const progress = useProgress();
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [boostQuietSpeech, setBoostQuietSpeech] = useState(false);
  const count = progress ? countOn(progress.history, progress.today) : 0;
  const streak = progress ? currentStreak(progress.history, progress.today) : 0;
  const complete = count === DAILY_GOAL;

  function add(amount: number) {
    const { added, firstCompletion, reachedGoal, today } = changeToday(amount);
    if (added) celebrateCounts(added, reachedGoal);
    if (firstCompletion) {
      queueVictorySound(today);
      router.push("/complete/");
    }
    return reachedGoal;
  }

  const mic = useHallelujahCounter(add);
  useEffect(() => {
    stopCelebrationSound("completion");
    return () => {
      stopCelebrationSound("preview");
      setCelebrationSoundListening(false);
    };
  }, []);
  const micOn = mic.status !== "idle";
  useEffect(() => {
    if (!micOn) setCelebrationSoundListening(false);
  }, [micOn]);

  const listeningMessage =
    mic.pending > 0
      ? `Heard ${mic.pending} ${mic.pending === 1 ? "hallelujah" : "hallelujahs"}. Pause briefly to confirm.`
      : "Say “hallelujah” to count.";
  const micLabel = {
    idle: "Start listening",
    starting: "Starting microphone…",
    listening: mic.local
      ? "Listening on device… tap to stop"
      : "Listening… tap to stop",
    reconnecting: "Reconnecting… tap to stop",
    stopping: "Stopping microphone…",
  }[mic.status];
  const boostMessage = {
    idle: "",
    preparing: "Preparing on-device voice. First setup uses about 40 MB.",
    ready: "On-device voice is ready for your next session.",
    failed: "On-device voice setup failed. Toggle boost to retry.",
    unsupported: "Boost is unavailable in this browser.",
  }[mic.boostStatus];

  function reset() {
    mic.cancel();
    changeToday("reset");
    dialog.current?.close();
  }

  function startListening() {
    setCelebrationSoundListening(true);
    if (!mic.start(boostQuietSpeech)) setCelebrationSoundListening(false);
  }

  return (
    <>
      <header className="site-header flex items-center justify-between gap-3">
        <span className="site-title">~DHC~</span>

        <div className="flex items-center gap-2 sm:gap-5 md:gap-6">
          <Link
            className="pill streak-link text-ink"
            href="/calendar/"
            aria-label={`${streak} day streak. View calendar`}
          >
            {streak} day streak
          </Link>

          <div className="hidden h-7 w-0.5 bg-white/25 sm:block" aria-hidden="true" />
          <CelebrationSoundToggle disabled={micOn} />
        </div>
      </header>

      <p className="absolute bottom-8  right-4  w-fit text-white/45 italic text-xs">
        Please allow app to access your microphone
      </p>
      {/* rounded-md shadow-2xl backdrop-blur-2xl */}
      <main className="today-content mx-auto w-full text-center">
        <p className="font-extralight text-center text-4xl">
          Shout hallelujah !{" "}
        </p>

        <div
          className="daily-counter"
          aria-hidden="true"
          style={
            {
              "--daily-progress": `${(count / DAILY_GOAL) * 100}%`,
            } as CSSProperties
          }
        >
          <span className="hero-number">{count}</span>/
          <span className="goal">{DAILY_GOAL}</span>
        </div>

        <progress
          className="sr-only"
          aria-label="Today's hallelujahs"
          max={DAILY_GOAL}
          value={count}
        />

        {/* <p className="remaining" aria-live="polite">
          {complete ? "Today is complete." : `${DAILY_GOAL - count} to go.`}
        </p> */}

        <p className="remaining" aria-live="polite">
          {complete && "Today is complete."}
        </p>

        <div className="flex justify-center mt-5">
          <button
            className="primary-button mic-button gap-2"
            type="button"
            disabled={
              !progress || mic.status === "stopping" || (complete && !micOn)
            }
            onClick={micOn ? mic.stop : startListening}
          >
            {mic.status === "listening" ? (
              <span className="listening-dot" aria-hidden="true" />
            ) : (
              <MicrophoneIcon />
            )}
            {micLabel}
          </button>
        </div>

        <p className="mic-message" role="status">
          {mic.message ||
            (mic.status === "listening"
              ? listeningMessage
              : mic.status === "starting" || mic.status === "reconnecting"
                ? "Wait for Listening before speaking."
                : "")}
        </p>

        <label className="mx-auto mt-1 flex min-h-11 w-fit cursor-pointer items-center gap-2 text-sm text-muted has-disabled:cursor-default">
          <input
            className="size-4 accent-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
            type="checkbox"
            checked={boostQuietSpeech}
            disabled={micOn || complete}
            onChange={(event) => {
              const checked = event.target.checked;
              setBoostQuietSpeech(checked);
              mic.setBoost(checked);
            }}
          />
          Boost quiet speech
        </label>
        {boostMessage && <p className="text-sm text-muted" role="status">{boostMessage}</p>}

        {/* hallelujah manual button */}
        {/* <button
          className="outline-button tap-button"
          type="button"
          disabled={!progress || complete}
          onClick={() => {
            if (add(1)) mic.cancel();
          }}
        >
          Hallelujah!
        </button> */}
        <div className="today-actions flex justify-center gap-3">
          <button
            className="outline-button"
            type="button"
            disabled={!count}
            onClick={() => changeToday(-1)}
          >
            Undo
          </button>
          <button
            className="outline-button"
            type="button"
            disabled={!count}
            onClick={() => dialog.current?.showModal()}
          >
            Reset
          </button>
        </div>
      </main>
      <dialog
        className="reset-dialog"
        ref={dialog}
        aria-labelledby="reset-title"
        aria-describedby="reset-description"
      >
        <h2 id="reset-title">Reset today?</h2>
        <p id="reset-description">This clears today’s count.</p>
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <form method="dialog">
            <button className="outline-button" type="submit">
              Cancel
            </button>
          </form>
          <button className="primary-button" type="button" onClick={reset}>
            Reset today
          </button>
        </div>
      </dialog>
    </>
  );
}
