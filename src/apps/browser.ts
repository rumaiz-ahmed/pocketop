/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// The Pocketop Browser window: tabs, back/forward/reload and an address bar, drawn by us inside
// the desktop. The web pages are native views managed by the Rust side (src-tauri/src/browser.rs);
// this window only tells Rust where its page area is and when to show it.

import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { browserBounds, browserClose, browserCloseAll, browserGo, browserNav, browserNewTab, browserSwitch } from "../api";
import { el, errorText, iconOnly } from "../dom";
import { icon } from "../icons";
import type { WindowManager } from "../wm";

interface TabInfo {
  title: string;
  url: string;
  loading: boolean;
}

const ID = "browser";

export function openBrowser(wm: WindowManager): void {
  if (wm.list().some((w) => w.id === ID)) return wm.focus(ID);

  const tabs = new Map<number, TabInfo>();
  let active: number | null = null;
  let alive = true;
  const unlisten: UnlistenFn[] = [];

  const strip = el("div", { class: "btabs", role: "tablist", "aria-label": "Tabs" });
  const address = el("input", {
    type: "text", class: "baddress", "aria-label": "Address or search", placeholder: "Search or enter address",
    spellcheck: "false", autocomplete: "off", "data-testid": "address",
  });
  const loadbar = el("span", { class: "bload", "aria-hidden": "true" });
  const status = el("span", { class: "bstatus", role: "alert" });
  const view = el("div", { class: "bview", "data-testid": "browser-view" }, [icon("globe")]);

  const show = (e: unknown) => {
    status.textContent = errorText(e);
  };
  const back = iconOnly("Back", "back", () => void browserNav("back").catch(show), { class: "ghost" });
  const forward = iconOnly("Forward", "forward", () => void browserNav("forward").catch(show), { class: "ghost" });
  const reload = iconOnly("Reload", "reload", () => void browserNav("reload").catch(show), { class: "ghost" });
  const newTab = iconOnly("New tab", "plus", () => void browserNewTab().catch(show), { class: "ghost small", "data-testid": "new-tab" });

  function render() {
    strip.replaceChildren(
      ...[...tabs].map(([id, t]) => {
        const label = t.title || t.url || "New tab";
        const select = el("button", { type: "button", role: "tab", class: "btab-main", title: label, "aria-selected": String(id === active) }, [
          icon(t.loading ? "reload" : "globe"),
          el("span", { class: "btab-title" }, [label]),
        ]);
        select.addEventListener("click", () => void browserSwitch(id).catch(show));
        const close = iconOnly(`Close tab ${label}`, "close", () => void browserClose(id).catch(show), { class: "ghost small btab-close" });
        return el("div", { class: `btab${id === active ? " active" : ""}`, "data-tab": String(id) }, [select, close]);
      }),
      newTab,
    );
    const cur = active === null ? undefined : tabs.get(active);
    if (cur && document.activeElement !== address) address.value = cur.url;
    loadbar.classList.toggle("on", !!cur?.loading);
  }

  address.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    status.textContent = "";
    void browserGo(address.value).catch(show);
    address.blur();
  });
  address.addEventListener("focus", () => address.select());

  const content = el("div", { class: "browser" }, [
    el("div", { class: "btoolbar" }, [
      el("div", { class: "bnav" }, [back, forward, reload]),
      el("div", { class: "baddress-wrap" }, [icon("search"), address, loadbar]),
      status,
    ]),
    strip,
    view,
  ]);
  content.addEventListener("keydown", (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    if (e.key === "l") {
      e.preventDefault();
      address.focus();
    } else if (e.key === "t") {
      e.preventDefault();
      void browserNewTab().catch(show);
    } else if (e.key === "w" && active !== null) {
      e.preventDefault();
      void browserClose(active).catch(show);
    }
  });

  // Keep the native page view glued to the page area. It is hidden whenever something of ours
  // could overlap it: another window in front, a minimized window, or the start menu.
  let last = "";
  const follow = () => {
    if (!alive) return;
    const r = view.getBoundingClientRect();
    const me = wm.list().find((w) => w.id === ID);
    const covered = !!document.querySelector(".start-menu:not([hidden])");
    const visible = !!me && me.focused && !me.minimized && !covered && r.width > 0;
    const key = [r.left, r.top, r.width, r.height, visible].map((v) => (typeof v === "number" ? Math.round(v) : v)).join(",");
    if (key !== last) {
      last = key;
      void browserBounds(r.left, r.top, r.width, r.height, visible).catch(() => undefined);
    }
    requestAnimationFrame(follow);
  };

  wm.open(ID, "Browser", content, { w: 960, h: 620 }, () => {
    alive = false;
    unlisten.forEach((u) => u());
    void browserCloseAll().catch(() => undefined);
  });

  void (async () => {
    unlisten.push(
      await listen<{ id: number; url?: string | null; title?: string | null; loading?: boolean | null }>("browser-tab", ({ payload: p }) => {
        const t = tabs.get(p.id) ?? { title: "", url: "", loading: true };
        if (p.url != null) t.url = p.url;
        if (p.title != null) t.title = p.title;
        if (p.loading != null) t.loading = p.loading;
        tabs.set(p.id, t);
        render();
      }),
      await listen<number>("browser-active", ({ payload: id }) => {
        active = id;
        render();
      }),
      await listen<number>("browser-gone", ({ payload: id }) => {
        tabs.delete(id);
        render();
        if (tabs.size === 0) wm.close(ID);
      }),
    );
    render();
    requestAnimationFrame(follow);
    await browserNewTab().catch(show);
  })();
}
