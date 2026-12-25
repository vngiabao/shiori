import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type Ref,
  useImperativeHandle,
  useLayoutEffect,
} from "react";
import {
  ArrowRight,
  SpeakerHigh,
  X,
  Play,
  ArrowCounterClockwise,
} from "@phosphor-icons/react";
import { speak, audioSource } from "./audio";
import type { Word } from "./types";
export function WordExample({ word }: { word: Word }) {
  if (!word.exampleRuby || !word.exampleMeaning) return null;
  return (
    <details className="word-example">
      <summary>See an example</summary>
      <p lang="ja">
        <Furigana text={word.exampleRuby} />
      </p>
      <p>{word.exampleMeaning}</p>
      <AudioButton text={word.example} label="Hear the example" />
    </details>
  );
}
export const poseNames = [
  "welcome",
  "listen",
  "speak",
  "read",
  "write",
  "think",
  "hint",
  "celebrate",
  "proud",
  "encourage",
  "politeness",
  "review",
  "tea",
  "error",
  "levelup",
  "keepgoing",
  // Second sheet (public/mascot/violetto-atlas-2.webp), 4 x 2.
  "peek",
  "bow",
  "doze",
  "stamp",
  "startle",
  "wave",
  "glance",
  "point",
] as const;
export type Pose = (typeof poseNames)[number];
/** Where a pose sits on its sheet. The first 16 share the 4 x 4 atlas; the
 *  next 8 are on the 4 x 2 second sheet, drawn at the same scale. */
export function poseStyle(pose: Pose) {
  const i = Math.max(0, poseNames.indexOf(pose));
  if (i < 16)
    return {
      backgroundImage: "",
      backgroundSize: "",
      backgroundPosition: `${((i % 4) * 100) / 3}% ${(Math.floor(i / 4) * 100) / 3}%`,
    };
  const j = i - 16;
  return {
    backgroundImage: 'url("/mascot/violetto-atlas-2.webp")',
    backgroundSize: "400% 200%",
    backgroundPosition: `${((j % 4) * 100) / 3}% ${Math.floor(j / 4) * 100}%`,
  };
}
/** Show a pose on an existing figure without a React render. */
export function applyPose(el: HTMLElement, pose: Pose) {
  Object.assign(el.style, poseStyle(pose));
}
export function Mascot({
  pose = "welcome",
  size = 180,
  className = "",
  ref,
}: {
  pose?: Pose;
  size?: number;
  className?: string;
  ref?: Ref<HTMLSpanElement>;
}) {
  const el = useRef<HTMLSpanElement>(null);
  useImperativeHandle(ref, () => el.current!);
  // A flashed pose writes to the element behind React's back, and React only
  // writes what changed. A new pose therefore sets the whole drawing again.
  useLayoutEffect(() => {
    applyPose(el.current!, pose);
  }, [pose]);
  return (
    <span
      ref={el}
      role="img"
      aria-label={`Violetto, ${pose}`}
      className={`mascot ${className}`}
      data-pose={pose}
      style={{
        width: size,
        height: size,
        ...poseStyle(pose),
      }}
    />
  );
}
export function Brand({ small = false }: { small?: boolean }) {
  return (
    <a
      href="#today"
      className={`brand ${small ? "small" : ""}`}
      aria-label="Shiori home"
    >
      <img
        className="brand-logo brand-logo-light"
        src="/brand/shiori-signature.svg"
        alt=""
        width="1230"
        height="825"
      />
      <img
        className="brand-logo brand-logo-inverse"
        src="/brand/shiori-signature-inverse.svg"
        alt=""
        width="1230"
        height="825"
      />
    </a>
  );
}
export function Button({
  children,
  onClick,
  secondary = false,
  disabled = false,
  type = "button",
  className = "",
}: {
  children: ReactNode;
  onClick?: () => void;
  secondary?: boolean;
  disabled?: boolean;
  type?: "button" | "submit";
  className?: string;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`${secondary ? "button secondary" : "button"} ${className}`}
    >
      {children}
    </button>
  );
}
export function Next({
  children = "Continue",
  onClick,
}: {
  children?: ReactNode;
  onClick: () => void;
}) {
  return (
    <Button onClick={onClick}>
      {children}
      <ArrowRight size={20} />
    </Button>
  );
}
export function AudioButton({
  text,
  label = "Listen",
  rate = 1,
  onPlayed,
}: {
  text: string;
  label?: string;
  rate?: number;
  onPlayed?: () => void;
}) {
  const [error, setError] = useState("");
  return (
    <span className="audio-control">
      <button
        className="audio-button"
        onClick={async () => {
          setError("");
          try {
            await speak(text, rate);
            onPlayed?.();
          } catch (e) {
            if ((e as Error).name !== "AbortError")
              setError("Audio could not play. Please try again.");
          }
        }}
        title={audioSource(text)}
      >
        <SpeakerHigh size={20} />
        <span>{label}</span>
      </button>
      {error && (
        <span role="status" className="audio-error">
          {error}
        </span>
      )}
    </span>
  );
}
/** Readings sit over kanji only: 飲みます is の over 飲, then みます plain. */
function overKanji(text: string, reading: string) {
  let end = 0;
  while (
    end < text.length - 1 &&
    end < reading.length - 1 &&
    /[\u3040-\u30ff]/.test(text.at(-1 - end)!) &&
    text.at(-1 - end) === reading.at(-1 - end)
  )
    end++;
  let start = 0;
  while (
    start < text.length - end - 1 &&
    start < reading.length - end - 1 &&
    /[\u3040-\u30ff]/.test(text[start]) &&
    text[start] === reading[start]
  )
    start++;
  return {
    before: text.slice(0, start),
    kanji: text.slice(start, text.length - end),
    over: reading.slice(start, reading.length - end),
    after: end ? text.slice(-end) : "",
  };
}
export function Japanese({
  word,
  furigana = true,
  className = "",
}: {
  word: Word;
  furigana?: boolean;
  className?: string;
}) {
  return (
    <span lang="ja" className={`japanese ${className}`}>
      {word.parts.map((p, i) => {
        if (!furigana || !p.reading || !/[\u3400-\u9fff々]/.test(p.text))
          return <span key={i}>{p.text}</span>;
        const { before, kanji, over, after } = overKanji(p.text, p.reading);
        return (
          <span key={i}>
            {before}
            <ruby>
              {kanji}
              <rt>{over}</rt>
            </ruby>
            {after}
          </span>
        );
      })}
    </span>
  );
}
/** A wrong pick is switched off, which would drop the keyboard's place: a
 *  choice still open takes it, or the result once the question is closed. */
export function useNextChoice(misses: number, closed: boolean) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const at = document.activeElement;
    if (!misses && !closed) return;
    if (at !== document.body && !list.current?.contains(at)) return;
    const status = '[role="status"]';
    const next = closed
      ? (list.current?.querySelector<HTMLElement>(status) ??
        list.current?.parentElement?.querySelector<HTMLElement>(status))
      : list.current?.querySelector<HTMLElement>("button:not(:disabled)");
    if (closed) next?.setAttribute("tabindex", "-1");
    next?.focus({ preventScroll: true });
    if (closed) next?.scrollIntoView({ block: "nearest" });
  }, [misses, closed]);
  return list;
}
/** Renders "{漢字|かんじ}" markup as ruby: kana sit over the kanji only.
 *  `phrases` keeps each short clause on one line when it fits (speech bubbles, not long readings). */
export function Furigana({
  text,
  phrases,
}: {
  text: string;
  phrases?: boolean;
}) {
  const render = (s: string, key: string) =>
    s
      .split(/(\{[^|}]+\|[^}]+\})/)
      .filter(Boolean)
      .map((p, i) => {
        const m = /^\{([^|]+)\|([^}]+)\}$/.exec(p);
        return m ? (
          <ruby key={key + i}>
            {m[1]}
            <rt>{m[2]}</rt>
          </ruby>
        ) : (
          <span key={key + i}>{p}</span>
        );
      });
  return (
    <span lang="ja" className="furigana">
      {phrases
        ? (text.match(/[^。！？!?、]+[。！？!?、]*/g) ?? [text]).map((s, i) => (
            <span className="phrase" key={i}>
              {render(s, `${i}-`)}
            </span>
          ))
        : render(text, "")}
    </span>
  );
}
export function PageHeading({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <header className="page-heading">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {children}
    </header>
  );
}
/** An opened envelope with its sheet inside and the seal on top. */
export function Envelope({ seal = true }: { seal?: boolean }) {
  return (
    <span className="envelope" aria-hidden="true">
      <img src="/machine/env-back.webp" alt="" />
      <i />
      <img src="/machine/env-front.webp" alt="" />
      {seal && (
        <img className="envelope-seal" src="/machine/seal.webp" alt="" />
      )}
    </span>
  );
}
export function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    const previous = document.activeElement as HTMLElement;
    d?.showModal();
    return () => {
      d?.close();
      previous?.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="dialog-title">
        <h2>{title}</h2>
        <button
          className="icon-button"
          aria-label="Close dialog"
          onClick={onClose}
        >
          <X size={24} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
/** Follows a media query. */
export function useMedia(query: string) {
  const [on, setOn] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const list = matchMedia(query);
    const change = () => setOn(list.matches);
    change();
    list.addEventListener("change", change);
    return () => list.removeEventListener("change", change);
  }, [query]);
  return on;
}
const reduceMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/**
 * A kana or kanji drawn from KanjiVG centre-lines. Each stroke is inked along
 * its own path, start to end, the way a pen moves; numbers mark where each
 * stroke begins. Reduced motion shows the finished character at once.
 */
export function Stroke({
  char,
  size = 220,
  autoplay = false,
  numbers = true,
  credit = true,
}: {
  char: string;
  size?: number;
  autoplay?: boolean;
  numbers?: boolean;
  credit?: boolean;
}) {
  const [paths, setPaths] = useState<string[]>([]);
  const [starts, setStarts] = useState<[number, number][]>([]);
  const [error, setError] = useState(false);
  const willPlay = () => autoplay && !reduceMotion();
  const [playing, setPlaying] = useState(willPlay);
  const ink = useRef<SVGGElement>(null);
  const run = useRef<Animation[]>([]);
  useEffect(() => {
    setPaths([]);
    setStarts([]);
    setError(false);
    setPlaying(willPlay());
    const controller = new AbortController();
    fetch(
      `/strokes/${char.codePointAt(0)!.toString(16).padStart(5, "0")}.json`,
      { signal: controller.signal },
    )
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((d) => setPaths(d.paths))
      .catch((e) => {
        if (e.name !== "AbortError") {
          setError(true);
          setPlaying(false);
        }
      });
    return () => controller.abort();
    // willPlay reads only autoplay and the motion preference.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [char]);
  useEffect(() => {
    const strokes = [...(ink.current?.querySelectorAll("path") ?? [])];
    setStarts(
      strokes.map((s) => {
        const p = s.getPointAtLength(0);
        return [p.x, p.y];
      }),
    );
    if (autoplay && strokes.length) play();
    return () => run.current.forEach((a) => a.cancel());
    // play() reads the freshly rendered paths; it is stable for this char.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paths, autoplay]);
  function play() {
    const strokes = [...(ink.current?.querySelectorAll("path") ?? [])];
    run.current.forEach((a) => a.cancel());
    run.current = [];
    if (!strokes.length || reduceMotion()) return;
    setPlaying(true);
    let delay = 120;
    for (const s of strokes) {
      const length = s.getTotalLength();
      const duration = Math.max(240, length * 7);
      s.style.strokeDasharray = `${length}`;
      const a = s.animate(
        [{ strokeDashoffset: length }, { strokeDashoffset: 0 }],
        {
          duration,
          delay,
          easing: "cubic-bezier(0.45, 0, 0.25, 1)",
          fill: "backwards",
        },
      );
      run.current.push(a);
      delay += duration + 160;
    }
    run.current.at(-1)!.onfinish = () => setPlaying(false);
  }
  return (
    <figure className="stroke-demo" style={{ width: size }}>
      <div className="stroke-sheet" style={{ width: size, height: size }}>
        <svg
          viewBox="0 0 109 109"
          aria-label={`${char}, stroke order`}
          role="img"
        >
          <path d="M54.5 0v109M0 54.5h109" className="stroke-guide" />
          {paths.map((d, i) => (
            <path key={i} d={d} className="stroke-ghost" />
          ))}
          <g ref={ink}>
            {paths.map((d, i) => (
              <path key={i} d={d} className="stroke-ink" />
            ))}
          </g>
          {numbers &&
            starts.map(([x, y], i) => (
              <text
                key={i}
                x={x - 4.5}
                y={y - 3}
                className="stroke-number"
                aria-hidden="true"
              >
                {i + 1}
              </text>
            ))}
        </svg>
      </div>
      {error ? (
        <figcaption>Stroke data is unavailable for {char}.</figcaption>
      ) : (
        <figcaption>
          <button className="text-button" onClick={play} disabled={playing}>
            {playing ? <ArrowCounterClockwise /> : <Play />}
            {playing ? "Writing…" : "Watch the strokes"}
          </button>
          <span className="muted">
            {paths.length} stroke{paths.length === 1 ? "" : "s"}
          </span>
          {credit && (
            <small>Stroke order: KanjiVG, CC&nbsp;BY-SA&nbsp;3.0</small>
          )}
        </figcaption>
      )}
    </figure>
  );
}

const JAPANESE_RUN = /([\u3040-\u30ff\u3400-\u9fff々、。〜]+)/;
/** An English line with Japanese in it. The Japanese is marked as such, so it
 *  is read aloud properly and breaks between phrases. */
export function Mixed({ children }: { children?: string | null }) {
  if (!children) return null;
  return children.split(JAPANESE_RUN).map((part, i) =>
    i % 2 ? (
      <span key={i} lang="ja">
        {part}
      </span>
    ) : (
      part
    ),
  );
}
