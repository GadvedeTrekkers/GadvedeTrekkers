/**
 * stayTypes.js — camping stay options (Pratik t144u / t145u).
 * A camping event can offer any number of stay types the admin types (Tent, Bamboo Pods, a custom
 * "Swiss Cottage" …). Each stay has its own name, pricing unit (per person / tent / room / unit),
 * price, capacity, description, amenities, photos and display order. Managed in Admin → Camping →
 * "Stay types". Nothing is built in: no stay types = the page and forms behave as before (one event price).
 *
 * Storage: a JSON array in the listing's own `stayTypes` field (same way trekDateBatches / departurePlans
 * are kept, inside products.extra_content.rawItem) — no new table is required for the stays themselves.
 * Shared by the admin editor, the public camping page, the registration options (backend + frontend) and tests.
 * Pure functions only.
 *
 * Stay type = { id, name, pricingUnit, price, originalPrice, capacity, description, amenities[], images[], active, sortOrder }
 *   pricingUnit = "person" | "tent" | "room" | "unit"  (missing / unknown → "person", so older rows keep working)
 *   price       = rupees for one of that unit (one person, one tent, one room or one unit)
 *   capacity    = how many guests the unit sleeps (information only; does not change the total)
 *   amenities   = short free-form chips the admin types (wifi, attached washroom …)
 *   active      = Active / Inactive toggle. There is deliberately no delete: switch a stay Inactive to hide it.
 *
 * Pricing: per-person stays are multiplied by the number of guests; per-tent / per-room / per-unit stays
 * are multiplied by the number of units, not by the number of guests (t145u).
 */
export const MAX_STAY_TYPES = 12;
export const MAX_STAY_IMAGES = 6;
export const MAX_STAY_AMENITIES = 16;
export const MAX_STAY_UNITS = 20;

export const PRICING_UNITS = [
  { value: "person", label: "Per person", noun: "person", nouns: "people", per: "/person" },
  { value: "tent",   label: "Per tent",   noun: "tent",   nouns: "tents",  per: "/tent" },
  { value: "room",   label: "Per room",   noun: "room",   nouns: "rooms",  per: "/room" },
  { value: "unit",   label: "Per unit",   noun: "unit",   nouns: "units",  per: "/unit" },
];
export const PRICING_UNIT_VALUES = PRICING_UNITS.map((u) => u.value);
export const DEFAULT_PRICING_UNIT = "person";

export function pricingUnitOf(value) {
  const v = String(value ?? "").toLowerCase().trim();
  return PRICING_UNIT_VALUES.includes(v) ? v : DEFAULT_PRICING_UNIT;
}
/** Accepts a unit string ("room") or a stay / option object with a pricingUnit field. */
function unitValue(value) {
  if (value && typeof value === "object") return value.pricingUnit ?? value.pricing_unit;
  return value;
}
export function pricingUnitMeta(value) {
  const v = pricingUnitOf(unitValue(value));
  return PRICING_UNITS.find((u) => u.value === v);
}
/** True when the stay is priced by tent / room / unit, not by guest. Accepts a stay object or a unit string. */
export const isPerUnitStay = (s) => pricingUnitOf(unitValue(s)) !== DEFAULT_PRICING_UNIT;
export const stayPerLabel = (s) => pricingUnitMeta(s).per;
export const stayUnitNoun = (s, count = 1) => {
  const m = pricingUnitMeta(s);
  return Number(count) === 1 ? m.noun : m.nouns;
};
export const stayPriceLabel = (price, s) => (
  price == null || price === "" ? "" : `₹${Number(price).toLocaleString("en-IN")}${stayPerLabel(s)}`
);

// eslint-disable-next-line no-control-regex
const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
// eslint-disable-next-line no-control-regex
const cleanLong = (v, max) => String(v ?? "").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").trim().slice(0, max);
const money = (v) => {
  const n = Number(String(v ?? "").replace(/[₹,\s]/g, ""));
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
};
const slug = (v) => String(v || "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
/** https image URL or a site path; data: URLs are refused (they bloat the listing row). */
const imageUrl = (v) => {
  const u = clean(v, 500);
  return /^https:\/\//i.test(u) || /^\/(?!\/)[\w\-./%~+]+$/.test(u) ? u : "";
};

/** Unique, trimmed amenity chips (from an array or a comma / newline list). */
export function parseAmenities(value) {
  const raw = Array.isArray(value) ? value : String(value ?? "").split(/\n|,/);
  const seen = new Set();
  const out = [];
  raw.forEach((item) => {
    const t = clean(item, 40);
    if (!t) return;
    const k = t.toLowerCase();
    if (seen.has(k) || out.length >= MAX_STAY_AMENITIES) return;
    seen.add(k);
    out.push(t);
  });
  return out;
}

/** Every stay type in a listing (active or not), cleaned and ordered. Accepts a JSON string or an array. */
export function parseStayTypes(value) {
  let raw = value;
  if (typeof raw === "string") { try { raw = JSON.parse(raw || "[]"); } catch { raw = []; } }
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  raw.slice(0, MAX_STAY_TYPES).forEach((r, i) => {
    if (!r || typeof r !== "object") return;
    const name = clean(r.name, 60);
    if (!name) return;
    let id = clean(r.id, 60) || slug(name) || `stay-${i + 1}`;
    while (seen.has(id)) id = `${id}-${i + 1}`;
    seen.add(id);
    const capacity = Number.parseInt(r.capacity, 10);
    const images = (Array.isArray(r.images) ? r.images : String(r.images || "").split("\n"))
      .map(imageUrl).filter(Boolean).slice(0, MAX_STAY_IMAGES);
    const order = Number(r.sortOrder);
    out.push({
      id,
      name,
      pricingUnit: pricingUnitOf(r.pricingUnit ?? r.pricing_unit),
      price: money(r.price),
      originalPrice: money(r.originalPrice),
      capacity: Number.isInteger(capacity) && capacity > 0 && capacity <= 100 ? capacity : null,
      description: cleanLong(r.description, 400),
      amenities: parseAmenities(r.amenities),
      images,
      active: r.active !== false && r.active !== "false" && r.active !== 0,
      sortOrder: Number.isFinite(order) ? order : (i + 1) * 10,
    });
  });
  return out.sort((a, b) => a.sortOrder - b.sortOrder);
}

/** What visitors can choose: active stays that have a price. */
export const activeStayTypes = (item = {}) => parseStayTypes(item.stayTypes).filter((s) => s.active && s.price);

/** The cheapest active stay (by its unit price), or null. */
export function stayStartingStay(item = {}) {
  const list = activeStayTypes(item);
  if (!list.length) return null;
  return list.reduce((best, s) => (s.price < best.price ? s : best));
}
/** Lowest unit price among the active stays, or null. */
export const stayStartingPrice = (item = {}) => stayStartingStay(item)?.price ?? null;

/** "Sleeps 4" style text for a stay, or "". */
export const stayCapacityLabel = (s) => (s?.capacity ? `Sleeps ${s.capacity}` : "");

/**
 * How many to multiply the unit price by: units (tent/room/unit) or guests (per person).
 * Returns null when the relevant count is missing or out of range — the caller should treat that as invalid.
 */
export function pricedQuantity({ pricingUnit, unitsCount, participantsCount }) {
  if (isPerUnitStay(pricingUnit)) {
    const n = Number(unitsCount);
    return Number.isInteger(n) && n >= 1 && n <= MAX_STAY_UNITS ? n : null;
  }
  const n = Number(participantsCount);
  return Number.isInteger(n) && n >= 1 ? n : null;
}

/** price × units (per-unit stay) or price × guests (per-person stay). null if either side is missing. */
export function stayTotal({ price, pricingUnit, unitsCount, participantsCount }) {
  const p = money(price);
  const q = pricedQuantity({ pricingUnit, unitsCount, participantsCount });
  return p && q ? p * q : null;
}
