import {
  TRIGGER_PROBABILITY,
  SEVERITY_MODIFIERS,
  PLACEHOLDER_LABEL,
  DISEASE_BASELINE_CAN_TRIGGER,
} from "@/config/thresholds";
import { formatNumber, formatPercent, formatPercent1dp } from "@/lib/format";

// ---------------------------------------------------------------------------
// THRESHOLD PANEL
//
// Shows the active trigger and severity modifiers on the page, each carrying
// the PLACEHOLDER — REQUIRES VALIDATION label required by the design. Values
// come from config/thresholds.ts — nothing is re-typed here.
// ---------------------------------------------------------------------------

// A reusable little label so the PLACEHOLDER wording is identical everywhere.
function PlaceholderTag() {
  return (
    <span className="ml-2 inline-block rounded bg-yellow-200 px-1.5 py-0.5 align-middle font-mono text-[10px] font-semibold uppercase tracking-wide text-yellow-900 dark:bg-yellow-900 dark:text-yellow-200">
      {PLACEHOLDER_LABEL}
    </span>
  );
}

function Row({
  label,
  value,
  note,
}: {
  label: string;
  value: string;
  note?: string;
}) {
  return (
    <div className="flex flex-col gap-0.5 border-t border-neutral-200 py-2 first:border-t-0 dark:border-neutral-800">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="text-sm text-neutral-600 dark:text-neutral-400">
          {label}
        </span>
        <span className="font-mono text-sm font-semibold text-neutral-900 dark:text-neutral-100">
          {value}
          <PlaceholderTag />
        </span>
      </div>
      {note && (
        <span className="text-xs text-neutral-500 dark:text-neutral-500">
          {note}
        </span>
      )}
    </div>
  );
}

export default function ThresholdPanel() {
  return (
    <section
      aria-label="Active thresholds"
      className="rounded-lg border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900"
    >
      <h2 className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">
        Active thresholds
      </h2>
      <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
        The flood forecast is the only trigger. The modifiers below can raise
        severity but can never start a response on their own.
      </p>

      <div className="mt-3">
        <Row
          label="Flood trigger — forecast probability"
          value={`≥ ${formatPercent(TRIGGER_PROBABILITY)}`}
          note="At or above this, the flood condition to trigger is met. Below it, the province stays in Readiness."
        />
        <Row
          label="Severity modifier — population"
          value={`≥ ${formatNumber(SEVERITY_MODIFIERS.populationEscalationThreshold)}`}
          note="Set by rule to the 75th percentile of all 2019-census provinces — flags the exceptional, not the typical. Escalates an already-triggered response."
        />
        <Row
          label="Severity modifier — disease baseline"
          value={`≥ ${formatPercent1dp(SEVERITY_MODIFIERS.diseaseBaselineEscalationThreshold)}`}
          note="Escalates only. A high baseline can never trigger — this is a flood tool."
        />
        <Row
          label="Severity modifier — lead time"
          value={`≤ ${SEVERITY_MODIFIERS.leadTimeUrgencyHours} h`}
          note="Shorter warning time escalates urgency (less time to move supplies before roads close)."
        />
      </div>

      {/* The hard rule, surfaced for the reader as well as encoded in config. */}
      <p className="mt-3 rounded bg-neutral-100 px-2 py-1.5 text-xs text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400">
        Hard rule (encoded): disease baseline can trigger on its own ={" "}
        <span className="font-mono font-semibold">
          {String(DISEASE_BASELINE_CAN_TRIGGER)}
        </span>
        . A flood forecast is the only path to activation.
      </p>

      {/* The tier-counting rule (deterministic — the AI never decides the tier). */}
      <p className="mt-2 rounded bg-neutral-100 px-2 py-1.5 text-xs text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400">
        Tier rule (calculated): below trigger → Readiness · triggered with 0–1
        modifiers → Activate · triggered with 2+ modifiers → Escalate. Each
        card shows its own working.
      </p>
    </section>
  );
}
