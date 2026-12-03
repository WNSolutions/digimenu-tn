# tests/snapshot/

**Snapshot tests**: record what the system produces for a known café, and fail when it changes without a reason.

**Status:** Runs in CI on every pull request (`npm run e2e`, [`menu.e2e.js`](menu.e2e.js), #14 stage 8). The snapshots are the page's **accessibility tree** (what a screen reader reads: headings, buttons, texts, prices), stored in [`menu/`](menu/) as YAML: stable across machines and fonts, and readable in a pull request. To accept a change on purpose: `UPDATE_SNAPSHOTS=1 npm run e2e`, then say why in the CHANGELOG.

## What lives here

For the [demo café](../../cafes/demo/README.md) and the [`all-on`](../../cafes/_fixtures/all-on/README.md) and [`all-off`](../../cafes/_fixtures/all-off/README.md) fixtures:

- the menu at a table, in French and English;
- the list with a fixed basket (two of the first item, one of the third), with its total;
- the checkout for each order type the café offers (dine-in from the table, takeaway without one).

## Rules

- Any difference must be **declared in the changelog** of the release (MOD-06). Updating a snapshot without saying why is not allowed.
- Snapshots of the five real cafés (old release vs new release) run from the private deploy repository, never here.
- Keep snapshots readable (formatted HTML, sorted keys) so a reviewer can see what changed.

## Must not live here

- Snapshots of real cafés.

## Related

[Module system: isolation rules](../../docs/architecture/modules.md#isolation-rules) · [`tests/`](../README.md)
