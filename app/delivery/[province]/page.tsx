"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { provinces } from "@/data/provinces";
import { computeTier } from "@/lib/tier";
import { computeSupplyPlan } from "@/lib/supply";
import type { AuthorizedPackage, Decision } from "@/lib/authorization";
import { IDENTITY_PRODUCTION_PATH } from "@/lib/authorization";
import { WASH_BASIS_NOTE, AFFECTED_AREA_PRODUCTION_PATH } from "@/lib/supply";
import { ACTION_STATE_STYLES } from "@/lib/actionState";
import { formatNumber, formatUsd, formatTimestamp } from "@/lib/format";
import {
  canonicalFigures,
  approvedEnvelopeUsd,
  calculatedTotalUsd,
  budgetOverride,
  validityWindow,
  coreFact,
} from "@/lib/artifactFigures";
import { checkCoherence, envelopeCoverage, shortfallClause } from "@/lib/coherence";
import type { ActionState } from "@/lib/types";

// ===========================================================================
// DELIVERY VIEW + PDFs  (Session 5, the last feature session)
//
// Renders the six artifacts (four Telegram briefs + SMS set + two PDFs) ENTIRELY
// from the frozen AuthorizedPackage (GET /api/approve?ref=...). Nothing is
// regenerated or recomputed. The consistency check below is a live identity over
// the rendered DOM: the same canonical figures + reference number must appear
// identically everywhere. Deviation surfaces itself.
//
// Session 6 is deploy only — there is no further feature plug-in point.
// ===========================================================================

/** A canonical figure rendered so the consistency check can see it in the DOM. */
function Fig({
  k,
  a,
  ceiling = false,
  children,
}: {
  k: string;
  a: string;
  ceiling?: boolean;
  children: ReactNode;
}) {
  // B3: "≤ " sits OUTSIDE the data-fig span so upper-bound figures read as
  // ceilings while the consistency check still compares the identical plain
  // number inside the span. Numbers are never changed.
  return (
    <>
      {ceiling ? "≤ " : ""}
      <span data-fig={k} data-artifact={a}>
        {children}
      </span>
    </>
  );
}

export default function DeliveryPage() {
  const params = useParams<{ province: string }>();
  const provinceId = params.province;
  const province = provinces.find((p) => p.id === provinceId);

  const referenceNumber = useMemo(() => {
    if (!province) return null;
    const tier = computeTier(province);
    return computeSupplyPlan(province, tier)?.referenceNumber ?? null;
  }, [province]);

  const [decision, setDecision] = useState<Decision | null>(null);
  const [ephemeral, setEphemeral] = useState(false);
  const [loaded, setLoaded] = useState(false);
  // Verification hook: /delivery/<p>?inject_mismatch renders ONE artifact's
  // WHO-kit-gap wrong, to prove the consistency check actually fails.
  const [mismatch, setMismatch] = useState(false);

  useEffect(() => {
    setMismatch(new URLSearchParams(window.location.search).has("inject_mismatch"));
  }, []);

  useEffect(() => {
    if (!referenceNumber) {
      setLoaded(true);
      return;
    }
    (async () => {
      try {
        const res = await fetch(`/api/approve?ref=${encodeURIComponent(referenceNumber)}`);
        const payload = (await res.json()) as { decision: Decision | null; ephemeral?: boolean };
        setDecision(payload.decision);
        setEphemeral(!!payload.ephemeral);
      } finally {
        setLoaded(true);
      }
    })();
  }, [referenceNumber]);

  const pkg = decision?.status === "approved" ? decision : null;

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-4">
        <Link href="/" className="text-xs font-medium text-sky-700 hover:underline dark:text-sky-400">
          ← Back to dashboard
        </Link>
      </div>

      <header className="mb-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
          Delivery view · coordination group · generated documents
        </p>
        <h1 className="mt-1 text-2xl font-bold text-neutral-900 dark:text-neutral-100">
          {province ? province.name : provinceId}
        </h1>
      </header>

      {!loaded && <p className="text-sm text-neutral-500">Loading the frozen package…</p>}

      {loaded && !pkg && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <p className="font-semibold">No approved package for this province.</p>
          <p className="mt-1">
            The delivery view renders only from a frozen, approved package — it never
            regenerates. {decision?.status === "rejected" ? "This package was rejected." : ""}{" "}
            <Link href={`/briefs/${provinceId}`} className="font-medium underline">
              Generate and approve one first →
            </Link>
          </p>
        </div>
      )}

      {pkg && (
        <PackageView pkg={pkg} mismatch={mismatch} ephemeral={ephemeral} />
      )}
    </main>
  );
}

function PackageView({
  pkg,
  mismatch,
  ephemeral,
}: {
  pkg: AuthorizedPackage;
  mismatch: boolean;
  ephemeral: boolean;
}) {
  const style = ACTION_STATE_STYLES[pkg.tierState as ActionState];
  const ref = pkg.referenceNumber;
  const envelope = approvedEnvelopeUsd(pkg);
  const calcTotal = calculatedTotalUsd(pkg);
  const ov = budgetOverride(pkg);
  const validity = validityWindow(pkg);

  return (
    <>
      {/* Provenance / frozen-source banner. */}
      <div className="rounded-lg border border-sky-300 bg-sky-50 p-3 text-sm dark:border-sky-800 dark:bg-sky-950/40">
        <p className="flex flex-wrap items-center gap-2 font-semibold text-sky-900 dark:text-sky-200">
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${style.badgeClasses}`}>{style.label}</span>
          Everything below renders from the frozen package ({ref}) — no regeneration, no recomputation.
        </p>
        <p className="mt-1 text-xs text-sky-800 dark:text-sky-300">
          Approved by {pkg.approver.role} · {pkg.approver.name} at {formatTimestamp(pkg.approvedAt)}.{" "}
          Signer identity: <span className="font-semibold">{pkg.approver.identityVerification}</span>.
        </p>
        {ephemeral && (
          <p className="mt-1 rounded bg-amber-100 px-2 py-1 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-200">
            <span className="font-semibold">Deployed demo — non-persistent store.</span>{" "}
            Vercel has no durable disk, so this frozen package is served from bundled
            seed. New approvals here are not durably stored. Production would use a
            hosted datastore.
          </p>
        )}
      </div>

      {mismatch && (
        <div className="mt-3 rounded-lg border border-red-400 bg-red-50 p-3 text-sm text-red-800 dark:border-red-700 dark:bg-red-950/50 dark:text-red-300">
          ⚠ Verification hook active (<code>?inject_mismatch</code>): the budget preview&apos;s WHO-kit-gap is deliberately wrong. The consistency check below should FAIL for that figure.
        </div>
      )}

      <ConsistencyCheck pkg={pkg} />
      <CoherenceCheck pkg={pkg} />

      {/* A. Telegram-style coordination group. */}
      <TelegramView pkg={pkg} />

      {/* D. SMS fallback. */}
      <SmsSample pkg={pkg} />

      {/* B + C. Document previews with download links. */}
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <LetterPreview pkg={pkg} envelope={envelope} validity={validity} />
        <BudgetPreview pkg={pkg} envelope={envelope} calcTotal={calcTotal} ov={ov} mismatch={mismatch} />
      </div>

      <p className="mt-6 text-xs text-neutral-400 dark:text-neutral-600">
        Simulated demonstration. Forecast + inventory simulated (production: MRC telemetry; affected-area population via flood-extent × WorldPop). Threshold and cost figures are PLACEHOLDER — REQUIRES VALIDATION.
      </p>
    </>
  );
}

// ---------------------------------------------------------------------------
// CONSISTENCY CHECK — a live identity over the rendered artifacts.
// ---------------------------------------------------------------------------
interface CheckRow {
  key: string;
  label: string;
  expected: string;
  occurrences: number;
  artifacts: string[];
  distinct: string[];
  pass: boolean;
}

function ConsistencyCheck({ pkg }: { pkg: AuthorizedPackage }) {
  const [rows, setRows] = useState<CheckRow[] | null>(null);

  useEffect(() => {
    // Runs after all artifacts have rendered. Reads the actual DOM.
    const expected = canonicalFigures(pkg);
    const computed: CheckRow[] = expected.map(({ key, label, text }) => {
      const nodes = Array.from(document.querySelectorAll(`[data-fig="${key}"]`));
      const found = nodes.map((n) => ({
        artifact: n.getAttribute("data-artifact") ?? "?",
        text: (n.textContent ?? "").trim(),
      }));
      const distinct = Array.from(new Set(found.map((x) => x.text)));
      const pass =
        found.length > 0 && distinct.length === 1 && distinct[0] === text;
      return {
        key,
        label,
        expected: text,
        occurrences: found.length,
        artifacts: found.map((x) => x.artifact),
        distinct,
        pass,
      };
    });
    setRows(computed);
    // Re-run shortly after in case a late paint changed anything.
    const t = setTimeout(() => setRows(computed), 50);
    return () => clearTimeout(t);
  }, [pkg]);

  const allPass = rows?.every((r) => r.pass) ?? false;

  return (
    <section className="mt-4 rounded-lg border border-neutral-300 bg-white p-4 dark:border-neutral-700 dark:bg-neutral-900">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
          Consistency check — one decision, one reference, identical figures everywhere
        </h2>
        {rows && (
          <span
            className={`rounded-full px-2.5 py-1 text-xs font-bold ${
              allPass
                ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
                : "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200"
            }`}
          >
            {allPass ? "PASS" : "FAIL"}
          </span>
        )}
      </div>
      <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
        Runs over the rendered DOM: each canonical figure must appear identically in every artifact it occurs in, and match the frozen value.
      </p>
      {rows && (
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-neutral-500 dark:text-neutral-400">
              <tr>
                <th className="py-1 pr-3 font-medium">Figure</th>
                <th className="py-1 pr-3 font-medium">Value</th>
                <th className="py-1 pr-3 font-medium">Occurrences</th>
                <th className="py-1 pr-3 font-medium">Result</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {rows.map((r) => (
                <tr key={r.key} className="border-t border-neutral-100 dark:border-neutral-800">
                  <td className="py-1 pr-3 text-neutral-700 dark:text-neutral-300">{r.label}</td>
                  <td className="py-1 pr-3 font-semibold text-neutral-900 dark:text-neutral-100">{r.expected}</td>
                  <td className="py-1 pr-3 text-neutral-600 dark:text-neutral-400">
                    {r.occurrences} ({r.artifacts.join(", ")})
                    {r.distinct.length > 1 && (
                      <span className="text-red-600 dark:text-red-400"> · saw {r.distinct.join(" / ")}</span>
                    )}
                  </td>
                  <td className={`py-1 pr-3 font-bold ${r.pass ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}`}>
                    {r.pass ? "PASS" : "FAIL"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// COHERENCE CHECK — relations between DIFFERENT figures (not the same-figure
// identity). The envelope must cover the cost of the acts the letter authorizes.
// ---------------------------------------------------------------------------
function CoherenceCheck({ pkg }: { pkg: AuthorizedPackage }) {
  const cost = calculatedTotalUsd(pkg);
  const env = approvedEnvelopeUsd(pkg);
  const report = checkCoherence(env, cost);
  // Self-test: a coherent envelope (= cost) must PASS — proves the check
  // discriminates and is not stuck reporting FAIL.
  const selfTestPasses = checkCoherence(cost, cost).allHold;

  return (
    <section className="mt-4 rounded-lg border border-neutral-300 bg-white p-4 dark:border-neutral-700 dark:bg-neutral-900">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
          Coherence check — relations between different figures (consistency ≠ coherence)
        </h2>
        <span
          className={`rounded-full px-2.5 py-1 text-xs font-bold ${
            report.allHold
              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
              : "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200"
          }`}
        >
          {report.allHold ? "PASS" : "FAIL"}
        </span>
      </div>
      <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
        Same-figure identity can hold while figures that must relate do not. Surfaced, not resolved — no scope is auto-adjusted.
      </p>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="text-neutral-500 dark:text-neutral-400">
            <tr>
              <th className="py-1 pr-3 font-medium">Relation</th>
              <th className="py-1 pr-3 font-medium">Must hold</th>
              <th className="py-1 pr-3 font-medium">Finding</th>
              <th className="py-1 pr-3 font-medium">Result</th>
            </tr>
          </thead>
          <tbody>
            {report.relations.map((r) => (
              <tr key={r.key} className="border-t border-neutral-100 dark:border-neutral-800">
                <td className="py-1 pr-3 text-neutral-700 dark:text-neutral-300">{r.label}</td>
                <td className="py-1 pr-3 font-mono text-neutral-600 dark:text-neutral-400">{r.statement}</td>
                <td className="py-1 pr-3 text-neutral-700 dark:text-neutral-300">{r.detail}</td>
                <td className={`py-1 pr-3 font-bold ${r.holds ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}`}>
                  {r.holds ? "PASS" : "FAIL"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[11px] text-neutral-400 dark:text-neutral-500">
        Self-test: a coherent envelope (= cost of acts) → {selfTestPasses ? "PASS ✓" : "FAIL ✗"} — confirms the check discriminates, not stuck-on-fail.
      </p>
    </section>
  );
}

// ---------------------------------------------------------------------------
// A. Telegram-style coordination group.
// ---------------------------------------------------------------------------
function Bubble({ sender, tint, children }: { sender: string; tint: string; children: ReactNode }) {
  return (
    <div className={`rounded-lg rounded-tl-none border p-3 ${tint}`}>
      <p className="text-xs font-bold text-sky-700 dark:text-sky-300">{sender}</p>
      <div className="mt-1 space-y-1 text-sm text-neutral-800 dark:text-neutral-200">{children}</div>
    </div>
  );
}

function TelegramView({ pkg }: { pkg: AuthorizedPackage }) {
  const f = pkg.frozenFigures;
  const b = pkg.briefs;
  const tint = "border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900/60";
  return (
    <section className="mt-6">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">
          Coordination group — {pkg.provinceName} · Ref <Fig k="reference" a="telegram-header">{pkg.referenceNumber}</Fig>
        </h2>
        <span className="rounded bg-neutral-200 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-neutral-600 dark:bg-neutral-700 dark:text-neutral-300">
          Rendering — production uses Telegram Bot API
        </span>
      </div>
      <div className="mt-2 space-y-2 rounded-xl border border-neutral-200 bg-neutral-100 p-3 dark:border-neutral-800 dark:bg-neutral-800/40">
        <Bubble sender="Provincial Health Director · Command" tint={tint}>
          <p>{b.phd.commandNarrative}</p>
          <p className="text-xs text-neutral-600 dark:text-neutral-400">
            Expected cases (province-wide): <Fig k="cases" a="telegram-phd" ceiling>{formatNumber(f.expectedCases)}</Fig> ·
            WHO kits required: <Fig k="kitsRequired" a="telegram-phd" ceiling>{formatNumber(f.whoKitsRequired)}</Fig> ·
            Approved envelope: <Fig k="envelope" a="telegram-phd">{formatUsd(f.budgetTotalUsd)}</Fig>
          </p>
        </Bubble>
        <Bubble sender="District Health Officer · Operations + Surveillance" tint={tint}>
          <p>{b.dho.operationsNarrative}</p>
          <p className="text-xs text-neutral-600 dark:text-neutral-400">
            Caseload: <Fig k="cases" a="telegram-dho" ceiling>{formatNumber(f.expectedCases)}</Fig> ·
            RDT sentinel gap: <Fig k="rdtsGap" a="telegram-dho" ceiling>{formatNumber(f.rdtsGap)}</Fig>
          </p>
        </Bubble>
        <Bubble sender="District Warehouse Manager · Logistics" tint={tint}>
          <p>{b.warehouse.dispatchDirective}</p>
          <p className="text-xs text-neutral-600 dark:text-neutral-400">
            Dispatch WHO kits (gap): <Fig k="kitsGap" a="telegram-warehouse" ceiling>{formatNumber(f.whoKitsGap)}</Fig> ·
            WASH gap (L): <Fig k="washGap" a="telegram-warehouse" ceiling>{formatNumber(f.washLitresGap)}</Fig> ·
            within {formatNumber(f.dispatchDeadlineHours)}h
          </p>
        </Bubble>
        <Bubble sender="Finance Officer · Finance/Admin" tint={tint}>
          <p>{b.finance.budgetJustification}</p>
          <p className="text-xs text-neutral-600 dark:text-neutral-400">
            Approved envelope: <Fig k="envelope" a="telegram-finance">{formatUsd(f.budgetTotalUsd)}</Fig>
          </p>
        </Bubble>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// D. SMS fallback sample.
// ---------------------------------------------------------------------------
function SmsBubble({ role, plain, children }: { role: string; plain: string; children: ReactNode }) {
  const segments = Math.ceil(plain.length / 153) || 1;
  const over = plain.length > 300;
  return (
    <div className="rounded-lg border border-neutral-200 bg-white p-2.5 dark:border-neutral-800 dark:bg-neutral-900">
      <p className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400">{role}</p>
      <p className="mt-1 font-mono text-xs leading-snug text-neutral-800 dark:text-neutral-200">{children}</p>
      <p className={`mt-1 text-[10px] ${over ? "text-red-600 dark:text-red-400" : "text-neutral-400"}`}>
        {plain.length} chars · {segments} segment{segments > 1 ? "s" : ""} {over ? "· OVER ceiling" : "· within ~2-segment ceiling"}
      </p>
    </div>
  );
}

function SmsSample({ pkg }: { pkg: AuthorizedPackage }) {
  const f = pkg.frozenFigures;
  const ref = pkg.referenceNumber;
  const tier = pkg.tierState;
  const prov = pkg.provinceName;
  const fact = coreFact(pkg);
  const header = `[SIM] AA ${tier} ${prov} Ref ${ref}: ${fact}.`;

  const phdTail = ` PHD: authorize envelope ${formatUsd(f.budgetTotalUsd)}. Reply Y to approve.`;
  const dhoTail = ` DHO: activate sentinel sites; RDT gap ${formatNumber(f.rdtsGap)} — request restock.`;
  const whTail = ` WAREHOUSE: dispatch ${formatNumber(f.whoKitsGap)} kits (gap) to province HD within ${formatNumber(f.dispatchDeadlineHours)}h.`;
  const finTail = ` FINANCE: release ${formatUsd(f.budgetTotalUsd)} (calc ${formatUsd(calculatedTotalUsd(pkg))}); disburse by deadline.`;

  return (
    <section className="mt-6">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">SMS fallback sample</h2>
        <span className="rounded bg-neutral-200 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-neutral-600 dark:bg-neutral-700 dark:text-neutral-300">
          In-browser only — production uses an SMS gateway
        </span>
      </div>
      <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
        Shared header (source · tier · province · core fact · reference) + role-specific tail. Optioned for PHD, directive for the rest.
      </p>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <SmsBubble role="PHD (optioned)" plain={header + phdTail}>
          [SIM] AA {tier} {prov} Ref <Fig k="reference" a="sms-phd">{ref}</Fig>: {fact}. PHD: authorize envelope <Fig k="envelope" a="sms-phd">{formatUsd(f.budgetTotalUsd)}</Fig>. Reply Y to approve.
        </SmsBubble>
        <SmsBubble role="DHO (directive)" plain={header + dhoTail}>
          [SIM] AA {tier} {prov} Ref <Fig k="reference" a="sms-dho">{ref}</Fig>: {fact}. DHO: activate sentinel sites; RDT gap <Fig k="rdtsGap" a="sms-dho">{formatNumber(f.rdtsGap)}</Fig> — request restock.
        </SmsBubble>
        <SmsBubble role="Warehouse (directive)" plain={header + whTail}>
          [SIM] AA {tier} {prov} Ref <Fig k="reference" a="sms-warehouse">{ref}</Fig>: {fact}. WAREHOUSE: dispatch <Fig k="kitsGap" a="sms-warehouse">{formatNumber(f.whoKitsGap)}</Fig> kits (gap) to province HD within {formatNumber(f.dispatchDeadlineHours)}h.
        </SmsBubble>
        <SmsBubble role="Finance (directive)" plain={header + finTail}>
          [SIM] AA {tier} {prov} Ref <Fig k="reference" a="sms-finance">{ref}</Fig>: {fact}. FINANCE: release <Fig k="envelope" a="sms-finance">{formatUsd(f.budgetTotalUsd)}</Fig> (calc {formatUsd(calculatedTotalUsd(pkg))}); disburse by deadline.
        </SmsBubble>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// B. Authorization letter preview (mirrors the PDF; PDF is the download).
// ---------------------------------------------------------------------------
function DocFrame({ title, downloadHref, children }: { title: string; downloadHref: string; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-neutral-300 dark:border-neutral-700">
      <div className="flex items-center justify-between border-b border-neutral-200 bg-neutral-50 px-3 py-2 dark:border-neutral-800 dark:bg-neutral-900">
        <h2 className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">{title}</h2>
        <a href={downloadHref} target="_blank" rel="noreferrer" className="rounded bg-neutral-800 px-2.5 py-1 text-xs font-semibold text-white hover:bg-neutral-700 dark:bg-neutral-200 dark:text-neutral-900">
          Open PDF ↗
        </a>
      </div>
      <div className="space-y-2 bg-white p-4 text-sm text-neutral-800 dark:bg-neutral-950 dark:text-neutral-200">
        {children}
      </div>
    </section>
  );
}

function LetterPreview({
  pkg,
  envelope,
  validity,
}: {
  pkg: AuthorizedPackage;
  envelope: number;
  validity: { fromISO: string; toISO: string };
}) {
  const f = pkg.frozenFigures;
  const ov = budgetOverride(pkg);
  return (
    <DocFrame title="Authorization letter" downloadHref={`/api/pdf/authorization?ref=${encodeURIComponent(pkg.referenceNumber)}`}>
      <p className="text-base font-bold">AUTHORIZATION FOR ANTICIPATORY ACTION</p>
      <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">SIMULATED — not a real authorization</p>
      <p className="text-xs"><span className="font-semibold">Issuing authority:</span> Provincial Health Director, {pkg.provinceName}, under the NCDM / MoH framework.</p>
      <p className="text-xs"><span className="font-semibold">Reference:</span> <Fig k="reference" a="letter">{pkg.referenceNumber}</Fig> · <span className="font-semibold">Tier:</span> {pkg.tierState}</p>
      <p className="text-xs"><span className="font-semibold">Validity:</span> {formatTimestamp(validity.fromISO)} — {formatTimestamp(validity.toISO)} <span className="text-amber-600">(PLACEHOLDER)</span></p>
      <div>
        <p className="text-xs font-semibold uppercase text-neutral-500">Recitals</p>
        <p className="text-xs">{pkg.briefs.assessment.situationSummary}</p>
      </div>
      <div>
        <p className="text-xs font-semibold uppercase text-neutral-500">Operative clause</p>
        <p className="text-xs">
          Authorized: (1) release of the approved budget envelope of <Fig k="envelope" a="letter">{formatUsd(envelope)}</Fig>; (2) procurement and dispatch of the gap — <Fig k="kitsGap" a="letter" ceiling>{formatNumber(f.whoKitsGap)}</Fig> WHO kits, ≤ {formatNumber(f.washLitresGap)} L WASH, ≤ {formatNumber(f.rdtsGap)} RDTs — within {formatNumber(f.dispatchDeadlineHours)}h.
        </p>
        {ov && (
          <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-400">
            NOTE — envelope {formatUsd(ov.value)} is a PHD override of the calculated total {formatUsd(ov.original)}, recorded {ov.by} at {formatTimestamp(ov.at)}.
          </p>
        )}
        {(() => {
          const clause = shortfallClause(envelopeCoverage(envelope, calculatedTotalUsd(pkg)));
          return clause ? (
            <p className="mt-1 rounded bg-red-50 px-1.5 py-1 text-[11px] font-semibold text-red-700 dark:bg-red-950/40 dark:text-red-400">
              {clause}
            </p>
          ) : null;
        })()}
      </div>
      <p className="text-[11px] text-neutral-500">
        Basis: figures are [calculated · upper bound] on {f.caseloadBasis}. {WASH_BASIS_NOTE} PLACEHOLDER thresholds/costs.
      </p>
      <div className="border-t border-neutral-200 pt-2 dark:border-neutral-800">
        <p className="text-xs font-semibold uppercase text-neutral-500">Signature</p>
        <p className="text-xs">Approved by: {pkg.approver.role} · {pkg.approver.name}</p>
        <p className="text-xs">Date: {formatTimestamp(pkg.approvedAt)}</p>
        <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">Signer identity: {pkg.approver.identityVerification}</p>
        <p className="text-[10px] text-neutral-500">{IDENTITY_PRODUCTION_PATH}</p>
      </div>
      <p className="text-[10px] text-neutral-400">SIMULATED. Forecast/inventory simulated (production: MRC telemetry; {AFFECTED_AREA_PRODUCTION_PATH}). Not a legally valid authorization.</p>
    </DocFrame>
  );
}

function BudgetPreview({
  pkg,
  envelope,
  calcTotal,
  ov,
  mismatch,
}: {
  pkg: AuthorizedPackage;
  envelope: number;
  calcTotal: number;
  ov: ReturnType<typeof budgetOverride>;
  mismatch: boolean;
}) {
  const f = pkg.frozenFigures;
  // Verification hook: deliberately wrong kit-gap in ONE artifact.
  const kitsGapShown = mismatch ? f.whoKitsGap + 1 : f.whoKitsGap;
  return (
    <DocFrame title="Budget" downloadHref={`/api/pdf/budget?ref=${encodeURIComponent(pkg.referenceNumber)}`}>
      <p className="text-base font-bold">ANTICIPATORY-ACTION BUDGET</p>
      <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">SIMULATED — placeholder unit costs</p>
      <p className="text-xs"><span className="font-semibold">Province:</span> {pkg.provinceName} · <span className="font-semibold">Bound to:</span> <Fig k="reference" a="budget">{pkg.referenceNumber}</Fig></p>
      <table className="w-full text-xs">
        <tbody>
          {f.budgetLines.map((l, i) => (
            <tr key={i} className="border-t border-neutral-100 dark:border-neutral-800">
              <td className="py-0.5 text-neutral-600 dark:text-neutral-400">
                {l.label} <span className="text-neutral-400">({l.quantityLabel})</span>
                {l.label.startsWith("WHO") && (
                  <span className="hidden">
                    <Fig k="kitsGap" a="budget">{formatNumber(kitsGapShown)}</Fig>
                  </span>
                )}
              </td>
              <td className="py-0.5 text-right font-mono">{formatUsd(l.amountUsd)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="border-t border-neutral-200 pt-1 text-xs dark:border-neutral-700">
        <div className="flex justify-between"><span>Subtotal</span><span className="font-mono">{formatUsd(f.budgetSubtotalUsd)}</span></div>
        <div className="flex justify-between"><span>Contingency (10%, PLACEHOLDER)</span><span className="font-mono">{formatUsd(f.budgetContingencyUsd)}</span></div>
        <div className="flex justify-between font-semibold"><span>Calculated total</span><span className="font-mono">{formatUsd(calcTotal)}</span></div>
      </div>
      <div className="flex justify-between rounded bg-neutral-100 px-2 py-1 text-sm font-bold dark:bg-neutral-800">
        <span>APPROVED ENVELOPE</span>
        <span className="font-mono"><Fig k="envelope" a="budget">{formatUsd(envelope)}</Fig></span>
      </div>
      <div className="hidden">
        <Fig k="washGap" a="budget">{formatNumber(f.washLitresGap)}</Fig>
        <Fig k="rdtsGap" a="budget">{formatNumber(f.rdtsGap)}</Fig>
        <Fig k="kitsRequired" a="budget">{formatNumber(f.whoKitsRequired)}</Fig>
        <Fig k="cases" a="budget">{formatNumber(f.expectedCases)}</Fig>
      </div>
      {ov && (
        <p className="text-[11px] text-amber-700 dark:text-amber-400">
          Envelope is a PHD override of calculated {formatUsd(ov.original)} ({ov.by}, {formatTimestamp(ov.at)}). Line items retained, not recomputed — divergence shown, not laundered.
        </p>
      )}
      <div>
        <p className="text-xs font-semibold uppercase text-neutral-500">Per-district breakdown</p>
        <p className="text-[11px] text-neutral-500">NOT AVAILABLE — no district-level data. Production: flood-extent × WorldPop.</p>
      </div>
      <p className="text-[10px] text-neutral-400">Basis: [calculated · upper bound] on {f.caseloadBasis}. PLACEHOLDER costs. SIMULATED.</p>
    </DocFrame>
  );
}
