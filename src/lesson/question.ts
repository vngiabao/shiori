/* One shape for every kind of question, so the sheet, the keys, the keyboard
   and the record all read the same thing. Pure: tested in tests/lesson.test.ts. */
import {
  dialogues,
  letters,
  readings,
  wordMap,
  words as allWords,
} from "../content";
import { letterParagraphs } from "../learning";
import { accepts, normalize } from "../packs";
import { plain } from "../text";
import type {
  Dialogue,
  Exercise,
  Reading,
  Skill,
  Support,
  Word,
} from "../types";
import { hash, type Step } from "./steps";

export type Choice = {
  text: string;
  japanese: boolean;
  /** Recorded text to say when it is tapped; absent when saying it would
   *  give the answer away, or when it is English. */
  say?: string;
  /** Why this one is wrong, without naming the right one. */
  why?: string;
  romaji?: string;
};
export type Question = {
  itemId: string;
  skill: Skill;
  heading: string;
  context?: string;
  /** The Japanese being asked about, in ruby markup. */
  show?: string;
  /** An English statement to judge. */
  statement?: string;
  /** What there is to hear, and what the button says. */
  hear?: { what: "word" | "line" | "scene" | "said"; label: string };
  /** What was heard, written out: hidden until help or the answer. */
  words?: string;
  scene?: Dialogue;
  readings: Reading[];
  choices: Choice[];
  answer: number;
  /** Sentence building: tiles in their right order. */
  tiles: string[];
  /** A typed reading. */
  typed?: string;
  /** A typed reply: the patterns that fit, and the example help shows. */
  accept?: string[];
  hint?: string;
  onKeys: boolean;
  /** A sentence with one ＿＿ gap. */
  gap?: string;
  /** What this line reads once it is typed on the page, in ruby markup. */
  ink: string;
  /** The recorded line behind that ink, to hear once it is answered. */
  sound?: string;
  tip: string;
  meaning?: string;
  help: { label: string; support: Support } | null;
  /** The romaji that help shows, when a word has no kanji to read. */
  romaji?: string;
  /** Said when the answer is missed and the choice has no reason of its own. */
  again: string;
};

export const wordRuby = (w: Word) =>
  w.parts
    .map((p) => (p.reading ? `{${p.text}|${p.reading}}` : p.text))
    .join("");
const japanese = /[\u3040-\u30ff\u3400-\u9fff々]/;
const isJapanese = (t: string) => japanese.test(t);
const hasKanji = (t: string) => /\{[^|}]+\|/.test(t);
// A choice that is a lone particle is said as a particle: は "wa", へ "e".
const particle = (t: string) => (t === "は" ? "わ" : t === "へ" ? "え" : t);

/** The Japanese a finished question leaves on the page. */
export function inkFor(ex: {
  type: string;
  line?: string;
  options?: string[];
  answer?: number | boolean;
  tiles?: string[];
  explain: string;
  words: string[];
}): string {
  const right =
    typeof ex.answer === "number" ? ex.options?.[ex.answer] : undefined;
  if (ex.tiles?.length) return ex.tiles.join("");
  if (ex.line?.includes("＿＿") && right) return ex.line.replace("＿＿", right);
  if (right && isJapanese(right)) return right;
  if (ex.line) return ex.line;
  // An English question: the explanation quotes the words that settle it.
  const quoted = ex.explain
    .match(/[\u3040-\u30ff\u3400-\u9fff々、]{3,}/g)
    ?.sort((a, b) => b.length - a.length)[0];
  if (quoted) return quoted.replace(/^、|、$/g, "");
  const word = wordMap[ex.words[0]];
  return word ? wordRuby(word) : "";
}

/** The whole sentence that was practised, with its gap filled. */
const fullLine = (ex: Exercise) =>
  ex.tiles?.length
    ? ex.tiles.join("")
    : ex.line!.replace("＿＿", String(ex.options?.[ex.answer as number] ?? ""));

const blank = {
  readings: [] as Reading[],
  choices: [] as Choice[],
  tiles: [] as string[],
  answer: -1,
  onKeys: false,
};

/** Null for steps that teach or play rather than ask. */
export function toQuestion(
  step: Step,
  { seed, quiet, near = [] }: { seed: number; quiet: boolean; near?: Word[] },
): Question | null {
  if (step.kind === "kana") {
    const { word } = step;
    const listening = step.skill === "listening";
    const glyphs = listening || step.skill === "recall";
    return {
      ...blank,
      itemId: word.id,
      skill: listening && quiet ? "reading" : step.skill,
      heading: !glyphs
        ? "Which sound is this?"
        : listening && !quiet
          ? "Which key?"
          : `Which key says “${word.romaji}”?`,
      show: glyphs ? undefined : word.text,
      hear:
        listening && !quiet ? { what: "word", label: "Play again" } : undefined,
      words: undefined,
      choices: step.keys.map((w) => ({
        text: glyphs ? w.text : w.romaji,
        japanese: glyphs,
        // Hearing the choices would answer "which key says this?".
        say: listening ? undefined : sayText(w),
        why: glyphs
          ? `That key says ${w.romaji}.`
          : `${w.text} says ${w.romaji}.`,
      })),
      answer: step.keys.findIndex((w) => w.id === word.id),
      onKeys: true,
      ink: word.text,
      sound: sayText(word),
      tip: `${word.text} says ${word.romaji}.`,
      help: { label: "Show me", support: "romaji" },
      again: "Look once more.",
    };
  }
  if (step.kind === "type") {
    const { word } = step;
    return {
      ...blank,
      itemId: word.id,
      skill: step.skill,
      heading:
        step.skill === "typing" ? "Type the reading." : "Recall the reading.",
      show: wordRuby(word),
      typed: word.kana,
      ink: wordRuby(word),
      sound: sayText(word),
      tip: `${word.kana} · ${word.romaji} · ${word.meaning}`,
      help: { label: "Show the reading", support: "furigana" },
      again: "Check it kana by kana.",
    };
  }
  if (step.kind === "turn") {
    const { talk, turn } = step;
    const t = talk.turns[turn];
    return {
      ...blank,
      itemId: `${talk.id}-${turn}`,
      skill: "recall",
      heading: t.task,
      context: `${talk.title}. Type your reply to ${talk.partner}.`,
      // Some openings are the very words to answer with, so they stay hidden.
      show: accepts(t.line, t.accept) ? undefined : t.line,
      typed: t.example,
      accept: t.accept,
      hint: t.example,
      ink: t.example,
      sound: t.example,
      tip: t.exampleMeaning ?? "A clear, polite reply.",
      help: { label: "Show an example", support: "example" },
      again: "Think of the polite phrase for this moment.",
    };
  }
  if (step.kind === "check") {
    const { word } = step;
    const listening = step.skill === "listening" && !quiet;
    const recall = step.skill === "recall";
    const others = [
      ...near,
      ...allWords.filter((w) => !/^(h|k|sound)-/.test(w.id) && w.id.length > 2),
    ].filter(
      (w) =>
        w &&
        w.id !== word.id &&
        w.meaning !== word.meaning &&
        w.text !== word.text,
    );
    const pool = [
      ...new Map(others.map((w) => [recall ? w.text : w.meaning, w])).values(),
    ];
    const start = seed % Math.max(1, Math.min(pool.length, 40) - 3);
    const all = [word, ...pool.slice(start, start + 3)].sort(
      (a, b) => hash(a.meaning + seed) - hash(b.meaning + seed),
    );
    return {
      ...blank,
      itemId: word.id,
      skill: step.skill === "listening" && quiet ? "reading" : step.skill,
      heading: listening
        ? "What did you hear?"
        : recall
          ? "Find the Japanese."
          : "What does it mean?",
      statement: recall ? word.meaning : undefined,
      show: listening || recall ? undefined : wordRuby(word),
      hear: listening ? { what: "word", label: "Play again" } : undefined,
      words: listening ? wordRuby(word) : undefined,
      choices: all.map((w) => ({
        text: recall ? wordRuby(w) : w.meaning,
        japanese: recall,
        say: recall ? sayText(w) : undefined,
        romaji: recall ? w.romaji : undefined,
        why: recall
          ? `That one means “${w.meaning}”.`
          : `“${w.meaning}” is ${w.text}.`,
      })),
      answer: all.indexOf(word),
      ink: wordRuby(word),
      sound: sayText(word),
      tip: `${word.text} · ${word.romaji} · ${word.meaning}`,
      help: listening
        ? { label: "Show the words", support: "transcript" }
        : (recall ? all : [word]).some((w) => hasKanji(wordRuby(w)))
          ? { label: "Show the reading", support: "furigana" }
          : { label: "Show the romaji", support: "romaji" },
      romaji: listening || recall ? undefined : word.romaji,
      again: "Take another look.",
    };
  }
  if (step.kind !== "exercise") return null;

  const { ex } = step;
  const scene = ex.dialogue
    ? dialogues.find((d) => d.id === ex.dialogue)
    : undefined;
  const reading = ex.reading
    ? readings.find((r) => r.id === ex.reading)
    : undefined;
  const pair = reading?.pair
    ? readings.find((r) => r.id === reading.pair)
    : undefined;
  const reply = ex.type === "reply";
  const speaker = ex.type === "speaker";
  const heard = Boolean(scene) || reply;
  const skill = ex.letter && ex.type === "cloze" ? "recall" : ex.skill;
  const truth = ex.type === "truefalse";
  const choices: Choice[] = truth
    ? [true, false].map((v) => ({
        text: v ? "True" : "False",
        japanese: false,
      }))
    : (ex.options ?? []).map((text) => {
        const ja = isJapanese(text);
        return {
          text,
          japanese: ja,
          say: ja ? particle(plain(text)) : undefined,
        };
      });
  const readable = [
    ex.line,
    ...(ex.options ?? []),
    ...(ex.tiles ?? []),
    ...(reading?.paragraphs ?? []),
    ...(quiet ? (scene?.lines.map((l) => l.line) ?? []) : []),
  ].some((t) => t && hasKanji(t));
  return {
    ...blank,
    itemId: ex.words[0],
    skill: heard && quiet && skill === "listening" ? "reading" : skill,
    heading: truth
      ? "True or false?"
      : ex.type === "cloze"
        ? "Fill the gap."
        : reply
          ? "How do you answer?"
          : ex.type === "order"
            ? `Say: ${ex.meaning ?? ex.prompt ?? "the sentence"}`
            : (ex.prompt ?? defaults[ex.type] ?? "Which fits best?"),
    context:
      ex.type !== "cloze" && ex.context === ex.prompt
        ? undefined
        : (ex.context ?? (ex.type === "cloze" ? ex.meaning : undefined)),
    statement: truth ? ex.prompt : undefined,
    show:
      ex.line && !reply && !speaker && ex.type !== "cloze"
        ? ex.line
        : undefined,
    hear: quiet
      ? undefined
      : reply
        ? { what: "line", label: "Hear it again" }
        : speaker
          ? { what: "said", label: "Hear the line" }
          : scene
            ? { what: "scene", label: "Play the conversation" }
            : ex.line && ex.type !== "cloze"
              ? { what: "line", label: "Hear the sentence" }
              : undefined,
    words: reply || speaker ? ex.line : undefined,
    scene,
    // A question about a letter brings the letter with it. A gap stands alone.
    readings: [
      reading,
      pair,
      ex.letter && ex.type !== "cloze" ? letterReading(ex.letter) : undefined,
    ].filter((r): r is Reading => !!r),
    choices,
    answer: truth ? (ex.answer ? 0 : 1) : ((ex.answer as number) ?? -1),
    tiles: ex.type === "order" ? (ex.tiles ?? []) : [],
    gap: ex.type === "cloze" ? ex.line : undefined,
    ink: inkFor(ex),
    sound: ex.line || ex.tiles?.length ? plain(fullLine(ex)) : undefined,
    tip: ex.explain,
    meaning: ex.type === "order" ? undefined : ex.meaning,
    help:
      heard && !quiet
        ? { label: "Show the words", support: "transcript" }
        : readable
          ? { label: "Show the readings", support: "furigana" }
          : null,
    again:
      heard && !quiet
        ? "Play it once more and listen for the answer."
        : reading
          ? "Go back to the text and find the line that settles it."
          : "Read the line again before you choose.",
  };
}
/** A letter, set as a passage above its question. */
function letterReading(id: string): Reading | undefined {
  const l = letters.find((x) => x.id === id);
  return (
    l && {
      id: l.id,
      lesson: "",
      title: l.title,
      genre: "letter",
      paragraphs: letterParagraphs(l).map(
        (p) => p.map((w) => wordRuby(wordMap[w])).join("") + "。",
      ),
      glosses: [],
    }
  );
}
const defaults: Record<string, string> = {
  speaker: "Who said this line?",
  register: "Choose the wording for this situation.",
  compare: "Compare the two texts.",
};
const sayText = (w: Word) =>
  w.id === "wa" ? "わ" : w.text === "雨" || w.text === "飴" ? w.text : w.kana;

/** How many tiles are right from the start of the sentence. */
export function rightSoFar(q: Question, picked: number[]) {
  let n = 0;
  while (n < picked.length && plain(q.tiles[picked[n]]) === plain(q.tiles[n]))
    n++;
  return n;
}
export function isRight(
  q: Question,
  given: { choice: number | null; picked: number[]; typed: string },
) {
  if (q.tiles.length)
    return (
      given.picked.map((i) => plain(q.tiles[i])).join("") ===
      q.tiles.map(plain).join("")
    );
  if (q.accept) return accepts(given.typed, q.accept);
  if (q.typed !== undefined)
    return normalize(given.typed) === normalize(q.typed);
  return given.choice === q.answer;
}
/** A second try only means something when more than one answer is left. */
export const canRetry = (q: Question) =>
  q.tiles.length > 0 || q.typed !== undefined || q.choices.length > 2;
/** Said after a first miss. Never the answer. */
export function whyNot(q: Question, choice: number | null, kept: number) {
  if (q.tiles.length)
    return kept
      ? `The first ${kept === 1 ? "piece is" : `${kept} pieces are`} right. Finish from there.`
      : "Start with who or what it is about.";
  return (choice !== null && q.choices[choice]?.why) || q.again;
}
