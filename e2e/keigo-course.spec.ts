import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import { guest, openLesson, openText, meetAll, advance, title, context, finishedPage, answerRight, answerAny, verdict, saved, plain, shot, onSheet } from "./desk";

const takes = JSON.parse(readFileSync("src/generated/dialogue-voices.json", "utf8"));
const manifest = JSON.parse(readFileSync("src/generated/audio.json", "utf8"));

for (const id of ["keigo-u01", "keigo-u02", "keigo-u03", "keigo-u04", "keigo-u05", "keigo-u06", "keigo-u07", "keigo-u08", "keigo-u09", "keigo-u10", "keigo-u11", "keigo-u12"]) {
  const pack = JSON.parse(readFileSync(`content/packs/${id}.json`, "utf8"));
  test(`${id} completes both conversations, contextual tasks and mapped feedback`, async ({ page }) => {
    test.setTimeout(120000);
    const failures: string[] = [];
    page.on("pageerror", e => failures.push(e.message));
    page.on("response", r => { if (r.url().includes("/audio/") && !r.ok()) failures.push(r.url()); });
    await page.addInitScript(() => {
      (window as any).played = [];
      HTMLMediaElement.prototype.play = function () {
        (window as any).played.push(new URL(this.src).pathname);
        queueMicrotask(() => this.dispatchEvent(new Event("ended")));
        return Promise.resolve();
      };
    });
    await page.goto("/");
    const lines = pack.dialogues.flatMap((d: any) => takes[d.id]);
    expect(lines).toHaveLength(pack.dialogues.reduce((n: number, d: any) => n + d.lines.length, 0));
    expect(await page.evaluate(async (audio: any[]) => {
      const ctx = new AudioContext(), errors: string[] = [];
      for (const a of audio) {
        try {
          const r = await fetch(a.url);
          if (!r.ok) throw new Error(String(r.status));
          const b = await ctx.decodeAudioData(await r.arrayBuffer());
          if (b.numberOfChannels !== 1 || Math.abs(b.duration - a.seconds) > .001) throw new Error("Invalid WAV");
        } catch { errors.push(a.url); }
      }
      await ctx.close(); return errors;
    }, lines)).toEqual([]);
    await guest(page);
    await openLesson(page, "keigo", pack.lessons[0].title);
    const notes = async () => { for (const note of pack.grammar) {
      const section = page.locator("section.tw-note").filter({ has: page.getByRole("heading", { name: note.title, exact: true }) });
      await expect(section.getByText(note.explanation, { exact: true })).toBeVisible();
      const buttons = section.getByRole("button");
      expect(await buttons.count()).toBe(note.examples.length);
      for (let i = 0; i < note.examples.length; i++) {
        await buttons.nth(i).click();
        await expect.poll(() => page.evaluate(() => (window as any).played))
          .toContain(manifest[plain(note.examples[i].ja)]);
      }
    } };
    await meetAll(page);
    const ordered = [...pack.dialogues.flatMap((d: any) => pack.exercises.filter((x: any) => x.dialogue === d.id)),
      ...pack.exercises.filter((x: any) => !x.dialogue)];
    let sceneIndex = 0, exerciseIndex = 0;
    let noted = 0;
    for (let guard = 0; guard < 60; guard++) {
      if (await finishedPage(page).count()) break;
      const heading = await title(page).textContent();
      if (heading === "Listen first. No words yet.") {
        const d = pack.dialogues[sceneIndex++];
        await expect(context(page)).toContainText(d.scene);
        await page.getByRole("button", { name: "Play it again", exact: true }).click();
        await expect.poll(() => page.evaluate(() => (window as any).played), { timeout: 14000 })
          .toEqual(expect.arrayContaining(takes[d.id].map((a: any) => a.url)));
        await expect(page.getByRole("button", { name: "Answer questions", exact: true })).toBeEnabled({ timeout: 14000 });
        await advance(page);
        continue;
      }
      // More words arrive between the questions, and the note after the first.
      if (heading === "New words") { await advance(page); continue; }
      if (heading === "Notice how this works.") { noted++; await notes(); await advance(page); continue; }
      const ex = (await onSheet(page))[0] === "exercise" ? ordered[exerciseIndex++] : null;
      if (ex) {
        if (["dialogue", "choice", "register", "speaker", "compare"].includes(ex.type))
          await expect(title(page)).toHaveText(ex.prompt);
        await answerRight(page, ex);
        await expect(verdict(page)).toContainText("Right.");
        const full = ex.type === "cloze" ? ex.line.replace("＿＿", ex.options[ex.answer])
          : ex.type === "order" ? ex.tiles.join("") : ex.type === "reply" ? ex.line : null;
        if (full) {
          // A reply is answered to a line, so the line is what can be heard again.
          await page.evaluate(() => { (window as any).played = []; });
          await page.getByRole("button", { name: ex.type === "reply" ? "Hear it again" : "Hear it", exact: true }).click();
          await expect.poll(() => page.evaluate(() => (window as any).played)).toContain(manifest[plain(full)]);
        }
      } else await answerAny(page);
      await advance(page);
    }
    expect(noted).toBe(1); expect(sceneIndex).toBe(2); expect(exerciseIndex).toBe(pack.exercises.length);
    await expect(finishedPage(page).getByRole("heading", { name: "You wrote this page." })).toBeVisible();
    expect(await saved<{ id: string }>(page, "completions")).toMatchObject([{ id: pack.lessons[0].id }]);
    await expect(page.getByRole("alert")).toHaveCount(0);
    expect(failures).toEqual([]);
    for (const [width, theme] of [[1440, "light"], [375, "light"], [1440, "dark"], [375, "dark"]] as const) {
      await page.setViewportSize({ width, height: 1000 });
      await page.goto("/#settings");
      await page.getByRole("button", { name: theme === "dark" ? "Night post" : "Morning letter" }).click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await page.goto("/#read"); await page.reload();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await page.getByRole("button", { name: "Texts", exact: false }).click();
      const title = pack.readings[0].title;
      const region = page.getByRole("region", { name: title, exact: true });
      if (!(await region.isVisible())) await openText(page, "Keigo", title);
      await expect(region).toBeVisible(); await expect(region.locator("ruby")).toHaveCount(0);
      await region.getByRole("button", { name: /furigana/i }).click();
      expect(await region.locator("ruby").count()).toBeGreaterThan(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
      await region.scrollIntoViewIfNeeded();
      await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
      await region.evaluate(el => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 110));
      await page.screenshot({ path: shot(`output/${id}-reading-viewport-${theme}-${width}.png`) });
      await page.screenshot({ path: shot(`output/${id}-reading-detail-${theme}-${width}.png`), fullPage: true });
      await region.screenshot({ path: shot(`output/${id}-document-${theme}-${width}.png`) });
    }
  });
}
