/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import "./styles.css";
import { PRODUCT_NAME } from "./config";
import { launchApp, listApps, onAppExit, type AppEntry } from "./api";
import { el } from "./dom";

// Third-party apps open as their own native windows, so the "window list" is a list of
// the processes we launched. Embedding foreign windows inside the shell is out of scope for v1.
const running = new Map<number, AppEntry>();

const app = document.getElementById("app")!;
const desktop = el("main", { class: "desktop" }, [el("h1", { class: "wordmark" }, [PRODUCT_NAME])]);
const startMenu = el("div", { class: "start-menu", hidden: "" });
const tasks = el("div", { class: "tasks" });
const clock = el("div", { class: "clock" });
const startBtn = el("button", { class: "start", type: "button" }, ["Start"]);
const toast = el("div", { class: "toast", hidden: "" });

app.append(desktop, startMenu, toast, el("footer", { class: "taskbar" }, [startBtn, tasks, clock]));

function say(msg: string) {
  toast.textContent = msg;
  toast.hidden = false;
  window.setTimeout(() => (toast.hidden = true), 6000);
}

function renderTasks() {
  tasks.replaceChildren(
    ...[...running.values()].map((a) => el("button", { class: "task", type: "button" }, [a.name])),
  );
}

async function start(a: AppEntry) {
  startMenu.hidden = true;
  try {
    const pid = await launchApp(a.id);
    running.set(pid, a);
    renderTasks();
  } catch (err) {
    say(String(err));
  }
}

async function buildStartMenu() {
  const apps = await listApps().catch(() => [] as AppEntry[]);
  startMenu.replaceChildren(
    ...(apps.length
      ? apps.map((a) => {
          const b = el("button", { type: "button" }, [a.name]);
          b.addEventListener("click", () => void start(a));
          return b;
        })
      : [el("p", {}, ["No apps found in the Apps folder yet."])]),
  );
}

startBtn.addEventListener("click", () => {
  startMenu.hidden = !startMenu.hidden;
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") startMenu.hidden = true;
});

const tick = () => (clock.textContent = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
tick();
window.setInterval(tick, 15_000);

await onAppExit(({ pid }) => {
  running.delete(pid);
  renderTasks();
});
await buildStartMenu();
