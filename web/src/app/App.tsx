import { useEffect, useRef, useState } from "react";
import { Deck } from "../pages/Deck";
import { Dev } from "../pages/Dev";
import { Home } from "../pages/Home";
import { AlertBanner } from "../widgets/Agents";
import { useDisplayCare } from "./display";
import { Icon } from "./Icon";
import { connect, useStatus } from "./socket";
import { keepAwake } from "./wakeLock";

const PAGES = [
  { name: "Home", icon: "home", View: Home },
  { name: "Dev", icon: "dev", View: Dev },
  { name: "Deck", icon: "deck", View: Deck },
] as const;
const DEV_PAGE = 1;
const STATUS_LABELS = {
  open: "Mac connected",
  connecting: "Connecting",
  closed: "Disconnected",
  unpaired: "Not paired",
};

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

  const openPage = (index: number) => {
    const el = pagesRef.current;
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
    el?.scrollTo({ left: index * el.clientWidth, behavior: reducedMotion ? "instant" : "smooth" });
  };

  return (
    <div className="screen" style={care.style} onPointerDownCapture={care.onPointerDown}>
      <header className="masthead">
        <div className="brand"><Icon name="sidekick" size={19} /> Sidekick</div>
        <nav className="page-nav" aria-label="Dashboard pages">
          {PAGES.map(({ name, icon }, i) => (
            <button key={name} type="button" aria-controls={`page-${icon}`}
              aria-current={i === page ? "page" : undefined} onClick={() => openPage(i)}>
              <Icon name={icon} size={16} />
              <span>{name}</span>
            </button>
          ))}
        </nav>
        <div className="connection">
          <AlertBanner hidden={page === DEV_PAGE} onOpen={() => openPage(DEV_PAGE)} />
          <div className={`status status-${status}`} role="status" title={STATUS_LABELS[status]}>
            <span className="status-dot" />
            <span className="status-label">{STATUS_LABELS[status]}</span>
          </div>
        </div>
      </header>
      <div className="pages" ref={pagesRef} onScroll={onScroll}>
        {PAGES.map(({ name, icon, View }, i) => (
          <section className="page" id={`page-${icon}`} key={name} aria-label={name} inert={i !== page}>
            <View />
          </section>
        ))}
      </div>
    </div>
  );
}
