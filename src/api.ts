/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export interface DriveLayout {
  root: string;
  shell: string;
  apps: string;
  data: string;
  licenses: string;
}

export interface Settings {
  termsAcceptedVersion: number;
  updateCheck: boolean;
  warnPercent: number;
  urgentPercent: number;
  warnShown: boolean;
}

export interface Status {
  edition: "standard" | "developer";
  version: string;
  termsVersion: number;
  vaultExists: boolean;
  unlocked: boolean;
  layout: DriveLayout;
  settings: Settings;
}

/** One entry from Apps/<folder>/pocketop-app.json. */
export interface AppEntry {
  id: string;
  name: string;
  exe: string;
  args: string[];
}

export interface FileEntry {
  name: string;
  isDir: boolean;
  size: number;
}

export interface StorageInfo {
  total: number;
  free: number;
}

export interface UsageItem {
  name: string;
  bytes: number;
}

export interface AppExit {
  pid: number;
  code: number | null;
}

export const getStatus = () => invoke<Status>("get_status");
export const acceptTerms = () => invoke<void>("accept_terms");
export const setSettings = (settings: Settings) => invoke<Settings>("set_settings", { settings });

export const vaultCreate = (password: string) => invoke<string>("vault_create", { password });
export const vaultUnlock = (password: string) => invoke<void>("vault_unlock", { password });
export const vaultUnlockRecovery = (recoveryKey: string) => invoke<void>("vault_unlock_recovery", { recoveryKey });
export const vaultChangePassword = (newPassword: string) => invoke<void>("vault_change_password", { newPassword });
export const vaultSync = () => invoke<void>("vault_sync");
export const vaultLock = () => invoke<void>("vault_lock");
export const eject = () => invoke<void>("eject");

export const listDir = (rel: string) => invoke<FileEntry[]>("list_dir", { rel });
export const readFile = (rel: string) => invoke<ArrayBuffer>("read_file", { rel });
export const makeDir = (rel: string) => invoke<void>("make_dir", { rel });
export const deleteEntry = (rel: string) => invoke<void>("delete_entry", { rel });
export const importFile = (source: string, relDir: string) => invoke<void>("import_file", { source, relDir });

export const storageInfo = () => invoke<StorageInfo>("storage_info");
export const spaceUsage = () => invoke<UsageItem[]>("space_usage");
export const driveCheck = () => invoke<boolean>("drive_check");
export const backupTo = (dest: string) => invoke<void>("backup_to", { dest });
export const openSystemSettings = (page: "wifi" | "sound" | "display") => invoke<void>("open_system_settings", { page });

export const browserBounds = (x: number, y: number, w: number, h: number, visible: boolean) =>
  invoke<void>("browser_bounds", { x, y, w, h, visible });
export const browserNewTab = (address?: string) => invoke<number>("browser_new_tab", { address });
export const browserSwitch = (id: number) => invoke<void>("browser_switch", { id });
export const browserClose = (id: number) => invoke<void>("browser_close_tab", { id });
export const browserGo = (address: string) => invoke<void>("browser_go", { address });
export const browserNav = (action: "back" | "forward" | "reload") => invoke<void>("browser_nav", { action });
export const browserCloseAll = () => invoke<void>("browser_close_all");

export const listWallpapers = () => invoke<string[]>("list_wallpapers");
export const readWallpaper = (name: string) => invoke<ArrayBuffer>("read_wallpaper", { name });

export const listApps = () => invoke<AppEntry[]>("list_apps");
/** Launches an app by id; resolves to its process id. Rejects with a plain-language message. */
export const launchApp = (id: string) => invoke<number>("launch_app", { id });
export const onAppExit = (cb: (e: AppExit) => void) => listen<AppExit>("app-exited", (ev) => cb(ev.payload));
