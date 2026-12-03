# platform/admin/

The **admin app**, served on the separate staff/admin host. One app, with screens shown according to the signed-in role.

**Status:** In progress — sign-in (first password with a one-time code, password stretched on the device, ADR-0006), the orders screen (new orders every 10 s with a sound, "Reçue" / "Pas reçue" for WhatsApp orders, accept, ready, served) and the menu editor (sold out for staff, prices for managers, D-045 question for whole numbers) are built. French and English (ADR-0015). **Accounts (#18, 25 Nov 2026):** the **Équipe** tab (Manager: Staff of their café; Admin: every café account and its role) creates accounts and gives one-time codes shown once, disables and re-enables; **Mon compte** (everyone) lists the devices signed in and signs one or all others out, changes the own password and signs out ([`team.js`](team.js)). A Maintainer sees test orders only and no loyalty panel. **Visites (#27):** visits per day, week, table, language and hour for the Manager, Maintainer and Admin, and Admin's impact files (one CSV for all cafés, one per café) ([`visits.js`](visits.js)). **Confidentialité (#19, Admin):** the privacy notice's short and full texts and its two opt-in boxes in French and English, a preview as the checkout shows them, publication of the next version after one confirmation, and every earlier version readable ([`notice.js`](notice.js)). **Look (D-072, 3 Dec 2026):** signed out, the DigiMenu brand (D-068); signed in, the look of the café on screen, like its menu: its colour, its own theme if it has one (page, cards, text, rules, buttons, display font) and its logo in the top bar. For Admin it follows the café chosen.

## What lives here

| Screen | Roles |
|---|---|
| Sign-in, "My devices", change password, reset with a one-time code | everyone |
| **Staff screen**: incoming orders, accept / ready / served / reject, pause ordering, "Start shift" | Staff, Manager, Admin |
| **Menu editor**: availability, prices, items, variants, translations, history and undo | Manager, Admin; Staff for availability; Maintainer at setup |
| **Manager dashboard**: sales through DigiMenu, best sellers, busy hours | Manager (own café), Admin |
| **Maintainer screens**: café settings, tables and QR cards, module switches, roll back a café | Maintainer (assigned cafés), Admin |
| **Admin overview**: releases, modules, health, quota alerts, impact export | Admin |
| **Customer records** and **privacy notice** editor | Admin only |

## Rules

- Permissions are **checked on the server**. Hiding a button is never the protection.
- Settings forms are **generated from JSON Schemas** (core and module settings), not hand-coded per module.
- French and English ([ADR-0015](../../docs/adr/0015-languages-french-english.md)); usable on a 360 px phone in portrait and on a tablet in landscape.
- All customer text (names, notes) is displayed as plain text.
- Small Web Components only (e.g. a price input, language tabs); no UI framework ([ADR-0002](../../docs/adr/0002-cloudflare-worker-d1-plain-javascript.md)).

## Must not live here

- Customer-facing menu pages (they are in the release, see [`core/`](../../core/README.md)).
- Direct database access: the app talks only to the admin API of the [shell](../shell/README.md).

## Related

[Data model: roles](../../docs/architecture/data-model.md#roles-and-what-each-one-can-reach) · [ADR-0006](../../docs/adr/0006-accounts-passwords-and-roles.md) · [`platform/`](../README.md)
