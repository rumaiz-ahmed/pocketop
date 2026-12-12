/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import {
  backupTo, driveCheck, openSystemSettings, setSettings, spaceUsage, storageInfo, vaultChangePassword,
  type Settings, type Status,
} from "../api";
import { btn, el, errorText, field, iconBtn } from "../dom";
import { icon, type IconName } from "../icons";
import { formatBytes, percentUsed } from "../format";
import { TERMS } from "../terms";
import type { WindowManager } from "../wm";

export function openSettings(wm: WindowManager, status: Status, onLock: () => void): void {
  let s: Settings = { ...status.settings };
  const msg = el("p", { class: "note", role: "status", "data-testid": "settings-msg" });
  const say = (t: string) => (msg.textContent = t);
  const fail = (e: unknown) => (msg.textContent = errorText(e));

  // --- Drive
  const meter = el("meter", { min: "0", max: "100", value: "0", "data-testid": "space-meter" });
  const spaceText = el("p", { "data-testid": "space-text" });
  const usage = el("ul", { class: "plain", "data-testid": "space-usage" });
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
  const backupPath = el("input", { type: "text", placeholder: "D:\\Backups", "aria-label": "Backup folder" });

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
  const newPw = el("input", { type: "password", autocomplete: "off" });

  const card = (id: string, ic: IconName, title: string, blurb: string, children: (Node | string)[]) =>
    el("section", { class: "card", id: `set-${id}`, "aria-labelledby": `set-${id}-h` }, [
      el("header", { class: "card-head" }, [
        icon(ic),
        el("div", {}, [el("h2", { id: `set-${id}-h` }, [title]), el("p", { class: "muted" }, [blurb])]),
      ]),
      ...children,
    ]);

  const sections = [
    card("drive", "drive", "Drive", "Space, health and backups for this USB drive.", [
      meter, spaceText, usage,
      el("div", { class: "toolbar" }, [
        iconBtn("Check drive health", "heartbeat", async () => {
          say("Checking… this writes and reads back 16 MB.");
          try {
            say((await driveCheck()) ? "Drive check passed." : "Warning: data read back did not match. This drive may be faulty or fake.");
          } catch (e) { fail(e); }
        }, { "data-testid": "drive-check" }),
      ]),
      el("div", { class: "toolbar" }, [
        field("Back up encrypted data to", backupPath),
        iconBtn("Back up", "backup", async () => {
          try { await backupTo(backupPath.value.trim()); say("Backup finished."); } catch (e) { fail(e); }
        }),
      ]),
    ]),
    card("computer", "computer", "Computer", "Open the host computer's own settings.", [
      el("div", { class: "toolbar" }, [
        iconBtn("Wi-Fi", "wifi", () => void openSystemSettings("wifi").catch(fail)),
        iconBtn("Volume", "sound", () => void openSystemSettings("sound").catch(fail)),
        iconBtn("Display", "display", () => void openSystemSettings("display").catch(fail)),
      ]),
    ]),
    card("notices", "bell", "Notices", "When to warn you about a full drive, and update checks.", [
      el("div", { class: "toolbar" }, [field("Warn at % full", warn), field("Urgent at % full", urgent)]),
      el("label", { class: "check switch" }, [upd, el("span", {}, ["Check for new versions at start-up (contacts GitHub once)"])]),
      btn("Save", () => void saveSettings(), { class: "primary", "data-testid": "save-settings" }),
    ]),
    ...(status.edition === "standard"
      ? [
          card("security", "shield", "Security", "Your workspace is encrypted with your password.", [
            el("div", { class: "toolbar" }, [
              field("New password", newPw),
              iconBtn("Change password", "key", async () => {
                try { await vaultChangePassword(newPw.value); newPw.value = ""; say("Password changed."); } catch (e) { fail(e); }
              }),
            ]),
            iconBtn("Lock workspace", "lock", onLock, { "data-testid": "lock-now" }),
          ]),
        ]
      : [card("security", "shield", "Security", "Developer edition", [el("p", { class: "note" }, ["Developer edition: your data is not encrypted."])])]),
    card("about", "info", "About", `Pocketop ${status.version} · ${status.edition} edition`, [
      el("details", {}, [el("summary", {}, ["Terms of use"]), ...TERMS.map((t) => el("p", {}, [t]))]),
    ]),
  ];

  const scroller = el("div", { class: "settings-scroll" }, [...sections, msg]);
  const nav = el("nav", { class: "settings-nav", "aria-label": "Settings sections" }, [
    ...([
      ["drive", "drive", "Drive"], ["computer", "computer", "Computer"], ["notices", "bell", "Notices"],
      ["security", "shield", "Security"], ["about", "info", "About"],
    ] as const).map(([id, ic, label]) =>
      iconBtn(label, ic, () => {
        const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
        scroller.querySelector(`#set-${id}`)?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
        nav.querySelectorAll("button").forEach((b) => b.classList.toggle("active", b.textContent === label));
      }, { class: "nav-item" }),
    ),
  ]);
  const root = el("div", { class: "settings-app" }, [nav, scroller]);
  // Highlight the section being read in the sidebar.
  if (typeof IntersectionObserver !== "undefined") {
    const spy = new IntersectionObserver(
      (entries) => {
        const top = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (!top) return;
        const label = top.target.querySelector("h2")?.textContent;
        nav.querySelectorAll("button").forEach((b) => b.classList.toggle("active", b.textContent === label));
      },
      { root: scroller, rootMargin: "0px 0px -60% 0px" },
    );
    sections.forEach((sec) => spy.observe(sec));
  }
  wm.open("settings", "Settings", root, { w: 720, h: 560 });
  void refreshDrive();
}
