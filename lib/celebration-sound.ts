"use client";

import { useSyncExternalStore } from "react";

const storageKey = "hallelujah-challenge:sound";
const pendingVictoryKey = "hallelujah-challenge:pending-victory";
const initialSound = { enabled: false, victoryPlaying: false, playbackBlocked: false };
type Occasion = "preview" | "completion";

let sound = initialSound;
let loaded = false;
let player: HTMLAudioElement | undefined;
let microphoneActive = false;
let resumeAfterListening = false;
let occasion: Occasion | undefined;
let pendingVictoryDay: string | undefined;
let attempt = 0;
const listeners = new Set<() => void>();

function updateSound(next: typeof initialSound) {
  sound = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!loaded) {
    loaded = true;
    try {
      if (window.localStorage.getItem(storageKey) === "on") {
        updateSound({ ...sound, enabled: true });
      }
    } catch {
      // The control still works for this visit if storage is unavailable.
    }
  }

  return () => { listeners.delete(listener); };
}

export function useCelebrationSound() {
  return useSyncExternalStore(subscribe, () => sound, () => initialSound);
}

function startPlayback(audio: HTMLAudioElement) {
  const currentAttempt = ++attempt;
  const victoryPlaying = occasion === "completion";
  updateSound({ ...sound, victoryPlaying, playbackBlocked: false });
  void audio.play().catch(() => {
    if (currentAttempt === attempt) {
      updateSound({ ...sound, victoryPlaying: false, playbackBlocked: victoryPlaying });
    }
  });
}

export function setCelebrationSoundListening(active: boolean) {
  if (microphoneActive === active) return;
  microphoneActive = active;
  if (active) {
    resumeAfterListening = !!player && !player.paused && !player.ended;
    attempt++;
    player?.pause();
  } else if (resumeAfterListening && player) {
    resumeAfterListening = false;
    startPlayback(player);
  }
}

export function stopCelebrationSound(only?: Occasion) {
  if (only && occasion !== only) return;
  attempt++;
  occasion = undefined;
  resumeAfterListening = false;
  player?.pause();
  if (sound.playbackBlocked || sound.victoryPlaying) {
    updateSound({ ...sound, victoryPlaying: false, playbackBlocked: false });
  }
}

export function playCelebrationSound(nextOccasion: Occasion) {
  if (nextOccasion === "preview" && !sound.enabled) return;
  if (!player) {
    player = new Audio("/hc-sound.mp3");
    player.addEventListener("ended", () => {
      if (occasion === "completion") updateSound({ ...sound, victoryPlaying: false });
    });
  }
  occasion = nextOccasion;
  player.currentTime = 0;
  if (microphoneActive) resumeAfterListening = true;
  else startPlayback(player);
}

export function queueVictorySound(day: string) {
  stopCelebrationSound("preview");
  pendingVictoryDay = day;
  try {
    window.sessionStorage.setItem(pendingVictoryKey, day);
  } catch {
    // The in-memory handoff still works during client navigation.
  }
}

export function playQueuedVictorySound(day: string) {
  let queuedDay = pendingVictoryDay;
  pendingVictoryDay = undefined;
  try {
    queuedDay ??= window.sessionStorage.getItem(pendingVictoryKey) ?? undefined;
    window.sessionStorage.removeItem(pendingVictoryKey);
  } catch {
    // Use the in-memory handoff when session storage is unavailable.
  }
  if (queuedDay !== day) return;
  playCelebrationSound("completion");
}

export function setCelebrationSoundEnabled(enabled: boolean) {
  try {
    window.localStorage.setItem(storageKey, enabled ? "on" : "off");
  } catch {
    // Keep the in-memory preference.
  }

  updateSound({ ...sound, enabled });
  if (enabled) playCelebrationSound("preview");
  else stopCelebrationSound("preview");
}
