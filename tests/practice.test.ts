/* How a lesson asks: few bare meaning checks, words used and built instead,
   and a lesson that changes with the answers. */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  dialogues,
  exercises,
  lessons,
  loadAllCourse,
  packs,
  wordMap,
} from "../src/content";
import { attemptId, updateMemory } from "../src/learning";
import {
  blankIn,
  clash,
  cueFor,
  gapFor,
  morae,
  spellable,
  spellings,
  writable,
} from "../src/lesson/forms";
import {
  findPage,
  newPage,
  pageSteps,
  savePage,
  type PageState,
} from "../src/lesson/page";
import {
  canRetry,
  isRight,
  mend,
  pieces,
  rightSoFar,
  saidAfter,
  tells,
  toQuestion,
  whyNot,
} from "../src/lesson/question";
import {
  adapt,
  BARE,
  buildReviewSteps,
  buildShortReview,
  buildSteps,
  comesAgain,
  dueNow,
  FIRSTS,
  fromRef,
  HARD,
  reviewCount,
  shortReview,
  toRef,
  withOwed,
  wordAsked,
  type Step,
} from "../src/lesson/steps";
import { written } from "../src/lesson/writing";
import { plain, rubyIsWellFormed } from "../src/text";
import type { Attempt, Completion, Lesson, Word } from "../src/types";

beforeAll(() => loadAllCourse(), 60000);
beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
  });
});
const lesson = (id: string) => lessons.find((l) => l.id === id)!;
const phrases = () => lessons.filter((l) => l.kind === "phrase");
const isDeck = (l: Lesson) =>
  packs.some((p) => p.category === "vocabulary" && p.lessons.includes(l));
const ask = (step: Step, l?: Lesson, seed = 3, quiet = false) =>
  toQuestion(step, {
    seed,
    quiet,
    near: l?.words.map((id) => wordMap[id]),
  });
const bare = (s: Step) => s.kind === "check" && s.skill !== "recall";
const questions = (l: Lesson) => buildSteps(l).filter((s, i) => ask(s, l, i));

describe("what a lesson asks", () => {
  it("asks for the bare meaning of two words at most", () => {
    for (const l of phrases())
      expect(buildSteps(l).filter(bare).length, l.id).toBeLessThanOrEqual(BARE);
  });
  it("only checks words that no exercise in the lesson already tests", () => {
    for (const l of phrases()) {
      const tested = new Set(
        exercises.filter((x) => x.lesson === l.id).map((x) => x.words[0]),
      );
      const own = buildSteps(l).filter((s) => "word" in s) as { word: Word }[];
      expect(
        own.some((s) => tested.has(s.word.id)),
        l.id,
      ).toBe(false);
      expect(new Set(own.map((s) => s.word.id)).size).toBe(own.length);
    }
  });
  it("keeps every exercise and conversation the course has", () => {
    for (const l of phrases()) {
      const steps = buildSteps(l);
      const has = steps.flatMap((s) =>
        s.kind === "exercise" ? [s.ex.id] : [],
      );
      const wanted = exercises.filter((x) => x.lesson === l.id);
      expect([...has].sort(), l.id).toEqual(wanted.map((x) => x.id).sort());
    }
  });
  it("shows every word before it is asked for, and never the moment before", () => {
    const late: string[] = [];
    for (const l of phrases()) {
      const mine = new Set(l.words);
      const met = new Set<string>();
      const steps = buildSteps(l);
      steps.forEach((s, i) => {
        if (s.kind === "meet") s.words.forEach((w) => met.add(w.id));
        const word = wordAsked(s);
        if (!word || !mine.has(word)) return;
        if (!met.has(word)) late.push(`${l.id} asks ${word} before it is met`);
        const last = steps[i - 1];
        if (
          !isDeck(l) &&
          steps.length > 6 &&
          last.kind === "meet" &&
          last.words.some((w) => w.id === word)
        )
          late.push(`${l.id} asks ${word} straight after`);
      });
      expect([...met].sort(), l.id).toEqual([...mine].sort());
    }
    expect(late).toEqual([]);
  });
  it("reaches the scene after three pages of words at most", () => {
    for (const l of phrases()) {
      const at = buildSteps(l).findIndex((s) => s.kind === "scene");
      expect(at, l.id).toBeLessThanOrEqual(3);
    }
  });
  it("never leaves a deck word unasked, and never asks one twice", () => {
    for (const l of phrases().filter(isDeck)) {
      const asked = questions(l).map(wordAsked);
      expect([...asked].sort(), l.id).toEqual([...l.words].sort());
    }
  });
  it("is shorter than before in the longest first lessons", () => {
    expect(questions(lesson("n5-u02-lesson")).length).toBeLessThanOrEqual(13);
    expect(questions(lesson("n5-u12-lesson")).length).toBeLessThanOrEqual(13);
  });
});

describe("the new questions", () => {
  it("take a word out of its sentence only when that is clean", () => {
    expect(blankIn("{水|みず}を{飲|の}みます。", "水")).toBe(
      "＿＿を{飲|の}みます。",
    );
    // Changed by the grammar, twice in the line, or almost all of the line.
    expect(blankIn("{水|みず}を{飲|の}みます。", "飲む")).toBeNull();
    expect(blankIn("本と本があります。", "本")).toBeNull();
    expect(blankIn("{水|みず}です。", "水")).toBeNull();
    // The word shares its reading with the kanji beside it.
    expect(blankIn("{大学生|だいがくせい}がいます。", "大学")).toBeNull();
  });
  it("split a word the way a Japanese keyboard does", () => {
    expect(morae("きょう")).toEqual(["きょ", "う"]);
    expect(morae("がっこう")).toEqual(["が", "っ", "こ", "う"]);
    expect(morae("コーヒー")).toEqual(["コ", "ー", "ヒ", "ー"]);
    expect(morae("～さん")).toBeNull();
  });
  it("have one right answer, no twin of it, and nothing that gives it away", () => {
    for (const l of phrases())
      buildSteps(l).forEach((s, i) => {
        if (!("word" in s)) return;
        const q = ask(s, l, i)!;
        const name = `${l.id} ${s.kind} ${s.word.id}`;
        expect(rubyIsWellFormed(q.ink), name).toBe(true);
        expect(q.ink, name).not.toContain("＿＿");
        if (s.kind === "spell") {
          expect(q.tiles.join(""), name).toBe(s.word.kana);
          expect(
            q.spare.some((k) => q.tiles.includes(k)),
            name,
          ).toBe(false);
        } else {
          expect(new Set(q.choices.map((c) => c.text)).size, name).toBe(4);
        }
        const cue = q.statement ?? (s.kind === "gap" ? q.context! : "");
        for (const answer of [s.word.text, s.word.kana])
          expect(cue.includes(answer), `${name}: ${cue}`).toBe(false);
      });
  });
  it("never put two words with one meaning side by side", () => {
    const words = (id: string) => wordMap[id];
    expect(clash(words("wa"), words("wa"))).toBe(true);
    const twins = { ...words("wa"), id: "x", text: "x", kana: "x" };
    expect(clash(words("wa"), twins)).toBe(true);
    expect(
      cueFor({ ...twins, meaning: "to stop doing; usually written よす" }),
    ).toBe("to stop doing");
  });
  it("can be built, missed once and mended, piece by piece", () => {
    const word = Object.values(wordMap).find(
      (w) => spellable(w) && morae(w.kana)!.length === 4,
    )!;
    const q = ask({ kind: "spell", word, skill: "recall" })!;
    const none = { choice: null, typed: "" };
    expect(isRight(q, { ...none, picked: [0, 1, 2, 3] })).toBe(true);
    if (q.spare.length) {
      expect(isRight(q, { ...none, picked: [0, 1, 2, 4] })).toBe(false);
      expect(rightSoFar(q, [0, 1, 4, 2])).toBe(2);
    }
    expect(canRetry(q)).toBe(true);
    expect(whyNot(q, null, 0)).not.toContain(word.kana);
    expect(pieces(q).length).toBe(4 + q.spare.length);
  });
  it("say the whole line once it is right, and nothing that was only just heard", () => {
    const word = Object.values(wordMap).find(
      (w) => gapFor(w) && w.exampleRuby,
    )!;
    const gap = ask({ kind: "gap", word, skill: "reading" })!;
    expect(saidAfter(gap, gap.answer).say).toBe(plain(word.exampleRuby!));
    const heard = ask({ kind: "check", word, skill: "listening" })!;
    expect(saidAfter(heard, heard.answer).say).toBeUndefined();
    const read = ask({ kind: "check", word, skill: "reading" })!;
    expect(saidAfter(read, read.answer).say).toBe(read.sound);
  });
});

describe("a lesson that answers back", () => {
  const deck = () => phrases().find((l) => isDeck(l) && l.words.length === 8)!;
  const at = (steps: Step[], n: number) =>
    steps.map((s, i) => (wordAsked(s) ? i : -1)).filter((i) => i >= 0)[n];

  it("brings a missed word back once, at the end, in another form", () => {
    const steps = buildSteps(deck());
    for (const n of [0, 1, 2, 3]) {
      const i = at(steps, n);
      const word = wordAsked(steps[i])!;
      const next = adapt(steps, i, false);
      expect(next.steps).toHaveLength(steps.length + 1);
      const back = next.steps.at(-1)!;
      expect(wordAsked(back)).toBe(word);
      expect(toRef(back)).not.toEqual(toRef(steps[i]));
      expect(next.back).toEqual([word]);
      // Missed again there, it is left to the review.
      expect(
        adapt(next.steps, next.steps.length - 1, false, next.back).steps,
      ).toHaveLength(next.steps.length);
    }
  });
  it("does not echo a word missed at the very end", () => {
    const steps = buildSteps(deck());
    for (const i of [steps.length - 1, steps.length - 2])
      expect(adapt(steps, i, false).steps).toBe(steps);
  });
  it("brings a missed letter back by ear when it was missed by eye", () => {
    const steps = buildSteps(lesson("hiragana-1"));
    const i = steps.findIndex((s) => s.kind === "kana");
    const next = adapt(steps, i, false);
    const [was, back] = [steps[i], next.steps.at(-1)!];
    if (was.kind !== "kana" || back.kind !== "kana") throw new Error("kana");
    expect(back.word).toBe(was.word);
    expect(back.skill).not.toBe(was.skill);
  });
  it("changes nothing after a right answer, and asks no question twice", () => {
    for (const l of phrases()) {
      const steps = buildSteps(l);
      const seen = new Set<string>();
      steps.forEach((s, i) => {
        expect(adapt(steps, i, true).steps).toBe(steps);
        const q = wordAsked(s) && ask(s, l, i);
        if (!q) return;
        // The same word in the same kind of question wants another answer.
        const answer = q.choices[q.answer]?.text ?? q.tiles.join("");
        const same = [wordAsked(s), q.heading, answer, q.skill].join("|");
        expect(seen.has(same), `${l.id}: ${same}`).toBe(false);
        seen.add(same);
      });
    }
  });
  it("is written down with the page, so it is the same after coming back", () => {
    const l = deck();
    const steps = buildSteps(l);
    const i = at(steps, 0);
    const next = adapt(steps, i, false);
    const page = newPage(l, "reading", next.steps);
    savePage({ ...page, state: { ...page.state, i: i + 1, back: next.back } });
    const kept = findPage(page.key)!;
    expect(kept.state.back).toEqual(next.back);
    expect(pageSteps(kept)!.map(toRef)).toEqual(next.steps.map(toRef));
  });
});

describe("what was saved before the change", () => {
  const state = (more: Partial<PageState>): PageState => ({
    i: 0,
    choice: null,
    picked: [],
    typed: "",
    help: false,
    tries: 0,
    out: [],
    verdict: null,
    heard: false,
    read: false,
    peeked: [],
    lines: [],
    streak: 0,
    ...more,
  });
  it("still reads every step an older page was made of", () => {
    const old = [
      ["meet", ["yes", "wa"]],
      ["check", "yes", "reading"],
      ["check", "yes", "listening"],
      ["type", "yes", "typing"],
      ["kana-meet", "h-あ"],
      ["kana", "h-あ", "reading", ["h-あ", "h-い", "h-う", "h-え", "h-お"]],
      ["exercise", exercises[0].id, true],
      ["exercise", exercises[0].id, false],
    ];
    const page = {
      ...newPage(lesson("phrase-1"), "reading", []),
      steps: old,
    };
    expect(pageSteps(page)).toHaveLength(old.length);
    expect(pageSteps(page)!.map(toRef)).toEqual(old);
  });
  it("opens a page left with an answer chosen but not checked", () => {
    const q = ask(fromRef(["check", "yes", "reading"])!)!;
    const mended = mend(state({ choice: 2, tries: 1, out: [q.answer, 9] }), q);
    expect(mended.choice).toBeNull();
    // The right answer can always still be given.
    expect(mended.out).toEqual([]);
    expect(mended.tries).toBe(1);
    // What was answered stays as it was.
    const done = state({ choice: 1, verdict: true, out: [0] });
    expect(mend(done, q)).toBe(done);
  });
});

describe("words a lesson showed but never asked for", () => {
  const DAY = 864e5;
  const now = new Date(2026, 11, 20, 12).getTime();
  const met = (itemId: string, at: number): Attempt => ({
    id: itemId + at,
    at,
    itemId,
    skill: "reading",
    correct: null,
    support: "meaning",
    source: "n5-u02-lesson",
  });
  const done = (id: string): Completion => ({ id, at: now - DAY, canDo: "" });
  const l = () => lesson("n5-u02-lesson");

  it("come to the first review a day later, a few at a time", () => {
    const seen = l().words.map((id, i) => met(id, now - DAY + i));
    expect(withOwed([], seen, [], now)).toEqual([]);
    const all = withOwed([], seen, [done(l().id)], now);
    expect(all).toHaveLength(Math.min(FIRSTS, l().words.length));
    expect(dueNow(all, now)).toHaveLength(all.length);
    // Nothing on the evening of the same day.
    const early = withOwed([], seen, [done(l().id)], now - DAY + 36e5);
    expect(dueNow(early, now - DAY + 36e5)).toEqual([]);
    for (const step of buildReviewSteps(all, 20, now)) {
      const q = ask(step)!;
      const owed = all.find((m) => m.itemId === q.itemId)!;
      expect(q.skill, q.itemId).toBe(owed.skill);
    }
  });
  it("leave the list with their first unaided answer, right or wrong", () => {
    const seen = l().words.map((id, i) => met(id, now - DAY + i));
    const [one] = withOwed([], seen, [done(l().id)], now);
    const answer = (support: Attempt["support"]): Attempt => ({
      id: "a",
      at: now,
      itemId: one.itemId,
      skill: one.skill,
      correct: false,
      support,
      source: "review",
    });
    const memory = updateMemory(undefined, answer("none"))!;
    const after = withOwed(
      [memory],
      [...seen, answer("none")],
      [done(l().id)],
      now,
    );
    expect(after.filter((m) => m.itemId === one.itemId)).toEqual([memory]);
    // One first review done today leaves room for one fewer.
    expect(after).toHaveLength(FIRSTS);
    // With help it is still owed, and rests until tomorrow.
    const helped = withOwed(
      [],
      [...seen, answer("romaji")],
      [done(l().id)],
      now,
    );
    const same = helped.find((m) => m.itemId === one.itemId);
    if (same) expect(same.due).toBeGreaterThan(now);
    // Since helped answers set a review, a helped first review is one of the ten.
    const aided = { ...answer("romaji"), id: attemptId(answer("romaji"), "a") };
    const known = updateMemory(undefined, aided)!;
    expect(
      withOwed([known], [...seen, aided], [done(l().id)], now),
    ).toHaveLength(FIRSTS);
  });
  it("never bring a heap to someone far along", () => {
    const course = phrases().slice(0, 60);
    const seen = course.flatMap((x) =>
      x.words.map((id) => met(id, now - 9 * DAY)),
    );
    const all = withOwed(
      [],
      seen,
      course.map((x) => done(x.id)),
      now,
    );
    expect(all).toHaveLength(FIRSTS);
  });
});

describe("a missed word", () => {
  it("says it comes back only where a miss added it", () => {
    const steps = buildSteps(lesson("n5-vocab-01-lesson-2"));
    const at = steps.findIndex((s) => {
      const next = adapt(steps, steps.indexOf(s), false);
      return next.steps !== steps;
    });
    expect(at).toBeGreaterThan(-1);
    const { steps: longer, back } = adapt(steps, at, false);
    expect(longer).toHaveLength(steps.length + 1);
    expect(comesAgain(longer, at, back)).toBe(
      wordMap[wordAsked(steps[at])!].text,
    );
    // Nor on the repeat itself, nor anywhere before a miss.
    expect(comesAgain(longer, longer.length - 1, back)).toBeNull();
    expect(comesAgain(steps, at)).toBeNull();
  });
});
describe("hearing an answer", () => {
  it("gives a reading away only when it is written in kanji", () => {
    expect(tells({ text: "{頭|あたま}が{痛|いた}い", japanese: true })).toBe(
      true,
    );
    expect(tells({ text: "こんにちは", japanese: true })).toBe(false);
  });
});
describe("a reply", () => {
  it("never explains in Japanese alone", () => {
    const alone = exercises.filter(
      (x) => x.explain && !/[A-Za-z]{3}/.test(plain(x.explain)) && !x.meaning,
    );
    expect(alone.map((x) => x.id)).toEqual([]);
  });
});

describe("the five-word review on Today", () => {
  const DAY = 864e5;
  const now = new Date(2026, 11, 26, 12).getTime();
  /** Someone who did these lessons, answering every question on them. */
  const studied = (ids: string[], wrong: (n: number) => boolean) => {
    const memories = new Map<string, ReturnType<typeof updateMemory>>();
    const attempts: Attempt[] = [];
    let n = 0;
    ids.forEach((id, day) => {
      const at = now - (ids.length - day + 3) * DAY;
      const l = lesson(id);
      buildSteps(l).forEach((step, i) => {
        const q = toQuestion(step, { seed: i, quiet: false, near: [] });
        if (!q) return;
        const a: Attempt = {
          ...{ id: `a${n}`, at: at + n * 1000, itemId: q.itemId },
          ...{
            skill: q.skill,
            correct: !wrong(n),
            support: "none",
            source: id,
          },
        };
        n++;
        attempts.push(a);
        const key = `${a.itemId}:${a.skill}`;
        const next = updateMemory(memories.get(key) ?? undefined, a);
        if (next) memories.set(key, next);
      });
    });
    return { memories: [...memories.values()].map((m) => m!), attempts };
  };
  const about = (s: Step) =>
    s.kind === "exercise"
      ? (s.ex.dialogue ?? s.ex.reading ?? s.ex.letter)
      : undefined;
  const word = (s: Step) =>
    s.kind === "exercise" ? s.ex.words[0] : "word" in s ? s.word.id : "";
  const units = ["n5-u01-lesson", "n5-u02-lesson", "n5-u03-lesson"];

  it("asks five different words, out of five different conversations", () => {
    for (const ids of [units, units.slice(2), ["phrase-1", ...units]]) {
      const { memories, attempts } = studied(ids, (n) => n % 5 === 0);
      const steps = buildShortReview(memories, attempts, 5, now);
      expect(steps).toHaveLength(5);
      expect(new Set(steps.map(word)).size).toBe(5);
      const places = steps.map(about).filter(Boolean);
      expect(new Set(places).size).toBe(places.length);
    }
  });
  it("gives missed words two places at most, and never the first", () => {
    const { memories, attempts } = studied(units, (n) => n % 2 === 0);
    const missed = new Set(
      attempts.filter((a) => !a.correct).map((a) => a.itemId),
    );
    const right = new Set(
      attempts.filter((a) => a.correct).map((a) => a.itemId),
    );
    const only = [...missed].filter((id) => !right.has(id));
    const steps = buildShortReview(memories, attempts, 5, now).map(word);
    expect(only).not.toContain(steps[0]);
    expect(steps.filter((id) => only.includes(id)).length).toBeLessThanOrEqual(
      HARD,
    );
    expect(steps.some((id) => missed.has(id))).toBe(true);
  });
  it("still fills up when almost everything is hard or from one place", () => {
    const { memories, attempts } = studied(["n5-u03-lesson"], () => true);
    const steps = buildShortReview(memories, attempts, 5, now);
    expect(steps).toHaveLength(5);
    expect(new Set(steps.map(word)).size).toBe(5);
    expect(buildShortReview([], [], 5, now)).toEqual([]);
    expect(
      buildShortReview(memories.slice(0, 2), attempts, 5, now).length,
    ).toBeLessThanOrEqual(2);
  });
  it("counts what is due by the words it really asks", () => {
    const { memories, attempts } = studied(units, (n) => n % 3 === 0);
    const all = dueNow(memories, now).length;
    const five = shortReview(memories, attempts, 5, now);
    expect(five.due).toBeLessThanOrEqual(5);
    const text = reviewCount(all, five);
    if (all > five.due)
      expect(text.due).toBe(`${five.due} of ${all} to review`);
    expect(reviewCount(5, { steps: five.steps, due: 2 })).toEqual({
      due: "2 of 5 to review",
      extra: ", 3 extra",
    });
    expect(reviewCount(3, { steps: five.steps, due: 3 })).toEqual({
      due: "3 to review",
      extra: ", 2 extra",
    });
    expect(reviewCount(9, { steps: five.steps, due: 5 }).extra).toBe("");
  });
  it("asks when nothing is due as well, soonest first", () => {
    const { memories, attempts } = studied(units, () => false);
    const early = now - 3.9 * DAY;
    expect(buildShortReview(memories, attempts, 5, early)).toHaveLength(5);
  });
});
describe("writing a word from its meaning", () => {
  const w = (id: string) => wordMap[id];
  const all = () =>
    packs.flatMap((p) => p.words).filter((x) => !/^(h|k|sound)-/.test(x.id));
  const memory = (id: string, successes: number, failures = 0) => ({
    ...updateMemory(undefined, {
      ...{ id: "a", at: 1, itemId: id, skill: "recall" as const },
      ...{ correct: true, support: "none" as const, source: "x" },
    })!,
    ...{ successes, failures, due: 1 },
  });
  const short = () => all().filter((x) => written.has(x.id));
  it("is only asked for words that nothing else in the course could be", () => {
    expect(short()).toHaveLength(written.size);
    for (const x of short()) {
      expect(writable(x), x.id).toBe(true);
      const others = all().filter((o) => o.kana !== x.kana && clash(o, x));
      expect(
        others.map((o) => o.id),
        x.id,
      ).toEqual([]);
    }
  });
  it("is turned back into pieces once the review has shown the word", () => {
    const dialogue = dialogues.find((d) =>
      short().some((x) => d.lines.some((l) => plain(l.line).includes(x.text))),
    )!;
    const word = short().find((x) =>
      dialogue.lines.some((l) => plain(l.line).includes(x.text)),
    )!;
    const about = exercises.find((x) => x.dialogue === dialogue.id)!;
    const first = {
      ...memory(about.words[0], 0),
      ...{ skill: about.skill, id: `${about.words[0]}:x`, due: 1 },
    };
    const steps = buildReviewSteps(
      [first, { ...memory(word.id, 2), due: 2 }],
      5,
      9e12,
    );
    const shows =
      steps[0].kind === "exercise" && steps[0].ex.dialogue === dialogue.id;
    if (shows) expect(steps[1].kind).not.toBe("write");
    expect(
      buildReviewSteps([{ ...memory(word.id, 2), due: 2 }], 5, 9e12)[0].kind,
    ).toBe("write");
  });
  it("is a page of pieces to an older version of the app", () => {
    const step: Step = { kind: "write", word: short()[0], skill: "recall" };
    expect(toRef(step).slice(0, 3)).toEqual(["spell", short()[0].id, "recall"]);
    expect(fromRef(toRef(step))).toEqual(step);
    expect(fromRef(["spell", short()[0].id, "recall"])!.kind).toBe("spell");
  });
  it("comes only after the word was right twice, and every other time", () => {
    const id = short()[0].id;
    const kinds = [0, 1, 2, 3, 4].map(
      (n) => buildReviewSteps([memory(id, n)], 1, 9e12)[0].kind,
    );
    expect(kinds[0]).not.toBe("write");
    expect(kinds[1]).not.toBe("write");
    expect(kinds[2]).toBe("write");
    expect(kinds[3]).not.toBe("write");
    expect(kinds[4]).toBe("write");
  });
  it("takes kana or plain letters, gives no reading away, and can be kept", () => {
    for (const x of short().slice(0, 400)) {
      const step: Step = { kind: "write", word: x, skill: "recall" };
      expect(fromRef(toRef(step))).toEqual(step);
      const q = toQuestion(step, { seed: 0, quiet: false, near: [] })!;
      const given = { choice: null, picked: [] };
      expect(isRight(q, { ...given, typed: x.kana }), x.id).toBe(true);
      expect(isRight(q, { ...given, typed: x.romaji }), x.id).toBe(true);
      expect(isRight(q, { ...given, typed: x.text }), x.id).toBe(true);
      const capital = x.romaji[0].toUpperCase() + x.romaji.slice(1);
      expect(isRight(q, { ...given, typed: capital }), x.id).toBe(true);
      const katakana = x.kana.replace(/[ぁ-ん]/g, (c) =>
        String.fromCharCode(c.charCodeAt(0) + 0x60),
      );
      expect(isRight(q, { ...given, typed: katakana }), x.id).toBe(true);
      expect(isRight(q, { ...given, typed: `${x.kana}ん` }), x.id).toBe(false);
      expect(isRight(q, { ...given, typed: "zzz" }), x.id).toBe(false);
      expect(q.statement, x.id).not.toContain(x.kana);
      expect(q.statement, x.id).not.toContain(x.text);
      expect(q.skill).toBe("recall");
      expect(q.show).toBeUndefined();
      expect(q.statement!.toLowerCase(), x.id).not.toContain(x.romaji);
    }
    const like = (kana: string, romaji: string, typed: string) =>
      spellings({ ...w("h-あ"), text: kana, kana, romaji }).some((p) =>
        new RegExp(p, "u").test(typed),
      );
    expect(like("しつもん", "shitsumon", "situmonn")).toBe(true);
    expect(like("ちず", "chizu", "tizu")).toBe(true);
    expect(like("おちゃ", "ocha", "otya")).toBe(true);
    expect(like("ふゆ", "fuyu", "huyu")).toBe(true);
    expect(like("ちず", "chizu", "shizu")).toBe(false);
  });
});
