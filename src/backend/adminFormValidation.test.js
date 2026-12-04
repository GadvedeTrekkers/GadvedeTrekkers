import test from "node:test";
import assert from "node:assert/strict";
import { validateAdminForm, validatePickupRowsByCity } from "./adminFormValidation.js";

const DEPARTURE_PLANS = {
  Pune: {
    price: "1800",
    pickupPoints: [
      { time: "08:30 PM", location: "Shivajinagar", mapUrl: "https://maps.google.com/?q=shivajinagar" },
      { time: "", location: "", mapUrl: "" },
    ],
    itinerary: "Day 1|08:30 PM|Depart from Shivajinagar",
  },
  Mumbai: {
    price: "1600",
    pickupPoints: [
      { time: "09:00 PM", location: "Dadar", mapUrl: "" },
    ],
    itinerary: "Day 1|09:00 PM|Depart from Dadar",
  },
};

const TREK_FIELDS = [
  { key: "name", label: "Trek Name", type: "text", required: true },
  { key: "departurePlans", label: "Departure Cities", type: "departurePlans" },
  { key: "trekDateBatches", label: "Trek Dates", type: "trekDates" },
];

test("validateAdminForm accepts departurePlans objects with city price, pickups, and itinerary", () => {
  const errors = validateAdminForm(TREK_FIELDS, {
    name: "Harishchandragad",
    departurePlans: DEPARTURE_PLANS,
    trekDateBatches: [{ date: "2027-03-27", label: "Weekend", whatsappGroupLink: "" }],
  });

  assert.deepEqual(errors, {});
});

test("validateAdminForm accepts the same departurePlans when stored as a JSON string", () => {
  const errors = validateAdminForm(TREK_FIELDS, {
    name: "Kalsubai",
    departurePlans: JSON.stringify(DEPARTURE_PLANS),
    trekDateBatches: "[]",
  });

  assert.deepEqual(errors, {});
});

test("invalid departure-plan pickup rows become field errors instead of throwing", () => {
  const errors = validateAdminForm(TREK_FIELDS, {
    name: "Rajmachi",
    departurePlans: {
      Pune: {
        price: "1499",
        pickupPoints: [
          { time: "07:00 PM", location: "", mapUrl: "maps.google.com/pune" },
        ],
        itinerary: "Day 1|07:00 PM|Depart",
      },
      Mumbai: {
        price: "1599",
        pickupPoints: [
          { time: "08:00 PM", location: "Dadar", mapUrl: "https://maps.google.com/?q=dadar" },
        ],
        itinerary: "",
      },
    },
    trekDateBatches: "[]",
  });

  assert.deepEqual(errors.departurePlans, [
    "Pune pickup 1: add a pickup location, or clear this row.",
    "Pune pickup 1: the Google Maps link is incomplete. Paste the full link starting with https://, or leave it blank.",
  ]);
});

test("a departure plan without pickupPoints does not throw", () => {
  assert.doesNotThrow(() => {
    const errors = validateAdminForm(TREK_FIELDS, {
      name: "Base village trek",
      departurePlans: {
        Kasara: { price: "999", itinerary: "Day 1|10:30 PM|Depart" },
      },
      trekDateBatches: "[]",
    });
    assert.deepEqual(errors, {});
  });
});

test("validatePickupRowsByCity ignores non-array city values instead of throwing", () => {
  const issues = validatePickupRowsByCity({
    Pune: { price: "1800", pickupPoints: [], itinerary: "" },
  });
  assert.deepEqual(issues, []);
});

test("standalone pickup fields still report invalid rows", () => {
  const errors = validateAdminForm(
    [{ key: "pickupPoints", label: "Pickups", type: "pickups" }],
    {
      pickupPoints: {
        Mumbai: [
          { time: "06:00 AM", location: "", mapUrl: "not-a-url" },
          { time: "07:00 AM", location: "Dadar", mapUrl: "https://maps.google.com/?q=dadar" },
        ],
      },
    }
  );

  assert.deepEqual(errors.pickupPoints, [
    "Mumbai pickup 1: add a pickup location, or clear this row.",
    "Mumbai pickup 1: the Google Maps link is incomplete. Paste the full link starting with https://, or leave it blank.",
  ]);
});

test("a batch date can be saved without a WhatsApp group link", () => {
  const errors = validateAdminForm(
    [
      { key: "name", label: "Trek Name", type: "text", required: true },
      { key: "trekDateBatches", label: "Trek Dates (WhatsApp group link optional)", type: "trekDates" },
    ],
    {
      name: "Kalsubai Peak Trek",
      trekDateBatches: [{ date: "2026-12-05", label: "Saturday departure", whatsappGroupLink: "" }],
    }
  );

  assert.deepEqual(errors, {});
});

test("forms without departurePlans keep required-field and batch checks", () => {
  const errors = validateAdminForm(
    [
      { key: "name", label: "Tour Name", type: "text", required: true },
      { key: "trekDateBatches", label: "Dates", type: "trekDates" },
    ],
    {
      name: "   ",
      trekDateBatches: [{ date: "", label: "Batch", whatsappGroupLink: "wa.me/group" }],
    }
  );

  assert.deepEqual(errors.name, ["Tour Name is required. Enter a value, then save again."]);
  assert.deepEqual(errors.trekDateBatches, [
    "Batch 1: Start date is required. Choose a date, or remove this batch.",
    "Batch 1: the WhatsApp link is incomplete. Paste the full group link starting with https://, or leave it blank — this field is optional.",
  ]);
});

test("decimal ratings and difficulty values outside the select list still pass JS validation", () => {
  const errors = validateAdminForm(
    [
      { key: "name", label: "Trek Name", type: "text", required: true },
      { key: "difficulty", label: "Difficulty", type: "select", required: true, options: ["Easy", "Medium", "Hard"] },
      { key: "rating", label: "Rating (1-5)", type: "number" },
      { key: "departurePlans", label: "Departure Cities", type: "departurePlans" },
    ],
    {
      name: "Vasota Fort Trek",
      difficulty: "Moderate",
      rating: 4.8,
      departurePlans: {
        Pune: {
          price: "1499.5",
          pickupPoints: [{ time: "07:30 PM", location: "Shivajinagar", mapUrl: "" }],
          itinerary: "Day 1|07:30 PM|Depart",
        },
      },
    }
  );

  assert.deepEqual(errors, {});
});

test("daily availability requires a from and until date", () => {
  const fields = [
    { key: "name", label: "Camp Name (Full)", type: "text", required: true },
    { key: "availabilityMode", label: "Date availability", type: "select" },
    { key: "availableFrom", label: "Available from", type: "date" },
    { key: "availableUntil", label: "Available until", type: "date" },
  ];
  const missing = validateAdminForm(fields, { name: "Alibaug Beach Camping", availabilityMode: "daily" });
  assert.deepEqual(missing.availableFrom, ["Add the first date this camp is available."]);
  assert.deepEqual(missing.availableUntil, ["Add the last date this camp is available."]);

  const ok = validateAdminForm(fields, {
    name: "Alibaug Beach Camping",
    availabilityMode: "daily",
    availableFrom: "2026-12-02",
    availableUntil: "2027-03-31",
  });
  assert.deepEqual(ok, {});
});
