import { provinces } from "@/data/provinces";
import ProvinceCard from "@/app/components/ProvinceCard";
import ThresholdPanel from "@/app/components/ThresholdPanel";
import DataTierLegend from "@/app/components/DataTierLegend";
import HonestyBanner from "@/app/components/HonestyBanner";

// ===========================================================================
// DASHBOARD — Sessions 1–2
//
// A single page showing all four provinces at once, in real downstream Mekong
// flow order. This is the coordination layer's "situation board".
//
// Session 1 built the scaffold and the presentational board from simulated data.
// Session 2 added LIVE AI RISK EVALUATION, split cleanly along the data tiers:
//   - The severity tier is [calculated] deterministically in lib/tier.ts from
//     the province signals + config/thresholds.ts. Each card shows its work.
//   - The situation assessment is [AI-reasoned] — fetched per province from the
//     server route app/api/assess/route.ts, which holds the Claude API key.
//     The key is SERVER-SIDE ONLY and never reaches the browser (DECISIONS.md
//     #002). The AI never decides the tier (DECISIONS.md #006).
//
// =====================================================================
// >>> SESSION 3 PLUG-IN POINT — MESSAGE DIFFERENTIATION (the hero feature) <<<
//
// Session 3 fans ONE situation assessment out into four role-specific briefs
// (PHD / DHO / Warehouse / Finance), shown side by side, every field tier-tagged
// and every figure consistent. It will build on what already exists here:
//   1. Reuse the [calculated] tier and modifier breakdown from lib/tier.ts.
//   2. Reuse the [AI-reasoned] assessment from app/api/assess/route.ts as the
//      single shared source the four briefs are differentiated from.
//   3. Add the [calculated] supply math (WHO per-100-cases kits, Sphere WASH)
//      that Session 2 deliberately does NOT do — the assessment prompt forbids
//      the model from stating any quantities so Session 3 owns them.
// Do not build any of that here — Session 3 is a separate layer.
// =====================================================================
// ===========================================================================

export default function DashboardPage() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Page header. */}
      <header className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
          Anticipatory Action · Flood-driven diarrhoeal disease · Cambodia
        </p>
        <h1 className="mt-1 text-2xl font-bold text-neutral-900 dark:text-neutral-100">
          Provincial coordination dashboard
        </h1>
        <p className="mt-1 max-w-3xl text-sm text-neutral-600 dark:text-neutral-400">
          Four Mekong provinces, in downstream flow order, each in its computed
          action state. This is the situation board the coordination layer is
          built around.{" "}
          <span className="font-medium text-neutral-700 dark:text-neutral-300">
            Sessions 1–2: dashboard + live AI risk evaluation.
          </span>
        </p>
      </header>

      {/* Honesty banner — a core requirement, kept at the top, not in a footer. */}
      <HonestyBanner />

      {/* Thresholds + tier legend, side by side on wide screens. */}
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <ThresholdPanel />
        <DataTierLegend />
      </div>

      {/* The four province cards. Stacks on narrow screens, 2-up on md+. */}
      <section aria-label="Province status" className="mt-6">
        <h2 className="mb-3 text-sm font-semibold text-neutral-700 dark:text-neutral-300">
          Provinces ({provinces.length}) — upstream to downstream
        </h2>
        <div className="grid gap-4 md:grid-cols-2">
          {provinces.map((province) => (
            <ProvinceCard key={province.id} province={province} />
          ))}
        </div>
      </section>

      <footer className="mt-10 border-t border-neutral-200 pt-4 text-xs text-neutral-400 dark:border-neutral-800 dark:text-neutral-600">
        Simulated forecast + inventory. Threshold figures are placeholders
        requiring validation. Risk evaluation runs live. Built in six sessions —
        this is Session 2.
      </footer>
    </main>
  );
}
