"use client";

import { Check, ChevronDown, SlidersHorizontal } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { useHallelujahCounter } from "../hooks/useHallelujahCounter";
import { queueVictorySound, setCelebrationSoundListening, stopCelebrationSound } from "../lib/celebration-sound";
import { setProgressSyncListening } from "../lib/cloud-progress";
import { celebrateCounts } from "../lib/confetti";
import { countOn, currentStreak, DAILY_GOAL, formatProgressDay, graceDay, localDayKey } from "../lib/progress";
import { changeProgress, useProgress, useProgressSync } from "../lib/progress-store";
import { isSupabaseConfigured } from "../lib/supabase";
import { AccountModal } from "./account";
import { CelebrationSoundToggle } from "./celebration-sound-toggle";

const isDevelopment = process.env.NODE_ENV === "development";

function subscribeToSpeechLogOption(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  return () => window.removeEventListener("popstate", onChange);
}

function isSpeechLogEnabled() {
  return isDevelopment || new URLSearchParams(window.location.search).get("speech-debug") === "1";
}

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
  const showSpeechLog = useSyncExternalStore(subscribeToSpeechLogOption, isSpeechLogEnabled, () => isDevelopment);
  const progress = useProgress();
  const sync = useProgressSync();
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const choiceDialog = useRef<HTMLDialogElement>(null);
  const pinnedDay = useRef<string | null>(null);
  const resetDay = useRef<string | null>(null);
  const speechLogDialog = useRef<HTMLDialogElement>(null);
  const speechLogPanel = useRef<HTMLPreElement>(null);
  const speechLog = useRef<string[]>([]);
  const speechLogFrame = useRef<number | null>(null);
  const [language, setLanguage] = useState("en-US");
  const [roundDay, setRoundDay] = useState<string | null>(null);
  const day = roundDay ?? progress?.today;
  const priorRound = roundDay !== null && roundDay !== progress?.today;
  const count = progress && day ? countOn(progress.history, day) : 0;
  const todayComplete = progress ? countOn(progress.history, progress.today) === DAILY_GOAL : false;
  const streak = progress ? currentStreak(progress.history, progress.today) : 0;
  const complete = count === DAILY_GOAL;
  const celebrationHref = day ? `/complete/?day=${day}` : "/complete/";

  function add(amount: number) {
    const recordedDay = pinnedDay.current;
    if (!recordedDay) return false;
    const { added, firstCompletion, reachedGoal } = changeProgress(recordedDay, amount);
    if (added) celebrateCounts(added, reachedGoal);
    if (firstCompletion) {
      queueVictorySound(recordedDay);
      router.push(`/complete/?day=${recordedDay}`);
    }
    return reachedGoal;
  }

  const mic = useHallelujahCounter(add, showSpeechLog ? recordSpeechLog : undefined);
  const visibleCount = Math.min(DAILY_GOAL, count + mic.pending);

  function scheduleSpeechLogRender() {
    if (!speechLogDialog.current?.open || speechLogFrame.current !== null) return;
    speechLogFrame.current = requestAnimationFrame(() => {
      speechLogFrame.current = null;
      const panel = speechLogPanel.current;
      if (!panel || !speechLogDialog.current?.open) return;
      panel.textContent = speechLog.current.join("\n\n") || panel.dataset.empty || "";
      panel.scrollTop = panel.scrollHeight;
    });
  }

  function recordSpeechLog(entry: string) {
    const log = speechLog.current;
    const line = entry.slice(0, 2_000);
    if (line === log.at(-1)) return;
    if (log.length === 30) log.shift();
    log.push(line);
    scheduleSpeechLogRender();
  }

  function clearSpeechLog() {
    speechLog.current = [];
    scheduleSpeechLogRender();
  }

  useEffect(() => () => {
    if (speechLogFrame.current !== null) cancelAnimationFrame(speechLogFrame.current);
  }, []);
  useEffect(() => {
    stopCelebrationSound("completion");
    return () => {
      stopCelebrationSound("preview");
      setCelebrationSoundListening(false);
      setProgressSyncListening(false);
    };
  }, []);
  const micOn = mic.status !== "idle";
  useEffect(() => {
    if (!micOn) {
      setCelebrationSoundListening(false);
      setProgressSyncListening(false);
    }
  }, [micOn]);
  useEffect(() => {
    if (!progress?.graceDay) choiceDialog.current?.close();
  }, [progress?.graceDay]);

  const listeningMessage =
    mic.pending > 0
      ? `Confirming ${mic.pending} ${mic.pending === 1 ? "hallelujah" : "hallelujahs"}…`
      : "Say “hallelujah” to count.";
  const micLabel = {
    idle: mic.onDeviceStatus === "preparing" ? "Preparing on-device voice…" : "Start listening",
    starting: "Starting microphone…",
    listening: mic.local
      ? "Listening on device… tap to stop"
      : "Listening… tap to stop",
    reconnecting: "Reconnecting… tap to stop",
    stopping: "Stopping microphone…",
  }[mic.status];
  const onDeviceMessage = {
    idle: "",
    preparing: "",
    ready: "On-device voice is ready. Tap Start listening.",
    failed: "On-device voice setup failed. Tap Start listening to retry.",
    unsupported: "On-device voice is unavailable in this browser.",
  }[mic.onDeviceStatus];

  function reset() {
    mic.cancel();
    if (showSpeechLog) clearSpeechLog();
    if (resetDay.current) changeProgress(resetDay.current, "reset");
    dialog.current?.close();
  }

  function listenFor(recordedDay: string) {
    if (!progress || countOn(progress.history, recordedDay) === DAILY_GOAL) return;
    pinnedDay.current = recordedDay;
    setRoundDay(recordedDay);
    if (showSpeechLog) clearSpeechLog();
    setCelebrationSoundListening(true);
    setProgressSyncListening(true);
    if (!mic.start(language)) {
      setCelebrationSoundListening(false);
      setProgressSyncListening(false);
    }
  }

  function startListening() {
    if (!progress) return;
    if (priorRound && roundDay) {
      listenFor(roundDay);
      return;
    }
    const now = new Date();
    if (graceDay(progress.history, now)) choiceDialog.current?.showModal();
    else listenFor(localDayKey(now));
  }

  function chooseDay(choice: "yesterday" | "today") {
    if (!progress) return;
    const now = new Date();
    const recordedDay = choice === "yesterday" ? graceDay(progress.history, now) : localDayKey(now);
    choiceDialog.current?.close();
    if (recordedDay) listenFor(recordedDay);
  }

  return (
    <>
      <header className="site-header flex items-center justify-between gap-2 sm:gap-3">
        <Image
          src="/dhc-logo.png"
          alt="Hallelujah Challenge"
          width={44}
          height={44}
          className="size-9 shrink-0 sm:size-11"
          unoptimized
        />

        <div className="flex items-center gap-2 sm:gap-5 md:gap-6">
          <Link
            className="pill streak-link text-ink"
            href="/calendar/"
            aria-label={`${streak} day streak. View calendar`}
          >
            {streak} day streak
          </Link>

          <div className="hidden h-7 w-0.5 bg-white/25 sm:block" aria-hidden="true" />
          <div className="flex items-center gap-2">
            <CelebrationSoundToggle disabled={micOn} />
            {isSupabaseConfigured && <AccountModal />}
          </div>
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
              "--daily-progress": `${(visibleCount / DAILY_GOAL) * 100}%`,
            } as CSSProperties
          }
        >
          <span className="hero-number">{visibleCount}</span>/
          <span className="goal">{DAILY_GOAL}</span>
        </div>

        <progress
          className="sr-only"
          aria-label={priorRound && day ? `Hallelujahs for ${formatProgressDay(day)}` : "Today's hallelujahs"}
          max={DAILY_GOAL}
          value={count}
        />

        <div className="today-controls">
          {roundDay && (
            <p className="text-sm text-muted">Counting for {formatProgressDay(roundDay)}</p>
          )}
          {complete && !micOn ? (
            <>
              <p className="today-complete-label" role="status">
                <Check size={18} aria-hidden="true" />
                {priorRound && day ? `${formatProgressDay(day)} is complete` : "Today is complete"}
              </p>
              <Link className="primary-button mic-button" href={celebrationHref}>
                View celebration
              </Link>
              {!priorRound && progress?.graceDay && (
                <button className="text-link min-h-11" type="button" onClick={startListening}>
                  Finish yesterday
                </button>
              )}
            </>
          ) : (
            <>
              <button
                className="primary-button mic-button gap-2"
                type="button"
                disabled={!progress || mic.status === "stopping" || mic.onDeviceStatus === "preparing"}
                onClick={micOn ? mic.stop : startListening}
              >
                {mic.status === "listening" ? (
                  <span className="listening-dot" aria-hidden="true" />
                ) : (
                  <MicrophoneIcon />
                )}
                {micLabel}
              </button>
              <p className="mic-message" role="status">
                {(!progress && sync?.status === "error" ? "Couldn’t load your progress. Open your account to retry."
                  : !progress && sync ? "Loading your progress…" : mic.message) ||
                  (mic.status === "listening"
                    ? listeningMessage
                    : mic.status === "starting" || mic.status === "reconnecting"
                      ? "Wait for Listening before speaking."
                      : onDeviceMessage)}
              </p>

              <details className="today-voice-settings">
                <summary>
                  <SlidersHorizontal size={16} aria-hidden="true" />
                  Voice settings
                  <ChevronDown className="today-settings-chevron" size={16} aria-hidden="true" />
                </summary>
                <div className="today-settings-fields">
                  <label className="flex min-h-10 items-center gap-2">
                    <input
                      className="size-4 accent-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
                      type="checkbox"
                      checked={mic.useOnDeviceVoice}
                      disabled={micOn || complete}
                      onChange={(event) => mic.prepareOnDevice(event.target.checked)}
                    />
                    Try on-device voice
                  </label>
                  {!mic.useOnDeviceVoice && (
                    <label className="flex flex-wrap items-center justify-between gap-2">
                      Speech accent
                      <select
                        className="min-h-9 max-w-full rounded-lg border border-white/30 bg-slate-900 px-2 text-paper"
                        value={language}
                        disabled={micOn || complete}
                        onChange={(event) => setLanguage(event.target.value)}
                      >
                        <option value="en-US">English (US)</option>
                        <option value="en-NG">English (Nigeria)</option>
                        <option value="en-GB">English (UK)</option>
                      </select>
                    </label>
                  )}
                </div>
              </details>
            </>
          )}
          {priorRound && !micOn && (
            <button className="text-link min-h-11" type="button" onClick={() => setRoundDay(null)}>
              Back to today
            </button>
          )}
        </div>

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
        </button>  */}


        <div className="today-actions">
          <button
            className="today-action"
            type="button"
            disabled={!count}
            onClick={() => day && changeProgress(day, -1)}
          >
            Undo
          </button>
          <button
            className="today-action"
            type="button"
            disabled={!count}
            onClick={() => {
              resetDay.current = day ?? null;
              dialog.current?.showModal();
            }}
          >
            Reset
          </button>
        </div>
        {showSpeechLog && (
          <button
            className="rounded-full px-4 py-2 text-xs text-muted underline underline-offset-4 hover:text-paper"
            type="button"
            aria-haspopup="dialog"
            onClick={() => {
              speechLogDialog.current?.showModal();
              scheduleSpeechLogRender();
            }}
          >
            What the browser heard
          </button>
        )}
      </main>
      {showSpeechLog && (
        <dialog
          ref={speechLogDialog}
          data-speech-log
          className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-full max-w-md border-l border-white/20 bg-slate-950 p-0 text-paper shadow-xl backdrop:bg-black/50"
          aria-labelledby="speech-log-title"
        >
          <div className="flex h-full min-h-0 flex-col gap-4 p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <h2 id="speech-log-title" className="text-lg font-semibold">What the browser heard</h2>
              <form method="dialog">
                <button className="outline-button" type="submit">Close</button>
              </form>
            </div>
            <pre
              ref={speechLogPanel}
              className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-white/20 bg-slate-900 p-3 text-sm text-paper"
              tabIndex={0}
              aria-label="Browser transcript"
              data-empty={mic.local
                ? "On-device voice detects keywords directly. Browser voice provides the transcript."
                : "Start listening with browser voice to see the transcript here."}
            />
          </div>
        </dialog>
      )}
      <dialog
        className="reset-dialog"
        ref={choiceDialog}
        aria-labelledby="round-day-title"
      >
        <h2 id="round-day-title">Which day are you counting for?</h2>
        <div className="mt-5 grid gap-3">
          <button className="primary-button" type="button" onClick={() => chooseDay("yesterday")}>
            Finish yesterday{progress?.graceDay ? ` · ${formatProgressDay(progress.graceDay)}` : ""}
          </button>
          <button className="outline-button" type="button" onClick={() => chooseDay("today")} disabled={todayComplete}>
            {todayComplete ? "Today is complete" : "Start today"}
          </button>
          <form method="dialog" className="text-right">
            <button className="text-link min-h-11" type="submit">Cancel</button>
          </form>
        </div>
      </dialog>
      <dialog
        className="reset-dialog"
        ref={dialog}
        aria-labelledby="reset-title"
        aria-describedby="reset-description"
      >
        <h2 id="reset-title">Reset {priorRound && day ? formatProgressDay(day) : "today"}?</h2>
        <p id="reset-description">This clears the count for this day.</p>
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <form method="dialog">
            <button className="outline-button" type="submit">
              Cancel
            </button>
          </form>
          <button className="primary-button" type="button" onClick={reset}>
            Reset count
          </button>
        </div>
      </dialog>
    </>
  );
}
