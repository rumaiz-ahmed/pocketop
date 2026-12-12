/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { defineConfig } from "@playwright/test";

export default defineConfig({ testDir: "e2e", testMatch: ["real-app.spec.ts", "real-browser.spec.ts"], workers: 1, reporter: "list" });
