/* What every spec needs from the typewriter desk: Today's one line and one
   button, and a lesson on the sheet. Page selectors live here, so a change to
   the desk is one edit. */
import { expect, type Locator, type Page } from "@playwright/test";
import path from "node:path";

/** Today's headline for someone with a next lesson and nothing due. */
export const waiting = "Your letter is waiting.";
export const plain = (s: string) => s.replace(/\{([^|{}]+)\|[^{}]+\}/g, "$1");

/* ── Getting in ── */
export async function arrived(page: Page, title = waiting) {
  await expect(
    page
      .locator("#main-content")
      .getByRole("heading", { level: 1, name: title, exact: true }),
  ).toBeVisible();
}
/** Through the welcome page as a guest. */
export async function guest(page: Page, name?: string) {
  await goesOn(page, false);
  await page.getByRole("button", { name: "Start without an account" }).click();
  if (name) await page.getByLabel("What should Violetto call you?").fill(name);
  await page.getByRole("button", { name: "Open my first letter" }).click();
  await arrived(page);
}
export async function enter(page: Page, name?: string, url = "/") {
  await page.goto(url);
  await guest(page, name);
}
/** Today's one button, by the words on it. */
export const begin = (page: Page, label = "Begin typing") =>
  page.getByRole("button", { name: label, exact: true }).click();
/** A lesson from the course library, by title. */
export async function openLesson(page: Page, level: string, title: string) {
  await page.goto("/#library");
  await page.getByLabel("Show lessons").selectOption(level);
  await page
    .locator(".course-lessons > div")
    .filter({ hasText: title })
    .getByRole("button", { name: "Read", exact: true })
    .click();
  await expect(count(page)).toBeVisible();
}
/** A text on the Texts shelf: its level's drawer, then the text. */
export async function openText(page: Page, level: string, title: string) {
  const row = page.getByText(title, { exact: true }).first();
  if (!(await row.count()))
    await page
      .locator(".level-drawer > summary")
      .filter({ has: page.getByText(level, { exact: true }) })
      .click();
  await row.click();
}
/** "A name, a beginning", found by its heading wherever it is listed. */
export async function openNames(page: Page) {
  await page.goto("/#library");
  await page
    .locator("div")
    .filter({
      has: page.getByRole("heading", {
        name: "A name, a beginning",
        exact: true,
      }),
    })
    .filter({ has: page.getByRole("button", { name: "Read" }) })
    .last()
    .getByRole("button", { name: "Read" })
    .click();
}

/* ── The sheet ── */
export const count = (page: Page) => page.locator(".tw-count");
export const title = (page: Page) => page.locator(".tw-task h1");
/** The line under the heading that sets the scene. */
export const context = (page: Page) => page.locator(".tw-task .tw-context");
export const options = (page: Page) => page.locator(".tw-option");
export const tiles = (page: Page) => page.locator(".tw-tiles .tw-tile");
export const line = (page: Page) =>
  page.getByRole("group", { name: "Your line" });
export const verdict = (page: Page) => page.locator(".tw-verdict");
/** The one button at the foot of the sheet. */
export const go = (page: Page) => page.locator(".tw-foot .tw-go");
/** Only what is built or typed has one: a tap answers a choice. */
export const checkButton = (page: Page) =>
  page.getByRole("button", { name: "Check", exact: true });
/** A sheet takes its first answer a moment after it comes, so a double tap on
 *  the one before can't answer it. Going on by itself is off in the specs that
 *  don't test it: they press Continue. */
export const settled = (page: Page) => page.waitForTimeout(400);
export const goesOn = (page: Page, on: boolean) =>
  page.evaluate(
    (how) => localStorage.setItem("shiori.lessonNext", how),
    on ? "on" : "wait",
  );
export const finishedPage = (page: Page) =>
  page.getByRole("region", { name: "Your finished page" });
export const tally = (page: Page) =>
  finishedPage(page).locator(".is-top .tw-tally");
export const leave = (page: Page) =>
  page.getByRole("button", { name: "Leave lesson", exact: true }).click();
/** The five painted keys, while they hold the answers. */
export const keys = (page: Page) =>
  page
    .getByRole("region", { name: "Typewriter keys" })
    .getByRole("button")
    .filter({ visible: true });
export const key = (page: Page, label: string) =>
  page
    .getByRole("region", { name: "Typewriter keys" })
    .getByRole("button", { name: label, exact: true });

/** Text with its furigana left out. */
export const base = (at: Locator) =>
  at.evaluate((el) => {
    const copy = el.cloneNode(true) as HTMLElement;
    copy.querySelectorAll("rt,rp").forEach((n) => n.remove());
    return copy.textContent;
  });

/** On to the next step, or off the end of the lesson. */
export async function advance(page: Page) {
  const before = await count(page).textContent();
  // After a correction the sheet ignores the first 350 ms, so the reason
  // can't be skipped by a double press.
  if (
    (await verdict(page).count()) &&
    (await verdict(page).locator("strong").textContent()) !== "Right."
  )
    await page.waitForTimeout(400);
  await go(page).click();
  await expect
    .poll(
      async () =>
        (await finishedPage(page).count()) > 0 ||
        // Between two sheets the counter can be gone for a moment.
        ![before, ""].includes((await count(page).allTextContents()).join()),
    )
    .toBe(true);
}
/** Past the word lists at the start of a phrase lesson. */
export async function meetAll(page: Page) {
  const met = page.getByRole("button", { name: "I’ve met these" });
  await expect(met).toBeVisible();
  while (await met.count()) await advance(page);
}
/** Past the letters at the start of a kana lesson. */
export async function meetLetters(page: Page) {
  const got = page.getByRole("button", { name: "Got it", exact: true });
  await expect(got).toBeVisible();
  while (await got.count()) await advance(page);
}
/** Answer without knowing the answer: the first thing on offer, and once more
 *  when a first miss gives another try. Ends on a verdict. */
export async function answerAny(page: Page) {
  const status = page.locator(".tw-foot [role=status]");
  await settled(page);
  for (let n = 0; n < 2; n++) {
    if (await tiles(page).count()) {
      const left = page.locator(".tw-tiles .tw-tile:enabled");
      while (await left.count()) await left.first().click();
      await checkButton(page).click();
    } else await page.locator(".tw-option:enabled").first().click();
    await expect(status.locator("strong")).toBeVisible();
    if (await verdict(page).count()) return;
    await expect(status).toContainText("Not yet.");
  }
  await expect(verdict(page)).toBeVisible();
}
/** The answer to an exercise from its pack. */
export async function answerRight(
  page: Page,
  ex: { type: string; answer?: number | boolean; tiles?: string[] },
) {
  if (ex.type === "order")
    for (const tile of ex.tiles!) {
      const left = page.locator(".tw-tiles .tw-tile:enabled");
      const texts: (string | null)[] = [];
      for (const one of await left.all()) texts.push(await base(one));
      const index = texts.indexOf(plain(tile));
      expect(index).toBeGreaterThanOrEqual(0);
      await left.nth(index).click();
    }
  else {
    await settled(page);
    await options(page)
      .nth(typeof ex.answer === "boolean" ? (ex.answer ? 0 : 1) : ex.answer!)
      .click();
  }
  if (ex.type === "order") await checkButton(page).click();
  await expect(verdict(page)).toBeVisible();
}
/** Work through a lesson until a question with this heading is on the sheet. */
export async function walkTo(page: Page, heading: string, most = 60) {
  const target = page.getByRole("heading", { name: heading, exact: true });
  await expect(count(page)).toBeVisible();
  for (let guard = 0; guard < most; guard++) {
    if (await target.count()) return;
    // A question has answers or pieces; the rest is only read or heard.
    if ((await options(page).count()) || (await tiles(page).count()))
      await answerAny(page);
    await advance(page);
  }
  throw new Error(`Never reached “${heading}”`);
}

/* ── The vowels lesson ── */
export const vowels = { あ: "a", い: "i", う: "u", え: "e", お: "o" };
type Vowel = keyof typeof vowels;
/** The step on the sheet as the kept page has it: its kind, its id and more. */
export async function onSheet(page: Page) {
  const at = Number((await count(page).textContent())!.split(" ")[0]) - 1;
  await expect
    .poll(() =>
      page.evaluate(
        () => JSON.parse(localStorage.getItem("shiori.pages")!)[0].state.i,
      ),
    )
    .toBe(at);
  return page.evaluate(
    (i) => JSON.parse(localStorage.getItem("shiori.pages")!)[0].steps[i],
    at,
  ) as Promise<unknown[]>;
}
/** The letter now being asked for, and whether it is asked by ear. */
export async function asked(page: Page) {
  const [kind, id, skill] = await onSheet(page);
  expect(kind).toBe("kana");
  const glyph = (id as string).slice(2) as Vowel;
  expect(Object.keys(vowels)).toContain(glyph);
  const label = (g: Vowel) => (skill === "listening" ? g : vowels[g]);
  return {
    itemId: id as string,
    skill: skill as string,
    glyph,
    right: label(glyph),
    wrong: (Object.keys(vowels) as Vowel[])
      .filter((g) => g !== glyph)
      .map(label),
  };
}

/** Answer the vowel being asked, on the painted keys. Pressing a key is the
 *  answer: there is no Check for letters. */
export async function answerVowel(
  page: Page,
  { help = false, right = true } = {},
) {
  const q = await asked(page);
  if (help) await page.getByRole("button", { name: /^Show me/ }).click();
  await settled(page);
  await key(page, right ? q.right : q.wrong[0]).click();
  if (right)
    await expect(verdict(page).locator("strong")).toHaveText(
      help ? "Right, with help." : "Right.",
    );
  return q;
}

/* ── What was written down ── */
export type SavedAttempt = {
  itemId: string;
  skill: string;
  correct: boolean | null;
  support: string;
  source: string;
  at: number;
};
/** Every row of a table in the learner's own database. */
export const saved = <T = SavedAttempt>(page: Page, table = "attempts") =>
  page.evaluate(
    (name) =>
      new Promise<unknown[]>((resolve, reject) => {
        const open = indexedDB.open("shiori-japanese-v1");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const all = db.transaction(name).objectStore(name).getAll();
          all.onsuccess = () => {
            db.close();
            resolve(all.result);
          };
          all.onerror = () => reject(all.error);
        };
      }),
    table,
  ) as Promise<T[]>;

/** Review pictures. E2E_SHOTS sends them somewhere other than the repo. */
export const shot = (file: string) =>
  process.env.E2E_SHOTS
    ? path.join(process.env.E2E_SHOTS, path.basename(file))
    : file;
/** Press Violetto herself. Her button has no box of its own (it is 0 px wide),
 *  so the press goes to the drawing inside it. */
export const pressVioletto = (page: Page) =>
  page
    .getByRole("button", { name: "Hear Violetto", exact: true })
    .locator(".tw-figure")
    .click();
