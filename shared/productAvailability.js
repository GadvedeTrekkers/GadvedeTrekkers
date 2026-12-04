/**
 * Admin-managed product date availability (t143u / t144s1037).
 * "daily" means the public page shows a date picker between availableFrom and
 * availableUntil. Nothing here is hard-coded to a camp slug.
 */

export const AVAILABILITY_MODE_SPECIFIC = "specific_dates";
export const AVAILABILITY_MODE_DAILY = "daily";

export const AVAILABILITY_MODE_OPTIONS = [
  { value: AVAILABILITY_MODE_SPECIFIC, label: "Specific listed dates" },
  { value: AVAILABILITY_MODE_DAILY, label: "Available every day in a date range" },
];

function asIsoDate(value) {
  if (value == null || value === "") return "";
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, "0");
    const d = String(value.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  const text = String(value).trim();
  const match = text.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : "";
}

export function todayIso(now = new Date()) {
  return asIsoDate(now);
}

export function normalizeAvailability(item = {}) {
  const rawMode = item.availabilityMode || item.availability_mode || AVAILABILITY_MODE_SPECIFIC;
  const mode = rawMode === AVAILABILITY_MODE_DAILY ? AVAILABILITY_MODE_DAILY : AVAILABILITY_MODE_SPECIFIC;
  return {
    mode,
    from: asIsoDate(item.availableFrom || item.available_from),
    until: asIsoDate(item.availableUntil || item.available_until),
    capacity: item.dailyCapacity ?? item.daily_capacity ?? "",
  };
}

export function isDailyAvailability(item) {
  return normalizeAvailability(item).mode === AVAILABILITY_MODE_DAILY;
}

/**
 * Inclusive picker bounds for a daily-availability product.
 * Past days are clamped to today. Returns null when the mode is not daily,
 * the range is incomplete, or the window has already ended.
 */
export function dailyDateRange(item, now = new Date()) {
  const { mode, from, until } = normalizeAvailability(item);
  if (mode !== AVAILABILITY_MODE_DAILY || !from || !until) return null;
  if (until < from) return null;
  const today = todayIso(now);
  if (until < today) return null;
  return {
    min: from > today ? from : today,
    max: until,
    from,
    until,
  };
}

export function isDateInDailyRange(item, dateValue, now = new Date()) {
  const range = dailyDateRange(item, now);
  const date = asIsoDate(dateValue);
  if (!range || !date) return false;
  return date >= range.min && date <= range.max;
}

export function formatIsoDateLabel(iso) {
  const date = asIsoDate(iso);
  if (!date) return "";
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** Short public label, e.g. "Available every day until 31 Mar 2027". */
export function dailyAvailabilityLabel(item, now = new Date()) {
  const range = dailyDateRange(item, now);
  if (!range) return "";
  if (range.from > todayIso(now)) {
    return `Available every day ${formatIsoDateLabel(range.from)} – ${formatIsoDateLabel(range.until)}`;
  }
  return `Available every day until ${formatIsoDateLabel(range.until)}`;
}

export function validateDailyAvailabilityForm(form = {}) {
  const { mode, from, until } = normalizeAvailability(form);
  const errors = {};
  if (mode !== AVAILABILITY_MODE_DAILY) return errors;
  if (!from) errors.availableFrom = ["Add the first date this camp is available."];
  if (!until) errors.availableUntil = ["Add the last date this camp is available."];
  if (from && until && until < from) {
    errors.availableUntil = ["The last date must be on or after the first date."];
  }
  const cap = form.dailyCapacity ?? form.daily_capacity;
  if (cap !== "" && cap != null && String(cap).trim() !== "") {
    const n = Number(cap);
    if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n)) {
      errors.dailyCapacity = ["Daily capacity must be a whole number, or left blank."];
    }
  }
  return errors;
}
