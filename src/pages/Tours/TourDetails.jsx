import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { getTourDates } from "../../data/tourDatesStorage";
import { getAdminItems, normaliseItem } from "../../data/adminStorage";
import { createWhatsAppInquiryUrl } from "../../utils/leadActions";
import BookingCTA from "../../components/BookingCTA";
import PaidRegisterLink from "../../components/PaidRegisterLink";
import { buildBookingWhatsAppUrl } from "../../config/bookingConfig";
import { useSiteContent } from "../../config/siteContent";
import { productService } from "../../services/product.service";
import { downloadItineraryPdf, itineraryFileName } from "../../utils/itineraryPdf";
import { useSeo } from "../../seo/useSeo";
import { realRating } from "../../utils/rating";
import { trackViewItem } from "../../analytics/tracking";
import { useWhatsappTrip } from "../../hooks/useWhatsappTrip";
import InstagramFeed from "../../components/social/InstagramFeed";
import { buildProductPageSeo, productSeo } from "../../seo/publicSeo";
import NotFound from "../NotFound";
import { formatWhatsappDisplay, waUrl } from "../../config/whatsappSetting";
import {
  parseJsonValue,
  parseLineItems,
  parsePipeRows,
} from "../../utils/listingParsers";

const slugifyTourName = (value = "") =>
  String(value)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const groupItineraryByDay = (value = "") =>
  parsePipeRows(value).reduce((acc, [day, time, description]) => {
    if (!day) return acc;
    const existing = acc.find((item) => item.day === day);
    const nextEvent = { time: time || "", description: description || "" };
    if (existing) existing.events.push(nextEvent);
    else acc.push({ day, events: [nextEvent] });
    return acc;
  }, []);

function parseRowObjects(value = "", keys = []) {
  return parsePipeRows(value).map((parts) =>
    Object.fromEntries(keys.map((key, index) => [key, parts[index] || ""]))
  );
}

function TourDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [remoteTour, setRemoteTour] = useState(null);
  // true once the live catalogue lookup has finished, so an unknown slug shows the 404 page, not a flash of it while loading.
  const [lookupDone, setLookupDone] = useState(false);
  const previewRaw = typeof window !== "undefined" ? sessionStorage.getItem("gt_tour_preview") : null;
  const previewItem = parseJsonValue(previewRaw, null);
  const previewSlug = previewItem?.slug || slugifyTourName(previewItem?.name || "");
  const adminItem = getAdminItems("gt_tours").find((item) => (item.slug || slugifyTourName(item.name || "")) === id);
  // t129u: the tour comes only from the catalogue (API / admin / admin preview). No built-in tour data.
  const trustBadges = useSiteContent("site.trustBadges")?.items || [];

  const tour = useMemo(() => {
    const source = previewSlug === id ? previewItem : remoteTour || (adminItem ? normaliseItem(adminItem) : null);
    if (!source) return null;
    const gallery = parseJsonValue(source.imageGallery, [source.image].filter(Boolean)).filter(Boolean);
    return {
      ...source,
      image: gallery[0] || source.image,
      imageGallery: gallery,
    };
  }, [adminItem, id, previewItem, previewSlug, remoteTour]);

  const todayStr = new Date().toISOString().slice(0, 10);
  const upcomingDates = (
    parseJsonValue(tour?.tourDateBatches, []).length > 0
      ? parseJsonValue(tour?.tourDateBatches, [])
      : getTourDates(id)
  ).filter((d) => d.date >= todayStr);

  const [activeImage, setActiveImage] = useState(0);

  useEffect(() => {
    setRemoteTour(null);
    setLookupDone(false);
    if (!id || previewSlug === id) {
      setLookupDone(true);
      return;
    }
    let cancelled = false;

    const syncLocal = () => {
      const latestLocal = getAdminItems("gt_tours").find((item) => (item.slug || slugifyTourName(item.name || "")) === id);
      if (latestLocal) {
        setRemoteTour(normaliseItem(latestLocal));
      }
    };

    productService
      .getBySlug(id)
      .then((item) => {
        if (!cancelled && item) setRemoteTour(normaliseItem(item));
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLookupDone(true);
      });

    window.addEventListener("storage", syncLocal);
    return () => {
      cancelled = true;
      window.removeEventListener("storage", syncLocal);
    };
  }, [id, previewSlug]);

  const rating = realRating(tour);

  // "Download PDF": saves a real PDF file (never the browser print window). Pratik t144u.
  // `d` carries the parsed page data (it only exists once the tour has loaded; see `pdfData` below).
  const downloadItinerary = (d = {}) => {
    if (!tour) return;
    const { highlights = [], briefItinerary = [], delhiDates = [], hometownDates = [], pricingOptions = [], addOns = [], included = [], excluded = [], offers = [], itineraryDays = [], carryItems = [], travelInfo = [], paymentDetails = [], cancellationPolicy = [], policyNotes = [], faqs = [] } = d;
    const model = {
      title: tour.name,
      kicker: tour.subtitle || "",
      subtitle: [tour.state || tour.destinationLine, tour.duration].filter(Boolean).join("  |  "),
      stats: [
        { label: "Duration", value: tour.duration },
        { label: "Destination", value: tour.state || tour.destinationLine },
        { label: "Starting price", value: tour.price ? `₹${tour.price}` : "" },
        { label: "Rating", value: rating ? rating.label : "" },
      ],
      sections: [
        { heading: "About", paragraphs: String(tour.overview || "").split("\n\n").filter(Boolean) },
        { heading: "Key Highlights", bullets: highlights.map((h) => (h.desc ? `${h.title} - ${h.desc}` : h.title)) },
        { heading: "Brief Itinerary", pairs: briefItinerary.map((i) => ({ label: i.day, value: i.summary })) },
        { heading: "Pricing & Add-ons", pairs: [...pricingOptions.map((i) => ({ label: i.label, value: `₹${i.price}${i.desc ? ` - ${i.desc}` : ""}` })), ...addOns.map((i) => ({ label: `Add-on: ${i.label}`, value: `₹${i.price}` }))], paragraphs: tour.bookingNote ? [tour.bookingNote] : [] },
        { heading: "Group Departure Dates", pairs: [...delhiDates.map((i) => ({ label: `Delhi - ${i.month}`, value: i.dates })), ...hometownDates.map((i) => ({ label: `Mumbai/Pune - ${i.month}`, value: i.dates }))] },
        { heading: "Detailed Itinerary", days: itineraryDays.map((day) => ({ title: day.day, rows: day.events.map((ev) => ({ time: ev.time || "Plan", text: ev.description })) })) },
        { heading: "Inclusions & Exclusions", columns: [{ heading: "Included", bullets: included }, { heading: "Not included", bullets: excluded }].filter((c) => c.bullets.length) },
        { heading: "Offers & Discount Codes", bullets: tour.discountEnabled === false ? [] : offers.map((o) => `${o.code} - ${o.desc}`) },
        { heading: "Things to Carry", bullets: carryItems },
        { heading: "Travel Information", pairs: travelInfo.map((i) => ({ label: i.title, value: i.desc })) },
        { heading: "Payment Details", pairs: paymentDetails.map((i) => ({ label: i.label, value: i.value })) },
        { heading: "Cancellation & Refund Policy", bullets: cancellationPolicy },
        { heading: "Tour Policy", bullets: policyNotes },
        { heading: "FAQ", paragraphs: faqs.flatMap((f) => [`Q. ${f.question}`, f.answer]) },
      ],
    };
    downloadItineraryPdf(model, { filename: itineraryFileName(tour.slug || tour.name) })
      .catch(() => window.alert("Sorry, the PDF could not be created. Please try again or message us on WhatsApp."));
  };

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
    setActiveImage(0);
  }, [id]);

  useEffect(() => {
    if (!tour?.imageGallery?.length || tour.imageGallery.length < 2) return undefined;
    const timer = window.setInterval(() => {
      setActiveImage((prev) => (prev + 1) % tour.imageGallery.length);
    }, 3200);
    return () => window.clearInterval(timer);
  }, [tour?.imageGallery]);

  const pageSeo = useMemo(() => buildProductPageSeo({ section: "tours", slug: id, item: tour }), [id, tour]);
  useSeo(pageSeo);

  const viewItemKey = tour ? `${id}|${tour.name || ""}` : "";
  useEffect(() => {
    if (!viewItemKey) return;
    const offers = (pageSeo?.jsonLd?.["@graph"] || []).find((n) => n?.offers)?.offers;
    trackViewItem({ slug: id, name: tour?.name, productType: "tour", price: offers?.lowPrice });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewItemKey]);
  useWhatsappTrip(tour ? {
    id, name: tour.name, type: "tour",
    dates: [
      ...parseRowObjects(tour.departureDatesDelhi, ["month", "dates"]).map((d) => `From Delhi: ${[d.month, d.dates].filter(Boolean).join(" ")}`),
      ...parseRowObjects(tour.departureDatesHometown, ["month", "dates"]).map((d) => [d.month, d.dates].filter(Boolean).join(" ")),
    ],
  } : null);

  if (!tour) {
    if (!lookupDone) return <div className="container py-5 text-center text-muted" data-testid="product-loading">Loading…</div>;
    return (
      <NotFound
        title="We couldn’t find that tour"
        message="This tour page is not available. Browse our current tours or message us on WhatsApp."
      />
    );
  }

  const gallery = Array.isArray(tour.imageGallery)
    ? tour.imageGallery.filter(Boolean)
    : parseJsonValue(tour.imageGallery, []).filter(Boolean);
  const overviewBlocks = String(tour.overview || "").split("\n\n").filter(Boolean);
  const seoCopy = productSeo(tour);
  const introBlocks = seoCopy.intro && seoCopy.intro !== String(tour.overview || "").trim()
    ? seoCopy.intro.split("\n\n").filter(Boolean)
    : [];
  const highlights = parseRowObjects(tour.keyHighlights, ["title", "desc"]);
  const briefItinerary = parseRowObjects(tour.briefItinerary, ["day", "summary"]);
  const delhiDates = parseRowObjects(tour.departureDatesDelhi, ["month", "dates"]);
  const hometownDates = parseRowObjects(tour.departureDatesHometown, ["month", "dates"]);
  const pricingOptions = parseRowObjects(tour.pricingOptions, ["label", "price", "desc"]);
  const addOns = parseRowObjects(tour.addOns, ["label", "price"]);
  const included = parseLineItems(tour.included);
  const excluded = parseLineItems(tour.notIncluded);
  const offers = parseRowObjects(tour.offerCodes, ["code", "desc"]);
  const itineraryDays = groupItineraryByDay(tour.detailedItinerary);
  const carryItems = parseLineItems(tour.thingsToCarry);
  const travelInfo = parseRowObjects(tour.travelInfo, ["title", "desc"]);
  const paymentDetails = parseRowObjects(tour.paymentDetails, ["label", "value"]);
  const cancellationPolicy = parseLineItems(tour.cancellationPolicy);
  const policyNotes = parseLineItems(tour.policyNotes);
  const faqs = parseRowObjects(tour.faq, ["question", "answer"]);
  const filters = String(tour.filters || "").split("|").map((item) => item.trim()).filter(Boolean);
  const pdfData = { highlights, briefItinerary, delhiDates, hometownDates, pricingOptions, addOns, included, excluded, offers, itineraryDays, carryItems, travelInfo, paymentDetails, cancellationPolicy, policyNotes, faqs };
  const gstAmount = Math.round((Number(tour.price || 0) * Number(tour.taxPercent || 0)) / 100);

  return (
    <div style={{ background: "#f4faf7", minHeight: "100vh" }}>
      <div style={{ position: "relative", minHeight: "84vh", overflow: "hidden" }}>
        {gallery.map((image, index) => (
          <div
            key={`${tour.name}-hero-${index}`}
            style={{
              position: "absolute",
              inset: 0,
              backgroundImage: `url(${image})`,
              backgroundSize: "cover",
              backgroundPosition: "center",
              transform: index === activeImage ? "scale(1.02)" : "scale(1.08)",
              opacity: index === activeImage ? 1 : 0,
              transition: "opacity 900ms ease, transform 3200ms ease",
            }}
          />
        ))}
        <div style={{ position: "absolute", inset: 0, background: "linear-gradient(100deg, rgba(3,18,14,0.86) 0%, rgba(7,34,24,0.72) 45%, rgba(10,22,17,0.6) 100%)" }} />

        <div className="container" style={{ position: "relative", zIndex: 2, paddingTop: 110, paddingBottom: 70 }}>
          <div style={{ maxWidth: 760 }}>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 10, padding: "10px 18px", borderRadius: 999, border: "1px solid rgba(255,255,255,0.25)", background: "rgba(255,255,255,0.08)", color: "#fff", fontWeight: 700, letterSpacing: 0.5, marginBottom: 22 }}>
              {tour.heroBadge && <span>{tour.heroBadge}</span>}
            </div>
            <h1 style={{ color: "#fff", fontSize: "clamp(2.5rem, 8vw, 5rem)", lineHeight: 0.96, fontWeight: 900, marginBottom: 18, fontFamily: "Georgia, 'Times New Roman', serif" }}>
              {seoCopy.h1 || tour.name}
            </h1>
            <p style={{ color: "rgba(255,255,255,0.9)", fontSize: "1.15rem", maxWidth: 680, lineHeight: 1.7, marginBottom: 26 }}>
              {tour.subtitle}
            </p>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 0, marginBottom: 26, borderTop: "1px solid rgba(255,255,255,0.18)", borderBottom: "1px solid rgba(255,255,255,0.18)" }}>
              {[
                ["📍", tour.state || tour.destinationLine],
                ["🕒", tour.duration],
                rating ? ["⭐", rating.label] : null,
                ["💰", `From ₹${tour.price}`],
              ].filter((stat) => stat && stat[1]).map(([icon, label]) => (
                <div key={label} style={{ padding: "14px 20px", color: "#fff", fontWeight: 600, fontSize: "1rem", borderRight: "1px solid rgba(255,255,255,0.12)" }}>
                  <span style={{ marginRight: 10 }}>{icon}</span>
                  {label}
                </div>
              ))}
            </div>

            <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginBottom: 18 }}>
              <BookingCTA trek={tour} className="btn" style={{ background: "#13a567", color: "#fff", borderRadius: 12, padding: "14px 24px", fontWeight: 800 }} label={`Book on WhatsApp — ₹${tour.price}`} />
              <button onClick={() => downloadItinerary(pdfData)} className="btn" style={{ background: "rgba(255,255,255,0.12)", color: "#fff", border: "1px solid rgba(255,255,255,0.25)", borderRadius: 12, padding: "14px 24px", fontWeight: 700, cursor: "pointer" }}>
                Download PDF
              </button>
              {tour.itineraryPdfUrl && (
                <a href={tour.itineraryPdfUrl} target="_blank" rel="noopener noreferrer" download className="btn" style={{ background: "rgba(255,255,255,0.12)", color: "#fff", border: "1px solid rgba(255,255,255,0.25)", borderRadius: 12, padding: "14px 24px", fontWeight: 700 }}>
                  📄 Brochure PDF
                </a>
              )}
              <a
                href={createWhatsAppInquiryUrl({ packageName: tour.name, location: tour.destinationLine || tour.location || "Maharashtra", category: "Tour" })}
                target="_blank"
                rel="noopener noreferrer"
                className="btn"
                style={{ background: "#25d366", color: "#fff", borderRadius: 12, padding: "14px 24px", fontWeight: 800 }}
                title="Chat with us on WhatsApp"
              >
                💬 WhatsApp
              </a>
              <a href="#tour-itinerary" className="btn" style={{ background: "rgba(255,255,255,0.08)", color: "#fff", border: "1px solid rgba(255,255,255,0.2)", borderRadius: 12, padding: "14px 24px", fontWeight: 700 }}>
                View Itinerary
              </a>
            </div>

            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              {(tour.instantConfirmation ? ["Instant Confirmation"] : [])
                .concat(tour.bestPriceGuaranteed ? ["Best Price Guaranteed"] : [])
                .concat(tour.happyCustomers ? [tour.happyCustomers] : [])
                .map((badge) => (
                  <span key={badge} style={{ background: "rgba(255,255,255,0.12)", color: "#fff", padding: "8px 14px", borderRadius: 999, fontSize: ".84rem", fontWeight: 700 }}>
                    {badge}
                  </span>
                ))}
            </div>
          </div>

          {gallery.length > 1 && (
            <div style={{ position: "absolute", left: "50%", bottom: 24, transform: "translateX(-50%)", display: "flex", gap: 10, zIndex: 3 }}>
              {gallery.map((_, index) => (
                <button
                  key={`${tour.name}-dot-${index}`}
                  type="button"
                  onClick={() => setActiveImage(index)}
                  aria-label={`Show image ${index + 1}`}
                  style={{
                    width: index === activeImage ? 42 : 12,
                    height: 12,
                    borderRadius: 999,
                    border: "none",
                    background: index === activeImage ? "#fff" : "rgba(255,255,255,0.45)",
                    transition: "all 250ms ease",
                  }}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="container py-5">
        <div className="tour-detail-layout">
          <div>
            <section style={sectionCardStyle}>
              <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
                <button
                  onClick={() => navigate(-1)}
                  style={{ background: "none", border: "1px solid #d1fae5", borderRadius: 8, color: "#065f46", padding: "5px 12px", fontSize: "0.85rem", fontWeight: 600, cursor: "pointer", display: "flex", alignItems: "center", gap: 4 }}
                >
                  ← Back
                </button>
                <p style={{ ...crumbStyle, margin: 0 }}>
                  <Link to="/" style={crumbLinkStyle}>Home</Link>
                  {"  >  "}
                  <Link to="/tours" style={crumbLinkStyle}>Upcoming trips</Link>
                  {"  >  "}
                  <span style={{ color: "#0f3b2b" }}>{tour.name}</span>
                </p>
              </div>
              <h2 style={sectionTitleStyle}>About {tour.name}</h2>
              {introBlocks.map((block) => (
                <p key={`seo-${block.slice(0, 30)}`} style={bodyStyle}>{block}</p>
              ))}
              {overviewBlocks.map((block) => (
                <p key={block.slice(0, 30)} style={bodyStyle}>{block}</p>
              ))}
            </section>

            <section style={sectionCardStyle}>
              <h2 style={sectionTitleStyle}>Key Highlights</h2>
              <div style={{ display: "grid", gap: 14, gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))" }}>
                {highlights.map((item) => (
                  <div key={item.title} style={{ background: "#f1fbf6", border: "1px solid #d7f1e2", borderRadius: 16, padding: 18 }}>
                    <div style={{ color: "#0a6a47", fontWeight: 800, marginBottom: 8 }}>{item.title}</div>
                    <div style={{ color: "#365345", lineHeight: 1.7 }}>{item.desc}</div>
                  </div>
                ))}
              </div>
            </section>

            <section style={sectionCardStyle}>
              <h2 style={sectionTitleStyle}>Brief Itinerary</h2>
              <div style={{ display: "grid", gap: 12 }}>
                {briefItinerary.map((item) => (
                  <div key={item.day} style={{ display: "grid", gridTemplateColumns: "120px 1fr", gap: 16, padding: "14px 0", borderBottom: "1px solid #eef4f0" }}>
                    <div style={{ fontWeight: 800, color: "#0a6a47" }}>{item.day}</div>
                    <div style={{ color: "#30463b", lineHeight: 1.65 }}>{item.summary}</div>
                  </div>
                ))}
              </div>
            </section>

            {upcomingDates.length > 0 && (
              <section style={sectionCardStyle}>
                <h2 style={sectionTitleStyle}>📅 Upcoming Departure Dates</h2>
                <div style={{ display: "grid", gap: 10 }}>
                  {upcomingDates.map((d) => {
                    const displayDate = new Date(`${d.date}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "2-digit", month: "short", year: "numeric" });
                    return (
                      <div key={d.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 10, padding: "12px 16px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                          <span style={{ fontWeight: 700, color: "#065f46" }}>{displayDate}</span>
                          {d.label && <span style={{ background: "#d1fae5", color: "#047857", borderRadius: 20, padding: "2px 10px", fontSize: "0.75rem", fontWeight: 700 }}>{d.label}</span>}
                        </div>
                        {d.whatsappGroupLink
                          ? <a href={d.whatsappGroupLink} target="_blank" rel="noopener noreferrer" style={{ background: "#25d366", color: "#fff", borderRadius: 8, padding: "6px 16px", fontWeight: 700, fontSize: "0.82rem", textDecoration: "none" }}>Join WhatsApp</a>
                          : <a href={buildBookingWhatsAppUrl({ name: tour.name, price: tour.price, location: tour.location || tour.region, productType: "tour" }, displayDate)} target="_blank" rel="noopener noreferrer" style={{ background: "#059669", color: "#fff", borderRadius: 8, padding: "6px 16px", fontWeight: 700, fontSize: "0.82rem", textDecoration: "none", minHeight: 44, display: "inline-flex", alignItems: "center" }}>Book Now</a>
                        }
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            <section style={sectionCardStyle}>
              <h2 style={sectionTitleStyle}>Group Departure Dates</h2>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(260px,1fr))", gap: 18 }}>
                <div>
                  <h3 style={subTitleStyle}>From Delhi</h3>
                  {delhiDates.map((item) => (
                    <div key={item.month} style={dateRowStyle}>
                      <strong>{item.month}</strong>
                      <span>{item.dates}</span>
                    </div>
                  ))}
                </div>
                <div>
                  <h3 style={subTitleStyle}>From Mumbai / Pune / Hometown</h3>
                  {hometownDates.map((item) => (
                    <div key={item.month} style={dateRowStyle}>
                      <strong>{item.month}</strong>
                      <span>{item.dates}</span>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            <section style={sectionCardStyle}>
              <h2 style={sectionTitleStyle}>Cost & Add-ons</h2>
              <div style={{ display: "grid", gap: 12, marginBottom: 18 }}>
                {pricingOptions.map((item) => (
                  <div key={item.label} style={priceRowStyle}>
                    <div>
                      <div style={{ fontWeight: 800, color: "#153e2f" }}>{item.label}</div>
                      <div style={{ color: "#5f7168", fontSize: ".92rem" }}>{item.desc}</div>
                    </div>
                    <div style={{ fontWeight: 900, fontSize: "1.25rem", color: "#0a6a47" }}>₹{item.price}</div>
                  </div>
                ))}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 12 }}>
                {addOns.map((item) => (
                  <div key={item.label} style={{ background: "#f7fbf8", borderRadius: 14, padding: 16, border: "1px solid #e6efe9" }}>
                    <div style={{ fontWeight: 700, color: "#254b3a" }}>{item.label}</div>
                    <div style={{ marginTop: 8, color: "#0a6a47", fontWeight: 900 }}>₹{item.price}</div>
                  </div>
                ))}
              </div>
              {tour.bookingNote && <p style={{ ...bodyStyle, marginTop: 16, color: "#b45309", fontWeight: 700 }}>{tour.bookingNote}</p>}
            </section>

            <section id="tour-itinerary" style={sectionCardStyle}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, flexWrap: "wrap", gap: 10 }}>
                <h2 style={{ ...sectionTitleStyle, marginBottom: 0 }}>Detailed Itinerary</h2>
                {itineraryDays.length > 0 && (
                  <button onClick={() => downloadItinerary(pdfData)} style={{ background: "linear-gradient(135deg,#065f46,#047857)", color: "#fff", border: "none", borderRadius: 8, padding: "8px 18px", fontWeight: 700, fontSize: "0.82rem", cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}>
                    Download PDF
                  </button>
                )}
              </div>
              <div style={{ display: "grid", gap: 20 }}>
                {itineraryDays.map((item) => (
                  <div key={item.day}>
                    <div style={{ background: "linear-gradient(90deg,#d5f6e4,#e9fff3)", borderLeft: "5px solid #0a8456", color: "#083929", fontWeight: 900, borderRadius: 14, padding: "14px 18px", marginBottom: 10 }}>
                      {item.day}
                    </div>
                    <div style={{ display: "grid", gap: 8 }}>
                      {item.events.map((event, index) => (
                        <div key={`${item.day}-${index}`} style={{ display: "grid", gridTemplateColumns: "140px 1fr", gap: 16, padding: "8px 10px", alignItems: "start" }}>
                          <div style={{ color: "#0a6a47", fontWeight: 800 }}>{event.time || "Plan"}</div>
                          <div style={{ color: "#30463b", lineHeight: 1.7 }}>{event.description}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section style={sectionCardStyle}>
              <h2 style={sectionTitleStyle}>Inclusions & Exclusions</h2>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(260px,1fr))", gap: 18 }}>
                <div>
                  <h3 style={subTitleStyle}>What is included in the tour</h3>
                  <ul style={listStyle}>
                    {included.map((item) => <li key={item}>{item}</li>)}
                  </ul>
                </div>
                <div>
                  <h3 style={subTitleStyle}>What is NOT included in the tour</h3>
                  <ul style={listStyle}>
                    {excluded.map((item) => <li key={item}>{item}</li>)}
                  </ul>
                </div>
              </div>
            </section>

            {offers.length > 0 && tour.discountEnabled !== false && (
              <section style={{ ...sectionCardStyle, background: "linear-gradient(135deg,#0c5e40,#0f6b49)", color: "#fff" }}>
                <h2 style={{ ...sectionTitleStyle, color: "#fff" }}>Offers</h2>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 14 }}>
                  {offers.map((offer) => (
                    <div key={offer.code} style={{ background: "rgba(255,255,255,0.09)", borderRadius: 16, padding: 18 }}>
                      <div style={{ fontWeight: 900, letterSpacing: 1.2, fontSize: "1.1rem", marginBottom: 6 }}>{offer.code}</div>
                      <div style={{ color: "rgba(255,255,255,0.88)" }}>{offer.desc}</div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section style={sectionCardStyle}>
              <h2 style={sectionTitleStyle}>Things To Carry</h2>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 10 }}>
                {carryItems.map((item) => (
                  <div key={item} style={{ background: "#f6fbf8", border: "1px solid #e3efe8", borderRadius: 14, padding: "12px 14px", color: "#244737", fontWeight: 600 }}>
                    {item}
                  </div>
                ))}
              </div>
            </section>

            <section style={sectionCardStyle}>
              <h2 style={sectionTitleStyle}>Travel Information</h2>
              <div style={{ display: "grid", gap: 12 }}>
                {travelInfo.map((item) => (
                  <div key={item.title} style={{ borderBottom: "1px solid #edf4ef", paddingBottom: 12 }}>
                    <div style={{ fontWeight: 800, color: "#0f3b2b", marginBottom: 6 }}>{item.title}</div>
                    <div style={{ color: "#3a5246", lineHeight: 1.7 }}>{item.desc}</div>
                  </div>
                ))}
              </div>
            </section>

            <section style={sectionCardStyle}>
              <h2 style={sectionTitleStyle}>Payment Details</h2>
              <div style={{ display: "grid", gap: 10 }}>
                {paymentDetails.length === 0 && (
                  <div style={paymentRowStyle}>
                    <span style={{ fontWeight: 700, color: "#264a3a" }}>Booking</span>
                    <a href={waUrl(`Hi Gadvede Trekkers, I want to book ${tour.name}`)} target="_blank" rel="noopener noreferrer" style={{ color: "#103528", fontWeight: 800 }}>WhatsApp {formatWhatsappDisplay()} — we share payment details on confirmation</a>
                  </div>
                )}
                {paymentDetails.map((item) => (
                  <div key={item.label} style={paymentRowStyle}>
                    <span style={{ fontWeight: 700, color: "#264a3a" }}>{item.label}</span>
                    <span style={{ color: "#103528", fontWeight: 800 }}>{item.value}</span>
                  </div>
                ))}
              </div>
            </section>

            <section style={sectionCardStyle}>
              <h2 style={sectionTitleStyle}>Cancellation and Refund Policy</h2>
              <ul style={listStyle}>
                {cancellationPolicy.map((item) => <li key={item}>{item}</li>)}
              </ul>
            </section>

            <section style={sectionCardStyle}>
              <h2 style={sectionTitleStyle}>Tour Policy</h2>
              <ul style={listStyle}>
                {policyNotes.map((item) => <li key={item}>{item}</li>)}
              </ul>
            </section>

            {faqs.length > 0 && (
              <section style={sectionCardStyle}>
                <h2 style={sectionTitleStyle}>FAQ</h2>
                <div style={{ display: "grid", gap: 14 }}>
                  {faqs.map((item) => (
                    <div key={item.question} style={{ borderBottom: "1px solid #edf4ef", paddingBottom: 14 }}>
                      <div style={{ fontWeight: 800, color: "#103528", marginBottom: 6 }}>{item.question}</div>
                      <div style={{ color: "#385145", lineHeight: 1.8 }}>{item.answer}</div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>

          <aside className="tour-detail-aside">
            <div style={{ ...sectionCardStyle, padding: 24 }}>
              <div style={{ textAlign: "center", marginBottom: 18 }}>
                <div style={{ color: "#70867a", fontSize: ".84rem" }}>Starting From</div>
                <div style={{ color: "#0a6a47", fontWeight: 900, fontSize: "2.2rem" }}>₹{tour.price}</div>
                {Number(tour.taxPercent) > 0 && <div style={{ color: "#738b7f", fontWeight: 600 }}>+ {tour.taxPercent}% GST</div>}
              </div>
              <div style={{ display: "grid", gap: 10, marginBottom: 16 }}>
                {/* Claims only when switched on for this tour in Admin → Tours, plus site-wide badges from Site Content. */}
                {tour.instantConfirmation ? <div style={miniBadgeStyle}>Instant Confirmation</div> : null}
                {tour.bestPriceGuaranteed ? <div style={miniBadgeStyle}>Best Price Guaranteed</div> : null}
                {tour.happyCustomers ? <div style={miniBadgeStyle}>{tour.happyCustomers}</div> : null}
                {trustBadges.map((b) => <div key={b.text} style={miniBadgeStyle}>{b.icon ? `${b.icon} ` : ""}{b.text}</div>)}
              </div>
              <div style={{ background: "#f3fbf6", borderRadius: 14, padding: 16, marginBottom: 16 }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                  <span>Base Fare</span>
                  <strong>₹{tour.price}</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                  <span>GST ({tour.taxPercent}%)</span>
                  <strong>₹{gstAmount}</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", paddingTop: 10, borderTop: "1px solid #d8ece0", fontWeight: 900, color: "#0a6a47" }}>
                  <span>Total</span>
                  <span>₹{Number(tour.price || 0) + gstAmount}</span>
                </div>
              </div>
              <BookingCTA trek={tour} className="btn w-100" style={{ background: "#0f9d63", color: "#fff", borderRadius: 12, padding: "13px 16px", fontWeight: 800, marginBottom: 8 }} label="Book on WhatsApp" />
              <a
                href={createWhatsAppInquiryUrl({ packageName: tour.name, location: tour.destinationLine || tour.location || "Maharashtra", category: "Tour" })}
                target="_blank"
                rel="noopener noreferrer"
                className="btn w-100"
                style={{ background: "#25d366", color: "#fff", borderRadius: 12, padding: "13px 16px", fontWeight: 800, marginBottom: 12 }}
              >
                💬 WhatsApp Enquiry
              </a>
              <PaidRegisterLink slug={tour.slug || id} style={{ marginBottom: 12 }} />
              <div style={{ color: "#31483d", fontSize: ".95rem", lineHeight: 1.7 }}>
                <strong>{tour.pickupPointLabel}</strong> <span style={{ color: "#0a6a47", fontWeight: 700 }}>{tour.pickupPointMapLabel}</span>
              </div>
            </div>

            <div style={{ ...sectionCardStyle, padding: 24 }}>
              <h3 style={{ ...subTitleStyle, marginBottom: 12 }}>Photo Gallery</h3>
              <div style={{ display: "grid", gridTemplateColumns: gallery.length > 3 ? "repeat(2, 1fr)" : "1fr", gap: 10 }}>
                {gallery.map((image, index) => (
                  <div key={`${tour.name}-thumb-${index}`} style={{ borderRadius: 14, overflow: "hidden", cursor: "pointer", border: index === activeImage ? "2px solid #0a8456" : "2px solid transparent" }} onClick={() => setActiveImage(index)}>
                    <img src={image} alt={`${tour.name} ${index + 1}`} style={{ width: "100%", height: 92, objectFit: "cover", display: "block" }} />
                  </div>
                ))}
              </div>
            </div>

            <div style={{ ...sectionCardStyle, padding: 24 }}>
              <h3 style={{ ...subTitleStyle, marginBottom: 12 }}>Filter</h3>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {filters.map((item) => (
                  <span key={item} style={{ background: "#eef8f3", borderRadius: 999, padding: "8px 12px", color: "#214838", fontWeight: 700, fontSize: ".84rem" }}>
                    {item}
                  </span>
                ))}
              </div>
            </div>
          </aside>
        </div>
      </div>
      <InstagramFeed placement="trip_page" limit={4} title="On our Instagram" subtitle="Photos and reels from recent batches." />
    </div>
  );
}

const sectionCardStyle = {
  background: "#fff",
  borderRadius: 24,
  padding: 28,
  boxShadow: "0 10px 30px rgba(13,54,37,0.08)",
  marginBottom: 24,
};

const sectionTitleStyle = {
  fontWeight: 900,
  fontSize: "1.7rem",
  color: "#0f3b2b",
  marginBottom: 18,
};

const subTitleStyle = {
  fontWeight: 800,
  fontSize: "1.1rem",
  color: "#0f3b2b",
};

const bodyStyle = {
  color: "#385145",
  lineHeight: 1.9,
  fontSize: "1rem",
};

const listStyle = {
  margin: 0,
  paddingLeft: 18,
  color: "#365345",
  lineHeight: 1.8,
};

const dateRowStyle = {
  display: "grid",
  gridTemplateColumns: "110px 1fr",
  gap: 12,
  padding: "10px 0",
  borderBottom: "1px solid #eef4f0",
  color: "#365345",
};

const priceRowStyle = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: 16,
  background: "#f7fbf8",
  border: "1px solid #e6efe9",
  borderRadius: 16,
  padding: "16px 18px",
};

const paymentRowStyle = {
  display: "flex",
  justifyContent: "space-between",
  gap: 16,
  padding: "12px 14px",
  borderRadius: 14,
  background: "#f7fbf8",
};

const miniBadgeStyle = {
  background: "#eef8f3",
  borderRadius: 12,
  padding: "10px 12px",
  color: "#214838",
  fontWeight: 700,
  textAlign: "center",
};

const crumbStyle = {
  marginBottom: 16,
  color: "#6d8478",
  fontSize: ".92rem",
};

const crumbLinkStyle = {
  color: "#0a6a47",
  textDecoration: "none",
  fontWeight: 700,
};

export default TourDetails;
