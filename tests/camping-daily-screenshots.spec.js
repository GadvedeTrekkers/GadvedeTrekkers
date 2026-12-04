import { expect, test } from "@playwright/test";
import path from "node:path";
import { mkdirSync } from "node:fs";


const CAMP = {
  id: "f7ab261d-2bbc-42b4-b6cb-d6ba038dba32",
  active: true,
  name: "Alibaug Beach Camping",
  shortName: "Alibaug Camping",
  slug: "alibaug-camping",
  type: "Beach",
  location: "Alibaug, Maharashtra",
  duration: "Overnight",
  price: 1000,
  originalPrice: 1200,
  productType: "camping",
  availability: "Available",
  availabilityMode: "daily",
  availableFrom: "2026-12-02",
  availableUntil: "2027-03-31",
  dailyCapacity: "",
  trekDateBatches: "[]",
  nextDates: "[]",
  imageGallery: "[]",
  description: "Beach camping near Nagaon, with dinner, breakfast and a bonfire.",
  overview: "Stay by the beach at Alibaug. Pick any date in the open window.",
};

function createFakeJwt() {
  const encode = (value) => btoa(JSON.stringify(value));
  const header = encode({ alg: "none", typ: "JWT" });
  const payload = encode({
    exp: Math.floor(Date.now() / 1000) + 60 * 60,
    username: "admin",
    role: "Super Admin",
  });
  return `${header}.${payload}.signature`;
}

async function mockApis(page) {
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = request.url();
    let pathname = "";
    try {
      pathname = new URL(url).pathname;
    } catch {
      pathname = "";
    }
    if (!pathname.startsWith("/api/")) {
      await route.continue();
      return;
    }
    if (url.includes("/api/products/admin/list")) {
      const storageKey = new URL(url).searchParams.get("storageKey");
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ data: storageKey === "gt_camping" ? [CAMP] : [] }),
      });
      return;
    }
    if (pathname.endsWith("/api/products/alibaug-camping") || pathname.endsWith("/products/alibaug-camping")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: CAMP }),
      });
      return;
    }
    if (pathname.endsWith("/api/products") && url.includes("type=camping")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: [CAMP] }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ success: true, data: [] }),
    });
  });
}

async function signInAdmin(page) {
  await page.addInitScript((fakeToken) => {
    const user = JSON.stringify({ name: "Admin", username: "admin", role: "Super Admin" });
    localStorage.setItem("gt_admin", "true");
    localStorage.setItem("gt_admin_token", fakeToken);
    localStorage.setItem("gt_user", user);
    sessionStorage.setItem("gt_admin", "true");
    sessionStorage.setItem("gt_admin_token", fakeToken);
    sessionStorage.setItem("gt_user", user);
  }, createFakeJwt());
}

// Screenshots go to Playwright's per-test output folder (test-results/…), never a machine-specific path.
async function shot(page, testInfo, name) {
  const file = testInfo.outputPath(name);
  mkdirSync(path.dirname(file), { recursive: true });
  await page.screenshot({ path: file, fullPage: true });
  return file;
}

test("admin camping form and public date picker screenshots", async ({ page }, testInfo) => {
  const project = testInfo.project.name;
  const suffix = project.includes("mobile") ? "mobile" : "desktop";

  await signInAdmin(page);
  await mockApis(page);

  await page.goto("/admin/camping", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("1 item")).toBeVisible({ timeout: 30000 });
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(page.getByRole("heading", { name: /Edit Camping/i })).toBeVisible();
  await expect(page.getByText("Date availability", { exact: true })).toBeVisible();

  const modeField = page.locator("div.col-md-12").filter({ has: page.getByText("Date availability", { exact: true }) });
  await modeField.locator("select").selectOption("daily");
  await page.locator("div.col-md-4").filter({ has: page.getByText("Available from", { exact: true }) }).locator("input[type='date']").fill("2026-12-02");
  await page.locator("div.col-md-4").filter({ has: page.getByText("Available until", { exact: true }) }).locator("input[type='date']").fill("2027-03-31");
  await page.getByText("Date availability", { exact: true }).scrollIntoViewIfNeeded();
  await shot(page, testInfo, `admin-daily-availability-${suffix}.png`);

  await page.goto("/camping/alibaug-camping", { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("camp-stay-date")).toBeVisible({ timeout: 30000 });
  await expect(page.getByText(/Available every day until/i)).toBeVisible();
  await page.getByTestId("camp-stay-date").fill("2026-12-15");
  await page.getByTestId("camp-stay-date").scrollIntoViewIfNeeded();
  await shot(page, testInfo, `public-date-picker-${suffix}.png`);
});
