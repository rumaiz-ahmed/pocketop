/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, expect, it, vi } from "vitest";
import { checkForUpdate } from "./updates";
import { isNewer } from "./version";

describe("isNewer", () => {
  it.each([["v0.2.0", "0.1.0", true], ["0.1.0", "0.1.0", false], ["v0.1.1", "0.1.0", true], ["0.1.0", "0.2.0", false], ["v1.0", "0.9.9", true], ["v0.10.0", "0.9.0", true], ["v0.2.0-beta.1", "0.1.0", true]])(
    "%s vs %s", (a, b, r) => expect(isNewer(a, b)).toBe(r));
});

describe("checkForUpdate", () => {
  const ok = (body: unknown) => vi.fn().mockResolvedValue({ ok: true, json: async () => body }) as unknown as typeof fetch;
  it("returns info when newer", async () => {
    const u = await checkForUpdate("0.1.0", ok({ tag_name: "v0.2.0", body: "Fixes", html_url: "https://x" }));
    expect(u).toEqual({ version: "v0.2.0", notes: "Fixes", url: "https://x" });
  });
  it("returns null when same, on http error, and when offline", async () => {
    expect(await checkForUpdate("0.2.0", ok({ tag_name: "v0.2.0" }))).toBeNull();
    expect(await checkForUpdate("0.1.0", vi.fn().mockResolvedValue({ ok: false }) as unknown as typeof fetch)).toBeNull();
    expect(await checkForUpdate("0.1.0", vi.fn().mockRejectedValue(new Error("offline")) as unknown as typeof fetch)).toBeNull();
  });
});
