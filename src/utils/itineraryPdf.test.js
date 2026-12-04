import { test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { buildItineraryPdf, itineraryFileName, pdfText, slugifyName } from "./itineraryPdf.js";

// Sample content only (invented), used to prove the PDF is real and paginates.
const sample = (days = 2) => ({
  kicker: "Sample trek",
  title: "Sample Fort Trek",
  subtitle: "Sample Village | 1 Day",
  stats: [{ label: "Duration", value: "1 Day" }, { label: "Price", value: "From ₹1,299" }],
  sections: [
    { heading: "About", paragraphs: ["A sample paragraph. ✅ with emoji and **markdown**."] },
    { heading: "Itinerary", days: Array.from({ length: days }, (_, d) => ({ title: `Day ${d + 1}`, rows: Array.from({ length: 14 }, (_, r) => ({ time: `0${r % 9}:00 AM`, text: `Sample activity ${r + 1} on day ${d + 1}, with enough words to wrap onto a second line in the PDF layout.` })) })) },
    { heading: "Inclusions & Exclusions", columns: [{ heading: "Included", bullets: ["Sample meal", "Sample guide"] }, { heading: "Not included", bullets: ["Sample extras"] }] },
  ],
});

test("file name is <slug>-itinerary.pdf", () => {
  assert.equal(itineraryFileName("Kalsubai Peak Trek"), "kalsubai-peak-trek-itinerary.pdf");
  assert.equal(slugifyName("  Café & Camp!! "), "cafe-camp");
  assert.equal(itineraryFileName(""), "trip-itinerary.pdf");
});

test("pdfText strips emoji/markup and writes the rupee sign as Rs.", () => {
  assert.equal(pdfText("✅ Pickup → Base ₹1,299 **bold**<br>next"), "Pickup -> Base Rs. 1,299 bold\nnext");
});

test("builds a valid multi-page A4 PDF", async () => {
  const doc = await buildItineraryPdf(sample(3));
  const bytes = Buffer.from(doc.output("arraybuffer"));
  assert.equal(bytes.subarray(0, 5).toString("latin1"), "%PDF-");
  assert.ok(bytes.subarray(-8).toString("latin1").includes("%%EOF"));
  assert.ok(doc.getNumberOfPages() >= 2, "long itinerary should flow onto more than one page");
  assert.ok(bytes.length > 3000);
});

test("a model with only a title still produces a PDF", async () => {
  const doc = await buildItineraryPdf({ title: "Only a title" });
  assert.equal(doc.getNumberOfPages(), 1);
});
