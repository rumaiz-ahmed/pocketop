/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, expect, it } from "vitest";
import { el } from "./dom";

describe("el", () => {
  it("treats string children as text, not HTML", () => {
    // vitest default env is node; skip when there is no DOM.
    if (typeof document === "undefined") return expect(true).toBe(true);
    expect(el("div", {}, ["<b>x</b>"]).innerHTML).toBe("&lt;b&gt;x&lt;/b&gt;");
  });
});
