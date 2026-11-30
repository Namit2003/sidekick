import { AgentsPanel } from "../widgets/Agents";
import { System } from "../widgets/System";

export function Dev() {
  return (
    <div className="dev">
      <System />
      <AgentsPanel />
    </div>
  );
}
