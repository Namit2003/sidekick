import { useEffect, useState } from "react";
import { Icon } from "../app/Icon";
import { sendAction, useTopic } from "../app/socket";

type NowPlaying = {
  title: string;
  artist: string;
  album: string;
  playing: boolean;
  duration: number | null;
  elapsed: number | null;
  timestamp: number | null;
  artwork: string | null;
};

function position(np: NowPlaying, now: number): number | null {
  if (np.elapsed === null || !np.duration) return null;
  const drift = np.playing && np.timestamp ? now / 1000 - np.timestamp : 0;
  return Math.min(np.duration, np.elapsed + drift);
}

export function NowPlaying() {
  const np = useTopic<NowPlaying | null>("now_playing");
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
      {progress !== null && (
        <div className="np-progress">
          <div style={{ width: `${progress * 100}%` }} />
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
