/* Customer status lookup + "Registration confirmed" email on admin verify. Mocked transports only — nothing is sent. */
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import express from "express";
import jwt from "jsonwebtoken";
import { createPaymentRegistrationsRouter } from "../routes/paymentRegistrations.routes.js";
import { fakeRegistrationDb } from "./support/fakeRegistrationDb.js";
import { listen } from "./support/fakeSupabase.js";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-only-secret";
import {
  buildStatusChangeEmail,
  businessNotifyRecipients,
  missingMailerVars,
  sendRegistrationEmails,
  sendStatusChangeEmail,
} from "../services/registrationEmail.js";

const ENV = { GMAIL_USER: "sender@example.test", GMAIL_APP_PASSWORD: "x" };
const ROW = {
  id: "r1", reference: "GTP-261204-SMWAE", status: "verified", event_name: "Harishchandragad Trek",
  price_option: "Pune", price_option_label: "From Pune", batch_date: "2026-12-05", batch_label: "Sat, 5 Dec 2026",
  pickup_point: "Fergusson College Main Gate", full_name: "Asha <b>Patil</b>", email: "asha@example.com",
  mobile: "9822011111", whatsapp: "9822011111", utr: "23467899543339", participants_count: 1,
  amount_paid: 1399, total_amount: 1399, created_at: "2026-12-04T08:33:18Z", verified_at: "2026-12-04T08:42:47Z",
};
const mockTx = () => ({ sendMail: vi.fn(async () => ({ messageId: "m1" })) });

describe("business notification recipients (admin-configurable)", () => {
  it("prefers Profile Setup Transactions → Booking confirmation → support email, then env", () => {
    const profile = { emails: { transactions: "txn@example.test", bookingConfirmation: "book@example.test" }, contact: { supportEmail: "help@example.test" } };
    expect(businessNotifyRecipients(profile, { ADMIN_NOTIFY_EMAIL: "env@example.test" })).toEqual({ recipients: ["txn@example.test"], source: "profile.emails.transactions" });
    expect(businessNotifyRecipients({ emails: { bookingConfirmation: "book@example.test" } }, {})).toEqual({ recipients: ["book@example.test"], source: "profile.emails.bookingConfirmation" });
    expect(businessNotifyRecipients({ contact: { supportEmail: "help@example.test" } }, {})).toEqual({ recipients: ["help@example.test"], source: "profile.contact.supportEmail" });
    expect(businessNotifyRecipients(null, { ADMIN_NOTIFY_EMAIL: "env@example.test" })).toEqual({ recipients: ["env@example.test"], source: "env.ADMIN_NOTIFY_EMAIL" });
    expect(businessNotifyRecipients({}, {})).toEqual({ recipients: [], source: "none" });
  });
  it("sends the business notice to the Profile Setup email", async () => {
    const tx = mockTx();
    const out = await sendRegistrationEmails(ROW, { env: ENV, transporter: tx, log: () => {}, profile: { emails: { transactions: "ops@example.test" } } });
    expect(out).toEqual({ customer: "sent", admin: "sent" });
    expect(tx.sendMail.mock.calls[1][0].to).toEqual(["ops@example.test"]);
  });
  it("logs the missing Gmail env var NAMES and that the business notice is off", async () => {
    const log = vi.fn();
    await sendRegistrationEmails(ROW, { env: { GMAIL_USER: "x@example.test" }, transporter: mockTx(), log });
    const logged = log.mock.calls.flat().join("\n");
    expect(missingMailerVars({ GMAIL_USER: "x" })).toEqual(["GMAIL_APP_PASSWORD"]);
    expect(logged).toContain("GMAIL_APP_PASSWORD");
    expect(logged).toContain("business notice off");
    expect(logged).toContain("Profile Setup");
    expect(logged).not.toContain("x@example.test");
  });
});

describe("Registration confirmed email", () => {
  it("says Confirmed, links the status page and escapes input", () => {
    const m = buildStatusChangeEmail(ROW);
    expect(m.subject).toBe("Registration confirmed – GTP-261204-SMWAE – Harishchandragad Trek");
    expect(m.text).toContain("Status: Confirmed");
    expect(m.text).toContain("https://www.gadvede.com/registration-status");
    expect(m.html).not.toContain("<b>Patil</b>");
  });
  it("sends only to the customer and skips when Gmail is not configured", async () => {
    const tx = mockTx();
    expect(await sendStatusChangeEmail(ROW, { env: ENV, transporter: tx, log: () => {} })).toEqual({ customer: "sent" });
    expect(tx.sendMail.mock.calls[0][0].to).toBe("asha@example.com");
    const log = vi.fn();
    expect(await sendStatusChangeEmail(ROW, { env: {}, transporter: tx, log })).toEqual({ customer: "skipped" });
    expect(log.mock.calls[0][0]).toMatch(/GMAIL_USER and GMAIL_APP_PASSWORD/);
    expect(await sendStatusChangeEmail({ ...ROW, status: "rejected" }, { env: ENV, transporter: tx })).toEqual({ customer: "skipped" });
  });
});

describe("POST /api/payment-registrations/status (public lookup)", () => {
  let srv; let db; const statusMails = [];
  const token = () => jwt.sign({ username: "admin", role: "Super Admin" }, process.env.JWT_SECRET, { expiresIn: "1h" });
  beforeAll(async () => {
    db = fakeRegistrationDb();
    db.tables.payment_registrations.push(
      { ...ROW, status: "verified" },
      { ...ROW, id: "r2", reference: "GTP-261204-UH42L", status: "pending_verification", email: "other@example.com", mobile: "9822099999", whatsapp: "9822099999" },
    );
    const app = express();
    app.use(express.json());
    app.use("/api/payment-registrations", createPaymentRegistrationsRouter({
      db: async () => db, listEvents: async () => [], log: () => {}, sendEmails: async () => {},
      sendStatusEmail: async (row) => { statusMails.push(row.reference); },
    }));
    srv = await listen(app);
  });
  afterAll(() => srv.close());
  const lookup = (body) => fetch(`${srv.url}/api/payment-registrations/status`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

  it("returns the live status with reference + mobile (any format)", async () => {
    for (const contact of ["9822011111", "+91 98220 11111", "09822011111"]) {
      const r = await lookup({ reference: " gtp-261204-smwae ", contact });
      expect(r.status).toBe(200);
      const { data } = await r.json();
      expect(data.status).toBe("verified");
      expect(data.statusLabel).toBe("Confirmed");
      expect(data.eventName).toBe("Harishchandragad Trek");
    }
  });
  it("accepts the email used on the form (case-insensitive)", async () => {
    const { data } = await (await lookup({ reference: "GTP-261204-SMWAE", contact: "ASHA@example.com" })).json();
    expect(data.statusLabel).toBe("Confirmed");
  });
  it("never returns contact details, UTR, screenshot or admin note", async () => {
    const { data } = await (await lookup({ reference: "GTP-261204-SMWAE", contact: "9822011111" })).json();
    for (const k of ["email", "mobile", "whatsapp", "utr", "screenshotPath", "adminNote", "fullName", "id"]) expect(data[k]).toBeUndefined();
  });
  it("gives the same 404 for a wrong contact and an unknown reference", async () => {
    const a = await lookup({ reference: "GTP-261204-SMWAE", contact: "9822099999" }); // other registrant's phone
    const b = await lookup({ reference: "GTP-261204-ZZZZZ", contact: "9822011111" });
    expect(a.status).toBe(404);
    expect(b.status).toBe(404);
    expect((await a.json()).error).toBe((await b.json()).error);
  });
  it("validates input with field errors", async () => {
    const r = await lookup({ reference: "abc", contact: "" });
    expect(r.status).toBe(400);
    const body = await r.json();
    expect(body.errors.reference).toBeTruthy();
    expect(body.errors.contact).toBeTruthy();
  });
  it("emails the customer once when admin changes the status to verified", async () => {
    const patch = (status) => fetch(`${srv.url}/api/payment-registrations/r2`, {
      method: "PATCH", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` }, body: JSON.stringify({ status }),
    });
    expect((await patch("verified")).status).toBe(200);
    await new Promise((r) => setTimeout(r, 20));
    expect(statusMails).toEqual(["GTP-261204-UH42L"]);
    await patch("verified");
    await new Promise((r) => setTimeout(r, 20));
    expect(statusMails).toEqual(["GTP-261204-UH42L"]);
    const { data } = await (await lookup({ reference: "GTP-261204-UH42L", contact: "other@example.com" })).json();
    expect(data.statusLabel).toBe("Confirmed");
  });
});
