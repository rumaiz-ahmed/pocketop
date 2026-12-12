// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Finding and launching bundled portable apps. Each app is a separate program that the
//! shell starts; it is not part of the shell's code.

use crate::config::APP_MANIFEST;
use crate::paths::DriveLayout;
use crate::state::AppState;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;
use std::process::Command;
use tauri::{AppHandle, Emitter, State};

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct AppEntry {
    /// Filled in from the folder name; not read from the manifest.
    #[serde(default)]
    pub id: String,
    pub name: String,
    /// Executable path relative to the app's own folder.
    pub exe: String,
    #[serde(default)]
    pub args: Vec<String>,
}

#[derive(Clone, Serialize)]
struct AppExit {
    pid: u32,
    code: Option<i32>,
}

pub fn scan_apps(apps_dir: &Path) -> Vec<AppEntry> {
    let Ok(rd) = fs::read_dir(apps_dir) else {
        return vec![];
    };
    let mut out: Vec<AppEntry> = rd
        .flatten()
        .filter_map(|d| {
            let text = fs::read_to_string(d.path().join(APP_MANIFEST)).ok()?;
            let mut e: AppEntry = serde_json::from_str(&text).ok()?;
            e.id = d.file_name().to_string_lossy().into_owned();
            Some(e)
        })
        .collect();
    out.sort_by_key(|a| a.name.to_lowercase());
    out
}

#[tauri::command]
pub fn list_apps(st: State<'_, AppState>) -> Vec<AppEntry> {
    scan_apps(&st.layout.apps)
}

/// Launch an app by its folder id. Returns the process id, and emits `app-exited` later.
#[tauri::command]
pub fn launch_app(app: AppHandle, st: State<'_, AppState>, id: String) -> Result<u32, String> {
    let layout = &st.layout;
    let entry = scan_apps(&layout.apps)
        .into_iter()
        .find(|e| e.id == id)
        .ok_or("That app is not on the drive.")?;
    let app_dir = DriveLayout::resolve_inside(&layout.apps, &entry.id)?;
    let exe = DriveLayout::resolve_inside(&app_dir, &entry.exe)?;

    let uses = |t: &str| entry.args.iter().any(|a| a.contains(t));
    let ws = if uses("{workspace}") {
        Some(st.workspace()?)
    } else {
        None
    };
    let cache = if uses("{cache}") {
        Some(st.cache_dir()?)
    } else {
        None
    };
    let args = expand_args(&entry.args, ws.as_deref(), cache.as_deref());

    let mut child = Command::new(&exe)
        .args(&args)
        .current_dir(&app_dir)
        .spawn()
        .map_err(|e| match e.kind() {
            std::io::ErrorKind::PermissionDenied => {
                "This computer blocked the app from starting. Some school and work computers do not allow programs to run from a USB drive. Pocketop cannot bypass that.".to_string()
            }
            _ => format!("Could not start {}: {e}", entry.name),
        })?;

    let pid = child.id();
    std::thread::spawn(move || {
        let code = child.wait().ok().and_then(|s| s.code());
        let _ = app.emit("app-exited", AppExit { pid, code });
    });
    Ok(pid)
}

/// Replace `{workspace}` and `{cache}` in an app's arguments, so a browser can keep its profile in
/// the (encrypted) workspace and its cache in a throwaway folder.
pub fn expand_args(args: &[String], workspace: Option<&Path>, cache: Option<&Path>) -> Vec<String> {
    let sub = |a: &String| {
        let mut s = a.clone();
        if let Some(w) = workspace {
            s = s.replace("{workspace}", &w.to_string_lossy());
        }
        if let Some(c) = cache {
            s = s.replace("{cache}", &c.to_string_lossy());
        }
        s
    };
    args.iter().map(sub).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn expands_tokens() {
        let a = vec![
            "--user-data-dir={workspace}/p".to_string(),
            "--disk-cache-dir={cache}".to_string(),
        ];
        let out = expand_args(&a, Some(Path::new("W")), Some(Path::new("C")));
        assert_eq!(out, vec!["--user-data-dir=W/p", "--disk-cache-dir=C"]);
    }

    #[test]
    fn scan_reads_manifests_and_ignores_junk() {
        let base = std::env::temp_dir().join(format!("pocketop-scan-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(base.join("good")).unwrap();
        fs::create_dir_all(base.join("bad")).unwrap();
        fs::write(
            base.join("good").join(APP_MANIFEST),
            r#"{"name":"Good","exe":"g.exe"}"#,
        )
        .unwrap();
        fs::write(base.join("bad").join(APP_MANIFEST), "not json").unwrap();
        let apps = scan_apps(&base);
        assert_eq!(apps.len(), 1);
        assert_eq!(apps[0].id, "good");
    }
}
