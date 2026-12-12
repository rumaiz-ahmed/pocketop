# Third-party apps

Pocketop launches these as **separate programs**. They are not part of Pocketop's code, are not in this repository, and keep their own licenses. They are downloaded by `scripts/fetch-apps.ps1` from the official source, pinned to a version, and verified by SHA-256 *before* extraction. Pins live in `packaging/apps.lock.json` (validated in CI by `npm run check:apps`).

| Role | Program | Version | License | Size | Hash source |
|---|---|---|---|---|---|
| Browser | Helium (imputnet/helium-windows), Chromium-based | 0.23.1.1 | GPL-3.0, plus ungoogled-chromium BSD-3-Clause and Chromium component licenses | 198 MB | Matches the digest GitHub publishes for the release |
| File manager | Explorer++ | 1.4.0 (Jan 2024) | GPL-3.0 | 2.3 MB | Computed by us (upstream publishes none) |
| Document viewer | SumatraPDF | 3.6.1 | GPL-3.0 plus bundled component licenses (see its AUTHORS) | 9.6 MB | Computed by us (upstream publishes none) |

License texts are in `packaging/licenses/` and copied to `Licenses/<id>/` on the drive.

## Portable behaviour

Tested on 2026-12-11 by launching each once and diffing `%APPDATA%`, `%LOCALAPPDATA%` and the Explorer++ registry key:

- **Explorer++:** portable when a `config.xml` sits next to the exe (we ship one). No registry key was created and settings were saved to that file.
- **SumatraPDF:** wrote its settings next to the exe and created nothing in AppData. Only first launch was tested, not opening documents.
- **Helium: NOT yet tested** (`portableVerified: false`). It is launched with `--user-data-dir={workspace}/browser-profile --disk-cache-dir={cache}`. Still to check: nothing written under `%LOCALAPPDATA%`, and whether to disable its self-updater (`helium_update_helper.exe`, WinSparkle) so updates come only through our pinned-version PRs.

## For the project owner to decide (I am not a lawyer)

1. **GPL and bundling.** Shipping GPL programs next to an MPL program on one drive is "mere aggregation" if they stay separate programs, which is how Pocketop uses them. When we *redistribute* them (the release zip) we must include their license texts (done) and offer corresponding source: link to the exact upstream release/commit for each version in the release notes. **Please confirm.**
2. **Helium and Chromium.** Includes many third-party components. The full list is in the browser at `chrome://credits`; consider shipping a copy in `Licenses/browser/`.
3. **Trademarks.** The UI labels are generic ("Browser", "File manager", "Document viewer"). Do not use the Helium, Explorer++ or SumatraPDF names/logos as Pocketop branding. Credit them by name only on the License and credits page.
4. **Sponsorship.** You planned to contact these projects. Helium: imputnet; Explorer++: derceg; SumatraPDF: Krzysztof Kowalczyk. Ask each whether they accept redistribution in a zip and how they prefer to be credited.
5. **Explorer++ is dated** (last release Jan 2024). Consider alternatives if that matters.
6. **Hashes with no upstream checksum** (Explorer++, SumatraPDF) are trust-on-first-use: we hash what we downloaded over HTTPS. If upstream ever re-uploads a file, CI will fail loudly rather than silently accept it.
7. **WebView2 Fixed Version runtime** (for hosts without WebView2) is not bundled; Microsoft's redistribution terms must be checked first.

## Design assets used in the Pocketop UI

- **Phosphor Icons** (`@phosphor-icons/core`, MIT, https://phosphoricons.com): the regular-weight icons in the taskbar, start menu, Settings and Files. Inlined into the JavaScript bundle at build time. The Pocketop logo is our own mark, not part of Phosphor.
- **shadcn/ui design language** (MIT): the colour tokens, radius scale and component patterns are re-implemented in plain CSS. No shadcn code or React is shipped.
- **Wallpapers** are not shipped in the repository. The app shows any pictures the user places in `<drive>/Wallpapers`. If you add some, check each picture's licence.
