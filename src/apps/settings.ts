/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import {
  backupTo, driveCheck, openSystemSettings, setSettings, spaceUsage, storageInfo, vaultChangePassword,
  type Settings, type Status,
} from "../api";
import { btn, el, errorText, field } from "../dom";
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
      usage.replaceChildren(...(await spaceUsage()).slice(0, 8).map((u) => el("li", {}, [`${u.name}: ${formatBytes(u.bytes)}`])));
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

  const root = el("div", { class: "settings" }, [
    el("h2", {}, ["Drive"]),
    meter, spaceText, usage,
    el("div", { class: "toolbar" }, [
      btn("Check drive health", async () => {
        say("Checking… this writes and reads back 16 MB.");
        try {
          say((await driveCheck()) ? "Drive check passed." : "Warning: data read back did not match. This drive may be faulty or fake.");
        } catch (e) { fail(e); }
      }, { "data-testid": "drive-check" }),
    ]),
    el("div", { class: "toolbar" }, [
      field("Back up encrypted data to", backupPath),
      btn("Back up", async () => {
        try { await backupTo(backupPath.value.trim()); say("Backup finished."); } catch (e) { fail(e); }
      }),
    ]),
    el("h2", {}, ["Computer"]),
    el("div", { class: "toolbar" }, [
      btn("Wi-Fi", () => void openSystemSettings("wifi").catch(fail)),
      btn("Volume", () => void openSystemSettings("sound").catch(fail)),
      btn("Display", () => void openSystemSettings("display").catch(fail)),
    ]),
    el("h2", {}, ["Notices"]),
    el("div", { class: "toolbar" }, [field("Warn at % full", warn), field("Urgent at % full", urgent)]),
    el("label", { class: "check" }, [upd, " Check for new versions at start-up (contacts GitHub once)"]),
    btn("Save", () => void saveSettings(), { "data-testid": "save-settings" }),
    ...(status.edition === "standard"
      ? [
          el("h2", {}, ["Security"]),
          el("div", { class: "toolbar" }, [
            field("New password", newPw),
            btn("Change password", async () => {
              try { await vaultChangePassword(newPw.value); newPw.value = ""; say("Password changed."); } catch (e) { fail(e); }
            }),
          ]),
          btn("Lock workspace", onLock, { "data-testid": "lock-now" }),
        ]
      : [el("p", { class: "note" }, ["Developer edition: your data is not encrypted."])]),
    el("h2", {}, ["About"]),
    el("p", {}, [`Pocketop ${status.version} · ${status.edition} edition`]),
    el("details", {}, [el("summary", {}, ["Terms of use"]), ...TERMS.map((t) => el("p", {}, [t]))]),
    msg,
  ]);
  wm.open("settings", "Settings", root, { w: 560, h: 560 });
  void refreshDrive();
}
