/**
 * Meta Pixel verification against a production `vite preview` build.
 * Run via scripts/verify-meta-pixel.sh (sets META_PIXEL_VERIFY=1 and the preview URL).
 * Never POSTs to the live API or Supabase: mutating calls are mocked or aborted here.
 */
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const PIXEL_ID = String(process.env.VITE_META_PIXEL_ID || "1817261619392837").trim();
const API_BASE = String(process.env.VITE_API_BASE_URL || "http://127.0.0.1:4199").replace(/\/$/, "");
const LOG_DIR = process.env.META_PIXEL_LOG_DIR || "/workspace/gadvede-notes/meta-pixel";
const TREK_SLUG = "harishchandragad-trek";
const TREK_NAME = "Harishchandragad Trek";

const FBEVENTS_STUB = `
(function () {
  var q = (window.fbq && window.fbq.queue) ? window.fbq.queue.slice() : [];
  function send(name, data) {
    var id = window.__gtPixelId || "";
    var params = "id=" + encodeURIComponent(id) + "&ev=" + encodeURIComponent(name);
    if (data && typeof data === "object") {
      try { params += "&cd=" + encodeURIComponent(JSON.stringify(data)); } catch (e) {}
    }
    var url = "https://www.facebook.com/tr?" + params + "&noscript=1";
    if (typeof fetch === "function") fetch(url, { mode: "no-cors", keepalive: true }).catch(function () {});
    else { var i = new Image(); i.src = url; }
  }
  function call(cmd, a, b) {
    if (cmd === "init") window.__gtPixelId = a;
    if (cmd === "track") send(a, b);
  }
  var fbq = function () { call.apply(null, arguments); };
  fbq.callMethod = call;
  fbq.push = fbq;
  fbq.loaded = true;
  fbq.version = "2.0";
  fbq.queue = [];
  fbq.disablePushState = window.fbq && window.fbq.disablePushState;
  window.fbq = fbq;
  window._fbq = fbq;
  q.forEach(function (args) { call.apply(null, args); });
})();
`;

function parsePixelHit(request) {
  const url = request.url();
  let ev = "";
  let id = "";
  let extra = {};
  try {
    const u = new URL(url);
    ev = u.searchParams.get("ev") || u.searchParams.get("event") || "";
    id = u.searchParams.get("id") || "";
    const cd = u.searchParams.get("cd");
    if (cd) {
      try { extra = JSON.parse(cd); } catch { extra = { cd }; }
    }
  } catch { /* ignore */ }
  const post = request.postData() || "";
  if ((!ev || !id) && post) {
    try {
      const body = new URLSearchParams(post);
      ev = ev || body.get("ev") || body.get("event") || "";
      id = id || body.get("id") || "";
    } catch { /* ignore */ }
  }
  const isScript = /connect\.facebook\.net/i.test(url) && /fbevents\.js/i.test(url);
  return {
    at: new Date().toISOString(),
    ev: isScript ? "(script_load)" : ev || "(unknown)",
    id: id || (isScript ? PIXEL_ID : ""),
    method: request.method(),
    url,
    extra,
    isScript,
  };
}

function isLiveWriteHost(url) {
  return /onrender\.com/i.test(url) || /supabase\.co/i.test(url) || /supabase\.in/i.test(url);
}

test("Meta Pixel fires PageView, ViewContent, Contact and Lead with the configured id", async ({ page }) => {
  test.skip(process.env.META_PIXEL_VERIFY !== "1", "Set META_PIXEL_VERIFY=1 and run scripts/verify-meta-pixel.sh");

  const hits = [];
  const blockedWrites = [];
  const mockedPosts = [];

  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = request.url();
    const method = request.method().toUpperCase();

    if (/connect\.facebook\.net/i.test(url) && /fbevents\.js/i.test(url)) {
      hits.push(parsePixelHit(request));
      return route.fulfill({ status: 200, contentType: "application/javascript", body: FBEVENTS_STUB });
    }
    if (/facebook\.com\/tr/i.test(url)) {
      hits.push(parsePixelHit(request));
      return route.fulfill({ status: 200, contentType: "image/gif", body: Buffer.from("GIF89a") });
    }

    const mutating = ["POST", "PUT", "PATCH", "DELETE"].includes(method);
    if (mutating && url.startsWith(API_BASE) && /\/api\/payment-registrations\/?(\?|$)/.test(url) && !url.includes("/events")) {
      mockedPosts.push({ method, url, at: new Date().toISOString() });
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: { reference: "TEST-LOCAL-0001", status: "pending_verification", eventName: TREK_NAME, batchDate: "2026-12-05" },
        }),
      });
    }
    if (mutating && (isLiveWriteHost(url) || url.startsWith(API_BASE))) {
      blockedWrites.push({ method, url });
      return route.abort("blockedbyclient");
    }

    if (method === "GET" && url.startsWith(API_BASE)) {
      const u = new URL(url);
      const p = u.pathname;
      if (p === "/api/settings/contact") {
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: { whatsappNumber: "919856112727" } }) });
      }
      if (p === "/api/site-content") {
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: {} }) });
      }
      if (p === "/api/settings/profile/public") {
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: { companyName: "Gadvede Trekkers" } }) });
      }
      if (p === "/api/payment-registrations/events") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            success: true,
            data: [{
              slug: TREK_SLUG,
              name: TREK_NAME,
              type: "trek",
              typeLabel: "Trek",
              optionKind: "departure",
              priceOptions: [{ key: "Pune", label: "From Pune", price: 1399, pricingUnit: "person", perLabel: "/person" }],
              dates: [{ value: "2026-12-05", date: "2026-12-05", label: "Sat, 5 Dec 2026", city: "Pune" }],
              pickupsByOption: { Pune: ["Fergusson College Main Gate, FC Road (09:00 PM)", "I will reach directly / other (mention in notes)"] },
            }],
          }),
        });
      }
      if (p === `/api/products/${TREK_SLUG}` || p === "/api/products/" + encodeURIComponent(TREK_SLUG)) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            success: true,
            data: {
              slug: TREK_SLUG,
              name: TREK_NAME,
              productType: "trek",
              location: "Ahmednagar",
              duration: "1 Night / 1 Day",
              price: 1399,
              description: "A Western Ghats night trek used only for local Pixel verification.",
              image: "/favicon.ico",
              active: true,
            },
          }),
        });
      }
      if (p === "/api/products") {
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: [] }) });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: null }) });
    }

    if (isLiveWriteHost(url)) {
      // Read-only live/Supabase traffic is not needed; keep the preview self-contained.
      return route.abort("blockedbyclient");
    }
    return route.continue();
  });

  const eventHits = () => hits.filter((h) => !h.isScript && h.ev && h.ev !== "(unknown)");
  const of = (name) => eventHits().filter((h) => h.ev === name);

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect.poll(() => of("PageView").length, { timeout: 10000 }).toBeGreaterThanOrEqual(1);
  const pageViewsAfterHome = of("PageView").length;
  await page.waitForTimeout(800);
  expect(of("PageView").length, "home must not send a second PageView").toBe(pageViewsAfterHome);

  // In-app SPA navigation (not a full reload) must send another PageView.
  const treksLink = page.locator("footer a[href='/treks']");
  await expect(treksLink).toBeVisible({ timeout: 10000 });
  await treksLink.click();
  await expect.poll(() => of("PageView").length, { timeout: 10000 }).toBeGreaterThan(pageViewsAfterHome);
  const pageViewsAfterTreks = of("PageView").length;

  await page.goto(`/treks/${TREK_SLUG}`, { waitUntil: "domcontentloaded" });
  await expect.poll(() => of("PageView").length, { timeout: 10000 }).toBeGreaterThan(pageViewsAfterTreks);
  const pageViewsAfterTrek = of("PageView").length;
  await expect.poll(() => of("ViewContent").length, { timeout: 8000 }).toBeGreaterThanOrEqual(1);
  await page.waitForTimeout(600);
  expect(of("PageView").length, "trek page must not double PageView").toBe(pageViewsAfterTrek);
  expect(of("ViewContent").every((h) => h.id === PIXEL_ID)).toBeTruthy();

  const wa = page.locator("a.gt-wa-fab, a[data-wa-placement='floating']").first();
  await expect(wa).toBeVisible({ timeout: 10000 });
  // Prevent leaving the preview, but leave the WhatsApp href intact so click tracking still classifies it.
  await page.evaluate(() => {
    document.addEventListener("click", (event) => {
      const anchor = event.target?.closest?.("a[href]");
      if (!anchor) return;
      const href = String(anchor.getAttribute("href") || "").toLowerCase();
      if (href.includes("wa.me/") || href.includes("whatsapp")) event.preventDefault();
    }, true);
  });
  await wa.click();
  await expect.poll(() => of("Contact").length, { timeout: 8000 }).toBeGreaterThanOrEqual(1);

  await page.goto("/payment-registration", { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("preg-event")).toBeEnabled({ timeout: 10000 });
  await page.getByTestId("preg-event").selectOption(TREK_SLUG);
  await page.getByRole("radio", { name: /From Pune/ }).check();
  await page.getByTestId("preg-date").selectOption("2026-12-05");
  await page.getByTestId("preg-pickup").selectOption("Fergusson College Main Gate, FC Road (09:00 PM)");
  await page.getByLabel("Full name").fill("Test Pixel User");
  await page.getByLabel("Mobile number").fill("9822011111");
  await page.getByLabel("Email").fill("pixel-test@example.com");
  await page.getByLabel("City").fill("Pune");
  await page.getByLabel("Age").fill("28");
  await page.getByLabel("Gender").selectOption("Male");
  await page.getByLabel("Emergency contact name").fill("Ravi Patil");
  await page.getByLabel("Emergency contact number").fill("9822022222");
  await page.getByLabel("Amount paid").fill("1399");
  await page.locator("label.preg-chip", { hasText: /^Cash$/ }).click();
  await page.getByLabel(/Receipt number/).fill("RCPT-PIXEL-1");
  await page.getByRole("checkbox", { name: /I confirm these details/ }).check();
  await page.getByRole("button", { name: "Submit payment details" }).click();
  await expect(page.getByTestId("preg-reference")).toHaveText("TEST-LOCAL-0001", { timeout: 10000 });
  await expect.poll(() => of("Lead").length, { timeout: 8000 }).toBeGreaterThanOrEqual(1);

  expect(blockedWrites, "no live POST/PUT/PATCH/DELETE should be attempted").toEqual([]);
  expect(mockedPosts.length).toBeGreaterThanOrEqual(1);
  for (const ev of ["PageView", "ViewContent", "Contact", "Lead"]) {
    const rows = of(ev);
    expect(rows.length, ev).toBeGreaterThanOrEqual(1);
    expect(rows.every((h) => h.id === PIXEL_ID), `${ev} id param`).toBeTruthy();
  }
  expect(hits.some((h) => h.isScript), "fbevents.js must be requested once the ID is set").toBeTruthy();

  fs.mkdirSync(LOG_DIR, { recursive: true });
  const summary = {
    generatedAt: new Date().toISOString(),
    timezoneNote: "ISO timestamps are UTC; convert to Asia/Calcutta (UTC+5:30) when reporting.",
    pixelId: PIXEL_ID,
    previewBaseUrl: process.env.META_PIXEL_BASE_URL || "http://127.0.0.1:4177",
    apiBaseMocked: API_BASE,
    liveMutatingRequestsBlocked: blockedWrites,
    mockedRegistrationPosts: mockedPosts.length,
    scriptLoads: hits.filter((h) => h.isScript).length,
    events: {
      PageView: { count: of("PageView").length, ids: [...new Set(of("PageView").map((h) => h.id))] },
      ViewContent: { count: of("ViewContent").length, ids: [...new Set(of("ViewContent").map((h) => h.id))], extra: of("ViewContent").map((h) => h.extra) },
      Contact: { count: of("Contact").length, ids: [...new Set(of("Contact").map((h) => h.id))] },
      Lead: { count: of("Lead").length, ids: [...new Set(of("Lead").map((h) => h.id))], extra: of("Lead").map((h) => h.extra) },
    },
    allHits: hits,
  };
  const logPath = path.join(LOG_DIR, "pixel-verification.json");
  fs.writeFileSync(logPath, JSON.stringify(summary, null, 2));
  const table = [
    "| Event | Fired | Count | id param | Notes |",
    "|-------|-------|-------|----------|-------|",
    `| PageView (home load) | ${of("PageView").length >= 1 ? "yes" : "NO"} | ${pageViewsAfterHome} | ${PIXEL_ID} | no duplicate on same path |`,
    `| PageView (SPA route change to /treks) | ${pageViewsAfterTreks > pageViewsAfterHome ? "yes" : "NO"} | ${pageViewsAfterTreks} total | ${PIXEL_ID} | in-app link click, not a full reload |`,
    `| PageView (trek detail) | ${pageViewsAfterTrek > pageViewsAfterTreks ? "yes" : "NO"} | ${pageViewsAfterTrek} total | ${PIXEL_ID} | additional PageView on detail |`,
    `| ViewContent (trek detail) | ${of("ViewContent").length ? "yes" : "NO"} | ${of("ViewContent").length} | ${PIXEL_ID} | after trackViewItem 1.5s settle |`,
    `| Contact (WhatsApp click) | ${of("Contact").length ? "yes" : "NO"} | ${of("Contact").length} | ${PIXEL_ID} | floating WhatsApp button |`,
    `| Lead (registration submit) | ${of("Lead").length ? "yes" : "NO"} | ${of("Lead").length} | ${PIXEL_ID} | POST mocked locally; reference TEST-LOCAL-0001 |`,
  ].join("\n");
  fs.writeFileSync(path.join(LOG_DIR, "pixel-verification.md"), `# Meta Pixel verification\n\n${table}\n\nFull request log: \`pixel-verification.json\`.\nRegistration POST was fulfilled locally and never sent to the live API.\n`);
  console.log(table);
  console.log("Wrote", logPath);
});
