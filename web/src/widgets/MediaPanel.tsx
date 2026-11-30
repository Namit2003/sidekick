import { Icon } from "../app/Icon";
import { NowPlaying } from "./NowPlaying";
import { Volume } from "./Volume";

export function MediaPanel() {
  return (
    <section className="panel media-panel">
      <h2 className="panel-title"><Icon name="music" size={16} /> Now playing</h2>
      <NowPlaying />
      <Volume />
    </section>
  );
}
