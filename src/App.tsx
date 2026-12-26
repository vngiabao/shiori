import {
  Component,
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useState,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  Sun,
  BookOpen,
  Books,
  Headphones,
  ChatsCircle,
  ArrowClockwise,
  PlayCircle,
  ChartBar,
  MagnifyingGlass,
  Gear,
  ArrowRight,
  X,
  Compass,
  EnvelopeSimple,
  PenNib,
  Stamp,
  Waveform,
  GraduationCap,
} from "@phosphor-icons/react";
import { db } from "./db";
import { AppUpdateNotice } from "./AppUpdateNotice";
import { Brand, Button, Mascot, PageHeading, poseNames } from "./components";
import { Welcome, Settings, Progress } from "./Account";
import {
  Dictionary,
  Listen,
  Practice,
  Read,
  Reader,
  Speak,
  LetterShelf,
} from "./Study";
import { Library, Fieldwork } from "./Library";
import { jlptLevels, type JlptLevel } from "./jlpt-model";
// The exam room and Watch carry their own data and styles; they load on demand.
const JlptRoom = lazy(() =>
  import("./Jlpt").then((m) => ({ default: m.JlptRoom })),
);
const Watch = lazy(() => import("./Watch").then((m) => ({ default: m.Watch })));
/** A page that never arrived (a dropped connection) leaves the bar and every
 *  other page working. */
class PageBoundary extends Component<
  { children: ReactNode },
  { lost: boolean }
> {
  state = { lost: false };
  static getDerivedStateFromError() {
    return { lost: true };
  }
  render() {
    return this.state.lost ? (
      <div className="opening pg-sheet" role="alert">
        <h1>This page couldn’t open.</h1>
        <p>
          Check your connection, then reload. Your lessons and progress are
          kept.
        </p>
        <Button onClick={() => location.reload()}>Reload Shiori</Button>
      </div>
    ) : (
      this.props.children
    );
  }
}
const routeFallback = <Opening>Opening…</Opening>;
function Opening({ children }: { children: string }) {
  return (
    <div className="opening pg-sheet">
      <Mascot pose="read" size={150} />
      <p role="status">{children}</p>
    </div>
  );
}
import { useViewFocus } from "./focus";
import { FinishedPage } from "./lesson/FinishedPage";
import { Lesson as LessonSheet, type Finished } from "./lesson/Lesson";
import {
  dropPage,
  findPage,
  newPage,
  pageKey,
  pageLevel,
  pageSteps,
  type Page,
} from "./lesson/page";
import {
  buildReviewSteps,
  buildShortReview,
  buildSteps,
  buildWordSteps,
  withOwed,
  reviewLesson,
  type Step,
} from "./lesson/steps";
import { Machine } from "./machine/Machine";
import { Today } from "./Today";
import { Postmarks, VoiceStudio, ReactionLine } from "./Violetto";
import { dayKey } from "./rewards";
import { studyDays, updateBadge } from "./post";
import {
  lessons,
  letters,
  courseCatalog,
  courseLevels,
  levelOf,
  loadThroughLevel,
  loadAllCourse,
  subscribeContent,
  contentRevision,
} from "./content";
import { replay, stopAudio, configureVoice, speakReaction } from "./audio";
import type { Lesson, Skill } from "./types";
const nav = [
  ["today", "Today", Sun],
  ["library", "Course", Books],
  ["read", "Read", BookOpen],
  ["listen", "Listen", Headphones],
  ["speak", "Speak", ChatsCircle],
  ["jlpt", "JLPT", GraduationCap],
  ["practice", "Practice", ArrowClockwise],
  ["media", "Media", PlayCircle],
  ["progress", "Progress", ChartBar],
] as const;
const mobileTabs = ["today", "library", "read", "listen", "speak"];
const current = (route: string, id: string) =>
  route.split(/[/?]/)[0] === id ||
  (id === "today" && route === "rest") ||
  (id === "read" && route.startsWith("letter"))
    ? ("page" as const)
    : undefined;
const extraNav = [
  ["letters", "Letters", EnvelopeSimple],
  ["fieldwork", "Beyond the course", Compass],
  ["dictionary", "Dictionary", MagnifyingGlass],
  ["settings", "Settings", Gear],
  ["companion", "Violetto", PenNib],
  ["postmarks", "Postmark collection", Stamp],
  ["voice", "Violetto's voice", Waveform],
] as const;
export default function App() {
  useSyncExternalStore(subscribeContent, contentRevision, contentRevision);
  const opening = useRef(0);
  const [readyKey, setReadyKey] = useState("");
  const [contentError, setContentError] = useState("");
  const [contentBusy, setContentBusy] = useState(false);
  const state = useLiveQuery(async () => ({
    profile: await db.profiles.get("local"),
    attempts: await db.attempts.toArray(),
    memories: await db.memories.toArray(),
    completions: await db.completions.toArray(),
    media: await db.media.toArray(),
  }));
  const [route, setRoute] = useState(location.hash.slice(1) || "today");
  // The sheet being typed on, and the page that last came out of the machine.
  const [sheet, setSheet] = useState<{ page: Page; steps: Step[] } | null>(
    null,
  );
  const [finished, setFinished] = useState<
    (Finished & { how: "" | "sealed" | "filed" }) | null
  >(null);
  const [more, setMore] = useState(false);
  const moreTrigger = useRef<HTMLButtonElement | null>(null);
  function toggleMore(event: React.MouseEvent<HTMLButtonElement>) {
    moreTrigger.current = event.currentTarget;
    setMore((open) => !open);
  }
  useEffect(() => {
    if (!more) return;
    const menu = document.getElementById("study-navigation");
    // On a wide window the first links are left to the bar.
    [...(menu?.querySelectorAll("a") ?? [])]
      .find((a) => a.getClientRects().length)
      ?.focus();
    const outside = (event: PointerEvent) => {
      if (
        !menu?.contains(event.target as Node) &&
        !moreTrigger.current?.contains(event.target as Node)
      )
        setMore(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [more]);
  const [examFocus, setExamFocus] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const [audioError, setAudioError] = useState("");
  const studiedToday = useMemo(
    () =>
      state
        ? studyDays(state.attempts, state.completions).has(dayKey(Date.now()))
        : true,
    [state],
  );
  const wantsBadge = Boolean(state?.profile?.postTime);
  useEffect(() => {
    // Only for learners who asked for a reminder, and only while away.
    const waiting = wantsBadge && !studiedToday;
    const sync = () =>
      updateBadge(waiting && document.visibilityState === "hidden");
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, [wantsBadge, studiedToday]);
  const savedIds = state
    ? [
        ...state.memories.map((m) => m.itemId),
        ...state.completions.map((c) => c.id),
        ...state.attempts.map((a) => a.itemId),
      ]
    : [];
  // -1 means nothing beyond the foundation is needed yet, so a new learner's
  // Today opens without downloading the N5 course first.
  const latestLevel = savedIds.reduce(
    (rank, id) => Math.max(rank, courseLevels.indexOf(levelOf(id))),
    -1,
  );
  const nextLesson = courseCatalog
    .flatMap((p) => p.lessons)
    .find((l) => !state?.completions.some((c) => c.id === l.id));
  const requiredLevel = Math.max(
    latestLevel,
    courseLevels.indexOf(levelOf(nextLesson?.id ?? "")),
  );
  const fullShelf =
    // Read opens on the kana charts; its Letters, Texts and Kanji shelves load the rest themselves.
    ["listen", "letters", "dictionary", "speak", "progress"].includes(route) ||
    route.startsWith("letter/") ||
    route.startsWith("media");
  // Keyed by what must be loaded, not by route: switching pages never blanks the
  // screen when the content it needs is already here.
  // After a failed download, moving to another page clears the notice and tries again.
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (contentError) {
      setContentError("");
      setRetry((n) => n + 1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route]);
  const requiredKey = `${Boolean(state?.profile)}:${fullShelf ? "all" : requiredLevel}:${retry}`;
  useEffect(() => {
    if (!state?.profile) return;
    let cancelled = false;
    setContentError("");
    (fullShelf
      ? loadAllCourse()
      : loadThroughLevel(courseLevels[requiredLevel])
    )
      .then(() => {
        if (!cancelled) setReadyKey(requiredKey);
      })
      .catch(() => {
        if (!cancelled)
          setContentError(
            "These lessons couldn’t load. Connect to the internet and reload Shiori. Saved lessons and progress are kept.",
          );
      });
    return () => {
      cancelled = true;
    };
  }, [requiredKey]);
  useEffect(() => {
    const hash = () => {
      opening.current++;
      setContentBusy(false);
      setRoute(location.hash.slice(1) || "today");
      setMore(false);
      setSheet(null);
      if (location.hash !== "#today") setFinished(null);
      stopAudio();
      window.scrollTo(0, 0);
    };
    const net = () => setOnline(navigator.onLine);
    const keys = (e: KeyboardEvent) => {
      if (e.key === "Escape" && document.getElementById("study-navigation")) {
        setMore(false);
        moreTrigger.current?.focus();
        return;
      }
      const tag = (e.target as HTMLElement).tagName;
      if (
        e.code === "Space" &&
        !["INPUT", "TEXTAREA", "SELECT", "BUTTON", "A"].includes(tag)
      ) {
        e.preventDefault();
        replay().catch((err) => setAudioError(err.message));
      }
    };
    window.addEventListener("hashchange", hash);
    window.addEventListener("online", net);
    window.addEventListener("offline", net);
    window.addEventListener("keydown", keys);
    return () => {
      window.removeEventListener("hashchange", hash);
      window.removeEventListener("online", net);
      window.removeEventListener("offline", net);
      window.removeEventListener("keydown", keys);
    };
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = state?.profile?.theme ?? "light";
  }, [state?.profile?.theme]);
  useEffect(() => {
    if (state?.profile) configureVoice(state.profile);
  }, [state?.profile]);
  useViewFocus(
    !state
      ? null
      : !state.profile
        ? "welcome"
        : sheet
          ? "lesson"
          : `${route.replace(/^read\/.*/, "read")}${finished ? ` ${finished.how || "written"}` : ""}`,
  );
  function go(r: string) {
    opening.current++;
    setContentBusy(false);
    location.hash = r;
    setRoute(r);
    setMore(false);
    setSheet(null);
    setFinished(null);
    stopAudio();
    window.scrollTo(0, 0);
  }
  /** Put a page in the machine. A page left part-way comes back as it was. */
  function type(page: Page, steps: Step[] | null) {
    if (!steps?.length) return;
    setFinished(null);
    setSheet({ page, steps });
    window.scrollTo(0, 0);
  }
  function startMixed(steps: Step[]) {
    type(newPage(reviewLesson, "reading", steps), steps);
  }
  /** Bring in everything up to a level. False when it could not be loaded, or
   *  when something else was opened while it was loading. */
  async function bringIn(level: string) {
    const token = ++opening.current;
    setContentBusy(true);
    setContentError("");
    try {
      await loadThroughLevel(level);
    } catch {
      if (token === opening.current)
        setContentError(
          "This lesson couldn’t load. Connect to the internet and reload Shiori. Your progress is kept.",
        );
      return false;
    } finally {
      if (token === opening.current) setContentBusy(false);
    }
    return token === opening.current;
  }
  async function start(
    wanted: Lesson,
    skill: Skill = "reading",
    ids?: string[],
  ) {
    if (!(await bringIn(levelOf(wanted.id)))) return;
    const lesson = lessons.find((l) => l.id === wanted.id) ?? wanted;
    const kept = ids ? null : findPage(pageKey(lesson, skill));
    const keptSteps = kept && pageSteps(kept);
    if (kept && keptSteps) return type(kept, keptSteps);
    const steps = ids ? buildWordSteps(ids, skill) : buildSteps(lesson, skill);
    type(newPage(lesson, skill, steps, ids ? "words" : ""), steps);
  }
  async function carryOn(page: Page) {
    if (!(await bringIn(pageLevel(page)))) return;
    const steps = pageSteps(page);
    if (steps) return type(page, steps);
    // The course changed under it. Its answers are already in the record, so
    // the lesson starts again from the top.
    dropPage(page.key);
    const lesson = lessons.find((l) => l.id === page.lesson);
    if (lesson && !page.review) void start(lesson, page.skill);
    else go("practice");
  }
  function leave() {
    setSheet(null);
    stopAudio();
  }
  if (!state)
    return (
      <div className="loading-state">
        <div className="pg-sheet">
          <Brand />
          <p role="status">Opening your desk…</p>
        </div>
      </div>
    );
  // The same machine from the first page on: when the form is done, the camera
  // draws back from the sheet to Today.
  if (!state.profile)
    return (
      <>
        <Welcome key="welcome" />
        <Machine key="machine" night={false} figure="Violetto" />
      </>
    );
  const p = state.profile;
  const desk = Boolean(sheet) || route === "today" || route === "rest";
  const props = { memories: state.memories, attempts: state.attempts, start };
  // Memories, and the words a lesson showed without asking for them.
  const toReview = () =>
    withOwed(state.memories, state.attempts, state.completions);
  return (
    <>
      <AppUpdateNotice
        studying={Boolean(
          sheet ||
          examFocus ||
          route === "speak" ||
          route === "media" ||
          route.startsWith("letter/"),
        )}
      />
      <button
        className="skip-link"
        onClick={() => {
          const main = document.getElementById("main-content");
          main?.setAttribute("tabindex", "-1");
          main?.focus();
        }}
      >
        Skip to content
      </button>
      {!sheet && !examFocus && (
        <header className="tw-bar">
          <a className="tw-brand" href="#today" aria-label="Shiori home">
            shiori
          </a>
          <nav aria-label="Main navigation">
            {nav.map(([id, label]) => (
              <a key={id} href={"#" + id} aria-current={current(route, id)}>
                {label}
              </a>
            ))}
          </nav>
          <div className="tw-tools">
            <button
              aria-expanded={more}
              aria-controls="study-navigation"
              onClick={toggleMore}
            >
              More
            </button>
            <a href="#dictionary" aria-label="Search dictionary">
              <MagnifyingGlass size={22} />
            </a>
            <a href="#settings" aria-label="Settings">
              <Gear size={22} />
            </a>
          </div>
        </header>
      )}
      {!online && (
        <div className="offline-banner" role="status">
          You’re offline. Your saved lessons and progress are right here.
        </div>
      )}
      {finished && !sheet && route === "today" && (
        <FinishedPage
          key={finished.title}
          done={finished}
          onClose={(how) => setFinished((f) => f && { ...f, how })}
        />
      )}
      {sheet ? (
        <LessonSheet
          key={sheet.page.key + sheet.page.at}
          page={sheet.page}
          steps={sheet.steps}
          profile={p}
          onLeave={leave}
          onFinish={(done) => {
            setSheet(null);
            setFinished({ ...done, how: "" });
            if (route !== "today") {
              history.pushState(null, "", "#today");
              setRoute("today");
            }
          }}
        />
      ) : desk ? (
        readyKey !== requiredKey && !contentError ? (
          <main id="main-content" className="tw-today">
            <p className="sr-only" role="status">
              Opening your lessons…
            </p>
          </main>
        ) : (
          <Today
            key={finished ? "finished" : "today"}
            rest={route === "rest"}
            profile={p}
            {...props}
            completions={state.completions}
            finished={finished}
            held={finished?.how === ""}
            carryOn={(page) => void carryOn(page)}
            startOver={(page) => {
              dropPage(page.key);
              const lesson = lessons.find((l) => l.id === page.lesson);
              if (lesson && !page.review) void start(lesson, page.skill);
              else startMixed(buildShortReview(toReview(), state.attempts));
            }}
            startMixed={startMixed}
            busy={contentBusy}
            go={go}
            notice={
              contentError ? (
                <p className="tw-error" role="alert">
                  {contentError}{" "}
                  <button className="tw-link" onClick={() => location.reload()}>
                    Reload Shiori
                  </button>
                </p>
              ) : undefined
            }
          />
        )
      ) : (
        <>
          {contentError && (
            <div className="page-error pg-sheet" role="alert">
              <p>{contentError}</p>
              <Button secondary onClick={() => location.reload()}>
                Reload Shiori
              </Button>
            </div>
          )}
          <main
            id="main-content"
            className={`app-main ${examFocus ? "exam-focus" : ""}`}
            data-page={route.split(/[/?]/)[0]}
            key={route.split(/[/?]/)[0]}
          >
            <PageBoundary>
              {(readyKey !== requiredKey && !contentError) || contentBusy ? (
                <Opening>Opening your lessons…</Opening>
              ) : route.split("/")[0] === "read" ? (
                <Read
                  {...props}
                  area={route.slice(5)}
                  openLetter={(id) => go("letter/" + id)}
                />
              ) : route === "letters" ? (
                <>
                  <PageHeading
                    title="Letters."
                    description="Short letters from people you will come to know. Every word can be glossed."
                  />
                  <LetterShelf
                    memories={state.memories}
                    open={(id) => go("letter/" + id)}
                  />
                </>
              ) : route.startsWith("letter/") &&
                letters.some((l) => l.id === route.slice(7)) ? (
                <Reader
                  key={route}
                  id={route.slice(7)}
                  memories={state.memories}
                  back={() => go("letters")}
                />
              ) : route === "listen" ? (
                <Listen start={start} completions={state.completions} />
              ) : route === "speak" ? (
                <Speak />
              ) : route === "practice" ? (
                <Practice
                  memories={toReview()}
                  start={start}
                  startMixed={() => startMixed(buildReviewSteps(toReview()))}
                />
              ) : route === "media" || route.startsWith("media?unit=") ? (
                <Suspense fallback={routeFallback}>
                  <Watch
                    key={route}
                    unit={
                      route.startsWith("media?unit=")
                        ? decodeURIComponent(route.split("=")[1])
                        : undefined
                    }
                  />
                </Suspense>
              ) : route === "jlpt" || route.startsWith("jlpt/") ? (
                <Suspense fallback={routeFallback}>
                  <JlptRoom
                    onFocusChange={setExamFocus}
                    key={route}
                    level={
                      jlptLevels.includes(route.split("/")[1] as JlptLevel)
                        ? (route.split("/")[1] as JlptLevel)
                        : "N5"
                    }
                  />
                </Suspense>
              ) : route === "progress" ? (
                <Progress {...state} />
              ) : route === "postmarks" ? (
                <Postmarks
                  attempts={state.attempts}
                  completions={state.completions}
                  go={go}
                />
              ) : route === "voice" ? (
                <VoiceStudio profile={p} />
              ) : route === "library" ? (
                <Library start={start} completions={state.completions} />
              ) : route === "fieldwork" ? (
                <Fieldwork />
              ) : route === "dictionary" ? (
                <Dictionary />
              ) : route === "settings" ? (
                <Settings profile={p} />
              ) : route === "companion" ? (
                <Companion />
              ) : (
                <>
                  <PageHeading title="This page isn’t here." />
                  <div className="lost">
                    <Mascot pose="glance" size={210} />
                    <div>
                      <p>
                        The address may have changed. Your progress is safe, and
                        your letter is still on Today.
                      </p>
                      <Button onClick={() => go("today")}>Back to Today</Button>
                    </div>
                  </div>
                </>
              )}
            </PageBoundary>
          </main>
        </>
      )}
      {/* After the sheet, so the keyboard reaches the question first. */}
      {desk && <Machine key="machine" night={p.theme === "dark"} />}
      {!sheet && !examFocus && (
        <>
          {!desk && (
            <footer className="app-footer">
              <span>栞 · One letter at a time.</span>
              <span>
                Saved on this device ·{" "}
                <a href="#settings">Back up your progress</a>
              </span>
            </footer>
          )}
          <nav className="tw-tabs" aria-label="Mobile navigation">
            {nav
              .filter(([id]) => mobileTabs.includes(id))
              .map(([id, label]) => (
                <a key={id} href={"#" + id} aria-current={current(route, id)}>
                  {label}
                </a>
              ))}
            <button
              aria-expanded={more}
              aria-controls="study-navigation"
              data-here={
                mobileTabs.some((id) => current(route, id)) ? undefined : ""
              }
              onClick={toggleMore}
            >
              More
            </button>
          </nav>
          {more && (
            <nav
              className="more-panel"
              id="study-navigation"
              aria-label="More navigation"
            >
              <div>
                <h2>Your study desk</h2>
                <button
                  className="icon-button"
                  aria-label="Close menu"
                  onClick={() => {
                    setMore(false);
                    moreTrigger.current?.focus();
                  }}
                >
                  <X />
                </button>
              </div>
              {[...nav.filter(([id]) => id !== "today"), ...extraNav].map(
                ([id, label, Icon]) => (
                  <a
                    key={id}
                    href={"#" + id}
                    data-on-bar={nav.some(([n]) => n === id) ? "" : undefined}
                    aria-current={route === id ? "page" : undefined}
                    onClick={() => setMore(false)}
                  >
                    <Icon size={22} />
                    {String(label)}
                    <ArrowRight />
                  </a>
                ),
              )}
            </nav>
          )}
        </>
      )}
      {audioError && (
        <div role="alert" className="audio-toast">
          {audioError}
          <button
            onClick={() => setAudioError("")}
            aria-label="Dismiss audio error"
          >
            <X />
          </button>
        </div>
      )}
    </>
  );
}
function Companion() {
  return (
    <>
      <PageHeading
        title="Violetto."
        description="Your teacher: composed, precise, and learning what words mean to people."
      />
      <div className="companion-intro">
        <Mascot size={225} />
        <div>
          <h2>Every feeling starts with a word.</h2>
          <p>
            Violetto treats every answer as a small responsibility. She checks
            carefully, corrects patiently, and lets a little warmth through when
            you get it right. Occasionally, she is rather pleased that her
            corrections have something to do. There is always time for another
            try, or a cup of tea.
          </p>
          <ReactionLine kind="welcome" />
          <div className="actions">
            <a className="text-button" href="#voice">
              Find her voice <ArrowRight />
            </a>
            <a className="text-button" href="#postmarks">
              Your postmark collection <ArrowRight />
            </a>
          </div>
        </div>
      </div>
      <div className="pose-gallery">
        {poseNames.map((p, i) => (
          <div key={p}>
            <Mascot pose={p} size={180} />
            <h3>
              {
                [
                  "Welcome",
                  "Listening",
                  "Speaking",
                  "Reading",
                  "At the typewriter",
                  "Thinking",
                  "A little hint",
                  "Well done",
                  "Quietly proud",
                  "Try again",
                  "A gentle correction",
                  "Reviewing",
                  "Tea break",
                  "A little flustered",
                  "A letter delivered",
                  "Keep going",
                  "Not looking",
                  "A polite bow",
                  "Dozing at her desk",
                  "Stamping your letter",
                  "Startled",
                  "A wave hello",
                  "A sideways glance",
                  "This way",
                ][i]
              }
            </h3>
          </div>
        ))}
      </div>
    </>
  );
}
