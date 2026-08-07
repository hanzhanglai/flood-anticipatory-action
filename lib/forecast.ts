import type { FloodSignal } from "@/lib/types";

// ===========================================================================
// FORECAST TREND — a [calculated] DISPLAY value, derived from the enriched
// forecast signal (Session 5.5).
//
// >>> HARD BOUNDARY: trend NEVER affects the tier. <<<
// This lives in its own module, deliberately NOT in lib/tier.ts, so it cannot
// be wired into tier computation by accident. Trend is context a human reads
// (is the forecast rising or receding across cycles?), not an input to any
// threshold or count. lib/tier.ts does not import this file, and must not.
// ===========================================================================

export type Trend = "RISING" | "STABLE" | "RECEDING";

/**
 * Within this band (in probability points) the change reads as STABLE — a tiny
 * cycle-to-cycle wobble is not a trend. Display-only tuning; not a threshold.
 */
const STABLE_BAND = 0.03;

/** Direction of travel from the previous cycle to this one. */
export function computeTrend(flood: FloodSignal): Trend {
  const delta = flood.forecastProbability - flood.previousProbability;
  if (delta > STABLE_BAND) return "RISING";
  if (delta < -STABLE_BAND) return "RECEDING";
  return "STABLE";
}

/** Signed change in probability points (current − previous), for display. */
export function trendDelta(flood: FloodSignal): number {
  return flood.forecastProbability - flood.previousProbability;
}

/**
 * The named production integration path for the forecast signal — labelled the
 * way the MRC telemetry feed and the WorldPop population raster are labelled.
 */
export const FORECAST_PRODUCTION_PATH =
  "Production: ensemble hydrological forecast from the MRC forecasting service (GloFAS-style). The probability is the share of ensemble members whose crest exceeds the named threshold at the named horizon.";
