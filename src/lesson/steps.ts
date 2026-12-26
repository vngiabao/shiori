/* What a lesson is made of, in order, and how an open page is written down so
   it can be picked up again. No rendering here: tested in tests/lesson.test.ts. */
import { createEmptyCard } from "ts-fsrs";
import {
  dialogues,
  exercises,
  lessons,
  letters,
  packs,
  readings,
  roleplays,
  wordMap,
  words as allWords,
} from "../content";
import { kanaKind, lookalikes } from "../kana";
import { sets } from "../learning";
import { plain } from "../text";
import type {
  Attempt,
  Completion,
  Dialogue,
  Exercise,
  Lesson,
  Memory,
  Pack,
  Roleplay,
  Skill,
  Word,
} from "../types";
import { formsOf, type Form } from "./forms";
import { written } from "./writing";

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
  /** English in sight, the whole word written with nothing to pick from. */
  | { kind: "write"; word: Word; skill: Skill }
  /** The word's own sentence with the word left out. */
  | { kind: "gap"; word: Word; skill: Skill }
  /** English in sight, the Japanese built from kana. */
  | { kind: "spell"; word: Word; skill: Skill }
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
  // Its words are built from the letters just learned.
  steps.push(...mix(phrases, ["spell"]));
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

/** At most this many questions in a lesson only ask what a word means. */
export const BARE = 2;
const FORMS: Form[] = ["gap", "spell", "find"];
const asked = (word: Word, form: Form): Step =>
  form === "gap"
    ? { kind: "gap", word, skill: "reading" }
    : form === "spell"
      ? { kind: "spell", word, skill: "recall" }
      : {
          kind: "check",
          word,
          skill: form === "find" ? "recall" : "listening",
        };
/** One question for each word, the kinds taking turns. */
export function mix(words: Word[], forms = FORMS): Step[] {
  const used: Record<Form, number> = { gap: 0, spell: 0, find: 0, hear: 0 };
  return words.map((word) => {
    const can = formsOf(word).filter((f) => forms.includes(f));
    if (used.hear < BARE) can.push("hear");
    const form = can.reduce<Form>(
      (a, b) => (used[b] < used[a] ? b : a),
      can[0] ?? "find",
    );
    used[form]++;
    return asked(word, form);
  });
}

/** A phrase lesson: meet the words of the scene, hear it, notice how it works,
 *  then use the words. The rest of the words arrive between the questions, and
 *  none is asked for straight after it was met. */
export function buildSteps(lesson: Lesson, mode: Skill = "reading"): Step[] {
  if (lesson.kind === "kana") return kanaSteps(lesson, mode);
  const lessonWords = lesson.words.map((id) => wordMap[id]).filter(Boolean);
  const notes =
    packs
      .find((p) => p.lessons.some((l) => l.id === lesson.id))
      ?.grammar.filter(
        (g) => g.formation && (!g.lessons || g.lessons.includes(lesson.id)),
      ) ?? [];
  const scenes = dialogues.filter((d) => d.lesson === lesson.id);
  const raw = exercises.filter((x) => x.lesson === lesson.id);
  const own =
    scenes.length > 1
      ? [
          ...scenes.flatMap((d) => raw.filter((x) => x.dialogue === d.id)),
          ...raw.filter((x) => !x.dialogue),
        ]
      : raw;
  /** Up to four words a page, shared out so none stands alone. */
  const meet = (words: Word[]) => {
    const pages: Step[] = [];
    for (let rest = words, n = Math.ceil(words.length / 4); n; n--) {
      const size = Math.ceil(rest.length / n);
      pages.push({ kind: "meet", words: rest.slice(0, size) });
      rest = rest.slice(size);
    }
    return pages;
  };
  const grammar: Step[] = notes.length ? [{ kind: "grammar", notes }] : [];
  // A deck has no scene and no exercises: every word is met, then every word
  // is asked for once.
  if (!own.length) {
    const scene = scenes.map((dialogue): Step => ({ kind: "scene", dialogue }));
    return [...meet(lessonWords), ...grammar, ...scene, ...mix(lessonWords)];
  }

  /** The question a scene is heard before. */
  const sceneAt = new Map(
    scenes.map((d, n) => [
      d.id,
      n
        ? Math.max(
            0,
            own.findIndex((x) => x.dialogue === d.id),
          )
        : 0,
    ]),
  );
  /** The first question a word has to be known for. */
  const asks = (w: Word) =>
    Math.min(...own.map((x, i) => (x.words.includes(w.id) ? i : Infinity)));
  /** The first question whose scene has the word in it. */
  const heard = (w: Word) =>
    Math.min(
      ...scenes.map((d) =>
        d.words?.includes(w.id) ||
        d.lines.some((l) => plain(l.line).includes(w.text))
          ? sceneAt.get(d.id)!
          : Infinity,
      ),
    );
  /** Known before the question that needs it, and before a later scene. */
  const due = (w: Word) => Math.min(asks(w), heard(w) || Infinity);
  // A scene comes early: two pages of words at most, those its first questions
  // need before those that are only heard in it.
  const early = [
    ...lessonWords.filter((w) => asks(w) <= 1),
    ...lessonWords.filter((w) => asks(w) > 1 && heard(w) === 0),
  ];
  const chosen = new Set(
    (early.length ? early : lessonWords.slice(0, 4))
      .slice(0, Math.max(8, lessonWords.filter((w) => asks(w) <= 1).length))
      .map((w) => w.id),
  );
  let first = lessonWords.filter((w) => chosen.has(w.id));
  let later = lessonWords
    .filter((w) => !chosen.has(w.id))
    .sort((a, b) => due(a) - due(b));
  // One or two words are no page of their own.
  if (later.length < 3 || own.length < 3) {
    first = [...first, ...later];
    later = [];
  }
  /** What comes before each question, besides the first words. */
  const before: Step[][] = own.map(() => []);
  // The first question asks what the scene was about; the note comes after it.
  before[own[0].dialogue && own.length > 1 ? 1 : 0].push(...grammar);
  meet(later).forEach((page, n) => {
    if (page.kind !== "meet") return;
    const at = Math.min(
      n + 1,
      own.length - 1,
      ...page.words.map((w) => due(w) - 1),
    );
    before[Math.max(1, at)].push(page);
  });

  // The exercises keep their words. Of the others a few are asked for here,
  // those nothing else in the lesson uses first; the first review has the rest.
  const tested = new Set(own.map((x) => x.words[0]));
  const used = (w: Word) => asks(w) < Infinity || heard(w) < Infinity;
  const open = lessonWords
    .filter((w) => !tested.has(w.id))
    .sort((a, b) => Number(used(a)) - Number(used(b)));
  const room = Math.max(2, Math.min(5, 13 - own.length));
  const queue = mix(open.slice(0, room));
  const perGap = Math.ceil(queue.length / Math.max(1, own.length - 1));

  const steps: Step[] = meet(first);
  const met = new Set(first.map((w) => w.id));
  const shown = new Set<string>();
  own.forEach((ex, i) => {
    for (const d of scenes)
      if (sceneAt.get(d.id) === i && !shown.has(d.id)) {
        shown.add(d.id);
        steps.push({ kind: "scene", dialogue: d });
      }
    for (const step of before[i]) {
      steps.push(step);
      if (step.kind === "meet") step.words.forEach((w) => met.add(w.id));
    }
    const lastForScene =
      !!ex.dialogue &&
      !own.slice(i + 1).some((next) => next.dialogue === ex.dialogue);
    steps.push({ kind: "exercise", ex, lastForScene });
    for (let n = 0; i && n < perGap; n++) {
      const at = queue.findIndex((q) => "word" in q && met.has(q.word.id));
      if (at >= 0) steps.push(...queue.splice(at, 1));
    }
  });
  return [...steps, ...queue];
}

/* ── A lesson answers back ── */
/** The word a step asks for, when it asks for a word at all: a question about
 *  a scene or a text is about what happened in it. */
export function wordAsked(step: Step): string | null {
  if (step.kind === "exercise") {
    const { ex } = step;
    return ex.dialogue || ex.reading || ex.letter ? null : ex.words[0];
  }
  return "word" in step && step.kind !== "kana-meet" ? step.word.id : null;
}
const isQuestion = (s: Step) =>
  !["kana-meet", "meet", "grammar", "scene"].includes(s.kind);
/** The same word asked for in another way. */
function otherWay(step: Step): Step | null {
  if (step.kind === "kana")
    return {
      ...step,
      skill: step.skill === "listening" ? "reading" : "listening",
    };
  const word = wordMap[wordAsked(step) ?? ""];
  if (!word || isKana(word)) return null;
  const now =
    step.kind === "check" && step.skill === "recall" ? "find" : step.kind;
  const form = formsOf(word).find(
    (f) => f !== now && !(f === "gap" && step.kind === "exercise"),
  );
  return form ? asked(word, form) : { kind: "check", word, skill: "listening" };
}
/** What a first answer changes further on: a missed word comes back once, near
 *  the end, in another way. `back` holds the words that already did. A word
 *  known at once needs no rule here: a lesson asks for each word only once,
 *  and where its own exercises share one, each wants another form of it. */
export function adapt(
  steps: Step[],
  i: number,
  right: boolean,
  back: string[] = [],
): { steps: Step[]; back: string[] } {
  const same = { steps, back };
  const word = wordAsked(steps[i]);
  if (right || !word) return same;
  const rest = steps.slice(i + 1);
  // Asked for again anyway, or so soon that it would only be echoed.
  if (
    back.includes(word) ||
    rest.some((s) => wordAsked(s) === word) ||
    rest.filter(isQuestion).length < 2
  )
    return same;
  const again = otherWay(steps[i]);
  return again ? { steps: [...steps, again], back: [...back, word] } : same;
}

/** The word a miss on this step put at the end once more, if it did. It isn't
 *  always the one that was asked for, so it is said by name. */
export const comesAgain = (steps: Step[], i: number, back: string[] = []) => {
  const word = wordAsked(steps[i]);
  return word &&
    back.includes(word) &&
    steps.slice(i + 1).some((s) => wordAsked(s) === word)
    ? (wordMap[word]?.text ?? null)
    : null;
};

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

const turn = (m: Memory) => (m.successes + m.failures) % 2 === 0;

const HOUR = 36e5;
/** At most this many words get their first review on one day, so a course that
 *  is already far along brings no heap of them. */
export const FIRSTS = 10;
/** Memories, and the words a finished lesson showed but never got an answer for
 *  that sets a review. Those are due the day after they were last seen. They are worked
 *  out from the record each time; nothing new is written down. */
export function withOwed(
  memories: Memory[],
  attempts: Attempt[],
  completions: Completion[],
  now = Date.now(),
): Memory[] {
  const known = new Set(memories.map((m) => m.itemId));
  const done = new Set(completions.map((c) => c.id));
  const today = new Date(now).setHours(0, 0, 0, 0);
  const seen = new Map<string, number>();
  const began = new Map<string, Attempt>();
  for (const a of attempts) {
    seen.set(a.itemId, Math.max(a.at, seen.get(a.itemId) ?? 0));
    const was = began.get(a.itemId);
    if (sets(a) && !(was && was.at <= a.at)) began.set(a.itemId, a);
  }
  const firsts = [...began.values()].filter(
    (a) => a.source === "review" && a.at >= today,
  ).length;
  const owed = new Set(
    lessons.filter((l) => done.has(l.id)).flatMap((l) => l.words),
  );
  return [
    ...memories,
    ...[...owed]
      .filter((id) => wordMap[id] && seen.has(id) && !known.has(id))
      .sort((a, b) => seen.get(a)! - seen.get(b)!)
      .slice(0, Math.max(0, FIRSTS - firsts))
      .map((id): Memory => {
        const at = seen.get(id)!;
        const forms = formsOf(wordMap[id]);
        const skill: Skill =
          isKana(wordMap[id]) || forms[hash(id) % forms.length] === "gap"
            ? "reading"
            : "recall";
        return {
          id: `${id}:${skill}`,
          itemId: id,
          skill,
          card: createEmptyCard(new Date(at)),
          due: at + 20 * HOUR,
          successes: 0,
          failures: 0,
        };
      }),
  ];
}

/** Pieces and lists come first. A word that was right twice on its own is then
 *  written from its meaning alone, if it is one of those that can be. */
const canWrite = (m: Memory) => m.successes >= 2 && written.has(m.itemId);

/** The task a memory comes back as. `other` turns down a task that would show
 *  again what an earlier one already gave away. */
function taskFor(m: Memory, other = (_: Step) => true): Step | null {
  const own = ownTask(m.itemId);
  if (own) return other(own) ? own : null;
  const word = wordMap[m.itemId];
  const tasks = exercises.filter(
    (x) =>
      x.words[0] === m.itemId &&
      (x.letter && x.type === "cloze" ? "recall" : x.skill) === m.skill,
  );
  if (tasks.length) {
    const from = (m.successes + m.failures) % tasks.length;
    const all = [...tasks.slice(from), ...tasks.slice(0, from)].map(
      (ex): Step => ({ kind: "exercise", ex, lastForScene: true }),
    );
    return all.find(other) ?? null;
  }
  if (m.skill === "reading" || m.skill === "listening")
    return isKana(word)
      ? { kind: "kana", word, skill: m.skill, keys: reviewKeys(word) }
      : // Every other time a word is read in its own sentence.
        m.skill === "reading" && turn(m) && formsOf(word).includes("gap")
        ? asked(word, "gap")
        : { kind: "check", word, skill: m.skill };
  if (m.skill === "recall" && !isKana(word)) {
    if (!turn(m) || !formsOf(word).includes("spell"))
      return asked(word, "find");
    return canWrite(m)
      ? { kind: "write", word, skill: "recall" }
      : asked(word, "spell");
  }
  if (m.skill === "politeness") {
    const ex = exercises.find(
      (x) => x.skill === "politeness" && x.words.includes(m.itemId),
    );
    return ex ? { kind: "exercise", ex, lastForScene: true } : null;
  }
  return buildWordSteps([m.itemId], m.skill)[0] ?? null;
}

/** Everything Japanese a step has shown by the time it is answered. */
const shownBy = (step: Step): string => {
  if (step.kind === "exercise") {
    const { ex } = step;
    const text = [
      ...[ex.line, ex.explain, ...(ex.options ?? []), ...(ex.tiles ?? [])],
      ...(dialogues.find((d) => d.id === ex.dialogue)?.lines ?? []).map(
        (l) => l.line,
      ),
      ...readings
        .filter((r) => placesOf(step).includes(r.id))
        .flatMap((r) => r.paragraphs),
      ...(letters.find((l) => l.id === ex.letter)?.tokens ?? []).map(
        (id) => wordMap[id]?.text,
      ),
    ];
    return plain(text.filter(Boolean).join(" "));
  }
  return "word" in step
    ? plain(`${step.word.text} ${step.word.exampleRuby ?? step.word.example}`)
    : "";
};
/** A word that an earlier answer of this review put on the page is built from
 *  its pieces instead: writing it would only be copying. */
function unseen(steps: Step[]): Step[] {
  let shown = "";
  return steps.map((step) => {
    const told =
      step.kind === "write" &&
      (shown.includes(step.word.text) || shown.includes(step.word.kana));
    shown += ` ${shownBy(step)}`;
    return told ? asked(step.word, "spell") : step;
  });
}

/** Due memories, soonest first, each back in a fresh sentence when one
 *  exists. */
export function buildReviewSteps(
  memories: Memory[],
  limit = 20,
  now = Date.now(),
): Step[] {
  const steps: Step[] = [];
  for (const m of dueNow(memories, now).sort((a, b) => a.due - b.due)) {
    if (steps.length >= limit) break;
    const step = taskFor(m);
    if (step) steps.push(step);
  }
  return unseen(steps);
}

/** The conversation, letter or texts a question is about. Once they have been
 *  read after one answer, the next question about them is no longer a test. */
const placesOf = (step: Step): string[] => {
  if (step.kind !== "exercise") return [];
  const { dialogue, reading, letter } = step.ex;
  const pair = readings.find((r) => r.id === reading)?.pair;
  return [dialogue, reading, pair, letter].filter((x): x is string => !!x);
};
/** At most this many of the five were missed or helped the last time, as long
 *  as there is anything else to ask. */
export const HARD = 2;
/** The two-minute review on Today, also when nothing is due: five different
 *  words out of five different places, due ones first. Words that were missed
 *  or helped the last time get up to two of the five, and not the first, so
 *  coming back starts with something likely to be known. Someone with hardly
 *  anything else to review gets more of them rather than a shorter page.
 *  `due` is how many of the five are due. */
export function shortReview(
  memories: Memory[],
  attempts: Attempt[],
  limit = 5,
  now = Date.now(),
): { steps: Step[]; due: number } {
  const last = new Map<string, Attempt>();
  for (const a of attempts) {
    const key = `${a.itemId}:${a.skill}`;
    if (a.correct !== null && !((last.get(key)?.at ?? 0) > a.at))
      last.set(key, a);
  }
  const hard = (m: Memory) => {
    const a = last.get(`${m.itemId}:${m.skill}`);
    return Boolean(a && (!a.correct || a.support !== "none"));
  };
  const all = dueNow(memories, Infinity).sort((a, b) => a.due - b.due);
  const items = new Set<string>();
  const places = new Set<string>();
  type Taken = { step: Step; due: boolean };
  const take = (list: Memory[], most: number, strict = true) => {
    const taken: Taken[] = [];
    for (const m of list) {
      if (taken.length >= most) break;
      if (items.has(m.itemId)) continue;
      const step = taskFor(
        m,
        (s) => !strict || !placesOf(s).some((p) => places.has(p)),
      );
      if (!step) continue;
      items.add(m.itemId);
      placesOf(step).forEach((p) => places.add(p));
      taken.push({ step, due: m.due <= now });
    }
    return taken;
  };
  const difficult = take(
    all.filter((m) => hard(m) && m.due <= now),
    Math.min(HARD, limit - 1),
  );
  const rest = take(
    all.filter((m) => !hard(m)),
    limit - difficult.length,
  );
  // Fewer than five that differ in everything: hard ones, or a shared place.
  const left = () => limit - difficult.length - rest.length;
  const more = take(all, left());
  const easy = [...rest, ...more];
  easy.push(...take(all, left() - more.length, false));
  const five = [
    ...easy.slice(0, 1),
    ...difficult.slice(0, 1),
    ...easy.slice(1, 3),
    ...difficult.slice(1),
    ...easy.slice(3),
  ];
  return {
    steps: unseen(five.map((x) => x.step)),
    due: five.filter((x) => x.due).length,
  };
}
export const buildShortReview = (...how: Parameters<typeof shortReview>) =>
  shortReview(...how).steps;
/** What Today says about it. Never more than is really in the five. */
export function reviewCount(
  due: number,
  taken: { steps: Step[]; due: number },
) {
  const extra = taken.steps.length - taken.due;
  return {
    due:
      taken.due < due ? `${taken.due} of ${due} to review` : `${due} to review`,
    extra: extra > 0 ? `, ${extra} extra` : "",
  };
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
    case "write":
      // An older version of the app doesn't know this kind, and builds it from
      // its pieces rather than losing the page.
      return ["spell", step.word.id, step.skill, "write"];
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
    case "gap":
    case "spell":
      if (word && String(keys) === "write")
        return { kind: "write", word, skill: more as Skill };
      return word ? { kind, word, skill: more as Skill } : null;
    default:
      return null;
  }
}
