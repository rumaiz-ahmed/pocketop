/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// Icons are Phosphor Icons (MIT, https://phosphoricons.com), regular weight, imported as raw
// SVG text at build time. They are constants from node_modules, never user data. The Pocketop
// logo below is our own mark.
import files_icon from "@phosphor-icons/core/assets/regular/folder-simple.svg?raw";
import settings_icon from "@phosphor-icons/core/assets/regular/gear-six.svg?raw";
import app_icon from "@phosphor-icons/core/assets/regular/squares-four.svg?raw";
import wallpaper_icon from "@phosphor-icons/core/assets/regular/image.svg?raw";
import lock_icon from "@phosphor-icons/core/assets/regular/lock-simple.svg?raw";
import eject_icon from "@phosphor-icons/core/assets/regular/eject.svg?raw";
import search_icon from "@phosphor-icons/core/assets/regular/magnifying-glass.svg?raw";
import drive_icon from "@phosphor-icons/core/assets/regular/hard-drives.svg?raw";
import computer_icon from "@phosphor-icons/core/assets/regular/desktop.svg?raw";
import bell_icon from "@phosphor-icons/core/assets/regular/bell.svg?raw";
import shield_icon from "@phosphor-icons/core/assets/regular/shield-check.svg?raw";
import info_icon from "@phosphor-icons/core/assets/regular/info.svg?raw";
import wifi_icon from "@phosphor-icons/core/assets/regular/wifi-high.svg?raw";
import sound_icon from "@phosphor-icons/core/assets/regular/speaker-high.svg?raw";
import display_icon from "@phosphor-icons/core/assets/regular/monitor.svg?raw";
import minimize_icon from "@phosphor-icons/core/assets/regular/minus.svg?raw";
import close_icon from "@phosphor-icons/core/assets/regular/x.svg?raw";
import file_icon from "@phosphor-icons/core/assets/regular/file.svg?raw";
import newfolder_icon from "@phosphor-icons/core/assets/regular/folder-plus.svg?raw";
import trash_icon from "@phosphor-icons/core/assets/regular/trash.svg?raw";
import upload_icon from "@phosphor-icons/core/assets/regular/upload-simple.svg?raw";
import up_icon from "@phosphor-icons/core/assets/regular/arrow-up.svg?raw";
import heartbeat_icon from "@phosphor-icons/core/assets/regular/heartbeat.svg?raw";
import backup_icon from "@phosphor-icons/core/assets/regular/floppy-disk.svg?raw";
import key_icon from "@phosphor-icons/core/assets/regular/key.svg?raw";
import list_icon from "@phosphor-icons/core/assets/regular/list-bullets.svg?raw";
import home_icon from "@phosphor-icons/core/assets/regular/house.svg?raw";
import pdf_icon from "@phosphor-icons/core/assets/regular/file-pdf.svg?raw";
import picture_icon from "@phosphor-icons/core/assets/regular/file-image.svg?raw";
import text_icon from "@phosphor-icons/core/assets/regular/file-text.svg?raw";
import globe_icon from "@phosphor-icons/core/assets/regular/globe.svg?raw";
import back_icon from "@phosphor-icons/core/assets/regular/arrow-left.svg?raw";
import forward_icon from "@phosphor-icons/core/assets/regular/arrow-right.svg?raw";
import reload_icon from "@phosphor-icons/core/assets/regular/arrow-clockwise.svg?raw";
import plus_icon from "@phosphor-icons/core/assets/regular/plus.svg?raw";
import folder_icon from "@phosphor-icons/core/assets/regular/folder-simple.svg?raw";

const LOGO = `<svg viewBox="0 0 32 32"><defs><linearGradient id="@ID@" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7cc4ff"/><stop offset="1" stop-color="#ff7ab0"/></linearGradient></defs><path d="M6 5h20a2 2 0 0 1 2 2v9a12 12 0 0 1-12 12A12 12 0 0 1 4 16V7a2 2 0 0 1 2-2z" fill="url(#@ID@)"/><path d="M10 11h12" stroke="#0d1017" stroke-width="2.2" stroke-linecap="round"/><circle cx="16" cy="18.5" r="2.4" fill="#0d1017"/></svg>`;

const ICONS = {
  files: files_icon,
  settings: settings_icon,
  app: app_icon,
  wallpaper: wallpaper_icon,
  lock: lock_icon,
  eject: eject_icon,
  search: search_icon,
  drive: drive_icon,
  computer: computer_icon,
  bell: bell_icon,
  shield: shield_icon,
  info: info_icon,
  wifi: wifi_icon,
  sound: sound_icon,
  display: display_icon,
  minimize: minimize_icon,
  close: close_icon,
  file: file_icon,
  newfolder: newfolder_icon,
  trash: trash_icon,
  upload: upload_icon,
  up: up_icon,
  heartbeat: heartbeat_icon,
  backup: backup_icon,
  key: key_icon,
  folder: folder_icon,
  list: list_icon,
  home: home_icon,
  pdf: pdf_icon,
  picture: picture_icon,
  text: text_icon,
  globe: globe_icon,
  back: back_icon,
  forward: forward_icon,
  reload: reload_icon,
  plus: plus_icon,
  logo: LOGO,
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
