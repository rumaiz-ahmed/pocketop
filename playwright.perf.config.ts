/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { defineConfig } from "@playwright/test";

// Performance checks run against the production build, not the dev server.
export default defineConfig({
  testDir: "e2e",
  testMatch: "perf.spec.ts",
  workers: 1,
  use: { baseURL: "http://localhost:4173", channel: process.env.PW_CHANNEL ?? "msedge" },
  webServer: { command: "npm run build && npx vite preview --port 4173 --strictPort", url: "http://localhost:4173", reuseExistingServer: !process.env.CI, timeout: 120_000 },
});
