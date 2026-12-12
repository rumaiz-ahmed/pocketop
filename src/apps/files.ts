/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// Files, laid out like a Finder-style browser: a sidebar of places, a toolbar with up, the
// folder name, a list/icon view switch and a filter box, and a status bar with the path.

import { deleteEntry, importFile, listDir, makeDir, type FileEntry } from "../api";
import { el, errorText, field, iconBtn, iconOnly } from "../dom";
import { formatBytes, joinPath, parentPath } from "../format";
import { icon, type IconName } from "../icons";
import type { WindowManager } from "../wm";
import { openViewer } from "./viewer";

const VIEW_KEY = "files-view";

function iconFor(e: FileEntry): IconName {
  if (e.isDir) return "folder";
  const n = e.name.toLowerCase();
  if (/\.(png|jpe?g|gif|webp|bmp|svg)$/.test(n)) return "picture";
  if (n.endsWith(".pdf")) return "pdf";
  if (/\.(txt|md|log|json|csv)$/.test(n)) return "text";
  return "file";
}

/** A simple file manager for the workspace folder. */
export function openFiles(wm: WindowManager): void {
  let dir = "";
  let all: FileEntry[] = [];
  let view: "list" | "icons" = localStorage.getItem(VIEW_KEY) === "icons" ? "icons" : "list";

  const pathLabel = el("div", { class: "path", "data-testid": "files-path" });
  const title = el("h2", { class: "ftitle" });
  const list = el("ul", { class: "files", "data-testid": "files-list" });
  const count = el("span", { class: "muted count", role: "status" });
  const msg = el("p", { class: "error", role: "alert" });
  const filter = el("input", { type: "search", placeholder: "Search", "aria-label": "Filter this folder", class: "files-filter" });
  const newName = el("input", { type: "text", placeholder: "Folder name", "aria-label": "New folder name" });
  const source = el("input", { type: "text", placeholder: "C:\\path\\to\\file.pdf", "aria-label": "File on this computer" });
  const places = el("div", { class: "places" });

  function go(next: string) {
    dir = next;
    filter.value = "";
    void refresh();
  }

  function render() {
    list.className = view === "icons" ? "files icons" : "files";
    const q = filter.value.trim().toLowerCase();
    const shown = all
      .filter((e) => !q || e.name.toLowerCase().includes(q))
      .sort((a, b) => Number(b.isDir) - Number(a.isDir) || a.name.localeCompare(b.name));
    count.textContent = `${all.length} item${all.length === 1 ? "" : "s"}${q ? ` · ${shown.length} shown` : ""}`;
    if (!shown.length) {
      list.replaceChildren(
        el("li", { class: "empty" }, [icon("folder"), el("span", {}, [all.length ? "Nothing matches that search." : "This folder is empty."])]),
      );
      return;
    }
    list.replaceChildren(
      ...shown.map((e) => {
        const open = el("button", { type: "button", class: "entry", "data-name": e.name }, [
          icon(iconFor(e)),
          el("span", { class: "entry-name" }, [e.name]),
        ]);
        open.addEventListener("click", () => {
          if (e.isDir) go(joinPath(dir, e.name));
          else void openViewer(wm, joinPath(dir, e.name));
        });
        const del = iconOnly(`Delete ${e.name}`, "trash", async () => {
          try {
            await deleteEntry(joinPath(dir, e.name));
            await refresh();
          } catch (err) {
            msg.textContent = errorText(err);
          }
        }, { class: "small ghost row-action" });
        return el("li", { class: e.isDir ? "row dir" : "row" }, [open, el("span", { class: "size" }, [e.isDir ? "Folder" : formatBytes(e.size)]), del]);
      }),
    );
  }

  async function refreshPlaces() {
    try {
      const top = (await listDir("")).filter((e) => e.isDir);
      const place = (label: string, ic: IconName, target: string) => {
        const b = el("button", { type: "button", class: `place${target === dir ? " active" : ""}`, "data-place": target }, [icon(ic), el("span", {}, [label])]);
        b.addEventListener("click", () => go(target));
        return b;
      };
      places.replaceChildren(
        el("h3", {}, ["Workspace"]),
        place("All files", "home", ""),
        ...top.map((e) => place(e.name, "folder", e.name)),
      );
    } catch {
      /* the main list reports the error */
    }
  }

  async function refresh() {
    msg.textContent = "";
    pathLabel.textContent = "/" + dir;
    title.textContent = dir ? dir.split("/").pop()! : "All files";
    try {
      all = await listDir(dir);
      render();
      void refreshPlaces();
    } catch (err) {
      msg.textContent = errorText(err);
    }
  }
  filter.addEventListener("input", render);

  const up = iconBtn("Up", "up", () => go(parentPath(dir)), { "data-testid": "files-up" });
  const setView = (v: "list" | "icons") => {
    view = v;
    localStorage.setItem(VIEW_KEY, v);
    listBtn.classList.toggle("active", v === "list");
    iconsBtn.classList.toggle("active", v === "icons");
    render();
  };
  const listBtn = iconOnly("List view", "list", () => setView("list"), { class: `seg${view === "list" ? " active" : ""}` });
  const iconsBtn = iconOnly("Icon view", "app", () => setView("icons"), { class: `seg${view === "icons" ? " active" : ""}` });

  const root = el("div", { class: "files-app mac" }, [
    el("aside", { class: "fside" }, [places]),
    el("div", { class: "fmain" }, [
      el("div", { class: "ftool" }, [up, title, el("div", { class: "seggroup", role: "group", "aria-label": "View" }, [listBtn, iconsBtn]), el("div", { class: "search-wrap small" }, [icon("search"), filter])]),
      list,
      msg,
      el("div", { class: "fadd" }, [
        el("div", { class: "toolbar" }, [
          field("New folder", newName),
          iconBtn("Create", "newfolder", async () => {
            if (!newName.value.trim()) return;
            try {
              await makeDir(joinPath(dir, newName.value.trim()));
              newName.value = "";
              await refresh();
            } catch (e) {
              msg.textContent = errorText(e);
            }
          }, { "data-testid": "files-mkdir" }),
        ]),
        el("div", { class: "toolbar" }, [
          field("Add a file from this computer", source),
          iconBtn("Add", "upload", async () => {
            try {
              await importFile(source.value.trim(), dir);
              source.value = "";
              await refresh();
            } catch (e) {
              msg.textContent = errorText(e);
            }
          }),
        ]),
      ]),
      el("div", { class: "fstatus" }, [el("div", { class: "crumb" }, [icon("folder"), pathLabel]), count]),
    ]),
  ]);
  wm.open("files", "Files", root, { w: 760, h: 540 });
  void refresh();
}
