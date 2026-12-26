/* Today is the machine with one sheet in it: one line and one button. What the
   button does is decided here, in this order: the page still in the machine,
   a short way back after days away, words that are due, then the next lesson.
   Everything else is one scroll down, on "the rest of today". */
import { gsap } from "gsap";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { backupDue, downloadBackup, lastBackup } from "./backup";
import { courseCatalog, lessons, letters, roleplays, wordMap } from "./content";
import { Reminder, WeekPost, postCopy } from "./DailyPost";
import { db } from "./db";
import { buildPlan } from "./learning";
import type { Finished } from "./lesson/Lesson";
import { begun, openPage, type Page } from "./lesson/page";
import { buildShortReview, dueNow, withOwed, type Step } from "./lesson/steps";
import { useIdleTyping } from "./machine/Machine";
import { still, strike, useDeskState } from "./machine/store";
import { speakReaction } from "./audio";
import { AWAY_DAYS, daysAway, studyDays } from "./post";
import { postalProgress } from "./rewards";
import { bellSound, keySound } from "./sfx";
import type {
  Attempt,
  Completion,
  Lesson,
  Memory,
  Profile,
  Skill,
} from "./types";

const minuteChoices = [10, 20, 30, 45, 60];
let greeted = false;

export function Today({
  rest,
  profile,
  attempts,
  memories,
  completions,
  finished,
  held,
  start,
  carryOn,
  startOver,
  startMixed,
  busy,
  go,
  notice,
}: {
  /** Showing "the rest of today" instead of the one line. */
  rest: boolean;
  profile: Profile;
  attempts: Attempt[];
  memories: Memory[];
  completions: Completion[];
  finished: (Finished & { how: "" | "sealed" | "filed" }) | null;
  held: boolean;
  start: (l: Lesson, skill?: Skill) => void;
  carryOn: (page: Page) => void;
  startOver: (page: Page) => void;
  startMixed: (steps: Step[]) => void;
  /** A later level is still coming in. */
  busy: boolean;
  go: (route: string) => void;
  notice?: ReactNode;
}) {
  const done = new Set(completions.map((c) => c.id));
  const track =
    profile.path === "sound"
      ? lessons.filter((l) => l.kind === "phrase")
      : lessons.filter((l) => l.id.startsWith("hiragana"));
  const next =
    track.find((l) => !done.has(l.id)) ??
    lessons.find((l) => !done.has(l.id)) ??
    track[0];
  const mode: Skill = profile.path === "sound" ? "listening" : "reading";
  // With the words a lesson showed without asking for them.
  const remembered = useMemo(
    () => withOwed(memories, attempts, completions),
    [memories, attempts, completions],
  );
  const due = useMemo(() => dueNow(remembered).length, [remembered]);
  const days = useMemo(
    () => studyDays(attempts, completions),
    [attempts, completions],
  );
  const away = daysAway(days);
  // Two minutes: five different words, due first, else the soonest to fade.
  const quickSteps = useMemo(
    () => buildShortReview(remembered, attempts),
    [remembered, attempts],
  );
  const quick = quickSteps.length ? () => startMixed(quickSteps) : undefined;
  const [page] = useState(() => {
    const p = openPage();
    return p && begun(p) ? p : null;
  });
  const returning = away >= AWAY_DAYS && Boolean(quick);
  const lead = finished
    ? {
        title:
          finished.how === "sealed"
            ? "Your letter is sealed."
            : "Your page is finished.",
        line: (
          <>
            Next: <b>{next.title}</b> · {next.minutes} min
          </>
        ),
        button: "Start the next one",
        act: () => start(next, mode),
      }
    : page
      ? {
          title: "Your page is still in the machine.",
          line: (
            <>
              <b>{page.title}</b> · {page.state.i} of {page.steps.length} done
            </>
          ),
          button: "Carry on",
          act: () => carryOn(page),
        }
      : returning
        ? {
            title: postCopy.backTitle,
            line: postCopy.backLine.replace("{days}", String(away)),
            button: postCopy.backButton,
            act: quick!,
          }
        : due && quick
          ? {
              title: "A short review is due.",
              line: (
                <>
                  <b>
                    {due > quickSteps.length
                      ? `${quickSteps.length} of ${due} to review`
                      : `${due} to review`}
                  </b>
                  {due < quickSteps.length &&
                    `, ${quickSteps.length - due} extra`}{" "}
                  · 2 min
                </>
              ),
              button: "Begin with these",
              act: quick,
            }
          : {
              title: "Your letter is waiting.",
              line: (
                <>
                  <b>{next.title}</b> · {next.minutes} min
                </>
              ),
              button: done.has(next.id) ? "Type it again" : "Begin typing",
              act: () => start(next, mode),
            };
  const greeting = finished
    ? "complete"
    : attempts.length
      ? "return"
      : "welcome";
  // The last letters recalled without help stay on their keys.
  const resting = useMemo(() => {
    const seen: string[] = [];
    for (const a of [...attempts].sort((x, y) => y.at - x.at)) {
      const text = wordMap[a.itemId]?.text ?? "";
      if (a.correct && a.support === "none" && [...text].length === 1)
        if (!seen.includes(text)) seen.push(text);
      if (seen.length === 5) break;
    }
    return seen.reverse();
  }, [attempts]);
  useDeskState({
    pose: rest ? "day" : "arrive",
    keys: null,
    resting,
    held,
    line: rest ? null : greeting,
    drawing: finished ? "stamp" : page ? "bow" : "wave",
    greet: () => void speakReaction(greeting, true).catch(() => undefined),
  });
  const typed = useIdleTyping(!rest && !held);
  useScrollBetween(rest, held, go);
  const h1 = useRef<HTMLHeadingElement>(null);
  const arrive = useRef<HTMLDivElement>(null);
  useTypedHeading(h1, arrive, !rest && !held);

  if (!rest)
    return (
      <main
        id="main-content"
        className="tw-today tw-catch"
        inert={held}
        data-held={held ? "" : undefined}
      >
        <div className="tw-sheet is-arrive">
          <div className="tw-arrive" ref={arrive}>
            {notice}
            <h1 ref={h1} key={lead.title}>
              {lead.title}
            </h1>
            <p>{lead.line}</p>
            <div className="tw-row">
              <button className="tw-go" onClick={lead.act} disabled={busy}>
                {busy ? "Opening…" : lead.button}
              </button>
              <a className="tw-link" href="#rest">
                See the rest of today
              </a>
            </div>
            {finished && (finished.level !== null || finished.watch) && (
              <p className="tw-earned">
                {finished.level !== null && (
                  <>
                    Correspondence level {finished.level}
                    {finished.awards.length > 0 &&
                      `, ${finished.awards.join(" and ")} collected`}
                    . <a href="#postmarks">See your postmarks</a>{" "}
                  </>
                )}
                {finished.watch && (
                  <a
                    href={`#media?unit=${encodeURIComponent(finished.watch.pack)}`}
                    title={finished.watch.prompt}
                  >
                    Meet these words in your own show
                  </a>
                )}
              </p>
            )}
          </div>
          <div className="tw-typed" aria-hidden="true">
            {typed}
          </div>
        </div>
      </main>
    );
  return (
    <RestOfToday
      {...{
        profile,
        attempts,
        completions,
        due,
        done,
        next,
        track,
        mode,
        days,
        quick,
        returning,
        page,
        start,
        startOver,
        carryOn,
        go,
      }}
    />
  );
}

function RestOfToday({
  profile,
  attempts,
  completions,
  due,
  done,
  next,
  track,
  mode,
  days,
  quick,
  returning,
  page,
  start,
  startOver,
  carryOn,
  go,
}: {
  profile: Profile;
  attempts: Attempt[];
  completions: Completion[];
  due: number;
  done: Set<string>;
  next: Lesson;
  track: Lesson[];
  mode: Skill;
  days: Set<string>;
  quick?: () => void;
  returning: boolean;
  page: Page | null;
  start: (l: Lesson, skill?: Skill) => void;
  startOver: (page: Page) => void;
  carryOn: (page: Page) => void;
  go: (route: string) => void;
}) {
  const plan = buildPlan(profile.minutes, attempts, profile.path, due);
  const post = postalProgress(attempts, completions);
  const recognised = new Set(
    attempts
      .filter(
        (a) =>
          a.skill === "reading" &&
          a.correct === true &&
          a.support === "none" &&
          [...(wordMap[a.itemId]?.text ?? "")].length === 1,
      )
      .map((a) => wordMap[a.itemId].text),
  ).size;
  const pack = courseCatalog.find((p) =>
    p.lessons.some((l) => l.id === next.id),
  );
  const errand: Record<string, [title: string, detail: string]> = {
    read: [
      next.title,
      `${next.kind === "kana" ? "Sounds and kana" : (pack?.title ?? "Course")} · ${next.words
        .slice(0, 5)
        .map((id) => wordMap[id]?.text)
        .filter(Boolean)
        .join(" ")}`,
    ],
    listen: [`${next.title}, by ear`, "The same lesson, heard first"],
    letters: [
      letters[0] ? `A letter from ${letters[0].from}` : "A letter for you",
      "Every word can be opened",
    ],
    speak: [
      roleplays[0]?.title ?? "At the bookshop",
      "A conversation, out loud",
    ],
    practice: [`${due} to review`, "Review, before they fade"],
  };
  return (
    <main id="main-content" className="tw-today">
      <div className="tw-sheet is-day">
        <div className="tw-day" tabIndex={-1}>
          <header className="tw-day-head">
            <div>
              <h1>The rest of today</h1>
              <p>
                {new Date().toLocaleDateString("en-US", {
                  weekday: "long",
                  month: "long",
                  day: "numeric",
                })}
                {". "}
                {days.size ? "Welcome back" : "Welcome"}
                {profile.name === "friend" ? "" : `, ${profile.name}`}.
              </p>
            </div>
            <a className="tw-link" href="#today">
              Back to the letter
            </a>
          </header>
          {backupDue(attempts.length) && <BackupReminder />}
          <div className="tw-day-columns">
            <div>
              <section>
                <h2>If you have more time</h2>
                <div
                  className="tw-minutes"
                  role="group"
                  aria-label="Minutes today"
                >
                  {minuteChoices.map((n) => (
                    <button
                      key={n}
                      aria-pressed={profile.minutes === n}
                      onClick={() =>
                        db.profiles.update("local", { minutes: n })
                      }
                    >
                      {n}
                    </button>
                  ))}
                  <span>minutes</span>
                </div>
                <p className="tw-context">{plan.reason}</p>
                <ol className="tw-errands">
                  {page && (
                    <li>
                      <button onClick={() => carryOn(page)}>
                        <span>
                          <b>{page.title}</b>
                          <small>
                            Still in the machine, {page.state.i} of{" "}
                            {page.steps.length} done
                          </small>
                        </span>
                        Carry on
                      </button>
                    </li>
                  )}
                  {plan.items.map((item, i) => (
                    <li key={i}>
                      <button
                        onClick={() =>
                          item.route === "read"
                            ? start(next, mode)
                            : item.route === "listen"
                              ? start(next, "listening")
                              : go(item.route)
                        }
                      >
                        <span>
                          <b>{errand[item.route][0]}</b>
                          <small>{errand[item.route][1]}</small>
                        </span>
                        {(item.route === "read" || item.route === "listen") &&
                        item.minutes < next.minutes
                          ? `${item.minutes} of ${next.minutes} min`
                          : `${item.minutes} min`}
                      </button>
                    </li>
                  ))}
                </ol>
                {page && (
                  <button className="tw-link" onClick={() => startOver(page)}>
                    Start “{page.title}” again from the top
                  </button>
                )}
              </section>
              <section>
                <div className="tw-section-head">
                  <h2>Your first correspondence</h2>
                  <a className="tw-link" href="#library">
                    All lessons
                  </a>
                </div>
                <ol className="tw-path">
                  {track.slice(0, 8).map((l, i) => {
                    const state = done.has(l.id)
                      ? "done"
                      : l.id === next.id
                        ? "next"
                        : "later";
                    return (
                      <li key={l.id} data-state={state}>
                        <button onClick={() => start(l, mode)}>
                          <span className="tw-path-mark" aria-hidden="true">
                            {state === "done" ? "済" : i + 1}
                          </span>
                          <span>
                            <b>{l.title}</b>
                            <small>
                              {state === "done"
                                ? "Delivered"
                                : state === "next"
                                  ? `Up next · ${l.minutes} min`
                                  : `${l.minutes} min`}
                            </small>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </section>
            </div>
            <div>
              <WeekPost
                profile={profile}
                days={days}
                quick={quick}
                returning={returning}
              />
              <section>
                <div className="tw-section-head">
                  <h2>In your letterbox</h2>
                  <a className="tw-link" href="#letters">
                    All letters
                  </a>
                </div>
                <button
                  className="tw-letter"
                  onClick={() => go("letter/letter-1")}
                >
                  <span className="tw-letter-art" aria-hidden="true">
                    <img src="/machine/env-front.webp" alt="" />
                    <img
                      className="is-flap"
                      src="/machine/flap-out.webp"
                      alt=""
                    />
                    <i lang="ja">栞</i>
                  </span>
                  <span>
                    <b lang="ja">はじめまして。</b>
                    <small>
                      From Yui. A new friend, a bookshop, your first words.
                    </small>
                    <em>Open the letter</em>
                  </span>
                </button>
              </section>
              <section>
                <h2>Where you are</h2>
                <dl className="tw-ledger">
                  <div className="is-goal">
                    <dt>Working toward</dt>
                    <dd>{next.canDo}</dd>
                  </div>
                  <div>
                    <dt>Correspondence level</dt>
                    <dd>{post.level}</dd>
                  </div>
                  {profile.streak && post.streak > 0 && (
                    <div>
                      <dt>Days in a row</dt>
                      <dd>{post.streak}</dd>
                    </div>
                  )}
                  <div>
                    <dt>Review due</dt>
                    <dd>
                      <a href="#practice">{due}</a>
                    </dd>
                  </div>
                  <div>
                    <dt>Kana recalled on your own</dt>
                    <dd>{recognised}</dd>
                  </div>
                  <div>
                    <dt>Postmarks</dt>
                    <dd>
                      <a href="#postmarks">
                        {post.stamps.filter((s) => s.at !== undefined).length}{" "}
                        of {post.stamps.length}
                      </a>
                    </dd>
                  </div>
                </dl>
              </section>
              <Reminder profile={profile} />
            </div>
          </div>
          <p className="tw-day-foot">
            Saved on this device. <a href="#settings">Back up your progress</a>
          </p>
        </div>
      </div>
    </main>
  );
}

/** Scrolling feeds the sheet: down to the rest of today, up to the letter. */
function useScrollBetween(
  rest: boolean,
  held: boolean,
  go: (route: string) => void,
) {
  const since = useRef(0);
  useEffect(() => {
    since.current = performance.now();
    if (held) return;
    const day = () => document.querySelector(".tw-day");
    const settled = () => performance.now() - since.current > 500;
    const wheel = (e: WheelEvent) => {
      if (!settled() || e.ctrlKey) return;
      if (!rest && e.deltaY > 12) go("rest");
      else if (rest && e.deltaY < 0 && (day()?.scrollTop ?? 1) <= 0)
        go("today");
    };
    let from = 0;
    const touch = (e: TouchEvent) => {
      from = e.touches[0].clientY;
    };
    const lift = (e: TouchEvent) => {
      const moved = from - e.changedTouches[0].clientY;
      if (!rest && moved > 50) go("rest");
      else if (rest && moved < -70 && (day()?.scrollTop ?? 1) <= 0) go("today");
    };
    window.addEventListener("wheel", wheel, { passive: true });
    window.addEventListener("touchstart", touch, { passive: true });
    window.addEventListener("touchend", lift, { passive: true });
    return () => {
      window.removeEventListener("wheel", wheel);
      window.removeEventListener("touchstart", touch);
      window.removeEventListener("touchend", lift);
    };
  }, [rest, held]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Once per visit the headline is typed, letter by letter, in about half a
 *  second. The button under it works from the first frame. */
function useTypedHeading(
  h1: React.RefObject<HTMLHeadingElement | null>,
  sheet: React.RefObject<HTMLElement | null>,
  on: boolean,
) {
  useLayoutEffect(() => {
    if (!on || !h1.current || !sheet.current || still()) return;
    const el = h1.current;
    if (greeted) {
      const t = gsap.fromTo(
        sheet.current,
        { y: 24, opacity: 0.001 },
        {
          y: 0,
          opacity: 1,
          duration: 0.2,
          delay: 0.2,
          ease: "tw-out",
          clearProps: "all",
        },
      );
      return () => {
        t.progress(1).kill();
      };
    }
    const text = el.textContent ?? "";
    // A copy of the line on top is struck in; the real heading keeps its place
    // underneath, so nothing reflows and screen readers read it once.
    const cover = document.createElement("span");
    cover.setAttribute("aria-hidden", "true");
    cover.className = "tw-typing";
    const letters = [...text].map((c) => {
      const i = document.createElement("i");
      i.textContent = c;
      cover.append(i);
      return i;
    });
    el.classList.add("is-typing");
    el.append(cover);
    let n = 0;
    let frame = 0;
    const begin = performance.now() + 140;
    const finish = () => {
      cancelAnimationFrame(frame);
      cover.remove();
      el.classList.remove("is-typing");
      greeted = true;
    };
    const step = (now: number) => {
      const want = Math.min(letters.length, Math.floor((now - begin) / 19));
      while (n < want) {
        letters[n++].style.opacity = "1";
        if (n % 3 === 1) {
          strike();
          keySound();
        }
      }
      if (n < letters.length) frame = requestAnimationFrame(step);
      else {
        finish();
        bellSound();
      }
    };
    frame = requestAnimationFrame(step);
    return finish;
  }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Until sync exists, progress lives only in this browser: a weekly nudge to keep a copy. */
function BackupReminder() {
  const [saved, setSaved] = useState(false);
  const last = lastBackup();
  if (saved)
    return (
      <p className="tw-backup" role="status">
        Backup saved to your downloads. Keep it somewhere safe, such as cloud
        storage.
      </p>
    );
  return (
    <div className="tw-backup">
      <p>
        <b>Keep a copy of your progress.</b>{" "}
        {last
          ? `Last backup: ${new Date(last).toLocaleDateString()}.`
          : "No backup from this device yet."}{" "}
        Your records live only in this browser until sync is set up.
      </p>
      <button
        className="tw-link"
        onClick={async () => {
          await downloadBackup();
          setSaved(true);
        }}
      >
        Export backup
      </button>
    </div>
  );
}
