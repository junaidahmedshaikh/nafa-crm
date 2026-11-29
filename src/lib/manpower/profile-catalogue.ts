import { esc, escMultiline, htmlDocument, logoDataUri } from "@/lib/documents/templates/base";
import { ageFrom, categoryNames, formatHeight } from "./calc";
import { GALLERY, checkPhotoUri, PHOTO_FULL } from "./photo";
import type { CatalogueProfile } from "./repo";

/**
 * Client-facing talent profiles. PRIVACY: this template only ever reads the fields listed in CatalogueProfile; mobile number,
 * alternate mobile and email are not part of that type, are never selected for the PDF, and are never printed.
 */
export type CatalogueCompany = { name: string; website: string };

const CSS = `
@page{size:A4;margin:34pt 42pt 46pt 42pt}
.profile{font-size:9.2pt;line-height:1.5;color:#111;display:flex;flex-direction:column;min-height:742pt}
.profile+.profile{break-before:page}
.hdr{display:flex;justify-content:space-between;align-items:center;padding-bottom:10pt;border-bottom:1.2pt solid #111}
.hdr img{width:104pt;height:52pt;object-fit:contain;object-position:left center}
.hdr .t{font-size:12.5pt;letter-spacing:4.5pt;margin-right:-4.5pt;color:#111}
.top{display:flex;gap:24pt;margin-top:22pt;break-inside:avoid}
.photo{width:186pt;height:248pt;flex:none;border:.75pt solid #d9d9d9;background:#f2f2f2;overflow:hidden;display:flex;align-items:center;justify-content:center}
.photo img{width:100%;height:100%;object-fit:cover;object-position:top;display:block}
.photo .ph{display:flex;flex-direction:column;align-items:center;color:#a1a1aa}
.photo .ph b{font-size:30pt;font-weight:400;letter-spacing:2pt;color:#8a8a94;margin-top:6pt}
.info{flex:1;min-width:0}
.cat{font-size:7.4pt;letter-spacing:2.2pt;text-transform:uppercase;color:#6e6e6e}
.name{font-size:25pt;line-height:1.12;margin:3pt 0 14pt;font-weight:700;letter-spacing:-.01em;overflow-wrap:anywhere}
.facts{display:grid;grid-template-columns:1fr 1fr;gap:9pt 18pt}
.facts .full{grid-column:1/-1}
.lbl{font-size:6.8pt;letter-spacing:1.3pt;text-transform:uppercase;color:#6e6e6e;font-weight:700}
.val{font-size:10pt;margin-top:1.5pt;overflow-wrap:anywhere}
.chips{display:flex;flex-wrap:wrap;gap:4pt;margin-top:3pt}
.chip{border:.75pt solid #111;border-radius:10pt;padding:1.5pt 7pt;font-size:8pt}
.gal{display:flex;gap:10pt;margin-top:16pt;break-inside:avoid}
.gal div{width:118pt;height:157pt;border:.75pt solid #d9d9d9;background:#f2f2f2;overflow:hidden}
.gal img{width:100%;height:100%;object-fit:cover;object-position:top;display:block}
.sec{margin-top:17pt}
.sec h2{font-size:7.4pt;letter-spacing:1.8pt;text-transform:uppercase;font-weight:700;color:#111;padding-bottom:4pt;border-bottom:.75pt solid #d9d9d9;margin-bottom:6pt;break-after:avoid}
.sec p{font-size:9.4pt;line-height:1.6;color:#222;overflow-wrap:anywhere}
.foot{margin-top:auto;padding-top:22pt;break-inside:avoid}
.foot div{display:flex;justify-content:space-between;font-size:7.2pt;color:#6e6e6e;border-top:.75pt solid #d9d9d9;padding-top:5pt}
`;

const split = (s: string) => s.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean).slice(0, 24);
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("");

function profileHtml(p: CatalogueProfile, today: string, company: CatalogueCompany, site: string): string {
  const photo = p.photo_data_uri && !checkPhotoUri(p.photo_data_uri, PHOTO_FULL.maxBytes * 2) ? `<img src="${p.photo_data_uri}" alt="${esc(p.full_name)}">`
    : `<div class="ph"><svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/></svg><b>${esc(initials(p.full_name))}</b></div>`;
  const age = ageFrom(p.date_of_birth, today);
  const exp = Number(p.experience_years);
  const fact = (label: string, value: string, cls = "") => (value ? `<div class="${cls}"><div class="lbl">${label}</div><div class="val">${esc(value)}</div></div>` : "");
  const skills = split(p.skills ?? "");
  const extra = (p.gallery ?? []).filter((u) => !checkPhotoUri(u, GALLERY.maxBytes * 2)).slice(0, GALLERY.inPdf);
  const gallery = extra.length ? `<div class="gal">${extra.map((u) => `<div><img src="${u}" alt=""></div>`).join("")}</div>` : "";
  const section = (label: string, text: string | undefined) => (text && text.trim() ? `<section class="sec"><h2>${label}</h2><p>${escMultiline(text.trim())}</p></section>` : "");
  return `<article class="profile">
<div class="hdr"><img src="${logoDataUri()}" alt="NAFA Events &amp; Activations"><div class="t">TALENT PROFILE</div></div>
<div class="top">
  <div class="photo">${photo}</div>
  <div class="info">
    <div class="cat">${esc(categoryNames(p))}</div>
    <div class="name">${esc(p.full_name)}</div>
    <div class="facts">
      ${fact("Age", age ? `${age} years` : "")}${fact("Location", p.city)}${fact("Height", formatHeight(p.height_cm))}${fact("Experience", exp > 0 ? `${exp} ${exp === 1 ? "year" : "years"}` : "")}
      ${fact("Languages known", p.languages.join(", "), "full")}${fact("Education", p.education ?? "", "full")}
      ${skills.length ? `<div class="full"><div class="lbl">Skills &amp; specializations</div><div class="chips">${skills.map((s) => `<span class="chip">${esc(s)}</span>`).join("")}</div></div>` : ""}
    </div>
  </div>
</div>
${gallery}
${section("Professional description", p.description)}${section("Work experience", p.work_experience)}${section("Additional information", p.additional_info)}
<div class="foot"><div><span>${esc(company.name)}</span><span>${esc(site)}</span></div></div>
</article>`;
}

/** One A4 page (or more, for long text) per profile, in the order given. Empty fields are left out rather than shown blank. */
export function renderProfileCatalogueHtml(profiles: CatalogueProfile[], company: CatalogueCompany, today: string): string {
  const site = company.website.replace(/^https?:\/\//, "").replace(/\/$/, "");
  const body = profiles.map((p) => profileHtml(p, today, company, site)).join("");
  return htmlDocument({ title: "NAFA Manpower Profiles", css: CSS, body });
}
