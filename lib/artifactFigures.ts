import type { AuthorizedPackage } from "@/lib/authorization";
import type { OverrideRecord } from "@/lib/authorization";
import { formatNumber, formatUsd } from "@/lib/format";

// ===========================================================================
// SHARED ARTIFACT FIGURES — one source for all six artifacts.
//
// Every artifact in Session 5 (the four Telegram briefs, the SMS set, the two
// PDFs) reads its numbers from HERE, and HERE reads only from the frozen
// AuthorizedPackage. Nothing recomputes; nothing is re-typed. If a figure is
// needed and isn't in the frozen package, that surfaces as `undefined`, not a
// recalculation.
//
// The canonicalFigures() list is the IDENTITY the consistency check enforces:
// each of these must render identically everywhere it appears.
// ===========================================================================

/** Validity window length for the authorization. PLACEHOLDER — REQUIRES VALIDATION. */
export const AUTHORIZATION_VALIDITY_HOURS = 72;

/** The budget override, if the PHD overrode the envelope. */
export function budgetOverride(pkg: AuthorizedPackage): OverrideRecord | undefined {
  return pkg.overrides.find((o) => o.fieldKey === "budgetTotalUsd");
}

/** The approved envelope = the frozen budget total (override already applied). */
export function approvedEnvelopeUsd(pkg: AuthorizedPackage): number {
  return pkg.frozenFigures.budgetTotalUsd;
}

/**
 * The CALCULATED total, shown alongside the approved envelope. If the envelope
 * was overridden, this is the override's recorded original; otherwise the two
 * are the same. Read from the frozen package — never recomputed.
 */
export function calculatedTotalUsd(pkg: AuthorizedPackage): number {
  const ov = budgetOverride(pkg);
  return ov ? ov.original : pkg.frozenFigures.budgetTotalUsd;
}

/** The time-boxed validity window (from approval). */
export function validityWindow(pkg: AuthorizedPackage): { fromISO: string; toISO: string } {
  const from = new Date(pkg.approvedAt);
  const to = new Date(from.getTime() + AUTHORIZATION_VALIDITY_HOURS * 3600_000);
  return { fromISO: from.toISOString(), toISO: to.toISOString() };
}

/** One-line core fact for the SMS shared header. */
export function coreFact(pkg: AuthorizedPackage): string {
  const f = pkg.frozenFigures;
  return `dispatch ${formatNumber(f.whoKitsGap)} WHO kits within ${formatNumber(f.dispatchDeadlineHours)}h`;
}

/** One canonical figure that must be identical across all artifacts. */
export interface CanonicalFigure {
  key: string;
  label: string;
  /** The one correct rendered string for this figure. */
  text: string;
}

/**
 * THE IDENTITY. These figures + the reference number must appear identically in
 * every artifact that shows them. The consistency check compares each artifact's
 * rendered value against these.
 */
export function canonicalFigures(pkg: AuthorizedPackage): CanonicalFigure[] {
  const f = pkg.frozenFigures;
  return [
    { key: "reference", label: "Reference number", text: pkg.referenceNumber },
    { key: "envelope", label: "Approved envelope", text: formatUsd(approvedEnvelopeUsd(pkg)) },
    { key: "kitsRequired", label: "WHO kits required", text: formatNumber(f.whoKitsRequired) },
    { key: "kitsGap", label: "WHO kits gap", text: formatNumber(f.whoKitsGap) },
    { key: "washGap", label: "WASH litres gap", text: formatNumber(f.washLitresGap) },
    { key: "rdtsGap", label: "RDT gap", text: formatNumber(f.rdtsGap) },
    { key: "cases", label: "Expected cases", text: formatNumber(f.expectedCases) },
  ];
}

/** Look up one canonical figure's correct text by key. */
export function figureText(pkg: AuthorizedPackage, key: string): string {
  return canonicalFigures(pkg).find((c) => c.key === key)?.text ?? "";
}
