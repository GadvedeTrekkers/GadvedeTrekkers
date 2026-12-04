import { validateDailyAvailabilityForm } from "../../shared/productAvailability.js";

const MAX_PICK_BYTES = 10 * 1024 * 1024;

function parseStoredJson(value, fallback) {
  if (value && typeof value === "object") return value;
  try {
    return JSON.parse(value || JSON.stringify(fallback));
  } catch {
    return fallback;
  }
}

function todayIso(now = new Date()) {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function isIsoDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || "").trim());
}

export function looksLikePartialUrl(value) {
  const text = String(value || "").trim();
  if (!text) return false;
  if (/^https?:\/\//i.test(text)) return false;
  if (text.startsWith("/") && !text.startsWith("//")) return false;
  return /^(www\.|wa\.me\b|chat\.whatsapp\.com\b|maps\.(google|app)\b|https?:?\/?\/?|ftp:)/i.test(text)
    || /\.[a-z]{2,}([/?#]|$)/i.test(text);
}

/**
 * Optional URL: empty is fine. Site paths (/itineraries/…) are allowed when allowPath is true.
 * A partly typed value (www., wa.me, http without a host, etc.) is an error, not a silent skip.
 */
export function validateOptionalUrl(value, { allowPath = false } = {}) {
  const text = String(value || "").trim();
  if (!text) return null;
  if (allowPath && text.startsWith("/") && !text.startsWith("//") && !text.includes("://")) {
    return null;
  }
  if (/^https?:\/\//i.test(text)) {
    try {
      const url = new URL(text);
      if (!url.hostname || !url.hostname.includes(".")) {
        return "incomplete";
      }
      return null;
    } catch {
      return "incomplete";
    }
  }
  return "incomplete";
}

function urlErrorMessage(label, { allowPath = false, optional = true } = {}) {
  const pathHint = allowPath ? ", or a site path like /itineraries/name.pdf" : "";
  const optionalHint = optional ? ", or leave this field blank" : "";
  return `${label} looks incomplete. Paste the full link starting with https://${pathHint}${optionalHint}.`;
}

function parseNumber(value) {
  if (value === "" || value == null) return { empty: true };
  const text = String(value).trim();
  if (!text) return { empty: true };
  const numeric = Number(text);
  if (!Number.isFinite(numeric)) return { invalid: true };
  return { value: numeric };
}

function numberRulesForField(field) {
  const key = field.key || "";
  const label = String(field.label || "");
  if (field.min != null || field.max != null) {
    return { min: field.min, max: field.max, integer: field.integer };
  }
  if (key === "taxPercent" || /gst\s*%|tax\s*%/i.test(label)) {
    return { min: 0, max: 100 };
  }
  if ((key === "rating" || /rating/i.test(label)) && /1\s*[-–]\s*5/.test(label)) {
    return { min: 1, max: 5 };
  }
  if ((key === "rating" || key === "locationScore" || /score/i.test(label)) && /\/\s*10/.test(label)) {
    return { min: 0, max: 10 };
  }
  if (["reviews", "sortOrder", "maxGuests", "bedrooms", "bathrooms"].includes(key)) {
    return { min: 0, integer: true };
  }
  if (key === "price" || key === "originalPrice" || /price/i.test(key)) {
    return { min: 0 };
  }
  if (field.type === "number") {
    return { min: 0 };
  }
  return null;
}

function numberError(field, parsed, rules) {
  const label = field.label || "This field";
  if (parsed.invalid) {
    return `${label} must be a number, for example 1499. Remove currency signs or letters and try again.`;
  }
  if (rules.integer && !Number.isInteger(parsed.value)) {
    return `${label} must be a whole number (no decimals). Enter a whole number and try again.`;
  }
  if (rules.min != null && rules.max != null && (parsed.value < rules.min || parsed.value > rules.max)) {
    return `${label} must be between ${rules.min} and ${rules.max}. Enter a value in that range and try again.`;
  }
  if (rules.min != null && parsed.value < rules.min) {
    return `${label} must be ${rules.min} or more. Enter a valid amount and try again.`;
  }
  if (rules.max != null && parsed.value > rules.max) {
    return `${label} must be ${rules.max} or less. Enter a valid amount and try again.`;
  }
  return null;
}

export function validatePickupRowsByCity(parsed = {}) {
  const issues = [];

  Object.entries(parsed || {}).forEach(([city, rows]) => {
    if (!Array.isArray(rows)) return;

    rows.forEach((row, index) => {
      const time = String(row?.time || "").trim();
      const location = String(row?.location || "").trim();
      const mapUrl = String(row?.mapUrl || "").trim();
      const hasAnyValue = time || location || mapUrl;

      if (!hasAnyValue) return;
      if (!location) {
        issues.push(`${city} pickup ${index + 1}: add a pickup location, or clear this row.`);
      }
      if (mapUrl && validateOptionalUrl(mapUrl)) {
        issues.push(`${city} pickup ${index + 1}: the Google Maps link is incomplete. Paste the full link starting with https://, or leave it blank.`);
      }
    });
  });

  return issues;
}

function pickupRowsFromDeparturePlans(plans) {
  return Object.fromEntries(
    Object.entries(plans || {}).map(([city, plan]) => [
      city,
      Array.isArray(plan?.pickupPoints) ? plan.pickupPoints : [],
    ])
  );
}

export function validateTrekDates(rows = [], { allowPastDates = false, today = todayIso() } = {}) {
  const issues = [];

  (rows || []).forEach((row, index) => {
    const date = String(row?.date || "").trim();
    const endDate = String(row?.endDate || "").trim();
    const label = String(row?.label || "").trim();
    const whatsapp = String(row?.whatsappGroupLink || "").trim();
    const price = row?.price;
    const hasAnyValue = date || endDate || label || whatsapp || String(price ?? "").trim() || String(row?.departureCity || "").trim();
    if (!hasAnyValue) return;

    const batch = `Batch ${index + 1}`;
    if (!date) {
      issues.push(`${batch}: Start date is required. Choose a date, or remove this batch.`);
    } else if (isIsoDate(date) && !allowPastDates && date < today) {
      issues.push(`${batch}: the start date is in the past. Choose today or a future date, or remove this batch.`);
    }

    if (endDate && isIsoDate(endDate) && date && isIsoDate(date) && endDate < date) {
      issues.push(`${batch}: the end date is before the start date. Choose an end date on or after the start date, or clear the end date.`);
    } else if (endDate && isIsoDate(endDate) && !allowPastDates && endDate < today && !date) {
      issues.push(`${batch}: the end date is in the past. Choose today or a future date, or clear the end date.`);
    }

    const priceParsed = parseNumber(price);
    if (!priceParsed.empty) {
      if (priceParsed.invalid || priceParsed.value < 0) {
        issues.push(`${batch}: batch price must be 0 or more. Enter the amount in rupees, or leave it blank.`);
      }
    }

    if (whatsapp && validateOptionalUrl(whatsapp)) {
      issues.push(`${batch}: the WhatsApp link is incomplete. Paste the full group link starting with https://, or leave it blank — this field is optional.`);
    }
  });

  return issues;
}

/** Camping stay types (Admin → Camping → Stay types). A row with any value needs a name; an Active row needs a price. */
export function validateStayTypes(rows = []) {
  const units = new Set(["person", "tent", "room", "unit"]);
  const issues = [];
  const names = new Set();
  (rows || []).forEach((row, index) => {
    const hasAny = ["name", "price", "description", "capacity", "imagesText"].some((k) => String(row?.[k] ?? "").trim())
      || (Array.isArray(row?.images) && row.images.length)
      || (Array.isArray(row?.amenities) && row.amenities.length);
    if (!hasAny) return;
    const label = `Stay ${index + 1}`;
    const name = String(row?.name || "").trim();
    if (!name) issues.push(`${label}: name is required.`);
    else if (names.has(name.toLowerCase())) issues.push(`${label}: another stay is already called "${name}".`);
    else names.add(name.toLowerCase());
    const unit = String(row?.pricingUnit || "person").toLowerCase().trim();
    if (row?.pricingUnit && !units.has(unit)) issues.push(`${label}: choose how this stay is priced (per person, tent, room or unit).`);
    const price = Number(row?.price);
    if (row?.active !== false && !(Number.isFinite(price) && price > 0)) issues.push(`${label}: enter a price, or switch it Inactive.`);
    (Array.isArray(row?.images) ? row.images : []).forEach((u) => {
      if (!/^https:\/\//i.test(String(u).trim()) && !/^\//.test(String(u).trim())) issues.push(`${label}: photo links must start with https://.`);
    });
  });
  return issues;
}

function isUrlLikeField(field) {
  const key = field.key || "";
  const type = field.type || "";
  if (type === "url") return true;
  if (type === "imageGallery" || type === "trekDates" || type === "pickups" || type === "departurePlans") return false;
  return /(Url|URL|Link)$/.test(key) || key === "image" || key === "mapUrl" || key === "itineraryPdfUrl";
}

function allowsSitePath(field) {
  const key = field.key || "";
  const placeholder = String(field.placeholder || "");
  return key === "itineraryPdfUrl" || placeholder.includes("/itineraries/");
}

function dataUrlBytes(dataUrl) {
  const comma = dataUrl.indexOf(",");
  const b64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  return Math.floor((b64.length * 3) / 4);
}

export function validateImageGallery(value) {
  const images = parseStoredJson(value, []);
  if (!Array.isArray(images)) return [];
  const issues = [];

  images.forEach((image, index) => {
    const slot = `Image ${index + 1}`;
    const text = String(image || "").trim();
    if (!text) {
      issues.push(`${slot} is empty. Remove it, or upload a JPG, PNG, or WebP photo.`);
      return;
    }
    if (text.startsWith("data:")) {
      if (!/^data:image\//i.test(text)) {
        issues.push(`${slot} is not a supported photo type. Upload a JPG, PNG, or WebP, then try again.`);
        return;
      }
      if (dataUrlBytes(text) > MAX_PICK_BYTES) {
        issues.push(`${slot} is larger than 10 MB. Upload a smaller JPG or PNG, then try again.`);
      }
      return;
    }
    if (validateOptionalUrl(text, { allowPath: true })) {
      issues.push(`${slot} is not a valid photo link. Paste a full https:// link, or upload a JPG, PNG, or WebP from your computer.`);
    }
  });

  return issues;
}

export function validateAdminForm(fields, form, options = {}) {
  const nextErrors = {};
  const allowPastDates = options.allowPastDates === true;
  const today = options.today || todayIso();

  (fields || []).forEach((field) => {
    const key = field.key;
    const value = form?.[key];

    if (field.type === "departurePlans") {
      const plans = parseStoredJson(value, {});
      const issues = validatePickupRowsByCity(pickupRowsFromDeparturePlans(plans));
      if (issues.length) nextErrors[key] = issues;
      return;
    }

    if (field.type === "pickups") {
      const parsed = parseStoredJson(value, {});
      const issues = validatePickupRowsByCity(parsed);
      if (issues.length) nextErrors[key] = issues;
      return;
    }

    if (field.type === "trekDates") {
      const rows = parseStoredJson(value, []);
      const issues = validateTrekDates(rows, { allowPastDates, today });
      if (issues.length) nextErrors[key] = issues;
      return;
    }

    if (field.type === "imageGallery") {
      const issues = validateImageGallery(value);
      if (issues.length) nextErrors[key] = issues;
      return;
    }

    if (field.type === "stayTypes") {
      const issues = validateStayTypes(parseStoredJson(value, []));
      if (issues.length) nextErrors[key] = issues;
      return;
    }

    if (field.required && !String(value ?? "").trim()) {
      nextErrors[key] = [`${field.label} is required. Enter a value, then save again.`];
      return;
    }

    if (field.type === "number" || numberRulesForField(field)) {
      const rules = numberRulesForField(field);
      if (rules) {
        const parsed = parseNumber(value);
        if (!parsed.empty) {
          const issue = numberError(field, parsed, rules);
          if (issue) nextErrors[key] = [issue];
        }
      }
    }

    if (isUrlLikeField(field) && !nextErrors[key]) {
      const allowPath = allowsSitePath(field);
      if (validateOptionalUrl(value, { allowPath })) {
        nextErrors[key] = [urlErrorMessage(field.label || "This link", { allowPath, optional: !field.required })];
      }
    }
  });

  const priceField = (fields || []).find((field) => field.key === "price");
  const originalField = (fields || []).find((field) => field.key === "originalPrice");
  if (priceField && originalField && !nextErrors.price && !nextErrors.originalPrice) {
    const price = parseNumber(form?.price);
    const original = parseNumber(form?.originalPrice);
    if (!price.empty && !original.empty && !price.invalid && !original.invalid && original.value < price.value) {
      nextErrors.originalPrice = [
        "Original Price should be higher than or equal to Price (the amount before discount). Enter a higher amount, or clear this field.",
      ];
    }
  }

  Object.assign(nextErrors, validateDailyAvailabilityForm(form));

  return nextErrors;
}

export function firstInvalidFieldKey(fields, errors = {}) {
  const fromFields = (fields || []).find((field) => errors[field.key]?.length)?.key;
  if (fromFields) return fromFields;
  return Object.keys(errors).find((key) => errors[key]?.length) || null;
}

export function batchIndexFromMessage(message) {
  const match = String(message || "").match(/Batch\s+(\d+)/i);
  return match ? Number(match[1]) - 1 : -1;
}
