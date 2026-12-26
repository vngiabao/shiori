/* One lesson, on the sheet in the machine. Every kind of question is the same
   few parts in the same places: what is asked at the top, the answers under it,
   one button to go on, and the line at the roller where the answer is typed.
   One tap answers a choice; only what is built or typed has a Check. */
import { SpeakerHigh } from "@phosphor-icons/react";
import { gsap } from "gsap";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  audioEpoch,
  playLines,
  queueReaction,
  recorded,
  soundOver,
  speak,
  speakChoice,
  speakReaction,
  stopAudio,
  stopLines,
  wordAudioText,
} from "../audio";
import {
  AudioButton,
  Furigana,
  Japanese,
  Mixed,
  Stroke,
  WordExample,
} from "../components";
import { lessons, packs, wordMap } from "../content";
import { db, finishLesson, recordAttempt } from "../db";
import { dialogueTake, playDialogue, playDialogueLine } from "../dialogueAudio";
import { kanaKind } from "../kana";
import { KanaAid } from "../KanaAid";
import { romajiVisible } from "../learning";
import { isLow, type Mark, type Pose } from "../machine/geometry";
import { still, strike, talking, useDeskState } from "../machine/store";
import { reactionFor, type Reaction } from "../persona";
import {
  goesOn,
  lessonOpen,
  listenHint,
  setSoundOff,
  useSoundOff,
} from "../quiet";
import { useReactionLine } from "../reactionState";
import { postalProgress } from "../rewards";
import { bellSound, keySound, verdictSound } from "../sfx";
import { plain } from "../text";
import type { Dialogue, Lesson as Lesson_, Profile, Support } from "../types";
import {
  dropPage,
  fresh,
  savePage,
  type Line,
  type Page,
  type PageState,
} from "./page";
import {
  canRetry,
  isRight,
  mend,
  pieces,
  readingTime,
  runSaid,
  tells,
  rightSoFar,
  saidAfter,
  toQuestion,
  whyNot,
  type Choice,
  type Question,
} from "./question";
import { ReadingText } from "./ReadingText";
import { adapt, comesAgain, reviewLesson, toRef, type Step } from "./steps";

export type Finished = {
  lesson: string;
  title: string;
  canDo: string;
  review: boolean;
  lines: Line[];
  level: number | null;
  awards: string[];
  watch: { pack: string; prompt: string } | null;
};

export function Lesson({
  page: opened,
  steps: planned,
  profile,
  onLeave,
  onFinish,
}: {
  page: Page;
  steps: Step[];
  profile: Profile;
  onLeave: () => void;
  onFinish: (done: Finished) => void;
}) {
  // What is still to come changes with the answers, and is kept with the page.
  const [{ page, steps }, setPlan] = useState({ page: opened, steps: planned });
  const [s, setState] = useState<PageState>(() =>
    mend(
      page.state,
      toQuestion(steps[page.state.i], {
        seed: page.state.i,
        quiet: false,
        near: wordsOf(lessonOf(page)),
      }),
    ),
  );
  const patch = (next: Partial<PageState>) =>
    setState((now) => ({ ...now, ...next }));
  const soundOff = useSoundOff();
  const quiet = soundOff || Boolean(s.silent);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  /** Nothing has sounded yet: a listening question can't be answered unheard.
   *  Only a recording that really started clears it. */
  const [unheard, setUnheard] = useState(true);
  /** Which attempt to play is the current one; an older one changes nothing. */
  const hearing = useRef(0);
  const [speaking, setSpeaking] = useState(-1);
  const saving = useRef(false);
  const settledAt = useRef(0);
  const sheet = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const act = useRef<HTMLButtonElement>(null);
  const print = useRef<HTMLDivElement>(null);
  const low = useLow();
  const roomy = useRoomy();
  // The question whose conversation is shown with its meaning.
  const [meant, setMeant] = useState(-1);

  const lesson = lessonOf(page);
  const step = steps[s.i];
  const near = useMemo(() => wordsOf(lesson), [lesson]);
  const q = useMemo(
    () => toQuestion(step, { seed: s.i, quiet, near }),
    [step, s.i, quiet, near],
  );
  const done = s.verdict !== null;
  const peeked = Boolean(q?.scene && !quiet && s.peeked.includes(q.scene.id));
  const support: Support =
    // Help stays help when sound is switched and the question offers another.
    s.help && q
      ? (q.help?.support ?? "transcript")
      : peeked
        ? "transcript"
        : s.told
          ? "furigana"
          : "none";
  const readings = s.help || done;
  const again = comesAgain(steps, s.i, s.back);
  // The lesson grows when that is said, not a moment before.
  const of = steps.length - (again && !done ? 1 : 0);
  const mark: Mark = done ? (s.lines.at(-1)?.mark ?? "") : "";
  const onKeys = Boolean(q?.onKeys) && !low;
  // A question too long for the paper above the roller gets the whole sheet.
  const [long, setLong] = useState(-1);
  const wanted = poseFor(step, q, quiet, low);
  const pose = wanted === "work" && long === s.i && !low ? "page" : wanted;
  const height = useWindowHeight();
  useLayoutEffect(() => {
    if (pose !== "work" || done) return;
    // The machine sets the sheet's size just after this; measure once it has.
    let frame = 0;
    let tries = 0;
    const measure = () => {
      const parts = [
        ...(sheet.current?.querySelectorAll(".tw-task, .tw-side") ?? []),
      ];
      if (document.documentElement.dataset.pose !== "work") {
        if (tries++ < 12) frame = requestAnimationFrame(measure);
      } else if (parts.some((e) => e.scrollHeight > e.clientHeight + 6))
        setLong(s.i);
    };
    measure();
    return () => cancelAnimationFrame(frame);
  }, [s.i, height, pose, done, roomy]);

  useEffect(() => lessonOpen(), []);
  useEffect(() => savePage({ ...page, state: s }), [page, s]);
  // A conversation read with sound off was read, even if sound comes back.
  const readScene = quiet
    ? step.kind === "scene"
      ? step.dialogue.id
      : q?.scene?.id
    : undefined;
  useEffect(() => {
    if (readScene && !s.peeked.includes(readScene))
      patch({ peeked: [...s.peeked, readScene] });
  }, [readScene]); // eslint-disable-line react-hooks/exhaustive-deps

  // So was a question: it stays a reading question to its end, wherever sound
  // is switched back on.
  useEffect(() => {
    if (soundOff && q && !done) patch({ silent: true });
  }, [soundOff, s.i]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── Sound ── */
  const hear = useCallback(async () => {
    if (!q?.hear && step.kind !== "scene") return;
    setError("");
    const mine = ++hearing.current;
    const sounded = () => {
      if (mine !== hearing.current) return;
      setUnheard(false);
      setError("");
    };
    try {
      if (step.kind === "scene") {
        await playDialogue(step.dialogue, (n) => {
          setSpeaking(n);
          talking(n >= 0);
          if (n === -1) patch({ heard: true });
        });
      } else if (q!.hear!.what === "word" && "word" in step)
        await speak(wordAudioText(step.word));
      else if (step.kind === "exercise") {
        const line = plain(step.ex.line ?? "");
        if (q!.hear!.what === "scene") {
          talking(true);
          // The second line can only start once the first has been heard.
          await playDialogue(q!.scene!, (n) => {
            if (n !== 0) sounded();
          });
          talking(false);
        } else if (q!.hear!.what === "said" && q!.scene)
          await playDialogueLine(
            q!.scene,
            Math.max(
              0,
              q!.scene.lines.findIndex((l) => plain(l.line) === line),
            ),
          );
        else await speak(line);
      }
      sounded();
    } catch (e) {
      if (mine !== hearing.current) return;
      talking(false);
      setSpeaking(-1);
      if ((e as Error).name !== "AbortError")
        setError(
          step.kind === "scene"
            ? "The conversation could not play, so it isn’t counted as heard. Play it again, or read it instead."
            : "The recording could not play. Try again, or turn sound off to read instead.",
        );
    }
  }, [q, step]);

  // Cancel the previous step before this one starts its own audio.
  useLayoutEffect(() => {
    stopLines();
    hearing.current++;
    setSpeaking(-1);
    setError("");
    setUnheard(true);
    if (!quiet && s.verdict === null && s.tries === 0) {
      const listens =
        step.kind === "scene" ||
        q?.hear?.what === "word" ||
        q?.hear?.what === "scene" ||
        q?.hear?.what === "said" ||
        (step.kind === "exercise" && step.ex.type === "reply");
      if (listens && !s.read) void hear();
    }
    return () => {
      stopLines();
      talking(false);
    };
  }, [s.i, quiet]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Say the Japanese that was just answered, then what Violetto thinks.
   *  Resolves once it has all been said, or was stopped. */
  async function react(
    kind: Reaction | null,
    say?: string,
    answer: "hidden" | "shown" = "shown",
  ) {
    const speakLine = kind ? queueReaction(kind, false, answer) : null;
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const before = audioEpoch();
    await wait(240);
    if (audioEpoch() !== before) return;
    try {
      if (say) {
        const playing = playLines([say]);
        const mine = audioEpoch();
        await playing;
        if (audioEpoch() !== mine) return;
      }
      await speakLine?.();
      if (speakLine) await soundOver();
    } catch (e) {
      if ((e as Error).name !== "AbortError")
        setError("Her voice could not play. Your answer is saved.");
    }
  }

  /* ── Answering ── */
  // A conversation met earlier on this page has been heard already.
  const known =
    q?.hear?.what === "scene" &&
    steps
      .slice(0, s.i)
      .some((x) =>
        x.kind === "scene"
          ? x.dialogue.id === q.scene?.id
          : x.kind === "exercise" && x.ex.dialogue === q.scene?.id,
      );
  const deaf =
    unheard &&
    !quiet &&
    !s.help &&
    !peeked &&
    s.tries === 0 &&
    !known &&
    Boolean(q?.hear) &&
    q?.skill === "listening";
  /** When this question came: a finger still on its way from the last one, or
   *  the second half of a double tap, answers nothing. */
  const turnedAt = useRef(0);
  useLayoutEffect(() => {
    turnedAt.current = performance.now();
  }, [s.i]);
  function choose(n: number, byKey = false) {
    if (!q || busy || done || s.out.includes(n)) return;
    if (performance.now() - turnedAt.current < 350) return;
    if (deaf) {
      if (!error) setError("Wait for the recording, then answer.");
      return;
    }
    keySound();
    strike();
    void check(n, byKey);
  }
  /** Hearing an answer is not giving it, but kanji that are heard are read. */
  function listen(say: string, c: Choice) {
    setError("");
    const first = tells(c) && !done && !s.tries && !s.help && !s.told;
    if (first) patch({ told: true });
    speak(say).catch((e) => {
      if (e.name === "AbortError") return;
      if (first) patch({ told: false });
      setError("The recording could not play. Please try again.");
    });
  }
  function help() {
    if (!q?.help || s.help || done) return;
    // A conversation once read stays read for every later question about it.
    const read = q.help.support === "transcript" && !q.words && q.scene?.id;
    patch({
      help: true,
      peeked: read && !s.peeked.includes(read) ? [...s.peeked, read] : s.peeked,
    });
    heading.current?.focus({ preventScroll: true });
  }
  const ready =
    !deaf &&
    (step.kind === "scene"
      ? quiet || s.heard || s.read
      : !q
        ? true
        : q.tiles.length
          ? s.picked.length === q.tiles.length
          : q.typed !== undefined
            ? Boolean(s.typed.trim())
            : s.choice !== null);

  /* ── Going on by itself ── */
  /** The wait that is running, if any: a newer one or a touch ends it. */
  const waitFor = useRef(0);
  /** How long the last of that wait is, once it can be seen on the button. */
  const [leaving, setLeaving] = useState(0);
  const stay = () => {
    waitFor.current++;
    setLeaving(0);
  };
  const nextRef = useRef(next);
  useEffect(() => {
    nextRef.current = next;
  });
  async function moveOn(asked: Question, said: Promise<void>) {
    const mine = ++waitFor.current;
    const from = performance.now();
    await said;
    if (mine !== waitFor.current) return;
    const left = Math.max(
      700,
      readingTime(asked, quiet) - (performance.now() - from),
    );
    setLeaving(left);
    await new Promise((r) => setTimeout(r, left));
    if (mine === waitFor.current) void nextRef.current();
  }
  useEffect(() => {
    // Anything but the button itself means: not yet.
    const touched = (e: Event) => {
      if (!(e.target as Element | null)?.closest?.(".tw-go")) stay();
    };
    const hidden = () => document.hidden && stay();
    const acts = ["pointerdown", "keydown", "wheel", "touchmove"] as const;
    for (const a of acts)
      window.addEventListener(a, touched, { passive: true, capture: true });
    document.addEventListener("visibilitychange", hidden);
    return () => {
      waitFor.current++;
      for (const a of acts)
        window.removeEventListener(a, touched, { capture: true });
      document.removeEventListener("visibilitychange", hidden);
    };
  }, []);

  async function check(picked = s.choice, byKey = false) {
    if (!q || saving.current || done || deaf) return;
    const right = isRight(q, { ...s, choice: picked });
    const first = s.tries === 0;
    if (first) {
      // The first answer is the evidence. A second try teaches, but it is
      // never written down as remembered.
      saving.current = true;
      setBusy(true);
      try {
        await recordAttempt({
          itemId: q.itemId,
          skill: q.skill,
          correct: right,
          support,
          source: page.review ? "review" : lesson.id,
        });
      } catch {
        setError("Your answer could not be saved. Try again before moving on.");
        return;
      } finally {
        saving.current = false;
        setBusy(false);
      }
    }
    let plan = steps;
    let back = s.back;
    if (first && !page.review) {
      const next = adapt(steps, s.i, right, s.back);
      back = next.back;
      if (next.steps !== steps) {
        plan = next.steps;
        setPlan({ page: { ...page, steps: plan.map(toRef) }, steps: plan });
      }
    }
    if (!right && first && canRetry(q)) {
      const kept = q.tiles.length ? rightSoFar(q, s.picked) : 0;
      patch({
        tries: 1,
        choice: null,
        streak: 0,
        out: picked !== null && !q.tiles.length ? [picked] : [],
        picked: s.picked.slice(0, kept),
        back,
      });
      verdictSound(false);
      // The answer that was touched is said, whether it was right or not.
      const tapped =
        picked === null
          ? undefined
          : q.onKeys
            ? keySay(step, picked)
            : q.choices[picked]?.say;
      void react("retry", q.onKeys ? tapped : voiced(tapped), "hidden");
      heading.current?.focus({ preventScroll: true });
      return;
    }
    const how: Mark = !right
      ? "open"
      : !first
        ? "fix"
        : support !== "none"
          ? "pencil"
          : "";
    const streak = how === "" ? s.streak + 1 : 0;
    settledAt.current = performance.now();
    patch({
      choice: picked,
      verdict: right,
      streak,
      out:
        !right && picked !== null && !q.tiles.length
          ? [...s.out, picked]
          : s.out,
      lines: [...s.lines, { ink: q.ink, mark: how }],
      back,
    });
    verdictSound(right, Math.max(streak, 1));
    strike();
    const after = saidAfter(q, q.answer);
    const said = react(
      how === "fix" || how === "open"
        ? how === "open" && first
          ? "retry"
          : null
        : reactionFor(true, support !== "none"),
      q.onKeys && picked !== null
        ? keySay(step, picked)
        : voiced(after.say, after.orElse),
    );
    // It waits after a miss, where there is more to read, at the end, and for
    // whoever answers with the keyboard or a screen reader.
    const more = step.kind === "exercise" && step.lastForScene && q.scene;
    if (right && first && !more && !byKey && s.i + 1 < plan.length && goesOn())
      void moveOn(q, said);
  }

  async function next() {
    if (saving.current) return;
    stay();
    // The moment after a correction, a second Enter must not skip the reason.
    if (done && mark && performance.now() - settledAt.current < 350) return;
    stopLines();
    if (step.kind === "meet" || step.kind === "kana-meet") {
      saving.current = true;
      setBusy(true);
      try {
        for (const w of step.kind === "meet" ? step.words : [step.word])
          await recordAttempt({
            itemId: w.id,
            skill: page.skill,
            correct: null,
            support: "meaning",
            source: lesson.id,
          });
      } catch {
        setError("These could not be saved. Try again before moving on.");
        return;
      } finally {
        saving.current = false;
        setBusy(false);
      }
    }
    if (s.i + 1 < steps.length) {
      feed(sheet.current);
      patch({ ...fresh, i: s.i + 1 });
      return;
    }
    await finish();
  }
  async function finish() {
    saving.current = true;
    setBusy(true);
    try {
      let level: number | null = null;
      let awards: string[] = [];
      if (!page.review) {
        const [history, before] = await Promise.all([
          db.attempts.toArray(),
          db.completions.toArray(),
        ]);
        const was = postalProgress(history, before);
        await finishLesson(lesson.id, lesson.canDo);
        const now = postalProgress(history, await db.completions.toArray());
        level = now.level > was.level ? now.level : null;
        awards = now.stamps
          .filter(
            (x) =>
              x.at !== undefined &&
              was.stamps.find((b) => b.id === x.id)?.at === undefined,
          )
          .map((x) => x.title);
      }
      const pack = packs.find((p) => p.lessons.some((l) => l.id === lesson.id));
      dropPage(page.key);
      finished.current = true;
      onFinish({
        lesson: lesson.id,
        title: page.title,
        canDo: lesson.canDo,
        review: page.review,
        lines: s.lines,
        level,
        awards,
        watch: pack?.watch
          ? { pack: pack.id, prompt: pack.watch.prompt }
          : null,
      });
    } catch {
      setError("The finished page could not be saved. Please try again.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  const finished = useRef(false);

  const go = (byKey = false) => {
    if (busy) return;
    if (!q || done) {
      if (step.kind !== "scene" || ready) void next();
    } else if (ready) void check(s.choice, byKey);
  };
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (e.repeat || e.isComposing || e.ctrlKey || e.metaKey || e.altKey)
        return;
      const target = e.target as HTMLElement;
      if (e.key === "Escape") return onLeave();
      if (target.closest("input,textarea,select,[contenteditable]")) return;
      if (q && !done) {
        const n = Number(e.key) - 1;
        if (n >= 0 && n < q.choices.length) {
          e.preventDefault();
          return choose(n);
        }
        // On the keys, your own keyboard types the sound itself.
        const typed = q.onKeys
          ? q.choices.findIndex((c) => c.text === e.key.toLowerCase())
          : -1;
        if (typed >= 0) {
          e.preventDefault();
          return choose(typed);
        }
      }
      if (
        e.key === "Enter" &&
        (!target.closest("button,a,summary") || target.closest(".tw-go"))
      ) {
        e.preventDefault();
        go(true);
      }
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  });

  /* ── What the machine shows ── */
  const kind: Reaction | null =
    done && (mark === "" || mark === "pencil")
      ? reactionFor(true, mark === "pencil")
      : (s.tries && !done) || (mark === "open" && s.tries === 0)
        ? "retry"
        : null;
  const teacher = useReactionLine(kind ?? "correct");
  useDeskState({
    pose,
    held: false,
    line: kind,
    drawing: kind
      ? s.tries && !done
        ? "startle"
        : teacher.pose === "proud"
          ? // Folded arms read as cross, so a right answer never gets them.
            "celebrate"
          : teacher.pose
      : done
        ? "encourage"
        : support !== "none"
          ? "peek"
          : s.typed
            ? "write"
            : step.kind === "scene" || q?.hear
              ? "listen"
              : step.kind === "meet" || step.kind === "kana-meet"
                ? lesson.id.startsWith("keigo")
                  ? "bow"
                  : "read"
                : q?.onKeys
                  ? "point"
                  : "think",
    resting: metSoFar(steps, s.i),
    keys:
      q && onKeys
        ? {
            labels: q.choices.map((c) => c.text),
            japanese: Boolean(q.choices[0]?.japanese),
            out: s.out,
            lift: s.help && !done ? q.answer : null,
            hit: done ? q.answer : null,
            live: !done && !busy && !deaf,
            press: choose,
          }
        : null,
    greet: () => {
      if (kind) speakReaction(kind, true).catch(() => undefined);
      else void hear();
    },
  });

  // A new line: it settles up from the roller and the question takes focus.
  const travelled = useRef("");
  useLayoutEffect(() => {
    const far = travelled.current !== pose;
    travelled.current = pose;
    heading.current?.focus({ preventScroll: true });
    // In a very short window the sheet itself is what scrolls.
    sheet.current?.scrollTo(0, 0);
    sheet.current?.querySelector(".tw-task")?.scrollTo(0, 0);
    if (still()) return;
    const tween = gsap.fromTo(
      sheet.current!.querySelectorAll(".tw-task > *"),
      { opacity: 0.001, y: 8 },
      {
        opacity: 1,
        y: 0,
        duration: 0.2,
        delay: far ? 0.24 : 0,
        ease: "tw-out",
        clearProps: "opacity,transform",
      },
    );
    return () => {
      tween.progress(1).kill();
    };
  }, [s.i]); // eslint-disable-line react-hooks/exhaustive-deps

  // The answer is struck letter by letter, then the bell rings.
  const struck = useRef(false);
  useLayoutEffect(() => {
    if (!done) {
      struck.current = true;
      return;
    }
    act.current?.focus({ preventScroll: true });
    sheet.current
      ?.querySelector(".tw-option.correct")
      ?.scrollIntoView({ block: "nearest" });
    const ink = print.current?.querySelector(".tw-ink");
    if (!struck.current || !ink || still()) return;
    const n = Math.max(2, Math.min(9, plain(q?.ink ?? "").length));
    const tween = gsap.fromTo(
      ink,
      { clipPath: "inset(-30% 100% -30% 0)" },
      {
        clipPath: "inset(-30% 0% -30% 0)",
        duration: Math.min(0.32, n * 0.036),
        ease: `steps(${n})`,
        clearProps: "clipPath",
        onComplete: bellSound,
      },
    );
    return () => {
      tween.progress(1).kill();
    };
  }, [done]); // eslint-disable-line react-hooks/exhaustive-deps
  useFit(print, [s, quiet, pose, readings]);
  // Said on the first few questions whose answers can be listened to.
  const [hint, setHint] = useState(-1);
  // A speaker beside some answers only would point one of them out.
  const canListen =
    !quiet &&
    !onKeys &&
    Boolean(q?.choices.length && q.choices.every((c) => voiced(c.say)));
  useEffect(() => {
    if (canListen && listenHint()) setHint(s.i);
  }, [s.i, canListen]); // eslint-disable-line react-hooks/exhaustive-deps
  const waiting = useWaiting(Boolean(q?.help) && !s.help && !done, [s]);

  const jp = (text: string) =>
    readings ? <Furigana text={text} /> : <span lang="ja">{plain(text)}</span>;
  const answerSound = quiet ? undefined : q?.sound;
  const hearAnswer = answerSound && (
    <button
      className="tw-link"
      // Its place is kept from the start, so nothing moves when it comes.
      style={{ visibility: done ? undefined : "hidden" }}
      disabled={!done}
      onClick={() => {
        setError("");
        speak(voiced(answerSound, q?.soundElse) ?? answerSound).catch((e) => {
          if (e.name !== "AbortError")
            setError("The recording could not play. Please try again.");
        });
      }}
    >
      <SpeakerHigh size={20} aria-hidden="true" />
      Hear it
    </button>
  );
  const helpButton = q?.help && (
    <button
      className={`tw-help${waiting ? " is-up" : ""}`}
      style={{ visibility: s.help || done ? "hidden" : undefined }}
      disabled={s.help || done}
      onClick={help}
    >
      <span className="tw-cap-small" aria-hidden="true" />
      <span>
        {q.help.label}{" "}
        <small>
          counts as helped
          {canListen && q.choices.some(tells) && ", so does kanji audio"}
        </small>
      </span>
    </button>
  );
  // The answer's sound takes the help's place, so nothing moves when it comes.
  const aside = (hear: ReactNode) =>
    (hear || helpButton) && (
      <span className="tw-swap">
        {hear}
        {helpButton}
      </span>
    );
  const hearButton = q?.hear && (
    <button
      className="tw-link"
      style={{ visibility: onKeys && done ? "hidden" : undefined }}
      disabled={onKeys && done}
      onClick={() => void hear()}
    >
      <SpeakerHigh size={20} aria-hidden="true" />
      {q.hear.label}
    </button>
  );
  // On a wide sheet the text or the conversation stands beside its question,
  // so neither can push the other out of sight.
  const talk = q?.scene && !q.words && (
    <SaidLines
      dialogue={q.scene}
      ruby={!quiet || s.help}
      // Kept covered until its last question: the others are still to be heard.
      veiled={
        !quiet &&
        !s.help &&
        !(done && step.kind === "exercise" && step.lastForScene)
      }
      meaning={done && meant === s.i}
    />
  );
  const beside =
    roomy && Boolean(q) && !onKeys && Boolean(talk || q?.readings.length);
  const texts = q?.readings.map((r) => (
    <ReadingText
      key={r.id}
      reading={r}
      supported={readings}
      onSupport={done ? undefined : help}
    />
  ));
  const ask = q && (
    <>
      {onKeys ? (
        <div className="tw-row">
          <h1 ref={heading} tabIndex={-1}>
            {q.heading}
          </h1>
          {hearButton ? (
            <>
              <span className="tw-swap">
                {hearButton}
                {hearAnswer}
              </span>
              {helpButton}
            </>
          ) : (
            aside(hearAnswer)
          )}
        </div>
      ) : (
        <div className="tw-row is-top">
          <h1 ref={heading} tabIndex={-1}>
            {q.heading}
          </h1>
          <div className="tw-asides">
            {hearButton}
            {q.readings.length
              ? q.hear?.what !== "line" && hearAnswer
              : aside(q.hear?.what !== "line" && hearAnswer)}
          </div>
        </div>
      )}
      {q.context && <p className="tw-context">{q.context}</p>}
      {q.statement && (
        <p className="tw-statement">
          {q.statement}
          {q.kana && readings && <small className="tw-roman">{q.romaji}</small>}
        </p>
      )}
      {/* The line stands with its question; the answer types it below. */}
      {q.gap && (
        <p className="tw-said is-gap">
          {/* Its longest filling, unseen, keeps the room it may need. */}
          <span className="tw-room" aria-hidden="true">
            <Gap line={q.gap} fill={longest(q)} jp={ruby} />
          </span>
          <Gap
            line={q.gap}
            fill={q.choices[done ? q.answer : (s.choice ?? -1)]?.text}
            jp={jp}
          />
        </p>
      )}
      {q.show && !q.onKeys && (
        <p className={`tw-said${"word" in step ? " is-word" : ""}`}>
          {jp(q.show)}
          {readings && q.romaji && q.help?.support === "romaji" && (
            <small className="tw-roman">{q.romaji}</small>
          )}
        </p>
      )}
      {q.hint && (
        // Its line is kept from the start, so help moves nothing.
        <p
          className={`tw-said${s.help || done ? "" : " is-veiled"}`}
          aria-hidden={!(s.help || done) || undefined}
        >
          {jp(q.hint)}
        </p>
      )}
      {q.words && !q.onKeys && (
        <p
          className={`tw-said${quiet || readings ? "" : " is-veiled"}`}
          aria-hidden={quiet || readings ? undefined : true}
        >
          {jp(q.words)}
        </p>
      )}
      {!onKeys && q.choices.length > 0 && (
        <div
          className={`tw-options${beside || wide(q) ? " is-wide" : ""}`}
          role="group"
          aria-label="Answers"
        >
          {q.choices.map((c, n) => {
            const out = s.out.includes(n);
            const say = canListen ? voiced(c.say) : undefined;
            return (
              <div key={n} className={`tw-choice${say ? " is-voiced" : ""}`}>
                <button
                  className={`tw-option${done && n === q.answer ? " correct" : ""}${out ? " missed" : ""}`}
                  disabled={done || busy || out}
                  aria-disabled={deaf || undefined}
                  // A click without a finger or a mouse comes from the keyboard
                  // or a screen reader.
                  onClick={(e) => choose(n, e.detail === 0)}
                >
                  <span className="tw-cap-small">{n + 1}</span>
                  {c.japanese ? jp(c.text) : <span>{c.text}</span>}
                  {readings && c.romaji && q.help?.support === "romaji" && (
                    <small className="tw-roman">{c.romaji}</small>
                  )}
                </button>
                {say && (
                  <button
                    className="tw-listen"
                    aria-label={`Listen to ${plain(c.text)}${tells(c) && !s.help && !done ? ". Counts as helped" : ""}`}
                    onClick={() => listen(say, c)}
                  >
                    <SpeakerHigh size={22} aria-hidden="true" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
      {q.tiles.length > 0 && (
        <div className="tw-tiles">
          {mixed(q, s.i).map((n) => (
            <button
              key={n}
              className="tw-tile"
              disabled={
                done ||
                busy ||
                s.picked.includes(n) ||
                s.picked.length === q.tiles.length
              }
              onClick={() => {
                keySound();
                strike();
                patch({ picked: [...s.picked, n] });
                // は and へ sound one way in a word and another in a sentence.
                const kana = pieces(q)[n];
                if (q.kana && !"はへ".includes(kana)) speakChoice(kana);
              }}
            >
              {jp(pieces(q)[n])}
            </button>
          ))}
        </div>
      )}
      {/* Under the answers, so asking for the words hides none of them. */}
      {!beside && (quiet || s.help) && talk}
      {/* What was said, once its last question is done. Beside the conversation
          only the meaning is missing, and it goes in there. Below the answers
          its room is kept from the start, so an answer moves nothing. */}
      {step.kind === "exercise" &&
        step.lastForScene &&
        q.scene &&
        (beside ? (
          done && (
            <button
              className="tw-link tw-meaning"
              onClick={() => setMeant(meant === s.i ? -1 : s.i)}
            >
              {meant === s.i ? "Hide the meaning" : "Show the meaning"}
            </button>
          )
        ) : (
          <details
            className="tw-transcript"
            style={done ? undefined : { visibility: "hidden" }}
          >
            <summary>Read what was said</summary>
            {done && <SaidLines dialogue={q.scene} ruby meaning />}
          </details>
        ))}
    </>
  );
  // A question opens at its top. The text keeps its place until it changes.
  const asked = !beside ? (
    <>
      {texts}
      {ask}
    </>
  ) : talk ? (
    <>
      <div className="tw-side" key={`ask ${s.i}`}>
        {ask}
      </div>
      <Aside label="The conversation" key={q?.scene?.id}>
        {talk}
      </Aside>
    </>
  ) : (
    <>
      <Aside label="The text" key={q?.readings.map((r) => r.id).join()}>
        {texts}
      </Aside>
      <div className="tw-side" key={`ask ${s.i}`}>
        {ask}
      </div>
    </>
  );

  const showPrint =
    q && (pose !== "page" || q.gap || q.tiles.length || q.typed !== undefined);

  return (
    <main
      id="main-content"
      className="tw-lesson"
      data-step={step.kind === "exercise" ? step.ex.type : step.kind}
    >
      <header className="tw-bar is-lesson">
        <button aria-label="Leave lesson" onClick={onLeave}>
          Leave
        </button>
        <button
          className="tw-sound"
          aria-pressed={soundOff}
          aria-label="Sound off: read instead of listening"
          onClick={() => {
            stopAudio();
            // What was already read can't become a listening question.
            if (soundOff && step.kind === "scene") patch({ read: true });
            setSoundOff(!soundOff);
          }}
        >
          {soundOff ? "Sound off" : "Sound on"}
        </button>
        <span className="tw-lesson-title">{page.title}</span>
        <Ruler at={s.i + (done ? 1 : 0)} of={of} />
        <span className="tw-count">
          {s.i + 1} of {of}
        </span>
      </header>
      <div className={`tw-sheet is-${pose}`} ref={sheet}>
        <div
          className={`tw-task${beside ? " is-beside" : q?.scene && !quiet ? " is-heard" : ""}`}
          tabIndex={-1}
        >
          {step.kind === "kana-meet" ? (
            <KanaMeet key={step.word.id} step={step} heading={heading} />
          ) : step.kind === "meet" ? (
            <Meet
              step={step}
              heading={heading}
              romaji={romajiVisible(profile.created, profile.romaji)}
            />
          ) : step.kind === "grammar" ? (
            <Grammar step={step} heading={heading} />
          ) : step.kind === "scene" ? (
            <Scene
              dialogue={step.dialogue}
              heading={heading}
              speaking={speaking}
              read={s.read || quiet}
              quiet={quiet}
              onPlay={() => void hear()}
              onRead={() => {
                stopLines();
                talking(false);
                setSpeaking(-1);
                patch({
                  read: true,
                  heard: true,
                  peeked: [...s.peeked, step.dialogue.id],
                });
              }}
            />
          ) : q ? (
            asked
          ) : null}
          {error && (
            <p role="alert" className="tw-error">
              {error}
            </p>
          )}
        </div>
        <div
          className={`tw-foot${q?.choices.length && !done && !s.tries ? " is-idle" : ""}`}
        >
          <div
            role="status"
            className={
              done
                ? `tw-verdict ${mark === "" || mark === "pencil" ? "good" : "try-again"}`
                : s.tries
                  ? "try-again"
                  : ""
            }
          >
            <Foot
              q={q}
              s={s}
              step={step}
              mark={mark}
              peeked={peeked}
              listShown={Boolean(q?.onKeys) && !onKeys}
              hint={hint === s.i}
              again={again}
            />
          </div>
          {!(q?.onKeys && !done) && (
            <button
              ref={act}
              className={`tw-go${leaving ? " is-leaving" : ""}`}
              // One tap answers a choice, so its button only keeps its place.
              style={
                {
                  visibility: q?.choices.length && !done ? "hidden" : undefined,
                  "--wait": `${leaving}ms`,
                } as React.CSSProperties
              }
              disabled={busy || (!done && !ready)}
              onClick={(e) => go(e.detail === 0)}
            >
              {label(step, q, done, ready, s.i + 1 === steps.length)}
            </button>
          )}
        </div>
        {showPrint && q && (
          <div
            ref={print}
            className={`tw-print${mark ? ` is-${mark}` : ""}${q.gap && !done ? " is-coming" : ""}`}
            role="group"
            aria-label="Your line"
          >
            {/* A sentence with a gap is set here unseen from the start, so
                writing it moves nothing. */}
            {done || q.gap ? (
              <span className="tw-ink" aria-hidden={!done || undefined}>
                {q.gap ? (
                  <Gap
                    line={q.gap}
                    fill={q.choices[q.answer]?.text}
                    jp={ruby}
                  />
                ) : (
                  <Furigana text={q.ink} />
                )}
              </span>
            ) : q.typed !== undefined ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  go();
                }}
              >
                <label className="sr-only" htmlFor="tw-typed">
                  {q.kana
                    ? "The word, in kana or letters"
                    : q.accept
                      ? "Your reply in Japanese"
                      : "Reading in kana"}
                </label>
                <input
                  id="tw-typed"
                  type="text"
                  lang="ja"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder={
                    q.kana
                      ? "Type it in kana or letters"
                      : q.accept
                        ? "Type it in Japanese"
                        : "Type it in kana"
                  }
                  value={s.typed}
                  onChange={(e) => {
                    strike();
                    patch({ typed: e.target.value });
                  }}
                />
              </form>
            ) : q.tiles.length ? (
              s.picked.length ? (
                s.picked.map((n, k) => (
                  <button
                    key={k}
                    disabled={busy}
                    aria-label={`Take back ${plain(pieces(q)[n])}`}
                    onClick={() => {
                      keySound("back");
                      patch({ picked: s.picked.filter((_, j) => j !== k) });
                    }}
                  >
                    {jp(pieces(q)[n])}
                  </button>
                ))
              ) : (
                <em>
                  Tap the {q.kana ? "kana" : "words"} in order. Tap again to
                  take one back.
                </em>
              )
            ) : q.onKeys && q.show ? (
              <span lang="ja">{q.show}</span>
            ) : s.choice !== null && q.choices[s.choice]?.japanese ? (
              jp(q.choices[s.choice].text)
            ) : (
              <i className="tw-rule" />
            )}
          </div>
        )}
      </div>
    </main>
  );
}

/* ── Pieces ── */
function Ruler({ at, of }: { at: number; of: number }) {
  // Four small marks to a step while they can still be told apart.
  const parts = of <= 14 ? of * 4 : of;
  return (
    <div
      className="tw-ruler"
      role="progressbar"
      aria-label="Lesson progress"
      aria-valuemin={0}
      aria-valuemax={of}
      aria-valuenow={at}
    >
      {Array.from({ length: parts + 1 }, (_, n) => (
        <i
          key={n}
          style={{ left: `${(n / parts) * 100}%` }}
          className={parts === of || n % 4 === 0 ? "is-step" : ""}
        />
      ))}
      <b style={{ transform: `translateX(${(at / of) * 100}%)` }} />
    </div>
  );
}
function Foot({
  q,
  s,
  step,
  mark,
  peeked,
  listShown,
  hint,
  again,
}: {
  q: Question | null;
  s: PageState;
  step: Step;
  mark: Mark;
  peeked: boolean;
  listShown: boolean;
  hint: boolean;
  again: string | null;
}) {
  if (step.kind === "scene")
    return s.read && s.peeked.includes(step.dialogue.id) ? (
      <p>Reading first makes the next answers count as helped.</p>
    ) : null;
  if (!q) return null;
  const stop = /[.!?。…]$/.test(q.meaning || q.tip) ? "" : ".";
  if (s.verdict !== null)
    return (
      <p>
        <strong>
          {
            {
              "": "Right.",
              pencil: "Right, with help.",
              fix: "Corrected.",
              open: "Here it is.",
            }[mark]
          }
        </strong>{" "}
        <Mixed>{q.tip}</Mixed>
        {q.meaning &&
          (step.kind === "exercise" && step.ex.type === "reply"
            ? ` They said: “${q.meaning}”`
            : ` “${q.meaning}”`)}
        {again && <Mixed>{`${stop} ${again} comes back at the end.`}</Mixed>}
        {mark === "open" && !again && `${stop} It comes back in review.`}
        {mark === "" && runSaid(s.streak) && `${stop} ${s.streak} in a row.`}
      </p>
    );
  if (s.tries)
    return (
      <p>
        <strong>Not yet.</strong>{" "}
        <Mixed>{whyNot(q, s.out.at(-1) ?? null, s.picked.length)}</Mixed> One
        more try.
      </p>
    );
  if (s.help || s.told)
    return (
      <p>
        {s.help &&
          q.onKeys &&
          (listShown
            ? `It is number ${q.answer + 1}. `
            : "The key that rose is the one. ")}
        With help, so it comes back in review.
      </p>
    );
  if (peeked) return <p>You read this one first, so it counts as helped.</p>;
  if (hint)
    return (
      <p>
        One tap answers.{" "}
        {q.choices.some(tells)
          ? "Hearing kanji first counts as helped."
          : "The speaker lets you listen first."}
      </p>
    );
  return null;
}
function Gap({
  line,
  fill,
  jp,
}: {
  line: string;
  fill?: string;
  jp: (t: string) => ReactNode;
}) {
  const [before, after = ""] = line.split("＿＿");
  return (
    <span lang="ja">
      {jp(before)}
      <span className={`tw-gap${fill ? " is-set" : ""}`}>
        {fill ? jp(fill) : "　"}
      </span>
      {jp(after)}
    </span>
  );
}
type Head = { heading: React.RefObject<HTMLHeadingElement | null> };
function KanaMeet({
  step,
  heading,
}: { step: Extract<Step, { kind: "kana-meet" }> } & Head) {
  const { word } = step;
  const kind = kanaKind(word);
  const [error, setError] = useState("");
  return (
    <>
      <h1 ref={heading} tabIndex={-1}>
        {kind === "sound"
          ? "Meet a new sound."
          : `Meet a new ${kind === "katakana" ? "katakana" : "hiragana"}.`}
      </h1>
      <div className="tw-kana">
        {[...word.text].length === 1 ? (
          <Stroke char={word.text} size={220} autoplay />
        ) : (
          <p className="tw-glyph" lang="ja">
            {word.text}
          </p>
        )}
        <div className="tw-kana-facts">
          <button
            className="tw-sound-out"
            aria-label={`Hear ${word.text}, ${word.romaji}`}
            onClick={() => {
              setError("");
              speak(wordAudioText(word)).catch((e) => {
                if (e.name !== "AbortError")
                  setError("The sound could not play. Please try again.");
              });
            }}
          >
            <span>{word.romaji}</span>
            <SpeakerHigh size={22} aria-hidden="true" />
          </button>
          {kind === "sound" && <p>{word.meaning}</p>}
          <KanaAid word={word} />
          {error && (
            <p role="alert" className="tw-error">
              {error}
            </p>
          )}
        </div>
      </div>
    </>
  );
}
function Meet({
  step,
  heading,
  romaji,
}: { step: Extract<Step, { kind: "meet" }>; romaji: boolean } & Head) {
  const one = step.words.length === 1;
  return (
    <>
      <h1 ref={heading} tabIndex={-1}>
        {one ? "A new word" : "New words"}
      </h1>
      <p className="tw-context">
        Listen to each one and say it once. {one ? "It comes" : "They come"}{" "}
        back later
        {step.words.every((w) => w.exampleRuby) ? "" : " in new sentences"}.
      </p>
      <ul className="tw-words-list">
        {step.words.map((w) => (
          <li key={w.id}>
            <span className="tw-word">
              <Japanese word={w} />
            </span>
            <span className="tw-word-meaning">
              <b>{w.meaning}</b>
              {romaji && <span className="romaji">{w.romaji}</span>}
              {w.register !== "neutral" && <span>{w.register}</span>}
            </span>
            <AudioButton text={wordAudioText(w)} label="Hear" />
            <WordExample word={w} />
          </li>
        ))}
      </ul>
    </>
  );
}
function Grammar({
  step,
  heading,
}: { step: Extract<Step, { kind: "grammar" }> } & Head) {
  return (
    <>
      <h1 ref={heading} tabIndex={-1}>
        Notice how this works.
      </h1>
      {step.notes.map((g) => (
        <section className="tw-note" key={g.id}>
          <h2>{g.title}</h2>
          <p>{g.explanation}</p>
          <p>
            <b>How to build it:</b> {g.formation}
          </p>
          {g.examples?.map((e, i) => (
            <div className="tw-example" key={i}>
              <p className="tw-said">
                <Furigana text={e.ja} />
              </p>
              <p>{e.en}</p>
              <AudioButton text={plain(e.ja)} />
            </div>
          ))}
          {g.mistake && (
            <p>
              <b>Watch for:</b> {g.mistake}
            </p>
          )}
        </section>
      ))}
    </>
  );
}
/** The first listen: speakers are named, their words are not shown yet. */
function Scene({
  dialogue,
  heading,
  speaking,
  read,
  quiet,
  onPlay,
  onRead,
}: {
  dialogue: Dialogue;
  speaking: number;
  read: boolean;
  quiet: boolean;
  onPlay: () => void;
  onRead: () => void;
} & Head) {
  return (
    <>
      <h1 ref={heading} tabIndex={-1}>
        {read ? "Read it through." : "Listen first. No words yet."}
      </h1>
      <p className="tw-context">{dialogue.scene}</p>
      {read ? (
        <SaidLines dialogue={dialogue} ruby={!quiet} />
      ) : (
        <ol className="tw-cast" aria-label="Speakers">
          {dialogue.lines.map((l, i) => {
            const seconds = speaking === i ? length(dialogue, i) : 0;
            return (
              <li key={i} className={speaking === i ? "is-speaking" : ""}>
                <span>{l.speaker}</span>
                <i
                  style={{
                    width: `${Math.min(100, 14 + plain(l.line).length * 2.6)}%`,
                  }}
                >
                  <b
                    style={{
                      transform: speaking >= i ? "scaleX(1)" : "scaleX(0)",
                      transitionDuration: `${seconds}s`,
                    }}
                  />
                </i>
              </li>
            );
          })}
        </ol>
      )}
      {!quiet && (
        <div className="tw-row">
          <button className="tw-link" onClick={onPlay}>
            <SpeakerHigh size={20} aria-hidden="true" />
            Play it again
          </button>
          {!read && (
            <button className="tw-link" onClick={onRead}>
              Read it instead
            </button>
          )}
        </div>
      )}
    </>
  );
}
const length = (d: Dialogue, i: number) => {
  try {
    return dialogueTake(d, i).seconds;
  } catch {
    return 1;
  }
};
/** The part beside a question. It scrolls on its own when it is long, and is
 *  a stop for the keyboard only then. */
function Aside({ label, children }: { label: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [long, setLong] = useState(false);
  useLayoutEffect(() => {
    const el = box.current!;
    const seen = new ResizeObserver(() =>
      setLong(el.scrollHeight > el.clientHeight + 1),
    );
    for (const part of [el, ...el.children]) seen.observe(part);
    return () => seen.disconnect();
  }, []);
  return (
    <div
      ref={box}
      className="tw-side is-source"
      role="region"
      aria-label={label}
      tabIndex={long ? 0 : undefined}
    >
      {children}
    </div>
  );
}
function SaidLines({
  dialogue,
  ruby,
  meaning = false,
  veiled = false,
}: {
  dialogue: Dialogue;
  ruby: boolean;
  meaning?: boolean;
  /** Who speaks is shown; what they say is a line still to be written. */
  veiled?: boolean;
}) {
  return (
    <ol className={`tw-lines${veiled ? " is-veiled" : ""}`}>
      {dialogue.lines.map((l, i) => (
        <li key={i}>
          <span>{l.speaker}</span>
          <p aria-hidden={veiled || undefined}>
            {/* A line breaks between its sentences before it breaks inside one. */}
            {l.line
              .split(/(?<=[。？！])(?![。？！」』）])/)
              .map((sentence, n) => (
                <span className="tw-sentence" key={n}>
                  {ruby ? (
                    <Furigana text={sentence} />
                  ) : (
                    <span lang="ja">{plain(sentence)}</span>
                  )}
                </span>
              ))}
            {meaning && (
              <small>
                {l.romaji}
                <span>{l.meaning}</span>
              </small>
            )}
          </p>
        </li>
      ))}
    </ol>
  );
}

/* ── Small rules ── */
const lessonOf = (page: Page) =>
  page.lesson === reviewLesson.id
    ? reviewLesson
    : // Never written down as a review, whatever the shelf has at this moment.
      (lessons.find((l) => l.id === page.lesson) ?? {
        ...reviewLesson,
        id: page.lesson,
        title: page.title,
      });
const wordsOf = (lesson: Lesson_) =>
  lesson.words.map((id) => wordMap[id]).filter(Boolean);
/** The first of these that Violetto recorded. Never a device's own voice. */
const voiced = (...lines: (string | undefined)[]) =>
  lines.find((l) => recorded(l));
function poseFor(
  step: Step,
  q: Question | null,
  quiet: boolean,
  low: boolean,
): Pose {
  if (step.kind === "scene")
    return step.dialogue.lines.length > 6 || quiet ? "page" : "work";
  if (!q) return "page";
  if (q.onKeys) return low ? "work" : "kana";
  const long =
    q.readings.length > 0 ||
    // The whole conversation has to fit under the answers once it is shown.
    (q.scene !== undefined && (quiet || q.scene.lines.length > 2)) ||
    q.choices.reduce((n, c) => n + plain(c.text).length, 0) > 150;
  return long ? "page" : "work";
}
const ruby = (text: string) => <Furigana text={text} />;
const longest = (q: Question) =>
  q.choices.reduce(
    (a, c) => (plain(c.text).length > plain(a).length ? c.text : a),
    "",
  );
/** Answers sit two across until one would run past two lines. */
const wide = (q: Question) =>
  q.choices.some((c) => plain(c.text).length > (c.japanese ? 22 : 48));
const mixed = (q: Question, seed: number) =>
  pieces(q)
    .map((t, n) => ({ n, at: Math.sin((n + 1) * 12.9898 + t.length + seed) }))
    .sort((a, b) => a.at - b.at)
    .map((x) => x.n);
function keySay(step: Step, picked: number) {
  return step.kind === "kana" ? wordAudioText(step.keys[picked]) : undefined;
}
/** Letters met on this page, for the keys they will live on. */
function metSoFar(steps: Step[], i: number) {
  const met = steps
    .slice(0, i + 1)
    .flatMap((x) => (x.kind === "kana-meet" ? [x.word.text] : []));
  return met.slice(Math.floor((met.length - 1) / 5) * 5);
}
function label(
  step: Step,
  q: Question | null,
  done: boolean,
  ready: boolean,
  last: boolean,
) {
  if (q && !done) return "Check";
  if (step.kind === "scene") return ready ? "Answer questions" : "Listening";
  if (step.kind === "meet") return "I’ve met these";
  if (step.kind === "kana-meet") return "Got it";
  return last ? "Take the page out" : "Continue";
}
/** The finished line rolls up and out as the next one arrives. */
function feed(sheet: HTMLElement | null) {
  if (!sheet || still()) return;
  const box = sheet.getBoundingClientRect();
  const old = sheet.cloneNode(true) as HTMLElement;
  old.inert = true;
  old.setAttribute("aria-hidden", "true");
  old.querySelectorAll("[id]").forEach((e) => e.removeAttribute("id"));
  old.classList.add("is-leaving");
  Object.assign(old.style, {
    left: `${box.left}px`,
    top: `${box.top}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
  });
  document.body.append(old);
  gsap.to(old, {
    y: -46,
    opacity: 0,
    duration: 0.13,
    ease: "tw-out",
    onComplete: () => old.remove(),
  });
}
function useWindowHeight() {
  const [height, setHeight] = useState(window.innerHeight);
  useEffect(() => {
    const on = () => setHeight(window.innerHeight);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return height;
}
function useLow() {
  const read = () => isLow(window.innerWidth, window.innerHeight);
  const [low, setLow] = useState(read);
  useEffect(() => {
    const on = () => setLow(read());
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return low;
}
/** Wide enough for two columns on the sheet. */
function useRoomy() {
  const query = "(min-width: 1101px)";
  const [on, setOn] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const set = () => setOn(m.matches);
    m.addEventListener("change", set);
    return () => m.removeEventListener("change", set);
  }, []);
  return on;
}
/** True after a couple of still seconds: the help key lifts, never the answer. */
function useWaiting(on: boolean, deps: unknown[]) {
  const [up, setUp] = useState(false);
  useEffect(() => {
    setUp(false);
    if (!on) return;
    let timer = 0;
    const rest = () => {
      setUp(false);
      clearTimeout(timer);
      timer = window.setTimeout(() => setUp(true), 2600);
    };
    rest();
    window.addEventListener("pointerdown", rest, { passive: true });
    window.addEventListener("keydown", rest);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerdown", rest);
      window.removeEventListener("keydown", rest);
    };
  }, [on, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps
  return up;
}
/** One line at the roller for as long as it stays readable, then it wraps. */
function useFit(ref: React.RefObject<HTMLElement | null>, deps: unknown[]) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      el.style.fontSize = "";
      el.classList.remove("is-long");
      const style = getComputedStyle(el);
      const room =
        el.clientWidth -
        parseFloat(style.paddingLeft) -
        parseFloat(style.paddingRight);
      const size = parseFloat(style.fontSize);
      const parts = [...el.children] as HTMLElement[];
      if (!parts.length || room <= 0 || el.querySelector("input,em,.tw-rule"))
        return;
      const width =
        parts.at(-1)!.getBoundingClientRect().right -
        parts[0].getBoundingClientRect().left;
      if (width <= room) return;
      const smaller = (size * room) / width;
      if (smaller >= 22) el.style.fontSize = `${smaller}px`;
      else el.classList.add("is-long");
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
}
