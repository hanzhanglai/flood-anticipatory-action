import { z } from "zod";

// ---------------------------------------------------------------------------
// THE AI SITUATION ASSESSMENT — the one [AI-reasoned] output of Session 2.
//
// This is a DEFINED SHAPE, not free-form prose, so the UI can render it field
// by field and so the model cannot wander outside these boundaries. The model
// writes qualitative prose ABOUT figures it is given; it never invents or alters
// a number, and it never states supply quantities, case counts, or budgets —
// those are [calculated] in Session 3, not here.
// ---------------------------------------------------------------------------

/** Zod schema — used to validate what comes back from the model. */
export const AssessmentSchema = z.object({
  /** One-line headline a coordinator reads first. */
  headline: z.string(),
  /** 2–4 sentence overview of the situation. */
  situationSummary: z.string(),
  /** 3–5 short bullet points: the main concerns. */
  keyConcerns: z.array(z.string()),
  /** Prose on who is affected, referencing only the given population figure. */
  populationImpact: z.string(),
  /** 2–4 things that would change the picture (what to watch). */
  watchPoints: z.array(z.string()),
});

/** The TypeScript type of a validated assessment. */
export type Assessment = z.infer<typeof AssessmentSchema>;

/**
 * The same shape expressed as a JSON Schema for the Claude API's structured
 * outputs (`output_config.format`). Written out by hand (rather than generated)
 * so it stays within the API's supported subset: every object sets
 * `additionalProperties: false` and lists its `required` fields.
 */
export const ASSESSMENT_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    headline: { type: "string" },
    situationSummary: { type: "string" },
    keyConcerns: { type: "array", items: { type: "string" } },
    populationImpact: { type: "string" },
    watchPoints: { type: "array", items: { type: "string" } },
  },
  required: [
    "headline",
    "situationSummary",
    "keyConcerns",
    "populationImpact",
    "watchPoints",
  ],
};

/** The successful response shape from the /api/assess route. */
export interface AssessmentSuccess {
  ok: true;
  provinceId: string;
  assessment: Assessment;
  /** The tier the assessment was written for (echoed for display). */
  tier: string;
  /** True if this is bundled pre-generated seed (deployed, no live call). */
  preGenerated?: boolean;
  /** Token usage + estimated cost, for the cost-per-activation story. */
  usage: {
    model: string;
    inputTokens: number;
    outputTokens: number;
    estimatedCostUsd: number;
  };
}

/** The failure response shape. Failures are shown plainly — never faked. */
export interface AssessmentFailure {
  ok: false;
  provinceId: string;
  error: string;
}

export type AssessmentResponse = AssessmentSuccess | AssessmentFailure;
