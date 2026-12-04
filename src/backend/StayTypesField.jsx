import { useMemo, useState } from "react";
import {
  MAX_STAY_TYPES,
  MAX_STAY_IMAGES,
  MAX_STAY_AMENITIES,
  PRICING_UNITS,
  pricingUnitOf,
  stayPerLabel,
} from "../../shared/stayTypes.js";

/**
 * Admin editor for a camping event's stay types (Pratik t144u / t145u: "Customise options to add these stays").
 * Stored as a JSON string in the listing's `stayTypes` field. The admin can add any stay by typing a free-text name;
 * the quick-add chips only pre-fill the NAME (Tent, Bamboo Pods, White Luxury Tents, Chalets, Luxury Rooms).
 * Each stay has its own pricing unit (per person / tent / room / unit), price, capacity, description, amenity chips,
 * photos and display order. No delete and no export: a stay you no longer offer is switched Inactive.
 */
const QUICK_NAMES = ["Tent", "Bamboo Pods", "White Luxury Tents", "Chalets", "Luxury Rooms"];

const parse = (value) => {
  try { const v = JSON.parse(value || "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
};

function AmenityChips({ amenities = [], onChange, id }) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const t = draft.trim();
    if (!t) return;
    if (amenities.length >= MAX_STAY_AMENITIES) return;
    if (amenities.some((a) => a.trim().toLowerCase() === t.toLowerCase())) { setDraft(""); return; }
    onChange([...amenities, t.slice(0, 40)]);
    setDraft("");
  };
  return (
    <div>
      <label className="form-label small fw-semibold mb-1" htmlFor={`stay-amenity-${id}`}>Amenities (optional) — type one and press Add</label>
      <div className="d-flex flex-wrap gap-1 mb-2">
        {amenities.map((a) => (
          <span key={a} className="badge rounded-pill text-bg-light border fw-semibold" style={{ fontSize: "0.78rem", padding: "6px 8px 6px 10px" }}>
            {a}
            <button
              type="button"
              className="btn btn-link p-0 ms-1 align-baseline"
              style={{ fontSize: "0.9rem", lineHeight: 1, textDecoration: "none", color: "#6b7280" }}
              aria-label={`Remove ${a}`}
              onClick={() => onChange(amenities.filter((x) => x !== a))}
            >×</button>
          </span>
        ))}
      </div>
      {amenities.length < MAX_STAY_AMENITIES ? (
        <div className="d-flex gap-2">
          <input
            id={`stay-amenity-${id}`}
            className="form-control form-control-sm"
            maxLength={40}
            placeholder="e.g. Attached washroom, Lake view"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
            data-testid="stay-amenity-input"
          />
          <button type="button" className="btn btn-outline-secondary btn-sm text-nowrap" onClick={add} data-testid="stay-amenity-add">Add</button>
        </div>
      ) : (
        <div className="small text-muted">Maximum of {MAX_STAY_AMENITIES} amenities on a stay.</div>
      )}
    </div>
  );
}

export default function StayTypesField({ value, onChange, errorMessages = [] }) {
  const rows = useMemo(() => parse(value), [value]);
  const commit = (next) => onChange(JSON.stringify(next));
  const addRow = (name = "") => {
    if (rows.length >= MAX_STAY_TYPES) return;
    commit([...rows, {
      id: `stay_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name, pricingUnit: "person", price: "", originalPrice: "", capacity: "",
      description: "", amenities: [], images: [], imagesText: "", active: true,
      sortOrder: (rows.length + 1) * 10,
    }]);
  };
  const update = (id, patch) => commit(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const have = new Set(rows.map((r) => String(r.name || "").trim().toLowerCase()));
  const quick = QUICK_NAMES.filter((n) => !have.has(n.toLowerCase()));

  return (
    <div className="adm-pickups-wrap" data-testid="stay-types-editor">
      <div className="small text-muted mb-2">
        Add any kind of stay this camp offers — type your own name, or start from a quick-add. Each stay has its own
        price, charged <strong>per person, per tent, per room or per unit</strong> as you choose. Visitors pick one on
        the camping page and in the payment-registration form. Switch a stay <strong>Inactive</strong> to hide it — nothing is deleted.
      </div>
      {errorMessages.length > 0 && (
        <div className="alert alert-danger py-2 px-3 small mb-3">{errorMessages.map((m) => <div key={m}>{m}</div>)}</div>
      )}
      <div className="d-flex flex-wrap gap-2 align-items-center mb-3">
        <button type="button" className="btn btn-outline-success btn-sm" onClick={() => addRow()} disabled={rows.length >= MAX_STAY_TYPES} data-testid="stay-add-custom">+ Add stay type</button>
        {quick.length > 0 && <span className="small text-muted ms-1">Quick add (fills the name only):</span>}
        {quick.map((n) => (
          <button key={n} type="button" className="btn btn-light btn-sm border" onClick={() => addRow(n)}>{n}</button>
        ))}
      </div>

      {rows.length === 0 ? (
        <div className="text-muted small">No stay types yet. The camp shows its single price until you add one.</div>
      ) : rows.map((row, index) => {
        const unit = pricingUnitOf(row.pricingUnit);
        const per = stayPerLabel({ pricingUnit: unit });
        return (
          <div key={row.id || index} className={`border rounded-3 p-3 mb-3 ${row.active === false ? "bg-light" : "bg-white"}`} style={row.active === false ? { opacity: 0.75 } : undefined} data-testid="stay-type-row">
            <div className="d-flex justify-content-between align-items-center mb-2">
              <div className="fw-semibold small">Stay {index + 1}{row.name ? ` — ${row.name}` : ""}</div>
              <div className="form-check form-switch m-0">
                <input className="form-check-input" type="checkbox" role="switch" id={`stay-active-${row.id}`} checked={row.active !== false} onChange={(e) => update(row.id, { active: e.target.checked })} />
                <label className="form-check-label small fw-semibold" htmlFor={`stay-active-${row.id}`}>{row.active === false ? "Inactive" : "Active"}</label>
              </div>
            </div>
            <div className="row g-2">
              <div className="col-md-4">
                <label className="form-label small fw-semibold mb-1">Name</label>
                <input className="form-control form-control-sm" value={row.name || ""} maxLength={60} placeholder="e.g. Swiss Cottage, Tree House" onChange={(e) => update(row.id, { name: e.target.value })} data-testid="stay-name" />
              </div>
              <div className="col-md-3">
                <label className="form-label small fw-semibold mb-1">Priced</label>
                <select className="form-select form-select-sm" value={unit} onChange={(e) => update(row.id, { pricingUnit: e.target.value })} data-testid="stay-pricing-unit">
                  {PRICING_UNITS.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
                </select>
              </div>
              <div className="col-6 col-md-2">
                <label className="form-label small fw-semibold mb-1">Price {per} (₹)</label>
                <input type="number" min="1" className="form-control form-control-sm" value={row.price ?? ""} onChange={(e) => update(row.id, { price: e.target.value })} />
              </div>
              <div className="col-6 col-md-3">
                <label className="form-label small fw-semibold mb-1">Old price {per} (₹)</label>
                <input type="number" min="1" className="form-control form-control-sm" placeholder="Optional" value={row.originalPrice ?? ""} onChange={(e) => update(row.id, { originalPrice: e.target.value })} />
              </div>
              <div className="col-6 col-md-2">
                <label className="form-label small fw-semibold mb-1">Sleeps (max guests)</label>
                <input type="number" min="1" max="100" className="form-control form-control-sm" value={row.capacity ?? ""} onChange={(e) => update(row.id, { capacity: e.target.value })} />
              </div>
              <div className="col-6 col-md-2">
                <label className="form-label small fw-semibold mb-1">Display order</label>
                <input type="number" className="form-control form-control-sm" value={row.sortOrder ?? ""} onChange={(e) => update(row.id, { sortOrder: e.target.value })} />
              </div>
              <div className="col-12">
                <label className="form-label small fw-semibold mb-1">Description</label>
                <textarea className="form-control form-control-sm" rows={2} maxLength={400} placeholder="What the stay is like, bedding, bathroom, view …" value={row.description || ""} onChange={(e) => update(row.id, { description: e.target.value })} />
              </div>
              <div className="col-12">
                <AmenityChips amenities={Array.isArray(row.amenities) ? row.amenities : []} onChange={(amenities) => update(row.id, { amenities })} id={row.id} />
              </div>
              <div className="col-12">
                <label className="form-label small fw-semibold mb-1">Photos — one https image link per line (max {MAX_STAY_IMAGES})</label>
                <textarea
                  className="form-control form-control-sm" rows={2} placeholder="https://…/bamboo-pod-1.jpg"
                  value={row.imagesText ?? (Array.isArray(row.images) ? row.images.join("\n") : "")}
                  onChange={(e) => update(row.id, { imagesText: e.target.value, images: e.target.value.split("\n").map((u) => u.trim()).filter(Boolean).slice(0, MAX_STAY_IMAGES) })}
                />
                {Array.isArray(row.images) && row.images.length > 0 && (
                  <div className="d-flex gap-2 mt-2 flex-wrap">
                    {row.images.map((u, n) => <img key={`${u}_${n}`} src={u} alt="" style={{ width: 72, height: 52, objectFit: "cover", borderRadius: 8, border: "1px solid #e5e7eb" }} />)}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
