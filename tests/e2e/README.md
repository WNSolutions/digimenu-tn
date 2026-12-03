# tests/e2e/

**End-to-end tests** with Playwright: the real release build, served as in production, opened in Chromium on a phone-sized screen with a slow network and a slower processor.

**Status:** The smoke test runs in CI on every pull request (#14). `npm run e2e` locally (Playwright's Chromium: `npx playwright install chromium` once).

## What runs

[`site.js`](site.js) builds the release (`tools/release/build.js`) and serves it with the real Worker (`platform/shell`) on an in-memory database with the demo café, the `_headers` rules (Content Security Policy, caching) and gzip, like the production edge. Nothing leaves the computer.

[`smoke.e2e.js`](smoke.e2e.js), on a 390 × 844 phone, French, during opening hours:

| Check | Limit | Requirement |
|---|---|---|
| First visit, before photos | ≤ 200 KB and ≤ 15 requests (compressed) | NFR-01 |
| Menu usable (an item's + button) | ≤ 3 s on typical 3G (1.6 Mbps, 150 ms) with a 4× slower processor; ≤ 8 s on weak 3G (400 kbps, 400 ms); ≤ 1.5 s on a repeat visit | NFR-02 |
| Customer journey | a table link opens at its table; a category tab brings its section up; English switches the whole menu; an item added stays after a reload; the waiter view shows the table and the item; no error in the console | US-01 to US-10 |

Each run prints the first visit's requests and sizes, so a growing page is easy to spot.

[`cafes.e2e.js`](cafes.e2e.js): the same page budget and speed limits for **real cafés**. It runs only when `E2E_CAFES` lists café folders (and `E2E_MEDIA` their media folder): the private deploy repository runs it on every change to a café or its media, so their menus, logos and photos never come here. `site.js` takes `cafes` and `media` for it.

[`notice.e2e.js`](notice.e2e.js): Admin signs in for the first time with a test code, writes the next privacy notice with the café's name (`{cafe}`), previews it, sees an empty text refused, publishes it; a customer's checkout then shows it with the café's name (#19).

## Rules

- Runs against the demo café on this computer; never against production data.
- Each step has a clear name, so a failure tells a maintainer where the journey broke.

## Still to add

- Check out with each enabled order type, and a signed-in staff screen receiving and accepting the order.
- Show-to-waiter when ordering is paused.
- Accessibility with axe-core (CI stage 11).

## Must not live here

- Real cafés' folders or media (the private deploy repository passes them to `cafes.e2e.js` at run time).

## Related

[Overview: main flows](../../docs/architecture/overview.md#main-flows) · [`tests/`](../README.md) · [CI](../../docs/operations/ci.md)
