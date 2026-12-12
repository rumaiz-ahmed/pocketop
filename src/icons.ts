/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// Static, hand-drawn SVG icons. These strings are constants in this file, never user data.
const stroke = 'fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"';

const ICONS = {
  files: `<svg viewBox="0 0 24 24" ${stroke}><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>`,
  settings: `<svg viewBox="0 0 24 24" ${stroke}><circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1"/></svg>`,
  app: `<svg viewBox="0 0 24 24" ${stroke}><rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/></svg>`,
  wallpaper: `<svg viewBox="0 0 24 24" ${stroke}><rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="m4 18 5-5 4 4 3-3 4 4"/></svg>`,
  lock: `<svg viewBox="0 0 24 24" ${stroke}><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>`,
  eject: `<svg viewBox="0 0 24 24" ${stroke}><path d="m12 5 7 9H5z"/><path d="M5 19h14"/></svg>`,
  search: `<svg viewBox="0 0 24 24" ${stroke}><circle cx="11" cy="11" r="6"/><path d="m20 20-4.2-4.2"/></svg>`,
  // The Pocketop mark: a pocket with a slit and a dot.
  logo: `<svg viewBox="0 0 32 32"><defs><linearGradient id="@ID@" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7cc4ff"/><stop offset="1" stop-color="#ff7ab0"/></linearGradient></defs><path d="M6 5h20a2 2 0 0 1 2 2v9a12 12 0 0 1-12 12A12 12 0 0 1 4 16V7a2 2 0 0 1 2-2z" fill="url(#@ID@)"/><path d="M10 11h12" stroke="#0d1017" stroke-width="2.2" stroke-linecap="round"/><circle cx="16" cy="18.5" r="2.4" fill="#0d1017"/></svg>`,
} as const;

export type IconName = keyof typeof ICONS;

let seq = 0;

export function icon(name: IconName): HTMLSpanElement {
  const s = document.createElement("span");
  s.className = `icon icon-${name}`;
  s.setAttribute("aria-hidden", "true");
  // Gradient ids must be unique per instance: an id inside a hidden menu would otherwise
  // capture every other copy of the logo and leave them unpainted.
  s.innerHTML = ICONS[name].replaceAll("@ID@", `pk${seq++}`);
  return s;
}
