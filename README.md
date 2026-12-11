# Pocketop

**A portable desktop on a USB stick.**

> **Status: early. Nothing to download yet.** The shell is being built. See [ROADMAP.md](ROADMAP.md).

Plug a USB drive into a Windows PC, double-click one file, and a full-screen workspace opens with a taskbar, a start menu and a few portable apps. It runs as a normal program on the host PC. Your files and settings stay on the drive.

It is **not** an operating system, not a bootable USB and not a virtual machine. It is a shell that launches existing portable apps.

<!-- TODO: screenshot -->

## What works today

- Tauri v2 shell window with a taskbar, start menu and clock.
- Finds apps in `Apps/<name>/pocketop-app.json` and launches them, relative to the drive (no drive letters).
- Tracks launched apps in the taskbar until they close.
- WebView2 data is redirected to `Data/.webview2` on the drive (see [docs/RESEARCH.md](docs/RESEARCH.md)).

Not built yet: encryption, bundled browser/file manager/viewer, settings, update notice, app catalog, website. See the roadmap.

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

Checks: `npm run lint`, `npm run typecheck`, `npm test`, `npm run check:headers`, and in `src-tauri/`: `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test`.

## Known limits

- Windows only for now. Locked-down school or work PCs may refuse to run programs from USB.
- Unsigned builds trigger Windows SmartScreen warnings, and Smart App Control on some Windows 11 PCs may block them outright until the project is code-signed.
- A portable app can still leave small traces on the host (recent-file lists, prefetch, registry entries). Pocketop aims for a minimal footprint and does not claim to leave zero trace. See [docs/EDGE_CASES.md](docs/EDGE_CASES.md).
- Heavy apps (video editors, games, anything needing drivers or a GPU) are not supported.

## Support this project

If Pocketop is useful to you, you can sponsor it through GitHub Sponsors once it is enabled. Announcements: <!-- TODO: announcement link --> (placeholder).

## License

[MPL 2.0](LICENSE). Bundled third-party apps keep their own licenses (see `Licenses/`).
