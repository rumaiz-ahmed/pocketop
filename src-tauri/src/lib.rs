// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

mod config;
mod launcher;
mod paths;

use paths::DriveLayout;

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

pub fn run() {
    let layout = DriveLayout::discover();
    relocate_webview2(&layout);

    tauri::Builder::default()
        .manage(layout)
        .invoke_handler(tauri::generate_handler![
            launcher::get_layout,
            launcher::list_apps,
            launcher::launch_app
        ])
        .run(tauri::generate_context!())
        .unwrap_or_else(|e| panic!("error while running {}: {e}", config::PRODUCT_NAME));
}
