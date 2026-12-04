import { useEffect, useMemo, useRef, useState } from "react";
import { useAdminData } from "../hooks/useAdminData";
import { logActivity } from "../data/activityLogStorage";
import { getPickupLocationCatalog, getPickupLocationsForCity, rememberPickupLocations } from "../data/pickupLocationStorage";
import { apiRequest } from "../api/backendClient";
import { formatTimeFromInput, toTimeInputValue } from "../utils/pickupTime";
import InfoTooltip from "../components/InfoTooltip";
import StayTypesField from "./StayTypesField";
import { useToast } from "../components/Toast";
import { validateAdminForm, firstInvalidFieldKey, batchIndexFromMessage } from "./adminFormValidation";
import { mapAdminApiError, summariseFieldErrors } from "./adminErrorMessages";
import { isSavedSelectValueMissing, nativeInvalidToastMessage, numberInputStep } from "./adminNativeConstraints";
import { compressImageToJpeg } from "../utils/compressImage";
import {
  galleryUploadFailureMessages,
  isInlineImage,
  parseGalleryValue,
  uploadGalleryImage,
  uploadInlineGalleryImages,
} from "../services/productImageUpload";
import { friendlyStorageErrorMessage, isQuotaExceededError, QUOTA_CACHE_WARNING_TOAST } from "../utils/safeStorage";

const CITY_STOPS = {
  Mumbai: ["Dadar", "Thane", "Borivali", "Ghatkopar", "Andheri", "Bandra", "CST / CSMT", "Kurla", "Mulund", "Vashi", "Panvel", "Kalyan"],
  Pune: ["Shivajinagar", "Wakad", "Nigdi", "Katraj", "Kothrud", "Hadapsar", "Pimpri", "Chinchwad", "Hinjewadi", "Swargate", "Deccan", "Kharadi", "Nashik Phata"],
  Kasara: ["Kasara Railway Station", "Asangaon", "Shahapur", "Igatpuri"],
  "Base Village": ["Bari Village", "Pachnai Village", "Samrad Village", "Bhorgiri Base", "Dehene Village"],
  Nashik: ["CBS Bus Stand", "Gangapur Road", "Satpur", "Dwarka", "Cidco"],
  Thane: ["Thane Station (E)", "Thane Station (W)", "Kalwa", "Mulund Naka", "Airoli", "Ghansoli"],
  "Navi Mumbai": ["Vashi", "Nerul", "Belapur", "Panvel", "Kharghar", "Airoli", "Sanpada"],
  Aurangabad: ["MSRTC Bus Stand", "Jalna Road", "Cidco", "Padegaon"],
  Nagpur: ["Sitabuldi", "Dharampeth", "Hingna Road", "Kamptee Road", "Reshimbagh"],
  Kolhapur: ["Mahadwar Road", "Rankala", "Tarabai Park", "MSRTC Stand"],
};

function parseJsonValue(value, fallback) {
  try {
    return JSON.parse(value || JSON.stringify(fallback));
  } catch {
    return fallback;
  }
}

function FieldErrorList({ id, messages }) {
  if (!messages?.length) return null;
  return (
    <div id={id} className="invalid-feedback d-block" role="alert">
      {messages.map((message) => (
        <div key={message}>{message}</div>
      ))}
    </div>
  );
}

function focusFirstInvalidField(formEl, fields, errors) {
  const key = firstInvalidFieldKey(fields, errors);
  if (!key || !formEl) return;
  const root = formEl.querySelector(`[data-field-key="${key}"]`) || formEl;
  const invalid = root.querySelector("[aria-invalid='true']") || root.querySelector("input, select, textarea");
  root.scrollIntoView({ behavior: "smooth", block: "center" });
  if (invalid && typeof invalid.focus === "function") {
    invalid.focus();
  }
}

function inputInvalidProps(fieldKey, fieldErrors) {
  const invalid = Boolean(fieldErrors?.[fieldKey]?.length);
  return {
    className: invalid ? " is-invalid" : "",
    "aria-invalid": invalid || undefined,
    "aria-describedby": invalid ? `${fieldKey}-error` : undefined,
  };
}

function buildPickupOptions(city, savedLocations = []) {
  const options = new Map();

  savedLocations.forEach((entry) => {
    if (!entry?.location) return;
    options.set(entry.location, {
      location: entry.location,
      mapUrl: entry.mapUrl || "",
      source: "saved",
    });
  });

  (CITY_STOPS[city] || []).forEach((stop) => {
    if (!options.has(stop)) {
      options.set(stop, {
        location: stop,
        mapUrl: "",
        source: "preset",
      });
    }
  });

  return Array.from(options.values());
}

function PickupPointsField({ value, onChange, cities, errorMessages = [] }) {
  const parsed = useMemo(() => parseJsonValue(value, {}), [value]);
  const [savedLocations, setSavedLocations] = useState(() => getPickupLocationCatalog());
  const toast = useToast();

  const update = (next) => onChange(JSON.stringify(next));

  const toggleCity = (city) => {
    const next = { ...parsed };
    if (next[city]) delete next[city];
    else next[city] = [];
    update(next);
  };

  const addPoint = (city) => {
    update({ ...parsed, [city]: [...(parsed[city] || []), { time: "", location: "", mapUrl: "" }] });
  };

  const editPoint = (city, idx, field, val) => {
    const pts = [...(parsed[city] || [])];
    pts[idx] = { ...pts[idx], [field]: val };
    update({ ...parsed, [city]: pts });
  };

  const applySavedLocation = (city, idx, location) => {
    if (!location) return;
    const option = buildPickupOptions(city, getPickupLocationsForCity(city)).find((entry) => entry.location === location);
    editPoint(city, idx, "location", location);
    if (option?.mapUrl) {
      editPoint(city, idx, "mapUrl", option.mapUrl);
    }
    toast?.info(`Loaded saved pickup "${location}" for ${city}.`, 2400);
  };

  const commitPoint = (city, idx) => {
    const point = (parsed[city] || [])[idx];
    if (rememberPickupLocations([{ city, ...point }])) {
      setSavedLocations(getPickupLocationCatalog());
      toast?.success(`Saved pickup "${point.location}" for ${city}.`);
    }
  };

  const removePoint = (city, idx) => {
    update({ ...parsed, [city]: (parsed[city] || []).filter((_, i) => i !== idx) });
  };

  return (
    <div className="adm-pickups-wrap">
      <div className="small text-muted mb-2">
        Flow: choose the city, pick a saved stop or type a new one, add the Google Maps link if you have it, then save. The next trek can reuse the same pickup.
      </div>
      {errorMessages.length > 0 && (
        <div className="alert alert-danger py-2 px-3 small mb-3">
          {errorMessages.map((message) => (
            <div key={message}>{message}</div>
          ))}
        </div>
      )}
      <div className="adm-city-list mb-3">
        {cities.map((city) => (
          <label key={city} className="adm-city-check">
            <input type="checkbox" checked={!!parsed[city]} onChange={() => toggleCity(city)} />
            {city}
          </label>
        ))}
      </div>

      {Object.keys(parsed).map((city) => (
        <div key={city} className="adm-pickup-city mb-3">
          <div className="adm-pickup-city-header">
            <span>📍 {city}</span>
            <button type="button" className="btn btn-outline-success btn-sm py-0 px-2" onClick={() => addPoint(city)}>
              + Add Pickup
            </button>
          </div>
          {(parsed[city] || []).length === 0 && <p className="text-muted small mb-0 mt-1">No pickup points yet - click "+ Add Pickup"</p>}
          {(parsed[city] || []).map((pt, i) => (
            <div key={i} className="adm-pickup-row">
              <input
                type="time"
                className="form-control form-control-sm"
                value={toTimeInputValue(pt.time || "")}
                onChange={(e) => editPoint(city, i, "time", formatTimeFromInput(e.target.value))}
              />
              <input
                className="form-control form-control-sm"
                placeholder="Manual time (e.g. 09:00 PM)"
                value={pt.time || ""}
                onChange={(e) => editPoint(city, i, "time", e.target.value)}
              />
              <select className="form-select form-select-sm" value="" onChange={(e) => applySavedLocation(city, i, e.target.value)}>
                <option value="">- Use saved / preset pickup -</option>
                {buildPickupOptions(city, savedLocations.filter((entry) => entry.city === city)).map((stop) => (
                  <option key={`${city}_${stop.location}`} value={stop.location}>
                    {stop.location}{stop.source === "saved" ? " (saved)" : ""}
                  </option>
                ))}
              </select>
              <input
                className="form-control form-control-sm"
                placeholder="Pickup location"
                value={pt.location || ""}
                onChange={(e) => editPoint(city, i, "location", e.target.value)}
                onBlur={() => commitPoint(city, i)}
              />
              <input
                className="form-control form-control-sm"
                placeholder="Geo / Google Maps URL (optional)"
                value={pt.mapUrl || ""}
                onChange={(e) => editPoint(city, i, "mapUrl", e.target.value)}
                onBlur={() => commitPoint(city, i)}
              />
              <button type="button" className="btn btn-outline-danger btn-sm py-0 px-2" onClick={() => removePoint(city, i)}>x</button>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function TrekDatesField({ value, onChange, errorMessages = [] }) {
  const rows = parseJsonValue(value, []);

  const updateRows = (next) => onChange(JSON.stringify(next));

  const addRow = () => {
    updateRows([
      ...rows,
      { id: `date_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, date: "", endDate: "", label: "", departureCity: "", price: "", whatsappGroupLink: "" },
    ]);
  };

  const updateRow = (id, field, fieldValue) => {
    updateRows(rows.map((row) => (row.id === id ? { ...row, [field]: fieldValue } : row)));
  };

  const removeRow = (id) => {
    updateRows(rows.filter((row) => row.id !== id));
  };

  return (
    <div className="adm-pickups-wrap">
      <div className="small text-muted mb-2">
        Guide: add each departure batch date once. A WhatsApp group link is optional — leave it blank if the group is not ready yet.
      </div>
      {errorMessages.length > 0 && (
        <div className="alert alert-danger py-2 px-3 small mb-3">
          {errorMessages.map((message) => (
            <div key={message}>{message}</div>
          ))}
        </div>
      )}
      <div className="d-flex justify-content-between align-items-center mb-2">
        <div className="small text-muted">Add multiple departure dates. WhatsApp group links are optional.</div>
        <button type="button" className="btn btn-outline-success btn-sm" onClick={addRow}>+ Add Date</button>
      </div>

      {rows.length === 0 ? (
        <div className="text-muted small">No dates added yet.</div>
      ) : (
        rows.map((row, index) => {
          const rowMessages = errorMessages.filter((message) => batchIndexFromMessage(message) === index);
          const invalid = (test) => rowMessages.some((message) => test.test(message));
          const startInvalid = invalid(/start date|date is required/i);
          const endInvalid = invalid(/end date/i);
          const priceInvalid = invalid(/batch price/i);
          const waInvalid = invalid(/WhatsApp/i);
          const cls = (on) => `form-control form-control-sm${on ? " is-invalid" : ""}`;
          return (
          <div key={row.id} className={`border rounded-3 p-3 mb-3 ${rowMessages.length ? "bg-danger-subtle border-danger" : "bg-light"}`}>
            <div className="fw-semibold small mb-2">Batch {index + 1}</div>
            <div className="row g-2 align-items-end">
              <div className="col-md-3">
                <label className="form-label small fw-semibold mb-1">Start date</label>
                <input type="date" className={cls(startInvalid)} aria-invalid={startInvalid || undefined} value={row.date || ""} onChange={(e) => updateRow(row.id, "date", e.target.value)} />
              </div>
              <div className="col-md-3">
                <label className="form-label small fw-semibold mb-1">End date</label>
                <input type="date" className={cls(endInvalid)} aria-invalid={endInvalid || undefined} value={row.endDate || ""} onChange={(e) => updateRow(row.id, "endDate", e.target.value)} />
              </div>
              <div className="col-md-3">
                <label className="form-label small fw-semibold mb-1">Departure city</label>
                <input type="text" className="form-control form-control-sm" placeholder="Pune" value={row.departureCity || ""} onChange={(e) => updateRow(row.id, "departureCity", e.target.value)} />
              </div>
              <div className="col-md-3">
                <label className="form-label small fw-semibold mb-1">Batch price (₹)</label>
                <input type="number" step="any" className={cls(priceInvalid)} aria-invalid={priceInvalid || undefined} placeholder="Optional" value={row.price || ""} onChange={(e) => updateRow(row.id, "price", e.target.value)} />
              </div>
              <div className="col-md-3">
                <label className="form-label small fw-semibold mb-1">Label</label>
                <input type="text" className="form-control form-control-sm" placeholder="Weekend batch" value={row.label || ""} onChange={(e) => updateRow(row.id, "label", e.target.value)} />
              </div>
              <div className="col-md-8">
                <label className="form-label small fw-semibold mb-1">WhatsApp Group Link (optional)</label>
                <input type="text" inputMode="url" autoComplete="off" className={cls(waInvalid)} aria-invalid={waInvalid || undefined} placeholder="https://chat.whatsapp.com/..." value={row.whatsappGroupLink || ""} onChange={(e) => updateRow(row.id, "whatsappGroupLink", e.target.value)} />
                <div className="form-text">Leave blank if the group is not ready yet. If you add a link, it must start with http:// or https://.</div>
              </div>
              <div className="col-md-1">
                <button type="button" className="btn btn-outline-danger btn-sm w-100" onClick={() => removeRow(row.id)}>x</button>
              </div>
            </div>
          </div>
          );
        })
      )}
    </div>
  );
}

function ChecklistTextareaField({ value, onChange, options = [], manualPlaceholder = "Add one item per line" }) {
  const parsedItems = String(value || "")
    .split("\n")
    .map((item) => item.trim())
    .filter(Boolean);
  const selectedSet = new Set(parsedItems.filter((item) => options.includes(item)));

  const toggleOption = (option) => {
    const nextSelected = selectedSet.has(option)
      ? parsedItems.filter((item) => item !== option)
      : [...parsedItems, option];
    onChange(nextSelected.join("\n"));
  };

  return (
    <div className="adm-pickups-wrap">
      <div className="adm-city-list mb-3">
        {options.map((option) => (
          <label key={option} className="adm-city-check">
            <input type="checkbox" checked={selectedSet.has(option)} onChange={() => toggleOption(option)} />
            {option}
          </label>
        ))}
      </div>
      <textarea
        className="form-control form-control-sm"
        rows={5}
        placeholder={manualPlaceholder}
        value={parsedItems.join("\n")}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

function DiscountCodesField({ value, onChange, enabled, onToggle, options = [] }) {
  const rows = String(value || "")
    .split("\n")
    .map((item) => item.trim())
    .filter(Boolean);
  const [selectedOption, setSelectedOption] = useState("");

  const addSelectedOption = () => {
    if (!selectedOption) return;
    const next = rows.includes(selectedOption) ? rows : [...rows, selectedOption];
    onChange(next.join("\n"));
    setSelectedOption("");
  };

  return (
    <div className="adm-pickups-wrap">
      <div className="d-flex align-items-center justify-content-between mb-3">
        <span className="small text-muted">Turn coupon visibility on or off for the trek page.</span>
        <label className="adm-city-check mb-0">
          <input type="checkbox" checked={!!enabled} onChange={(e) => onToggle(e.target.checked)} />
          Show Discount Coupons
        </label>
      </div>

      {enabled && (
        <>
          <div className="d-flex gap-2 mb-3">
            <select className="form-select form-select-sm" value={selectedOption} onChange={(e) => setSelectedOption(e.target.value)}>
              <option value="">- Select discount coupon -</option>
              {options.map((option) => (
                <option key={option} value={option}>{option}</option>
              ))}
            </select>
            <button type="button" className="btn btn-outline-success btn-sm" onClick={addSelectedOption}>Add Coupon</button>
          </div>
          <textarea
            className="form-control form-control-sm"
            rows={4}
            placeholder="Selected coupons appear here. You can also add custom coupon lines manually."
            value={rows.join("\n")}
            onChange={(e) => onChange(e.target.value)}
          />
        </>
      )}
    </div>
  );
}

function ImageGalleryField({ value, onChange, errorMessages = [], uploadSlug = "", storageKey = "" }) {
  const images = parseGalleryValue(value);
  const [uploadError, setUploadError] = useState("");
  const [compressing, setCompressing] = useState(false);
  const [urlDraft, setUrlDraft] = useState("");

  const updateImages = (next) => onChange(JSON.stringify(next));

  const handleFiles = async (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (!files.length) return;

    setUploadError("");
    setCompressing(true);
    try {
      // 1) Compress in the browser (drops EXIF/GPS). 2) Upload to photo storage through the admin API.
      // Only the returned https URL goes into the form, so the listing never carries base64 photos.
      const added = [];
      const problems = [];
      for (let index = 0; index < files.length; index += 1) {
        const name = files[index]?.name || `image ${index + 1}`;
        let dataUrl;
        try {
          const compressed = await compressImageToJpeg(files[index]);
          dataUrl = compressed?.dataUrl;
          if (!dataUrl) throw new Error("Upload a JPG, PNG or WebP under 10 MB.");
        } catch (error) {
          problems.push(`${name}: ${error?.message || "Upload a JPG, PNG or WebP under 10 MB."}`);
          continue;
        }
        try {
          added.push(await uploadGalleryImage(dataUrl, { slug: uploadSlug, storageKey }));
        } catch (error) {
          problems.push(`${name}: could not be uploaded to photo storage (${error?.message || "upload failed"}). It was not added. Please try again.`);
        }
      }
      if (added.length) updateImages([...images, ...added]);
      if (problems.length) {
        setUploadError(`Could not add ${problems.length === files.length ? "these images" : "some images"}. ${problems.join(" ")}`);
      }
    } finally {
      setCompressing(false);
    }
  };

  const addUrl = () => {
    const url = urlDraft.trim();
    if (!url) return;
    if (!/^https:\/\//i.test(url) && !url.startsWith("/")) {
      setUploadError("Paste a full https:// image link (for example a Supabase Storage link), or upload a photo from your computer.");
      return;
    }
    setUploadError("");
    updateImages([...images, url]);
    setUrlDraft("");
  };

  const removeImage = (index) => {
    updateImages(images.filter((_, i) => i !== index));
  };

  const inlineCount = images.filter(isInlineImage).length;

  return (
    <div className="adm-pickups-wrap">
      <div className="small text-muted mb-2">
        Upload photos from your system (they are stored in photo storage), or paste an https:// image link. The banner preview uses cover crop so you can check how the hero will look.
      </div>
      {compressing && <div className="small text-muted mb-2">Uploading images…</div>}
      {uploadError && <div className="small text-danger mb-2" role="alert">{uploadError}</div>}
      {inlineCount > 0 && (
        <div className="small text-warning-emphasis mb-2">
          {inlineCount} photo{inlineCount === 1 ? " is" : "s are"} stored inside this listing. They will be moved to photo storage when you save.
        </div>
      )}
      <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple className={`form-control form-control-sm mb-2${errorMessages.length ? " is-invalid" : ""}`} aria-invalid={errorMessages.length ? true : undefined} onChange={handleFiles} disabled={compressing} />
      <div className="input-group input-group-sm mb-3">
        <input type="text" inputMode="url" className="form-control" placeholder="https://… image link" value={urlDraft} onChange={(e) => setUrlDraft(e.target.value)} aria-label="Image link" />
        <button type="button" className="btn btn-outline-success" onClick={addUrl} disabled={compressing}>Add Link</button>
      </div>
      <FieldErrorList messages={errorMessages} />
      <div className="row g-3">
        {images.map((image, index) => (
          <div className="col-md-4" key={`${index}_${String(image).slice(0, 24)}`}>
            <div className="border rounded-3 p-2 h-100 bg-light">
              <div className="small fw-semibold mb-2">Banner Preview {index + 1}</div>
              <div style={{ aspectRatio: "16 / 7", overflow: "hidden", borderRadius: 10, background: "#d1d5db" }}>
                <img src={image} alt={`Preview ${index + 1}`} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
              </div>
              <button type="button" className="btn btn-outline-danger btn-sm mt-2 w-100" onClick={() => removeImage(index)}>Remove Image</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function DeparturePlansField({ value, onChange, cityOptions = [] }) {
  const plans = parseJsonValue(value, {});
  const selectedCities = Object.keys(plans);
  const [activeCity, setActiveCity] = useState(selectedCities[0] || "");
  const [savedLocations, setSavedLocations] = useState(() => getPickupLocationCatalog());

  useEffect(() => {
    if (selectedCities.length === 0) {
      setActiveCity("");
      return;
    }
    if (!selectedCities.includes(activeCity)) {
      setActiveCity(selectedCities[0]);
    }
  }, [activeCity, selectedCities]);

  const updatePlans = (next) => onChange(JSON.stringify(next));

  const addCity = (city) => {
    if (plans[city]) {
      setActiveCity(city);
      return;
    }
    updatePlans({ ...plans, [city]: { price: "", pickupPoints: [], itinerary: "" } });
    setActiveCity(city);
  };

  const removeCity = (city) => {
    const next = { ...plans };
    delete next[city];
    updatePlans(next);
  };

  const updatePlan = (city, field, fieldValue) => {
    updatePlans({ ...plans, [city]: { ...plans[city], [field]: fieldValue } });
  };

  const addPickup = (city) => {
    const current = plans[city] || { pickupPoints: [] };
    updatePlan(city, "pickupPoints", [...(current.pickupPoints || []), { time: "", location: "", mapUrl: "" }]);
  };

  const updatePickup = (city, index, field, fieldValue) => {
    const current = plans[city] || { pickupPoints: [] };
    const nextPickups = [...(current.pickupPoints || [])];
    nextPickups[index] = { ...(nextPickups[index] || {}), [field]: fieldValue };
    updatePlan(city, "pickupPoints", nextPickups);
  };

  const applySavedPickup = (city, index, location) => {
    if (!location) return;
    const option = buildPickupOptions(city, getPickupLocationsForCity(city)).find((entry) => entry.location === location);
    const current = plans[city] || { pickupPoints: [] };
    const nextPickups = [...(current.pickupPoints || [])];
    nextPickups[index] = {
      ...(nextPickups[index] || {}),
      location,
      mapUrl: option?.mapUrl || nextPickups[index]?.mapUrl || "",
    };
    updatePlan(city, "pickupPoints", nextPickups);
  };

  const commitPickup = (city, index) => {
    const point = (plans[city]?.pickupPoints || [])[index];
    if (rememberPickupLocations([{ city, ...point }])) {
      setSavedLocations(getPickupLocationCatalog());
    }
  };

  const removePickup = (city, index) => {
    const current = plans[city] || { pickupPoints: [] };
    updatePlan(city, "pickupPoints", (current.pickupPoints || []).filter((_, i) => i !== index));
  };

  return (
    <div className="adm-pickups-wrap">
      <div className="small text-muted mb-2">
        Add departure cities once, then switch between city tabs. Data stays saved while switching and is removed only if you click remove.
      </div>

      <div className="adm-city-list mb-3">
        {cityOptions.map((city) => (
          <button key={city} type="button" className="btn btn-outline-success btn-sm" onClick={() => addCity(city)}>
            {plans[city] ? `Edit ${city}` : `+ ${city}`}
          </button>
        ))}
      </div>

      {selectedCities.length === 0 ? (
        <div className="text-muted small">No departure city selected yet.</div>
      ) : (
        <>
          <div className="adm-city-list mb-3">
            {selectedCities.map((city) => (
              <label key={city} className="adm-city-check">
                <input type="radio" name="departure-city-editor" checked={activeCity === city} onChange={() => setActiveCity(city)} />
                {city}
              </label>
            ))}
          </div>

          {activeCity && (
            <div className="border rounded-3 p-3 mb-3 bg-light">
              <div className="d-flex justify-content-between align-items-center mb-3">
                <div className="fw-semibold">{activeCity} Settings</div>
                <button type="button" className="btn btn-outline-danger btn-sm" onClick={() => removeCity(activeCity)}>
                  Remove {activeCity}
                </button>
              </div>

              <div className="row g-3">
                <div className="col-md-4">
                  <label className="form-label small fw-semibold mb-1">{activeCity} Price (INR)</label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    className="form-control form-control-sm"
                    placeholder={`Enter ${activeCity} price`}
                    value={plans[activeCity]?.price ?? ""}
                    onChange={(e) => updatePlan(activeCity, "price", e.target.value)}
                  />
                </div>

                <div className="col-md-8">
                  <div className="d-flex justify-content-between align-items-center">
                    <label className="form-label small fw-semibold mb-1">{activeCity} Pickup Points</label>
                    <button type="button" className="btn btn-outline-success btn-sm py-0 px-2" onClick={() => addPickup(activeCity)}>+ Add Pickup</button>
                  </div>

                  {(plans[activeCity]?.pickupPoints || []).length === 0 ? (
                    <div className="text-muted small mt-1">No pickup points added yet.</div>
                  ) : (
                    (plans[activeCity]?.pickupPoints || []).map((pickup, index) => (
                      <div key={`${activeCity}_${index}`} className="adm-pickup-row">
                        <input
                          className="form-control form-control-sm"
                          placeholder="Time (e.g. 08:30 PM)"
                          value={pickup.time || ""}
                          onChange={(e) => updatePickup(activeCity, index, "time", e.target.value)}
                        />
                        <select
                          className="form-select form-select-sm"
                          value={(CITY_STOPS[activeCity] || []).includes(pickup.location || "") ? pickup.location || "" : "__manual__"}
                          onChange={(e) => updatePickup(activeCity, index, "location", e.target.value === "__manual__" ? "" : e.target.value)}
                        >
                          <option value="">- Select stop -</option>
                          {(CITY_STOPS[activeCity] || []).map((stop) => (
                            <option key={stop} value={stop}>{stop}</option>
                          ))}
                          <option value="__manual__">Other (manual entry)</option>
                        </select>
                        <input
                          className="form-control form-control-sm"
                          placeholder="Manual pickup location"
                          value={pickup.location || ""}
                          onChange={(e) => updatePickup(activeCity, index, "location", e.target.value)}
                        />
                        <input
                          className="form-control form-control-sm"
                          placeholder="📍 Google Maps URL (optional)"
                          value={pickup.mapUrl || ""}
                          onChange={(e) => updatePickup(activeCity, index, "mapUrl", e.target.value)}
                        />
                        <button type="button" className="btn btn-outline-danger btn-sm py-0 px-2" onClick={() => removePickup(activeCity, index)}>x</button>
                      </div>
                    ))
                  )}
                </div>

                <div className="col-12">
                  <label className="form-label small fw-semibold mb-1">{activeCity} Itinerary</label>
                  <textarea
                    className="form-control form-control-sm"
                    rows={4}
                    placeholder={`One entry per line — format: Time|Description\nExample:\n06:00 AM|Meet at pickup point\n07:30 AM|Depart for base village\n12:00 PM|Summit`}
                    value={plans[activeCity]?.itinerary || ""}
                    onChange={(e) => updatePlan(activeCity, "itinerary", e.target.value)}
                  />
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function EnhancedDeparturePlansField({ value, onChange, cityOptions = [], errorMessages = [] }) {
  const plans = parseJsonValue(value, {});
  const selectedCities = Object.keys(plans);
  const [activeCity, setActiveCity] = useState(selectedCities[0] || "");
  const [savedLocations, setSavedLocations] = useState(() => getPickupLocationCatalog());
  const toast = useToast();

  useEffect(() => {
    if (selectedCities.length === 0) {
      setActiveCity("");
      return;
    }
    if (!selectedCities.includes(activeCity)) {
      setActiveCity(selectedCities[0]);
    }
  }, [activeCity, selectedCities]);

  const updatePlans = (next) => onChange(JSON.stringify(next));

  const addCity = (city) => {
    if (plans[city]) {
      setActiveCity(city);
      return;
    }
    updatePlans({ ...plans, [city]: { price: "", pickupPoints: [], itinerary: "" } });
    setActiveCity(city);
  };

  const removeCity = (city) => {
    const next = { ...plans };
    delete next[city];
    updatePlans(next);
  };

  const updatePlan = (city, field, fieldValue) => {
    updatePlans({ ...plans, [city]: { ...plans[city], [field]: fieldValue } });
  };

  const replacePickup = (city, index, patch) => {
    const current = plans[city] || { pickupPoints: [] };
    const nextPickups = [...(current.pickupPoints || [])];
    nextPickups[index] = { ...(nextPickups[index] || {}), ...patch };
    updatePlan(city, "pickupPoints", nextPickups);
  };

  const addPickup = (city) => {
    const current = plans[city] || { pickupPoints: [] };
    updatePlan(city, "pickupPoints", [...(current.pickupPoints || []), { time: "", location: "", mapUrl: "" }]);
  };

  const applySavedPickup = (city, index, location) => {
    if (!location) return;
    const option = buildPickupOptions(city, getPickupLocationsForCity(city)).find((entry) => entry.location === location);
    replacePickup(city, index, {
      location,
      mapUrl: option?.mapUrl || plans[city]?.pickupPoints?.[index]?.mapUrl || "",
    });
    toast?.info(`Loaded saved pickup "${location}" for ${city}.`, 2400);
  };

  const commitPickup = (city, index) => {
    const point = (plans[city]?.pickupPoints || [])[index];
    if (rememberPickupLocations([{ city, ...point }])) {
      setSavedLocations(getPickupLocationCatalog());
      toast?.success(`Saved pickup "${point.location}" for ${city}.`);
    }
  };

  const removePickup = (city, index) => {
    const current = plans[city] || { pickupPoints: [] };
    updatePlan(city, "pickupPoints", (current.pickupPoints || []).filter((_, i) => i !== index));
  };

  return (
    <div className="adm-pickups-wrap">
      <div className="small text-muted mb-2">
        Add departure cities once, then switch between city tabs. Saved pickup locations can be reused across treks, so you do not have to type them again.
      </div>
      <div className="small text-muted mb-3" style={{ background: "#f8f9fa", padding: "10px 12px", borderRadius: 8, borderLeft: "3px solid #198754" }}>
        Flow: 1. Add the departure city. 2. Add a pickup row. 3. Use a saved stop or type a new stop. 4. Pick time with the clock or manual text. 5. Add the maps link to remember the geo location for future treks.
      </div>
      {errorMessages.length > 0 && (
        <div className="alert alert-danger py-2 px-3 small mb-3">
          {errorMessages.map((message) => (
            <div key={message}>{message}</div>
          ))}
        </div>
      )}

      <div className="adm-city-list mb-3">
        {cityOptions.map((city) => (
          <button key={city} type="button" className="btn btn-outline-success btn-sm" onClick={() => addCity(city)}>
            {plans[city] ? `Edit ${city}` : `+ ${city}`}
          </button>
        ))}
      </div>

      {selectedCities.length === 0 ? (
        <div className="text-muted small">No departure city selected yet.</div>
      ) : (
        <>
          <div className="adm-city-list mb-3">
            {selectedCities.map((city) => (
              <label key={city} className="adm-city-check">
                <input type="radio" name="departure-city-editor" checked={activeCity === city} onChange={() => setActiveCity(city)} />
                {city}
              </label>
            ))}
          </div>

          {activeCity && (
            <div className="border rounded-3 p-3 mb-3 bg-light">
              <div className="d-flex justify-content-between align-items-center mb-3">
                <div className="fw-semibold">{activeCity} Settings</div>
                <button type="button" className="btn btn-outline-danger btn-sm" onClick={() => removeCity(activeCity)}>
                  Remove {activeCity}
                </button>
              </div>

              <div className="row g-3">
                <div className="col-md-4">
                  <label className="form-label small fw-semibold mb-1">{activeCity} Price (INR)</label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    className="form-control form-control-sm"
                    placeholder={`Enter ${activeCity} price`}
                    value={plans[activeCity]?.price ?? ""}
                    onChange={(e) => updatePlan(activeCity, "price", e.target.value)}
                  />
                </div>

                <div className="col-md-8">
                  <div className="d-flex justify-content-between align-items-center">
                    <label className="form-label small fw-semibold mb-1">
                      {activeCity} Pickup Points
                      <InfoTooltip text="Saved pickup locations for this city appear in the reuse dropdown. Manual entries still work and become reusable after save." />
                    </label>
                    <button type="button" className="btn btn-outline-success btn-sm py-0 px-2" onClick={() => addPickup(activeCity)}>+ Add Pickup</button>
                  </div>

                  {(plans[activeCity]?.pickupPoints || []).length === 0 ? (
                    <div className="text-muted small mt-1">No pickup points added yet.</div>
                  ) : (
                    (plans[activeCity]?.pickupPoints || []).map((pickup, index) => (
                      <div key={`${activeCity}_${index}`} className="adm-pickup-row">
                        <input
                          type="time"
                          className="form-control form-control-sm"
                          value={toTimeInputValue(pickup.time || "")}
                          onChange={(e) => replacePickup(activeCity, index, { time: formatTimeFromInput(e.target.value) })}
                        />
                        <input
                          className="form-control form-control-sm"
                          placeholder="Manual time (e.g. 08:30 PM)"
                          value={pickup.time || ""}
                          onChange={(e) => replacePickup(activeCity, index, { time: e.target.value })}
                        />
                        <select
                          className="form-select form-select-sm"
                          value=""
                          onChange={(e) => applySavedPickup(activeCity, index, e.target.value)}
                        >
                          <option value="">- Use saved / preset pickup -</option>
                          {buildPickupOptions(activeCity, savedLocations.filter((entry) => entry.city === activeCity)).map((option) => (
                            <option key={`${activeCity}_${option.location}`} value={option.location}>
                              {option.location}{option.source === "saved" ? " (saved)" : ""}
                            </option>
                          ))}
                        </select>
                        <select
                          className="form-select form-select-sm"
                          value={(CITY_STOPS[activeCity] || []).includes(pickup.location || "") ? pickup.location || "" : "__manual__"}
                          onChange={(e) => replacePickup(activeCity, index, { location: e.target.value === "__manual__" ? "" : e.target.value })}
                        >
                          <option value="">- Select stop -</option>
                          {(CITY_STOPS[activeCity] || []).map((stop) => (
                            <option key={stop} value={stop}>{stop}</option>
                          ))}
                          <option value="__manual__">Other (manual entry)</option>
                        </select>
                        <input
                          className="form-control form-control-sm"
                          placeholder="Manual pickup location"
                          value={pickup.location || ""}
                          onChange={(e) => replacePickup(activeCity, index, { location: e.target.value })}
                          onBlur={() => commitPickup(activeCity, index)}
                        />
                        <input
                          className="form-control form-control-sm"
                          placeholder="Geo / Google Maps URL (optional)"
                          value={pickup.mapUrl || ""}
                          onChange={(e) => replacePickup(activeCity, index, { mapUrl: e.target.value })}
                          onBlur={() => commitPickup(activeCity, index)}
                        />
                        <button type="button" className="btn btn-outline-danger btn-sm py-0 px-2" onClick={() => removePickup(activeCity, index)}>x</button>
                      </div>
                    ))
                  )}
                </div>

                <div className="col-12">
                  <label className="form-label small fw-semibold mb-1">{activeCity} Itinerary</label>
                  <textarea
                    className="form-control form-control-sm"
                    rows={4}
                    placeholder={`One entry per line - format: Time|Description\nExample:\n06:00 AM|Meet at pickup point\n07:30 AM|Depart for base village\n12:00 PM|Summit`}
                    value={plans[activeCity]?.itinerary || ""}
                    onChange={(e) => updatePlan(activeCity, "itinerary", e.target.value)}
                  />
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function ManagePage({
  title,
  icon,
  storageKey,
  fields,
  defaultForm,
  seedData = [],
  transformForm,
  afterSubmit,
  onPreview,
}) {
  const { data, add, update, remove, toggleActive } = useAdminData(storageKey, seedData);
  const [form, setForm] = useState(defaultForm);
  const [fieldErrors, setFieldErrors] = useState({});
  const [editId, setEditId] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [search, setSearch] = useState("");
  const [reimporting, setReimporting] = useState(false);
  const [saving, setSaving] = useState(false);
  const formRef = useRef(null);
  const [aiModal, setAiModal] = useState({ open: false, label: "", prompt: "" });
  const [copied, setCopied] = useState(false);
  const toast = useToast();

  const handleReimport = async () => {
    if (!window.confirm(`Re-import all ${seedData.length} items from seed data? This will add any missing items to Supabase.`)) {
      return;
    }

    setReimporting(true);
    try {
      const result = await apiRequest("/api/admin-tools/reimport-seed-data", {
        method: "POST",
        admin: true,
        body: { storageKey, seedData },
      });

      alert(`✅ Re-import complete!\n\nImported: ${result.imported}\nUpdated: ${result.updated}\nFailed: ${result.failed}\n\nRefreshing page...`);
      window.location.reload();
    } catch (error) {
      alert(`❌ Re-import error: ${error.message}`);
    } finally {
      setReimporting(false);
    }
  };

  const openAiPrompt = (f) => {
    const prompt = f.aiPrompt(form);
    setAiModal({ open: true, label: f.label, prompt });
    setCopied(false);
  };
  const copyPrompt = () => {
    navigator.clipboard.writeText(aiModal.prompt).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); });
  };

  const openCreate = () => {
    setForm(defaultForm);
    setFieldErrors({});
    setEditId(null);
    setShowForm(true);
  };

  const openEdit = (item) => {
    setForm({ ...defaultForm, ...item });
    setFieldErrors({});
    setEditId(item.id);
    setShowForm(true);
    setTimeout(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };

  const handleCancel = () => {
    setForm(defaultForm);
    setFieldErrors({});
    setEditId(null);
    setShowForm(false);
  };

  const updateField = (key, value) => {
    setForm((previous) => ({ ...previous, [key]: value }));
    setFieldErrors((previous) => {
      if (!previous[key]) return previous;
      const next = { ...previous };
      delete next[key];
      return next;
    });
  };

  const handleNativeInvalid = (e) => {
    // The browser blocks submit before onSubmit runs when an input fails native
    // checks (required, step, type="url"). Tell the admin which field it is.
    const el = e.target;
    const label = el?.closest?.("[class*='col-md-']")?.querySelector?.("label")?.textContent;
    toast?.error(nativeInvalidToastMessage(label, el?.validationMessage));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    try {
      const validationErrors = validateAdminForm(fields, form, { allowPastDates: Boolean(editId) });
      if (Object.keys(validationErrors).length > 0) {
        setFieldErrors(validationErrors);
        toast?.error(summariseFieldErrors(validationErrors, fields));
        setTimeout(() => focusFirstInvalidField(formRef.current, fields, validationErrors), 0);
        return;
      }

      let preparedForm = transformForm ? transformForm(form, { editId }) : form;
      setSaving(true);

      // Older listings can still hold base64 photos (saved before photo storage). Move them to storage
      // before saving so the database only ever gets https links.
      if (fields.some((f) => f.type === "imageGallery")) {
        const gallery = parseGalleryValue(preparedForm.imageGallery);
        if (gallery.some(isInlineImage)) {
          const moved = await uploadInlineGalleryImages(gallery, {
            slug: preparedForm.slug || preparedForm.shortName || preparedForm.name || preparedForm.title || "",
            storageKey,
          });
          if (moved.failures.length) {
            const messages = galleryUploadFailureMessages(moved.failures);
            setFieldErrors((previous) => ({ ...previous, imageGallery: messages }));
            toast?.error(`Not saved: ${messages.length} gallery photo${messages.length === 1 ? "" : "s"} could not be uploaded to photo storage. See the highlighted image gallery field.`);
            return;
          }
          preparedForm = { ...preparedForm, imageGallery: JSON.stringify(moved.images) };
          if (isInlineImage(preparedForm.image)) preparedForm.image = moved.images[0] || "";
        }
      }
      let result;
      if (editId) {
        result = await update(editId, preparedForm, { notify: false });
        logActivity({
          action: `${title.toUpperCase().replace(/\s+/g, "_")}_UPDATED`,
          actionLabel: `Updated ${title}: ${preparedForm.name || preparedForm.title || editId}`,
          details: `ID: ${editId}`,
          module: title,
          severity: "info",
        });
      } else {
        result = await add(preparedForm, { notify: false });
        logActivity({
          action: `${title.toUpperCase().replace(/\s+/g, "_")}_ADDED`,
          actionLabel: `Added new ${title}: ${preparedForm.name || preparedForm.title || "-"}`,
          details: `Name: ${preparedForm.name || preparedForm.title || "-"}`,
          module: title,
          severity: "info",
        });
      }
      const savedItem = result?.item ?? result;
      afterSubmit?.(savedItem, { editId });
      if (result?.cacheWrite && result.cacheWrite.ok === false && result.cacheWrite.quotaExceeded) {
        toast?.warning(QUOTA_CACHE_WARNING_TOAST);
      } else {
        toast?.success(editId ? `${title} updated successfully.` : `${title} saved successfully.`);
      }
      handleCancel();
    } catch (error) {
      if (isQuotaExceededError(error)) {
        toast?.error(friendlyStorageErrorMessage(error));
      } else {
        const mapped = mapAdminApiError(error, fields);
        if (Object.keys(mapped.fieldErrors || {}).length) {
          setFieldErrors((previous) => ({ ...previous, ...mapped.fieldErrors }));
          setTimeout(() => focusFirstInvalidField(formRef.current, fields, mapped.fieldErrors), 0);
        }
        toast?.error(mapped.message);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (id) => {
    const item = data.find((d) => d.id === id);
    if (window.confirm("Delete this item?")) {
      logActivity({
        action: `${title.toUpperCase().replace(/\s+/g, "_")}_DELETED`,
        actionLabel: `Deleted ${title}: ${item?.name || item?.title || id}`,
        details: `ID: ${id}`,
        module: title,
        severity: "warning",
      });
      remove(id);
    }
  };

  const filtered = data.filter((d) => Object.values(d).some((v) => String(v).toLowerCase().includes(search.toLowerCase())));
  const previewFields = fields.slice(0, 3);

  return (
    <div className="adm-page">
      <div className="adm-page-header">
        <h3 className="adm-page-title">{icon} {title}</h3>
        <div style={{ display: 'flex', gap: '10px' }}>
          {seedData.length > 0 && (
            <button 
              className="btn btn-outline-primary btn-sm px-3" 
              onClick={handleReimport}
              disabled={reimporting}
              title={`Re-import all ${seedData.length} items from seed data`}
            >
              {reimporting ? '⏳ Re-importing...' : '🔄 Re-import Seed Data'}
            </button>
          )}
          <button className="btn btn-success btn-sm px-3" onClick={openCreate}>+ Add New</button>
        </div>
      </div>

      {showForm && (
        <div className="adm-form-card" ref={formRef}>
          <h5 className="mb-4 fw-bold">{editId ? `Edit ${title}` : `Add New ${title}`}</h5>
          <form noValidate onSubmit={handleSubmit} onInvalidCapture={handleNativeInvalid}>
            <div className="row g-3">
              {fields.map((f) => (
                <div className={`col-md-${f.col || 6}`} key={f.key} data-field-key={f.key}>
                  <div className="d-flex align-items-center gap-2 mb-1">
                    <label className="form-label small fw-semibold mb-0">
                      {f.label}
                      {f.required && <span className="text-danger ms-1">*</span>}
                    </label>
                    {f.type === "departurePlans" && (
                      <InfoTooltip text="Pickup rows are stored inside departure plans. Reused locations only change data entry speed; the saved trek structure and customer flow stay the same." />
                    )}
                    {f.type === "trekDates" && (
                      <InfoTooltip text="Each batch needs a valid date. WhatsApp links stay optional, but if added they should be full links." />
                    )}
                    {f.aiPrompt && (
                      <button type="button" className="btn btn-sm py-0 px-2" style={{ fontSize: "0.7rem", background: "linear-gradient(135deg,#7c3aed,#a855f7)", color: "#fff", borderRadius: 6, lineHeight: 1.6 }} onClick={() => openAiPrompt(f)}>
                        ✨ AI Prompt
                      </button>
                    )}
                  </div>

                  {f.type === "select" ? (
                    <select className={`form-select form-select-sm${inputInvalidProps(f.key, fieldErrors).className}`} aria-invalid={inputInvalidProps(f.key, fieldErrors)["aria-invalid"]} aria-describedby={inputInvalidProps(f.key, fieldErrors)["aria-describedby"]} value={form[f.key] ?? ""} onChange={(e) => updateField(f.key, e.target.value)} aria-required={f.required || undefined}>
                      <option value="">- Select {f.label} -</option>
                      {isSavedSelectValueMissing(f.options, form[f.key]) && (
                        <option value={form[f.key]}>{form[f.key]} (current value)</option>
                      )}
                      {(f.options || []).map((o) => {
                        const value = typeof o === "string" ? o : o.value;
                        const label = typeof o === "string" ? o : o.label;
                        return (
                          <option key={value} value={value}>{label}</option>
                        );
                      })}
                    </select>
                  ) : f.type === "textarea" ? (
                    <textarea className={`form-control form-control-sm${inputInvalidProps(f.key, fieldErrors).className}`} aria-invalid={inputInvalidProps(f.key, fieldErrors)["aria-invalid"]} aria-describedby={inputInvalidProps(f.key, fieldErrors)["aria-describedby"]} rows={3} value={form[f.key] ?? ""} onChange={(e) => updateField(f.key, e.target.value)} placeholder={f.placeholder || ""} aria-required={f.required || undefined} />
                  ) : f.type === "pickups" ? (
                    <PickupPointsField value={form[f.key] ?? "{}"} onChange={(val) => updateField(f.key, val)} cities={f.cities || []} errorMessages={fieldErrors[f.key] || []} />
                  ) : f.type === "trekDates" ? (
                    <TrekDatesField value={form[f.key] ?? "[]"} onChange={(val) => updateField(f.key, val)} errorMessages={fieldErrors[f.key] || []} />
                  ) : f.type === "stayTypes" ? (
                    <StayTypesField value={form[f.key] ?? "[]"} onChange={(val) => updateField(f.key, val)} errorMessages={fieldErrors[f.key] || []} />
                  ) : f.type === "departurePlans" ? (
                    <EnhancedDeparturePlansField value={form[f.key] ?? "{}"} onChange={(val) => updateField(f.key, val)} cityOptions={f.cityOptions || []} errorMessages={fieldErrors[f.key] || []} />
                  ) : f.type === "checklistTextarea" ? (
                    <ChecklistTextareaField value={form[f.key] ?? ""} onChange={(val) => updateField(f.key, val)} options={f.options || []} manualPlaceholder={f.placeholder || ""} />
                  ) : f.type === "discountCodes" ? (
                    <DiscountCodesField
                      value={form[f.key] ?? ""}
                      onChange={(val) => updateField(f.key, val)}
                      enabled={!!form[f.toggleKey]}
                      onToggle={(checked) => updateField(f.toggleKey, checked)}
                      options={f.options || []}
                    />
                  ) : f.type === "imageGallery" ? (
                    <ImageGalleryField value={form[f.key] ?? "[]"} onChange={(val) => updateField(f.key, val)} errorMessages={fieldErrors[f.key] || []} uploadSlug={form.slug || form.shortName || form.name || form.title || ""} storageKey={storageKey} />
                  ) : (
                    <input type={f.type === "url" ? "text" : (f.type || "text")} inputMode={f.type === "url" || /Url$|URL$|Link$/.test(f.key || "") ? "url" : undefined} step={numberInputStep(f.type, f.step)} className={`form-control form-control-sm${inputInvalidProps(f.key, fieldErrors).className}`} aria-invalid={inputInvalidProps(f.key, fieldErrors)["aria-invalid"]} aria-describedby={inputInvalidProps(f.key, fieldErrors)["aria-describedby"]} value={form[f.key] ?? ""} onChange={(e) => updateField(f.key, e.target.value)} placeholder={f.placeholder || ""} aria-required={f.required || undefined} />
                  )}
                  {f.type !== "pickups" && f.type !== "departurePlans" && f.type !== "trekDates" && f.type !== "imageGallery" && f.type !== "stayTypes" && (
                    <FieldErrorList id={`${f.key}-error`} messages={fieldErrors[f.key]} />
                  )}
                  {f.helpText && (
                    <div style={{ fontSize: "0.71rem", color: "#6c757d", marginTop: 6, lineHeight: 1.55, background: "#f8f9fa", padding: "8px 12px", borderRadius: 6, borderLeft: "3px solid #adb5bd", whiteSpace: "pre-line" }}>
                      {f.helpText}
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="mt-4 d-flex gap-2">
              <button type="submit" className="btn btn-success btn-sm px-4" disabled={saving}>
                {saving ? (editId ? "Updating..." : "Saving...") : (editId ? "Update" : "Save Listing")}
              </button>
              {onPreview && <button type="button" className="btn btn-outline-primary btn-sm px-4" onClick={() => onPreview(form)} disabled={saving}>Preview</button>}
              <button type="button" className="btn btn-outline-secondary btn-sm" onClick={handleCancel}>Cancel</button>
            </div>
          </form>
        </div>
      )}

      {data.length > 0 && (
        <div className="adm-search-row">
          <input className="form-control form-control-sm adm-search" placeholder={`Search ${title.toLowerCase()}...`} value={search} onChange={(e) => setSearch(e.target.value)} />
          <span className="adm-count-badge">{filtered.length} item{filtered.length !== 1 ? "s" : ""}</span>
        </div>
      )}

      {data.length === 0 ? (
        <div className="adm-empty">
          <div className="adm-empty-icon">{icon}</div>
          <p className="adm-empty-text">No {title.toLowerCase()} yet.</p>
          <button className="btn btn-success btn-sm" onClick={openCreate}>+ Add First {title}</button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="adm-empty">
          <p className="adm-empty-text">No results for "{search}"</p>
        </div>
      ) : (
        <div className="adm-table-wrap">
          <table className="table table-hover adm-table mb-0">
            <thead>
              <tr>
                {previewFields.map((f) => (
                  <th key={f.key}>{f.label}</th>
                ))}
                <th style={{ width: 80 }}>Status</th>
                <th style={{ width: onPreview ? 180 : 120 }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((item) => (
                <tr key={item.id}>
                  {previewFields.map((f) => (
                    <td key={f.key} className="text-truncate" style={{ maxWidth: 200 }}>
                      {f.key === "image" ? (
                        <img src={item[f.key]} alt="" className="adm-thumb" onError={(e) => (e.target.style.display = "none")} />
                      ) : f.type === "pickups" ? (
                        (() => {
                          try {
                            const pts = JSON.parse(item[f.key] || "{}");
                            const cities = Object.keys(pts);
                            return cities.length ? cities.join(", ") : "-";
                          } catch {
                            return "-";
                          }
                        })()
                      ) : (
                        item[f.key] || "-"
                      )}
                    </td>
                  ))}
                  <td>
                    <button
                      className={`adm-toggle-btn ${item.active !== false ? "adm-toggle-on" : "adm-toggle-off"}`}
                      onClick={() => {
                        const nextState = item.active === false ? "Live" : "Offline";
                        logActivity({
                          action: `${title.toUpperCase().replace(/\s+/g, "_")}_STATUS_CHANGED`,
                          actionLabel: `Marked ${title} ${nextState}: ${item.name || item.title || item.id}`,
                          details: `ID: ${item.id} -> ${nextState}`,
                          module: title,
                          severity: "info",
                        });
                        toggleActive(item.id);
                      }}
                      title={item.active !== false ? "Click to take offline" : "Click to go live"}
                    >
                      {item.active !== false ? "Live" : "Off"}
                    </button>
                  </td>
                  <td>
                    <button className="btn btn-outline-primary btn-sm me-1" onClick={() => openEdit(item)}>Edit</button>
                    {onPreview && (
                      <button className="btn btn-outline-success btn-sm me-1" onClick={() => onPreview(item)}>Preview</button>
                    )}
                    <button className="btn btn-outline-danger btn-sm" onClick={() => handleDelete(item.id)}>Del</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {/* ── AI Prompt Modal ── */}
      {aiModal.open && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <div style={{ background: "#fff", borderRadius: 12, maxWidth: 680, width: "100%", maxHeight: "85vh", display: "flex", flexDirection: "column", boxShadow: "0 24px 64px rgba(0,0,0,0.3)" }}>
            <div style={{ padding: "16px 20px", borderBottom: "1px solid #e5e7eb", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <span style={{ fontSize: "0.7rem", fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: "#7c3aed" }}>✨ AI Prompt</span>
                <div style={{ fontWeight: 700, fontSize: "0.95rem", marginTop: 2 }}>{aiModal.label}</div>
              </div>
              <button type="button" className="btn-close" onClick={() => setAiModal({ open: false, label: "", prompt: "" })} />
            </div>
            <div style={{ padding: 20, overflowY: "auto", flex: 1 }}>
              <p style={{ fontSize: "0.8rem", color: "#6b7280", marginBottom: 10 }}>Copy this prompt and paste it into ChatGPT or Claude to generate content for this field.</p>
              <pre style={{ background: "#f5f3ff", border: "1px solid #ddd6fe", borderRadius: 8, padding: 16, fontSize: "0.82rem", whiteSpace: "pre-wrap", wordBreak: "break-word", color: "#1e1b4b", lineHeight: 1.7 }}>{aiModal.prompt}</pre>
            </div>
            <div style={{ padding: "12px 20px", borderTop: "1px solid #e5e7eb", display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setAiModal({ open: false, label: "", prompt: "" })}>Close</button>
              <button type="button" className="btn btn-sm px-4" style={{ background: copied ? "#059669" : "linear-gradient(135deg,#7c3aed,#a855f7)", color: "#fff", border: "none", borderRadius: 6 }} onClick={copyPrompt}>
                {copied ? "✓ Copied!" : "📋 Copy Prompt"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default ManagePage;
