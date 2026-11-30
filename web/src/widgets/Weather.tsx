import { Icon } from "../app/Icon";
import { useTopic } from "../app/socket";

type Weather = {
  temp: number;
  high: number;
  low: number;
  temp_f: number;
  high_f: number;
  low_f: number;
  condition: string;
};

export function Weather() {
  const w = useTopic<Weather>("weather");
  if (!w) return null;
  const icon = /clear/i.test(w.condition) ? "sun"
    : /rain|drizzle|showers|thunder/i.test(w.condition) ? "rain" : "cloud";

  return (
    <div className="weather">
      <Icon name={icon} size={19} />
      <span className="weather-temp">
        {w.temp_f}°F <span className="weather-alt">{w.temp}°C</span>
      </span>
      <span className="weather-cond">{w.condition}</span>
      <span className="weather-range">
        H {w.high_f}° / L {w.low_f}°F · {w.high}° / {w.low}°C
      </span>
    </div>
  );
}
