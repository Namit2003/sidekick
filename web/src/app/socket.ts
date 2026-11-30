// One WebSocket to the Mac: authenticates with the pairing token, keeps the latest
// value per topic for widgets, sends actions, and reconnects with backoff.

import { useSyncExternalStore } from "react";

export type Status = "connecting" | "open" | "closed" | "unpaired";
type Message = { topic: string; data: unknown; ts: number };

const TOKEN_KEY = "sidekick.token";

/** Read `#token=...` from the URL (set by the Mac over adb), store it, and clean the URL. */
export function takeTokenFromUrl(): void {
  const match = location.hash.match(/token=([\w-]+)/);
  if (!match) return;
  try {
    localStorage.setItem(TOKEN_KEY, match[1]);
  } catch {
    // Storage unavailable: the token will come again on the next adb open.
  }
  history.replaceState(null, "", location.pathname);
}

function readToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

// --- store ---
const latest = new Map<string, unknown>();
let status: Status = "connecting";
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useTopic<T>(topic: string): T | undefined {
  return useSyncExternalStore(subscribe, () => latest.get(topic) as T | undefined);
}

export function useStatus(): Status {
  return useSyncExternalStore(subscribe, () => status);
}

// --- updates ---
/** The installed app can keep an old cached page; reload once when the Mac has a newer build. */
function reloadIfOutdated(build: string | undefined): void {
  const mine = document.querySelector<HTMLScriptElement>("script[type=module]")?.getAttribute("src");
  if (!build || !mine || build === mine) return;
  try {
    if (sessionStorage.getItem("sidekick.reloaded") === build) return; // avoid a reload loop
    sessionStorage.setItem("sidekick.reloaded", build);
  } catch {
    return;
  }
  location.replace(`/?v=${encodeURIComponent(build)}`);
}

// --- connection ---
let ws: WebSocket | null = null;

export function sendAction(id: string, args: Record<string, unknown> = {}): void {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "action", id, args }));
}

export function connect(): () => void {
  let retry = 0;
  let timer: number | undefined;
  let stopped = false;
  const setStatus = (s: Status) => {
    status = s;
    notify();
  };

  const open = () => {
    const token = readToken();
    if (!token) return setStatus("unpaired");
    setStatus("connecting");
    const sock = new WebSocket(`ws://${location.host}/ws`);
    ws = sock;
    sock.onopen = () => sock.send(JSON.stringify({ type: "auth", token }));
    sock.onmessage = (e) => {
      const msg = JSON.parse(e.data) as Message;
      if (msg.topic === "hello") {
        reloadIfOutdated((msg.data as { build?: string }).build);
        retry = 0;
        return setStatus("open");
      }
      latest.set(msg.topic, msg.data);
      notify();
    };
    sock.onclose = () => {
      if (ws === sock) ws = null;
      setStatus("closed");
      if (stopped) return;
      timer = window.setTimeout(open, Math.min(1000 * 2 ** retry++, 15000));
    };
  };

  open();
  return () => {
    stopped = true;
    clearTimeout(timer);
    ws?.close();
  };
}
