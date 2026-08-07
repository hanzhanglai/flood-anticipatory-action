import type { Province } from "@/lib/types";

// ---------------------------------------------------------------------------
// PREY VENG — position 4 in Mekong flow (most downstream of the four)
//
// Calibrated to demonstrate the READINESS state: the forecast is BELOW the
// trigger, so no briefs are sent — the province only pre-positions.
//
// Note the honesty of the design's hard rule here: Prey Veng has the second-
// largest population of our four (1,057,720, above the P75 modifier) and a
// non-trivial disease
// baseline, yet it stays in READINESS. Severity modifiers only ever escalate an
// ALREADY-triggered response; with the flood forecast below trigger, nothing
// escalates. This is the "flood tool, not a disease tool" rule in action.
//
// EVERY FIELD BELOW IS SIMULATED (see the source tags).
// ---------------------------------------------------------------------------

export const preyVeng: Province = {
  id: "prey-veng",
  name: "Prey Veng",
  mekongFlowOrder: 4,
  population: 1_057_720, // REAL — Cambodia 2019 census. Above the P75 modifier, but irrelevant while below trigger.
  attackRateBaseline: 0.019, // 1.9%

  flood: {
    forecastProbability: 0.42, // BELOW the 0.60 trigger — stays in readiness
    forecastWaterLevelM: 9.1,
    leadTimeHours: 120,
    // Enriched signal (SIMULATED). Roughly stable across cycles (0.40 -> 0.42).
    exceedanceThreshold: "danger level, 10.0 m at Prey Veng gauge",
    forecastHorizonHours: 168,
    issuedAt: "2026-08-05T06:00:00+07:00",
    previousProbability: 0.4,
    previousIssuedAt: "2026-08-04T18:00:00+07:00",
    ensembleMembersTotal: 50,
    ensembleMembersExceeding: 21, // 21/50 = 0.42
    modelSource: "MRC ensemble hydrological forecast (GloFAS-style)",
    source: "SIMULATED",
  },

  stock: {
    whoDiarrhoealKits: 70,
    washSupplyLitres: 240_000,
    rdts: 500,
    source: "SIMULATED",
  },
  // Tier is computed in lib/tier.ts. Forecast is below trigger, so it computes
  // to READINESS and the modifiers are never evaluated.
};
