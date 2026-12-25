import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { enter, openLesson, walkTo, answerRight, verdict, advance, shot } from "./desk";

test("N2 comparison keeps both authors visible, records supported work and advances all four keys", async ({
  page,
}) => {
  test.setTimeout(90000);
  const pack = JSON.parse(readFileSync("content/packs/n2-u13.json", "utf8"));
  const comparisons = pack.exercises.filter(
    (x: { type: string }) => x.type === "compare",
  );
  expect(comparisons).toHaveLength(4);
  await page.addInitScript(() => {
    HTMLMediaElement.prototype.play = function () {
      queueMicrotask(() => this.dispatchEvent(new Event("ended")));
      return Promise.resolve();
    };
  });
  await page.setViewportSize({ width: 375, height: 1000 });
  await enter(page);
  await openLesson(page, "n2", "Compare the shared purpose and different order");
  await walkTo(page, comparisons[0].prompt);
  for (const [index, ex] of comparisons.entries()) {
    await expect(
      page.getByRole("heading", { name: ex.prompt, exact: true }),
    ).toBeVisible();
    for (const reading of pack.readings)
      await expect(
        page.getByRole("region", { name: reading.title, exact: true }),
      ).toBeVisible();
    const primary = page.getByRole("region", {
      name: pack.readings[1].title,
      exact: true,
    });
    await expect(primary.locator("ruby")).toHaveCount(0);
    await primary.getByRole("button", { name: /furigana/i }).click();
    for (const reading of pack.readings)
      expect(
        await page
          .getByRole("region", { name: reading.title, exact: true })
          .locator("ruby")
          .count(),
      ).toBeGreaterThan(0);
    if (index === 0) {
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
      await page.screenshot({
        path: shot("output/n2-u13-paired-375.png"),
        fullPage: true,
      });
    }
    await answerRight(page, ex);
    // The furigana was shown, so the answer is right and says it was helped.
    await expect(verdict(page)).toContainText("Right, with help.");
    await expect(verdict(page)).toContainText(ex.explain);
    await advance(page);
    if (index + 1 < comparisons.length)
      await walkTo(page, comparisons[index + 1].prompt, 10);
  }
  const attempts = await page.evaluate(
    async (ids: string[]) => {
      const request = indexedDB.open("shiori-japanese-v1");
      const database = await new Promise<IDBDatabase>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        const req = database
          .transaction("attempts")
          .objectStore("attempts")
          .getAll();
        const all = await new Promise<any[]>((resolve, reject) => {
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
        return all.filter(
          (x) =>
            ids.includes(x.itemId) &&
            x.source === "n2-u13-lesson-2" &&
            x.support === "furigana",
        );
      } finally {
        database.close();
      }
    },
    comparisons.map((x: { words: string[] }) => x.words[0]),
  );
  expect(attempts).toHaveLength(4);
  expect(attempts.every((x) => x.correct && x.support === "furigana")).toBe(
    true,
  );
  await expect(page.getByRole("alert")).toHaveCount(0);
});
