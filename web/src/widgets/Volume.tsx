import { useRef, useState } from "react";
import { sendAction, useTopic } from "../app/socket";

type Volume = { level: number; muted: boolean };

const SEND_EVERY_MS = 80;

export function Volume() {
  const vol = useTopic<Volume>("volume");
  const [dragging, setDragging] = useState<number | null>(null);
  const lastSent = useRef(0);
  if (!vol) return null;

  const level = dragging ?? (vol.muted ? 0 : vol.level);

  const onInput = (value: number, final = false) => {
    setDragging(final ? null : value);
    const now = Date.now();
    if (final || now - lastSent.current > SEND_EVERY_MS) {
      lastSent.current = now;
      sendAction("volume.set", { level: value });
    }
  };

  return (
    <div className="volume">
      <button
        className="volume-icon"
        onClick={() => sendAction("volume.mute", { muted: !vol.muted })}
        aria-label={vol.muted ? "Unmute" : "Mute"}
      >
        <SpeakerIcon level={level} />
      </button>
      <input
        aria-label="Mac volume"
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={level}
        style={{ "--fill": `${level * 100}%` } as React.CSSProperties}
        onChange={(e) => onInput(Number(e.target.value))}
        onPointerUp={(e) => onInput(Number(e.currentTarget.value), true)}
      />
      <span className="volume-value" aria-hidden="true">{Math.round(level * 100)}%</span>
    </div>
  );
}

function SpeakerIcon({ level }: { level: number }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" stroke="none" />
      {level === 0 ? (
        <path d="M17 9l5 5m0-5l-5 5" strokeLinecap="round" />
      ) : (
        <>
          <path d="M16 9.5a3.5 3.5 0 010 5" strokeLinecap="round" />
          {level > 0.5 && <path d="M18.5 7a7 7 0 010 10" strokeLinecap="round" />}
        </>
      )}
    </svg>
  );
}
