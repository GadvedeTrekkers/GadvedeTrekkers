import { useState } from "react";
import { stayCapacityLabel, stayPerLabel, stayPriceLabel, pricingUnitOf } from "../../shared/stayTypes.js";
import "./stayTypePicker.css";

const inr = (n) => `₹${Number(n).toLocaleString("en-IN")}`;

function StayPhoto({ stay }) {
  const [n, setN] = useState(0);
  const imgs = stay.images || [];
  if (!imgs.length) {
    return <div className="stay-card__photo stay-card__photo--empty" aria-hidden="true"><span>⛺</span></div>;
  }
  return (
    <div className="stay-card__photo">
      <img src={imgs[n]} alt={`${stay.name} — photo ${n + 1}`} loading="lazy" />
      {imgs.length > 1 && (
        <div className="stay-card__dots" role="group" aria-label={`${stay.name} photos`}>
          {imgs.map((_, i) => (
            <button key={i} type="button" className={i === n ? "is-on" : ""} aria-label={`Photo ${i + 1}`} onClick={(e) => { e.stopPropagation(); setN(i); }} />
          ))}
        </div>
      )}
    </div>
  );
}

function introLine(stays) {
  const units = [...new Set(stays.map((s) => pricingUnitOf(s.pricingUnit)))];
  if (units.length === 1 && units[0] === "person") return "Prices are per person.";
  if (units.length === 1) {
    const labels = { tent: "per tent", room: "per room", unit: "per unit" };
    return `Prices are ${labels[units[0]] || "per unit"}.`;
  }
  return "Each stay is priced per person, per tent, per room or per unit, as shown.";
}

/**
 * "Choose your stay" — public camping page (Pratik t144u / t145u). `stays` are the ACTIVE stay types from the listing
 * (shared/stayTypes.js). The chosen stay is lifted to the page, which puts it into the WhatsApp booking message and the
 * /register link. Names, prices, pricing unit, capacity, amenities, text and photos all come from Admin → Camping.
 */
export default function StayTypePicker({ stays, selectedId, onSelect }) {
  if (!stays?.length) return null;
  return (
    <section className="stay-picker" id="stay-types" aria-labelledby="stay-picker-title" data-testid="stay-picker">
      <div className="stay-picker__head">
        <h2 id="stay-picker-title">Choose your stay</h2>
        <p>{stays.length} {stays.length === 1 ? "option" : "options"} at this campsite. {introLine(stays)}</p>
      </div>
      <div className="stay-picker__grid" role="radiogroup" aria-label="Stay type">
        {stays.map((s) => {
          const on = s.id === selectedId;
          const cap = stayCapacityLabel(s);
          const amenities = Array.isArray(s.amenities) ? s.amenities : [];
          return (
            <div
              key={s.id} role="radio" aria-checked={on} tabIndex={0}
              data-testid="stay-card" data-pricing-unit={pricingUnitOf(s.pricingUnit)}
              className={`stay-card ${on ? "is-selected" : ""}`}
              onClick={() => onSelect(on ? "" : s.id)}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(on ? "" : s.id); } }}
            >
              <StayPhoto stay={s} />
              <div className="stay-card__body">
                <div className="stay-card__top">
                  <h3>{s.name}</h3>
                  {cap && <span className="stay-card__cap">👥 {cap}</span>}
                </div>
                {s.description && <p className="stay-card__desc">{s.description}</p>}
                {amenities.length > 0 && (
                  <ul className="stay-card__amenities">
                    {amenities.map((a) => <li key={a}>{a}</li>)}
                  </ul>
                )}
                <div className="stay-card__foot">
                  <div className="stay-card__price">
                    <strong>{inr(s.price)}</strong><small>{stayPerLabel(s)}</small>
                    {s.originalPrice && s.originalPrice > s.price ? <del>{inr(s.originalPrice)}</del> : null}
                    <span className="visually-hidden">{stayPriceLabel(s.price, s)}</span>
                  </div>
                  <span className="stay-card__pick">{on ? "✓ Selected" : "Select"}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
