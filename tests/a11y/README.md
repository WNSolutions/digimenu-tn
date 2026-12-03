# tests/a11y/

**Accessibility tests** with axe-core inside Playwright, in French and English.

**Status:** Runs in CI on every pull request (`npm run e2e`, [`a11y.e2e.js`](a11y.e2e.js), #14 stage 11): axe-core with the WCAG 2.0/2.1 A and AA rules, on a 390 px phone, through the real release build. Any violation fails, with the rule, the page and the elements named.

## Pages checked

Customer (French and English): menu at a table, item sheet, list, show-to-waiter, checkout. Staff app: sign-in, first sign-in, orders, menu, privacy notice. Still to add: order status after sending, the loyalty card, the other staff tabs.

## Target: WCAG 2.1 AA (NFR-07)

- Text contrast at least 4.5:1, including the café's brand colour.
- Tap targets at least 44 × 44 px; body text at least 16 px; zoom never blocked.
- Icon buttons have text labels for screen readers; state is never shown by colour only (e.g. "Sold out" is written, not just greyed).
- Every page declares its language and direction (`lang`, `dir`).

## Rules

- A violation blocks the release. A rule may be disabled only for a documented false positive, with a comment.
- Automated checks do not replace a quick manual check on a real phone before each release.

## Must not live here

- Tests against real cafés.

## Related

[`tests/`](../README.md) · [`core/`](../../core/README.md)
