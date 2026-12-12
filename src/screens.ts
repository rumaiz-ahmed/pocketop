/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { acceptTerms, vaultCreate, vaultUnlock, vaultUnlockRecovery } from "./api";
import { PRODUCT_NAME } from "./config";
import { btn, el, errorText, field } from "./dom";
import { icon } from "./icons";
import { TERMS } from "./terms";

/** Full-screen "gate" shown before the desktop: terms, encryption setup, unlock. */
function gate(title: string, children: (Node | string)[]): { root: HTMLElement; error: HTMLElement } {
  const error = el("p", { class: "error", role: "alert", "data-testid": "gate-error" });
  const root = el("div", { class: "gate" }, [
    el("div", { class: "gate-card" }, [el("div", { class: "gate-logo" }, [icon("logo")]), el("h1", {}, [title]), ...children, error]),
  ]);
  return { root, error };
}

function input(type: string, id: string, extra: Record<string, string> = {}): HTMLInputElement {
  return el("input", { type, id, autocomplete: "off", ...extra });
}

export function termsScreen(): Promise<void> {
  return new Promise((resolve) => {
    const { root, error } = gate(`Welcome to ${PRODUCT_NAME}`, [
      ...TERMS.map((t) => el("p", {}, [t])),
      btn(
        "I understand and accept",
        async () => {
          try {
            await acceptTerms();
            root.remove();
            resolve();
          } catch (e) {
            error.textContent = errorText(e);
          }
        },
        { class: "primary", "data-testid": "accept-terms" },
      ),
    ]);
    document.body.append(root);
  });
}

/** First run in the standard edition: encryption must be set up before anything else. */
export function setupScreen(): Promise<void> {
  return new Promise((resolve) => {
    const pw = input("password", "pw", { minlength: "8" });
    const pw2 = input("password", "pw2");
    const { root, error } = gate("Protect your workspace", [
      el("p", {}, [
        "Your files are encrypted on the drive, so a lost drive does not leak them. Choose a strong password.",
      ]),
      el("p", { class: "warn" }, [
        "If you forget your password and lose the recovery key, your data cannot be recovered by anyone.",
      ]),
      field("Password (at least 8 characters)", pw),
      field("Repeat password", pw2),
    ]);
    const create = btn(
      "Create encrypted workspace",
      async () => {
        error.textContent = "";
        if (pw.value !== pw2.value) return void (error.textContent = "The two passwords do not match.");
        create.disabled = true;
        create.textContent = "Creating…";
        try {
          const recovery = await vaultCreate(pw.value);
          pw.value = pw2.value = "";
          root.replaceWith(recoveryScreen(recovery, resolve));
        } catch (e) {
          error.textContent = errorText(e);
          create.disabled = false;
          create.textContent = "Create encrypted workspace";
        }
      },
      { class: "primary", "data-testid": "create-vault" },
    );
    root.querySelector(".gate-card")!.insertBefore(create, error);
    document.body.append(root);
  });
}

function recoveryScreen(recovery: string, done: () => void): HTMLElement {
  const saved = input("checkbox", "saved");
  const go = btn(
    "Continue",
    () => {
      root.remove();
      done();
    },
    { class: "primary", disabled: "", "data-testid": "recovery-continue" },
  );
  saved.addEventListener("change", () => (go.disabled = !saved.checked));
  const { root } = gate("Your recovery key", [
    el("p", {}, ["Write this key down and keep it somewhere safe. It is shown only once. It unlocks your data if you forget your password."]),
    el("pre", { class: "recovery", "data-testid": "recovery-key" }, [recovery]),
    el("label", { class: "check" }, [saved, " I have saved my recovery key"]),
    go,
  ]);
  return root;
}

export function unlockScreen(): Promise<void> {
  return new Promise((resolve) => {
    const pw = input("password", "unlock-pw");
    const rk = input("text", "unlock-rk", { placeholder: "XXXXXXXX-XXXXXXXX-…" });
    const rkField = field("Recovery key", rk);
    rkField.hidden = true;
    const pwField = field("Password", pw);
    const { root, error } = gate("Unlock your workspace", [pwField, rkField]);
    let useRecovery = false;
    const unlock = btn(
      "Unlock",
      async () => {
        error.textContent = "";
        unlock.disabled = true;
        try {
          if (useRecovery) await vaultUnlockRecovery(rk.value);
          else await vaultUnlock(pw.value);
          pw.value = rk.value = "";
          root.remove();
          resolve();
        } catch (e) {
          error.textContent = errorText(e);
          unlock.disabled = false;
        }
      },
      { class: "primary", "data-testid": "unlock" },
    );
    const toggle = btn("Use recovery key instead", () => {
      useRecovery = !useRecovery;
      rkField.hidden = !useRecovery;
      pwField.hidden = useRecovery;
      toggle.textContent = useRecovery ? "Use password instead" : "Use recovery key instead";
    });
    pw.addEventListener("keydown", (e) => e.key === "Enter" && unlock.click());
    const card = root.querySelector(".gate-card")!;
    card.insertBefore(unlock, error);
    card.insertBefore(toggle, error);
    document.body.append(root);
    pw.focus();
  });
}
