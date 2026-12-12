# Edge cases

Status: **handled**, **partial**, **planned**, or **out of scope**. To add one: describe it, add a test or manual check, update this table.

| Area | Case | Status | Notes |
|---|---|---|---|
| Startup | Host has no WebView2 | planned | Fixed Version runtime in `Shell/webview2`; the shell already honors it via `WEBVIEW2_BROWSER_EXECUTABLE_FOLDER`. Packaging not done. |
| Startup | SmartScreen warning | planned | Unsigned for now; document the click-through. |
| Startup | Smart App Control blocks unsigned app | planned | Needs signing (SignPath Foundation application). Do not tell users to disable it. |
| Startup | Antivirus false positive | planned | Sign, publish checksums, build only in CI. |
| Startup | Locked-down PC blocks running from USB | partial | Launching an app returns a plain-language message on permission errors. Shell-start failure message not done. |
| Host traces | WebView2 data written to host AppData | handled (needs verification on clean PC) | Redirected to `Data/.webview2`. |
| Host traces | Windows recent-files, prefetch, registry | out of scope | Cannot be avoided; documented as limit. |
| Paths | Drive letter changes | handled | All paths derive from the executable location. |
| Paths | App manifest escaping the Apps folder (`..`, absolute, symlink) | handled | `DriveLayout::resolve_inside` + unit tests. |
| Display | Small screens / high-DPI | planned | Layout is responsive to small widths; high-DPI needs a manual check. |
| Network | Captive portals, proxies | planned | Browser must use system proxy. |
| Drive | Surprise removal | partial | Atomic writes, rolling `blobs.bak`, autosave every 2 min, eject button. Needs a real surprise-removal test on hardware. |
| Drive | Fake-capacity drives | handled | Settings: "Check drive health" writes/reads back 16 MB. Not yet offered automatically on first run. |
| Drive | Low free space (70% / 90%) | handled | Configurable in Settings; unit and E2E tested. |
| Drive | exFAT has no journaling | planned | Reason for atomic writes. |
| Apps | Installer `.exe` downloaded | planned | Notice, not a block. |
| Apps | Heavy apps (video editors, games) | out of scope | Message shown; revisit with Linux mode. |

## Observed on the dev machine (v0.1 scaffold)

- WebView2 profile landed in `Data/.webview2` on the drive as intended.
- Tauri still creates an **empty** folder `%LOCALAPPDATA%\io.github.rumaiz-ahmed.pocketop` on the host. No files inside. To investigate whether it can be avoided.
| Encryption | Crash or unplug while unlocked leaves the decrypted temp folder on the host | partial | Documented in docs/ENCRYPTION.md. Not auto-deleted at next start because it may hold unsaved work. Needs a "recover leftover session" flow. |
| Encryption | Forgotten password | handled | Recovery key shown once at setup; terms and setup screen say plainly that data is otherwise lost. |
| Encryption | Damaged or tampered file in the vault | handled | Authenticated encryption; unlock reports "damaged"; unit tested. |

## Pocketop Browser

- The browser is a window inside the Pocketop desktop. Its pages are native WebView2 views laid over
  the window's page area, so they always draw above our own HTML. To avoid covering other things, the
  page is hidden while the browser window is not in front, is minimized, or the start menu is open.
- The rendering engine is the system's WebView2 (Edge's engine). Pocketop does not ship its own engine.
- Tabs run in WebView2 private mode, so cookies, history and cache are not kept after the tabs close
  (sign-ins are forgotten). This is not a "no trace" promise: Windows may still page memory to disk,
  and the network you are on can see which sites are visited.
- At most 12 tabs can be open at once.
- Web pages get no access to Pocketop commands. Only `http` and `https` addresses open.
- Only one browser window exists; tabs live inside it.
