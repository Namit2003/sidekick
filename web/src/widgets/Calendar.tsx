import { useEffect, useState } from "react";
import { useTopic } from "../app/socket";
import { formatCountdown } from "../app/time";

type Event = {
  title: string;
  start: number;
  end: number;
  all_day: boolean;
  calendar: string;
  color: string;
};

const MAX_SHOWN = 3;
const timeFmt = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", hour12: true });
const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: "short" });

function localDay(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
}

function when(e: Event, now: Date) {
  const start = new Date(e.start * 1000);
  const remaining = start.getTime() - now.getTime();
  const days = (localDay(start) - localDay(now)) / 86_400_000;
  const day = days <= 0 ? "Today" : days === 1 ? "Tomorrow" : dayFmt.format(start);
  if (e.all_day) return { relative: day, detail: "All day", ongoing: false };
  if (remaining <= 0) {
    return { relative: "Now", detail: `Until ${timeFmt.format(e.end * 1000)}`, ongoing: true };
  }
  return {
    relative: days === 0 || remaining < 3_600_000 ? `In ${formatCountdown(remaining)}` : day,
    detail: timeFmt.format(start),
    ongoing: false,
  };
}

export function Calendar() {
  const events = useTopic<Event[]>("calendar");
  const denied = useTopic<null>("calendar_denied") !== undefined;
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(id);
  }, []);

  if (denied) return <div className="calendar-empty">Calendar access denied</div>;
  if (!events) return <div className="calendar-empty">Waiting for calendar…</div>;

  const upcoming = events.filter((e) => e.end * 1000 > now.getTime()).slice(0, MAX_SHOWN);
  if (!upcoming.length) return <div className="calendar-empty">No upcoming events</div>;

  return (
    <ul className="calendar">
      {upcoming.map((e) => {
        const { relative, detail, ongoing } = when(e, now);
        return (
          <li key={`${e.start}-${e.title}`} className={ongoing ? "now" : ""}>
            <span className="cal-dot" style={{ color: e.color }} aria-hidden="true" />
            <span className="cal-event">
              <span className="cal-title" title={e.title}>{e.title}</span>
              <span className="cal-detail">{detail}</span>
            </span>
            <span className="cal-when">{relative}</span>
          </li>
        );
      })}
    </ul>
  );
}
