import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CONTACT } from "../config/contact";
import { activeHeroSlides, activeTrustItems } from "../../shared/siteContent.js";
import { formatWhatsappDisplay, getWhatsappNumber, waUrl } from "../config/whatsappSetting";
import "./homeHero.css";

/** A site path ("/treks") uses the router; an https link opens in a new tab. */
export function SmartLink({ to, children, ...rest }) {
  if (!to) return null;
  if (to.startsWith("/")) return <Link to={to} {...rest}>{children}</Link>;
  return <a href={to} target="_blank" rel="noopener noreferrer" {...rest}>{children}</a>;
}

/**
 * Home hero — the only home-hero design (Pratik t158u: "Wants to have this UI only").
 * Full-bleed photo slides with an eyebrow, two-tone headline, tagline, two buttons, trust chips and dots.
 * Everything shown comes from the admin (t129u / t158u):
 *   - slides, photos, focal point, alt, plain-heading text and buttons: Admin → Settings → Site Content → "Hero slides"
 *   - trust strip (MTDC registered, Instagram following …):             Admin → Settings → Site Content → "Hero trust strip"
 *   - company name, WhatsApp number:                                    Admin → Profile Setup
 * Inactive slides stay in admin and are not shown. With no Active slides the fallback is the company name, the default
 * photo (or a catalogue photo) and the plain-heading buttons — a green contour panel if there is no photo at all.
 */
function slidePhoto(sl, fallback) {
  return sl?.image || fallback || "";
}

function HeroPhoto({ src, mobileSrc, alt, position, className }) {
  if (!src) return null;
  const pos = { objectPosition: position || "center" };
  return (
    <picture className={className}>
      {mobileSrc && mobileSrc !== src ? <source media="(max-width: 640px)" srcSet={mobileSrc} /> : null}
      <img src={src} alt={alt || ""} width="1920" height="1080" style={pos} decoding="async" />
    </picture>
  );
}

export default function HomeHero({ slides = [], plain = {}, trust = [], fallbackImage = "", forceMobile = false }) {
  const visible = activeHeroSlides(slides);
  const chips = activeTrustItems(trust);
  const [i, setI] = useState(0);
  const count = visible.length;
  useEffect(() => {
    if (count < 2) return undefined;
    const t = setInterval(() => setI((n) => (n + 1) % count), 6500);
    return () => clearInterval(t);
  }, [count]);
  const current = count ? Math.min(i, count - 1) : 0;

  const defaultImage = plain.image || fallbackImage || "";
  const s = count
    ? visible[current]
    : {
        headline: CONTACT.companyName,
        subtitle: plain.subtitle || "",
        ctaLabel: plain.ctaLabel || "Treks →",
        ctaLink: plain.ctaLink || "/treks",
        cta2Label: plain.cta2Label || "Contact",
        cta2Link: plain.cta2Link || "/contact",
      };
  const waNumber = getWhatsappNumber();

  return (
    <section className={`gh-hero ${count ? "" : "gh-hero--plain"}${forceMobile ? " gh-hero--force-mobile" : ""}`} data-testid={count ? "home-hero" : "home-hero-plain"} aria-label="Welcome">
      <div className="gh-hero__bgs">
        {count
          ? visible.map((sl, n) => (
              <div key={n} className={`gh-hero__bg ${n === current ? "is-on" : ""}`}>
                <HeroPhoto
                  src={forceMobile && sl.imageMobile ? sl.imageMobile : slidePhoto(sl, defaultImage)}
                  mobileSrc={forceMobile ? "" : (sl.imageMobile || "")}
                  alt={n === current ? (sl.alt || "") : ""}
                  position={sl.objectPosition || plain.objectPosition || "center"}
                />
              </div>
            ))
          : (
              <div className="gh-hero__bg is-on">
                <HeroPhoto src={defaultImage} alt={plain.alt || ""} position={plain.objectPosition || "center"} />
              </div>
            )}
        {!defaultImage && !visible.some((sl) => sl.image) && <div className="gh-hero__contours" />}
        <div className="gh-hero__shade" />
      </div>

      <div className="container gh-hero__inner">
        <div className="gh-hero__copy" key={`${current}-${count}`}>
          {s.kicker && <span className="gh-hero__kicker">{s.kicker}</span>}
          <h1 className="gh-hero__title">
            {s.headline}{s.accent ? <>{" "}<span className="gh-hero__accent">{s.accent}</span></> : null}
          </h1>
          {s.subtitle && <p className="gh-hero__sub">{s.subtitle}</p>}
          <div className="gh-hero__ctas">
            {s.ctaLabel && <SmartLink to={s.ctaLink} className="gh-btn gh-btn--solid">{s.ctaLabel}</SmartLink>}
            {s.cta2Label && <SmartLink to={s.cta2Link} className="gh-btn gh-btn--glass">{s.cta2Label}</SmartLink>}
          </div>
        </div>

        <ul className="gh-hero__trust" aria-label="Why trust us">
          {chips.map((t, n) => (
            <li key={n} className="gh-chip">
              {t.icon && <span className="gh-chip__icon" aria-hidden="true">{t.icon}</span>}
              {t.link ? <SmartLink to={t.link} className="gh-chip__text">{t.text}</SmartLink> : <span className="gh-chip__text">{t.text}</span>}
            </li>
          ))}
          {waNumber && (
            <li className="gh-chip gh-chip--wa">
              <span className="gh-chip__icon" aria-hidden="true">💬</span>
              <a className="gh-chip__text" href={waUrl()} target="_blank" rel="noopener noreferrer">WhatsApp {formatWhatsappDisplay(waNumber)}</a>
            </li>
          )}
        </ul>
      </div>

      {count > 1 && (
        <div className="gh-hero__dots" role="tablist" aria-label="Hero slides">
          {visible.map((_, n) => (
            <button key={n} type="button" role="tab" aria-selected={n === current} aria-label={`Slide ${n + 1}`} className={n === current ? "is-on" : ""} onClick={() => setI(n)} />
          ))}
        </div>
      )}
    </section>
  );
}
