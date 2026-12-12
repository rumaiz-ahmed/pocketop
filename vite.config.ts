/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { defineConfig } from "vite";

// Fixed port so tauri.conf.json can point at it.
export default defineConfig({
  clearScreen: false,
  // Rust build output is large and never part of the web app, so the file watcher skips it.
  server: { port: 1420, strictPort: true, watch: { ignored: ["**/src-tauri/**"] } },
  build: {
    target: "es2022",
    outDir: "dist",
  },
});
