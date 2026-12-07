const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { _electron: electron } = require("playwright-core");

async function main() {
  const root = path.resolve(__dirname, "..");
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), "mint-penguin-test-"));
  const screenshotPath = path.join(root, "preview-app.png");
  const packagedExecutable = process.env.PACKAGED_EXE
    ? path.resolve(process.env.PACKAGED_EXE)
    : null;
  const pageErrors = [];
  let electronApp;

  try {
    electronApp = await electron.launch({
      ...(packagedExecutable
        ? { executablePath: packagedExecutable, args: [] }
        : { args: [root] }),
      env: {
        ...process.env,
        MINT_PENGUIN_USER_DATA: userData,
        ELECTRON_DISABLE_SECURITY_WARNINGS: "true",
      },
      timeout: 30_000,
    });
    const page = await electronApp.firstWindow();
    page.on("pageerror", (error) => pageErrors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") pageErrors.push(message.text());
    });

    await page.waitForLoadState("domcontentloaded");
    await page.locator("#petImage").waitFor({ state: "visible" });
    await page.waitForFunction(
      () => document.querySelector("#petImage")?.naturalWidth > 0,
      null,
      { timeout: 10_000 },
    );
    await page.waitForTimeout(900);

    const windowState = await electronApp.evaluate(({ BrowserWindow }) => {
      const window = BrowserWindow.getAllWindows()[0];
      return {
        visible: window.isVisible(),
        alwaysOnTop: window.isAlwaysOnTop(),
        transparent: window.isVisible() && !window.isFullScreen(),
        size: window.getSize(),
      };
    });
    assert.equal(windowState.visible, true);
    assert.equal(windowState.alwaysOnTop, true);
    assert.ok(windowState.size[0] <= 420);
    assert.ok(windowState.size[1] <= 560);

    const initial = await page.evaluate(() => ({
      coins: Number(document.querySelector("#coinValue").textContent),
      panelHidden: document.querySelector("#petPanel").hidden,
      title: document.title,
    }));
    assert.equal(initial.panelHidden, true);
    assert.equal(initial.coins, 30);
    assert.match(initial.title, /小团/);

    await page.locator("#petStage").click({ position: { x: 160, y: 210 } });
    await page.waitForTimeout(250);
    const bubbleVisible = await page.locator("#speechBubble").isVisible();
    assert.equal(bubbleVisible, true);

    await page.evaluate(() =>
      document
        .querySelector('#actionRail [data-action="open-panel"]')
        .click(),
    );
    await page.locator("#petPanel").waitFor({ state: "visible" });

    const hungerBefore = await page
      .locator('.stat-row[data-stat="hunger"] > b')
      .textContent();
    await page.evaluate(() =>
      document
        .querySelector('#petPanel [data-action="feed"]')
        .click(),
    );
    await page.locator("#foodPopover").waitFor({ state: "visible" });
    await page.locator('[data-food="fish"]').click();
    await page.waitForTimeout(250);

    const afterFeed = await page.evaluate(() => ({
      coins: Number(document.querySelector("#coinValue").textContent),
      hunger: Number(
        document.querySelector('.stat-row[data-stat="hunger"] > b').textContent,
      ),
    }));
    assert.equal(afterFeed.coins, 27);
    assert.ok(afterFeed.hunger > Number(hungerBefore));

    await page.evaluate(() =>
      document
        .querySelector('#actionRail [data-action="open-panel"]')
        .click(),
    );
    await page.locator("#petPanel").waitFor({ state: "visible" });
    await page.locator('[data-panel-view="appearance"]').click();
    await page.locator("#appearanceView").waitFor({ state: "visible" });
    await page.locator("#petSizeRange").evaluate((input) => {
      input.value = "170";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await page.locator("#uiScaleRange").evaluate((input) => {
      input.value = "0.8";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await page.waitForTimeout(500);
    const resizedWindow = await electronApp.evaluate(({ BrowserWindow }) => {
      return BrowserWindow.getAllWindows()[0].getSize();
    });
    assert.ok(resizedWindow[0] < windowState.size[0]);
    assert.ok(resizedWindow[1] < windowState.size[1]);

    await page.locator('[data-panel-view="settings"]').click();
    await page.locator("#settingsView").waitFor({ state: "visible" });
    const toggle = page.locator('[data-setting="wanderEnabled"] .toggle');
    const toggleBefore = await toggle.getAttribute("aria-checked");
    await page.locator('[data-setting="wanderEnabled"]').click();
    await page.waitForFunction(
      (before) =>
        document
          .querySelector('[data-setting="wanderEnabled"] .toggle')
          .getAttribute("aria-checked") !== before,
      toggleBefore,
    );

    await page.reload();
    await page.waitForLoadState("domcontentloaded");
    await page.waitForFunction(
      () => document.querySelector("#petImage")?.naturalWidth > 0,
    );
    const persistedCoins = await page.evaluate(() =>
      Number(document.querySelector("#coinValue").textContent),
    );
    const persistedAppearance = await page.evaluate(() =>
      window.desktopPet.getSettings(),
    );
    assert.equal(persistedCoins, 27);
    assert.equal(persistedAppearance.petSize, 170);
    assert.equal(persistedAppearance.uiScale, 0.8);

    await page.evaluate(() =>
      document
        .querySelector('#actionRail [data-action="open-panel"]')
        .click(),
    );
    await page.locator("#petPanel").waitFor({ state: "visible" });
    await page.waitForTimeout(300);
    const panelBounds = await page.locator("#petPanel").boundingBox();
    assert.ok(panelBounds);
    assert.ok(panelBounds.x >= 0 && panelBounds.y >= 0);
    const finalWindowSize = await electronApp.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].getSize(),
    );
    assert.ok(panelBounds.x + panelBounds.width <= finalWindowSize[0] + 1);
    assert.ok(panelBounds.y + panelBounds.height <= finalWindowSize[1] + 1);
    await page.screenshot({
      path: screenshotPath,
      omitBackground: true,
    });

    assert.deepEqual(pageErrors, []);
    console.log(
      JSON.stringify(
        {
          status: "ok",
          window: windowState,
          interactionBubble: bubbleVisible,
          coinsAfterFeed: afterFeed.coins,
          persistence: "ok",
          screenshot: screenshotPath,
          pageErrors,
        },
        null,
        2,
      ),
    );
  } finally {
    if (electronApp) await electronApp.close();
    await fs.rm(userData, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
