import type { Province } from "@/lib/types";

// ---------------------------------------------------------------------------
// KAMPONG CHAM — position 3 in Mekong flow
//
// Population is a VERIFIABLE REAL-WORLD FIGURE and is set to the real value:
// 899,791 (Cambodia 2019 General Population Census, for the present-day
// province). Note the administrative history: until the 2013–14 split that
// carved out Tboung Khmum province, "Kampong Cham" was a combined region of
// roughly 1.7–1.8 million. Tboung Khmum is now its own province and is not one
// of our four, so the honest figure for today's Kampong Cham is ~900,000.
//
// WHERE THE STATE LANDS (computed, not hand-picked):
//   - Forecast probability 0.72 is above the 0.60 trigger -> triggered.
//   - Real population 899,791 sits EXACTLY on the population severity modifier
//     (the 75th percentile of all 2019-census provinces = 899,791), so with the
//     ">=" convention it trips. That is the ONLY modifier tripped here.
//   - Disease baseline (1.5% < 2.0%) and lead time (60h > 48h) do not trip.
// One tripped modifier, and the settled counting rule (DECISIONS.md #006) maps
// 0-or-1 modifiers to ACTIVATE. So this province computes to ACTIVATE — a clean
// case, resolving the "marginal ESCALATE" question left open in Session 1.
// (It remains the single most marginal case: it is the province that defines
// P75, so it trips that one modifier by a margin of zero.)
//
// The earlier value here (760,000) was NOT a simulated number — it was this
// real figure bent DOWN below the (then 800,000) line to force a "clean
// ACTIVATE" demo. That contradicted the data-provenance principle. The fix was
// to restore the real population AND set the threshold by rule — never to move
// the population to hit a desired state.
//
// (Forecast signal and inventory below remain SIMULATED — those are the
// simulated feeds, not verifiable real-world facts. See the source tags.)
// ---------------------------------------------------------------------------

export const kampongCham: Province = {
  id: "kampong-cham",
  name: "Kampong Cham",
  mekongFlowOrder: 3,
  population: 899_791, // REAL — Cambodia 2019 census (present-day province)
  attackRateBaseline: 0.015, // 1.5% — simulated historical baseline

  flood: {
    forecastProbability: 0.72, // above the 0.60 trigger
    forecastWaterLevelM: 15.8,
    leadTimeHours: 60, // above the 48h urgency modifier
    // Enriched signal (SIMULATED). Roughly stable across cycles (0.71 -> 0.72).
    exceedanceThreshold: "danger level, 15.0 m at Kampong Cham gauge",
    forecastHorizonHours: 96,
    issuedAt: "2026-08-05T06:00:00+07:00",
    previousProbability: 0.71,
    previousIssuedAt: "2026-08-04T18:00:00+07:00",
    ensembleMembersTotal: 50,
    ensembleMembersExceeding: 36, // 36/50 = 0.72
    modelSource: "MRC ensemble hydrological forecast (GloFAS-style)",
    source: "SIMULATED",
  },

  stock: {
    whoDiarrhoealKits: 95,
    washSupplyLitres: 300_000,
    rdts: 620,
    source: "SIMULATED",
  },

  // Tier is computed in lib/tier.ts. This province trips exactly ONE severity
  // modifier (population, sitting exactly on the P75 line). Under the settled
  // counting rule (DECISIONS.md #006), one modifier => ACTIVATE. So the earlier
  // "marginal ESCALATE" reading is resolved: it computes to ACTIVATE.
};
