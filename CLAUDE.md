# Automated Anticipatory Actions for Flood Forecasting in Cambodia

## Read this first

This file is the settled design. **Do not re-open design decisions.** They were
made deliberately and the reasoning is recorded in `DECISIONS.md`. If something
here seems wrong or you see a better approach, say so in one sentence and then
build what is specified. Do not substitute your own design.

If a detail is genuinely unspecified, pick the simplest option that fits the
design, build it, and flag it explicitly at the end of your response under
"Things I had to guess at."

---

## Working conventions

- The person building this is new to coding. Explain what you are doing in
  plain English. Do not assume terminal knowledge.
- They read Chinese. Explanations may be in Chinese where that is clearer.
  **All code, comments, variable names, and file contents stay in English.**
- This is built in six sessions. **Build only the current session's scope.**
  If you want to build ahead, stop and leave a code comment marking where the
  later piece will plug in.
- Prefer clarity over cleverness. This code will be read and explained by a
  non-engineer.
- Comment the reasoning, not the syntax. `// disease baseline can escalate but
  never trigger — this is a flood tool` is useful. `// loop over provinces` is not.

---

## What the system is

Flooding in Cambodia drives diarrhoeal disease outbreaks. Flood forecasting
models already exist and work. The gap is the **last mile**: the distance
between a forecast existing and the local health officers who must act on it
having role-specific, documented instructions in hand.

This system closes that gap.

### The value claim — state this precisely

The system **does not speed up authorization.** In real emergency management
authority is pre-delegated, so approval is not the bottleneck. Claiming
otherwise would misrepresent how the sector works.

Its value is the **translation-and-coordination layer** between the forecast
and the already-authorized actors: it automates the manual, serial conversion
of one forecast into four consistent, documented, role-differentiated action
packages delivered simultaneously, plus the legitimizing paperwork.

Because authority is pre-delegated, this translation work is the entire
remaining bottleneck — so automating it captures nearly all the available
lead-time gain. The human approval gate is deliberately minimal: one checkpoint
for irreversible commitments, not a decision the system claims to accelerate.

### Architecture

A **web-based coordination dashboard** that, on approval, pushes
role-differentiated notifications outward (Telegram-style primary, SMS
fallback). This matches the real EWARS/CAP pattern used in the sector.

**It is not a phone app.**

### Pipeline

```
monitor
  → AI risk evaluation
    → AI role-differentiated message generation
      → human approval gate (with fallback authority)
        → delivery view (coordination group + authorization/budget PDFs + SMS fallback sample)
```

### Hero feature

**Message differentiation.** One AI situation assessment fanned out into four
role-specific briefs, shown side by side. This is the thing the system exists
to demonstrate.

---

## The four roles

Mapped to ICS functional sections.

### Provincial Health Director — Command
- Approves activation.
- **Longest brief.** Sees the full picture.
- Severity tier, resource ask, mobilization options including
  escalate-to-national.
- Approve / reject controls.

### District Health Officer — Operations + Surveillance
- **Medium brief.**
- Affected communes, caseload projection.
- A distinct sub-headed **Surveillance** section carrying its own RDT
  sentinel-site supply line, an outreach script, and an incoming-supply
  cross-reference (stock ETA).

### District Warehouse Manager — Logistics
- **Shortest brief. A pick-list, not prose.**
- WHO kits × quantities.
- Current-vs-required stock.
- Destination (district health center).
- Dispatch deadline tied to road closure.

### Finance Officer — Finance/Admin
- **Medium-short brief.**
- Budget envelope, cost breakdown.
- Authorization reference.
- Disbursement timeline.

---

## Data model — three tiers, visibly tagged

Every field in every brief carries one of three tags, and **the tag renders in
the UI.** This is the system's honesty mechanism and is not optional.

### `[looked up]`
Read from simulated data files: current stock, population, flood signal,
historical attack rate. **Never AI-invented.**

### `[calculated]`
Deterministic formula applying a published standard.
- **Sphere:** 15 L/person/day for WASH.
- **WHO cholera/diarrhoeal method:**
  `population × attack rate → expected cases`
  `expected cases → 20% severe / 80% moderate → supplies`
  `expected cases ÷ 100 → WHO kit count`
- Attack rate comes from the province's simulated historical baseline.

### `[AI-reasoned]`
Claude API. **Only two things:**
1. The situation assessment.
2. Mobilization options — routes to close a supply gap, with tradeoffs.

**The AI never fabricates resource levels.** Standards calculate quantities;
the AI translates and recommends. This boundary is the core of the system's
credibility — do not blur it for convenience.

---

## Supplies

Use the real WHO cholera/diarrhoeal kit structure: six kits/modules, per-100-cases
unit. Dispatch happens at kit/module level, not individual item level.

---

## Triggers and tiers

A flood forecast crossing a probability threshold triggers the system.
Population, disease baseline, and lead time modulate severity.

**Hard rule:** disease baseline can escalate a tier but can **never trigger on
its own.** This is a flood tool. Encode and comment this.

### Three action tiers plus a lifecycle state

| State | Behaviour |
|---|---|
| **Readiness** | Pre-position. No briefs sent. |
| **Activate** | Full pipeline runs. |
| **Escalate** | Full pipeline plus national escalation options. |
| **Stood-down** | Forecast receded. Logged reason and timestamp. |

**Tiers must change real values**, not just labels:
higher tier → higher assumed attack rate → more kits → bigger budget →
escalation options appear → tighter dispatch deadline.

Threshold figures are **published-style placeholders**. They must render in the
UI labeled `PLACEHOLDER — REQUIRES VALIDATION`.

---

## The four provinces

Simulated, grounded, and calibrated so all four states are visible at once.
Ordered by real downstream Mekong flow.

| Order | Province | State | Why |
|---|---|---|---|
| 1 | Stung Treng | Stood-down | Forecast receded |
| 2 | Kratie | Escalate | Supply short, baseline high |
| 3 | Kampong Cham | Activate | Clean case |
| 4 | Prey Veng | Readiness | Forecast below trigger |

---

## SMS fallback

Structure: **shared situation header** (source tag + tier + province + core
fact + shared reference number) followed by a **role-specific action tail.**

- Ceiling ~2 segments (~300 characters). Each role uses only what it needs.
- **Directive** phrasing for DHO, Warehouse, Finance.
- **Optioned** phrasing for PHD — "reply Y to approve".

This mirrors the Telegram pattern — one assessment, differentiated outputs — at
SMS fidelity.

---

## Two generated PDFs

### Authorization letter
The paper trail of the PHD's single decision.
- Issuing authority (PHD under NCDM/MoH framework)
- Shared reference number
- Time-boxed validity window
- Recitals — the situation
- Operative clause — the authorized acts
- Approval signature block
- Honesty footer

### Budget
- Itemized line items: WHO kits, WASH, transport, surveillance RDTs, contingency %
- Grand total = the PHD's approved envelope
- Per-district breakdown
- Bound to the authorization reference

---

## Consistency requirement — this IS the demonstration

**One decision. One reference number. Identical figures propagating across all
six artifacts** (4 briefs + SMS set + 2 PDFs).

Same kit counts. Same total. Nothing re-typed. Nothing drifts.

End-to-end consistency is the thing being demonstrated. If a number appears in
two places, it must come from one source.

---

## Approval gate with fallback authority — governance centerpiece

- **Primary:** the PHD approves.
- **Tier 1 (Readiness) low-regret actions proceed under standing authority
  without waiting** — pre-positioning, staff alerts. These are reversible and
  within existing mandate.
- **Full activation requires a human**, but authority falls through
  PHD → pre-named deputy on timeout. One person's absence must not freeze the
  response. Floods degrade exactly the connectivity the PHD depends on; a
  single-approver gate would recreate the single point of failure the system
  exists to remove.
- **The AI never self-authorizes.** Succession only ever transfers between
  humans. Human-in-the-loop is preserved absolutely.

**Scope:** show this in the approval-gate UI, e.g.
`Awaiting: PHD [name] · Fallback: Deputy [name] after 45 min · Readiness actions proceeding under standing authority`
plus the logic where feasible. A live timeout system is optional future work.

---

## Honesty labeling — throughout, not in a footer

**Simulated and labeled as such:**
- Forecast feed. Production would ingest the real Mekong River Commission (MRC)
  telemetry feed — 15-minute water levels. Name this as the integration path.
- Supply inventory.

**Running live:**
- Risk evaluation
- Message differentiation
- Document generation

Labels must be visible where the data is used. Do not bury them.

---

## Build order — one app, six sessions, built in layers

1. **Scaffold + dashboard** — four provinces, simulated data, visible
   thresholds, all four states shown at once.
2. **Live AI risk evaluation** (Claude API) — raw signals → structured
   situation assessment + severity tier.
3. **Live AI message differentiation** — the assessment fanned into four briefs
   side by side. Each field tier-tagged. Figures consistent. *(Hero feature.)*
4. **Approval gate** — edit-each-brief-then-approve, with fallback-authority UI.
5. **Delivery view + PDFs** — Telegram-style coordination group, generated
   authorization and budget PDFs, displayed SMS fallback sample.
6. **Deploy** to a public URL.

Each layer must run on its own before the next is added.

---

## Out of scope

- Live forecast APIs
- Real inventory systems
- Multiple diseases or hazards
- User accounts
- Real Telegram Bot API / real SMS gateway

For the last one: show a Telegram-style view and a sample SMS in-browser, and
note in the UI that production would wire the real integrations.

---

## Generalization boundary — deliberately single-hazard

This system handles one hazard (flood) driving one disease pathway (diarrhoeal).
That is a scope choice, not an oversight. This section records what would and
would not transfer to a second hazard, so the boundary is documented rather
than implied.

### What is hazard-agnostic

These would transfer unchanged to any triggered anticipatory-action pipeline:

- **The three-tier provenance model** — `[looked up]` / `[calculated]` /
  `[AI-reasoned]`, and the `· upper bound` modifier for a substituted basis.
- **Tier computation** — trigger crossed, then modifiers counted, with the
  counting rule stated before the outcome was observed.
- **Message differentiation** — one situation assessment fanned into
  role-differentiated briefs mapped to ICS functional sections. The roles
  (Command / Operations / Logistics / Finance) exist in any emergency response,
  whatever the hazard.
- **The approval gate** — human-only authority type, fallback succession,
  Tier-1 actions under standing authority, override audit trail,
  freeze-on-approval.
- **Verification by invariant** — the consistency check (same figure identical
  everywhere) and the coherence check (relations between different figures
  hold).
- **Document generation** and the requirement that provenance survives onto
  paper.

This is the translation-and-coordination layer, and it does not care what
triggered it.

### What is flood-and-diarrhoea-specific

These would need replacing for a second hazard:

- **The trigger signal.** Flood forecast exceedance probability. A drought
  trigger is a slow-onset index; a disease-outbreak trigger is a surveillance
  threshold. Different shapes, different lead times, different feeds.
- **The caseload method.** WHO cholera/diarrhoeal attack-rate model. Every
  hazard-disease pair has its own.
- **The supply basket.** WHO cholera/diarrhoeal kits and Sphere WASH volumes.
- **The severity modifiers.** Population, disease baseline, and lead time are
  the right modifiers for this pairing, not in general.

### Two problems that are not implementation details

Extending to multiple hazards raises two questions that are governance
problems, not engineering ones. They are named here because a multi-hazard
version that ignored them would be worse than a single-hazard one that
did not attempt it.

**1. Concurrent activations compete for one inventory.**

Each province currently computes its supply gap against its own stock in
isolation. Two simultaneous activations drawing on the same warehouse turn the
gap calculation into an allocation problem — and allocation between competing
legitimate claims is a policy decision, not a computation. Who decides? On what
priority basis? Does a larger population outrank a shorter lead time? This
system has no answer and should not invent one.

**2. The "cannot trigger alone" rule stops being obvious.**

The current hard rule is: disease baseline can escalate a tier but can never
trigger one, because this is a flood tool. In a multi-hazard system that rule
must be re-derived rather than assumed. If a disease signal can trigger on its
own, the system has a second independent entry point with its own false-positive
profile. If it cannot, that needs a stated reason, not inheritance from the
single-hazard design.

### Position

Single-hazard is the correct scope for this build. The generalization is real
but the two problems above are where the actual difficulty lives, and neither
is solved by adding a hazard field to the data model.

---

## Stack

- Next.js (App Router) + TypeScript + Tailwind CSS
- Claude API called **server-side only** — the API key must never reach the browser
- Deployed to Vercel
