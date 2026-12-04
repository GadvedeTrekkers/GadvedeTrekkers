/**
 * SectionHead — the ONE section-heading pattern (UI audit t151u, item 7):
 *   small uppercase eyebrow  →  heading (h2)  →  optional line under it.
 * The wording is passed in by the page; on the home page it comes from Admin → Settings → Site Content →
 * "Home section headings" (with the existing wording as the default).
 */
export default function SectionHead({ eyebrow, title, subtitle, className = "", subtitleClassName = "" }) {
  if (!eyebrow && !title && !subtitle) return null;
  return (
    <div className={`section-head ${className}`.trim()}>
      {eyebrow && <p className="section-head__eyebrow">{eyebrow}</p>}
      {title && <h2 className="section-head__title">{title}</h2>}
      {subtitle && <p className={`section-head__subtitle ${subtitleClassName}`.trim()}>{subtitle}</p>}
    </div>
  );
}
