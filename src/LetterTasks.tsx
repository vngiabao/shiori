import { useRef, useState } from "react";
import { Check, X } from "@phosphor-icons/react";
import { exercises } from "./content";
import { Furigana, useNextChoice } from "./components";
import { recordAttempt } from "./db";
import { plain } from "./text";
import type { Exercise } from "./types";

/** Comprehension tasks under a letter: the reading has to be understood, not matched. */
export function LetterTasks({
  letterId,
  supported,
  furigana,
}: {
  letterId: string;
  supported: boolean;
  furigana: boolean;
}) {
  const tasks = exercises.filter((x) => x.letter === letterId);
  if (!tasks.length) return null;
  return (
    <section className="letter-tasks" aria-labelledby="letter-tasks">
      <h2 id="letter-tasks">Check what you read</h2>
      <p>
        Answer from the letter. The particles carry the meaning: は, も, と, の.
      </p>
      {tasks.map((t) => (
        <LetterTask
          key={t.id}
          task={t}
          supported={supported}
          furigana={furigana}
        />
      ))}
    </section>
  );
}

function LetterTask({
  task,
  supported,
  furigana,
}: {
  task: Exercise;
  supported: boolean;
  furigana: boolean;
}) {
  const [picked, setPicked] = useState<number | boolean | null>(null);
  /** Wrong picks stay struck through; the first one still allows a second try. */
  const [out, setOut] = useState<(number | boolean)[]>([]);
  /** The first answer is the evidence, with the help it had then. */
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");
  const saving = useRef(false);
  const choices = useNextChoice(out.length, picked !== null);
  const jp = (text: string) =>
    furigana ? <Furigana text={text} /> : <span lang="ja">{plain(text)}</span>;
  const options: (number | boolean)[] =
    task.type === "truefalse" ? [true, false] : task.options!.map((_, i) => i);
  const label = (o: number | boolean) =>
    typeof o === "boolean" ? (o ? "True" : "False") : task.options![o];
  async function answer(o: number | boolean) {
    // Two quick presses must not both count as the first answer.
    if (saving.current) return;
    saving.current = true;
    setError("");
    const correct = o === task.answer;
    const first = !out.length;
    try {
      if (first) {
        await recordAttempt({
          itemId: task.words[0],
          skill: task.type === "cloze" ? "recall" : task.skill,
          correct,
          support: supported ? "furigana" : "none",
          source:
            task.type === "cloze"
              ? "letter-grammar"
              : (task.letter ?? "letter"),
        });
        setSaved(
          `Saved as ${supported ? "supported" : "unaided"} ${task.type === "cloze" ? "grammar recall" : "reading"}.`,
        );
      }
      if (!correct) setOut((n) => [...n, o]);
      if (correct || !first || options.length < 3) setPicked(o);
    } catch {
      setError("Could not save your answer. Please try again.");
    } finally {
      saving.current = false;
    }
  }
  const right = picked === task.answer;
  return (
    <div className="letter-task">
      {task.type === "cloze" && <p className="muted">Grammar practice</p>}
      <h3>{task.type === "cloze" ? task.context : task.prompt}</h3>
      {task.type === "cloze" && (
        <p className="cloze-line" lang="ja">
          {task.line!.split("＿＿").map((part, i) => (
            <span key={i}>
              {i > 0 && (
                <span
                  className={`cloze-gap ${picked !== null ? "filled" : ""}`}
                >
                  {picked !== null
                    ? jp(task.options![task.answer as number])
                    : "　"}
                </span>
              )}
              {jp(part)}
            </span>
          ))}
        </p>
      )}
      <div
        ref={choices}
        className={`answer-options ${task.type === "truefalse" ? "tf-options" : ""}`}
      >
        {options.map((o, i) => (
          <button
            key={String(o)}
            className={`answer-option ${picked === o ? "selected" : ""} ${picked !== null && o === task.answer ? "correct" : ""} ${out.includes(o) ? "missed" : ""}`}
            disabled={picked !== null || out.includes(o)}
            aria-pressed={picked === o}
            onClick={() => answer(o)}
          >
            {task.type !== "truefalse" && <span>{i + 1}</span>}
            {task.type === "cloze" ? jp(label(o) as string) : label(o)}
            {picked !== null && o === task.answer && <Check />}
            {out.includes(o) && <X aria-label="not this one" />}
          </button>
        ))}
      </div>
      {picked !== null && (
        <p
          className={`letter-task-result ${right ? "" : "wrong"}`}
          role="status"
        >
          <strong>
            {!right ? "Not quite." : out.length ? "Right this time." : "Right."}
          </strong>{" "}
          {task.explain} {out.length ? "Your first answer is saved." : saved}
        </p>
      )}
      {picked === null && out.length > 0 && (
        <p className="letter-task-result wrong" role="status">
          <strong>Not yet.</strong> Find the line in the letter, then try once
          more.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
