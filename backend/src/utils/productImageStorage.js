/* global Buffer */
/**
 * Product gallery photos → Supabase Storage (public bucket site-images), URLs only in the database.
 *
 * Why: the admin gallery used to keep uploaded photos as inline base64 data URLs. Those were saved into
 * products.gallery, products.media AND extra_content.rawItem (three copies), so one camping listing grew to
 * ~2.8 MB and the upsert / reads hit Postgres "canceling statement due to statement timeout".
 *
 * Files go to site-images/products/<slug>/<sha256-16>.<ext>. The name is the content hash, so re-uploading the
 * same photo reuses the same object instead of creating duplicates. Nothing is ever deleted or overwritten.
 */
import crypto from "crypto";
import { stripJpegMetadata } from "./jpegStrip.js";
import { stripPngMetadata } from "./pngStrip.js";

export const PRODUCT_IMAGE_BUCKET = "site-images";
export const PRODUCT_IMAGE_PREFIX = "products";
export const PRODUCT_IMAGE_MAX_BYTES = 5 * 1024 * 1024; // site-images bucket file_size_limit

const DATA_URL_RE = /^data:image\/(jpe?g|png|webp);base64,([A-Za-z0-9+/=\s]+)$/i;
const DATA_IMAGE_PREFIX_RE = /^data:/i;

export function isDataUrl(value) {
  return typeof value === "string" && DATA_IMAGE_PREFIX_RE.test(value.trim());
}

export function safeSlug(value) {
  const slug = String(value || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return slug || "listing";
}

function isWebp(buf) {
  return Buffer.isBuffer(buf) && buf.length > 12
    && buf.subarray(0, 4).toString("latin1") === "RIFF"
    && buf.subarray(8, 12).toString("latin1") === "WEBP";
}

/** data:image/(jpeg|png|webp);base64 → { buffer, ext, contentType } with metadata stripped, or { error }. */
export function decodeProductImage(dataUrl) {
  const m = DATA_URL_RE.exec(String(dataUrl || "").trim());
  if (!m) return { error: "This photo is not a supported image. Upload a JPG, PNG or WebP photo." };
  const raw = Buffer.from(m[2].replace(/\s/g, ""), "base64");
  if (!raw.length) return { error: "This photo is empty. Choose the photo again." };
  if (raw.length > PRODUCT_IMAGE_MAX_BYTES) {
    return { error: "This photo is larger than 5 MB. Upload a smaller JPG, PNG or WebP." };
  }
  const kind = m[1].toLowerCase();
  if (kind === "png") {
    const clean = stripPngMetadata(raw);
    if (!clean) return { error: "This PNG photo could not be read. Upload a clear JPG or PNG." };
    return { buffer: clean, ext: "png", contentType: "image/png" };
  }
  if (kind === "webp") {
    if (!isWebp(raw)) return { error: "This WebP photo could not be read. Upload a clear JPG or PNG." };
    return { buffer: raw, ext: "webp", contentType: "image/webp" };
  }
  const clean = stripJpegMetadata(raw);
  if (!clean) return { error: "This JPG photo could not be read. Upload a clear JPG or PNG." };
  return { buffer: clean, ext: "jpg", contentType: "image/jpeg" };
}

export function productImagePath(slug, buffer, ext) {
  const hash = crypto.createHash("sha256").update(buffer).digest("hex").slice(0, 16);
  return `${PRODUCT_IMAGE_PREFIX}/${safeSlug(slug)}/${hash}.${ext}`;
}

function isAlreadyExists(error) {
  const status = Number(error?.statusCode || error?.status);
  return status === 409 || /already exists|duplicate/i.test(String(error?.message || ""));
}

/**
 * Upload one decoded image and return its public URL.
 * @param {object} client supabase client (service role)
 */
export async function uploadProductImage(client, { slug, buffer, ext, contentType }) {
  if (!client?.storage?.from) return { error: "Photo storage is not available on the server." };
  const path = productImagePath(slug, buffer, ext);
  const bucket = client.storage.from(PRODUCT_IMAGE_BUCKET);
  const up = await bucket.upload(path, buffer, { contentType, upsert: false, cacheControl: "31536000" });
  if (up?.error && !isAlreadyExists(up.error)) {
    return { error: `Photo storage rejected the upload: ${up.error.message || "unknown error"}` };
  }
  const url = bucket.getPublicUrl(path)?.data?.publicUrl || "";
  if (!/^https:\/\//i.test(url)) return { error: "Photo storage did not return a public link." };
  return { url, path };
}

function parseJsonish(value, fallback) {
  if (value == null || value === "") return fallback;
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

/**
 * Replace every inline data: image in an admin item (image, imageGallery, media) with a Storage URL.
 * Returns { item, uploaded, failures } — failures: [{ index, message }] (1-based gallery position).
 * The input item is not mutated.
 */
export async function replaceInlineImagesWithStorageUrls(client, item, { slug } = {}) {
  if (!item || typeof item !== "object") return { item, uploaded: 0, failures: [] };
  const next = { ...item };
  const folder = safeSlug(slug || item.slug || item.shortName || item.name || item.title);
  const cache = new Map();
  const failures = [];
  let uploaded = 0;

  const convert = async (value, index) => {
    if (!isDataUrl(value)) return value;
    if (cache.has(value)) return cache.get(value);
    const decoded = decodeProductImage(value);
    if (decoded.error) {
      failures.push({ index, message: decoded.error });
      return value;
    }
    const result = await uploadProductImage(client, { slug: folder, ...decoded });
    if (result.error) {
      failures.push({ index, message: result.error });
      return value;
    }
    uploaded += 1;
    cache.set(value, result.url);
    return result.url;
  };

  const galleryWasString = typeof next.imageGallery === "string";
  const gallery = parseJsonish(next.imageGallery, []);
  if (Array.isArray(gallery)) {
    const converted = [];
    for (let i = 0; i < gallery.length; i += 1) converted.push(await convert(gallery[i], i + 1));
    next.imageGallery = galleryWasString || next.imageGallery == null ? JSON.stringify(converted) : converted;
  }

  if (isDataUrl(next.image)) {
    // The cover is usually gallery photo 1; report it under that position instead of twice.
    const galleryIndex = Array.isArray(gallery) ? gallery.indexOf(next.image) : -1;
    next.image = await convert(next.image, galleryIndex >= 0 ? galleryIndex + 1 : 1);
  }

  if (Array.isArray(next.media)) {
    const media = [];
    for (let i = 0; i < next.media.length; i += 1) {
      const entry = next.media[i];
      if (typeof entry === "string") media.push(await convert(entry, i + 1));
      else if (entry && typeof entry === "object" && isDataUrl(entry.url)) media.push({ ...entry, url: await convert(entry.url, i + 1) });
      else media.push(entry);
    }
    next.media = media;
  }

  const uniqueFailures = failures.filter(
    (failure, i) => failures.findIndex((f) => f.index === failure.index && f.message === failure.message) === i
  );
  return { item: next, uploaded, failures: uniqueFailures };
}

/** Remove inline data: images from a stored row copy (extra_content.rawItem) so the DB keeps URLs only. */
export function dropInlineImagesFromRawItem(rawItem, urlGallery) {
  if (!rawItem || typeof rawItem !== "object") return rawItem;
  const copy = { ...rawItem };
  const urls = Array.isArray(urlGallery) ? urlGallery.filter((u) => typeof u === "string" && !isDataUrl(u)) : [];
  if ("imageGallery" in copy) {
    const wasString = typeof copy.imageGallery === "string";
    const rawGallery = parseJsonish(copy.imageGallery, []);
    const rawHasInline = Array.isArray(rawGallery) && rawGallery.some(isDataUrl);
    // Only rewrite when the stored copy holds inline photos; otherwise keep it exactly as sent.
    if (rawHasInline) copy.imageGallery = wasString ? JSON.stringify(urls) : urls;
  }
  if (isDataUrl(copy.image)) copy.image = urls[0] || "";
  if (Array.isArray(copy.media)) {
    copy.media = copy.media
      .map((entry) => (typeof entry === "string" ? entry : entry?.url))
      .filter((url) => typeof url === "string" && url && !isDataUrl(url))
      .map((url) => ({ url, kind: "image" }));
  }
  return copy;
}
