import { useEffect, useRef, useState } from "react";
import { Deck } from "../pages/Deck";
import { Dev } from "../pages/Dev";
import { Home } from "../pages/Home";
import { AlertBanner } from "../widgets/Agents";
import { useDisplayCare } from "./display";
import { connect, useStatus } from "./socket";
import { keepAwake } from "./wakeLock";

const PAGES = [Home, Dev, Deck];
const DEV_PAGE = 1;

export function App() {
  const status = useStatus();
  const [page, setPage] = useState(0);
  const pagesRef = useRef<HTMLDivElement>(null);
  const care = useDisplayCare();

  useEffect(() => connect(), []);
  useEffect(() => keepAwake(), []);

  const onScroll = () => {
    const el = pagesRef.current;
    if (el) setPage(Math.round(el.scrollLeft / el.clientWidth));
  };

  return (
    <div className="screen" style={care.style} onPointerDownCapture={care.onPointerDown}>
      <div className="pages" ref={pagesRef} onScroll={onScroll}>
        {PAGES.map((Page, i) => (
          <section className="page" key={i}>
            <Page />
          </section>
        ))}
      </div>
      <div className="dots">
        {PAGES.map((_, i) => (
          <span key={i} className={i === page ? "dot active" : "dot"} />
        ))}
      </div>
      <AlertBanner
        hidden={page === DEV_PAGE}
        onOpen={() => {
          const el = pagesRef.current;
          el?.scrollTo({ left: DEV_PAGE * el.clientWidth, behavior: "smooth" });
        }}
      />
      {status !== "open" && <div className={`status status-${status}`}>{status}</div>}
    </div>
  );
}
