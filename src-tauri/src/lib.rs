// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

mod browser;
mod commands;
mod config;
mod fsutil;
mod launcher;
mod paths;
mod settings;
mod state;
mod storage;
mod vault;
mod workspace;

use paths::DriveLayout;
use state::AppState;
use tauri::{Manager, RunEvent};

/// Point WebView2 at the drive *before* any window exists, so nothing lands in the host's
/// AppData. `WEBVIEW2_USER_DATA_FOLDER` and `WEBVIEW2_BROWSER_EXECUTABLE_FOLDER` are
/// documented WebView2 environment variables; the second selects a Fixed Version runtime
/// shipped on the drive instead of the host's.
fn relocate_webview2(layout: &DriveLayout) {
    let user_data = layout.data.join(".webview2");
    let _ = std::fs::create_dir_all(&user_data);
    std::env::set_var("WEBVIEW2_USER_DATA_FOLDER", &user_data);
    let fixed = layout.shell.join("webview2");
    if fixed.is_dir() {
        std::env::set_var("WEBVIEW2_BROWSER_EXECUTABLE_FOLDER", &fixed);
    }
}

/// Test-only (feature `e2e-debug`): the WebView2 argument that opens a debug port. Every webview
/// in the app must use identical browser arguments or WebView2 refuses to share its profile.
#[cfg(feature = "e2e-debug")]
pub fn e2e_browser_args() -> Option<String> {
    std::env::var("POCKETOP_DEBUG_PORT").ok().map(|port| {
        format!("--remote-debugging-port={port} --disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection")
    })
}

pub fn run() {
    let layout = DriveLayout::discover();
    relocate_webview2(&layout);

    tauri::Builder::default()
        .manage(AppState::new(layout))
        .manage(browser::BrowserState::default())
        .invoke_handler(tauri::generate_handler![
            commands::get_status,
            commands::accept_terms,
            commands::get_settings,
            commands::set_settings,
            commands::vault_create,
            commands::vault_unlock,
            commands::vault_unlock_recovery,
            commands::vault_change_password,
            commands::vault_sync,
            commands::vault_lock,
            commands::eject,
            commands::list_dir,
            commands::read_file,
            commands::make_dir,
            commands::delete_entry,
            commands::import_file,
            commands::storage_info,
            commands::space_usage,
            commands::drive_check,
            commands::backup_to,
            commands::open_system_settings,
            commands::list_wallpapers,
            commands::read_wallpaper,
            browser::browser_bounds,
            browser::browser_new_tab,
            browser::browser_switch,
            browser::browser_close_tab,
            browser::browser_go,
            browser::browser_nav,
            browser::browser_close_all,
            launcher::list_apps,
            launcher::launch_app
        ])
        .setup(|app| {
            // The window is created here (config has `create: false`) so the end-to-end
            // build can pass the WebView2 debug-port argument explicitly. The environment
            // variable route is ignored by some WebView2 runtimes.
            let cfg = app.config().app.windows[0].clone();
            #[allow(unused_mut)]
            let mut builder = tauri::WebviewWindowBuilder::from_config(app.handle(), &cfg)?;
            #[cfg(feature = "e2e-debug")]
            if let Some(args) = e2e_browser_args() {
                builder = builder.additional_browser_args(&args);
            }
            builder.build()?;
            Ok(())
        })
        .build(tauri::generate_context!())
        .unwrap_or_else(|e| panic!("error while building {}: {e}", config::PRODUCT_NAME))
        .run(|app, event| {
            // Save and wipe decrypted data when the window is closed. If the save fails the
            // temp folder is kept rather than losing work.
            if let RunEvent::Exit = event {
                browser::close_all(app);
                let _ = app.state::<AppState>().lock();
            }
        });
}
