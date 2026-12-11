import { useEffect, useState } from "react";

export type RGB = readonly [number, number, number];
/** [main, second, dark], like the reference's per-song palette. */
export type Palette = readonly [RGB, RGB, RGB];
type Colors = { tone: string; palette: Palette };

/** Used when the artwork is missing or grey: Sidekick's own green with a blue partner. */
export const DEFAULT_PALETTE: Palette = [[143, 208, 180], [127, 168, 224], [29, 58, 48]];

let latest: { source: string; colors: Promise<Colors | undefined> } | undefined;

const HUES = 12;

async function sampleArtwork(source: string): Promise<Colors | undefined> {
  if (!source.startsWith("data:image/")) return undefined;
  const image = new Image();
  image.src = source;
  await image.decode();

  const size = 20;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) return undefined;
  context.drawImage(image, 0, 0, size, size);
  const pixels = context.getImageData(0, 0, size, size).data;

  let red = 0, green = 0, blue = 0, weight = 0;
  const buckets = Array.from({ length: HUES }, () => ({ r: 0, g: 0, b: 0, w: 0 }));
  for (let i = 0; i < pixels.length; i += 4) {
    const [r, g, b, alpha] = pixels.subarray(i, i + 4);
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    const score = (chroma * chroma * alpha) / 255;
    red += r * score;
    green += g * score;
    blue += b * score;
    weight += score;
    if (chroma > 0) {
      const bucket = buckets[Math.floor(hue([r, g, b]) / (360 / HUES)) % HUES];
      bucket.r += r * score;
      bucket.g += g * score;
      bucket.b += b * score;
      bucket.w += score;
    }
  }
  if (weight < 400) return undefined;
  const rgb = [red, green, blue].map((channel) => Math.round(channel / weight));
  if (Math.max(...rgb) - Math.min(...rgb) < 18) return undefined;
  return { tone: `rgb(${rgb.join(" ")})`, palette: paletteFrom(buckets) };
}

/** Main colour = heaviest hue; second = heaviest clearly different hue (or a neighbour of the main). */
function paletteFrom(buckets: { r: number; g: number; b: number; w: number }[]): Palette {
  const order = buckets.map((bucket, index) => ({ ...bucket, index })).sort((a, b) => b.w - a.w);
  const mean = (b: (typeof order)[number]): RGB => [b.r / b.w, b.g / b.w, b.b / b.w];
  const main = order[0];
  const apart = (i: number) => Math.min(Math.abs(i - main.index), HUES - Math.abs(i - main.index));
  const second = order.find((b) => apart(b.index) >= 2 && b.w >= main.w * 0.08);
  const [h, s] = hsl(mean(main));
  return [
    vivid(mean(main)),
    second ? vivid(mean(second)) : fromHsl((h + 40) % 360, Math.max(s, 0.5), 0.62),
    fromHsl(h, Math.max(s, 0.4), 0.18),
  ];
}

/** Bright enough to read on the dark card, whatever the artwork. */
function vivid(color: RGB): RGB {
  const [h, s, l] = hsl(color);
  return fromHsl(h, Math.max(s, 0.45), Math.min(0.72, Math.max(0.58, l)));
}

function hue(color: RGB): number {
  return hsl(color)[0];
}

function hsl([r, g, b]: RGB): [number, number, number] {
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const max = Math.max(R, G, B), min = Math.min(R, G, B), d = max - min;
  const l = (max + min) / 2;
  if (d === 0) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === R ? ((G - B) / d + 6) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return [h * 60, s, l];
}

function fromHsl(h: number, s: number, l: number): RGB {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x]
    : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

function useArtworkColors(source: string | null | undefined): Colors | undefined {
  const [loaded, setLoaded] = useState<{ source: string; colors: Colors | undefined }>();

  useEffect(() => {
    if (!source) return;
    if (latest?.source !== source) {
      latest = { source, colors: sampleArtwork(source).catch(() => undefined) };
    }
    let active = true;
    void latest.colors.then((colors) => {
      if (active) setLoaded({ source, colors });
    });
    return () => { active = false; };
  }, [source]);

  return loaded && loaded.source === source ? loaded.colors : undefined;
}

/** The artwork's tone for the media panel, and a palette for the progress visualizer. */
export function useArtworkAccent(source: string | null | undefined): { tone?: string; palette: Palette } {
  const colors = useArtworkColors(source);
  return { tone: colors?.tone, palette: colors?.palette ?? DEFAULT_PALETTE };
}
