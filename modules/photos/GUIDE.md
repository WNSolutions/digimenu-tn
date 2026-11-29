# photos (M-08): item photos

**For:** maintainers. **Status:** experimental (0.1.0). **Issue:** #29 (US-23).

## What it does

On each item the café chooses, customers see a small photo at the start of the row (on the right in Arabic), with the price moved under the description. The item sheet shows a larger photo at the top (16:9, at most 200 px high).

- Photos load only as they come near the screen.
- In data-saving mode (Save-Data on the phone), no photo loads until the customer taps **Afficher les photos**, for that visit.
- A photo that fails to load is removed with its frame: no empty box.

## The files

Photos are the café's own files, published with the static site, so they never use the free plan's request quota. They live in the private deploy repository, never in this one (D-022):

```text
media/<café>/items/
├── <name>.thumb.webp   thumbnail for the row: at most 30 KB, 96 to 512 px a side (square, 192 × 192 is ideal)
└── <name>.webp         enlarged photo for the sheet: at most 120 KB, 320 to 1600 px a side (16:9, 960 × 540 is ideal)
```

- **WebP only.** `<name>`: lowercase letters, digits and hyphens, for example `jus-orange`. The name is what staff choose in Carte, so make it say what it shows.
- Every photo needs both files. The release build checks the weight, size and pair of every file, and stops naming the file to fix.
- To prepare them without installing anything: open each photo in [Squoosh](https://squoosh.app) (free, runs in the browser, nothing is uploaded), resize, choose WebP, lower the quality until the size fits, and download. Do it twice: once for the thumbnail, once for the enlarged photo.

## Switching it on for a café

1. **Written OK first.** Only photos the café gave or approved in writing, and no person who can be recognised. See the deploy repository's `media/README.md`.
2. Add the files to `media/<café>/items/` in the deploy repository, then deploy. The build lists them in `/media/<café>/photos.json`.
3. Staff app → café → **Modules** → **Photos des articles** → switch on (a live café: a request Admin approves).
4. Give items their photo, either way:
   - **Carte** → open an item → **Photos des articles** → choose the photo (a preview shows it) → **Enregistrer**. Each save is one change in the menu's **Versions**, with undo.
   - The menu spreadsheet's optional `photo` column, on the item's first row, for many items at once.
5. Check on a phone: the photo in the row and in the sheet.

Off: nothing is shown and nothing is loaded; the items keep their photo name, ready if it is switched on again.

## Rules

- The server accepts only a photo the café has on the site (`photo_missing` otherwise). If a file is later removed, the item shows no photo, and Carte marks it "(plus sur le site)".
- A module gives a photo **name**, never an address: the core builds `/media/<café>/items/<name>.thumb.webp` and `<name>.webp`, so a photo can only come from the café's own folder.
- Stores only `items.ext.photos.photo`. No order data, no customer data, no outside service.

## Files

`module.json` · `item.schema.json` (the photo name; `x-source: photos` makes the editor offer the café's list) · `client.js` (gives the core the name) · `i18n/` · `tests/`.

The core draws the photos (`core/app/item-extras.js`, loaded only when a module adds to items); the build checks the files (`tools/release/photos.js`); the server checks the name (`platform/shell/src/photos.js`).
