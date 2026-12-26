import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import {
  advance,
  answerVowel,
  arrived,
  asked,
  base,
  begin,
  checkButton,
  count,
  enter,
  finishedPage,
  go,
  key,
  keys,
  leave,
  line,
  meetAll,
  meetLetters,
  openNames,
  options,
  saved,
  tally,
  title,
  verdict,
  pressVioletto,
  goesOn,
  settled,
  walkTo,
} from "./desk";

const teacher = JSON.parse(
  readFileSync("src/generated/violetto-teacher.json", "utf8"),
) as { text: string; romaji: string; meaning: string }[];
/** Answers in the order they were given, without the first meetings. */
const answers = async (page: Page) =>
  (await saved(page))
    .filter((a) => a.correct !== null)
    .sort((a, b) => a.at - b.at)
    .map(({ itemId, skill, correct, support }) => ({
      itemId,
      skill,
      correct,
      support,
    }));

test("focus lesson: keyboard, evidence, her line and clearing", async ({
  page,
}) => {
  await enter(page);
  await begin(page);
  for (const name of ["Main navigation", "Mobile navigation"])
    await expect(page.getByRole("navigation", { name })).toHaveCount(0);
  await expect(page.locator(".tw-words")).toHaveCount(0);
  await meetLetters(page);
  // Letters are answered on the painted keys: a number is a key, at once.
  const q = await asked(page);
  const labels = await page
    .getByRole("region", { name: "Typewriter keys" })
    .getByRole("button")
    .allInnerTexts();
  await expect(verdict(page)).toHaveCount(0);
  const before = await key(page, q.right).boundingBox();
  await settled(page);
  await page.keyboard.press(
    String(labels.map((l) => l.trim()).indexOf(q.right) + 1),
  );
  // Recalled without help, and written down that way.
  await expect(verdict(page).locator("strong")).toHaveText("Right.");
  expect(await answers(page)).toEqual([
    { itemId: q.itemId, skill: q.skill, correct: true, support: "none" },
  ]);
  expect((await key(page, q.right).boundingBox())!.y).toBe(before!.y);
  await expect(page.locator(".tw-violetto .mascot")).toHaveAttribute(
    "data-pose",
    /^(celebrate|proud)$/,
  );
  await expect(page.locator(".tw-words")).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(count(page)).toHaveText("7 of 10");
  await expect(verdict(page)).toHaveCount(0);
  await expect(page.locator(".tw-words")).toHaveCount(0);
});

test("one tap answers, a speaker only plays, and a stray tap does nothing", async ({
  page,
}) => {
  await enter(page);
  await openNames(page);
  await walkTo(page, "Find the Japanese.");
  await settled(page);
  const before = await answers(page);
  // Listening first is not answering.
  const heard = page.locator(".tw-listen").first();
  await expect(heard).toBeVisible();
  const box = (await heard.boundingBox())!;
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  await heard.click();
  await expect(verdict(page)).toHaveCount(0);
  expect(await answers(page)).toEqual(before);
  // There is no Check: the key itself answers, and nothing moves.
  await expect(checkButton(page)).toHaveCount(0);
  const place = await options(page).first().boundingBox();
  await page.keyboard.press("1");
  await expect(page.locator(".tw-foot [role=status] strong")).toBeVisible();
  expect(await answers(page)).toHaveLength(before.length + 1);
  expect((await options(page).first().boundingBox())!.y).toBe(place!.y);
  while (!(await verdict(page).count()))
    await page.locator(".tw-option:enabled").first().click();
  // The second half of a double tap lands on the next sheet and is ignored.
  await advance(page);
  if (await options(page).count()) {
    await options(page).first().click({ noWaitAfter: true });
    await expect(page.locator(".tw-foot [role=status] strong")).toHaveCount(0);
  }
});

test("a right answer goes on by itself, unless you touch the page", async ({
  page,
}) => {
  await enter(page);
  await goesOn(page, true);
  await begin(page);
  await meetLetters(page);
  const first = await count(page).textContent();
  await answerVowel(page);
  await expect(count(page)).not.toHaveText(first!, { timeout: 15000 });
  // A touch means: not yet.
  const second = await count(page).textContent();
  await answerVowel(page);
  await title(page).click();
  await page.waitForTimeout(6000);
  await expect(count(page)).toHaveText(second!);
  await advance(page);
  // A miss always waits.
  const third = await count(page).textContent();
  await answerVowel(page, { right: false });
  await page.waitForTimeout(6000);
  await expect(count(page)).toHaveText(third!);
  // The missed letter is asked for once more at the end: one page longer, and
  // the reply says so at that moment.
  for (const one of await keys(page).all())
    if (!(await verdict(page).count()) && (await one.isEnabled()))
      await one.click();
  await expect(verdict(page)).toContainText("comes back at the end.");
  await expect(count(page)).toHaveText(third!.replace("10", "11"));
});

test("the first answer is the evidence; a corrected second try is not", async ({
  page,
}) => {
  await enter(page);
  await begin(page);
  await meetLetters(page);
  const q = await answerVowel(page, { right: false });
  // Told why, never told the answer, and asked once more.
  await expect(page.locator(".tw-foot [role=status]")).toContainText(
    "Not yet.",
  );
  await expect(page.locator(".tw-foot [role=status]")).toContainText(
    "One more try.",
  );
  await expect(verdict(page)).toHaveCount(0);
  await expect(key(page, q.wrong[0])).toHaveAttribute("aria-disabled", "true");
  await key(page, q.right).click();
  await expect(verdict(page).locator("strong")).toHaveText("Corrected.");
  const missed = [
    { itemId: q.itemId, skill: q.skill, correct: false, support: "none" },
  ];
  expect(await answers(page)).toEqual(missed);
  await advance(page);
  for (let i = 0; i < 4; i++) {
    await answerVowel(page);
    await advance(page);
  }
  // It comes back once, at the end, by ear instead of by eye.
  const again = await answerVowel(page);
  expect(again.glyph).toBe(q.glyph);
  expect(again.skill).not.toBe(q.skill);
  await advance(page);
  await expect(finishedPage(page)).toBeVisible();
  await expect(tally(page)).toHaveText("5 on your own, 1 corrected. ");
  expect(await answers(page)).toHaveLength(6);
});

test("a page left part-way comes back at the same step after a reload", async ({
  page,
}) => {
  await enter(page);
  await begin(page);
  await meetLetters(page);
  await answerVowel(page);
  await advance(page);
  const q = await asked(page);
  await page.getByRole("button", { name: /^Show me/ }).click();
  await leave(page);
  await arrived(page, "Your page is still in the machine.");
  await page.reload();
  await arrived(page, "Your page is still in the machine.");
  await begin(page, "Carry on");
  await expect(count(page)).toHaveText("7 of 10");
  expect(await asked(page)).toEqual(q);
  // Help that was taken before leaving is still help.
  await settled(page);
  await key(page, q.right).click();
  await expect(verdict(page).locator("strong")).toHaveText("Right, with help.");
  expect((await answers(page)).map((a) => a.support)).toEqual([
    "none",
    "romaji",
  ]);
  // It can also start again from the top, without losing the record.
  await leave(page);
  await page.goto("/#rest");
  await page.getByRole("button", { name: /again from the top/ }).click();
  await expect(count(page)).toHaveText("1 of 10");
  await expect(title(page)).toHaveText("Meet a new hiragana.");
  expect(await answers(page)).toHaveLength(2);
});

test("Violetto’s line is written with its romaji and its meaning", async ({
  page,
}) => {
  await enter(page);
  await begin(page);
  await meetLetters(page);
  await answerVowel(page);
  const words = page.locator(".tw-words");
  const said = words.locator("[lang=ja]").first();
  await expect(said).toBeVisible();
  const text = await base(said);
  const her = teacher.find((l) => l.text === text)!;
  await expect(words).toContainText(her.meaning);
  // She is read by furigana and romaji together (AGENTS.md).
  await expect(words).toContainText(her.romaji);
});

for (const width of [1440, 768, 375, 320])
  test(`focus states fit and pass axe at ${width}`, async ({ page }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width, height: 1000 });
    await enter(page);
    const clean = async () => {
      expect(
        (
          await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
            .analyze()
        ).violations,
      ).toEqual([]);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    };
    let started = false;
    for (const theme of ["light", "dark"]) {
      await page.goto("/#settings");
      await page
        .getByRole("button", {
          name: theme === "light" ? "Morning letter" : "Night post",
        })
        .click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await page.goto("/#today");
      for (const correct of [true, false]) {
        // Leaving keeps the page, so every round carries on where it was.
        await begin(page, started ? "Carry on" : "Begin typing");
        if (!started) await meetLetters(page);
        else await advance(page);
        started = true;
        const q = await answerVowel(page, { right: correct });
        if (!correct) {
          await expect(page.locator(".tw-foot [role=status]")).toContainText(
            "Not yet.",
          );
          await clean();
          await key(page, q.wrong[1]).click();
          await expect(verdict(page).locator("strong")).toHaveText(
            "Here it is.",
          );
        } else {
          // Beside her where there is a wall; a slip she hands over elsewhere.
          const words = page.locator(".tw-words");
          if (width < 1100) {
            await expect(words).toHaveCount(0);
            await pressVioletto(page);
          }
          await expect(words).toBeVisible();
        }
        await expect(line(page)).toBeVisible();
        await clean();
        await leave(page);
      }
    }
  });
