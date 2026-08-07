"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { BriefsAi } from "@/lib/briefs";
import { useParams } from "next/navigation";
import Link from "next/link";
import { provinces } from "@/data/provinces";
import type { BriefsResponse, BriefsSuccess } from "@/lib/briefs";
import { computeTier, type TierComputation } from "@/lib/tier";
import { computeSupplyPlan, type SupplyPlan } from "@/lib/supply";
import {
  IDENTITY_UNVERIFIED,
  IDENTITY_PRODUCTION_PATH,
  type AuthorityRole,
  type Decision,
  type OverrideRecord,
} from "@/lib/authorization";
import { PROVINCE_OFFICIALS, FALLBACK_TIMEOUT_MINUTES } from "@/config/officials";
import { checkCoherence, type CoherenceReport } from "@/lib/coherence";
import { ACTION_STATE_STYLES } from "@/lib/actionState";
import {
  formatNumber,
  formatUsd,
  formatPercent,
  formatTimestamp,
} from "@/lib/format";
import {
  TierTag,
  Unavailable,
  Figure,
  PlaceholderPill,
  CaseloadBasisBanner,
  ProvenanceNote,
  StockGapBar,
} from "@/app/components/briefAtoms";
import { WASH_BASIS_NOTE, AFFECTED_AREA_PRODUCTION_PATH } from "@/lib/supply";
import { AUTHORIZATION_VALIDITY_HOURS } from "@/lib/artifactFigures";

// ===========================================================================
// ROLE BRIEFS + APPROVAL GATE  (Sessions 3–4)
//
// Session 3 fans one assessment into four role briefs. Session 4 wraps them in
// the governance gate: edit-then-approve, structured overrides of [calculated]
// figures, tier-1 actions proceeding under standing authority, PHD→Deputy
// succession, and freeze-on-approval.
//
// =====================================================================
// >>> SESSION 5 PLUG-IN POINT — DELIVERY VIEW + PDFs <<<
//
// Session 5 renders the Telegram-style delivery view, the authorization and
// budget PDFs, and the SMS fallback sample. It MUST read the FROZEN package
// from GET /api/approve?ref=<referenceNumber> (the AuthorizedPackage stored on
// approval) and render from `frozenFigures` + `briefs` + `overrides` — it must
// NOT call /api/briefs again. The reference number, figures, approver, and
// overrides are all in the frozen package, so the six artifacts stay identical.
// This page already demonstrates the pattern: on load it checks the store and,
// if a package is approved, renders read-only from the frozen figures instead
// of regenerating.
//
// REQUIRED in Session 5: the authorization letter's signature block AND the
// delivery view MUST render `approver.identityVerification` (currently
// "UNVERIFIED — client-asserted, no authentication") next to the signer's name.
// It is in the frozen package; dropping it between the package and the PDF is
// the exact downstream-loss error already fixed for the caseload basis. The
// production path (MoH/NCDM roster authentication) is IDENTITY_PRODUCTION_PATH.
// =====================================================================
// ===========================================================================

// --- The canonical figures that may be overridden, and how to format them ---
// Keyed by name so the SAME figure updates in every brief at once (cross-brief
// consistency). Overrides do NOT recompute derived figures — see the recommend-
// ation banner in the approval panel and the note below.
type FigureKey =
  | "expectedCases"
  | "severeCases"
  | "moderateCases"
  | "whoKitsRequired"
  | "whoKitsGap"
  | "washLitresRequired"
  | "washLitresGap"
  | "rdtsRequired"
  | "rdtsGap"
  | "budgetTotalUsd";

/** True if any of the given figure keys has been overridden — so a role tile
 * flips to "edited" when an override touches a figure it displays (no blind spot). */
function overrideTouches(
  overrides: Record<string, OverrideRecord>,
  keys: FigureKey[],
): boolean {
  return keys.some((k) => k in overrides);
}

// ---------------------------------------------------------------------------
// Edit context — passed to every brief so figures/prose know the edit state
// without prop-drilling through four differently-shaped components.
// ---------------------------------------------------------------------------
interface EditCtx {
  /** True only while the PHD/Deputy is actively editing (pre-decision). */
  editMode: boolean;
  /** False once a decision is frozen — everything becomes read-only. */
  interactive: boolean;
  overrides: Record<string, OverrideRecord>;
  onOverride: (
    fieldKey: FigureKey,
    label: string,
    original: number,
    value: number,
  ) => void;
  onRevert: (fieldKey: FigureKey) => void;
  proseGet: (path: string) => string;
  proseSet: (path: string, value: string) => void;
  /** The current (possibly edited) AI content, for reading list fields. */
  ai: BriefsAi | null;
  /** Name of whoever currently holds authority (for the override record). */
  authorityName: string;
}
const EditContext = createContext<EditCtx | null>(null);
function useEdit(): EditCtx {
  const c = useContext(EditContext);
  if (!c) throw new Error("useEdit must be used inside EditContext");
  return c;
}

export default function BriefsPage() {
  const params = useParams<{ province: string }>();
  const provinceId = params.province;
  const province = provinces.find((p) => p.id === provinceId);

  // Deterministic figures computed client-side (pure functions, no secrets).
  const tier = useMemo(() => (province ? computeTier(province) : null), [province]);
  const supply = useMemo(
    () => (province && tier ? computeSupplyPlan(province, tier) : null),
    [province, tier],
  );
  const referenceNumber = supply?.referenceNumber ?? null;

  const officials = province ? PROVINCE_OFFICIALS[provinceId] : undefined;

  // Live-generation state.
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<BriefsSuccess | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Approval / decision state.
  const [decision, setDecision] = useState<Decision | null>(null);

  // Edit state.
  const [editMode, setEditMode] = useState(false);
  const [editedAi, setEditedAi] = useState<BriefsSuccess["ai"] | null>(null);
  const [overrides, setOverrides] = useState<Record<string, OverrideRecord>>({});
  const [authorityHolder, setAuthorityHolder] = useState<AuthorityRole>("PHD");
  const [submitting, setSubmitting] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  // Two-level PHD interface (B4): the overview IS the decision; detail is for
  // verification/editing.
  const [viewMode, setViewMode] = useState<"overview" | "detail">("overview");

  // A brief section is "edited" if its current prose differs from what the model
  // returned — so edits are never a blind spot on the overview.
  const sectionEdited = (sec: keyof BriefsSuccess["ai"]): boolean =>
    !!(data && editedAi && JSON.stringify(editedAi[sec]) !== JSON.stringify(data.ai[sec]));

  const authorityName =
    authorityHolder === "PHD"
      ? (officials?.phd ?? "PHD")
      : (officials?.deputy ?? "Deputy");

  const generate = useCallback(async () => {
    setLoading(true);
    setError(null);
    setData(null);
    setEditedAi(null);
    setOverrides({});
    try {
      const res = await fetch("/api/briefs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ provinceId }),
      });
      const payload: BriefsResponse = await res.json();
      if (payload.ok) {
        setData(payload);
        setEditedAi(payload.ai);
      } else setError(payload.error);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed.");
    } finally {
      setLoading(false);
    }
  }, [provinceId]);

  // On mount: check the store first. If a decision exists, render from the
  // FROZEN package (do not regenerate). Otherwise generate live once.
  const started = useRef<string | null>(null);
  useEffect(() => {
    if (!referenceNumber) {
      // Not a triggered province — let generate() surface the honest error.
      if (started.current !== provinceId) {
        started.current = provinceId;
        generate();
      }
      return;
    }
    if (started.current === provinceId) return;
    started.current = provinceId;
    (async () => {
      try {
        const res = await fetch(
          `/api/approve?ref=${encodeURIComponent(referenceNumber)}`,
        );
        const payload = (await res.json()) as { ok: boolean; decision: Decision | null };
        if (payload.decision) {
          setDecision(payload.decision);
          if (payload.decision.status === "approved") {
            setEditedAi(payload.decision.briefs);
          }
          return; // frozen — do not regenerate
        }
      } catch {
        /* fall through to generate */
      }
      generate();
    })();
  }, [referenceNumber, provinceId, generate]);

  // --- Prose editing helpers -------------------------------------------------
  const proseGet = useCallback(
    (path: string): string => {
      if (!editedAi) return "";
      const [sec, field] = path.split(".") as [
        keyof BriefsSuccess["ai"],
        string,
      ];
      const section = editedAi[sec] as unknown as Record<string, string>;
      return section?.[field] ?? "";
    },
    [editedAi],
  );
  const proseSet = useCallback((path: string, value: string) => {
    setEditedAi((prev) => {
      if (!prev) return prev;
      const [sec, field] = path.split(".");
      const section = { ...(prev[sec as keyof typeof prev] as object), [field]: value };
      return { ...prev, [sec]: section };
    });
  }, []);

  // --- Override helpers ------------------------------------------------------
  const onOverride = useCallback(
    (fieldKey: FigureKey, label: string, original: number, value: number) => {
      setOverrides((prev) => ({
        ...prev,
        [fieldKey]: {
          fieldKey,
          label,
          original,
          value,
          by: authorityName,
          at: new Date().toISOString(),
        },
      }));
    },
    [authorityName],
  );
  const onRevert = useCallback((fieldKey: FigureKey) => {
    setOverrides((prev) => {
      const next = { ...prev };
      delete next[fieldKey];
      return next;
    });
  }, []);

  // --- Build the render model + effective figures ----------------------------
  const approved = decision?.status === "approved" ? decision : null;
  const rejected = decision?.status === "rejected" ? decision : null;

  const effectiveSupply: SupplyPlan | null = approved
    ? approved.frozenFigures
    : (data?.supply ?? supply);

  const displayOverrides: Record<string, OverrideRecord> = approved
    ? Object.fromEntries(approved.overrides.map((o) => [o.fieldKey, o]))
    : overrides;

  const interactive = !decision; // once decided, read-only

  // Resolve a figure through overrides (same key -> same value everywhere).
  const eff = useCallback(
    (key: FigureKey, raw: number): number =>
      displayOverrides[key] ? displayOverrides[key].value : raw,
    [displayOverrides],
  );

  // Coherence at override time: does the (possibly overridden) envelope still
  // cover the calculated cost of the acts the letter will authorize? The cost of
  // acts is the calculated budget total (data.supply.budgetTotalUsd), which is
  // never recomputed by an override. Surfaced before commit so the PHD cuts the
  // envelope knowingly rather than shipping an unfunded operative clause.
  const liveCoherence: CoherenceReport | null = data
    ? checkCoherence(
        eff("budgetTotalUsd", data.supply.budgetTotalUsd),
        data.supply.budgetTotalUsd,
      )
    : null;

  // --- Approve / reject ------------------------------------------------------
  async function approve() {
    if (!effectiveSupply || !tier || !editedAi) return;
    setSubmitting(true);
    const s = effectiveSupply;
    const frozenFigures: SupplyPlan = {
      ...s,
      expectedCases: eff("expectedCases", s.expectedCases),
      severeCases: eff("severeCases", s.severeCases),
      moderateCases: eff("moderateCases", s.moderateCases),
      whoKitsRequired: eff("whoKitsRequired", s.whoKitsRequired),
      whoKitsGap: eff("whoKitsGap", s.whoKitsGap),
      washLitresRequired: eff("washLitresRequired", s.washLitresRequired),
      washLitresGap: eff("washLitresGap", s.washLitresGap),
      rdtsRequired: eff("rdtsRequired", s.rdtsRequired),
      rdtsGap: eff("rdtsGap", s.rdtsGap),
      budgetTotalUsd: eff("budgetTotalUsd", s.budgetTotalUsd),
    };
    try {
      const res = await fetch("/api/approve", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          status: "approved",
          referenceNumber,
          provinceId,
          provinceName: province?.name ?? provinceId,
          tierState: tier.state,
          approver: { role: authorityHolder, name: authorityName },
          frozenFigures,
          overrides: Object.values(overrides),
          briefs: editedAi,
        }),
      });
      const payload = (await res.json()) as { ok: boolean; decision?: Decision; error?: string };
      if (payload.ok && payload.decision) setDecision(payload.decision);
      else setError(payload.error ?? "Approval failed.");
    } finally {
      setSubmitting(false);
    }
  }

  async function reject() {
    setSubmitting(true);
    try {
      const res = await fetch("/api/approve", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          status: "rejected",
          referenceNumber,
          provinceId,
          provinceName: province?.name ?? provinceId,
          rejector: { role: authorityHolder, name: authorityName },
          reason: rejectReason.trim() || "(no reason given)",
        }),
      });
      const payload = (await res.json()) as { ok: boolean; decision?: Decision; error?: string };
      if (payload.ok && payload.decision) setDecision(payload.decision);
      else setError(payload.error ?? "Rejection failed.");
    } finally {
      setSubmitting(false);
      setRejecting(false);
    }
  }

  // Model the briefs render from (live data, or frozen figures if approved).
  const model =
    effectiveSupply && tier && (data || approved)
      ? {
          provinceId,
          provinceName: province?.name ?? provinceId,
          referenceNumber: referenceNumber ?? "",
          tier,
          supply: effectiveSupply,
        }
      : null;

  const ctx: EditCtx = {
    editMode: editMode && interactive,
    interactive,
    overrides: displayOverrides,
    onOverride,
    onRevert,
    proseGet,
    proseSet,
    ai: editedAi,
    authorityName,
  };

  return (
    <main className="mx-auto max-w-[1600px] px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-4">
        <Link href="/" className="text-xs font-medium text-sky-700 hover:underline dark:text-sky-400">
          ← Back to dashboard
        </Link>
      </div>

      <header className="mb-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
          Role-differentiated briefs · approval gate
        </p>
        <h1 className="mt-1 text-2xl font-bold text-neutral-900 dark:text-neutral-100">
          {province ? province.name : provinceId}
        </h1>
        {model && (
          <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
            <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${ACTION_STATE_STYLES[model.tier.state].badgeClasses}`}>
              {ACTION_STATE_STYLES[model.tier.state].label}
            </span>
            <span className="font-mono text-xs text-neutral-600 dark:text-neutral-400">
              Ref {model.referenceNumber}
            </span>
          </div>
        )}
      </header>

      {loading && <p className="text-sm text-neutral-500">Generating four briefs from one Claude call… (live)</p>}

      {error && (
        <div className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-800 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300">
          <span className="font-semibold">Failed.</span> {error}
          <button type="button" onClick={generate} className="ml-3 rounded bg-red-600 px-2 py-0.5 text-xs font-semibold text-white hover:bg-red-700">
            Retry
          </button>
        </div>
      )}

      {data?.preGenerated && (
        <div className="mb-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <span className="font-semibold">Pre-generated (no live call).</span> This
          deployment has no API key, so these briefs are served from bundled seed
          captured from a real earlier run — labelled like the SIMULATED forecast
          feed. The tier, supply, and budget are still computed deterministically.
          Live generation runs locally with a key.
        </div>
      )}

      {(model || decision) && (
        <EditContext.Provider value={ctx}>
          {decision ? (
            /* Decided: frozen banner + read-only briefs for the record. */
            <>
              <ApprovalPanel
                decision={decision}
                officials={officials}
                authorityHolder={authorityHolder}
                authorityName={authorityName}
                overrideCount={Object.keys(overrides).length}
                coherence={liveCoherence}
                editMode={editMode}
                submitting={submitting}
                rejecting={rejecting}
                rejectReason={rejectReason}
                onToggleEdit={() => setEditMode((v) => !v)}
                onSimulateTimeout={() => setAuthorityHolder("DEPUTY")}
                onApprove={approve}
                onStartReject={() => setRejecting(true)}
                onCancelReject={() => setRejecting(false)}
                onChangeReason={setRejectReason}
                onConfirmReject={reject}
                onReset={() => {
                  setDecision(null);
                  setAuthorityHolder("PHD");
                  setViewMode("overview");
                  generate();
                }}
              />
              {model && !rejected && (
                <div className="mt-4 grid gap-4 lg:grid-cols-2 xl:grid-cols-4">
                  <PhdBrief m={model} />
                  <DhoBrief m={model} />
                  <WarehouseBrief m={model} />
                  <FinanceBrief m={model} />
                </div>
              )}
            </>
          ) : model && viewMode === "overview" ? (
            /* Pending, overview: the decision surface (B4). */
            <Overview
              m={model}
              eff={eff}
              officials={officials}
              authorityHolder={authorityHolder}
              authorityName={authorityName}
              overrides={Object.values(overrides)}
              coherence={liveCoherence}
              editedPhd={
                sectionEdited("phd") ||
                sectionEdited("assessment") ||
                overrideTouches(overrides, ["expectedCases", "whoKitsRequired", "whoKitsGap", "budgetTotalUsd"])
              }
              editedDho={
                sectionEdited("dho") ||
                overrideTouches(overrides, ["expectedCases", "severeCases", "moderateCases", "rdtsRequired", "rdtsGap"])
              }
              editedWarehouse={
                sectionEdited("warehouse") ||
                overrideTouches(overrides, ["whoKitsRequired", "whoKitsGap", "washLitresRequired", "washLitresGap", "rdtsRequired", "rdtsGap"])
              }
              editedFinance={
                sectionEdited("finance") ||
                overrideTouches(overrides, ["budgetTotalUsd"])
              }
              submitting={submitting}
              rejecting={rejecting}
              rejectReason={rejectReason}
              onSimulateTimeout={() => setAuthorityHolder("DEPUTY")}
              onApprove={approve}
              onStartReject={() => setRejecting(true)}
              onCancelReject={() => setRejecting(false)}
              onChangeReason={setRejectReason}
              onConfirmReject={reject}
              onViewDetail={() => setViewMode("detail")}
            />
          ) : model ? (
            /* Pending, detail: verify & edit. */
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setViewMode("overview")}
                  className="rounded border border-neutral-300 px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-100 dark:border-neutral-600 dark:text-neutral-300 dark:hover:bg-neutral-800"
                >
                  ← Back to overview (the decision)
                </button>
                <div className="flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
                  Detail — verify &amp; edit. Edits show as edited on the overview.
                  <button
                    type="button"
                    onClick={() => setEditMode((v) => !v)}
                    className="rounded border border-sky-300 bg-sky-50 px-2.5 py-1 font-semibold text-sky-800 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300"
                  >
                    {editMode ? "Done editing" : "Edit briefs"}
                  </button>
                </div>
              </div>
              <div className="mt-4 grid gap-4 lg:grid-cols-2 xl:grid-cols-4">
                <PhdBrief m={model} />
                <DhoBrief m={model} />
                <WarehouseBrief m={model} />
                <FinanceBrief m={model} />
              </div>
            </>
          ) : null}
        </EditContext.Provider>
      )}
    </main>
  );
}

type RenderModel = {
  provinceId: string;
  provinceName: string;
  referenceNumber: string;
  tier: TierComputation;
  supply: SupplyPlan;
};
type Eff = (key: FigureKey, raw: number) => number;

// ---------------------------------------------------------------------------
// OVERVIEW — the two-level PHD interface's top level (B4/B5).
//
// This IS the decision, not a table of contents. Approval is possible from here
// without a single click into detail: the authorized ACTS (as verbs), the money
// and timing, ALL exceptions gathered in one block above the button, succession,
// Tier-1-proceeding, and four role tiles. Detail is only for verification/edit.
// ---------------------------------------------------------------------------
function Overview(props: {
  m: RenderModel;
  eff: Eff;
  officials?: { phd: string; deputy: string };
  authorityHolder: AuthorityRole;
  authorityName: string;
  overrides: OverrideRecord[];
  coherence: CoherenceReport | null;
  editedPhd: boolean;
  editedDho: boolean;
  editedWarehouse: boolean;
  editedFinance: boolean;
  submitting: boolean;
  rejecting: boolean;
  rejectReason: string;
  onSimulateTimeout: () => void;
  onApprove: () => void;
  onStartReject: () => void;
  onCancelReject: () => void;
  onChangeReason: (v: string) => void;
  onConfirmReject: () => void;
  onViewDetail: () => void;
}) {
  const { m, eff, coherence, overrides, officials } = props;
  const s = m.supply;
  const style = ACTION_STATE_STYLES[m.tier.state];
  const envelope = eff("budgetTotalUsd", s.budgetTotalUsd);
  const kitsGap = eff("whoKitsGap", s.whoKitsGap);
  const deadline = s.dispatchDeadlineHours;
  const isEscalate = m.tier.state === "ESCALATE";
  const hasOverride = overrides.length > 0;
  const shortfall = coherence && !coherence.allHold ? coherence.envelope : null;
  const anyEdit =
    props.editedPhd || props.editedDho || props.editedWarehouse || props.editedFinance || hasOverride;

  const acts = [
    { verb: "Release funds", detail: `authorised envelope ${formatUsd(envelope)}` },
    {
      verb: "Authorise dispatch",
      detail: `≤ ${formatNumber(kitsGap)} WHO kits + WASH + RDTs (the gap) to ${m.provinceName} provincial health dept, within ${formatNumber(deadline)} h`,
    },
    { verb: "Intensify surveillance", detail: "activate RDT sentinel sites; project caseload" },
    ...(isEscalate
      ? [{ verb: "Escalate to national", detail: "request out-of-province resources" }]
      : []),
  ];

  const tiles = [
    {
      role: "Provincial Health Director",
      section: "Command",
      ask: "Own the activation: release funds & authorise dispatch.",
      flags: 1 + 1 + (hasOverride ? 1 : 0) + (shortfall ? 1 : 0),
      edited: props.editedPhd,
    },
    {
      role: "District Health Officer",
      section: "Operations + Surveillance",
      ask: "Activate sentinel surveillance; project caseload (ceiling).",
      flags: 1,
      edited: props.editedDho,
    },
    {
      role: "District Warehouse Manager",
      section: "Logistics",
      ask: `Dispatch ≤ ${formatNumber(kitsGap)} WHO kits (the gap) by the deadline.`,
      flags: 1 + (shortfall ? 1 : 0),
      edited: props.editedWarehouse,
    },
    {
      role: "Finance Officer",
      section: "Finance/Admin",
      ask: `Release ${formatUsd(envelope)}; disburse by the deadline.`,
      flags: 1 + (hasOverride ? 1 : 0) + (shortfall ? 1 : 0),
      edited: props.editedFinance,
    },
  ];

  return (
    <div className="mt-2 space-y-4">
      {/* Title row. */}
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${style.badgeClasses}`}>
          {style.label}
        </span>
        <span className="font-mono text-xs text-neutral-600 dark:text-neutral-400">Ref {m.referenceNumber}</span>
        {anyEdit && (
          <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-sky-800 dark:bg-sky-950 dark:text-sky-300">
            Edited
          </span>
        )}
        <span className="ml-auto text-xs text-neutral-500 dark:text-neutral-400">This overview is the decision.</span>
      </div>

      {/* Authorized ACTS as verbs — the PHD approves acts, not numbers. */}
      <div className="rounded-lg border border-neutral-300 bg-white p-4 dark:border-neutral-700 dark:bg-neutral-900">
        <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">On approval, you authorize:</h2>
        <ul className="mt-2 space-y-1.5">
          {acts.map((a) => (
            <li key={a.verb} className="flex items-baseline gap-2 text-sm">
              <span className="font-bold text-neutral-900 dark:text-neutral-100">{a.verb}</span>
              <span className="text-neutral-600 dark:text-neutral-400">— {a.detail}</span>
            </li>
          ))}
        </ul>
        {/* Money & timing — values primary. */}
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div>
            <p className="font-mono text-lg font-bold text-neutral-900 dark:text-neutral-100">{formatUsd(envelope)}</p>
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400">Approved envelope</p>
          </div>
          <div>
            <p className={`font-mono text-lg font-bold ${shortfall ? "text-red-700 dark:text-red-400" : "text-neutral-900 dark:text-neutral-100"}`}>
              {shortfall ? formatUsd(shortfall.shortfallUsd) : "$0"}
            </p>
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400">Funding shortfall</p>
          </div>
          <div>
            <p className="font-mono text-lg font-bold text-neutral-900 dark:text-neutral-100">{formatNumber(deadline)} h</p>
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400">Dispatch deadline</p>
          </div>
          <div>
            <p className="font-mono text-lg font-bold text-neutral-900 dark:text-neutral-100">{AUTHORIZATION_VALIDITY_HOURS} h</p>
            <p className="flex items-center gap-1 text-[11px] text-neutral-500 dark:text-neutral-400">
              Validity <PlaceholderPill />
            </p>
          </div>
        </div>
      </div>

      {/* Succession + Tier-1 (unchanged governance surface). */}
      <div className="rounded-lg border border-neutral-300 bg-white p-4 dark:border-neutral-700 dark:bg-neutral-900">
        <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
          Awaiting: PHD {officials?.phd} · Fallback: Deputy {officials?.deputy} after {FALLBACK_TIMEOUT_MINUTES} min · Readiness actions proceeding under standing authority
        </p>
        <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
          Current authority:{" "}
          <span className="font-semibold text-neutral-700 dark:text-neutral-300">
            {props.authorityHolder} · {props.authorityName}
          </span>
          {props.authorityHolder === "PHD" && (
            <button type="button" onClick={props.onSimulateTimeout} className="ml-2 rounded border border-neutral-300 px-1.5 py-0.5 text-[11px] font-medium text-neutral-600 hover:bg-neutral-100 dark:border-neutral-600 dark:text-neutral-300 dark:hover:bg-neutral-800">
              Simulate {FALLBACK_TIMEOUT_MINUTES}-min timeout → Deputy
            </button>
          )}
        </p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <div className="rounded border border-emerald-300 bg-emerald-50 p-2 text-xs text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
            <p className="font-semibold">Proceeding now — standing authority</p>
            <p>Pre-position on-hand stock · alert district staff. Reversible, within mandate — no wait.</p>
          </div>
          <div className="rounded border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            <p className="font-semibold">Awaiting a named human</p>
            <p>Release the envelope · authorise procurement/dispatch of the gap. Irreversible — one human must own it.</p>
          </div>
        </div>
      </div>

      {/* ALL exceptions, one set, directly above the approve button (B5). */}
      <div className="rounded-lg border border-amber-400 bg-amber-50 p-4 dark:border-amber-700 dark:bg-amber-950/40">
        <h2 className="text-sm font-bold text-amber-900 dark:text-amber-200">
          Before you approve — {2 + (hasOverride ? 1 : 0) + (shortfall ? 1 : 0)} exceptions to own
        </h2>
        <ul className="mt-2 space-y-2 text-xs text-amber-900 dark:text-amber-200">
          {hasOverride && (
            <li>
              <span className="font-semibold">Manual override.</span>{" "}
              {overrides.map((o, i) => (
                <span key={i} className="font-mono">
                  {o.label}: {formatNumber(o.original)} → {formatNumber(o.value)} ({o.by}){i < overrides.length - 1 ? "; " : ""}
                </span>
              ))}{" "}
              Derived figures are not auto-recomputed.
            </li>
          )}
          <li>
            <span className="font-semibold">Upper-bound basis.</span> Supply &amp; budget figures are ceilings computed on province_total_population — affected-area population is unavailable, so they are plausibly well above real need.
          </li>
          <li>
            <span className="font-semibold">Unverified signer.</span> {IDENTITY_UNVERIFIED}. {IDENTITY_PRODUCTION_PATH}
          </li>
          {shortfall && (
            <li>
              <span className="font-semibold">Coherence shortfall.</span> The envelope covers {shortfall.coveragePct}% of the authorized acts — {formatUsd(shortfall.shortfallUsd)} short. A scope decision or supplementary funding is required; approval states this on the letter but does not resolve it.
            </li>
          )}
        </ul>
      </div>

      {/* Four role summary tiles — role, ask, flags, edited, link to detail. */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.role} className="rounded-lg border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-neutral-900 dark:text-neutral-100">{t.role}</p>
                <p className="text-[10px] text-neutral-500 dark:text-neutral-400">{t.section}</p>
              </div>
              <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                {t.flags} flag{t.flags === 1 ? "" : "s"}
              </span>
            </div>
            <p className="mt-1.5 text-[11px] text-neutral-600 dark:text-neutral-400">{t.ask}</p>
            <div className="mt-2 flex items-center justify-between">
              {t.edited ? (
                <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-sky-800 dark:bg-sky-950 dark:text-sky-300">
                  Edited
                </span>
              ) : (
                <span />
              )}
              <button type="button" onClick={props.onViewDetail} className="text-[11px] font-medium text-sky-700 hover:underline dark:text-sky-400">
                Verify / edit →
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* The decision. */}
      <div className="rounded-lg border border-neutral-300 bg-white p-4 dark:border-neutral-700 dark:bg-neutral-900">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={props.submitting} onClick={props.onApprove} className="rounded bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50">
            Approve as {props.authorityHolder} · {props.authorityName}
          </button>
          {!props.rejecting ? (
            <button type="button" onClick={props.onStartReject} className="rounded bg-neutral-700 px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-800">
              Reject
            </button>
          ) : (
            <div className="flex flex-1 items-center gap-2">
              <input
                type="text"
                value={props.rejectReason}
                onChange={(e) => props.onChangeReason(e.target.value)}
                placeholder="Reason for rejection (logged)"
                className="min-w-0 flex-1 rounded border border-neutral-300 px-2 py-1.5 text-sm dark:border-neutral-600 dark:bg-neutral-800"
              />
              <button type="button" disabled={props.submitting} onClick={props.onConfirmReject} className="rounded bg-red-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50">
                Confirm reject
              </button>
              <button type="button" onClick={props.onCancelReject} className="rounded border border-neutral-300 px-2 py-1.5 text-sm dark:border-neutral-600">
                Cancel
              </button>
            </div>
          )}
        </div>
        <p className="mt-2 text-[11px] text-neutral-400 dark:text-neutral-500">
          The AI cannot appear here: approval requires a human role (PHD or Deputy). Succession only moves between humans; if neither acts, the package waits.
        </p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Approval panel — the governance centrepiece.
// ---------------------------------------------------------------------------
function ApprovalPanel(props: {
  decision: Decision | null;
  officials?: { phd: string; deputy: string };
  authorityHolder: AuthorityRole;
  authorityName: string;
  overrideCount: number;
  coherence: CoherenceReport | null;
  editMode: boolean;
  submitting: boolean;
  rejecting: boolean;
  rejectReason: string;
  onToggleEdit: () => void;
  onSimulateTimeout: () => void;
  onApprove: () => void;
  onStartReject: () => void;
  onCancelReject: () => void;
  onChangeReason: (v: string) => void;
  onConfirmReject: () => void;
  onReset: () => void;
}) {
  const { decision, officials } = props;

  if (decision?.status === "approved") {
    return (
      <div className="rounded-lg border border-emerald-400 bg-emerald-50 p-4 dark:border-emerald-700 dark:bg-emerald-950/40">
        <p className="font-semibold text-emerald-900 dark:text-emerald-200">
          ✓ AUTHORIZED — package frozen. Session 5 renders from this, not a regeneration.
        </p>
        <p className="mt-1 text-sm text-emerald-800 dark:text-emerald-300">
          Approved by <strong>{decision.approver.role} · {decision.approver.name}</strong>{" "}
          at {formatTimestamp(decision.approvedAt)} · Ref {decision.referenceNumber}
        </p>
        <p className="mt-1 rounded bg-amber-100 px-2 py-1 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          Signer identity: <strong>{decision.approver.identityVerification}</strong>. {IDENTITY_PRODUCTION_PATH}
        </p>
        <Link href={`/delivery/${decision.provinceId}`} className="mt-2 inline-block rounded bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-800">
          Open delivery view + PDFs →
        </Link>
        {decision.overrides.length > 0 && (
          <div className="mt-2 text-xs text-emerald-900 dark:text-emerald-200">
            <p className="font-semibold">Overrides recorded ({decision.overrides.length}):</p>
            <ul className="mt-0.5 space-y-0.5 font-mono">
              {decision.overrides.map((o, i) => (
                <li key={i}>
                  {o.label}: {formatNumber(o.original)} → {formatNumber(o.value)} · {o.by} · {formatTimestamp(o.at)}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    );
  }

  if (decision?.status === "rejected") {
    return (
      <div className="rounded-lg border border-neutral-400 bg-neutral-100 p-4 dark:border-neutral-600 dark:bg-neutral-800">
        <p className="font-semibold text-neutral-800 dark:text-neutral-200">
          ✕ REJECTED — package not authorized.
        </p>
        <p className="mt-1 text-sm text-neutral-700 dark:text-neutral-300">
          Rejected by <strong>{decision.rejector.role} · {decision.rejector.name}</strong>{" "}
          at {formatTimestamp(decision.rejectedAt)} · Ref {decision.referenceNumber}
        </p>
        <p className="mt-1 text-sm text-neutral-700 dark:text-neutral-300">
          Logged reason: <em>{decision.reason}</em>
        </p>
        <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
          Signer identity: <strong>{decision.rejector.identityVerification}</strong>. {IDENTITY_PRODUCTION_PATH}
        </p>
        <button type="button" onClick={props.onReset} className="mt-2 rounded bg-neutral-800 px-2.5 py-1 text-xs font-semibold text-white hover:bg-neutral-700 dark:bg-neutral-200 dark:text-neutral-900">
          Generate a new package
        </button>
      </div>
    );
  }

  // Pending — the live gate.
  return (
    <div className="rounded-lg border border-neutral-300 bg-white p-4 dark:border-neutral-700 dark:bg-neutral-900">
      {/* Succession display. */}
      <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
        Awaiting: PHD {officials?.phd} · Fallback: Deputy {officials?.deputy} after {FALLBACK_TIMEOUT_MINUTES} min · Readiness actions proceeding under standing authority
      </p>
      <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
        Current authority:{" "}
        <span className="font-semibold text-neutral-700 dark:text-neutral-300">
          {props.authorityHolder} · {props.authorityName}
        </span>
        {props.authorityHolder === "PHD" && (
          <button type="button" onClick={props.onSimulateTimeout} className="ml-2 rounded border border-neutral-300 px-1.5 py-0.5 text-[11px] font-medium text-neutral-600 hover:bg-neutral-100 dark:border-neutral-600 dark:text-neutral-300 dark:hover:bg-neutral-800">
            Simulate {FALLBACK_TIMEOUT_MINUTES}-min timeout → Deputy assumes authority
          </button>
        )}
      </p>

      {/* Tier-1 proceeding vs irreversible awaiting. */}
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <div className="rounded border border-emerald-300 bg-emerald-50 p-2 text-xs text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
          <p className="font-semibold">Proceeding now — standing authority</p>
          <p>Pre-position on-hand stock · alert district staff. Reversible, within mandate — these do not wait for approval.</p>
        </div>
        <div className="rounded border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <p className="font-semibold">Awaiting a named human</p>
          <p>Release the budget envelope · authorize procurement/dispatch of the gap. Irreversible commitment — one human must own it.</p>
        </div>
      </div>

      {props.overrideCount > 0 && (
        <p className="mt-2 rounded bg-amber-100 px-2 py-1 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          ⚠ {props.overrideCount} manual override(s). Derived figures are NOT auto-recomputed — the calculated basis is retained and each override is recorded (original → new → who). Divergence is surfaced, not laundered.
        </p>
      )}

      {props.coherence && !props.coherence.allHold && (
        <div className="mt-2 rounded border border-red-400 bg-red-50 px-2 py-1.5 text-xs text-red-800 dark:border-red-700 dark:bg-red-950/50 dark:text-red-300">
          <p className="font-semibold">⚠ Coherence: the envelope will not fund the operative clause.</p>
          <p className="mt-0.5">
            Envelope {formatUsd(props.coherence.envelope.approvedEnvelopeUsd)} covers only {props.coherence.envelope.coveragePct}% of the {formatUsd(props.coherence.envelope.costOfAuthorizedActsUsd)} authorized procurement. Cutting the envelope does not cut the authorized acts — the letter would command procurement it cannot pay for. The {formatUsd(props.coherence.envelope.shortfallUsd)} shortfall needs a scope decision or supplementary funding; approving will state this in the operative clause, not resolve it. You may proceed knowingly.
          </p>
        </div>
      )}

      <p className="mt-2 rounded bg-amber-100 px-2 py-1 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-200">
        Before you decide: the signature will be recorded as{" "}
        <strong>{IDENTITY_UNVERIFIED}</strong>. {IDENTITY_PRODUCTION_PATH}
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={props.onToggleEdit} className="rounded border border-sky-300 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300">
          {props.editMode ? "Done editing" : "Edit briefs"}
        </button>
        <button type="button" disabled={props.submitting} onClick={props.onApprove} className="rounded bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50">
          Approve as {props.authorityHolder} · {props.authorityName}
        </button>
        {!props.rejecting ? (
          <button type="button" onClick={props.onStartReject} className="rounded bg-neutral-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-neutral-800">
            Reject
          </button>
        ) : (
          <div className="flex flex-1 items-center gap-2">
            <input
              type="text"
              value={props.rejectReason}
              onChange={(e) => props.onChangeReason(e.target.value)}
              placeholder="Reason for rejection (logged)"
              className="min-w-0 flex-1 rounded border border-neutral-300 px-2 py-1 text-xs dark:border-neutral-600 dark:bg-neutral-800"
            />
            <button type="button" disabled={props.submitting} onClick={props.onConfirmReject} className="rounded bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50">
              Confirm reject
            </button>
            <button type="button" onClick={props.onCancelReject} className="rounded border border-neutral-300 px-2 py-1 text-xs dark:border-neutral-600">
              Cancel
            </button>
          </div>
        )}
      </div>
      <p className="mt-2 text-[11px] text-neutral-400 dark:text-neutral-500">
        The AI cannot appear here: approval requires a human role (PHD or Deputy). There is no system/AI authority in the type system — succession only moves between humans, and if neither acts the package simply waits.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Editable AI prose — textarea in edit mode, plain text otherwise.
// ---------------------------------------------------------------------------
function EditableAiProse({ label, path }: { label?: string; path: string }) {
  const { editMode, proseGet, proseSet } = useEdit();
  const value = proseGet(path);
  return (
    <div>
      {label && (
        <p className="mb-0.5 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
          {label} <TierTag tier="AI-reasoned" />
        </p>
      )}
      {editMode ? (
        <textarea
          value={value}
          onChange={(e) => proseSet(path, e.target.value)}
          className="w-full rounded border border-sky-300 bg-sky-50/50 p-1.5 text-sm text-neutral-800 dark:border-sky-800 dark:bg-sky-950/20 dark:text-neutral-200"
          rows={Math.max(2, Math.ceil(value.length / 60))}
        />
      ) : (
        <p className="text-sm text-neutral-700 dark:text-neutral-300">{value}</p>
      )}
    </div>
  );
}

// A read-only list of AI-authored items (key concerns, mobilization options).
// Free-text array editing is deferred; these display from the current AI content.
function AiList({ label, path }: { label: string; path: string }) {
  const { ai } = useEdit();
  const [sec, field] = path.split(".") as [keyof BriefsAi, string];
  const items = ai
    ? ((ai[sec] as unknown as Record<string, string[]>)?.[field] ?? [])
    : [];
  return (
    <div>
      <p className="mb-0.5 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
        {label} <TierTag tier="AI-reasoned" />
      </p>
      <ul className="list-disc space-y-0.5 pl-5 text-sm text-neutral-700 dark:text-neutral-300">
        {items.map((it, i) => (
          <li key={i}>{it}</li>
        ))}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Overridable [calculated] figure — the provenance-critical control. A
// calculated figure is never free-text-edited; overriding it opens a numeric
// input and RECORDS the change (original → new → who → when), shown as a badge.
// ---------------------------------------------------------------------------
function OverridableFig({
  label,
  fieldKey,
  raw,
  format,
  upperBound = false,
  placeholder = false,
}: {
  label: string;
  fieldKey: FigureKey;
  raw: number;
  format: (n: number) => string;
  upperBound?: boolean;
  placeholder?: boolean;
}) {
  const { editMode, overrides, onOverride, onRevert } = useEdit();
  const ov = overrides[fieldKey];
  const value = ov ? ov.value : raw;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  function save() {
    const n = Number(draft.replace(/[$,\s]/g, ""));
    if (!Number.isNaN(n) && n !== raw) onOverride(fieldKey, label, raw, n);
    setEditing(false);
  }

  return (
    <div className="border-t border-neutral-100 py-1 first:border-t-0 dark:border-neutral-800">
      <div className="flex items-baseline justify-between gap-3">
        {/* Provenance is stated once per block (ProvenanceNote); only EXCEPTIONS
            are marked inline here — the override badge and any placeholder. */}
        <span className="flex flex-wrap items-center gap-1 text-[11px] text-neutral-500 dark:text-neutral-400">
          {label}
          {placeholder && <PlaceholderPill />}
          {ov && (
            <span className="rounded border border-amber-400 bg-amber-100 px-1 py-0.5 font-mono text-[9px] font-semibold text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200">
              [override]
            </span>
          )}
        </span>
        <span className="text-right font-mono text-sm font-semibold text-neutral-900 dark:text-neutral-100">
          {upperBound && !ov ? `≤ ${format(value)}` : format(value)}
        </span>
      </div>

      {ov && (
        <p className="mt-0.5 text-right font-mono text-[10px] text-amber-700 dark:text-amber-300">
          was {format(ov.original)} → {format(ov.value)} · {ov.by} · {formatTimestamp(ov.at)}
        </p>
      )}

      {editMode && !editing && (
        <div className="mt-0.5 text-right">
          <button type="button" onClick={() => { setDraft(String(value)); setEditing(true); }} className="text-[10px] font-medium text-sky-700 hover:underline dark:text-sky-400">
            Override…
          </button>
          {ov && (
            <button type="button" onClick={() => onRevert(fieldKey)} className="ml-2 text-[10px] font-medium text-neutral-500 hover:underline">
              revert
            </button>
          )}
        </div>
      )}

      {editMode && editing && (
        <div className="mt-1 flex items-center justify-end gap-1">
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            className="w-28 rounded border border-amber-400 px-1.5 py-0.5 text-right font-mono text-xs dark:border-amber-700 dark:bg-neutral-800"
          />
          <button type="button" onClick={save} className="rounded bg-amber-600 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-amber-700">
            Record override
          </button>
          <button type="button" onClick={() => setEditing(false)} className="rounded border border-neutral-300 px-1.5 py-0.5 text-[10px] dark:border-neutral-600">
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}

// --- Brief shell -----------------------------------------------------------
function BriefShell({ role, section, length, children }: { role: string; section: string; length: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-neutral-200 bg-white p-4 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
      <div className="border-b border-neutral-200 pb-2 dark:border-neutral-800">
        <h2 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">{role}</h2>
        <p className="text-[11px] text-neutral-500 dark:text-neutral-400">{section} · {length}</p>
      </div>
      {children}
    </section>
  );
}

function BasisBanner({ s }: { s: SupplyPlan }) {
  return (
    <CaseloadBasisBanner basis={s.caseloadBasis} washNote={WASH_BASIS_NOTE} productionPath={AFFECTED_AREA_PRODUCTION_PATH} />
  );
}

// --- PHD (Command) — longest -----------------------------------------------
function PhdBrief({ m }: { m: RenderModel }) {
  const s = m.supply;
  const provincePop = provinces.find((p) => p.id === m.provinceId)?.population ?? 0;
  return (
    <BriefShell role="Provincial Health Director" section="Command" length="Longest">
      <div className="flex items-center gap-1 text-xs">
        Severity tier <TierTag tier="calculated" />
        <span className={`ml-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${ACTION_STATE_STYLES[m.tier.state].badgeClasses}`}>
          {ACTION_STATE_STYLES[m.tier.state].label}
        </span>
      </div>
      <BasisBanner s={s} />
      <EditableAiProse label="Command narrative" path="phd.commandNarrative" />
      <EditableAiProse label="Situation" path="assessment.situationSummary" />
      <AiList label="Key concerns" path="assessment.keyConcerns" />

      <EditableAiProse label="Population impact" path="assessment.populationImpact" />
      <div>
        <Figure label="Province total population" value={formatNumber(provincePop)} tier="looked up" />
        <div className="flex items-baseline justify-between gap-3 border-t border-neutral-100 py-1 dark:border-neutral-800">
          <span className="text-xs text-neutral-500 dark:text-neutral-400">Affected-area population</span>
          <Unavailable needs="no affected-zone data in feed" />
        </div>
      </div>

      <EditableAiProse label="Resource ask" path="phd.resourceAskNarrative" />
      <div>
        <ProvenanceNote>
          All figures below <TierTag tier="calculated" upperBound /> — ceilings (≤), unless overridden.
        </ProvenanceNote>
        <OverridableFig label="Expected cases (province-wide)" fieldKey="expectedCases" raw={s.expectedCases} format={formatNumber} upperBound placeholder />
        <OverridableFig label="WHO kits required" fieldKey="whoKitsRequired" raw={s.whoKitsRequired} format={formatNumber} upperBound />
        <OverridableFig label="WHO kits gap" fieldKey="whoKitsGap" raw={s.whoKitsGap} format={formatNumber} upperBound />
        <OverridableFig label="Budget envelope" fieldKey="budgetTotalUsd" raw={s.budgetTotalUsd} format={formatUsd} upperBound />
      </div>

      <AiList label="Mobilization options" path="phd.mobilizationOptions" />
      <EditableAiProse label="Recommendation" path="phd.recommendation" />
      <Figure label="Reference number" value={m.referenceNumber} tier="calculated" />
    </BriefShell>
  );
}

// --- DHO (Operations + Surveillance) — medium ------------------------------
function DhoBrief({ m }: { m: RenderModel }) {
  const s = m.supply;
  return (
    <BriefShell role="District Health Officer" section="Operations + Surveillance" length="Medium">
      <EditableAiProse label="Operations" path="dho.operationsNarrative" />
      <BasisBanner s={s} />
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-xs text-neutral-500 dark:text-neutral-400">Affected communes</span>
        <Unavailable needs="no commune-level data" />
      </div>
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">Caseload projection</p>
        <ProvenanceNote>
          <TierTag tier="calculated" upperBound /> — ceilings (≤), province-wide basis.
        </ProvenanceNote>
        <OverridableFig label="Expected cases (province-wide)" fieldKey="expectedCases" raw={s.expectedCases} format={formatNumber} upperBound placeholder />
        <OverridableFig label="Severe cases" fieldKey="severeCases" raw={s.severeCases} format={formatNumber} upperBound />
        <OverridableFig label="Moderate cases" fieldKey="moderateCases" raw={s.moderateCases} format={formatNumber} upperBound />
      </div>
      <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-2.5 dark:border-neutral-800 dark:bg-neutral-900/50">
        <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-neutral-600 dark:text-neutral-300">Surveillance</p>
        <EditableAiProse path="dho.surveillanceNarrative" />
        <div className="mt-2">
          <ProvenanceNote>
            RDT supply line — <TierTag tier="calculated" upperBound /> (ceilings), except on hand <TierTag tier="looked up" />.
          </ProvenanceNote>
          <OverridableFig label="RDTs required" fieldKey="rdtsRequired" raw={s.rdtsRequired} format={formatNumber} upperBound />
          <Figure label="RDTs on hand" value={formatNumber(s.rdtsOnHand)} tier="looked up" />
          <OverridableFig label="RDT sentinel gap" fieldKey="rdtsGap" raw={s.rdtsGap} format={formatNumber} upperBound />
        </div>
        <div className="mt-1 flex items-baseline justify-between gap-3">
          <span className="text-xs text-neutral-500 dark:text-neutral-400">Incoming supply (stock ETA)</span>
          <Unavailable needs="no logistics ETA feed" />
        </div>
        <div className="mt-2">
          <EditableAiProse label="Community outreach script" path="dho.outreachScript" />
        </div>
      </div>
    </BriefShell>
  );
}

// --- Warehouse (Logistics) — shortest --------------------------------------
function WarehouseBrief({ m }: { m: RenderModel }) {
  const s = m.supply;
  const { editMode, overrides } = useEdit();
  const kitsGap = overrides["whoKitsGap"]?.value ?? s.whoKitsGap;
  const washGap = overrides["washLitresGap"]?.value ?? s.washLitresGap;
  const rdtsGap = overrides["rdtsGap"]?.value ?? s.rdtsGap;
  return (
    <BriefShell role="District Warehouse Manager" section="Logistics" length="Shortest — pick-list">
      <div className="rounded-lg border border-neutral-300 bg-neutral-100 p-2 dark:border-neutral-700 dark:bg-neutral-800">
        <p className="mb-0.5 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
          Dispatch directive <TierTag tier="AI-reasoned" />
        </p>
        <EditableAiProse path="warehouse.dispatchDirective" />
      </div>
      <BasisBanner s={s} />
      <div>
        <ProvenanceNote>
          On hand <TierTag tier="looked up" /> vs shortfall <TierTag tier="calculated" upperBound /> (a ceiling).
        </ProvenanceNote>
        <StockGapBar label="WHO diarrhoeal kits" onHand={s.whoKitsOnHand} gap={kitsGap} deadlineHours={s.dispatchDeadlineHours} formatNum={formatNumber} />
        <StockGapBar label="WASH (litres)" onHand={s.washLitresOnHand} gap={washGap} deadlineHours={s.dispatchDeadlineHours} formatNum={formatNumber} />
        <StockGapBar label="RDTs" onHand={s.rdtsOnHand} gap={rdtsGap} deadlineHours={s.dispatchDeadlineHours} formatNum={formatNumber} />
      </div>
      {editMode && (
        <div className="rounded border border-neutral-200 p-2 dark:border-neutral-800">
          <ProvenanceNote>Adjust figures (override records the change):</ProvenanceNote>
          <OverridableFig label="WHO kits required" fieldKey="whoKitsRequired" raw={s.whoKitsRequired} format={formatNumber} upperBound />
          <OverridableFig label="WHO kits gap" fieldKey="whoKitsGap" raw={s.whoKitsGap} format={formatNumber} upperBound />
          <OverridableFig label="WASH litres gap" fieldKey="washLitresGap" raw={s.washLitresGap} format={formatNumber} upperBound />
          <OverridableFig label="RDT gap" fieldKey="rdtsGap" raw={s.rdtsGap} format={formatNumber} upperBound />
        </div>
      )}
      <div>
        <div className="flex items-baseline justify-between gap-3 py-1">
          <span className="text-xs text-neutral-500 dark:text-neutral-400">Destination</span>
          <span className="text-right text-xs font-semibold text-neutral-900 dark:text-neutral-100">{m.provinceName} provincial health dept</span>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-xs text-neutral-500 dark:text-neutral-400">Specific district health centre</span>
          <Unavailable needs="not in feed" />
        </div>
        <Figure label="Dispatch deadline" value={`within ${formatNumber(s.dispatchDeadlineHours)} h`} tier="calculated" />
      </div>
    </BriefShell>
  );
}

// --- Finance (Finance/Admin) — medium-short --------------------------------
function FinanceBrief({ m }: { m: RenderModel }) {
  const s = m.supply;
  return (
    <BriefShell role="Finance Officer" section="Finance / Admin" length="Medium-short">
      <EditableAiProse label="Justification" path="finance.budgetJustification" />
      <BasisBanner s={s} />
      <div>
        <p className="mb-0.5 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
          Budget breakdown <TierTag tier="calculated" upperBound />
        </p>
        <div className="space-y-0.5">
          {s.budgetLines.map((line, i) => (
            <div key={i} className="flex items-baseline justify-between gap-3 border-t border-neutral-100 py-1 first:border-t-0 dark:border-neutral-800">
              <span className="text-xs text-neutral-600 dark:text-neutral-400">
                {line.label} <span className="text-neutral-400">({line.quantityLabel})</span>
              </span>
              <span className="font-mono text-xs font-semibold text-neutral-900 dark:text-neutral-100">{formatUsd(line.amountUsd)}</span>
            </div>
          ))}
          <div className="flex items-baseline justify-between gap-3 border-t border-neutral-200 py-1 dark:border-neutral-700">
            <span className="text-xs text-neutral-600 dark:text-neutral-400">Subtotal</span>
            <span className="font-mono text-xs">{formatUsd(s.budgetSubtotalUsd)}</span>
          </div>
          <div className="flex items-baseline justify-between gap-3 py-1">
            <span className="flex items-center gap-1 text-xs text-neutral-600 dark:text-neutral-400">Contingency (10%) <PlaceholderPill /></span>
            <span className="font-mono text-xs">{formatUsd(s.budgetContingencyUsd)}</span>
          </div>
        </div>
        {/* Grand total = the authorized envelope — overridable by the PHD. */}
        <OverridableFig label="Grand total (authorized envelope)" fieldKey="budgetTotalUsd" raw={s.budgetTotalUsd} format={formatUsd} upperBound />
      </div>
      <Figure label="Authorization reference" value={m.referenceNumber} tier="calculated" />
      <Figure label="Assumed planning attack rate" value={formatPercent(s.assumedAttackRate)} tier="calculated" placeholder />
      <EditableAiProse label="Disbursement" path="finance.disbursementNarrative" />
      <Figure label="Disbursement by" value={`within ${formatNumber(s.dispatchDeadlineHours)} h`} tier="calculated" />
    </BriefShell>
  );
}
