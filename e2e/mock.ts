/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { Page } from "@playwright/test";

export interface MockOptions {
  edition?: "standard" | "developer";
  termsAccepted?: boolean;
  vaultExists?: boolean;
  unlocked?: boolean;
  password?: string;
  usedPercent?: number;
  apps?: { id: string; name: string; exe: string; args: string[] }[];
  files?: Record<string, { isDir: boolean; size: number; text?: string }>;
  warnShown?: boolean;
  updateCheck?: boolean;
  fileCount?: number;
}

/**
 * Replaces the Tauri bridge with an in-memory fake so the real UI can be driven in a plain
 * browser. The Rust side has its own tests; this checks the screens and flows.
 */
export async function installMock(page: Page, opts: MockOptions = {}): Promise<void> {
  // Hermetic: the update check must never reach the real GitHub unless a test routes it.
  await page.route("https://api.github.com/**", (r) => r.abort());
  await page.addInitScript((o: MockOptions) => {
    const RECOVERY = "AAAAAAAA-BBBBBBBB-CCCCCCCC-DDDDDDDD-EEEEEEEE-FFFFFFFF-00000000-11111111";
    const st = {
      edition: o.edition ?? "standard",
      termsAccepted: o.termsAccepted ?? false,
      vaultExists: o.vaultExists ?? false,
      unlocked: o.unlocked ?? false,
      password: o.password ?? "",
      warnShown: o.warnShown ?? false,
      settings: { termsAcceptedVersion: 0, updateCheck: o.updateCheck ?? true, warnPercent: 70, urgentPercent: 90, warnShown: false },
      files: { ...(o.files ?? {}) } as Record<string, { isDir: boolean; size: number; text?: string }>,
      launched: [] as string[],
    };
    st.settings.warnShown = st.warnShown;
    for (let i = 0; i < (o.fileCount ?? 0); i++) st.files[`file-${i}.txt`] = { isDir: false, size: i };
    if (st.termsAccepted) st.settings.termsAcceptedVersion = 1;
    const callbacks = new Map<number, (e: unknown) => void>();
    const listeners: { event: string; id: number }[] = [];
    let cb = 1;
    const kids = (dir: string) =>
      Object.entries(st.files)
        .filter(([p]) => (dir ? p.startsWith(dir + "/") : true) && !p.slice(dir ? dir.length + 1 : 0).includes("/") && p !== dir)
        .map(([p, f]) => ({ name: p.split("/").pop()!, isDir: f.isDir, size: f.size }));
    const handlers: Record<string, (a: any) => unknown> = {
      get_status: () => ({
        edition: st.edition, version: "0.1.0", termsVersion: 1, vaultExists: st.vaultExists,
        unlocked: st.edition === "developer" ? true : st.unlocked,
        layout: { root: "X:/", shell: "X:/Shell", apps: "X:/Apps", data: "X:/Data", licenses: "X:/Licenses" },
        settings: st.settings,
      }),
      accept_terms: () => void (st.settings.termsAcceptedVersion = 1),
      set_settings: (a) => ((st.settings = { ...a.settings, termsAcceptedVersion: st.settings.termsAcceptedVersion }), st.settings),
      vault_create: (a) => {
        if (a.password.length < 8) throw "Please use a password of at least 8 characters.";
        st.password = a.password; st.vaultExists = true; st.unlocked = true;
        return RECOVERY;
      },
      vault_unlock: (a) => { if (a.password !== st.password) throw "That password or recovery key is not correct."; st.unlocked = true; },
      vault_unlock_recovery: (a) => { if (a.recoveryKey !== RECOVERY) throw "That password or recovery key is not correct."; st.unlocked = true; },
      vault_change_password: (a) => void (st.password = a.newPassword),
      vault_sync: () => undefined,
      vault_lock: () => void (st.unlocked = false),
      eject: () => void (st.unlocked = false),
      list_dir: (a) => kids(a.rel),
      read_file: (a) => new TextEncoder().encode(st.files[a.rel]?.text ?? "").buffer,
      make_dir: (a) => void (st.files[a.rel] = { isDir: true, size: 0 }),
      delete_entry: (a) => { for (const k of Object.keys(st.files)) if (k === a.rel || k.startsWith(a.rel + "/")) delete st.files[k]; },
      import_file: (a) => { throw `Could not copy the file: ${a.source} not found`; },
      storage_info: () => ({ total: 100 * 1024 ** 3, free: (100 - (o.usedPercent ?? 10)) * 1024 ** 3 }),
      space_usage: () => [{ name: "Data", bytes: 5 * 1024 ** 3 }, { name: "Apps", bytes: 1024 ** 3 }],
      drive_check: () => true,
      backup_to: () => undefined,
      open_system_settings: () => undefined,
      list_apps: () => o.apps ?? [],
      launch_app: (a) => { st.launched.push(a.id); return 4242; },
    };
    (window as any).__mock = st;
    (window as any).__mockEmit = (event: string, payload: unknown) =>
      listeners.filter((l) => l.event === event).forEach((l) => callbacks.get(l.id)?.({ event, id: l.id, payload }));
    (window as any).__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} };
    (window as any).__TAURI_INTERNALS__ = {
      transformCallback(fn: (e: unknown) => void) { const id = cb++; callbacks.set(id, fn); return id; },
      convertFileSrc: (p: string) => p,
      async invoke(cmd: string, args: any) {
        if (cmd === "plugin:event|listen") { listeners.push({ event: args.event, id: args.handler }); return args.handler; }
        if (cmd === "plugin:event|unlisten") return;
        const h = handlers[cmd];
        if (!h) throw `unknown command ${cmd}`;
        return h(args ?? {});
      },
    };
  }, opts);
}
