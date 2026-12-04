/**
 * Admin → Settings → Site Content → "Hero slides" (Pratik t158u).
 * Live preview of the only public home-hero design, plus per-slide photo upload (JPEG → site-images URL),
 * optional mobile crop, focal point, alt text, eyebrow / headline / tagline / CTAs, Active/Inactive and reorder.
 * Trust chips from the "Hero trust strip" section are edited here too. No delete buttons: switch a slide Inactive.
 */
import { useState } from "react";
import HomeHero from "../components/HomeHero";
import { compressImageToJpeg } from "../utils/compressImage";
import { siteContentApi } from "../api/siteContent.api";
import { emptyListItem, sectionFor } from "../../shared/siteContent.js";

const SLIDE_FIELDS = sectionFor("home.hero").list.fields;
const TRUST_FIELDS = sectionFor("home.heroTrust").list.fields;

function parsePos(value) {
  const m = /^(\d{1,3}(?:\.\d+)?)%\s+(\d{1,3}(?:\.\d+)?)%$/.exec(String(value || "").trim());
  return m ? { x: Number(m[1]), y: Number(m[2]) } : { x: 50, y: 50 };
}

function PhotoUpload({ label, help, url, onUrl, error }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const pick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setErr("");
    setBusy(true);
    try {
      const { dataUrl } = await compressImageToJpeg(file, { maxSide: 1920, maxBytes: 1.8 * 1024 * 1024 });
      const saved = await siteContentApi.uploadImage(dataUrl);
      if (!saved?.url) throw new Error("The photo uploaded but no URL came back. Please try again.");
      onUrl(saved.url);
    } catch (ex) {
      setErr(ex.message || "Upload failed");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="sc-photo">
      <div className="sc-photo-preview" aria-label={`${label} preview`}>
        {url ? <img src={url} alt="" /> : <span>No photo yet</span>}
      </div>
      <div className="sc-photo-side">
        <div className="ps-label">{label}</div>
        <label className={`ps-btn ps-btn--ghost${busy ? " ps-btn--disabled" : ""}`}>
          {busy ? "Uploading…" : url ? "Replace photo" : "Upload photo"}
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={pick} disabled={busy} hidden />
        </label>
        <span className="ps-help">{help || "JPG, PNG or WebP. Compressed to JPEG and stored in site-images. Only the URL is saved."}</span>
        {err || error ? <span className="ps-error" role="alert">{err || error}</span> : null}
      </div>
    </div>
  );
}

function FocalPicker({ url, value, onChange, disabled }) {
  const { x, y } = parsePos(value);
  const click = (e) => {
    if (disabled || !url) return;
    const r = e.currentTarget.getBoundingClientRect();
    const nx = Math.max(0, Math.min(100, Math.round(((e.clientX - r.left) / r.width) * 100)));
    const ny = Math.max(0, Math.min(100, Math.round(((e.clientY - r.top) / r.height) * 100)));
    onChange(`${nx}% ${ny}%`);
  };
  return (
    <div className="sc-focal-wrap">
      <span className="ps-label">Focal point</span>
      <button type="button" className="sc-focal" onClick={click} disabled={disabled || !url} aria-label="Set photo focal point">
        {url ? <img src={url} alt="" style={{ objectPosition: value || "center" }} /> : <span>Upload a photo, then click where it should focus</span>}
        {url ? <span className="sc-focal-dot" style={{ left: `${x}%`, top: `${y}%` }} /> : null}
      </button>
      <span className="ps-help">Click the photo to choose the focus. Currently {value || "center"}.</span>
    </div>
  );
}

function TextField({ id, label, value, onChange, error, textarea, max, placeholder, required }) {
  const common = { id, className: `ps-input${textarea ? " ps-textarea" : ""}`, value: value ?? "", maxLength: max, placeholder, onChange: (e) => onChange(e.target.value) };
  return (
    <label className={`ps-field${textarea ? " ps-field--wide" : ""}`} htmlFor={id}>
      <span className="ps-label">{label}{required ? <span className="ps-req">*</span> : null}</span>
      {textarea ? <textarea {...common} rows={3} /> : <input {...common} type="text" />}
      {error ? <span className="ps-error">{error}</span> : null}
    </label>
  );
}

export default function HeroEditor({ form, setForm, trustForm, setTrustForm, errors, setDirty }) {
  const setTop = (name, v) => { setForm((f) => ({ ...f, [name]: v })); setDirty(true); };
  const setSlide = (i, name, v) => {
    setForm((f) => {
      const slides = [...(f.slides || [])];
      slides[i] = { ...slides[i], [name]: v };
      return { ...f, slides };
    });
    setDirty(true);
  };
  const moveSlide = (i, dir) => {
    setForm((f) => {
      const slides = [...(f.slides || [])];
      const j = i + dir;
      if (j < 0 || j >= slides.length) return f;
      [slides[i], slides[j]] = [slides[j], slides[i]];
      return { ...f, slides };
    });
    setDirty(true);
  };
  const addSlide = () => {
    setForm((f) => ({ ...f, slides: [...(f.slides || []), emptyListItem(SLIDE_FIELDS)] }));
    setDirty(true);
  };
  const setTrust = (i, name, v) => {
    setTrustForm((f) => {
      const items = [...(f.items || [])];
      items[i] = { ...items[i], [name]: v };
      return { ...f, items };
    });
    setDirty(true);
  };
  const moveTrust = (i, dir) => {
    setTrustForm((f) => {
      const items = [...(f.items || [])];
      const j = i + dir;
      if (j < 0 || j >= items.length) return f;
      [items[i], items[j]] = [items[j], items[i]];
      return { ...f, items };
    });
    setDirty(true);
  };
  const addTrust = () => {
    setTrustForm((f) => ({ ...f, items: [...(f.items || []), emptyListItem(TRUST_FIELDS)] }));
    setDirty(true);
  };

  const slides = form?.slides || [];
  const badges = trustForm?.items || [];

  return (
    <div className="sc-hero-editor" data-testid="hero-editor">
      <div className="sc-hero-previews">
        <div className="sc-hero-preview-col">
          <div className="sc-hero-preview-label">Live preview — desktop</div>
          <div className="sc-hero-preview sc-hero-preview--desktop" data-testid="hero-preview-desktop">
            <HomeHero slides={slides} plain={form || {}} trust={badges} />
          </div>
        </div>
        <div className="sc-hero-preview-col">
          <div className="sc-hero-preview-label">Live preview — mobile</div>
          <div className="sc-hero-preview sc-hero-preview--mobile" data-testid="hero-preview-mobile">
            <HomeHero slides={slides} plain={form || {}} trust={badges} forceMobile />
          </div>
        </div>
      </div>
      <p className="ps-help">Inactive slides are hidden in the preview, as they will be on the site. The WhatsApp chip uses the number from Profile Setup.</p>

      <h3 className="sc-hero-h">Fallback (when no Active slides are published)</h3>
      <PhotoUpload label="Default photo" url={form.image} onUrl={(url) => setTop("image", url)} error={errors.image} help="Used when a slide has no photo, and when no Active slides are published." />
      <FocalPicker url={form.image} value={form.objectPosition} onChange={(v) => setTop("objectPosition", v)} />
      <div className="ps-grid">
        <TextField id="sc-alt" label="Default photo description (alt text)" value={form.alt} onChange={(v) => setTop("alt", v)} error={errors.alt} max={160} />
        <TextField id="sc-subtitle" label="Plain heading: sub-heading" value={form.subtitle} onChange={(v) => setTop("subtitle", v)} error={errors.subtitle} textarea max={300} />
        <TextField id="sc-ctaLabel" label="Plain heading: button text (empty = Treks →)" value={form.ctaLabel} onChange={(v) => setTop("ctaLabel", v)} error={errors.ctaLabel} max={40} />
        <TextField id="sc-ctaLink" label="Plain heading: button link (empty = /treks)" value={form.ctaLink} onChange={(v) => setTop("ctaLink", v)} error={errors.ctaLink} max={500} placeholder="https://… or /path" />
        <TextField id="sc-cta2Label" label="Plain heading: second button text (empty = Contact)" value={form.cta2Label} onChange={(v) => setTop("cta2Label", v)} error={errors.cta2Label} max={40} />
        <TextField id="sc-cta2Link" label="Plain heading: second button link (empty = /contact)" value={form.cta2Link} onChange={(v) => setTop("cta2Link", v)} error={errors.cta2Link} max={500} placeholder="https://… or /path" />
      </div>

      <div className="ps-mt">
        <div className="sc-list-head">
          <strong>Slides</strong>
          <span className="ps-help">{slides.length} / 5. Switch a slide Inactive to hide it on the site — nothing is deleted. Reorder with the arrows.</span>
        </div>
        {errors.slides ? <div className="ps-error">{errors.slides}</div> : null}
        {slides.length === 0 ? <p className="ps-help">No slides yet. Add one to use the photo-banner hero.</p> : null}
        {slides.map((item, i) => {
          const on = item.active !== "false";
          return (
            <fieldset key={i} className={`sc-item${on ? "" : " sc-item--inactive"}`} data-testid={`hero-slide-${i}`}>
              <legend>Slide {i + 1}{on ? "" : " — Inactive"}</legend>
              <div className="sc-item-tools">
                <button type="button" className="ps-btn ps-btn--ghost sc-small" onClick={() => moveSlide(i, -1)} disabled={i === 0} aria-label={`Move slide ${i + 1} up`}>↑</button>
                <button type="button" className="ps-btn ps-btn--ghost sc-small" onClick={() => moveSlide(i, 1)} disabled={i === slides.length - 1} aria-label={`Move slide ${i + 1} down`}>↓</button>
                <label className="sc-toggle">
                  <input type="checkbox" checked={on} onChange={(e) => setSlide(i, "active", e.target.checked ? "true" : "false")} />
                  <span>{on ? "Active" : "Inactive"}</span>
                </label>
              </div>
              <PhotoUpload label="Desktop photo" url={item.image} onUrl={(url) => setSlide(i, "image", url)} error={errors[`slides.${i}.image`]} />
              <PhotoUpload label="Mobile photo (optional)" url={item.imageMobile} onUrl={(url) => setSlide(i, "imageMobile", url)} error={errors[`slides.${i}.imageMobile`]} help="A tighter crop for phones. Leave empty to use the desktop photo." />
              <FocalPicker url={item.image} value={item.objectPosition} onChange={(v) => setSlide(i, "objectPosition", v)} />
              <div className="ps-grid">
                <TextField id={`sc-s${i}-alt`} label="Photo description (alt text)" value={item.alt} onChange={(v) => setSlide(i, "alt", v)} error={errors[`slides.${i}.alt`]} max={160} />
                <TextField id={`sc-s${i}-kicker`} label="Small label above the heading (eyebrow)" value={item.kicker} onChange={(v) => setSlide(i, "kicker", v)} error={errors[`slides.${i}.kicker`]} max={60} />
                <TextField id={`sc-s${i}-headline`} label="Heading" value={item.headline} onChange={(v) => setSlide(i, "headline", v)} error={errors[`slides.${i}.headline`]} max={80} required />
                <TextField id={`sc-s${i}-accent`} label="Highlighted part of the heading" value={item.accent} onChange={(v) => setSlide(i, "accent", v)} error={errors[`slides.${i}.accent`]} max={60} placeholder="e.g. this weekend" />
                <TextField id={`sc-s${i}-subtitle`} label="Tagline / sub-heading" value={item.subtitle} onChange={(v) => setSlide(i, "subtitle", v)} error={errors[`slides.${i}.subtitle`]} textarea max={300} />
                <TextField id={`sc-s${i}-ctaLabel`} label="Button text" value={item.ctaLabel} onChange={(v) => setSlide(i, "ctaLabel", v)} error={errors[`slides.${i}.ctaLabel`]} max={40} />
                <TextField id={`sc-s${i}-ctaLink`} label="Button link" value={item.ctaLink} onChange={(v) => setSlide(i, "ctaLink", v)} error={errors[`slides.${i}.ctaLink`]} max={500} placeholder="https://… or /path" />
                <TextField id={`sc-s${i}-cta2Label`} label="Second button text" value={item.cta2Label} onChange={(v) => setSlide(i, "cta2Label", v)} error={errors[`slides.${i}.cta2Label`]} max={40} />
                <TextField id={`sc-s${i}-cta2Link`} label="Second button link" value={item.cta2Link} onChange={(v) => setSlide(i, "cta2Link", v)} error={errors[`slides.${i}.cta2Link`]} max={500} placeholder="https://… or /path" />
              </div>
            </fieldset>
          );
        })}
        {slides.length < 5 ? (
          <button type="button" className="ps-btn ps-btn--ghost" onClick={addSlide} data-testid="hero-add-slide">+ Add slide</button>
        ) : null}
      </div>

      <div className="ps-mt">
        <div className="sc-list-head">
          <strong>Trust chips</strong>
          <span className="ps-help">{badges.length} / 5. The WhatsApp number chip is added automatically from Profile Setup. Switch a chip Inactive to hide it.</span>
        </div>
        {badges.map((item, i) => {
          const on = item.active !== "false";
          return (
            <fieldset key={i} className={`sc-item${on ? "" : " sc-item--inactive"}`}>
              <legend>Badge {i + 1}{on ? "" : " — Inactive"}</legend>
              <div className="sc-item-tools">
                <button type="button" className="ps-btn ps-btn--ghost sc-small" onClick={() => moveTrust(i, -1)} disabled={i === 0} aria-label={`Move badge ${i + 1} up`}>↑</button>
                <button type="button" className="ps-btn ps-btn--ghost sc-small" onClick={() => moveTrust(i, 1)} disabled={i === badges.length - 1} aria-label={`Move badge ${i + 1} down`}>↓</button>
                <label className="sc-toggle">
                  <input type="checkbox" checked={on} onChange={(e) => setTrust(i, "active", e.target.checked ? "true" : "false")} />
                  <span>{on ? "Active" : "Inactive"}</span>
                </label>
              </div>
              <div className="ps-grid">
                <TextField id={`sc-t${i}-icon`} label="Icon (emoji)" value={item.icon} onChange={(v) => setTrust(i, "icon", v)} error={errors[`items.${i}.icon`]} max={8} />
                <TextField id={`sc-t${i}-text`} label="Text" value={item.text} onChange={(v) => setTrust(i, "text", v)} error={errors[`items.${i}.text`]} max={50} required />
                <TextField id={`sc-t${i}-link`} label="Link (optional)" value={item.link} onChange={(v) => setTrust(i, "link", v)} error={errors[`items.${i}.link`]} max={500} placeholder="https://… or /path" />
              </div>
            </fieldset>
          );
        })}
        {badges.length < 5 ? (
          <button type="button" className="ps-btn ps-btn--ghost" onClick={addTrust}>+ Add badge</button>
        ) : null}
      </div>
    </div>
  );
}
