/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(v < 10 ? 1 : 0)} ${units[i]}`;
}

export function percentUsed(total: number, free: number): number {
  return total <= 0 ? 0 : Math.round(((total - free) / total) * 100);
}

export interface NoticeSettings {
  warnPercent: number;
  urgentPercent: number;
  warnShown: boolean;
}

export type StorageNotice = "none" | "warn" | "urgent";

/**
 * Decide which storage notice to show.
 * - warn: shown once ever (until the user frees space and it falls below the threshold again).
 * - urgent: shown again after `repeatMs` until the user acts.
 */
export function storageNotice(
  percent: number,
  s: NoticeSettings,
  lastUrgentAt: number | null,
  now: number,
  repeatMs = 30 * 60 * 1000,
): StorageNotice {
  if (percent >= s.urgentPercent) {
    return lastUrgentAt === null || now - lastUrgentAt >= repeatMs ? "urgent" : "none";
  }
  if (percent >= s.warnPercent && !s.warnShown) return "warn";
  return "none";
}

export function extOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i < 0 ? "" : name.slice(i + 1).toLowerCase();
}

export function joinPath(dir: string, name: string): string {
  return dir ? `${dir}/${name}` : name;
}

export function parentPath(p: string): string {
  const i = p.lastIndexOf("/");
  return i < 0 ? "" : p.slice(0, i);
}
