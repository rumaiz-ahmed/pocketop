/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// Settings, laid out like a System Settings app: a searchable sidebar of coloured icon tiles on
// the left, one pane at a time on the right, made of grouped rows (label left, control right).

import {
  backupTo, driveCheck, openSystemSettings, setSettings, spaceUsage, storageInfo, vaultChangePassword,
  type Settings, type Status,
} from "../api";
import { btn, el, errorText } from "../dom";
import { formatBytes, percentUsed } from "../format";
import { icon, type IconName } from "../icons";
import { TERMS } from "../terms";
import type { WindowManager } from "../wm";

interface Pane {
  id: string;
  label: string;
  icon: IconName;
  tint: string;
  build: () => Node[];
}

/** One row inside a group: a label (and optional hint) on the left, a control on the right. */
function row(label: string, control: Node | null, hint = "", tag: "div" | "label" = "div"): HTMLElement {
  return el(tag, { class: "srow" }, [
    el("span", { class: "srow-text" }, [el("span", { class: "srow-label" }, [label]), ...(hint ? [el("span", { class: "srow-hint" }, [hint])] : [])]),
    ...(control ? [el("span", { class: "srow-control" }, [control])] : []),
  ]);
}

const group = (...rows: Node[]) => el("div", { class: "group" }, rows);

export function openSettings(wm: WindowManager, status: Status, onLock: () => void): void {
  let s: Settings = { ...status.settings };
  const msg = el("p", { class: "note smsg", role: "status", "data-testid": "settings-msg" });
  const say = (t: string) => (msg.textContent = t);
  const fail = (e: unknown) => (msg.textContent = errorText(e));

  // --- Drive
  const meter = el("meter", { min: "0", max: "100", value: "0", "data-testid": "space-meter", "aria-label": "Drive space used" });
  const spaceText = el("p", { class: "space-text", "data-testid": "space-text" });
  const usage = el("ul", { class: "plain usage", "data-testid": "space-usage" });
  async function refreshDrive() {
    try {
      const i = await storageInfo();
      const pct = percentUsed(i.total, i.free);
      meter.setAttribute("value", String(pct));
      spaceText.textContent = `${pct}% used · ${formatBytes(i.free)} free of ${formatBytes(i.total)}`;
      const items = (await spaceUsage()).slice(0, 8);
      const max = Math.max(1, ...items.map((u) => u.bytes));
      usage.replaceChildren(
        ...items.map((u) => {
          const bar = el("span", { class: "bar" }, [el("i")]);
          bar.firstElementChild!.setAttribute("style", `width:${Math.max(2, Math.round((u.bytes / max) * 100))}%`);
          return el("li", {}, [el("span", { class: "u-name" }, [u.name]), bar, el("span", { class: "u-size" }, [formatBytes(u.bytes)])]);
        }),
      );
    } catch (e) {
      fail(e);
    }
  }
  const backupPath = el("input", { type: "text", placeholder: "D:\\Backups", "aria-label": "Back up encrypted data to" });

  // --- Notices
  const warn = el("input", { type: "number", min: "10", max: "98", value: String(s.warnPercent), id: "warn" });
  const urgent = el("input", { type: "number", min: "11", max: "99", value: String(s.urgentPercent), id: "urgent" });
  const upd = el("input", { type: "checkbox", id: "upd" });
  upd.checked = s.updateCheck;
  async function saveSettings() {
    try {
      s = await setSettings({ ...s, warnPercent: +warn.value, urgentPercent: +urgent.value, updateCheck: upd.checked, warnShown: false });
      warn.value = String(s.warnPercent);
      urgent.value = String(s.urgentPercent);
      say("Saved.");
    } catch (e) {
      fail(e);
    }
  }

  // --- Password
  const newPw = el("input", { type: "password", autocomplete: "off", "aria-label": "New password", placeholder: "New password" });

  const open = (label: string, page: "wifi" | "sound" | "display") => btn("Open", () => void openSystemSettings(page).catch(fail), { "aria-label": `Open ${label}` });

  const panes: Pane[] = [
    {
      id: "drive", label: "Drive", icon: "drive", tint: "#8e8e93",
      build: () => [
        group(el("div", { class: "srow stack" }, [meter, spaceText]), el("div", { class: "srow stack" }, [usage])),
        group(
          row("Drive health", btn("Check", async () => {
            say("Checking… this writes and reads back 16 MB.");
            try {
              say((await driveCheck()) ? "Drive check passed." : "Warning: data read back did not match. This drive may be faulty or fake.");
            } catch (e) { fail(e); }
          }, { "data-testid": "drive-check" }), "Writes and reads back 16 MB to spot faulty or fake drives."),
          row("Back up encrypted data", el("span", { class: "inline" }, [
            backupPath,
            btn("Back up", async () => {
              try { await backupTo(backupPath.value.trim()); say("Backup finished."); } catch (e) { fail(e); }
            }),
          ])),
        ),
      ],
    },
    {
      id: "computer", label: "Computer", icon: "computer", tint: "#0a84ff",
      build: () => [
        group(
          row("Wi-Fi", open("Wi-Fi", "wifi")),
          row("Volume", open("Volume", "sound")),
          row("Display", open("Display", "display")),
        ),
        el("p", { class: "note" }, ["These open the host computer's own settings."]),
      ],
    },
    {
      id: "notices", label: "Notices", icon: "bell", tint: "#ff453a",
      build: () => [
        group(
          row("Warn at % full", warn, "A gentle reminder once.", "label"),
          row("Urgent at % full", urgent, "A firmer reminder that repeats.", "label"),
        ),
        group(
          el("label", { class: "srow check switch" }, [
            el("span", { class: "srow-text" }, [
              el("span", { class: "srow-label" }, ["Check for new versions at start-up"]),
              el("span", { class: "srow-hint" }, ["Contacts GitHub once."]),
            ]),
            upd,
          ]),
        ),
        el("div", { class: "actions" }, [btn("Save", () => void saveSettings(), { class: "primary", "data-testid": "save-settings" })]),
      ],
    },
    {
      id: "security", label: "Security", icon: "shield", tint: "#30d158",
      build: () =>
        status.edition === "standard"
          ? [
              group(
                row("Password", el("span", { class: "inline" }, [
                  newPw,
                  btn("Change", async () => {
                    try { await vaultChangePassword(newPw.value); newPw.value = ""; say("Password changed."); } catch (e) { fail(e); }
                  }, { "aria-label": "Change password" }),
                ]), "Your workspace is encrypted with it."),
                row("Lock workspace", btn("Lock now", onLock, { "data-testid": "lock-now" }), "Saves, wipes the decrypted copy and asks for your password."),
              ),
            ]
          : [group(row("Encryption", null, "Developer edition: your data is not encrypted."))],
    },
    {
      id: "about", label: "About", icon: "info", tint: "#636366",
      build: () => [
        group(row("Version", el("span", {}, [status.version])), row("Edition", el("span", {}, [status.edition]))),
        el("details", { class: "terms" }, [el("summary", {}, ["Terms of use"]), ...TERMS.map((t) => el("p", {}, [t]))]),
      ],
    },
  ];

  // --- Sidebar + pane
  const pane = el("div", { class: "spane" });
  const title = el("h2", { class: "spane-title" });
  const body = el("div", { class: "spane-body" });
  pane.append(title, body, msg);
  let current = panes[0]!;
  const items = new Map<string, HTMLButtonElement>();

  function show(p: Pane) {
    current = p;
    title.textContent = p.label;
    body.replaceChildren(...p.build());
    msg.textContent = "";
    for (const [id, b] of items) b.classList.toggle("active", id === p.id);
    if (p.id === "drive") void refreshDrive();
  }

  const list = el("div", { class: "snav-list", role: "tablist", "aria-label": "Settings sections" });
  for (const p of panes) {
    const tile = icon(p.icon);
    tile.classList.add("tint");
    tile.style.setProperty("--tint", p.tint);
    const b = el("button", { type: "button", role: "tab", class: "snav-item", "data-pane": p.id }, [tile, el("span", {}, [p.label])]);
    b.addEventListener("click", () => show(p));
    items.set(p.id, b);
    list.append(b);
  }
  const search = el("input", { type: "search", placeholder: "Search", "aria-label": "Search settings", class: "snav-search" });
  search.addEventListener("input", () => {
    const q = search.value.trim().toLowerCase();
    for (const p of panes) items.get(p.id)!.hidden = !!q && !p.label.toLowerCase().includes(q);
    const first = panes.find((p) => !items.get(p.id)!.hidden);
    if (q && first && items.get(current.id)!.hidden) show(first);
  });

  const root = el("div", { class: "settings-app mac" }, [el("nav", { class: "snav" }, [search, list]), pane]);
  wm.open("settings", "Settings", root, { w: 740, h: 520 });
  show(panes[0]!);
}
