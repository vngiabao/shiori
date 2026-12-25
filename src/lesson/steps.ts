/* What a lesson is made of, in order, and how an open page is written down so
   it can be picked up again. No rendering here: tested in tests/lesson.test.ts. */
import {
  dialogues,
  exercises,
  letters,
  packs,
  roleplays,
  wordMap,
  words as allWords,
} from "../content";
import { kanaKind, lookalikes } from "../kana";
import type {
  Dialogue,
  Exercise,
  Lesson,
  Memory,
  Pack,
  Roleplay,
  Skill,
  Word,
} from "../types";

export type Step =
  | { kind: "kana-meet"; word: Word }
  /** Five letters on the painted keys; the answer is one of them. */
  | { kind: "kana"; word: Word; skill: Skill; keys: Word[] }
  | { kind: "meet"; words: Word[] }
  | { kind: "grammar"; notes: Pack["grammar"] }
  | { kind: "scene"; dialogue: Dialogue }
  | { kind: "exercise"; ex: Exercise; lastForScene: boolean }
  | { kind: "check"; word: Word; skill: Skill }
  | { kind: "type"; word: Word; skill: Skill }
  /** One reply from a Speak conversation, typed again. */
  | { kind: "turn"; talk: Roleplay; turn: number };

export function hash(s: string) {
  let n = 0;
  for (const c of s) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return n;
}
const unique = (list: (Word | undefined)[]) => [
  ...new Map(list.filter((w): w is Word => !!w).map((w) => [w.id, w])).values(),
];
const isKana = (w: Word) => kanaKind(w) !== "phrase";

/** The other letters for a question on its own (a review): look-alikes first,
 *  so the hard pairs are the ones that get told apart. */
export function reviewKeys(word: Word, near: Word[] = []): Word[] {
  const same = (w: Word) => kanaKind(w) === kanaKind(word);
  const others = allWords.filter(same);
  const from = Math.max(
    0,
    others.findIndex((w) => w.id === word.id),
  );
  const keys = unique([
    word,
    ...lookalikes(word).filter(same),
    ...near.filter(same),
    ...others.slice(from),
    ...others,
  ]);
  // Two letters can share one sound (じ and ぢ): never put both on the keys.
  const heard = new Set<string>();
  return keys
    .filter((w) => !heard.has(w.romaji) && heard.add(w.romaji))
    .slice(0, 5)
    .sort((a, b) => hash(a.id + word.id) - hash(b.id + word.id));
}

/** Every phrase lesson has to ask something: its own exercises, or a deck's
 *  word checks. The content tests hold the course to it. */
export const hasPractice = (lesson: Lesson) =>
  lesson.kind === "phrase" &&
  (exercises.some((x) => x.lesson === lesson.id) ||
    packs.some(
      (p) =>
        p.category === "vocabulary" &&
        p.lessons.some((l) => l.id === lesson.id),
    ));

/** Kana arrive a row of five at a time: met one by one, then asked back in
 *  another order, so nothing is asked the moment after it was shown. */
function kanaSteps(lesson: Lesson, mode: Skill): Step[] {
  const list = lesson.words.map((id) => wordMap[id]).filter(Boolean);
  const letters = list.filter(isKana);
  const steps: Step[] = [];
  for (let i = 0; i < letters.length; i += 5) {
    const row = letters.slice(i, i + 5);
    // A letter left alone in its row is asked after an earlier one, so its
    // answer is never still on the page.
    const back = row.length === 1 && i ? [letters[i - 5]] : [];
    const keys = row.length === 5 ? row : fill([...row, ...back], letters);
    steps.push(...row.map((word): Step => ({ kind: "kana-meet", word })));
    const asked = [...row].sort(
      (a, b) => hash(a.id + lesson.id) - hash(b.id + lesson.id),
    );
    if (asked.length > 1 && asked[0] === row.at(-1)) asked.push(asked.shift()!);
    asked.unshift(...back);
    steps.push(
      ...asked.map((word, n): Step => ({
        kind: "kana",
        word,
        // Sight to sound, then sound to sight. Each is its own memory.
        skill: mode === "reading" && n % 2 === 0 ? "reading" : "listening",
        keys,
      })),
    );
  }
  const phrases = list.filter((w) => !isKana(w));
  for (const word of phrases) steps.push({ kind: "meet", words: [word] });
  for (const word of phrases)
    steps.push({
      kind: "check",
      word,
      skill: mode === "listening" ? "listening" : "reading",
    });
  return steps;
}
function fill(row: Word[], lesson: Word[]): Word[] {
  const more = unique([
    ...row,
    ...row.flatMap(lookalikes),
    ...[...lesson].reverse(),
    ...allWords,
  ]).filter((w) => kanaKind(w) === kanaKind(row[0]));
  const heard = new Set<string>();
  return more
    .filter((w) => !heard.has(w.romaji) && heard.add(w.romaji))
    .slice(0, 5);
}

/** A phrase lesson in the textbook order: meet the words, hear them in a
 *  scene, then use them in new sentences. */
export function buildSteps(lesson: Lesson, mode: Skill = "reading"): Step[] {
  if (lesson.kind === "kana") return kanaSteps(lesson, mode);
  const lessonWords = lesson.words.map((id) => wordMap[id]).filter(Boolean);
  const steps: Step[] = [];
  for (let i = 0; i < lessonWords.length; i += 4)
    steps.push({ kind: "meet", words: lessonWords.slice(i, i + 4) });
  const notes =
    packs
      .find((p) => p.lessons.some((l) => l.id === lesson.id))
      ?.grammar.filter(
        (g) => g.formation && (!g.lessons || g.lessons.includes(lesson.id)),
      ) ?? [];
  if (notes.length) steps.push({ kind: "grammar", notes });
  const scenes = dialogues.filter((d) => d.lesson === lesson.id);
  if (scenes.length === 1) steps.push({ kind: "scene", dialogue: scenes[0] });
  const raw = exercises.filter((x) => x.lesson === lesson.id);
  const own =
    scenes.length > 1
      ? [
          ...scenes.flatMap((d) => raw.filter((x) => x.dialogue === d.id)),
          ...raw.filter((x) => !x.dialogue),
        ]
      : raw;
  // Words already practised inside a sentence don't need a bare check as well;
  // the rest get one each, at most eight, so sentences carry most of the lesson.
  const tested = new Set(own.map((x) => x.words[0]));
  const checks: Step[] = lessonWords
    .filter((word) => !tested.has(word.id))
    .slice(0, 8)
    .map((word, i) => ({
      kind: "check",
      word,
      skill: mode === "listening" || i % 2 ? "listening" : "reading",
    }));
  const perGap = Math.max(
    1,
    Math.ceil(checks.length / Math.max(1, own.length - 1)),
  );
  own.forEach((ex, i) => {
    if (
      scenes.length > 1 &&
      ex.dialogue &&
      !own.slice(0, i).some((x) => x.dialogue === ex.dialogue)
    ) {
      const scene = scenes.find((d) => d.id === ex.dialogue);
      if (scene) steps.push({ kind: "scene", dialogue: scene });
    }
    const lastForScene =
      !!ex.dialogue &&
      !own.slice(i + 1).some((later) => later.dialogue === ex.dialogue);
    steps.push({ kind: "exercise", ex, lastForScene });
    if (i >= 1) steps.push(...checks.splice(0, perGap));
  });
  steps.push(...checks);
  return steps;
}

/** One skill, chosen words: Practice sends these. */
export function buildWordSteps(ids: string[], skill: Skill): Step[] {
  const list = ids.map((id) => wordMap[id]).filter(Boolean);
  return list.map((word): Step => {
    if (skill === "typing" || skill === "reading-aloud")
      return { kind: "type", word, skill };
    if (isKana(word))
      return { kind: "kana", word, skill, keys: reviewKeys(word, list) };
    return { kind: "check", word, skill };
  });
}

/** The thank-you question on Practice keeps its own memory, so it needs its own
 *  question when that memory falls due. */
const thanks: Exercise = {
  id: "register-thanks",
  type: "choice",
  skill: "politeness",
  prompt: "How would you thank them politely?",
  context: "A bookshop keeper helps you find a book.",
  options: ["ありがとう", "ありがとうございます", "どうも"],
  answer: 1,
  explain:
    "ありがとうございます is the clear polite choice here. ありがとう is casual; どうも alone can sound brief.",
  words: ["register-thanks"],
};
/** A letter's own question keeps a memory under the letter's id. */
const letterQuestion = (id: string): Exercise | undefined => {
  const l = letters.find((x) => x.id === id);
  return (
    l && {
      id: l.id,
      type: "choice",
      skill: "reading",
      prompt: l.question,
      options: l.options,
      answer: l.answer,
      explain: `It is in “${l.title}”.`,
      words: [l.id],
      letter: l.id,
    }
  );
};
const exerciseFor = (id: string) =>
  id === thanks.id
    ? thanks
    : (exercises.find((x) => x.id === id) ?? letterQuestion(id));
/** A conversation reply keeps its memory as "talk-turn". */
const turnFor = (id: string): Step | null => {
  const at = id.lastIndexOf("-");
  const talk = roleplays.find((r) => r.id === id.slice(0, at));
  const turn = Number(id.slice(at + 1));
  return talk?.turns[turn] ? { kind: "turn", talk, turn } : null;
};
/** Memories that aren't words: each comes back as the task it was made by. */
const ownTask = (id: string): Step | null => {
  if (wordMap[id]) return null;
  const ex = id === thanks.id ? thanks : letterQuestion(id);
  return ex ? { kind: "exercise", ex, lastForScene: true } : turnFor(id);
};

/** Memories a review can really ask about: every count shown comes from here. */
export const dueNow = (memories: Memory[], now = Date.now()) =>
  memories.filter(
    (m) => m.due <= now && Boolean(wordMap[m.itemId] || ownTask(m.itemId)),
  );

/** Due memories, soonest first, each back in a fresh sentence when one
 *  exists. `now = Infinity` takes the soonest memories whether or not they
 *  are due yet (the two-minute post on a day with nothing due). */
export function buildReviewSteps(
  memories: Memory[],
  limit = 20,
  now = Date.now(),
): Step[] {
  const steps: Step[] = [];
  for (const m of dueNow(memories, now).sort((a, b) => a.due - b.due)) {
    if (steps.length >= limit) break;
    const task = ownTask(m.itemId);
    if (task) {
      steps.push(task);
      continue;
    }
    const word = wordMap[m.itemId];
    const tasks = exercises.filter(
      (x) =>
        x.words[0] === m.itemId &&
        (x.letter && x.type === "cloze" ? "recall" : x.skill) === m.skill,
    );
    if (tasks.length) {
      const ex = tasks[(m.successes + m.failures) % tasks.length];
      steps.push({ kind: "exercise", ex, lastForScene: true });
    } else if (m.skill === "reading" || m.skill === "listening")
      steps.push(
        isKana(word)
          ? { kind: "kana", word, skill: m.skill, keys: reviewKeys(word) }
          : { kind: "check", word, skill: m.skill },
      );
    else if (m.skill === "politeness") {
      const ex = exercises.find(
        (x) => x.skill === "politeness" && x.words.includes(m.itemId),
      );
      if (ex) steps.push({ kind: "exercise", ex, lastForScene: true });
    } else steps.push(...buildWordSteps([m.itemId], m.skill));
  }
  return steps;
}
export const reviewLesson: Lesson = {
  id: "review",
  title: "Mixed review",
  description: "Due memories, back in new sentences.",
  kind: "phrase",
  words: [],
  minutes: 10,
  canDo: "Recall familiar Japanese in a new sentence",
};

/* ── Writing an open page down. Ids only: the course itself is never stored. ── */
export type StepRef = (string | boolean | string[])[];
export function toRef(step: Step): StepRef {
  switch (step.kind) {
    case "kana-meet":
      return ["kana-meet", step.word.id];
    case "kana":
      return ["kana", step.word.id, step.skill, step.keys.map((w) => w.id)];
    case "meet":
      return ["meet", step.words.map((w) => w.id)];
    case "grammar":
      return ["grammar", step.notes.map((n) => n.id)];
    case "scene":
      return ["scene", step.dialogue.id];
    case "exercise":
      return ["exercise", step.ex.id, step.lastForScene];
    case "turn":
      return ["turn", `${step.talk.id}-${step.turn}`];
    default:
      return [step.kind, step.word.id, step.skill];
  }
}
/** Null when the course no longer has that step: the page is then started
 *  again rather than guessed at. */
export function fromRef(ref: StepRef): Step | null {
  const [kind, id, more, keys] = ref;
  const word = typeof id === "string" ? wordMap[id] : undefined;
  const list = (ids: unknown) =>
    Array.isArray(ids) ? ids.map((x) => wordMap[x as string]) : [];
  switch (kind) {
    case "kana-meet":
      return word ? { kind, word } : null;
    case "kana": {
      const five = list(keys);
      return word && five.length > 1 && five.every(Boolean)
        ? { kind, word, skill: more as Skill, keys: five }
        : null;
    }
    case "meet": {
      const ws = list(id);
      return ws.length && ws.every(Boolean) ? { kind, words: ws } : null;
    }
    case "grammar": {
      const all = packs.flatMap((p) => p.grammar);
      const notes = (id as string[]).map((n) => all.find((g) => g.id === n));
      return notes.every(Boolean)
        ? { kind, notes: notes as Pack["grammar"] }
        : null;
    }
    case "scene": {
      const dialogue = dialogues.find((d) => d.id === id);
      return dialogue ? { kind, dialogue } : null;
    }
    case "exercise": {
      const ex = exerciseFor(id as string);
      return ex ? { kind, ex, lastForScene: Boolean(more) } : null;
    }
    case "turn":
      return turnFor(id as string);
    case "check":
    case "type":
      return word ? { kind, word, skill: more as Skill } : null;
    default:
      return null;
  }
}
