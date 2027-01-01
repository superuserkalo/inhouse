"use client";

import Link from "next/link";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { DEMO_URL, REPO } from "@/lib/site";
import { BUSINESSES, type Business } from "./businesses";
import { Learn } from "./learn";
import { AppWindow } from "./window";

/** How long one business stays, from one change to the next. */
const STAY = 4600;
/** The word and the object leave first. The window and the colour follow. */
const WINDOW_DELAY = 420;

const at = (index: number) => BUSINESSES[index] as Business;

export function Home({ children }: { children: ReactNode }) {
  // `lead` moves the word and the object, `scene` moves the window and the colour.
  const [lead, setLead] = useState({ now: 0, last: -1 });
  const [scene, setScene] = useState({ now: 0, last: -1 });
  const [paused, setPaused] = useState(false);
  const [held, setHeld] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [learning, setLearning] = useState(false);
  const [still, setStill] = useState(true);
  const change = useRef<number>(undefined);
  const shownAlone = useRef(0);

  const next = useCallback(() => {
    const now = (lead.now + 1) % BUSINESSES.length;
    const show = () => setScene((s) => (s.now === now ? s : { now, last: s.now }));
    window.clearTimeout(change.current);
    setLead({ now, last: lead.now });
    change.current = window.setTimeout(show, still ? 0 : WINDOW_DELAY);
  }, [lead, still]);

  useEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => {
      setStill(motion.matches);
      setHidden(document.hidden);
    };
    update();
    motion.addEventListener("change", update);
    document.addEventListener("visibilitychange", update);
    // The other faces are only used inside the window. Fetch them before their turn.
    const faces = getComputedStyle(document.querySelector(".page") as Element);
    for (const { id } of BUSINESSES) {
      const family = faces.getPropertyValue(`--f-${id}`).split(",")[0];
      if (family) document.fonts.load(`20px ${family}`).catch(() => {});
    }
    return () => {
      motion.removeEventListener("change", update);
      document.removeEventListener("visibilitychange", update);
      window.clearTimeout(change.current);
    };
  }, []);

  const running = !(paused || held || hidden || learning || still);
  useEffect(() => {
    if (!running) return;
    const timer = window.setTimeout(() => {
      next();
      // One round, then the page rests on the first business. Nobody reads well on a ground that keeps changing.
      shownAlone.current += 1;
      if (shownAlone.current % BUSINESSES.length === 0) setPaused(true);
    }, STAY);
    return () => window.clearTimeout(timer);
  }, [running, next]);

  const business = at(scene.now);
  const word = at(lead.now).word;
  const shown = [...new Set([scene.last, scene.now])].filter((i) => i >= 0);

  return (
    <div className="page" data-biz={business.id}>
      <header className="top">
        <p className="wordmark">
          <span>inhouse</span>
          <small>
            Free and
            <br />
            open source
          </small>
        </p>
        <p className="top-link">
          {DEMO_URL ? (
            <Link className="button" href="/docs/deploy">
              Get Inhouse
            </Link>
          ) : (
            <a className="button" href={REPO}>
              GitHub
            </a>
          )}
        </p>
      </header>

      <main
        className="hero"
        onPointerEnter={(event) => event.pointerType === "mouse" && setHeld(true)}
        onPointerLeave={() => setHeld(false)}
      >
        <h1 className="sr-only">Software for one business: yours</h1>
        <p className="headline">
          <span aria-hidden="true">Software for</span>
          <button
            type="button"
            className="word"
            onClick={next}
            onFocus={(event) => setHeld(event.currentTarget.matches(":focus-visible"))}
            onBlur={() => setHeld(false)}
            aria-label={`${word}. Show another business`}
          >
            {lead.last >= 0 && (
              <span key={`out-${lead.last}`} className="word-out" aria-hidden="true">
                {at(lead.last).word}
              </span>
            )}
            <span key={`in-${lead.now}`} className={lead.last >= 0 ? "word-in" : undefined}>
              {word}
            </span>
          </button>
        </p>
        <p className="line">
          <span>Yours.</span> Tell Inhouse how your business works, or drop in the spreadsheet it runs on, and
          get an app built for exactly that.
        </p>
        <p className="actions">
          {DEMO_URL ? (
            <a className="button solid" href={DEMO_URL}>
              Try the demo
            </a>
          ) : (
            <Link className="button solid" href="/docs/deploy">
              Get Inhouse
            </Link>
          )}
          <a className="button" href="#learn" aria-haspopup="dialog" aria-label="Learn more about Inhouse">
            Learn more
          </a>
        </p>
        <p className="sr-only">{business.alt}</p>
      </main>

      <div
        className="stage"
        aria-hidden="true"
        onPointerEnter={(event) => event.pointerType === "mouse" && setHeld(true)}
        onPointerLeave={() => setHeld(false)}
      >
        <div className="window">
          {shown.map((i) => (
            <AppWindow
              key={at(i).id}
              business={at(i)}
              state={i !== scene.now ? "out" : scene.last < 0 ? "still" : "in"}
            />
          ))}
        </div>
        {BUSINESSES.map(({ id, object: [width, height] }, i) => (
          <div
            key={id}
            className="slot"
            data-at={i === lead.now ? "here" : i === lead.last ? "gone" : "next"}
          >
            <img
              className={`object ${id}`}
              src={`/objects/${id}.webp`}
              width={width}
              height={height}
              alt=""
              draggable={false}
              fetchPriority={i ? "low" : "high"}
              decoding="async"
            />
          </div>
        ))}
      </div>

      <button
        type="button"
        className="pause"
        onClick={() => setPaused(!paused)}
        aria-label={paused ? "Play the examples" : "Pause the examples"}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d={paused ? "M5 3v10l8-5z" : "M4 3h3v10H4zM9 3h3v10H9z"} />
        </svg>
      </button>

      <Learn onChange={setLearning}>{children}</Learn>
    </div>
  );
}
