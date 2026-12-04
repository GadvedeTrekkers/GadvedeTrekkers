/**
 * Customer-facing labels for payment-registration statuses (shared by the backend status lookup, the status page and
 * the emails). The DB / admin keep the raw values pending_verification | verified | rejected; customers see
 * "Pending verification" | "Confirmed" | "Not confirmed".
 */
export const STATUS_PAGE_PATH = "/registration-status";
export const REFERENCE_RE = /^GTP-\d{6}-[A-HJ-NP-Z2-9]{5}$/;

export const CUSTOMER_REGISTRATION_STATUS = {
  pending_verification: {
    label: "Pending verification",
    tone: "pending",
    message: "We have received your payment details. Our team will check the payment with the bank and confirm your seat.",
  },
  verified: {
    label: "Confirmed",
    tone: "confirmed",
    message: "Your payment has been verified and your registration is confirmed.",
  },
  rejected: {
    label: "Not confirmed",
    tone: "rejected",
    message: "We could not confirm this registration. Please WhatsApp or call us on 9856112727 with your reference number.",
  },
};

export function customerStatus(status) {
  return CUSTOMER_REGISTRATION_STATUS[status] || CUSTOMER_REGISTRATION_STATUS.pending_verification;
}

/** Normalises what the customer typed: " gtp-261204-smwae " → "GTP-261204-SMWAE". */
export function normalizeReference(value) {
  return String(value ?? "").replace(/\s+/g, "").toUpperCase().slice(0, 20);
}
