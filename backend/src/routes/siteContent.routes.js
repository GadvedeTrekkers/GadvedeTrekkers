/* global Buffer */
import express from "express";
import crypto from "crypto";
import requireAdminJWT from "../middleware/requireAdminJWT.js";
import { stripJpegMetadata } from "../utils/jpegStrip.js";
import { PUBLIC_BUCKET } from "../services/businessProfile.js";
import { SITE_CONTENT_KEYS, canEditSiteContent, isFilled, sectionFor, validateContent } from "../../../shared/siteContent.js";

/** Hero photos: JPEG only (the admin editor compresses first), public bucket site-images/hero/, never overwritten or deleted. */
export const HERO_IMAGE_MAX_BYTES = 2 * 1024 * 1024;
export const HERO_IMAGE_PREFIX = "hero/slide-";

export function decodeHeroImage(dataUrl) {
  const m = /^data:image\/(jpe?g);base64,([A-Za-z0-9+/=\s]+)$/.exec(String(dataUrl || ""));
  if (!m) return { error: "Upload a JPEG photo (the editor converts PNG or WebP first)." };
  const raw = Buffer.from(m[2].replace(/\s/g, ""), "base64");
  if (raw.length > HERO_IMAGE_MAX_BYTES) return { error: "Photo must be under 2 MB after compression." };
  const clean = stripJpegMetadata(raw);
  if (!clean) return { error: "The photo could not be read. Please upload a clear JPG." };
  return { buffer: clean, ext: "jpg", contentType: "image/jpeg" };
}

/**
 * Site Content (Pratik t129u) — admin-managed copy for the public site, with draft → publish.
 *   GET  /api/site-content                     public. { key: content } for PUBLISHED sections only. Cacheable (60 s).
 *   GET  /api/site-content/admin               admin JWT, Super Admin / Admin. Every section: draft, published, who/when.
 *   PUT  /api/site-content/admin/:key          admin JWT, Super Admin / Admin. Body { content }. Validated; saves the DRAFT only.
 *   POST /api/site-content/admin/:key/publish  admin JWT, Super Admin / Admin. Copies the saved draft to published.
 *   POST /api/site-content/admin/:key/hide     admin JWT, Super Admin / Admin. Takes the section off the site (draft is kept).
 * Every write is audited to activity_logs (action SITE_CONTENT_*). If the audit write fails the change is reverted and 500
 * is returned (fail closed). There is deliberately no delete route and no export.
 * Storage: public.site_content (migration 023). `db` = async factory returning a supabase client.
 */
const TABLE = "site_content";

export function createSiteContentRouter({ db, log = (m) => console.log(m) } = {}) {
  const router = express.Router();
  const getDb = db ?? (async () => (await import("../config/supabaseAdminClient.js")).default);

  const requireEditor = (req, res, next) => (canEditSiteContent(req.admin)
    ? next()
    : res.status(403).json({ success: false, error: "Only Super Admin or Admin can change site content" }));
  const requireKnownKey = (req, res, next) => (sectionFor(req.params.key)
    ? next()
    : res.status(404).json({ success: false, error: "Unknown section" }));

  async function readRow(client, key) {
    const { data, error } = await client.from(TABLE).select("*").eq("key", key).maybeSingle();
    if (error) throw new Error("read failed");
    return data ? JSON.parse(JSON.stringify(data)) : null; // a copy, so a later revert restores the real old row
  }

  async function audit(client, req, action, label, details) {
    const { error } = await client.from("activity_logs").insert([{
      action, action_label: label, module: "site_content", severity: "info",
      performed_by: String(req.admin?.username ?? "unknown"),
      details: JSON.stringify({ ...details, role: req.admin?.role ?? null }),
    }]);
    return !error;
  }

  /** Write `patch` to the row, audit it, and put the old row back if the audit fails. */
  async function writeAudited(client, req, key, patch, action, label, details) {
    const before = await readRow(client, key);
    const row = { key, ...(before ? { draft: before.draft ?? null, published: before.published ?? null } : { draft: null, published: null }), ...patch };
    const { error: upErr } = await client.from(TABLE).upsert([row], { onConflict: "key" });
    if (upErr) return { status: 500, error: "Could not save (has migration 023 been run?)" };
    if (!(await audit(client, req, action, label, { key, ...details }))) {
      if (before) await client.from(TABLE).upsert([before], { onConflict: "key" });
      else await client.from(TABLE).upsert([{ key, draft: null, published: null, updated_by: "revert", updated_at: new Date().toISOString() }], { onConflict: "key" });
      log(`site-content: audit write failed — ${key} change reverted`);
      return { status: 500, error: "Audit log failed; change reverted" };
    }
    return { row: await readRow(client, key) };
  }

  const view = (key, row) => ({
    key,
    draft: row?.draft ?? null,
    published: row?.published ?? null,
    updatedAt: row?.updated_at ?? null, updatedBy: row?.updated_by ?? null,
    publishedAt: row?.published_at ?? null, publishedBy: row?.published_by ?? null,
    hasUnpublishedChanges: JSON.stringify(row?.draft ?? null) !== JSON.stringify(row?.published ?? null),
  });

  const publicUrl = (client, path) => {
    try { return client.storage.from(PUBLIC_BUCKET).getPublicUrl(path)?.data?.publicUrl || ""; } catch { return ""; }
  };

  /**
   * POST /api/site-content/admin/image
   * Admin JWT, Super Admin / Admin. Body { dataUrl } (JPEG data URL from compressImageToJpeg).
   * Stores the file in the public site-images bucket under hero/ and returns the public URL only.
   * The photo is never written into site_content (that row stores the URL). No overwrite, no delete.
   */
  router.post("/admin/image", requireAdminJWT, requireEditor, async (req, res) => {
    const img = decodeHeroImage(req.body?.dataUrl);
    if (img.error) return res.status(400).json({ success: false, error: img.error });
    let client;
    try { client = await getDb(); } catch { return res.status(500).json({ success: false, error: "Database unavailable" }); }
    if (!client?.storage?.from) return res.status(500).json({ success: false, error: "Storage is not available" });
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    const path = `${HERO_IMAGE_PREFIX}${stamp}-${crypto.randomBytes(5).toString("hex")}.${img.ext}`;
    const up = await client.storage.from(PUBLIC_BUCKET).upload(path, img.buffer, { contentType: img.contentType, upsert: false, cacheControl: "31536000" });
    if (up?.error) return res.status(500).json({ success: false, error: "Upload failed" });
    const url = publicUrl(client, path);
    log(`site-content: hero image uploaded by ${String(req.admin?.username ?? "unknown")} (${path})`);
    res.status(201).json({ success: true, data: { path, url, bytes: img.buffer.length } });
  });

  router.get("/", async (req, res) => {
    const out = {};
    try {
      const client = await getDb();
      const { data, error } = await client.from(TABLE).select("key, published");
      if (!error && Array.isArray(data)) {
        for (const r of data) {
          if (!SITE_CONTENT_KEYS.includes(r.key) || !isFilled(r.key, r.published)) continue;
          const { content } = validateContent(r.key, r.published); // re-clean on the way out (defence in depth)
          if (isFilled(r.key, content)) out[r.key] = content;
        }
      }
    } catch { /* empty = nothing shown */ }
    res.set("Cache-Control", "public, max-age=60");
    res.json({ success: true, data: out });
  });

  router.get("/admin", requireAdminJWT, requireEditor, async (req, res) => {
    let client;
    try { client = await getDb(); } catch { return res.status(500).json({ success: false, error: "Database unavailable" }); }
    const { data, error } = await client.from(TABLE).select("*");
    if (error) return res.status(500).json({ success: false, error: "Could not load site content (has migration 023 been run?)" });
    const byKey = new Map((data || []).map((r) => [r.key, r]));
    res.set("Cache-Control", "no-store");
    res.json({ success: true, data: SITE_CONTENT_KEYS.map((k) => view(k, byKey.get(k))) });
  });

  router.put("/admin/:key", requireAdminJWT, requireEditor, requireKnownKey, async (req, res) => {
    const { key } = req.params;
    const { errors, content } = validateContent(key, req.body?.content);
    if (Object.keys(errors).length) return res.status(400).json({ success: false, error: "Please fix the highlighted fields", errors });
    let client;
    try { client = await getDb(); } catch { return res.status(500).json({ success: false, error: "Database unavailable" }); }
    const by = String(req.admin?.username ?? "unknown");
    const r = await writeAudited(client, req, key, { draft: content, updated_by: by, updated_at: new Date().toISOString() },
      "SITE_CONTENT_DRAFT", `Site content draft saved: ${sectionFor(key).label}`, { filled: isFilled(key, content) });
    if (r.error) return res.status(r.status).json({ success: false, error: r.error });
    log(`site-content: draft ${key} saved by ${by}`);
    res.json({ success: true, data: view(key, r.row) });
  });

  router.post("/admin/:key/publish", requireAdminJWT, requireEditor, requireKnownKey, async (req, res) => {
    const { key } = req.params;
    let client;
    try { client = await getDb(); } catch { return res.status(500).json({ success: false, error: "Database unavailable" }); }
    let row;
    try { row = await readRow(client, key); } catch { return res.status(500).json({ success: false, error: "Could not read the draft" }); }
    const { errors, content } = validateContent(key, row?.draft);
    if (!row?.draft || !isFilled(key, content)) return res.status(400).json({ success: false, error: "Save some content before publishing" });
    if (Object.keys(errors).length) return res.status(400).json({ success: false, error: "The draft has errors; fix and save it first", errors });
    const by = String(req.admin?.username ?? "unknown");
    const r = await writeAudited(client, req, key, { published: content, published_by: by, published_at: new Date().toISOString() },
      "SITE_CONTENT_PUBLISH", `Site content published: ${sectionFor(key).label}`, { wasPublished: Boolean(row?.published) });
    if (r.error) return res.status(r.status).json({ success: false, error: r.error });
    log(`site-content: ${key} published by ${by}`);
    res.json({ success: true, data: view(key, r.row) });
  });

  router.post("/admin/:key/hide", requireAdminJWT, requireEditor, requireKnownKey, async (req, res) => {
    const { key } = req.params;
    let client;
    try { client = await getDb(); } catch { return res.status(500).json({ success: false, error: "Database unavailable" }); }
    const by = String(req.admin?.username ?? "unknown");
    const r = await writeAudited(client, req, key, { published: null, published_by: by, published_at: new Date().toISOString() },
      "SITE_CONTENT_HIDE", `Site content hidden from the site: ${sectionFor(key).label}`, {});
    if (r.error) return res.status(r.status).json({ success: false, error: r.error });
    log(`site-content: ${key} hidden by ${by}`);
    res.json({ success: true, data: view(key, r.row) });
  });

  return router;
}

export default createSiteContentRouter;
