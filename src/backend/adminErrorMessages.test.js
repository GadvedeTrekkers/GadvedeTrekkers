import { describe, expect, it } from "vitest";
import { validateAdminForm, validateOptionalUrl, validateTrekDates, validateImageGallery } from "./adminFormValidation.js";
import { mapAdminApiError, summariseFieldErrors, extractServerFieldErrors, normaliseFormKey } from "./adminErrorMessages.js";

const TOUR_FIELDS = [
  { key: "name", label: "Tour Name", type: "text", required: true },
  { key: "price", label: "Starting Price (₹)", type: "number", required: true },
  { key: "originalPrice", label: "Original Price (₹)", type: "number" },
  { key: "rating", label: "Rating (1-5)", type: "number" },
  { key: "itineraryPdfUrl", label: "Itinerary PDF URL", placeholder: "/itineraries/tour-name.pdf or https://..." },
  { key: "imageGallery", label: "Tour Banner Images", type: "imageGallery" },
  { key: "tourDateBatches", label: "Tour Dates & WhatsApp Group Links", type: "trekDates" },
  { key: "hubSlug", label: "Catalog hub", type: "select" },
  { key: "slug", label: "Slug" },
];

describe("validateOptionalUrl", () => {
  it("allows empty values and full https links", () => {
    expect(validateOptionalUrl("")).toBeNull();
    expect(validateOptionalUrl("https://chat.whatsapp.com/AbC")).toBeNull();
    expect(validateOptionalUrl("/itineraries/kalsubai.pdf", { allowPath: true })).toBeNull();
  });

  it("rejects partly typed URLs instead of ignoring them", () => {
    expect(validateOptionalUrl("wa.me/group")).toBe("incomplete");
    expect(validateOptionalUrl("www.example.com/itinerary")).toBe("incomplete");
    expect(validateOptionalUrl("http://")).toBe("incomplete");
    expect(validateOptionalUrl("https://")).toBe("incomplete");
  });
});

describe("validateAdminForm client rules", () => {
  it("requires fields and explains what to do", () => {
    const errors = validateAdminForm(TOUR_FIELDS, { name: "  ", price: "" });
    expect(errors.name[0]).toMatch(/Tour Name is required/);
    expect(errors.name[0]).toMatch(/Enter a value/);
    expect(errors.price[0]).toMatch(/required/);
  });

  it("rejects a negative price and an original price below the selling price", () => {
    const errors = validateAdminForm(TOUR_FIELDS, {
      name: "Vasota",
      price: "-50",
      originalPrice: "10",
    });
    expect(errors.price[0]).toMatch(/0 or more/);
    expect(errors.originalPrice).toBeUndefined();

    const compare = validateAdminForm(TOUR_FIELDS, {
      name: "Vasota",
      price: "9999",
      originalPrice: "10",
    });
    expect(compare.originalPrice[0]).toMatch(/higher than or equal to Price/);
  });

  it("keeps ratings inside the labelled 1–5 range", () => {
    const errors = validateAdminForm(TOUR_FIELDS, { name: "Vasota", price: 1800, rating: 8 });
    expect(errors.rating[0]).toMatch(/between 1 and 5/);
  });

  it("flags end-before-start and past dates on create, and incomplete WhatsApp links", () => {
    const errors = validateAdminForm(
      TOUR_FIELDS,
      {
        name: "Hari",
        price: 1800,
        tourDateBatches: [
          { date: "2020-01-15", endDate: "2020-01-10", whatsappGroupLink: "wa.me/group" },
        ],
      },
      { allowPastDates: false, today: "2026-12-04" }
    );
    expect(errors.tourDateBatches).toEqual([
      "Batch 1: the start date is in the past. Choose today or a future date, or remove this batch.",
      "Batch 1: the end date is before the start date. Choose an end date on or after the start date, or clear the end date.",
      "Batch 1: the WhatsApp link is incomplete. Paste the full group link starting with https://, or leave it blank — this field is optional.",
    ]);
  });

  it("allows existing past dates when editing, but still rejects end before start", () => {
    const errors = validateAdminForm(
      TOUR_FIELDS,
      {
        name: "Hari",
        price: 1800,
        tourDateBatches: [{ date: "2020-01-15", endDate: "2020-01-10", whatsappGroupLink: "" }],
      },
      { allowPastDates: true, today: "2026-12-04" }
    );
    expect(errors.tourDateBatches).toEqual([
      "Batch 1: the end date is before the start date. Choose an end date on or after the start date, or clear the end date.",
    ]);
  });

  it("does not treat an empty WhatsApp link as an error", () => {
    const issues = validateTrekDates(
      [{ date: "2027-03-27", whatsappGroupLink: "" }],
      { allowPastDates: false, today: "2026-12-04" }
    );
    expect(issues).toEqual([]);
  });

  it("rejects a partial itinerary URL and an oversized or non-image gallery item", () => {
    const errors = validateAdminForm(TOUR_FIELDS, {
      name: "Hari",
      price: 1800,
      itineraryPdfUrl: "www.example.com/itinerary",
      imageGallery: JSON.stringify(["data:application/pdf;base64,AAAA"]),
    });
    expect(errors.itineraryPdfUrl[0]).toMatch(/incomplete/);
    expect(errors.itineraryPdfUrl[0]).toMatch(/https:\/\//);
    expect(errors.imageGallery[0]).toMatch(/not a supported photo type/);
  });

  it("accepts a site-path itinerary and a compressed jpeg data URL", () => {
    const errors = validateAdminForm(TOUR_FIELDS, {
      name: "Hari",
      price: 1800,
      itineraryPdfUrl: "/itineraries/hari.pdf",
      imageGallery: JSON.stringify(["data:image/jpeg;base64,QQ=="]),
    });
    expect(errors.itineraryPdfUrl).toBeUndefined();
    expect(errors.imageGallery).toBeUndefined();
  });
});

describe("summariseFieldErrors", () => {
  it("names the offending fields for the toast", () => {
    const errors = {
      price: ["Price must be 0 or more."],
      tourDateBatches: ["Batch 1: the start date is in the past. Choose today or a future date, or remove this batch."],
    };
    expect(summariseFieldErrors(errors, TOUR_FIELDS)).toBe("Please fix 2 fields: Starting Price, Start date");
  });

  it("uses a singular wording for one field", () => {
    expect(summariseFieldErrors({ name: ["required"] }, TOUR_FIELDS)).toBe("Please fix 1 field: Tour Name");
  });
});

describe("mapAdminApiError", () => {
  it("maps a 400 body with field names onto form keys", () => {
    const mapped = mapAdminApiError(
      {
        status: 400,
        message: "Please fix the highlighted fields.",
        payload: { success: false, error: "Please fix the highlighted fields.", errors: { price: "Must be a positive number." } },
      },
      TOUR_FIELDS
    );
    expect(mapped.fieldErrors.price).toEqual(["Must be a positive number."]);
    expect(mapped.message).toBe("Please fix 1 field: Starting Price");
  });

  it("maps 401/403 to a sign-in prompt", () => {
    const expired = mapAdminApiError({ status: 401, message: "Unauthorized", payload: { success: false, error: "Invalid or expired token" } }, TOUR_FIELDS);
    expect(expired.signIn).toBe(true);
    expect(expired.message).toMatch(/sign in again/i);
    const forbidden = mapAdminApiError({ status: 403, message: "Forbidden" }, TOUR_FIELDS);
    expect(forbidden.signIn).toBe(true);
  });

  it("maps 409 and unique-constraint text to the name and slug fields", () => {
    const mapped = mapAdminApiError(
      { status: 409, message: "duplicate key value violates unique constraint", payload: { success: false, error: "duplicate key value violates unique constraint \"products_slug_key\"" } },
      TOUR_FIELDS
    );
    expect(mapped.fieldErrors.slug[0]).toMatch(/already exists/);
    expect(mapped.fieldErrors.name[0]).toMatch(/already exists/);
    expect(mapped.message).toMatch(/already exists/);
  });

  it("maps 413 to the gallery field", () => {
    const mapped = mapAdminApiError({ status: 413, message: "Payload Too Large" }, TOUR_FIELDS);
    expect(mapped.fieldErrors.imageGallery[0]).toMatch(/too large/);
    expect(mapped.message).toMatch(/photos/);
  });

  it("maps network and 5xx failures to a next step, without leaking raw stack traces", () => {
    const network = mapAdminApiError({ name: "TypeError", message: "Failed to fetch" }, TOUR_FIELDS);
    expect(network.message).toMatch(/offline|could not be reached/i);
    expect(network.message).not.toMatch(/TypeError/);

    const server = mapAdminApiError({ status: 500, message: "column product_batches.price does not exist", payload: { success: false, error: "Internal server error" } }, TOUR_FIELDS);
    expect(server.message).toMatch(/could not save this listing/i);
    expect(server.message).toMatch(/try again/i);
  });

  it("maps unknown catalog hub onto the hub field", () => {
    const mapped = mapAdminApiError(
      { status: 400, message: "Unknown catalog hub", payload: { success: false, error: "Unknown catalog hub" } },
      TOUR_FIELDS
    );
    expect(mapped.fieldErrors.hubSlug[0]).toMatch(/catalog hub/);
  });

  it("keeps the friendly quota message", () => {
    const error = new Error("The quota has been exceeded.");
    error.name = "QuotaExceededError";
    error.code = 22;
    const mapped = mapAdminApiError(error, TOUR_FIELDS);
    expect(mapped.message).toMatch(/out of space for cached photos/i);
    expect(mapped.message).not.toMatch(/quota has been exceeded/i);
  });

  it("normalises snake_case server field names", () => {
    expect(normaliseFormKey("hub_slug")).toBe("hubSlug");
    expect(extractServerFieldErrors({ errors: { itinerary_pdf_url: "Invalid URL" } }, TOUR_FIELDS).itineraryPdfUrl).toEqual(["Invalid URL"]);
  });
});

describe("validateImageGallery", () => {
  it("accepts http image links and rejects a non-image data URL", () => {
    expect(validateImageGallery(JSON.stringify(["https://cdn.example.com/camp.jpg"]))).toEqual([]);
    expect(validateImageGallery(["data:text/plain;base64,QQ=="])[0]).toMatch(/supported photo type/);
  });
});
