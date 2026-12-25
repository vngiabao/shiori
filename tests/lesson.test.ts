import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  dialogues,
  exercises,
  letters,
  lessons,
  loadAllCourse,
  roleplays,
  wordMap,
} from "../src/content";
import { linesThatFit, rulesFor, tally } from "../src/lesson/FinishedPage";
import {
  begun,
  dropPage,
  findPage,
  newPage,
  openPage,
  pageLevel,
  pageSteps,
  savePage,
} from "../src/lesson/page";
import {
  canRetry,
  isRight,
  rightSoFar,
  toQuestion,
  whyNot,
} from "../src/lesson/question";
import {
  buildReviewSteps,
  buildSteps,
  buildWordSteps,
  dueNow,
  fromRef,
  toRef,
} from "../src/lesson/steps";
import { plain, rubyIsWellFormed } from "../src/text";
import type { Memory, Skill } from "../src/types";

beforeAll(() => loadAllCourse(), 60000);
beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
  });
});
const lesson = (id: string) => lessons.find((l) => l.id === id)!;
const ask = (step: Parameters<typeof toQuestion>[0], quiet = false) =>
  toQuestion(step, { seed: 3, quiet })!;

describe("help", () => {
  it("always shows something before it counts as helped", () => {
    // A word without kanji has no furigana to show, so its help is romaji.
    const empty: string[] = [];
    for (const l of lessons.filter((x) => x.kind !== "kana"))
      for (const step of buildSteps(l)) {
        if (step.kind !== "check") continue;
        const q = ask(step);
        const shown =
          q.help?.support === "furigana"
            ? [q.show, ...q.choices.map((c) => c.text)].some((t) =>
                t?.includes("|"),
              )
            : q.help?.support !== "romaji" ||
              Boolean(q.romaji ?? q.choices[0].romaji);
        if (!shown) empty.push(`${l.id} ${q.itemId}`);
      }
    expect(empty).toEqual([]);
  }, 60000);
});

describe("a kana lesson", () => {
  const kana = () => lessons.filter((l) => l.kind === "kana");
  it("meets every letter before it is asked, and asks every one", () => {
    for (const l of kana()) {
      const met = new Set<string>();
      const asked = new Set<string>();
      for (const step of buildSteps(l)) {
        if (step.kind === "kana-meet") met.add(step.word.id);
        if (step.kind === "meet") step.words.forEach((w) => met.add(w.id));
        if (step.kind === "kana" || step.kind === "check") {
          expect(met.has(step.word.id)).toBe(true);
          asked.add(step.word.id);
        }
      }
      expect([...asked].sort()).toEqual([...new Set(l.words)].sort());
    }
  });
  it("never asks a letter straight after showing it", () => {
    for (const l of kana())
      buildSteps(l).forEach((step, i, all) => {
        const before = all[i - 1];
        if (step.kind === "kana" && before?.kind === "kana-meet")
          expect(before.word.id).not.toBe(step.word.id);
      });
  });
  it("puts five different sounds on the keys, one of them right", () => {
    for (const l of kana())
      for (const step of buildSteps(l)) {
        if (step.kind !== "kana") continue;
        expect(step.keys).toHaveLength(5);
        expect(new Set(step.keys.map((w) => w.romaji)).size).toBe(5);
        const q = ask(step);
        expect(q.choices[q.answer].text).toBe(
          step.skill === "listening" ? step.word.text : step.word.romaji,
        );
      }
  });
  it("does not say the choices when the question is what you hear", () => {
    const step = buildSteps(lesson("hiragana-1")).find(
      (s) => s.kind === "kana" && s.skill === "listening",
    )!;
    expect(ask(step).choices.every((c) => c.say === undefined)).toBe(true);
  });
});

describe("a phrase lesson", () => {
  it("asks something in every lesson of the course", () => {
    for (const l of lessons)
      expect(
        buildSteps(l).some((s) => toQuestion(s, { seed: 1, quiet: false })),
      ).toBe(true);
  });
  it("shows each conversation once, before its questions", () => {
    for (const l of lessons.filter((l) => l.kind === "phrase")) {
      const shown = new Set<string>();
      for (const step of buildSteps(l)) {
        if (step.kind === "scene") {
          expect(shown.has(step.dialogue.id)).toBe(false);
          shown.add(step.dialogue.id);
        }
        if (
          step.kind === "exercise" &&
          step.ex.dialogue &&
          dialogues.some((d) => d.id === step.ex.dialogue && d.lesson === l.id)
        )
          expect(shown.has(step.ex.dialogue)).toBe(true);
      }
    }
  });
});

describe("every written question in the course", () => {
  it("has one shape: a heading, an answer that marks itself right, clean ink", () => {
    for (const ex of exercises) {
      for (const quiet of [false, true]) {
        const q = ask({ kind: "exercise", ex, lastForScene: false }, quiet);
        expect(q.heading, ex.id).toBeTruthy();
        expect(rubyIsWellFormed(q.ink), ex.id).toBe(true);
        expect(q.ink.includes("＿＿"), ex.id).toBe(false);
        expect(q.ink.length, ex.id).toBeGreaterThan(0);
        const right = {
          choice: q.answer,
          picked: q.tiles.map((_, i) => i),
          typed: "",
        };
        expect(isRight(q, right), ex.id).toBe(true);
        expect(
          q.tiles.length > 0 || (q.answer >= 0 && q.answer < q.choices.length),
          ex.id,
        ).toBe(true);
        // With sound off nothing asks you to listen.
        if (quiet) {
          expect(q.hear, ex.id).toBeUndefined();
          expect(q.skill, ex.id).not.toBe("listening");
        }
      }
    }
  });
  it("never gives the answer away when a first try misses", () => {
    for (const ex of exercises) {
      const q = ask({ kind: "exercise", ex, lastForScene: false });
      if (!canRetry(q) || q.tiles.length) continue;
      q.choices.forEach((_, n) => {
        if (n === q.answer) return;
        const said = whyNot(q, n, 0);
        const answer = plain(q.choices[q.answer].text);
        if (answer.length > 2) expect(said.includes(answer), ex.id).toBe(false);
        expect(said).not.toBe(ex.explain);
      });
    }
  });
});

describe("word practice", () => {
  const ids = ["watashi", "h-あ"];
  it("keeps every way of practising a word", () => {
    const word = Object.values(wordMap).find(
      (w) => !/^(h|k|sound)-/.test(w.id) && w.parts.some((p) => p.reading),
    )!;
    for (const skill of [
      "reading",
      "listening",
      "recall",
      "typing",
      "reading-aloud",
    ] as const) {
      const [step] = buildWordSteps([word.id], skill);
      const q = ask(step);
      expect(q.itemId).toBe(word.id);
      expect(q.skill).toBe(skill);
      if (q.typed !== undefined) {
        expect(isRight(q, { choice: null, picked: [], typed: word.kana })).toBe(
          true,
        );
        expect(isRight(q, { choice: null, picked: [], typed: "ん" })).toBe(
          false,
        );
      } else expect(q.choices).toHaveLength(4);
    }
    expect(ids).toBeTruthy();
  });
  it("counts how much of a sentence was right", () => {
    const ex = exercises.find(
      (x) => x.type === "order" && x.tiles!.length > 3,
    )!;
    const q = ask({ kind: "exercise", ex, lastForScene: false });
    expect(rightSoFar(q, [0, 1, 3])).toBe(2);
    expect(whyNot(q, null, 2)).toContain("first 2 pieces");
  });
});

describe("a page left in the machine", () => {
  it("writes down and reads back every kind of step", () => {
    for (const id of ["hiragana-1", "hiragana-8", "n5-u01-lesson-1"]) {
      const l = lesson(id) ?? lessons.find((x) => x.id.startsWith("n5-"))!;
      const steps = buildSteps(l);
      const back = steps.map((s) =>
        fromRef(JSON.parse(JSON.stringify(toRef(s)))),
      );
      expect(back).toEqual(steps);
    }
    for (const step of buildWordSteps(["h-あ"], "typing"))
      expect(fromRef(toRef(step))).toEqual(step);
  });
  it("comes back at the same step, most recent first", () => {
    const a = lesson("hiragana-1");
    const b = lesson("hiragana-2");
    const pa = newPage(a, "reading", buildSteps(a));
    const pb = newPage(b, "reading", buildSteps(b));
    expect(begun(pa)).toBe(false);
    savePage({ ...pa, state: { ...pa.state, i: 4, streak: 2 } });
    savePage(pb);
    expect(openPage()!.lesson).toBe("hiragana-2");
    const kept = findPage(pa.key)!;
    expect(kept.state.i).toBe(4);
    expect(begun(kept)).toBe(true);
    expect(pageSteps(kept)).toHaveLength(buildSteps(a).length);
    dropPage(pb.key);
    expect(openPage()!.lesson).toBe("hiragana-1");
  });
  it("knows which level has to be there before it opens", () => {
    const n3 = lessons.find((l) => l.id.startsWith("n3-"))!;
    expect(pageLevel(newPage(n3, "reading", buildSteps(n3)))).toBe("n3");
    const first = lesson("hiragana-1");
    expect(pageLevel(newPage(first, "reading", buildSteps(first)))).toBe(
      "foundation",
    );
  });
  it("lets yesterday's review go, and survives a damaged or changed page", () => {
    const l = lesson("hiragana-1");
    const steps = buildSteps(l);
    const review = newPage(l, "reading", steps, "words");
    savePage(review);
    const raw = JSON.parse(localStorage.getItem("shiori.pages")!);
    raw[0].at -= 2 * 864e5;
    localStorage.setItem("shiori.pages", JSON.stringify(raw));
    expect(findPage(review.key)).toBeNull();
    localStorage.setItem("shiori.pages", "{broken");
    expect(openPage()).toBeNull();
    const page = newPage(l, "reading", steps);
    page.steps[0] = ["kana-meet", "a-word-that-left"];
    expect(pageSteps(page)).toBeNull();
  });
});

describe("the finished page", () => {
  const lines = (["", "pencil", "", "fix", "", "open", ""] as const).map(
    (mark, i) => ({ ink: `line ${i}`, mark }),
  );
  it("counts each kind of ink once, and always says what was unaided", () => {
    expect(tally(lines)).toBe(
      "4 on your own, 1 with help, 1 corrected, 1 for review",
    );
    expect(tally([lines[1]])).toBe("0 on your own, 1 with help");
  });
  it("keeps every line that needs another look when room runs out", () => {
    expect(linesThatFit(lines, 9)).toHaveLength(7);
    expect(linesThatFit(lines, 4)).toEqual([0, 1, 3, 5]);
  });
  it("gives a long sentence the rules it needs, and never runs out of page", () => {
    const long = [
      { ink: "あ".repeat(31), mark: "" as const },
      { ink: "あ".repeat(8), mark: "fix" as const },
      { ink: "あ".repeat(24), mark: "" as const },
    ];
    const rules = (l: Parameters<typeof rulesFor>[0]) => rulesFor(l, 10);
    expect(long.map(rules)).toEqual([4, 1, 3]);
    expect(linesThatFit(long, 6, rules)).toEqual([0, 1]);
    // Even a page with one rule shows the line that needs another look.
    expect(linesThatFit(long, 1, rules)).toEqual([1]);
  });
});

describe("review brings everything back", () => {
  const memory = (itemId: string, skill: Skill): Memory => ({
    id: `${itemId}:${skill}`,
    itemId,
    skill,
    due: 1,
    successes: 1,
    failures: 0,
    card: {} as Memory["card"],
  });
  const answer = (typed: string) => ({ choice: null, picked: [], typed });

  it("asks about every due letter and conversation reply, with its text", () => {
    const due = [
      ...letters.map((l) => memory(l.id, "reading")),
      ...roleplays.flatMap((r) =>
        r.turns.map((_, i) => memory(`${r.id}-${i}`, "recall")),
      ),
    ];
    expect(due.length).toBeGreaterThan(20);
    const steps = buildReviewSteps(due, due.length);
    expect(steps).toHaveLength(due.length);
    expect(dueNow(due)).toHaveLength(due.length);
    steps.forEach((step, i) => {
      const q = toQuestion(step, { seed: i, quiet: false })!;
      expect([q.itemId, q.skill]).toEqual([due[i].itemId, due[i].skill]);
      expect(fromRef(toRef(step))).toEqual(step);
      if (step.kind === "turn") {
        expect(q.show).not.toBe(q.typed);
        expect(isRight(q, answer(q.typed!))).toBe(true);
        expect(isRight(q, answer("いいえ"))).toBe(false);
      } else expect(q.readings[0].paragraphs.length).toBeGreaterThan(0);
    });
  });
  it("never counts what it cannot ask", () => {
    expect(dueNow([memory("gone-item", "reading")])).toHaveLength(0);
    expect(buildReviewSteps([memory("gone-item", "reading")])).toHaveLength(0);
  });
  it("brings the letter along with a question about it", () => {
    for (const ex of exercises.filter((x) => x.letter && x.type !== "cloze")) {
      const q = toQuestion(
        { kind: "exercise", ex, lastForScene: true },
        { seed: 0, quiet: false },
      )!;
      expect(
        q.readings.map((r) => r.id),
        ex.id,
      ).toContain(ex.letter);
    }
  });
});
