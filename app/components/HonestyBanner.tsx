// ---------------------------------------------------------------------------
// HONESTY BANNER
//
// A core system requirement, not decoration: the forecast feed and the supply
// inventory shown on this dashboard are SIMULATED, and that must be visible
// where the data is used — not buried in a footer. This banner sits at the top
// of the dashboard and names the real production integration path.
// ---------------------------------------------------------------------------

export default function HonestyBanner() {
  return (
    <aside
      role="note"
      className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm dark:border-amber-800 dark:bg-amber-950/40"
    >
      <div className="flex items-start gap-3">
        <span aria-hidden className="text-lg leading-none">
          ⚠️
        </span>
        <div className="space-y-1">
          <p className="font-semibold text-amber-900 dark:text-amber-200">
            Simulated data — for demonstration
          </p>
          <p className="text-amber-800 dark:text-amber-300">
            The <strong>flood forecast feed</strong> and the{" "}
            <strong>supply inventory</strong> on this dashboard are simulated.
            In production, the forecast would ingest the real{" "}
            <strong>Mekong River Commission (MRC) telemetry feed</strong>{" "}
            (15-minute water levels), and inventory would come from a live stock
            system. <strong>Affected-area population</strong> is likewise not in
            the feed; production would derive it from{" "}
            <strong>flood-extent modelling intersected with a population raster
            (e.g. WorldPop)</strong>. Until then, caseload figures substitute the
            province total as a labelled upper bound.
          </p>
          <p className="text-xs text-amber-700 dark:text-amber-400">
            Running live from Session 2 onward: risk evaluation, message
            differentiation, and document generation. Simulated: forecast feed,
            supply inventory.
          </p>
        </div>
      </div>
    </aside>
  );
}
