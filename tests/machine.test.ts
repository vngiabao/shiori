import { describe, expect, it } from "vitest";
import {
  camera,
  isLow,
  KEY_X,
  keyFor,
  PAPER_LEFT,
  PAPER_RIGHT,
  partAt,
  type Pose,
} from "../src/machine/geometry";

const sizes: [number, number][] = [
  [320, 568],
  [390, 844],
  [768, 1024],
  [820, 1180],
  [969, 726],
  [1024, 768],
  [1366, 650],
  [1366, 768],
  [1920, 1000],
  [2560, 1300],
  [1280, 480],
  [1920, 650],
  [740, 530],
  [667, 375],
];
const poses: Pose[] = ["arrive", "kana", "work", "page", "day"];

describe("the camera", () => {
  for (const [W, H] of sizes)
    for (const pose of poses)
      it(`keeps the sheet on the paper and in the window: ${pose} at ${W}x${H}`, () => {
        const { sheet, stage, bar, figure, phone } = camera(pose, W, H);
        const paperLeft = stage.x + stage.scale * stage.width * PAPER_LEFT;
        const paperRight = stage.x + stage.scale * stage.width * PAPER_RIGHT;
        expect(sheet.left).toBeGreaterThanOrEqual(Math.max(0, paperLeft));
        expect(sheet.left + sheet.width).toBeLessThanOrEqual(
          Math.min(W, paperRight) + 1,
        );
        expect(sheet.top).toBeGreaterThanOrEqual(bar);
        expect(sheet.top + sheet.height).toBeLessThanOrEqual(H);
        expect(sheet.height).toBeGreaterThan(100);
        // The painting always reaches the bar and both sides of the window.
        if (!phone) expect(stage.y).toBeLessThanOrEqual(bar + 0.01);
        expect(stage.x).toBeLessThanOrEqual(0);
        expect(stage.x + stage.scale * stage.width).toBeGreaterThanOrEqual(W);
        if (figure) {
          expect(figure.x).toBeLessThan(W);
          expect(figure.y - figure.height).toBeGreaterThan(0);
        }
      });
  it("puts the paper's middle in the window's middle", () => {
    for (const [W, H] of sizes) {
      const { stage } = camera("arrive", W, H);
      const middle =
        stage.x + stage.width * ((PAPER_LEFT + PAPER_RIGHT) / 2) * stage.scale;
      expect(Math.abs(middle - W / 2)).toBeLessThan(W * 0.02);
    }
  });
});

describe("short windows", () => {
  it("never leave a question less paper than it needs", () => {
    for (let W = 320; W <= 2600; W += 40)
      for (let H = 360; H <= 1400; H += 20) {
        const { sheet, low } = camera("kana", W, H);
        expect(low).toBe(isLow(W, H));
        if (!low) expect(sheet.height - sheet.print).toBeGreaterThan(100);
      }
  });
  it("keep the painted keys at every supported window size", () => {
    for (const [W, H] of [
      [1366, 650],
      [1920, 880],
      [2560, 1180],
      [390, 844],
      [375, 667],
    ])
      expect(isLow(W, H)).toBe(false);
  });
});

describe("the painted parts", () => {
  it("knows every answer key, the bell and the lever", () => {
    for (const x of KEY_X)
      expect(partAt(x, 0.917)).toMatchObject({ kind: "key" });
    expect(partAt(0.2016, 0.42)).toEqual({ kind: "bell" });
    expect(partAt(0.05, 0.5)).toEqual({ kind: "lever" });
    expect(partAt(0.5, 0.2)).toBeNull();
  });
  it("gives every letter a key of its own row", () => {
    for (const c of "abcdefghijklmnopqrstuvwxyz ?1")
      expect(keyFor(c)).toMatchObject({ kind: "key" });
  });
});
