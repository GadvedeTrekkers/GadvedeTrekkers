/* global process */
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import jwt from "jsonwebtoken";
import { fakeDb, listen } from "./support/fakeSupabase.js";
import createSiteContentRouter from "../routes/siteContent.routes.js";
import { SITE_CONTENT_SECTIONS, safeLink, validateContent } from "../../../shared/siteContent.js";
import { hasExif } from "../utils/jpegStrip.js";
import { PUBLIC_BUCKET } from "../services/businessProfile.js";

const SECRET = "test-jwt-secret-for-site-content-0123456789";
beforeAll(() => { process.env.JWT_SECRET = SECRET; });
const tok = (role) => jwt.sign({ username: `user_${role.replace(/\s/g, "")}`, role }, SECRET, { expiresIn: "5m" });

const servers = [];
afterEach(async () => { while (servers.length) await servers.pop().close(); });
function jpegWithExif() {
  const app1Body = Buffer.concat([Buffer.from("Exif\0\0", "latin1"), Buffer.from("GPS-LAT-18.52-LON-73.85", "latin1")]);
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1]), Buffer.from([(app1Body.length + 2) >> 8, (app1Body.length + 2) & 255]), app1Body]);
  const app0Body = Buffer.from("JFIF\0\x01\x01\0\0\x01\0\x01\0\0", "latin1");
  const app0 = Buffer.concat([Buffer.from([0xff, 0xe0, 0, app0Body.length + 2]), app0Body]);
  const sos = Buffer.from([0xff, 0xda, 0, 2, 0x12, 0x34, 0xff, 0xd9]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app0, app1, sos]);
}
function withStorage(db) {
  const objects = new Map();
  db.objects = objects;
  db.storage = {
    from: (bucket) => ({
      upload: async (path, buf, opts) => {
        const key = `${bucket}/${path}`;
        if (objects.has(key)) return { error: { message: "exists" } };
        objects.set(key, { buf, opts });
        return { data: { path }, error: null };
      },
      getPublicUrl: (path) => ({ data: { publicUrl: `https://cdn.example.test/site-images/${path}` } }),
    }),
  };
  return db;
}
async function mk(extra = {}) {
  const db = withStorage(fakeDb({ site_content: [], activity_logs: [], ...extra }));
  const app = express();
  app.use(express.json({ limit: "10mb" }));
  app.use("/api/site-content", createSiteContentRouter({ db: async () => db, log: () => {} }));
  const srv = await listen(app); servers.push(srv);
  return { url: srv.url, db };
}
const call = (url, method, path, role, body) => fetch(`${url}/api/site-content${path}`, {
  method, headers: { "Content-Type": "application/json", ...(role ? { Authorization: `Bearer ${tok(role)}` } : {}) },
  body: body ? JSON.stringify(body) : undefined,
});
const publicData = async (url) => (await (await fetch(`${url}/api/site-content`)).json()).data;
const STATS = { items: [{ value: "120+", label: "Treks run" }] };

describe("site content (t129u)", () => {
  it("public GET is empty by default and cacheable — nothing has a built-in value", async () => {
    const { url } = await mk();
    const r = await fetch(`${url}/api/site-content`);
    expect(r.status).toBe(200);
    expect((await r.json()).data).toEqual({});
    expect(r.headers.get("cache-control")).toMatch(/max-age=60/);
  });

  it("only Super Admin / Admin can read the admin view or write", async () => {
    const { url } = await mk();
    expect((await call(url, "GET", "/admin")).status).toBe(401);
    expect((await call(url, "PUT", "/admin/home.stats", null, { content: STATS })).status).toBe(401);
    for (const role of ["Operations", "Trek Leader", "Vendor", "Customer", "Management", ""]) {
      expect((await call(url, "PUT", "/admin/home.stats", role, { content: STATS })).status, role).toBe(role ? 403 : 401);
      if (role) expect((await call(url, "GET", "/admin", role)).status, role).toBe(403);
    }
    expect((await call(url, "PUT", "/admin/home.stats", "Admin", { content: STATS })).status).toBe(200);
    expect((await call(url, "PUT", "/admin/home.stats", "Super Admin", { content: STATS })).status).toBe(200);
    const list = (await (await call(url, "GET", "/admin", "Admin")).json()).data;
    expect(list.map((s) => s.key)).toEqual(SITE_CONTENT_SECTIONS.map((s) => s.key));
  });

  it("a saved draft is NOT public until published; publish and hide are audited; hide keeps the draft", async () => {
    const { url, db } = await mk();
    expect((await call(url, "PUT", "/admin/home.stats", "Admin", { content: STATS })).status).toBe(200);
    expect(await publicData(url)).toEqual({});
    expect(db.tables.activity_logs.at(-1)).toMatchObject({ action: "SITE_CONTENT_DRAFT", module: "site_content", performed_by: "user_Admin" });

    const pub = await call(url, "POST", "/admin/home.stats/publish", "Admin");
    expect(pub.status).toBe(200);
    expect(await publicData(url)).toEqual({ "home.stats": STATS });
    expect(db.tables.activity_logs.at(-1).action).toBe("SITE_CONTENT_PUBLISH");

    // editing the draft does not change the live copy
    await call(url, "PUT", "/admin/home.stats", "Admin", { content: { items: [{ value: "1", label: "x" }] } });
    expect(await publicData(url)).toEqual({ "home.stats": STATS });
    const v = (await (await call(url, "GET", "/admin", "Admin")).json()).data.find((s) => s.key === "home.stats");
    expect(v.hasUnpublishedChanges).toBe(true);

    expect((await call(url, "POST", "/admin/home.stats/hide", "Admin")).status).toBe(200);
    expect(await publicData(url)).toEqual({});
    expect(db.tables.site_content[0].draft.items[0].value).toBe("1");
    expect(db.tables.activity_logs.at(-1).action).toBe("SITE_CONTENT_HIDE");
  });

  it("validates: unknown key 404, bad links / missing required fields 400, cannot publish an empty draft", async () => {
    const { url } = await mk();
    expect((await call(url, "PUT", "/admin/not.a.key", "Admin", { content: {} })).status).toBe(404);
    const bad = await call(url, "PUT", "/admin/home.cta", "Admin", { content: { title: "Go", buttonLink: "javascript:alert(1)" } });
    expect(bad.status).toBe(400);
    expect((await bad.json()).errors.buttonLink).toBeTruthy();
    expect((await call(url, "PUT", "/admin/home.stats", "Admin", { content: { items: [{ value: "5" }] } })).status).toBe(400);
    expect((await call(url, "POST", "/admin/pages.faq/publish", "Admin")).status).toBe(400);
    expect((await call(url, "PUT", "/admin/pages.faq", "Admin", { content: { title: "", items: [] } })).status).toBe(200);
    expect((await call(url, "POST", "/admin/pages.faq/publish", "Admin")).status).toBe(400);
  });

  it("reverts when the audit write fails (fail closed)", async () => {
    const { url, db } = await mk();
    await call(url, "PUT", "/admin/home.stats", "Admin", { content: STATS });
    await call(url, "POST", "/admin/home.stats/publish", "Admin");
    const orig = db.from;
    db.from = (n) => { const q = orig(n); if (n === "activity_logs") q.insert = () => ({ then: (res) => res({ data: null, error: { message: "down" } }) }); return q; };
    expect((await call(url, "POST", "/admin/home.stats/hide", "Admin")).status).toBe(500);
    expect((await call(url, "PUT", "/admin/site.footer", "Admin", { content: { about: "New" } })).status).toBe(500);
    db.from = orig;
    expect(await publicData(url)).toEqual({ "home.stats": STATS });
    expect(db.tables.site_content.find((r) => r.key === "site.footer")?.draft ?? null).toBeNull();
  });

  it("has no delete route and no export route", async () => {
    const { url } = await mk();
    expect((await call(url, "DELETE", "/admin/home.stats", "Super Admin")).status).toBe(404);
    expect((await call(url, "GET", "/admin/export", "Super Admin")).status).toBe(404);
  });

  it("public output is re-cleaned and ignores unknown keys", async () => {
    const { url } = await mk({ site_content: [
      { key: "home.cta", published: { title: "Hi", buttonLink: "javascript:x", extra: "<script>" } },
      { key: "secret.thing", published: { a: 1 } },
    ] });
    expect(await publicData(url)).toEqual({ "home.cta": { title: "Hi", subtitle: "", buttonLabel: "", buttonLink: "", whatsappLabel: "" } });
  });

  it("schema helpers", () => {
    expect(safeLink("/treks").ok).toBe(true);
    expect(safeLink("https://www.gadvede.com/x").ok).toBe(true);
    for (const v of ["http://x.com", "javascript:alert(1)", "//evil.com", "data:text/html,1"]) expect(safeLink(v).ok, v).toBe(false);
    const { content } = validateContent("pages.faq", { title: " FAQ ", items: [{ question: "Q?", answer: "A" }, { question: "", answer: "" }] });
    expect(content).toEqual({ title: "FAQ", metaDescription: "", intro: "", items: [{ question: "Q?", answer: "A" }] });
  });
});


describe("hero photo upload (t158u)", () => {
  const jpegUrl = () => `data:image/jpeg;base64,${jpegWithExif().toString("base64")}`;

  it("only Super Admin / Admin can upload, and the file goes to site-images/hero/ as a JPEG URL", async () => {
    const { url, db } = await mk();
    expect((await call(url, "POST", "/admin/image", null, { dataUrl: jpegUrl() })).status).toBe(401);
    expect((await call(url, "POST", "/admin/image", "Trek Leader", { dataUrl: jpegUrl() })).status).toBe(403);
    const r = await call(url, "POST", "/admin/image", "Admin", { dataUrl: jpegUrl() });
    expect(r.status).toBe(201);
    const data = (await r.json()).data;
    expect(data.path).toMatch(/^hero\/slide-\d{8}-[0-9a-f]{10}\.jpg$/);
    expect(data.url).toBe(`https://cdn.example.test/site-images/${data.path}`);
    const saved = db.objects.get(`${PUBLIC_BUCKET}/${data.path}`);
    expect(saved.opts.upsert).toBe(false);
    expect(hasExif(saved.buf)).toBe(false);
  });

  it("rejects PNG, corrupt files and data URLs that are not JPEG", async () => {
    const { url } = await mk();
    expect((await call(url, "POST", "/admin/image", "Admin", { dataUrl: "data:image/png;base64,AAAA" })).status).toBe(400);
    expect((await call(url, "POST", "/admin/image", "Admin", { dataUrl: "data:image/svg+xml;base64,PHN2Zz4=" })).status).toBe(400);
    expect((await call(url, "POST", "/admin/image", "Admin", { dataUrl: "data:image/jpeg;base64,AAAA" })).status).toBe(400);
  });

  it("a hero draft can store the uploaded URL but never a data: image; there is no delete route", async () => {
    const { url, db } = await mk();
    const up = await (await call(url, "POST", "/admin/image", "Admin", { dataUrl: jpegUrl() })).json();
    const slide = { headline: "Trek the Sahyadris", accent: "this weekend", image: up.data.url, alt: "A misty fort", objectPosition: "50% 40%", ctaLabel: "Explore treks", ctaLink: "/treks" };
    const saved = await call(url, "PUT", "/admin/home.hero", "Admin", { content: { slides: [slide] } });
    expect(saved.status).toBe(200);
    const draft = db.tables.site_content.find((r) => r.key === "home.hero").draft;
    expect(draft.slides[0].image).toBe(up.data.url);
    expect(JSON.stringify(draft)).not.toMatch(/data:image/);

    const bad = await call(url, "PUT", "/admin/home.hero", "Admin", { content: { slides: [{ headline: "X", image: jpegUrl() }] } });
    expect(bad.status).toBe(400);
    expect((await bad.json()).errors["slides.0.image"]).toBeTruthy();

    expect((await call(url, "DELETE", "/admin/image", "Super Admin")).status).toBe(404);
  });
});
