# tools/import/

The **menu import tool**: reads a café's menu from the spreadsheet template (CSV, or XLSX saved as CSV) and loads it into the database through the admin API.

**Status:** In progress — reading and checking the spreadsheet is done ([`menu-csv.js`](menu-csv.js), Sprint 1). Loading into the database through the admin API comes with the Worker; used for the real menus in Sprint 2.

## What it does

1. Reads `menu.csv` from the café's onboarding folder ([template](../../cafes/_template/README.md)).
2. Checks every row: required French name, price with at most 3 decimals ("4,5" and "4.500" mean 4,500 DT; a whole number such as "4500" could be 4,500 DT or 4 500,000 DT, so the row is reported and must be written with a comma, D-045), known category, valid variants.
3. **Skips bad rows and reports them** in plain language; the rest of the menu still loads (MOD-12).
4. Writes the menu as a new menu revision, logged with source `import`, so it can be undone.
5. Lists missing English translations. Columns ending in `_ar` (an older template) are ignored, with one warning: DigiMenu shows French and English only (D-071, [ADR-0015](../../docs/adr/0015-languages-french-english.md)).
6. Reads the optional `photo` column (#29): the name of one of the café's photos, on the item's first row. A name that is not one (capitals, spaces, `.webp`) is reported and left out; the item still loads. The release build checks that the files exist.

## Rules

- Prices are converted to integer millimes once, here; nothing downstream parses prices again.
- The import goes through the admin API and its permission checks, never straight into the database.
- A dry-run mode shows what would change without writing anything.

## Must not live here

- Real menu files: they stay in the private deploy repository.

## Related

[Data model](../../docs/architecture/data-model.md) · [`tools/`](../README.md)
