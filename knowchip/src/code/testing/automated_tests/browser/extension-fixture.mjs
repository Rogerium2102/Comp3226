import { test as base, expect } from "@playwright/test";
import { mkdtemp, rm, readFile, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const defaultBuild = fileURLToPath(
  new URL("../../../../../build/", import.meta.url)
);

export const publisher = "http://publisher.test:18765";
export const tracker = "http://tracker.test:18765";

export const test = base.extend({
  extension: async ({ playwright, headless }, use) => {
    const build = resolve(
      process.env.KNOWCHIP_BUILD || defaultBuild
    );

    const manifest = JSON.parse(
      await readFile(join(build, "manifest.json"), "utf8")
    );

    if (manifest.manifest_version !== 3) {
      throw Error(
        "Expected Manifest V3 extension; rebuild Knowchip first"
      );
    }

    await access(join(build, manifest.background.service_worker));

    const profile = await mkdtemp(
      join(tmpdir(), "knowchip-test-")
    );

    let context;

    try {
      context = await playwright.chromium.launchPersistentContext(
        profile,
        {
          channel: "chromium",
          headless,
          viewport: {
            width: 800,
            height: 750
          },
          args: [
            `--disable-extensions-except=${build}`,
            `--load-extension=${build}`,
            "--host-resolver-rules=MAP *.test 127.0.0.1",
            "--no-proxy-server"
          ],
          ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
            ? {
              executablePath:
                process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
            }
            : {})
        }
      );

      const worker =
        context.serviceWorkers()[0] ??
        (await context.waitForEvent("serviceworker", {
          timeout: 15000
        }));

      const id = new URL(worker.url()).host;
      await expect.poll(() =>
        worker.evaluate(async () => {
          const x = await chrome.storage.local.get(
            "blockThirdParty"
          );

          return typeof x.blockThirdParty;
        })
      ).toBe("boolean");

      const popup = await context.newPage();

      await popup.goto(
        `chrome-extension://${id}/${manifest.action.default_popup}`
      );

      const call = (msg) =>
        popup.evaluate(
          (m) => chrome.runtime.sendMessage(m),
          msg
        );

      await call({
        type: "SET_BLOCK_THIRD_PARTY",
        block: false
      });

      const site = await context.newPage();

      const seed = async (details) =>
        worker.evaluate(
          (q) => chrome.cookies.set(q),
          details
        );

      const cookies = () =>
        worker.evaluate(() => chrome.cookies.getAll({}));

      const local = (key) =>
        worker.evaluate(
          (k) => chrome.storage.local.get(k),
          key
        );

      const session = (key) =>
        worker.evaluate(
          (k) => chrome.storage.session.get(k),
          key
        );

      await use({
        context,
        worker,
        popup,
        site,
        call,
        seed,
        cookies,
        local,
        session,
        id
      });

    } finally {
      try {
        await context?.close();
      } finally {
        await rm(profile, {
          recursive: true,
          force: true,
          maxRetries: 3
        });
      }
    }
  }
});

export { expect };

export const openCookies = async (p) => {
  await p
    .getByText("Detailed report:", { exact: true })
    .locator("..")
    .getByRole("button")
    .click();

  await expect(
    p.getByRole("heading", { name: "Your Cookies" })
  ).toBeVisible();
};

export const openDeleted = async (p) => {
  await p
    .getByText("Deleted Cookies:", { exact: true })
    .locator("..")
    .getByRole("button")
    .click();

  await expect(
    p.getByRole("heading", { name: "Deleted Cookies" })
  ).toBeVisible();
};


export const back = async (p) =>
  p.locator("button")
    .filter({
      has: p.locator("svg.lucide-arrow-left")
    })
    .click();

export const row = (p, name) =>
  p.getByRole("row")
    .filter({
      has: p.getByRole("cell", {
        name,
        exact: true
      })
    });

export const seedCookie = (extension, name, extra = {}) =>
  extension.seed({
    url: publisher + "/",
    name,
    value: "dummy-" + name,
    path: "/",
    expirationDate: Date.now() / 1000 + 3600,
    ...extra
  });