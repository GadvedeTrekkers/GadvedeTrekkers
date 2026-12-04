import { Link } from "react-router-dom";
import "../pages/PaymentRegistration/PaymentRegistration.css";

/** "Already paid by bank transfer / UPI? Register here" → /register (pre-selects the event when a slug is given). */
export default function PaidRegisterLink({ slug = "", option = "", date = "", className = "", style }) {
  // `option` pre-selects the package / stay type; `date` (YYYY-MM-DD) pre-fills the trip date.
  const params = new URLSearchParams();
  if (slug) params.set("event", slug);
  if (slug && option) params.set("option", option);
  if (slug && date) params.set("date", date);
  const to = params.toString() ? `/register?${params.toString()}` : "/register";
  return (
    <Link to={to} className={`preg-cta-link ${className}`.trim()} style={style}>
      Already paid by bank transfer / UPI? Register here →
    </Link>
  );
}
