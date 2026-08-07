// ---------------------------------------------------------------------------
// DATA-TIER LEGEND
//
// Introduces the three provenance tiers the system uses from Session 3 onward.
// Session 1 only DISPLAYS this vocabulary so the wording is established early —
// there is no tier logic yet, and no field on the dashboard is tier-tagged.
//
// >>> SESSION 3 PLUG-IN POINT <<<
// From Session 3, every field in every generated brief will render one of these
// three tags beside its value. This legend is the key the reader will use.
// ---------------------------------------------------------------------------

const TIERS = [
  {
    tag: "[looked up]",
    text: "Read from a data file — current stock, population, flood signal, historical baseline. Never AI-invented.",
    classes:
      "bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-200 dark:border-emerald-800",
  },
  {
    tag: "[calculated]",
    text: "Deterministic formula from a published standard (Sphere, WHO).",
    classes:
      "bg-sky-100 text-sky-900 border-sky-300 dark:bg-sky-950 dark:text-sky-200 dark:border-sky-800",
  },
  {
    tag: "[AI-reasoned]",
    text: "Claude API — situation assessment and mobilization options only.",
    classes:
      "bg-violet-100 text-violet-900 border-violet-300 dark:bg-violet-950 dark:text-violet-200 dark:border-violet-800",
  },
];

export default function DataTierLegend() {
  return (
    <section
      aria-label="Data provenance legend"
      className="rounded-lg border border-neutral-200 bg-neutral-50 p-4 dark:border-neutral-800 dark:bg-neutral-900/50"
    >
      <h2 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">
        Data provenance — how to read every figure
      </h2>
      <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
        From Session 3, each figure in a brief will carry one of these tags. Shown now so the vocabulary is established.
      </p>
      <ul className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {TIERS.map((tier) => (
          <li key={tier.tag} className="flex items-start gap-2 sm:max-w-xs">
            <span
              className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-xs font-medium ${tier.classes}`}
            >
              {tier.tag}
            </span>
            <span className="text-xs text-neutral-600 dark:text-neutral-400">
              {tier.text}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
