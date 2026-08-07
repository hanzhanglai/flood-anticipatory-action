import type { Province, ActionState } from "@/lib/types";
import {
  TRIGGER_PROBABILITY,
  SEVERITY_MODIFIERS,
  ESCALATE_MIN_MODIFIERS,
  isAboveTrigger,
} from "@/config/thresholds";
import { formatNumber, formatPercent, formatPercent1dp } from "@/lib/format";

// ---------------------------------------------------------------------------
// DETERMINISTIC SEVERITY-TIER COMPUTATION  —  this is a [calculated] value.
//
// Given a province's signals, this returns its lifecycle state AND shows its
// work: which severity modifiers were evaluated, which tripped, and against
// which threshold. The UI renders that so a human can audit the calculation.
//
// The Claude API is NOT involved here and must never be. The tier drives kit
// counts, budgets, and deadlines downstream, so it has to be reproducible from
// the same inputs every time. (CLAUDE.md data-tier model; DECISIONS.md #006.)
//
// The rule, from config/thresholds.ts:
//   - a logged stand-down overrides everything            -> STOOD_DOWN
//   - forecast below trigger                              -> READINESS
//   - triggered, fewer than ESCALATE_MIN_MODIFIERS tripped -> ACTIVATE
//   - triggered, ESCALATE_MIN_MODIFIERS or more tripped    -> ESCALATE
// ---------------------------------------------------------------------------

/** The result of evaluating one severity modifier against a province. */
export interface ModifierEvaluation {
  key: "population" | "diseaseBaseline" | "leadTime";
  /** Human label, e.g. "Population". */
  label: string;
  /** Did this modifier trip? */
  tripped: boolean;
  /** The comparison shown to the reader, e.g. "899,791 ≥ 899,791". */
  comparison: string;
  /** One line on what tripping it means. */
  note: string;
}

/** The full, auditable result of computing a province's tier. */
export interface TierComputation {
  /** The final lifecycle state. */
  state: ActionState;
  /** True if the flood forecast crossed the trigger. */
  triggered: boolean;
  /** True if this province was stood down (a logged fact, overrides the rest). */
  stoodDown: boolean;
  /** How the forecast compares to the trigger, e.g. "88% ≥ 60%". */
  triggerComparison: string;
  /**
   * The three severity modifiers, each evaluated — but ONLY when triggered.
   * When not triggered, this is empty: the rule says modifiers are not even
   * evaluated below the trigger (and a high disease baseline must never be able
   * to trigger on its own — this is a flood tool).
   */
  modifiers: ModifierEvaluation[];
  /** How many modifiers tripped. */
  trippedCount: number;
  /** A plain-English summary of the whole calculation, for the UI. */
  summary: string;
}

/**
 * Compute a province's lifecycle state and the evidence behind it.
 * Pure function of the province data + config — no I/O, no AI.
 */
export function computeTier(province: Province): TierComputation {
  const prob = province.flood.forecastProbability;
  const triggered = isAboveTrigger(prob);
  const triggerComparison = `${formatPercent(prob)} ${
    triggered ? "≥" : "<"
  } ${formatPercent(TRIGGER_PROBABILITY)}`;

  // 1. Stand-down is a logged FACT and overrides any computation.
  if (province.standDown) {
    return {
      state: "STOOD_DOWN",
      triggered: false,
      stoodDown: true,
      triggerComparison,
      modifiers: [],
      trippedCount: 0,
      summary:
        "Stood down: the forecast receded and the stand-down was logged. No briefs sent.",
    };
  }

  // 2. Below the trigger -> READINESS. Modifiers are NOT evaluated.
  //    A high disease baseline alone can never trigger — this is a flood tool.
  if (!triggered) {
    return {
      state: "READINESS",
      triggered: false,
      stoodDown: false,
      triggerComparison,
      modifiers: [],
      trippedCount: 0,
      summary: `Forecast probability ${triggerComparison} — below trigger. Readiness only; severity modifiers are not evaluated.`,
    };
  }

  // 3. Triggered -> evaluate the three severity modifiers.
  const modifiers: ModifierEvaluation[] = [
    {
      key: "population",
      label: "Population",
      tripped:
        province.population >= SEVERITY_MODIFIERS.populationEscalationThreshold,
      comparison: `${formatNumber(province.population)} ${
        province.population >= SEVERITY_MODIFIERS.populationEscalationThreshold
          ? "≥"
          : "<"
      } ${formatNumber(SEVERITY_MODIFIERS.populationEscalationThreshold)}`,
      note: "More people exposed (threshold = 75th percentile of provinces).",
    },
    {
      key: "diseaseBaseline",
      label: "Disease baseline",
      tripped:
        province.attackRateBaseline >=
        SEVERITY_MODIFIERS.diseaseBaselineEscalationThreshold,
      comparison: `${formatPercent1dp(province.attackRateBaseline)} ${
        province.attackRateBaseline >=
        SEVERITY_MODIFIERS.diseaseBaselineEscalationThreshold
          ? "≥"
          : "<"
      } ${formatPercent1dp(
        SEVERITY_MODIFIERS.diseaseBaselineEscalationThreshold,
      )}`,
      note: "Same flood expected to cause more illness where the baseline is high.",
    },
    {
      key: "leadTime",
      label: "Lead time",
      tripped:
        province.flood.leadTimeHours <= SEVERITY_MODIFIERS.leadTimeUrgencyHours,
      comparison: `${formatNumber(province.flood.leadTimeHours)} h ${
        province.flood.leadTimeHours <= SEVERITY_MODIFIERS.leadTimeUrgencyHours
          ? "≤"
          : ">"
      } ${SEVERITY_MODIFIERS.leadTimeUrgencyHours} h`,
      note: "Less time to move supplies before roads close.",
    },
  ];

  const trippedCount = modifiers.filter((m) => m.tripped).length;
  const state: ActionState =
    trippedCount >= ESCALATE_MIN_MODIFIERS ? "ESCALATE" : "ACTIVATE";

  const trippedLabels = modifiers
    .filter((m) => m.tripped)
    .map((m) => m.label.toLowerCase());
  const summary =
    `Forecast probability ${triggerComparison} — triggered. ` +
    `${trippedCount} of 3 severity modifiers tripped` +
    (trippedLabels.length ? ` (${trippedLabels.join(", ")})` : "") +
    `. ${trippedCount >= ESCALATE_MIN_MODIFIERS ? "Two or more" : "Fewer than two"} → ${state}.`;

  return {
    state,
    triggered: true,
    stoodDown: false,
    triggerComparison,
    modifiers,
    trippedCount,
    summary,
  };
}
