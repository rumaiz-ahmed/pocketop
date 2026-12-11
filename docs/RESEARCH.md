# Research notes and open risks

Written at scaffold time. Items marked **verify** need a real test on real hardware.

## Tauri from removable media

- `tauri build --no-bundle` yields a plain `pocketop.exe`, no installer. **verify** it starts from a USB drive on a clean PC.
- Tauri v2 on Windows uses WebView2. By default its data goes to `%LOCALAPPDATA%\<identifier>\EBWebView` on the host. The shell sets `WEBVIEW2_USER_DATA_FOLDER` to `Data/.webview2` before creating any window. **verify** nothing appears in the host AppData.
- Tauri's `fixedRuntime` option is documented for its installers (adds ~180 MB). For a portable exe we instead use WebView2's own `WEBVIEW2_BROWSER_EXECUTABLE_FOLDER` pointing at `Shell/webview2`. **verify** this works with Tauri/wry.
- Slow flash drives: a Rust exe plus a ~180 MB runtime means a noticeable cold start. Fast start ("about a second") is unlikely on a cold cache from a cheap drive. Measure.

## Risks

1. SmartScreen / Smart App Control / antivirus on unsigned exes launched from USB (see ROADMAP: SignPath).
2. Group Policy or AppLocker blocking removable-media execution. We detect and explain; we do not bypass.
3. The fixed WebView2 runtime is large and must be patched for security by us.
4. Embedding third-party windows inside the shell is not feasible in v1. The taskbar tracks separate windows.
5. exFAT has no journaling. Encrypted data needs atomic writes and rolling backups.
6. Decrypted data must not touch the host disk (RAM only or wiped temp). The browser profile is the hard part: Chromium wants a real folder. Needs a design decision before encryption work.
7. The Tauri crate on crates.io currently also shows a 3.0 alpha. We use stable v2.

## Third-party license checklist (to confirm before bundling; I am not a lawyer)

| Candidate | Check |
|---|---|
| Helium (browser) | Portable mode? License and redistribution terms, trademark and branding use. |
| File manager | Many are GPL. A separate launched program is generally not part of the shell, but **confirm**. |
| Document/PDF viewer | Same. |
| Microsoft WebView2 Fixed Version runtime | Redistribution terms in Microsoft's license. **confirm** |
| Rust crates / npm packages | `cargo-deny` and an npm license check run in CI. |
