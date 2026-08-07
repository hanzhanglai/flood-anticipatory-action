import type { Province } from "@/lib/types";

// ---------------------------------------------------------------------------
// STUNG TRENG — position 1 in Mekong flow (most upstream of the four)
//
// Calibrated to demonstrate the STOOD_DOWN state: the forecast rose, then
// receded below the trigger, so the activation was stood down with a logged
// reason and timestamp.
//
// EVERY FIELD BELOW IS SIMULATED. In production the flood signal would come
// from the Mekong River Commission (MRC) telemetry feed and the stock from a
// real inventory system. The `source: "SIMULATED"` tags make that explicit.
// ---------------------------------------------------------------------------

export const stungTreng: Province = {
  id: "stung-treng",
  name: "Stung Treng",
  mekongFlowOrder: 1,
  population: 165_713, // REAL — Cambodia 2019 census
  // Moderate historical baseline. Note: even a high baseline could not have
  // triggered this province — and here the flood forecast has receded anyway.
  attackRateBaseline: 0.017, // 1.7% of population

  flood: {
    forecastProbability: 0.28, // BELOW the 0.60 trigger — the reason it stood down
    forecastWaterLevelM: 8.9,
    leadTimeHours: 96,
    // Enriched signal (SIMULATED). Previous cycle was 0.72; now 0.28 -> the
    // recede is observable across cycles, making STOOD_DOWN visible not just stored.
    exceedanceThreshold: "alarm level, 11.5 m at Stung Treng gauge",
    forecastHorizonHours: 120,
    issuedAt: "2026-08-05T06:00:00+07:00",
    previousProbability: 0.72,
    previousIssuedAt: "2026-08-04T18:00:00+07:00",
    ensembleMembersTotal: 50,
    ensembleMembersExceeding: 14, // 14/50 = 0.28
    modelSource: "MRC ensemble hydrological forecast (GloFAS-style)",
    source: "SIMULATED",
  },

  stock: {
    whoDiarrhoealKits: 40,
    washSupplyLitres: 120_000,
    rdts: 300,
    source: "SIMULATED",
  },

  // No stored tier — it is computed in lib/tier.ts. The standDown record below
  // is the logged fact that makes this province STOOD_DOWN (it overrides the
  // computation; the forecast has also receded below trigger).
  standDown: {
    reason:
      "Upstream crest passed without breaching the trigger; simulated MRC gauge levels falling for 18 consecutive hours.",
    // ISO 8601 with Cambodia's timezone offset (+07:00).
    timestamp: "2026-08-05T06:15:00+07:00",
  },
};
