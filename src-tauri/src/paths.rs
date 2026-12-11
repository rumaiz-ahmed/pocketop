// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Drive layout discovery. Drive letters change between machines, so every path is
//! derived from the running executable's own location, never from a hard-coded letter.

use serde::Serialize;
use std::path::{Component, Path, PathBuf};

#[derive(Clone, Debug, Serialize)]
pub struct DriveLayout {
    pub root: PathBuf,
    pub shell: PathBuf,
    pub apps: PathBuf,
    pub data: PathBuf,
    pub licenses: PathBuf,
}

impl DriveLayout {
    pub fn from_root(root: PathBuf) -> Self {
        Self {
            shell: root.join("Shell"),
            apps: root.join("Apps"),
            data: root.join("Data"),
            licenses: root.join("Licenses"),
            root,
        }
    }

    /// Root resolution order: `POCKETOP_ROOT` (development), then the parent of a `Shell`
    /// folder holding the executable, then the executable's own folder.
    pub fn discover() -> Self {
        if let Some(r) = std::env::var_os("POCKETOP_ROOT") {
            return Self::from_root(PathBuf::from(r));
        }
        let exe = std::env::current_exe().unwrap_or_default();
        let dir = exe.parent().map(Path::to_path_buf).unwrap_or_default();
        let is_shell = dir
            .file_name()
            .map(|n| n.eq_ignore_ascii_case("Shell"))
            .unwrap_or(false);
        match (is_shell, dir.parent()) {
            (true, Some(parent)) => Self::from_root(parent.to_path_buf()),
            _ => Self::from_root(dir),
        }
    }

    /// Resolve `rel` inside `base`, refusing absolute paths, `..`, and symlink escapes.
    pub fn resolve_inside(base: &Path, rel: &str) -> Result<PathBuf, String> {
        let rel_path = Path::new(rel);
        let clean = rel_path
            .components()
            .all(|c| matches!(c, Component::Normal(_) | Component::CurDir));
        if rel_path.is_absolute() || !clean {
            return Err("That app path is not allowed.".into());
        }
        let base_c = base
            .canonicalize()
            .map_err(|e| format!("Apps folder not found: {e}"))?;
        let full = base_c
            .join(rel_path)
            .canonicalize()
            .map_err(|_| "That app's program file was not found on the drive.".to_string())?;
        if full.starts_with(&base_c) {
            Ok(full)
        } else {
            Err("That app path is not allowed.".into())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn scratch(name: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!("pocketop-test-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&p);
        fs::create_dir_all(&p).unwrap();
        p
    }

    #[test]
    fn layout_is_relative_to_root() {
        let l = DriveLayout::from_root(PathBuf::from("X:/drive"));
        assert_eq!(l.apps, PathBuf::from("X:/drive/Apps"));
        assert_eq!(l.data, PathBuf::from("X:/drive/Data"));
    }

    #[test]
    fn rejects_traversal_and_absolute() {
        let base = scratch("trav");
        assert!(DriveLayout::resolve_inside(&base, "../evil.exe").is_err());
        assert!(DriveLayout::resolve_inside(&base, "a/../../evil.exe").is_err());
        let abs = if cfg!(windows) {
            "C:/Windows/notepad.exe"
        } else {
            "/bin/sh"
        };
        assert!(DriveLayout::resolve_inside(&base, abs).is_err());
    }

    #[test]
    fn accepts_file_inside() {
        let base = scratch("ok");
        fs::create_dir_all(base.join("tool")).unwrap();
        fs::write(base.join("tool/run.exe"), b"").unwrap();
        assert!(DriveLayout::resolve_inside(&base, "tool/run.exe").is_ok());
    }
}
