import { test, expect } from "@playwright/test";
import {
  enter,
  finishedPage,
  keys,
  meetLetters,
  saved,
  settled,
  shot,
} from "./desk";

test.use({ serviceWorkers: "block" });

test("a listening question takes no answer until its recording has started", async ({
  page,
}) => {
  // A slow connection: every recording waits until the test lets it through.
  let release = () => {};
  const held = new Promise<void>((ok) => (release = ok));
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = async function () {
      await (window as unknown as { gate: () => Promise<void> }).gate();
      return play.call(this);
    };
  });
  await page.exposeFunction("gate", () => held);
  await enter(page);
  await page.goto("/#library");
  await page
    .locator(".course-lessons > div")
    .filter({ hasText: "Five little sounds" })
    .getByRole("button", { name: "Listen", exact: true })
    .click();
  await meetLetters(page);
  await expect(keys(page).first()).toBeVisible();
  await settled(page);
  await page.keyboard.press("1");
  await expect(
    page.getByText("Wait for the recording, then answer."),
  ).toBeVisible();
  // Meeting a letter is written down too, but never as an answer.
  const answers = async () =>
    (await saved(page)).filter((a) => a.correct !== null);
  expect(await answers()).toEqual([]);
  release();
  await expect(
    page.getByText("Wait for the recording, then answer."),
  ).toHaveCount(0);
  await page.keyboard.press("1");
  await expect.poll(async () => (await answers()).length).toBe(1);
  expect((await answers())[0].skill).toBe("listening");
});

test("Practice holds the whole course's grammar however you arrive, and can retry", async ({
  page,
}) => {
  await enter(page);
  let broken = true;
  await page.route(/level-n1\.ts|course-n1-/, (route) =>
    broken ? route.abort() : route.continue(),
  );
  await page.goto("/#practice");
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("Some grammar notes couldn’t load");
  broken = false;
  // A failed module stays failed in the page that asked for it, so either the
  // retry or a reload has to bring the notes in.
  await alert.getByRole("button", { name: "Try again" }).click();
  await page.waitForTimeout(1500);
  if (await alert.count()) await page.reload();
  await expect(
    page.getByRole("heading", { level: 3, name: /^N1/ }),
  ).toBeVisible();
  const drawers = page.locator(".grammar-list > .level-drawer > summary");
  for (const drawer of await drawers.all()) await drawer.click();
  await expect(
    page.locator(".grammar-list .level-drawer > details"),
  ).toHaveCount(289);
});

test("a finished page holds long sentences without cutting or overlapping them", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 360, height: 740 });
  await enter(page);
  await page.goto("/#library");
  await page.getByLabel("Show lessons").selectOption("keigo");
  await page
    .locator(".course-lessons > div")
    .getByRole("button", { name: "Read", exact: true })
    .first()
    .click();
  for (let n = 0; n < 140 && !(await finishedPage(page).count()); n++) {
    const go = page.locator(".tw-foot .tw-go");
    const tile = page.locator(".tw-tiles .tw-tile:enabled");
    while (await tile.count()) await tile.first().click();
    const read = page.getByRole("button", { name: "Read it instead" });
    if (await read.count()) await read.click();
    const typed = page.locator("#tw-typed:enabled");
    if (await typed.count()) await typed.fill("あ");
    const option = page.locator(".tw-option:enabled");
    if ((await option.count()) && !(await go.isVisible()))
      await option.last().click();
    if ((await go.count()) && (await go.isVisible())) await go.click();
    await page.waitForTimeout(380);
  }
  const rows = finishedPage(page).locator(".is-top li");
  await expect(rows.first()).toBeVisible();
  const boxes = await rows.evaluateAll((all) =>
    all.map((li) => {
      const text = li.firstElementChild!.getBoundingClientRect();
      const mark = li.lastElementChild!.getBoundingClientRect();
      const box = li.getBoundingClientRect();
      return {
        inside: text.bottom <= box.bottom + 3 && text.top >= box.top - 3,
        clear: text.right <= mark.left + 1,
      };
    }),
  );
  expect(boxes.every((b) => b.inside && b.clear)).toBe(true);
  await page.screenshot({
    path: shot(".impeccable/review/finished-long-360.png"),
  });
});
