import { useEffect, useState } from "react";
import { Icon } from "../app/Icon";
import { sendAction } from "../app/socket";
import type { Palette } from "./artworkAccent";
import { ProgressVisualizer, SEEK_HOLD_MS } from "./ProgressVisualizer";

export type Track = {
  title: string;
  artist: string;
  album: string;
  playing: boolean;
  duration: number | null;
  elapsed: number | null;
  timestamp: number | null;
  artwork: string | null;
};

function position(np: Track, now: number): number | null {
  if (np.elapsed === null || !np.duration) return null;
  // `now` ticks once a second, so it can be just before a fresh timestamp: never count backwards.
  const drift = np.playing && np.timestamp ? Math.max(0, now / 1000 - np.timestamp) : 0;
  return Math.max(0, Math.min(np.duration, np.elapsed + drift));
}

function formatPosition(seconds: number): string {
  const whole = Math.floor(seconds);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor(whole / 60) % 60;
  const remainder = String(whole % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${remainder}` : `${minutes}:${remainder}`;
}

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

export function NowPlaying({ track: np, palette, place }: {
  track: Track | null | undefined;
  palette: Palette;
  place: string;
}) {
  const [now, setNow] = useState(Date.now());
  // Seconds shown while dragging the bar, and after letting go until the Mac reports the new position.
  const [scrub, setScrub] = useState<number | null>(null);

  useEffect(() => {
    if (!np?.playing) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [np?.playing]);

  useEffect(() => setScrub(null), [np?.elapsed, np?.timestamp]);

  const seek = (seconds: number) => {
    setScrub(seconds);
    sendAction("media.seek", { position: seconds });
    setTimeout(() => setScrub((s) => (s === seconds ? null : s)), SEEK_HOLD_MS);
  };

  if (!np) return <p className="np-empty">{np === null ? "Nothing playing" : "Waiting for media…"}</p>;
  const pos = position(np, now);
  const progress = pos !== null && np.duration ? pos / np.duration : null;

  return (
    <div className="np">
      <div className="np-row">
        {np.artwork ? (
          <img className="np-art" src={np.artwork} alt="" />
        ) : (
          <span className="np-art np-art-fallback"><Icon name="music" size={21} /></span>
        )}
        <div className="np-info">
          <div className="np-title" title={np.title}>{np.title}</div>
          <div className="np-artist" title={np.artist}>{np.artist}</div>
        </div>
        <div className="np-controls">
          <button onClick={() => sendAction("media.prev")} aria-label="Previous track">
            <TransportIcon d="M6 6h2v12H6zM9.5 12L18 6v12z" />
          </button>
          <button className="np-play" onClick={() => sendAction("media.toggle")} aria-label={np.playing ? "Pause" : "Play"}>
            <TransportIcon d={np.playing ? "M7 5h4v14H7zM13 5h4v14h-4z" : "M8 5v14l11-7z"} />
          </button>
          <button onClick={() => sendAction("media.next")} aria-label="Next track">
            <TransportIcon d="M16 6h2v12h-2zM6 18l8.5-6L6 6z" />
          </button>
        </div>
      </div>
      {progress !== null && pos !== null && np.duration !== null && (
        <div className="np-timeline">
          <span>{formatPosition(scrub ?? pos)}</span>
          {reducedMotion ? (
            <div className="np-progress" role="progressbar" aria-label="Playback progress"
              aria-valuetext={`${formatPosition(pos)} of ${formatPosition(np.duration)}`}
              aria-valuenow={Math.round(progress * 100)}>
              <div style={{ width: `${progress * 100}%` }} />
            </div>
          ) : (
            <ProgressVisualizer track={`${np.title}\n${np.artist}\n${np.album}`} timing={np} palette={palette}
              place={place} onScrub={setScrub} onSeek={seek}
              aria-label="Playback progress"
              aria-valuetext={`${formatPosition(pos)} of ${formatPosition(np.duration)}`}
              aria-valuenow={Math.round(progress * 100)} />
          )}
          <span>{formatPosition(np.duration)}</span>
        </div>
      )}
    </div>
  );
}

function TransportIcon({ d }: { d: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
      <path d={d} />
    </svg>
  );
}
