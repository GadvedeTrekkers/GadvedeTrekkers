import fs from "fs";
import path from "path";
import express from "express";
import jwt from "jsonwebtoken";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/** Fake Supabase: products table + Storage, with optional injected failures. */
const fake = vi.hoisted(() => {
  const state = { products: [], objects: new Map(), storageFail: false, upsertError: null, seq: 0 };
  const from = (name) => {
    const filters = [];
    let op = "select";
    let payload = null;
    const rows = () => (name === "products" ? state.products : []).filter((r) => filters.every(([c, v]) => String(r[c]) === String(v)));
    const run = () => {
      if (op === "upsert") {
        if (state.upsertError) return { data: null, error: state.upsertError };
        const hit = state.products.find((r) => r.slug === payload.slug);
        if (hit) { Object.assign(hit, payload); return { data: hit, error: null }; }
        const row = { id: `p-${++state.seq}`, ...payload };
        state.products.push(row);
        return { data: row, error: null };
      }
      if (op === "delete") return { data: null, error: null };
      return { data: rows(), error: null };
    };
    const q = {
      select: () => q,
      order: () => q,
      eq: (c, v) => { filters.push([c, v]); return q; },
      in: () => q,
      delete: () => { op = "delete"; return q; },
      insert: () => q,
      upsert: (p) => { op = "upsert"; payload = p; return q; },
      single: async () => { const r = run(); return { data: Array.isArray(r.data) ? r.data[0] ?? null : r.data, error: r.error }; },
      maybeSingle: async () => { const r = run(); return { data: Array.isArray(r.data) ? r.data[0] ?? null : r.data, error: r.error }; },
      then: (res, rej) => Promise.resolve(run()).then(res, rej),
    };
    return q;
  };
  const storage = {
    from: (bucket) => ({
      upload: async (p, buf) => {
        if (state.storageFail) return { error: { message: "storage down", statusCode: 503 } };
        state.objects.set(`${bucket}/${p}`, buf);
        return { data: { path: p }, error: null };
      },
      getPublicUrl: (p) => ({ data: { publicUrl: `https://fake.supabase.co/storage/v1/object/public/${bucket}/${p}` } }),
    }),
  };
  return { state, client: { from, storage } };
});

vi.mock("../config/supabaseAdminClient.js", () => ({ default: fake.client }));
vi.mock("../config/supabasePublicClient.js", () => ({ default: fake.client }));

const { listen } = await import("./support/fakeSupabase.js");
const productsRoutes = (await import("../routes/products.routes.js")).default;

const SECRET = "camping-gallery-test-secret";
const token = () => jwt.sign({ username: "admin", role: "Admin" }, SECRET, { expiresIn: "5m" });

const PHOTO_DIR = "/workspace/gadvede-brd/alibag-beach-camping";
const dataUrls = Array.from({ length: 10 }, (_, i) => {
  const buf = fs.readFileSync(path.join(PHOTO_DIR, `alibag-beach-camping-${String(i + 1).padStart(2, "0")}.jpg`));
  return `data:image/jpeg;base64,${buf.toString("base64")}`;
});

let base;
beforeAll(async () => {
  process.env.JWT_SECRET = SECRET;
  const app = express();
  app.use(express.json({ limit: "10mb" }));
  app.use("/api/products", productsRoutes);
  base = (await listen(app)).url;
});

beforeEach(() => {
  fake.state.products = [];
  fake.state.objects = new Map();
  fake.state.storageFail = false;
  fake.state.upsertError = null;
});

async function call(pathname, { method = "GET", body, auth = true } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (auth) headers.Authorization = `Bearer ${token()}`;
  const res = await fetch(`${base}${pathname}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => null);
  return { status: res.status, json };
}

const campingItem = (gallery) => ({
  id: "temp",
  slug: "alibag-beach-camping",
  name: "New Year Special Alibag Beach Camping",
  shortName: "New Year Special Alibag Beach Camping",
  location: "Alibaug, Maharashtra",
  price: 1800,
  duration: "Overnight",
  image: gallery[0] || "",
  imageGallery: JSON.stringify(gallery),
  active: true,
});

describe("POST /api/products/admin/image", () => {
  it("requires an admin JWT", async () => {
    const res = await call("/api/products/admin/image", { method: "POST", body: { dataUrl: dataUrls[0] }, auth: false });
    expect(res.status).toBe(401);
  });

  it("uploads each of the 10 Alibag photos to site-images/products/<slug>/ and returns https URLs", async () => {
    const urls = [];
    for (const dataUrl of dataUrls) {
      const res = await call("/api/products/admin/image", { method: "POST", body: { dataUrl, slug: "alibag-beach-camping" } });
      expect(res.status).toBe(201);
      expect(res.json.data.url).toMatch(/\/site-images\/products\/alibag-beach-camping\/[0-9a-f]{16}\.jpg$/);
      urls.push(res.json.data.url);
    }
    expect(new Set(urls).size).toBe(10);
    expect(fake.state.objects.size).toBe(10);
  });

  it("rejects a non-image with a field error for the gallery", async () => {
    const res = await call("/api/products/admin/image", { method: "POST", body: { dataUrl: "data:text/plain;base64,QQ==" } });
    expect(res.status).toBe(400);
    expect(res.json.errors.imageGallery[0]).toMatch(/not a supported image/);
  });

  it("returns 502 with a gallery field error when Storage fails", async () => {
    fake.state.storageFail = true;
    const res = await call("/api/products/admin/image", { method: "POST", body: { dataUrl: dataUrls[0], slug: "x" } });
    expect(res.status).toBe(502);
    expect(res.json.errors.imageGallery[0]).toMatch(/could not be uploaded to storage/);
  });
});

describe("camping save round-trip", () => {
  it("upload 10 photos → save → reopen (admin list) → public page all show the 10 Storage URLs, no base64 in DB", async () => {
    const urls = [];
    for (const dataUrl of dataUrls) {
      const up = await call("/api/products/admin/image", { method: "POST", body: { dataUrl, slug: "alibag-beach-camping" } });
      urls.push(up.json.data.url);
    }

    const save = await call("/api/products/admin/upsert", { method: "POST", body: { storageKey: "gt_camping", item: campingItem(urls) } });
    expect(save.status).toBe(200);
    expect(JSON.parse(save.json.data.imageGallery)).toEqual(urls);

    const row = fake.state.products.find((r) => r.slug === "alibag-beach-camping");
    expect(row.gallery).toEqual(urls);
    expect(row.primary_image_url).toBe(urls[0]);
    expect(JSON.stringify(row)).not.toContain("data:image");

    const adminList = await call("/api/products/admin/list?storageKey=gt_camping");
    const adminItem = adminList.json.data.find((p) => p.slug === "alibag-beach-camping");
    expect(JSON.parse(adminItem.imageGallery)).toEqual(urls);

    const publicPage = await call("/api/products/alibag-beach-camping", { auth: false });
    expect(publicPage.status).toBe(200);
    expect(JSON.parse(publicPage.json.data.imageGallery)).toEqual(urls);
    expect(publicPage.json.data.image).toBe(urls[0]);
  });

  it("an old admin bundle that still sends base64: the server moves the photos to Storage before writing the row", async () => {
    const save = await call("/api/products/admin/upsert", {
      method: "POST",
      body: { storageKey: "gt_camping", item: campingItem(dataUrls.slice(0, 5)) },
    });
    expect(save.status).toBe(200);
    const row = fake.state.products[0];
    expect(row.gallery).toHaveLength(5);
    row.gallery.forEach((url) => expect(url).toMatch(/^https:\/\/fake\.supabase\.co\/storage\/v1\/object\/public\/site-images\/products\/alibag-beach-camping\//));
    expect(JSON.stringify(row)).not.toContain("data:image");
    expect(fake.state.objects.size).toBe(5);
    expect(JSON.parse(save.json.data.imageGallery)).toEqual(row.gallery);
  });

  it("if Storage fails for an inline photo, the listing is NOT saved and the gallery field is named", async () => {
    fake.state.storageFail = true;
    const save = await call("/api/products/admin/upsert", {
      method: "POST",
      body: { storageKey: "gt_camping", item: campingItem(dataUrls.slice(0, 3)) },
    });
    expect(save.status).toBe(400);
    expect(save.json.success).toBe(false);
    expect(save.json.errors.imageGallery.length).toBe(3);
    expect(save.json.error).toMatch(/not saved/);
    expect(fake.state.products).toHaveLength(0);
  });

  it("a database statement timeout is reported as a failure that names the gallery, not a success", async () => {
    fake.state.upsertError = { message: "canceling statement due to statement timeout" };
    const save = await call("/api/products/admin/upsert", {
      method: "POST",
      body: { storageKey: "gt_camping", item: campingItem(["https://fake.supabase.co/a.jpg"]) },
    });
    expect(save.status).toBe(504);
    expect(save.json.errors.imageGallery[0]).toMatch(/took too long/);
  });

  it("editing other fields keeps existing Storage gallery URLs unchanged", async () => {
    const urls = ["https://fake.supabase.co/storage/v1/object/public/site-images/products/alibag-beach-camping/a.jpg"];
    await call("/api/products/admin/upsert", { method: "POST", body: { storageKey: "gt_camping", item: campingItem(urls) } });
    const again = await call("/api/products/admin/upsert", {
      method: "POST",
      body: { storageKey: "gt_camping", item: { ...campingItem(urls), price: 1900 } },
    });
    expect(again.status).toBe(200);
    expect(fake.state.products[0].gallery).toEqual(urls);
    expect(Number(fake.state.products[0].base_price)).toBe(1900);
  });
});
