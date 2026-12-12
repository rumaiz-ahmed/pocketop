/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { icon, type IconName } from "./icons";

/** Tiny element helper so we do not need a UI framework. Text is always set as text, never HTML. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  children: (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  node.append(...children);
  return node;
}

export function btn(label: string, onClick: () => void, attrs: Record<string, string> = {}): HTMLButtonElement {
  const b = el("button", { type: "button", ...attrs }, [label]);
  b.addEventListener("click", onClick);
  return b;
}

/** A button with a Phosphor icon and a visible text label. */
export function iconBtn(label: string, name: IconName, onClick: () => void, attrs: Record<string, string> = {}): HTMLButtonElement {
  const b = el("button", { type: "button", ...attrs }, [icon(name), el("span", {}, [label])]);
  b.addEventListener("click", onClick);
  return b;
}

/** An icon-only button. The label is the accessible name and the tooltip. */
export function iconOnly(label: string, name: IconName, onClick: () => void, attrs: Record<string, string> = {}): HTMLButtonElement {
  const b = el("button", { type: "button", "aria-label": label, title: label, ...attrs }, [icon(name)]);
  b.addEventListener("click", onClick);
  return b;
}

export function field(label: string, input: HTMLInputElement): HTMLLabelElement {
  return el("label", { class: "field" }, [el("span", {}, [label]), input]);
}

export function errorText(e: unknown): string {
  return typeof e === "string" ? e : e instanceof Error ? e.message : "Something went wrong.";
}
