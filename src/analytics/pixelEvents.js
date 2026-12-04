/**
 * Meta Pixel event names and ID checks. Kept free of browser/env access so unit tests can import it.
 * The Pixel ID itself is never stored here — it comes only from VITE_META_PIXEL_ID at build time.
 */
export const VALID_PIXEL_ID = /^\d{10,20}$/;

export function isValidPixelId(id) {
  return VALID_PIXEL_ID.test(String(id || "").trim());
}

/** GA4/GTM event name → Meta standard event. Unmapped names are not sent to the Pixel. */
export const PIXEL_EVENT = {
  view_item: "ViewContent",
  enquiry_submit: "Lead",
  payment_registration_submit: "Lead",
  booking_submit: "Lead",
  whatsapp_click: "Contact",
  phone_click: "Contact",
};
