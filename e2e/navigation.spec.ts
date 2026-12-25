import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { enter, leave, openNames, shot } from "./desk";

async function onboard(page: Page) {
  await enter(page, "Reader");
  await expect(header(page)).toBeVisible();
}
/** The bar with the pages in it. */
const header = (page: Page) => page.getByRole("banner");

async function fits(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
}

test("desktop navigation exposes the complete course and every secondary page", async ({
  page,
}) => {
  await onboard(page);
  await header(page).getByRole("link", { name: "Course", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Course library.", exact: true }),
  ).toBeVisible();
  await expect(page.locator("#main-content")).toContainText(
    "154 content packs · 963 lessons",
  );
  for (const level of ["n4", "n3", "n2", "n1", "keigo"]) {
    await page.getByLabel("Show lessons").selectOption(level);
    await expect(page.locator(".course-unit").first()).toBeVisible();
    await expect(
      page
        .locator(".course-lessons")
        .first()
        .getByRole("button", { name: "Read", exact: true })
        .first(),
    ).toBeVisible();
  }
  await page.getByLabel("Show lessons").selectOption("n4");
  await page
    .locator(".course-lessons")
    .first()
    .getByRole("button", { name: "Read", exact: true })
    .first()
    .click();
  // Nothing but the lesson: no pages to wander off to.
  await expect(
    page.getByRole("navigation", { name: "Main navigation" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("navigation", { name: "Mobile navigation" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Leave lesson", exact: true }),
  ).toBeVisible();
  await leave(page);
  await expect(
    page.getByRole("navigation", { name: "Main navigation" }),
  ).toBeVisible();
  await page.goto("/#library");
  await expect(
    page.getByRole("heading", { name: "Course library.", exact: true }),
  ).toBeVisible();
  const more = header(page).getByRole("button", { name: "More", exact: true });
  await more.click();
  const menu = page.getByRole("navigation", { name: "More navigation" });
  await expect(menu).toBeVisible();
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
  await page.screenshot({ path: shot("output/navigation-desktop.png") });
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(more).toBeFocused();
  await more.click();
  await page
    .getByRole("heading", { name: "Course library.", exact: true })
    .click();
  await expect(menu).toBeHidden();
  for (const [name, route] of [
    ["Letters", "letters"],
    ["Beyond the course", "fieldwork"],
    ["Dictionary", "dictionary"],
    ["Settings", "settings"],
    ["Violetto", "companion"],
    ["Postmark collection", "postmarks"],
    ["Violetto's voice", "voice"],
  ]) {
    await more.click();
    await menu.getByRole("link", { name, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`#${route}$`));
    await expect(page.locator("#main-content h1").first()).toBeVisible();
    await expect(menu).toBeHidden();
  }
  await more.click();
  await menu
    .getByRole("link", { name: "Violetto's voice", exact: true })
    .click();
  await expect(menu).toBeHidden();
  await more.click();
  await menu.getByRole("button", { name: "Close menu", exact: true }).click();
  await expect(more).toBeFocused();
  for (const width of [1440, 1251, 1024, 851]) {
    await page.setViewportSize({ width, height: 1000 });
    await fits(page);
    await expect(
      header(page).getByRole("link", { name: "Course", exact: true }),
    ).toBeVisible();
  }
});

test("leaving a lesson goes back to the page it was opened from", async ({
  page,
}) => {
  await onboard(page);
  await openNames(page);
  await leave(page);
  await expect(
    page.getByRole("heading", { name: "Course library.", exact: true }),
  ).toBeVisible();
});

test("phone Courses and More reach all study pages without overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 1000 });
  await onboard(page);
  const tabs = page.getByRole("navigation", { name: "Mobile navigation" });
  await tabs.getByRole("link", { name: "Course", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Course library.", exact: true }),
  ).toBeVisible();
  await tabs.getByRole("button", { name: /More/ }).click();
  const menu = page.getByRole("navigation", { name: "More navigation" });
  for (const name of [
    "JLPT",
    "Practice",
    "Media",
    "Progress",
    "Letters",
    "Beyond the course",
    "Dictionary",
    "Settings",
    "Violetto",
    "Postmark collection",
    "Violetto's voice",
  ])
    await expect(menu.getByRole("link", { name, exact: true })).toBeVisible();
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
  await page.screenshot({ path: shot("output/navigation-mobile.png") });
  await menu.getByRole("link", { name: "JLPT", exact: true }).click();
  await expect(page).toHaveURL(/#jlpt$/);
  await expect(menu).toBeHidden();
  for (const width of [375, 320]) {
    await page.setViewportSize({ width, height: 1000 });
    await fits(page);
    for (const element of await tabs.locator("a,button").all()) {
      const box = await element.boundingBox();
      expect(box?.width).toBeGreaterThanOrEqual(44);
      expect(box?.height).toBeGreaterThanOrEqual(44);
    }
  }
  await tabs.getByRole("button", { name: /More/ }).click();
  await menu.getByRole("link", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Night post", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await tabs.getByRole("button", { name: /More/ }).click();
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
});

test("the first page is typed in the same machine as Today", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Every word, a little closer.",
    }),
  ).toBeVisible();
  const machine = await page.locator(".tw-stage").elementHandle();
  await page.getByRole("button", { name: "Start without an account" }).click();
  await page.getByLabel("What should Violetto call you?").fill("Mika");
  await page.getByRole("button", { name: "Open my first letter" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Your letter is waiting." }),
  ).toBeVisible();
  // Not a new machine: the camera only drew back from the sheet.
  expect(await machine!.evaluate((el) => el.isConnected)).toBe(true);
});
