# Decision log

A running record of choices made while building this system, and why.

Each entry: what was decided, what the alternative was, why this option won,
and what it cost. Decisions are logged when a real fork existed — not every
step, only the ones where a different choice was available and defensible.

---

## 001 — PowerShell execution policy: RemoteSigned, CurrentUser scope

**Date:** 2026-08-05
**Context:** Environment setup. `npm` failed on Windows with a
`PSSecurityException` — PowerShell blocks `.ps1` scripts by default, and npm
ships as a `.ps1` wrapper.

**Options:**
- `Unrestricted` / `Bypass` — removes the protection entirely.
- `RemoteSigned` — locally-authored scripts run; downloaded scripts require a
  valid digital signature.

**Decision:** `RemoteSigned`, scoped to `CurrentUser`.

**Why:** Least privilege sufficient to unblock the task. `RemoteSigned` keeps
the protection that matters most — unsigned scripts pulled off the internet
still cannot run. `CurrentUser` scope avoids changing machine-wide security
posture and needs no administrator rights.

**Cost:** None material. This is the standard configuration for Node
development on Windows.

---

## 002 — Tech stack: Next.js + TypeScript + Tailwind, deployed to Vercel

**Date:** 2026-08-05
**Context:** The design specifies what the system does but not what it is built
on. An earlier attempt used plain static HTML/CSS/JS.

**Options:**
- Static HTML/CSS/JS — simplest, no build step.
- Next.js — full framework with a server-side layer.
- Separate frontend + standalone backend service.

**Decision:** Next.js (App Router) + TypeScript + Tailwind CSS, deployed to
Vercel.

**Why:** One requirement was decisive. From Session 2 onward the system calls
the Claude API, and the API key must never reach the browser — anything sent
to the client is readable by anyone who opens developer tools. The static
approach has nowhere to put a secret. Next.js provides a server-side layer
inside the same project, so the key stays server-side and the browser receives
only results.

The separate-backend option solves the same problem but adds a second service
to run, deploy, and debug, plus cross-origin configuration — roughly triple the
operational surface for a solo first build.

Secondary factors: Next.js has the deepest documentation and community, so
failures are searchable; TypeScript catches type errors at write-time rather
than as a blank page at runtime; Vercel deploys Next.js to a free public URL
with near-zero configuration, which de-risks Session 6.

**Cost:** A build step and a heavier folder structure than a static page. More
initial concepts to learn. Accepted — the security requirement is
non-negotiable and the alternatives are worse on it.

**Superseded:** The static HTML/CSS/JS attempt is archived in `_old_attempt/`
rather than deleted, as a record of the change.

---

## 003 — Claude Code authentication: Pro subscription, not API key

**Date:** 2026-08-05
**Context:** Claude Code can authenticate either through a Claude Pro
subscription or through an `ANTHROPIC_API_KEY` environment variable. Both were
available.

**Decision:** Authenticate Claude Code with the Pro subscription. Reserve the
API key exclusively for the deployed system's own runtime calls.

**Why:** These are two different cost categories and conflating them destroys a
number worth knowing. Development assistance is builder labour — a fixed
subscription cost that ends when the build ends. API calls are the system's
marginal operating cost — what it costs to run one activation, every time, in
production forever.

Keeping them on separate billing means the API spend is a clean measure of unit
economics: cost per activation, which is the figure that matters for whether a
provincial health department could afford to run this.

**Cost:** None. Both authentication paths were already available.

---

## 004 — Framing: product, not portfolio piece

**Date:** 2026-08-05
**Context:** Early drafts of the build instructions described this to Claude
Code as a "portfolio web app."

**Decision:** Describe it to the build tool as a product. Keep the case-study
narration entirely separate.

**Why:** The framing given to a build tool shapes what it optimizes for. Told
it is a portfolio piece, it optimizes for demonstration — visual polish, things
that look impressive in a screenshot. Told it is a product, it optimizes for
the logic being correct.

The parts of this system that matter — tier-tagged data provenance, figures
that stay consistent across six artifacts, an approval gate that does not let
the AI self-authorize — are invisible in a screenshot and only get built if
correctness is the objective.

The case study is a separate artifact, written afterward, about a real thing.
That ordering is also what makes it worth reading.

**Cost:** None.

---

## 005 — Population modifier set by percentile rule, not by desired output; province populations corrected to census

**Date:** 2026-08-05
**Context:** A demo-calibration shortcut was caught during Session 1 review.
Kampong Cham's population had been set to 760,000 to keep it a "clean ACTIVATE"
example. That was not a simulated value — it was a verifiable real-world figure
(2019 census: 899,791) bent *down across the 800,000 population modifier* to
manufacture a desired state. This directly contradicts the system's
data-provenance principle, which is the thing the whole design exists to
demonstrate.

Two things had to be separated cleanly:
- **A verifiable fact** (province population). Not ours to adjust.
- **A declared placeholder** (`populationEscalationThreshold`, rendered in the
  UI as `PLACEHOLDER — REQUIRES VALIDATION`). Explicitly awaiting calibration.

**Options:**
- Leave the population bent to 760,000 so the four provinces show all four
  states. (Rejected — it is the exact provenance violation the system warns
  against.)
- Restore the real population and hand-pick a new threshold that keeps a clean
  ACTIVATE. (Rejected — same fudge, moved one layer up into the placeholder.)
- Restore the real population and set the threshold by a stated *rule*, then
  accept whatever states result.

**Decision:** The third option. Specifically:
1. All four province populations set to exact 2019-census figures from a single
   source whose 25 division totals sum to the official 15,552,211 national
   total. (This also corrected a second error: Prey Veng had been set to
   947,357, which is the *2008* census figure; the 2019 figure is 1,057,720.)
2. `populationEscalationThreshold` set to the **75th percentile** of all 25
   Cambodian divisions' 2019 populations (= 899,791). Rationale: a severity
   modifier should flag the exceptional, not the typical; the interquartile
   range (P25–P75) is the "typical" band, so above P75 is the standard boundary
   for "high". The percentile was chosen *before* checking the effect on our
   four provinces.

**Why:** The placeholder label is a promise that the number is provisional and
chosen honestly. Setting it by a distribution rule, committed before observing
the outcome, honors that promise; picking a number that yields a liked result
would hollow it out. The verifiable fact stays fixed because facts are not
tuning knobs.

**Cost:** The recalibration did not restore a clean ACTIVATE — Kampong Cham
(899,791) sits *exactly* on P75, so it still trips the modifier by a zero
margin and remains ESCALATE. Accepted, per the rule. Whether one tripped
modifier should even mean ESCALATE (Kampong Cham trips one; Kratie trips three)
is left as an explicit open decision for Session 2, not settled here.

---

## 006 — Session 2: tier is [calculated] not [AI-reasoned]; modifier-counting rule settled

**Date:** 2026-08-05
**Context:** Session 2 adds live AI risk evaluation. Two design questions had to
be settled before building: (a) does the AI decide the severity tier, and (b)
the modifier-counting rule left open in entry 005.

**Decision:**

1. **The severity tier is `[calculated]`, computed deterministically from
   `config/thresholds.ts` — the AI never decides it.** The Claude API writes
   only the situation assessment (`[AI-reasoned]`).

2. **Modifier-counting rule** (closes the open question in 005):
   - Trigger not crossed → READINESS. Modifiers are not even evaluated.
   - Trigger crossed, zero or one modifier tripped → ACTIVATE.
   - Trigger crossed, two or more modifiers tripped → ESCALATE.

**Why:**

1. The tier drives kit counts, budget totals, and dispatch deadlines. Those must
   be reproducible from the same inputs every time — a figure a budget is built
   on cannot come from a non-deterministic model. This keeps Session 2 inside
   the data-tier boundary already fixed in CLAUDE.md: `[AI-reasoned]` covers the
   assessment and mobilization options only; quantities are `[calculated]`.

2. ESCALATE means escalating to national level and requesting out-of-province
   resources, so it should mean "provincial capacity may be insufficient." That
   is what *multiple compounding factors* indicate and a *single* one does not.
   The threshold of two was stated before observing the resulting states.

**Cost:** None. The counting rule uses the three declared severity modifiers
(population, disease baseline, lead time). "Supply short" — mentioned informally
in 005 as a Kratie factor — is not one of the declared modifiers; it depends on
the Session 3 caseload calculation. Kratie still escalates because it trips two
declared modifiers (disease baseline + short lead time) on its own.

---

## Deploy reminders (Session 6)

Collected here so they are not lost between now and the deploy session.

- **Before the first `git commit`**, run `git status` and confirm `.env.local`
  does **not** appear in the untracked list. `.gitignore` excludes it via the
  `.env*` rule, but `.gitignore` only protects files git is not already
  tracking — this is the final check that the `ANTHROPIC_API_KEY` file never
  enters version control (and never reaches GitHub or Vercel's git history).

---

## Template for new entries

```
## NNN — [Decision in one line]

**Date:**
**Context:** What situation forced a choice.

**Options:** What was actually available.

**Decision:** What was chosen.

**Why:** The reasoning. Name the decisive factor if there was one.

**Cost:** What was given up. If nothing, say so.
```
