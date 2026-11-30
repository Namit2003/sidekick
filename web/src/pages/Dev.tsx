import { Icon } from "../app/Icon";
import { AgentsPanel } from "../widgets/Agents";
import { System } from "../widgets/System";

export function Dev() {
  return (
    <div className="dev">
      <section className="panel system-panel">
        <h2 className="panel-title"><Icon name="dev" size={16} /> Mac system</h2>
        <System />
      </section>
      <AgentsPanel />
    </div>
  );
}
