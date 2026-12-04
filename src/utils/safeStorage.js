/**
 * Best-effort writes for admin localStorage / sessionStorage caches.
 * Quota errors are never thrown to callers; a write may retry once after
 * stripping data:image payloads so a full gallery cache cannot block an API save.
 */

const DATA_IMAGE_RE = /^data:image\//i;
const DATA_IMAGE_IN_STRING_RE = /data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=\s]+/gi;

export const QUOTA_ERROR_TOAST =
  "This browser is out of space for cached photos. If you were saving a listing, please check that it appears in the list — the server update may still have gone through. You can remove some gallery photos and try again.";

export const QUOTA_CACHE_WARNING_TOAST =
  "The listing was saved, but this browser is out of space for cached photos. Your changes are on the server; the local photo cache was skipped.";

export function isQuotaExceededError(error) {
  if (!error) return false;
  const name = error.name || "";
  const code = error.code;
  return (
    name === "QuotaExceededError" ||
    name === "NS_ERROR_DOM_QUOTA_REACHED" ||
    code === 22 ||
    code === 1014 ||
    /quota\s*(has been )?exceeded/i.test(error.message || "")
  );
}

export function friendlyStorageErrorMessage(error, fallback = "Could not save this listing.") {
  if (isQuotaExceededError(error)) return QUOTA_ERROR_TOAST;
  return error?.message || fallback;
}

export function stripDataImageMedia(value, seen = new WeakSet()) {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (DATA_IMAGE_RE.test(trimmed)) return "";
    if ((trimmed.startsWith("{") || trimmed.startsWith("[")) && /data:image\//i.test(trimmed)) {
      try {
        return JSON.stringify(stripDataImageMedia(JSON.parse(trimmed), seen));
      } catch {
        return value.replace(DATA_IMAGE_IN_STRING_RE, "");
      }
    }
    if (/data:image\//i.test(value)) {
      return value.replace(DATA_IMAGE_IN_STRING_RE, "");
    }
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => stripDataImageMedia(item, seen));
  }

  if (value && typeof value === "object") {
    if (seen.has(value)) return null;
    seen.add(value);
    const next = Array.isArray(value) ? [] : {};
    Object.keys(value).forEach((key) => {
      next[key] = stripDataImageMedia(value[key], seen);
    });
    return next;
  }

  return value;
}

function toRaw(value) {
  return typeof value === "string" ? value : JSON.stringify(value);
}

/**
 * Write JSON (or a raw string) to Web Storage.
 * On failure, retries once with data:image media stripped.
 * Never throws.
 */
export function safeSetJson(storage, key, value) {
  if (!storage || typeof storage.setItem !== "function") {
    return { ok: false, stripped: false, quotaExceeded: false };
  }

  const raw = toRaw(value);
  try {
    storage.setItem(key, raw);
    return { ok: true, stripped: false, quotaExceeded: false };
  } catch (error) {
    try {
      let parsed = value;
      if (typeof value === "string") {
        try {
          parsed = JSON.parse(value);
        } catch {
          parsed = value;
        }
      }
      const strippedValue = stripDataImageMedia(parsed);
      storage.setItem(key, toRaw(strippedValue));
      return {
        ok: true,
        stripped: true,
        quotaExceeded: isQuotaExceededError(error),
      };
    } catch (retryError) {
      console.warn(`safeStorage: failed to persist "${key}"`, retryError);
      return {
        ok: false,
        stripped: true,
        quotaExceeded: isQuotaExceededError(error) || isQuotaExceededError(retryError),
        error: retryError,
      };
    }
  }
}

export function safeSetLocalJson(key, value) {
  try {
    return safeSetJson(typeof localStorage !== "undefined" ? localStorage : null, key, value);
  } catch (error) {
    console.warn(`safeStorage: localStorage unavailable for "${key}"`, error);
    return { ok: false, stripped: false, quotaExceeded: isQuotaExceededError(error), error };
  }
}

export function safeSetSessionJson(key, value) {
  try {
    return safeSetJson(typeof sessionStorage !== "undefined" ? sessionStorage : null, key, value);
  } catch (error) {
    console.warn(`safeStorage: sessionStorage unavailable for "${key}"`, error);
    return { ok: false, stripped: false, quotaExceeded: isQuotaExceededError(error), error };
  }
}

/**
 * Persist to the API first, then write the admin cache best-effort.
 * Cache failures never prevent or precede the API save.
 */
export async function commitAdminChange({ save, persist, itemToSave, nextItems }) {
  const remote = await save(itemToSave);
  const committedItems = typeof nextItems === "function" ? nextItems(remote) : nextItems;
  let cacheWrite = { ok: true, stripped: false, quotaExceeded: false };
  try {
    cacheWrite = persist(committedItems) || cacheWrite;
  } catch (error) {
    console.warn("commitAdminChange: cache persist failed after API save", error);
    cacheWrite = {
      ok: false,
      stripped: false,
      quotaExceeded: isQuotaExceededError(error),
      error,
    };
  }
  return { item: remote || itemToSave, cacheWrite, items: committedItems };
}
