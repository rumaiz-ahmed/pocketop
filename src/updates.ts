/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { isNewer } from "./version";

export const RELEASES_API = "https://api.github.com/repos/rumaiz-ahmed/pocketop/releases/latest";

export interface UpdateInfo {
  version: string;
  notes: string;
  url: string;
}

/** One small request to GitHub Releases. Fails quietly: offline is normal for a USB drive. */
export async function checkForUpdate(current: string, fetchFn: typeof fetch = fetch): Promise<UpdateInfo | null> {
  try {
    const r = await fetchFn(RELEASES_API, { headers: { Accept: "application/vnd.github+json" } });
    if (!r.ok) return null;
    const j = (await r.json()) as { tag_name?: string; body?: string; html_url?: string };
    if (!j.tag_name || !isNewer(j.tag_name, current)) return null;
    return { version: j.tag_name, notes: (j.body ?? "").slice(0, 600), url: j.html_url ?? "" };
  } catch {
    return null;
  }
}
