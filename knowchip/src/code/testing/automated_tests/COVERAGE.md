# Test coverage and limitations

Target source: main at `342cb1ce75ac81071e74b593524973650ca417b5`.

## Research-question traceability (original questions unchanged)

| Research question | Automated evidence | Limits |
| --- | --- | --- |
| RQ1 — To what extent can we retrieve non-essential cookies and display them to the user for management purposes? | cookie-listing tests; deletion-bin tests; E2E-01/02/03/04/13/15/17; original HTTPS lab | `chrome.cookies.getAll` returns accessible cookies; browser permissions and policies constrain visibility. A persistent cookie is not necessarily non-essential. Session exclusion is not equivalent to preserving all essential cookies. |
| RQ2 — How can we combine the technical aspect of cookie protection while providing an educational interface for users to understand their cookies? | E2E-05/07/08/10/11/16; blacklist and privacy unit tests; consent tests | Automated tests demonstrate functional integration and displayed information, not actual comprehension or usability. A user study or qualitative assessment is required for the latter. |
| RQ3 — In what way can we gain information from cookies to output a digestible explanation as to what they are for? | E2E-01/05/10/17; network tracking and metadata tests | The reviewed version shows cookie metadata, flag descriptions and graph evidence; no general cookie-purpose classification engine was identified. A flag does not establish that a cookie is essential or a tracker. Tests cannot establish purpose accuracy when there is no classifier. |

## Regression expectations (default run includes them)

The first three banner defects below were reproduced in the sandbox using byte-identical source files. Other entries are source-review predictions or requirements; they still need confirmation on the actual checkout/browser. These are deliberately normal assertions, not `test.todo` or `test.fail`, so they become visible failures if the production implementation violates them.

| ID | Expected behaviour | Why investigate |
| --- | --- | --- |
| REG-01 | Negative recycle-bin index rejected, backup preserved | `removeEntry` passes unchecked index to `splice`, so -1 can remove the last item. |
| REG-02 | Failed restoration retains backup | `regen` removes the entry before `chrome.cookies.set` succeeds. |
| REG-03 | Cookies from distinct store IDs do not match | `checkCookieMatch` compares name, path, domain, partition, but not `storeId`. |
| REG-04 | Empty substring blacklist key rejected | Every string includes the empty string. |
| REG-05 | MAIN world parameter respected | `insertScriptInCurrentTab` does not forward `world`. |
| REG-06 | Chrome API receives an InjectionTarget object | `SessionHandler.getTabStorage` passes the numeric tab ID as `target`. |
| REG-07 | New navigation without trackers clears previous graph | `tabState` resets, but old `chains_*` session data may remain until another flush. |
| REG-08 | No banner means no successful rejection | **Reproduced:** `success` is `attempts < 3`, even with zero clicks. |
| REG-09 | Unrelated Continue control not clicked | **Reproduced:** the handler computes `allInEnvironment` but scores `allClickable`. |
| REG-10 | ID-less controls still work | **Reproduced:** button scoring uses `button.id` as a dictionary key; empty IDs yield no selection. |
| REG-11 | Tab-update injection targets updated tab | Worker uses active-tab helper functions instead of the event's tab ID. |
| REG-12 | Redirect follow-up preserves earlier hops | `onBeforeRequest` can overwrite an existing chain for the same request ID. |
| DOM REG (context) | Ignore unrelated consent-like action | Real DOM equivalent of REG-09. |
| DOM REG (input) | Recognise input button's `value` | Scoring reads `textContent`, not `value`. |
| DOM REG (language) | Recognise French reject option | Current scoring uses English terms only; treat as future requirement/limitation if not in project scope. |
| E2E-12 REG | Blacklisted property write is blocked | Proxy `set` calls asynchronous scanning but writes the value unconditionally. |
| E2E-13 REG | Cookie list refreshes after deletion | `CookiePage` calls purge and load without awaiting purge. Race may be intermittent. |
| E2E-14 REG | Real background does not click unrelated Continue | Real extension equivalent of REG-09. |

Other baseline tests can uncover bugs too, for example E2E-10 checks redirect chains against real webRequest event order. It is not expected that every baseline case necessarily passes.

## Source audit: remaining limitations and recommended future checks

- `CookieHandler.getLocalData` and `getSessionData` are empty; `SessionHandler.getStorageFromMain` returns a placeholder. The home storage section uses a hardcoded empty list. These are not working features to certify. If the report claims full storage browsing UI, implement and test it first.
- `wipeCookie`, `regen`, tracker deletion and blacklist functions exist, but the final UI does not expose all of them. CookiePage has wiping commented out, DeletedPage's delete button is a no-op, and SettingsPage only changes dark mode. Unit coverage of these backend functions does not demonstrate usable UI flows. The third-party switch is tested through runtime messages because the reviewed settings page does not expose it.
- `getCookieByName` returns the first match, not a globally unique cookie. Domain matching is exact in CookieHandler. The tests document current behavior. Additional UI tests for disambiguating identical names/paths/stores, copy-to-clipboard permissions, accessibility and keyboard-only use would improve coverage.
- Automatic re-deletion of ordinary deleted cookies is not clearly wired to the cookie-change listener (third-party purge is wired). Do not infer permanent blocking from a single successful deletion or from `checkBin` alone. Blacklisting in this code targets storage tracker keys, not arbitrary HTTP cookie identities.
- Automatic storage scanning can classify authentication/session-like keys or JWT-like values as suspicious. That can interfere with legitimate login flows. Further safety testing is needed for this heuristic, legitimate login preservation, late injection, cross-origin iframes, blocked storage, session lifetime, and page-origin spoofing of custom bridge events. The tests do not establish security against hostile pages.
- Tracker detection uses exact cookie-value matches of length >=8 in query strings, plus names in cross-site request Cookie headers. It does not establish completeness for URL-encoded variants, request bodies, fingerprinting, CNAME cloaking or every form of tracking.
- Consent automation has limited heuristics; the tests cover representative deterministic fixtures, not every consent management platform, locale, closed shadow root or delayed/multi-frame banner. The repository's existing eight banner-site fixtures remain available for additional testing.
- No performance benchmark, code-coverage percentage, browser-version compatibility matrix, full real-world website corpus, or usability study was executed. The large-cookie-jar test checks functional completeness, not latency. Add timed repeated runs and report distributions if making performance claims.
- Test code does not change production logic. Some new tests will fail if defects exist. Because the full suite has not yet run against a local build, additional harness adjustments or production defects may be discovered. Inspect failure logs before interpreting them as experimental findings.
