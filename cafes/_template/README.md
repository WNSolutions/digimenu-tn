# cafes/_template/

The **onboarding template**: the files a maintainer fills in to bring a new café online, without writing code (US-33: live in at most 2 hours once the content is ready).

**Status:** Ready (2 Dec 2026, #25): the files below and the [onboarding checklist](CHECKLIST.md). The validator ([`tools/validate/`](../../tools/validate/README.md)) and the table tool ([`tools/tables/`](../../tools/tables/README.md)) check and complete them.

## Files

| File | Contains | Checked by |
|---|---|---|
| `info.json` | café configuration seed: slug, type of business (`restaurant`, `cafe`, `tea_room`, `bakery`, `fast_food`, `bar`, `hotel` or `other`, D-073), names FR/EN, languages, hours, ordering types, modules from the standard template, dine-in details setting, Google review link, starting release | [`cafe-config.schema.json`](../../core/schemas/cafe-config.schema.json) |
| `menu.csv` (or `menu.xlsx`) | one row per item or variant: category, sub-group, names FR/EN, description, price in dinars with 3 decimals, availability; optionally `photo`, the name of one of the café's photos (`media/<café>/items/<name>.webp`), on the item's first row | [`tools/import/`](../../tools/import/README.md) |
| `tables.csv` | one row per table: its label (e.g. `1`–`18`, `T1`–`T6`) and its check code, added by [`tools/tables/`](../../tools/tables/README.md) | [`tools/validate/`](../../tools/validate/README.md) |
| [`CHECKLIST.md`](CHECKLIST.md) | what to collect at the café visit, and the steps to go live | — |

## How it is used

1. A maintainer copies the template into the **private deploy repository**: `cafes/<slug>/onboarding/`.
2. The café's content is filled in there, never in this public repository.
3. The validator checks it (`node tools/validate/cafe.js <folder> --media <media folder>`), and the deploy repository's checks run it on every pull request.
4. The deploy repository's **Café** workflow loads it on production, then opens it on the agreed day ([checklist](CHECKLIST.md) §4).

## Rules

- The template holds **placeholders only**, never real content.
- New cafés start from the standard modules: `order_types` (dine-in), `send_order`, `languages`, and `google_review` when the café has a review link.
- The manager account is created in the admin app; **passwords are never written in any file**.

## Must not live here

- A filled-in template for a real café.

## Related

[`cafes/`](../README.md) · [ADR-0003](../../docs/adr/0003-public-toolkit-and-private-deploy-repo.md)
