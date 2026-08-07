import type { ActionState } from "@/lib/types";

// ---------------------------------------------------------------------------
// Visual + wording for each action state, in one place so every card is
// consistent. Class strings are written out in full (not built by string
// concatenation) so Tailwind can see and keep them.
// ---------------------------------------------------------------------------

export interface ActionStateStyle {
  /** Human label shown on the badge. */
  label: string;
  /** One-line meaning, shown under the badge. */
  blurb: string;
  /** Tailwind classes for the coloured badge. */
  badgeClasses: string;
  /** Tailwind classes for the card's left accent stripe. */
  accentClasses: string;
}

export const ACTION_STATE_STYLES: Record<ActionState, ActionStateStyle> = {
  READINESS: {
    label: "READINESS",
    blurb: "Forecast below trigger — pre-position only, no briefs sent.",
    badgeClasses:
      "bg-blue-100 text-blue-800 border border-blue-300 dark:bg-blue-950 dark:text-blue-200 dark:border-blue-800",
    accentClasses: "bg-blue-400 dark:bg-blue-600",
  },
  ACTIVATE: {
    label: "ACTIVATE",
    blurb: "Above trigger — full response pipeline runs.",
    badgeClasses:
      "bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-950 dark:text-amber-200 dark:border-amber-800",
    accentClasses: "bg-amber-400 dark:bg-amber-600",
  },
  ESCALATE: {
    label: "ESCALATE",
    blurb: "Above trigger + severity modifiers — adds national escalation.",
    badgeClasses:
      "bg-red-100 text-red-900 border border-red-300 dark:bg-red-950 dark:text-red-200 dark:border-red-800",
    accentClasses: "bg-red-500 dark:bg-red-600",
  },
  STOOD_DOWN: {
    label: "STOOD-DOWN",
    blurb: "Forecast receded — logged reason and timestamp.",
    badgeClasses:
      "bg-neutral-200 text-neutral-700 border border-neutral-300 dark:bg-neutral-800 dark:text-neutral-300 dark:border-neutral-700",
    accentClasses: "bg-neutral-400 dark:bg-neutral-600",
  },
};
