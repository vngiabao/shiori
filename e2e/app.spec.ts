import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import {
  asked,
  enter,
  begin,
  meetLetters,
  answerVowel,
  advance,
  finishedPage,
  keys,
  tally,
  saved,
  settled,
  shot,
} from "./desk";
const onboard = (page: Page) => enter(page, "Bao");
test("guest onboarding, a complete lesson, local persistence and review evidence", async ({
  page,
}) => {
  await onboard(page);
  await begin(page);
  await meetLetters(page);
  const order: Awaited<ReturnType<typeof answerVowel>>[] = [];
  for (let i = 0; i < 5; i++) {
    order.push(await answerVowel(page, { help: i === 0 }));
    await advance(page);
  }
  // Every vowel comes back once, by eye and by ear in turn.
  expect(new Set(order.map((q) => q.glyph)).size).toBe(5);
  expect(order.map((q) => q.skill)).toEqual([
    "reading",
    "listening",
    "reading",
    "listening",
    "reading",
  ]);
  await expect(
    finishedPage(page).getByRole("heading", { name: "You wrote this page." }),
  ).toBeVisible();
  await expect(tally(page)).toHaveText("4 on your own, 1 with help. ");
  const answers = (await saved(page))
    .filter((a) => a.correct !== null)
    .sort((a, b) => a.at - b.at);
  expect(
    answers.map(({ itemId, skill, correct, support }) => ({
      itemId,
      skill,
      correct,
      support,
    })),
  ).toEqual(
    order.map(({ itemId, skill }, i) => ({
      itemId,
      skill,
      correct: true,
      support: i ? "none" : "romaji",
    })),
  );
  await page.goto("/#postmarks");
  await expect(page.locator(".postal-number")).toHaveText("1");
  await expect(
    page.locator(".stamp-entry.earned").filter({ hasText: "First dispatch" }),
  ).toBeVisible();
  await page.reload();
  await page.goto("/#progress");
  await expect(
    page
      .locator("#main-content")
      .getByText("1 lesson finished.", { exact: true }),
  ).toBeVisible();
  // Unaided and supported answers stay apart, skill by skill.
  const skill = (name: string) =>
    page
      .getByRole("row")
      .filter({ has: page.getByRole("rowheader", { name, exact: true }) })
      .getByRole("cell");
  // Five first meetings and the one helped answer count as supported.
  await expect(skill("Reading")).toHaveText(["2 / 2", "6"]);
  await expect(skill("Listening")).toHaveText(["2 / 2", "0"]);
});
test("a letter gives a second try, and saves only the first answer", async ({
  page,
}) => {
  await onboard(page);
  await page.goto("/#letter/letter-1");
  const question = page.locator(".letter-question");
  const wrong = question.getByRole("button", { name: /Books in English/ });
  await wrong.click();
  await expect(question.getByRole("status")).toContainText("Not yet.");
  await expect(wrong).toBeDisabled();
  // The keyboard's place is never lost: first the next choice, then the result.
  await expect(
    question.getByRole("button", { name: /café menu/ }),
  ).toBeFocused();
  await question
    .getByRole("button", { name: "Books in Japanese", exact: true })
    .click();
  await expect(question.getByRole("status")).toContainText("Right this time.");
  await expect(question.getByRole("status")).toBeFocused();
  await page.goto("/#progress");
  await expect(
    page
      .getByRole("row")
      .filter({
        has: page.getByRole("rowheader", { name: "Reading", exact: true }),
      })
      .getByRole("cell"),
    // It opened with furigana, so its one saved answer is a helped one.
  ).toHaveText(["No unaided evidence yet", "1"]);
});
test("starting a letter over cannot turn a miss into unaided reading", async ({
  page,
}) => {
  await onboard(page);
  await page.goto("/#letter/letter-1");
  const question = page.locator(".letter-question");
  const alone = page.getByRole("button", { name: "Start without help" });
  await alone.click();
  await question.getByRole("button", { name: /Books in English/ }).click();
  await expect(question.getByRole("status")).toContainText("Not yet.");
  await alone.click();
  // Nothing on the page keeps its reading once help is off.
  await expect(page.locator(".letter-paper rt")).toHaveCount(0);
  await expect(page.locator(".letter-tasks rt")).toHaveCount(0);
  await question
    .getByRole("button", { name: "Books in Japanese", exact: true })
    .click();
  await expect(question.getByRole("status")).toContainText("Right this time.");
  await page.goto("/#progress");
  await expect(
    page
      .getByRole("row")
      .filter({
        has: page.getByRole("rowheader", { name: "Reading", exact: true }),
      })
      .getByRole("cell"),
  ).toHaveText(["0 / 1", "0"]);
});
test("letters record supported reading and roleplay advances through valid answers", async ({
  page,
}) => {
  await onboard(page);
  await page.goto("/#letter/letter-1");
  await page
    .getByRole("button", { name: "Books in Japanese", exact: true })
    .click();
  await expect(
    page.getByText("Saved as supported reading.", { exact: false }),
  ).toBeVisible();
  await page.goto("/#speak");
  await page.getByRole("button", { name: /Meet me at the bookshop/ }).click();
  for (const answer of ["はじめまして", "よろしくお願いします"]) {
    await page.locator("#role-answer").fill(answer);
    await page.getByRole("button", { name: "Send reply" }).click();
    await expect(page.getByText("Your reply fits.")).toBeVisible();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
  }
  await expect(
    page.getByRole("heading", { name: "You found the words." }),
  ).toBeVisible();
});
test("settings persist, dictionary works and backup exports", async ({
  page,
}) => {
  await onboard(page);
  await page.goto("/#dictionary");
  await page
    .getByRole("searchbox", { name: "Search dictionary" })
    .fill("tegami");
  const entry = page
    .locator("#main-content")
    .getByRole("button", { name: /手紙/ });
  await expect(entry).toHaveCount(1);
  await entry.click();
  // Beside the list where there is room, over it in a dialog where there isn't.
  await expect(page.getByRole("complementary")).toContainText("手紙");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.setViewportSize({ width: 375, height: 900 });
  await expect(page.getByRole("dialog")).toContainText("手紙");
  await page.getByRole("button", { name: "Close dialog" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/#settings");
  await page.getByRole("button", { name: "Night post" }).click();
  await expect(page.locator(".settings-status")).toHaveText("Settings saved.");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export backup" }).click();
  expect((await download).suggestedFilename()).toContain("shiori-backup");
});
for (const width of [1440, 768, 375, 320, 414])
  test(`screens are accessible and fit at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await onboard(page);
    for (const route of [
      "today",
      "rest",
      "read",
      "letters",
      "listen",
      "speak",
      "practice",
      "media",
      "progress",
      "settings",
      "companion",
      "library",
      "fieldwork",
      "voice",
      "postmarks",
    ]) {
      await page.goto("/#" + route);
      await page.locator("#main-content h1").first().waitFor();
      await page.evaluate(() => document.fonts.ready);
      const violations = (
        await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
          .analyze()
      ).violations;
      expect(violations, route).toEqual([]);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
        route + " overflow",
      ).toBe(true);
    }
  });

test("voice audition choice persists and spoken reactions and tapped words respect settings", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = HTMLMediaElement.prototype.play;
    (window as unknown as { played: string[] }).played = [];
    HTMLMediaElement.prototype.play = function () {
      (window as unknown as { played: string[] }).played.push(
        this.currentSrc || this.src,
      );
      return original.call(this);
    };
  });
  await onboard(page);
  await page.goto("/#voice");
  const candidate = page.locator(".voice-audition").nth(2);
  await candidate.getByRole("button", { name: "Listen to this take" }).click();
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as unknown as { played: string[] }).played.at(-1),
      ),
    )
    .toContain("v03-welcome.wav");
  await candidate.getByRole("button", { name: "Try in reactions" }).click();
  await expect(page.getByRole("status")).toContainText(
    "selected for reaction previews",
  );
  await page.reload();
  await expect(
    page
      .locator(".voice-audition")
      .nth(2)
      .getByRole("button", { name: "Selected for reactions" }),
  ).toBeVisible();
  await page.goto("/#today");
  await begin(page);
  await meetLetters(page);
  await answerVowel(page);
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as unknown as { played: string[] }).played.at(-1),
      ),
    )
    .toContain("v03-correct.wav");
  await page.goto("/#settings");
  await page.getByRole("checkbox", { name: /Speak praise/ }).uncheck();
  await expect(page.locator(".settings-status")).toHaveText("Settings saved.");
  await page.getByRole("checkbox", { name: /Read tapped/ }).uncheck();
  await expect(page.locator(".settings-status")).toHaveText("Settings saved.");
  await page.goto("/#letter/letter-1");
  const before = await page.evaluate(
    () => (window as unknown as { played: string[] }).played.length,
  );
  await page.locator(".gloss-token").first().click();
  await page
    .getByRole("button", { name: "Books in Japanese", exact: true })
    .click();
  await expect(
    page.getByText("Saved as supported reading.", { exact: false }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => (window as unknown as { played: string[] }).played.length,
    ),
  ).toBe(before);
  await page.goto("/#settings");
  await page.getByRole("checkbox", { name: /Read tapped/ }).check();
  await expect(page.locator(".settings-status")).toHaveText("Settings saved.");
  await page.goto("/#letter/letter-1");
  await page.locator(".gloss-token").first().click();
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as unknown as { played: string[] }).played.at(-1),
      ),
    )
    .toContain("/audio/");
});

test("a sound that never played is not unaided listening evidence", async ({
  page,
}) => {
  await page.addInitScript(() => {
    HTMLMediaElement.prototype.play = () =>
      Promise.reject(new DOMException("No sound here.", "NotSupportedError"));
  });
  await onboard(page);
  await begin(page);
  await meetLetters(page);
  await answerVowel(page);
  await advance(page);
  const q = await asked(page);
  expect(q.skill).toBe("listening");
  await expect(
    page.getByText("The recording could not play.", { exact: false }),
  ).toBeVisible();
  // The keys wait for the sound, or the answer is kept out of the evidence.
  await page.keyboard.press("1");
  await page.waitForTimeout(500);
  expect(
    (await saved(page)).filter(
      (a) =>
        a.skill === "listening" && a.correct !== null && a.support === "none",
    ),
  ).toEqual([]);
});

test("a word’s meaning in a letter is a named region that can be closed", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 1000 });
  await onboard(page);
  await page.goto("/#letter/letter-1");
  await page.locator(".gloss-token").first().click();
  const meaning = page.getByRole("region", { name: "Selected word meaning" });
  await expect(meaning).toBeInViewport();
  await page.getByRole("button", { name: "Close meaning" }).click();
  await expect(meaning).toHaveCount(0);
});

test("phone teaching tools, keyboard reading areas and supported completion stay honest", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 1000 });
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Continue with Google" }),
  ).toBeVisible();
  await onboard(page);
  await page.goto("/#read");
  const group = page.getByRole("group", { name: "Reading areas" });
  await group.getByRole("button", { name: /Hiragana/ }).focus();
  await page.keyboard.press("Tab");
  await expect(group.getByRole("button", { name: /Katakana/ })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(group.getByRole("button", { name: /Katakana/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.goto("/#letter/letter-1");
  await page.locator(".gloss-token").first().click();
  // The meaning opens where the reader is looking, not below the letter.
  await expect(
    page.getByText("hello", { exact: true }).filter({ visible: true }).first(),
  ).toBeInViewport();
  await page.goto("/#today");
  await begin(page);
  await expect(page.locator(".stroke-sheet svg")).toBeVisible();
  // The first meeting draws the kana once; wait for the pen to lift.
  await expect(page.getByRole("button", { name: "Writing…" })).toHaveCount(0, {
    timeout: 10000,
  });
  const icon = await page
    .getByRole("button", { name: "Watch the strokes" })
    .locator("svg")
    .boundingBox();
  expect(icon!.width).toBeLessThan(40);
  // The letters come back by eye and by ear in turn, every one with help.
  await meetLetters(page);
  for (let i = 0; i < 5; i++) {
    await answerVowel(page, { help: true });
    await advance(page);
  }
  await expect(tally(page)).toHaveText("0 on your own, 5 with help. ");
  await expect(finishedPage(page).getByText("The aim:").first()).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: shot(".impeccable/review/completion-supported-375.png"),
    fullPage: true,
  });
  await page.goto("/#settings");
  await page.getByRole("button", { name: "Night post" }).click();
  await expect(page.locator(".settings-status")).toHaveText("Settings saved.");
  await page.goto("/#today");
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
});
test("a question beside a long text opens at its top, and a new text at its start", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 650 });
  await onboard(page);
  await page.evaluate(() => {
    const ids = [
      "n1-u12-x-replytime",
      "n1-u12-x-replytime",
      "n1-u12-x-complete",
      "n1-u11-x-population",
    ];
    const state = {
      ...{ i: 1, choice: null, picked: [], typed: "", help: false, tries: 0 },
      ...{ out: [], verdict: null, heard: false, read: false, silent: false },
      ...{ peeked: [], lines: [], streak: 0 },
    };
    localStorage.setItem(
      "shiori.pages",
      JSON.stringify([
        {
          key: "n1-u12-lesson-2:reading",
          lesson: "n1-u12-lesson-2",
          title: "Long read",
          skill: "reading",
          review: true,
          steps: ids.map((id) => ["exercise", id, false]),
          at: Date.now(),
          state,
        },
      ]),
    );
  });
  await page.reload();
  await page.getByRole("button", { name: "Carry on" }).first().click();
  const text = page.getByRole("region", { name: "The text" });
  const question = page.locator(".tw-side:not(.is-source)");
  const count = page.locator(".tw-count");
  const top = (side: typeof text) => side.evaluate((e) => e.scrollTop);
  const go = page.locator(".tw-foot .tw-go");
  const answer = async () => {
    for (const side of [text, question])
      await side.evaluate((e) => (e.scrollTop = 400));
    const judged = page.locator(".tw-option:is(.correct, .missed)");
    await settled(page);
    for (let i = 0; i < 4 && !(await go.isVisible()); i++) {
      await page.locator(".tw-option:not(:disabled)").last().click();
      await expect(judged.nth(i)).toBeVisible();
      await expect(go).toBeVisible({
        visible: (await page.locator(".tw-option.correct").count()) > 0,
      });
    }
    await advance(page);
  };
  await expect(count).toHaveText("2 of 4");
  await answer();
  await expect(count).toHaveText("3 of 4");
  expect(await top(question)).toBe(0);
  expect(await top(text)).toBeGreaterThan(300); // the same text keeps its place
  await answer();
  await expect(count).toHaveText("4 of 4");
  expect(await top(question)).toBe(0);
  expect(await top(text)).toBe(0);
});
test("switching sound neither wipes away help nor turns reading into listening", async ({
  page,
}) => {
  await onboard(page);
  await page.evaluate(() => {
    const state = {
      ...{ i: 1, choice: null, picked: [], typed: "", help: false, tries: 0 },
      ...{ out: [], verdict: null, heard: true, read: false, silent: false },
      ...{ peeked: [], lines: [], streak: 0 },
    };
    // Two conversations, so that reading one says nothing about the other.
    const steps = ["x3-gist", "x1-gist", "x2-gist"].map((id) => [
      ...["exercise", id],
      true,
    ]);
    localStorage.setItem(
      "shiori.pages",
      JSON.stringify([
        {
          ...{ key: "phrase-1:listening", lesson: "phrase-1", title: "A talk" },
          ...{ skill: "listening", review: true, steps, at: Date.now(), state },
        },
      ]),
    );
  });
  await page.reload();
  await page.getByRole("button", { name: "Carry on" }).first().click();
  const sound = page.getByRole("button", { name: /^Sound off/ });
  await page.getByRole("button", { name: /^Show the words/ }).click();
  await sound.click();
  await settled(page);
  await page.locator(".tw-option").first().click();
  await expect(page.locator(".tw-verdict")).toBeVisible();
  expect((await saved(page)).at(-1)!.support).not.toBe("none");
  // The next question is first seen with sound off, then sound comes back.
  await advance(page);
  await sound.click();
  await settled(page);
  await page.locator(".tw-option").first().click();
  await expect.poll(async () => (await saved(page)).length).toBe(2);
  expect((await saved(page)).map((a) => a.skill)).not.toContain("listening");
});
test("hearing an answer in kanji counts as helped, and in kana it does not", async ({
  page,
}) => {
  await onboard(page);
  await page.evaluate(() => {
    const state = {
      ...{ i: 1, choice: null, picked: [], typed: "", help: false, tries: 0 },
      ...{ out: [], verdict: null, heard: true, read: false, silent: false },
      ...{ peeked: [], lines: [], streak: 0 },
    };
    const ids = ["x3-gist", "n5-u04-x-naka", "x1-cloze-morning", "x1-tf"];
    const steps = ids.map((id) => ["exercise", id, true]);
    const lesson = "n5-u04-lesson";
    localStorage.setItem(
      "shiori.pages",
      JSON.stringify([
        {
          ...{ key: `${lesson}:reading`, lesson, title: "Two gaps" },
          ...{ skill: "reading", review: true, steps, at: Date.now(), state },
        },
      ]),
    );
  });
  await page.reload();
  await page.getByRole("button", { name: "Carry on" }).first().click();
  const heard = async () => {
    await settled(page);
    await page.locator(".tw-listen").first().click();
    await page.locator(".tw-option").first().click();
    await expect
      .poll(async () => (await saved(page)).length)
      .toBeGreaterThan(before);
    before++;
  };
  let before = 0;
  await expect(page.getByText("so does kanji audio")).toBeVisible();
  await heard();
  expect((await saved(page))[0].support).toBe("furigana");
  // Whatever became of that answer, the next question is the kana one.
  if (!(await page.locator(".tw-verdict").count())) {
    await settled(page);
    await page.locator(".tw-option:enabled").first().click();
  }
  await advance(page);
  await expect(page.getByText("so does kanji audio")).toHaveCount(0);
  await heard();
  expect((await saved(page)).map((a) => a.support).sort()).toEqual([
    "furigana",
    "none",
  ]);
});
test("with sound off, a phone shows the answers before the conversation", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await onboard(page);
  await page.evaluate(() => {
    const state = {
      ...{ i: 1, choice: null, picked: [], typed: "", help: false, tries: 0 },
      ...{ out: [], verdict: null, heard: true, read: false, silent: false },
      ...{ peeked: [], lines: [], streak: 0 },
    };
    const steps = ["x1-tf", "n5-u12-x-gist", "x2-gist"].map((id) => [
      ...["exercise", id],
      true,
    ]);
    const lesson = "n5-u12-lesson";
    localStorage.setItem("shiori.lessonSound", "off");
    localStorage.setItem(
      "shiori.pages",
      JSON.stringify([
        {
          ...{ key: `${lesson}:reading`, lesson, title: "Unwell" },
          ...{ skill: "reading", review: true, steps, at: Date.now(), state },
        },
      ]),
    );
  });
  await page.reload();
  await page.getByRole("button", { name: "Carry on" }).first().click();
  await expect(page.locator(".tw-lines")).toHaveCount(1);
  await settled(page);
  for (const option of await page.locator(".tw-option").all())
    await expect(option).toBeInViewport({ ratio: 1 });
});
test("help is remembered by a page that was left and opened again", async ({
  page,
}) => {
  await onboard(page);
  await begin(page);
  await meetLetters(page);
  await page.getByRole("button", { name: /^Show me/ }).click();
  await page.reload();
  await page.getByRole("button", { name: "Carry on" }).first().click();
  await expect(page.getByRole("button", { name: /^Show me/ })).toBeHidden();
  await settled(page);
  await keys(page).first().click();
  // The first answer is the evidence, right or wrong.
  await expect
    .poll(async () =>
      (await saved(page))
        .filter((a) => a.correct !== null)
        .map((a) => a.support),
    )
    .toEqual(["romaji"]);
});
test("a word can be written from its meaning in plain letters", async ({
  page,
}) => {
  await onboard(page);
  await page.evaluate(() => {
    const state = {
      ...{ i: 1, choice: null, picked: [], typed: "", help: false, tries: 0 },
      ...{ out: [], verdict: null, heard: true, read: false, silent: false },
      ...{ peeked: [], lines: [], streak: 0 },
    };
    const steps = [
      ["exercise", "x1-tf", true],
      ["spell", "letter", "recall", "write"],
      ["exercise", "x1-gist", true],
    ];
    localStorage.setItem(
      "shiori.pages",
      JSON.stringify([
        {
          ...{ key: "phrase-1:reading", lesson: "phrase-1", title: "A word" },
          ...{ skill: "reading", review: true, steps, at: Date.now(), state },
        },
      ]),
    );
  });
  await page.reload();
  await page.getByRole("button", { name: "Carry on" }).first().click();
  const box = page.getByLabel("The word, in kana or letters");
  await expect(page.locator(".tw-task")).not.toContainText("tegami");
  await box.fill("tegumi");
  await box.press("Enter");
  await expect(page.locator(".tw-foot [role=status]")).toContainText(
    "Not yet.",
  );
  await box.fill("tegami");
  await box.press("Enter");
  await expect(page.locator(".tw-verdict")).toContainText("手紙");
  const [first] = await saved(page);
  expect([first.skill, first.correct, first.support]).toEqual([
    ...["recall", false],
    "none",
  ]);
});
test("a conversation is written out beside its question once it is answered", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 650 });
  await onboard(page);
  await page.evaluate(() => {
    const steps = [
      ["exercise", "x3-gist", true],
      ["exercise", "x1-gist", false],
      ["exercise", "x1-tf", true],
    ];
    const state = {
      ...{ i: 1, choice: null, picked: [], typed: "", help: false, tries: 0 },
      ...{ out: [], verdict: null, heard: true, read: false, silent: false },
      ...{ peeked: [], lines: [], streak: 0 },
    };
    const lesson = "phrase-1";
    localStorage.setItem(
      "shiori.pages",
      JSON.stringify([
        {
          ...{ key: `${lesson}:listening`, lesson, title: "A talk" },
          ...{ skill: "listening", review: true, steps, at: Date.now(), state },
        },
      ]),
    );
  });
  await page.reload();
  await page.getByRole("button", { name: "Carry on" }).first().click();
  const talk = page.getByRole("region", { name: "The conversation" });
  await expect(talk.locator(".tw-lines.is-veiled")).toHaveCount(1);
  await expect(page.getByRole("button", { name: /the meaning/ })).toHaveCount(
    0,
  );
  await settled(page);
  await page.locator(".tw-option").first().click();
  await expect(page.locator(".tw-verdict")).toBeVisible();
  // Another question about it is still to come, so it stays covered.
  await expect(talk.locator(".tw-lines.is-veiled")).toHaveCount(1);
  await advance(page);
  await settled(page);
  await page.locator(".tw-option").first().click();
  await expect(talk.locator(".tw-lines.is-veiled")).toHaveCount(0);
  await page.getByRole("button", { name: "Show the meaning" }).click();
  await expect(talk.getByText("Good morning. Welcome.")).toBeInViewport();
  await page.getByRole("button", { name: "Hide the meaning" }).click();
  await expect(talk.getByText("Good morning. Welcome.")).toHaveCount(0);
});
