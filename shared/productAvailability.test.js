import test from "node:test";
import assert from "node:assert/strict";
import {
  dailyAvailabilityLabel,
  dailyDateRange,
  isDateInDailyRange,
  isDailyAvailability,
  normalizeAvailability,
  validateDailyAvailabilityForm,
  formatIsoDateLabel,
} from "./productAvailability.js";

const NOW = new Date(2026, 11, 2); // 2 Dec 2026

test("normalizeAvailability defaults to specific dates and reads both casings", () => {
  assert.deepEqual(normalizeAvailability({}), {
    mode: "specific_dates",
    from: "",
    until: "",
    capacity: "",
  });
  assert.equal(normalizeAvailability({ availability_mode: "daily", available_from: "2026-12-02", available_until: "2027-03-31" }).mode, "daily");
  assert.equal(isDailyAvailability({ availabilityMode: "daily" }), true);
  assert.equal(isDailyAvailability({ availabilityMode: "specific_dates" }), false);
});

test("dailyDateRange clamps the start to today and rejects ended or inverted ranges", () => {
  assert.deepEqual(
    dailyDateRange({ availabilityMode: "daily", availableFrom: "2026-11-01", availableUntil: "2027-03-31" }, NOW),
    { min: "2026-12-02", max: "2027-03-31", from: "2026-11-01", until: "2027-03-31" }
  );
  assert.deepEqual(
    dailyDateRange({ availabilityMode: "daily", availableFrom: "2026-12-10", availableUntil: "2027-03-31" }, NOW),
    { min: "2026-12-10", max: "2027-03-31", from: "2026-12-10", until: "2027-03-31" }
  );
  assert.equal(dailyDateRange({ availabilityMode: "daily", availableFrom: "2026-01-01", availableUntil: "2026-11-30" }, NOW), null);
  assert.equal(dailyDateRange({ availabilityMode: "specific_dates", availableFrom: "2026-12-02", availableUntil: "2027-03-31" }, NOW), null);
  assert.equal(dailyDateRange({ availabilityMode: "daily", availableFrom: "2027-03-31", availableUntil: "2026-12-02" }, NOW), null);
});

test("isDateInDailyRange only allows today-through-until once the window has started", () => {
  const item = { availabilityMode: "daily", availableFrom: "2026-11-01", availableUntil: "2027-03-31" };
  assert.equal(isDateInDailyRange(item, "2026-12-02", NOW), true);
  assert.equal(isDateInDailyRange(item, "2027-03-31", NOW), true);
  assert.equal(isDateInDailyRange(item, "2026-11-30", NOW), false);
  assert.equal(isDateInDailyRange(item, "2027-04-01", NOW), false);
  assert.equal(isDateInDailyRange(item, "", NOW), false);
});

test("dailyAvailabilityLabel and form validation", () => {
  assert.equal(
    dailyAvailabilityLabel({ availabilityMode: "daily", availableFrom: "2026-12-02", availableUntil: "2027-03-31" }, NOW),
    "Available every day until 31 Mar 2027"
  );
  assert.equal(
    dailyAvailabilityLabel({ availabilityMode: "daily", availableFrom: "2026-12-10", availableUntil: "2027-03-31" }, NOW),
    "Available every day 10 Dec 2026 – 31 Mar 2027"
  );
  assert.equal(formatIsoDateLabel("2026-12-05"), "5 Dec 2026");
  assert.deepEqual(validateDailyAvailabilityForm({ availabilityMode: "specific_dates" }), {});
  assert.deepEqual(validateDailyAvailabilityForm({ availabilityMode: "daily" }), {
    availableFrom: ["Add the first date this camp is available."],
    availableUntil: ["Add the last date this camp is available."],
  });
  assert.deepEqual(
    validateDailyAvailabilityForm({ availabilityMode: "daily", availableFrom: "2027-03-31", availableUntil: "2026-12-02" }),
    { availableUntil: ["The last date must be on or after the first date."] }
  );
});
