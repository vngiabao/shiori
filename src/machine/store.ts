/* The machine stays on screen while Today and the lesson change around it.
   Whoever is on the sheet says here what the machine should show; the machine
   listens. Kept outside React state so a key press never re-renders the page. */
import { gsap } from "gsap";
import { useLayoutEffect, useSyncExternalStore } from "react";
import type { Pose as Drawing } from "../components";
import type { Reaction } from "../persona";
import type { Pose } from "./geometry";

export type Keys = {
  labels: string[];
  /** Keys that carry kana read as Japanese; keys that carry sounds do not. */
  japanese: boolean;
  /** Crossed out after a miss. */
  out: number[];
  /** The right key: lifted when help is asked for, green once answered. */
  lift: number | null;
  hit: number | null;
  /** Taking an answer now. Otherwise the keys only click. */
  live: boolean;
  press: (index: number) => void;
};
export type Desk = {
  pose: Pose;
  keys: Keys | null;
  /** Letters shown on the resting keys: the last ones learned. */
  resting: string[];
  drawing: Drawing;
  /** Which of her lines is written beside her. */
  line: Reaction | null;
  /** A finished page is in front: the machine rests. */
  held: boolean;
  /** Pressing Violetto. */
  greet: () => void;
};
let desk: Desk = {
  pose: "arrive",
  keys: null,
  resting: [],
  drawing: "wave",
  line: null,
  held: false,
  greet: () => undefined,
};
const listeners = new Set<() => void>();
const same = (a: unknown, b: unknown) =>
  a === b || JSON.stringify(a) === JSON.stringify(b);
export function setDesk(next: Partial<Desk>) {
  const changed = (Object.keys(next) as (keyof Desk)[]).some((k) =>
    k === "keys" || k === "greet"
      ? desk[k] !== next[k]
      : !same(desk[k], next[k]),
  );
  if (!changed) return;
  desk = { ...desk, ...next };
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useDesk = () =>
  useSyncExternalStore(
    subscribe,
    () => desk,
    () => desk,
  );
/** Say what the machine shows while this component is on the sheet. */
export function useDeskState(next: Partial<Desk>) {
  useLayoutEffect(() => setDesk(next));
}

/* Moving parts. The machine registers its elements; anything may strike. */
export const still = () =>
  typeof window === "undefined" ||
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;
type Parts = { arm: HTMLElement; ribbons: HTMLElement[]; press: HTMLElement };
let parts: Parts | null = null;
export const registerParts = (p: Parts | null) => {
  parts = p;
};
/** One type bar swings up, taps the ribbon and falls back. */
export function strike() {
  if (!parts || still()) return;
  const { arm, ribbons } = parts;
  gsap.killTweensOf([arm, ...ribbons]);
  gsap
    .timeline()
    .set(arm, { visibility: "visible", yPercent: 70 })
    .to(arm, { yPercent: 0, duration: 0.045, ease: "none" })
    .to(ribbons, { y: -6, duration: 0.045 }, 0)
    .to(arm, { yPercent: 75, duration: 0.09, ease: "power3.out" })
    .to(ribbons, { y: 0, duration: 0.09 }, "<")
    .set(arm, { visibility: "hidden" });
}
/** A painted key dips under the finger. */
export function dip(x: number, y: number) {
  if (!parts) return;
  const place = { left: `${x * 100}%`, top: `${y * 100}%` };
  gsap.fromTo(
    parts.press,
    { ...place, opacity: 0.75 },
    {
      ...place,
      opacity: 0,
      duration: still() ? 0 : 0.24,
      ease: "power3.out",
      overwrite: true,
    },
  );
}
/** The ribbon rides a voice for as long as somebody is speaking. */
export function talking(on: boolean) {
  if (!parts || still()) return;
  gsap.killTweensOf(parts.ribbons);
  if (on)
    gsap.fromTo(
      parts.ribbons,
      { y: 0 },
      { y: -5, duration: 0.11, repeat: -1, yoyo: true, ease: "sine.inOut" },
    );
  else gsap.to(parts.ribbons, { y: 0, duration: 0.12 });
}
