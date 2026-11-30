import { useEffect, useState } from "react";
import { useTopic } from "../app/socket";

type Event = {
  title: string;
  start: number;
  end: number;
  all_day: boolean;
  calendar: string;
  color: string;
};

const MAX_SHOWN = 3;
const timeFmt = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: "short" });

function when(e: Event, now: Date): string {
  const start = new Date(e.start * 1000);
  const dayDiff = Math.round(
    (new Date(start).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86400000,
  );
  const day = dayDiff <= 0 ? "" : `${dayFmt.format(start)} `;
  if (e.all_day) return dayDiff <= 0 ? "Today" : dayDiff === 1 ? "Tomorrow" : day.trim();
  if (e.start * 1000 <= now.getTime()) return "Now";
  return day + timeFmt.format(start);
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
        const time = when(e, now);
        return (
          <li key={`${e.start}-${e.title}`} className={time === "Now" ? "now" : ""}>
            <span className="cal-dot" style={{ background: e.color }} aria-hidden="true" />
            <span className="cal-when" title={time}>{time}</span>
            <span className="cal-title" title={e.title}>{e.title}</span>
          </li>
        );
      })}
    </ul>
  );
}
