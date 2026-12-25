import { useEffect, useRef } from "react";

const named = (e: Element) => e.getAttribute("aria-label") ?? e.textContent;
const pressable = () => [
  ...document.querySelectorAll<HTMLElement>("#main-content :is(button, a)"),
];

/** When a view is replaced, whatever had the focus goes with it and the
 *  keyboard would start again from the top of the window. This sends it to the
 *  new view's heading, or, on leaving a lesson, back to what opened it. A view
 *  that places the focus itself is left alone. */
export function useViewFocus(view: string | null) {
  const last = useRef<string | null>(null);
  const opener = useRef<{ name: string | null; nth: number } | null>(null);
  useEffect(() => {
    const pressed = (e: MouseEvent) => {
      const target = (e.target as Element).closest?.("#main-content button");
      if (!target || target.closest(".tw-lesson")) return;
      const same = pressable().filter((x) => named(x) === named(target));
      opener.current = {
        name: named(target),
        nth: same.indexOf(target as HTMLElement),
      };
    };
    document.addEventListener("click", pressed, true);
    return () => document.removeEventListener("click", pressed, true);
  }, []);
  useEffect(() => {
    const from = last.current;
    last.current = view;
    if (!view || !from || from === view) return;
    const back = from === "lesson" ? opener.current : null;
    let tries = 0;
    // The view may still be loading its lessons: wait for it a little.
    const timer = window.setInterval(() => {
      if (++tries > 30 || document.activeElement !== document.body)
        return clearInterval(timer);
      const h1 = document.querySelector<HTMLElement>("#main-content h1");
      const place =
        (back && pressable().filter((x) => named(x) === back.name)[back.nth]) ||
        h1;
      if (!place || !h1) return;
      if (place === h1 && !h1.hasAttribute("tabindex")) h1.tabIndex = -1;
      place.focus({ preventScroll: place === h1 });
      clearInterval(timer);
    }, 60);
    return () => clearInterval(timer);
  }, [view]);
}
