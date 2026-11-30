import { useTopic } from "../app/socket";

type System = {
  cpu: number | null;
  gpu: number | null;
  ram_used: number | null;
  ram_total: number | null;
  cpu_temp: number | null;
  gpu_temp: number | null;
  power: number | null;
  battery: number | null;
  charging: boolean;
  plugged: boolean;
  net_in: number | null;
  net_out: number | null;
  fan_rpm: number | null;
};

const GB = 1024 ** 3;

// Compact bytes/s: 512 -> "0K", 197000 -> "192K", 3400000 -> "3.2M"
function rate(bytesPerSec: number | null): string {
  if (bytesPerSec === null) return "–";
  if (bytesPerSec >= 1024 ** 2) return `${(bytesPerSec / 1024 ** 2).toFixed(1)}M`;
  return `${Math.round(bytesPerSec / 1024)}K`;
}

function Tile(props: { label: string; value: string; sub?: string; ratio?: number | null }) {
  return (
    <div className="tile">
      <div className="tile-label">{props.label}</div>
      <div className="tile-value">{props.value}</div>
      {props.ratio != null && (
        <div className="tile-bar">
          <div style={{ width: `${Math.min(100, props.ratio * 100)}%` }} />
        </div>
      )}
      {props.sub && <div className="tile-sub">{props.sub}</div>}
    </div>
  );
}

const pct = (v: number | null) => (v === null ? "–" : `${v}%`);
const deg = (v: number | null) => (v === null ? undefined : `${v}°C`);

export function System() {
  const s = useTopic<System>("system");
  if (!s) return <div className="tiles tiles-empty">Waiting for system stats…</div>;

  const ram = s.ram_used !== null && s.ram_total ? s.ram_used / s.ram_total : null;
  return (
    <div className="tiles">
      <Tile label="CPU" value={pct(s.cpu)} ratio={s.cpu !== null ? s.cpu / 100 : null} sub={deg(s.cpu_temp)} />
      <Tile label="GPU" value={pct(s.gpu)} ratio={s.gpu !== null ? s.gpu / 100 : null} sub={deg(s.gpu_temp)} />
      <Tile
        label="RAM"
        value={s.ram_used !== null ? `${(s.ram_used / GB).toFixed(1)} GB` : "–"}
        ratio={ram}
        sub={s.ram_total ? `of ${Math.round(s.ram_total / GB)} GB` : undefined}
      />
      <Tile
        label="Power"
        value={s.power !== null ? `${s.power} W` : "–"}
        sub={s.fan_rpm ? `fan ${s.fan_rpm} rpm` : "fan off"}
      />
      <Tile label="Net / s" value={`↓ ${rate(s.net_in)}`} sub={`↑ ${rate(s.net_out)}`} />
      <Tile
        label="Battery"
        value={s.battery !== null ? `${s.battery}%` : "–"}
        ratio={s.battery !== null ? s.battery / 100 : null}
        sub={s.charging ? "charging" : s.plugged ? "plugged in" : "on battery"}
      />
    </div>
  );
}
