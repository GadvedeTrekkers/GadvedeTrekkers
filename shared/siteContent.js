/**
 * Site Content (Admin → Settings → Site Content) — Pratik t129u: "Nothing in site code; everything managed from admin."
 * One schema shared by the admin editor (renders the forms from it), the backend (authoritative validation) and the
 * public site (reads only PUBLISHED values). Pure functions only: no DB, no secrets, no browser/Node APIs.
 *
 * Storage: public.site_content (migration 023): one row per key with a `draft` JSON and a `published` JSON.
 * Nothing has a built-in value: an empty / unpublished section is simply not shown on the site.
 * Exception (UI audit t151u): a field may declare `fallback`, the wording the site already showed before that text
 * became editable (menu labels, home section headings). contentWithFallbacks() uses it only while the field is empty.
 * (Contact number, email, address and social links live in Profile Setup, not here.)
 */

/** Field types: text (one line), textarea (multi-line), url (https:// or a site path like /treks), icon (emoji / short text). */
const T = (name, label, extra = {}) => ({ name, label, type: "text", max: 160, ...extra });
const TA = (name, label, extra = {}) => ({ name, label, type: "textarea", max: 4000, ...extra });
const U = (name, label, extra = {}) => ({ name, label, type: "url", max: 500, ...extra });
const I = (name, label = "Icon (emoji)") => ({ name, label, type: "icon", max: 8 });
const B = (name, label, extra = {}) => ({ name, label, type: "toggle", ...extra });

const PAGE_FIELDS = [T("title", "Page title", { required: true, max: 120 }), T("metaDescription", "Search description (max 160)", { max: 160 }), TA("intro", "Intro paragraph", { max: 2000 })];
const PAGE_LIST = { name: "sections", label: "Sections", itemLabel: "Section", max: 30, fields: [T("heading", "Heading", { required: true }), TA("body", "Text", { required: true, max: 6000 })] };

export const SITE_CONTENT_SECTIONS = [
  /* ── Home page ── */
  { key: "home.hero", group: "Home page", label: "Hero slides", help: "The photo banner at the top of the home page (this is the only home-hero design). Add slides with a photo, headline and buttons. Switch a slide Inactive to hide it — nothing is deleted. With no Active slides the site shows the company name, the default photo and the plain-heading buttons.",
    fields: [
      U("image", "Default photo (used when a slide has no photo of its own, and when no Active slides are published)"),
      T("objectPosition", "Default photo focal point (e.g. 50% 40%)", { max: 40 }),
      T("alt", "Default photo description (alt text)", { max: 160 }),
      TA("subtitle", "Plain heading: sub-heading (shown when there are no Active slides)", { max: 300 }),
      T("ctaLabel", "Plain heading: button text (empty = Treks →)", { max: 40 }), U("ctaLink", "Plain heading: button link (empty = /treks)"),
      T("cta2Label", "Plain heading: second button text (empty = Contact)", { max: 40 }), U("cta2Link", "Plain heading: second button link (empty = /contact)"),
    ], list: { name: "slides", label: "Slides", itemLabel: "Slide", max: 5, fields: [
      B("active", "Active (shown on the site)"),
      U("image", "Desktop photo URL (uploaded to site-images; never paste a data: image)"),
      U("imageMobile", "Optional mobile photo URL (a tighter crop for phones)"),
      T("objectPosition", "Focal point (e.g. 50% 40%)", { max: 40 }),
      T("alt", "Photo description (alt text)", { max: 160 }),
      T("kicker", "Small label above the heading (eyebrow)", { max: 60 }),
      T("headline", "Heading", { required: true, max: 80 }), T("accent", "Highlighted part of the heading", { max: 60 }),
      TA("subtitle", "Tagline / sub-heading", { max: 300 }),
      T("ctaLabel", "Button text", { max: 40 }), U("ctaLink", "Button link"),
      T("cta2Label", "Second button text", { max: 40 }), U("cta2Link", "Second button link")] } },
  { key: "home.heroTrust", group: "Home page", label: "Hero trust strip", help: "Small badges under the hero buttons, e.g. 'MTDC registered' or '25K+ on Instagram'. Shown only if you add them — use only what you can prove. The WhatsApp number badge comes from Profile Setup. You can also edit these in Hero slides. Switch a badge Inactive to hide it — nothing is deleted.",
    fields: [], list: { name: "items", label: "Badges", itemLabel: "Badge", max: 5, fields: [B("active", "Active (shown on the site)"), I("icon"), T("text", "Text", { required: true, max: 50 }), U("link", "Link (optional)")] } },
  { key: "home.stats", group: "Home page", label: "Headline numbers", help: "Shown only if you add them. Use only numbers you can prove.",
    fields: [], list: { name: "items", label: "Numbers", itemLabel: "Number", max: 6, fields: [T("value", "Number (e.g. 500+)", { required: true, max: 20 }), T("label", "Label (e.g. Treks completed)", { required: true, max: 40 })] } },
  { key: "home.testimonials", group: "Home page", label: "Testimonials", help: "Real customer words only, with their permission.",
    fields: [T("eyebrow", "Small label", { max: 40 }), T("title", "Section heading", { max: 80 }), T("subtitle", "Section sub-heading", { max: 200 })],
    list: { name: "items", label: "Testimonials", itemLabel: "Testimonial", max: 12, fields: [T("name", "Customer name (e.g. Priya M.)", { required: true, max: 60 }), T("trip", "Trip", { max: 80 }), TA("text", "What they said", { required: true, max: 600 })] } },
  { key: "home.services", group: "Home page", label: "Services", help: "The 'What we offer' cards.",
    fields: [T("eyebrow", "Small label", { max: 40 }), T("title", "Section heading", { max: 80 }), T("subtitle", "Section sub-heading", { max: 200 })],
    list: { name: "items", label: "Services", itemLabel: "Service", max: 12, fields: [I("icon"), T("title", "Title", { required: true, max: 60 }), TA("text", "Description", { max: 300 }), U("link", "Link (e.g. /treks)")] } },
  { key: "home.cta", group: "Home page", label: "Bottom call-to-action", help: "The banner near the bottom of the home page.",
    fields: [T("title", "Heading", { required: true, max: 80 }), TA("subtitle", "Text", { max: 300 }), T("buttonLabel", "Button text", { max: 40 }), U("buttonLink", "Button link"), T("whatsappLabel", "WhatsApp button text (empty = no WhatsApp button)", { max: 40 })] },
  { key: "home.localSeo", group: "Home page", label: "Pickup cities and search tags", help: "The small strip at the very bottom of the home page.",
    fields: [TA("text", "Text (e.g. Treks available from Pune, Mumbai …)", { max: 400 })], list: { name: "chips", label: "Tags", itemLabel: "Tag", max: 12, fields: [T("label", "Tag", { required: true, max: 40 })] } },

  /* ── Whole site ── */
  { key: "site.announcement", group: "Whole site", label: "Announcement bar", help: "A one-line notice at the top of every public page.",
    fields: [T("text", "Text", { required: true, max: 160 }), T("linkLabel", "Link text", { max: 40 }), U("link", "Link")] },
  /* UI audit t151u: menu labels are editable here. `fallback` is the wording the menu already shows (shorter
     "College Visits" per the audit); it is used until the admin types and publishes their own label. */
  { key: "site.navigation", group: "Whole site", label: "Menu labels", help: "Text of the links in the top menu. Leave a box empty to keep the default shown in grey.",
    fields: [
      T("collegeVisits", "College / industrial visits link", { max: 40, fallback: "College Visits" }),
      T("utilityText", "Top bar text before the phone number", { max: 80, fallback: "For More Details & Registration – Call:" }),
      T("bookNowLabel", "'Book now' button text", { max: 30, fallback: "Book now" }),
      U("bookNowLink", "'Book now' button link (empty = WhatsApp chat)"),
    ] },
  /* UI audit t151u: one eyebrow + heading + sub-heading pattern for every home section; wording editable here. */
  { key: "home.sections", group: "Home page", label: "Home section headings", help: "The small label, heading and line under it for each section of the home page. Leave a box empty to keep the default shown in grey.",
    fields: [
      T("treksEyebrow", "Treks & camping — small label", { max: 40, fallback: "Featured Experiences" }),
      T("treksTitle", "Treks & camping — heading", { max: 80, fallback: "Treks & Camping" }),
      T("toursEyebrow", "Tours by region — small label", { max: 40, fallback: "PAN-India Travel" }),
      T("toursTitle", "Tours by region — heading", { max: 80, fallback: "Explore Tours by Region" }),
      TA("toursSubtitle", "Tours by region — line under the heading", { max: 200, fallback: "From Himalayan peaks to coastal shores — choose your next adventure." }),
      T("campsitesTitle", "Campsites — heading", { max: 80, fallback: "Explore Campsites" }),
      TA("campsitesSubtitle", "Campsites — line under the heading", { max: 200, fallback: "Discover beach, lake, mountain, and forest camping getaways." }),
      T("heritageTitle", "Heritage walks — heading", { max: 80, fallback: "Explore Pune Heritage Walks" }),
      TA("heritageSubtitle", "Heritage walks — line under the heading", { max: 200, fallback: "Discover history, culture, and hidden gems of Pune." }),
      T("rentalsTitle", "Rentals — heading", { max: 80, fallback: "Adventure Rentals & Essentials" }),
      TA("rentalsSubtitle", "Rentals — line under the heading", { max: 200, fallback: "Browse listed tent rentals ready for your next trek, campsite, or outdoor event." }),
      T("collegeEyebrow", "College industrial visits — small label", { max: 40, fallback: "School & College Packages" }),
      T("collegeTitle", "College industrial visits — heading", { max: 80, fallback: "College Industrial Visits" }),
      TA("collegeSubtitle", "College industrial visits — line under the heading", { max: 200, fallback: "Safe, affordable student group trips with a full day-by-day itinerary." }),
    ] },
  { key: "site.trustBadges", group: "Whole site", label: "Trust badges / claims", help: "Short claims shown on trip pages (e.g. 'Best price guaranteed'). Shown only if you add them — use only what you can stand behind.",
    fields: [], list: { name: "items", label: "Badges", itemLabel: "Badge", max: 8, fields: [I("icon"), T("text", "Text", { required: true, max: 60 })] } },
  { key: "site.whyChoose", group: "Whole site", label: "Why choose us", help: "Points shown on trek pages (e.g. trek leader ratio, years running). Only add what is true.",
    fields: [T("title", "Heading", { max: 80 })], list: { name: "items", label: "Points", itemLabel: "Point", max: 12, fields: [TA("text", "Point", { required: true, max: 240 })] } },
  { key: "site.footer", group: "Whole site", label: "Footer text", help: "The short paragraph under the logo in the footer.",
    fields: [TA("about", "About text", { required: true, max: 400 })] },
  { key: "site.seo", group: "Whole site", label: "Search titles & descriptions", help: "What Google shows for the main pages. Title up to 65 characters, description up to 160. Empty = a plain title with the company name.",
    fields: [
      T("homeTitle", "Home — title", { max: 65 }), T("homeDescription", "Home — description", { max: 160 }),
      T("treksTitle", "Treks page — title", { max: 65 }), T("treksDescription", "Treks page — description", { max: 160 }),
      T("tripsTitle", "Trips page — title", { max: 65 }), T("tripsDescription", "Trips page — description", { max: 160 }),
      T("toursTitle", "Tours page — title", { max: 65 }), T("toursDescription", "Tours page — description", { max: 160 }),
      T("campingTitle", "Camping page — title", { max: 65 }), T("campingDescription", "Camping page — description", { max: 160 }),
    ] },
  { key: "treks.intro", group: "Whole site", label: "Treks page intro", help: "The text block on the /treks page.",
    fields: [T("title", "Heading", { required: true, max: 120 }), TA("intro", "Intro", { max: 2000 })], list: PAGE_LIST },

  /* ── Pages (each has its own URL; hidden until published) ── */
  { key: "pages.about", group: "Pages", label: "About us (/about)", path: "/about", fields: PAGE_FIELDS, list: PAGE_LIST },
  { key: "pages.faq", group: "Pages", label: "FAQ (/faq)", path: "/faq", fields: PAGE_FIELDS,
    list: { name: "items", label: "Questions", itemLabel: "Question", max: 60, fields: [T("question", "Question", { required: true, max: 200 }), TA("answer", "Answer", { required: true, max: 3000 })] } },
  { key: "pages.terms", group: "Pages", label: "Terms & conditions (/terms)", path: "/terms", fields: PAGE_FIELDS, list: PAGE_LIST },
  { key: "pages.privacy", group: "Pages", label: "Privacy policy (/privacy-policy)", path: "/privacy-policy", fields: PAGE_FIELDS, list: PAGE_LIST },
  { key: "pages.cancellation", group: "Pages", label: "Cancellation policy (/cancellation-policy)", path: "/cancellation-policy", fields: PAGE_FIELDS, list: PAGE_LIST },
];

export const SITE_CONTENT_KEYS = SITE_CONTENT_SECTIONS.map((s) => s.key);
export const sectionFor = (key) => SITE_CONTENT_SECTIONS.find((s) => s.key === key) || null;
/** Pages that have their own public URL, by path. */
export const CONTENT_PAGE_BY_PATH = Object.fromEntries(SITE_CONTENT_SECTIONS.filter((s) => s.path).map((s) => [s.path, s.key]));

/** Roles that may edit and publish site content. */
const roleKey = (r) => String(r ?? "").toLowerCase().replace(/[\s_-]/g, "");
export const canEditSiteContent = (admin) => ["superadmin", "admin"].includes(roleKey(admin?.role));

// eslint-disable-next-line no-control-regex
const oneLine = (v, max) => String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
// eslint-disable-next-line no-control-regex
const multiLine = (v, max) => String(v ?? "").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, max);

/** https URL or a root-relative site path; anything else (javascript:, data:, http:) is rejected. */
export function safeLink(value) {
  const v = oneLine(value, 500);
  if (!v) return { ok: true, value: "" };
  if (/^\/(?!\/)[A-Za-z0-9\-._~/?#=&%+]*$/.test(v)) return { ok: true, value: v };
  try {
    const u = new URL(v);
    if (u.protocol !== "https:" || u.username || u.password || !u.hostname.includes(".")) return { ok: false };
    return { ok: true, value: u.toString() };
  } catch { return { ok: false }; }
}

/** CSS object-position / background-position, e.g. "50% 40%" or "center top". Empty = "center". */
export function cleanObjectPosition(value) {
  const v = oneLine(value, 40);
  if (!v) return "center";
  if (/^(center|left|right|top|bottom)(\s+(center|left|right|top|bottom))?$/.test(v)) return v;
  const m = /^(\d{1,3}(?:\.\d+)?)%\s+(\d{1,3}(?:\.\d+)?)%$/.exec(v);
  if (m) {
    const x = Number(m[1]); const y = Number(m[2]);
    if (x >= 0 && x <= 100 && y >= 0 && y <= 100) return `${trimPct(x)}% ${trimPct(y)}%`;
  }
  return "";
}
const trimPct = (n) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10));

export function cleanToggle(raw) {
  if (raw === false || raw === "false" || raw === "0" || raw === 0) return "false";
  return "true";
}

function cleanField(field, raw, errors, path) {
  if (field.type === "toggle") return cleanToggle(raw);
  if (field.name === "objectPosition") {
    const v = cleanObjectPosition(raw);
    if (String(raw ?? "").trim() && !v) { errors[path] = "Use a focal point like 50% 40%, or a word such as center"; return "center"; }
    return v === "center" && !String(raw ?? "").trim() ? "" : v;
  }
  if (field.type === "url") {
    const r = safeLink(raw);
    if (!r.ok) { errors[path] = "Use an https:// link or a site path that starts with / (photo uploads store a URL, never a data: image)"; return ""; }
    return r.value;
  }
  const max = field.max ?? 160;
  const v = field.type === "textarea" ? multiLine(raw, max) : oneLine(raw, max);
  if (String(raw ?? "").trim().length > max) errors[path] = `Keep this under ${max} characters`;
  return v;
}

/** Default for a newly added list item (toggles start Active). */
export function emptyListItem(fields) {
  return Object.fromEntries((fields || []).map((f) => [f.name, f.type === "toggle" ? "true" : ""]));
}

/** An item is unused (and not saved) when every non-toggle field is empty. Inactive items with text or a photo are kept. */
export function isBlankListItem(item, fields) {
  const obj = item && typeof item === "object" ? item : {};
  return (fields || []).every((f) => f.type === "toggle" || !String(obj[f.name] ?? "").trim());
}

/** Active unless explicitly switched off. Older slides without `active` stay visible. */
export function isActiveItem(item) {
  const v = item?.active;
  return v !== false && v !== "false" && v !== "0" && v !== 0;
}

/** Slides that should appear on the public home hero (Inactive slides are kept in admin, not shown). */
export function activeHeroSlides(slides) {
  return (Array.isArray(slides) ? slides : []).filter(isActiveItem);
}

/** Trust chips that should appear under the hero buttons. */
export function activeTrustItems(items) {
  return (Array.isArray(items) ? items : []).filter(isActiveItem);
}

/** An empty value for a section (every field ""; the list empty). */
export function emptyContent(key) {
  const s = sectionFor(key);
  if (!s) return null;
  const out = {};
  for (const f of s.fields) out[f.name] = f.type === "toggle" ? "true" : "";
  if (s.list) out[s.list.name] = [];
  return out;
}

/**
 * Validate + normalise submitted content for `key`. Returns { errors, content }.
 * Unknown keys/fields are dropped. Fully empty list items are dropped. Required fields are only enforced when
 * the section has something in it (so an empty draft can always be saved).
 */
export function validateContent(key, input) {
  const s = sectionFor(key);
  if (!s) return { errors: { key: "Unknown section" }, content: null };
  const src = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const errors = {};
  const content = {};
  for (const f of s.fields) content[f.name] = cleanField(f, src[f.name], errors, f.name);
  if (s.list) {
    const rawItems = Array.isArray(src[s.list.name]) ? src[s.list.name] : [];
    if (rawItems.length > s.list.max) errors[s.list.name] = `At most ${s.list.max} ${s.list.label.toLowerCase()}`;
    const items = [];
    rawItems.slice(0, s.list.max).forEach((it, i) => {
      const item = {};
      const obj = it && typeof it === "object" ? it : {};
      for (const f of s.list.fields) item[f.name] = cleanField(f, obj[f.name], errors, `${s.list.name}.${i}.${f.name}`);
      if (!isBlankListItem(item, s.list.fields)) {
        for (const f of s.list.fields) if (f.required && !item[f.name]) errors[`${s.list.name}.${i}.${f.name}`] = `${f.label} is required`;
        items.push(item);
      }
    });
    content[s.list.name] = items;
  }
  const hasAnything = isFilled(key, content);
  if (hasAnything) for (const f of s.fields) if (f.required && !content[f.name]) errors[f.name] = `${f.label} is required`;
  return { errors, content };
}

/** True when the section has any text or list item (an empty section is never shown). */
export function isFilled(key, content) {
  const s = sectionFor(key);
  if (!s || !content || typeof content !== "object") return false;
  if (s.fields.some((f) => String(content[f.name] ?? "").trim())) return true;
  return Boolean(s.list && Array.isArray(content[s.list.name]) && content[s.list.name].length);
}

/**
 * Published content for `key` with each empty field replaced by that field's schema `fallback` (if it has one).
 * Returns null only when the section is unknown. Sections without fallbacks behave like getSiteContent (may be empty).
 */
export function contentWithFallbacks(key, published) {
  const s = sectionFor(key);
  if (!s) return null;
  const src = published && typeof published === "object" ? published : {};
  const out = {};
  for (const f of s.fields) {
    const v = typeof src[f.name] === "string" ? src[f.name].trim() : "";
    out[f.name] = v || (typeof f.fallback === "string" ? f.fallback : "");
  }
  if (s.list) out[s.list.name] = Array.isArray(src[s.list.name]) ? src[s.list.name] : [];
  return out;
}
