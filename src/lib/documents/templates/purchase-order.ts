import {
  esc,
  escMultiline,
  flexAlign,
  htmlDocument,
  longDate,
  money,
  qtyText,
  RUPEE,
  signatureBox,
  companyStampDataUri,
} from "./base";
import type { PurchaseOrderRender } from "../types";

/**
 * Minimalist editorial Purchase Order template for NAFA Events & Activations.
 * Designed as luxury corporate stationery: crisp sans-serif hierarchy, generous breathing room,
 * subtle hairline dividers, borderless pricing breakdown, and zero heavy boxes or chrome.
 */
const PO_CSS = `
@page{size:A4;margin:24pt 36pt 26pt 36pt}
.po-sheet{width:523pt;min-height:788pt;display:flex;flex-direction:column;color:#111;font-size:7.8pt;line-height:1.38;letter-spacing:-.004em}
.po-sheet>*{flex:none}

/* Header: two-column editorial masthead */
.po-hdr{display:flex;justify-content:space-between;align-items:flex-start;gap:24pt;padding-bottom:10pt;border-bottom:1pt solid #111}
.po-brand{max-width:270pt}
.po-co-name{font-size:9.8pt;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#111;line-height:1.2}
.po-tagline{font-size:6.8pt;color:#52525b;letter-spacing:.03em;margin-top:1pt}
.po-co-meta{margin-top:4pt;font-size:6.9pt;line-height:1.36;color:#6b7280}
.po-doc-id{text-align:right;min-width:185pt}
.po-doc-title{font-size:15.5pt;font-weight:700;letter-spacing:.22em;margin-right:-.22em;color:#111;line-height:1.15}
.po-status-note{margin-top:2pt;font-size:6.2pt;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:#71717a}
.po-hdr-meta{margin-top:8pt;display:flex;flex-direction:column;gap:2pt}
.po-hdr-row{display:flex;justify-content:flex-end;align-items:baseline;gap:10pt;font-size:7.4pt}
.po-hdr-row .k{font-size:6.2pt;text-transform:uppercase;letter-spacing:.08em;color:#71717a}
.po-hdr-row .v{font-weight:700;color:#111;font-variant-numeric:tabular-nums}

/* Section architecture */
.po-sec{margin-top:9pt}
.po-sec-title{font-size:6.2pt;font-weight:700;text-transform:uppercase;letter-spacing:.14em;color:#71717a;padding-bottom:2.5pt;border-bottom:.5pt solid #e4e4e7;margin-bottom:5pt;break-after:avoid}

/* 1. Purchase Order Information strip */
.po-info-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6pt 14pt;padding-bottom:7.5pt;border-bottom:.5pt solid #e4e4e7}
.po-kv .k{font-size:5.9pt;text-transform:uppercase;letter-spacing:.09em;color:#71717a;margin-bottom:1pt}
.po-kv .v{font-size:7.7pt;font-weight:700;color:#111;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}

/* 2. Two-column Parties (Vendor & Client) */
.po-parties{display:grid;grid-template-columns:1fr 1fr;gap:24pt;padding-bottom:7.5pt;border-bottom:.5pt solid #e4e4e7}
.po-party-name{font-size:8.8pt;font-weight:700;color:#111;line-height:1.25;margin-bottom:2.5pt}
.po-party-line{font-size:7.1pt;line-height:1.38;color:#52525b;white-space:pre-wrap;overflow-wrap:anywhere}
.po-party-line+.po-party-line{margin-top:1pt}

/* 3. Project / Event Details */
.po-proj-grid{display:grid;grid-template-columns:2fr 1fr 1fr;gap:6pt 14pt;padding-bottom:6.5pt;border-bottom:.5pt solid #e4e4e7}
.po-proj-sub{margin-top:4pt;font-size:7.2pt;color:#3f3f46;line-height:1.38;white-space:pre-wrap;overflow-wrap:anywhere}

/* 4. Narrative body */
.po-prose{font-size:7.3pt;line-height:1.38;color:#27272a;white-space:pre-wrap;overflow-wrap:anywhere}

/* 5. Itemized Cost Breakdown (borderless minimalist table) */
.po-table{width:100%;border-collapse:collapse;table-layout:fixed}
.po-table thead{display:table-header-group}
.po-table tr{break-inside:avoid}
.po-table th{font-size:6.1pt;font-weight:700;text-transform:uppercase;letter-spacing:.1em;color:#71717a;text-align:left;padding:0 0 4.5pt;border-bottom:1pt solid #111}
.po-table th.r,.po-table td.r{text-align:right;font-variant-numeric:tabular-nums}
.po-table th.c,.po-table td.c{text-align:center}
.po-table td{padding:5.5pt 0;border-bottom:.5pt solid #e4e4e7;vertical-align:top;font-size:7.6pt;color:#111;line-height:1.36}
.po-table td.d{padding-right:12pt}
.po-item-note{margin-top:2pt;font-size:6.7pt;color:#71717a;line-height:1.32;white-space:pre-wrap}
.po-item-disc{margin-top:1.5pt;font-size:6.6pt;color:#71717a}

/* 6. Totals & Words */
.po-totals-wrap{display:flex;justify-content:space-between;align-items:flex-start;gap:24pt;margin-top:7.5pt;break-inside:avoid}
.po-words{flex:1;padding-top:1.5pt}
.po-words-row{font-size:7.1pt;color:#52525b;line-height:1.38}
.po-words-row+.po-words-row{margin-top:2pt}
.po-words-row strong{color:#111;font-weight:700}
.po-sum{width:204pt;flex:none}
.po-sum-row{display:flex;justify-content:space-between;align-items:baseline;padding:1.5pt 0;font-size:7.4pt}
.po-sum-row .k{color:#6b7280}
.po-sum-row .v{color:#111;font-variant-numeric:tabular-nums}
.po-grand{display:flex;justify-content:space-between;align-items:baseline;margin-top:3.5pt;padding:5.5pt 0 5pt;border-top:1pt solid #111;border-bottom:1pt solid #111}
.po-grand .k{font-size:6.4pt;font-weight:700;text-transform:uppercase;letter-spacing:.12em;color:#111}
.po-grand .v{font-size:11.5pt;font-weight:700;color:#111;font-variant-numeric:tabular-nums;letter-spacing:-.01em}

/* 7 & 8. Payment Terms & Conditions */
.po-cond-grid{display:flex;flex-direction:column;gap:5.5pt}
.po-cond-block{break-inside:avoid}
.po-cond-label{font-size:6pt;font-weight:700;text-transform:uppercase;letter-spacing:.1em;color:#52525b;margin-bottom:1.5pt}

/* 9. Authorized Signature */
.po-sig-section{margin-top:10pt;padding-top:4pt;display:flex;justify-content:space-between;align-items:flex-end;gap:24pt;break-inside:avoid}
.po-stamp{width:92pt;height:38pt;border:.75pt dashed #d4d4d8;display:flex;align-items:flex-end;justify-content:center;padding-bottom:3pt;font-size:5.7pt;letter-spacing:.1em;text-transform:uppercase;color:#a1a1aa;flex:none}
.po-stamp-img{width:64pt;height:64pt;object-fit:contain;flex:none}
.po-sig-block{flex:1;display:flex;flex-direction:column}
.po-sig-blank{height:24pt;min-width:145pt;border-bottom:.5pt solid #d4d4d8}
.po-sig-img-wrap{padding-bottom:3pt;border-bottom:.5pt solid #d4d4d8}
.po-sig-for{margin-top:3.5pt;font-size:7.5pt;font-weight:700;color:#111;letter-spacing:.02em}
.po-sig-role{margin-top:1pt;font-size:6.6pt;color:#6b7280}

/* Discreet Footer */
.po-foot{margin-top:auto;padding-top:8pt;break-inside:avoid}
.po-foot-inner{border-top:.5pt solid #e4e4e7;padding-top:5.5pt;display:flex;justify-content:space-between;align-items:center;font-size:6.5pt;color:#71717a;letter-spacing:.03em}
.po-foot-name{font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:#52525b}
`;

const STATUS_LABEL: Record<string, string> = {
  draft: "Draft",
  pending_approval: "Pending Approval",
  approved: "Approved",
  sent: "Sent",
  acknowledged: "Acknowledged",
  in_progress: "In Progress",
  completed: "Completed",
  cancelled: "Cancelled",
};

const rupees = (v: number | string) => `${RUPEE}${money(v)}`;

function summaryRows(calc: PurchaseOrderRender["calc"], cfg: PurchaseOrderRender["config"]): [string, string][] {
  const rate = Number(cfg.tax.rate);
  const rows: [string, string][] = [["Subtotal", rupees(calc.subtotal)]];
  if (calc.discount > 0) rows.push(["Discount", `−${rupees(calc.discount)}`]);
  const taxPresent = cfg.tax.mode !== "none";
  if (taxPresent || calc.discount > 0 || calc.other_charges_taxable > 0) {
    rows.push(["Taxable Value", rupees(calc.taxable_value)]);
  }
  if (cfg.tax.mode === "cgst_sgst") {
    rows.push([`CGST (${rate / 2}%)`, rupees(calc.cgst)], [`SGST (${rate / 2}%)`, rupees(calc.sgst)]);
  } else if (cfg.tax.mode === "igst") {
    rows.push([`IGST (${rate}%)`, rupees(calc.igst)]);
  }
  if (calc.other_charges !== 0) rows.push(["Other Charges", rupees(calc.other_charges)]);
  if (calc.round_off !== 0) {
    rows.push(["Round Off", `${calc.round_off > 0 ? "+" : "−"}${rupees(Math.abs(calc.round_off))}`]);
  }
  return rows;
}

export function renderPurchaseOrderHtml(d: PurchaseOrderRender): string {
  const { calc, config: cfg, company: co, client, vendor } = d;
  const stamp = d.stamp ? companyStampDataUri() : null;
  // The company default "signature" may be the stamp itself: never print it twice.
  const sig = stamp && co.signature?.data_uri === stamp ? null : co.signature;
  const sumRows = summaryRows(calc, cfg);

  const siteHost = co.website.replace(/^https?:\/\//, "").replace(/\/$/, "");
  const web = siteHost ? `www.${siteHost.replace(/^www\./, "")}` : "www.nafaevents.in";
  const poNumberText = d.number ? esc(d.number) : "DRAFT";
  const poDateText = longDate(d.date) || esc(d.date);
  const deliveryDateText = d.delivery_date ? longDate(d.delivery_date) || esc(d.delivery_date) : "";
  const validUntilText = d.valid_until ? longDate(d.valid_until) || esc(d.valid_until) : "";
  const statusText = STATUS_LABEL[d.status] ?? d.status;
  const locationDisplay = (co.location || "Mumbai, Maharashtra, India").split("|")[0].trim();

  const itemRows = d.items
    .map((it, i) => {
      const line = calc.lines[i];
      const discountNote = line && line.discount > 0 ? `<div class="po-item-disc">Less discount: ${rupees(line.discount)}</div>` : "";
      return `<tr>
        <td class="d">${escMultiline(it.description)}${it.notes ? `<div class="po-item-note">${escMultiline(it.notes)}</div>` : ""}${discountNote}</td>
        <td class="r">${esc(qtyText(it.qty))}</td>
        <td class="c">${esc(it.unit ?? "—") || "—"}</td>
        <td class="r">${rupees(it.rate)}</td>
        <td class="r">${rupees(line?.amount ?? 0)}</td>
      </tr>`;
    })
    .join("");

  const partyLines = (lines: string[]) =>
    lines
      .filter(Boolean)
      .map((l) => `<div class="po-party-line">${esc(l)}</div>`)
      .join("");

  const vendorLines = partyLines([
    vendor.address,
    [vendor.contact_person && `Proprietor / Contact: ${vendor.contact_person}`, vendor.phone].filter(Boolean).join("  ·  "),
    [vendor.email, vendor.gstin ? `GSTIN: ${vendor.gstin}` : "GST Status: Unregistered"].filter(Boolean).join("  ·  "),
  ]);

  const clientLines = partyLines([
    client.address,
    [client.contact_person && `Contact: ${client.contact_person}`, client.phone].filter(Boolean).join("  ·  "),
    [client.email, client.gstin && `GSTIN: ${client.gstin}`].filter(Boolean).join("  ·  "),
  ]);

  const taxText =
    cfg.tax.mode === "none"
      ? "Not applicable (GST not charged)"
      : `${cfg.tax.mode === "igst" ? "IGST" : "CGST + SGST"} @ ${Number(cfg.tax.rate)}%`;

  const hasProjectSection = Boolean(d.project_name.trim() || deliveryDateText || validUntilText || d.terms.delivery.trim());

  const additionalBlocks = [
    d.terms.additional.trim() && ["Exclusions & Additional Requirements", d.terms.additional.trim()],
    d.terms.cancellation.trim() && ["Cancellation & Modification Terms", d.terms.cancellation.trim()],
    d.terms.notes.trim() && ["Notes", d.terms.notes.trim()],
  ].filter(Boolean) as [string, string][];

  const body = `<div class="po-sheet">
  <header class="po-hdr">
    <div class="po-brand">
      <div class="po-co-name">${esc(co.name.toUpperCase())}</div>
      <div class="po-tagline">Event Management &bull; Brand Activations &bull; Experiential Marketing</div>
      <div class="po-co-meta">
        <div>${esc(locationDisplay)}</div>
        <div>${esc(co.email)}</div>
        <div>${esc(co.phone)}</div>
        <div>${esc(web)}</div>
      </div>
    </div>
    <div class="po-doc-id">
      <div class="po-doc-title">PURCHASE ORDER</div>
      ${d.status === "draft" ? `<div class="po-status-note">Draft &mdash; For Approval &amp; Issuance</div>` : `<div class="po-status-note">${esc(statusText)}</div>`}
      <div class="po-hdr-meta">
        <div class="po-hdr-row"><span class="k">PO Number</span><span class="v">${poNumberText}</span></div>
        <div class="po-hdr-row"><span class="k">PO Date</span><span class="v">${esc(poDateText)}</span></div>
        ${d.reference.trim() ? `<div class="po-hdr-row"><span class="k">Reference No.</span><span class="v">${esc(d.reference)}</span></div>` : ""}
      </div>
    </div>
  </header>

  <section class="po-sec">
    <div class="po-sec-title">Purchase Order Information</div>
    <div class="po-info-grid">
      <div class="po-kv"><div class="k">PO Number</div><div class="v">${poNumberText}</div></div>
      <div class="po-kv"><div class="k">PO Date</div><div class="v">${esc(poDateText)}</div></div>
      <div class="po-kv"><div class="k">Reference No.</div><div class="v">${d.reference.trim() ? esc(d.reference) : "Pending Client Ref."}</div></div>
      <div class="po-kv"><div class="k">Status</div><div class="v">${esc(statusText)}</div></div>
    </div>
  </section>

  <section class="po-sec">
    <div class="po-parties">
      <div>
        <div class="po-sec-title">Vendor / Supplier</div>
        <div class="po-party-name">${esc(vendor.name || "—")}</div>
        ${vendorLines}
      </div>
      <div>
        <div class="po-sec-title">Bill To / Client</div>
        <div class="po-party-name">${esc(client.company || client.client_name || "—")}</div>
        ${clientLines}
      </div>
    </div>
  </section>

  ${
    hasProjectSection
      ? `<section class="po-sec">
    <div class="po-sec-title">Project / Event Details</div>
    <div class="po-proj-grid">
      <div class="po-kv"><div class="k">Project / Event</div><div class="v">${esc(d.project_name || "—")}</div></div>
      <div class="po-kv"><div class="k">Execution / Delivery Date</div><div class="v">${esc(deliveryDateText || "As per schedule")}</div></div>
      <div class="po-kv"><div class="k">Valid Until</div><div class="v">${esc(validUntilText || "—")}</div></div>
    </div>
    ${d.terms.delivery.trim() ? `<div class="po-proj-sub">${escMultiline(d.terms.delivery.trim())}</div>` : ""}
  </section>`
      : ""
  }

  ${
    d.terms.scope.trim()
      ? `<section class="po-sec">
    <div class="po-sec-title">Scope of Work</div>
    <div class="po-prose">${escMultiline(d.terms.scope.trim())}</div>
  </section>`
      : ""
  }

  <section class="po-sec">
    <div class="po-sec-title">Itemized Cost Breakdown</div>
    <table class="po-table">
      <colgroup>
        <col style="width:49%">
        <col style="width:11%">
        <col style="width:10%">
        <col style="width:15%">
        <col style="width:15%">
      </colgroup>
      <thead>
        <tr>
          <th>Description</th>
          <th class="r">Quantity</th>
          <th class="c">Unit</th>
          <th class="r">Unit Price (${RUPEE})</th>
          <th class="r">Amount (${RUPEE})</th>
        </tr>
      </thead>
      <tbody>${itemRows}</tbody>
    </table>

    <div class="po-totals-wrap">
      <div class="po-words">
        <div class="po-words-row"><strong>Amount in words:</strong> ${esc(d.amount_in_words)}.</div>
        <div class="po-words-row"><strong>Tax:</strong> ${esc(taxText)}</div>
      </div>
      <div class="po-sum">
        ${sumRows.map(([k, v]) => `<div class="po-sum-row"><span class="k">${esc(k)}</span><span class="v">${esc(v)}</span></div>`).join("")}
        <div class="po-grand"><span class="k">Grand Total (${RUPEE})</span><span class="v">${rupees(calc.grand_total)}</span></div>
      </div>
    </div>
  </section>

  ${
    d.terms.payment.trim()
      ? `<section class="po-sec">
    <div class="po-sec-title">Payment Terms</div>
    <div class="po-prose">${escMultiline(d.terms.payment.trim())}</div>
  </section>`
      : ""
  }

  ${
    additionalBlocks.length > 0
      ? `<section class="po-sec">
    <div class="po-sec-title">Additional Notes and Conditions</div>
    <div class="po-cond-grid">
      ${additionalBlocks
        .map(
          ([label, text]) => `<div class="po-cond-block">
        <div class="po-cond-label">${esc(label)}</div>
        <div class="po-prose">${escMultiline(text)}</div>
      </div>`,
        )
        .join("")}
    </div>
  </section>`
      : ""
  }

  <section class="po-sig-section">
    ${stamp ? `<img class="po-stamp-img" src="${stamp}" alt="Company stamp">` : `<div class="po-stamp">Company stamp</div>`}
    <div class="po-sig-block" style="align-items:${flexAlign(sig?.align ?? "right")}">
      ${sig ? `<div class="po-sig-img-wrap">${signatureBox(sig)}</div>` : `<div class="po-sig-blank"></div>`}
      <div class="po-sig-for">${esc(co.signatory_label)}</div>
      <div class="po-sig-role">Authorized Signatory</div>
    </div>
  </section>

  <footer class="po-foot">
    <div class="po-foot-inner">
      <span class="po-foot-name">${esc(co.name.toUpperCase())}</span>
      <span>${esc(web)} &nbsp;|&nbsp; ${esc(co.email)}</span>
    </div>
  </footer>
</div>`;

  return htmlDocument({ title: `Purchase Order ${d.number ?? "DRAFT"}`, css: PO_CSS, body });
}
