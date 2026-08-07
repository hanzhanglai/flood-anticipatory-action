import type { Decision } from "@/lib/authorization";
import type { Assessment } from "@/lib/assessment";
import type { BriefsAi } from "@/lib/briefs";
import decisionsJson from "@/data/seed/decisions.json";
import assessmentsJson from "@/data/seed/assessments.json";
import briefsJson from "@/data/seed/briefs.json";

// ===========================================================================
// SEED DATA — bundled, real, previously-generated output (Session 6, deploy).
//
// Two deploy problems, both solved by shipping this seed (see DECISIONS #002
// deploy notes):
//   1. Vercel's filesystem is not durable, so an approved package could vanish.
//      The pre-approved Kratie package here is read as a fallback so the
//      delivery view and both PDFs ALWAYS render.
//   2. A public URL must not allow unbounded live Claude calls billed to the
//      key. When no API key is configured (the deployed default), the routes
//      serve THIS pre-generated output, labelled — no live call is made.
//
// This is captured from real local runs, not fabricated. It is labelled in the
// UI the same way the SIMULATED forecast feed is — a deployed demo must never
// behave differently from local without saying so.
// ===========================================================================

export const SEED_DECISIONS = decisionsJson as unknown as Record<string, Decision>;
export const SEED_ASSESSMENTS = assessmentsJson as unknown as Record<string, Assessment>;
export const SEED_BRIEFS = briefsJson as unknown as Record<string, BriefsAi>;

/**
 * True when NO live API key is configured. In this mode the routes serve the
 * pre-generated seed (labelled) instead of calling Claude. This is the deployed
 * public default (we deliberately do not put the key in Vercel), and also how a
 * local checkout behaves before a key is added to .env.local.
 */
export function isPreGeneratedMode(): boolean {
  const k = process.env.ANTHROPIC_API_KEY;
  return !k || k.trim() === "";
}

/** True on Vercel, where the store is not durable across invocations. */
export function isEphemeralDeploy(): boolean {
  return !!process.env.VERCEL;
}
