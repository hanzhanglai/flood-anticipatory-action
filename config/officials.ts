// ===========================================================================
// NAMED OFFICIALS — the humans in the approval chain, per province.
//
// The approval gate names a Provincial Health Director (primary approver) and a
// pre-named Deputy (fallback on timeout). These are FICTIONAL PLACEHOLDER names
// for the demo — REQUIRES VALIDATION against the real provincial roster.
//
// Note what is NOT in this file: there is no "system" or "AI" entry. Only
// humans can hold approval authority (see lib/authorization.ts).
// ===========================================================================

export interface ProvinceOfficials {
  /** Provincial Health Director — primary approver (Command role). */
  phd: string;
  /** Pre-named deputy — assumes authority if the PHD times out. */
  deputy: string;
}

export const PROVINCE_OFFICIALS: Record<string, ProvinceOfficials> = {
  "stung-treng": { phd: "Dr. Sok Chan (PLACEHOLDER)", deputy: "Mr. Chea Vibol (PLACEHOLDER)" },
  kratie: { phd: "Dr. Meas Sophal (PLACEHOLDER)", deputy: "Ms. Chan Dara (PLACEHOLDER)" },
  "kampong-cham": { phd: "Dr. Ly Sovann (PLACEHOLDER)", deputy: "Mr. Kong Vireak (PLACEHOLDER)" },
  "prey-veng": { phd: "Dr. Pich Sothea (PLACEHOLDER)", deputy: "Ms. Nou Kanha (PLACEHOLDER)" },
};

/** The fallback timeout, shown in the succession display. PLACEHOLDER. */
export const FALLBACK_TIMEOUT_MINUTES = 45;
