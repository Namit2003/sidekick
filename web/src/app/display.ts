// OLED care: shift the whole screen a few pixels every minute (burn-in), and dim at night.

import { useEffect, useState } from "react";
import { useTopic } from "./socket";

type Display = { dim_from: string; dim_to: string; dim_level: number };

const SHIFT_PX = 6;
const SHIFT_EVERY_MS = 60_000;
const WAKE_MS = 60_000;
// Walk a 3×3 grid so every pixel spends equal time at each offset.
const OFFSETS = [[0, 0], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

function minutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

export function isNight(d: Display, now: Date): boolean {
  const t = now.getHours() * 60 + now.getMinutes();
  const from = minutes(d.dim_from);
  const to = minutes(d.dim_to);
  return from <= to ? t >= from && t < to : t >= from || t < to;
}

/** Style for the screen wrapper, plus a handler that brightens it for a minute when tapped. */
export function useDisplayCare() {
  const display = useTopic<Display>("display");
  const [tick, setTick] = useState(0);
  const [wakeUntil, setWakeUntil] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), SHIFT_EVERY_MS);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!wakeUntil) return;
    const id = setTimeout(() => setWakeUntil(0), wakeUntil - Date.now());
    return () => clearTimeout(id);
  }, [wakeUntil]);

  const [x, y] = OFFSETS[tick % OFFSETS.length];
  const dimmed = !!display && wakeUntil === 0 && isNight(display, new Date());
  return {
    style: {
      transform: `translate(${x * SHIFT_PX}px, ${y * SHIFT_PX}px)`,
      opacity: dimmed ? display.dim_level : 1,
    },
    onPointerDown: () => {
      if (dimmed) setWakeUntil(Date.now() + WAKE_MS);
    },
  };
}
