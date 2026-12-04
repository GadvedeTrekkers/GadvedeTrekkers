/**
 * /registration-status — customers check whether their payment registration is confirmed, using the reference number
 * (GTP-YYMMDD-XXXXX) plus the mobile number OR email they used on the /register form. The backend returns trip and
 * status fields only (no contact details, UTR or screenshot). noindex.
 */
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { paymentRegistrationsApi, SubmitError } from "../../api/paymentRegistrations.api";
import { formatWhatsappDisplay, getWhatsappNumber, waUrl } from "../../config/whatsappSetting";
import { normalizeReference } from "../../../shared/registrationStatus.js";
import "./PaymentRegistration.css";

const inr = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;
function when(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
}
function tripDate(r) {
  if (r.tripDateLabel && !r.tripDateLabel.startsWith("Other")) return r.tripDateLabel;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(r.tripDate || ""))) return r.tripDate || "";
  return new Date(`${r.tripDate}T00:00:00+05:30`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
}

export default function RegistrationStatus() {
  const [params] = useSearchParams();
  const [reference, setReference] = useState(normalizeReference(params.get("ref") || ""));
  const [contact, setContact] = useState("");
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    document.title = "Check Registration Status | Gadvede Trekkers";
    let robots = document.head.querySelector('meta[name="robots"]');
    const before = robots?.getAttribute("content") ?? null;
    if (!robots) { robots = document.createElement("meta"); robots.setAttribute("name", "robots"); document.head.appendChild(robots); }
    robots.setAttribute("content", "noindex, follow");
    return () => { if (before == null) robots.remove(); else robots.setAttribute("content", before); };
  }, []);

  async function check(e) {
    e?.preventDefault();
    setLoading(true);
    setFormError("");
    setErrors({});
    try {
      const data = await paymentRegistrationsApi.status({ reference: normalizeReference(reference), contact: contact.trim() });
      setResult(data);
    } catch (err) {
      setResult(null);
      setErrors(err instanceof SubmitError ? err.errors : {});
      setFormError(err.message || "Could not check the status right now. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  const number = formatWhatsappDisplay(getWhatsappNumber());
  const waMessage = result ? `Hi Gadvede Trekkers, I want to check my registration. Reference: ${result.reference}.` : "";

  return (
    <section className="preg-page">
      <div className="preg-wrap">
        <div className="preg-card">
          <h1 className="preg-status-title">Check your registration status</h1>
          <p className="preg-muted">Enter your reference number and the mobile number or email you used on the registration form.</p>
          <form onSubmit={check} noValidate>
            <div className={`preg-field${errors.reference ? " preg-field--error" : ""}`}>
              <label className="preg-label" htmlFor="rs-reference">Reference number</label>
              <input id="rs-reference" type="text" autoCapitalize="characters" autoComplete="off" placeholder="GTP-261204-ABCDE"
                value={reference} onChange={(e) => setReference(e.target.value)} aria-invalid={Boolean(errors.reference)} />
              {errors.reference ? <span className="preg-error">{errors.reference}</span> : null}
            </div>
            <div className={`preg-field${errors.contact ? " preg-field--error" : ""}`} style={{ marginTop: 12 }}>
              <label className="preg-label" htmlFor="rs-contact">Mobile number or email</label>
              <input id="rs-contact" type="text" autoComplete="off" placeholder="10-digit mobile or email"
                value={contact} onChange={(e) => setContact(e.target.value)} aria-invalid={Boolean(errors.contact)} />
              {errors.contact ? <span className="preg-error">{errors.contact}</span> : null}
            </div>
            {formError ? <p className="preg-error" role="alert" style={{ marginTop: 10 }}>{formError}</p> : null}
            <div className="preg-actions" style={{ justifyContent: "flex-start", marginTop: 14 }}>
              <button type="submit" className="preg-btn preg-btn--primary" disabled={loading}>{loading ? "Checking…" : result ? "Check again" : "Check status"}</button>
              <Link className="preg-btn preg-btn--ghost" to="/register">Register a payment</Link>
            </div>
          </form>
        </div>

        {result ? (
          <div className={`preg-card preg-status-result preg-status-result--${result.status}`} role="status" aria-live="polite">
            <div className="preg-status-head">
              <span className="preg-muted">Status</span>
              <strong className={`preg-badge preg-badge--${result.status}`} data-testid="rs-status">{result.statusLabel}</strong>
            </div>
            <p>{result.statusMessage}</p>
            <dl className="preg-summary">
              <div><dt>Reference</dt><dd>{result.reference}</dd></div>
              <div><dt>Event</dt><dd>{result.eventName}</dd></div>
              <div><dt>Date</dt><dd>{tripDate(result)}</dd></div>
              <div><dt>Package</dt><dd>{result.packageLabel}</dd></div>
              <div><dt>Pickup</dt><dd>{result.pickupPoint}</dd></div>
              <div><dt>Amount paid</dt><dd>{inr(result.amountPaid)}</dd></div>
              {result.registeredAt ? <div><dt>Registered</dt><dd>{when(result.registeredAt)} IST</dd></div> : null}
              {result.statusUpdatedAt ? <div><dt>{result.status === "rejected" ? "Updated" : "Confirmed"}</dt><dd>{when(result.statusUpdatedAt)} IST</dd></div> : null}
            </dl>
            <div className="preg-actions">
              <a className="preg-btn preg-btn--wa" href={waUrl(waMessage)} target="_blank" rel="noopener noreferrer">WhatsApp {number}</a>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
