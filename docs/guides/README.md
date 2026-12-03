# Guides

Guides for the people who use DigiMenu, written for them in French and English (D-071). Screenshots come from the practice cafés, never from a real café.

| Guide | For | Languages |
|---|---|---|
| [DigiMenu Lab · participant guide](youth/guide.fr.md) | Youth workshop participants (#30): the customer menu, the staff area, the five practical tasks, putting a real café's menu online, helping a café | [Français](youth/guide.fr.md) · [English](youth/guide.en.md) |

**Maintainers:** a café's onboarding is in the [onboarding checklist](../../cafes/_template/CHECKLIST.md); the trainers' side of the workshop (practice cafés, resets) in [`tools/workshop/`](../../tools/workshop/README.md).

**Updating screenshots:** run the dev server with a practice café, the preview's address and edits kept (`node tools/dev/server.js --cafe <practice café folder> --media <folder> --origin <preview address> --keep-edits`), take phone-size screenshots (390 px wide), and save them as WebP in `img/` with the language first (`fr-…`, `en-…`).
