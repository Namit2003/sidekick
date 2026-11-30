import { useEffect, useState } from "react";

let latest: { source: string; color: Promise<string | undefined> } | undefined;

async function sampleArtwork(source: string): Promise<string | undefined> {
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
  for (let i = 0; i < pixels.length; i += 4) {
    const [r, g, b, alpha] = pixels.subarray(i, i + 4);
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    const score = (chroma * chroma * alpha) / 255;
    red += r * score;
    green += g * score;
    blue += b * score;
    weight += score;
  }
  if (weight < 400) return undefined;
  const rgb = [red, green, blue].map((channel) => Math.round(channel / weight));
  return Math.max(...rgb) - Math.min(...rgb) < 18 ? undefined : `rgb(${rgb.join(" ")})`;
}

export function useArtworkAccent(source: string | null | undefined): string | undefined {
  const [loaded, setLoaded] = useState<{ source: string; color: string | undefined }>();

  useEffect(() => {
    if (!source) return;
    if (latest?.source !== source) {
      latest = { source, color: sampleArtwork(source).catch(() => undefined) };
    }
    let active = true;
    void latest.color.then((color) => {
      if (active) setLoaded({ source, color });
    });
    return () => { active = false; };
  }, [source]);

  return loaded && loaded.source === source ? loaded.color : undefined;
}
