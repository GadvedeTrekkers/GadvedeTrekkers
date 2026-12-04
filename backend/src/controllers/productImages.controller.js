import supabaseAdmin from "../config/supabaseAdminClient.js";
import { decodeProductImage, safeSlug, uploadProductImage } from "../utils/productImageStorage.js";

/**
 * POST /api/products/admin/image
 * Admin JWT. Body { dataUrl, slug?, storageKey? }.
 * Stores one gallery photo in the public site-images bucket under products/<slug>/ and returns the public URL.
 * The admin form keeps only that URL, so product rows never carry base64 photos.
 */
export async function uploadAdminProductImage(req, res) {
  const decoded = decodeProductImage(req.body?.dataUrl);
  if (decoded.error) {
    return res.status(400).json({
      success: false,
      error: decoded.error,
      errors: { imageGallery: [decoded.error] },
    });
  }

  const slug = safeSlug(req.body?.slug);
  const result = await uploadProductImage(supabaseAdmin, { slug, ...decoded });
  if (result.error) {
    const message = `The photo could not be uploaded to storage. ${result.error} Please try again.`;
    return res.status(502).json({ success: false, error: message, errors: { imageGallery: [message] } });
  }

  console.log(`product image uploaded by ${String(req.admin?.username ?? "unknown")} (${result.path})`);
  return res.status(201).json({ success: true, data: { url: result.url, path: result.path, bytes: decoded.buffer.length } });
}
