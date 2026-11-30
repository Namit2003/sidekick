import { AgentsPanel } from "../widgets/Agents";
import { System } from "../widgets/System";

export function Dev() {
  return (
    <div className="dev">
      <section className="system-panel">
        <h2 className="panel-title">Mac system</h2>
        <System />
      </section>
      <AgentsPanel />
    </div>
  );
}
