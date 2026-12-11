/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// Fails if a source file we wrote lacks the MPL 2.0 header.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const EXT = /\.(ts|js|mjs|css|rs|html)$/;
const SKIP = /^(dist|node_modules|src-tauri\/(target|gen|icons))\//;
const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { encoding: "utf8" })
  .split("\n")
  .filter((f) => f && EXT.test(f) && !SKIP.test(f));

const missing = files.filter((f) => !readFileSync(f, "utf8").slice(0, 600).includes("Mozilla Public"));
if (missing.length) {
  console.error("Missing MPL 2.0 header:\n" + missing.map((f) => "  " + f).join("\n"));
  process.exit(1);
}
console.log(`MPL header present in ${files.length} files.`);
