import { useEffect, useState } from "react";
import { Icon } from "../app/Icon";
import { sendAction } from "../app/socket";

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
  const drift = np.playing && np.timestamp ? now / 1000 - np.timestamp : 0;
  return Math.max(0, Math.min(np.duration, np.elapsed + drift));
}

function formatPosition(seconds: number): string {
  const whole = Math.floor(seconds);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor(whole / 60) % 60;
  const remainder = String(whole % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${remainder}` : `${minutes}:${remainder}`;
}

export function NowPlaying({ track: np }: { track: Track | null | undefined }) {
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (!np?.playing) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [np?.playing]);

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
          <span>{formatPosition(pos)}</span>
          <div className="np-progress" role="progressbar" aria-label="Playback progress"
            aria-valuetext={`${formatPosition(pos)} of ${formatPosition(np.duration)}`}
            aria-valuenow={Math.round(progress * 100)}>
            <div style={{ width: `${progress * 100}%` }} />
          </div>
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
