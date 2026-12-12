// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! File operations inside the user's workspace folder. Every path from the UI is relative
//! and is checked so it can never point outside the workspace.

use serde::Serialize;
use std::fs;
use std::path::{Component, Path, PathBuf};

#[derive(Serialize, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub name: String,
    pub is_dir: bool,
    pub size: u64,
}

/// Join `rel` onto `base` without touching the disk. Rejects `..`, drive prefixes, and absolute paths.
pub fn join_safe(base: &Path, rel: &str) -> Result<PathBuf, String> {
    let rel = rel.replace('\\', "/");
    let p = Path::new(&rel);
    if p.is_absolute()
        || p.components()
            .any(|c| !matches!(c, Component::Normal(_) | Component::CurDir))
    {
        return Err("That path is not allowed.".into());
    }
    Ok(base.join(p))
}

pub fn list(base: &Path, rel: &str) -> Result<Vec<Entry>, String> {
    let dir = join_safe(base, rel)?;
    let mut out: Vec<Entry> = fs::read_dir(&dir)
        .map_err(|e| format!("Could not open folder: {e}"))?
        .flatten()
        .filter_map(|e| {
            let m = e.metadata().ok()?;
            Some(Entry {
                name: e.file_name().to_string_lossy().into_owned(),
                is_dir: m.is_dir(),
                size: m.len(),
            })
        })
        .collect();
    out.sort_by_key(|e| (!e.is_dir, e.name.to_lowercase()));
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn join_safe_blocks_escapes() {
        let b = Path::new("W:/ws");
        assert!(join_safe(b, "a/b.txt").is_ok());
        assert!(join_safe(b, "").is_ok());
        for bad in ["../x", "a/../../x", "/etc/passwd", "C:/Windows", "..\\x"] {
            assert!(join_safe(b, bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn list_sorts_folders_first() {
        let d = std::env::temp_dir().join(format!("pk-ws-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(d.join("zdir")).unwrap();
        fs::write(d.join("a.txt"), "hi").unwrap();
        let l = list(&d, "").unwrap();
        assert_eq!(l[0].name, "zdir");
        assert_eq!(
            l[1],
            Entry {
                name: "a.txt".into(),
                is_dir: false,
                size: 2
            }
        );
    }
}
