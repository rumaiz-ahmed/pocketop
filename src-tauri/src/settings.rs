// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Non-secret settings, stored at `<drive>/pocketop-settings.json` (outside the encrypted
//! data, because the terms and the unlock screen are needed before anything is unlocked).

use crate::fsutil::write_atomic;
use serde::{Deserialize, Serialize};
use std::path::Path;

/// Bump when the terms text changes, so users accept the new version once.
pub const TERMS_VERSION: u32 = 1;

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(default, rename_all = "camelCase")]
pub struct Settings {
    pub terms_accepted_version: u32,
    pub update_check: bool,
    pub warn_percent: u8,
    pub urgent_percent: u8,
    /// Set once the 70% notice has been shown, so it is not repeated every launch.
    pub warn_shown: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            terms_accepted_version: 0,
            update_check: true,
            warn_percent: 70,
            urgent_percent: 90,
            warn_shown: false,
        }
    }
}

impl Settings {
    pub fn load(path: &Path) -> Self {
        std::fs::read(path)
            .ok()
            .and_then(|b| serde_json::from_slice(&b).ok())
            .unwrap_or_default()
    }

    pub fn save(&self, path: &Path) -> std::io::Result<()> {
        write_atomic(path, &serde_json::to_vec_pretty(self).unwrap())
    }

    /// Keep user-edited values sane.
    pub fn sanitized(mut self) -> Self {
        self.warn_percent = self.warn_percent.clamp(10, 98);
        self.urgent_percent = self.urgent_percent.clamp(self.warn_percent + 1, 99);
        self
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn missing_or_broken_file_gives_defaults() {
        let d = std::env::temp_dir().join(format!("pk-set-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        assert_eq!(Settings::load(&d.join("none.json")), Settings::default());
        std::fs::write(d.join("bad.json"), "{{").unwrap();
        assert_eq!(Settings::load(&d.join("bad.json")), Settings::default());
    }

    #[test]
    fn roundtrip_and_partial_files() {
        let d = std::env::temp_dir().join(format!("pk-set2-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        let s = Settings {
            update_check: false,
            ..Default::default()
        };
        s.save(&d.join("s.json")).unwrap();
        assert_eq!(Settings::load(&d.join("s.json")), s);
        std::fs::write(d.join("p.json"), r#"{"warnPercent": 50}"#).unwrap();
        assert_eq!(Settings::load(&d.join("p.json")).warn_percent, 50);
    }

    #[test]
    fn sanitize_clamps() {
        let s = Settings {
            warn_percent: 99,
            urgent_percent: 5,
            ..Default::default()
        }
        .sanitized();
        assert!(s.urgent_percent > s.warn_percent && s.urgent_percent <= 99);
    }
}
