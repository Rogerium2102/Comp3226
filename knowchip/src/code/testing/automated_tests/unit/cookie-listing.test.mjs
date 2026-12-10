import test from "node:test";
import assert from "node:assert/strict";
import { installChrome, cookie, source } from "../helpers/chrome.mjs";

async function setup(t, list = [], session = {}) {
  const { api, state, calls } = installChrome();
  state.cookies = list;
  await api.storage.session.set(session);
  const handler = await import(
    source("Storage/CookieHandler.js") + "?case=" + crypto.randomUUID()
  );
  return { api, state, calls, ...handler };
}

test("RQ1 listing preserves all accessible cookies and their metadata, including duplicate names, HttpOnly and partitions", async (t) => {
  const rows = [
    cookie(),
    cookie({ path: "/account" }),
    cookie({
      domain: "tracker.test",
      httpOnly: false,
      partitionKey: {
        topLevelSite: "https://publisher.test",
        hasCrossSiteAncestor: true,
      },
    }),
    cookie({ name: "session", session: true, expirationDate: undefined }),
  ];
  const h = await setup(t, rows);
  assert.deepEqual(await h.getAllCookies(), rows);
  assert.deepEqual(h.calls.getAll, [{ partitionKey: {} }]);
});

test("empty cookie jar returns []", async (t) => {
  const h = await setup(t);
  assert.deepEqual(await h.getAllCookies(), []);
});

test("memory cache prevents repeated browser reads", async (t) => {
  const h = await setup(t, [cookie()]);
  await h.getAllCookies();
  await h.getAllCookies();
  assert.equal(h.calls.getAll.length, 1);
});

test("warm session cache reused on new module instance", async (t) => {
  const rows = [cookie()];
  const h = await setup(t, [], {
    sessionCookies: rows,
    sessionExpiry: Date.now() + 60000,
  });
  assert.deepEqual(await h.getAllCookies(), rows);
  assert.equal(h.calls.getAll.length, 0);
});

test("expired session cache is refreshed", async (t) => {
  const rows = [cookie({ name: "new" })];
  const h = await setup(t, rows, {
    sessionCookies: [cookie()],
    sessionExpiry: Date.now() - 1,
  });
  assert.deepEqual(await h.getAllCookies(), rows);
  assert.equal(h.calls.getAll.length, 1);
});

test("invalidation refreshes memory and session cache after deletion/addition", async (t) => {
  const h = await setup(t, [cookie()]);
  await h.getAllCookies();
  h.state.cookies = [cookie({ name: "new" })];
  await h.invalidateCache();
  assert.deepEqual(await h.getAllCookies(), h.state.cookies);
  assert.equal(h.calls.getAll.length, 2);
});

test("name lookup exact, first match, missing undefined", async (t) => {
  const c = cookie();
  const h = await setup(t, [
    c,
    cookie({ name: "fixture2" }),
    cookie({ path: "/other" }),
  ]);
  assert.deepEqual(await h.getCookieByName("fixture"), c);
  assert.equal(await h.getCookieByName("Fixture"), undefined);
});

test("domain filtering exact, including leading dot distinction", async (t) => {
  const c = cookie({ domain: ".publisher.test" });
  const h = await setup(t, [c, cookie()]);
  assert.deepEqual(await h.getCookiesByDomain(".publisher.test"), [c]);
  assert.deepEqual(await h.getCookiesByDomain("unknown.test"), []);
});

test("expiry filter excludes session, expired and outside window", async (t) => {
  const now = Date.now() / 1000;
  const near = cookie({ name: "near", expirationDate: now + 60 });
  const h = await setup(t, [
    near,
    cookie({ name: "old", expirationDate: now - 10 }),
    cookie({ name: "far", expirationDate: now + 100000 }),
    cookie({ name: "session", session: true, expirationDate: undefined }),
  ]);
  assert.deepEqual(await h.getCookiesByExpiringWithinDays(1), [near]);
  assert.deepEqual(await h.getCookiesByExpiringWithinDays(0), []);
});

test("predicate can select HttpOnly, Secure and partitioned cookies", async (t) => {
  const c = cookie({
    partitionKey: { topLevelSite: "https://publisher.test" },
  });
  const h = await setup(t, [c, cookie({ httpOnly: false })]);
  assert.deepEqual(
    await h.getCookiesByPredicate(
      (x) => x.httpOnly && x.secure && x.partitionKey,
    ),
    [c],
  );
});

test("browser API rejection handled as empty list", async (t) => {
  const h = await setup(t);
  h.state.failGet = true;
  assert.deepEqual(await h.getAllCookies(), []);
});

test("storage API rejection handled as empty list", async (t) => {
  const h = await setup(t, [cookie()]);
  h.state.failStorage = true;
  assert.deepEqual(await h.getAllCookies(), []);
});

test("RQ1 large synthetic jar is returned intact", async (t) => {
  const rows = Array.from({ length: 2000 }, (_, i) =>
    cookie({ name: `cookie_${i}` }),
  );
  const h = await setup(t, rows);
  assert.deepEqual(await h.getAllCookies(), rows);
});
