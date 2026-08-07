import type { SupplyPlan } from "@/lib/supply";
import type { BriefsAi } from "@/lib/briefs";

// ===========================================================================
// AUTHORIZATION — the governance types.
//
// >>> THE HARD RULE, ENCODED: the AI never self-authorizes. <<<
//
// AuthorityRole lists ONLY humans. There is deliberately no "SYSTEM", "AI", or
// "AUTO" member. Every approval/rejection requires an `Approver`, and an
// Approver requires an AuthorityRole — so there is no value you can construct
// that represents the system approving itself. Succession (below) only ever
// moves authority between these two human roles. If no human acts, the package
// simply stays pending: nothing in the type system or the code can turn "no
// human available" into "approved". This is structural, not a policy footnote.
// ===========================================================================

export type AuthorityRole = "PHD" | "DEPUTY";

// ---------------------------------------------------------------------------
// IDENTITY VERIFICATION — structural, not a note.
//
// The system enforces that a NAMED HUMAN ROLE owns every decision (above), but
// it cannot verify that the person clicking "Approve" IS that named human —
// there is no login (user accounts are out of scope). That gap must not vanish
// on the way to Session 5's authorization letter, whose entire purpose is that
// a named human owns the decision. So the approver record carries an explicit
// verification status, the SERVER stamps it (a client cannot claim "verified"),
// it lives in the frozen package, and it must render in the signature block and
// delivery view. Same downstream-loss pattern we fixed for the caseload basis.
// ---------------------------------------------------------------------------

/** The verification status stamped on every approver/rejector by the server. */
export const IDENTITY_UNVERIFIED =
  "UNVERIFIED — client-asserted, no authentication";

/** The production path that would close the gap — named like MRC / WorldPop. */
export const IDENTITY_PRODUCTION_PATH =
  "Production: authenticate the signer against the MoH/NCDM officer roster using the named role-holder's own credentials.";

/** Who exercised authority. Always a human role + name — never the system. */
export interface Approver {
  role: AuthorityRole;
  name: string;
  /**
   * Whether the signer's identity was authenticated. The system cannot verify
   * it, so this is always IDENTITY_UNVERIFIED and is set by the SERVER — a
   * client cannot assert it was verified. It travels in the frozen package to
   * Session 5's signature block and must never be dropped downstream.
   */
  identityVerification: string;
}

/**
 * A recorded override of a [calculated] figure. Calculated figures may not be
 * silently edited — an override captures the original value, the new value, and
 * who changed it, so the provenance chain is preserved as an explicit exception.
 */
export interface OverrideRecord {
  fieldKey: string;
  label: string;
  original: number;
  value: number;
  by: string; // the human who overrode it
  at: string; // ISO timestamp, set when the override was made
}

/**
 * The frozen, authorized package. Session 5 renders its PDFs and delivery view
 * from THIS — it must not regenerate the briefs. The figures here are the exact
 * numbers shown at approval (overrides already applied), so nothing drifts.
 */
export interface AuthorizedPackage {
  status: "approved";
  referenceNumber: string;
  provinceId: string;
  provinceName: string;
  tierState: string;
  approver: Approver;
  approvedAt: string; // server timestamp
  /** The exact figure set at the moment of approval (overrides applied). */
  frozenFigures: SupplyPlan;
  /** Every manual override made before approval, for the audit trail. */
  overrides: OverrideRecord[];
  /** The (possibly edited) brief prose, snapshotted. */
  briefs: BriefsAi;
}

/** A rejected package. A real path — logged comparably to a stand-down. */
export interface RejectedPackage {
  status: "rejected";
  referenceNumber: string;
  provinceId: string;
  provinceName: string;
  rejector: Approver;
  rejectedAt: string; // server timestamp
  reason: string;
}

export type Decision = AuthorizedPackage | RejectedPackage;
