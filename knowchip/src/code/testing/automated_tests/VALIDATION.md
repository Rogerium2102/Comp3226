# Validation performed during preparation

## Source verification

The GitHub connector was used read-only to inspect the main branch tree and production modules at commit `342cb1ce75ac81071e74b593524973650ca417b5`. Repository checkout was blocked in the execution container by DNS/network access, and Playwright dependencies were not installed there. No remote changes were made.

Two source files were transcribed from the connector to a temporary validation directory and checked against their actual Git blob SHA-1 identifiers using `git hash-object`. Both matched exactly:

| Source file | Git blob SHA | Bytes |
| --- | --- | ---: |
| `Storage/CookieHandler.js` | `55db532f3822964f011626f59f2ac0ea2167629d` | 3154 |
| `banner/BannerHandler.js` | `2b8a38cd3f951ce7104b7d605712e21f41de40d2` | 4084 |

These temporary copies are not distributed in this ZIP. The tests always import the production source in the recipient's checkout.

## Actually executed (Node v22.16.0)

| Suite | Cases run | Pass | Fail |
| --- | ---: | ---: | ---: |
| Cookie listing and cache | 13 | 13 | 0 |
| Banner-handler unit tests | 7 | 4 | 3 |
| Total | 20 | 17 | 3 |

All new `.mjs` files were checked using `node --check`. The following banner assertions failed:

- REG-08: expected `{success:false, attempts:0}`, actual `{success:true, attempts:0}`.
- REG-09: expected no clicks on an unrelated Continue button; actual clicked Continue.
- REG-10: expected Reject all clicked when buttons had no HTML IDs; actual no clicks.

The 87 other unit/integration cases and 25 browser cases were designed against the reviewed source but **not executed here**. There is no full-extension pass rate, and no browser test result has been manufactured. Run the supplied scripts on the actual repository and use the generated reports for your evaluation. The unit mocks are not equivalent to real browser security semantics.
