/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { installMock, type MockOptions } from "./mock";

async function open(page: Page, o: MockOptions = {}) {
  await installMock(page, o);
  await page.goto("/");
}

const start = (p: Page) => p.getByTestId("start");
const menuItem = (p: Page, name: string) => p.getByTestId("start-menu").getByRole("menuitem", { name });

test.describe("first run (standard edition)", () => {
  test("terms -> encryption setup -> recovery key -> desktop", async ({ page }) => {
    await open(page);
    await expect(page.getByRole("heading", { name: /Welcome to Pocketop/ })).toBeVisible();
    await expect(page.getByText(/provided as is/)).toBeVisible();
    await page.getByTestId("accept-terms").click();

    await expect(page.getByRole("heading", { name: "Protect your workspace" })).toBeVisible();
    await expect(page.getByText(/cannot be recovered by anyone/)).toBeVisible();
    await page.getByLabel(/^Password/).fill("a-good-password");
    await page.getByLabel("Repeat password").fill("a-good-password");
    await page.getByTestId("create-vault").click();

    await expect(page.getByTestId("recovery-key")).toContainText("AAAAAAAA-BBBBBBBB");
    const cont = page.getByTestId("recovery-continue");
    await expect(cont).toBeDisabled();
    await page.getByLabel(/I have saved my recovery key/).check();
    await cont.click();
    await expect(start(page)).toBeVisible();
  });

  test("setup rejects mismatched and short passwords", async ({ page }) => {
    await open(page, { termsAccepted: true });
    await page.getByLabel(/^Password/).fill("a-good-password");
    await page.getByLabel("Repeat password").fill("different");
    await page.getByTestId("create-vault").click();
    await expect(page.getByTestId("gate-error")).toHaveText(/do not match/);

    await page.getByLabel(/^Password/).fill("short");
    await page.getByLabel("Repeat password").fill("short");
    await page.getByTestId("create-vault").click();
    await expect(page.getByTestId("gate-error")).toHaveText(/at least 8/);
    await expect(start(page)).toHaveCount(0);
  });

  test("nothing is usable until encryption is set up", async ({ page }) => {
    await open(page, { termsAccepted: true });
    await expect(page.getByRole("heading", { name: "Protect your workspace" })).toBeVisible();
    await expect(start(page)).toHaveCount(0);
  });
});

test.describe("unlock", () => {
  const locked = { termsAccepted: true, vaultExists: true, password: "right-password" };

  test("wrong password shows an error, right password opens the desktop", async ({ page }) => {
    await open(page, locked);
    await page.getByLabel("Password").fill("nope-nope");
    await page.getByTestId("unlock").click();
    await expect(page.getByTestId("gate-error")).toHaveText(/not correct/);
    await page.getByLabel("Password").fill("right-password");
    await page.getByTestId("unlock").click();
    await expect(start(page)).toBeVisible();
  });

  test("recovery key unlocks", async ({ page }) => {
    await open(page, locked);
    await page.getByRole("button", { name: "Use recovery key instead" }).click();
    await page.getByLabel("Recovery key").fill("AAAAAAAA-BBBBBBBB-CCCCCCCC-DDDDDDDD-EEEEEEEE-FFFFFFFF-00000000-11111111");
    await page.getByTestId("unlock").click();
    await expect(start(page)).toBeVisible();
  });

  test("lock workspace returns to the unlock screen and closes windows", async ({ page }) => {
    await open(page, { ...locked, unlocked: true });
    await start(page).click();
    await menuItem(page, "Files").click();
    await expect(page.locator("[data-win=files]")).toBeVisible();
    await start(page).click();
    await menuItem(page, "Lock workspace").click();
    await expect(page.getByRole("heading", { name: "Unlock your workspace" })).toBeVisible();
    await expect(page.locator("[data-win]")).toHaveCount(0);
  });
});

test.describe("desktop", () => {
  const unlocked: MockOptions = { termsAccepted: true, vaultExists: true, unlocked: true };

  test("developer edition skips encryption entirely", async ({ page }) => {
    await open(page, { edition: "developer", termsAccepted: true });
    await expect(start(page)).toBeVisible();
    await start(page).click();
    await expect(menuItem(page, "Lock workspace")).toHaveCount(0);
  });

  test("files: create folder, open it, add nothing, delete it; viewer opens text", async ({ page }) => {
    await open(page, { ...unlocked, files: { "hello.txt": { isDir: false, size: 5, text: "hello world" } } });
    await start(page).click();
    await menuItem(page, "Files").click();
    await expect(page.getByTestId("files-list")).toContainText("hello.txt");

    await page.getByLabel("New folder name").fill("Docs");
    await page.getByTestId("files-mkdir").click();
    await page.locator('[data-name="Docs"]').click();
    await expect(page.getByTestId("files-path")).toHaveText("/Docs");
    await expect(page.getByTestId("files-list")).toContainText("This folder is empty.");
    await page.getByTestId("files-up").click();
    await page.getByRole("button", { name: "Delete Docs" }).click();
    await expect(page.locator('[data-name="Docs"]')).toHaveCount(0);

    await page.locator('[data-name="hello.txt"]').click();
    await expect(page.getByTestId("viewer")).toContainText("hello world");
  });

  test("files: failed import shows a plain error", async ({ page }) => {
    await open(page, unlocked);
    await start(page).click();
    await menuItem(page, "Files").click();
    await page.getByLabel("File on this computer").fill("C:\\nope.pdf");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.locator("[data-win=files] .error")).toContainText("Could not copy");
  });

  test("windows: open two, minimize and restore from the taskbar", async ({ page }) => {
    await open(page, unlocked);
    await start(page).click();
    await menuItem(page, "Files").click();
    await start(page).click();
    await menuItem(page, "Settings").click();
    await expect(page.getByTestId("task")).toHaveCount(2);

    await page.getByRole("button", { name: "Minimize Settings" }).click();
    await expect(page.locator("[data-win=settings]")).toBeHidden();
    await page.getByTestId("task").and(page.getByLabel("Settings")).click();
    await expect(page.locator("[data-win=settings]")).toBeVisible();
    await page.getByRole("button", { name: "Close Files" }).click();
    await expect(page.getByTestId("task")).toHaveCount(1);
  });

  test("windows can be dragged by the title bar", async ({ page }) => {
    await open(page, unlocked);
    await start(page).click();
    await menuItem(page, "Files").click();
    const win = page.locator("[data-win=files]");
    const before = await win.boundingBox();
    const bar = win.locator(".win-bar");
    const b = (await bar.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + 10);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2 + 160, b.y + 120, { steps: 5 });
    await page.mouse.up();
    const after = await win.boundingBox();
    expect(after!.x).toBeGreaterThan(before!.x + 100);
    expect(after!.y).toBeGreaterThan(before!.y + 60);
  });

  test("external apps launch and disappear from the taskbar when they exit", async ({ page }) => {
    await open(page, { ...unlocked, apps: [{ id: "notes", name: "Notes", exe: "n.exe", args: [] }] });
    await start(page).click();
    await menuItem(page, "Notes").click();
    await expect(page.locator(".task.external")).toHaveAttribute("aria-label", "Notes");
    await page.evaluate(() => (window as any).__mockEmit("app-exited", { pid: 4242, code: 0 }));
    await expect(page.locator(".task.external")).toHaveCount(0);
  });

  test("settings: drive info, thresholds, update toggle, health check", async ({ page }) => {
    await open(page, { ...unlocked, usedPercent: 42 });
    await start(page).click();
    await menuItem(page, "Settings").click();
    await expect(page.getByTestId("space-text")).toContainText("42% used");
    await expect(page.getByTestId("space-usage")).toContainText("Data");
    await page.getByRole("tab", { name: "Notices" }).click();
    await page.getByLabel("Warn at % full").fill("60");
    await page.getByLabel(/Check for new versions/).uncheck();
    await page.getByTestId("save-settings").click();
    await expect(page.getByTestId("settings-msg")).toHaveText("Saved.");
    expect(await page.evaluate(() => (window as any).__mock.settings)).toMatchObject({ warnPercent: 60, updateCheck: false });
    await page.getByRole("tab", { name: "Drive" }).click();
    await page.getByTestId("drive-check").click();
    await expect(page.getByTestId("settings-msg")).toHaveText("Drive check passed.");
  });
});

test.describe("notices", () => {
  const unlocked: MockOptions = { termsAccepted: true, vaultExists: true, unlocked: true };

  test("quiet below 70%", async ({ page }) => {
    await open(page, { ...unlocked, usedPercent: 50 });
    await expect(start(page)).toBeVisible();
    await expect(page.locator(".toast")).toHaveCount(0);
  });

  test("70% shows one dismissible notice and records it", async ({ page }) => {
    await open(page, { ...unlocked, usedPercent: 75 });
    await expect(page.locator(".toast")).toContainText("75% full");
    await page.locator(".toast").getByRole("button", { name: "Dismiss" }).click();
    await expect(page.locator(".toast")).toHaveCount(0);
    expect(await page.evaluate(() => (window as any).__mock.settings.warnShown)).toBe(true);
  });

  test("70% notice is not shown again once seen", async ({ page }) => {
    await open(page, { ...unlocked, usedPercent: 75, warnShown: true });
    await expect(start(page)).toBeVisible();
    await expect(page.locator(".toast")).toHaveCount(0);
  });

  test("90% shows the firmer notice with a path to the space view", async ({ page }) => {
    await open(page, { ...unlocked, usedPercent: 93 });
    await expect(page.locator(".toast")).toContainText("can damage your encrypted data");
    await page.locator(".toast").getByRole("button", { name: "What's using space" }).click();
    await expect(page.locator("[data-win=settings]")).toBeVisible();
  });

  test("update notice appears when GitHub reports a newer release, and never blocks", async ({ page }) => {
    await installMock(page, unlocked);
    await page.route("https://api.github.com/**", (r) =>
      r.fulfill({ json: { tag_name: "v9.9.9", body: "Big changes", html_url: "https://github.com/x/y/releases" } }));
    await page.goto("/");
    await expect(page.locator(".toast")).toContainText("v9.9.9");
    await expect(start(page)).toBeEnabled();
  });

  test("no request is made when the update check is off", async ({ page }) => {
    await installMock(page, { ...unlocked, updateCheck: false });
    let hit = false;
    await page.route("https://api.github.com/**", (r) => ((hit = true), r.abort()));
    await page.goto("/");
    await expect(start(page)).toBeVisible();
    await page.waitForTimeout(500);
    expect(hit).toBe(false);
  });
});

test.describe("accessibility", () => {
  for (const [name, o] of [
    ["terms", {}],
    ["setup", { termsAccepted: true }],
    ["unlock", { termsAccepted: true, vaultExists: true }],
    ["desktop", { termsAccepted: true, vaultExists: true, unlocked: true }],
  ] as [string, MockOptions][]) {
    test(`${name} screen has no serious axe violations`, async ({ page }) => {
      await open(page, o);
      await page.waitForSelector(".gate, .taskbar");
      const r = await new AxeBuilder({ page }).analyze();
      expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
    });
  }

  test("start menu is keyboard operable", async ({ page }) => {
    await open(page, { termsAccepted: true, vaultExists: true, unlocked: true });
    await start(page).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("start-menu")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("start-menu")).toBeHidden();
  });

  test("clicking outside closes the start menu, clicking inside does not", async ({ page }) => {
    await open(page, { termsAccepted: true, vaultExists: true, unlocked: true });
    await start(page).click();
    await page.getByTestId("start-search").click();
    await expect(page.getByTestId("start-menu")).toBeVisible();
    await page.mouse.click(600, 150);
    await expect(page.getByTestId("start-menu")).toBeHidden();
  });

  test("the start logo is painted while the menu is closed", async ({ page }) => {
    await open(page, { termsAccepted: true, vaultExists: true, unlocked: true });
    const fill = await start(page).locator("path").first().evaluate((p) => getComputedStyle(p).fill);
    expect(fill).toMatch(/^url\(/);
    const gradId = (fill.match(/#([\w-]+)/) ?? [])[1]!;
    // The gradient it points to must live inside the visible button, not a hidden menu.
    expect(await start(page).locator(`#${gradId}`).count()).toBe(1);
  });
});
