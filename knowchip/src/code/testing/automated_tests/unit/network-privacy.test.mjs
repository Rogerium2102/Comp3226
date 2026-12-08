import test from "node:test";
import assert from "node:assert/strict";
import { installChrome, source, cookie } from "../helpers/chrome.mjs";

const { api, state, calls } = installChrome();
const publisher = "https://publisher.test",
  tracker = "https://tracker.test";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
state.cookies = [
  cookie({ name: "leaked", value: "fixture-long-secret" }),
  cookie({ name: "short", value: "123" }),
];

await api.storage.local.set({
  knownThirdParties: ["oldtracker.test"],
  visitedSites: ["visited.test"],
});

const tracking = await import(source("background/tracking.js"));
const privacy = await import(source("background/thirdParty.js"));

await tracking.ready;
await sleep(20);

const request = (tabId, url, type = "xmlhttprequest", requestId = "1") => ({
  tabId,
  url,
  type,
  requestId,
  initiator: publisher,
});
const before = (...args) =>
  api.webRequest.onBeforeRequest.emit(request(...args));
const data = async (id) =>
  (await api.storage.session.get(`chains_${id}`))[`chains_${id}`];

test("domain normalization handles subdomains, public suffix, localhost, IP and empty input", () => {
  assert.equal(
    tracking.getRootDomain("https://sub.example.co.uk/path"),
    "example.co.uk",
  );
  assert.equal(tracking.getRootDomain("https://localhost:8443"), "localhost");
  assert.equal(tracking.getRootDomain("http://127.0.0.1:1234"), "127.0.0.1");
  assert.equal(tracking.getRootDomain(""), null);
});

test("persisted known third parties load and visited sites are not purgeable", () => {
  assert.equal(tracking.isPurgeable("oldtracker.test"), true);
  assert.equal(tracking.isPurgeable("visited.test"), false);
  assert.equal(tracking.isPurgeable("unknown.test"), false);
});

test("network tracking records cross-site chains, exact long-value leaks, cookie names, redirects; ignores same-site/background", async () => {
  await before(10, publisher, "main_frame");
  await before(10, "https://sub.publisher.test/resource");
  await before(-1, tracker);
  await before(
    10,
    tracker + "/?id=fixture-long-secret&short=123",
    "image",
    "r1",
  );
  await api.webRequest.onBeforeRedirect.emit({
    tabId: 10,
    type: "image",
    requestId: "r1",
    redirectUrl: "https://next.test/",
  });
  await api.webRequest.onBeforeRedirect.emit({
    tabId: 10,
    type: "image",
    requestId: "r1",
    redirectUrl: "https://next.test/again",
  });
  await api.webRequest.onBeforeSendHeaders.emit({
    tabId: 10,
    url: tracker,
    requestHeaders: [{ name: "cOoKiE", value: "a=1; b=2" }],
  });
  await sleep(650);
  const d = await data(10);
  assert.deepEqual(d.thirdParties, ["tracker.test"]);
  assert.deepEqual(d.chains, [["publisher.test", "tracker.test", "next.test"]]);
  assert.deepEqual(d.leaks, [
    {
      requestId: "r1",
      target: "tracker.test",
      param: "id",
      cookies: [{ name: "leaked", domain: "publisher.test" }],
    },
  ]);
  assert.deepEqual(d.sent, [{ target: "tracker.test", names: ["a", "b"] }]);
  assert.equal(await data(-1), undefined);
  assert.equal(tracking.isPurgeable("tracker.test"), true);
});

test("tab isolation and removal clears persisted graph data", async () => {
  await before(11, "https://other.test", "main_frame");
  await before(11, "https://othertracker.test", "image", "r2");
  await sleep(650);
  assert.equal((await data(11)).site, "other.test");
  assert.equal((await data(10)).site, "publisher.test");
  await api.tabs.onRemoved.emit(11);
  assert.equal(await data(11), undefined);
});

test("top-level visit and redirect destination protect previously known domains", async () => {
  await before(12, tracker, "main_frame");
  await api.webRequest.onBeforeRedirect.emit({
    tabId: 12,
    type: "main_frame",
    requestId: "top",
    redirectUrl: "https://oldtracker.test",
  });
  assert.equal(tracking.isPurgeable("tracker.test"), false);
  assert.equal(tracking.isPurgeable("oldtracker.test"), false);
  await sleep(1100);
  assert.ok(api.storage.local.data.visitedSites.includes("tracker.test"));
});

test("cookie change rebuilds leak index and invalidates cache", async () => {
  state.cookies = [cookie({ name: "new-leak", value: "another-long-token" })];
  await api.cookies.onChanged.emit({
    cookie: state.cookies[0],
    removed: false,
  });
  await sleep(650);
  await before(13, publisher, "main_frame");
  await before(
    13,
    tracker + "/?new=another-long-token&old=fixture-long-secret",
    "image",
    "r3",
  );
  await sleep(650);
  assert.deepEqual(
    (await data(13)).leaks.map((x) => x.param),
    ["new"],
  );
});

test("graph caps leak and sent history at 200", async () => {
  await before(14, publisher, "main_frame");
  for (let i = 0; i < 205; i++) {
    await before(14, tracker + "/?id=another-long-token", "image", String(i));
    await api.webRequest.onBeforeSendHeaders.emit({
      tabId: 14,
      url: tracker,
      requestHeaders: [{ name: "Cookie", value: `c${i}=1` }],
    });
  }
  await sleep(650);
  const d = await data(14);
  assert.equal(d.leaks.length, 200);
  assert.equal(d.leaks[0].requestId, "5");
  assert.equal(d.sent.length, 200);
  assert.deepEqual(d.sent[0].names, ["c5"]);
});

test("alarm registered once with 10-minute period", () => {
  assert.deepEqual(calls.alarms, [
    { name: "third-party-sweep", options: { periodInMinutes: 10 } },
  ]);
});

test("third-party sweep purges only observed third-party domains not visited as top-level", async () => {
  await before(15, publisher, "main_frame");
  await before(15, "https://purgeonly.test", "image", "purge");
  const target = cookie({ name: "third-a", domain: "purgeonly.test" });
  state.cookies = [
    target,
    cookie({ name: "first-a" }),
    cookie({ name: "visited-a", domain: "tracker.test" }),
    cookie({ name: "unknown-a", domain: "unknown.test" }),
  ];
  assert.equal(await privacy.sweepThirdPartyCookies(), true);
  assert.deepEqual(state.cookies.map((c) => c.name).sort(), [
    "first-a",
    "unknown-a",
    "visited-a",
  ]);
});

test("privacy toggle persists preference, controls Chrome setting and reads it back", async () => {
  assert.equal(await privacy.setBlockThirdParty(false), true);
  assert.equal(api.storage.local.data.blockThirdParty, false);
  assert.equal(state.privacyValue, true);
  assert.equal(await privacy.getBlockThirdParty(), false);
  assert.equal(await privacy.setBlockThirdParty(true), true);
  assert.equal(api.storage.local.data.blockThirdParty, true);
  assert.equal(state.privacyValue, false);
  assert.equal(await privacy.getBlockThirdParty(), true);
});

test("privacy policy controlled elsewhere returns false and never sets Chrome setting", async () => {
  state.control = "not_controllable";
  const n = calls.privacy.length;
  assert.equal(await privacy.setBlockThirdParty(false), false);
  assert.equal(calls.privacy.length, n);
  state.control = "controlled_by_this_extension";
});

test("third-party cookie change and scheduled sweep respect off/on and removed flags", async () => {
  const c = cookie({ name: "third-event", domain: "purgeonly.test" });
  state.cookies = [c];
  await privacy.setBlockThirdParty(false);
  await api.cookies.onChanged.emit({ cookie: c, removed: false });
  assert.equal(state.cookies.length, 1);
  await api.alarms.onAlarm.emit({ name: "third-party-sweep" });
  assert.equal(state.cookies.length, 1);
  await api.storage.local.set({ blockThirdParty: true });
  await api.cookies.onChanged.emit({ cookie: c, removed: true });
  assert.equal(state.cookies.length, 1);
  await api.alarms.onAlarm.emit({ name: "unrelated" });
  assert.equal(state.cookies.length, 1);
  await api.cookies.onChanged.emit({ cookie: c, removed: false });
  assert.equal(state.cookies.length, 0);
  const next = cookie({ name: "third-sweep", domain: "purgeonly.test" });
  state.cookies = [next];
  await api.alarms.onAlarm.emit({ name: "third-party-sweep" });
  assert.equal(state.cookies.length, 0);
});

