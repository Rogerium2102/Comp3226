import test from "node:test";
import assert from "node:assert/strict";
import { source } from "../helpers/chrome.mjs";

const { runBannerHandler } = await import(source("banner/BannerHandler.js"));
function fixture(
  specs,
  context = "This website uses cookies for analytics and privacy preferences.",
) {
  const clicks = [];
  const body = { innerText: context };
  const parent = { innerText: context, parentNode: body };
  const buttons = specs.map((s, i) => ({
    id: s.id ?? `button${i}`,
    textContent: s.text,
    checkVisibility() {
      return this.visible;
    },
    visible: s.visible ?? true,
    parentElement: s.outside ? body : parent,
    click() {
      clicks.push(s.text);
      if (!s.repeat) this.visible = false;
      if (s.onClick) s.onClick(buttons);
    },
  }));
  globalThis.document = {
    body,
    querySelectorAll: (s) => (s === "*" ? buttons : buttons),
  };
  globalThis.window = {};
  window.self = window.top = window;
  return { clicks, buttons };
}

test("banner selects visible rejection over acceptance and payment", async () => {
  const f = fixture([
    { text: "Accept all" },
    { text: "Reject all" },
    { text: "Pay subscription" },
  ]);
  await runBannerHandler();
  assert.deepEqual(f.clicks, ["Reject all"]);
});

test("hidden rejection not clicked; acceptance and paywall are left untouched", async () => {
  const f = fixture([
    { text: "Reject all", visible: false },
    { text: "Accept all" },
    { text: "Pay for privacy" },
  ]);
  await runBannerHandler();
  assert.deepEqual(f.clicks, []);
});

test("multi-step options then save preferences", async () => {
  const f = fixture([
    {
      text: "Options",
      onClick: (bs) => {
        bs[1].visible = true;
      },
    },
    { text: "Save preferences", visible: false },
    { text: "Accept all" },
  ]);
  await runBannerHandler();
  assert.deepEqual(f.clicks, ["Options", "Save preferences"]);
});

test("attempt limit stops stuck controls after three clicks", async () => {
  const f = fixture([{ text: "Reject all", repeat: true }]);
  assert.deepEqual(await runBannerHandler(), { success: false, attempts: 3 });
  assert.equal(f.clicks.length, 3);
});

