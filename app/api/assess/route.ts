import Anthropic from "@anthropic-ai/sdk";
import { provinces } from "@/data/provinces";
import { computeTier } from "@/lib/tier";
import {
  AssessmentSchema,
  ASSESSMENT_JSON_SCHEMA,
  type AssessmentResponse,
} from "@/lib/assessment";
import { formatNumber, formatPercent, formatPercent1dp } from "@/lib/format";
import { SEED_ASSESSMENTS } from "@/lib/seed";

// ===========================================================================
// SERVER-SIDE AI RISK EVALUATION  (Session 2)
//
// This route runs ONLY on the server. It reads ANTHROPIC_API_KEY from the
// environment and calls the Claude API. The key is never sent to the browser —
// the browser only ever POSTs a province id here and receives back a structured
// assessment (or a plain error). See .env.local for why the key stays server-side.
//
// The one [AI-reasoned] step in the whole system lives here: the situation
// assessment. The severity tier is computed deterministically (lib/tier.ts) and
// passed INTO the model as a fact — the model never decides it.
// ===========================================================================

// The SDK needs the Node.js runtime (not the Edge runtime).
export const runtime = "nodejs";

const MODEL = "claude-sonnet-5";

// Sonnet 5 pricing, per million tokens. Introductory rates apply through
// 2026-08-31; standard rates are $3 / $15. We report the effective (intro) cost.
const INPUT_USD_PER_MTOK = 2.0;
const OUTPUT_USD_PER_MTOK = 10.0;

const SYSTEM_PROMPT = `You are a public-health risk analyst supporting anticipatory flood response in Cambodia, where flooding drives diarrhoeal disease outbreaks. You are given a province's ALREADY-COMPUTED severity tier and the raw signals behind it. Write a concise, factual situation assessment for local health officers.

STRICT RULES — these define the boundary of what you may do:
- You receive figures and write prose ABOUT them. Never invent, alter, round, or recompute any number.
- Every figure is named with its exact scope (e.g. province_total_population). Use each figure ONLY with the meaning its name states. Never restate, reinterpret, or narrow a figure's scope. In particular, province_total_population is the WHOLE province — never describe it as the "affected area", "impact zone", "forecast-affected population", or any subset.
- affected_area_population is NOT AVAILABLE. Do not estimate, infer, or invent it. If you would need it, say plainly that it is not available.
- Do NOT state supply quantities, WHO kit counts, case-count projections, litres of WASH needed, or any budget figure. Those are calculated deterministically in a later step. Do not pre-empt them, even approximately.
- Do NOT dispute, change, or re-derive the severity tier — it was calculated deterministically. Write an assessment consistent with it.
- Be specific and operational, not generic boilerplate. Keep every field tight.`;

/** Build the user-message facts block from a province and its computed tier. */
function buildUserPrompt(
  province: (typeof provinces)[number],
  tier: ReturnType<typeof computeTier>,
): string {
  const modifierLines = tier.modifiers
    .map(
      (m) => `  - ${m.label}: ${m.tripped ? "TRIPPED" : "not tripped"} (${m.comparison})`,
    )
    .join("\n");

  return `Province: ${province.name}

Computed severity tier [calculated]: ${tier.state}
How it was computed (deterministic): ${tier.summary}
Severity modifiers evaluated:
${modifierLines || "  (none — province is below the trigger)"}

Raw signals [looked up — simulated feed]:
  - province_total_population: ${formatNumber(province.population)}   (the ENTIRE province — NOT an affected-area figure)
  - affected_area_population: NOT AVAILABLE   (no affected-zone data in the feed — do not estimate)
  - forecast_probability: ${formatPercent(province.flood.forecastProbability)}
  - forecast_crest_water_level_m: ${province.flood.forecastWaterLevelM}
  - lead_time_hours: ${formatNumber(province.flood.leadTimeHours)}
  - historical_diarrhoeal_attack_rate_baseline: ${formatPercent1dp(province.attackRateBaseline)}   (a HISTORICAL baseline, NOT a current case count)
  - current_stock: ${formatNumber(province.stock.whoDiarrhoealKits)} WHO diarrhoeal kits, ${formatNumber(province.stock.washSupplyLitres)} L WASH, ${formatNumber(province.stock.rdts)} RDTs

Standards framing (context only — do NOT compute or state any quantities from these): WHO cholera/diarrhoeal kits are sized per 100 expected cases; the Sphere WASH standard is 15 L/person/day. The actual quantities and budget are calculated in a later step, not by you.

Write the situation assessment now.`;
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
      return json({
        ok: false,
        provinceId,
        error: `No province found with id "${provinceId}".`,
      });
    }

    const tier = computeTier(province);

    // The pipeline only generates an assessment for a triggered province.
    if (!tier.triggered) {
      return json({
        ok: false,
        provinceId,
        error: `No situation assessment is generated for a non-triggered province (state: ${tier.state}).`,
      });
    }

    // No key (the deployed public default): serve the bundled pre-generated
    // seed, labelled — never a live call. Keeps public cost at zero.
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey || apiKey.trim() === "") {
      const seed = SEED_ASSESSMENTS[provinceId];
      if (seed) {
        return json({
          ok: true,
          provinceId,
          assessment: seed,
          tier: tier.state,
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
          "Live generation runs locally only (no API key on this deployment), and no pre-generated assessment is bundled for this province.",
      });
    }

    const client = new Anthropic({ apiKey });

    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 1024,
      // No thinking needed — this is prose about given figures, not reasoning.
      // Keeps cost low and predictable for the cost-per-activation figure.
      thinking: { type: "disabled" },
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: buildUserPrompt(province, tier) }],
      // Structured output: the model must return JSON matching our shape.
      output_config: {
        format: {
          type: "json_schema",
          schema: ASSESSMENT_JSON_SCHEMA,
        },
      },
    });

    // A safety refusal is surfaced plainly — never faked over.
    if (response.stop_reason === "refusal") {
      return json({
        ok: false,
        provinceId,
        error: "The model declined to produce an assessment (safety refusal).",
      });
    }

    // Structured output arrives as JSON text in the first text block.
    const textBlock = response.content.find((b) => b.type === "text");
    if (!textBlock || textBlock.type !== "text") {
      return json({
        ok: false,
        provinceId,
        error: "The model returned no text content to parse.",
      });
    }

    const parsed = AssessmentSchema.safeParse(JSON.parse(textBlock.text));
    if (!parsed.success) {
      return json({
        ok: false,
        provinceId,
        error: "The model's response did not match the expected shape.",
      });
    }

    const inputTokens = response.usage.input_tokens;
    const outputTokens = response.usage.output_tokens;
    const estimatedCostUsd =
      (inputTokens / 1_000_000) * INPUT_USD_PER_MTOK +
      (outputTokens / 1_000_000) * OUTPUT_USD_PER_MTOK;

    const success: AssessmentResponse = {
      ok: true,
      provinceId,
      assessment: parsed.data,
      tier: tier.state,
      usage: {
        model: response.model,
        inputTokens,
        outputTokens,
        estimatedCostUsd,
      },
    };
    return json(success);
  } catch (err) {
    // Any failure (network, auth, rate limit, bad JSON) is reported plainly.
    // We never fall back to fabricated or cached assessment text.
    const message =
      err instanceof Anthropic.APIError
        ? `Claude API error (${err.status ?? "?"}): ${err.message}`
        : err instanceof Error
          ? err.message
          : "Unknown error calling the assessment service.";
    return json({ ok: false, provinceId, error: message });
  }
}

/** Small helper so every branch returns the same typed JSON shape. */
function json(payload: AssessmentResponse): Response {
  // Always HTTP 200 — the ok:false field carries application-level failure, so
  // the client renders errors plainly rather than throwing on status.
  return Response.json(payload);
}
