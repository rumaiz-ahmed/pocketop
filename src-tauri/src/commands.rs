// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Commands the UI can call. Each one returns plain-language errors.

use crate::fsutil::copy_dir;
use crate::paths::DriveLayout;
use crate::settings::{Settings, TERMS_VERSION};
use crate::state::{AppState, Edition};
use crate::storage::{self, StorageInfo, UsageItem};
use crate::vault::KdfParams;
use crate::workspace::{self, Entry};
use serde::Serialize;
use std::path::Path;
use tauri::{AppHandle, State};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    edition: &'static str,
    version: &'static str,
    terms_version: u32,
    vault_exists: bool,
    unlocked: bool,
    layout: DriveLayout,
    settings: Settings,
}

fn status(st: &AppState) -> Status {
    let unlocked = match st.edition {
        Edition::Developer => true,
        Edition::Standard => st.session.lock().unwrap().workdir.is_some(),
    };
    Status {
        edition: if st.edition == Edition::Developer {
            "developer"
        } else {
            "standard"
        },
        version: env!("CARGO_PKG_VERSION"),
        terms_version: TERMS_VERSION,
        vault_exists: st.vault().exists(),
        unlocked,
        layout: st.layout.clone(),
        settings: st.settings.lock().unwrap().clone(),
    }
}

#[tauri::command]
pub fn get_status(st: State<'_, AppState>) -> Status {
    status(&st)
}

#[tauri::command]
pub fn accept_terms(st: State<'_, AppState>) -> Result<(), String> {
    let mut s = st.settings.lock().unwrap();
    s.terms_accepted_version = TERMS_VERSION;
    s.save(&st.settings_path()).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_settings(st: State<'_, AppState>) -> Settings {
    st.settings.lock().unwrap().clone()
}

#[tauri::command]
pub fn set_settings(st: State<'_, AppState>, settings: Settings) -> Result<Settings, String> {
    let mut clean = settings.sanitized();
    let mut cur = st.settings.lock().unwrap();
    // The terms record can only be changed by accepting them.
    clean.terms_accepted_version = cur.terms_accepted_version;
    clean.save(&st.settings_path()).map_err(|e| e.to_string())?;
    *cur = clean.clone();
    Ok(clean)
}

/// Create the encrypted workspace. Returns the recovery key, which is shown once.
#[tauri::command]
pub fn vault_create(st: State<'_, AppState>, password: String) -> Result<String, String> {
    if st.edition == Edition::Developer {
        return Err("Encryption is not used in the developer edition.".into());
    }
    if password.chars().count() < 8 {
        return Err("Please use a password of at least 8 characters.".into());
    }
    let (key, recovery) = st
        .vault()
        .create(&password, KdfParams::STANDARD)
        .map_err(|e| e.to_string())?;
    st.open_session(key)?;
    Ok(recovery)
}

#[tauri::command]
pub fn vault_unlock(st: State<'_, AppState>, password: String) -> Result<(), String> {
    let key = st
        .vault()
        .unlock_with_password(&password)
        .map_err(|e| e.to_string())?;
    st.open_session(key)
}

#[tauri::command]
pub fn vault_unlock_recovery(st: State<'_, AppState>, recovery_key: String) -> Result<(), String> {
    let key = st
        .vault()
        .unlock_with_recovery(&recovery_key)
        .map_err(|e| e.to_string())?;
    st.open_session(key)
}

#[tauri::command]
pub fn vault_change_password(st: State<'_, AppState>, new_password: String) -> Result<(), String> {
    if new_password.chars().count() < 8 {
        return Err("Please use a password of at least 8 characters.".into());
    }
    let s = st.session.lock().unwrap();
    let key = s.key.as_ref().ok_or("The workspace is locked.")?;
    st.vault()
        .change_password(key, &new_password)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn vault_sync(st: State<'_, AppState>) -> Result<(), String> {
    st.sync()
}

#[tauri::command]
pub fn vault_lock(st: State<'_, AppState>) -> Result<(), String> {
    st.lock()
}

/// Save, lock, and quit so the drive can be removed.
#[tauri::command]
pub fn eject(app: AppHandle, st: State<'_, AppState>) -> Result<(), String> {
    st.lock()?;
    app.exit(0);
    Ok(())
}

#[tauri::command]
pub fn list_dir(st: State<'_, AppState>, rel: String) -> Result<Vec<Entry>, String> {
    workspace::list(&st.workspace()?, &rel)
}

#[tauri::command]
pub fn read_file(st: State<'_, AppState>, rel: String) -> Result<tauri::ipc::Response, String> {
    let p = workspace::join_safe(&st.workspace()?, &rel)?;
    std::fs::read(p)
        .map(tauri::ipc::Response::new)
        .map_err(|e| format!("Could not read the file: {e}"))
}

#[tauri::command]
pub fn make_dir(st: State<'_, AppState>, rel: String) -> Result<(), String> {
    let p = workspace::join_safe(&st.workspace()?, &rel)?;
    std::fs::create_dir_all(p).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_entry(st: State<'_, AppState>, rel: String) -> Result<(), String> {
    if rel.trim_matches('/').is_empty() {
        return Err("That path is not allowed.".into());
    }
    let p = workspace::join_safe(&st.workspace()?, &rel)?;
    if p.is_dir() {
        std::fs::remove_dir_all(p)
    } else {
        std::fs::remove_file(p)
    }
    .map_err(|e| e.to_string())
}

/// Copy a file from anywhere on this computer into a workspace folder.
#[tauri::command]
pub fn import_file(st: State<'_, AppState>, source: String, rel_dir: String) -> Result<(), String> {
    let src = Path::new(&source);
    let name = src.file_name().ok_or("That is not a file.")?;
    let dest_dir = workspace::join_safe(&st.workspace()?, &rel_dir)?;
    std::fs::create_dir_all(&dest_dir).map_err(|e| e.to_string())?;
    std::fs::copy(src, dest_dir.join(name))
        .map(|_| ())
        .map_err(|e| format!("Could not copy the file: {e}"))
}

#[tauri::command]
pub fn storage_info(st: State<'_, AppState>) -> Result<StorageInfo, String> {
    storage::info(&st.layout.root)
}

#[tauri::command]
pub fn space_usage(st: State<'_, AppState>) -> Vec<UsageItem> {
    storage::usage(&st.layout.root)
}

/// Optional first-run check for fake-capacity or failing drives.
#[tauri::command]
pub fn drive_check(st: State<'_, AppState>) -> Result<bool, String> {
    storage::drive_check(&st.layout.data.join(".drivecheck"), 16)
}

/// Copy the (encrypted) data folder to another place, for example another drive or a cloud folder.
#[tauri::command]
pub fn backup_to(st: State<'_, AppState>, dest: String) -> Result<(), String> {
    st.sync()?;
    let dest = Path::new(&dest);
    if !dest.is_absolute() {
        return Err("Please enter a full folder path, such as D:\\Backups.".into());
    }
    let target = dest.join(format!("pocketop-backup-{}", unix_seconds()));
    copy_dir(&st.layout.data.join("vault"), &target).map_err(|e| format!("Backup failed: {e}"))
}

fn unix_seconds() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// Open a Windows Settings page (Wi-Fi, sound, display). Only these pages are allowed.
#[tauri::command]
pub fn open_system_settings(page: String) -> Result<(), String> {
    let uri = match page.as_str() {
        "wifi" => "ms-settings:network-wifi",
        "sound" => "ms-settings:sound",
        "display" => "ms-settings:display",
        _ => return Err("Unknown settings page.".into()),
    };
    #[cfg(windows)]
    {
        std::process::Command::new("cmd")
            .args(["/C", "start", "", uri])
            .spawn()
            .map_err(|e| e.to_string())?;
        Ok(())
    }
    #[cfg(not(windows))]
    {
        let _ = uri;
        Err("System settings shortcuts are only available on Windows.".into())
    }
}

const WALLPAPER_EXTS: [&str; 4] = ["jpg", "jpeg", "png", "webp"];
const WALLPAPER_MAX_BYTES: u64 = 20 * 1024 * 1024;

fn is_wallpaper(name: &str) -> bool {
    Path::new(name)
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| WALLPAPER_EXTS.contains(&e.to_ascii_lowercase().as_str()))
}

/// Picture files in `<drive>/Wallpapers`, sorted by name. Missing folder means none.
#[tauri::command]
pub fn list_wallpapers(st: State<'_, AppState>) -> Vec<String> {
    let mut names: Vec<String> = std::fs::read_dir(st.layout.root.join("Wallpapers"))
        .map(|rd| {
            rd.flatten()
                .filter(|e| e.file_type().is_ok_and(|t| t.is_file()))
                .filter_map(|e| e.file_name().into_string().ok())
                .filter(|n| is_wallpaper(n))
                .collect()
        })
        .unwrap_or_default();
    names.sort();
    names
}

#[tauri::command]
pub fn read_wallpaper(
    st: State<'_, AppState>,
    name: String,
) -> Result<tauri::ipc::Response, String> {
    if !is_wallpaper(&name) {
        return Err("Not a picture file.".into());
    }
    let p = DriveLayout::resolve_inside(&st.layout.root.join("Wallpapers"), &name)?;
    let meta = std::fs::metadata(&p).map_err(|e| format!("Could not read the wallpaper: {e}"))?;
    if meta.len() > WALLPAPER_MAX_BYTES {
        return Err("That picture is too large to use as a wallpaper (20 MB limit).".into());
    }
    std::fs::read(p)
        .map(tauri::ipc::Response::new)
        .map_err(|e| format!("Could not read the wallpaper: {e}"))
}

#[cfg(test)]
mod wallpaper_tests {
    use super::is_wallpaper;

    #[test]
    fn only_pictures_count() {
        assert!(is_wallpaper("a.JPG") && is_wallpaper("b.webp"));
        assert!(!is_wallpaper("c.exe") && !is_wallpaper("noext"));
    }
}
