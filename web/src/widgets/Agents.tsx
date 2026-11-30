import { useEffect, useState } from "react";
import { useTopic } from "../app/socket";
import { formatCountdown } from "../app/time";

type Window = { used: number; resets_at: number | null };
type Quota = { five_hour?: Window; week?: Window; credits?: number; plan?: string; updated?: number };
type Alert = { kind: "permission" | "input" | "done"; message: string; ts: number };
type Session = { id: string; name: string; project: string; status: "working" | "idle"; alert: Alert | null };
export type Agents = Record<"claude" | "codex", { quota: Quota | null; sessions: Session[] }>;

const LABELS = { claude: "Claude Code", codex: "Codex" } as const;
const MAX_SESSIONS = 3;
const resetFmt = new Intl.DateTimeFormat(undefined, { weekday: "short", hour: "numeric", minute: "2-digit", hour12: true });

function QuotaRow({ label, w, now }: { label: string; w?: Window; now: number }) {
  if (!w) return null;
  const resetAt = w.resets_at ? w.resets_at * 1000 : null;
  const expired = resetAt !== null && resetAt <= now;
  const used = expired ? 0 : Math.min(100, Math.max(0, w.used));
  return (
    <div className="quota">
      <div className="quota-head">
        <span>{label}</span>
        <span className="quota-pct">{expired ? "–" : `${w.used}%`}</span>
      </div>
      <div className={`quota-bar ${used >= 80 ? "hot" : ""}`} aria-hidden="true">
        <div style={{ width: `${used}%` }} />
      </div>
      {resetAt !== null && (
        <span className="quota-reset" title={resetFmt.format(resetAt)}>
          {expired ? "Reset" : `Resets in ${formatCountdown(resetAt - now)}`}
        </span>
      )}
    </div>
  );
}

function AgentCard({ agent, data, now }: { agent: keyof typeof LABELS; data: Agents["claude"]; now: number }) {
  const q = data.quota;
  return (
    <section className={`agent agent-${agent}`}>
      <div className="agent-head">
        <h2 className="agent-name"><span className="agent-mark" aria-hidden="true" />{LABELS[agent]}</h2>
        {q?.credits !== undefined && <span className="agent-meta">{q.credits} credits</span>}
      </div>
      <div className="agent-quotas">
        {q?.five_hour || q?.week ? (
          <>
            <QuotaRow label="5 hours" w={q.five_hour} now={now} />
            <QuotaRow label="7 days" w={q.week} now={now} />
          </>
        ) : (
          <div className="agent-empty">No quota data yet</div>
        )}
      </div>
      <ul className="sessions">
        {data.sessions.slice(0, MAX_SESSIONS).map((s) => {
          const state = s.alert ? `alert-${s.alert.kind}` : s.status;
          const note = s.alert?.message || ({ "alert-permission": "Needs approval", "alert-input": "Needs input",
            "alert-done": "Finished", working: "Working", idle: "Idle" } as const)[state];
          return (
            <li key={s.id} className={state}>
              <span className="session-dot" aria-hidden="true" />
              <span className="session-project" title={s.project || s.name}>{s.project || s.name || "Session"}</span>
              <span className="session-note" title={note}>{note}</span>
            </li>
          );
        })}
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
  if (!agents) return <div className="agents-empty">Waiting for agent activity…</div>;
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
  const description = [LABELS[top.agent], top.project, top.alert.message || "Needs attention"].filter(Boolean).join(" · ");
  return (
    <button className="banner" onClick={onOpen} title={description} aria-label={`${description}. Open Dev.`}>
      <span className="banner-dot" />
      <b>{LABELS[top.agent]}</b>
      {top.project && <span className="banner-project">{top.project}</span>}
      <span className="banner-msg">{top.alert.message || "Needs attention"}</span>
      {alerts.length > 1 && <span className="banner-more">+{alerts.length - 1}</span>}
    </button>
  );
}
