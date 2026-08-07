// ---------------------------------------------------------------------------
// Shared data shapes for the whole system.
//
// A "type" here is just a description of what a piece of data must look like.
// TypeScript checks every province file against these shapes, so if a field is
// misspelled or missing, the editor flags it before the app ever runs.
//
// Session 1 uses only the presentation-facing parts of these types. Later
// sessions (AI risk evaluation, message differentiation) will read the same
// shapes, so they live in one shared place rather than inside any component.
// ---------------------------------------------------------------------------

/**
 * The lifecycle / action state of a province.
 *
 * As of Session 2 this state is NOT stored on the province — it is COMPUTED
 * deterministically by `lib/tier.ts` from the province's signals plus the
 * thresholds in `config/thresholds.ts` (trigger crossing, then the modifier
 * count). It is a `[calculated]` value, never `[AI-reasoned]`.
 *
 * STOOD_DOWN is the one exception: it is a logged lifecycle FACT (the forecast
 * receded), signalled by the presence of a `standDown` record on the province,
 * and it overrides the computation. See `lib/tier.ts`.
 */
export type ActionState =
  | "READINESS" // Forecast below trigger. Pre-position only, no briefs sent.
  | "ACTIVATE" // Above trigger, 0–1 modifiers. Full pipeline runs.
  | "ESCALATE" // Above trigger, 2+ modifiers. Adds national escalation.
  | "STOOD_DOWN"; // Forecast receded. Logged reason + timestamp (overrides).

/**
 * Where a piece of data came from.
 *
 * In Session 1 everything is SIMULATED. This tag exists so the UI can label the
 * data honestly (the forecast feed and inventory are not real yet). Production
 * would replace SIMULATED sources with live feeds — see the honesty note in the
 * dashboard.
 */
export type DataSource = "SIMULATED";

/**
 * The three provenance tiers introduced in the dashboard legend.
 *
 * Session 1 only DISPLAYS this vocabulary — no field is tier-tagged yet. From
 * Session 3, every field in every brief will carry one of these tags, and the
 * tag will render next to the value. Defined here now so the wording is fixed.
 */
export type DataTier =
  | "looked up" // Read directly from a data file (stock, population, signal).
  | "calculated" // Deterministic formula from a published standard (Sphere / WHO).
  | "AI-reasoned"; // Claude API — situation assessment and mobilization options only.

/**
 * The simulated flood-forecast signal for one province.
 *
 * This is the single most important input in the system, so it carries its full
 * definition rather than a bare probability. In production the probability would
 * come from an ENSEMBLE hydrological forecast (MRC forecasting service /
 * GloFAS-style): the share of ensemble members whose crest exceeds a named
 * threshold at a named horizon. Every field below is SIMULATED — see
 * FORECAST_PRODUCTION_PATH in lib/forecast.ts for the named integration path.
 */
export interface FloodSignal {
  /** Forecast probability of the triggering flood, 0–1. Compared to the trigger. */
  forecastProbability: number;
  /** Forecast crest water level, in metres. */
  forecastWaterLevelM: number;
  /** How many hours of warning before impact. Shorter = more urgent. */
  leadTimeHours: number;

  // --- Full forecast definition (Session 5.5, all SIMULATED) ---------------
  /** The named level the probability refers to — a probability with no named
   * threshold is meaningless. E.g. "danger level, 22.5 m at Kratie gauge". */
  exceedanceThreshold: string;
  /** The horizon (hours) the exceedance probability applies to. */
  forecastHorizonHours: number;
  /** ISO 8601 time this forecast cycle was issued. */
  issuedAt: string;
  /** The prior cycle's probability, so direction of travel is knowable. */
  previousProbability: number;
  /** ISO 8601 time the prior cycle was issued. */
  previousIssuedAt: string;
  /** Total ensemble members (so 88% reads as "44 of 50", not a bare %). */
  ensembleMembersTotal: number;
  /** Ensemble members whose crest exceeds the threshold this cycle. */
  ensembleMembersExceeding: number;
  /** The notional issuing model. */
  modelSource: string;

  /** Marks this signal as simulated. Production: real MRC telemetry feed. */
  source: DataSource;
}

/** The simulated on-hand supply inventory for one province. */
export interface CurrentStock {
  /** WHO cholera/diarrhoeal kits currently on hand (per-100-cases modules). */
  whoDiarrhoealKits: number;
  /** WASH supplies on hand, in litres of water-treatment capacity. */
  washSupplyLitres: number;
  /** Rapid diagnostic tests (RDTs) on hand for surveillance sentinel sites. */
  rdts: number;
  /** Marks this inventory as simulated. Production: real inventory system. */
  source: DataSource;
}

/** Recorded when a province's forecast recedes and it is stood down. */
export interface StandDownRecord {
  /** Plain-English reason the activation was stood down. */
  reason: string;
  /** ISO 8601 timestamp of when the stand-down was logged. */
  timestamp: string;
}

/** Everything the dashboard knows about one province in Session 1. */
export interface Province {
  /** URL-safe identifier, e.g. "kratie". */
  id: string;
  /** Display name, e.g. "Kratie". */
  name: string;
  /** Position 1–4 in real downstream Mekong flow order (1 = most upstream). */
  mekongFlowOrder: number;
  /** Total population of the province (people). */
  population: number;
  /**
   * Historical diarrhoeal attack-rate baseline for this province, as a fraction
   * of population (e.g. 0.018 = 1.8% of people expected to fall ill). This is a
   * province-specific historical figure. IMPORTANT: per the design, a high
   * disease baseline can ESCALATE severity but can NEVER trigger the system on
   * its own — this is a flood tool. See `config/thresholds.ts`.
   */
  attackRateBaseline: number;
  /** Simulated flood-forecast signal. */
  flood: FloodSignal;
  /** Simulated current supply inventory. */
  stock: CurrentStock;
  /**
   * Present only when the province has been stood down. Its presence is the
   * logged FACT that the forecast receded, and it overrides the computed tier
   * (see `lib/tier.ts`). Carries the reason and timestamp.
   */
  standDown?: StandDownRecord;
}
