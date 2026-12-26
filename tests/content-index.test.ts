import { expect, it } from "vitest";
import fs from "node:fs";
import { packs } from "../src/content";

it("keeps source-module course data identical to the validated authoring/audio aggregate", () => {
  const aggregate = JSON.parse(
    fs.readFileSync("src/generated/packs.json", "utf8"),
  );
  // Lines lent to words when the course loads aren't part of the source.
  const plain = packs.map((p) => ({
    ...p,
    words: p.words.map(({ scene: _, ...w }) => w),
  }));
  expect(plain).toEqual(aggregate);
  expect(new Set(packs.map((pack) => pack.id)).size).toBe(packs.length);
  expect(packs[0].id).toBe("first-post");
});
