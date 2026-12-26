/* The ways one word can be asked for: in a sentence of its own, kana by kana,
   or found among others. Only what the course already says is used here.
   Pure: tested in tests/practice.test.ts. */
import { plain } from "../text";
import type { Word } from "../types";

export type Form = "gap" | "spell" | "find" | "hear";

const kanji = /[\u3400-\u9fff々]/;
/** A sentence with one word taken out, or null when that can't be done
 *  cleanly: the word is changed by the grammar, is there twice, or shares a
 *  reading with what stands beside it. */
export function blankIn(sentence: string, word: string): string | null {
  const units = [...sentence.matchAll(/\{([^|{}]+)\|[^{}]+\}|[^{}]/gu)].map(
    (m) => ({ src: m[0], text: m[1] ?? m[0] }),
  );
  const whole = units.map((u) => u.text).join("");
  const at = whole.indexOf(word);
  if (!word || at < 0 || whole.indexOf(word, at + 1) >= 0) return null;
  const edges: number[] = [0];
  for (const u of units) edges.push(edges.at(-1)! + u.text.length);
  const from = edges.indexOf(at);
  const to = edges.indexOf(at + word.length);
  if (from < 0 || to < 0) return null;
  const left = (whole.slice(0, at) + whole.slice(at + word.length)).replace(
    /[\p{P}\p{S}\s]/gu,
    "",
  );
  // Too little is left to tell which word belongs there.
  if ([...left].length < 3) return null;
  const src = (list: typeof units) => list.map((u) => u.src).join("");
  return `${src(units.slice(0, from))}＿＿${src(units.slice(to))}`;
}
/** The word's own example with the word left out. */
export function gapFor(w: Word): string | null {
  // One kana on its own is too easily part of another word.
  if (w.text.length < 2 && !kanji.test(w.text)) return null;
  const line = blankIn(w.exampleRuby ?? w.example, w.text);
  // Kanji that has no reading to show can't be helped with.
  return line && (w.exampleRuby || !kanji.test(line)) ? line : null;
}
/** A word in the pieces a Japanese keyboard would give: きゃ is one, っ is one. */
export function morae(kana: string): string[] | null {
  const parts = kana.match(
    /[ぁ-んァ-ヶー][ゃゅょぁぃぅぇぉャュョァィゥェォ]?/gu,
  );
  return parts?.join("") === kana ? parts : null;
}
export function spellable(w: Word) {
  const n = morae(w.kana)?.length ?? 0;
  return n >= 2 && n <= 6;
}
/** A meaning that says which word it is, all in English, and not the word. */
const clearCue = (cue: string, w: Word) =>
  cue.length <= 44 &&
  !cue.toLowerCase().includes(w.romaji) &&
  !/[\u3040-\u30ff\u3400-\u9fff々]/.test(cue) &&
  !/\b(form|ending|suffix|casual|introduction|reading|spelling|past|not|like|general counter)\b/.test(
    cue,
  );
/** Whether a word can be written from its meaning with a few plain keys: short,
 *  in hiragana, and spelled only one way in roman letters. */
export function writable(w: Word) {
  const n = morae(w.kana)?.length ?? 0;
  return (
    n >= 2 &&
    n <= 5 &&
    /^[ぁ-ん]+$/.test(w.kana) &&
    !/[ぢづをぁぃぅぇぉ]/.test(w.kana) &&
    /^[a-z]+$/.test(w.romaji) &&
    clearCue(cueFor(w), w)
  );
}
/** The ways that word may be typed: as it is written, in kana, or in roman
 *  letters of either common spelling (shi or si, tsu or tu). */
export function spellings(w: Word): string[] {
  const letters = w.romaji
    .replace(/sh(?=[auo])/g, "(?:sh|sy)")
    .replace(/ch(?=[auo])/g, "(?:ch|ty|cy)")
    .replace(/j(?=[auo])/g, "(?:j|zy|jy)")
    .replace(/shi/g, "s(?:h)?i")
    .replace(/tsu/g, "t(?:s)?u")
    .replace(/chi/g, "(?:chi|ti)")
    .replace(/ji/g, "(?:ji|zi)")
    .replace(/fu/g, "[fh]u")
    .replace(/n(?![aiueoy])/g, "n{1,2}");
  return [`^${w.text}$`, `^${w.kana}$`, `^${letters}$`];
}
/** Every way to ask for this word without giving its meaning away. */
export const formsOf = (w: Word): Form[] => [
  ...(gapFor(w) ? ["gap" as const] : []),
  ...(spellable(w) ? ["spell" as const] : []),
  "find",
];

const known = new WeakMap<Word, string[]>();
function glosses(w: Word) {
  if (!known.has(w)) known.set(w, split(w.meaning));
  return known.get(w)!;
}
const split = (meaning: string) =>
  meaning
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .split(/[;,/]|\bor\b/)
    .map((g) => g.trim().replace(/^(to|a|an|the|be) /, ""))
    .filter(Boolean);
/** Two words that could both be the answer never stand side by side. */
export function clash(a: Word, b: Word) {
  if (a.id === b.id || a.text === b.text || a.kana === b.kana) return true;
  const mine = glosses(a);
  return glosses(b).some((g) => mine.includes(g));
}
/** The meaning as a cue for the Japanese: without the notes that spell the
 *  answer out ("usually written …"). */
export function cueFor(w: Word) {
  const tells = (s: string) => s.includes(w.kana) || s.includes(w.text);
  const clean = w.meaning
    .replace(/\s*\([^)]*\)/g, (note) => (tells(note) ? "" : note))
    .split(/;\s*/)
    .map((part) =>
      tells(part)
        ? part
            .split(/,\s*/)
            .filter((bit) => !tells(bit))
            .join(", ")
        : part,
    )
    .filter(
      (part) => part && !/usually written|also written|^selected /.test(part),
    );
  return clean.join("; ") || w.meaning;
}
/** Roughly what kind of word it is, by how it ends: a verb among nouns is
 *  ruled out without knowing any of them. */
export function shape(w: Word) {
  const written = kanji.test(w.text) && !kanji.test(w.text.at(-1)!);
  if (written && /[うくぐすつぬぶむる]$/.test(w.kana)) return "verb";
  if (written && w.kana.endsWith("い")) return "adjective";
  return "noun";
}
/** Two pieces that don't belong, from words met nearby. */
export function strays(w: Word, near: Word[], pick: (s: string) => number) {
  const own = morae(w.kana) ?? [];
  const katakana = /[ァ-ヶ]/.test(w.kana);
  const others = near.flatMap((n) => morae(plain(n.kana)) ?? []);
  return [...new Set(others)]
    .filter((k) => !own.includes(k) && /[ァ-ヶ]/.test(k) === katakana)
    .sort((a, b) => pick(a + w.id) - pick(b + w.id))
    .slice(0, 2);
}
