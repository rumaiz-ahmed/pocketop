# Third-party software

Pocketop ships **no bundled third-party apps**. Files, the document/image/text viewer, Settings and
the Browser are Pocketop's own code. The Browser is our own tabbed shell (Rust, in
`src-tauri/src/browser.rs`) and uses the system's **WebView2** engine, the same rendering engine Edge
uses, to draw web pages. WebView2 is a Microsoft component present on Windows 10/11 (or installed
separately); Pocketop does not redistribute it.

The optional app mechanism still exists: `packaging/apps.lock.json` can pin extra apps (with SHA-256
checks) and `scripts/fetch-apps.ps1` downloads them. It is empty by default. An earlier version
pinned Helium, Explorer++ and SumatraPDF; they were removed in favour of our own apps.

## Rust and npm dependencies

Listed in `src-tauri/Cargo.lock` and `package-lock.json`. Licences are checked in CI with
`cargo deny` and `license-checker`.

## Design assets used in the Pocketop UI

- **Phosphor Icons** (`@phosphor-icons/core`, MIT, https://phosphoricons.com): the regular-weight icons in the taskbar, start menu, Settings and Files. Inlined into the JavaScript bundle at build time. The Pocketop logo is our own mark, not part of Phosphor.
- **shadcn/ui design language** (MIT): the colour tokens, radius scale and component patterns are re-implemented in plain CSS. No shadcn code or React is shipped.
- **Wallpapers** are not shipped in the repository. The app shows any pictures the user places in `<drive>/Wallpapers`. If you add some, check each picture's licence.
