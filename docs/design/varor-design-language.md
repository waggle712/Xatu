# Varor design language

The rules behind every screen of the app since December 2026. Colours, sizes and fonts live in
`packages/ui` and `docs/brand-kit/tokens.json`; this page says how to use them.

## The idea

**Everything here was made by someone you can name.** Large shops hide the seller; Varor signs
every product with its maker. On a product photo the maker's name hangs from a small white tag, the
way a shop ties a tag to a handmade thing (`SwingTag`). It is the one ornament in the app, so
nothing else is allowed to decorate.

## Layout: shelves, not cards

- The page is Glimmer. Content sits on white bands that run from edge to edge, with a thin strip of
  Glimmer between them (`Band`, `Block`). No stacks of rounded boxes with a shadow each.
- Photos are the largest thing on every buying screen. They use a small radius (8), buttons 12,
  sheets 24. Corners say what a thing is, so do not give everything the same one.
- Lines separate rows inside a band. Shadows are only for things that float over the page.
- One primary button per screen, at the bottom, where the thumb is (`BottomBar`).
- A section without data is not shown. An empty page says what to do next.

## Colour: one job each

| Colour | Token | Job |
| --- | --- | --- |
| Dark green #0A3323 | `ink`, `brand`, `marigold`, `plum` | Text, the primary button, dark panels |
| Glimmer #F6E9DA | `surface`, `onPlum` | The page behind the bands |
| White #FFFFFF | `surfaceRaised` | Bands, sheets, inputs, the maker's tag |
| Moss #839958 | `brandFill`, `sageSoft` | Progress, switches, "done" |
| Rosy #D3968C | `coral`, `coralSoft` | Saved hearts, gifts, seasons, counts |
| Midnight #105666 | `midnight`, `midnightSoft` | Checked facts only: verified maker, delivery, privacy |

Some token names (`plum`, `marigold`, `blush`) are older than these colours. They name the job, not
the shade. White text on Moss and any text in Rosy fail the contrast check, so neither is used.
Dark theme has its own values; nothing is inverted automatically.

## Type

- English is set in **Figtree**, Tamil in **Noto Sans Tamil**. `Text` picks the font by script, so a
  Tamil product name inside an English sentence is still drawn properly.
- Sizes are named by job: `hero`, `display`, `title`, `heading`, `body`, `label`, `caption`, `price`,
  `nav`. Never set a size in a screen.
- Weight and size make the hierarchy. No capitals for labels, no line of small text above a heading,
  no middle dots between facts: use a comma, a new line or a separate column.

## Pictures

- Products, shops and reels show only what the maker uploaded. No picture ever stands in for one.
- Category tiles use a real product from that category, from the server.
- Empty, error and offline pages draw the bag from the logo and change what it holds (`BagArt`).
- A missing photo is a quiet panel, not a broken image. Every photo has a blurred preview and a fixed
  shape, so the page never jumps.

## Motion

Things move only when the person does something: a press settles, a heart fills, a sheet rises, a tab
line slides. The one exception is the launch, where the name is written under the crane in about a
second, once per cold start. With reduced motion the end state is simply there. Nothing plays itself.

## Two sides, two menus

Buying: Home, Explore, Wishlist, Orders, Profile. Selling: Home, Orders, Products, Earnings, Shop. A
maker moves between them from Profile and from the Shop tab. Both use the same bar (`BottomNav`).

## Building a page

| Need | Use |
| --- | --- |
| Inner page with a title | `SimplePage` (`flush` for bands, `below` for tabs, `footer` for the button) |
| A page of the selling side | `MakerPage` |
| Section on a band | `Block` with `SectionTitle` |
| Settings-like list | `MenuGroup`, `MenuRow`, `MenuToggle` |
| Amounts | `Bill` |
| Choice with a reason to pick | `OptionRow`, `Chip` |
| Loading, empty, error, offline | `Skeleton`, `EmptyState`, `ErrorState`, `OfflineBanner` |

Every page also needs: Tamil and English text, 48-point touch targets, a spoken label for each
control, and a layout that still works with text at 200%.
