/*
  app.js  —  THE BRAIN OF THE APP
  =========================================================
  Three jobs:
    1. Hold the sample data for the 4 provinces.
    2. Draw a card for each province, colored by its status,
       and show an alert + enabled buttons when a province
       has crossed its flood trigger.
    3. When a button is clicked, build a real PDF (either an
       authorization letter or an itemized budget), filled in
       with that province's numbers, and download it.

  You can read this file top-to-bottom like a story.
  =========================================================
*/


/* ---------------------------------------------------------
   PART 1 — THE DATA
   ---------------------------------------------------------
   This is illustrative SAMPLE data (not a live feed).
   Each province is one object with plain, named fields:

     floodRisk    : today's flood-risk score, 0–100
     floodTrigger : the threshold that activates the province
                    (when floodRisk >= floodTrigger => ACTIVATE)
     diseaseRisk  : a plain-language level for water-borne disease
     supplyLevel  : current WASH/emergency stock, as % of target
     populationAtRisk : people exposed if a flood hits
     river        : nearby waterway (context for the letter)
     director     : the Provincial Health Director (letter recipient)

   To change the demo, just edit the numbers below.
--------------------------------------------------------- */
const PROVINCES = [
  {
    name: "Prey Veng",
    region: "Mekong / Bassac lowland plain",
    river: "Mekong River",
    director: "Dr. Chan Sophea",
    floodRisk: 84,        // high — above its trigger => ACTIVATED
    floodTrigger: 70,
    diseaseRisk: "High",
    supplyLevel: 35,      // low stock — a real concern when activated
    populationAtRisk: 212000,
  },
  {
    name: "Kandal",
    region: "Peri-urban Mekong corridor (Phnom Penh fringe)",
    river: "Bassac River",
    director: "Dr. Sok Veasna",
    floodRisk: 66,        // amber — close to, but under, its trigger
    floodTrigger: 70,
    diseaseRisk: "Moderate",
    supplyLevel: 58,
    populationAtRisk: 184000,
  },
  {
    name: "Kampong Cham",
    region: "Central Mekong riverbank",
    river: "Mekong River",
    director: "Dr. Meas Chanthou",
    floodRisk: 41,        // green — comfortably below trigger
    floodTrigger: 65,
    diseaseRisk: "Low",
    supplyLevel: 81,
    populationAtRisk: 159000,
  },
  {
    name: "Takeo",
    region: "Bassac floodplain, southern lowlands",
    river: "Bassac River",
    director: "Dr. Ly Dara",
    floodRisk: 76,        // high — above its trigger => ACTIVATED
    floodTrigger: 70,
    diseaseRisk: "High",
    supplyLevel: 44,
    populationAtRisk: 141000,
  },
];


/* ---------------------------------------------------------
   PART 2 — SMALL HELPERS
   --------------------------------------------------------- */

/* Is this province activated? (flood risk reached its trigger) */
function isActivated(p) {
  return p.floodRisk >= p.floodTrigger;
}

/* Turn a flood-risk score into a traffic-light status word.
   - red   : at/over the trigger (activated)
   - amber : within 10 points below the trigger (watch closely)
   - green : otherwise (normal)
   Returns "green" | "amber" | "red". */
function floodStatus(p) {
  if (p.floodRisk >= p.floodTrigger) return "red";
  if (p.floodRisk >= p.floodTrigger - 10) return "amber";
  return "green";
}

/* Map a disease-risk word to a traffic-light color. */
function diseaseColor(level) {
  if (level === "High" || level === "Severe") return "red";
  if (level === "Moderate") return "amber";
  return "green";
}

/* Map a supply level (%) to a color — low stock is bad (red). */
function supplyColor(pct) {
  if (pct < 45) return "red";
  if (pct < 70) return "amber";
  return "green";
}

/* Put commas into big numbers, e.g. 212000 -> "212,000". */
function commas(n) {
  return n.toLocaleString("en-US");
}

/* Format a number as US dollars, e.g. 63000 -> "$63,000". */
function money(n) {
  return "$" + Math.round(n).toLocaleString("en-US");
}


/* ---------------------------------------------------------
   PART 3 — DRAW THE PAGE
   ---------------------------------------------------------
   We build the HTML for each card as a piece of text and
   drop it into the empty grid from index.html.
--------------------------------------------------------- */

/* Build the small summary bar at the top of the dashboard. */
function renderSummary() {
  const activated = PROVINCES.filter(isActivated);
  const bar = document.getElementById("summary-bar");

  if (activated.length === 0) {
    bar.innerHTML =
      "All provinces are currently below their flood triggers. " +
      "Monitoring continues.";
    return;
  }

  const names = activated.map((p) => p.name).join(" and ");
  bar.innerHTML =
    "<strong>" + activated.length + " province" +
    (activated.length > 1 ? "s" : "") + " activated:</strong> " +
    names + " have crossed their flood trigger — anticipatory action required.";
}

/* Build one province card as an HTML string. */
function renderCard(p, index) {
  const status = floodStatus(p);            // "green" | "amber" | "red"
  const activated = isActivated(p);

  // Width of the flood-risk bar fill, and where the trigger marker sits.
  const fillPct = Math.min(p.floodRisk, 100);
  const triggerPct = Math.min(p.floodTrigger, 100);

  // The alert banner only appears when activated.
  const alertHTML = activated
    ? '<div class="alert">' +
        '<span class="alert-icon">&#9888;</span>' +
        '<span>Flood trigger reached (' + p.floodRisk + ' / ' + p.floodTrigger +
        ') — anticipatory action required. Pre-position WASH supplies now.</span>' +
      '</div>'
    : "";

  // Buttons are only clickable when activated; otherwise greyed out.
  const disabled = activated ? "" : "disabled";
  const note = activated
    ? '<p class="actions-note">Generates pre-filled PDF documents for ' +
      p.name + '.</p>'
    : '<p class="actions-note">Documents unlock automatically when the flood ' +
      'trigger is reached.</p>';

  return (
    '<article class="card status-' + status + '">' +

      // --- Header: name + status pill ---
      '<div class="card-head">' +
        '<div>' +
          '<div class="province-name">' + p.name + '</div>' +
          '<div class="province-region">' + p.region + '</div>' +
        '</div>' +
        '<span class="pill status-' + status + '">' +
          (activated ? "Activated" : status === "amber" ? "Watch" : "Normal") +
        '</span>' +
      '</div>' +

      alertHTML +

      // --- Four metrics ---
      '<div class="metrics">' +
        metric("Flood risk", '<span class="dot ' + status + '"></span>' +
               p.floodRisk + '<small> / 100</small>') +
        metric("Disease risk",
               '<span class="dot ' + diseaseColor(p.diseaseRisk) + '"></span>' +
               p.diseaseRisk) +
        metric("WASH supply in store",
               '<span class="dot ' + supplyColor(p.supplyLevel) + '"></span>' +
               p.supplyLevel + '<small>% of target</small>') +
        metric("Population at risk", commas(p.populationAtRisk)) +
      '</div>' +

      // --- Flood risk vs trigger bar ---
      '<div class="trigger-block">' +
        '<div class="trigger-row">' +
          '<span>Flood risk vs. trigger</span>' +
          '<span>Trigger: ' + p.floodTrigger + '</span>' +
        '</div>' +
        '<div class="bar">' +
          '<div class="bar-fill ' + status + '" style="width:' + fillPct + '%"></div>' +
          '<div class="bar-trigger" style="left:' + triggerPct + '%"></div>' +
        '</div>' +
      '</div>' +

      // --- Action buttons ---
      // The data-index tells the click handler WHICH province this is.
      '<div class="actions">' +
        '<button class="btn" data-index="' + index + '" data-doc="letter" ' +
          disabled + '>Authorization letter (PDF)</button>' +
        '<button class="btn secondary" data-index="' + index + '" data-doc="budget" ' +
          disabled + '>Budget estimate (PDF)</button>' +
        note +
      '</div>' +

    '</article>'
  );
}

/* Tiny helper to build one metric box. */
function metric(label, valueHTML) {
  return (
    '<div class="metric">' +
      '<div class="label">' + label + '</div>' +
      '<div class="value">' + valueHTML + '</div>' +
    '</div>'
  );
}

/* Draw every card into the grid. */
function renderGrid() {
  const grid = document.getElementById("province-grid");
  grid.innerHTML = PROVINCES.map((p, i) => renderCard(p, i)).join("");
}


/* ---------------------------------------------------------
   PART 4 — BUDGET MATH
   ---------------------------------------------------------
   Build an itemized anticipatory-action budget for a province,
   scaled to its population at risk. Returns a list of line
   items plus a subtotal, contingency, and total.

   The ratios below are simple, defensible planning assumptions
   for a demo (e.g. one household WASH kit covers ~5 people, and
   we pre-position for a share of the exposed population).
--------------------------------------------------------- */
function buildBudget(p) {
  const pop = p.populationAtRisk;

  // Planning quantities (rounded to whole units).
  const washKits   = Math.round(pop / 50);    // household WASH kits
  const aquatabs   = Math.round(pop / 1000);  // boxes of water-purification tablets
  const orsCartons = Math.round(pop / 500);   // cartons of oral rehydration salts
  const surveTeams = Math.max(1, Math.round(pop / 70000)); // disease-surveillance teams

  // Unit costs (illustrative USD).
  const items = [
    { name: "Household WASH kits (soap, jerry can, tablets, ORS)", qty: washKits,   unit: 15 },
    { name: "Water-purification tablets (boxes of 100)",           qty: aquatabs,   unit: 40 },
    { name: "Oral rehydration salts — ORS (cartons)",              qty: orsCartons, unit: 25 },
    { name: "Disease-surveillance & rapid-response teams (2 wks)", qty: surveTeams, unit: 3000 },
  ];

  // Line totals + subtotal.
  items.forEach((it) => (it.total = it.qty * it.unit));
  const subtotal = items.reduce((sum, it) => sum + it.total, 0);

  // Logistics (transport & pre-positioning) at 8%, contingency at 10%.
  const logistics = subtotal * 0.08;
  const contingency = (subtotal + logistics) * 0.10;
  const total = subtotal + logistics + contingency;

  return { items, subtotal, logistics, contingency, total };
}


/* ---------------------------------------------------------
   PART 5 — MAKE THE PDFs
   ---------------------------------------------------------
   We use jsPDF (loaded in index.html). "doc" is a blank page
   we write onto line by line, then save() downloads it.

   Today's date is written out for the letterhead.
--------------------------------------------------------- */

/* A shared date string like "21 July 2026". */
function today() {
  return new Date().toLocaleDateString("en-GB", {
    day: "numeric", month: "long", year: "numeric",
  });
}

/* ---- The authorization letter ---- */
function makeLetter(p) {
  const { jsPDF } = window.jspdf;         // grab the tool
  const doc = new jsPDF({ unit: "pt", format: "a4" });

  const left = 64;          // left margin in points
  const right = 531;        // right margin
  let y = 70;               // vertical cursor; we move it down as we write

  // Letterhead
  doc.setFont("times", "bold");
  doc.setFontSize(15);
  doc.text("PROVINCIAL HEALTH DEPARTMENT — " + p.name.toUpperCase(), left, y);

  doc.setFont("times", "normal");
  doc.setFontSize(10.5);
  y += 18;
  doc.text("Anticipatory Action System · Water-Borne Disease Preparedness", left, y);

  // A rule line under the letterhead
  y += 12;
  doc.setDrawColor(150);
  doc.line(left, y, right, y);

  // Reference + date
  y += 28;
  doc.setFontSize(11);
  doc.text("Ref: AA/" + p.name.replace(/\s+/g, "").toUpperCase() +
           "/" + new Date().getFullYear(), left, y);
  doc.text(today(), right, y, { align: "right" });

  // Recipient
  y += 30;
  doc.text("To:  " + p.director, left, y);
  y += 15;
  doc.text("      Provincial Health Director, " + p.name + " Province", left, y);
  y += 15;
  doc.text("      District Warehouse Manager (for action)", left, y);

  // Subject
  y += 30;
  doc.setFont("times", "bold");
  doc.text("Subject: Authorization to release and pre-position emergency WASH supplies",
           left, y);
  doc.setFont("times", "normal");

  // Body — we wrap long paragraphs to the page width automatically.
  y += 26;
  const body =
    "Under the anticipatory-action protocol, the flood-risk level for " + p.name +
    " Province has reached " + p.floodRisk + ", meeting or exceeding the agreed " +
    "activation trigger of " + p.floodTrigger + " for the " + p.river + " basin. " +
    "In line with the province's anticipatory-action plan, this letter authorizes " +
    "the immediate release and forward pre-positioning of emergency water, " +
    "sanitation and hygiene (WASH) supplies to protect the estimated " +
    commas(p.populationAtRisk) + " residents exposed to flooding and associated " +
    "water-borne disease risk.";

  const lines = doc.splitTextToSize(body, right - left);
  doc.text(lines, left, y);
  y += lines.length * 15 + 8;

  const body2 =
    "District Health Officers are requested to activate disease surveillance, and " +
    "the District Warehouse Manager is authorized to draw down and dispatch " +
    "pre-positioned stock. Current WASH stock stands at " + p.supplyLevel +
    "% of target; procurement of any shortfall is authorized against the attached " +
    "budget estimate. This authorization takes effect immediately upon signature.";

  const lines2 = doc.splitTextToSize(body2, right - left);
  doc.text(lines2, left, y);
  y += lines2.length * 15 + 40;

  // Signature block
  doc.text("Authorized by:", left, y);
  y += 40;
  doc.line(left, y, left + 200, y);
  y += 15;
  doc.text(p.director, left, y);
  y += 15;
  doc.text("Provincial Health Director, " + p.name, left, y);

  // Save = download. The filename includes the province.
  doc.save("Authorization-Letter-" + p.name.replace(/\s+/g, "-") + ".pdf");
}

/* ---- The itemized budget ---- */
function makeBudget(p) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const b = buildBudget(p);

  const left = 64;
  const right = 531;
  let y = 70;

  // Header
  doc.setFont("times", "bold");
  doc.setFontSize(15);
  doc.text("ANTICIPATORY ACTION — BUDGET ESTIMATE", left, y);
  doc.setFont("times", "normal");
  doc.setFontSize(10.5);
  y += 18;
  doc.text(p.name + " Province · Prepared " + today(), left, y);

  y += 12;
  doc.setDrawColor(150);
  doc.line(left, y, right, y);

  // Context line
  y += 26;
  doc.setFontSize(11);
  doc.text("Population at risk: " + commas(p.populationAtRisk) +
           "     Flood risk: " + p.floodRisk + " / trigger " + p.floodTrigger,
           left, y);

  // Table header
  y += 28;
  doc.setFont("times", "bold");
  doc.text("Item", left, y);
  doc.text("Qty", 340, y, { align: "right" });
  doc.text("Unit", 430, y, { align: "right" });
  doc.text("Total", right, y, { align: "right" });
  doc.setFont("times", "normal");
  y += 8;
  doc.line(left, y, right, y);
  y += 16;

  // Table rows
  b.items.forEach((it) => {
    // Wrap long item names so they don't run off the page.
    const nameLines = doc.splitTextToSize(it.name, 250);
    doc.text(nameLines, left, y);
    doc.text(commas(it.qty), 340, y, { align: "right" });
    doc.text(money(it.unit), 430, y, { align: "right" });
    doc.text(money(it.total), right, y, { align: "right" });
    y += Math.max(nameLines.length * 14, 16) + 6;
  });

  // Totals block
  y += 6;
  doc.line(left, y, right, y);
  y += 20;
  const totalRow = (label, val, bold) => {
    doc.setFont("times", bold ? "bold" : "normal");
    doc.text(label, 430, y, { align: "right" });
    doc.text(money(val), right, y, { align: "right" });
    y += 18;
  };
  totalRow("Subtotal", b.subtotal, false);
  totalRow("Logistics & transport (8%)", b.logistics, false);
  totalRow("Contingency (10%)", b.contingency, false);
  y += 4;
  totalRow("TOTAL ESTIMATE", b.total, true);

  // Footnote
  doc.setFont("times", "italic");
  doc.setFontSize(9.5);
  y += 24;
  const foot = doc.splitTextToSize(
    "Estimate scaled to population at risk under the anticipatory-action protocol. " +
    "Illustrative unit costs for planning purposes. Approval requested from the " +
    "Provincial/District Finance Officer.", right - left);
  doc.text(foot, left, y);

  doc.save("Budget-Estimate-" + p.name.replace(/\s+/g, "-") + ".pdf");
}


/* ---------------------------------------------------------
   PART 6 — WIRING IT UP
   ---------------------------------------------------------
   Listen for clicks anywhere in the grid. If a button with a
   data-index was clicked, figure out which province and which
   document, then build that PDF.
--------------------------------------------------------- */
function wireButtons() {
  const grid = document.getElementById("province-grid");
  grid.addEventListener("click", function (event) {
    const button = event.target.closest("button[data-index]");
    if (!button) return;                    // clicked empty space — ignore
    if (button.disabled) return;

    const p = PROVINCES[Number(button.dataset.index)];
    if (button.dataset.doc === "letter") makeLetter(p);
    if (button.dataset.doc === "budget") makeBudget(p);
  });
}

/* Start everything once the page has finished loading. */
function start() {
  renderSummary();
  renderGrid();
  wireButtons();
}

document.addEventListener("DOMContentLoaded", start);
