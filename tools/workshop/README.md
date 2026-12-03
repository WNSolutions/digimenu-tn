# tools/workshop: practice cafés for the youth workshops

**For:** Ahmed and the trainers. **Status:** ready for the DigiMenu Lab (Group A Tue 15 Dec, Group B Sat 19 Dec). **Issue:** #30 (US-33).

One fictional café per pair of participants, on the **preview** only: `atelier-01` to `atelier-NN`. Each is a copy of the demo café (menu, photos, tables and their public check codes, modules) with:

- **one planted error** to find and fix, in turn:
  - a wrong price: Express at 15,000 DT;
  - a missing English name: Thé vert shows in French;
  - an item in the wrong place: Croissant among the drinks;
- **one Manager account** (`atelier01`, …) with a one-time code.

Their status is `demo`. Orders go to the café's staff screen (**Commandes**), at the table, and never ask for a name or a phone number (`dineInDetails: "none"`; WhatsApp and loyalty are off): no participant's details are ever stored, and nobody sees a real café's data. They show the demo café's logo and photos (the preview build's `--practice 30`).

## Running it

Deploy repository → **Actions** → **Workshop** → **Run workflow**, with the number of pairs (10 by default). The run summary is the trainer's sheet, for each café:
- its table-3 link;
- its Manager username and one-time code;
- the planted error and how to fix it.

It holds one-time codes: only you see it.

**Between groups, run it again.** Every practice café is reset:
- orders, menu history and loyalty wiped;
- the menu back to the demo's, with a new planted error;
- passwords erased, everyone signed out, and new codes.

Each preview deploy moves the practice cafés to the new release along with the demo café, so they never break between two workshops.

## The five tasks

The [participant guide](../../docs/guides/youth/guide.fr.md) ([English](../../docs/guides/youth/guide.en.md)) explains each one step by step, with screenshots.

1. Scan the café's table card: the menu opens at the right table.
2. Staff app → **Carte**: mark an item sold out, then available again.
3. **Carte**: change a price; check it on the menu.
4. **Tables**: show a table's QR code and scan it with the other phone.
5. Find the planted error and fix it.

## Files

`workshop.js` (the SQL, the trainer's sheet, `--repin` for deploys) · `workshop.test.js`.
