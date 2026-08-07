// ---------------------------------------------------------------------------
// Small presentational atoms shared by the four briefs. Pure components — no
// state — so they render inside the client briefs page without issue.
// ---------------------------------------------------------------------------

import { PLACEHOLDER_LABEL } from "@/config/thresholds";

/**
 * Provenance tag — the dashboard's three-tier vocabulary, plus one modifier.
 *
 * `upperBound` distinguishes two things that both used to read as [calculated]:
 *   - [calculated]                 — a deterministic formula applying a published
 *                                    standard to the input the standard specifies
 *                                    (a unit-cost × quantity, the reference number).
 *   - [calculated · upper bound]   — the same formula applied to a SUBSTITUTED
 *                                    basis: province_total_population standing in
 *                                    for the unavailable affected-area population,
 *                                    or Sphere applied to caseload rather than
 *                                    affected population. The arithmetic is right;
 *                                    the basis is a documented upper bound.
 * The caveat rides on the figure itself, in every brief — not in a footnote.
 */
export function TierTag({
  tier,
  upperBound = false,
}: {
  tier: "looked up" | "calculated" | "AI-reasoned";
  upperBound?: boolean;
}) {
  const classes =
    tier === "looked up"
      ? "bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-200 dark:border-emerald-800"
      : tier === "calculated"
        ? "bg-sky-100 text-sky-900 border-sky-300 dark:bg-sky-950 dark:text-sky-200 dark:border-sky-800"
        : "bg-violet-100 text-violet-900 border-violet-300 dark:bg-violet-950 dark:text-violet-200 dark:border-violet-800";
  return (
    <span className="inline-flex items-center gap-0.5">
      <span
        className={`rounded border px-1 py-0.5 font-mono text-[9px] font-medium ${classes}`}
      >
        [{tier}]
      </span>
      {upperBound && (
        <span className="rounded border border-amber-400 bg-amber-100 px-1 py-0.5 font-mono text-[9px] font-semibold text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200">
          · upper bound
        </span>
      )}
    </span>
  );
}

/** The PLACEHOLDER — REQUIRES VALIDATION marker. */
export function PlaceholderPill() {
  return (
    <span className="rounded bg-yellow-200 px-1 py-0.5 font-mono text-[9px] font-semibold uppercase text-yellow-900 dark:bg-yellow-900 dark:text-yellow-200">
      {PLACEHOLDER_LABEL}
    </span>
  );
}

/**
 * An honest "we do not have this" marker. Used wherever a brief would need a
 * figure the feed does not provide (affected-area population, affected communes,
 * stock ETA, specific district health centre). NEVER estimated.
 */
export function Unavailable({ needs }: { needs: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span className="rounded bg-neutral-200 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-neutral-600 dark:bg-neutral-700 dark:text-neutral-300">
        Not available
      </span>
      <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
        {needs}
      </span>
    </span>
  );
}

/**
 * Per-brief banner explaining what [calculated · upper bound] means. Rendered
 * inside every brief that carries upper-bound figures — deliberately not a
 * single page footnote, so the basis appears wherever the figures appear.
 */
export function CaseloadBasisBanner({
  basis,
  washNote,
  productionPath,
}: {
  basis: string;
  washNote: string;
  productionPath: string;
}) {
  return (
    <div className="rounded-md border border-amber-300 bg-amber-50 p-2 text-[11px] leading-snug text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
      <p>
        <span className="font-semibold">Figures tagged “· upper bound”</span> are
        computed on <span className="font-mono">{basis}</span>. A flood hits
        riverine communes, not a whole province, so these are an upper bound —
        plausibly an order of magnitude above real need. On-hand stock is{" "}
        <span className="font-semibold">[looked up]</span> (measured).
      </p>
      <p className="mt-1">{washNote}</p>
      <p className="mt-1 italic">{productionPath}</p>
    </div>
  );
}

/**
 * A one-line, block-level statement of provenance, so identical per-row tags do
 * not repeat (repetition of an identical tag carries no information — B1). State
 * it once here; mark only EXCEPTIONS inline on the rows. The FACT of the caveat
 * is never hidden — it is stated plainly, just once.
 */
export function ProvenanceNote({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-1 flex flex-wrap items-center gap-1 text-[10px] text-neutral-500 dark:text-neutral-400">
      {children}
    </p>
  );
}

/**
 * A labelled figure row. HIERARCHY (B1): the value is primary (larger, bold);
 * the label and provenance are secondary (small, muted). CEILING (B3): an
 * upper-bound figure that has NOT been overridden renders as "≤ value" so a
 * ceiling never typesets like a measured fact.
 *
 * `tier` is optional: omit it when the block already states the provenance
 * (ProvenanceNote) and this row is not an exception; pass it to mark exceptions.
 */
export function Figure({
  label,
  value,
  tier,
  placeholder = false,
  upperBound = false,
  overridden = false,
}: {
  label: string;
  value: string;
  tier?: "looked up" | "calculated" | "AI-reasoned";
  placeholder?: boolean;
  upperBound?: boolean;
  overridden?: boolean;
}) {
  const shown = upperBound && !overridden ? `≤ ${value}` : value;
  return (
    <div className="flex items-baseline justify-between gap-3 border-t border-neutral-100 py-1 first:border-t-0 dark:border-neutral-800">
      <span className="flex flex-wrap items-center gap-1 text-[11px] text-neutral-500 dark:text-neutral-400">
        {label}
        {tier && <TierTag tier={tier} upperBound={upperBound} />}
        {placeholder && <PlaceholderPill />}
      </span>
      <span className="text-right font-mono text-sm font-semibold text-neutral-900 dark:text-neutral-100">
        {shown}
      </span>
    </div>
  );
}

/**
 * The Warehouse role's single most actionable fact (B2): a proportional bar of
 * on-hand vs shortfall against the required total, with the dispatch deadline
 * beside it. The required and gap are upper bounds; on-hand is measured.
 */
export function StockGapBar({
  label,
  onHand,
  gap,
  deadlineHours,
  formatNum,
}: {
  label: string;
  onHand: number;
  gap: number;
  deadlineHours: number;
  formatNum: (n: number) => string;
}) {
  const total = onHand + gap; // = required
  const onHandPct = total > 0 ? (onHand / total) * 100 : 0;
  return (
    <div className="py-1">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[11px] font-medium text-neutral-600 dark:text-neutral-300">
          {label}
        </span>
        <span className="text-[11px] font-semibold text-red-700 dark:text-red-400">
          dispatch within {formatNum(deadlineHours)} h
        </span>
      </div>
      <div className="mt-1 flex h-4 w-full overflow-hidden rounded bg-neutral-200 dark:bg-neutral-800">
        <div
          className="flex items-center justify-center bg-emerald-500 text-[9px] font-bold text-white"
          style={{ width: `${onHandPct}%` }}
          title={`on hand: ${formatNum(onHand)}`}
        >
          {onHandPct > 12 ? formatNum(onHand) : ""}
        </div>
        <div
          className="flex items-center justify-center bg-red-500 text-[9px] font-bold text-white"
          style={{ width: `${100 - onHandPct}%` }}
          title={`short: ${formatNum(gap)}`}
        >
          {100 - onHandPct > 12 ? `short ≤ ${formatNum(gap)}` : ""}
        </div>
      </div>
      <p className="mt-0.5 text-[10px] text-neutral-500 dark:text-neutral-400">
        {formatNum(onHand)} on hand · short by ≤ {formatNum(gap)} of ≤ {formatNum(total)} required
      </p>
    </div>
  );
}

/** A block of AI-authored prose, tagged [AI-reasoned]. */
export function AiProse({
  label,
  children,
}: {
  label?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      {label && (
        <p className="mb-0.5 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
          {label} <TierTag tier="AI-reasoned" />
        </p>
      )}
      <div className="text-sm text-neutral-700 dark:text-neutral-300">
        {children}
      </div>
    </div>
  );
}
