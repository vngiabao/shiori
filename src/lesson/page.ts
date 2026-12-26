/* The page still in the machine. Leaving a lesson keeps the exact step, on this
   device only. Answers are already in the learning record the moment they are
   checked, so losing a page here never loses evidence. */
import { courseLevels, levelOf } from "../content";
import type { Mark } from "../machine/geometry";
import type { Lesson, Skill } from "../types";
import { fromRef, toRef, type Step, type StepRef } from "./steps";

export type Line = { ink: string; mark: Mark };
export type PageState = {
  i: number;
  choice: number | null;
  picked: number[];
  typed: string;
  help: boolean;
  /** An answer in kanji was played before answering: its sound is its reading. */
  told?: boolean;
  tries: number;
  out: number[];
  verdict: boolean | null;
  heard: boolean;
  read: boolean;
  /** Asked with sound off: it stays a reading question to its end. */
  silent?: boolean;
  /** Conversations read before they were heard: their questions are helped. */
  peeked: string[];
  lines: Line[];
  streak: number;
  /** Missed words that came back once already. */
  back?: string[];
};
export type Page = {
  key: string;
  lesson: string;
  title: string;
  skill: Skill;
  review: boolean;
  steps: StepRef[];
  state: PageState;
  at: number;
};
export const fresh = {
  choice: null,
  picked: [],
  typed: "",
  help: false,
  told: false,
  tries: 0,
  out: [],
  verdict: null,
  heard: false,
  read: false,
  silent: false,
} satisfies Partial<PageState>;

const KEY = "shiori.pages";
const DAY = 864e5;
function readAll(now = Date.now()): Page[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]") as Page[];
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (p) =>
        typeof p?.key === "string" &&
        Array.isArray(p.steps) &&
        Number.isInteger(p.state?.i) &&
        p.state.i < p.steps.length &&
        // A review is about what was due that day; a lesson keeps its place.
        (!p.review || now - p.at < DAY),
    );
  } catch {
    return [];
  }
}
function writeAll(pages: Page[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(pages.slice(0, 6)));
  } catch {
    /* No room or private mode: the lesson still works, it just can't resume. */
  }
}
export const pageKey = (lesson: Pick<Lesson, "id">, skill: Skill, kind = "") =>
  `${lesson.id}:${skill}${kind && `:${kind}`}`;
export const findPage = (key: string) =>
  readAll().find((p) => p.key === key) ?? null;
/** The page left most recently, if anything was done on it. */
export const openPage = () => readAll()[0] ?? null;
export function savePage(page: Page) {
  writeAll([
    { ...page, at: Date.now() },
    ...readAll().filter((p) => p.key !== page.key),
  ]);
}
export const dropPage = (key: string) =>
  writeAll(readAll().filter((p) => p.key !== key));
export function newPage(
  lesson: Pick<Lesson, "id" | "title">,
  skill: Skill,
  steps: Step[],
  kind = "",
): Page {
  return {
    key: pageKey(lesson, skill, kind),
    lesson: lesson.id,
    title: lesson.title,
    skill,
    review: Boolean(kind) || lesson.id === "review",
    steps: steps.map(toRef),
    state: { ...fresh, i: 0, peeked: [], lines: [], streak: 0 },
    at: Date.now(),
  };
}
/** The steps of a kept page, or null when the course changed underneath it. */
export function pageSteps(page: Page): Step[] | null {
  const steps = page.steps.map(fromRef);
  return steps.length && steps.every(Boolean) ? (steps as Step[]) : null;
}
/** The furthest level a kept page draws on: loaded before it is opened. */
export function pageLevel(page: Page): string {
  const ids = [page.lesson, ...page.steps.flat(3)].map(String);
  const furthest = Math.max(
    ...ids.map((id) => courseLevels.indexOf(levelOf(id))),
  );
  return courseLevels[furthest] ?? "foundation";
}
/** Anything done on it is worth coming back to, even help taken or a word typed
 *  on the first question: starting over would forget the help. */
export const begun = ({ state: s }: Page) =>
  s.i > 0 ||
  s.verdict !== null ||
  s.tries > 0 ||
  s.help ||
  Boolean(s.told) ||
  s.picked.length > 0 ||
  Boolean(s.typed);
