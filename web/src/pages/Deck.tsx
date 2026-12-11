import { sendAction, useTopic } from "../app/socket";
import { Icon } from "../app/Icon";
import { MediaPanel } from "../widgets/MediaPanel";

type App = { id: string; name: string; icon: string };
type Mic = { available: boolean; muted: boolean };

export function Deck() {
  const apps = useTopic<App[]>("apps") ?? [];
  const shortcuts = useTopic<string[]>("shortcuts") ?? [];
  const mic = useTopic<Mic>("mic");

  return (
    <div className="deck">
      <section className="launcher">
        <h2 className="panel-title">Mac apps</h2>
        <div className="deck-apps">
          {apps.map((a) => (
            <button key={a.id} className="app" onClick={() => sendAction("app.open", { id: a.id })} title={a.name}>
              <img src={`data:image/png;base64,${a.icon}`} alt="" />
              <span>{a.name}</span>
            </button>
          ))}
          {apps.length === 0 && <div className="deck-empty">Add apps to the deck in config.json.</div>}
        </div>
      </section>
      <div className="deck-side">
        <MediaPanel place="deck" />
        <section className="deck-actions">
          <h2 className="panel-title">Mac controls</h2>
          <div className="deck-keys">
            {mic?.available && (
              <button
                className={`key ${mic.muted ? "key-on" : ""}`}
                aria-label="Mute microphone"
                aria-pressed={mic.muted}
                onClick={() => sendAction("mic.mute", { muted: !mic.muted })}
              >
                <MicIcon muted={mic.muted} />
                <span>{mic.muted ? "Mic off" : "Mic on"}</span>
              </button>
            )}
            <button className="key" onClick={() => sendAction("screen.lock")}>
              <Icon name="lock" size={21} />
              <span>Lock screen</span>
            </button>
          </div>
          {shortcuts.length > 0 && (
            <div className="deck-shortcuts">
              {shortcuts.map((name) => (
                <button key={name} title={name} onClick={() => sendAction("shortcut.run", { name })}>
                  <Icon name="shortcut" size={16} />
                  <span>{name}</span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function MicIcon({ muted }: { muted: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
      <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" stroke="none" />
      <path d="M5.5 11a6.5 6.5 0 0013 0M12 17.5V21" />
      {muted && <path d="M4 4l16 16" />}
    </svg>
  );
}
