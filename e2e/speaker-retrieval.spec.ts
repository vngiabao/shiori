import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { enter, openLesson, walkTo, answerRight, verdict, saved, advance, plain } from "./desk";

test("the N3 speaker question replays the exact character take and records feedback", async ({ page }) => {
  test.setTimeout(90000);
  const pack = JSON.parse(readFileSync("content/packs/n3-u12.json", "utf8"));
  const ex = pack.exercises.find((x: { type: string }) => x.type === "speaker");
  const scene = pack.dialogues.find((d: { id: string }) => d.id === ex.dialogue);
  const lesson = pack.lessons.find((l: { title: string }) => l.title === "Recall, wonder and respond among peers");
  const index = scene.lines.findIndex((l: { line: string }) => plain(l.line) === plain(ex.line));
  const takes = JSON.parse(readFileSync("src/generated/dialogue-voices.json", "utf8"));
  await page.addInitScript(() => {
    (window as any).played = [];
    HTMLMediaElement.prototype.play = function () {
      (window as any).played.push(new URL(this.src).pathname);
      queueMicrotask(() => this.dispatchEvent(new Event("ended")));
      return Promise.resolve();
    };
  });
  await page.setViewportSize({ width: 375, height: 900 });
  await enter(page);
  await openLesson(page, "n3", "Recall, wonder and respond among peers");
  await walkTo(page, ex.prompt);
  await page.getByRole("button", { name: "Hear the line", exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).played.at(-1))).toBe(takes[ex.dialogue][index].url);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await answerRight(page, ex);
  await expect(verdict(page)).toContainText("Right.");
  await expect(verdict(page)).toContainText("Misaki");
  const written = (await saved(page)).filter((a) => a.source === lesson.id && a.itemId === ex.words[0] && a.skill === ex.skill);
  expect(written.at(-1)).toMatchObject({ correct: true, support: "none" });
  await advance(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
