/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, expect, it } from "vitest";
import { extOf, formatBytes, joinPath, parentPath, percentUsed, storageNotice } from "./format";

const S = { warnPercent: 70, urgentPercent: 90, warnShown: false };
const MIN = 60_000;

describe("formatBytes", () => {
  it.each([[0, "0 B"], [1023, "1023 B"], [1024, "1.0 KB"], [1536, "1.5 KB"], [10 * 1024 ** 2, "10 MB"], [5 * 1024 ** 3, "5.0 GB"]])("%d", (n, s) =>
    expect(formatBytes(n)).toBe(s));
});

describe("percentUsed", () => {
  it("rounds and guards zero", () => {
    expect(percentUsed(100, 30)).toBe(70);
    expect(percentUsed(0, 0)).toBe(0);
  });
});

describe("storageNotice", () => {
  it("is quiet below the warn level", () => expect(storageNotice(50, S, null, 0)).toBe("none"));
  it("warns once at 70%", () => {
    expect(storageNotice(72, S, null, 0)).toBe("warn");
    expect(storageNotice(72, { ...S, warnShown: true }, null, 0)).toBe("none");
  });
  it("is urgent at 90% and repeats only after the interval", () => {
    expect(storageNotice(91, S, null, 0)).toBe("urgent");
    expect(storageNotice(91, S, 0, 10 * MIN)).toBe("none");
    expect(storageNotice(91, S, 0, 31 * MIN)).toBe("urgent");
  });
  it("respects custom thresholds", () => {
    expect(storageNotice(55, { ...S, warnPercent: 50 }, null, 0)).toBe("warn");
  });
});

describe("paths", () => {
  it("joins, finds parents and extensions", () => {
    expect(joinPath("", "a")).toBe("a");
    expect(joinPath("a", "b.txt")).toBe("a/b.txt");
    expect(parentPath("a/b/c")).toBe("a/b");
    expect(parentPath("a")).toBe("");
    expect(extOf("Report.PDF")).toBe("pdf");
    expect(extOf("noext")).toBe("");
  });
});
