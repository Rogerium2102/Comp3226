import test from "node:test";
import assert from "node:assert/strict";
import { installChrome, source, windowEvents } from "../helpers/chrome.mjs";

const { api, calls, state } = installChrome();
const { insertCommsScript } = await import(source("background/tabWorker.js"));
const w = windowEvents();
await insertCommsScript();
const injected = calls.scripts.at(-1).func;
injected();
injected();
const listener = [...api.runtime.onMessage.listeners][0];

test("communication bridge injected into isolated world only once", () => {
  assert.equal(calls.scripts[0].world, "ISOLATED");
  assert.equal(w.commsLoaded, true);
  assert.equal(api.runtime.onMessage.listeners.size, 1);
});

test("delete request forwards matching key and strict flag and replies to extension", async () => {
  let payload;
  const main = (e) => {
    payload = e.detail;
    w.dispatchEvent(
      new CustomEvent("DELETION_STATUS_TO_ISOLATED", {
        detail: { datatype: "wrong", success: false },
      }),
    );
    w.dispatchEvent(
      new CustomEvent("DELETION_STATUS_TO_ISOLATED", {
        detail: { datatype: "tracker", success: true },
      }),
    );
  };
  w.addEventListener("DELETE_TRACKER_TO_MAIN", main, { once: true });
  let response;
  assert.equal(
    listener(
      {
        type: "REQUEST_DELETION_TO_ISOLATED",
        datatype: "tracker",
        key: "test",
        strict: true,
      },
      {},
      (r) => (response = r),
    ),
    true,
  );
  assert.deepEqual(payload, { key: "test", strict: true });
  assert.deepEqual(response, { success: true });
});

test("malformed deletion datatype is rejected without dispatch", () => {
  let called = false;
  const fn = () => (called = true);
  w.addEventListener("DELETE_TRACKER_TO_MAIN", fn);
  assert.equal(
    listener(
      { type: "REQUEST_DELETION_TO_ISOLATED", datatype: "invalid" },
      {},
      () => { },
    ),
    false,
  );
  w.removeEventListener("DELETE_TRACKER_TO_MAIN", fn);
  assert.equal(called, false);
});

test("addition request relays storage type and value and returns status", () => {
  let payload;
  w.addEventListener(
    "ADD_TO_MAIN",
    (e) => {
      payload = e.detail;
      w.dispatchEvent(
        new CustomEvent("ADDITION_STATUS_TO_ISOLATED", {
          detail: { success: false },
        }),
      );
    },
    { once: true },
  );
  let reply;
  assert.equal(
    listener(
      {
        type: "REQUEST_ADDITION_TO_ISOLATED",
        key: "k",
        value: "dummy",
        storeType: true,
      },
      {},
      (r) => (reply = r),
    ),
    true,
  );
  assert.deepEqual(payload, { key: "k", value: "dummy", storeType: true });
  assert.deepEqual(reply, { success: false });
});

test("deleted trackers forwarded to background without losing storage metadata", async () => {
  const trackers = [{ key: "k", value: "dummy", storeType: true }];
  w.dispatchEvent(
    new CustomEvent("DELETED_TRACKERS_TO_ISOLATED", { detail: { trackers } }),
  );
  assert.deepEqual(calls.messages.at(-1), {
    type: "DELETED_TRACKERS_TO_EXTENSION",
    trackers,
  });
});

test("tracker status forwards response and matches key; missing response yields -1", async () => {
  for (const status of [0, 1, 2, undefined]) {
    state.messageResponse = status === undefined ? undefined : { status };
    const answer = new Promise((r) =>
      w.addEventListener("BLACKLIST_STATUS_TO_MAIN", (e) => r(e.detail), {
        once: true,
      }),
    );
    w.dispatchEvent(
      new CustomEvent("CHECK_TRACKER_TO_ISOLATED", {
        detail: { key: "lookup" },
      }),
    );
    assert.deepEqual(await answer, { key: "lookup", status: status ?? -1 });
    assert.deepEqual(calls.messages.at(-1), {
      type: "CHECK_TRACKER_TO_EXTENSION",
      key: "lookup",
    });
  }
});

test("suspicious storage event is relayed for blacklist insertion", () => {
  w.dispatchEvent(
    new CustomEvent("SUSPICIOUS_COOKIE_DETECTED", {
      detail: { key: "synthetic-session", value: "not-a-real-token" },
    }),
  );
  assert.deepEqual(calls.messages.at(-1), {
    type: "BLACKLIST_TRACKER_TO_EXTENSION",
    key: "synthetic-session",
  });
});
