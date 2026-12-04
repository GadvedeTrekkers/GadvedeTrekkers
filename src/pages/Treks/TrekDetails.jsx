import { Link, useParams, useNavigate, useLocation } from "react-router-dom";
import { useEffect, useState, useMemo } from "react";
import { slugifyTrekName } from "../../utils/slugify";
import { getAdminItems, normaliseItem } from "../../data/adminStorage";
import { useSiteContent } from "../../config/siteContent";
import { getTrekDates } from "../../data/trekDatesStorage";
import BookingCTA from "../../components/BookingCTA";
import PaidRegisterLink from "../../components/PaidRegisterLink";
import { buildShareWhatsAppUrl } from "../../config/bookingConfig";
import { productService } from "../../services/product.service";
import { cleanDisplayText, isPromptLike, stripPromptFields } from "../../utils/contentSanitizer";
import {
  asList,
  collectSellingPrices,
  genuineCompareAt,
  itineraryHasEvents,
  linkifyText,
  markdownBlocks,
  parseJsonish,
  pickupGroups,
  pricingCards,
  publicTrekItineraries,
  resolveTripGallery,
  sectionList,
  stripMarkdownInline,
  upcomingDepartures,
} from "../../utils/tripDisplay";
import { downloadItineraryPdf, itineraryFileName } from "../../utils/itineraryPdf";
import { useSeo } from "../../seo/useSeo";
import NotFound from "../NotFound";
import { trackViewItem } from "../../analytics/tracking";
import { useWhatsappTrip } from "../../hooks/useWhatsappTrip";
import InstagramFeed from "../../components/social/InstagramFeed";
import { departureLabels, pickupLabels } from "../../config/whatsappTrip";
import { realRating } from "../../utils/rating";
import { buildTrekPageSeo, parseFaq, productSeo } from "../../seo/publicSeo";


const TABS = [
  { id: "overview", label: "Overview" },
  { id: "gallery", label: "Photo Gallery" },
  { id: "itinerary", label: "Itinerary" },
  { id: "details", label: "Details & Cost" },
];

/* Overview copy is stored as markdown. Render headings and lists, never raw asterisks. */
function Paragraphs({ text, className = "td-para" }) {
  const blocks = markdownBlocks(text, { omitTitles: ["itinerary"] });
  if (!blocks.length) return null;
  return blocks.map((block, index) => {
    if (block.type === "h") {
      return (
        <h3 className="td-subsection-title" key={`h-${index}`}>
          {block.text}
        </h3>
      );
    }
    if (block.type === "ul") {
      return (
        <ul className="td-inclusions" key={`ul-${index}`}>
          {block.items.map((item, itemIndex) => (
            <li className="td-inclusion-item" key={`${index}-${itemIndex}`}>
              {item}
            </li>
          ))}
        </ul>
      );
    }
    return (
      <p className={className} key={`p-${index}`}>
        {block.text}
      </p>
    );
  });
}

function ItineraryDescription({ text }) {
  const segments = linkifyText(text);
  if (!segments.length) return null;
  return segments.map((segment, index) =>
    segment.type === "link" ? (
      <a
        key={`link-${index}`}
        href={segment.href}
        target="_blank"
        rel="noopener noreferrer"
        className="td-timeline-link"
        aria-label={segment.ariaLabel || undefined}
      >
        {segment.label}
      </a>
    ) : (
      <span key={`text-${index}`}>{segment.text}</span>
    )
  );
}

function DepartureRows({ departures, trek }) {
  if (!departures.length) return null;
  return (
    <div className="td-dates-list">
      {departures.map((departure) => {
        const when = departure.city ? `${departure.label} · ${departure.city}` : departure.label;
        return (
          <div key={departure.id} className="td-date-row">
            <div className="td-date-info">
              <span className="td-date-text">{departure.label}</span>
              {departure.city ? <span className="td-date-badge">{departure.city}</span> : null}
              {departure.fee ? (
                <span className="td-date-badge">₹{Number(departure.fee).toLocaleString("en-IN")}</span>
              ) : null}
            </div>
            <BookingCTA
              trek={{ ...trek, price: departure.fee || trek.price }}
              selectedDate={when}
              className="td-date-book-btn"
              label="Book Now"
            />
          </div>
        );
      })}
    </div>
  );
}

const parseJsonValue = (value, fallback) => {
  try {
    return JSON.parse(value || JSON.stringify(fallback));
  } catch {
    return fallback;
  }
};

const parseLineItems = (value = "") =>
  String(value)
    .split("\n")
    .map((item) => item.trim())
    .filter(Boolean);

const parseDiscountItems = (value = "") =>
  parseLineItems(value).map((line) => {
    const [code, desc] = line.split("|");
    return { code: code || line, desc: desc || "" };
  });

const parsePlaces = (value = "") =>
  parseLineItems(value).map((item) => {
    const [name, desc] = item.split("|");
    return { icon: "📍", name: (name || item).trim(), desc: (desc || "").trim() };
  });

function TrekHeroSlides({ name, images, current }) {
  if (!images?.length) return null;
  return (
    <div className="td-hero-slides">
      {images.map((image, index) => (
        <div
          key={`${name}-cover-${index}`}
          className={`td-hero-slide${index === current ? " is-active" : ""}`}
        >
          <img className="td-hero-cover" src={image} alt={`${name} cover`} />
        </div>
      ))}
    </div>
  );
}

function TrekBreadcrumb({ name }) {
  return (
    <nav className="td-breadcrumb" aria-label="Breadcrumb">
      <Link to="/">Home</Link>
      <span aria-hidden="true"> / </span>
      <Link to="/treks">Treks</Link>
      <span aria-hidden="true"> / </span>
      <span aria-current="page">{name}</span>
    </nav>
  );
}

function TrekDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [remoteTrek, setRemoteTrek] = useState(null);
  // true once the live catalogue lookup has finished (so an unknown slug shows 404, not a flash while loading)
  const [lookupDone, setLookupDone] = useState(false);
  const previewDraft =
    typeof window !== "undefined" ? sessionStorage.getItem("gt_trek_preview") : null;
  const previewItem = parseJsonValue(previewDraft, null);
  const previewSlug = previewItem?.name ? slugifyTrekName(previewItem.name) : "";
  const adminMatch = getAdminItems("gt_treks").find(
    (item) => item.slug === id || slugifyTrekName(item.name || "") === id
  );

  const buildLocalTrek = (item) => {
    const gallery = resolveTripGallery(item);
    const image = gallery[0] || item.image;
    return { ...stripPromptFields(normaliseItem(item)), image, gallery: gallery.length ? gallery : [image].filter(Boolean) };
  };

  const adminTrek = adminMatch ? buildLocalTrek(adminMatch) : null;
  const previewTrek = previewItem && previewSlug === id ? buildLocalTrek(previewItem) : null;
  // t129u: the trek comes only from the catalogue (API / admin preview). No built-in trek data or copy.
  const trek = previewTrek || remoteTrek || adminTrek;
  const staticRichTrek = null;
  const whyChoose = useSiteContent("site.whyChoose"); // Admin → Site Content → "Why choose us"
  const catalogItineraries = publicTrekItineraries(trek?.departurePlans, trek?.itinerary);
  const hasTimedItinerary = itineraryHasEvents(catalogItineraries);
  const hasCatalogCopy = Boolean(
    trek && (trek.description || trek.about || trek.includedItems || Object.keys(catalogItineraries).length)
  );
  const isRich = !!(staticRichTrek || adminTrek || previewTrek || hasCatalogCopy);
  const staticItineraryKeys = Object.keys(staticRichTrek?.itineraries || {});
  const defaultItineraryKey = Object.keys(catalogItineraries)[0] || staticItineraryKeys[0] || "kasara";

  const todayStr = new Date().toISOString().slice(0, 10);
  const departures = trek
    ? upcomingDepartures(
        parseJsonish(trek.trekDateBatches, []).length > 0
          ? parseJsonish(trek.trekDateBatches, [])
          : getTrekDates(slugifyTrekName(trek.name)),
        trek.departurePlans,
        todayStr
      )
    : [];

  const [activeTab, setActiveTab] = useState("overview");
  const [activeItinerary, setActiveItinerary] = useState(defaultItineraryKey);
  const [lightboxImg, setLightboxImg] = useState(null);
  const [currentHeroSlide, setCurrentHeroSlide] = useState(0);

  /* ── Date selection for WhatsApp booking message ──────────── */
  const activeBookingDate = departures[0]?.label || null;

  /* ── Referral code from URL ?ref= param ──────────────────── */
  const location = useLocation();

  useEffect(() => {
    setRemoteTrek(null);
    setLookupDone(false);
    if (!id || previewSlug === id) {
      setLookupDone(true);
      return;
    }
    let cancelled = false;

    const syncLocal = () => {
      const latestLocal = getAdminItems("gt_treks").find((item) => slugifyTrekName(item.name || "") === id);
      if (latestLocal) {
        setRemoteTrek(buildLocalTrek(latestLocal));
      }
    };

    productService
      .getBySlug(id)
      .then((item) => {
        if (!cancelled && item) setRemoteTrek(buildLocalTrek(item));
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
  const referralCode = useMemo(() => {
    const params = new URLSearchParams(location.search);
    return params.get("ref") || "";
  }, [location.search]);

  /* Persist referral code in localStorage so booking form can auto-fill it */
  useEffect(() => {
    if (referralCode) {
      localStorage.setItem("gt_ref_code", referralCode);
    }
  }, [referralCode]);

  /* Canonical referral URL for this trek */
  const trekSlugForRef = trek ? slugifyTrekName(trek.name) : "";
  const referralUrl = useMemo(() => {
    const base = `https://www.gadvede.com/treks/${trekSlugForRef}`;
    return referralCode ? `${base}?ref=${referralCode}` : base;
  }, [trekSlugForRef, referralCode]);

  // "Download PDF": saves a real PDF file (never the browser print window). Pratik t144u.
  // `d` carries the rich page data (it only exists on the full trek page); the basic page passes nothing.
  const downloadItinerary = (d = {}) => {
    if (!trek) return;
    const { overview = {}, history = "", highlights = [], itineraries = {}, placesToVisit = [], includedItems = [], excludedItems = [], carryItems = [], discountCodes = [] } = d;
    const aboutBlocks = markdownBlocks(overview.intro, { omitTitles: ["itinerary"] });
    const model = {
      kicker: trek.subtitle || "",
      title: trek.name,
      subtitle: [trek.location, trek.duration].filter(Boolean).join("  |  "),
      stats: [
        { label: "Location", value: trek.location },
        { label: "Difficulty", value: trek.difficulty },
        { label: "Altitude", value: trek.altitude },
        { label: "Duration", value: trek.duration },
        { label: "Base village", value: trek.baseVillage },
        { label: "Price", value: trek.price ? `From ₹${Number(trek.price).toLocaleString("en-IN")}` : "" },
      ],
      sections: [
        {
          heading: "About",
          paragraphs: [
            ...aboutBlocks.filter((b) => b.type !== "ul").map((b) => b.text),
            ...(overview.sections || []).map((sec) => `${sec.title}: ${sec.body}`),
          ],
          bullets: aboutBlocks.filter((b) => b.type === "ul").flatMap((b) => b.items),
        },
        { heading: "History & Background", paragraphs: history ? [history] : [] },
        { heading: "Highlights", bullets: highlights.map((h) => h.text) },
        { heading: "Places to Visit", bullets: placesToVisit.map((pl) => (pl.desc ? `${pl.name} - ${pl.desc}` : pl.name)) },
        ...Object.entries(itineraries).map(([key, route]) => ({
          heading: Object.keys(itineraries).length > 1 ? `Itinerary - ${route?.label || key}` : "Itinerary",
          days: (route?.days || []).map((day) => ({ title: day.title, rows: (day.events || []).map((ev) => ({ time: ev.time, text: ev.desc })) })),
        })),
        { heading: "Inclusions & Exclusions", columns: [{ heading: "Included", bullets: includedItems }, { heading: "Not included", bullets: excludedItems }].filter((c) => c.bullets.length) },
        { heading: "Things to Carry", bullets: carryItems },
        { heading: "Offers & Discount Codes", bullets: discountCodes.map((d) => `${d.code} - ${d.desc}`) },
      ],
    };
    downloadItineraryPdf(model, { filename: itineraryFileName(trek.slug || trek.name), sourceUrl: trek.itineraryPdfUrl || "" })
      .catch(() => window.alert("Sorry, the PDF could not be created. Please try again or message us on WhatsApp."));
  };

  const pageSeo = useMemo(() => {
    const cards = trek ? pricingCards(trek) : [];
    const cardPricing = Object.fromEntries(cards.map((card) => [card.key, { price: card.price }]));
    return buildTrekPageSeo({
      slug: id,
      trek,
      pricing: { ...(staticRichTrek?.pricing || {}), ...cardPricing },
    });
  }, [id, trek, staticRichTrek]);
  useSeo(pageSeo);

  const viewItemKey = trek ? `${id}|${trek.name || ""}` : "";
  useEffect(() => {
    if (!viewItemKey) return;
    const prices = (pageSeo?.jsonLd?.["@graph"] || []).find((n) => n?.offers)?.offers;
    trackViewItem({ slug: id, name: trek?.name, productType: "trek", price: prices?.lowPrice });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewItemKey]);
  useWhatsappTrip(trek ? {
    id, name: trek.name, type: "trek", dates: departureLabels(departures), pickups: pickupLabels(pickupGroups(trek.departurePlans)),
  } : null);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [id]);

  useEffect(() => {
    setCurrentHeroSlide(0);
    setActiveItinerary(defaultItineraryKey);
  }, [trek?.name, defaultItineraryKey]);

  useEffect(() => {
    if (!trek?.gallery?.length || trek.gallery.length < 2) return undefined;
    const timer = window.setInterval(
      () => setCurrentHeroSlide((prev) => (prev + 1) % trek.gallery.length),
      3200
    );
    return () => window.clearInterval(timer);
  }, [trek?.gallery]);

  const formattedName =
    trek?.name ?? (id ? id.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) : "Trek Details");
  const heroImages = trek?.gallery?.length ? trek.gallery : trek?.image ? [trek.image] : [];
  const seoCopy = productSeo(trek);
  const pageH1 = seoCopy.h1 || formattedName;
  const trekFaqs = parseFaq(trek?.faq || trek?.faqs);

  if (!isRich) {
    return (
      <div className="td-page">
        {trek ? (
          <>
            <div className="td-hero">
              <TrekHeroSlides name={formattedName} images={heroImages} current={currentHeroSlide} />
              <div className="td-hero-overlay" />
              <div className="td-hero-content container-fluid td-shell">
                <button onClick={() => navigate(-1)} className="td-back-btn">← Back</button>
                <TrekBreadcrumb name={formattedName} />
                <span className="td-kicker">🥾 Maharashtra Trek Experience</span>
                <h1 className="td-heading">{pageH1}</h1>
                <p className="td-subheading">{trek.location} · {trek.duration} · {trek.altitude}</p>
                <div className="td-stats-bar">
                  {[
                    { icon: "📍", label: trek.location },
                    { icon: "⏱", label: trek.duration },
                    { icon: "🏔", label: trek.altitude },
                    { icon: "⚡", label: trek.difficulty },
                    { icon: "⭐", label: realRating(trek)?.label },
                    { icon: "💰", label: `From ₹${trek.price}` },
                  ].filter((stat) => stat.label).map((stat) => (
                    <div className="td-stat" key={stat.label}>
                      <span className="td-stat-icon">{stat.icon}</span>
                      <span>{stat.label}</span>
                    </div>
                  ))}
                </div>
                <div className="td-hero-actions">
                  <BookingCTA trek={trek} selectedDate={activeBookingDate} className="btn td-book-btn" label={`Book Now — ₹${trek.price}`} />
                  <button className="btn td-itinerary-btn" onClick={() => downloadItinerary()} style={{ background: "rgba(255,255,255,0.12)", borderColor: "rgba(255,255,255,0.3)" }}>Download PDF</button>
                  <button className="btn td-itinerary-btn" onClick={() => setActiveTab("gallery")}>View Photos</button>
                </div>
              </div>
            </div>
            {departures.length > 0 && (
              <div className="container-fluid td-shell py-4">
                <div className="td-card td-dates-card">
                  <h3 className="td-section-title">📅 Upcoming Departures</h3>
                  <p style={{ color: "#64748b", fontSize: "0.88rem", marginBottom: 12 }}>
                    Choose a date and tap <strong>Book Now</strong> — it opens WhatsApp so we can confirm your spot.
                  </p>
                  <DepartureRows departures={departures} trek={trek} />
                  <PaidRegisterLink slug={trek.slug || id} style={{ marginTop: 12 }} />
                </div>
              </div>
            )}

            <div className="container-fluid td-shell py-4">
              <div className="td-card">
                <h2 className="td-section-title">Photo Gallery</h2>
                <div className="td-gallery-grid">
                  {trek.gallery?.map((img, index) => (
                    <div
                      className="td-gallery-item"
                      key={index}
                      onClick={() => setLightboxImg(img)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => e.key === "Enter" && setLightboxImg(img)}
                    >
                      <img src={img} alt={`${trek.name} ${index + 1}`} className="td-gallery-img" />
                      <div className="td-gallery-zoom">🔍 View</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        ) : lookupDone ? (
          <NotFound
            title="We couldn’t find that trek"
            message="This trek page is not available. Browse our current treks or message us on WhatsApp."
          />
        ) : (
          <div className="trek-details-basic container py-5 text-center text-muted" data-testid="product-loading">Loading…</div>
        )}
      </div>
    );
  }

  const copySource = trek?.about || trek?.description || "";
  const rawOverview = hasCatalogCopy
      ? {
          tagline: trek?.subtitle || "",
          subtitle: trek?.subtitle || "",
          intro: copySource,
          sections: [
            ...(trek?.mainAttractions ? [{ title: "Main Attractions", body: trek.mainAttractions }] : []),
          ],
        }
      : staticRichTrek?.overview || { tagline: "", subtitle: "", intro: "", sections: [] };
  const overview = {
    ...rawOverview,
    tagline: stripMarkdownInline(cleanDisplayText(rawOverview.tagline)),
    subtitle: stripMarkdownInline(cleanDisplayText(rawOverview.subtitle)),
    intro: cleanDisplayText(rawOverview.intro),
    sections: (rawOverview.sections || [])
      .map((section) => ({
        ...section,
        title: stripMarkdownInline(section.title),
        body: cleanDisplayText(section.body),
      }))
      .filter((section) => section.body),
  };
  const history = cleanDisplayText(
    hasCatalogCopy && (trek?.detailedHistory || trek?.history)
      ? trek.detailedHistory || trek.history
      : staticRichTrek?.history || ""
  );
  const highlightSource = asList(trek?.highlights);
  const highlights = (
    highlightSource.length
      ? highlightSource.map((text) => ({ icon: "✨", text: stripMarkdownInline(text) }))
      : staticRichTrek?.highlights || []
  ).filter((h) => h?.text && !isPromptLike(h.text));
  const catalogDetails = {
    difficulty: trek?.difficulty || "",
    endurance: trek?.enduranceLevel || "",
    baseVillage: trek?.baseVillage || "",
    region: trek?.regionArea || trek?.location || "",
    duration: trek?.duration || "",
    climbTime: trek?.climbTime || "",
    distance: trek?.distance || "",
    altitude: trek?.altitude || "",
    driveFromPune: trek?.drivePune || "",
    driveMumbai: trek?.driveMumbai || "",
    sanctuary: trek?.wildlifeSanctuary || "",
    minGroup: trek?.minGroup || "",
    bestTime: trek?.bestTime || "",
    trailType: trek?.trailType || "",
  };
  const eventDetails = {
    ...(staticRichTrek?.eventDetails || {}),
    ...Object.fromEntries(Object.entries(catalogDetails).filter(([, value]) => value)),
  };
  const catalogPrices = pricingCards(trek);
  const pricing = catalogPrices.length ? catalogPrices : Object.values(staticRichTrek?.pricing || {});
  const heroCompare = genuineCompareAt(trek?.originalPrice, trek?.price, collectSellingPrices(trek));
  // Per-trek "Why join" (Admin → Treks → Why Join); otherwise the site-wide list (Admin → Site Content). t129u
  const trekWhyJoin = (Array.isArray(trek?.whyJoin) ? trek.whyJoin : parseLineItems(trek?.whyJoin || ""))
    .map((row) => {
      if (row && typeof row === "object") return { icon: row.icon || "✓", title: row.title || "", desc: row.desc || "" };
      const [a, b, c] = String(row).split("|").map((x) => x.trim());
      return c !== undefined ? { icon: a || "✓", title: b, desc: c } : { icon: "✓", title: a, desc: b || "" };
    })
    .filter((row) => row.title);
  const whyJoin = trekWhyJoin.length ? trekWhyJoin : (whyChoose?.items || []).map((it) => ({ icon: "✓", title: it.text, desc: "" }));
  const itineraries = hasTimedItinerary ? catalogItineraries : staticRichTrek?.itineraries || {};
  const itineraryKeys = Object.keys(itineraries);
  const itinerary =
    itineraryKeys.length > 0
      ? itineraries[activeItinerary] ?? itineraries[itineraryKeys[0]]
      : { note: "Itinerary will appear once route details are added.", days: [] };
  const bookingSteps = Array.isArray(trek?.bookingSteps) ? trek.bookingSteps : parseLineItems(trek?.bookingSteps || ""); // Admin → Treks → How to Book steps
  const listOr = (primary, secondary, titles, fallback) => {
    const first = asList(primary);
    if (first.length) return first;
    const second = asList(secondary);
    if (second.length) return second;
    const fromCopy = sectionList(copySource, titles);
    if (fromCopy.length) return fromCopy;
    return fallback || [];
  };
  const includedItems = listOr(trek?.includedItems, trek?.included, ["includes", "inclusions"], staticRichTrek?.inclusions).map(
    (item) => `✅ ${stripMarkdownInline(item)}`
  );
  const excludedItems = listOr(trek?.excludedItems, trek?.notIncluded, ["excludes", "exclusions"], staticRichTrek?.exclusions).map(
    (item) => `❌ ${stripMarkdownInline(item)}`
  );
  const carryItems = listOr(
    trek?.thingsToCarry,
    trek?.things_to_carry,
    ["things to carry"],
    staticRichTrek?.thingsToCarry
  ).map((item) => stripMarkdownInline(item));
  const pickups = pickupGroups(trek?.departurePlans);
  const placesToVisit =
    hasCatalogCopy && trek?.placesToVisit ? parsePlaces(trek?.placesToVisit) : staticRichTrek?.placesToVisit || [];
  const discountCodes =
    adminTrek || previewTrek
      ? trek?.discountEnabled === false
        ? []
        : parseDiscountItems(trek?.discountCodes)
      : staticRichTrek?.discountCodes || [];
  const pdfData = { overview, history, highlights, itineraries, placesToVisit, includedItems, excludedItems, carryItems, discountCodes };
  const heroKicker = trek?.heroBadge || trek?.subtitle || "";
  const heroTagline = overview.tagline || overview.subtitle;

  return (
    <div className="td-page">
      <div className="td-hero">
        <TrekHeroSlides name={trek.name} images={heroImages} current={currentHeroSlide} />
        <div className="td-hero-overlay" />
        <div className="td-hero-content container-fluid td-shell">
          <button
            onClick={() => navigate(-1)}
            className="td-back-btn"
          >
            ← Back
          </button>
          <TrekBreadcrumb name={trek.name} />
          {heroKicker && <span className="td-kicker">{heroKicker}</span>}
          <h1 className="td-heading">{pageH1}</h1>
          {heroTagline && <p className="td-subheading">{heroTagline}</p>}
          <div className="td-stats-bar">
            {[
              { icon: "📍", label: trek.location },
              { icon: "⏱", label: trek.duration },
              { icon: "🏔", label: trek.altitude },
              { icon: "⚡", label: trek.difficulty },
              { icon: "⭐", label: realRating(trek)?.label },
              { icon: "💰", label: `From ₹${trek.price}` },
            ].filter((stat) => stat.label).map((stat) => (
              <div className="td-stat" key={stat.label}>
                <span className="td-stat-icon">{stat.icon}</span>
                <span>{stat.label}</span>
              </div>
            ))}
          </div>
          <div className="td-hero-actions">
            <BookingCTA trek={trek} selectedDate={activeBookingDate} className="btn td-book-btn" label={`Book Now — ₹${trek.price}`} />
            <button className="btn td-itinerary-btn" onClick={() => downloadItinerary(pdfData)} style={{ background: "rgba(255,255,255,0.12)", borderColor: "rgba(255,255,255,0.3)" }}>Download PDF</button>
            <button className="btn td-itinerary-btn" onClick={() => setActiveTab("itinerary")}>View Itinerary</button>
            <a
              href={buildShareWhatsAppUrl(trek, referralUrl, activeBookingDate)}
              target="_blank"
              rel="noopener noreferrer"
              className="btn td-itinerary-btn"
              style={{ background: "rgba(255,255,255,0.12)", borderColor: "rgba(255,255,255,0.3)" }}
              title="Share this trek on WhatsApp"
            >
              🔗 Share
            </a>
          </div>
        </div>
      </div>

      <div className="td-tabs-wrapper" role="tablist">
        <div className="td-tabs container-fluid td-shell">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              role="tab"
              aria-selected={activeTab === tab.id}
              className={`td-tab${activeTab === tab.id ? " active" : ""}`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="container-fluid td-shell td-body">
        {activeTab === "overview" && (
          <div className="td-section">
            <div className="td-overview-grid">
              <div className="td-overview-main">
                <div className="td-card">
                  <h2 className="td-section-title">About {trek.name}</h2>
                  {seoCopy.intro && seoCopy.intro !== overview.intro ? <Paragraphs text={seoCopy.intro} /> : null}
                  {overview.intro ? (
                    <Paragraphs text={overview.intro} />
                  ) : (
                    !overview.sections?.length && (
                      <p className="td-para td-muted">Full trek description coming soon. Contact us for details.</p>
                    )
                  )}
                  {overview.sections?.map((section) => (
                    <div key={section.title}>
                      <h3 className="td-subsection-title">{section.title}</h3>
                      <Paragraphs text={section.body} />
                    </div>
                  ))}
                </div>

                {history && (
                  <div className="td-card">
                    <h2 className="td-section-title">{staticRichTrek?.historyTitle || "Detailed History"}</h2>
                    <Paragraphs text={history} />
                  </div>
                )}

                {placesToVisit.length > 0 && (
                  <div className="td-card">
                    <h2 className="td-section-title">Places to Visit</h2>
                    <div className="td-places-list">
                      {placesToVisit.map((place) => (
                        <div className="td-place-item" key={place.name}>
                          <span className="td-place-icon">{place.icon}</span>
                          <div>
                            <strong className="td-place-name">{place.name}</strong>
                            <p className="td-place-desc">{place.desc}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {trekFaqs.length > 0 && (
                  <div className="td-card td-faq-card">
                    <h2 className="td-section-title">Frequently Asked Questions</h2>
                    {trekFaqs.map((item) => (
                      <div className="td-faq-item" key={item.question} style={{ borderBottom: "1px solid #edf4ef", padding: "10px 0" }}>
                        <h3 className="td-subsection-title" style={{ marginBottom: 6 }}>{item.question}</h3>
                        <p className="td-para" style={{ margin: 0 }}>{item.answer}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="td-overview-side">
                {departures.length > 0 && (
                  <div className="td-card td-dates-card">
                    <h3 className="td-section-title">📅 Upcoming Departures</h3>
                    <DepartureRows departures={departures} trek={trek} />
                  </div>
                )}

                <PaidRegisterLink slug={trek.slug || id} style={{ marginBottom: 16 }} />

                {highlights.length > 0 && (
                <div className="td-card td-highlights-card">
                  <h3 className="td-section-title">Trek Highlights</h3>
                  <ul className="td-highlights-list">
                    {highlights.map((highlight) => (
                      <li key={highlight.text} className="td-highlight-item">
                        <span className="td-highlight-icon">{highlight.icon}</span>
                        <span>{highlight.text}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                )}

                {discountCodes.length > 0 && (
                  <div className="td-card" style={{ marginTop: 16 }}>
                    <h3 className="td-section-title">Discount Offers</h3>
                    <div className="td-discount-codes">
                      {discountCodes.map((discount) => (
                        <div className="td-discount-item" key={discount.code}>
                          <span className="td-discount-code">{discount.code}</span>
                          <span className="td-discount-desc">{discount.desc}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {whyJoin.length > 0 && (
                  <div className="td-why-grid" style={{ marginTop: 16 }}>
                    {whyJoin.map((item) => (
                      <div className="td-why-card" key={item.title}>
                        <span className="td-why-icon">{item.icon}</span>
                        <strong>{item.title}</strong>
                        <p>{item.desc}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === "gallery" && (
          <div className="td-section">
            <h2 className="td-section-title">Photo Gallery</h2>
            <p className="td-muted">Hover to zoom · Click to view full screen</p>
            <div className="td-gallery-grid">
              {(trek.gallery || []).map((img, index) => (
                <div
                  className="td-gallery-item"
                  key={index}
                  onClick={() => setLightboxImg(img)}
                  role="button"
                  tabIndex={0}
                  aria-label={`View ${trek.name} photo ${index + 1}`}
                  onKeyDown={(e) => e.key === "Enter" && setLightboxImg(img)}
                >
                  <img src={img} alt={`${trek.name} - Photo ${index + 1}`} className="td-gallery-img" loading="lazy" />
                  <div className="td-gallery-zoom">🔍 View</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === "itinerary" && (
          <div className="td-section">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 8 }}>
              <h2 className="td-section-title" style={{ marginBottom: 0 }}>Trek Itinerary</h2>
              {(itinerary?.days?.length > 0) && (
                <button onClick={() => downloadItinerary(pdfData)} className="btn td-itinerary-btn" style={{ background: "linear-gradient(135deg,#065f46,#047857)", color: "#fff", border: "none", fontWeight: 700, fontSize: "0.82rem" }}>
                  Download PDF
                </button>
              )}
            </div>
            <p className="td-muted">
              {itineraryKeys.length > 1
                ? "Choose your departure route to see the itinerary"
                : itinerary?.days?.[0]?.title
                  ? itinerary.days[0].title
                  : "Itinerary"}
            </p>

            {itineraryKeys.length > 1 && (
              <div className="td-itinerary-selector" role="radiogroup" aria-label="Select departure route">
                {itineraryKeys.map((key) => {
                  const route = itineraries[key];
                  return (
                    <label key={key} className={`td-itinerary-option${activeItinerary === key ? " active" : ""}`}>
                      <input
                        type="radio"
                        name="itineraryRoute"
                        value={key}
                        checked={activeItinerary === key}
                        onChange={() => setActiveItinerary(key)}
                      />
                      <span className="td-itinerary-icon">{route.icon}</span>
                      <div>
                        <span className="td-itinerary-label">{route.label}</span>
                        <span className="td-itinerary-sublabel">{route.sublabel}</span>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}

            {itinerary.note && <div className="td-itinerary-note">⚠️ {itinerary.note}</div>}

            <div className="td-timeline">
              {(itinerary.days || []).map((day, dayIndex) => (
                <div className="td-timeline-day" key={dayIndex}>
                  {day.title ? <div className="td-timeline-day-title">{day.title}</div> : null}
                  <div className="td-timeline-events">
                    {(day.events || []).map((event, eventIndex) => (
                      <div className="td-timeline-event" key={eventIndex}>
                        <div className="td-timeline-time">{event.time}</div>
                        <div className="td-timeline-dot" />
                        <div className="td-timeline-desc"><ItineraryDescription text={event.desc} /></div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {bookingSteps.length > 0 && (
              <div className="td-card td-booking-steps-card">
                <h3 className="td-section-title">How to Book?</h3>
                <ol className="td-booking-steps">
                  {bookingSteps.map((step, index) => (
                    <li key={index} className="td-booking-step">
                      <span className="td-booking-step-num">{index + 1}</span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
                <div style={{ marginTop: 20, display: "flex", gap: 10, flexWrap: "wrap" }}>
                  <BookingCTA trek={trek} selectedDate={activeBookingDate} className="btn td-book-btn" />
                  <PaidRegisterLink slug={trek.slug || id} style={{ flexBasis: "100%" }} />
                  <a
                    href={buildShareWhatsAppUrl(trek, referralUrl, activeBookingDate)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn td-itinerary-btn"
                    style={{ background: "#25d366", color: "#fff", borderColor: "#25d366" }}
                  >
                    🔗 Share Trek
                  </a>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === "details" && (
          <div className="td-section">
            <div className="td-details-grid">
              <div className="td-card">
                <h2 className="td-section-title">Trek Details</h2>
                <table className="td-details-table">
                  <tbody>
                    {Object.entries({
                      "Difficulty Level": eventDetails.difficulty,
                      "Endurance Level": eventDetails.endurance,
                      "Base Village": eventDetails.baseVillage,
                      Region: eventDetails.region,
                      Duration: eventDetails.duration,
                      "Climb Time": eventDetails.climbTime,
                      Distance: eventDetails.distance,
                      Altitude: eventDetails.altitude,
                      "Drive from Pune": eventDetails.driveFromPune,
                      "Drive from Mumbai": eventDetails.driveMumbai,
                      "Best Time": eventDetails.bestTime,
                      "Trail Type": eventDetails.trailType,
                      "Minimum Group": eventDetails.minGroup,
                      "Wildlife Sanctuary": eventDetails.sanctuary,
                    })
                      .filter(([, value]) => value)
                      .map(([key, value]) => (
                        <tr key={key}>
                          <td className="td-table-key">{key}</td>
                          <td className="td-table-val">{value}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>

              <div>
                {pickups.length > 0 && (
                  <div className="td-card" style={{ marginBottom: 18 }}>
                    <h2 className="td-section-title">Pickup points</h2>
                    {pickups.map((group) => (
                      <div key={group.city} style={{ marginBottom: 12 }}>
                        <h3 className="td-subsection-title">{group.city}</h3>
                        <ul className="td-inclusions">
                          {group.points.map((point, index) => (
                            <li className="td-inclusion-item" key={`${group.city}-${index}`}>
                              {point.time ? `${point.time} — ` : ""}
                              {point.location}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}
                <div className="td-card">
                  <h2 className="td-section-title">Pricing</h2>
                  <div className="td-pricing-cards">
                    {pricing.map((price) => (
                      <div className="td-pricing-card" key={price.label}>
                        <div className="td-pricing-label">{price.label}</div>
                        {price.compareAt ? (
                          <div className="td-cta-orig">₹{Number(price.compareAt).toLocaleString("en-IN")}</div>
                        ) : null}
                        <div className="td-pricing-price">₹{Number(price.price).toLocaleString("en-IN")}<span>/person</span></div>
                        <BookingCTA
                          trek={{ ...trek, price: price.price }}
                          selectedDate={activeBookingDate}
                          className="btn td-pricing-book-btn"
                          label="Book Now"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <div className="td-card" style={{ marginTop: 18 }}>
                  <h3 className="td-section-title">What's Included / Not Included</h3>
                  <ul className="td-inclusions">
                    {[...includedItems, ...excludedItems].map((item) => (
                      <li key={item} className="td-inclusion-item">{item}</li>
                    ))}
                  </ul>
                </div>

                {carryItems.length > 0 && (
                  <div className="td-card" style={{ marginTop: 18 }}>
                    <h3 className="td-section-title">Things to Carry</h3>
                    <ul className="td-inclusions">
                      {carryItems.map((item) => (
                        <li key={item} className="td-inclusion-item">🎒 {item}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      <InstagramFeed placement="trip_page" limit={4} title="On our Instagram" subtitle="Photos and reels from recent batches." />

      {lightboxImg && (
        <div className="td-lightbox" onClick={() => setLightboxImg(null)}>
          <div className="td-lightbox-inner" onClick={(e) => e.stopPropagation()}>
            <img src={lightboxImg} alt={`${formattedName} full view`} />
            <button className="td-lightbox-close" onClick={() => setLightboxImg(null)}>✕</button>
          </div>
        </div>
      )}

      <div className="td-cta-bar">
        <div className="td-cta-info">
          <span className="td-cta-name">{trek.name}</span>
          <span className="td-cta-meta">{trek.location} · {trek.duration} · {trek.altitude}</span>
        </div>
        <div className="td-cta-price">
          <span className="td-cta-from">from</span>
          <span className="td-cta-amount">₹{trek.price}</span>
          {heroCompare ? (
            <span className="td-cta-orig">₹{Number(heroCompare).toLocaleString("en-IN")}</span>
          ) : null}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 2, alignItems: "center" }}>
          <BookingCTA trek={trek} selectedDate={activeBookingDate} className="btn td-cta-book-btn" label="Book Now" />
          <span style={{ fontSize: "0.68rem", color: "rgba(255,255,255,0.7)", whiteSpace: "nowrap" }}>
            Quick booking via WhatsApp
          </span>
        </div>
        <a
          href={buildShareWhatsAppUrl(trek, referralUrl, activeBookingDate)}
          target="_blank"
          rel="noopener noreferrer"
          className="btn td-cta-book-btn"
          style={{ background: "#25d366", borderColor: "#25d366" }}
          title="Share this trek"
        >
          🔗 Share
        </a>
      </div>
    </div>
  );
}

export default TrekDetails;
