import { goesOn, setGoesOn } from "./quiet";
import { SyncPanel } from "./SyncPanel";
import { startSync, getSyncStatus, subscribeSync } from "./sync";
import { authConfigured } from "./auth";
// This module is part of the app shell; the worker remains active between routes.
const stopSyncWorker = authConfigured ? startSync() : undefined;
if (import.meta.hot) import.meta.hot.dispose(() => stopSyncWorker?.());
import { useState, useEffect, useSyncExternalStore } from "react";
import { setPlayful, playfulOn } from "./playful";
import { useDeskState } from "./machine/store";
import { answerSoundsOn, correctSound, setAnswerSounds } from "./sfx";
import {
  ArrowRight,
  Download,
  Upload,
  Sun,
  Moon,
  Check,
} from "@phosphor-icons/react";
import { Button, Mascot, PageHeading, type Pose } from "./components";
import { db, importBackup } from "./db";
import { downloadBackup } from "./backup";
import { brand } from "./brand";
import { evidence, wordStatus } from "./learning";
import { stopAudio, configureVoice, speakReaction } from "./audio";
import { ReactionLine } from "./Violetto";
import { Reminder, postCopy } from "./DailyPost";
import { defaultGoal, goalChoices } from "./post";
import { courseCatalog, lessons, words, stages } from "./content";
import { postalProgress } from "./rewards";
import type {
  Attempt,
  Completion,
  Memory,
  Profile,
  Skill,
  MediaAttempt,
} from "./types";
export function Welcome() {
  const [drawing, setDrawing] = useState<Pose>("welcome");
  useDeskState({
    pose: "page",
    keys: null,
    resting: [],
    drawing,
    line: null,
    held: false,
    greet: () => {
      speakReaction("welcome", true).catch(() => undefined);
    },
  });
  const syncStatus = useSyncExternalStore(
    subscribeSync,
    getSyncStatus,
    getSyncStatus,
  );
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [path, setPath] = useState<Profile["path"]>("together");
  const [minutes, setMinutes] = useState(20);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (step === 1) document.getElementById("name")?.focus();
  }, [step]);
  async function begin() {
    setBusy(true);
    try {
      await db.profiles.put({
        id: "local",
        name: name.trim() || "friend",
        path,
        minutes,
        created: Date.now(),
        theme: "light",
        romaji: true,
        streak: true,
        furigana: true,
      });
      location.hash = "today";
    } catch {
      setError(
        "Your browser could not save local progress. Allow site storage and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="welcome">
      <header className="tw-bar">
        <span className="tw-brand">{brand.name.toLowerCase()}</span>
        <span className="welcome-motto">A quieter way into Japanese.</span>
      </header>
      <main id="main-content">
        <section
          className="tw-sheet is-page"
          onPointerOver={(e) => {
            // She points toward whichever way in you are considering.
            if (step === 0)
              setDrawing(
                (e.target as Element).closest("button") ? "point" : "welcome",
              );
          }}
        >
          {step === 0 ? (
            <div className="tw-task welcome-first">
              <h1>
                Every word, <br />a little closer.
              </h1>
              <div className="welcome-words">
                <p>
                  Read your first kana. Hear the words take shape. With
                  Violetto, work towards the stories and songs you want to
                  understand.
                </p>
                <ReactionLine kind="welcome" />
              </div>
              <div className="welcome-ways">
                {syncStatus.account ? (
                  <>
                    <p>Signed in as {syncStatus.account.email}</p>
                    <Button onClick={() => setStep(1)}>
                      Continue to study
                      <ArrowRight />
                    </Button>
                    <small>
                      Choose your learning path next. Your current sync choice
                      is kept. You can change it later in Settings.
                    </small>
                    <details>
                      <summary>Cloud sync options</summary>
                      <SyncPanel entry />
                    </details>
                  </>
                ) : (
                  <>
                    <SyncPanel entry />
                    <div className="welcome-divider">
                      <span>or</span>
                    </div>
                    <Button secondary onClick={() => setStep(1)}>
                      Start without an account
                      <ArrowRight />
                    </Button>
                    <small>
                      Guest progress stays in this browser. With cloud sync, you
                      choose whether to add this device’s history to your
                      account.
                    </small>
                  </>
                )}
              </div>
            </div>
          ) : (
            <form
              className="tw-task welcome-start"
              onSubmit={(e) => {
                e.preventDefault();
                begin();
              }}
            >
              <h1>Make yourself at home.</h1>
              <div>
                <label htmlFor="name">What should Violetto call you?</label>
                <input
                  id="name"
                  value={name}
                  maxLength={40}
                  autoComplete="given-name"
                  onChange={(e) => setName(e.target.value)}
                  onFocus={() => setDrawing("write")}
                  // A name to address you by: she bows.
                  onBlur={() => setDrawing(name.trim() ? "bow" : "welcome")}
                  placeholder="Your name (optional)"
                />
                <label htmlFor="minutes">A little time each day</label>
                <select
                  id="minutes"
                  value={minutes}
                  onChange={(e) => setMinutes(Number(e.target.value))}
                >
                  {[10, 20, 30, 45, 60].map((n) => (
                    <option key={n} value={n}>
                      {n} minutes
                    </option>
                  ))}
                </select>
              </div>
              <fieldset>
                <legend>How would you like to begin?</legend>
                {(
                  [
                    [
                      "kana",
                      "Kana first",
                      "Start with shapes. Let them become sounds.",
                    ],
                    [
                      "sound",
                      "Sound first",
                      "Hear useful phrases, with kana alongside.",
                    ],
                    [
                      "together",
                      "Side by side",
                      "A little reading. A little listening.",
                    ],
                  ] as const
                ).map(([value, title, desc]) => (
                  <label
                    key={value}
                    className={`path-choice ${path === value ? "selected" : ""}`}
                  >
                    <input
                      type="radio"
                      name="path"
                      checked={path === value}
                      onChange={() => setPath(value)}
                    />
                    <span>
                      <strong>{title}</strong>
                      <small>{desc}</small>
                    </span>
                    {path === value && <Check />}
                  </label>
                ))}
              </fieldset>
              <div className="welcome-open">
                <Button type="submit" disabled={busy}>
                  Open my first letter
                  <ArrowRight />
                </Button>
                <small>
                  You can change your path and study time whenever you like.
                </small>
                {error && <p role="alert">{error}</p>}
              </div>
            </form>
          )}
        </section>
      </main>
    </div>
  );
}
export function Settings({ profile: storedProfile }: { profile: Profile }) {
  const [answerSounds, setAnswerSoundsState] = useState(answerSoundsOn);
  const [playful, setPlayfulState] = useState(playfulOn);
  const [onward, setOnward] = useState(goesOn);
  const [profile, setProfile] = useState(storedProfile);
  useEffect(() => setProfile(storedProfile), [storedProfile]);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  async function update(p: Partial<Profile>) {
    setStatus("");
    setProfile((previous) => ({ ...previous, ...p }));
    configureVoice({ ...profile, ...p });
    try {
      await db.profiles.update("local", p);
      setStatus("Settings saved.");
    } catch {
      setProfile(storedProfile);
      configureVoice(storedProfile);
      setStatus("Could not save settings. Please try again.");
    }
  }
  const jump = (id: string) => {
    const section = document.getElementById(id);
    section?.scrollIntoView({
      block: "start",
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
    section?.focus({ preventScroll: true });
  };
  return (
    <div className="settings-layout">
      <nav className="directory pg-cloth" aria-label="Settings sections">
        <h1>Settings.</h1>
        {settingsSections.map(([id, label]) => (
          <button key={id} onClick={() => jump(id)}>
            {label}
          </button>
        ))}
        <select
          aria-label="Jump to a section"
          value=""
          onChange={(e) => jump(e.target.value)}
        >
          <option value="" disabled>
            Jump to…
          </option>
          {settingsSections.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </nav>
      <div className="form pg-sheet">
        <section id="set-study" tabIndex={-1}>
          <h2>Your study</h2>
          <label htmlFor="profile-name">Your name</label>
          <input
            id="profile-name"
            defaultValue={profile.name}
            maxLength={40}
            onBlur={(e) => update({ name: e.target.value.trim() || "friend" })}
          />
          <label htmlFor="profile-path">Learning path</label>
          <select
            id="profile-path"
            value={profile.path}
            onChange={(e) =>
              update({ path: e.target.value as Profile["path"] })
            }
          >
            <option value="kana">Kana first</option>
            <option value="sound">Sound first</option>
            <option value="together">Side by side</option>
          </select>
          <label htmlFor="profile-minutes">Daily study time</label>
          <select
            id="profile-minutes"
            value={profile.minutes}
            onChange={(e) => update({ minutes: Number(e.target.value) })}
          >
            {[10, 20, 30, 45, 60].map((n) => (
              <option key={n} value={n}>
                {n} minutes
              </option>
            ))}
          </select>
          <label className="setting-check">
            <input
              type="checkbox"
              checked={profile.romaji}
              onChange={(e) => update({ romaji: e.target.checked })}
            />
            <span>
              Romaji during the first two weeks
              <small>After 14 days, kana and furigana take its place.</small>
            </span>
          </label>
          <label className="setting-check">
            <input
              type="checkbox"
              checked={profile.streak}
              onChange={(e) => update({ streak: e.target.checked })}
            />
            <span>
              Show days in a row
              <small>
                A gentle marker, never a penalty for taking a break.
              </small>
            </span>
          </label>
        </section>
        <section id="set-post" tabIndex={-1}>
          <h2>{postCopy.settingsTitle}</h2>
          <label htmlFor="profile-week-goal">{postCopy.settingsGoal}</label>
          <select
            id="profile-week-goal"
            value={profile.weekGoal ?? defaultGoal}
            onChange={(e) => update({ weekGoal: Number(e.target.value) })}
          >
            {goalChoices.map((n) => (
              <option key={n} value={n}>
                {n} days a week
              </option>
            ))}
          </select>
          <p className="setting-help">{postCopy.settingsGoalHelp}</p>
          <fieldset className="setting-group">
            <legend>{postCopy.remindPrompt}</legend>
            <Reminder profile={profile} settings save={update} />
          </fieldset>
        </section>
        <section id="set-backup" tabIndex={-1}>
          <h2>Keep your progress safe</h2>
          <p>
            Progress is saved in this browser’s local storage database. Export a
            backup before switching devices or clearing site data.
          </p>
          <div className="actions">
            <Button
              secondary
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await downloadBackup();
                  setStatus("Backup exported.");
                } catch {
                  setStatus("Could not export a backup. Please try again.");
                } finally {
                  setBusy(false);
                }
              }}
            >
              <Download />
              Export backup
            </Button>
            <label className="button secondary file-button">
              <Upload />
              Import backup
              <input
                type="file"
                accept="application/json,.json"
                disabled={busy}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setBusy(true);
                  try {
                    await importBackup(JSON.parse(await file.text()));
                    setStatus(
                      "Backup merged. Existing attempts were preserved.",
                    );
                  } catch (err) {
                    setStatus((err as Error).message);
                  } finally {
                    setBusy(false);
                    e.target.value = "";
                  }
                }}
              />
            </label>
          </div>
          <p className="muted">
            Imports merge by record ID and rebuild review schedules. Existing
            settings stay in place.
          </p>
        </section>
      </div>
      <div className="controls">
        <div className="switches-board pg-cloth">
          <section id="set-theme" tabIndex={-1}>
            <h2>Theme</h2>
            <div className="theme-options">
              <button
                aria-pressed={profile.theme === "light"}
                onClick={() => update({ theme: "light" })}
              >
                <Sun />
                <span>Morning letter</span>
              </button>
              <button
                aria-pressed={profile.theme === "dark"}
                onClick={() => update({ theme: "dark" })}
              >
                <Moon />
                <span>Night post</span>
              </button>
            </div>
            <div className="voice-preferences">
              <label className="setting-check">
                <input
                  type="checkbox"
                  checked={playful}
                  onChange={(e) => {
                    setPlayful(e.target.checked);
                    setPlayfulState(e.target.checked);
                  }}
                />
                <span>
                  Playful touches
                  <small>
                    A paper crane, postmarks where you click and typewriter keys
                    that answer. Off when your device reduces motion.
                  </small>
                </span>
              </label>
            </div>
          </section>
          <section id="set-voice" tabIndex={-1}>
            <h2>Violetto’s voice</h2>
            <fieldset className="voice-preferences">
              <legend className="sr-only">Violetto’s voice</legend>
              <label className="setting-check">
                <input
                  type="checkbox"
                  checked={onward}
                  onChange={(e) => {
                    setGoesOn(e.target.checked);
                    setOnward(e.target.checked);
                  }}
                />
                <span>
                  Go on after a right answer
                  <small>
                    The next question comes once the sound has finished. Touch
                    the page to stay.
                  </small>
                </span>
              </label>
              <label className="setting-check">
                <input
                  type="checkbox"
                  checked={answerSounds}
                  onChange={(e) => {
                    setAnswerSounds(e.target.checked);
                    setAnswerSoundsState(e.target.checked);
                    if (e.target.checked) correctSound();
                  }}
                />
                <span>
                  Answer sounds
                  <small>
                    A soft tick when you choose, a chime when you are right.
                  </small>
                </span>
              </label>
              <label className="setting-check">
                <input
                  type="checkbox"
                  checked={profile.spokenReactions !== false}
                  onChange={(e) => {
                    stopAudio();
                    update({ spokenReactions: e.target.checked });
                  }}
                />
                <span>
                  Speak praise and encouragement
                  <small>
                    A short spoken line after answers and completed lessons.
                  </small>
                </span>
              </label>
              <label className="setting-check">
                <input
                  type="checkbox"
                  checked={profile.wordAudio !== false}
                  onChange={(e) => {
                    stopAudio();
                    update({ wordAudio: e.target.checked });
                  }}
                />
                <span>
                  Read tapped words aloud
                  <small>
                    Word details and letter glosses speak when you open them.
                  </small>
                </span>
              </label>
              <a className="text-button" href="#voice">
                Compare Violetto’s voice auditions <ArrowRight />
              </a>
            </fieldset>
          </section>
        </div>
        <div className="pg-sheet">
          <OfflineAudio />
          <section id="set-account" tabIndex={-1}>
            <h2>Account & cloud sync</h2>
            <SyncPanel />
          </section>
          <a className="text-button" href="#companion">
            Spend a moment with Violetto
          </a>
        </div>
      </div>
      <p role="status" className="settings-status">
        {status}
      </p>
    </div>
  );
}
const settingsSections = [
  ["set-study", "Your study"],
  ["set-post", "The daily post"],
  ["set-theme", "Theme"],
  ["set-voice", "Violetto’s voice"],
  ["set-audio", "Offline audio"],
  ["set-backup", "Backups"],
  ["set-account", "Account & cloud sync"],
] as const;
const kanaStates = ["not met", "met", "recognised", "secure"];
export function Progress({
  attempts,
  memories,
  completions,
  media,
}: {
  attempts: Attempt[];
  memories: Memory[];
  completions: Completion[];
  media: MediaAttempt[];
}) {
  const skills: Skill[] = [
    "reading",
    "reading-aloud",
    "listening",
    "recall",
    "typing",
    "politeness",
  ];
  const completed = completions.filter((c) =>
    lessons.some((l) => l.id === c.id),
  );
  const post = postalProgress(attempts, completions);
  return (
    <>
      <div className="book pg-cloth">
        <div className="ledger pg-sheet">
          <h1>Progress.</h1>
          <p>
            <strong>
              {completed.length === 0
                ? "No lessons finished yet."
                : `${completed.length} ${completed.length === 1 ? "lesson" : "lessons"} finished.`}
            </strong>{" "}
            {completed.length
              ? `Most recent goal: ${completed[completed.length - 1].canDo}`
              : "Begin one from Today. The first takes about twelve minutes."}
          </p>
          <small>A finished lesson shows practice, not mastery.</small>
          <h2>Evidence by skill</h2>
          <table className="skill-ledger">
            <thead>
              <tr>
                <th scope="col">Skill</th>
                <th scope="col">Correct unaided</th>
                <th scope="col">Met or helped</th>
              </tr>
            </thead>
            <tbody>
              {skills.map((s) => {
                const e = evidence(attempts, s);
                return (
                  <tr key={s}>
                    <th scope="row">
                      {s === "reading-aloud"
                        ? "Reading recall"
                        : s[0].toUpperCase() + s.slice(1)}
                    </th>
                    <td>
                      {e.count
                        ? `${e.correct} / ${e.count}`
                        : "No unaided evidence yet"}
                      {e.count > 0 && (
                        <span className="measure" aria-hidden="true">
                          <span
                            style={{ width: `${(e.correct / e.count) * 100}%` }}
                          />
                        </span>
                      )}
                    </td>
                    <td>{e.supported}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <small>
            This counts answers. It can’t hear your pronunciation or measure
            fluency.
          </small>
          <h2>Kana</h2>
          {kanaStates.map((s) => (
            <div className="ledger-row" key={s}>
              <span>{s[0].toUpperCase() + s.slice(1)}</span>
              <strong>
                {
                  words.filter(
                    (w) =>
                      (w.id.startsWith("h-") || w.id.startsWith("k-")) &&
                      wordStatus(w.id, memories, attempts) === s,
                  ).length
                }
              </strong>
            </div>
          ))}
          <small>
            Secure: right 3 times on your own, and still remembered after a
            week.
          </small>
          <h2>Media</h2>
          <div className="ledger-row">
            <span>Media encounters</span>
            <strong>{media.length}</strong>
          </div>
          <div className="ledger-row">
            <span>With transcript</span>
            <strong>{media.filter((m) => m.transcript).length}</strong>
          </div>
          <div className="ledger-row">
            <span>Without transcript</span>
            <strong>{media.filter((m) => !m.transcript).length}</strong>
          </div>
          <small>Only what you logged yourself.</small>
        </div>
        <div className="binding" aria-hidden="true">
          {Array.from({ length: 6 }, (_, i) => (
            <i key={i} />
          ))}
        </div>
        <div className="album pg-sheet">
          <h2>Postmarks</h2>
          <ul className="impressions">
            {post.stamps.map((s) => (
              <li
                key={s.id}
                className={s.at !== undefined ? "collected" : undefined}
              >
                <span lang="ja" aria-hidden="true">
                  {s.symbol}
                </span>
                <span className="sr-only">
                  {s.title},{" "}
                  {s.at !== undefined ? "collected" : "still to collect"}
                </span>
              </li>
            ))}
          </ul>
          <div className="postal">
            <div>
              <h3>{post.title}</h3>
              <p>Correspondence level {post.level}.</p>
            </div>
            <Mascot pose="review" size={120} />
          </div>
          <a className="text-button" href="#postmarks">
            Open your postmark album
          </a>
          <h2>The route ahead</h2>
          <p>Lessons are ready from kana to N1.</p>
          <ol className="journey-list">
            {stages.map(([title, detail, level], i) => (
              <li className="numbered" key={title}>
                <span className="serial">{i + 1}</span>
                <span>
                  <strong>{title}</strong>
                  <span>{detail}</span>
                  <small>
                    {stageLessons(level)
                      ? `${level} · ${stageLessons(level)} lessons ready`
                      : level}
                  </small>
                </span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </>
  );
}

/** Lessons written for a stage; a stage between two levels has none of its own. */
const stageLessons = (level: string) => {
  const id =
    level === "Foundation"
      ? "foundation"
      : /^(N[1-5]) alignment$/.exec(level)?.[1].toLowerCase();
  return courseCatalog
    .filter((p) => (/^(n[1-5]|keigo)-/.exec(p.id)?.[1] ?? "foundation") === id)
    .reduce((n, p) => n + p.lessons.length, 0);
};

/** Opt-in download of every lesson clip, so study works with no connection. */
function OfflineAudio() {
  const [progress, setProgress] = useState<[number, number] | null>(null);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");
  // The downloader carries every clip manifest, so it loads with this section.
  const [offline, setOffline] = useState<typeof import("./offline") | null>(
    null,
  );
  useEffect(() => {
    let live = true;
    void import("./offline").then((m) => live && setOffline(m));
    return () => {
      live = false;
    };
  }, []);
  const clips = offline?.lessonAudioUrls().length;
  return (
    <section
      id="set-audio"
      tabIndex={-1}
      className="offline-audio"
      aria-labelledby="offline-audio"
    >
      <h2 id="offline-audio">Offline audio</h2>
      <p>
        Lessons are saved as you open them, and clips as you hear them. To study
        anywhere, save all course text and{" "}
        {clips === undefined ? "every" : clips.toLocaleString("en")} audio clips
        now. A large course may take several minutes to download.
      </p>
      <Button
        secondary
        disabled={saving || !offline}
        onClick={async () => {
          if (!offline) return;
          setSaving(true);
          setProgress(null);
          setStatus("");
          try {
            await offline.saveAudioOffline((done, total) =>
              setProgress([done, total]),
            );
            setStatus("All lesson audio is saved for offline use.");
          } catch (e) {
            setStatus(
              (e as Error).message || "Could not save audio. Try again online.",
            );
          } finally {
            setSaving(false);
          }
        }}
      >
        {saving
          ? progress
            ? `Saving ${progress[0]} of ${progress[1]}…`
            : "Preparing download…"
          : "Save audio for offline"}
      </Button>
      {status && <p role="status">{status}</p>}
    </section>
  );
}
