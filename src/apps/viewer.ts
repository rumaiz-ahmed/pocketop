/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { readFile } from "../api";
import { el, errorText } from "../dom";
import { extOf } from "../format";
import type { WindowManager } from "../wm";

const TEXT = new Set(["txt", "md", "json", "log", "csv", "xml", "html", "css", "js", "ts", "rs", "toml", "yaml", "yml", "ini"]);
const IMAGE: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml" };

/** Build the preview for a file. Exported for tests (kind selection is the pure part). */
export function viewerKind(name: string): "pdf" | "image" | "text" | "none" {
  const e = extOf(name);
  if (e === "pdf") return "pdf";
  if (e in IMAGE) return "image";
  if (TEXT.has(e)) return "text";
  return "none";
}

export async function openViewer(wm: WindowManager, path: string): Promise<void> {
  const name = path.split("/").pop() ?? path;
  const box = el("div", { class: "viewer", "data-testid": "viewer" });
  wm.open(`view:${path}`, name, box, { w: 720, h: 520 });
  try {
    const kind = viewerKind(name);
    if (kind === "none") {
      box.append(el("p", {}, ["Pocketop cannot preview this kind of file yet."]));
      return;
    }
    const bytes = await readFile(path);
    if (kind === "text") {
      box.append(el("pre", { class: "text-view" }, [new TextDecoder().decode(bytes)]));
    } else if (kind === "image") {
      const url = URL.createObjectURL(new Blob([bytes], { type: IMAGE[extOf(name)] }));
      box.append(el("img", { src: url, alt: name, class: "img-view" }));
    } else {
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      box.append(el("iframe", { src: url, title: name, class: "pdf-view" }));
    }
  } catch (e) {
    box.append(el("p", { class: "error" }, [errorText(e)]));
  }
}
