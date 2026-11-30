import { Clock } from "../widgets/Clock";
import { Timers } from "../widgets/Timers";

export function Home() {
  return (
    <div className="home">
      <div className="home-main">
        <Clock />
      </div>
      <div className="home-side" />
      <div className="home-bottom">
        <div />
        <Timers />
      </div>
    </div>
  );
}
