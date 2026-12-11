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

/** One entry from Apps/<folder>/pocketop-app.json. */
export interface AppEntry {
  id: string;
  name: string;
  /** Path to the executable, relative to Apps/<folder>/. */
  exe: string;
  args: string[];
}

export interface AppExit {
  pid: number;
  code: number | null;
}

export const getLayout = () => invoke<DriveLayout>("get_layout");
export const listApps = () => invoke<AppEntry[]>("list_apps");
/** Launches an app by id; resolves to its process id. Rejects with a plain-language message. */
export const launchApp = (id: string) => invoke<number>("launch_app", { id });
export const onAppExit = (cb: (e: AppExit) => void) => listen<AppExit>("app-exited", (ev) => cb(ev.payload));
