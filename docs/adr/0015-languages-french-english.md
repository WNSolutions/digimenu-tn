# ADR-0015: DigiMenu speaks French and English only

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-02 |
| **Source decisions** | D-071 (extends D-070) · amends [ADR-0008](0008-module-system.md) and [ADR-0010](0010-customer-data-consent-and-deletion.md) (FR/AR/EN texts become FR/EN), [ADR-0011](0011-design-language-hig-inspired.md) (right-to-left layout) and [ADR-0014](0014-cafe-themes.md) (Arabic font note) |
| **Deciders** | Ahmed (project lead) |

## Context

Until now every screen existed in French, Arabic and English, the customer menu turned right-to-left in Arabic, the staff app was French and Arabic, and CI refused a pull request whose Arabic texts were missing. The first café, Jobi, chose French and English for its menu (D-070). On 2 Dec 2026 Ahmed decided that DigiMenu uses only French and English, and that Arabic is removed fully, not just switched off.

## Decision

We will support exactly two languages, **French (`fr`) and English (`en`)**, everywhere:

1. **Customer menu:** French and English, with the French fallback for any text a café has not translated. No right-to-left layout, no `dir` handling, no Arabic font.
2. **Staff app:** French and English (it was French and Arabic). The choice is kept on the device (`dm:admin:lang`); a phone in English starts in English.
3. **Contracts:** `Lang` is `'fr' | 'en'`; a localized text is `{ fr, en? }`; the café configuration schema accepts only `fr` and `en` in `languages`; a module ships `i18n/fr.json` and `i18n/en.json` (and `staff.fr.json` / `staff.en.json` when it has staff texts), with the same keys. Server lists (orders, consents, visits, menu and info editors) accept `fr` and `en`.
4. **Old values are harmless:** a phone or café file that still says `ar` falls back to French (or to the phone's next language); a text's `ar` entry is dropped when the menu is built; an Arabic visit counted before this change shows under "other"; the menu import ignores `*_ar` columns with one warning.
5. **CI** checks French and English only: the same keys in both files, every placeholder kept, French required.

## Consequences

- **Positive:** one less language to write, check and test on every screen; smaller customer core and staff app; no right-to-left edge cases (mixed-direction prices and table labels); the youth guide and the workshop stay in two languages.
- **Negative / costs:** customers who read only Arabic see the menu in French or English. Free text a customer types (a note, a first name) may still be in any script; it is stored and shown as typed.
- **Follow-ups:** the private deploy repository's café files drop their Arabic columns and texts; design documents keep their Arabic screenshots only as history.

## Alternatives considered

| Option | Why not |
|---|---|
| Keep Arabic in the code, switched off per café | Ahmed chose full removal: code and CI that nobody uses still cost every change |
| Staff app in French only | English helps youth maintainers and staff who prefer it; Ahmed chose French + English |

## References

[ADR-0011](0011-design-language-hig-inspired.md) · [ADR-0014](0014-cafe-themes.md) · [`core/i18n.js`](../../core/i18n.js) · [`core/i18n/README.md`](../../core/i18n/README.md) · [Module system](../architecture/modules.md)
