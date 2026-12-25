/* Where everything on the typewriter screen sits. One painting, five camera
   positions, all measured from the roller, so the paper, the painted keys and
   Violetto can never drift apart. Pure numbers: tested in tests/machine.test.ts. */

export type Pose = "arrive" | "kana" | "work" | "page" | "day";

/** In the painting (3840 x 2160): the roller line and the sheet's edges. */
export const ROLL = 0.5145;
export const PAPER_LEFT = 0.265;
export const PAPER_RIGHT = 0.732;
/** The five painted keys that take an answer. */
export const KEY_X = [0.3455, 0.4245, 0.5, 0.576, 0.654];
/** Every painted key, so any of them can be pressed for fun. */
const ROW_1 = [
  0.157, 0.233, 0.309, 0.384, 0.458, 0.536, 0.6125, 0.688, 0.764, 0.835,
];
const ROW_2 = [
  0.096, 0.19, 0.272, 0.346, 0.425, 0.5, 0.5766, 0.6547, 0.736, 0.822,
];

export type Box = { left: number; top: number; width: number; height: number };
export type Layout = {
  pose: Pose;
  phone: boolean;
  /** Very short windows: answers become a list and the sheet scrolls. */
  low: boolean;
  /** The sheet fills the window's width, as on an upright tablet. */
  tall: boolean;
  bar: number;
  stage: { x: number; y: number; width: number; height: number; scale: number };
  sheet: Box & { print: number; type: number; shift: number };
  /** Violetto: her feet, and her height. */
  figure: { x: number; y: number; height: number } | null;
  words: { left: number; width: number; top?: number; bottom?: number } | null;
  /** The shade over the wall behind her words. */
  shade: { a: number; b: number; z: number } | null;
};

const clamp = (n: number, low: number, high: number) =>
  Math.min(high, Math.max(low, n));

const widthOf = (W: number, H: number) =>
  W < 761 ? W * 2.34 : Math.max(W, H * 1.7778);
/** Paper left above the roller when the whole keyboard is in view. */
const paperRoom = (W: number, H: number) =>
  H - widthOf(W, H) * 0.5625 * (1 - ROLL) - (W < 761 ? 54 : 64) - 8;
/** Windows too short for a question above the painted keys. The lesson and the
 *  camera ask the same thing, so they can't disagree. */
export const isLow = (W: number, H: number) =>
  H < 520 || paperRoom(W, H) < (W < 761 ? 226 : 200);

export function camera(
  pose: Pose,
  W: number,
  H: number,
  safe = 0,
  /** The finished page is in hand, so the phone's tabs are away. */
  held = false,
): Layout {
  const phone = W < 761;
  const low = isLow(W, H);
  const bar = phone ? 54 : 64;
  const tabs = 66 + safe;
  const width = widthOf(W, H);
  const height = width * 0.5625;
  const near = pose === "work" || pose === "page" || pose === "day" || low;
  let roll = H - height * (1 - ROLL);
  if (pose === "arrive" && phone && !held) roll -= tabs;
  if (pose === "kana" && phone) roll -= 8 + safe;
  if (near) roll = H - (phone ? 84 + safe : clamp(H * 0.215, 128, 270));
  // Long pages: the machine drops until only the roller's edge shows.
  if (pose === "page") roll = H - (phone ? 30 + safe : 58);
  if (pose === "day" && phone) roll = H - tabs - 18;
  if (near && low)
    roll =
      H -
      (phone && !held && (pose === "arrive" || pose === "day")
        ? tabs + 18
        : 56);
  // Close enough to read, and always tall enough to reach the bar.
  const scale =
    near && !phone ? Math.max(1.5, (roll - bar) / (height * ROLL)) : 1;
  const x = W / 2 - scale * width * (near ? 0.4985 : 0.5);
  const y = roll - scale * height * ROLL;
  const left = Math.max(0, x + scale * width * PAPER_LEFT);
  const right = Math.min(W, x + scale * width * PAPER_RIGHT);
  const pad = phone
    ? 20
    : near
      ? Math.min(96, (right - left) * 0.07)
      : (right - left) * 0.085;
  // Room at the right for Violetto while she works beside you.
  const beside =
    near && !phone && pose !== "day"
      ? low
        ? 110
        : clamp(W * 0.13, 180, 250)
      : 0;
  const sheetWidth = Math.min(
    pose === "day" ? 1700 : W > 2000 ? 1360 : 1120,
    right - left - pad * 2 - beside,
  );
  const top = bar + (near ? (phone ? 8 : 14) : 6);
  const kana = pose === "kana";
  const room = paperRoom(W, H);
  const print = kana
    ? phone
      ? 112
      : H < 760 || room < 264
        ? 88
        : 150
    : phone
      ? 60
      : H < 760
        ? 66
        : 92;
  const type = kana
    ? phone
      ? 96
      : H < 760 || room < 264
        ? 84
        : 136
    : phone
      ? 20
      : low
        ? 24
        : clamp(W * 0.023, 29, 50);
  const paperRight = x + scale * width * PAPER_RIGHT;
  let figure: Layout["figure"];
  if (phone)
    figure = near
      ? { height: W < 360 ? 70 : 92, x: W - (W < 360 ? 34 : 46), y: roll + 6 }
      : {
          height: kana ? 92 : H < 700 ? 84 : 100,
          x: W - 58,
          y: roll + 2,
        };
  else if (near)
    figure = {
      height: Math.min(220, H * 0.23),
      x: Math.min(W - 120, right - 92),
      y: roll + 10,
    };
  else {
    // Smaller on a short wall, so her words keep clear of her hair.
    const size = height * (H < 720 ? 0.165 : 0.24);
    figure = {
      height: size,
      x: Math.min(x + width * 0.877, W - size * 0.36 - 26),
      y: roll + height * 0.06,
    };
  }
  const tall = !phone && !near && W - paperRight < 150;
  if (tall) figure = { height: 132, x: W - 84, y: roll + 3 };
  if (pose === "day") figure = null;
  // Where the wall above her is short she stands a little smaller, so her line
  // keeps its romaji.
  if (figure && pose === "arrive" && !phone && !near && !tall) {
    const short = bar + 112 - (figure.y - figure.height);
    if (short > 0 && short <= figure.height * 0.16)
      figure = { ...figure, height: figure.height - short };
  }

  let words: Layout["words"] = null;
  if (figure) {
    const over = figure.y - figure.height;
    if (phone) {
      if (pose === "arrive" && H >= 700)
        words = { left: 20, top: bar + 10, width: W - 40 };
    } else if (near) {
      const wide = W > 2000 ? 300 : W < 1600 ? 206 : 235;
      if (W >= 1100 && !low)
        words = {
          left: Math.min(figure.x - 138, paperRight - 28 - wide),
          width: wide,
          bottom: H - over + 14,
        };
    } else if (tall) {
      if (pose === "arrive")
        words = { left: W - 262, width: 236, bottom: H - over + 10 };
    } else if (over - bar >= 72 && W - paperRight >= 250)
      words = {
        left: paperRight + 22,
        width: Math.min(W > 2000 ? 620 : 480, W - paperRight - 36),
        top: bar + 10,
      };
  }
  return {
    pose,
    phone,
    low,
    tall,
    bar,
    stage: { x, y, width, height, scale },
    sheet: {
      left: left + pad,
      top,
      width: sheetWidth,
      height: roll - bar - (near ? (phone ? 12 : 22) : kana ? 8 : 14),
      print,
      type,
      shift:
        (phone && !kana) || low
          ? 0
          : Math.round(W / 2 - (left + pad) - sheetWidth / 2),
    },
    figure,
    words,
    shade:
      !near && !phone && figure
        ? {
            a: bar - y,
            b: bar + (H < 720 ? 66 : 78) - y,
            z: figure.y - figure.height * 0.3 - y,
          }
        : null,
  };
}

export type Part =
  { kind: "bell" } | { kind: "lever" } | { kind: "key"; x: number; y: number };

/** Which painted part is under a point, as fractions of the painting. */
export function partAt(x: number, y: number): Part | null {
  if (Math.hypot((x - 0.2016) * 1.78, y - 0.42) < 0.075)
    return { kind: "bell" };
  if (x > 0.005 && x < 0.15 && y > 0.39 && y < 0.66) return { kind: "lever" };
  const [row, at] =
    Math.abs(y - 0.838) < 0.036
      ? [ROW_1, 0.836]
      : Math.abs(y - 0.917) < 0.04
        ? [ROW_2, 0.915]
        : [null, 0];
  if (!row) return null;
  const nearest = row.reduce((a, b) =>
    Math.abs(b - x) < Math.abs(a - x) ? b : a,
  );
  return Math.abs(nearest - x) < 0.035
    ? { kind: "key", x: nearest, y: at }
    : null;
}
/** A painted key for a letter typed on the learner's own keyboard. */
export function keyFor(letter: string): Part {
  const n = letter.toLowerCase().charCodeAt(0);
  return n % 2
    ? { kind: "key", x: ROW_1[n % 10], y: 0.836 }
    : { kind: "key", x: ROW_2[n % 10], y: 0.915 };
}

/** How finished ink is recorded on the page. */
export type Mark = "" | "pencil" | "fix" | "open";
export const markWord: Record<Mark, string> = {
  "": "on your own",
  pencil: "with help",
  fix: "corrected",
  open: "for review",
};
