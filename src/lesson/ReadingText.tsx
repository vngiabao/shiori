import { Furigana } from "../components";
import { plain } from "../text";
import type { Reading } from "../types";

export function ReadingText({
  reading,
  supported,
  onSupport,
}: {
  reading: Reading;
  supported: boolean;
  /** Absent once the question is answered: the help is no longer help. */
  onSupport?: () => void;
}) {
  return (
    <section
      className={`letter-reading${reading.genre === "letter" ? " is-letter" : ""}`}
      aria-label={reading.title}
    >
      {reading.genre !== "letter" && (
        <p className="muted">{reading.genre} · Reading practice</p>
      )}
      <h2>{reading.title}</h2>
      {reading.paragraphs.map((p, i) => (
        <p lang="ja" key={i}>
          {supported ? <Furigana text={p} /> : plain(p)}
        </p>
      ))}
      {reading.panels?.map((panel, i) => (
        <section className="notice-note" key={i}>
          <p>{panel.description}</p>
          {panel.lines.map((l, j) => (
            <p key={j} lang="ja">
              <strong>{l.sfx ? "Sound effect" : l.speaker}: </strong>
              {supported ? <Furigana text={l.line} /> : plain(l.line)}
            </p>
          ))}
        </section>
      ))}
      {reading.source && (
        <p className="muted">
          {reading.source.author} ·{" "}
          <a href={reading.source.url} target="_blank" rel="noreferrer">
            {reading.source.title}
          </a>{" "}
          · {reading.source.licence}
        </p>
      )}
      {reading.table && (
        <div
          className="reading-table-scroll"
          role="region"
          aria-label={`${reading.title} table`}
          tabIndex={0}
        >
          <table>
            <thead>
              <tr>
                {reading.table.head.map((h, i) => (
                  <th key={i} scope="col">
                    {supported ? <Furigana text={h} /> : plain(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {reading.table.rows.map((row, i) => (
                <tr key={i}>
                  {row.map((v, j) => (
                    <td key={j}>
                      {supported ? <Furigana text={v} /> : plain(v)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!supported && onSupport && (
        <button className="text-button" onClick={onSupport}>
          {reading.glosses.length
            ? "Show furigana and glossary · supported attempt"
            : "Show furigana · supported attempt"}
        </button>
      )}
      {supported && reading.glosses.length > 0 && (
        <details className="reading-words">
          <summary>Word list, {reading.glosses.length} words</summary>
          <dl>
            {reading.glosses.map((g) => (
              <div key={g.text}>
                <dt lang="ja">
                  {g.text}（{g.kana}）
                </dt>
                <dd>{g.meaning}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </section>
  );
}
