import { friendlyStorageErrorMessage, isQuotaExceededError } from "../utils/safeStorage";

const SERVER_FIELD_ALIASES = {
  hub_slug: "hubSlug",
  original_price: "originalPrice",
  image_gallery: "imageGallery",
  gallery: "imageGallery",
  primary_image_url: "image",
  base_price: "price",
  compare_at_price: "originalPrice",
  itinerary_pdf_url: "itineraryPdfUrl",
  map_url: "mapUrl",
  available_from: "availableFrom",
  available_until: "availableUntil",
  trek_date_batches: "trekDateBatches",
  tour_date_batches: "tourDateBatches",
  whatsapp_group_link: "whatsappGroupLink",
  storage_key: "storageKey",
};

export function fieldLabel(fields, key) {
  const match = (fields || []).find((field) => field.key === key);
  if (!match?.label) return key;
  return String(match.label).replace(/\s*\([^)]*\)\s*$/, "").trim() || match.label;
}

function uniqueLabels(labels) {
  const seen = new Set();
  return labels.filter((label) => {
    const key = label.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function labelsFromDateMessages(messages, fallbackLabel) {
  const labels = [];
  const text = (messages || []).join(" ");
  if (/end date is before/i.test(text)) labels.push("End date");
  if (/start date is in the past|date is required/i.test(text)) labels.push("Start date");
  if (/WhatsApp/i.test(text)) labels.push("WhatsApp Group Link");
  if (/batch price/i.test(text)) labels.push("Batch price");
  return labels.length ? labels : [fallbackLabel];
}

/** Toast-sized summary, e.g. "Please fix 2 fields: Price, Start date". */
export function summariseFieldErrors(errors = {}, fields = []) {
  const labels = [];
  const keys = [
    ...(fields || []).map((field) => field.key).filter((key) => errors[key]?.length),
    ...Object.keys(errors).filter((key) => errors[key]?.length && !(fields || []).some((field) => field.key === key)),
  ];

  keys.forEach((key) => {
    const field = (fields || []).find((entry) => entry.key === key);
    const label = fieldLabel(fields, key);
    if (field?.type === "trekDates") {
      labels.push(...labelsFromDateMessages(errors[key], label));
    } else {
      labels.push(label);
    }
  });

  const unique = uniqueLabels(labels);
  if (!unique.length) return "Please fix the highlighted form issues before saving.";
  if (unique.length === 1) return `Please fix 1 field: ${unique[0]}`;
  return `Please fix ${unique.length} fields: ${unique.join(", ")}`;
}

export function normaliseFormKey(name) {
  if (!name) return "";
  const raw = String(name).trim();
  if (SERVER_FIELD_ALIASES[raw]) return SERVER_FIELD_ALIASES[raw];
  if (SERVER_FIELD_ALIASES[raw.toLowerCase()]) return SERVER_FIELD_ALIASES[raw.toLowerCase()];
  if (raw.includes("_")) {
    const camel = raw.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
    return camel;
  }
  return raw;
}

function asMessageArray(value) {
  if (value == null || value === "") return [];
  if (Array.isArray(value)) return value.flatMap((entry) => asMessageArray(entry));
  if (typeof value === "object") {
    return [value.message || value.msg || value.error || value.detail].filter(Boolean).map(String);
  }
  return [String(value)];
}

export function extractServerFieldErrors(payload, fields = []) {
  const next = {};
  const knownKeys = new Set((fields || []).map((field) => field.key));
  const source = payload?.errors || payload?.fields || payload?.fieldErrors || payload?.details?.errors;

  const add = (name, messages) => {
    const key = normaliseFormKey(name);
    if (!key || !messages.length) return;
    if (fields.length && !knownKeys.has(key) && !knownKeys.has(name)) return;
    const bucket = knownKeys.has(key) ? key : name;
    next[bucket] = [...(next[bucket] || []), ...messages];
  };

  if (Array.isArray(source)) {
    source.forEach((entry) => {
      if (!entry || typeof entry !== "object") return;
      const name = entry.field || entry.path || entry.name || entry.key || entry.param;
      add(name, asMessageArray(entry.message || entry.msg || entry.error || entry));
    });
  } else if (source && typeof source === "object") {
    Object.entries(source).forEach(([name, value]) => add(name, asMessageArray(value)));
  }

  return next;
}

function payloadText(error) {
  const payload = error?.payload;
  if (!payload) return "";
  if (typeof payload.error === "string") return payload.error;
  if (typeof payload.message === "string") return payload.message;
  return "";
}

function isDuplicateSlugMessage(text) {
  return /duplicate key|unique constraint|already exists|duplicate slug|23505/i.test(text || "");
}

function statusOf(error) {
  const numeric = Number(error?.status || error?.statusCode || error?.payload?.status);
  return Number.isFinite(numeric) && numeric > 0 ? numeric : 0;
}

/**
 * Map a backend / network error (see backend `success: false, error` and
 * optional `errors` field maps) to a plain-language message and field highlights.
 */
export function mapAdminApiError(error, fields = []) {
  if (isQuotaExceededError(error)) {
    return { message: friendlyStorageErrorMessage(error), fieldErrors: {}, signIn: false };
  }

  const status = statusOf(error);
  const text = payloadText(error) || error?.message || "";
  const fieldErrors = extractServerFieldErrors(error?.payload, fields);
  const hasNamedFields = Object.keys(fieldErrors).length > 0;

  const offline = typeof navigator !== "undefined" && navigator && navigator.onLine === false;
  const networkLike =
    error?.name === "TypeError" ||
    /failed to fetch|networkerror|load failed|cannot connect to backend|offline/i.test(text);

  if (offline || (networkLike && !status)) {
    return {
      message: "You appear to be offline, or the server could not be reached. Check your connection and try again.",
      fieldErrors,
      signIn: false,
    };
  }

  if (status === 401 || status === 403 || /session has expired|not authenticated|please log in|unauthorized|invalid or expired token/i.test(text)) {
    return {
      message: "Your admin session has expired. Please sign in again, then save this listing.",
      fieldErrors,
      signIn: true,
    };
  }

  if (status === 409 || isDuplicateSlugMessage(text)) {
    const named = { ...fieldErrors };
    ["slug", "name"].forEach((key) => {
      if ((fields || []).some((field) => field.key === key) && !named[key]) {
        named[key] = [
          "A listing with this name or web address already exists. Change the Name or Slug so it is unique, then save again.",
        ];
      }
    });
    return {
      message: hasNamedFields
        ? `${summariseFieldErrors(named, fields)}. A listing with this name or web address already exists — change the highlighted field(s) and save again.`
        : "A listing with this name or web address already exists. Change the Name or Slug so it is unique, then save again.",
      fieldErrors: named,
      signIn: false,
    };
  }

  if (status === 413 || /payload too large|request entity too large|413/i.test(text)) {
    const named = { ...fieldErrors };
    const imageKey = (fields || []).some((field) => field.key === "imageGallery")
      ? "imageGallery"
      : (fields || []).some((field) => field.key === "image")
        ? "image"
        : null;
    if (imageKey && !named[imageKey]) {
      named[imageKey] = [
        "These photos are too large to save. Remove some gallery images or upload smaller JPG or PNG files, then try again.",
      ];
    }
    return {
      message: "This listing is too large to upload, usually because of photos. Remove or compress gallery images and try again.",
      fieldErrors: named,
      signIn: false,
    };
  }

  if (status === 400 || hasNamedFields) {
    if (/unknown catalog hub/i.test(text) && (fields || []).some((field) => field.key === "hubSlug")) {
      const named = {
        ...fieldErrors,
        hubSlug: fieldErrors.hubSlug || [
          "The catalog hub is not a recognised option. Choose a hub from the list, or leave it blank.",
        ],
      };
      return {
        message: summariseFieldErrors(named, fields),
        fieldErrors: named,
        signIn: false,
      };
    }
    if (hasNamedFields) {
      return {
        message: summariseFieldErrors(fieldErrors, fields),
        fieldErrors,
        signIn: false,
      };
    }
    return {
      message: "The server could not accept this listing. Check the highlighted fields, then try again.",
      fieldErrors,
      signIn: false,
    };
  }

  if (status === 404) {
    return {
      message: "This listing could not be found on the server. Refresh the page and try again. If it was deleted, create it as a new listing.",
      fieldErrors,
      signIn: false,
    };
  }

  if (status === 429) {
    return {
      message: "Too many save attempts were made. Wait a moment, then try again.",
      fieldErrors,
      signIn: false,
    };
  }

  if (status >= 500 || /internal server error|could not save this listing|trip dates were not saved/i.test(text)) {
    const extra = /trip dates were not saved/i.test(text)
      ? " The trip dates were not saved; existing dates were kept. Wait a moment and try again."
      : " Wait a moment and try again. If it keeps happening, note the time and tell Dev.";
    return {
      message: `The server could not save this listing.${extra}`,
      fieldErrors,
      signIn: false,
    };
  }

  if (text) {
    return { message: text, fieldErrors, signIn: false };
  }

  return {
    message: "Could not save this listing. Check the form and try again.",
    fieldErrors,
    signIn: false,
  };
}
