# ألعاب نبيل · Nabil Games — the identity

One system for the hub and all four games. Every page carries it inline, because
every game has to stay a single file that runs inside an iframe on the stores.

## Colour

| token | hex | used for |
| --- | --- | --- |
| night | `#080C16` | the page behind everything |
| ink | `#0D1220` | the game frame |
| panel | `#151D31` | cards, dialogs |
| panel-2 | `#1D2740` | buttons, chips |
| line | `#2B3654` | the 1px edge on every surface |
| gold | `#FFC94D` | the accent: anything the player presses |
| gold-deep | `#E8A93B` | the dark end of every gold gradient |
| ink-on-gold | `#1B1405` | text on gold |
| mint | `#4BE0A8` | ours: health, capture, go |
| rose | `#FF7096` | theirs: enemy, damage, stop |
| sky | `#8FB4FF` | information only |
| paper | `#EAF0FF` | body text |
| muted | `#9FB0D0` | secondary text |
| muted-2 | `#6D7C9E` | labels, numbers, footnotes |

Gold is never a background for body text, and never used for the enemy. One gold
element per screen is the thing you press.

## Type

- **Baloo Bhaijaan 2 (800)** — display: the wordmark, screen titles, big numbers,
  the mark. Rounded, Arabic-first, reads as a game rather than a dashboard.
- **Cairo (400/700)** — interface: everything you read or press.

Both are subset to the characters the pages use and embedded as woff2, so a game
still works with no network. Both are SIL Open Font License 1.1.

## Shape

- Cards 18px radius, buttons 14px, chips 10px, the mark 12px.
- Every surface: `linear-gradient(180deg, panel, darker)` + 1px `line` +
  `inset 0 1px 0 #ffffff12` for the top highlight.
- Primary action: gold gradient with `inset 0 1px 0 #ffffff8c` and a soft gold
  glow under it.
- Section headings carry a 3px gold tick (`--nb-tick`).
- Dialogs carry a 2px gold hairline across the top.
- Latin labels (BATTLE, RACING, CHESS) are uppercase, 0.16em tracking, gold-deep.

## Icons

A drawn set, in `icons.svg` as `<symbol>`s: 24×24 grid, 1.8 stroke, round caps and
joins, `currentColor`. Never emoji: emoji render differently on every phone and
read as placeholder work. Filled variants (play, triangles) use `fill` with no
stroke. Any page pulls them with `<svg class="i"><use href="#ic-…"/></svg>`.

## The mark

The letter ن — the first letter of نبيل — in Baloo, gold, on a night tile with a
gold hairline. It sits in every header and in the hub footer.

## Files

- `src/*.html` — the sources (no embedded assets)
- `brand/brand.css`, `brand/icons.svg` — the shared layer
- `tools/build.py` — inlines the fonts, the brand CSS and the icon sprite into
  every page between its markers, writing the finished files to `games/`
