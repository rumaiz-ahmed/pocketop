// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Encrypted storage for the user's data (standard edition).
//!
//! No custom cryptography: Argon2id (password -> key) and XChaCha20-Poly1305 (authenticated
//! encryption), both from the maintained RustCrypto crates.
//!
//! Design:
//! * A random 32-byte *master key* encrypts every file.
//! * The master key is stored twice in `vault.json`, each copy encrypted ("wrapped"): once under
//!   a key derived from the password (Argon2id), once under a random *recovery key*.
//! * Each file is one blob `blobs/f<random>.enc` holding `nonce || ciphertext`. The file's
//!   relative path lives *inside* the ciphertext, so file names are not leaked.
//! * Saving writes a complete new `blobs.tmp/`, flushes it, then swaps it in, keeping the
//!   previous generation as `blobs.bak/` (a rolling backup that survives a mid-save unplug).

use crate::fsutil::write_atomic;
use argon2::{Algorithm, Argon2, Params, Version};
use chacha20poly1305::aead::{Aead, Generate, Payload};
use chacha20poly1305::{KeyInit, XChaCha20Poly1305, XNonce};
use serde::{Deserialize, Serialize};
use std::fmt;
use std::fs;
use std::path::{Component, Path, PathBuf};
use zeroize::Zeroizing;

const FORMAT: u32 = 1;
const AAD_WRAP_PW: &[u8] = b"pocketop-v1/wrap-password";
const AAD_WRAP_REC: &[u8] = b"pocketop-v1/wrap-recovery";
const AAD_BLOB: &[u8] = b"pocketop-v1/blob";
const NONCE_LEN: usize = 24;

pub type Key = Zeroizing<[u8; 32]>;

#[derive(Debug, PartialEq, Eq)]
pub enum VaultError {
    /// Wrong password or recovery key (or a damaged key file).
    BadSecret,
    /// A stored file failed authentication: it was damaged or tampered with.
    Corrupt,
    AlreadyExists,
    Missing,
    Io(String),
}

impl fmt::Display for VaultError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::BadSecret => write!(f, "That password or recovery key is not correct."),
            Self::Corrupt => write!(
                f,
                "Some stored data is damaged and could not be read. Restore from a backup."
            ),
            Self::AlreadyExists => {
                write!(f, "An encrypted workspace already exists on this drive.")
            }
            Self::Missing => write!(f, "No encrypted workspace was found on this drive."),
            Self::Io(e) => write!(f, "Drive error: {e}"),
        }
    }
}

impl From<std::io::Error> for VaultError {
    fn from(e: std::io::Error) -> Self {
        Self::Io(e.to_string())
    }
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
pub struct KdfParams {
    pub m_kib: u32,
    pub t: u32,
    pub p: u32,
}

impl KdfParams {
    /// 64 MiB, 3 passes, 1 lane. Above the OWASP minimum for Argon2id; still a few
    /// seconds at worst on an old PC. Recorded in the key file, so it can be raised later.
    pub const STANDARD: Self = Self {
        m_kib: 65536,
        t: 3,
        p: 1,
    };
    /// Only for tests.
    #[cfg(test)]
    pub const FAST: Self = Self {
        m_kib: 64,
        t: 1,
        p: 1,
    };
}

#[derive(Serialize, Deserialize)]
struct KeyFile {
    format: u32,
    kdf: KdfParams,
    salt: String,
    wrapped_by_password: String,
    wrapped_by_recovery: String,
}

fn cipher(key: &[u8; 32]) -> XChaCha20Poly1305 {
    XChaCha20Poly1305::new_from_slice(key).expect("32-byte key")
}

fn seal(key: &[u8; 32], aad: &[u8], plain: &[u8]) -> Vec<u8> {
    let nonce = XNonce::generate();
    let ct = cipher(key)
        .encrypt(&nonce, Payload { msg: plain, aad })
        .expect("encryption cannot fail for in-memory input");
    let mut out = nonce.to_vec();
    out.extend_from_slice(&ct);
    out
}

fn open(key: &[u8; 32], aad: &[u8], blob: &[u8]) -> Option<Vec<u8>> {
    if blob.len() < NONCE_LEN + 16 {
        return None;
    }
    let (n, ct) = blob.split_at(NONCE_LEN);
    let nonce = XNonce::try_from(n).ok()?;
    cipher(key).decrypt(&nonce, Payload { msg: ct, aad }).ok()
}

fn derive(password: &str, salt: &[u8], p: &KdfParams) -> Result<Key, VaultError> {
    let params =
        Params::new(p.m_kib, p.t, p.p, Some(32)).map_err(|e| VaultError::Io(e.to_string()))?;
    let mut out = Zeroizing::new([0u8; 32]);
    Argon2::new(Algorithm::Argon2id, Version::V0x13, params)
        .hash_password_into(password.as_bytes(), salt, out.as_mut())
        .map_err(|e| VaultError::Io(e.to_string()))?;
    Ok(out)
}

fn random<const N: usize>() -> [u8; N] {
    let mut b = [0u8; N];
    getrandom::fill(&mut b).expect("operating system random source");
    b
}

/// "ABCD-EFGH-..." grouped hex, easy to write down.
pub fn format_recovery_key(raw: &[u8; 32]) -> String {
    hex::encode_upper(raw)
        .as_bytes()
        .chunks(8)
        .map(|c| std::str::from_utf8(c).unwrap())
        .collect::<Vec<_>>()
        .join("-")
}

fn parse_recovery_key(s: &str) -> Option<Key> {
    let cleaned: String = s.chars().filter(|c| c.is_ascii_hexdigit()).collect();
    let bytes = hex::decode(cleaned).ok()?;
    let arr: [u8; 32] = bytes.try_into().ok()?;
    Some(Zeroizing::new(arr))
}

pub struct Vault {
    dir: PathBuf,
}

impl Vault {
    pub fn new(dir: PathBuf) -> Self {
        Self { dir }
    }

    fn key_path(&self) -> PathBuf {
        self.dir.join("vault.json")
    }

    pub fn exists(&self) -> bool {
        self.key_path().is_file()
    }

    /// Create a new vault. Returns the master key and the one-time recovery key text.
    pub fn create(&self, password: &str, kdf: KdfParams) -> Result<(Key, String), VaultError> {
        if self.exists() {
            return Err(VaultError::AlreadyExists);
        }
        fs::create_dir_all(&self.dir)?;
        let master: Key = Zeroizing::new(random::<32>());
        let recovery: Key = Zeroizing::new(random::<32>());
        let salt = random::<16>();
        let pw_key = derive(password, &salt, &kdf)?;
        let kf = KeyFile {
            format: FORMAT,
            kdf,
            salt: hex::encode(salt),
            wrapped_by_password: hex::encode(seal(&pw_key, AAD_WRAP_PW, master.as_ref())),
            wrapped_by_recovery: hex::encode(seal(&recovery, AAD_WRAP_REC, master.as_ref())),
        };
        write_atomic(&self.key_path(), &serde_json::to_vec_pretty(&kf).unwrap())?;
        self.save(&master, Path::new(""), true)?;
        Ok((master, format_recovery_key(&recovery)))
    }

    fn read_key_file(&self) -> Result<KeyFile, VaultError> {
        let bytes = fs::read(self.key_path()).map_err(|_| VaultError::Missing)?;
        let kf: KeyFile = serde_json::from_slice(&bytes).map_err(|_| VaultError::BadSecret)?;
        if kf.format != FORMAT {
            return Err(VaultError::BadSecret);
        }
        Ok(kf)
    }

    fn unwrap_master(wrapped_hex: &str, key: &[u8; 32], aad: &[u8]) -> Result<Key, VaultError> {
        let wrapped = hex::decode(wrapped_hex).map_err(|_| VaultError::BadSecret)?;
        let plain = open(key, aad, &wrapped).ok_or(VaultError::BadSecret)?;
        let arr: [u8; 32] = plain.try_into().map_err(|_| VaultError::BadSecret)?;
        Ok(Zeroizing::new(arr))
    }

    pub fn unlock_with_password(&self, password: &str) -> Result<Key, VaultError> {
        let kf = self.read_key_file()?;
        let salt = hex::decode(&kf.salt).map_err(|_| VaultError::BadSecret)?;
        let pw_key = derive(password, &salt, &kf.kdf)?;
        Self::unwrap_master(&kf.wrapped_by_password, &pw_key, AAD_WRAP_PW)
    }

    pub fn unlock_with_recovery(&self, recovery: &str) -> Result<Key, VaultError> {
        let kf = self.read_key_file()?;
        let rk = parse_recovery_key(recovery).ok_or(VaultError::BadSecret)?;
        Self::unwrap_master(&kf.wrapped_by_recovery, &rk, AAD_WRAP_REC)
    }

    /// Change the password (needs the master key, i.e. an unlocked vault).
    pub fn change_password(&self, master: &Key, new_password: &str) -> Result<(), VaultError> {
        let mut kf = self.read_key_file()?;
        let salt = random::<16>();
        let pw_key = derive(new_password, &salt, &kf.kdf)?;
        kf.salt = hex::encode(salt);
        kf.wrapped_by_password = hex::encode(seal(&pw_key, AAD_WRAP_PW, master.as_ref()));
        write_atomic(&self.key_path(), &serde_json::to_vec_pretty(&kf).unwrap())?;
        Ok(())
    }

    fn blobs_dir_for_read(&self) -> Option<PathBuf> {
        // If an unplug happened between the two renames of a save, `blobs` is missing and the
        // previous generation is still in `blobs.bak`.
        ["blobs", "blobs.bak"]
            .iter()
            .map(|n| self.dir.join(n))
            .find(|p| p.is_dir())
    }

    /// Decrypt everything into `dest` (a fresh working folder).
    pub fn load(&self, key: &Key, dest: &Path) -> Result<(), VaultError> {
        fs::create_dir_all(dest)?;
        let Some(blobs) = self.blobs_dir_for_read() else {
            return Ok(());
        };
        for entry in fs::read_dir(blobs)? {
            let bytes = fs::read(entry?.path())?;
            let plain = open(key, AAD_BLOB, &bytes).ok_or(VaultError::Corrupt)?;
            if plain.len() < 4 {
                return Err(VaultError::Corrupt);
            }
            let n = u32::from_be_bytes(plain[..4].try_into().unwrap()) as usize;
            if plain.len() < 4 + n {
                return Err(VaultError::Corrupt);
            }
            let rel = std::str::from_utf8(&plain[4..4 + n]).map_err(|_| VaultError::Corrupt)?;
            let is_dir = rel.ends_with('/');
            let rel_path = Path::new(rel.trim_end_matches('/'));
            if rel_path
                .components()
                .any(|c| !matches!(c, Component::Normal(_)))
            {
                return Err(VaultError::Corrupt);
            }
            let target = dest.join(rel_path);
            if is_dir {
                fs::create_dir_all(&target)?;
            } else {
                if let Some(p) = target.parent() {
                    fs::create_dir_all(p)?;
                }
                fs::write(&target, &plain[4 + n..])?;
            }
        }
        Ok(())
    }

    /// Encrypt the contents of `src` as a new generation. `src` may be a non-existent path
    /// when `allow_empty` is set (vault creation).
    pub fn save(&self, key: &Key, src: &Path, allow_empty: bool) -> Result<(), VaultError> {
        let tmp = self.dir.join("blobs.tmp");
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp)?;
        if !(allow_empty && src.as_os_str().is_empty()) {
            self.write_tree(key, src, src, &tmp)?;
        }
        let (live, bak) = (self.dir.join("blobs"), self.dir.join("blobs.bak"));
        if live.exists() {
            let _ = fs::remove_dir_all(&bak);
            fs::rename(&live, &bak)?;
        }
        fs::rename(&tmp, &live)?;
        Ok(())
    }

    fn write_tree(&self, key: &Key, root: &Path, cur: &Path, out: &Path) -> Result<(), VaultError> {
        for e in fs::read_dir(cur)? {
            let e = e?;
            let p = e.path();
            let rel = p
                .strip_prefix(root)
                .unwrap()
                .to_string_lossy()
                .replace('\\', "/");
            let (label, content) = if e.file_type()?.is_dir() {
                self.write_tree(key, root, &p, out)?;
                (format!("{rel}/"), Vec::new())
            } else {
                (rel, fs::read(&p)?)
            };
            let mut plain = (label.len() as u32).to_be_bytes().to_vec();
            plain.extend_from_slice(label.as_bytes());
            plain.extend_from_slice(&content);
            let name = format!("f{}.enc", hex::encode(random::<8>()));
            let mut f = fs::File::create(out.join(name))?;
            std::io::Write::write_all(&mut f, &seal(key, AAD_BLOB, &plain))?;
            f.sync_all()?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(name: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!("pk-vault-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&p);
        fs::create_dir_all(&p).unwrap();
        p
    }

    fn sample(dir: &Path) {
        fs::create_dir_all(dir.join("docs/sub")).unwrap();
        fs::create_dir_all(dir.join("empty")).unwrap();
        fs::write(dir.join("docs/notes.txt"), "secret notes").unwrap();
        fs::write(dir.join("docs/sub/a.bin"), [0u8, 1, 2, 255]).unwrap();
    }

    #[test]
    fn roundtrip_with_password_and_recovery() {
        let base = scratch("rt");
        let v = Vault::new(base.join("vault"));
        let (key, rec) = v.create("correct horse", KdfParams::FAST).unwrap();
        let work = base.join("work");
        sample(&work);
        v.save(&key, &work, false).unwrap();

        for k in [
            v.unlock_with_password("correct horse").unwrap(),
            v.unlock_with_recovery(&rec).unwrap(),
        ] {
            let out = base.join(format!("out-{}", hex::encode(&k[..2])));
            v.load(&k, &out).unwrap();
            assert_eq!(
                fs::read_to_string(out.join("docs/notes.txt")).unwrap(),
                "secret notes"
            );
            assert_eq!(
                fs::read(out.join("docs/sub/a.bin")).unwrap(),
                vec![0, 1, 2, 255]
            );
            assert!(out.join("empty").is_dir());
        }
    }

    #[test]
    fn wrong_secrets_are_rejected() {
        let base = scratch("bad");
        let v = Vault::new(base.join("vault"));
        v.create("right", KdfParams::FAST).unwrap();
        assert_eq!(
            v.unlock_with_password("wrong").unwrap_err(),
            VaultError::BadSecret
        );
        assert_eq!(
            v.unlock_with_recovery("not a key").unwrap_err(),
            VaultError::BadSecret
        );
        assert_eq!(
            v.unlock_with_recovery(&"00".repeat(32)).unwrap_err(),
            VaultError::BadSecret
        );
        assert_eq!(
            v.create("again", KdfParams::FAST).err(),
            Some(VaultError::AlreadyExists)
        );
    }

    #[test]
    fn nothing_readable_on_disk_and_tampering_detected() {
        let base = scratch("tamper");
        let v = Vault::new(base.join("vault"));
        let (key, _) = v.create("pw", KdfParams::FAST).unwrap();
        let work = base.join("work");
        sample(&work);
        v.save(&key, &work, false).unwrap();

        let mut found = 0;
        for e in fs::read_dir(base.join("vault/blobs")).unwrap() {
            let p = e.unwrap().path();
            let bytes = fs::read(&p).unwrap();
            assert!(!String::from_utf8_lossy(&bytes).contains("secret notes"));
            assert!(!String::from_utf8_lossy(&bytes).contains("notes.txt"));
            if found == 0 {
                let mut b = bytes;
                let last = b.len() - 1;
                b[last] ^= 1;
                fs::write(&p, b).unwrap();
            }
            found += 1;
        }
        assert!(found > 0);
        assert_eq!(
            v.load(&key, &base.join("out")).unwrap_err(),
            VaultError::Corrupt
        );
    }

    #[test]
    fn previous_generation_is_kept_and_used_if_live_is_missing() {
        let base = scratch("gen");
        let v = Vault::new(base.join("vault"));
        let (key, _) = v.create("pw", KdfParams::FAST).unwrap();
        let work = base.join("work");
        fs::create_dir_all(&work).unwrap();
        fs::write(work.join("a.txt"), "v1").unwrap();
        v.save(&key, &work, false).unwrap();
        fs::write(work.join("a.txt"), "v2").unwrap();
        v.save(&key, &work, false).unwrap();
        assert!(base.join("vault/blobs.bak").is_dir());

        // Simulate an unplug between the two renames of a save.
        fs::remove_dir_all(base.join("vault/blobs")).unwrap();
        v.load(&key, &base.join("out")).unwrap();
        assert_eq!(fs::read_to_string(base.join("out/a.txt")).unwrap(), "v1");
    }

    #[test]
    fn change_password_works_and_old_one_stops() {
        let base = scratch("chpw");
        let v = Vault::new(base.join("vault"));
        let (key, _) = v.create("old", KdfParams::FAST).unwrap();
        v.change_password(&key, "new").unwrap();
        assert!(v.unlock_with_password("old").is_err());
        assert!(v.unlock_with_password("new").is_ok());
    }

    /// Run with: cargo test --release -- --ignored --nocapture
    #[test]
    #[ignore = "performance check, run explicitly in release mode"]
    fn perf_vault_unlock_and_save() {
        use std::time::Instant;
        let base = scratch("perf");
        let v = Vault::new(base.join("vault"));
        let t = Instant::now();
        let (key, _) = v.create("perf-password", KdfParams::STANDARD).unwrap();
        let kdf = t.elapsed();
        let work = base.join("work");
        fs::create_dir_all(&work).unwrap();
        for i in 0..300 {
            fs::write(work.join(format!("f{i}.bin")), vec![i as u8; 100 * 1024]).unwrap();
        }
        let t = Instant::now();
        v.save(&key, &work, false).unwrap();
        let save = t.elapsed();
        let t = Instant::now();
        v.load(&key, &base.join("out")).unwrap();
        let load = t.elapsed();
        println!("argon2id+create: {kdf:?}, save 300x100KB: {save:?}, load: {load:?}");
        assert!(kdf.as_secs_f32() < 5.0, "key derivation too slow: {kdf:?}");
        assert!(save.as_secs_f32() < 10.0 && load.as_secs_f32() < 10.0);
    }

    #[test]
    fn recovery_key_format() {
        let s = format_recovery_key(&[0xAB; 32]);
        assert_eq!(s.split('-').count(), 8);
        assert!(parse_recovery_key(&s).is_some());
    }
}
