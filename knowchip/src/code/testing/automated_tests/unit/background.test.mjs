import test from "node:test";
import assert from "node:assert/strict";
import { installChrome, source, cookie } from "../helpers/chrome.mjs";

const { api, state, calls } = installChrome();
const realInterval = globalThis.setInterval;

globalThis.setInterval = (...args) => {
  const handle = realInterval(...args);
  handle.unref();
  return handle;
};

try {
  await import(source("background/background.js"));
} finally {
  globalThis.setInterval = realInterval;
}

const listener = [...api.runtime.onMessage.listeners][0];

function message(payload, sender = {}) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(Error(`No response to ${payload.type}`)),
      1000,
    );
    const keep = listener(payload, sender, (result) => {
      clearTimeout(timer);
      resolve(result);
    });
    if (keep !== true) {
      clearTimeout(timer);
      resolve(undefined);
    }
  });
}

test("first install enables third-party protection, later install respects off setting", async () => {
  await api.runtime.onInstalled.emit();
  assert.equal(api.storage.local.data.blockThirdParty, true);
  await api.storage.local.set({ blockThirdParty: false });
  const count = calls.privacy.length;
  await api.runtime.onInstalled.emit();
  assert.equal(api.storage.local.data.blockThirdParty, false);
  assert.equal(calls.privacy.length, count);
});

test("runtime messages approve deletion until rate limit", async () => {
  for (let i = 0; i < 10; i++)
    assert.deepEqual(
      await message({ type: "REQUEST_DELETION_APPROVAL", key: "message-key" }),
      { success: true },
    );
  assert.deepEqual(
    await message({ type: "REQUEST_DELETION_APPROVAL", key: "message-key" }),
    { success: false },
  );
});

test("runtime receives deleted trackers, counts bad entries and returns bin status", async () => {
  assert.deepEqual(
    await message({
      type: "DELETED_TRACKERS_TO_EXTENSION",
      trackers: [{ key: "binned", value: "x", storeType: false }, null],
    }),
    { success: false, failCount: 1 },
  );
  assert.deepEqual(
    await message({ type: "CHECK_TRACKER_TO_EXTENSION", key: "binned" }),
    { status: 1 },
  );
  assert.deepEqual(
    await message({ type: "CHECK_TRACKER_TO_EXTENSION", key: "unknown" }),
    { status: 0 },
  );
  await api.storage.local.set({ blacklist: [["blocked", false]] });
  assert.deepEqual(
    await message({
      type: "CHECK_TRACKER_TO_EXTENSION",
      key: "blocked-suffix",
    }),
    { status: 2 },
  );
});

test("tracking graph messages return only requested tab state", async () => {
  const chain = { site: "publisher.test", chains: [], leaks: [], sent: [] };
  await api.storage.session.set({
    chains_7: chain,
    chains_8: { site: "other.test" },
  });
  assert.deepEqual(await message({ type: "GET_TRACKING_CHAINS", tabId: 7 }), {
    chains_7: chain,
  });
});

test("third-party privacy messages work for extension and ignore webpage sender", async () => {
  assert.deepEqual(
    await message({ type: "SET_BLOCK_THIRD_PARTY", block: false }),
    { success: true },
  );
  assert.deepEqual(await message({ type: "GET_BLOCK_THIRD_PARTY" }), {
    block: false,
  });
  assert.equal(
    await message(
      { type: "SET_BLOCK_THIRD_PARTY", block: true },
      { tab: { id: 7 } },
    ),
    undefined,
  );
  assert.equal(
    await message({ type: "GET_BLOCK_THIRD_PARTY" }, { tab: { id: 7 } }),
    undefined,
  );
  assert.equal(api.storage.local.data.blockThirdParty, false);
});

test("suspicious tracker message adds substring blacklist entry", async () => {
  await message({ type: "BLACKLIST_TRACKER_TO_EXTENSION", key: "suspicious" });
  await new Promise((r) => setImmediate(r));
  assert.ok(
    api.storage.local.data.blacklist.some(
      ([key, exact]) => key === "suspicious" && !exact,
    ),
  );
});

test("unknown message is ignored", async () =>
  assert.equal(await message({ type: "UNKNOWN" }), undefined));

test("tab update injects communication bridge, MAIN bundle, banner function and increments stats", async () => {
  calls.scripts.length = 0;
  state.scriptResults = [{ result: { success: true, attempts: 2 } }];
  await api.storage.local.set({ bannerDeclined: 5, bannerAttempts: 9 });
  await api.tabs.onUpdated.emit(7, { status: "complete" }, state.tab);
  assert.equal(calls.scripts.length, 3);
  assert.equal(calls.scripts[0].world, "ISOLATED");
  assert.equal(calls.scripts[1].world, "MAIN");
  assert.deepEqual(calls.scripts[1].files, ["injected.js"]);
  assert.equal(calls.scripts[2].target.allFrames, true);
  assert.equal(api.storage.local.data.bannerDeclined, 6);
  assert.equal(api.storage.local.data.bannerAttempts, 11);
});
