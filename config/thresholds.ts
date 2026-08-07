// ===========================================================================
// TRIGGER & SEVERITY THRESHOLDS
// ===========================================================================
//
// This is the single, deliberately-separate home for every number that decides
// WHEN the system triggers and HOW severe the response becomes. Nothing in a
// UI component should hard-code these values — they are imported from here so
// there is exactly one place to read, explain, and (later) validate them.
//
// ---------------------------------------------------------------------------
// TWO RULES THAT ARE NOT NEGOTIABLE (from CLAUDE.md — the settled design)
// ---------------------------------------------------------------------------
//
// RULE 1 — This is a FLOOD tool.
//   A flood forecast crossing the probability threshold is the ONLY thing that
//   can trigger the system. The disease baseline can make an already-triggered
//   response MORE severe, but a high disease baseline on its own can NEVER
//   start a response. See DISEASE_BASELINE_CAN_TRIGGER below — it is `false`
//   and must stay `false`.
//
// RULE 2 — These figures are PLACEHOLDERS.
//   Every number here is a published-style placeholder, not a validated
//   operational threshold. The UI must render the PLACEHOLDER_LABEL wherever
//   these values are shown, so no one mistakes them for calibrated science.
// ===========================================================================

/**
 * The honesty label the UI must show anywhere these thresholds appear.
 * Exported so the dashboard renders exactly this wording, not a paraphrase.
 */
export const PLACEHOLDER_LABEL = "PLACEHOLDER — REQUIRES VALIDATION";

// ---------------------------------------------------------------------------
// THE TRIGGER
// ---------------------------------------------------------------------------

/**
 * The forecast-probability trigger.
 *
 * If a province's flood `forecastProbability` (0–1) is at or above this value,
 * the flood condition to trigger is met. Below it, the province stays in
 * READINESS (pre-position only, no briefs sent).
 *
 * PLACEHOLDER — REQUIRES VALIDATION.
 */
export const TRIGGER_PROBABILITY = 0.6; // i.e. 60% forecast probability

// ---------------------------------------------------------------------------
// THE ONE HARD GUARD (Rule 1, encoded)
// ---------------------------------------------------------------------------

/**
 * Can the disease baseline, by itself, trigger the system?
 *
 * NO. This is a flood tool. This constant exists so the rule is executable and
 * greppable, not just a comment. Session 2's risk evaluation MUST check the
 * flood trigger first and may only ever use the disease baseline to escalate an
 * already-triggered response — never to start one.
 *
 * Do not change this to `true`. Doing so would turn a flood tool into a disease
 * surveillance trigger, which is a different system with different governance.
 */
export const DISEASE_BASELINE_CAN_TRIGGER = false;

// ---------------------------------------------------------------------------
// SEVERITY MODIFIERS
// ---------------------------------------------------------------------------
//
// These do NOT decide whether to trigger. They only push an already-triggered
// response toward a higher tier (READINESS -> ACTIVATE -> ESCALATE) and, later,
// toward more kits / bigger budget / tighter dispatch deadlines.
//
// >>> SESSION 2 PLUG-IN POINT <<<
// Session 2's AI risk evaluation will read these modifiers to compute the tier.
// Session 1 only displays the trigger and these thresholds; it does not yet run
// the escalation logic. The `-> value` effects noted below are wired up later.
// ---------------------------------------------------------------------------

export const SEVERITY_MODIFIERS = {
  /**
   * POPULATION modifier.
   *
   * A triggered province whose population is at or above this figure is treated
   * as higher-consequence (more people exposed) and escalates severity.
   * Later effect: larger caseload projection -> more kits -> bigger budget.
   *
   * HOW THIS NUMBER WAS SET (by rule, not by desired output):
   *   A severity modifier should flag the EXCEPTIONAL, not the TYPICAL. So this
   *   is the 75th percentile (upper quartile) of the populations of all 25
   *   Cambodian first-level divisions in the 2019 General Population Census.
   *
   *   Why the 75th percentile: the middle 50% of provinces — the "typical"
   *   range — lies between the 25th and 75th percentiles. A province above the
   *   75th percentile is, by definition, larger than that entire typical range.
   *   This is the standard exploratory-statistics boundary for "high" (it is the
   *   base of Tukey's upper fence). The median (P50) would flag typical
   *   provinces; the 90th percentile would fire only for Phnom Penh + Kandal,
   *   leaving the parameter practically dead.
   *
   *   2019 census distribution of the 25 divisions (people):
   *     min       42,665  (Kep)
   *     P25      254,827  (Preah Vihear)
   *     median   527,027  (Kampong Chhnang)
   *     P75      899,791  <- this threshold
   *     P90    ~1,040,326
   *     max    2,281,951  (Phnom Penh)
   *   Integrity check: the 25 division totals sum to 15,552,211 — the official
   *   2019 national total — so these are the real census figures, not estimates.
   *
   *   The cut was chosen from the distribution BEFORE checking what state it puts
   *   our four provinces in. Consequence, accepted as-is: Kampong Cham (899,791)
   *   sits EXACTLY on P75 — it is the marginal top-quartile province — so with
   *   the ">=" convention it trips this modifier. Not rounded to move it either
   *   way; the exact percentile stands.
   *
   * PLACEHOLDER — REQUIRES VALIDATION. The RULE for choosing the value is stated
   * and defensible, but the operational number still needs sign-off from the
   * responsible authority.
   *
   * VALIDATION NOTE — a known methodological limitation, left OPEN on purpose:
   *   This percentile is computed from a sample that INCLUDES the very units it
   *   then judges (the provinces being evaluated are also the provinces that
   *   define the distribution). So the province that defines P75 necessarily
   *   trips the P75 cut under the ">=" convention. This is a limitation of the
   *   method, not a bug, and it is why Kampong Cham lands exactly on the line.
   *
   *   In production the modifier should be validated against an EXTERNAL
   *   standard — e.g. a national planning figure, or an operational caseload
   *   capacity — rather than derived from the same distribution it judges.
   *
   *   Note also that the ">=" vs ">" convention is what decides the marginal
   *   case (a province sitting exactly on the cut). That convention must be
   *   settled on OPERATIONAL grounds — never by which option produces a
   *   preferred demo state. It is deliberately NOT resolved here.
   */
  populationEscalationThreshold: 899_791, // people — P75 of 2019 census provinces

  /**
   * DISEASE-BASELINE modifier (Rule 1 lives here in practice).
   * If a TRIGGERED province's historical attack-rate baseline is at or above
   * this fraction, severity escalates — because the same flood is expected to
   * produce more illness where the baseline is already high.
   * This can ONLY raise the tier of an already-triggered response. It can never
   * trigger one (see DISEASE_BASELINE_CAN_TRIGGER above).
   * Later effect: higher assumed attack rate -> more expected cases -> more kits.
   * PLACEHOLDER — REQUIRES VALIDATION.
   */
  diseaseBaselineEscalationThreshold: 0.02, // 2% of population

  /**
   * LEAD-TIME modifier.
   * If warning time is at or below this many hours, the response is treated as
   * more urgent (less time to move supplies before roads close), escalating
   * severity.
   * Later effect: tighter dispatch deadline tied to road closure.
   * PLACEHOLDER — REQUIRES VALIDATION.
   */
  leadTimeUrgencyHours: 48, // hours
} as const;

// ---------------------------------------------------------------------------
// THE TIER-COUNTING RULE (settled in Session 2 — see DECISIONS.md #006)
//
// Once a province is TRIGGERED, count how many of the three severity modifiers
// above are tripped, and map the count to a tier:
//
//   trigger not crossed           -> READINESS  (modifiers are not evaluated)
//   crossed, 0 or 1 modifier      -> ACTIVATE
//   crossed, 2 or more modifiers  -> ESCALATE
//
// Rationale (stated before the resulting states were observed): ESCALATE means
// escalating to the national level and requesting out-of-province resources, so
// it should signal "provincial capacity may be insufficient." Multiple
// compounding factors indicate that; a single factor does not. Hence the cut is
// at two.
//
// IMPORTANT — this tier is [calculated], never [AI-reasoned]. It is computed
// deterministically (here + lib/tier.ts) so the kit counts, budgets, and
// dispatch deadlines that depend on it are reproducible from the same inputs
// every time. The Claude API only writes the situation assessment; it never
// decides the tier. (CLAUDE.md data-tier model; DECISIONS.md #006.)
// ---------------------------------------------------------------------------

/**
 * A triggered province escalates to ESCALATE once at least this many severity
 * modifiers are tripped. Below it (0 or 1), the province stays at ACTIVATE.
 */
export const ESCALATE_MIN_MODIFIERS = 2;

// ---------------------------------------------------------------------------
// A SMALL, SAFE HELPER FOR SESSION 1
// ---------------------------------------------------------------------------
//
// Comparing a probability to the trigger is pure presentation (it just decides
// whether the dashboard shows "above" or "below"). It is NOT the tier logic,
// which is deliberately left for Session 2. Keeping this one comparison here
// means the dashboard never re-hard-codes the trigger number.
// ---------------------------------------------------------------------------

/** True if a forecast probability meets or exceeds the trigger. */
export function isAboveTrigger(forecastProbability: number): boolean {
  return forecastProbability >= TRIGGER_PROBABILITY;
}
