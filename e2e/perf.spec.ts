/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { expect, test } from "@playwright/test";
import { installMock } from "./mock";

// Budgets are generous on purpose (CI machines are slow); they catch regressions, not noise.
// The backend is mocked, so these measure the UI only. See scripts/measure-startup.ps1 for the real app.
const BUDGET = { desktopReadyMs: 1000, openWindowsMs: 400, bigListMs: 800 };

const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const unlocked = { termsAccepted: true, vaultExists: true, unlocked: true };

test("desktop is ready within budget (median of 5 loads)", async ({ page }) => {
  const times: number[] = [];
  for (let i = 0; i < 5; i++) {
    await installMock(page, unlocked);
    const t0 = Date.now();
    await page.goto("/");
    await page.getByTestId("start").waitFor();
    times.push(Date.now() - t0);
    await page.reload();
  }
  console.log("desktop ready (ms):", times.join(", "));
  expect(median(times)).toBeLessThan(BUDGET.desktopReadyMs);
});

test("opening Files and Settings is fast", async ({ page }) => {
  await installMock(page, { ...unlocked, files: { "a.txt": { isDir: false, size: 1, text: "x" } } });
  await page.goto("/");
  await page.getByTestId("start").waitFor();
  const ms = await page.evaluate(async () => {
    const t0 = performance.now();
    const open = async (name: string) => {
      (document.querySelector("[data-testid=start]") as HTMLElement).click();
      const items = [...document.querySelectorAll("[data-testid=start-menu] button")] as HTMLElement[];
      items.find((b) => b.textContent === name)!.click();
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    };
    await open("Files");
    await open("Settings");
    return performance.now() - t0;
  });
  console.log("open windows (ms):", Math.round(ms));
  expect(ms).toBeLessThan(BUDGET.openWindowsMs);
});

test("a folder with 2000 files lists quickly", async ({ page }) => {
  await installMock(page, { ...unlocked, fileCount: 2000 });
  await page.goto("/");
  await page.getByTestId("start").click();
  const t0 = Date.now();
  await page.getByTestId("start-menu").getByRole("menuitem", { name: "Files" }).click();
  await expect(page.getByTestId("files-list").locator("li")).toHaveCount(2000);
  const ms = Date.now() - t0;
  console.log("2000 entries (ms):", ms);
  expect(ms).toBeLessThan(BUDGET.bigListMs);
});
