import { useEffect, useState, type ReactNode } from "react";

const timeFmt = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", hour12: true });
const dateFmt = new Intl.DateTimeFormat(undefined, {
  weekday: "long",
  day: "numeric",
  month: "long",
});

export function Clock({ weather }: { weather: ReactNode }) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const parts = timeFmt.formatToParts(now);
  const time = parts
    .filter((p) => p.type !== "dayPeriod")
    .map((p) => p.value)
    .join("")
    .trim();
  const period = parts.find((p) => p.type === "dayPeriod")?.value;

  return (
    <section className="clock" aria-label="Time and weather">
      <time className="clock-time" dateTime={now.toISOString()} aria-label={timeFmt.format(now)}>
        <span>{time}</span>
        {period && <span className="clock-period">{period}</span>}
      </time>
      <div className="clock-details">
        <span className="clock-date">{dateFmt.format(now)}</span>
        {weather}
      </div>
    </section>
  );
}
