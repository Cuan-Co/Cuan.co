# Cuan.Co design direction

Reading this as: a point-of-sale app for shop cashiers and owners, in a "brand counter" style.
Dial: ENERGY 2 / RHYTHM 2 / MOTION 1

| Decision | Reason |
| --- | --- |
| Dark green `#153f2d` | It is the logo's background, so the app and the logo read as one product. |
| Basket cream `#e8f0dc` | The logo's basket colour. Marks pressed controls and items without a photo. |
| Gold `#d9b988` | The logo's coin. Used only for the amount to pay, plus the ".co" in the wordmark. |
| Figtree | Its round, even letters match the wordmark, and its digits line up in price columns. |
| Receipt motif: torn edge, dashed line, label left and amount right | Cashiers already read receipts, so the cart, reports, and login share that form. |
| Navigation across the top, not a sidebar | The register needs the full width for catalogue and cart. The open tab joins the page like a folder tab. |
| Bottom navigation on phones | Keeps the four most used pages within thumb reach. |
| One large figure per page, the rest as receipt lines | Equal stat cards hide which number matters. |
| 6px corners, no shadows on the page | Shadows appear only on layers above the page: dialogs, menus, toasts, and the phone cart bar. |
| Motion only for dialogs, drawers, and state changes | Cashiers repeat the same steps all day. Animation would slow them down. |

Theme values live in `src/theme.js`.
