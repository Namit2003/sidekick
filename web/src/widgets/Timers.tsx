import { useEffect, useRef, useState } from "react";
import { sendAction, useTopic } from "../app/socket";

type Timer = {
  id: number;
  label: string;
  duration: number;
  ends_at: number | null;
  remaining: number | null;
};

const PRESETS = [
  { minutes: 5, label: "" },
  { minutes: 15, label: "" },
  { minutes: 25, label: "Focus" },
];
const MAX_TIMERS = 5;

function fmt(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

function left(t: Timer, now: number): number {
  return t.ends_at === null ? (t.remaining ?? 0) : t.ends_at - now / 1000;
}

// A short beep; the AudioContext is created on the first tap so the browser allows it.
let audio: AudioContext | null = null;
function unlockAudio() {
  audio ??= new AudioContext();
}
function beep() {
  if (!audio) return;
  for (let i = 0; i < 3; i++) {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.frequency.value = 880;
    gain.gain.value = 0.2;
    osc.connect(gain).connect(audio.destination);
    const at = audio.currentTime + i * 0.4;
    osc.start(at);
    osc.stop(at + 0.2);
  }
}

export function Timers() {
  const timers = useTopic<Timer[]>("timers") ?? [];
  const [now, setNow] = useState(Date.now());
  const beeped = useRef(new Set<number>());

  useEffect(() => {
    if (!timers.some((t) => t.ends_at !== null)) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [timers]);

  useEffect(() => {
    for (const t of timers) {
      if (t.ends_at !== null && left(t, now) <= 0 && !beeped.current.has(t.id)) {
        beeped.current.add(t.id);
        beep();
      }
    }
  }, [timers, now]);

  return (
    <div className="timers">
      {timers.length > 0 && (
        <div className="timer-list">
          {timers.map((t) => {
            const remaining = left(t, now);
            const done = remaining <= 0;
            const paused = t.ends_at === null;
            const countdown = fmt(remaining);
            const progress = done ? 1 : Math.min(1, Math.max(0, remaining / t.duration));
            const tap = () =>
              done
                ? sendAction("timer.cancel", { id: t.id })
                : sendAction(paused ? "timer.resume" : "timer.pause", { id: t.id });
            return (
              <div key={t.id} className={`timer ${done ? "done" : ""} ${paused ? "paused" : ""}`}>
                <button className="timer-main" onClick={tap}
                  aria-label={done ? "Dismiss timer" : `${paused ? "Resume" : "Pause"} ${t.label || "timer"}, ${countdown} remaining`}>
                  <span className="timer-time">{done ? "Done" : countdown}</span>
                  {(t.label || (paused && !done)) && (
                    <span className="timer-label">{[t.label, paused && !done && "Paused"].filter(Boolean).join(" · ")}</span>
                  )}
                </button>
                {!done && (
                  <button className="timer-x" aria-label={`Cancel ${t.label || "timer"}`}
                    onClick={() => sendAction("timer.cancel", { id: t.id })}>
                    ×
                  </button>
                )}
                <span className="timer-progress" style={{ width: `${progress * 100}%` }} aria-hidden="true" />
              </div>
            );
          })}
        </div>
      )}
      {timers.length < MAX_TIMERS && (
        <div className="timer-presets">
          {PRESETS.map((p) => (
            <button
              key={p.minutes}
              className={`chip ${p.label ? "chip-focus" : ""}`}
              onClick={() => {
                unlockAudio();
                sendAction("timer.start", p);
              }}
            >
              <span>{p.minutes} <small>min</small></span>
              {p.label && <span className="chip-label">{p.label}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
