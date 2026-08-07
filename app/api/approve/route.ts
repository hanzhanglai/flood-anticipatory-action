import { putDecision, getDecision } from "@/lib/approvalStore";
import { isEphemeralDeploy } from "@/lib/seed";
import {
  IDENTITY_UNVERIFIED,
  type AuthorizedPackage,
  type RejectedPackage,
  type Decision,
} from "@/lib/authorization";

// ===========================================================================
// APPROVAL ROUTE (Session 4)
//
// POST — freeze a decision (approval or rejection). The SERVER stamps the
//        timestamp, so approval time cannot be forged by the client, and stores
//        the frozen package. There is no code path that approves without an
//        `approver` carrying a human role — the AI cannot reach this route on
//        its own behalf (see lib/authorization.ts).
// GET  — retrieve a decision by ?ref=... (Session 5 reads the frozen package).
//
// Note (flagged): the approver's identity is asserted by the client here — there
// is no login system (user accounts are out of scope per CLAUDE.md). Production
// would authenticate the approver. What is enforced structurally is that SOME
// named human role owns every decision; the AI never does.
// ===========================================================================

export const runtime = "nodejs";

export async function POST(request: Request): Promise<Response> {
  const body = (await request.json().catch(() => null)) as
    | (Partial<AuthorizedPackage> & Partial<RejectedPackage> & { status?: string })
    | null;

  if (!body || !body.referenceNumber || !body.status) {
    return Response.json(
      { ok: false, error: "Missing referenceNumber or status." },
      { status: 400 },
    );
  }

  const now = new Date().toISOString();

  if (body.status === "approved") {
    if (!body.approver?.role || !body.approver?.name) {
      // No human approver → cannot approve. Structurally, not by convention.
      return Response.json(
        { ok: false, error: "Approval requires a named human approver." },
        { status: 400 },
      );
    }
    const pkg: AuthorizedPackage = {
      status: "approved",
      referenceNumber: body.referenceNumber,
      provinceId: body.provinceId ?? "",
      provinceName: body.provinceName ?? "",
      tierState: body.tierState ?? "",
      // Server stamps identity as UNVERIFIED — a client cannot claim otherwise.
      approver: {
        role: body.approver.role,
        name: body.approver.name,
        identityVerification: IDENTITY_UNVERIFIED,
      },
      approvedAt: now, // server-set
      frozenFigures: body.frozenFigures as AuthorizedPackage["frozenFigures"],
      overrides: body.overrides ?? [],
      briefs: body.briefs as AuthorizedPackage["briefs"],
    };
    putDecision(pkg);
    return Response.json({ ok: true, decision: pkg });
  }

  if (body.status === "rejected") {
    if (!body.rejector?.role || !body.rejector?.name) {
      return Response.json(
        { ok: false, error: "Rejection requires a named human." },
        { status: 400 },
      );
    }
    const pkg: RejectedPackage = {
      status: "rejected",
      referenceNumber: body.referenceNumber,
      provinceId: body.provinceId ?? "",
      provinceName: body.provinceName ?? "",
      rejector: {
        role: body.rejector.role,
        name: body.rejector.name,
        identityVerification: IDENTITY_UNVERIFIED,
      },
      rejectedAt: now, // server-set
      reason: body.reason ?? "(no reason given)",
    };
    putDecision(pkg);
    return Response.json({ ok: true, decision: pkg });
  }

  return Response.json({ ok: false, error: "Unknown status." }, { status: 400 });
}

export async function GET(request: Request): Promise<Response> {
  const ref = new URL(request.url).searchParams.get("ref");
  if (!ref) {
    return Response.json({ ok: false, error: "Missing ?ref=" }, { status: 400 });
  }
  const decision: Decision | null = getDecision(ref);
  // ephemeral: on Vercel the store is not durable, so a rendered package is
  // served from bundled seed — the delivery view labels this.
  return Response.json({ ok: true, decision, ephemeral: isEphemeralDeploy() });
}
