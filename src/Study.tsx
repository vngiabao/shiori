import { ReadingPath, TextDesk } from "./ReadingPath";
import { reactAfterChime, verdictSound } from "./sfx";
import { openLetter } from "./playful";
import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ArrowRight, Check, Microphone, Stop, X } from "@phosphor-icons/react";
import {
  letters,
  lessons,
  wordMap,
  words,
  roleplays,
  kanji,
  loadKanjiReference,
  loadAllCourse,
  levelOf,
  packs,
} from "./content";
import {
  AudioButton,
  WordExample,
  Button,
  Dialog,
  Japanese,
  Mascot,
  Envelope,
  PageHeading,
  Stroke,
  useMedia,
  Furigana,
  Mixed,
  useNextChoice,
} from "./components";
import { recordAttempt } from "./db";
import { coverage, wordStatus, letterParagraphs } from "./learning";
import { accepts, dictionaryReadingKey, normalize } from "./packs";
import { speakWord, speakReaction, stopAudio, wordAudioText } from "./audio";
import { ReactionLine } from "./Violetto";
import { KanaAid } from "./KanaAid";
import { LetterTasks } from "./LetterTasks";
import { ReadingText } from "./lesson/ReadingText";
import { buildReviewSteps, dueNow } from "./lesson/steps";
import { plain } from "./text";
import { SubtitleFreeRoute } from "./Route";
import { kanaKind, kanaTips } from "./kana";
import { reactionFor } from "./persona";
import type { Attempt, Completion, Memory, Lesson, Skill, Word } from "./types";

const areas = [
  "Hiragana",
  "Katakana",
  "Kanji",
  "Letters",
  "Texts",
  "Reading path",
  "Text desk",
];
const areaPath = (t: string) => t.toLowerCase().replace(" ", "-");
/** A kana stands under its vowel, so や ゆ よ and わ を leave their gaps and
 *  ん starts a row of its own. */
const column = (romaji: string) =>
  Math.max(0, "aiueo".indexOf(romaji.at(-1) ?? "")) + 1;
export function Read({
  memories,
  attempts,
  start,
  openLetter,
  area = "",
}: {
  memories: Memory[];
  attempts: Attempt[];
  start: (l: Lesson) => void;
  openLetter: (id: string) => void;
  area?: string;
}) {
  // Each shelf has its own address, so Back and reload return to it.
  const tab = areas.find((t) => areaPath(t) === area) ?? "Hiragana";
  // With room for it, a kana opens on the sheet beside the keys, so you can
  // press one after another. On a small screen it opens over them.
  const beside = useMedia("(min-width: 1021px)");
  // The charts open at once; the shelves that span every level fetch the rest.
  const shelf = useWholeShelf(
    ["Kanji", "Letters", "Texts"].includes(tab),
    tab === "Kanji",
  );
  const [selected, setSelected] = useState<Word | null>(null);
  const kanaWords = words.filter((w) =>
    w.id.startsWith(tab === "Hiragana" ? "h-" : "k-"),
  );
  const grouped = lessons.filter((l) =>
    l.id.startsWith(tab === "Hiragana" ? "hiragana" : "katakana"),
  );
  return (
    <>
      <header className="shelves pg-cloth">
        <h1>Reading.</h1>
        <div role="group" aria-label="Reading areas">
          {areas.map((t) => (
            <button
              key={t}
              aria-pressed={tab === t}
              onClick={() => {
                location.hash =
                  t === "Hiragana" ? "read" : `read/${areaPath(t)}`;
                setSelected(null);
              }}
            >
              {t}
              <span lang="ja">
                {t === "Hiragana"
                  ? "ひらがな"
                  : t === "Katakana"
                    ? "カタカナ"
                    : t === "Kanji"
                      ? "漢字"
                      : t === "Letters"
                        ? "手紙"
                        : t === "Reading path"
                          ? "読む練習"
                          : t === "Texts"
                            ? "読み物"
                            : "机"}
              </span>
            </button>
          ))}
        </div>
      </header>
      {shelf.state === "loading" && (
        <p className="shelf-opening pg-sheet" role="status">
          Opening the rest of the course…
        </p>
      )}
      {shelf.state === "failed" && (
        <ShelfFailed what="pages" again={shelf.again} />
      )}
      {tab === "Texts" ? (
        <ByLevel
          className="grammar-list pg-sheet"
          from={(p) => p.readings ?? []}
          one="text"
          heading="h2"
        >
          {(r) => (
            <details key={r.id}>
              <summary>{r.title}</summary>
              <ReadingPreview reading={r} />
              <Button
                secondary
                onClick={() => start(lessons.find((l) => l.id === r.lesson)!)}
              >
                Open its lesson <ArrowRight />
              </Button>
            </details>
          )}
        </ByLevel>
      ) : tab === "Reading path" ? (
        <div className="pg-sheet">
          <ReadingPath />
        </div>
      ) : tab === "Text desk" ? (
        <div className="pg-sheet">
          <TextDesk />
        </div>
      ) : tab === "Letters" ? (
        <div className="pg-sheet">
          <LetterShelf memories={memories} open={openLetter} />
        </div>
      ) : tab === "Kanji" ? (
        <div className="pg-sheet">
          <div className="split-intro">
            <h2>Little parts. Bigger meanings.</h2>
            <p>
              On’yomi is a reading adapted from Chinese; kun’yomi connects a
              character to a Japanese word. Learn the reading of the whole word,
              not an isolated list.
            </p>
          </div>
          <KanjiShelf attempts={attempts} pick={setSelected} />
        </div>
      ) : (
        <div className="tray">
          <section className="keypad pg-cloth">
            <h2>
              {tab === "Hiragana" ? "The hiragana chart" : "The katakana chart"}
            </h2>
            <p>
              Tap a kana to hear it, watch its strokes and get a memory aid.
            </p>
            <p className="legend">
              {["Not met", "Met", "Recognised", "Secure"].map((name, i) => (
                <span key={name}>
                  <i data-mark={i} />
                  {name}
                </span>
              ))}
            </p>
            <div className="kana-grid">
              {kanaWords.map((w) => {
                const status = wordStatus(w.id, memories, attempts);
                return (
                  <button
                    key={w.id}
                    onClick={() => setSelected(w)}
                    style={{ gridColumnStart: column(w.romaji) }}
                    aria-pressed={selected?.id === w.id}
                    aria-label={`${w.text}, ${w.romaji}, ${status}`}
                  >
                    <span lang="ja">{w.text}</span>
                    <small>{w.romaji}</small>
                    <i
                      data-mark={[
                        "not met",
                        "met",
                        "recognised",
                        "secure",
                      ].indexOf(status)}
                    />
                  </button>
                );
              })}
            </div>
          </section>
          <aside className="lesson-index pg-sheet">
            {selected && beside && (
              <section
                className="kana-card"
                aria-label={`${selected.text}, up close`}
                aria-live="polite"
              >
                <h2>
                  <span lang="ja">{selected.text}</span> · {selected.romaji}
                </h2>
                <KanaCard key={selected.id} word={selected} />
              </section>
            )}
            <h2>Lessons</h2>
            {grouped.map((l, i) => (
              <button className="numbered" key={l.id} onClick={() => start(l)}>
                <span className="serial">{i + 1}</span>
                <span>
                  <strong>{l.title}</strong>
                  <small>{l.description}</small>
                </span>
              </button>
            ))}
            <h2>How to make kana stick</h2>
            <ol className="kana-tips">
              {kanaTips.map(([title, body]) => (
                <li key={title}>
                  <strong>{title}</strong>
                  <p>{body}</p>
                </li>
              ))}
            </ol>
          </aside>
        </div>
      )}
      {selected &&
        !(beside && !["Kanji", "Texts", "Letters"].includes(tab)) && (
          <WordDialog word={selected} close={() => setSelected(null)} />
        )}
    </>
  );
}
function ReadingPreview({ reading }: { reading: import("./types").Reading }) {
  const [supported, setSupported] = useState(false);
  return (
    <ReadingText
      reading={reading}
      supported={supported}
      onSupport={() => setSupported(true)}
    />
  );
}
/** A drawer whose contents are only made once it has been opened: a long list
    of them would otherwise fetch every stroke file at once. */
function Fold({
  summary,
  children,
  level,
}: {
  summary: ReactNode;
  /** A drawer that holds a whole level. */
  level?: boolean;
  children: ReactNode;
}) {
  const [met, setMet] = useState(false);
  return (
    <details
      className={level ? "level-drawer" : undefined}
      onToggle={(e) => e.currentTarget.open && setMet(true)}
    >
      <summary>{summary}</summary>
      {met && children}
    </details>
  );
}
const kanjiGroups = ["n5", "n4", "n3", "n2", "n1", "keigo"];
/** Two thousand kanji: the ones you have met, then a drawer for each level,
 *  and one field that finds any of them. */
function KanjiShelf({
  attempts,
  pick,
}: {
  attempts: Attempt[];
  pick: (w: Word) => void;
}) {
  const [query, setQuery] = useState("");
  // On'yomi are written in katakana; people type them in hiragana.
  const sound = (text: string) => dictionaryReadingKey(normalize(text));
  const wanted = sound(query);
  const met = useMemo(() => {
    const seen = new Set(attempts.map((a) => a.itemId));
    return kanji.filter((k) => k.words.some((id) => seen.has(id)));
  }, [attempts, kanji]);
  const found = wanted
    ? kanji.filter(
        (k) =>
          query.includes(k.char) ||
          `${k.on}、${k.kun}`
            .split("、")
            .some((r) => sound(r).startsWith(wanted)) ||
          k.meaning
            .toLowerCase()
            .split(/[^a-z]+/)
            .some((m) => m && m.startsWith(query.trim().toLowerCase())),
      )
    : [];
  const row = (k: (typeof kanji)[number]) => (
    <Fold
      key={k.char}
      summary={
        <>
          <span lang="ja">{k.char}</span>
          <strong>{k.meaning}</strong>
          <span>{k.components}</span>
        </>
      }
    >
      <div className="kanji-detail">
        <Stroke char={k.char} />
        <div>
          <p>
            <strong>On’yomi</strong> <span lang="ja">{k.on}</span>
          </p>
          <p>
            <strong>Kun’yomi</strong> <span lang="ja">{k.kun}</span>
          </p>
          <p>Words that use this character:</p>
          {k.words.map((id) => (
            <button
              className="text-button"
              key={id}
              onClick={() => pick(wordMap[id])}
            >
              <Japanese word={wordMap[id]} />
              <span>{wordMap[id].meaning}</span>
            </button>
          ))}
        </div>
      </div>
    </Fold>
  );
  return (
    <div className="kanji-list">
      <label htmlFor="kanji-search">Find a kanji</label>
      <input
        id="kanji-search"
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Try 手, て, or hand…"
      />
      {query.trim() ? (
        <>
          <p className="muted" role="status">
            {found.length
              ? `${found.length.toLocaleString("en")} kanji`
              : "No kanji match. Try one character, a reading in kana, or an English word."}
            {found.length > 100 && " · showing the first 100"}
          </p>
          {found.slice(0, 100).map(row)}
        </>
      ) : (
        <>
          {met.length > 0 && (
            <section>
              <h3 className="level-name">
                In your lessons so far <small>{met.length}</small>
              </h3>
              {met.map(row)}
            </section>
          )}
          {kanjiGroups.map((level) => {
            const group = kanji.filter(
              (k) => (k.level === "foundation" ? "n5" : k.level) === level,
            );
            return (
              group.length > 0 && (
                <Fold
                  key={level}
                  level
                  summary={
                    <>
                      <h3>
                        {level === "keigo" ? "Keigo" : level.toUpperCase()}
                      </h3>
                      <span>
                        {group.length} in{" "}
                        {level === "keigo" ? "keigo" : level.toUpperCase()}{" "}
                        words
                      </span>
                    </>
                  }
                >
                  {group.map(row)}
                </Fold>
              )
            );
          })}
        </>
      )}
    </div>
  );
}
/** Reads a word aloud as it is opened. */
function useSaid(word: Word) {
  const [audioError, setAudioError] = useState("");
  const said = wordAudioText(word);
  useEffect(() => {
    speakWord(said).catch((e) => {
      if (e.name !== "AbortError")
        setAudioError("Word audio could not play. Use Listen to retry.");
    });
    return () => stopAudio();
  }, [word.id, said]);
  return audioError;
}
/** One kana up close: its strokes, its sound, and something to remember it by. */
function KanaCard({ word }: { word: Word }) {
  const audioError = useSaid(word);
  return (
    <div className="facts">
      <Stroke char={word.text} size={200} autoplay credit={false} />
      <div>
        <AudioButton text={wordAudioText(word)} label={`Hear ${word.romaji}`} />
        {audioError && <p role="status">{audioError}</p>}
        <KanaAid word={word} />
      </div>
    </div>
  );
}
function WordCard({ word }: { word: Word }) {
  const audioError = useSaid(word);
  return (
    <div className="dictionary-word">
      <Japanese word={word} />
      <p className="romaji">{word.romaji}</p>
      <h3>{word.meaning}</h3>
      <p className="muted">{word.register}</p>
      <AudioButton text={wordAudioText(word)} />
      <WordExample word={word} />
      {audioError && <p role="status">{audioError}</p>}
      {[...word.text].length === 1 && <Stroke char={word.text} />}
      <p className="muted">AI-assisted draft.</p>
    </div>
  );
}
const isKana = (word: Word) =>
  ["hiragana", "katakana"].includes(kanaKind(word) ?? "");
function EntryCard({ word }: { word: Word }) {
  if (!isKana(word)) return <WordCard word={word} />;
  return (
    <>
      <h2>
        <span lang="ja">{word.text}</span> · {word.romaji}
      </h2>
      <KanaCard word={word} />
    </>
  );
}
export function WordDialog({ word, close }: { word: Word; close: () => void }) {
  const kana = isKana(word);
  return (
    <Dialog
      title={kana ? `${word.text} · ${word.romaji}` : "A closer look"}
      onClose={close}
    >
      {kana ? <KanaCard word={word} /> : <WordCard word={word} />}
    </Dialog>
  );
}
export function LetterShelf({
  memories,
  open,
}: {
  memories: Memory[];
  open: (id: string) => void;
}) {
  return (
    <div className="mail">
      {letters.map((l) => (
        <button key={l.id} className="mail-item" onClick={() => open(l.id)}>
          <Envelope />
          <span>
            <strong>{l.title}</strong>
            <span lang="ja">{l.subject}</span>
            <small>
              From {l.from} ·{" "}
              {coverage(l.tokens, memories) >= 0.95
                ? "Ready for independent reading"
                : "Guided reading · all words glossed"}
            </small>
          </span>
        </button>
      ))}
    </div>
  );
}
// Letters from the recurring friends are signed as friends; notes from a
// teacher, a shop or your own diary are not.
const friends = ["Yui", "Ren", "Hana"];
export function Reader({
  id,
  memories,
  back,
}: {
  id: string;
  memories: Memory[];
  back: () => void;
}) {
  const sheet = useRef<HTMLElement>(null);
  const envelope = useRef<HTMLButtonElement>(null);
  useEffect(() => openLetter(sheet.current, envelope.current), []);
  const letter = letters.find((l) => l.id === id)!;
  const [selected, setSelected] = useState<{ id: string; at: string } | null>(
    null,
  );
  const [furigana, setFurigana] = useState(true);
  const [supported, setSupported] = useState(true);
  const [answer, setAnswer] = useState<number | null>(null);
  const [out, setOut] = useState<number[]>([]);
  const choices = useNextChoice(out.length, answer !== null);
  /** How the first answer was saved. Starting over never saves a second one. */
  const [saved, setSaved] = useState("");
  const [again, setAgain] = useState(false);
  const saving = useRef(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState(
    () => localStorage.getItem("shiori-reply-" + id) ?? "",
  );
  const ratio = coverage(letter.tokens, memories);
  const paragraphs = letterParagraphs(letter);
  const gloss = selected && wordMap[selected.id];
  return (
    <div className="correspondence">
      <div className="sender pg-cloth">
        <div>
          <button className="text-button" onClick={back}>
            All letters
          </button>
          <h1>{letter.title}</h1>
          <p>
            {letter.from === "You"
              ? "Something you wrote"
              : `A letter from ${letter.from}`}
          </p>
        </div>
        <button
          className="open-mail"
          ref={envelope}
          aria-label="Open the letter again"
          onClick={() => {
            openLetter(sheet.current, envelope.current);
            sheet.current?.scrollIntoView({ block: "nearest" });
          }}
        >
          <Envelope />
        </button>
      </div>
      <article className="letter-paper pg-sheet" ref={sheet}>
        <div className="letter-meta">
          <span lang="ja">{letter.subject}</span>
          <span>{letter.from === "You" ? "" : `From ${letter.from}`}</span>
        </div>
        <div className="reader-toolbar">
          <label className="toggle-label">
            <input
              type="checkbox"
              checked={furigana}
              onChange={(e) => {
                setFurigana(e.target.checked);
                if (e.target.checked) setSupported(true);
              }}
            />
            Furigana
          </label>
          <button
            className="text-button"
            onClick={() => {
              setFurigana(false);
              setSupported(false);
              setSelected(null);
              setAnswer(null);
              setOut([]);
              setAgain(saved !== "");
            }}
          >
            Start without help
          </button>
          <AudioButton
            onPlayed={() => setSupported(true)}
            text={paragraphs
              .map((p) => p.map((id) => wordMap[id].text).join("") + "。")
              .join("")}
          />
        </div>
        <div className="letter-body" lang="ja">
          {paragraphs.map((p, i) => (
            <Fragment key={i}>
              <p>
                {p.map((id, j) => (
                  <button
                    key={j}
                    className="gloss-token"
                    aria-pressed={selected?.at === `${i}-${j}`}
                    onClick={() => {
                      setSelected({ id, at: `${i}-${j}` });
                      setSupported(true);
                      speakWord(wordAudioText(wordMap[id])).catch((e) => {
                        if (e.name !== "AbortError")
                          setError(
                            "Word audio could not play. Use Listen to retry.",
                          );
                      });
                    }}
                  >
                    <Japanese word={wordMap[id]} furigana={furigana} />
                  </button>
                ))}
                。
              </p>
              {gloss && selected.at.startsWith(`${i}-`) && (
                <section
                  className="inline-gloss"
                  lang="en"
                  aria-label="Selected word meaning"
                  aria-live="polite"
                >
                  <Gloss word={gloss} />
                  <button
                    className="text-button"
                    aria-label="Close meaning"
                    onClick={() => setSelected(null)}
                  >
                    <X />
                  </button>
                </section>
              )}
            </Fragment>
          ))}
        </div>
        <p className="letter-signature">
          {letter.from}
          {friends.includes(letter.from) && <span>あなたの友達より</span>}
        </p>
        <div className="letter-question" ref={choices}>
          <h2>{letter.question}</h2>
          {letter.options.map((o, i) => (
            <button
              key={o}
              className={`answer-option ${answer !== null && i === letter.answer ? "correct" : ""} ${out.includes(i) ? "missed" : ""}`}
              disabled={answer !== null || busy || out.includes(i)}
              onClick={async () => {
                if (saving.current) return;
                saving.current = true;
                setBusy(true);
                setError("");
                const right = i === letter.answer;
                const first = !out.length;
                try {
                  // The first answer is the evidence; a second try teaches.
                  if (!saved) {
                    await recordAttempt({
                      itemId: letter.id,
                      skill: "reading",
                      correct: right,
                      support: supported ? "furigana" : "none",
                      source: "letter",
                    });
                    setSaved(
                      supported
                        ? "Saved as supported reading."
                        : "Saved as unaided comprehension.",
                    );
                  }
                  if (!right) setOut((n) => [...n, i]);
                  if (right || !first || letter.options.length < 3)
                    setAnswer(i);
                  if (right || first)
                    speakReaction(
                      reactionFor(right, supported || !first || again),
                      false,
                      right ? undefined : "hidden",
                    ).catch((e) => {
                      if (e.name !== "AbortError")
                        setError(
                          "Voice could not play. Your answer was saved.",
                        );
                    });
                } catch {
                  setError("Could not save your answer. Please try again.");
                } finally {
                  saving.current = false;
                  setBusy(false);
                }
              }}
            >
              {o}
              {answer !== null && i === letter.answer && <Check />}
              {out.includes(i) && <X aria-label="not this one" />}
            </button>
          ))}
          {(answer !== null || out.length > 0) && (
            <p
              role="status"
              className={answer === letter.answer ? "" : "is-wrong"}
            >
              {answer === null ? (
                <>
                  <strong>Not yet.</strong> Read the letter once more, then try
                  again.
                </>
              ) : answer !== letter.answer ? (
                <>
                  <strong>Not quite.</strong> The answer is{" "}
                  {letter.options[letter.answer]}. Your first answer is saved.
                </>
              ) : out.length || again ? (
                <>
                  <strong>Right this time.</strong> Your first answer is saved.
                </>
              ) : (
                <>
                  <strong>You understood the letter.</strong> {saved}
                </>
              )}
            </p>
          )}
          {error && <p role="alert">{error}</p>}
        </div>
        <LetterTasks
          letterId={letter.id}
          supported={supported}
          furigana={furigana}
        />
      </article>
      <aside className="reader-aside pg-cloth">
        <div className="tutor">
          <Mascot pose="read" size={96} />
          <h2>Your reading companion</h2>
        </div>
        <p>
          {ratio >= 0.95
            ? "You have read nearly all of these words on your own."
            : ratio === 0
              ? "You haven’t read any of these words on your own yet. Touch any of them."
              : `You have read ${Math.round(ratio * 100)}% of these words on your own. Touch the rest.`}
        </p>
        <div className="gloss-panel" aria-live="polite">
          {gloss ? (
            <Gloss word={gloss} />
          ) : (
            <p>Touch a word to hear it and see its meaning.</p>
          )}
        </div>
        <label htmlFor="reply">A little reply</label>
        <textarea
          id="reply"
          value={reply}
          placeholder="こんにちは。…"
          onChange={(e) => {
            setReply(e.target.value);
            localStorage.setItem("shiori-reply-" + id, e.target.value);
          }}
        />
        <small>Saved on this device. Nobody marks it.</small>
        <p className="content-note">AI-assisted draft.</p>
      </aside>
    </div>
  );
}
/** A word from the letter: how it reads, what it means, how it sounds. */
/** Fetch every level for a list that spans the course. A failed download says
 *  so and can be tried again; what already arrived stays readable. */
function useWholeShelf(wanted: boolean, withKanji = false) {
  const [state, setState] = useState<"ready" | "loading" | "failed">(
    wanted ? "loading" : "ready",
  );
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!wanted) return setState("ready");
    let live = true;
    setState("loading");
    Promise.all([loadAllCourse(), withKanji ? loadKanjiReference() : undefined])
      .then(() => live && setState("ready"))
      .catch(() => live && setState("failed"));
    return () => {
      live = false;
    };
  }, [wanted, withKanji, turn]);
  return { state, again: () => setTurn((n) => n + 1) };
}
function ShelfFailed({ what, again }: { what: string; again: () => void }) {
  return (
    <div className="shelf-opening pg-sheet" role="alert">
      <p>
        Some {what} couldn’t load. Connect to the internet and try again. What
        is already here still works.
      </p>
      <Button secondary onClick={again}>
        Try again
      </Button>
    </div>
  );
}
/** A long reference list, kept in a drawer for each level. */
function ByLevel<T>({
  from,
  one,
  heading: Heading = "h3",
  className,
  children,
}: {
  from: (pack: (typeof packs)[number]) => T[];
  /** What a drawer counts. */
  one: string;
  /** h2 where no heading stands between the page's title and the drawers. */
  heading?: "h2" | "h3";
  className: string;
  children: (item: T) => ReactNode;
}) {
  const groups = new Map<string, T[]>();
  for (const pack of packs) {
    const items = from(pack);
    if (!items.length) continue;
    const level = levelOf(pack.id);
    groups.set(level, [...(groups.get(level) ?? []), ...items]);
  }
  const name = (level: string) =>
    level === "foundation"
      ? "Kana"
      : level === "keigo"
        ? "Keigo"
        : level.toUpperCase();
  return (
    <div className={className}>
      {[...groups].map(([level, items]) => (
        <Fold
          key={level}
          level
          summary={
            <>
              <Heading>{name(level)}</Heading>
              <span>
                {items.length} {items.length === 1 ? one : `${one}s`}
              </span>
            </>
          }
        >
          {items.map(children)}
        </Fold>
      ))}
    </div>
  );
}
function Gloss({ word }: { word: Word }) {
  return (
    <div className="definition" key={word.id}>
      <Japanese word={word} />
      <p>{word.meaning}</p>
      <small>
        {word.romaji} · {word.register}
      </small>
      <AudioButton text={wordAudioText(word)} />
    </div>
  );
}
export function Listen({
  start,
  completions,
}: {
  start: (l: Lesson, skill?: Skill) => void;
  completions: Completion[];
}) {
  // The next few lessons, offered with the sound first.
  const upNext = lessons
    .filter(
      (l) => l.kind === "phrase" && !completions.some((c) => c.id === l.id),
    )
    .slice(0, 3);
  return (
    <>
      <PageHeading
        title="Listening."
        description="Train your ear step by step, from one clear voice to scenes without subtitles."
      >
        <Mascot pose="listen" size={150} />
      </PageHeading>
      <div className="two-leaves">
        <section>
          <h2>A first hello.</h2>
          <p>
            Listen to eight small phrases. Find their meaning with the writing
            tucked away.
          </p>
          <Button
            onClick={() =>
              start(
                lessons.find((l) => l.id === "phrase-1")!,
                "listening",
              )
            }
          >
            Start listening
            <ArrowRight />
          </Button>
          <p className="muted">Japanese TTS · replay whenever you need</p>
          {upNext.length > 0 && (
            <div className="by-ear">
              {upNext.map((l) => (
                <button
                  key={l.id}
                  className="numbered"
                  onClick={() => start(l, "listening")}
                >
                  <span>
                    <strong>{l.title}, by ear</strong>
                    <small>{l.description}</small>
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
        <section className="pitch-note">
          <h2>A small change in pitch. A different word.</h2>
          <p>Tokyo Japanese example. Pitch varies by region.</p>
          <p>
            In this pair, rain drops after あ. Candy has no drop. The lines show
            how these words sound on their own; their starting pitch can change
            in a sentence.
          </p>
          <div className="pitch-pair">
            {["rain", "candy"].map((id) => (
              <div key={id}>
                <Japanese word={wordMap[id]} />
                <svg
                  viewBox="0 0 180 65"
                  role="img"
                  aria-label={id === "rain" ? "High then low" : "Low then high"}
                >
                  <path
                    d={id === "rain" ? "M15 15H75V48H165" : "M15 48H75V15H165"}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3"
                  />
                </svg>
                <p>{wordMap[id].meaning}</p>
                <AudioButton text={wordMap[id].text} />
              </div>
            ))}
          </div>
        </section>
      </div>
      <SubtitleFreeRoute
        courseDone={
          lessons.filter((l) => completions.some((c) => c.id === l.id)).length
        }
        courseTotal={lessons.length}
      />
    </>
  );
}
export function Practice({
  memories,
  start,
  startMixed,
}: {
  memories: Memory[];
  start: (l: Lesson, skill?: Skill, ids?: string[]) => void;
  startMixed: () => void;
}) {
  const [skill, setSkill] = useState<Skill>("reading");
  // The notes below cover the whole course, whichever page you came from.
  const shelf = useWholeShelf(true);
  const mixed = buildReviewSteps(memories);
  const allDue = dueNow(memories).length;
  const due = memories.filter(
    (m) => m.due <= Date.now() && m.skill === skill && wordMap[m.itemId],
  );
  const list = due.map((m) => m.itemId);
  const l: Lesson = {
    id: "review",
    title: "A little remembering",
    description: "Meet familiar words again.",
    kind: "phrase",
    words: list,
    minutes: 5,
    canDo: "Bring familiar words back without a prompt",
  };
  return (
    <>
      <PageHeading
        title="Practice."
        description="Memories return just before they fade. Each skill keeps its own."
      >
        <Mascot pose="review" size={150} />
      </PageHeading>
      <div className="two-leaves">
        <section>
          <h2>
            {mixed.length
              ? `${allDue} to review.`
              : "Nothing due. Room to explore."}
          </h2>
          <p>
            {mixed.length
              ? "Words come back inside new sentences: gaps, replies, sentences to build. Try before you reveal; help is remembered."
              : "Your next review appears here when a memory is due. You can still practise a skill below."}
          </p>
          {mixed.length > 0 && (
            <Button onClick={startMixed}>
              {allDue > mixed.length
                ? `Begin with ${mixed.length}`
                : "Begin mixed review"}
              <ArrowRight />
            </Button>
          )}
        </section>
        <section>
          <label htmlFor="review-skill">Or review one skill</label>
          <select
            id="review-skill"
            value={skill}
            onChange={(e) => setSkill(e.target.value as Skill)}
          >
            {["reading", "reading-aloud", "listening", "recall", "typing"].map(
              (s) => (
                <option value={s} key={s}>
                  {
                    {
                      reading: "Reading",
                      "reading-aloud": "Reading recall",
                      listening: "Listening",
                      recall: "Recall",
                      typing: "Typing",
                    }[s]
                  }
                </option>
              ),
            )}
          </select>
          {due.length > 0 && (
            <Button secondary onClick={() => start(l, skill, list)}>
              Review {due.length} {skill.replace("-", " ")}
              <ArrowRight />
            </Button>
          )}
        </section>
      </div>
      <div className="practice-list">
        {(
          [
            "reading",
            "listening",
            "recall",
            "typing",
            "reading-aloud",
          ] as Skill[]
        ).map((s) => (
          <button
            key={s}
            className="numbered"
            onClick={() =>
              start(
                {
                  ...lessons.find((l) => l.id === "phrase-1")!,
                  title: "Practise " + s,
                },
                s,
                lessons.find((l) => l.id === "phrase-1")!.words,
              )
            }
          >
            <span>
              <h3>
                {s === "reading-aloud"
                  ? "Recall the reading"
                  : s === "recall"
                    ? "English → Japanese"
                    : s[0].toUpperCase() + s.slice(1)}
              </h3>
              <p>
                {s === "reading-aloud"
                  ? "Type the kana you would say. This checks reading recall, not speech."
                  : s === "listening"
                    ? "Sound → meaning, without a transcript."
                    : s === "typing"
                      ? "Retrieve a word’s kana reading."
                      : s === "recall"
                        ? "Find the Japanese phrase from its meaning."
                        : "Written Japanese → meaning."}
              </p>
            </span>
          </button>
        ))}
      </div>
      <h2>Notice how Japanese works.</h2>
      {shelf.state === "failed" && (
        <ShelfFailed what="grammar notes" again={shelf.again} />
      )}
      {shelf.state === "loading" && (
        <p role="status">Bringing in the rest of the notes…</p>
      )}
      <ByLevel className="grammar-list" from={(p) => p.grammar} one="note">
        {(g) => (
          <details key={g.id}>
            <summary>{g.title}</summary>
            <p>{g.explanation}</p>
            {g.formation && (
              <p>
                <strong>Formation:</strong> {g.formation}
              </p>
            )}
            <p className="grammar-example" lang="ja">
              {g.example}
            </p>
            <p>{g.translation}</p>
            <AudioButton text={g.example} />
            {g.examples?.map((x, i) => (
              <div key={i}>
                <p lang="ja">
                  <Furigana text={x.ja} />
                </p>
                <p>{x.en}</p>
                <AudioButton text={plain(x.ja)} />
              </div>
            ))}
            {g.mistake && <p className="notice-note">{g.mistake}</p>}
          </details>
        )}
      </ByLevel>
      <Politeness />
    </>
  );
}
function Politeness() {
  const [choice, setChoice] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <section className="politeness">
      <h2>The right words for the moment.</h2>
      <p>
        A bookshop keeper helps you find a book. How would you thank them
        politely?
      </p>
      <div className="answer-options">
        {["ありがとう", "ありがとうございます", "どうも"].map((t, i) => (
          <button
            key={t}
            className="answer-option"
            disabled={choice !== null || busy}
            onClick={async () => {
              setBusy(true);
              try {
                await recordAttempt({
                  itemId: "register-thanks",
                  skill: "politeness",
                  correct: i === 1,
                  support: "none",
                  source: "practice",
                });
                setChoice(i);
                verdictSound(i === 1);
                reactAfterChime(i === 1 ? "correct" : "politeness", (e) => {
                  if (e.name !== "AbortError")
                    setError(
                      "Voice could not play. Use Hear Violetto to retry.",
                    );
                });
              } catch {
                setError("Could not save the answer. Please try again.");
              } finally {
                setBusy(false);
              }
            }}
            lang="ja"
          >
            {t}
          </button>
        ))}
      </div>
      {choice !== null && (
        <div role="status">
          <ReactionLine kind={choice === 1 ? "correct" : "politeness"} />
          <p>
            <Mixed>
              {`${choice === 1 ? "その通りです。" : "少し失礼かもしれません。"} ありがとうございます is the clear polite choice here. ありがとう is casual; どうも alone can sound brief.`}
            </Mixed>
          </p>
          <button className="text-button" onClick={() => setChoice(null)}>
            Try again
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
export function Speak() {
  const [id, setId] = useState<string | null>(null);
  return id ? (
    <Conversation id={id} back={() => setId(null)} />
  ) : (
    <>
      <PageHeading
        title="Speaking."
        description="Scripted conversations. Say each reply aloud, then type it."
      >
        <Mascot pose="speak" size={150} />
      </PageHeading>
      <div className="two-leaves">
        <section>
          <p lang="ja" className="japanese">
            言葉を、届けましょう。
          </p>
          <h2>Let’s put your words into the world.</h2>
          <p>Read a situation, say your reply out loud, then type it.</p>
          <div className="conversation-list">
            {roleplays.map((r, i) => (
              <button
                key={r.id}
                className="numbered"
                onClick={() => setId(r.id)}
              >
                <span className="serial" aria-hidden="true">
                  {r.partner[0]}
                </span>
                <span>
                  <small>
                    {r.partner} ·{" "}
                    {
                      [
                        "the bookshop keeper",
                        "the café owner",
                        "your fellow learner",
                      ][i]
                    }
                  </small>
                  <h3>{r.title}</h3>
                  <span>{r.scene}</span>
                </span>
              </button>
            ))}
          </div>
        </section>
        <Recorder />
      </div>
    </>
  );
}
function Conversation({ id, back }: { id: string; back: () => void }) {
  const r = roleplays.find((r) => r.id === id)!;
  const [turn, setTurn] = useState(0);
  const [input, setInput] = useState("");
  const [hint, setHint] = useState(false);
  const [result, setResult] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const t = r.turns[turn];
  if (!t)
    return (
      <div className="completion">
        <Mascot pose="proud" size={200} />
        <h1>You found the words.</h1>
        <p>
          A small exchange, a real beginning. Typed replies are saved as recall
          practice; speaking is not automatically scored.
        </p>
        <Button onClick={back}>
          More conversations
          <ArrowRight />
        </Button>
      </div>
    );
  return (
    <>
      <PageHeading title={r.title} description={r.scene}>
        <button className="text-button" onClick={back}>
          All conversations
        </button>
      </PageHeading>
      <p className="notice-note">
        Practise this phrase. This checks the target wording.
      </p>
      <div className="conversation-stage">
        <div className="partner-line">
          <h2>{r.partner}</h2>
          <p lang="ja">{t.line}</p>
          {t.kana !== t.line && <p className="muted">{t.kana}</p>}
          <AudioButton text={t.line} />
        </div>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy || result !== null) return;
            setBusy(true);
            setError("");
            const ok = accepts(input, t.accept);
            try {
              await recordAttempt({
                itemId: r.id + "-" + turn,
                skill: "recall",
                correct: ok,
                support: hint ? "example" : "none",
                source: "roleplay",
              });
              setResult(ok);
              verdictSound(ok);
              reactAfterChime(reactionFor(ok, hint), (e) => {
                if (e.name !== "AbortError")
                  setError("Voice could not play. Your reply was saved.");
              });
            } catch {
              setError("Could not save the reply. Please try again.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <label htmlFor="role-answer">{t.task}</label>
          <p className="muted">
            Say it aloud first, then type your answer in Japanese.
          </p>
          <input
            id="role-answer"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={result === true}
          />
          <div className="actions">
            <Button
              type="submit"
              disabled={!input.trim() || busy || result !== null}
            >
              Send reply
              <ArrowRight />
            </Button>
            <button
              type="button"
              className="text-button"
              onClick={() => setHint(true)}
            >
              Show an example
            </button>
          </div>
        </form>
        {hint && (
          <div className="notice-note">
            <p lang="ja">
              {t.example}
              <AudioButton text={t.example} label="Hear the example" />
              <span className="muted" lang="en">
                {" "}
                {t.exampleMeaning ?? t.task} (counts as helped)
              </span>
            </p>
            {t.alternatives?.map((a) => (
              <p key={a}>
                <span className="muted">Also accepted: </span>
                <span lang="ja">{a}</span>
                <AudioButton text={a} label="Hear the alternative" />
              </p>
            ))}
          </div>
        )}
        {result !== null && (
          <div role="status" className="conversation-feedback">
            <Mascot pose={result ? "proud" : "encourage"} size={110} />
            <div>
              <ReactionLine kind={reactionFor(result, hint)} />
              <strong>
                {result
                  ? "Your reply fits."
                  : "That wording is outside this exercise’s accepted patterns."}
              </strong>
              <p>
                {result
                  ? "A clear, polite exchange."
                  : `Try the target phrase: ${t.example}. Other natural replies may exist.`}
              </p>
              <Button
                onClick={() => {
                  if (result) {
                    setTurn((n) => n + 1);
                    setHint(false);
                  } else setHint(true);
                  setInput("");
                  setResult(null);
                }}
              >
                {result ? "Continue" : "Try with the example"}
                <ArrowRight />
              </Button>
            </div>
          </div>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    </>
  );
}
export function Recorder() {
  const [recording, setRecording] = useState(false);
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      if (recorder.current?.state === "recording") recorder.current.stop();
      stream.current?.getTracks().forEach((t) => t.stop());
    },
    [],
  );
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  async function start() {
    try {
      setError("");
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
        throw Error(
          "Recording is unavailable in this browser. You can still practise aloud.",
        );
      stream.current = await navigator.mediaDevices.getUserMedia({
        audio: true,
      });
      const r = new MediaRecorder(stream.current);
      const chunks: BlobPart[] = [];
      r.ondataavailable = (e) => chunks.push(e.data);
      r.onstop = () => {
        setUrl(URL.createObjectURL(new Blob(chunks, { type: r.mimeType })));
        stream.current?.getTracks().forEach((t) => t.stop());
        setRecording(false);
        if (timer.current) clearTimeout(timer.current);
      };
      r.start();
      recorder.current = r;
      setRecording(true);
      timer.current = setTimeout(() => r.stop(), 60000);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <section className="recorder pg-cloth">
      <div>
        <h2>Hear yourself.</h2>
        <p>
          Record a phrase and listen back. Recordings stay in this session, on
          this device, and are never uploaded.
        </p>
      </div>
      <Button
        secondary
        onClick={() => (recording ? recorder.current?.stop() : start())}
      >
        {recording ? <Stop /> : <Microphone />}
        {recording ? "Stop recording" : "Record a phrase"}
      </Button>
      {url && <audio controls src={url} />}
      <small>Up to 60 seconds. Listen back and compare.</small>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
export function Dictionary() {
  const beside = useMedia("(min-width: 1021px)");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Word | null>(null);
  const q = normalize(query).normalize("NFD").replace(/\p{M}/gu, "");
  const filtered = words.filter((w) =>
    [w.text, w.kana, w.romaji, w.meaning].some((v) =>
      normalize(v).normalize("NFD").replace(/\p{M}/gu, "").includes(q),
    ),
  );
  return (
    <>
      <PageHeading
        title="Dictionary."
        description="Search by Japanese, reading, romaji or English."
      >
        <div className="search-field">
          <label className="sr-only" htmlFor="dictionary-search">
            Search dictionary
          </label>
          <input
            id="dictionary-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Try 手紙, tegami, or letter…"
          />
        </div>
      </PageHeading>
      <div className={beside ? "dictionary-file" : undefined}>
        <div>
          <p className="muted" role="status">
            {filtered.length.toLocaleString("en")}{" "}
            {filtered.length === 1 ? "entry" : "entries"} from the course
            {filtered.length > 100 && " · showing the first 100"}
          </p>
          <div className="dictionary-list">
            {filtered.slice(0, 100).map((w) => (
              <button
                key={w.id}
                aria-pressed={selected?.id === w.id}
                onClick={() => setSelected(w)}
              >
                <Japanese word={w} />
                <span>{w.meaning}</span>
              </button>
            ))}
          </div>
          {!filtered.length && (
            <p>
              No course entries match. Try a shorter word or another writing
              form.
            </p>
          )}
        </div>
        {beside && (
          <aside className="definition-leaf" aria-live="polite">
            {selected ? (
              <EntryCard key={selected.id} word={selected} />
            ) : !filtered.length ? null : (
              <p className="muted">
                Choose an entry to hear it and see how it is used.
              </p>
            )}
          </aside>
        )}
      </div>
      {selected && !beside && (
        <WordDialog word={selected} close={() => setSelected(null)} />
      )}
    </>
  );
}
