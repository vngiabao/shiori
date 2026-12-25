import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import {
  enter,
  begin,
  meetLetters,
  answerVowel,
  base,
  advance,
  shot,
  pressVioletto,
} from "./desk";
const teacher = JSON.parse(
  readFileSync("src/generated/violetto-teacher.json", "utf8"),
) as {
  id: string;
  text: string;
  category: string;
  pose: string;
  url: string;
  seconds: number;
}[];

test("teacher feedback text and replay match the selected recording", async ({
  page,
}) => {
  await page.addInitScript(() => {
    (window as any).teacherPlayed = [];
    HTMLMediaElement.prototype.play = function () {
      (window as any).teacherPlayed.push(this.src);
      // Her line waits for the letter's own sound to end.
      setTimeout(() => this.dispatchEvent(new Event("ended")), 50);
      return Promise.resolve();
    };
  });
  await enter(page);
  await page.goto("/#voice");
  // An earlier audition deliberately has a fixed script. Restoring the
  // current teacher choice must make the varied library active again.
  await page
    .getByRole("button", { name: "Try in reactions", exact: true })
    .first()
    .click();
  await page
    .getByRole("button", { name: "Use the current teacher voice", exact: true })
    .click();
  await expect(
    page.getByRole("button", {
      name: "Current teacher voice active",
      exact: true,
    }),
  ).toBeVisible();
  await page.getByLabel("Explore the 100 messages").selectOption("correct-01");
  await page
    .getByRole("region", { name: "Teacher messages" })
    .scrollIntoViewIfNeeded();
  await page.screenshot({ path: shot("output/violetto-current-teacher.png") });
  await page.goto("/#today");
  await begin(page);
  await meetLetters(page);
  const shown: string[] = [];
  for (let i = 0; i < 2; i++) {
    await answerVowel(page);
    const words = page.locator(".tw-words");
    await expect(words).toBeVisible();
    const text = await base(words.locator("[lang=ja]").first());
    const matching = teacher.find((line) => line.text === text);
    expect(matching?.category).toBe("correct");
    shown.push(text!);
    // The letter is said first and her voice follows it; wait for her.
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            new URL(
              (window as any).teacherPlayed.at(-1) ?? "about:blank",
              location.href,
            ).pathname,
        ),
      )
      .toBe(matching!.url);
    const { url, times } = await page.evaluate(() => ({
      url: (window as any).teacherPlayed.at(-1) as string,
      times: (window as any).teacherPlayed.length as number,
    }));
    // Pressing her says the same line again, and never draws another.
    await pressVioletto(page);
    await expect
      .poll(() => page.evaluate(() => (window as any).teacherPlayed.length))
      .toBe(times + 1);
    expect(
      await page.evaluate(() => (window as any).teacherPlayed.at(-1)),
    ).toBe(url);
    expect(await base(words.locator("[lang=ja]").first())).toBe(text);
    await expect(page.locator(".tw-violetto .mascot")).toHaveAttribute(
      "data-pose",
      // Folded arms read as cross, so a lesson never shows them.
      matching!.pose === "proud" ? "celebrate" : matching!.pose,
    );
    if (i === 0) await advance(page);
  }
  expect(shown[0]).not.toBe(shown[1]);
  await expect(page.locator(".audio-error")).toHaveCount(0);
});

test("all 100 teacher recordings are served and decoded by the browser", async ({
  page,
}) => {
  await page.goto("/");
  const result = await page.evaluate(async (lines) => {
    const ctx = new AudioContext();
    const failed: string[] = [];
    for (const line of lines) {
      try {
        const response = await fetch(line.url);
        if (!response.ok) throw new Error(String(response.status));
        const audio = await ctx.decodeAudioData(await response.arrayBuffer());
        if (
          audio.numberOfChannels !== 1 ||
          Math.abs(audio.duration - line.seconds) > 0.001
        )
          throw new Error("Invalid recording");
      } catch {
        failed.push(line.id);
      }
    }
    await ctx.close();
    return failed;
  }, teacher);
  expect(result).toEqual([]);
});
