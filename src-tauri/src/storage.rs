// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Free-space reporting, a "what is using space" breakdown, and the optional first-run
//! drive check (counterfeit flash drives are common: write data, read it back, compare).

use crate::fsutil::dir_size;
use serde::Serialize;
use std::fs;
use std::path::Path;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageInfo {
    pub total: u64,
    pub free: u64,
}

#[derive(Serialize)]
pub struct UsageItem {
    pub name: String,
    pub bytes: u64,
}

pub fn info(root: &Path) -> Result<StorageInfo, String> {
    let total = fs4::total_space(root).map_err(|e| e.to_string())?;
    let free = fs4::available_space(root).map_err(|e| e.to_string())?;
    Ok(StorageInfo { total, free })
}

pub fn usage(root: &Path) -> Vec<UsageItem> {
    let mut v: Vec<UsageItem> = fs::read_dir(root)
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| {
            let bytes = match e.metadata() {
                Ok(m) if m.is_dir() => dir_size(&e.path()),
                Ok(m) => m.len(),
                Err(_) => 0,
            };
            UsageItem {
                name: e.file_name().to_string_lossy().into_owned(),
                bytes,
            }
        })
        .collect();
    v.sort_by_key(|i| std::cmp::Reverse(i.bytes));
    v
}

/// Write `mib` MiB of pseudo-random data, flush, read it back, compare. Returns true if identical.
pub fn drive_check(dir: &Path, mib: usize) -> Result<bool, String> {
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let file = dir.join("drivecheck.tmp");
    let mut data = vec![0u8; mib * 1024 * 1024];
    getrandom::fill(&mut data).map_err(|e| e.to_string())?;
    let result = (|| -> std::io::Result<bool> {
        let mut f = fs::File::create(&file)?;
        std::io::Write::write_all(&mut f, &data)?;
        f.sync_all()?;
        drop(f);
        Ok(fs::read(&file)? == data)
    })();
    let _ = fs::remove_file(&file);
    result.map_err(|e| format!("The drive could not be written to: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn drive_check_passes_on_a_healthy_disk_and_cleans_up() {
        let d = std::env::temp_dir().join(format!("pk-dc-{}", std::process::id()));
        assert_eq!(drive_check(&d, 1), Ok(true));
        assert!(!d.join("drivecheck.tmp").exists());
    }

    #[test]
    fn info_reports_sane_numbers() {
        let i = info(&std::env::temp_dir()).unwrap();
        assert!(i.total > 0 && i.free <= i.total);
    }

    #[test]
    fn usage_is_sorted_largest_first() {
        let d = std::env::temp_dir().join(format!("pk-us-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(d.join("big")).unwrap();
        fs::write(d.join("big/x"), vec![0u8; 100]).unwrap();
        fs::write(d.join("small"), [0u8; 1]).unwrap();
        let u = usage(&d);
        assert_eq!(u[0].name, "big");
    }
}
