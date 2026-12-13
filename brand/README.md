# Hatch brand kit

![Hatch banner](banner.png)

**Hatch** helps Windows developers go from a repository link to a running project. The hatchling looks toward the next step. Its broken shell and three bright marks stay visible at small sizes.

## Pick an asset

| Use | Files |
| --- | --- |
| Primary logo on a light background | [SVG](hatch-on-light.svg) · [PNG](hatch-on-light.png) |
| Primary logo on a dark background | [SVG](hatch-on-dark.svg) · [PNG](hatch-on-dark.png) |
| Wordmark on a light background | [SVG](wordmark-on-light.svg) · [PNG](wordmark-on-light.png) |
| Wordmark on a dark background | [SVG](wordmark-on-dark.svg) · [PNG](wordmark-on-dark.png) |
| Avatar and app icon | [SVG](symbol.svg) · [PNG](icon.png) · [Windows ICO](icon.ico) |
| Full mascot illustration | [Transparent PNG](mascot.png) |
| 1280 × 640 social preview | [PNG](banner.png) · [SVG](banner.svg) |

The logo lettering is drawn as vector paths. Use the supplied outlines to keep its spacing and shapes consistent. Leave at least one quarter of the symbol height clear on every side. Use the symbol alone below 110 px of available width. Keep the cream outline on both light and dark surfaces.

## Colour and type

| Colour | Hex | Use |
| --- | --- | --- |
| Ink | `#211F1D` | Lettering, mascot, dark surfaces |
| Shell | `#FFF6E7` | Reversed lettering and outline |
| Tangerine | `#FF692F` | Shell and beak |
| Apricot | `#FF7844` | Primary actions with ink text |

Use Geist for headings and interface copy, and Geist Mono for commands and technical labels. Keep instructions short and explicit about what will change.

**Tagline**  From clone to first run.

Hatch is the product name. Use `hatchdesk` when referring to the command-line executable.

## Regenerating assets

Edit the hatchling in `brand/symbol.svg`. The three sound marks point out from the open beak. Keep their angle relative to the beak fixed. Change the lettering in `brand/wordmark-on-light.svg`. Run `npm run brand` on Windows to update the desktop icons, lockups, banner and website assets. Use `npm test` to detect inconsistent exports.
