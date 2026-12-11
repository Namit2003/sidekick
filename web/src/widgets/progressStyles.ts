// Audio-reactive progress bars, ported from a reference design.
// Every constant (smoothing, spring, particles, sizes, alphas) is the intended look.
// Each style keeps its own state, so each canvas makes its own.

import type { Palette, RGB } from "./artworkAccent";

export const BANDS = 64;

/** One 60 Hz step of everything a style reads. */
export type Frame = {
  w: number;              // canvas size in CSS pixels
  h: number;
  p: number;              // progress 0..1
  C: Palette;             // [main, second, dark]
  t: number;              // seconds, advanced 1/60 per step
  bands: Float32Array;    // BANDS smoothed levels 0..1, low to high
  bass: number;           // band averages, scaled by amp
  mid: number;
  tre: number;
  amp: number;            // eases to 1 while playing, 0 when paused (calm state)
  beatNow: boolean;
  playing: boolean;
};

export interface ProgressStyle {
  draw(x: CanvasRenderingContext2D, f: Frame): void;
}

const L = 8;                               // inset at both ends
const TRACK = "rgba(255,255,255,0.12)";
const rgba = ([r, g, b]: RGB, a: number) => `rgba(${r},${g},${b},${a})`;
const band = (f: Frame, p: number) => f.bands[Math.max(0, Math.min(BANDS - 1, Math.floor(p * BANDS)))];

/** Playhead knob: white dot with a palette halo (r + 5, alpha 0.25). Radius grows with bass. */
function head(x: CanvasRenderingContext2D, px: number, cy: number, col: RGB, r: number) {
  x.fillStyle = rgba(col, 0.25);
  x.beginPath();
  x.arc(px, cy, r + 5, 0, 7);
  x.fill();
  x.fillStyle = "#ffffff";
  x.beginPath();
  x.arc(px, cy, r, 0, 7);
  x.fill();
}

function unplayedTrack(x: CanvasRenderingContext2D, from: number, to: number, cy: number, width: number) {
  x.strokeStyle = TRACK;
  x.lineWidth = width;
  x.beginPath();
  x.moveTo(from, cy);
  x.lineTo(to, cy);
  x.stroke();
}

// ===== 1. ELASTIC STRING =====
// 120-node string, pinned at 0 and the playhead. A beat plucks a random played node (10 + bass*14 px);
// treble randomly adds small plucks. 3 substeps: tension 0.35, restoring 0.004, damping 0.992.
// Strokes: wide 7px palette[1] @0.18 under thin 3px palette[0]. Unplayed: 3px white @0.12.
// Pluck sizes are for the reference's 70px canvas, so they scale with the canvas height.
const SN = 120;
class Elastic implements ProgressStyle {
  private sy = new Float32Array(SN);
  private sv = new Float32Array(SN);

  draw(x: CanvasRenderingContext2D, f: Frame) {
    const { w, h, p, C, bass, tre } = f;
    const { sy, sv } = this;
    const cy = h / 2, R = w - L, px = L + p * (R - L), scale = h / 70;
    x.clearRect(0, 0, w, h);
    const lastN = Math.max(2, Math.floor(p * (SN - 1)));
    if (f.beatNow) {
      const k = Math.floor(Math.random() * lastN);
      sy[k] += (Math.random() < 0.5 ? -1 : 1) * (10 + bass * 14) * scale;
    }
    if (f.playing && Math.random() < tre * 0.25) {
      const k = Math.floor(Math.random() * lastN);
      sy[k] += (Math.random() - 0.5) * 8 * scale;
    }
    for (let st = 0; st < 3; st++) {
      for (let i = 1; i < lastN; i++) {
        sv[i] += (sy[i - 1] + sy[i + 1] - 2 * sy[i]) * 0.35 - sy[i] * 0.004;
        sv[i] *= 0.992;
      }
      for (let i = 1; i < lastN; i++) sy[i] += sv[i];
      sy[0] = 0;
      sy[lastN] = 0;
      for (let i = lastN; i < SN; i++) { sy[i] = 0; sv[i] = 0; }
    }
    x.lineCap = "round";
    unplayedTrack(x, px, R, cy, 3);
    for (const [col, lw, a] of [[C[1], 7, 0.18], [C[0], 3, 1]] as const) {
      x.strokeStyle = rgba(col, a);
      x.lineWidth = lw;
      x.beginPath();
      for (let i = 0; i <= lastN; i++) {
        const X = L + (i / (SN - 1)) * (R - L);
        if (i) x.lineTo(X, cy + sy[i]);
        else x.moveTo(X, cy + sy[i]);
      }
      x.stroke();
    }
    head(x, px, cy, C[0], 5 + bass * 3);
  }
}

// ===== 2. LIQUID RIBBONS =====
// 3 filled ribbons (bass, mid, treble). Amplitude 2 + energy*(h*0.36).
// Top edge |sin(X*f - t*s + ph)|, bottom edge |sin(X*f*1.3 + t*s*0.8 + ph)| * 0.8.
// Tapered 30px at both ends of the played part.
class Liquid implements ProgressStyle {
  draw(x: CanvasRenderingContext2D, f: Frame) {
    const { w, h, p, C, t } = f;
    const cy = h / 2, R = w - L, px = L + p * (R - L);
    x.clearRect(0, 0, w, h);
    x.lineCap = "butt";
    unplayedTrack(x, px, R, cy, 3);
    // [color, energy, freq, speed, phase, alpha]; the bass ribbon draws in palette[0] @0.3.
    const layers = [
      [C[0], f.bass, 0.035, 2.2, 0.0, 0.6],
      [C[1], f.mid, 0.07, 4.5, 1.7, 0.55],
      [C[0], f.tre, 0.13, 7, 3.1, 0.75],
    ] as const;
    for (const [col, e, fq, sp, ph, a] of layers) {
      const A0 = 2 + e * (h * 0.36);
      x.fillStyle = rgba(col, a * 0.5);
      x.beginPath();
      x.moveTo(L, cy);
      for (let X = L; X <= px; X += 2) {
        const tp = Math.min(1, (X - L) / 30) * Math.min(1, (px - X) / 30);
        x.lineTo(X, cy - Math.abs(Math.sin(X * fq - t * sp + ph)) * A0 * tp - 1.5);
      }
      for (let X = px; X >= L; X -= 2) {
        const tp = Math.min(1, (X - L) / 30) * Math.min(1, (px - X) / 30);
        x.lineTo(X, cy + Math.abs(Math.sin(X * fq * 1.3 + t * sp * 0.8 + ph)) * A0 * tp * 0.8 + 1.5);
      }
      x.closePath();
      x.fill();
    }
    head(x, px, cy, C[0], 5 + f.bass * 3);
  }
}

// ===== 3. SPARK TRAIL =====
// Particles spawn at the playhead: energy*6 per frame, +18 on a beat. They fly backward at
// vx -(0.6..3.2)*(0.6+energy); vy spread grows with energy and beats. Life 1 -> 0 at 0.016/frame.
// Colors palette[0]/[1]. Played bar: palette[0], width 3 + bass*3, over the full dim track.
type Spark = { x: number; y: number; vx: number; vy: number; l: number; r: number; c: RGB };
class Sparks implements ProgressStyle {
  private parts: Spark[] = [];

  draw(x: CanvasRenderingContext2D, f: Frame) {
    const { w, h, p, C, bass, beatNow } = f;
    const cy = h / 2, R = w - L, px = L + p * (R - L);
    x.clearRect(0, 0, w, h);
    x.lineCap = "butt";
    unplayedTrack(x, L, R, cy, 3);
    const energy = bass * 0.6 + f.mid * 0.4;
    if (f.playing) {
      const nn = Math.floor(energy * 6 + (beatNow ? 18 : 0));
      for (let i = 0; i < nn; i++) {
        this.parts.push({
          x: px, y: cy,
          vx: -(0.6 + Math.random() * 2.6) * (0.6 + energy),
          vy: (Math.random() - 0.5) * (1 + energy * 3 + (beatNow ? 3 : 0)),
          l: 1, r: 0.8 + Math.random() * 2, c: C[Math.floor(Math.random() * 2)],
        });
      }
    }
    this.parts = this.parts.filter((q) => (q.l -= 0.016) > 0 && q.x > L - 4);
    for (const q of this.parts) {
      q.x += q.vx;
      q.y += q.vy;
      q.vy *= 0.95;
      q.vx *= 0.99;
      x.fillStyle = rgba(q.c, q.l * 0.9);
      x.beginPath();
      x.arc(q.x, q.y, q.r * q.l + 0.3, 0, 7);
      x.fill();
    }
    x.strokeStyle = rgba(C[0], 1);
    x.lineWidth = 3 + bass * 3;
    x.beginPath();
    x.moveTo(L, cy);
    x.lineTo(px, cy);
    x.stroke();
    head(x, px, cy, C[1], 5 + bass * 4);
  }
}

// ===== 4. SKYLINE REFLECTION =====
// 96 bars across the full width, baseline at 62% height. Played bars palette[0], tall ones (>60%)
// palette[1]; unplayed white @0.16. Reflection below the baseline at 40% height, alpha 0.22
// (played) / 0.05. Peak caps on played bars, white @0.8, gravity 0.05/frame. White 2px playhead line.
const NB = 96;
class Skyline implements ProgressStyle {
  private pk = new Float32Array(NB);
  private pkv = new Float32Array(NB);

  draw(x: CanvasRenderingContext2D, f: Frame) {
    const { w, h, p, C, amp } = f;
    const { pk, pkv } = this;
    const R = w - L, gw = (R - L) / NB, base = h * 0.62;
    x.clearRect(0, 0, w, h);
    for (let i = 0; i < NB; i++) {
      const v = (3 + band(f, i / NB) * (base - 8)) * amp + 2 * (1 - amp);
      if (v > pk[i]) { pk[i] = v; pkv[i] = 0; }
      else { pkv[i] += 0.05; pk[i] = Math.max(0, pk[i] - pkv[i]); }
      const played = i / NB < p, X = L + i * gw;
      x.fillStyle = played ? rgba(v > base * 0.6 ? C[1] : C[0], 1) : "rgba(255,255,255,0.16)";
      x.fillRect(X + 0.5, base - v, gw - 1.2, v);
      x.fillStyle = played ? rgba(C[0], 0.22) : "rgba(255,255,255,0.05)";
      x.fillRect(X + 0.5, base + 2, gw - 1.2, v * 0.4);
      if (played) {
        x.fillStyle = "rgba(255,255,255,0.8)";
        x.fillRect(X + 0.5, base - pk[i] - 3, gw - 1.2, 1.5);
      }
    }
    x.fillStyle = "#ffffff";
    x.fillRect(L + p * (R - L) - 1, 2, 2, h - 4);
  }
}

// ===== 5. SCOPE TRAIL =====
// Afterimage: the played side fades by 0.28 each frame instead of clearing. (The reference paints
// its card colour at alpha 0.28; fading to transparent gives the same trail on any panel tint.)
// Waveform = bass/mid/treble sines (0.05/0.21/0.63 spatial, -5/+9/-17 temporal), height h*0.42,
// tapered 16px.
class Scope implements ProgressStyle {
  draw(x: CanvasRenderingContext2D, f: Frame) {
    const { w, h, p, C, t, bass, mid, tre } = f;
    const cy = h / 2, R = w - L, px = L + p * (R - L);
    x.globalCompositeOperation = "destination-out";
    x.fillStyle = "rgba(0,0,0,0.28)";
    x.fillRect(0, 0, w, h);
    x.globalCompositeOperation = "source-over";
    x.clearRect(px + 1, 0, w, h);
    x.lineCap = "butt";
    unplayedTrack(x, px, R, cy, 2);
    x.strokeStyle = rgba(C[0], 1);
    x.lineWidth = 1.8;
    x.beginPath();
    for (let X = L; X <= px; X += 1.5) {
      const tp = Math.min(1, (X - L) / 16) * Math.min(1, (px - X) / 16);
      const y = (Math.sin(X * 0.05 - t * 5) * bass * 0.9 + Math.sin(X * 0.21 + t * 9) * mid * 0.5
        + Math.sin(X * 0.63 - t * 17) * tre * 0.35) * h * 0.42 * tp;
      if (X === L) x.moveTo(X, cy + y);
      else x.lineTo(X, cy + y);
    }
    x.stroke();
    head(x, px, cy, C[1], 4 + bass * 3);
  }
}

export const STYLES = [
  { id: "elastic", name: "Elastic string", make: () => new Elastic() },
  { id: "liquid", name: "Liquid ribbons", make: () => new Liquid() },
  { id: "sparks", name: "Spark trail", make: () => new Sparks() },
  { id: "skyline", name: "Skyline reflection", make: () => new Skyline() },
  { id: "scope", name: "Scope trail", make: () => new Scope() },
] as const;
