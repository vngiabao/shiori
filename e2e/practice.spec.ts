import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import {
  enter,
  openNames,
  options,
  meetAll,
  title,
  finishedPage,
  line,
  tiles,
  answerRight,
  answerAny,
  verdict,
  advance,
  saved,
  plain,
  onSheet,
} from "./desk";

const onboard = (page: Page) => enter(page, "Bao");
const scene = (
  JSON.parse(readFileSync("content/packs/first-post.json", "utf8"))
    .dialogues as {
    id: string;
    lines: { line: string }[];
  }[]
).find((d) => d.id === "d-names")!;
// Wait for entrances to finish so contrast is measured on settled colours.
const axe = async (page: Page) =>
  (await page.evaluate(() =>
    Promise.all(document.getAnimations().map((a) => a.finished)),
  ),
  await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze()).violations;

for (const width of [1440, 375]) {
  test(`a phrase lesson teaches, then tests in new sentences at ${width}`, async ({
    page,
  }) => {
    test.setTimeout(150000);
    await page.setViewportSize({ width, height: width < 600 ? 812 : 900 });
    await onboard(page);
    await openNames(page);
    // Words are met as a list first; nothing is quizzed on the same screen.
    await expect(
      page.getByRole("heading", { name: "New words" }),
    ).toBeVisible();
    await expect(options(page)).toHaveCount(0);
    await meetAll(page);
    // The scene is heard before its text is shown.
    await expect(title(page)).toHaveText("Listen first. No words yet.");
    const cast = page.getByRole("list", { name: "Speakers" });
    await expect(cast.getByRole("listitem")).toHaveCount(scene.lines.length);
    for (const said of scene.lines)
      await expect(page.locator(".tw-task")).not.toContainText(
        plain(said.line),
      );
    expect(await axe(page)).toEqual([]);
    await page
      .getByRole("button", { name: "Answer questions" })
      .click({ timeout: 20000 });
    let sawGap = false;
    let sawOrder = false;
    for (let guard = 0; guard < 30; guard++) {
      if (await finishedPage(page).count()) break;
      if (await page.locator(".tw-task .tw-gap").count()) sawGap = true;
      const [kind] = await onSheet(page);
      if (kind === "exercise" && (await tiles(page).count())) {
        sawOrder = true;
        // Build 私は日本語の学生です from the shuffled tiles.
        await answerRight(page, {
          type: "order",
          tiles: ["私", "は", "日本語", "の", "学生", "です"],
        });
        await expect(verdict(page)).toContainText("Right.");
      } else if ((await options(page).count()) || (await tiles(page).count()))
        await answerAny(page);
      if (guard === 2) expect(await axe(page)).toEqual([]);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await advance(page);
    }
    expect(sawGap && sawOrder).toBe(true);
    await expect(
      finishedPage(page).getByRole("heading", { name: "You wrote this page." }),
    ).toBeVisible();
    expect(await saved(page, "completions")).toHaveLength(1);
  });
}

test("letters ask comprehension questions that depend on the particles", async ({
  page,
}) => {
  await onboard(page);
  await page.goto("/#letter/letter-5");
  const tasks = page.getByRole("region", { name: "Check what you read" });
  await expect(tasks).toBeVisible();
  await tasks.getByRole("button", { name: "False" }).click();
  await expect(tasks.getByRole("status").first()).toContainText("Right.");
  await tasks
    .locator(".letter-task")
    .nth(1)
    .getByRole("button")
    .filter({ hasText: "と" })
    .click();
  await expect(tasks.getByRole("status").nth(1)).toContainText(
    "と after a person",
  );
  expect(await axe(page)).toEqual([]);
});
