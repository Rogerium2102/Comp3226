import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { installChrome, cookie, source } from "../helpers/chrome.mjs";

const { api, state, calls } = installChrome();
const del = await import(source("deletion/deleterInExtWrld.js"));
const bin = await import(source("deletion/recyclingBin.js"));

beforeEach(async () => {
  state.cookies = [];
  state.failRemove =
    state.failSet =
    state.failStorage =
    state.failMessage =
    false;
  state.tab = { id: 7, url: "https://publisher.test/" };
  state.messageResponse = { success: true };
  for (const a of Object.values(calls)) a.length = 0;
  await api.storage.local.set({
    deleteBin: [],
    wipeBin: [],
    trackerBin: [],
    blacklist: [],
    limiterSize: 0,
  });
});

test("URL generation respects secure, leading dot and path", () => {
  assert.equal(
    bin.getURL(cookie({ domain: ".publisher.test", path: "account" })),
    "https://publisher.test/account",
  );
  assert.equal(bin.getURL(cookie({ secure: false })), "http://publisher.test/");
  assert.equal(
    bin.getURL({ url: "https://explicit.test/" }),
    "https://explicit.test/",
  );
});
for (const field of ["secure", "domain", "path"])
  test(`URL rejects absent ${field}`, () => {
    const c = cookie();
    delete c[field];
    assert.throws(() => bin.getURL(c), TypeError);
  });

test("cleanCookie strips read-only fields and unspecified SameSite, retains writable fields", () => {
  const c = cookie({ sameSite: "unspecified", id: 3 });
  bin.getURL(c);
  assert.equal(bin.cleanCookie(c), true);
  for (const k of ["domain", "hostOnly", "session", "id", "sameSite"])
    assert.equal(Object.hasOwn(c, k), false);
  assert.equal(c.httpOnly, true);
  assert.equal(c.value, "dummy-value-123");
  assert.equal(c.url, "https://publisher.test/");
});

test("cleanCookie retains domain for domain cookie and explicit SameSite", () => {
  const c = cookie({
    hostOnly: false,
    domain: ".publisher.test",
    sameSite: "strict",
  });
  bin.cleanCookie(c);
  assert.equal(c.domain, ".publisher.test");
  assert.equal(c.sameSite, "strict");
});

test("single purge removes correct cookie and stores original in delete bin", async () => {
  const c = cookie({ name: "single", path: "/a" });
  state.cookies = [c, cookie({ name: "single", path: "/b" })];
  assert.equal(await del.purgeCookie(c), true);
  assert.equal(state.cookies.length, 1);
  assert.equal(state.cookies[0].path, "/b");
  assert.equal((await bin.getDeleted())[0].value, c.value);
  assert.deepEqual(calls.remove[0], {
    name: "single",
    url: "https://publisher.test/a",
    storeId: "0",
  });
});

test("partitioned deletion passes partition and store identity", async () => {
  const c = cookie({
    name: "chips",
    storeId: "1",
    partitionKey: {
      topLevelSite: "https://publisher.test",
      hasCrossSiteAncestor: true,
    },
  });
  state.cookies = [
    c,
    cookie({
      name: "chips",
      storeId: "1",
      partitionKey: {
        topLevelSite: "https://other.test",
        hasCrossSiteAncestor: true,
      },
    }),
  ];
  assert.equal(await del.purgeCookie(c), true);
  assert.equal(state.cookies.length, 1);
  assert.deepEqual(calls.remove[0].partitionKey, c.partitionKey);
  assert.equal(calls.remove[0].storeId, "1");
});

test("missing cookie returns false and does not populate bin", async () => {
  assert.equal(await del.purgeCookie(cookie({ name: "missing" })), false);
  assert.equal(await bin.binSize(true), 0);
});

test("remove rejection returns false and does not populate bin", async () => {
  state.failRemove = true;
  assert.equal(await del.purgeCookie(cookie({ name: "denied" })), false);
  assert.equal(await bin.binSize(true), 0);
});

test("invalid deletion input returns false", async () => {
  assert.equal(await del.purgeCookie(null), false);
  assert.equal(calls.remove.length, 0);
});

test("batch purge removes all targets and preserves unrelated cookies", async () => {
  const targets = [cookie({ name: "batch-a" }), cookie({ name: "batch-b" })];
  state.cookies = [...targets, cookie({ name: "keep" })];
  assert.equal(await del.purgeCookies(targets), true);
  assert.deepEqual(
    state.cookies.map((c) => c.name),
    ["keep"],
  );
  assert.equal(await bin.binSize(true), 2);
});

test("mixed batch reports failure but removes valid target", async () => {
  const c = cookie({ name: "valid-batch" });
  state.cookies = [c];
  assert.equal(
    await del.purgeCookies([c, cookie({ name: "absent-batch" })]),
    false,
  );
  assert.equal(state.cookies.length, 0);
});

test("empty batch is successful no-op; malformed batch fails", async () => {
  assert.equal(await del.purgeCookies([]), true);
  assert.equal(await del.purgeCookies(null), false);
  assert.equal(calls.remove.length, 0);
});

test("wipe replaces value with one, preserving original and flags", async () => {
  const c = cookie({ name: "wipe-a" });
  state.cookies = [c];
  assert.equal(await del.wipeCookie(c), true);
  assert.equal(state.cookies[0].value, "1");
  assert.equal(c.value, "dummy-value-123");
  assert.equal((await bin.getWiped())[0].value, c.value);
  assert.equal(calls.set[0].httpOnly, true);
});

test("wipe rejection reports failure and leaves original unchanged", async () => {
  const c = cookie({ name: "wipe-denied" });
  state.cookies = [c];
  state.failSet = true;
  assert.equal(await del.wipeCookie(c), false);
  assert.equal(state.cookies[0].value, c.value);
  assert.equal(await bin.binSize(true, true), 0);
});

test("batch wipe reports success and preserves all originals", async () => {
  const cs = [cookie({ name: "wipe-b" }), cookie({ name: "wipe-c" })];
  state.cookies = cs.slice();
  assert.equal(await del.wipeCookies(cs), true);
  assert.ok(state.cookies.every((c) => c.value === "1"));
  assert.equal(await bin.binSize(true, true), 2);
});

test("three bins remain distinct, persisted and accessible by index", async () => {
  const c = cookie({ name: "bin" });
  const tracker = { key: "tracking", value: "synthetic", storeType: false };
  assert.equal(await bin.store(c), 0);
  assert.equal(await bin.store(c, true), 0);
  assert.equal(await bin.store(tracker), 0);
  assert.deepEqual(await bin.get(0, false), tracker);
  assert.equal(await bin.binSize(true), 1);
  assert.equal(await bin.binSize(true, true), 1);
  assert.equal(await bin.binSize(false), 1);
  assert.deepEqual(api.storage.local.data.trackerBin, [tracker]);
  assert.equal((await bin.getCookies()).length, 2);
});

test("get invalid and out of bounds indices returns null", async () => {
  await bin.store(cookie());
  for (const i of [-1, "0", 99]) assert.equal(await bin.get(i, true), null);
});

test("get with delete flag removes entry and persists", async () => {
  const c = cookie();
  await bin.store(c);
  assert.deepEqual(await bin.get(0, true, false, true), c);
  assert.deepEqual(api.storage.local.data.deleteBin, []);
});

test("checkBin matches normalized domains and partition identity, prefers delete over wipe", async () => {
  const c = cookie({
    domain: ".Publisher.test",
    partitionKey: { topLevelSite: "https://publisher.test" },
  });
  await bin.store(c, true);
  assert.equal(
    (await bin.checkBin({ ...c, domain: "publisher.test" })).func,
    del.wipeCookie,
  );
  await bin.store(c);
  assert.equal(
    (await bin.checkBin({ ...c, domain: "publisher.test" })).func,
    del.purgeCookie,
  );
  for (const change of [
    { name: "other" },
    { path: "/other" },
    { domain: "other.test" },
    { partitionKey: { topLevelSite: "https://else.test" } },
  ])
    assert.equal((await bin.checkBin({ ...c, ...change })).match, false);
});

test("tracker bin match is exact and invalid entry is safe", async () => {
  await bin.store({ key: "tracker", value: "x", storeType: true });
  assert.equal((await bin.checkBin("tracker")).match, true);
  assert.equal((await bin.checkBin("tracker2")).match, false);
  assert.equal((await bin.checkBin(null)).match, false);
  assert.equal(await bin.store(null), -1);
});

test("external local-storage updates synchronize bin state; session changes ignored", async () => {
  await api.storage.local.set({ deleteBin: [cookie({ name: "external" })] });
  await api.storage.session.set({ deleteBin: [] });
  assert.equal((await bin.getDeleted())[0].name, "external");
  await api.storage.local.remove("deleteBin");
  assert.deepEqual(await bin.getDeleted(), []);
});

test("restore deleted cookie re-creates value and removes recycle entry", async () => {
  const c = cookie({ name: "restore" });
  await bin.store(c);
  assert.equal(await bin.regen(0, true), true);
  assert.equal(state.cookies[0].value, c.value);
  assert.equal(await bin.binSize(true), 0);
});

test("restore tracker routes addition to isolated world", async () => {
  const entry = { key: "restore-tracker", value: "x", storeType: true };
  await bin.store(entry);
  assert.equal(await bin.regen(0, false), true);
  assert.deepEqual(calls.messages[0], {
    id: 7,
    payload: { ...entry, type: "REQUEST_ADDITION_TO_ISOLATED" },
  });
  assert.equal(await bin.binSize(false), 0);
});

test("restore absent entry returns false", async () => {
  assert.equal(await bin.regen(99, true), false);
  assert.equal(calls.set.length, 0);
});

test("blacklist exact and substring matching, deduplication, enforcement and removal", async () => {
  assert.deepEqual(await bin.enterBlacklist("track", true), [true, true]);
  assert.equal(await bin.checkBlacklist("track"), true);
  assert.equal(await bin.checkBlacklist("tracker"), false);
  await bin.enterBlacklist("track", false);
  assert.equal(await bin.checkBlacklist("tracker"), true);
  assert.deepEqual(await bin.enterBlacklist("tracker", false), [true, false]);
  assert.deepEqual(api.storage.local.data.blacklist, [["track", false]]);
  await bin.enterBlacklist("track", true, true);
  assert.equal(await bin.checkBlacklist("tracker"), false);
  assert.equal(await bin.delFromBlacklist(0), true);
  assert.equal(await bin.checkBlacklist("track"), false);
});

test("request tracker deletion sends exact flag and optionally blacklists", async () => {
  assert.equal(
    await del.requestTrackerDeletion("request-a", false, true),
    true,
  );
  assert.deepEqual(calls.messages[0], {
    id: 7,
    payload: {
      datatype: "tracker",
      key: "request-a",
      strict: false,
      type: "REQUEST_DELETION_TO_ISOLATED",
    },
  });
  assert.equal(await bin.checkBlacklist("request-a-more"), true);
  assert.equal(
    await del.requestTrackerDeletion("request-b", true, false),
    true,
  );
  assert.equal(await bin.checkBlacklist("request-b"), false);
});

test("failed tracker deletion does not blacklist; missing tab/receiver is safe", async () => {
  state.messageResponse = { success: false };
  assert.equal(await del.requestTrackerDeletion("failed-tracker"), false);
  assert.equal(await bin.checkBlacklist("failed-tracker"), false);
  state.tab = null;
  assert.equal(await del.messageIsolated("X"), false);
  state.tab = { id: 7, url: "chrome://settings" };
  assert.equal(await del.messageIsolated("X"), false);
  state.tab = { id: 7, url: "https://publisher.test" };
  state.failMessage = true;
  assert.equal(await del.messageIsolated("X"), false);
});

test("rate limiter allows ten, denies subsequent calls, isolates different keys", async () => {
  for (let i = 0; i < 10; i++) assert.equal(await del.rateLimiter("limit-a"), true);
  assert.equal(await del.rateLimiter("limit-a"), false);
  assert.equal(await del.rateLimiter("limit-a"), false);
  assert.equal(await del.rateLimiter("limit-b"), true);
  assert.ok(del.checkRateLimiter(true).includes("limit-a"));
  assert.equal(del.checkRateLimiter(), await del.rateLimiterCount());
});

test("rate limiter cooldown uses one interval and eventually allows retry", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  for (let i = 0; i < 11; i++) await del.rateLimiter("cooldown");
  del.rateLimiterMaster();
  del.rateLimiterMaster();
  t.mock.timers.tick(12000);
  assert.equal(await del.rateLimiter("cooldown"), true);
});

