/* "Sound off" inside a lesson: listening becomes reading, nothing plays. It is
   a choice for this device, and it only applies while a lesson is open, so a
   Hear button on any other page always works. */
import { useSyncExternalStore } from "react";
const KEY = "shiori.lessonSound";
let open = 0;
const listeners = new Set<() => void>();
export function soundOff() {
  try {
    return localStorage.getItem(KEY) === "off";
  } catch {
    return false;
  }
}
export function setSoundOff(off: boolean) {
  try {
    localStorage.setItem(KEY, off ? "off" : "on");
  } catch {
    /* private mode: sound stays on */
  }
  listeners.forEach((l) => l());
}
export const useSoundOff = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    soundOff,
    () => false,
  );
/** Marks a lesson as open; returns the way to close it. */
export function lessonOpen() {
  open++;
  return () => void open--;
}
export const muted = () => open > 0 && soundOff();
