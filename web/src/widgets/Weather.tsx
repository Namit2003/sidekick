import { Icon } from "../app/Icon";
import { useTopic } from "../app/socket";

type Weather = { temp: number; high: number; low: number; condition: string };

export function Weather() {
  const w = useTopic<Weather>("weather");
  if (!w) return null;
  const icon = /clear/i.test(w.condition) ? "sun"
    : /rain|drizzle|showers|thunder/i.test(w.condition) ? "rain" : "cloud";

  return (
    <div className="weather">
      <span className="weather-icon"><Icon name={icon} size={23} /></span>
      <span className="weather-temp">{w.temp}°</span>
      <div className="weather-detail">
        <span className="weather-cond">{w.condition}</span>
        <span className="weather-range">H {w.high}° / L {w.low}°</span>
      </div>
    </div>
  );
}
