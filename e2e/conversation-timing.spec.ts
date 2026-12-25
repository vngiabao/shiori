import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { enter, openLesson, meetAll, advance, title, go, leave } from "./desk";
const pack = JSON.parse(readFileSync("content/packs/n2-u08.json", "utf8"));
const dialogue = pack.dialogues[0];

test("real production dialogue recordings overlap on the audio clock and leaving cancels without credit", async ({ page }) => {
  test.setTimeout(90000);
  await page.addInitScript(() => {
    const state = { starts: [] as { start: number; duration: number; rate: number }[], stops: 0 };
    (window as any).timingEvidence = state;
    const start = AudioBufferSourceNode.prototype.start;
    const stop = AudioBufferSourceNode.prototype.stop;
    AudioBufferSourceNode.prototype.start = function (at = 0) {
      state.starts.push({ start: at, duration: this.buffer!.duration, rate: this.playbackRate.value });
      start.call(this, at);
    };
    AudioBufferSourceNode.prototype.stop = function (at = 0) {
      state.stops++; stop.call(this, at);
    };
  });
  await enter(page);
  await openLesson(page, "n2", pack.lessons[0].title);
  await meetAll(page);
  await expect(title(page)).toHaveText("Notice how this works.");
  await advance(page);
  await expect(title(page)).toHaveText("Listen first. No words yet.");
  // No replay click: the first production mount must start by itself.
  await expect.poll(() => page.evaluate(() => (window as any).timingEvidence.starts.length)).toBe(dialogue.lines.length);
  const scheduled = await page.evaluate(() => (window as any).timingEvidence.starts as { start: number; duration: number; rate: number }[]);
  for (let i = 0; i < scheduled.length - 1; i++)
    expect(scheduled[i + 1].start - scheduled[i].start).toBeCloseTo(scheduled[i].duration + (dialogue.lines[i].gapAfterMs ?? 380) / 1000, 4);
  expect(dialogue.lines.some((line: any) => line.gapAfterMs < 0)).toBe(true);
  expect(scheduled.every(line => line.rate === 1)).toBe(true);
  // Nothing can be answered until the conversation has been heard to its end.
  await expect(go(page)).toBeDisabled();
  await expect(page.getByRole("button", { name: "Answer questions" })).toHaveCount(0);
  await leave(page);
  await expect.poll(() => page.evaluate(() => (window as any).timingEvidence.stops)).toBe(dialogue.lines.length);
  const completed = await page.evaluate(() => new Promise<number>((resolve, reject) => {
    const request = indexedDB.open("shiori-japanese-v1");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const connection = request.result;
      const count = connection.transaction("completions", "readonly").objectStore("completions").count();
      count.onsuccess = () => { resolve(count.result); connection.close(); };
      count.onerror = () => { reject(count.error); connection.close(); };
    };
  }));
  expect(completed).toBe(0);
});
