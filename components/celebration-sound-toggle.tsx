"use client";

import { Drum, Volume2, VolumeOff } from "lucide-react";
import { playCelebrationSound, setCelebrationSoundEnabled, stopCelebrationSound, useCelebrationSound } from "../lib/celebration-sound";

export function CelebrationSoundToggle({
  victory = false,
  disabled = false,
}: { victory?: boolean; disabled?: boolean }) {
  const { enabled, victoryPlaying } = useCelebrationSound();
  const active = victory ? victoryPlaying : enabled;
  const VolumeIcon = active ? Volume2 : VolumeOff;
  const label = victory ? "Victory sound" : "Trumpet preview";

  function toggle() {
    if (!victory) setCelebrationSoundEnabled(!enabled);
    else if (victoryPlaying) stopCelebrationSound("completion");
    else playCelebrationSound("completion");
  }

  return (
    <button
      className="celebration-sound-toggle flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-white/30 px-2.5 text-paper enabled:hover:bg-white/10"
      type="button"
      disabled={disabled}
      aria-label={label}
      aria-pressed={active}
      title={disabled ? "Sound is unavailable while the microphone is active" : label}
      onClick={toggle}
    >
      <Drum size={18} aria-hidden="true" />
      <VolumeIcon size={18} className={active ? "text-gold" : "text-muted"} aria-hidden="true" />
    </button>
  );
}
