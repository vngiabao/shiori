/* The page comes out of the machine, is read once, then folded in thirds and
   sealed in its envelope. Nothing waits on it: every button works at once, and
   any key or press during the fold finishes it. */
import { gsap } from "gsap";
import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { stopAudio } from "../audio";
import { Furigana } from "../components";
import {
  isLow,
  markWord,
  PAPER_LEFT,
  PAPER_RIGHT,
  ROLL,
  type Mark,
} from "../machine/geometry";
import { still } from "../machine/store";
import {
  completeSound,
  keySound,
  paperSound,
  reactAfterChime,
  stampSound,
} from "../sfx";
import { plain } from "../text";
import type { Line } from "./page";
import type { Finished } from "./Lesson";

const count = (lines: Line[], mark: Mark) =>
  lines.filter((l) => l.mark === mark).length;
/** "4 unaided, 1 with help": only what happened, unaided always said. */
export function tally(lines: Line[]) {
  return (
    [
      ["", "on your own"],
      ["pencil", "with help"],
      ["fix", "corrected"],
      ["open", "for review"],
    ] as const
  )
    .map(([mark, words]) => [count(lines, mark), words, mark] as const)
    .filter(([n, , mark]) => n || !mark)
    .map(([n, words]) => `${n} ${words}`)
    .join(", ");
}
/** The lines that fit: everything that needs another look, then the rest in
 *  the order they were typed. A long sentence can take several rules. */
export function linesThatFit(
  lines: Line[],
  room: number,
  rules: (line: Line) => number = () => 1,
) {
  const order = lines.map((_, i) => i);
  const first = order.filter((i) => lines[i].mark);
  const rest = order.filter((i) => !lines[i].mark);
  const kept: number[] = [];
  let left = room;
  for (const i of [...first, ...rest]) {
    const need = rules(lines[i]);
    if (kept.length && need > left) break;
    kept.push(i);
    left -= need;
  }
  return kept.sort((a, b) => a - b);
}
/** How many rules a sentence takes when `across` characters fit on one. */
export const rulesFor = (line: Line, across: number) =>
  Math.max(1, Math.ceil(plain(line.ink).length / Math.max(4, across)));

export function FinishedPage({
  done,
  onClose,
}: {
  done: Finished;
  onClose: (how: "sealed" | "filed") => void;
}) {
  const root = useRef<HTMLElement>(null);
  const pull = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const env = useRef<HTMLDivElement>(null);
  const arriving = useRef<gsap.core.Timeline | null>(null);
  const closed = useRef(false);
  const sealing = useRef<() => void>(() => undefined);
  const [fit, setFit] = useState({
    room: 6,
    size: 24,
    row: 40,
    across: Infinity,
  });

  // As many lines as the page holds at a size that reads.
  useLayoutEffect(() => {
    const measure = () => {
      const list = root.current?.querySelector("ul");
      if (!list || closed.current) return;
      const phone = window.innerWidth < 761;
      const least = phone ? 30 : 36;
      const smallest = phone ? 18 : 20;
      const room = Math.max(1, Math.floor(list.clientHeight / least));
      // Room for the longest word beside a line, and one character of slack:
      // a full stop is never left alone at the start of a rule.
      const width = list.clientWidth - 104;
      const shown = linesThatFit(done.lines, room).map((i) => done.lines[i]);
      const longest = Math.max(4, ...shown.map((l) => plain(l.ink).length));
      const size = Math.min(
        33,
        list.clientHeight / Math.max(shown.length, 5) / 1.62,
        width / longest,
      );
      if (size >= smallest)
        setFit({
          room,
          size,
          row: Math.max(least, size * 1.62),
          across: Infinity,
        });
      else
        setFit({
          room,
          size: smallest,
          row: least,
          across: Math.floor(width / smallest) - 1,
        });
    };
    measure();
    window.addEventListener("resize", measure);
    void document.fonts?.ready.then(measure);
    return () => window.removeEventListener("resize", measure);
  }, [done]);

  useLayoutEffect(() => {
    completeSound(0.55);
    reactAfterChime("complete", () => undefined, 1300);
    paperSound();
    page.current
      ?.querySelector<HTMLButtonElement>(".is-low .tw-go")
      ?.focus({ preventScroll: true });
    const stage = document.querySelector<HTMLElement>(".tw-stage");
    if (still() || !stage || !page.current) return;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const low = isLow(W, H);
    const phone = W < 761;
    const box = page.current.getBoundingClientRect();
    const tall = stage.offsetHeight;
    const roll = low ? H - 56 : H - tall * (1 - ROLL) - (phone ? 66 : 0);
    const middle = W / 2 - box.left - box.width / 2;
    const scale =
      Math.min(W, (tall / 0.5625) * (PAPER_RIGHT - PAPER_LEFT)) / box.width;
    const spill = (box.height * (scale - 1)) / 2;
    const t = gsap.timeline();
    arriving.current = t;
    t.set(pull.current, {
      clipPath: `inset(0px 0px ${Math.max(0, H - roll)}px 0px)`,
    })
      .fromTo(
        page.current,
        { x: middle, y: roll - box.top + spill + 48, scale },
        { y: roll - box.bottom - spill, duration: 0.44, ease: "steps(7)" },
        0.3,
      )
      .set(pull.current, { clipPath: "none" })
      .to(page.current, {
        x: 0,
        y: 0,
        scale: 1,
        duration: 0.3,
        ease: "tw-move",
      })
      .fromTo(
        env.current,
        { opacity: 0, y: 40 },
        { opacity: 1, y: 0, duration: 0.3, ease: "tw-out" },
        "<",
      );
    for (let k = 0; k < 7; k++) t.add(() => keySound(), 0.3 + k * 0.063);
    return () => {
      t.progress(1, true).kill();
    };
  }, []);

  useLayoutEffect(() => () => sealing.current(), []);

  function file() {
    if (closed.current) return;
    closed.current = true;
    stopAudio();
    paperSound();
    arriving.current?.progress(1, true);
    page.current!.inert = true;
    gsap.to([page.current, env.current], {
      y: window.innerHeight,
      duration: still() ? 0 : 0.3,
      ease: "tw-move",
      onComplete: () => gsap.set(root.current, { display: "none" }),
    });
    onClose("filed");
  }
  function seal() {
    if (closed.current) return;
    closed.current = true;
    stopAudio();
    arriving.current?.progress(1, true);
    const pg = page.current!;
    const en = env.current!;
    gsap.killTweensOf([pg, en]);
    gsap.set([pg, en], { x: 0, y: 0, scale: 1, opacity: 1 });
    pg.inert = true;
    paperSound();
    const S = (n: number) => (still() ? 0 : n);
    const part = (s: string) => root.current!.querySelector(s);
    const p = pg.getBoundingClientRect();
    const e = en.getBoundingClientRect();
    const k = (e.width * 0.88) / p.width;
    // Any key or press finishes the fold and still does what it was for.
    const skip = (event: Event) => {
      if (event instanceof KeyboardEvent && event.repeat) return;
      t.progress(1);
    };
    const off = () => {
      window.removeEventListener("keydown", skip, true);
      window.removeEventListener("pointerdown", skip, true);
    };
    const t = gsap.timeline({ onComplete: off });
    sealing.current = () => {
      off();
      t.kill();
    };
    t.to(part(".is-low"), {
      rotateX: 178,
      scaleY: 0.93,
      duration: S(0.2),
      ease: "tw-move",
    })
      .to(
        part(".is-low"),
        { "--fold": 0.34, duration: S(0.1), ease: "none" },
        0,
      )
      .to(
        part(".is-low"),
        { "--fold": 0.1, duration: S(0.1), ease: "none" },
        S(0.1),
      )
      .set(part(".is-low > div"), { opacity: 0.07 }, S(0.1))
      .to(
        part(".is-top"),
        { rotateX: -178, duration: S(0.2), ease: "tw-move" },
        S(0.09),
      )
      .to(
        part(".is-top"),
        { "--fold": 0.3, duration: S(0.1), ease: "none" },
        S(0.09),
      )
      .to(
        part(".is-top"),
        { "--fold": 0.05, duration: S(0.1), ease: "none" },
        S(0.19),
      )
      .set(part(".is-top > div"), { opacity: 0.07 }, S(0.19))
      .to(
        pg,
        {
          x: e.left + e.width / 2 - (p.left + p.width / 2),
          y: e.top + e.height * 0.3 - (p.top + p.height / 2),
          scale: k,
          duration: S(0.28),
          ease: "tw-move",
        },
        S(0.2),
      )
      .add(() => {
        // Into the envelope: behind its front, in front of its back.
        en.insertBefore(pg, part(".tw-env-front"));
        Object.assign(pg.style, {
          left: `${(e.width - p.width) / 2}px`,
          top: `${e.height * 0.3 - p.height / 2}px`,
          width: `${p.width}px`,
          height: `${p.height}px`,
          right: "auto",
        });
        gsap.set(pg, { x: 0, y: 0, scale: k });
      })
      .fromTo(
        pg,
        { y: 0 },
        {
          y: e.height * 0.36,
          duration: S(0.18),
          ease: "tw-out",
          immediateRender: false,
        },
      )
      .add(() => {
        pg.style.visibility = "hidden";
      })
      .to(part(".tw-flap-in"), { scaleY: 0, duration: S(0.08), ease: "none" })
      .to(part(".tw-flap-out"), {
        scaleY: 1.13,
        duration: S(0.12),
        ease: "tw-out",
      })
      .add(() => stampSound())
      .fromTo(
        part(".tw-wax"),
        { scale: still() ? 1 : 1.35, opacity: 0 },
        { scale: 1, opacity: 1, duration: S(0.12), ease: "tw-out" },
      )
      // Then it rests in the corner of the desk.
      .to(
        en,
        {
          x: window.innerWidth - e.width * 0.24 - (e.left + e.width / 2),
          y:
            window.innerHeight -
            (window.innerWidth < 761 ? 66 + e.height * 0.26 : e.height * 0.3) -
            (e.top + e.height / 2),
          scale: 0.42,
          rotation: 7,
          duration: S(0.42),
          ease: "tw-move",
        },
        `+=${S(0.12)}`,
      );
    setTimeout(() => {
      if (!t.isActive()) return;
      window.addEventListener("keydown", skip, true);
      window.addEventListener("pointerdown", skip, true);
    });
    // The desk is ready at once; the folding is only something to watch.
    onClose("sealed");
  }

  const rules = (line: Line) =>
    fit.across === Infinity ? 1 : rulesFor(line, fit.across);
  const shown = linesThatFit(done.lines, fit.room, rules);
  const more = done.lines.length - shown.length;
  const open = count(done.lines, "open");
  const sheet = (copy: "is-top" | "is-middle" | "is-low") => (
    <div className={`tw-third ${copy}`} key={copy} inert={copy === "is-middle"}>
      <div>
        <div
          className="tw-page-text"
          aria-hidden={copy === "is-top" ? undefined : true}
        >
          <h1>You wrote this page.</h1>
          <p className="tw-context">
            {done.title}.{" "}
            {done.review
              ? "Each answer sets when that word comes back."
              : `The aim: ${done.canDo[0].toLowerCase()}${done.canDo.slice(1).replace(/[.。]$/, "")}.`}
          </p>
          <ul
            style={
              { fontSize: fit.size, "--row": `${fit.row}px` } as CSSProperties
            }
          >
            {shown.map((i) => (
              <li
                key={i}
                className={`is-${done.lines[i].mark || "ink"}${rules(done.lines[i]) > 1 ? " is-long" : ""}`}
              >
                <Furigana text={plain(done.lines[i].ink)} />
                <small>{markWord[done.lines[i].mark]}</small>
              </li>
            ))}
          </ul>
          <p className="tw-tally">
            {more > 0 && `And ${more} more. `}
            {tally(done.lines)}.{" "}
            {open > 0 &&
              (open === 1
                ? "The dashed line comes back in review."
                : "The dashed lines come back in review.")}
          </p>
        </div>
        <div className="tw-page-do" inert={copy !== "is-low"}>
          <button className="tw-go" onClick={seal}>
            Seal it
          </button>
          <button className="tw-link" onClick={file}>
            Back to Today
          </button>
        </div>
      </div>
    </div>
  );
  return (
    <section ref={root} className="tw-result" aria-label="Your finished page">
      <div className="tw-envelope" ref={env}>
        <img src="/machine/env-back.webp" alt="" />
        <img className="tw-flap-in" src="/machine/flap-in.webp" alt="" />
        <img className="tw-env-front" src="/machine/env-front.webp" alt="" />
        <img className="tw-flap-out" src="/machine/flap-out.webp" alt="" />
        <span className="tw-wax" lang="ja" aria-hidden="true">
          栞
        </span>
      </div>
      <div className="tw-pull" ref={pull}>
        <div className="tw-page" ref={page}>
          {(["is-top", "is-middle", "is-low"] as const).map(sheet)}
        </div>
      </div>
    </section>
  );
}
