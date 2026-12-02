# tools/validate/

Checks a **café's onboarding folder** before it is loaded: the configuration, the menu, the tables and the media, all at once, with every problem named in plain words.

**Status:** Ready for onboarding (2 Dec 2026, #25). The server's own checks (the staff app's editors, the pin pre-flight) still use their own rules; sharing one validator with them is planned for v1.0.

```bash
node tools/validate/cafe.js <folder> [--media <media folder>] [--live]
```

`<folder>` holds `info.json`, `menu.csv` and `tables.csv` (the deploy repository's `cafes/<slug>/onboarding/`, or `cafes/demo`). `--media` is the folder holding `<slug>/` with the café's logo, cover and photos. `--live` adds what a café needs to open: at least one table, each with a check code.

## What it checks

1. `info.json` against [`cafe-config.schema.json`](../../core/schemas/cafe-config.schema.json), with [`schema.js`](schema.js): a small JSON Schema checker (no dependency) that refuses any keyword it does not know.
2. The folder is named after the slug; a café to open is not a demo.
3. Rules the schema cannot express: the default language is enabled; each order type goes through a channel module that is switched on; modules exist, their `requires`, `requiresAnyOf` and `conflicts`, and their settings against their own settings schema.
4. Colours: the café's accent and theme pass the contrast checks (ADR-0012, ADR-0014).
5. The menu, read exactly as the seed tool reads it: rows to fix, warnings, missing translations, photos named in the menu.
6. Logo (at most 30 KB), cover (at most 120 KB) and item photos (the release build's limits) exist.
7. Tables: unique labels that fit in a link, check codes of the right form and all different.

Errors stop the load (exit code 1). Warnings are printed and do not fail: missing translations, a module switched on without a setting it needs (for example `google_review` without its link), tables without a code before `--live`. The report gives counts and file names, never a check code.

## Must not live here

- Real café configurations (pass them as a file path from the private deploy repository).

## Related

[Onboarding checklist](../../cafes/_template/CHECKLIST.md) · [Module system: validation](../../docs/architecture/modules.md#per-café-configuration-and-validation) · [`tools/`](../README.md)
