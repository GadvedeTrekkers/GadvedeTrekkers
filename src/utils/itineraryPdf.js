/**
 * itineraryPdf.js — "Download PDF" on trek / tour / camping pages (Pratik t144u: it must export a real PDF,
 * not open the browser print window).
 *
 * The caller passes a plain document model (see `ItineraryDoc` below); this file lays it out on A4 with jsPDF and
 * saves it as <event-slug>-itinerary.pdf. jsPDF is loaded on demand so it is not part of the first page load.
 * Company name, phone and e-mail in the header/footer come from the admin-managed profile (CONTACT) — nothing is
 * hard-coded here.
 *
 * ItineraryDoc = {
 *   title, subtitle?, kicker?,
 *   stats?:    [{ label, value }],
 *   sections?: [{ heading, paragraphs?: [str], bullets?: [str], columns?: [{ heading, bullets: [str] }],
 *                 days?: [{ title, rows: [{ time?, text }] }], pairs?: [{ label, value }] }],
 *   footerNote?
 * }
 *
 * The built-in PDF fonts only cover Latin text, so emoji and other symbols are dropped and ₹ is written "Rs.".
 */
import { CONTACT } from "../config/contact.js";
import { formatWhatsappDisplay } from "../config/whatsappSetting.js";

const BRAND = { dark: [6, 78, 59], mid: [4, 120, 87], accent: [74, 222, 128], tint: [236, 253, 245], line: [209, 250, 229], ink: [31, 41, 55], muted: [107, 114, 128] };

/** URL-safe file name stem: "Kalsubai Trek" → "kalsubai-trek". */
export function slugifyName(value = "") {
  return String(value).toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "trip";
}
export const itineraryFileName = (slugOrName) => `${slugifyName(slugOrName)}-itinerary.pdf`;

/** Plain, PDF-font-safe text: strips HTML/markdown, maps ₹ and arrows, drops emoji and other unsupported symbols. */
export function pdfText(value) {
  return String(value ?? "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"')
    .replace(/\*\*|__|`/g, "")
    .replace(/₹\s*/g, "Rs. ")
    .replace(/[→➜➔]/g, "->").replace(/[←]/g, "<-")
    .replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2022\u25CF\u25AA]/g, "-")
    // keep Latin-1 + General Punctuation dashes/ellipsis; drop everything else (emoji, variation selectors, CJK, Devanagari …)
    .replace(/[^\n\t\u0020-\u007E\u00A0-\u00FF\u2013\u2014\u2026]/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .trim();
}

const asList = (v) => (Array.isArray(v) ? v : []).map(pdfText).filter(Boolean);

function layout(doc, model) {
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 16;                       // side margin
  const FOOT = 16;                    // reserved at the bottom
  const CW = W - M * 2;
  const company = pdfText(CONTACT.companyName) || "";
  const phone = pdfText(CONTACT.whatsapp ? formatWhatsappDisplay(CONTACT.whatsapp) : "");
  const mail = pdfText(CONTACT.email || "");
  let y = 0;

  const color = (c, kind = "text") => (kind === "fill" ? doc.setFillColor(...c) : kind === "draw" ? doc.setDrawColor(...c) : doc.setTextColor(...c));
  const lines = (text, width, size, style = "normal") => { doc.setFont("helvetica", style); doc.setFontSize(size); return doc.splitTextToSize(text, width); };

  const drawBand = () => {
    color(BRAND.dark, "fill"); doc.rect(0, 0, W, 44, "F");
    color(BRAND.accent, "fill"); doc.rect(0, 44, W, 1.6, "F");
    // simple ridge line motif
    color(BRAND.mid, "fill");
    doc.triangle(W - 70, 44, W - 46, 20, W - 22, 44, "F");
    doc.triangle(W - 44, 44, W - 24, 28, W - 4, 44, "F");
    let ty = 15;
    if (company) { color([167, 243, 208]); doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.text(company.toUpperCase(), M, ty, { charSpace: 0.8 }); ty += 3; }
    const kicker = pdfText(model.kicker);
    if (kicker) { color([209, 250, 229]); doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.text(kicker, M, ty + 4); ty += 4; }
    color([255, 255, 255]);
    const tl = lines(pdfText(model.title) || "Itinerary", CW - 40, 22, "bold").slice(0, 2);
    doc.setFont("helvetica", "bold"); doc.setFontSize(22);
    tl.forEach((l, i) => doc.text(l, M, ty + 9 + i * 9));
    const sub = pdfText(model.subtitle);
    if (sub) { color([209, 250, 229]); doc.setFont("helvetica", "normal"); doc.setFontSize(10); doc.text(lines(sub, CW - 40, 10)[0], M, ty + 9 + tl.length * 9 + 1); }
    y = 56;
  };

  const newPage = () => { doc.addPage(); y = 20; };
  const need = (h) => { if (y + h > H - FOOT) newPage(); };

  const heading = (text) => {
    need(18);
    color(BRAND.dark); doc.setFont("helvetica", "bold"); doc.setFontSize(12);
    doc.text(pdfText(text).toUpperCase(), M, y, { charSpace: 0.5 });
    color(BRAND.line, "draw"); doc.setLineWidth(0.6); doc.line(M, y + 2.2, W - M, y + 2.2);
    color(BRAND.accent, "draw"); doc.setLineWidth(0.9); doc.line(M, y + 2.2, M + 18, y + 2.2);
    y += 9;
  };

  const para = (text, { size = 10, x = M, width = CW, style = "normal", c = BRAND.ink, gap = 2.2 } = {}) => {
    color(c);
    for (const block of pdfText(text).split("\n")) {
      for (const l of lines(block, width, size, style)) { need(size * 0.5 + 1.6); doc.text(l, x, y); y += size * 0.45 + 1.4; }
      y += gap * 0.4;
    }
  };

  const bullets = (items, { x = M, width = CW, size = 10 } = {}) => {
    for (const item of items) {
      const ls = lines(item, width - 6, size);
      need(ls.length * (size * 0.45 + 1.4) + 1);
      color(BRAND.mid, "fill"); doc.circle(x + 1.4, y - 1.3, 0.75, "F");
      color(BRAND.ink);
      ls.forEach((l) => { doc.text(l, x + 5, y); y += size * 0.45 + 1.4; });
      y += 0.8;
    }
  };

  const columns = (cols) => {
    const gap = 8; const cw = (CW - gap * (cols.length - 1)) / cols.length;
    const start = y; let maxY = y;
    // keep both columns on one page when they fit; otherwise flow one after the other
    const heights = cols.map((c) => asList(c.bullets).reduce((h, b) => h + lines(b, cw - 6, 10).length * 5.9 + 0.8, 8));
    if (Math.max(...heights) > H - FOOT - 20) { cols.forEach((c) => { subHeading(c.heading); bullets(asList(c.bullets)); }); return; }
    need(Math.max(...heights));
    const top = y;
    cols.forEach((c, i) => {
      y = top; const x = M + i * (cw + gap);
      color(BRAND.mid); doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.text(pdfText(c.heading), x, y); y += 6;
      bullets(asList(c.bullets), { x, width: cw });
      maxY = Math.max(maxY, y);
    });
    y = Math.max(maxY, start) + 2;
  };

  const subHeading = (text) => { need(12); color(BRAND.mid); doc.setFont("helvetica", "bold"); doc.setFontSize(10.5); doc.text(pdfText(text), M, y); y += 6; };

  const days = (list) => {
    for (const d of list) {
      const rows = (d.rows || []).map((r) => ({ time: pdfText(r.time), text: pdfText(r.text || r.desc) })).filter((r) => r.text || r.time);
      need(22);
      color(BRAND.tint, "fill"); doc.roundedRect(M, y - 5, CW, 8.5, 1.6, 1.6, "F");
      color(BRAND.mid, "fill"); doc.rect(M, y - 5, 1.6, 8.5, "F");
      color(BRAND.dark); doc.setFont("helvetica", "bold"); doc.setFontSize(10.5); doc.text(lines(pdfText(d.title), CW - 8, 10.5, "bold")[0] || "", M + 5, y + 0.6);
      y += 8;
      for (const r of rows) {
        const tw = 28; const ls = lines(r.text, CW - tw - 4, 9.5);
        need(ls.length * 5 + 3);
        if (r.time) { color(BRAND.mid); doc.setFont("helvetica", "bold"); doc.setFontSize(9.5); doc.text(r.time, M + 2, y); }
        color(BRAND.ink); doc.setFont("helvetica", "normal"); doc.setFontSize(9.5);
        ls.forEach((l, i) => doc.text(l, M + tw + 2, y + i * 4.7));
        y += ls.length * 4.7 + 1.6;
        color(BRAND.line, "draw"); doc.setLineWidth(0.2); doc.line(M + 2, y - 3, W - M, y - 3);
      }
      y += 4;
    }
  };

  const stats = (items) => {
    const list = items.map((s) => ({ label: pdfText(s.label), value: pdfText(s.value) })).filter((s) => s.value);
    if (!list.length) return;
    const per = Math.min(list.length, 3); const gap = 3; const cw = (CW - gap * (per - 1)) / per;
    list.forEach((s, i) => {
      if (i % per === 0 && i > 0) y += 14;
      const x = M + (i % per) * (cw + gap);
      color(BRAND.tint, "fill"); color(BRAND.line, "draw"); doc.setLineWidth(0.3);
      doc.roundedRect(x, y - 5, cw, 12, 1.8, 1.8, "FD");
      color(BRAND.muted); doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.text(s.label.toUpperCase(), x + 3, y - 0.8, { charSpace: 0.3 });
      color(BRAND.dark); doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.text(lines(s.value, cw - 6, 10, "bold")[0], x + 3, y + 4.2);
    });
    y += 18;
  };

  drawBand();
  stats(model.stats || []);
  for (const s of model.sections || []) {
    const has = (s.paragraphs || []).length || (s.bullets || []).length || (s.columns || []).length || (s.days || []).length || (s.pairs || []).length;
    if (!has) continue;
    heading(s.heading);
    (s.paragraphs || []).forEach((p) => para(p));
    if ((s.pairs || []).length) s.pairs.forEach((p) => { need(8); color(BRAND.muted); doc.setFont("helvetica", "bold"); doc.setFontSize(9.5); doc.text(pdfText(p.label), M, y); color(BRAND.ink); doc.setFont("helvetica", "normal"); lines(pdfText(p.value), CW - 50, 9.5).forEach((l, i) => doc.text(l, M + 50, y + i * 4.7)); y += Math.max(1, lines(pdfText(p.value), CW - 50, 9.5).length) * 4.7 + 1.6; });
    if ((s.bullets || []).length) bullets(asList(s.bullets));
    if ((s.columns || []).length) columns(s.columns);
    if ((s.days || []).length) days(s.days);
    y += 4;
  }
  if (model.footerNote) { need(14); para(model.footerNote, { size: 8.5, c: BRAND.muted, style: "italic" }); }

  // footer on every page
  const total = doc.getNumberOfPages();
  const stamp = new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
  for (let p = 1; p <= total; p += 1) {
    doc.setPage(p);
    color(BRAND.line, "draw"); doc.setLineWidth(0.4); doc.line(M, H - 12, W - M, H - 12);
    color(BRAND.muted); doc.setFont("helvetica", "normal"); doc.setFontSize(8);
    doc.text([company, phone && `WhatsApp ${phone}`, mail].filter(Boolean).join("  |  "), M, H - 7);
    doc.text(`Page ${p} of ${total}  |  ${stamp}`, W - M, H - 7, { align: "right" });
  }
}

/** Builds the PDF and returns the jsPDF instance (used by tests and the download helper). */
export async function buildItineraryPdf(model) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
  doc.setProperties({ title: pdfText(model.title), subject: "Itinerary", author: pdfText(CONTACT.companyName) || "Itinerary" });
  layout(doc, model);
  return doc;
}

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.rel = "noopener";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Downloads the itinerary as a PDF file. If the event has its own uploaded PDF (admin "Itinerary PDF URL") that file
 * is fetched and saved under the same file name; if it cannot be fetched the branded PDF is generated instead.
 * Never opens the print window.
 */
export async function downloadItineraryPdf(model, { filename, sourceUrl = "" } = {}) {
  const name = filename || itineraryFileName(model?.title);
  if (sourceUrl) {
    try {
      const res = await fetch(sourceUrl);
      if (res.ok) {
        const blob = await res.blob();
        const head = new TextDecoder().decode(await blob.slice(0, 5).arrayBuffer());
        if (head.startsWith("%PDF")) { saveBlob(new Blob([blob], { type: "application/pdf" }), name); return { source: "uploaded", filename: name }; }
      }
    } catch { /* cross-origin or offline: fall through to the generated PDF */ }
  }
  const doc = await buildItineraryPdf(model);
  saveBlob(doc.output("blob"), name);
  return { source: "generated", filename: name, pages: doc.getNumberOfPages() };
}
