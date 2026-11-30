import { sendAction, useTopic } from "../app/socket";
import { NowPlaying } from "../widgets/NowPlaying";
import { Volume } from "../widgets/Volume";

type App = { id: string; name: string; icon: string };
type Mic = { available: boolean; muted: boolean };

export function Deck() {
  const apps = useTopic<App[]>("apps") ?? [];
  const shortcuts = useTopic<string[]>("shortcuts") ?? [];
  const mic = useTopic<Mic>("mic");

  return (
    <div className="deck">
      <div className="deck-apps">
        {apps.map((a) => (
          <button key={a.id} className="app" onClick={() => sendAction("app.open", { id: a.id })}>
            <img src={`data:image/png;base64,${a.icon}`} alt="" />
            <span>{a.name}</span>
          </button>
        ))}
        {apps.length === 0 && <div className="deck-empty">Add apps under "deck" in config.json</div>}
      </div>
      <div className="deck-side">
        <NowPlaying />
        <Volume />
        <div className="deck-keys">
          {mic?.available && (
            <button
              className={`key ${mic.muted ? "key-on" : ""}`}
              onClick={() => sendAction("mic.mute", { muted: !mic.muted })}
            >
              <MicIcon muted={mic.muted} />
              <span>{mic.muted ? "Mic off" : "Mic on"}</span>
            </button>
          )}
          <button className="key" onClick={() => sendAction("screen.lock")}>
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="5" y="11" width="14" height="10" rx="2" fill="currentColor" stroke="none" />
              <path d="M8 11V8a4 4 0 018 0v3" />
            </svg>
            <span>Lock</span>
          </button>
        </div>
        {shortcuts.length > 0 && (
          <div className="deck-shortcuts">
            {shortcuts.map((name) => (
              <button key={name} onClick={() => sendAction("shortcut.run", { name })}>
                {name}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function MicIcon({ muted }: { muted: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" stroke="none" />
      <path d="M5.5 11a6.5 6.5 0 0013 0M12 17.5V21" />
      {muted && <path d="M4 4l16 16" />}
    </svg>
  );
}
