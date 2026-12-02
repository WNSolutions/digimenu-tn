# core/i18n/

**Interface texts of the core**, one file per language: `fr.json` and `en.json` (French and English only, D-071). Texts live outside the code, so adding or correcting a language never touches code (MOD-17).

A part of the page that loads on its own keeps its texts in its own folder, loaded with it: `order/` holds the texts of **Ma commande** (`core/app/order-track.js`), which loads only once the phone has sent an order; `info/` those of the café's **Info** sheet (`core/app/info-sheet.js`), which loads when the customer opens it.

**Status:** In use — [`fr.json`](fr.json) and [`en.json`](en.json) hold the customer page texts.

## What lives here

- Keys and texts for the core screens: menu, list, checkout, show-to-waiter, errors, privacy notice labels.
- Example key style: `list.empty`, `checkout.confirm`, `item.soldOut` (FR "Épuisé", EN "Sold out").

## Rules

- **Both files have exactly the same keys** (and so do the two files of each folder). CI fails otherwise. French is the fallback when a text is missing.
- Plain text only: no HTML in strings. Placeholders use `{name}` style.
- Prices are written the Tunisian way in both languages ("4,500 DT").
- Write for customers on a phone: short, friendly, no jargon.
- Machine translation is never published without human review.

## Must not live here

- Module texts: each module keeps its own `i18n/` folder in `modules/<key>/`.
- Menu content (item names and descriptions are café data in the database).
- Café-specific wording.

## Related

[`core/`](../README.md) · [module system](../../docs/architecture/modules.md)
