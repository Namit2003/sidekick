import type { CSSProperties } from "react";
import { useTopic } from "../app/socket";
import { NowPlaying, type Track } from "./NowPlaying";
import { Volume } from "./Volume";
import { useArtworkAccent } from "./artworkAccent";

export function MediaPanel() {
  const track = useTopic<Track | null>("now_playing");
  const color = useArtworkAccent(track?.artwork);
  return (
    <section className="media-panel" style={color ? { "--artwork-tone": color } as CSSProperties : undefined}>
      <h2 className="panel-title">Now playing</h2>
      <NowPlaying track={track} />
      <Volume />
    </section>
  );
}
