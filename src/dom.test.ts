/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, expect, it } from "vitest";
import { el, errorText } from "./dom";

describe("el", () => {
  it("treats string children as text, not HTML", () => {
    expect(el("div", {}, ["<b>x</b>"]).innerHTML).toBe("&lt;b&gt;x&lt;/b&gt;");
  });
  it("sets attributes", () => {
    expect(el("a", { href: "#x", "data-k": "v" }).getAttribute("data-k")).toBe("v");
  });
});

describe("errorText", () => {
  it("passes strings through (Rust errors are plain strings)", () => {
    expect(errorText("Nope")).toBe("Nope");
    expect(errorText(new Error("E"))).toBe("E");
    expect(errorText(42)).toBe("Something went wrong.");
  });
});
