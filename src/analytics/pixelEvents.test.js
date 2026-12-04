import test from "node:test";
import assert from "node:assert/strict";
import { PIXEL_EVENT, isValidPixelId } from "./pixelEvents.js";

test("accepts a 10–20 digit Meta Pixel ID and rejects empty or malformed values", () => {
  assert.equal(isValidPixelId("1817261619392837"), true);
  assert.equal(isValidPixelId(" 1817261619392837 "), true);
  assert.equal(isValidPixelId(""), false);
  assert.equal(isValidPixelId("   "), false);
  assert.equal(isValidPixelId("GTM-XXXX"), false);
  assert.equal(isValidPixelId("G-ABCDEF123"), false);
  assert.equal(isValidPixelId("123456789"), false); // 9 digits, too short
  assert.equal(isValidPixelId("123456789012345678901"), false); // 21 digits
});

test("maps registration, booking, enquiry, detail-view and contact events to Meta standard names", () => {
  assert.equal(PIXEL_EVENT.view_item, "ViewContent");
  assert.equal(PIXEL_EVENT.enquiry_submit, "Lead");
  assert.equal(PIXEL_EVENT.payment_registration_submit, "Lead");
  assert.equal(PIXEL_EVENT.booking_submit, "Lead");
  assert.equal(PIXEL_EVENT.whatsapp_click, "Contact");
  assert.equal(PIXEL_EVENT.phone_click, "Contact");
  assert.equal(PIXEL_EVENT.begin_checkout, undefined);
  assert.equal(PIXEL_EVENT.instagram_follow_click, undefined);
});
