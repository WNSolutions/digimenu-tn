# tools/tables/

A café's **table list**, `tables.csv` (`label;code`), with a **check code** for every table: 6 characters, Crockford base32 (no I, L, O or U), random per table ([ADR-0004](../../docs/adr/0004-permanent-table-link-and-hosts.md)). The code is the `k` in the printed link `/<café>/t/<table>?k=<code>`.

**Status:** Ready (2 Dec 2026, #25).

```bash
# New tables, each with a new code ("1-12" and "T1-T4" are ranges; "Bar" is one table)
node tools/tables/tables.js <folder>/tables.csv --add 1-12,T1-T4,Bar

# A code for every table that has none
node tools/tables/tables.js <folder>/tables.csv --fill
```

## Rules

- An existing table's code is **never changed**: it is printed on its card. Revoking a code is a separate step, with a new card.
- A label is never added twice, and never reused or renamed once printed.
- The tool writes the file in place and prints table labels only, never codes.
- Real cafés' table lists live in the private deploy repository only.

## Related

[`tools/validate/`](../validate/README.md) checks the list · [`tools/qr/`](../qr/README.md) prints the cards · [onboarding checklist](../../cafes/_template/CHECKLIST.md)
