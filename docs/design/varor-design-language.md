# Varor design language

The rules behind every screen of the app since December 2026. Colours, sizes and fonts live in
`packages/ui` and `docs/brand-kit/tokens.json`; this page says how to use them.

## The idea

**Everything here was made by someone you can name.** Large shops hide the seller; Varor signs
every product with its maker. On a product photo the maker's name hangs from a small white tag, the
way a shop ties a tag to a handmade thing (`SwingTag`). It is the one ornament in the app, so
nothing else is allowed to decorate.

## Layout: white cards on Glimmer

Since the redesign of 31 December 2026 (before it: white shelves from edge to edge).

- The page is Glimmer. What can be opened or changed sits on white cards with a thin line (`line`),
  radius 12 and 16 dp to the page's edge: products (`ProductTile`), menus (`MenuGroup`), a maker's
  product list. Headings and plain words stand on the page itself. No shadow on a card.
- One product card everywhere (`ProductTile`): the photo with its stock, then price, name, maker, days
  and distance. Every word comes from the server; what the server leaves out is not shown.
- Home puts three products in a row (`TileGrid dense`), the other lists two. A narrow card has smaller,
  lighter words. With large text (1.4 and up) or on a very small phone the row goes back to two.
- `Band` and `Block` still run from edge to edge where a page is read from top to bottom, such as a
  product's page.
- Photos are the largest thing on every buying screen. Loose photos have radius 8, cards and buttons
  12, the film's banner 16, sheets 24.
- Lines separate rows inside a card. Shadows are only for things that float over the page.
- Products come before everything else: the first ones are visible without scrolling on Home, Explore,
  a category and a shop.
- With large text a row turns into two lines (words, then the button) before a word is broken.
- One primary button per screen, at the bottom, where the thumb is (`BottomBar`).
- Home is the one page with a stage: the green top (place, search, and the film when it is on) runs
  from edge to edge, and a white sheet with round corners (24) and a soft shadow lies over its lower
  edge. On the sheet the rows follow each other without strips; a tinted row fades in and out of the
  white (`Blend`). The film is a round banner that is never cropped; the categories follow as round
  tiles in one line, then the products.
- A section without data is not shown. An empty page says what to do next.

## Colour: one job each

| Colour             | Token                              | Job                                                   |
| ------------------ | ---------------------------------- | ----------------------------------------------------- |
| Dark green #0A3323 | `ink`, `brand`, `marigold`, `plum` | Text, the primary button, dark panels                 |
| Glimmer #F6E9DA    | `surface`, `onPlum`                | The page behind the bands                             |
| White #FFFFFF      | `surfaceRaised`                    | Bands, sheets, inputs, the maker's tag                |
| Moss #839958       | `brandFill`, `sageSoft`            | Progress, switches, "done"                            |
| Rosy #D3968C       | `coral`, `coralSoft`               | Saved hearts, gifts, seasons, counts                  |
| Midnight #105666   | `midnight`, `midnightSoft`         | Checked facts only: verified maker, delivery, privacy |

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
line slides, the bag count bumps when something is added. A sheet follows the finger, springs back if
it is let go early, and closes when it is pulled far or fast enough.

Five things move without a press, and nothing else does:

- The launch, once per cold start: the crane of the logo beats its wing, the bag swings and the name
  is written under it; then it flies off and takes the green with it, and Home is there. A little
  over a second. While a slow phone still draws Home, the crane stays in the air.
- The garland of a festival: it swings once when it appears, then hangs still.
- A reel: it plays while it fills the screen. It stops when a sheet opens over it, when the person
  leaves the tab, and when the app goes to the background. The next reel is loaded early, never more.
- The dots on a photo of several products: they appear one after another the first time the photo is
  seen, then stay still.
- The film at the top of Home (flag `home-animation`, off by default): 18 seconds, no sound, over and
  over. It rests when it is scrolled away, when another page is open and when the app is in the
  background.

With reduced motion the end state is simply there, the film is one still picture, and a reel waits
for the play button.

## Festivals

- Every festival has a real photo, a garland and a ground colour (`features/season`), never a
  drawing. The photo shows the day itself: sugarcane, a golu, a pookalam, a lantern. The garlands are
  put together from photos of real flowers, leaves, lamps and lanterns. All photos are free to use;
  where each one comes from is in `assets/season/SOURCES.md`.
- No living person's face. Where the photo is a statue of a god (Krishna Jayanthi, Vinayagar
  Chaturthi, Buddha Purnima), words stand under the face, never on it, and it is never used in a game.
- Never the national flag or its wheel: it must not be used for trade. The national days show a
  circle of orange, white and green flowers.
- The brand does not change: logo, green, type and menus stay as they are. The festival is the
  garland along the top of Home, one card, its own page and a line under the name at the launch.
- The colours live in `packages/ui/src/festive.ts` and are used for festivals and games only.
- Before the day the card shows the name and how many days are left; the greeting comes on the day.
- Good Friday and Muharram are days of mourning and have no festive look.
- The card leads to what makers near you really sell for that day. A shelf with nothing is not there.
- The list is for one year (`calendar.ts`). Add the next year's lines when the government lists are
  out, usually in October. After the last line there is simply no festival look.

## Small games

- A game takes a minute, needs no account and ends at real products from nearby makers.
- No coins, points, prizes, coupons or streaks that can be lost: nothing to win and nothing to lose.
- **A new game every day.** Each day of the week has its own game, all from things made by hand here,
  and every date has its own puzzle, the same for everyone: Monday a kolam in one go, Tuesday lamps to
  light, Wednesday pallanguzhi, Thursday mixing a dye, Friday stringing a garland, Saturday weaving a
  motif, Sunday the potter's wheel. The last seven days stay open, so a missed day is not lost.
- The boards are photos or look like the real thing: earth, wood, flowers, clay lamps, cloth. No
  cartoons.
- Every puzzle can be solved (the tests solve each one), "Help me" always shows a right next step, and
  every move is a press, so nobody has to slide.
- **Which do you like?** Two products at a time, from two makers where there are two. At the end the
  chosen ones stand together with their hearts.

## Shopping from a picture or a video

- **Reels.** One video fills the screen. The maker, the caption and a row of tagged products sit at
  the bottom on a soft shade; like, comments, share and sound are on the right.
- **Quick view.** A tagged product opens in a sheet over the reel or the photo, not on a new page, so
  the person comes back to the same place. It shows photo, name, maker, price, options, stock, Add to
  bag, Buy now and the way to the full page. A sold-out or missing product says so there.
- **Dots.** Only on a photo with two or more products (a collection), never on a product's own photo.
  A place is saved as a share of the width and height, so it lands on the same thing on every screen.
  Every dotted product is also in the list under the photo, for people who cannot see or hit a dot.
- **Who may tag.** Makers tag only their own products. New reels and new or changed photos wait for
  staff, and the maker is told what happened.

## Finding things

- Filters open in one sheet: a draft that changes nothing until Apply, with the number of choices on
  each part. What is on shows above the results as chips that come off one at a time.
- Filtering, sorting and counting happen on the server, over everything, not over the page that
  happens to be loaded.

## Two sides, two menus

Buying: Home, Explore, Reels, Orders, Profile (Wishlist takes the place of Reels while reels are
switched off). Selling: Home, Orders, Products, Earnings, Shop. A
maker moves between them from Profile and from the Shop tab. Both use the same bar (`BottomNav`).

The bar floats over the page as a pill of glass (`Glass`):

- Scrolling down makes it smaller and hides the names; scrolling up, or opening another place,
  brings them back. Names stay under the icons at the top of a page because many buyers are new to
  the app.
- A finger can slide along it. The mark follows the finger, and the place opens when the finger
  lifts. A tap works as before, and nothing can only be done by sliding.
- iPhones with iOS 26 or later draw Apple's own Liquid Glass. Android and older iPhones get the same
  shape in a see-through tint (`glass*` colours), without live blur.
- Over a reel it is always the dark one (`onDark`).

A new page inside a tab must leave room for it: spread `useNavScroll()` on the list and add
`useNavSpace()` to the bottom padding. Both give nothing outside the tabs.

## Building a page

| Need                           | Use                                                                         |
| ------------------------------ | --------------------------------------------------------------------------- |
| Inner page with a title        | `SimplePage` (`flush` for bands, `below` for tabs, `footer` for the button) |
| A page of the selling side     | `MakerPage`                                                                 |
| Section on a band              | `Block` with `SectionTitle`                                                 |
| Settings-like list             | `MenuGroup`, `MenuRow`, `MenuToggle`                                        |
| Amounts                        | `Bill`                                                                      |
| Choice with a reason to pick   | `OptionRow`, `Chip`                                                         |
| Something over the page        | `Sheet`, `ChoiceSheet`                                                      |
| A tagged product               | `ProductQuickView`                                                          |
| Filters with results           | `ProductBrowser`, `FilterSheet`                                             |
| A photo with several products  | `CollectionPhoto`                                                           |
| Loading, empty, error, offline | `Skeleton`, `EmptyState`, `ErrorState`, `OfflineBanner`                     |

Every page also needs: Tamil and English text, 48-point touch targets, a spoken label for each
control, and a layout that still works with text at 200%.
