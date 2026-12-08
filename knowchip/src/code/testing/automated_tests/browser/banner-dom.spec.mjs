import { test, expect } from "@playwright/test";
import { runBannerHandler } from "../../../banner/BannerHandler.js";
const consent =
  "<p>We use cookies and privacy preferences to improve your browsing experience.</p>";
const init = async (page, html) => {
  await page.setContent(
    `<body><script>window.actions=[];function choose(el){actions.push(el.textContent);el.remove()}</script>${html}</body>`,
  );
};

test("DOM simple rejection and negative accept control", async ({ page }) => {
  await init(
    page,
    `<section>${consent}<button id="accept" onclick="choose(this)">Accept all</button><button id="reject" onclick="choose(this)">Reject all</button></section>`,
  );
  expect(await page.evaluate(runBannerHandler)).toEqual({
    success: true,
    attempts: 1,
  });
  expect(await page.evaluate(() => actions)).toEqual(["Reject all"]);
});

test("DOM hidden reject and visible safe alternative", async ({ page }) => {
  await init(
    page,
    `<section>${consent}<button hidden id="hidden" onclick="choose(this)">Reject</button><a href="#" id="link" onclick="choose(this);return false">Reject optional cookies</a></section>`,
  );
  await page.evaluate(runBannerHandler);
  expect(await page.evaluate(() => actions)).toEqual([
    "Reject optional cookies",
  ]);
});

test("DOM shadow-root rejection button is discovered", async ({ page }) => {
  await init(page, '<div id="host"></div>');
  await page.evaluate(() => {
    const root = document.querySelector("#host").attachShadow({ mode: "open" });
    root.innerHTML =
      '<section><p>Cookie consent and privacy preferences</p><button id="shadow-reject">Reject</button></section>';
    root.querySelector("button").onclick = (e) => choose(e.target);
  });
  await page.evaluate(runBannerHandler);
  expect(await page.evaluate(() => actions)).toEqual(["Reject"]);
});

test("DOM pay-or-accept fixture never selects either option", async ({
  page,
}) => {
  await init(
    page,
    `<section>${consent}<button id="pay" onclick="choose(this)">Pay subscription</button><button id="accept" onclick="choose(this)">Accept all</button></section>`,
  );
  await page.evaluate(runBannerHandler);
  expect(await page.evaluate(() => actions)).toEqual([]);
});

test("DOM multistep options and save controls", async ({ page }) => {
  await init(
    page,
    `<section>${consent}<button id="options" onclick="choose(this);document.querySelector('#save').hidden=false">Options</button><button id="save" hidden onclick="choose(this)">Save preferences</button><button id="accept" onclick="choose(this)">Accept all</button></section>`,
  );
  await page.evaluate(runBannerHandler);
  expect(await page.evaluate(() => actions)).toEqual([
    "Options",
    "Save preferences",
  ]);
});

