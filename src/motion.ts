/* Shiori's motion: a few moments that should feel like events, built with
   GSAP. Everything here is skipped when the device asks for reduced motion.
   Entrances fade with opacity, never visibility, so content stays focusable
   and readable by screen readers while it moves,
   and nothing moves layout: transforms and opacity only. */
import { gsap } from "gsap";
import { useGSAP } from "@gsap/react";
import { useRef, type RefObject } from "react";

gsap.registerPlugin(useGSAP);

const still = () =>
  typeof window === "undefined" ||
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Library: each level's progress fills in from the left. */
export function usePathBoard(scope: RefObject<HTMLElement | null>) {
  useGSAP(
    () => {
      if (still() || !scope.current) return;
      gsap.from(gsap.utils.selector(scope)(".path-bar > span"), {
        scaleX: 0,
        transformOrigin: "0% 50%",
        duration: 0.8,
        stagger: 0.06,
        ease: "power3.out",
        delay: 0.15,
      });
    },
    { scope },
  );
}

/** Today's stamp lands on the week: pressed down onto the paper, then the
 *  cancellation ring inks in. It waits until the week is actually on screen,
 *  so the moment is seen. `start` runs as it lands (or at once under reduced
 *  motion), `impact` when the stamp meets the paper, `done` when it settles. */
export function useStampLanding(
  scope: RefObject<HTMLElement | null>,
  land: boolean,
  on: { start: () => void; impact: () => void; done: () => void },
) {
  const calls = useRef(on);
  calls.current = on;
  useGSAP(
    () => {
      if (!land || !scope.current) return;
      const q = gsap.utils.selector(scope);
      const stamp = q(".week-slot.is-today .week-stamp");
      const moving = !still() && stamp.length > 0;
      const tl = moving
        ? gsap
            .timeline({
              paused: true,
              onStart: () => calls.current.start(),
              onComplete: () => calls.current.done(),
            })
            // A breath after it scrolls into view, then the drop. Visible from
            // its first frame, so the press itself is seen.
            .addLabel("drop", 0.25)
            .fromTo(
              stamp,
              { opacity: 0 },
              { opacity: 1, duration: 0.12, ease: "power1.out" },
              "drop",
            )
            .from(
              stamp,
              {
                scale: 1.9,
                rotation: "-=14",
                y: -18,
                duration: 0.34,
                ease: "power4.in",
              },
              "drop",
            )
            .call(() => calls.current.impact(), undefined, "drop+=0.34")
            .to(stamp, { scale: 0.94, duration: 0.07, ease: "power1.out" })
            .to(stamp, { scale: 1, duration: 0.22, ease: "back.out(3)" })
            .from(
              q(".week-slot.is-today .week-cancel"),
              { opacity: 0, scale: 1.25, duration: 0.3, ease: "power2.out" },
              "-=0.12",
            )
        : null;
      const target =
        scope.current.querySelector(".week-stamps") ?? scope.current;
      const seen = new IntersectionObserver(
        (entries) => {
          if (!entries.some((e) => e.isIntersecting)) return;
          seen.disconnect();
          if (tl) tl.play();
          else {
            calls.current.start();
            calls.current.done();
          }
        },
        { threshold: 0.9 },
      );
      seen.observe(target);
      return () => seen.disconnect();
    },
    { scope, dependencies: [land] },
  );
}
