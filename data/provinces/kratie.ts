import type { Province } from "@/lib/types";

// ---------------------------------------------------------------------------
// KRATIE — position 2 in Mekong flow
//
// Calibrated to demonstrate the ESCALATE state. Three things line up:
//   1. Forecast probability 0.88 is WELL above the 0.60 trigger.
//   2. Historical disease baseline 0.026 is above the 0.02 escalation modifier
//      (the same flood is expected to cause more illness here) — remember this
//      can only ESCALATE an already-triggered response, never trigger one.
//   3. Lead time 30h is at/under the 48h urgency modifier (little time to move
//      supplies before roads close).
// On top of that, on-hand kits are deliberately LOW relative to a province this
// size — the "supply short" condition that makes escalation to national-level
// options relevant. (The required-vs-on-hand calculation itself is Session 3.)
//
// EVERY FIELD BELOW IS SIMULATED (see the source tags).
// ---------------------------------------------------------------------------

export const kratie: Province = {
  id: "kratie",
  name: "Kratie",
  mekongFlowOrder: 2,
  population: 374_755, // REAL — Cambodia 2019 census (below the P75 modifier)
  attackRateBaseline: 0.026, // 2.6% — above the 0.02 escalation modifier

  flood: {
    forecastProbability: 0.88, // well above the 0.60 trigger
    forecastWaterLevelM: 23.4,
    leadTimeHours: 30, // at/under the 48h urgency modifier
    // Enriched signal (SIMULATED). Rising across cycles (0.79 -> 0.88).
    exceedanceThreshold: "danger level, 22.5 m at Kratie gauge",
    forecastHorizonHours: 72,
    issuedAt: "2026-08-05T06:00:00+07:00",
    previousProbability: 0.79,
    previousIssuedAt: "2026-08-04T18:00:00+07:00",
    ensembleMembersTotal: 50,
    ensembleMembersExceeding: 44, // 44/50 = 0.88
    modelSource: "MRC ensemble hydrological forecast (GloFAS-style)",
    source: "SIMULATED",
  },

  stock: {
    whoDiarrhoealKits: 18, // deliberately short for a province this size
    washSupplyLitres: 60_000,
    rdts: 180,
    source: "SIMULATED",
  },
  // Tier is computed in lib/tier.ts. This province trips two severity modifiers
  // (disease baseline + short lead time), so it computes to ESCALATE.
};
