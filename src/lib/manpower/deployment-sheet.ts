import { dmy, esc, escMultiline, htmlDocument, logoDataUri } from "@/lib/documents/templates/base";
import { CATEGORY_LABELS, shiftLabel, timeLabel, type ManpowerCategory } from "./calc";

export type SheetRow = {
  name: string; code: string; mobile: string; category: ManpowerCategory; role: string; start_date: string; end_date: string;
  shift_start: string | null; shift_end: string | null; reporting_time: string | null; reporting_location: string; instructions: string;
};
export type DeploymentSheet = {
  project: { name: string; code: string; client: string; start_date: string | null; end_date: string | null; venue: string };
  company: { name: string; phone: string; email: string };
  manager: string;
  generatedOn: string;
  rows: SheetRow[];
};

const CSS = `
@page{size:A4;margin:28pt 28pt 30pt 28pt}
.sheet{font-size:8.6pt;line-height:1.35;color:#111}
.hdr{position:relative;height:78pt;border-bottom:1px solid #111}
.hdr img{position:absolute;left:0;top:0;width:120pt;height:60pt}
.title{position:absolute;right:0;top:4pt;font-size:17pt;letter-spacing:4pt;margin-right:-4pt}
.sub{position:absolute;right:0;top:34pt;font-size:8pt;color:#6e6e6e;text-align:right}
.meta{display:grid;grid-template-columns:1fr 1fr;gap:6pt 24pt;margin:12pt 0 10pt}
.meta .l{font-size:6.8pt;color:#6e6e6e;text-transform:uppercase;letter-spacing:.03em;font-weight:700}
.meta .v{font-size:9.2pt;margin-top:1pt}
.sec{font-size:7pt;color:#6e6e6e;text-transform:uppercase;letter-spacing:.03em;font-weight:700;margin:12pt 0 4pt}
table{border-collapse:collapse;width:100%;table-layout:fixed}
thead{display:table-header-group}
tr{break-inside:avoid}
th{font-size:6.8pt;color:#6e6e6e;text-transform:uppercase;text-align:left;padding:0 3pt 4pt;border-bottom:1.5px solid #111;vertical-align:bottom}
td{padding:4pt 3pt;border-bottom:.75pt solid #d9d9d9;vertical-align:top;overflow-wrap:anywhere}
td .s{display:block;font-size:7.2pt;color:#6e6e6e}
.note{font-size:7.4pt;color:#444;margin-top:1pt}
.sup td{background:#f6f6f6}
.sign{display:flex;gap:40pt;margin-top:26pt;break-inside:avoid}
.sign div{flex:1;border-top:.75pt solid #111;padding-top:3pt;font-size:7.4pt;color:#6e6e6e}
.foot{margin-top:14pt;font-size:7.4pt;color:#6e6e6e;display:flex;justify-content:space-between;break-inside:avoid}
`;

const dates = (a: string, b: string) => (a === b ? dmy(a) : `${dmy(a)} – ${dmy(b)}`);

/** Printable staff deployment sheet for one project: who reports where, when, in which shift, with contact numbers and instructions. */
export function renderDeploymentSheetHtml(d: DeploymentSheet): string {
  const supervisors = d.rows.filter((r) => r.category === "supervisor" || /supervis/i.test(r.role));
  const staff = d.rows.filter((r) => !supervisors.includes(r));
  const row = (r: SheetRow, i: number, cls = "") =>
    `<tr class="${cls}"><td>${i + 1}</td><td><b>${esc(r.name)}</b><span class="s">${esc(r.code)}</span></td><td>${esc(r.mobile)}</td>` +
    `<td>${esc(r.role)}<span class="s">${esc(CATEGORY_LABELS[r.category])}</span></td><td>${esc(dates(r.start_date, r.end_date))}</td>` +
    `<td>${esc(timeLabel(r.reporting_time) || "—")}</td><td>${esc(shiftLabel(r.shift_start, r.shift_end))}</td>` +
    `<td>${esc(r.reporting_location || d.project.venue || "—")}${r.instructions ? `<div class="note">${escMultiline(r.instructions)}</div>` : ""}</td></tr>`;
  const table = (rows: SheetRow[], cls = "") =>
    `<table><colgroup><col style="width:4%"><col style="width:17%"><col style="width:12%"><col style="width:13%"><col style="width:15%"><col style="width:9%"><col style="width:12%"><col style="width:18%"></colgroup>
<thead><tr><th>#</th><th>Name</th><th>Mobile</th><th>Role</th><th>Date</th><th>Reports</th><th>Shift</th><th>Location / instructions</th></tr></thead><tbody>${rows.map((r, i) => row(r, i, cls)).join("")}</tbody></table>`;
  const period = d.project.start_date ? dates(d.project.start_date, d.project.end_date ?? d.project.start_date) : "—";

  const body = `<div class="sheet">
<div class="hdr"><img src="${logoDataUri()}" alt="${esc(d.company.name)}"><div class="title">DEPLOYMENT SHEET</div><div class="sub">${esc(d.project.code)}<br>Generated ${esc(dmy(d.generatedOn))}</div></div>
<div class="meta">
  <div><div class="l">Project</div><div class="v"><b>${esc(d.project.name)}</b></div></div>
  <div><div class="l">Client</div><div class="v">${esc(d.project.client || "—")}</div></div>
  <div><div class="l">Event date</div><div class="v">${esc(period)}</div></div>
  <div><div class="l">Venue</div><div class="v">${esc(d.project.venue || "—")}</div></div>
  <div><div class="l">Project manager</div><div class="v">${esc(d.manager || "—")}</div></div>
  <div><div class="l">Total deployed</div><div class="v">${d.rows.length} (${supervisors.length} supervisor${supervisors.length === 1 ? "" : "s"}, ${staff.length} staff)</div></div>
</div>
${supervisors.length ? `<div class="sec">Supervisors</div>${table(supervisors, "sup")}` : ""}
<div class="sec">Staff</div>
${staff.length ? table(staff) : `<p style="color:#6e6e6e">No staff assigned yet.</p>`}
<div class="sign"><div>Prepared by (${esc(d.company.name)})</div><div>Supervisor on site</div></div>
<div class="foot"><span>${esc(d.company.name)}</span><span>${esc([d.company.email, d.company.phone].filter(Boolean).join("  |  "))}</span></div>
</div>`;
  return htmlDocument({ title: `Deployment sheet ${d.project.code}`, css: CSS, body });
}
