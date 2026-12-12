/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { deleteEntry, importFile, listDir, makeDir, type FileEntry } from "../api";
import { el, errorText, field, iconBtn, iconOnly } from "../dom";
import { icon } from "../icons";
import { formatBytes, joinPath, parentPath } from "../format";
import type { WindowManager } from "../wm";
import { openViewer } from "./viewer";

/** A simple file manager for the workspace folder. */
export function openFiles(wm: WindowManager): void {
  let dir = "";
  let all: FileEntry[] = [];
  const pathLabel = el("div", { class: "path", "data-testid": "files-path" });
  const list = el("ul", { class: "files", "data-testid": "files-list" });
  const count = el("span", { class: "muted count", role: "status" });
  const msg = el("p", { class: "error", role: "alert" });
  const filter = el("input", { type: "search", placeholder: "Filter this folder", "aria-label": "Filter this folder", class: "files-filter" });
  const newName = el("input", { type: "text", placeholder: "Folder name", "aria-label": "New folder name" });
  const source = el("input", { type: "text", placeholder: "C:\\path\\to\\file.pdf", "aria-label": "File on this computer" });

  function render() {
    const q = filter.value.trim().toLowerCase();
    const shown = all.filter((e) => !q || e.name.toLowerCase().includes(q));
    count.textContent = `${all.length} item${all.length === 1 ? "" : "s"}${q ? ` · ${shown.length} shown` : ""}`;
    if (!shown.length) {
      list.replaceChildren(
        el("li", { class: "empty" }, [icon("folder"), el("span", {}, [all.length ? "Nothing matches that filter." : "This folder is empty."])]),
      );
      return;
    }
    list.replaceChildren(
      ...shown.map((e) => {
        const open = el("button", { type: "button", class: "entry", "data-name": e.name }, [
          icon(e.isDir ? "folder" : "file"),
          el("span", { class: "entry-name" }, [e.name]),
        ]);
        open.addEventListener("click", () => {
          if (e.isDir) {
            dir = joinPath(dir, e.name);
            filter.value = "";
            void refresh();
          } else void openViewer(wm, joinPath(dir, e.name));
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

  async function refresh() {
    msg.textContent = "";
    pathLabel.textContent = "/" + dir;
    try {
      all = await listDir(dir);
      render();
    } catch (err) {
      msg.textContent = errorText(err);
    }
  }
  filter.addEventListener("input", render);

  const root = el("div", { class: "files-app" }, [
    el("div", { class: "files-bar" }, [
      iconBtn("Up", "up", () => ((dir = parentPath(dir)), (filter.value = ""), void refresh()), { "data-testid": "files-up" }),
      el("div", { class: "crumb" }, [icon("folder"), pathLabel]),
      el("div", { class: "search-wrap small" }, [icon("search"), filter]),
    ]),
    el("div", { class: "files-head", "aria-hidden": "true" }, [el("span", {}, ["Name"]), el("span", {}, ["Size"]), el("span")]),
    list,
    msg,
    el("div", { class: "files-foot" }, [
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
      count,
    ]),
  ]);
  wm.open("files", "Files", root, { w: 680, h: 520 });
  void refresh();
}
