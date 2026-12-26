import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import { arrived, enter, openLesson, openText, walkTo, context, base, plain, answerRight, verdict, advance, title, shot, count, meetAll, answerAny } from "./desk";

test("a contextual register task displays its sentence, plays its mapped audio and gives feedback", async ({page}) => {
  test.setTimeout(90000);
  const pack=JSON.parse(readFileSync("content/packs/n4-u09.json","utf8"));
  const ex=pack.exercises.find((x: {id:string}) => x.id === "n4-u09-x-contract");
  const audio=JSON.parse(readFileSync("src/generated/audio.json","utf8"));
  await page.addInitScript(() => {
    (window as any).played=[];
    HTMLMediaElement.prototype.play=function () {
      (window as any).played.push(new URL(this.src).pathname);
      queueMicrotask(() => this.dispatchEvent(new Event("ended")));
      return Promise.resolve();
    };
  });
  await page.setViewportSize({width:375,height:900});
  await enter(page);
  await openLesson(page,"n4","A changed meeting room");
  await walkTo(page,ex.prompt);
  await expect(context(page)).toContainText("Kenta casually");
  expect(await base(page.locator(".tw-said"))).toBe(plain(ex.line));
  await page.getByRole("button",{name:"Hear the sentence"}).click();
  await expect.poll(() => page.evaluate(() => (window as any).played.at(-1))).toBe(audio[plain(ex.line)]);
  await answerRight(page,ex);
  await expect(verdict(page)).toContainText("Right.");
  await expect(verdict(page)).toContainText("書いとく");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect((await new AxeBuilder({page}).withTags(["wcag2a","wcag2aa","wcag21aa"]).analyze()).violations).toEqual([]);
});

test("N4 grouping, reading support and two-scene lesson work at desktop and mobile sizes", async ({ page }) => {
  // A whole conversation is played aloud here, after four accessibility scans.
  test.setTimeout(100000);
  await enter(page, "Bao");
  for (const width of [1440, 320]) {
    await page.setViewportSize({width,height:1000});
    await page.goto("/#today");
    await arrived(page);
    await page.goto("/#read");
    await page.getByRole("button", {name:"Texts",exact:false}).click();
    await openText(page, "N4", "Café recruitment notice");
    const region=page.getByRole("region", {name:"Café recruitment notice",exact:true});
    await expect(region).toBeVisible();
    await expect(region.locator("ruby")).toHaveCount(0);
    await region.getByRole("button", {name:/furigana/}).click();
    expect(await region.locator("ruby").count()).toBeGreaterThan(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect((await new AxeBuilder({page}).withTags(["wcag2a","wcag2aa","wcag21aa"]).analyze()).violations).toEqual([]);
    await page.evaluate(() => { (document.activeElement as HTMLElement)?.blur(); window.scrollTo(0,0); });
    await page.screenshot({path: shot(`.impeccable/review/course-reading-${width}.png`),fullPage:true});
    await page.getByText("Choosing a coastal bus",{exact:true}).first().click();
    const guide=page.getByRole("region",{name:"Choosing a coastal bus",exact:true});
    await expect(guide.getByRole("table")).toBeVisible();
    await expect(guide.getByRole("row")).toHaveCount(4);
    await expect(guide.getByRole("cell",{name:"A",exact:true})).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect((await new AxeBuilder({page}).withTags(["wcag2a","wcag2aa","wcag21aa"]).analyze()).violations).toEqual([]);
    await page.evaluate(() => { (document.activeElement as HTMLElement)?.blur(); window.scrollTo(0,0); });
    await page.screenshot({path: shot(`.impeccable/review/course-table-${width}.png`),fullPage:true});
  }
  await openLesson(page,"n4","Can you work here?");
  // The scene comes early: the words it needs, then the scene, one question
  // about it, and only then the note on how it works.
  await meetAll(page);
  await expect(title(page)).toHaveText("Listen first. No words yet.");
  expect(Number((await count(page).textContent())!.split(" ")[0])).toBeLessThanOrEqual(3);
  await expect(page.getByText("You have read the café notice.",{exact:false})).toBeVisible();
  await advance(page);
  await answerAny(page);
  await advance(page);
  await expect(title(page)).toHaveText("Notice how this works.");
});
