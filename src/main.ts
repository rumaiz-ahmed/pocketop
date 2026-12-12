/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import "./styles.css";
import {
  browserCloseAll, eject, getStatus, launchApp, listApps, listWallpapers, onAppExit, readWallpaper, setSettings, storageInfo, vaultLock, vaultSync,
  type AppEntry, type Status,
} from "./api";
import { openBrowser } from "./apps/browser";
import { openFiles } from "./apps/files";
import { openSettings } from "./apps/settings";
import { btn, el, errorText } from "./dom";
import { icon, type IconName } from "./icons";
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
  const desktop = el("main", { class: "desktop" });
  const wm = new WindowManager(desktop);
  const startMenu = el("div", { class: "start-menu", hidden: "", "data-testid": "start-menu" });
  const tasks = el("div", { class: "tasks", "data-testid": "tasks" });
  const clock = el("div", { class: "clock" });
  const startBtn = el("button", { class: "start", type: "button", "data-testid": "start", "aria-label": "Start", "aria-haspopup": "menu" }, [icon("logo")]);
  const toasts = el("div", { class: "toasts" });
  root.replaceChildren(desktop, startMenu, toasts, el("footer", { class: "taskbar" }, [startBtn, tasks, clock]));

  function taskIcon(id: string): IconName {
    if (id === "files") return "files";
    if (id === "settings") return "settings";
    if (id === "browser") return "globe";
    if (id.startsWith("view:")) {
      const n = id.toLowerCase();
      return n.endsWith(".pdf") ? "pdf" : /\.(png|jpe?g|gif|webp|bmp|svg)$/.test(n) ? "picture" : "text";
    }
    return "app";
  }

  function renderTasks(list: WinInfo[] = wm.list()) {
    // Open apps show as icons only; the name is the tooltip and the accessible name.
    tasks.replaceChildren(
      ...list.map((w) => {
        const b = el("button", {
          type: "button", class: `task${w.focused ? " active" : ""}${w.minimized ? " minimized" : ""}`,
          "data-testid": "task", "aria-label": w.title, title: w.title,
        }, [icon(taskIcon(w.id))]);
        b.addEventListener("click", () => wm.toggle(w.id));
        return b;
      }),
      ...[...running.values()].map((a) =>
        el("span", { class: "task external", title: `${a.name} (running in its own window)`, "aria-label": a.name, role: "img" }, [icon(a.id === "browser" ? "globe" : "app")]),
      ),
    );
  }
  wm.onChange = renderTasks;

  async function lockNow() {
    try {
      wm.closeAll();
      await browserCloseAll().catch(() => undefined);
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

  let wallpapers: string[] = [];
  let wallpaperIdx = 0;
  let wallpaperUrl = "";
  async function setWallpaper(i: number) {
    try {
      const url = URL.createObjectURL(new Blob([await readWallpaper(wallpapers[i]!)]));
      desktop.style.setProperty("--wallpaper", `url("${url}")`);
      if (wallpaperUrl) URL.revokeObjectURL(wallpaperUrl);
      wallpaperUrl = url;
      wallpaperIdx = i;
      localStorage.setItem("wallpaper", wallpapers[i]!);
    } catch (e) {
      toast(errorText(e));
    }
  }
  async function loadWallpapers() {
    wallpapers = await listWallpapers().catch(() => []);
    if (!wallpapers.length) return;
    const saved = wallpapers.indexOf(localStorage.getItem("wallpaper") ?? "");
    await setWallpaper(saved >= 0 ? saved : 0);
  }

  async function buildStartMenu() {
    const apps = await listApps().catch(() => [] as AppEntry[]);
    const run = (fn: () => void) => () => {
      startMenu.hidden = true;
      fn();
    };
    const tile = (label: string, ic: IconName) =>
      el("button", { type: "button", role: "menuitem", class: "tile", "data-label": label.toLowerCase() }, [
        icon(ic), el("span", { class: "tile-label" }, [label]),
      ]);
    const wire = (b: HTMLButtonElement, fn: () => void) => (b.addEventListener("click", run(fn)), b);
    const pinned: HTMLButtonElement[] = [
      wire(tile("Files", "files"), () => openFiles(wm)),
      wire(tile("Browser", "globe"), () => openBrowser(wm)),
      wire(tile("Settings", "settings"), () => openSettings(wm, status, () => void lockNow())),
      ...apps.map((a) => wire(tile(a.name, "app"), () => void startExternal(a))),
      ...(wallpapers.length > 1
        ? [wire(tile("Next wallpaper", "wallpaper"), () => void setWallpaper((wallpaperIdx + 1) % wallpapers.length))]
        : []),
    ];
    const search = el("input", { type: "search", class: "start-search", placeholder: "Search apps", "aria-label": "Search apps", "data-testid": "start-search" });
    const empty = el("p", { class: "note", hidden: "" }, ["Nothing matches."]);
    search.addEventListener("input", () => {
      const q = search.value.trim().toLowerCase();
      let shown = 0;
      for (const t of pinned) {
        const hit = !q || (t.dataset.label ?? "").includes(q);
        t.hidden = !hit;
        if (hit) shown++;
      }
      empty.hidden = shown > 0;
    });
    const foot = (label: string, ic: IconName, fn: () => void) =>
      wire(el("button", { type: "button", role: "menuitem", class: "foot-btn" }, [icon(ic), el("span", {}, [label])]), fn);
    startMenu.replaceChildren(
      el("div", { class: "search-wrap" }, [icon("search"), search]),
      el("h2", { class: "menu-heading" }, ["Pinned"]),
      el("div", { class: "tiles" }, pinned),
      empty,
      ...(apps.length ? [] : [el("p", { class: "note" }, ["No other apps installed yet."])]),
      el("div", { class: "menu-foot" }, [
        el("div", { class: "who" }, [
          el("span", { class: "avatar", "aria-hidden": "true" }, [icon("logo")]),
          el("span", {}, [status.edition === "standard" ? "Encrypted workspace" : "Developer edition"]),
        ]),
        el("div", { class: "foot-actions" }, [
          ...(status.edition === "standard" ? [foot("Lock workspace", "lock", () => void lockNow())] : []),
          foot("Eject safely", "eject", () => void eject().catch((e) => toast(errorText(e)))),
        ]),
      ]),
    );
  }

  startBtn.addEventListener("click", () => {
    startMenu.hidden = !startMenu.hidden;
    if (!startMenu.hidden) startMenu.querySelector<HTMLInputElement>(".start-search")?.focus();
  });
  document.addEventListener("pointerdown", (e) => {
    const t = e.target as Node;
    if (!startMenu.hidden && !startMenu.contains(t) && !startBtn.contains(t)) startMenu.hidden = true;
  });
  document.addEventListener("keydown", (e) => e.key === "Escape" && (startMenu.hidden = true));
  const tick = () => (clock.textContent = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
  tick();
  window.setInterval(tick, 15_000);

  await onAppExit(({ pid }) => {
    running.delete(pid);
    renderTasks();
  });
  await loadWallpapers();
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
