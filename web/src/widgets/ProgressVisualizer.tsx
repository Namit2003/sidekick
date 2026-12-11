import { useEffect, useRef, useState, type AriaAttributes, type PointerEvent } from "react";
import { peekTopic } from "../app/socket";
import type { Palette } from "./artworkAccent";
import { BANDS, STYLES, type Frame } from "./progressStyles";

/** From the Mac while media plays: 64 log-spaced band levels 0..100, and a running beat count. */
type AudioFrame = { bands: number[]; beat: number } | null;

export type Timing = { playing: boolean; duration: number | null; elapsed: number | null; timestamp: number | null };

const STEP_MS = 1000 / 60;
const STALE_MS = 400;           // no frame for this long: the Mac stopped sending, so fall silent
const IDLE_STEPS = 180;         // after ~3 s paused and settled, stop animating until something changes
const ATTACK = 0.55, RELEASE = 0.09;
const INSET = 8;                // the styles' track runs 8px in from both ends
const DRAG_PX = 8;              // move this far sideways and a touch becomes a seek, not a tap
export const SEEK_HOLD_MS = 2500;      // after letting go, show the new spot until the Mac confirms it

const avg = (bands: Float32Array, a: number, b: number) => {
  let s = 0;
  for (let i = a; i < b; i++) s += bands[i];
  return s / (b - a);
};

function progress(np: Timing, now: number): number {
  if (np.elapsed === null || !np.duration) return 0;
  const drift = np.playing && np.timestamp ? now / 1000 - np.timestamp : 0;
  return Math.max(0, Math.min(1, (np.elapsed + drift) / np.duration));
}

const storageKey = (place: string) => `sidekick.progressStyle.${place}`;
// Last song each page's bar saw. Outside React, so it survives the bar unmounting between songs.
const seenTrack = new Map<string, string>();

function savedStyle(place: string): number {
  try {
    const index = STYLES.findIndex((s) => s.id === localStorage.getItem(storageKey(place)));
    return Math.max(0, index);
  } catch {
    return 0;
  }
}

/** The track's progress bar, drawn in one of the audio-reactive styles.
 *  Drag it sideways to seek; tap it for the next style. Each new song gets a random style. */
export function ProgressVisualizer({ track, timing, palette, place, onScrub, onSeek, ...aria }: {
  track: string;  // identifies the song, to notice when a new one starts
  timing: Timing;
  palette: Palette;
  place: string;
  onScrub: (seconds: number | null) => void;  // while dragging; null if the drag is cancelled
  onSeek: (seconds: number) => void;          // on letting go
} & AriaAttributes) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [styleIndex, setStyleIndex] = useState(() => savedStyle(place));
  const [announce, setAnnounce] = useState(false);
  const live = useRef({ timing, palette });
  live.current = { timing, palette };
  const wake = useRef<() => void>(undefined);
  // Where the playhead is drawn instead of the real position: while dragging (until = Infinity)
  // and briefly after letting go.
  const scrub = useRef<{ p: number; until: number } | null>(null);
  const drag = useRef<{ id: number; x0: number; moved: boolean } | null>(null);
  const dragged = useRef(false);
  const style = STYLES[styleIndex];

  useEffect(() => {
    const canvas = canvasRef.current;
    const x = canvas?.getContext("2d");
    if (!canvas || !x) return;
    const drawer = style.make();
    const bands = new Float32Array(BANDS);
    let w = 0, h = 0, raf = 0, last = 0, idle = 0, visible = false;
    let t = 0, amp = live.current.timing.playing ? 1 : 0, lastBeat: number | undefined;

    const resize = () => {
      const ratio = devicePixelRatio || 1;
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
      x.setTransform(ratio, 0, 0, ratio, 0, 0);
    };

    // One reference frame: smooth the bands toward the Mac's latest levels, then draw.
    const step = (now: number) => {
      const { timing, palette } = live.current;
      const playing = timing.playing;
      const audio = peekTopic<AudioFrame>("audio");
      const fresh = playing && audio.data && now - audio.at < STALE_MS ? audio.data : null;
      t += 1 / 60;
      const beatNow = !!fresh && lastBeat !== undefined && fresh.beat !== lastBeat;
      if (audio.data) lastBeat = audio.data.beat;
      amp += ((playing ? 1 : 0) - amp) * 0.05;
      for (let i = 0; i < BANDS; i++) {
        const target = fresh ? Math.min(1, (fresh.bands[i] ?? 0) / 100) : 0;
        const v = bands[i];
        bands[i] = target > v ? v + (target - v) * ATTACK : v + (target - v) * RELEASE;
      }
      const held = scrub.current && performance.now() < scrub.current.until ? scrub.current.p : null;
      const frame: Frame = {
        w, h, p: held ?? progress(timing, Date.now()), C: palette, t, bands, amp, beatNow, playing,
        bass: avg(bands, 0, 6) * amp, mid: avg(bands, 10, 30) * amp, tre: avg(bands, 36, 64) * amp,
      };
      drawer.draw(x, frame);
      idle = !playing && amp < 0.01 ? idle + 1 : 0;
    };

    const loop = (now: number) => {
      raf = 0;
      if (!visible || !w || idle > IDLE_STEPS) return;
      raf = requestAnimationFrame(loop);
      if (now - last < STEP_MS - 2) return;  // the reference runs at 60 steps a second, on any display
      last = now;
      step(now);
    };

    const start = () => {
      idle = 0;
      if (!raf && visible && w) raf = requestAnimationFrame(loop);
    };
    wake.current = start;

    x.clearRect(0, 0, canvas.width, canvas.height);
    const sizer = new ResizeObserver(() => { resize(); start(); });
    sizer.observe(canvas);
    // Only animate while on screen: Home and Deck are swiped pages.
    const watcher = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      start();
    });
    watcher.observe(canvas);
    return () => {
      cancelAnimationFrame(raf);
      sizer.disconnect();
      watcher.disconnect();
      wake.current = undefined;
    };
  }, [style]);

  // Wake a paused, settled bar when the track, position or colours change.
  useEffect(() => wake.current?.(), [timing.playing, timing.elapsed, timing.duration, palette]);

  // The Mac reported a new position: stop holding the spot we seeked to.
  useEffect(() => {
    if (scrub.current && scrub.current.until !== Infinity) scrub.current = null;
  }, [timing.elapsed, timing.timestamp]);

  useEffect(() => {
    if (!announce) return;
    const id = setTimeout(() => setAnnounce(false), 1400);
    return () => clearTimeout(id);
  }, [announce, styleIndex]);

  const fraction = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(1, (e.clientX - box.left - INSET) / (box.width - 2 * INSET)));
  };

  const onPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    if (!timing.duration || (e.pointerType === "mouse" && e.button !== 0)) return;
    drag.current = { id: e.pointerId, x0: e.clientX, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId || !timing.duration) return;
    if (!d.moved && Math.abs(e.clientX - d.x0) < DRAG_PX) return;
    d.moved = true;
    const p = fraction(e);
    scrub.current = { p, until: Infinity };
    onScrub(p * timing.duration);
    wake.current?.();
  };

  const onPointerUp = (e: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (!d.moved || !timing.duration) return;
    dragged.current = true;  // the click that follows is the end of a drag, not a tap
    const p = fraction(e);
    scrub.current = { p, until: performance.now() + SEEK_HOLD_MS };
    onSeek(p * timing.duration);
    wake.current?.();
  };

  const onPointerCancel = () => {
    if (drag.current?.moved) {
      scrub.current = null;
      onScrub(null);
    }
    drag.current = null;
  };

  const choose = (index: number) => {
    setStyleIndex(index);
    try {
      localStorage.setItem(storageKey(place), STYLES[index].id);
    } catch {
      // Storage unavailable: the choice lasts until reload.
    }
  };

  const next = () => {
    if (dragged.current) {
      dragged.current = false;
      return;
    }
    choose((styleIndex + 1) % STYLES.length);
    setAnnounce(true);
  };

  // A new song (not the one playing when the page opened): a random style other than this one.
  useEffect(() => {
    const last = seenTrack.get(place);
    seenTrack.set(place, track);
    if (last === undefined || last === track) return;
    choose((styleIndex + 1 + Math.floor(Math.random() * (STYLES.length - 1))) % STYLES.length);
  }, [track]);

  return (
    <div className="np-viz">
      <canvas ref={canvasRef} role="progressbar" {...aria} />
      <button type="button" className="np-viz-switch" onClick={next}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove}
        onPointerUp={onPointerUp} onPointerCancel={onPointerCancel}
        aria-label={`Progress style: ${style.name}. Tap for the next style, drag to seek`} />
      <span className={`np-viz-name${announce ? " shown" : ""}`} aria-live="polite">{style.name}</span>
    </div>
  );
}
