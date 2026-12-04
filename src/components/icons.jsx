/**
 * Small reusable inline-SVG icons for CTA buttons.
 * Inline SVG avoids extra dependencies and inherits `currentColor` from the
 * parent button, so the same icon component works on any background.
 *
 * Use the `size` prop (default 16) to change dimensions.
 */

export function WhatsAppIcon({ size = 16, ...rest }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      <path d="M17.5 14.4c-.3-.2-1.8-.9-2.1-1-.3-.1-.5-.2-.7.2s-.8 1-1 1.2c-.2.2-.4.2-.7.1-.3-.2-1.3-.5-2.4-1.5-.9-.8-1.5-1.8-1.6-2.1-.2-.3 0-.5.1-.6.1-.1.3-.4.5-.5.1-.2.2-.3.3-.5.1-.2 0-.4 0-.5-.1-.2-.7-1.6-.9-2.2-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.5s1.1 2.9 1.2 3.1c.2.2 2.1 3.2 5.1 4.5.7.3 1.3.5 1.7.6.7.2 1.4.2 1.9.1.6-.1 1.8-.7 2-1.4.3-.7.3-1.3.2-1.4-.1-.2-.3-.2-.6-.4z" />
      <path d="M20.5 3.5A11.8 11.8 0 0 0 12 0C5.4 0 0 5.4 0 12c0 2.1.6 4.2 1.6 6L0 24l6.2-1.6c1.8 1 3.8 1.5 5.8 1.5 6.6 0 12-5.4 12-12 0-3.2-1.2-6.2-3.5-8.4zM12 21.8c-1.9 0-3.8-.5-5.5-1.5l-.4-.2-3.7 1 1-3.6-.3-.4A9.8 9.8 0 0 1 2.2 12C2.2 6.6 6.6 2.2 12 2.2S21.8 6.6 21.8 12 17.4 21.8 12 21.8z" />
    </svg>
  );
}

export function ArrowRightIcon({ size = 16, ...rest }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      <line x1="5" y1="12" x2="19" y2="12" />
      <polyline points="12 5 19 12 12 19" />
    </svg>
  );
}

export function DownloadIcon({ size = 16, ...rest }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </svg>
  );
}

/* ── UI audit t151u (item 8): emoji used as icons → inline SVG ─────────────────────────────────────
   Stroke icons in the same 24×24 style as the audit sample (location pin). They inherit currentColor. */
const STROKE_ICONS = {
  pin: <><path d="M12 21s-7-5.2-7-11a7 7 0 1 1 14 0c0 5.8-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  phone: <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z" />,
  trek: <><path d="m3 20 6.5-12 3.5 6 2.5-3.5L21 20z" /><path d="m9.5 8 1.8 3-1.6 1.2-1.8-1" /></>,
  tent: <><path d="M12 4 2 20h20z" /><path d="M12 4v16" /><path d="m8 20 4-6 4 6" /></>,
  map: <><path d="m9 4-6 2v14l6-2 6 2 6-2V4l-6 2z" /><path d="M9 4v14M15 6v14" /></>,
  villa: <><path d="m3 11 9-7 9 7" /><path d="M5 10v10h14V10" /><path d="M10 20v-6h4v6" /></>,
  home: <><path d="m3 11 9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H8v6H4a1 1 0 0 1-1-1z" /></>,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><circle cx="17" cy="9" r="2.5" /><path d="M16 14.5a5 5 0 0 1 5.5 5" /></>,
  chat: <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-5.1A8 8 0 1 1 21 12z" />,
  compass: <><circle cx="12" cy="12" r="9" /><path d="m15.5 8.5-2 5-5 2 2-5z" /></>,
  graduation: <><path d="m2 9 10-5 10 5-10 5z" /><path d="M6 11v5c0 1.5 2.7 3 6 3s6-1.5 6-3v-5" /><path d="M22 9v6" /></>,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  star: <path d="m12 3 2.8 5.8 6.2.9-4.5 4.4 1.1 6.3L12 17.4l-5.6 3 1.1-6.3L3 9.7l6.2-.9z" />,
  leaf: <><path d="M5 19c0-8 5-14 15-15 0 10-5 15-13 15z" /><path d="M5 19c3-4 6-7 10-9" /></>,
  waves: <><path d="M2 8c2 0 2-1.5 4-1.5S8 8 10 8s2-1.5 4-1.5S16 8 18 8s2-1.5 4-1.5" /><path d="M2 13c2 0 2-1.5 4-1.5S8 13 10 13s2-1.5 4-1.5S16 13 18 13s2-1.5 4-1.5" /><path d="M2 18c2 0 2-1.5 4-1.5S8 18 10 18s2-1.5 4-1.5S16 18 18 18s2-1.5 4-1.5" /></>,
  fort: <><path d="M4 21V9h2V6h2v3h2V6h4v3h2V6h2v3h2v12z" /><path d="M10 21v-5a2 2 0 0 1 4 0v5" /></>,
  temple: <><path d="M12 2v3" /><path d="M7 8h10l-2-3H9z" /><path d="M5 12h14l-2-4H7z" /><path d="M4 21h16" /><path d="M6 21V12M18 21v-9M10 21v-5h4v5" /></>,
  flower: <><circle cx="12" cy="12" r="2" /><path d="M12 10c-1.5-3-1-6 0-7 1 1 1.5 4 0 7zM12 14c-1.5 3-1 6 0 7 1-1 1.5-4 0-7zM10 12c-3-1.5-6-1-7 0 1 1 4 1.5 7 0zM14 12c3-1.5 6-1 7 0-1 1-4 1.5-7 0z" /></>,
  palm: <><path d="M12 21c0-6 0-9 1-12" /><path d="M13 9c-2-3-5-3-8-1 2-1 4 0 5 1" /><path d="M13 9c-3-1-6 1-7 4 1-2 3-3 5-2" /><path d="M13 9c2-3 5-3 8-1-2-1-4 0-5 1" /><path d="M13 9c3-1 6 1 7 4-1-2-3-3-5-2" /></>,
  umbrella: <><path d="M3 12a9 9 0 0 1 18 0c-1.5-1.2-3-1.2-4.5 0-1.5-1.2-3-1.2-4.5 0-1.5-1.2-3-1.2-4.5 0C6 10.8 4.5 10.8 3 12z" /><path d="M12 12v7a2 2 0 0 1-4 0" /></>,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></>,
  idcard: <><rect x="2.5" y="5" width="19" height="14" rx="2" /><circle cx="8.5" cy="11" r="2" /><path d="M5.5 16a3 3 0 0 1 6 0M14 9.5h5M14 13h4" /></>,
  truck: <><path d="M2 6h12v10H2z" /><path d="M14 9h4l4 4v3h-8" /><circle cx="6.5" cy="17.5" r="1.8" /><circle cx="17.5" cy="17.5" r="1.8" /></>,
};

/** Emoji that used to be typed in front of UI labels → icon name (admin-entered emoji are mapped the same way). */
const EMOJI_TO_ICON = {
  "📍": "pin", "⏱": "clock", "⏰": "clock", "📅": "calendar", "🗓": "calendar", "📞": "phone",
  "🥾": "trek", "🏔": "trek", "⛰": "trek", "⛺": "tent", "🏕": "tent", "🗺": "map", "🏡": "villa", "🏠": "home",
  "🤝": "users", "💬": "chat", "🧭": "compass", "🎓": "graduation", "✔": "check", "✅": "check", "⭐": "star", "🌟": "star",
  "✉": "mail", "🪪": "idcard", "🚚": "truck",
  "🌿": "leaf", "🌊": "waves", "🏰": "fort", "🛕": "temple", "⛪": "temple", "🌷": "flower", "🌴": "palm", "🏖": "umbrella",
};

function iconNameForEmoji(emoji) {
  const key = String(emoji ?? "").replace(/\uFE0F/g, "").trim();
  return EMOJI_TO_ICON[key] || null;
}

/**
 * <Icon name="pin" /> — small inline SVG icon, decorative (aria-hidden).
 * <Icon emoji="📍" /> — renders the SVG for a known emoji; an unknown emoji / short text is shown as-is.
 */
export function Icon({ name, emoji, size = 16, className = "", style }) {
  const key = name || iconNameForEmoji(emoji);
  const paths = key && STROKE_ICONS[key];
  if (!paths) {
    const text = String(emoji ?? "").trim();
    return text ? <span className={`icon ${className}`.trim()} aria-hidden="true" style={style}>{text}</span> : null;
  }
  return (
    <span className={`icon ${className}`.trim()} aria-hidden="true" style={style}>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        focusable="false"
      >
        {paths}
      </svg>
    </span>
  );
}
