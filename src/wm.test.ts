/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { beforeEach, describe, expect, it } from "vitest";
import { viewerKind } from "./apps/viewer";
import { WindowManager } from "./wm";

let host: HTMLElement;
let wm: WindowManager;
beforeEach(() => {
  host = document.createElement("div");
  document.body.replaceChildren(host);
  wm = new WindowManager(host);
});

describe("WindowManager", () => {
  it("opens, focuses an existing window instead of duplicating, and closes", () => {
    wm.open("a", "A", document.createElement("div"));
    wm.open("a", "A", document.createElement("div"));
    expect(host.querySelectorAll(".win")).toHaveLength(1);
    wm.close("a");
    expect(host.querySelectorAll(".win")).toHaveLength(0);
  });
  it("toggle cycles focused -> minimized -> restored", () => {
    wm.open("a", "A", document.createElement("div"));
    wm.toggle("a");
    expect(wm.list()[0].minimized).toBe(true);
    wm.toggle("a");
    expect(wm.list()[0]).toMatchObject({ minimized: false, focused: true });
  });
  it("only one window is focused and it gets the highest z-index", () => {
    wm.open("a", "A", document.createElement("div"));
    wm.open("b", "B", document.createElement("div"));
    wm.focus("a");
    expect(wm.list().filter((w) => w.focused).map((w) => w.id)).toEqual(["a"]);
    const z = (id: string) => +(host.querySelector<HTMLElement>(`[data-win=${id}]`)!.style.zIndex);
    expect(z("a")).toBeGreaterThan(z("b"));
  });
  it("notifies on change and closeAll empties", () => {
    let n = 0;
    wm.onChange = () => n++;
    wm.open("a", "A", document.createElement("div"));
    wm.closeAll();
    expect(n).toBeGreaterThan(1);
    expect(wm.list()).toEqual([]);
  });
});

describe("viewerKind", () => {
  it.each([["a.pdf", "pdf"], ["a.PNG", "image"], ["n.md", "text"], ["x.exe", "none"], ["noext", "none"]])("%s", (n, k) =>
    expect(viewerKind(n)).toBe(k));
});
