import test from "node:test";
import assert from "node:assert/strict";
import {
  installChrome,
  source,
  memoryStorage,
  windowEvents,
} from "../helpers/chrome.mjs";

const { api, state, calls } = installChrome();
const main = await import(source("deletion/deleterInMainWrld.js"));
const tabs = await import(source("background/tabWorker.js"));
const session = await import(source("Storage/SessionHandler.js"));

test("exact tracker purge preserves similarly named items and forwards original data", () => {
  const w = windowEvents();
  let event;
  w.addEventListener("DELETED_TRACKERS_TO_ISOLATED", (e) => (event = e.detail));
  const s = memoryStorage({ tracker: "old", tracker2: "other", theme: "dark" });
  const localBin = [];
  assert.equal(main.purgeTracker(localBin, s, false, "tracker", true), true);
  assert.equal(s.getItem("tracker"), null);
  assert.equal(s.getItem("tracker2"), "other");
  assert.deepEqual(event, {
    trackers: [{ key: "tracker", value: "old", storeType: false }],
  });
});

test("substring purge deletes all matches, handles empty values and leaves unrelated keys", () => {
  const w = windowEvents();
  let event;
  w.addEventListener("DELETED_TRACKERS_TO_ISOLATED", (e) => (event = e.detail));
  const s = memoryStorage({ track_a: "", track_b: "two", theme: "dark" });
  const localBin = [];
  assert.equal(main.purgeTracker(localBin, s, true, "track", false), true);
  assert.equal(s.length, 1);
  assert.equal(s.getItem("theme"), "dark");
  assert.deepEqual(event.trackers, [
    { key: "track_a", value: "", storeType: true },
    { key: "track_b", value: "two", storeType: true },
  ]);
});
test("invalid or absent tracker purge returns false; bin=false sends no event", () => {
  const w = windowEvents();
  let count = 0;
  w.addEventListener("DELETED_TRACKERS_TO_ISOLATED", () => count++);
  const s = memoryStorage({ a: "1" });
  const localBin = [];
  assert.equal(main.purgeTracker(localBin, null, false, "a"), false);
  assert.equal(main.purgeTracker(localBin, s, false, "missing", true), false);
  assert.equal(main.purgeTracker(localBin, s, false, "a", true, false), true);
  assert.equal(count, 0);
});
/*
 * Commented out as this tests an internal pipeline that has been depreciated
for (const status of [0, 1, 2, -1, 99])
  test(`scanTracker with storage handles status ${status}`, async () => {
    const w = windowEvents();
    let binned = 0;
    w.addEventListener("DELETED_TRACKERS_TO_ISOLATED", () => binned++);
    w.addEventListener("CHECK_TRACKER_TO_ISOLATED", (e) => {
      w.dispatchEvent(
        new CustomEvent("BLACKLIST_STATUS_TO_MAIN", {
          detail: { key: "wrong", status: 2 },
        }),
      );
      w.dispatchEvent(
        new CustomEvent("BLACKLIST_STATUS_TO_MAIN", {
          detail: { key: e.detail.key, status },
        }),
      );
    });
    const s = memoryStorage({ tracker: "x", theme: "dark" });
    assert.equal(
      await main.scanTracker("tracker", s, true),
      [1, 2].includes(status),
    );
    assert.equal(s.getItem("tracker"), [1, 2].includes(status) ? null : "x");
    assert.equal(binned, status === 2 ? 1 : 0);
    assert.equal(s.getItem("theme"), "dark");
  });
for (const status of [0, 1, 2, -1])
  test(`scanTracker without storage handles status ${status}`, async () => {
    const w = windowEvents();
    w.addEventListener("CHECK_TRACKER_TO_ISOLATED", (e) =>
      w.dispatchEvent(
        new CustomEvent("BLACKLIST_STATUS_TO_MAIN", {
          detail: { key: e.detail.key, status },
        }),
      ),
    );
    assert.equal(await main.scanTracker("x"), status === 1 || status === 2);
  });
*/
test("tab injection validates ID and forwards target, frames and world", async () => {
  calls.scripts.length = 0;
  const fn = () => 1;
  assert.equal(await tabs.insertScriptInATab(-1, true, fn), null);
  assert.equal(
    await tabs.insertFileInATab(undefined, false, ["injected.js"]),
    null,
  );
  assert.equal(calls.scripts.length, 0);
  await tabs.insertScriptInATab(7, true, fn, "MAIN");
  assert.deepEqual(calls.scripts[0], {
    target: { tabId: 7, allFrames: true },
    func: fn,
    world: "MAIN",
  });
  await tabs.insertFileInCurrentTab(false, ["injected.js"], "MAIN");
  assert.deepEqual(calls.scripts[1], {
    target: { tabId: 7, allFrames: false },
    files: ["injected.js"],
    world: "MAIN",
  });
});

test("current page rejects non-HTTP tabs; returns injected result on valid tab", async () => {
  state.tab = { id: 7, url: "chrome://settings" };
  assert.equal(await tabs.getCurrentPage(), null);
  state.tab = { id: 7, url: "https://publisher.test" };
  const page = {
    title: "Fixture",
    url: state.tab.url,
    headings: ["Welcome"],
    html: "<html></html>",
  };
  state.scriptResults = [{ result: page }];
  assert.deepEqual(await tabs.getCurrentPage(), page);
});

test("auto-reject aggregates success and attempt counts across frames", async () => {
  state.scriptResults = [
    { result: { success: false, attempts: 3 } },
    { result: { success: true, attempts: 1 } },
  ];
  assert.deepEqual(await tabs.insertAutoRejectScript(), {
    success: true,
    attempts: 4,
  });
  state.scriptResults = [];
  assert.deepEqual(await tabs.insertAutoRejectScript(), {
    success: false,
    attempts: 0,
  });
});

test("tab storage returns all accessible tab results and skips injection errors", async () => {
  state.tabs = [
    { id: 7, url: "https://publisher.test" },
    { id: 8, url: "https://tracker.test" },
  ];
  const original = api.scripting.executeScript;
  api.scripting.executeScript = async (q) => {
    if (q.target.tabId === 8) throw Error("denied");
    return [
      {
        result: {
          localStorage: { theme: "dark" },
          sessionStorage: { cart: "2" },
        },
      },
    ];
  };
  try {
    assert.deepEqual(await session.getAllStorageFromTabs(), {
      "https://publisher.test": {
        localStorage: { theme: "dark" },
        sessionStorage: { cart: "2" },
      },
    });
  } finally {
    api.scripting.executeScript = original;
    delete state.tabs;
  }
});



