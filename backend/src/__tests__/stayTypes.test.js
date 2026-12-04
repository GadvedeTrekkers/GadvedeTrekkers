import { describe, it, expect } from "vitest";
import { parseStayTypes, activeStayTypes, stayStartingPrice, stayTotal, pricingUnitOf, parseAmenities, stayUnitNoun, stayPerLabel } from "../../../shared/stayTypes.js";
import { registrationOptionsFor } from "../../../shared/registrationOptions.js";
import { validateSubmission } from "../routes/paymentRegistrations.routes.js";
import { validateContent, isFilled } from "../../../shared/siteContent.js";

// Sample data only — invented names/prices for tests, not a real price list.
const NOW = new Date("2026-12-02T12:00:00+05:30");
const SAMPLE_STAYS = [
  { id: "t", name: "Tent (sample)", price: "1499", capacity: "3", description: "Shared tent", amenities: ["Mattress", "mattress", "Lantern"], images: ["https://example.com/a.jpg", "data:image/png;base64,AAAA", "javascript:alert(1)"], active: true, sortOrder: 20 },
  { name: "Chalet (sample)", price: 3200, originalPrice: 3600, capacity: 4, active: true, sortOrder: 10 },
  { name: "Swiss Cottage (sample)", price: 4999, pricingUnit: "room", capacity: 3, amenities: ["Attached washroom", "Lake view"], active: true, sortOrder: 30 },
  { name: "Luxury Room (sample)", price: 4500, active: false },
  { name: "No price (sample)", active: true },
  { name: "" , price: 100 },
];
const camp = (over = {}) => ({ slug: "sample-camp", name: "Sample Camp", productType: "camping", price: 999, active: true, stayTypes: JSON.stringify(SAMPLE_STAYS), ...over });

describe("stay types (shared/stayTypes.js)", () => {
  it("cleans rows, orders them, drops nameless rows and unsafe image links", () => {
    const all = parseStayTypes(JSON.stringify(SAMPLE_STAYS));
    expect(all.map((s) => s.name)).toEqual(["Chalet (sample)", "Tent (sample)", "Swiss Cottage (sample)", "Luxury Room (sample)", "No price (sample)"]);
    const tent = all.find((s) => s.id === "t");
    expect(tent.price).toBe(1499);
    expect(tent.capacity).toBe(3);
    expect(tent.images).toEqual(["https://example.com/a.jpg"]);
  });
  it("only active stays with a price are offered; starting price is the lowest", () => {
    expect(activeStayTypes(camp()).map((s) => s.name)).toEqual(["Chalet (sample)", "Tent (sample)", "Swiss Cottage (sample)"]);
    expect(stayStartingPrice(camp())).toBe(1499);
    expect(stayStartingPrice({})).toBeNull();
    expect(parseStayTypes("not json")).toEqual([]);
  });
  it("keeps a row Inactive instead of deleting it", () => {
    const row = parseStayTypes(SAMPLE_STAYS).find((s) => s.name.startsWith("Luxury Room"));
    expect(row.active).toBe(false);
    expect(row.price).toBe(4500);
  });
});

describe("registration options with stay types", () => {
  it("offers one option per active stay (key = stay name) and flags optionKind 'stay'", () => {
    const o = registrationOptionsFor(camp(), { now: NOW });
    expect(o.optionKind).toBe("stay");
    expect(o.priceOptions.map((p) => [p.key, p.price])).toEqual([["Chalet (sample)", 3200], ["Tent (sample)", 1499], ["Swiss Cottage (sample)", 4999]]);
    expect(o.priceOptions[0].label).toBe("Chalet (sample) — Sleeps 4");
  });
  it("is unchanged for a camp with no stay types", () => {
    const o = registrationOptionsFor(camp({ stayTypes: "[]" }), { now: NOW });
    expect(o.optionKind).toBe("package");
    expect(o.priceOptions).toEqual([{ key: "Per person", label: "Per person", price: 999, pricingUnit: "person", perLabel: "/person" }]);
  });
  it("the server prices a registration by the chosen stay and rejects an inactive stay", () => {
    const body = (priceOption) => ({
      eventSlug: "sample-camp", priceOption, dateValue: "__other__", otherDate: "2026-12-20", pickupPoint: "I will reach directly / other (mention in notes)",
      fullName: "Test Person", mobile: "9822011111", whatsappSameAsMobile: true, email: "t@example.com", age: 30, gender: "Male", city: "Pune",
      emergencyName: "Test Contact", emergencyPhone: "9822022222", participantsCount: 2, participants: [{ name: "Guest Two", age: 28, gender: "Female" }],
      amountPaid: 1000, paymentDate: "2026-12-01", paymentMode: "Cash", utr: "RCPT-1", consent: true,
    });
    const ok = validateSubmission(body("Chalet (sample)"), camp(), { now: NOW });
    expect(ok.errors).toBeUndefined();
    expect(ok.row.price_option).toBe("Chalet (sample)");
    expect(ok.row.price_per_person).toBe(3200);
    expect(ok.row.total_amount).toBe(6400);
    const bad = validateSubmission(body("Luxury Room (sample)"), camp(), { now: NOW });
    expect(Object.keys(bad.errors)).toContain("priceOption");
  });
  it("accepts a custom stay name and defaults a missing pricing unit to per person", () => {
    const tent = parseStayTypes(SAMPLE_STAYS).find((s) => s.id === "t");
    expect(pricingUnitOf(tent.pricingUnit)).toBe("person");
    expect(tent.amenities).toEqual(["Mattress", "Lantern"]);
    const cottage = parseStayTypes(SAMPLE_STAYS).find((s) => s.name.startsWith("Swiss Cottage"));
    expect(cottage.pricingUnit).toBe("room");
    expect(cottage.amenities).toEqual(["Attached washroom", "Lake view"]);
    expect(parseAmenities("Wifi, wifi, Hot water")).toEqual(["Wifi", "Hot water"]);
    expect(stayUnitNoun("room", 2)).toBe("rooms");
    expect(stayUnitNoun({ pricingUnit: "tent" }, 1)).toBe("tent");
    expect(stayPerLabel("room")).toBe("/room");
  });
  it("prices a per-room stay by the number of rooms, not guests, and requires a unit count", () => {
    const body = (over = {}) => ({
      eventSlug: "sample-camp", priceOption: "Swiss Cottage (sample)", dateValue: "__other__", otherDate: "2026-12-20", pickupPoint: "I will reach directly / other (mention in notes)",
      fullName: "Test Person", mobile: "9822011111", whatsappSameAsMobile: true, email: "t@example.com", age: 30, gender: "Male", city: "Pune",
      emergencyName: "Test Contact", emergencyPhone: "9822022222", participantsCount: 5, participants: [
        { name: "Guest Two", age: 28, gender: "Female" }, { name: "Guest Three", age: 7, gender: "Male" },
        { name: "Guest Four", age: 32, gender: "Male" }, { name: "Guest Five", age: 29, gender: "Female" },
      ],
      amountPaid: 1000, paymentDate: "2026-12-01", paymentMode: "Cash", utr: "RCPT-1", consent: true, ...over,
    });
    const missing = validateSubmission(body(), camp(), { now: NOW });
    expect(Object.keys(missing.errors || {})).toContain("unitsCount");
    const ok = validateSubmission(body({ unitsCount: 2 }), camp(), { now: NOW });
    expect(ok.errors).toBeUndefined();
    expect(ok.row.price_per_person).toBe(4999);
    expect(ok.row.participants_count).toBe(5);
    expect(ok.row.total_amount).toBe(9998); // 2 rooms, not 5 guests
    expect(ok.row.price_option_label).toMatch(/2 × ₹4,999 per room/);
    expect(ok.pricing.pricingUnit).toBe("room");
    expect(ok.pricing.unitsCount).toBe(2);
    expect(stayTotal({ price: 4999, pricingUnit: "room", unitsCount: 2, participantsCount: 5 })).toBe(9998);
  });
  it("ignores unitsCount on a per-person stay and multiplies by guests", () => {
    const body = {
      eventSlug: "sample-camp", priceOption: "Chalet (sample)", dateValue: "__other__", otherDate: "2026-12-20", pickupPoint: "I will reach directly / other (mention in notes)",
      fullName: "Test Person", mobile: "9822011111", whatsappSameAsMobile: true, email: "t@example.com", age: 30, gender: "Male", city: "Pune",
      emergencyName: "Test Contact", emergencyPhone: "9822022222", participantsCount: 2, participants: [{ name: "Guest Two", age: 28, gender: "Female" }],
      unitsCount: 9, amountPaid: 1000, paymentDate: "2026-12-01", paymentMode: "Cash", utr: "RCPT-1", consent: true,
    };
    const ok = validateSubmission(body, camp(), { now: NOW });
    expect(ok.errors).toBeUndefined();
    expect(ok.row.total_amount).toBe(6400);
    expect(ok.pricing.unitsCount).toBeNull();
  });
});

describe("site content: hero fields", () => {
  it("accepts the plain-heading fields and the trust strip, rejects unsafe links", () => {
    const hero = validateContent("home.hero", { image: "/TrekImages/himachal.png", subtitle: "Sample sub-heading", slides: [] });
    expect(hero.errors).toEqual({});
    expect(isFilled("home.hero", hero.content)).toBe(true);
    const bad = validateContent("home.hero", { image: "javascript:alert(1)", slides: [] });
    expect(bad.errors.image).toBeTruthy();
    const trust = validateContent("home.heroTrust", { items: [{ icon: "✅", text: "Sample badge" }, { text: "" }] });
    expect(trust.errors).toEqual({});
    expect(trust.content.items).toHaveLength(1);
  });
  it("an empty hero stays hidden (no built-in copy)", () => {
    expect(isFilled("home.hero", { image: "", subtitle: "", slides: [] })).toBe(false);
    expect(isFilled("home.heroTrust", { items: [] })).toBe(false);
  });
});
