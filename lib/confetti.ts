"use client";

import confetti from "canvas-confetti";

const colors = ["#f6d58c", "#fff5dc", "#6ca5ff", "#3c7be0", "#70d9c0"];
const options = { colors, disableForReducedMotion: true };

export function celebrateCounts(added: number, completed: boolean) {
  for (let index = 0; index < added; index++) {
    const finale = completed && index === added - 1;
    void confetti({
      ...options,
      particleCount: finale ? 110 : 12,
      spread: finale ? 120 : 62,
      startVelocity: finale ? 48 : 24,
      origin: { x: 0.4 + Math.random() * 0.2, y: 0.66 },
    });
  }
}

export function startFallingConfetti(canvas: HTMLCanvasElement) {
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (motion.matches) return;
  const fire = confetti.create(canvas, { resize: true, disableForReducedMotion: true });

  function scatter(particleCount: number, first = false) {
    for (let column = 0; column < 6; column++) {
      void fire({
        ...options,
        particleCount,
        angle: 270,
        spread: 48,
        startVelocity: 7,
        gravity: 0.6,
        ticks: 210,
        shapes: ["square", "circle"],
        origin: {
          x: (column + Math.random()) / 6,
          y: first ? Math.random() * 0.8 : -0.08,
        },
      });
    }
  }

  scatter(9, true);
  const interval = window.setInterval(() => scatter(3), 310);
  const timeout = window.setTimeout(() => window.clearInterval(interval), 3_800);
  return () => {
    window.clearInterval(interval);
    window.clearTimeout(timeout);
    fire.reset();
  };
}
