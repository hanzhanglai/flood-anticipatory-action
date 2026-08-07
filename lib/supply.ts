import type { Province } from "@/lib/types";
import type { TierComputation } from "@/lib/tier";

// ===========================================================================
// [calculated] SUPPLY + BUDGET MATH
//
// Deterministic. Applies published standards to a triggered province's figures.
// The Claude API is not involved — these numbers must be reproducible from the
// same inputs every time, because every brief and the budget PDF depend on them.
//
// ---------------------------------------------------------------------------
// NO CIRCULAR LOGIC (read this before touching the tier):
//   tier  ->  assumed attack rate  ->  expected cases  ->  required supplies
//         ->  current-vs-required GAP
// The gap is the LAST thing computed. It is an OUTPUT of the tier and must NEVER
// feed back into it. CLAUDE.md calls "supply short" a Kratie factor, but supply
// is computed downstream of the tier, so treating it as a severity modifier
// would close a loop (tier -> cases -> gap -> modifier count -> tier). The tier
// is computed from forecast signals only (lib/tier.ts). Do not wire the gap in.
// ---------------------------------------------------------------------------
//
// Every threshold/rate/unit-cost here is a published-style PLACEHOLDER and is
// labelled as such in the UI (PLACEHOLDER — REQUIRES VALIDATION).
// ===========================================================================

// --- Published standards (fixed methods, not placeholders) -----------------
const SEVERE_FRACTION = 0.2; // WHO: 20% of expected cases are severe
const MODERATE_FRACTION = 0.8; // WHO: 80% moderate
const CASES_PER_WHO_KIT = 100; // WHO kit/module unit = per 100 cases
const SPHERE_WASH_L_PER_PERSON_DAY = 15; // Sphere WASH minimum

// --- Planning assumptions (PLACEHOLDER — REQUIRES VALIDATION) ---------------

/**
 * Assumed attack rate used for planning, scaled by tier: a higher tier assumes
 * a higher share of the population falls ill, so it pulls more supplies and a
 * bigger budget. These are planning placeholders, NOT the historical baseline
 * (which is a separate input to the tier). PLACEHOLDER — REQUIRES VALIDATION.
 */
const ASSUMED_ATTACK_RATE_BY_TIER: Record<"ACTIVATE" | "ESCALATE", number> = {
  ACTIVATE: 0.02, // 2% of the province population, assumed
  ESCALATE: 0.03, // 3% — higher tier, higher assumed illness
};

/** How many days of WASH supply the response plans for. PLACEHOLDER. */
const WASH_PLANNING_DAYS = 14;

/** RDTs allocated per WHO kit for sentinel-site surveillance. PLACEHOLDER. */
const RDTS_PER_WHO_KIT = 50;

// --- Unit costs, USD (PLACEHOLDER — REQUIRES VALIDATION) --------------------
const COST_PER_WHO_KIT_USD = 2250;
const COST_PER_WASH_LITRE_USD = 0.03;
const COST_PER_RDT_USD = 1.2;
const COST_TRANSPORT_PER_KIT_USD = 180;
const CONTINGENCY_FRACTION = 0.1; // 10% contingency on the subtotal

/** Year used in the shared reference number. PLACEHOLDER (demo constant). */
const REFERENCE_YEAR = 2026;

// ---------------------------------------------------------------------------
// CASELOAD BASIS — carried as data, not left as a comment.
//
// We have no affected-area population, so the caseload calculation substitutes
// province_total_population. A flood hits riverine communes, not a whole
// province, so every figure derived from this (expected cases, kits, WASH,
// budget) is an UPPER BOUND — plausibly an order of magnitude above real need.
// This string travels with the plan so every brief can display the basis with
// each figure, not bury it in one footnote.
// ---------------------------------------------------------------------------
export const CASELOAD_BASIS =
  "province_total_population (upper bound — affected-area population unavailable)";

/**
 * The production integration path that would REMOVE the substitution — named
 * the way the MRC telemetry feed is named. Affected-area population would come
 * from flood-extent modelling intersected with a population raster.
 */
export const AFFECTED_AREA_PRODUCTION_PATH =
  "Production: affected-area population from flood-extent modelling intersected with a population raster (e.g. WorldPop). Until then, province total is substituted as an upper bound.";

/**
 * Note specific to WASH: Sphere specifies 15 L/person/day for the AFFECTED
 * population. With that unavailable, we apply it to the projected caseload — a
 * further substitution beyond the population one, so the WASH figure is not
 * "Sphere as published" either.
 */
export const WASH_BASIS_NOTE =
  "WASH applies Sphere's 15 L/person/day to the projected caseload, not to an affected population — a substituted basis, not Sphere as published.";

/** One line of the itemized budget. */
export interface BudgetLine {
  label: string;
  /** The quantity being procured (gap), for display. */
  quantityLabel: string;
  amountUsd: number;
}

/** The full deterministic supply + budget plan for one triggered province. */
export interface SupplyPlan {
  /** The assumed planning attack rate used (fraction), a PLACEHOLDER. */
  assumedAttackRate: number;

  // Caseload (province-wide planning estimate — NOT an affected-area figure).
  expectedCases: number;
  severeCases: number;
  moderateCases: number;

  // WHO diarrhoeal kits (per-100-cases modules).
  whoKitsRequired: number;
  whoKitsOnHand: number;
  whoKitsGap: number;

  // WASH (Sphere), in litres of treatment capacity.
  washLitresRequired: number;
  washLitresOnHand: number;
  washLitresGap: number;

  // Surveillance RDTs.
  rdtsRequired: number;
  rdtsOnHand: number;
  rdtsGap: number;

  // Budget — procures the GAP (what is not already on hand).
  budgetLines: BudgetLine[];
  budgetSubtotalUsd: number;
  budgetContingencyUsd: number;
  budgetTotalUsd: number;

  /** Dispatch deadline in hours (tied to the forecast lead time). */
  dispatchDeadlineHours: number;

  /** The one shared reference number every artifact carries. */
  referenceNumber: string;

  /**
   * The named basis of the caseload calculation. Every figure derived from
   * expected cases (kits, WASH, RDTs, budget) rests on this and must display it.
   */
  caseloadBasis: string;
}

/** Short province code for the reference number, e.g. "kratie" -> "KRA". */
function provinceCode(province: Province): string {
  return province.id.replace(/[^a-z]/gi, "").slice(0, 3).toUpperCase();
}

/**
 * Compute the supply + budget plan for a TRIGGERED province.
 * Returns null for a non-triggered province (no supplies are planned — the
 * pipeline sends no briefs below the trigger).
 */
export function computeSupplyPlan(
  province: Province,
  tier: TierComputation,
): SupplyPlan | null {
  if (tier.state !== "ACTIVATE" && tier.state !== "ESCALATE") return null;

  const assumedAttackRate = ASSUMED_ATTACK_RATE_BY_TIER[tier.state];

  // WHO cholera/diarrhoeal method. Note: province TOTAL population is the
  // planning base — we have no affected-area subset, so this is an explicitly
  // province-wide planning estimate, never an affected-zone count.
  const expectedCases = Math.round(province.population * assumedAttackRate);
  const severeCases = Math.round(expectedCases * SEVERE_FRACTION);
  const moderateCases = expectedCases - severeCases; // remainder = 80%

  const whoKitsRequired = Math.ceil(expectedCases / CASES_PER_WHO_KIT);
  const whoKitsOnHand = province.stock.whoDiarrhoealKits;
  const whoKitsGap = Math.max(0, whoKitsRequired - whoKitsOnHand);

  // WASH sized to the projected caseload over the planning window. This uses
  // expected cases (a computed planning figure), NOT an affected-area
  // population — so it does not depend on data we don't have.
  const washLitresRequired =
    expectedCases * SPHERE_WASH_L_PER_PERSON_DAY * WASH_PLANNING_DAYS;
  const washLitresOnHand = province.stock.washSupplyLitres;
  const washLitresGap = Math.max(0, washLitresRequired - washLitresOnHand);

  const rdtsRequired = whoKitsRequired * RDTS_PER_WHO_KIT;
  const rdtsOnHand = province.stock.rdts;
  const rdtsGap = Math.max(0, rdtsRequired - rdtsOnHand);

  // Budget procures the GAP (on-hand stock is already paid for).
  const kitsCost = whoKitsGap * COST_PER_WHO_KIT_USD;
  const washCost = washLitresGap * COST_PER_WASH_LITRE_USD;
  const rdtCost = rdtsGap * COST_PER_RDT_USD;
  const transportCost = whoKitsGap * COST_TRANSPORT_PER_KIT_USD;

  const budgetLines: BudgetLine[] = [
    {
      label: "WHO diarrhoeal kits",
      quantityLabel: `${whoKitsGap} kits`,
      amountUsd: kitsCost,
    },
    {
      label: "WASH supplies",
      quantityLabel: `${washLitresGap.toLocaleString("en-US")} L`,
      amountUsd: washCost,
    },
    {
      label: "Transport",
      quantityLabel: `${whoKitsGap} kits dispatched`,
      amountUsd: transportCost,
    },
    {
      label: "Surveillance RDTs",
      quantityLabel: `${rdtsGap} tests`,
      amountUsd: rdtCost,
    },
  ];

  const budgetSubtotalUsd = budgetLines.reduce((s, l) => s + l.amountUsd, 0);
  const budgetContingencyUsd = budgetSubtotalUsd * CONTINGENCY_FRACTION;
  const budgetTotalUsd = budgetSubtotalUsd + budgetContingencyUsd;

  const referenceNumber = `FAA-${REFERENCE_YEAR}-${provinceCode(province)}-${String(
    province.mekongFlowOrder,
  ).padStart(3, "0")}`;

  return {
    assumedAttackRate,
    expectedCases,
    severeCases,
    moderateCases,
    whoKitsRequired,
    whoKitsOnHand,
    whoKitsGap,
    washLitresRequired,
    washLitresOnHand,
    washLitresGap,
    rdtsRequired,
    rdtsOnHand,
    rdtsGap,
    budgetLines,
    budgetSubtotalUsd,
    budgetContingencyUsd,
    budgetTotalUsd,
    dispatchDeadlineHours: province.flood.leadTimeHours,
    referenceNumber,
    caseloadBasis: CASELOAD_BASIS,
  };
}

/** Exposed so the UI can show the assumed-rate table with its PLACEHOLDER tag. */
export const ASSUMED_ATTACK_RATES = ASSUMED_ATTACK_RATE_BY_TIER;
export const SUPPLY_CONSTANTS = {
  SEVERE_FRACTION,
  MODERATE_FRACTION,
  CASES_PER_WHO_KIT,
  SPHERE_WASH_L_PER_PERSON_DAY,
  WASH_PLANNING_DAYS,
  RDTS_PER_WHO_KIT,
  COST_PER_WHO_KIT_USD,
  COST_PER_WASH_LITRE_USD,
  COST_PER_RDT_USD,
  COST_TRANSPORT_PER_KIT_USD,
  CONTINGENCY_FRACTION,
  REFERENCE_YEAR,
};
