import type { CSSProperties } from "react";
import { useTopic } from "../app/socket";
import { NowPlaying, type Track } from "./NowPlaying";
import { Volume } from "./Volume";
import { useArtworkAccent } from "./artworkAccent";

/** `place` names the page, so Home and Deck each remember their own progress style. */
export function MediaPanel({ place }: { place: "home" | "deck" }) {
  const track = useTopic<Track | null>("now_playing");
  const { tone, palette } = useArtworkAccent(track?.artwork);
  return (
    <section className="media-panel" style={tone ? { "--artwork-tone": tone } as CSSProperties : undefined}>
      <h2 className="panel-title">Now playing</h2>
      <NowPlaying track={track} palette={palette} place={place} />
      <Volume />
    </section>
  );
}
