import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { AuthorizedPackage } from "@/lib/authorization";
import { IDENTITY_PRODUCTION_PATH } from "@/lib/authorization";
import { WASH_BASIS_NOTE, AFFECTED_AREA_PRODUCTION_PATH } from "@/lib/supply";
import { formatNumber, formatUsd } from "@/lib/format";
import {
  approvedEnvelopeUsd,
  calculatedTotalUsd,
  budgetOverride,
  validityWindow,
} from "@/lib/artifactFigures";
import { envelopeCoverage, shortfallClause } from "@/lib/coherence";

// ===========================================================================
// PDF GENERATION (pdf-lib) — the authorization letter and the budget.
//
// Both render ONLY from the frozen AuthorizedPackage. No recomputation. The
// provenance that lived on screen (caseload basis / upper bound, WASH
// substitution, PLACEHOLDER labels, simulated-data notice, the approver's
// UNVERIFIED identity, any override) is carried onto the page — a formal
// document is exactly where these must not be quietly dropped.
// ===========================================================================

const A4: [number, number] = [595.28, 841.89];
const MARGIN = 50;
const INK = rgb(0.1, 0.1, 0.1);
const MUTED = rgb(0.45, 0.45, 0.45);
const RULE = rgb(0.8, 0.8, 0.8);
const WARN = rgb(0.6, 0.4, 0);

// Standard Helvetica (WinAnsi) can't encode smart quotes / ellipsis / em-dash;
// normalize to ASCII and strip anything else so drawText never throws.
function ascii(s: string): string {
  return (s ?? "")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/…/g, "...")
    .replace(/[–—]/g, "-")
    .replace(/·/g, "-")
    .replace(/[^\x20-\x7E]/g, "");
}

function fmtDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString("en-GB", {
    timeZone: "Asia/Phnom_Penh",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Minimal top-down layout cursor over one or more pages. */
class Writer {
  page: PDFPage;
  y: number;
  constructor(
    public doc: PDFDocument,
    public font: PDFFont,
    public bold: PDFFont,
  ) {
    this.page = doc.addPage(A4);
    this.y = A4[1] - MARGIN;
  }
  private ensure(space: number) {
    if (this.y - space < MARGIN) {
      this.page = this.doc.addPage(A4);
      this.y = A4[1] - MARGIN;
    }
  }
  gap(h: number) {
    this.y -= h;
  }
  rule() {
    this.ensure(10);
    this.page.drawLine({
      start: { x: MARGIN, y: this.y },
      end: { x: A4[0] - MARGIN, y: this.y },
      thickness: 0.5,
      color: RULE,
    });
    this.y -= 8;
  }
  /** A single line of text. */
  line(text: string, opts: { size?: number; bold?: boolean; color?: typeof INK; x?: number } = {}) {
    const size = opts.size ?? 10;
    this.ensure(size + 4);
    this.page.drawText(ascii(text), {
      x: opts.x ?? MARGIN,
      y: this.y,
      size,
      font: opts.bold ? this.bold : this.font,
      color: opts.color ?? INK,
    });
    this.y -= size + 4;
  }
  /** A word-wrapped paragraph. */
  paragraph(text: string, opts: { size?: number; color?: typeof INK; bold?: boolean } = {}) {
    const size = opts.size ?? 10;
    const font = opts.bold ? this.bold : this.font;
    const maxW = A4[0] - 2 * MARGIN;
    const words = ascii(text).split(/\s+/).filter(Boolean);
    let curr = "";
    const flush = () => {
      if (!curr) return;
      this.ensure(size + 3);
      this.page.drawText(curr, { x: MARGIN, y: this.y, size, font, color: opts.color ?? INK });
      this.y -= size + 3;
      curr = "";
    };
    for (const w of words) {
      const test = curr ? `${curr} ${w}` : w;
      if (font.widthOfTextAtSize(test, size) > maxW && curr) {
        flush();
        curr = w;
      } else curr = test;
    }
    flush();
  }
  /** A right-aligned amount on the current line with a left label. */
  row(label: string, amount: string, opts: { bold?: boolean; size?: number } = {}) {
    const size = opts.size ?? 10;
    const font = opts.bold ? this.bold : this.font;
    this.ensure(size + 4);
    this.page.drawText(ascii(label), { x: MARGIN, y: this.y, size, font, color: INK });
    const w = font.widthOfTextAtSize(ascii(amount), size);
    this.page.drawText(ascii(amount), { x: A4[0] - MARGIN - w, y: this.y, size, font, color: INK });
    this.y -= size + 4;
  }
}

async function newWriter(): Promise<Writer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  return new Writer(doc, font, bold);
}

// ---------------------------------------------------------------------------
// Authorization letter
// ---------------------------------------------------------------------------
export async function generateAuthorizationPdf(pkg: AuthorizedPackage): Promise<Uint8Array> {
  const w = await newWriter();
  const f = pkg.frozenFigures;
  const ov = budgetOverride(pkg);
  const validity = validityWindow(pkg);

  w.line("AUTHORIZATION FOR ANTICIPATORY ACTION", { size: 16, bold: true });
  w.line("SIMULATED — not a real authorization (demonstration document)", { size: 9, color: WARN });
  w.gap(6);
  w.rule();

  w.line("Issuing authority", { size: 9, bold: true, color: MUTED });
  w.paragraph(
    `Provincial Health Director, ${pkg.provinceName}, acting under the NCDM / MoH anticipatory-action framework.`,
  );
  w.gap(4);

  w.row("Reference number", pkg.referenceNumber, { bold: true });
  w.row("Severity tier", pkg.tierState);
  w.row(
    "Validity window",
    `${fmtDate(validity.fromISO)} — ${fmtDate(validity.toISO)}  (PLACEHOLDER)`,
  );
  w.gap(6);

  w.line("Recitals — the situation", { size: 9, bold: true, color: MUTED });
  w.paragraph(pkg.briefs.assessment.situationSummary);
  w.gap(6);

  w.line("Operative clause — authorized acts", { size: 9, bold: true, color: MUTED });
  w.paragraph(
    `Against the reference above, the following are authorized: (1) release of the approved budget envelope of ${formatUsd(
      approvedEnvelopeUsd(pkg),
    )}; and (2) procurement and dispatch of the supply gap — ${formatNumber(
      f.whoKitsGap,
    )} WHO diarrhoeal kits, ${formatNumber(f.washLitresGap)} litres of WASH supply, and ${formatNumber(
      f.rdtsGap,
    )} rapid diagnostic tests — to the ${pkg.provinceName} provincial health department, to arrive within ${formatNumber(
      f.dispatchDeadlineHours,
    )} hours (the dispatch deadline).`,
  );
  if (ov) {
    w.gap(2);
    w.paragraph(
      `NOTE — the approved envelope (${formatUsd(ov.value)}) is a manual override of the calculated total (${formatUsd(
        ov.original,
      )}), recorded by ${ov.by} at ${fmtDate(ov.at)}. It appears here because the authorization must reflect what was actually authorized.`,
      { color: WARN, size: 9 },
    );
  }
  // Coherence: does the released envelope cover the acts authorized above? If
  // not, the shortfall is stated IN the operative clause — the letter must not
  // command acts it does not fund. (Surface, not resolve: scope is unchanged.)
  const coverage = envelopeCoverage(approvedEnvelopeUsd(pkg), calculatedTotalUsd(pkg));
  const clause = shortfallClause(coverage);
  if (clause) {
    w.gap(2);
    w.paragraph(clause, { color: WARN, size: 9, bold: true });
  }
  w.gap(6);

  // Provenance must survive onto paper.
  w.line("Basis of figures", { size: 9, bold: true, color: MUTED });
  w.paragraph(
    `Supply and budget figures are [calculated - upper bound]: computed on ${f.caseloadBasis}. A flood affects riverine communes, not a whole province, so these are an upper bound. ${WASH_BASIS_NOTE} Threshold and unit-cost figures are PLACEHOLDER — REQUIRES VALIDATION.`,
    { size: 9, color: MUTED },
  );
  w.gap(8);
  w.rule();

  // Signature block — MUST render the approver's verification status.
  w.line("Approval", { size: 9, bold: true, color: MUTED });
  w.row("Approved by", `${pkg.approver.role} · ${pkg.approver.name}`, { bold: true });
  w.row("Date", fmtDate(pkg.approvedAt));
  w.line(`Signer identity: ${pkg.approver.identityVerification}`, { size: 9, color: WARN });
  w.paragraph(IDENTITY_PRODUCTION_PATH, { size: 8, color: MUTED });
  w.gap(10);
  w.rule();

  // Honesty footer.
  w.paragraph(
    `SIMULATED DEMONSTRATION SYSTEM. Forecast feed and supply inventory are simulated — production would ingest the real Mekong River Commission (MRC) telemetry feed. ${AFFECTED_AREA_PRODUCTION_PATH} This document is not a legally valid authorization.`,
    { size: 8, color: MUTED },
  );

  // Save without object streams so the drawn text stays inspectable in the raw
  // PDF (fits the system's transparency theme; marginally larger files).
  return w.doc.save({ useObjectStreams: false });
}

// ---------------------------------------------------------------------------
// Budget
// ---------------------------------------------------------------------------
export async function generateBudgetPdf(pkg: AuthorizedPackage): Promise<Uint8Array> {
  const w = await newWriter();
  const f = pkg.frozenFigures;
  const ov = budgetOverride(pkg);

  w.line("ANTICIPATORY-ACTION BUDGET", { size: 16, bold: true });
  w.line("SIMULATED — placeholder unit costs (demonstration document)", { size: 9, color: WARN });
  w.gap(6);
  w.rule();

  w.row("Province", pkg.provinceName, { bold: true });
  w.row("Bound to reference", pkg.referenceNumber, { bold: true });
  w.row("Severity tier", pkg.tierState);
  w.gap(8);

  w.line("Itemized line items  [calculated - upper bound]", { size: 9, bold: true, color: MUTED });
  w.rule();
  for (const line of f.budgetLines) {
    w.row(`${line.label}  (${line.quantityLabel})`, formatUsd(line.amountUsd));
  }
  w.rule();
  w.row("Subtotal", formatUsd(f.budgetSubtotalUsd));
  w.row("Contingency (10%, PLACEHOLDER)", formatUsd(f.budgetContingencyUsd));
  w.row("Calculated total", formatUsd(calculatedTotalUsd(pkg)), { bold: true });
  w.gap(6);

  // The approved envelope — the overridden value if overridden, calculated alongside.
  w.row("APPROVED ENVELOPE", formatUsd(approvedEnvelopeUsd(pkg)), { bold: true, size: 12 });
  if (ov) {
    w.paragraph(
      `The approved envelope is a manual override of the calculated total (${formatUsd(
        ov.original,
      )}), recorded by ${ov.by} at ${fmtDate(ov.at)}. The calculated line items above are retained and NOT recomputed — the divergence is shown, not laundered.`,
      { size: 9, color: WARN },
    );
  }
  w.gap(8);

  w.line("Per-district breakdown", { size: 9, bold: true, color: MUTED });
  w.paragraph(
    "NOT AVAILABLE — no district-level data in the feed. Figures are province-level only. Production: flood-extent modelling intersected with a population raster (e.g. WorldPop) would enable a per-district split.",
    { size: 9, color: MUTED },
  );
  w.gap(8);
  w.rule();

  w.paragraph(
    `Basis: figures are computed on ${f.caseloadBasis} — an upper bound. ${WASH_BASIS_NOTE} Unit costs and the contingency rate are PLACEHOLDER — REQUIRES VALIDATION. SIMULATED demonstration; not a real budget authority.`,
    { size: 8, color: MUTED },
  );

  // Save without object streams so the drawn text stays inspectable in the raw
  // PDF (fits the system's transparency theme; marginally larger files).
  return w.doc.save({ useObjectStreams: false });
}
