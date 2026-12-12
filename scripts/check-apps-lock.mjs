/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// Validates packaging/apps.lock.json: every app needs a pinned version, https url, SHA-256,
// license, and existing license files + launch manifest. Fails CI otherwise.
import { existsSync, readFileSync } from "node:fs";

const lock = JSON.parse(readFileSync("packaging/apps.lock.json", "utf8"));
const errors = [];
for (const a of lock.apps) {
  const id = a.id ?? "(no id)";
  for (const f of ["id", "displayName", "upstream", "version", "url", "sha256", "sizeBytes", "license", "licenseFiles"]) {
    if (!a[f] || (Array.isArray(a[f]) && a[f].length === 0)) errors.push(`${id}: missing ${f}`);
  }
  if (a.url && !/^https:\/\//.test(a.url)) errors.push(`${id}: url must be https`);
  if (a.sha256 && !/^[0-9a-f]{64}$/.test(a.sha256)) errors.push(`${id}: sha256 must be 64 lowercase hex chars`);
  if (a.url && a.version && !a.url.includes(a.version)) errors.push(`${id}: url does not mention the pinned version`);
  for (const l of a.licenseFiles ?? []) if (!existsSync(`packaging/licenses/${l}`)) errors.push(`${id}: license file packaging/licenses/${l} not found`);
  if (!existsSync(`packaging/Apps/${id}/pocketop-app.json`)) errors.push(`${id}: packaging/Apps/${id}/pocketop-app.json not found`);
  if (typeof a.portableVerified !== "boolean") errors.push(`${id}: portableVerified must be true or false`);
}
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log(`apps.lock.json OK (${lock.apps.length} apps).`);
