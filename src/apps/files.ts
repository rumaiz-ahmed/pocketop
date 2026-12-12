/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { deleteEntry, importFile, listDir, makeDir } from "../api";
import { el, errorText, field, iconBtn, iconOnly } from "../dom";
import { icon } from "../icons";
import { formatBytes, joinPath, parentPath } from "../format";
import type { WindowManager } from "../wm";
import { openViewer } from "./viewer";

/** A simple file manager for the workspace folder. */
export function openFiles(wm: WindowManager): void {
  let dir = "";
  const pathLabel = el("div", { class: "path", "data-testid": "files-path" });
  const list = el("ul", { class: "files", "data-testid": "files-list" });
  const msg = el("p", { class: "error", role: "alert" });
  const newName = el("input", { type: "text", placeholder: "Folder name", "aria-label": "New folder name" });
  const source = el("input", { type: "text", placeholder: "C:\\path\\to\\file.pdf", "aria-label": "File on this computer" });

  async function refresh() {
    msg.textContent = "";
    pathLabel.textContent = "/" + dir;
    try {
      const entries = await listDir(dir);
      list.replaceChildren(
        ...(entries.length
          ? entries.map((e) => {
              const open = el("button", { type: "button", class: "entry", "data-name": e.name }, [icon(e.isDir ? "folder" : "file"), el("span", {}, [e.name])]);
              open.addEventListener("click", () => {
                if (e.isDir) {
                  dir = joinPath(dir, e.name);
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
              }, { class: "small ghost" });
              return el("li", {}, [open, el("span", { class: "size" }, [e.isDir ? "" : formatBytes(e.size)]), del]);
            })
          : [el("li", { class: "empty" }, ["This folder is empty."])]),
      );
    } catch (err) {
      msg.textContent = errorText(err);
    }
  }

  const root = el("div", { class: "files-app" }, [
    el("div", { class: "toolbar" }, [iconBtn("Up", "up", () => ((dir = parentPath(dir)), void refresh()), { "data-testid": "files-up" }), pathLabel]),
    list,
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
    msg,
  ]);
  wm.open("files", "Files", root);
  void refresh();
}
