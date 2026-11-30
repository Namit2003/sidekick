import { useEffect, useState } from "react";
import { useTopic } from "../app/socket";

type Window = { used: number; resets_at: number | null };
type Quota = { five_hour?: Window; week?: Window; credits?: number; plan?: string; updated?: number };
type Alert = { kind: "permission" | "input" | "done"; message: string; ts: number };
type Session = { id: string; name: string; project: string; status: "working" | "idle"; alert: Alert | null };
export type Agents = Record<"claude" | "codex", { quota: Quota | null; sessions: Session[] }>;

const LABELS = { claude: "Claude Code", codex: "Codex" } as const;
const MAX_SESSIONS = 3;
const timeFmt = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: "short", hour: "numeric" });

function resetsIn(at: number | null, now: number): string {
  if (!at) return "";
  const ms = at * 1000;
  if (ms <= now) return "reset";
  return ms - now < 86400000 ? `resets ${timeFmt.format(ms)}` : `resets ${dayFmt.format(ms)}`;
}

function QuotaRow({ label, w, now }: { label: string; w?: Window; now: number }) {
  if (!w) return null;
  const expired = !!w.resets_at && w.resets_at * 1000 <= now;
  const used = expired ? 0 : w.used;
  const reset = resetsIn(w.resets_at, now);
  return (
    <div className="quota">
      <span className="quota-label">{label}</span>
      <div className={`quota-bar ${used >= 80 ? "hot" : ""}`}>
        <div style={{ width: `${Math.min(100, used)}%` }} />
      </div>
      <span className="quota-pct">{expired ? "–" : `${used}%`}</span>
      <span className="quota-reset" title={reset}>{reset}</span>
    </div>
  );
}

function AgentCard({ agent, data, now }: { agent: keyof typeof LABELS; data: Agents["claude"]; now: number }) {
  const q = data.quota;
  return (
    <section className={`panel agent agent-${agent}`}>
      <div className="agent-head">
        <h2 className="agent-name"><span className="agent-mark" aria-hidden="true" />{LABELS[agent]}</h2>
        {q?.credits !== undefined && <span className="agent-meta">{q.credits} credits</span>}
      </div>
      {q ? (
        <>
          <QuotaRow label="5h" w={q.five_hour} now={now} />
          <QuotaRow label="Week" w={q.week} now={now} />
        </>
      ) : (
        <div className="agent-empty">No quota data yet</div>
      )}
      <ul className="sessions">
        {data.sessions.slice(0, MAX_SESSIONS).map((s) => (
          <li key={s.id} className={s.alert ? `alert-${s.alert.kind}` : s.status}>
            <span className="session-dot" />
            <span className="session-project" title={s.project || s.name}>{s.project || s.name || "Session"}</span>
            <span className="session-note" title={s.alert?.message}>{s.alert ? s.alert.message : s.status === "working" ? "Working" : "Idle"}</span>
          </li>
        ))}
        {data.sessions.length === 0 && <li className="agent-empty">No active sessions</li>}
      </ul>
    </section>
  );
}

export function AgentsPanel() {
  const agents = useTopic<Agents>("agents");
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);
  if (!agents) return <div className="panel agents-empty">Waiting for agent activity…</div>;
  return (
    <div className="agents">
      <AgentCard agent="claude" data={agents.claude} now={now} />
      <AgentCard agent="codex" data={agents.codex} now={now} />
    </div>
  );
}

/** The newest permission/input alert across agents, shown on every page. */
export function AlertBanner({ onOpen, hidden }: { onOpen: () => void; hidden: boolean }) {
  const agents = useTopic<Agents>("agents");
  if (!agents || hidden) return null;
  const alerts = (["claude", "codex"] as const).flatMap((a) =>
    agents[a].sessions
      .filter((s) => s.alert && s.alert.kind !== "done")
      .map((s) => ({ agent: a, project: s.project, alert: s.alert! })),
  );
  if (!alerts.length) return null;
  const top = alerts.sort((x, y) => y.alert.ts - x.alert.ts)[0];
  return (
    <button className="banner" onClick={onOpen}>
      <span className="banner-dot" />
      <b>{LABELS[top.agent]}</b>
      {top.project && <span className="banner-project">{top.project}</span>}
      <span className="banner-msg">{top.alert.message}</span>
      {alerts.length > 1 && <span className="banner-more">+{alerts.length - 1}</span>}
    </button>
  );
}
