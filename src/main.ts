/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import "./styles.css";
import { PRODUCT_NAME } from "./config";
import {
  eject, getStatus, launchApp, listApps, onAppExit, setSettings, storageInfo, vaultLock, vaultSync,
  type AppEntry, type Status,
} from "./api";
import { openFiles } from "./apps/files";
import { openSettings } from "./apps/settings";
import { btn, el, errorText } from "./dom";
import { percentUsed, storageNotice } from "./format";
import { setupScreen, termsScreen, unlockScreen } from "./screens";
import { checkForUpdate } from "./updates";
import { WindowManager, type WinInfo } from "./wm";

// Third-party apps open as their own native windows, so their "window list" is the set of
// processes we launched. Built-in apps (Files, Settings, viewer) are real windows in the shell.
const running = new Map<number, AppEntry>();

const root = document.getElementById("app")!;

function toast(text: string, actions: HTMLElement[] = []): void {
  const t = el("div", { class: "toast", role: "status" }, [el("span", {}, [text]), ...actions]);
  t.append(btn("Dismiss", () => t.remove(), { class: "small" }));
  document.querySelector(".toasts")!.append(t);
}

async function boot(): Promise<void> {
  let status = await getStatus();
  if (status.settings.termsAcceptedVersion < status.termsVersion) await termsScreen();
  if (status.edition === "standard") {
    if (!status.vaultExists) await setupScreen();
    else if (!status.unlocked) await unlockScreen();
  }
  status = await getStatus();
  await startDesktop(status);
}

async function startDesktop(status: Status): Promise<void> {
  const desktop = el("main", { class: "desktop" }, [el("h1", { class: "wordmark" }, [PRODUCT_NAME])]);
  const wm = new WindowManager(desktop);
  const startMenu = el("div", { class: "start-menu", hidden: "", "data-testid": "start-menu" });
  const tasks = el("div", { class: "tasks", "data-testid": "tasks" });
  const clock = el("div", { class: "clock" });
  const startBtn = el("button", { class: "start", type: "button", "data-testid": "start" }, ["Start"]);
  const toasts = el("div", { class: "toasts" });
  root.replaceChildren(desktop, startMenu, toasts, el("footer", { class: "taskbar" }, [startBtn, tasks, clock]));

  function renderTasks(list: WinInfo[] = wm.list()) {
    tasks.replaceChildren(
      ...list.map((w) =>
        btn(w.title, () => wm.toggle(w.id), { class: `task${w.focused ? " active" : ""}`, "data-testid": "task" }),
      ),
      ...[...running.values()].map((a) => el("span", { class: "task external", title: "Running in its own window" }, [a.name])),
    );
  }
  wm.onChange = renderTasks;

  async function lockNow() {
    try {
      wm.closeAll();
      await vaultLock();
      root.replaceChildren();
      await unlockScreen();
      await startDesktop(await getStatus());
    } catch (e) {
      toast(errorText(e));
    }
  }

  async function startExternal(a: AppEntry) {
    startMenu.hidden = true;
    try {
      running.set(await launchApp(a.id), a);
      renderTasks();
    } catch (e) {
      toast(errorText(e));
    }
  }

  async function buildStartMenu() {
    const apps = await listApps().catch(() => [] as AppEntry[]);
    const item = (label: string, fn: () => void) => btn(label, () => ((startMenu.hidden = true), fn()), { role: "menuitem" });
    startMenu.replaceChildren(
      item("Files", () => openFiles(wm)),
      item("Settings", () => openSettings(wm, status, () => void lockNow())),
      el("hr"),
      ...(apps.length ? apps.map((a) => item(a.name, () => void startExternal(a))) : [el("p", { class: "note" }, ["No other apps installed."])]),
      el("hr"),
      ...(status.edition === "standard" ? [item("Lock workspace", () => void lockNow())] : []),
      item("Eject safely", () => void eject().catch((e) => toast(errorText(e)))),
    );
  }

  startBtn.addEventListener("click", () => (startMenu.hidden = !startMenu.hidden));
  document.addEventListener("keydown", (e) => e.key === "Escape" && (startMenu.hidden = true));
  const tick = () => (clock.textContent = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
  tick();
  window.setInterval(tick, 15_000);

  await onAppExit(({ pid }) => {
    running.delete(pid);
    renderTasks();
  });
  await buildStartMenu();

  // --- background chores, all quiet and non-blocking
  let lastUrgent: number | null = null;
  let settings = status.settings;
  async function checkStorage() {
    try {
      const i = await storageInfo();
      const pct = percentUsed(i.total, i.free);
      const kind = storageNotice(pct, settings, lastUrgent, Date.now());
      const open = btn("What's using space", () => openSettings(wm, status, () => void lockNow()), { class: "small" });
      if (kind === "warn") {
        toast(`Your drive is ${pct}% full. Consider backing up, clearing files you don't need, or moving to a larger drive.`, [open]);
        settings = await setSettings({ ...settings, warnShown: true });
      } else if (kind === "urgent") {
        lastUrgent = Date.now();
        toast(`Your drive is ${pct}% full. A full drive can damage your encrypted data. Please back up and free some space.`, [open]);
      }
    } catch {
      /* storage info is best effort */
    }
  }
  void checkStorage();
  window.setInterval(() => void checkStorage(), 5 * 60_000);
  if (status.edition === "standard") window.setInterval(() => void vaultSync().catch(() => {}), 2 * 60_000);

  if (settings.updateCheck) {
    void checkForUpdate(status.version).then((u) => {
      if (u) toast(`Pocketop ${u.version} is available. ${u.notes ? u.notes.split("\n")[0] : ""} Download it from ${u.url}`);
    });
  }
}

boot().catch((e) => {
  root.replaceChildren(el("p", { class: "error" }, [errorText(e)]));
});
