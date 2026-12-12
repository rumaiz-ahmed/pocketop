/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { el, iconOnly } from "./dom";

/** A very small window manager: draggable, focusable, minimizable windows inside the desktop. */
export interface WinInfo {
  id: string;
  title: string;
  minimized: boolean;
  focused: boolean;
}

interface Win extends WinInfo {
  node: HTMLElement;
  onClose?: () => void;
}

export class WindowManager {
  private wins = new Map<string, Win>();
  private z = 10;
  onChange: (list: WinInfo[]) => void = () => {};

  constructor(private host: HTMLElement) {}

  list(): WinInfo[] {
    return [...this.wins.values()].map(({ id, title, minimized, focused }) => ({ id, title, minimized, focused }));
  }

  /** Open a window, or bring the existing one with this id to the front. */
  open(id: string, title: string, content: Node, size = { w: 640, h: 440 }, onClose?: () => void): void {
    const existing = this.wins.get(id);
    if (existing) return this.focus(id);

    const bar = el("div", { class: "win-bar" }, [el("span", { class: "win-title" }, [title])]);
    bar.append(
      iconOnly(`Minimize ${title}`, "minimize", () => this.minimize(id), { class: "win-btn" }),
      iconOnly(`Close ${title}`, "close", () => this.close(id), { class: "win-btn close" }),
    );
    const body = el("div", { class: "win-body" }, [content]);
    const offset = (this.wins.size % 6) * 28;
    const node = el("section", { class: "win", "data-win": id, role: "dialog", "aria-label": title });
    node.style.cssText = `left:${60 + offset}px;top:${40 + offset}px;width:${size.w}px;height:${size.h}px`;
    node.append(bar, body);
    node.addEventListener("pointerdown", () => this.focus(id));
    this.enableDrag(node, bar);

    this.host.append(node);
    this.wins.set(id, { id, title, minimized: false, focused: false, node, onClose });
    this.focus(id);
  }

  focus(id: string): void {
    const w = this.wins.get(id);
    if (!w) return;
    w.minimized = false;
    w.node.hidden = false;
    w.node.style.zIndex = String(++this.z);
    for (const o of this.wins.values()) {
      o.focused = o.id === id;
      o.node.classList.toggle("focused", o.focused);
    }
    this.onChange(this.list());
  }

  minimize(id: string): void {
    const w = this.wins.get(id);
    if (!w) return;
    w.minimized = true;
    w.focused = false;
    w.node.hidden = true;
    this.onChange(this.list());
  }

  /** Taskbar click: restore if minimized, minimize if already focused, otherwise focus. */
  toggle(id: string): void {
    const w = this.wins.get(id);
    if (!w) return;
    if (w.minimized || !w.focused) this.focus(id);
    else this.minimize(id);
  }

  close(id: string): void {
    const w = this.wins.get(id);
    if (!w) return;
    w.node.remove();
    this.wins.delete(id);
    w.onClose?.();
    this.onChange(this.list());
  }

  closeAll(): void {
    for (const id of [...this.wins.keys()]) this.close(id);
  }

  private enableDrag(node: HTMLElement, handle: HTMLElement): void {
    handle.addEventListener("pointerdown", (e) => {
      if ((e.target as HTMLElement).closest("button")) return;
      const startX = e.clientX - node.offsetLeft;
      const startY = e.clientY - node.offsetTop;
      const move = (m: PointerEvent) => {
        node.style.left = `${Math.max(0, m.clientX - startX)}px`;
        node.style.top = `${Math.max(0, m.clientY - startY)}px`;
      };
      const up = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
    });
  }
}
