import test from "node:test";
import assert from "node:assert/strict";
import { installChrome, source, cookie } from "../helpers/chrome.mjs";

const { state } = installChrome();
const { confirmAction, dumpCookies } = await import(source("popup.js"));

function dialogFixture() {
  const elements = Object.fromEntries(
    ["confirm-dialog", "dialog-message", "dialog-confirm", "dialog-cancel"].map(
      (k) => [k, new EventTarget()],
    ),
  );
  const dialog = elements["confirm-dialog"];
  dialog.showModal = () => (dialog.open = true);
  dialog.close = () => (dialog.open = false);
  globalThis.document = { getElementById: (k) => elements[k] };
  return { elements, dialog };
}
for (const [id, event, result] of [
  ["dialog-confirm", "click", true],
  ["dialog-cancel", "click", false],
  ["confirm-dialog", "cancel", false],
])
  test(`dialog ${id}/${event} resolves ${result} and closes`, async () => {
    const { elements, dialog } = dialogFixture();
    const pending = confirmAction("Delete selected cookie?");
    assert.equal(dialog.open, true);
    assert.equal(
      elements["dialog-message"].textContent,
      "Delete selected cookie?",
    );
    elements[id].dispatchEvent(new Event(event));
    assert.equal(await pending, result);
    assert.equal(dialog.open, false);
  });

test("cookie dump reads live cookies and reports domains", async (t) => {
  state.cookies = [cookie(), cookie({ domain: "tracker.test" })];
  const log = t.mock.method(console, "log", () => { });
  globalThis.alert = () => { };
  try {
    await dumpCookies();
    assert.deepEqual(
      log.mock.calls.map((x) => x.arguments[0]),
      ["publisher.test", "tracker.test"],
    );
  } finally {
    delete globalThis.alert;
  }
});
