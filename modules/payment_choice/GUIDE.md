# payment_choice (M-04): how the customer will pay

**For:** maintainers. **Status:** experimental (0.1.0). **Issue:** #29 (US-18).

## What it does

At checkout the customer reads **"Vous paierez comment ?"** and picks one of the ways the café accepts: **Espèces**, **Carte bancaire**, **Paiement mobile**. Nothing is chosen in advance. Staff read **"Paiement : carte bancaire"** on the order card, on every staff device; with `whatsapp_handoff`, the WhatsApp message carries the same line after the total.

**No payment happens in DigiMenu.** The customer pays the café as usual; this only tells staff what to bring (change, the card machine). French, Arabic, English.

## Switching it on for a café

1. Staff app → café → **Modules** → **Choix du paiement** → switch on (a live café: a request Admin approves).
2. Staff app → **Infos** → **Choix du paiement**: tick what the café really accepts (cash and card unless changed), and whether the choice is **required**.
3. Check on a phone: send a test order and pick a way to pay; the order card shows it.

Off: nothing is asked and orders carry nothing.

## Rules

- Offer only what the café accepts. If the card machine is broken for the day, untick card in **Infos**: the next customers will not see it. With one way left (or none), nothing is asked, even if the choice is required.
- The server checks the answer against the café's list and refuses anything else (the phone says a choice is no longer offered). Left empty, the order goes through unless the choice is required.
- Stores only `orders.ext.payment_choice.method` (`cash`, `card` or `mobile`) with the order. No card number or anything about the customer's bank, ever.

## Files

`module.json` · `settings.schema.json` · `client.js` (the question at checkout) · `server.js` (the check and the line on the order card) · `i18n/` · `tests/`.
