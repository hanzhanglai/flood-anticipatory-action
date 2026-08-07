import { z } from "zod";
import type { TierComputation } from "@/lib/tier";
import type { SupplyPlan } from "@/lib/supply";
import type { ValidationResult } from "@/lib/validateNumbers";

// ===========================================================================
// THE FOUR ROLE-DIFFERENTIATED BRIEFS — Session 3 (the hero feature).
//
// ONE Claude call returns the shared situation assessment AND the role-specific
// prose for all four briefs. Keeping it in one call means one shared source,
// one cost, and no drift between the assessment and the briefs.
//
// The model writes only PROSE. Every NUMBER is rendered by the UI from the
// [calculated] SupplyPlan and [looked up] province data — the model is told to
// refer to figures qualitatively, and the number validator backstops that.
// ===========================================================================

/** Zod schema for the single structured AI response. */
export const BriefsAiSchema = z.object({
  // Shared situation assessment — the one source the four briefs fan out from.
  assessment: z.object({
    headline: z.string(),
    situationSummary: z.string(),
    keyConcerns: z.array(z.string()),
    populationImpact: z.string(),
    watchPoints: z.array(z.string()),
  }),
  // Provincial Health Director — Command. Longest, sees the full picture.
  phd: z.object({
    commandNarrative: z.string(),
    resourceAskNarrative: z.string(),
    mobilizationOptions: z.array(z.string()),
    recommendation: z.string(),
  }),
  // District Health Officer — Operations + Surveillance. Medium.
  dho: z.object({
    operationsNarrative: z.string(),
    surveillanceNarrative: z.string(),
    outreachScript: z.string(),
  }),
  // District Warehouse Manager — Logistics. Shortest: one directive line only.
  warehouse: z.object({
    dispatchDirective: z.string(),
  }),
  // Finance Officer — Finance/Admin. Medium-short.
  finance: z.object({
    budgetJustification: z.string(),
    disbursementNarrative: z.string(),
  }),
});

export type BriefsAi = z.infer<typeof BriefsAiSchema>;

/** Hand-written JSON Schema for the Claude API structured-output call. */
export const BRIEFS_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    assessment: {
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
    },
    phd: {
      type: "object",
      additionalProperties: false,
      properties: {
        commandNarrative: { type: "string" },
        resourceAskNarrative: { type: "string" },
        mobilizationOptions: { type: "array", items: { type: "string" } },
        recommendation: { type: "string" },
      },
      required: [
        "commandNarrative",
        "resourceAskNarrative",
        "mobilizationOptions",
        "recommendation",
      ],
    },
    dho: {
      type: "object",
      additionalProperties: false,
      properties: {
        operationsNarrative: { type: "string" },
        surveillanceNarrative: { type: "string" },
        outreachScript: { type: "string" },
      },
      required: ["operationsNarrative", "surveillanceNarrative", "outreachScript"],
    },
    warehouse: {
      type: "object",
      additionalProperties: false,
      properties: {
        dispatchDirective: { type: "string" },
      },
      required: ["dispatchDirective"],
    },
    finance: {
      type: "object",
      additionalProperties: false,
      properties: {
        budgetJustification: { type: "string" },
        disbursementNarrative: { type: "string" },
      },
      required: ["budgetJustification", "disbursementNarrative"],
    },
  },
  required: ["assessment", "phd", "dho", "warehouse", "finance"],
};

/** Everything the briefs page needs — one source, all consistent. */
export interface BriefsSuccess {
  ok: true;
  provinceId: string;
  provinceName: string;
  referenceNumber: string;
  tier: TierComputation;
  supply: SupplyPlan;
  ai: BriefsAi;
  validation: ValidationResult;
  /** True if this is bundled pre-generated seed (deployed, no live call). */
  preGenerated?: boolean;
  usage: {
    model: string;
    inputTokens: number;
    outputTokens: number;
    estimatedCostUsd: number;
  };
}

export interface BriefsFailure {
  ok: false;
  provinceId: string;
  error: string;
}

export type BriefsResponse = BriefsSuccess | BriefsFailure;
