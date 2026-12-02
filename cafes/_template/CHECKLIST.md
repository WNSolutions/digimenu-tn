# Onboarding checklist

From a café's yes to its first order (US-33). Work in the **private deploy repository**, in `cafes/<slug>/onboarding/`, never in this public toolkit. Tick each line in the café's onboarding issue.

## 1. At the café visit

- [ ] **Written OK** from the owner to use the café's name, logo, menu and photos on DigiMenu (and in project reports, D-058). Kept with the partner files, outside git.
- [ ] **Slug** agreed with the project lead: lowercase letters, digits and hyphens, 2 to 32 characters. It is in every printed link and never changes once a card is printed.
- [ ] **Menu**: the printed menu, or a photo of every page. Prices exactly as printed.
- [ ] **Tables**: how many, and how the café names them (`1` to `18`, `T1` to `T4` for the terrace…). Labels are never reused or renamed.
- [ ] **Opening hours** for each day.
- [ ] **Logo**: the original file if the café has one (square, or a transparent version).
- [ ] **Ordering**: menu only, dine-in orders to the staff screen, WhatsApp hand-off, takeaway. Who receives orders on which device.
- [ ] **Optional modules**: payment choice (which ways), allergens and diet tags, item photos, loyalty card (stamps and reward), Google review link (from the café's Google Business Profile, "Demander des avis").
- [ ] **Who manages the menu** at the café (the Manager account) and who serves (Staff accounts). Names stay in the partner files, never in git.

## 2. Fill in the files

Copy this folder to `cafes/<slug>/onboarding/` in the deploy repository, then:

- [ ] `info.json`: slug, names (French required, English recommended), hours, colour, ordering, modules. Field by field: [`cafe-config.schema.json`](../../core/schemas/cafe-config.schema.json).
- [ ] `menu.csv`: one row per price ([import rules](../../tools/import/README.md)). Write prices with a comma: `4,500` (a bare `4500` is refused, D-045).
- [ ] `tables.csv`: add the tables, each with a new check code:

  ```bash
  node tools/tables/tables.js ../digimenu-deploy-monastir/cafes/<slug>/onboarding/tables.csv --add 1-12,T1-T4
  ```

- [ ] Logo, cover and item photos in the deploy repository's `media/<slug>/` (logo at most 30 KB; photos: [`tools/release/photos.js`](../../tools/release/photos.js) limits).
- [ ] **Privacy gate** ([ADR-0010](../../docs/adr/0010-customer-data-consent-and-deletion.md) §11): until it has passed, set `ordering.types` to `{}` (menu and show-to-waiter only), so no customer details are asked.

## 3. Check

```bash
node tools/validate/cafe.js ../digimenu-deploy-monastir/cafes/<slug>/onboarding --media ../digimenu-deploy-monastir/media
```

- [ ] No error. Read every warning (missing translations, a module switched on without its setting) and decide.
- [ ] Look at it as a customer: `node tools/dev/server.js --cafe <folder> --media <media folder>`, then open `http://localhost:8787/<slug>` on a phone-sized window, in French and in English.
- [ ] Open a pull request in the deploy repository: its checks run the same validator on every café folder.

## 4. Load and open

In the deploy repository's Actions:

- [ ] Record the written OK: `cafes/<slug>/written-ok.json` with the date and where the signed OK is kept (no personal data). Without it, the café cannot be loaded.
- [ ] **Café** workflow, action `load`: puts the café on production on the stable release, status "setting up". Loading again replaces its menu and tables until it opens; once open, the menu changes in the staff app only.
- [ ] **Accounts** workflow: the café's Manager (and Staff). Each person sets their own password with the one-time code.
- [ ] Print the table cards (`npm run cards`, from the deploy repository's files) and scan each design with three phones before printing all of them.
- [ ] On the day, **Café** workflow, action `open`: the café is live from that day (its visits and sales count from then).
- [ ] Watch the first service with the staff, then note the café as live in the partner records.
