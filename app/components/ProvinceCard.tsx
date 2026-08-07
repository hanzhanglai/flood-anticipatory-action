"use client";

import { useState } from "react";
import Link from "next/link";
import type { Province } from "@/lib/types";
import { ACTION_STATE_STYLES } from "@/lib/actionState";
import { TRIGGER_PROBABILITY, isAboveTrigger } from "@/config/thresholds";
import { computeTier } from "@/lib/tier";
import { computeTrend, trendDelta, FORECAST_PRODUCTION_PATH } from "@/lib/forecast";
import type { Assessment, AssessmentResponse } from "@/lib/assessment";
import {
  formatNumber,
  formatPercent,
  formatPercent1dp,
  formatTimestamp,
} from "@/lib/format";

// ---------------------------------------------------------------------------
// PROVINCE CARD  (Session 2 — client component)
//
// Shows, in order:
//   - the computed severity tier, tagged [calculated], with an expandable
//     "show calculation" panel that proves which modifiers tripped and why;
//   - the forecast-vs-trigger bar and the core stats (all [looked up], simulated);
//   - for a triggered province, a button to fetch the [AI-reasoned] situation
//     assessment from the server route, with visible loading / error / result;
//   - the stand-down record, for a stood-down province.
//
// The tier is computed here on the client from public data + thresholds (no
// secret). The assessment is fetched from /api/assess, which holds the API key.
// ---------------------------------------------------------------------------

/** Provenance tag — the same vocabulary as the dashboard legend. */
function TierTag({ tier }: { tier: "looked up" | "calculated" | "AI-reasoned" }) {
  const classes =
    tier === "looked up"
      ? "bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-200 dark:border-emerald-800"
      : tier === "calculated"
        ? "bg-sky-100 text-sky-900 border-sky-300 dark:bg-sky-950 dark:text-sky-200 dark:border-sky-800"
        : "bg-violet-100 text-violet-900 border-violet-300 dark:bg-violet-950 dark:text-violet-200 dark:border-violet-800";
  return (
    <span
      className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium ${classes}`}
    >
      [{tier}]
    </span>
  );
}

/** Small "SIMULATED" pill for the two simulated data blocks. */
function SimulatedTag() {
  return (
    <span className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide text-amber-800 dark:bg-amber-950 dark:text-amber-300">
      Simulated
    </span>
  );
}

/** One labelled stat in the card's stat grid. */
function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col">
      <span className="text-xs text-neutral-500 dark:text-neutral-400">
        {label}
      </span>
      <span className="font-mono text-sm font-semibold text-neutral-900 dark:text-neutral-100">
        {value}
      </span>
    </div>
  );
}

/** The rendered AI assessment (only shown once loaded). */
function AssessmentView({ assessment }: { assessment: Assessment }) {
  return (
    <div className="space-y-3">
      <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
        {assessment.headline}
      </p>
      <p className="text-sm text-neutral-700 dark:text-neutral-300">
        {assessment.situationSummary}
      </p>

      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
          Key concerns
        </p>
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-neutral-700 dark:text-neutral-300">
          {assessment.keyConcerns.map((c, i) => (
            <li key={i}>{c}</li>
          ))}
        </ul>
      </div>

      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
          Population impact
        </p>
        <p className="mt-1 text-sm text-neutral-700 dark:text-neutral-300">
          {assessment.populationImpact}
        </p>
      </div>

      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
          Watch points
        </p>
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-neutral-700 dark:text-neutral-300">
          {assessment.watchPoints.map((w, i) => (
            <li key={i}>{w}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export default function ProvinceCard({ province }: { province: Province }) {
  const tier = computeTier(province);
  const style = ACTION_STATE_STYLES[tier.state];
  const above = isAboveTrigger(province.flood.forecastProbability);
  const probabilityPct = province.flood.forecastProbability * 100;
  const triggerPct = TRIGGER_PROBABILITY * 100;

  // Forecast trend — [calculated] display context only; never affects the tier.
  const trend = computeTrend(province.flood);
  const deltaPts = Math.round(trendDelta(province.flood) * 100);

  const [showWhy, setShowWhy] = useState(false);

  // AI assessment fetch state.
  const [loading, setLoading] = useState(false);
  const [assessment, setAssessment] = useState<Assessment | null>(null);
  const [usage, setUsage] =
    useState<Extract<AssessmentResponse, { ok: true }>["usage"] | null>(null);
  const [assessError, setAssessError] = useState<string | null>(null);
  const [preGenerated, setPreGenerated] = useState(false);

  async function runAssessment() {
    setLoading(true);
    setAssessError(null);
    setAssessment(null);
    setUsage(null);
    setPreGenerated(false);
    try {
      const res = await fetch("/api/assess", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ provinceId: province.id }),
      });
      const data: AssessmentResponse = await res.json();
      if (data.ok) {
        setAssessment(data.assessment);
        setUsage(data.usage);
        setPreGenerated(!!data.preGenerated);
      } else {
        setAssessError(data.error);
      }
    } catch (e) {
      setAssessError(e instanceof Error ? e.message : "Request failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <article className="flex overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
      <div className={`w-1.5 shrink-0 ${style.accentClasses}`} aria-hidden />

      <div className="flex-1 p-4">
        {/* Header: name + flow order, and the computed state badge. */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
              {province.name}
            </h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Mekong flow #{province.mekongFlowOrder}
            </p>
          </div>
          <div className="flex flex-col items-end gap-1">
            <TierTag tier="calculated" />
            <span
              className={`rounded-full px-2.5 py-1 text-xs font-bold tracking-wide ${style.badgeClasses}`}
            >
              {style.label}
            </span>
          </div>
        </div>

        <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
          {style.blurb}
        </p>

        {/* Show-the-work toggle for the calculated tier. */}
        <button
          type="button"
          onClick={() => setShowWhy((v) => !v)}
          className="mt-2 text-xs font-medium text-sky-700 underline-offset-2 hover:underline dark:text-sky-400"
          aria-expanded={showWhy}
        >
          {showWhy ? "Hide calculation" : "Show calculation"}
        </button>

        {showWhy && (
          <div className="mt-2 rounded-lg border border-sky-200 bg-sky-50 p-3 text-xs dark:border-sky-900 dark:bg-sky-950/40">
            <p className="text-neutral-700 dark:text-neutral-300">
              <span className="font-semibold">Trigger:</span>{" "}
              <span className="font-mono">{tier.triggerComparison}</span>
            </p>
            {tier.modifiers.length > 0 ? (
              <ul className="mt-2 space-y-1">
                {tier.modifiers.map((m) => (
                  <li key={m.key} className="flex items-start gap-2">
                    <span
                      className={`mt-0.5 font-mono text-[10px] font-bold ${
                        m.tripped
                          ? "text-red-600 dark:text-red-400"
                          : "text-neutral-400 dark:text-neutral-500"
                      }`}
                    >
                      {m.tripped ? "TRIPPED" : "—"}
                    </span>
                    <span className="text-neutral-700 dark:text-neutral-300">
                      <span className="font-semibold">{m.label}:</span>{" "}
                      <span className="font-mono">{m.comparison}</span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-neutral-600 dark:text-neutral-400">
                Severity modifiers not evaluated (province is not triggered).
              </p>
            )}
            <p className="mt-2 text-neutral-600 dark:text-neutral-400">
              {tier.summary}
            </p>
          </div>
        )}

        {/* Forecast vs trigger. */}
        <div className="mt-4">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-medium text-neutral-600 dark:text-neutral-300">
              Forecast probability <TierTag tier="looked up" />
            </span>
            <SimulatedTag />
          </div>

          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-bold text-neutral-900 dark:text-neutral-100">
              {formatPercent(province.flood.forecastProbability)}
            </span>
            <span
              className={`rounded px-1.5 py-0.5 text-xs font-semibold ${
                above
                  ? "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"
                  : "bg-neutral-200 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300"
              }`}
            >
              {above ? "ABOVE TRIGGER" : "BELOW TRIGGER"}
            </span>
            {(() => {
              const map = {
                RISING: { a: "↑", c: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300" },
                RECEDING: { a: "↓", c: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" },
                STABLE: { a: "→", c: "bg-neutral-200 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300" },
              }[trend];
              return (
                <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${map.c}`}>
                  {map.a} {trend}
                  {deltaPts !== 0 ? ` ${deltaPts > 0 ? "+" : ""}${deltaPts}pt` : ""}
                </span>
              );
            })()}
          </div>

          <div className="relative mt-2 h-2.5 w-full rounded-full bg-neutral-200 dark:bg-neutral-800">
            <div
              className={`absolute left-0 top-0 h-full rounded-full ${
                above ? "bg-red-500" : "bg-blue-400 dark:bg-blue-600"
              }`}
              style={{ width: `${probabilityPct}%` }}
            />
            <div
              className="absolute top-[-3px] h-[calc(100%+6px)] w-0.5 bg-neutral-900 dark:bg-neutral-100"
              style={{ left: `${triggerPct}%` }}
              aria-hidden
            />
          </div>
          <p className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
            Trigger line at {formatPercent(TRIGGER_PROBABILITY)} (marked). Crest
            forecast {province.flood.forecastWaterLevelM} m.
          </p>

          {/* Full forecast definition — a probability with no named threshold,
              horizon, or direction is meaningless. All SIMULATED. */}
          <div className="mt-2 rounded border border-neutral-200 bg-neutral-50 p-2 text-[11px] leading-snug text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900/50 dark:text-neutral-400">
            <p>
              <span className="font-mono font-semibold text-neutral-800 dark:text-neutral-200">
                {formatNumber(province.flood.ensembleMembersExceeding)} of{" "}
                {formatNumber(province.flood.ensembleMembersTotal)}
              </span>{" "}
              members exceed {province.flood.exceedanceThreshold}, within{" "}
              {formatNumber(province.flood.forecastHorizonHours)} h.
            </p>
            <p className="mt-0.5">
              Issued {formatTimestamp(province.flood.issuedAt)} · prev{" "}
              {formatPercent(province.flood.previousProbability)} (
              {formatTimestamp(province.flood.previousIssuedAt)}) ·{" "}
              {province.flood.modelSource}
            </p>
            <p className="mt-1 flex flex-wrap items-center gap-1">
              <SimulatedTag />
              <span className="flex items-center gap-1">
                trend <TierTag tier="calculated" />
              </span>
              <span className="text-neutral-500 dark:text-neutral-500">
                — display context; never changes the tier
              </span>
            </p>
            <p className="mt-1 italic text-neutral-400 dark:text-neutral-500">
              {FORECAST_PRODUCTION_PATH}
            </p>
          </div>
        </div>

        {/* Core stats — all [looked up]. */}
        <div className="mt-4 grid grid-cols-2 gap-3">
          <Stat
            label="Lead time"
            value={`${formatNumber(province.flood.leadTimeHours)} h`}
          />
          <Stat label="Population" value={formatNumber(province.population)} />
          <Stat
            label="Attack-rate baseline"
            value={formatPercent1dp(province.attackRateBaseline)}
          />
          <Stat
            label="WHO kits on hand"
            value={formatNumber(province.stock.whoDiarrhoealKits)}
          />
        </div>

        <div className="mt-2 flex items-center gap-2 text-[11px] text-neutral-500 dark:text-neutral-400">
          <SimulatedTag />
          <span>
            Inventory: {formatNumber(province.stock.washSupplyLitres)} L WASH ·{" "}
            {formatNumber(province.stock.rdts)} RDTs
          </span>
        </div>

        {/* AI situation assessment — the one [AI-reasoned] field. */}
        <div className="mt-4 rounded-lg border border-violet-200 bg-violet-50/60 p-3 dark:border-violet-900 dark:bg-violet-950/30">
          <div className="flex items-center justify-between gap-2">
            <span className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              AI situation assessment <TierTag tier="AI-reasoned" />
              {preGenerated && (
                <span className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                  pre-generated
                </span>
              )}
            </span>
            {tier.triggered && (
              <button
                type="button"
                onClick={runAssessment}
                disabled={loading}
                className="rounded bg-violet-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50 dark:bg-violet-700 dark:hover:bg-violet-600"
              >
                {loading
                  ? "Evaluating…"
                  : assessment || assessError
                    ? "Re-run"
                    : "Run assessment"}
              </button>
            )}
          </div>

          {!tier.triggered && (
            <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">
              No assessment generated — this province is not triggered
              ({tier.state}). The pipeline only writes briefs for triggered
              provinces.
            </p>
          )}

          {tier.triggered && loading && (
            <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">
              Calling the Claude API on the server… (live)
            </p>
          )}

          {tier.triggered && assessError && (
            <div className="mt-2 rounded border border-red-300 bg-red-50 p-2 text-xs text-red-800 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300">
              <span className="font-semibold">Assessment unavailable.</span>{" "}
              {assessError}
            </div>
          )}

          {tier.triggered && assessment && !loading && (
            <div className="mt-3">
              <AssessmentView assessment={assessment} />
              {usage && (
                <p className="mt-3 border-t border-violet-200 pt-2 font-mono text-[10px] text-neutral-500 dark:border-violet-900 dark:text-neutral-500">
                  {usage.model} · {formatNumber(usage.inputTokens)} in /{" "}
                  {formatNumber(usage.outputTokens)} out tokens · ≈ $
                  {usage.estimatedCostUsd.toFixed(4)} this call
                </p>
              )}
            </div>
          )}

          {tier.triggered && !assessment && !assessError && !loading && (
            <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">
              Runs live against the Claude API. The severity tier above is
              already calculated — the model only writes the assessment prose.
            </p>
          )}
        </div>

        {/* Link to the four role-differentiated briefs (Session 3 hero feature). */}
        {tier.triggered && (
          <Link
            href={`/briefs/${province.id}`}
            className="mt-3 inline-block rounded-lg border border-sky-300 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300"
          >
            Open the four role briefs →
          </Link>
        )}

        {/* Stand-down record — only present on a stood-down province. */}
        {province.standDown && (
          <div className="mt-4 rounded-lg border border-neutral-300 bg-neutral-100 p-3 dark:border-neutral-700 dark:bg-neutral-800/60">
            <p className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              Stand-down record
            </p>
            <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
              {province.standDown.reason}
            </p>
            <p className="mt-1 font-mono text-[11px] text-neutral-500 dark:text-neutral-500">
              Logged {formatTimestamp(province.standDown.timestamp)} (Cambodia
              time)
            </p>
          </div>
        )}
      </div>
    </article>
  );
}
