# Knowchip — extended automated test suite

**Target:** `Rogerium2102/Comp3226`, branch `main`, commit `342cb1ce75ac81071e74b593524973650ca417b5` (manifest 0.67).

This is an additive test pack. It imports the existing production JavaScript directly and exercises the freshly built extension using Playwright and isolated Chromium profiles. It does not replace your original `testing` package, fixture websites, existing test scripts, or application files. Nothing has been committed or pushed to GitHub.

## Install on Windows / macOS / Linux

1. Extract the ZIP into the **repository root** (`Comp3226`, the directory that already contains `knowchip`). The resulting new directory should be `knowchip/src/code/testing/extension-tests`. Do not put it inside the extension's `build` directory.
2. Use Node.js 22.16 or later (a version supported by the repository's Vite dependency), npm and a terminal. From the repository root:

```sh
cd knowchip
npm install
npm run build
cd src/code/testing
npm ci
npx playwright install chromium
cd extension-tests
node run-all.mjs
```

If `npm run build` reports that `tldts` cannot be resolved, note that the reviewed source imports it in `tracking.js` and `thirdParty.js` but the `knowchip/package.json` on this commit does not list it. Your existing checkout may already have it in the top-level node_modules. A clean local installation may need `npm install tldts` **inside knowchip** (a local dependency fix; review/commit separately if appropriate). Then rebuild. If npm or TypeScript reports other build errors, resolve those before attempting E2E. Do not use the old root `dist` folder: its manifest was empty at the reviewed commit.

`npm ci` in `src/code/testing` installs the repository's existing Playwright dependency. The new suite introduces no additional npm dependencies. On Linux, if Chromium complains about system libraries, use `npx playwright install --with-deps chromium` from the testing directory. The new fixture server is HTTP on port 18765; it does not need OpenSSL. The original HTTPS cookie lab still needs its original certificate setup.

### Individual commands (run inside `extension-tests`)

```sh
node run-unit.mjs
node run-unit.mjs --baseline
node run-unit.mjs --regressions-only
npx playwright test --config playwright.extension.config.mjs
npx playwright test --config playwright.extension.config.mjs --grep-invert REG
npx playwright test --config playwright.extension.config.mjs --grep REG
npx playwright test --config playwright.extension.config.mjs --grep E2E-02
npx playwright test --config playwright.extension.config.mjs --list
npx playwright show-report reports/browser-html
```

Use `--baseline` / `--grep-invert REG` to exclude explicitly labeled regression expectations while debugging setup, **not** to claim the excluded requirements pass. Unexpected defects can still fail baseline tests. The default runs all tests and returns nonzero if either suite fails; the browser suite still runs if the unit suite fails.

To watch Chromium, set the environment variable `KNOWCHIP_HEADED=1` before running Playwright (`$env:KNOWCHIP_HEADED='1'` in PowerShell, `set KNOWCHIP_HEADED=1` in CMD, `export KNOWCHIP_HEADED=1` in bash). The custom persistent browser fixture reads the headless setting; use this variable rather than relying on a flag. Optional `KNOWCHIP_BUILD` points to an alternative absolute extension build path. Optional `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` overrides the executable, but bundled Chromium is preferred: branded Chrome/Edge may reject extension-loading flags. The browser tests run serially with a fresh temporary profile per E2E test. Never point tests at your everyday Chrome profile.

### Keep running the original suite too

From `knowchip/src/code/testing` (the parent of this folder):

```sh
npm test
npm run test:browser
```

The original tests verify fixture serialization, the cookie lab server and Chromium cookie policies with/without third-party restrictions. They also include tests against `tests/upstream/CookieHandler.js`, a copied earlier version. The added unit tests import `../...` paths to the actual current source, and the added E2E suite loads the actual `knowchip/build` manifest and popup. These are complementary layers, not substitutes for each other.

## What is covered

| Area | Test file(s) | Examples |
| --- | --- | --- |
| Cookie retrieval / RQ1 | `unit/cookie-listing.test.mjs`, `browser/extension.spec.mjs` | Empty/large jars; flags; duplicate names; session/partition metadata; filters; expiry; cached data and invalidation; API failure; rendered list |
| Deletion and wiping / RQ1, RQ2 | `unit/deletion-bin.test.mjs`, E2E-02/03/04/13/15 | One/all/domain-specific deletion; session protection for bulk deletion; cancel; failure; partition and store targeting; original value backup; wiping APIs |
| Recycling bin and blacklist / RQ2 | `unit/deletion-bin.test.mjs`, E2E-02/07/17 | Exact/substring matching; persistence; synchronization; restoring cookie/tracker; duplicate rules; invalid indices; deleted list and details |
| Web storage scanning | `unit/tracking-storage.test.mjs`, E2E-11/12 | Local/session storage; exact/substring deletion; blacklist status; suspicious storage interception; property assignment; benign storage control |
| Network tracker detection | `unit/network-privacy.test.mjs`, E2E-10/16 | Root domains; redirects; cookie values in query parameters; sent-cookie names; per-tab state; persistence; history cap; first-party protection |
| Third-party controls | `unit/network-privacy.test.mjs`, `unit/background.test.mjs`, E2E-08/16 | Install preference; browser setting; managed privacy settings; event-driven deletion; periodic sweep; preserving visited/unknown domains |
| Background and message passing | `unit/background.test.mjs`, `unit/bridge.test.mjs`, `unit/tracking-storage.test.mjs` | Runtime requests; error and unsupported cases; main/isolated world events; tab targeting; frame results; rate limiter and cooldown; banner statistics |
| Consent banner automation | `unit/banner.test.mjs`, `browser/banner-dom.spec.mjs`, E2E-09/14 | Reject vs accept/pay; hidden controls; multistep; shadow DOM; retry limit; no banner; IDs; unrelated controls; multilingual and input-button cases |
| Educational UI / RQ2, RQ3 | E2E-01/05/10/17, `unit/popup.test.mjs` | Metadata details, property help, graph details, dialog confirmation/cancellation, empty state |
| Navigation and settings | E2E-06/07 | Dark mode persistence, blacklist updates and reload |

See `COVERAGE.md` for the feature-to-test mapping, deliberately failing expectations and scope gaps. The new suite contains 107 unit/integration cases (including parameterized cases) and 25 browser cases: 132 total designed cases, not 132 executed passes. No claim of complete line/branch coverage is made.

## Results and evidence

`reports/unit-results.xml` (JUnit), `reports/browser-results.json`, `reports/browser-html/` and `reports/browser-artifacts/` are generated locally. The persistent extension browser fixture attaches a trace and popup/site screenshots on failure where available. Playwright also records failure artifacts for ordinary DOM tests. The report folders contain synthetic data and are ignored by Git. Do not include any report generated against a personal browser profile.

`VALIDATION.md` describes the partial execution completed when this pack was prepared. It is not a replacement for running the full suite on your own checkout. A failing regression is evidence of a potential bug, not a reason to weaken assertions. Review the assertion, reproduce the issue and decide whether to fix it or record it as a limitation. Failed setup, build, and browser-launch errors are **not** functional test results. Use the new locally generated reports in your final report, and state the commit, Chromium/Node versions, and which cases passed or failed.

## Safety and test isolation

Only synthetic cookie and storage values are used. The E2E fixture creates and deletes a fresh browser profile; its HTTP fixture hosts (`publisher.test`, `tracker.test`, `redirect.test`) resolve to a local loopback server. No real account, live website or personal browser cookie is used. Some tests intentionally trigger delete/wipe and change Chrome's third-party setting **only in that isolated test profile**. The fake Chrome APIs in unit tests model only the operations necessary for the assertions, not every Chrome implementation detail. The real-browser layer is necessary for cookie security behaviour.
