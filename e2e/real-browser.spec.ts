/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// Drives the REAL Pocketop exe and its own browser: opens the browser window, types an address,
// and checks that the page loads in a tab. A tiny local web server stands in for the internet.
import { chromium, expect, test, type Page } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

const EXE = process.env.POCKETOP_EXE ?? join(process.cwd(), "src-tauri", "target", "release", "pocketop.exe");
const PORT = 9334;
const WEB_PORT = 9335;

test.skip(!existsSync(EXE), "build the exe first");
test.setTimeout(240_000);

async function waitForPage(browser: Awaited<ReturnType<typeof chromium.connectOverCDP>>, match: (url: string) => boolean): Promise<Page> {
  for (let i = 0; i < 120; i++) {
    for (const ctx of browser.contexts()) for (const p of ctx.pages()) if (match(p.url())) return p;
    await new Promise((r) => setTimeout(r, 500));
  }
  const seen = browser.contexts().flatMap((c) => c.pages().map((p) => p.url()));
  throw new Error(`page did not appear; pages seen: ${JSON.stringify(seen)}`);
}

test("real app: the Pocketop browser opens a tab and loads a page", async () => {
  const drive = mkdtempSync(join(tmpdir(), "pocketop-e2e-browser-"));
  const web = createServer((_req, res) => {
    res.setHeader("content-type", "text/html");
    res.end("<title>Local test page</title><h1>hello from the local server</h1>");
  }).listen(WEB_PORT, "127.0.0.1");
  let child: ChildProcess | undefined;
  try {
    child = spawn(EXE, [], {
      env: { ...process.env, POCKETOP_ROOT: drive, POCKETOP_EDITION: "developer", POCKETOP_DEBUG_PORT: String(PORT) },
      stdio: "ignore",
    });
    let browser;
    for (let i = 0; i < 120 && !browser; i++) {
      browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`).catch(() => undefined);
      if (!browser) await new Promise((r) => setTimeout(r, 500));
    }
    expect(browser, "could not attach to the app's WebView2").toBeTruthy();
    const shell = await waitForPage(browser!, (u) => u.includes("localhost"));
    await shell.getByTestId("accept-terms").click();
    await shell.getByTestId("start").click();
    await shell.getByTestId("start-menu").getByRole("menuitem", { name: "Browser" }).click();

    // The browser is a window inside the desktop: its toolbar lives in the shell page itself.
    const ui = shell;
    await expect(ui.locator('[data-win="browser"]')).toBeVisible();
    await expect(ui.locator(".btab")).toHaveCount(1, { timeout: 30_000 });
    const address = ui.getByTestId("address");
    await address.fill(`http://127.0.0.1:${WEB_PORT}/`);
    await address.press("Enter");

    const tab = await waitForPage(browser!, (u) => u.startsWith(`http://127.0.0.1:${WEB_PORT}`));
    await expect(tab.locator("h1")).toHaveText("hello from the local server");
    // The toolbar shows the page title on the tab.
    await expect(ui.locator(".btab.active")).toContainText("Local test page");

    // Anything that is not http(s) is refused and shown as a plain message.
    await address.fill("file:///C:/Windows/win.ini");
    await address.press("Enter");
    await expect(ui.getByRole("alert")).toContainText("Only web addresses");

    // A second tab, then closing it.
    await ui.getByTestId("new-tab").click();
    await expect(ui.locator(".btab")).toHaveCount(2);
    await ui.getByRole("button", { name: /Close tab/ }).last().click();
    await expect(ui.locator(".btab")).toHaveCount(1);
    await browser!.close();
  } finally {
    child?.kill();
    web.close();
    await new Promise((r) => setTimeout(r, 800));
    try {
      rmSync(drive, { recursive: true, force: true, maxRetries: 20, retryDelay: 500 });
    } catch {
      // WebView2 helper processes can outlive the app for a moment; a leftover temp folder is not a failure.
    }
  }
});
