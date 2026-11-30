import { useEffect, useState } from "react";
import { useStatus, useTopic } from "../app/socket";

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

type Sample = { at: number; metrics: System };
type Series = { at: number; value: number | null }[];

const GB = 1024 ** 3;
const HISTORY_MS = 60_000;
const MAX_SAMPLES = 36;
const EMPTY_HISTORY: Sample[] = [];

function useRecentSystem(metrics: System | undefined): Sample[] {
  const status = useStatus();
  const [history, setHistory] = useState(EMPTY_HISTORY);

  useEffect(() => {
    if (status !== "open") {
      setHistory(EMPTY_HISTORY);
    } else if (metrics) {
      const sample = { at: performance.now(), metrics };
      setHistory((previous) => {
        if (previous.at(-1)?.metrics === metrics) return previous;
        const recent = previous.filter(({ at }) => sample.at - at <= HISTORY_MS);
        return [...recent.slice(1 - MAX_SAMPLES), sample];
      });
    }
  }, [metrics, status]);

  return history;
}

function rate(bytesPerSec: number | null) {
  if (bytesPerSec === null) return { value: "–", unit: "" };
  if (bytesPerSec >= 1024 ** 2) {
    return { value: (bytesPerSec / 1024 ** 2).toFixed(1), unit: "MB/s" };
  }
  return { value: String(Math.round(bytesPerSec / 1024)), unit: "KB/s" };
}

function pathFor(series: Series, start: number, span: number, ceiling: number): string {
  let connected = false;
  const commands: string[] = [];
  for (const { at, value } of series) {
    if (value === null || !Number.isFinite(value)) {
      connected = false;
      continue;
    }
    const x = (at - start) / span * 100;
    const y = 22 - Math.max(0, Math.min(value / ceiling, 1)) * 20;
    commands.push(`${connected ? "L" : "M"}${x.toFixed(2)},${y.toFixed(2)}`);
    connected = true;
  }
  return commands.join(" ");
}

function Sparkline({ series, max, label }: { series: Series[]; max?: number; label: string }) {
  const first = series[0]?.[0];
  const last = series[0]?.at(-1);
  const range = first && last ? last.at - first.at : 0;
  const ceiling = max ?? Math.max(1, ...series.flatMap((line) => line.map(({ value }) => value ?? 0)));
  const paths = first && range > 0 ? series.map((line) => pathFor(line, first.at, range, ceiling)) : [];
  if (!paths.some((path) => path.includes("L"))) return <span className="tile-track" aria-hidden="true" />;

  return (
    <svg className="sparkline" viewBox="0 0 100 24" preserveAspectRatio="none"
      role="img" aria-label={`${label} trend`}>
      <path className="sparkline-base" d="M0 22H100" vectorEffect="non-scaling-stroke" />
      {paths.map((path, index) => (
        <path key={index} className={index === 0 ? "sparkline-primary" : "sparkline-secondary"}
          d={path} vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  );
}

function Tile({ label, value, unit, sub, tone, series, max }: {
  label: string;
  value: string;
  unit?: string;
  sub?: string;
  tone?: "load" | "battery";
  series: Series[];
  max?: number;
}) {
  return (
    <div className={tone ? `tile tile-${tone}` : "tile"}>
      <div className="tile-label">{label}</div>
      <div className="tile-value">{value}{unit && <span className="tile-unit"> {unit}</span>}</div>
      <div className="tile-sub">{sub}</div>
      <Sparkline series={series} max={max} label={label} />
    </div>
  );
}

const number = (value: number | null) => value === null ? "–" : String(value);
const temperature = (value: number | null) => value === null ? undefined : `${value}°C`;
const ramPercent = (s: System) => s.ram_used !== null && s.ram_total ? s.ram_used / s.ram_total * 100 : null;

export function System() {
  const s = useTopic<System>("system");
  const history = useRecentSystem(s);
  if (!s) return <p className="tiles-empty">Waiting for system stats…</p>;

  const trend = (read: (sample: System) => number | null): Series =>
    history.map(({ at, metrics }) => ({ at, value: read(metrics) }));
  const incoming = rate(s.net_in);
  const outgoing = rate(s.net_out);
  return (
    <div className="tiles">
      <Tile label="CPU" value={number(s.cpu)} unit={s.cpu === null ? undefined : "%"}
        series={[trend((m) => m.cpu)]} max={100} sub={temperature(s.cpu_temp)} tone="load" />
      <Tile label="GPU" value={number(s.gpu)} unit={s.gpu === null ? undefined : "%"}
        series={[trend((m) => m.gpu)]} max={100} sub={temperature(s.gpu_temp)} tone="load" />
      <Tile label="Memory" value={s.ram_used !== null ? (s.ram_used / GB).toFixed(1) : "–"}
        unit={s.ram_used === null ? undefined : "GB"} series={[trend(ramPercent)]} max={100}
        sub={s.ram_total ? `of ${Math.round(s.ram_total / GB)} GB` : undefined} />
      <Tile label="Power" value={number(s.power)} unit={s.power === null ? undefined : "W"}
        series={[trend((m) => m.power)]} sub={s.fan_rpm ? `Fan ${s.fan_rpm} rpm` : "Fan off"} />
      <Tile label="Network" value={`↓ ${incoming.value}`} unit={incoming.unit}
        sub={`↑ ${outgoing.value} ${outgoing.unit}`.trimEnd()}
        series={[trend((m) => m.net_in), trend((m) => m.net_out)]} />
      <Tile label="Battery" value={number(s.battery)} unit={s.battery === null ? undefined : "%"}
        series={[trend((m) => m.battery)]} max={100} tone="battery"
        sub={s.charging ? "Charging" : s.plugged ? "Plugged in" : "On battery"} />
    </div>
  );
}
