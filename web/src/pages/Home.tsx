import { Clock } from "../widgets/Clock";
import { Timers } from "../widgets/Timers";
import { Weather } from "../widgets/Weather";

export function Home() {
  return (
    <div className="home">
      <div className="home-main">
        <Clock />
        <Weather />
      </div>
      <div className="home-side" />
      <div className="home-bottom">
        <div />
        <Timers />
      </div>
    </div>
  );
}
