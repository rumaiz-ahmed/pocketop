/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// Bundle-size budget for the built frontend (run after `npm run build`).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { join } from "node:path";

const BUDGET_GZIP_KB = { js: 40, css: 8 };
const dir = "dist/assets";
const sums = { js: 0, css: 0 };
for (const f of readdirSync(dir)) {
  const ext = f.endsWith(".js") ? "js" : f.endsWith(".css") ? "css" : null;
  if (ext && statSync(join(dir, f)).isFile()) sums[ext] += gzipSync(readFileSync(join(dir, f))).length;
}
let failed = false;
for (const [k, v] of Object.entries(sums)) {
  const kb = v / 1024;
  const ok = kb <= BUDGET_GZIP_KB[k];
  failed ||= !ok;
  console.log(`${ok ? "ok  " : "FAIL"} ${k}: ${kb.toFixed(1)} KB gzip (budget ${BUDGET_GZIP_KB[k]} KB)`);
}
process.exit(failed ? 1 : 0);
