// One WebSocket to the Mac. Authenticates with the pairing token and reconnects.

export type Status = "connecting" | "open" | "closed" | "unpaired";
export type Message = { topic: string; data: unknown; ts: number };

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

export function connect(
  onStatus: (s: Status) => void,
  onMessage: (m: Message) => void,
): () => void {
  let ws: WebSocket | null = null;
  let retry = 0;
  let timer: number | undefined;
  let stopped = false;

  const open = () => {
    const token = readToken();
    if (!token) return onStatus("unpaired");
    onStatus("connecting");
    ws = new WebSocket(`ws://${location.host}/ws`);
    ws.onopen = () => ws?.send(JSON.stringify({ type: "auth", token }));
    ws.onmessage = (e) => {
      retry = 0;
      const msg = JSON.parse(e.data) as Message;
      if (msg.topic === "hello") onStatus("open");
      onMessage(msg);
    };
    ws.onclose = () => {
      onStatus("closed");
      if (stopped) return;
      const delay = Math.min(1000 * 2 ** retry++, 15000);
      timer = window.setTimeout(open, delay);
    };
  };

  open();
  return () => {
    stopped = true;
    clearTimeout(timer);
    ws?.close();
  };
}
