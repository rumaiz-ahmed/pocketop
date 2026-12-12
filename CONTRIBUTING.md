# Contributing to Pocketop

Thanks for helping. Pocketop is a small, solo-led project, so please keep changes focused.

## Licensing of contributions

By submitting a contribution you agree it is provided under the [Mozilla Public License 2.0](LICENSE). Every source file you add needs the MPL header (`npm run check:headers` checks this).

## Set up

1. Install Node 20+, Rust (stable) and the [Tauri prerequisites for Windows](https://v2.tauri.app/start/prerequisites/).
2. `npm install`
3. `$env:POCKETOP_ROOT = "$PWD\dev-drive"` then `npm run tauri dev`

## Flow

Fork, branch from `main`, open a pull request. CI must pass and one review is required.

## Checks to run locally

See the "Tests and checks" table in the [README](README.md#tests-and-checks). Before opening a PR run at least: `npm run lint; npm run typecheck; npm test; npm run test:e2e; npm run check:headers` and, in `src-tauri`, `cargo fmt --check; cargo clippy --all-targets -- -D warnings; cargo test`.

## Code style

`cargo fmt` for Rust, ESLint and strict TypeScript for the frontend. No UI framework unless there is a strong reason. No custom cryptography, ever: use maintained libraries.

## Edge cases

Unusual hardware, drives or host settings are welcome. Describe it, add a test or a manual check, and update [docs/EDGE_CASES.md](docs/EDGE_CASES.md). Label issues `edge-case`.

## Submitting a portable app (catalog, planned)

The catalog does not exist yet. When it does, each entry must be portable (no install), pinned to a version, SHA-256 verified, license-checked, and tested to write only inside the drive.

## Website notes (planned)

The site will be deployed with GitHub Pages. Check the current Pages limits (site size, bandwidth, build frequency) in GitHub's docs when this lands. Never host app binaries on Pages.
