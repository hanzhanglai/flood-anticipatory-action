import { formatUsd } from "@/lib/format";

// ===========================================================================
// COHERENCE CHECK — relations that must hold between DIFFERENT figures.
//
// Consistency (lib artifactFigures + the delivery check) verifies the SAME
// figure renders identically everywhere. That is necessary but not sufficient:
// $250,000 can be perfectly consistent in six places while the acts it funds
// cost $337,089. Consistency is not coherence.
//
// This checks relations ACROSS figures. The first: the approved budget envelope
// must cover the cost of the acts the letter authorizes. It is deliberately a
// SURFACE-don't-resolve check (per DECISIONS.md #006 / Session 4): when it
// fails, nothing auto-reduces the procurement scope — that would launder a
// scope decision the PHD never made. It just reports the shortfall.
// ===========================================================================

export interface EnvelopeCoverage {
  holds: boolean;
  approvedEnvelopeUsd: number;
  /** Cost of the acts the operative clause authorizes (the calculated total). */
  costOfAuthorizedActsUsd: number;
  shortfallUsd: number;
  coveragePct: number;
}

export interface CoherenceRelation {
  key: string;
  label: string;
  statement: string;
  holds: boolean;
  detail: string;
}

export interface CoherenceReport {
  relations: CoherenceRelation[];
  allHold: boolean;
  envelope: EnvelopeCoverage;
}

export function envelopeCoverage(
  approvedEnvelopeUsd: number,
  costOfAuthorizedActsUsd: number,
): EnvelopeCoverage {
  const shortfallUsd = Math.max(0, costOfAuthorizedActsUsd - approvedEnvelopeUsd);
  const coveragePct =
    costOfAuthorizedActsUsd > 0
      ? Math.round((approvedEnvelopeUsd / costOfAuthorizedActsUsd) * 100)
      : 100;
  return {
    holds: approvedEnvelopeUsd >= costOfAuthorizedActsUsd,
    approvedEnvelopeUsd,
    costOfAuthorizedActsUsd,
    shortfallUsd,
    coveragePct,
  };
}

export function checkCoherence(
  approvedEnvelopeUsd: number,
  costOfAuthorizedActsUsd: number,
): CoherenceReport {
  const env = envelopeCoverage(approvedEnvelopeUsd, costOfAuthorizedActsUsd);
  const relations: CoherenceRelation[] = [
    {
      key: "envelope-covers-acts",
      label: "Envelope covers authorized procurement",
      statement: "approved envelope ≥ cost of authorized acts",
      holds: env.holds,
      detail: env.holds
        ? `Envelope ${formatUsd(env.approvedEnvelopeUsd)} covers the ${formatUsd(env.costOfAuthorizedActsUsd)} cost of the authorized acts.`
        : `Envelope ${formatUsd(env.approvedEnvelopeUsd)} covers only ${env.coveragePct}% of the ${formatUsd(env.costOfAuthorizedActsUsd)} authorized procurement — shortfall ${formatUsd(env.shortfallUsd)}.`,
    },
  ];
  return { relations, allHold: relations.every((r) => r.holds), envelope: env };
}

/**
 * The sentence the authorization letter must add INSIDE the operative clause
 * when the envelope does not cover the authorized acts. Null when it holds.
 */
export function shortfallClause(env: EnvelopeCoverage): string | null {
  if (env.holds) return null;
  return `The released envelope covers approximately ${env.coveragePct}% of the authorized procurement; the ${formatUsd(env.shortfallUsd)} shortfall requires either a scope decision by the PHD or supplementary funding, and is NOT resolved by this authorization.`;
}
