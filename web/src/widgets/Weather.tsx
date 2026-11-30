import { useTopic } from "../app/socket";

type Weather = { temp: number; high: number; low: number; condition: string };

export function Weather() {
  const w = useTopic<Weather>("weather");
  if (!w) return null;
  return (
    <div className="weather">
      <span className="weather-temp">{w.temp}°</span>
      <span className="weather-cond">{w.condition}</span>
      <span className="weather-range">
        H {w.high}° L {w.low}°
      </span>
    </div>
  );
}
