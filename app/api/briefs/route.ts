import Anthropic from "@anthropic-ai/sdk";
import { provinces } from "@/data/provinces";
import { computeTier } from "@/lib/tier";
import { computeSupplyPlan, type SupplyPlan } from "@/lib/supply";
import {
  BriefsAiSchema,
  BRIEFS_JSON_SCHEMA,
  type BriefsAi,
  type BriefsResponse,
} from "@/lib/briefs";
import { validateAiNumbers } from "@/lib/validateNumbers";
import { SEED_BRIEFS } from "@/lib/seed";
import {
  formatNumber,
  formatPercent,
  formatPercent1dp,
  formatUsd,
} from "@/lib/format";

// ===========================================================================
// SERVER-SIDE MESSAGE DIFFERENTIATION  (Session 3, the hero feature)
//
// ONE Claude call turns one situation assessment into four role-specific briefs.
// Runs server-side only; the API key never reaches the browser. The tier and
// all supply/budget figures are computed deterministically and passed IN — the
// model writes prose about them and is forbidden from stating numbers, which a
// code-level number validator then enforces.
// ===========================================================================

export const runtime = "nodejs";

const MODEL = "claude-sonnet-5";
// Sonnet 5 intro pricing (through 2026-08-31); standard is $3 / $15.
const INPUT_USD_PER_MTOK = 2.0;
const OUTPUT_USD_PER_MTOK = 10.0;

const SYSTEM_PROMPT = `You are a public-health coordination analyst supporting anticipatory flood response in Cambodia, where flooding drives diarrhoeal disease outbreaks. You are given a province's ALREADY-COMPUTED severity tier, the raw signals behind it, and ALREADY-CALCULATED supply and budget figures. Write ONE shared situation assessment plus the role-specific PROSE for four briefs.

ABSOLUTE RULES ON NUMBERS (enforced in code after you respond — violations are flagged):
- Every figure below is named with its exact scope (e.g. province_total_population). Use each figure ONLY with the meaning its name states. Never restate, reinterpret, round, or narrow the scope of a figure. In particular, province_total_population is the WHOLE province — never call it the "affected area", "impact zone", "forecast-affected population", or any subset.
- affected_area_population is NOT AVAILABLE. Do not estimate, infer, or invent it. If a brief would need it, state plainly that it is not available.
- Do NOT write specific numbers in your prose. The interface prints every exact figure (tier, cases, kit counts, budget, reference number) beside your text. Refer to them qualitatively — "the calculated kit requirement", "the budget envelope shown", "the projected caseload". If you truly cannot avoid a number, use only an exact value provided to you, never a new or recomputed one.
- Do NOT dispute or recompute the tier or any quantity — they are calculated deterministically.

STYLE — the four briefs must be genuinely DIFFERENT, not one text reworded four ways:
- PHD (Command): the LONGEST. Full picture, severity, the resource ask framed for a go/no-go decision, mobilization options including escalate-to-national, and one clear recommendation.
- DHO (Operations + Surveillance): MEDIUM. Operational actions for affected districts, plus a DISTINCT surveillance angle (sentinel-site RDT testing) and a short community outreach message.
- Warehouse (Logistics): the SHORTEST — a single imperative directive line, no prose. What to move and by when.
- Finance (Finance/Admin): MEDIUM-SHORT. Justify the envelope and note disbursement, in an administrative tone.

Write for people who will act on this today. Be specific and operational.`;

function buildUserPrompt(
  province: (typeof provinces)[number],
  tier: ReturnType<typeof computeTier>,
  supply: SupplyPlan,
): string {
  return `province_name: ${province.name}
computed_severity_tier: ${tier.state}   (calculated deterministically — do not change)
tier_reasoning: ${tier.summary}

FORECAST SIGNALS [looked up — simulated feed]:
  forecast_probability: ${formatPercent(province.flood.forecastProbability)}
  trigger_probability: ${formatPercent(0.6)}
  forecast_crest_water_level_m: ${province.flood.forecastWaterLevelM}
  lead_time_hours: ${formatNumber(province.flood.leadTimeHours)}
  historical_diarrhoeal_attack_rate_baseline: ${formatPercent1dp(province.attackRateBaseline)}   (a HISTORICAL baseline, NOT a current case count)

POPULATION [looked up]:
  province_total_population: ${formatNumber(province.population)}   (the ENTIRE province — NOT an affected-area figure)
  affected_area_population: NOT AVAILABLE   (no affected-zone data in the feed — do not estimate)

CURRENT STOCK [looked up]:
  who_diarrhoeal_kits_on_hand: ${formatNumber(province.stock.whoDiarrhoealKits)}
  wash_litres_on_hand: ${formatNumber(province.stock.washSupplyLitres)}
  rdts_on_hand: ${formatNumber(province.stock.rdts)}

CALCULATED SUPPLY PLAN [calculated — deterministic, do not alter]:
  assumed_planning_attack_rate: ${formatPercent(supply.assumedAttackRate)}   (PLACEHOLDER, scales with tier)
  caseload_basis: ${supply.caseloadBasis}
  expected_cases_province_wide: ${formatNumber(supply.expectedCases)}   (an UPPER BOUND on the caseload_basis above — a flood affects communes, not the whole province)
  who_kits_required: ${formatNumber(supply.whoKitsRequired)} ; on_hand: ${formatNumber(supply.whoKitsOnHand)} ; gap_to_procure: ${formatNumber(supply.whoKitsGap)}
  wash_litres_required: ${formatNumber(supply.washLitresRequired)} ; gap: ${formatNumber(supply.washLitresGap)}
  surveillance_rdts_required: ${formatNumber(supply.rdtsRequired)} ; gap: ${formatNumber(supply.rdtsGap)}
  budget_total_usd: ${formatUsd(supply.budgetTotalUsd)}
  dispatch_deadline_hours: ${formatNumber(supply.dispatchDeadlineHours)}
  shared_reference_number: ${supply.referenceNumber}

Refer to these qualitatively in prose; the interface prints the exact values. Write the assessment and all four briefs now.`;
}

/** Flatten every AI-authored text field for the number validator. */
function collectAiText(ai: BriefsAi): { field: string; text: string }[] {
  const out: { field: string; text: string }[] = [];
  const push = (field: string, text: string) => out.push({ field, text });

  push("assessment.headline", ai.assessment.headline);
  push("assessment.situationSummary", ai.assessment.situationSummary);
  ai.assessment.keyConcerns.forEach((t, i) =>
    push(`assessment.keyConcerns[${i}]`, t),
  );
  push("assessment.populationImpact", ai.assessment.populationImpact);
  ai.assessment.watchPoints.forEach((t, i) =>
    push(`assessment.watchPoints[${i}]`, t),
  );

  push("phd.commandNarrative", ai.phd.commandNarrative);
  push("phd.resourceAskNarrative", ai.phd.resourceAskNarrative);
  ai.phd.mobilizationOptions.forEach((t, i) =>
    push(`phd.mobilizationOptions[${i}]`, t),
  );
  push("phd.recommendation", ai.phd.recommendation);

  push("dho.operationsNarrative", ai.dho.operationsNarrative);
  push("dho.surveillanceNarrative", ai.dho.surveillanceNarrative);
  push("dho.outreachScript", ai.dho.outreachScript);

  push("warehouse.dispatchDirective", ai.warehouse.dispatchDirective);

  push("finance.budgetJustification", ai.finance.budgetJustification);
  push("finance.disbursementNarrative", ai.finance.disbursementNarrative);

  return out;
}

export async function POST(request: Request): Promise<Response> {
  let provinceId = "unknown";
  try {
    const body = (await request.json().catch(() => ({}))) as {
      provinceId?: string;
    };
    provinceId = body.provinceId ?? "unknown";

    const province = provinces.find((p) => p.id === body.provinceId);
    if (!province) {
      return json({ ok: false, provinceId, error: `No province "${provinceId}".` });
    }

    const tier = computeTier(province);
    const supply = computeSupplyPlan(province, tier);
    if (!tier.triggered || !supply) {
      return json({
        ok: false,
        provinceId,
        error: `No briefs are generated for a non-triggered province (state: ${tier.state}).`,
      });
    }

    // No key (the deployed public default): serve the bundled pre-generated
    // briefs, labelled — never a live call. Supply/tier/validation are still
    // computed deterministically, so consistency and coherence hold identically.
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey || apiKey.trim() === "") {
      const seedAi = SEED_BRIEFS[provinceId];
      if (seedAi) {
        return json({
          ok: true,
          provinceId,
          provinceName: province.name,
          referenceNumber: supply.referenceNumber,
          tier,
          supply,
          ai: seedAi,
          validation: validateAiNumbers(collectAiText(seedAi), province, tier, supply),
          preGenerated: true,
          usage: {
            model: "pre-generated seed (no live call)",
            inputTokens: 0,
            outputTokens: 0,
            estimatedCostUsd: 0,
          },
        });
      }
      return json({
        ok: false,
        provinceId,
        error:
          "Live generation runs locally only (no API key on this deployment), and no pre-generated briefs are bundled for this province.",
      });
    }

    const client = new Anthropic({ apiKey });
    const response = await client.messages.create({
      model: MODEL,
      // Four briefs of role-differentiated prose in one structured response need
      // real headroom — too low a cap truncates the JSON mid-string and parsing
      // fails. 6000 is well under the streaming threshold, so a plain call is fine.
      max_tokens: 6000,
      thinking: { type: "disabled" },
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: buildUserPrompt(province, tier, supply) }],
      output_config: {
        format: { type: "json_schema", schema: BRIEFS_JSON_SCHEMA },
      },
    });

    if (response.stop_reason === "refusal") {
      return json({
        ok: false,
        provinceId,
        error: "The model declined to produce the briefs (safety refusal).",
      });
    }

    const textBlock = response.content.find((b) => b.type === "text");
    if (!textBlock || textBlock.type !== "text") {
      return json({
        ok: false,
        provinceId,
        error: "The model returned no text content to parse.",
      });
    }

    const parsed = BriefsAiSchema.safeParse(JSON.parse(textBlock.text));
    if (!parsed.success) {
      return json({
        ok: false,
        provinceId,
        error: "The model's response did not match the expected shape.",
      });
    }

    // Programmatic boundary enforcement: check every number in the AI text.
    const validation = validateAiNumbers(
      collectAiText(parsed.data),
      province,
      tier,
      supply,
    );

    const inputTokens = response.usage.input_tokens;
    const outputTokens = response.usage.output_tokens;
    const estimatedCostUsd =
      (inputTokens / 1_000_000) * INPUT_USD_PER_MTOK +
      (outputTokens / 1_000_000) * OUTPUT_USD_PER_MTOK;

    const success: BriefsResponse = {
      ok: true,
      provinceId,
      provinceName: province.name,
      referenceNumber: supply.referenceNumber,
      tier,
      supply,
      ai: parsed.data,
      validation,
      usage: { model: response.model, inputTokens, outputTokens, estimatedCostUsd },
    };
    return json(success);
  } catch (err) {
    const message =
      err instanceof Anthropic.APIError
        ? `Claude API error (${err.status ?? "?"}): ${err.message}`
        : err instanceof Error
          ? err.message
          : "Unknown error generating briefs.";
    return json({ ok: false, provinceId, error: message });
  }
}

function json(payload: BriefsResponse): Response {
  return Response.json(payload);
}
