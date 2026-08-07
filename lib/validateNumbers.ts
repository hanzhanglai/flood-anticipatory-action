import type { Province } from "@/lib/types";
import type { TierComputation } from "@/lib/tier";
import type { SupplyPlan } from "@/lib/supply";
import {
  TRIGGER_PROBABILITY,
  SEVERITY_MODIFIERS,
  ESCALATE_MIN_MODIFIERS,
} from "@/config/thresholds";
import { SUPPLY_CONSTANTS } from "@/lib/supply";

// ===========================================================================
// PROGRAMMATIC BOUNDARY ENFORCEMENT — the number validator.
//
// The system prompt tells the model not to invent or restate figures. That is
// necessary but not sufficient now that kit counts and budget totals sit in the
// model's context. So we ALSO check, in code: every number that appears in
// AI-generated text must match a known calculated or looked-up value. Any
// number that doesn't is FLAGGED and shown in the UI — never silently dropped.
//
// This catches fabrication (a made-up affected-area population, a rounded case
// count) that prompt instructions alone would miss.
// ===========================================================================

/** One number found in AI text that did not match any known value. */
export interface NumberFlag {
  /** Which AI field it appeared in, e.g. "phd.recommendation". */
  field: string;
  /** The exact text token, e.g. "5,000" or "12%". */
  token: string;
  /** Its parsed numeric value. */
  value: number;
}

/** The outcome of validating a batch of AI text fields. */
export interface ValidationResult {
  /** Numbers that did not match any known value. */
  flags: NumberFlag[];
  /** How many numeric tokens were checked in total. */
  checkedCount: number;
}

/**
 * Build the set of numbers the AI is allowed to mention: every looked-up and
 * calculated value for this province, the config thresholds and published
 * standard constants, and a small set of structural integers (0–9, 100) so
 * ordinary phrasing like "the four briefs" or "six kit modules" is not flagged.
 * Multi-digit fabrications are still caught, because e.g. 5000 never matches 5.
 */
function buildKnownValues(
  province: Province,
  tier: TierComputation,
  supply: SupplyPlan | null,
): number[] {
  const known: number[] = [];
  const add = (...vals: number[]) => known.push(...vals);
  // For a rate given as a fraction, also allow its percentage form (0.03 -> 3).
  const addRate = (frac: number) => add(frac, frac * 100);

  // Looked-up province signals.
  add(province.population);
  addRate(province.flood.forecastProbability);
  add(province.flood.forecastWaterLevelM);
  add(province.flood.leadTimeHours);
  addRate(province.attackRateBaseline);
  add(
    province.stock.whoDiarrhoealKits,
    province.stock.washSupplyLitres,
    province.stock.rdts,
  );

  // Config thresholds.
  addRate(TRIGGER_PROBABILITY);
  add(SEVERITY_MODIFIERS.populationEscalationThreshold);
  addRate(SEVERITY_MODIFIERS.diseaseBaselineEscalationThreshold);
  add(SEVERITY_MODIFIERS.leadTimeUrgencyHours, ESCALATE_MIN_MODIFIERS);

  // Published standard constants + planning placeholders.
  addRate(SUPPLY_CONSTANTS.SEVERE_FRACTION); // 0.2 / 20
  addRate(SUPPLY_CONSTANTS.MODERATE_FRACTION); // 0.8 / 80
  addRate(SUPPLY_CONSTANTS.CONTINGENCY_FRACTION); // 0.1 / 10
  add(
    SUPPLY_CONSTANTS.CASES_PER_WHO_KIT,
    SUPPLY_CONSTANTS.SPHERE_WASH_L_PER_PERSON_DAY,
    SUPPLY_CONSTANTS.WASH_PLANNING_DAYS,
    SUPPLY_CONSTANTS.RDTS_PER_WHO_KIT,
    SUPPLY_CONSTANTS.COST_PER_WHO_KIT_USD,
    SUPPLY_CONSTANTS.COST_PER_WASH_LITRE_USD,
    SUPPLY_CONSTANTS.COST_PER_RDT_USD,
    SUPPLY_CONSTANTS.COST_TRANSPORT_PER_KIT_USD,
    SUPPLY_CONSTANTS.REFERENCE_YEAR,
  );

  // Calculated supply + budget figures (if the province is triggered).
  if (supply) {
    addRate(supply.assumedAttackRate);
    add(
      supply.expectedCases,
      supply.severeCases,
      supply.moderateCases,
      supply.whoKitsRequired,
      supply.whoKitsOnHand,
      supply.whoKitsGap,
      supply.washLitresRequired,
      supply.washLitresOnHand,
      supply.washLitresGap,
      supply.rdtsRequired,
      supply.rdtsOnHand,
      supply.rdtsGap,
      supply.budgetSubtotalUsd,
      supply.budgetContingencyUsd,
      supply.budgetTotalUsd,
      supply.dispatchDeadlineHours,
      province.mekongFlowOrder, // appears in the reference number
    );
    for (const line of supply.budgetLines) add(line.amountUsd);
  }

  // Structural integers so ordinary phrasing isn't flagged. Single digits only,
  // so multi-digit fabrications (e.g. 5,000) are still caught.
  add(0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 100);

  return known;
}

/** Pull every number-looking token out of a string. */
function extractNumbers(text: string): { token: string; value: number }[] {
  const matches = text.match(/\$?\d[\d,]*(?:\.\d+)?%?/g) ?? [];
  return matches.map((token) => ({
    token,
    value: parseFloat(token.replace(/[$,%]/g, "")),
  }));
}

/** True if `value` matches any known value within a small tolerance. */
function isKnown(value: number, known: number[]): boolean {
  return known.some((k) => Math.abs(k - value) <= Math.max(0.01, Math.abs(k) * 1e-9));
}

/**
 * Validate a set of AI-authored text fields. Every field is `{ field, text }`.
 * Returns the numbers that did not match a known value.
 */
export function validateAiNumbers(
  fields: { field: string; text: string }[],
  province: Province,
  tier: TierComputation,
  supply: SupplyPlan | null,
): ValidationResult {
  const known = buildKnownValues(province, tier, supply);
  const flags: NumberFlag[] = [];
  let checkedCount = 0;

  for (const { field, text } of fields) {
    for (const { token, value } of extractNumbers(text)) {
      checkedCount += 1;
      if (Number.isNaN(value)) continue;
      if (!isKnown(value, known)) flags.push({ field, token, value });
    }
  }

  return { flags, checkedCount };
}
