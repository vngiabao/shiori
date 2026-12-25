/* The painted typewriter behind Today and every lesson. One picture, moved by
   transform only. The sheet of paper is a gap the page's own text sits in:
   this component publishes where that gap is as --tw-* variables. */
import { gsap } from "gsap";
import { CustomEase } from "gsap/CustomEase";
import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { stopAudio } from "../audio";
import { Furigana, Mascot } from "../components";
import type { Reaction } from "../persona";
import { useDoze, usePoke, useWatcher } from "../playful";
import { useReactionLine } from "../reactionState";
import { bellSound, keySound, paperSound } from "../sfx";
import {
  camera,
  KEY_X,
  keyFor,
  partAt,
  type Layout,
  type Part,
} from "./geometry";
import { figureBox } from "./figure";
import { dip, registerParts, still, strike, useDesk } from "./store";
import "./machine.css";

gsap.registerPlugin(CustomEase);
CustomEase.create("tw-out", ".23,1,.32,1");
CustomEase.create("tw-move", ".77,0,.175,1");

function useWindow() {
  const read = () => {
    const probe = document.getElementById("tw-safe");
    return {
      W: document.documentElement.clientWidth,
      H: window.innerHeight,
      safe: probe?.offsetHeight ?? 0,
    };
  };
  const [size, setSize] = useState(read);
  useEffect(() => {
    const update = () => setSize(read());
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return size;
}

export function Machine({
  night,
  figure: figureName = "Hear Violetto",
}: {
  night: boolean;
  figure?: string;
}) {
  // Every part is painted twice, by daylight and by lamplight.
  const art = (name: string) => `/machine/${night ? "night/" : ""}${name}.webp`;
  const desk = useDesk();
  const { W, H, safe } = useWindow();
  const at = camera(desk.pose, W, H, safe, desk.held);
  const stage = useRef<HTMLDivElement>(null);
  const arm = useRef<HTMLImageElement>(null);
  const left = useRef<HTMLImageElement>(null);
  const right = useRef<HTMLImageElement>(null);
  const press = useRef<HTMLElement>(null);
  const figure = useRef<HTMLButtonElement>(null);
  const drawing = useRef<HTMLSpanElement>(null);
  const placed = useRef(false);
  const size = useRef("");
  useWatcher(drawing, 0.5, true);
  usePoke(drawing);
  useDoze(drawing);

  useLayoutEffect(() => {
    registerParts({
      arm: arm.current!,
      ribbons: [left.current!, right.current!],
      press: press.current!,
    });
    document.documentElement.dataset.desk = "";
    return () => {
      registerParts(null);
      delete document.documentElement.dataset.desk;
    };
  }, []);

  // Where the paper is, for whatever is written on it.
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.pose = at.pose;
    root.toggleAttribute("data-low", at.low);
    root.toggleAttribute("data-tall", at.tall);
    root.toggleAttribute("data-held", desk.held);
    for (const [name, value] of Object.entries(sheetVariables(at)))
      root.style.setProperty(name, value);
  });

  // The camera. A resize lands at once; a change of step travels.
  const { x, y, scale, width, height } = at.stage;
  const fx = at.figure?.x ?? 0;
  const fy = at.figure?.y ?? 0;
  const fh = at.figure?.height ?? 100;
  const seen = Boolean(at.figure);
  useLayoutEffect(() => {
    const now = `${W}x${H}`;
    const quick = !placed.current || size.current !== now || still();
    size.current = now;
    placed.current = true;
    const move = {
      duration: quick ? 0 : 0.42,
      ease: "tw-move",
      overwrite: "auto" as const,
    };
    gsap.to(stage.current, { x, y, scale, ...move });
    gsap.to(figure.current, {
      x: fx,
      y: fy - fh,
      autoAlpha: seen ? 1 : 0,
      ...move,
    });
  }, [x, y, scale, W, H, fx, fy, fh, seen]);

  // Every painted part answers: keys dip and throw a bar, the bell rings, the
  // lever feeds a line. On empty desk only; never while a lesson is asking.
  useEffect(() => {
    const find = (e: PointerEvent): Part | null => {
      const target = e.target as Element;
      if (!target.closest?.(".tw-stage, .tw-catch") || target.closest("button"))
        return null;
      const box = stage.current!.getBoundingClientRect();
      return partAt(
        (e.clientX - box.left) / box.width,
        (e.clientY - box.top) / box.height,
      );
    };
    const touch = (e: PointerEvent) => {
      const part = find(e);
      if (!part) return;
      if (part.kind === "bell") bellSound();
      else if (part.kind === "lever") {
        paperSound();
        bellSound();
        if (!still())
          gsap.fromTo(
            ".tw-sheet",
            { y: 0 },
            {
              y: -12,
              duration: 0.12,
              repeat: 1,
              yoyo: true,
              ease: "steps(2)",
              clearProps: "transform",
            },
          );
      } else {
        dip(part.x, part.y);
        strike();
        keySound();
      }
    };
    let waiting = 0;
    const hover = (e: PointerEvent) => {
      if (waiting || e.pointerType !== "mouse") return;
      waiting = requestAnimationFrame(() => {
        waiting = 0;
        if (stage.current)
          stage.current.style.cursor = find(e) ? "pointer" : "";
      });
    };
    window.addEventListener("pointerdown", touch);
    window.addEventListener("pointermove", hover, { passive: true });
    return () => {
      cancelAnimationFrame(waiting);
      window.removeEventListener("pointerdown", touch);
      window.removeEventListener("pointermove", hover);
    };
  }, []);

  const keys = desk.keys;
  return (
    <>
      <span id="tw-safe" aria-hidden="true" />
      <div
        className="tw-stage"
        ref={stage}
        style={{ width, height }}
        data-asking={keys ? "" : undefined}
      >
        <img className="tw-plate" src={art("machine")} alt="" />
        {at.shade && (
          <div
            className="tw-shade"
            style={
              {
                "--a": `${at.shade.a}px`,
                "--b": `${at.shade.b}px`,
                "--z": `${at.shade.z}px`,
              } as CSSProperties
            }
          />
        )}
        <div className="tw-paper-up" />
        <img
          ref={left}
          className="tw-ribbon is-left"
          src={art("ribbon-l")}
          alt=""
        />
        <img
          ref={right}
          className="tw-ribbon is-right"
          src={art("ribbon-r")}
          alt=""
        />
        <img ref={arm} className="tw-arm" src={art("bar")} alt="" />
        <i ref={press} className="tw-press" />
        <div
          role="region"
          aria-label="Typewriter keys"
          className="tw-keys"
          inert={!keys}
        >
          {KEY_X.map((kx, i) => {
            const label = keys ? keys.labels[i] : desk.resting[i];
            const out = keys?.out.includes(i);
            return (
              <span
                key={kx}
                className="tw-key-seat"
                style={{ left: `${kx * 100}%` }}
              >
                <i className="tw-socket" />
                <button
                  className="tw-key"
                  lang={!keys || keys.japanese ? "ja" : "en"}
                  hidden={keys !== null && label === undefined}
                  data-state={keys?.hit === i ? "yes" : out ? "no" : undefined}
                  data-lift={keys?.lift === i ? "" : undefined}
                  aria-disabled={!keys?.live || out || undefined}
                  onClick={(e) => {
                    if (!still())
                      gsap.fromTo(
                        e.currentTarget.firstElementChild,
                        { y: 6 },
                        {
                          y: 0,
                          duration: 0.2,
                          ease: "tw-out",
                          overwrite: true,
                        },
                      );
                    if (keys?.live && !out) keys.press(i);
                    else {
                      keySound();
                      strike();
                    }
                  }}
                >
                  <span className="tw-cap">
                    <img src={art(`key${i}`)} alt="" />
                    <span className={(label?.length ?? 0) > 2 ? "is-long" : ""}>
                      {label}
                    </span>
                  </span>
                </button>
              </span>
            );
          })}
        </div>
      </div>
      <button
        ref={figure}
        className="tw-violetto"
        aria-label={figureName}
        style={{ height: fh, width: fh * 0.62, marginLeft: fh * -0.31 }}
        inert={!seen || desk.held}
        onClick={() => {
          stopAudio();
          desk.greet();
        }}
      >
        <span className="tw-figure-shadow" />
        <span
          className="tw-figure"
          style={figureBox(desk.drawing, fh, fh * 0.31)}
        >
          <Mascot ref={drawing} pose={desk.drawing} size={fh / 0.945} />
        </span>
      </button>
      {desk.line && !desk.held && (
        <Words key={desk.line} kind={desk.line} at={at} W={W} H={H} />
      )}
    </>
  );
}

/** What Violetto is saying, written on the wall beside her. Where there is no
 *  wall to write on (phones, narrow windows) it is a slip that opens when she
 *  is pressed, so her line can always be read. */
function Words({
  kind,
  at,
  W,
  H,
}: {
  kind: Reaction;
  at: Layout;
  W: number;
  H: number;
}) {
  const line = useReactionLine(kind);
  const [slip, setSlip] = useState(false);
  /** Her line would touch the headline: it waits until she is pressed. */
  const [crowded, setCrowded] = useState(false);
  /** The wall had no room for the romaji: a press shows the whole line. */
  const [brief, setBrief] = useState(false);
  const [, fontsIn] = useState(false);
  useEffect(() => void document.fonts.ready.then(() => fontsIn(true)), []);
  const wall = (crowded || brief) && slip ? null : at.words;
  const box = useRef<HTMLDivElement>(null);
  const head = at.figure ? at.figure.y - at.figure.height : H;
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !wall) return;
    // A long line is set smaller, then lets go of its romaji: the readings
    // over the kanji stay.
    const over = () => {
      const box = el.getBoundingClientRect();
      return wall.top === undefined
        ? box.top < at.bar + 10
        : box.bottom > head - 6;
    };
    el.classList.remove("is-tight", "is-brief");
    if (over()) el.classList.add("is-tight");
    const short = over();
    if (short) el.classList.add("is-brief");
    setBrief(short);
    const title = at.phone && document.querySelector(".tw-arrive h1");
    setCrowded(
      Boolean(title) &&
        el.getBoundingClientRect().bottom >
          (title as Element).getBoundingClientRect().top - 12,
    );
  });
  useEffect(() => {
    if (at.words && !crowded && !brief) return;
    let timer = 0;
    const press = (e: MouseEvent) => {
      if (!(e.target as Element).closest(".tw-violetto")) return setSlip(false);
      setSlip(true);
      clearTimeout(timer);
      timer = window.setTimeout(() => setSlip(false), 6000);
    };
    document.addEventListener("click", press);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("click", press);
    };
  }, [at.words, crowded, brief]);
  if (!wall && !slip) return null;
  const style: CSSProperties = wall
    ? { left: wall.left, width: wall.width, top: wall.top, bottom: wall.bottom }
    : at.figure
      ? brief
        ? // No room above her, so the slip opens at her side.
          {
            right: W - at.figure.x + at.figure.height * 0.42,
            bottom: H - at.figure.y,
          }
        : { right: 14, bottom: H - at.figure.y + at.figure.height + 10 }
      : {};
  return (
    <div
      ref={box}
      className={`tw-words${wall ? "" : " is-slip"}${at.tall || at.phone ? " on-paper" : ""}${wall && crowded ? " is-away" : ""}`}
      style={style}
      aria-live="polite"
    >
      <Furigana text={line.ruby} phrases />
      <p className="tw-romaji">
        {/* Words stay whole: "go-issho" must not break at its hyphen. */}
        {line.romaji.split(" ").map((w, i) => (
          <Fragment key={i}>
            {i > 0 && " "}
            <span>{w}</span>
          </Fragment>
        ))}
      </p>
      <p>{line.meaning}</p>
    </div>
  );
}

function sheetVariables(at: Layout) {
  const { sheet, bar } = at;
  return {
    "--tw-bar": `${bar}px`,
    "--tw-left": `${sheet.left}px`,
    "--tw-top": `${sheet.top}px`,
    "--tw-width": `${sheet.width}px`,
    "--tw-height": `${sheet.height}px`,
    "--tw-print": `${sheet.print}px`,
    "--tw-type": `${sheet.type}px`,
    "--tw-shift": `${sheet.shift}px`,
  };
}

/** Typing on your own keyboard types on the machine, on Today only. */
export function useIdleTyping(on: boolean) {
  const [text, setText] = useState("");
  useEffect(() => {
    if (!on) return;
    const type = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
      const target = e.target as HTMLElement;
      if (target.closest("input,textarea,select,[contenteditable]")) return;
      if (e.key === " " && target.closest("button,a")) return;
      const part = keyFor(e.key);
      if (part.kind === "key") dip(part.x, part.y);
      strike();
      keySound(e.key === " " ? "space" : "key");
      setText((t) => (t + e.key).slice(-28));
    };
    window.addEventListener("keydown", type);
    return () => window.removeEventListener("keydown", type);
  }, [on]);
  return text;
}
