/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { ignores: ["dist/**", "src-tauri/**", "node_modules/**", "test-results/**", "playwright-report/**"] },
  // Test mocks poke at untyped window globals on purpose.
  { files: ["e2e/**"], rules: { "@typescript-eslint/no-explicit-any": "off" } },
  { files: ["scripts/**"], languageOptions: { globals: { console: "readonly", process: "readonly" } } },
);
