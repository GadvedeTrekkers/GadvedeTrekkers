/**
 * Admin gallery photos → POST /api/products/admin/image (admin JWT) → Supabase Storage site-images/products/<slug>/.
 * The form then stores only the returned https URL, never a base64 data: URL.
 */
import { apiRequest } from "../api/backendClient";

export const GALLERY_UPLOAD_FAILED =
  "could not be uploaded to photo storage. Check your connection and try again, or remove it.";

export function isInlineImage(value) {
  return typeof value === "string" && /^data:/i.test(value.trim());
}

export function slugifyForStorage(value = "") {
  return String(value || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function parseGalleryValue(value) {
  if (Array.isArray(value)) return value;
  if (typeof value !== "string" || !value.trim()) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Upload one compressed JPEG data URL; resolves to the public https URL or throws a clear error. */
export async function uploadGalleryImage(dataUrl, { slug, storageKey } = {}) {
  const result = await apiRequest("/api/products/admin/image", {
    method: "POST",
    admin: true,
    body: { dataUrl, slug: slugifyForStorage(slug) || "listing", storageKey },
  });
  const url = result?.url;
  if (typeof url !== "string" || !/^https:\/\//i.test(url)) {
    throw new Error("Photo storage did not return a public link.");
  }
  return url;
}

/**
 * Upload every inline (data:) photo in a gallery list. Existing https URLs are kept as they are.
 * Returns { images, failures } where failures = [{ index, message }] (1-based position in the gallery).
 */
export async function uploadInlineGalleryImages(images, options = {}) {
  const list = Array.isArray(images) ? images : [];
  const out = [];
  const failures = [];
  const cache = new Map();
  for (let i = 0; i < list.length; i += 1) {
    const image = list[i];
    if (!isInlineImage(image)) {
      out.push(image);
      continue;
    }
    try {
      if (!cache.has(image)) cache.set(image, await uploadGalleryImage(image, options));
      out.push(cache.get(image));
    } catch (error) {
      failures.push({ index: i + 1, message: error?.message || "Upload failed." });
      out.push(image);
    }
  }
  return { images: out, failures };
}

export function galleryUploadFailureMessages(failures = []) {
  return failures.map((failure) => `Image ${failure.index} ${GALLERY_UPLOAD_FAILED} (${failure.message})`);
}
