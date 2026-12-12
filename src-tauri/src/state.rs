// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Shared app state: edition, drive layout, and the unlocked session.

use crate::paths::DriveLayout;
use crate::settings::Settings;
use crate::vault::{Key, Vault};
use std::path::PathBuf;
use std::sync::Mutex;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Edition {
    /// Encryption is mandatory.
    Standard,
    /// Bare bones: no encryption, the user takes responsibility.
    Developer,
}

impl Edition {
    /// `POCKETOP_EDITION=developer` or a file `Shell/edition.txt` containing `developer`.
    pub fn detect(layout: &DriveLayout) -> Self {
        let v = std::env::var("POCKETOP_EDITION")
            .ok()
            .or_else(|| std::fs::read_to_string(layout.shell.join("edition.txt")).ok())
            .unwrap_or_default();
        if v.trim().eq_ignore_ascii_case("developer") {
            Self::Developer
        } else {
            Self::Standard
        }
    }
}

#[derive(Default)]
pub struct Session {
    pub key: Option<Key>,
    /// Decrypted working folder (standard edition), in the host's temp folder.
    pub workdir: Option<PathBuf>,
    /// Throwaway browser cache folder; wiped on lock and exit.
    pub cache: Option<PathBuf>,
}

pub struct AppState {
    pub layout: DriveLayout,
    pub edition: Edition,
    pub settings: Mutex<Settings>,
    pub session: Mutex<Session>,
}

impl AppState {
    pub fn new(layout: DriveLayout) -> Self {
        let edition = Edition::detect(&layout);
        let settings = Settings::load(&layout.root.join("pocketop-settings.json"));
        Self {
            layout,
            edition,
            settings: Mutex::new(settings),
            session: Mutex::new(Session::default()),
        }
    }

    pub fn settings_path(&self) -> PathBuf {
        self.layout.root.join("pocketop-settings.json")
    }

    pub fn vault(&self) -> Vault {
        Vault::new(self.layout.data.join("vault"))
    }

    /// The folder the user's files live in right now, or an error if the workspace is locked.
    pub fn workspace(&self) -> Result<PathBuf, String> {
        match self.edition {
            Edition::Developer => {
                let p = self.layout.data.join("workspace");
                std::fs::create_dir_all(&p).map_err(|e| e.to_string())?;
                Ok(p)
            }
            Edition::Standard => self
                .session
                .lock()
                .unwrap()
                .workdir
                .clone()
                .ok_or_else(|| "The workspace is locked.".to_string()),
        }
    }

    /// Throwaway folder for caches. Lives in the host's temp folder (or RAM disk), never on the drive.
    pub fn cache_dir(&self) -> Result<PathBuf, String> {
        let mut s = self.session.lock().unwrap();
        if let Some(c) = &s.cache {
            return Ok(c.clone());
        }
        let p = std::env::temp_dir().join(format!("pocketop-cache-{}", std::process::id()));
        std::fs::create_dir_all(&p).map_err(|e| e.to_string())?;
        s.cache = Some(p.clone());
        Ok(p)
    }

    /// Save the encrypted copy (no-op in developer edition).
    pub fn sync(&self) -> Result<(), String> {
        if self.edition == Edition::Developer {
            return Ok(());
        }
        let s = self.session.lock().unwrap();
        let (Some(key), Some(dir)) = (&s.key, &s.workdir) else {
            return Err("The workspace is locked.".into());
        };
        self.vault()
            .save(key, dir, false)
            .map_err(|e| e.to_string())
    }

    /// Save, then wipe everything decrypted from the host. If saving fails nothing is wiped,
    /// so the user's latest work is never destroyed by a failed lock.
    pub fn lock(&self) -> Result<(), String> {
        if self.edition == Edition::Standard && self.session.lock().unwrap().workdir.is_some() {
            self.sync()?;
        }
        let mut s = self.session.lock().unwrap();
        if let Some(d) = s.workdir.take() {
            let _ = std::fs::remove_dir_all(d);
        }
        if let Some(c) = s.cache.take() {
            let _ = std::fs::remove_dir_all(c);
        }
        s.key = None;
        Ok(())
    }

    /// Install an unlocked key: decrypt into a fresh temp folder.
    pub fn open_session(&self, key: Key) -> Result<(), String> {
        let work = std::env::temp_dir().join(format!("pocketop-ws-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&work);
        self.vault().load(&key, &work).map_err(|e| {
            let _ = std::fs::remove_dir_all(&work);
            e.to_string()
        })?;
        let mut s = self.session.lock().unwrap();
        s.key = Some(key);
        s.workdir = Some(work);
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::vault::KdfParams;

    /// Full life cycle on a throwaway "drive": create, write, lock (wipes host temp), unlock again.
    #[test]
    fn lock_wipes_host_copy_and_unlock_restores_data() {
        let root = std::env::temp_dir().join(format!("pk-state-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let st = AppState::new(DriveLayout::from_root(root.clone()));
        assert_eq!(st.edition, Edition::Standard);

        let (key, _rec) = st.vault().create("longenough", KdfParams::FAST).unwrap();
        st.open_session(key).unwrap();
        let ws = st.workspace().unwrap();
        std::fs::write(ws.join("note.txt"), "hello").unwrap();
        let cache = st.cache_dir().unwrap();
        assert!(cache.is_dir());

        st.lock().unwrap();
        assert!(!ws.exists(), "decrypted folder must be wiped");
        assert!(!cache.exists(), "cache must be wiped");
        assert!(st.workspace().is_err());

        let key = st.vault().unlock_with_password("longenough").unwrap();
        st.open_session(key).unwrap();
        assert_eq!(
            std::fs::read_to_string(st.workspace().unwrap().join("note.txt")).unwrap(),
            "hello"
        );
        st.lock().unwrap();
        let _ = std::fs::remove_dir_all(root);
    }
}
