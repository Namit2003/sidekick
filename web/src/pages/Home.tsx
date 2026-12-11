import { Icon } from "../app/Icon";
import { Calendar } from "../widgets/Calendar";
import { Clock } from "../widgets/Clock";
import { MediaPanel } from "../widgets/MediaPanel";
import { Timers } from "../widgets/Timers";
import { Weather } from "../widgets/Weather";

export function Home() {
  return (
    <div className="home">
      <div className="home-main">
        <Clock weather={<Weather />} />
        <section className="timer-panel">
          <h2 className="panel-title"><Icon name="timer" size={16} /> Timers</h2>
          <Timers />
        </section>
      </div>
      <div className="home-side">
        <MediaPanel place="home" />
        <section className="calendar-panel">
          <h2 className="panel-title"><Icon name="calendar" size={16} /> Calendar</h2>
          <Calendar />
        </section>
      </div>
    </div>
  );
}
