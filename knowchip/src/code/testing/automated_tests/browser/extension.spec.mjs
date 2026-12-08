import {
  test,
  expect,
  publisher,
  tracker,
  openCookies,
  openDeleted,
  back,
  row,
  seedCookie,
} from "./extension-fixture.mjs";

const hasCookie = async (e, name) =>
  (await e.cookies()).some((c) => c.name === name);

test("E2E-01 RQ1 actual extension lists empty jar, then refreshed cookies, flags, domain filter and metadata", async ({
  extension: e,
}) => {
  const p = e.popup;
  await openCookies(p);
  await expect(p.getByText("No cookies found.")).toBeVisible();
  await seedCookie(e, "lab_session", {
    url: "https://publisher.test/",
    httpOnly: true,
    secure: true,
    expirationDate: undefined,
    sameSite: "strict",
  });
  await seedCookie(e, "lab_tracker", {
    url: tracker + "/",
    value: "dummy-tracker-123",
    path: "/scope",
  });
  await p
    .locator("button")
    .filter({ has: p.locator("svg.lucide-refresh-cw") })
    .click();
  await expect(row(p, "lab_session")).toContainText("HttpOnly");
  await expect(row(p, "lab_session")).toContainText("Secure");
  await expect(row(p, "lab_session")).toContainText("Session");
  await expect(row(p, "lab_tracker")).toBeVisible();
  await p.getByLabel("Domain:").selectOption("tracker.test");
  await expect(row(p, "lab_session")).toHaveCount(0);
  await row(p, "lab_tracker").click();
  await expect(p.getByText("dummy-tracker-123", { exact: true })).toBeVisible();
  await expect(
    p.getByText("Path:", { exact: true }).locator(".."),
  ).toContainText("/scope");
  await row(p, "lab_tracker").click();
  await expect(p.getByText("dummy-tracker-123", { exact: true })).toHaveCount(
    0,
  );
});

test("E2E-02 single delete actually removes selected browser cookie and lists backup in deleted page", async ({
  extension: e,
}) => {
  await seedCookie(e, "delete_me");
  await seedCookie(e, "keep_me");
  await openCookies(e.popup);
  await row(e.popup, "delete_me")
    .getByRole("button", { name: "delete" })
    .click();
  await expect.poll(() => hasCookie(e, "delete_me")).toBe(false);
  expect(await hasCookie(e, "keep_me")).toBe(true);
  await expect
    .poll(
      async () =>
        (await e.local("deleteBin")).deleteBin?.map((c) => c.name) ?? [],
    )
    .toContain("delete_me");
  await back(e.popup);
  await openDeleted(e.popup);
  await expect(row(e.popup, "delete_me")).toBeVisible();
});

test("E2E-03 bulk delete respects domain and session exclusion, cancel changes nothing", async ({
  extension: e,
}) => {
  await seedCookie(e, "persist_a");
  await seedCookie(e, "session_a", { expirationDate: undefined });
  await seedCookie(e, "persist_b", { url: tracker + "/" });
  const p = e.popup;
  await openCookies(p);
  await p.getByLabel("Domain:").selectOption("publisher.test");
  const bulk = p
    .locator("button")
    .filter({ has: p.locator("svg.lucide-trash-2") });
  await bulk.click();
  await expect(p.getByText(/Delete 1 non-session cookie/)).toBeVisible();
  await p.getByRole("button", { name: "Cancel", exact: true }).click();
  expect(await hasCookie(e, "persist_a")).toBe(true);
  await bulk.click();
  await p.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect.poll(() => hasCookie(e, "persist_a")).toBe(false);
  expect(await hasCookie(e, "session_a")).toBe(true);
  expect(await hasCookie(e, "persist_b")).toBe(true);
  await expect(row(p, "persist_a")).toHaveCount(0);
});

test("E2E-04 bulk deletion all domains retains session cookies", async ({
  extension: e,
}) => {
  await seedCookie(e, "all_a");
  await seedCookie(e, "all_b", { url: tracker + "/" });
  await seedCookie(e, "session_keep", { expirationDate: undefined });
  await openCookies(e.popup);
  await e.popup
    .locator("button")
    .filter({ has: e.popup.locator("svg.lucide-trash-2") })
    .click();
  await expect(e.popup.getByText(/Delete 2 non-session cookie/)).toBeVisible();
  await e.popup.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect
    .poll(async () => (await e.cookies()).map((c) => c.name).sort())
    .toEqual(["session_keep"]);
});

test("E2E-05 RQ2/RQ3 flag help opens and describes properties", async ({
  extension: e,
}) => {
  await openCookies(e.popup);
  const p = e.popup;
  await p
    .locator("button")
    .filter({ has: p.locator("svg.lucide-info") })
    .click();
  await expect(p.getByRole("heading", { name: "Information" })).toBeVisible();
  for (const term of ["HttpOnly", "Secure", "Samesite", "HostOnly", "Session"])
    await expect(
      p.getByRole("columnheader", { name: term, exact: true }),
    ).toBeVisible();
  await expect(
    p.getByText("Blocks JavaScript from reading or modifying the cookie"),
  ).toBeVisible();
  await expect(
    p.getByText(/Controls whether a browser sends the cookie/),
  ).toBeVisible();
});

test("E2E-06 dark mode persists across reload and navigation", async ({
  extension: e,
}) => {
  const p = e.popup;
  await p.getByRole("button", { name: "Settings" }).click();
  await expect(p.getByRole("heading", { name: "Dark Mode" })).toBeVisible();
  await p
    .locator("button")
    .filter({ has: p.locator("svg.lucide-toggle-left") })
    .click();
  await expect(p.locator("html")).toHaveClass(/dark/);
  await p.reload();
  await expect(p.locator("html")).toHaveClass(/dark/);
  await p.getByRole("button", { name: "Settings" }).click();
  await p
    .locator("button")
    .filter({ has: p.locator("svg.lucide-toggle-right") })
    .click();
  await expect(p.locator("html")).not.toHaveClass(/dark/);
});

test("E2E-07 home blacklist removal persists and updates display", async ({
  extension: e,
}) => {
  await e.worker.evaluate(() =>
    chrome.storage.local.set({
      blacklist: [
        ["lab_block", true],
        ["keep_block", false],
      ],
    }),
  );
  await expect(e.popup.getByText("lab_block", { exact: true })).toBeVisible();
  await e.popup.getByRole("button", { name: "Remove lab_block" }).click();
  await expect(e.popup.getByText("lab_block", { exact: true })).toHaveCount(0);
  expect((await e.local("blacklist")).blacklist).toEqual([
    ["keep_block", false],
  ]);
  await e.popup.reload();
  await expect(e.popup.getByText("keep_block", { exact: true })).toBeVisible();
});


test("E2E-08 actual background rejects simple consent banner", async ({
  extension: e,
}) => {
  await e.site.goto(publisher + "/banner");
  await e.site.bringToFront();
  await expect(e.site.locator("body")).toHaveAttribute(
    "data-choice",
    "reject",
    { timeout: 12000 },
  );
  await expect(e.site.locator("#consent")).toHaveCount(0);
  await expect
    .poll(async () => (await e.local("bannerAttempts")).bannerAttempts ?? 0)
    .toBeGreaterThan(0);
});


test("E2E-09 actual injected storage scanner blocks blacklisted setItem and preserves benign storage", async ({
  extension: e,
}) => {
  await e.worker.evaluate(() =>
    chrome.storage.local.set({ blacklist: [["lab_blocked", true]] }),
  );
  await e.site.goto(publisher + "/");
  await e.site.waitForFunction(() => window.injectorLoaded === true);
  const result = await e.site.evaluate(async () => {
    await localStorage.setItem("lab_blocked", "dummy");
    await localStorage.setItem("theme", "dark");
    await sessionStorage.setItem("cart", "2");
    return [
      localStorage.getItem("lab_blocked"),
      localStorage.getItem("theme"),
      sessionStorage.getItem("cart"),
    ];
  });
  expect(result).toEqual([null, "dark", "2"]);
});

test("E2E-10 deleted report filters by domain and shows original cookie details", async ({
  extension: e,
}) => {
  await seedCookie(e, "deleted_a");
  await seedCookie(e, "deleted_b", { url: tracker + "/" });
  await openCookies(e.popup);
  await e.popup
    .locator("button")
    .filter({ has: e.popup.locator("svg.lucide-trash-2") })
    .click();
  await e.popup.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect
    .poll(async () => (await e.local("deleteBin")).deleteBin?.length ?? 0)
    .toBe(2);
  await back(e.popup);
  await openDeleted(e.popup);
  await expect(row(e.popup, "deleted_a")).toBeVisible();
  await expect(row(e.popup, "deleted_b")).toBeVisible();
  await e.popup.getByLabel("Domain:").selectOption("tracker.test");
  await expect(row(e.popup, "deleted_a")).toHaveCount(0);
  await row(e.popup, "deleted_b").click();
  await expect(
    e.popup.getByText("dummy-deleted_b", { exact: true }),
  ).toBeVisible();
});
