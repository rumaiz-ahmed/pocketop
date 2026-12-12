/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// Drives the REAL Pocketop exe (real Rust backend, real vault, real files) through WebView2's
// remote-debugging port. Build first: npm run tauri build -- --no-bundle
import { chromium, expect, test, type Page } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const EXE = join(process.cwd(), "src-tauri", "target", "release", "pocketop.exe");
const PORT = 9333;
const SECRET = "the-eagle-flies-at-midnight";

function allFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? allFiles(join(dir, e.name)) : [join(dir, e.name)]));
}

test.skip(!existsSync(EXE), "build the exe first");
test.setTimeout(240_000);

test("real app: setup, store a file, lock wipes the host copy, unlock restores it", async () => {
  const drive = mkdtempSync(join(tmpdir(), "pocketop-e2e-drive-"));
  const hostSecretFile = join(drive, "..", `pocketop-e2e-${Date.now()}.txt`);
  writeFileSync(hostSecretFile, SECRET);
  mkdirSync(join(drive, "Apps"), { recursive: true });
  let child: ChildProcess | undefined;
  try {
    child = spawn(EXE, [], {
      env: { ...process.env, POCKETOP_ROOT: drive, POCKETOP_DEBUG_PORT: String(PORT) },
      stdio: ["ignore", "ignore", "pipe"],
    });
    let stderr = "";
    child.stderr?.on("data", (d) => (stderr += String(d)));
    const wsDir = join(tmpdir(), `pocketop-ws-${child.pid}`);

    let browser;
    for (let i = 0; i < 120 && !browser; i++) {
      // Prefer the port WebView2 itself reports, if it wrote one.
      let port = PORT;
      const wv = join(drive, "Data", ".webview2");
      if (existsSync(wv)) {
        const f = allFiles(wv).find((x) => x.endsWith("DevToolsActivePort"));
        if (f) port = Number(readFileSync(f, "utf8").split(/\r?\n/)[0]) || PORT;
      }
      browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`).catch(() => undefined);
      if (!browser) await new Promise((r) => setTimeout(r, 500));
    }
    if (!browser) {
      const wv = join(drive, "Data", ".webview2");
      console.log("webview2 data folder:", existsSync(wv) ? allFiles(wv).filter((x) => /DevTools|Local State|lockfile/.test(x)).join("\n") : "missing");
      for (const x of existsSync(wv) ? allFiles(wv).filter((y) => y.endsWith("DevToolsActivePort")) : []) console.log(x, readFileSync(x, "utf8"));
    }
    if (!browser && process.platform === "win32") {
      const { execSync } = await import("node:child_process");
      console.log(execSync('tasklist /FI "SESSIONNAME ne Services" /FO CSV /NH', { encoding: "utf8" }).split("\n").filter((l) => /pocketop|webview|msedge/i.test(l)).join("\n"));
    }
    expect(browser, `could not attach to the app's WebView2 (exit=${child.exitCode}, stderr=${stderr.slice(0, 2000)})`).toBeTruthy();
    const context = browser!.contexts()[0];
    const page: Page = context.pages()[0] ?? (await context.waitForEvent("page", { timeout: 60_000 }));
    await page.waitForLoadState("domcontentloaded");

    // First run: terms, then mandatory encryption setup.
    await page.getByTestId("accept-terms").click();
    await page.getByLabel(/^Password/).fill("correct horse battery");
    await page.getByLabel("Repeat password").fill("correct horse battery");
    await page.getByTestId("create-vault").click();
    const recovery = (await page.getByTestId("recovery-key").textContent())!.trim();
    expect(recovery).toMatch(/^([0-9A-F]{8}-){7}[0-9A-F]{8}$/);
    await page.getByLabel(/I have saved my recovery key/).check();
    await page.getByTestId("recovery-continue").click();
    await expect(page.getByTestId("start")).toBeVisible();

    // Put a real file into the workspace and make a folder.
    await page.getByTestId("start").click();
    await page.getByTestId("start-menu").getByRole("menuitem", { name: "Files" }).click();
    await page.getByLabel("File on this computer").fill(hostSecretFile);
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await page.getByLabel("New folder name").fill("Private");
    await page.getByTestId("files-mkdir").click();
    await expect(page.getByTestId("files-list")).toContainText("Private");
    expect(existsSync(wsDir), "decrypted workspace should exist while unlocked").toBe(true);

    // Path traversal from the UI is refused by the backend.
    await page.getByLabel("New folder name").fill("../escape");
    await page.getByTestId("files-mkdir").click();
    await expect(page.locator("[data-win=files] .error")).toContainText("not allowed");

    // Lock: encrypted copy saved, decrypted copy wiped from the host.
    await page.getByTestId("start").click();
    await page.getByTestId("start-menu").getByRole("menuitem", { name: "Lock workspace" }).click();
    await expect(page.getByRole("heading", { name: "Unlock your workspace" })).toBeVisible();
    expect(existsSync(wsDir), "decrypted workspace must be wiped on lock").toBe(false);

    const blobs = allFiles(join(drive, "Data", "vault", "blobs"));
    expect(blobs.length).toBeGreaterThanOrEqual(2);
    for (const f of allFiles(join(drive, "Data", "vault"))) {
      const text = readFileSync(f).toString("latin1");
      expect(text).not.toContain(SECRET);
      expect(text).not.toContain("Private");
    }

    // Wrong password is refused; recovery key works.
    await page.getByLabel("Password").fill("wrong wrong wrong");
    await page.getByTestId("unlock").click();
    await expect(page.getByTestId("gate-error")).toContainText("not correct");
    await page.getByRole("button", { name: "Use recovery key instead" }).click();
    await page.getByLabel("Recovery key").fill(recovery);
    await page.getByTestId("unlock").click();
    await expect(page.getByTestId("start")).toBeVisible();

    // Data is back, and the viewer can read it.
    await page.getByTestId("start").click();
    await page.getByTestId("start-menu").getByRole("menuitem", { name: "Files" }).click();
    await expect(page.getByTestId("files-list")).toContainText("Private");
    await page.locator(`[data-name$=".txt"]`).click();
    await expect(page.getByTestId("viewer")).toContainText(SECRET);

    // WebView2 profile stayed on the drive.
    expect(existsSync(join(drive, "Data", ".webview2"))).toBe(true);
    await browser!.close();
  } finally {
    child?.kill();
    await new Promise((r) => setTimeout(r, 800));
    try {
      rmSync(drive, { recursive: true, force: true, maxRetries: 20, retryDelay: 500 });
    } catch {
      // WebView2 helper processes can outlive the app for a moment; a leftover temp folder is not a failure.
    }
    rmSync(hostSecretFile, { force: true });
  }
});
