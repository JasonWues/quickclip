import { LayoutAnimation, reduceMotion } from "nsh";

/** App-wide motion tokens matching DESIGN.md. */
export const MOTION = {
  instant: 120,
  fast: 180,
  base: 240,
  slow: 320,
  pressScale: 0.97,
  iconPressScale: 0.95,
  popupScale: 0.96,
  popupDistance: 4,
} as const;

/** Shared Tailwind transition utilities using motion tokens. */
export const TRANSITION_COLOR =
  "transition-colors duration-150 ease-out motion-reduce:transition-none";

export const TRANSITION_BUTTON =
  "transition duration-150 ease-out active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100";

export const TRANSITION_ICON_BUTTON =
  "transition duration-150 ease-out active:scale-[0.95] motion-reduce:transition-none motion-reduce:active:scale-100";

/** Shared focus-visible ring drawn outside the control border. */
export const FOCUS_RING =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** Shared popup surface for Menu, Select, Popover, and Tooltip. */
export const POPUP_SURFACE =
  "rounded-(--radius) border border-border bg-popover p-1 shadow-lg transition duration-150 ease-out motion-reduce:transition-none";

export const POPUP_STARTING = "opacity-0 scale-95 -translate-y-1";
export const POPUP_ENDING = "opacity-0 scale-95 -translate-y-1 duration-100 ease-in";

/** Triggers a native layout animation for user-initiated structural changes when motion is allowed. */
export function animateLayout(duration = MOTION.fast) {
  if (reduceMotion()) return;
  LayoutAnimation.configureNext({
    duration,
    create: { type: "easeInEaseOut", property: "opacity", duration },
    update: { type: "easeInEaseOut", duration },
    delete: { type: "easeInEaseOut", property: "opacity", duration: MOTION.instant },
  });
}
