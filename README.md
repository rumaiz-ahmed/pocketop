# Pocketop

**A portable desktop on a USB stick.**

> **Status: early. Nothing to download yet.** The shell is being built. See [ROADMAP.md](ROADMAP.md).

Plug a USB drive into a Windows PC, double-click one file, and a full-screen workspace opens with a taskbar, a start menu and a few portable apps. It runs as a normal program on the host PC. Your files and settings stay on the drive.

It is **not** an operating system, not a bootable USB and not a virtual machine. It is a shell that launches existing portable apps.

![The Pocketop desktop with the start menu and Settings open](site/screenshot.png)

**Website:** https://rumaiz-ahmed.github.io/pocketop/ · **Downloads:** [Releases](https://github.com/rumaiz-ahmed/pocketop/releases) · [Privacy policy](https://rumaiz-ahmed.github.io/pocketop/privacy.html)

## What works today (v0.1 MVP, Windows)

- First run: plain-language terms, then **mandatory encryption setup** (standard edition) with a one-time recovery key. See [docs/ENCRYPTION.md](docs/ENCRYPTION.md).
- Unlock screen, **lock workspace**, and **eject safely** (saves, locks, quits).
- Desktop with taskbar, start menu, clock and movable, minimizable windows.
- Built-in **Files** (browse, new folder, delete, add a file from this computer) and a **viewer** (PDF, images, text).
- **Settings**: drive space and what is using it, drive health check, one-click backup of the encrypted data, shortcuts to Windows Wi-Fi / volume / display, notice thresholds, update-check switch, change password, terms.
- Storage notices at 70% (once) and 90% (repeats), thresholds configurable.
- Optional quiet update notice from GitHub Releases (off switch in Settings).
- Our own apps: **Files** (list and icon views, viewer for PDF, images and text), **Settings** and a tabbed **Browser** (our Rust shell around the system WebView2 engine; http and https only; web pages get no access to Pocketop). Open apps show as icons on the taskbar.
- Can also launch extra portable apps found in `Apps/<name>/pocketop-app.json` and track them in the taskbar.
- Developer edition (no encryption).
- Atomic writes, rolling backup of the encrypted data, WebView2 data kept on the drive.

**No third-party apps are bundled.** The optional pinned-app mechanism (`packaging/apps.lock.json`, `scripts/fetch-apps.ps1`) is empty by default. See [docs/THIRD_PARTY.md](docs/THIRD_PARTY.md). Not built: app catalog / "Get apps", installer-download notice, website, signing.

## Try it on a real USB drive

```powershell
powershell -ExecutionPolicy Bypass -File scripts\package-local.ps1 -Out E:\
```

Then double-click `E:\Start-Pocketop.bat`. Add `-Developer` for the developer edition. (The flag only applies to that one script run.)

## Drive layout

```
<drive>/
  Start-Pocketop.bat   double-click this (planned; launches Shell\Pocketop.exe by relative path)
  Shell/               the Pocketop program (and an optional Fixed Version WebView2 in Shell/webview2)
  Apps/<name>/         one folder per portable app, each with pocketop-app.json
  Data/                your files, browser profile, settings
  Licenses/            licenses and notices for everything bundled
```

`pocketop-app.json` example:

```json
{ "name": "My Tool", "exe": "tool.exe", "args": [] }
```

## Build and run (development)

Requirements: Windows 10/11, Node 20+, Rust (stable), and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/).

```powershell
npm install
$env:POCKETOP_ROOT = "$PWD\dev-drive"   # use the dev-drive folder as a fake USB drive
npm run tauri dev
```

Portable build (no installer): `npm run tauri build -- --no-bundle` produces `src-tauri/target/release/pocketop.exe`.

## Tests and checks

| What | Command |
|---|---|
| Lint, types | `npm run lint`, `npm run typecheck` |
| TypeScript unit tests | `npm test` |
| Rust unit tests (vault, paths, settings, storage) | `cd src-tauri; cargo test` |
| End-to-end, UI flows with a mocked backend (Playwright on Edge, incl. accessibility) | `npm run test:e2e` |
| End-to-end, **real app** (real vault and files, through WebView2's debug port) | build the exe, then `npm run test:real` |
| Performance: UI budgets on the production build | `npm run test:perf` |
| Performance: bundle size budget | `npm run build; npm run perf:budget` |
| Performance: vault speed (release mode) | `cd src-tauri; cargo test --release -- --ignored --nocapture` |
| Performance: real app start-up | `powershell -ExecutionPolicy Bypass -File scripts\measure-startup.ps1` |
| MPL headers | `npm run check:headers` |
| Rust format, lint, licenses | `cargo fmt --check; cargo clippy --all-targets -- -D warnings; cargo deny check` |

CI runs all of these on `windows-latest`.

## Known limits

- Windows only for now. Locked-down school or work PCs may refuse to run programs from USB.
- Unsigned builds trigger Windows SmartScreen warnings, and Smart App Control on some Windows 11 PCs may block them outright until the project is code-signed.
- A portable app can still leave small traces on the host (recent-file lists, prefetch, registry entries). Pocketop aims for a minimal footprint and does not claim to leave zero trace. See [docs/EDGE_CASES.md](docs/EDGE_CASES.md).
- Heavy apps (video editors, games, anything needing drivers or a GPU) are not supported.

## Support this project

If Pocketop is useful to you, you can [sponsor it on GitHub Sponsors](https://github.com/sponsors/rumaiz-ahmed).

## License

[MPL 2.0](LICENSE). Third-party dependencies keep their own licenses (see [docs/THIRD_PARTY.md](docs/THIRD_PARTY.md)).
