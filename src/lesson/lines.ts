/* A word from a conversation can be asked for in the very line it was heard
   in. Only lines the course already has, with their readings, their meaning
   and their recording. Pure: tested in tests/practice.test.ts. */
import type { Pack, Word } from "../types";
import { blankIn } from "./forms";

const kanji = /[\u3400-\u9fff々]/;
const katakana = /^[ァ-ヶー]+$/;
const longest = 34;
/** Whether this line has the word as a word: written the same, read the same,
 *  and not a part of a longer one. Kana words are left out, since nothing in
 *  a line says where they begin. */
export function standsIn(line: string, w: Word): boolean {
  if (katakana.test(w.text)) {
    const at = line.indexOf(w.text);
    return (
      at >= 0 &&
      !/[ァ-ヶー]/.test(line[at - 1] ?? "") &&
      !/[ァ-ヶー]/.test(line[at + w.text.length] ?? "")
    );
  }
  if (!kanji.test(w.text)) return false;
  const units = [...line.matchAll(/\{([^|{}]+)\|([^{}]+)\}|[^{}]/gu)].map(
    (m) => ({ text: m[1] ?? m[0], kana: m[2] ?? m[0] }),
  );
  for (let from = 0; from < units.length; from++) {
    let text = "";
    let kana = "";
    for (let to = from; to < units.length; to++) {
      text += units[to].text;
      kana += units[to].kana;
      if (!w.text.startsWith(text)) break;
      if (text !== w.text) continue;
      // 人 in 日本人, or 日 before 曜日, is another word.
      const beside = [units[from - 1]?.text, units[to + 1]?.text];
      const joined =
        (kanji.test(beside[0]?.at(-1) ?? "") && kanji.test(w.text[0])) ||
        (kanji.test(beside[1]?.[0] ?? "") && kanji.test(w.text.at(-1)!));
      return kana === w.kana && !joined;
    }
  }
  return false;
}
/** Gives each word of a unit the shortest line of its own conversations that
 *  it can be taken out of. A word with a sentence of its own keeps that. */
export function attachLines(packs: Pack[]) {
  for (const p of packs) {
    const lines = (p.dialogues ?? []).flatMap((d) => d.lines);
    if (!lines.length) continue;
    for (const w of p.words) {
      if (w.exampleRuby || w.scene) continue;
      const line = lines
        .filter(
          (l) =>
            l.meaning &&
            [...l.line.replace(/\{([^|{}]+)\|[^{}]+\}/g, "$1")].length <=
              longest &&
            standsIn(l.line, w) &&
            blankIn(l.line, w.text),
        )
        .sort((a, b) => a.line.length - b.line.length)[0];
      if (line) w.scene = { ruby: line.line, meaning: line.meaning };
    }
  }
}
