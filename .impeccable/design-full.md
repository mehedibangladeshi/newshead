---
name: NewsHead
description: "A matte, bilingual news reader with three views of the same edition."
colors:
  newshead-red: "#e1483a"
  soft-red: "#ff9d92"
  red-wash: "#381f1c"
  matte-page: "#121212"
  warm-masthead: "#211715"
  warm-card: "#201816"
  warm-rule: "#49312b"
  paper-ink: "#f8f4f1"
  muted-ink: "#d6bfb8"
typography:
  body:
    fontFamily: "system-ui, sans-serif"
    fontSize: "100%"
    lineHeight: 1.45
  bengali-body:
    fontFamily: "Noto Sans Bengali, Kohinoor Bangla, Nirmala UI, Vrinda, sans-serif"
    lineHeight: 1.4
    letterSpacing: "normal"
  feed-heading:
    fontSize: "clamp(1.75rem, 4vw, 2.3125rem)"
    lineHeight: 1.15
    letterSpacing: "-.035em"
  story-title:
    fontSize: "clamp(1.125rem, 2vw, 1.375rem)"
    lineHeight: 1.23
    letterSpacing: "-.02em"
  front-lead-title:
    fontSize: "clamp(1.6rem, 3vw, 2.125rem)"
    lineHeight: 1.13
    letterSpacing: "-.035em"
  focus-title:
    fontSize: "clamp(1.75rem, 3.2vw, 2.4375rem)"
    lineHeight: 1.09
    letterSpacing: "-.035em"
  photo-lead-title:
    fontSize: "clamp(1.4rem, 2.4vw, 1.875rem)"
    lineHeight: 1.13
    letterSpacing: "-.035em"
  bengali-story-title:
    lineHeight: 1.38
    letterSpacing: "normal"
  source-label:
    fontSize: ".875rem"
    fontWeight: 650
  metadata:
    fontSize: ".75rem"
    fontWeight: 400
  control:
    fontSize: ".875rem"
rounded:
  control: "6px"
  thumbnail: "8px"
  switch: "9px"
  panel: "14px"
spacing:
  navigation-gap: "4px"
  list-gap: "1rem"
  card-inset: "22px"
components:
  view-switch:
    rounded: "{rounded.switch}"
    padding: "4px"
  view-option:
    textColor: "{colors.muted-ink}"
    typography: "{typography.control}"
    rounded: "{rounded.control}"
    padding: "7px 16px"
  view-option-selected:
    backgroundColor: "{colors.newshead-red}"
    textColor: "#160e0d"
  category-option:
    textColor: "#e7d7d2"
    rounded: "{rounded.control}"
    padding: ".55rem .75rem"
  category-option-current:
    backgroundColor: "{colors.red-wash}"
    textColor: "{colors.soft-red}"
  utility-button:
    typography: "{typography.control}"
    rounded: "{rounded.control}"
    padding: ".4rem .5rem"
  search-input:
    backgroundColor: "#191211"
    textColor: "{colors.paper-ink}"
    typography: "{typography.control}"
    rounded: "{rounded.control}"
    padding: ".35rem .55rem"
  story-button:
    backgroundColor: "{colors.warm-card}"
    textColor: "#f5e6e2"
    typography: "{typography.control}"
    rounded: "{rounded.control}"
    padding: ".4rem .8rem"
  read-link:
    backgroundColor: "{colors.red-wash}"
    textColor: "#ffd5cd"
    typography: "{typography.control}"
    rounded: "{rounded.control}"
    padding: ".4rem .8rem"
  feature-card:
    backgroundColor: "{colors.warm-card}"
    rounded: "{rounded.panel}"
  filters-dialog:
    backgroundColor: "{colors.warm-card}"
    textColor: "{colors.paper-ink}"
    width: "min(100%, 29rem)"
---

# Design System: NewsHead

## Overview

**Creative North Star: "One Edition, Three Densities"**

NewsHead reads as one edition whether it is arranged for headlines, one-story reading, or photo browsing. The matte page and warm masthead hold the identity steady; publisher photography changes with the stories.

The condensed NewsHead lockup belongs to the masthead. Inside the edition, readable Bengali and English type, clear source labels, and fine rules set the hierarchy without competing with the headlines.

**Key Characteristics:**
- Matte near-black page, warmer panels, and restrained red states.
- One story anatomy: source and language, linked headline, optional photo and snippet, then actions.
- Three reading densities that preserve the current category, search, and filters.

## Colors

Warm dark neutrals carry the page; red distinguishes identity, selection, and useful text cues.

### Primary

- **NewsHead Red** (`#e1483a`): the app mark and solid selected feed-view segment, with near-black segment text. The inline wordmark uses paper ink for “NEWS” and a separate coral fill (`#ff7164`) for “HEAD”.
- **Soft Red** (`#ff9d92`): source names, current-category text, active utility text, and keyboard focus.
- **Red Wash** (`#381f1c`): low-key hover and selected surfaces; also the publisher link fill.

### Neutral

- **Matte Page** (`#121212`): the reading canvas; **Warm Masthead** (`#211715`) and **Warm Card** (`#201816`): the header and enclosed reading surfaces, respectively.
- **Warm Rule** (`#49312b`): dividers in story lists and the Focus navigation strip.
- **Paper Ink** (`#f8f4f1`): primary text; **Muted Ink** (`#d6bfb8`): viewer notes, dates, language labels, and inactive view options.

### Named Rules

**The Two Reds Rule.** Use the solid brand red for the app mark and selected view segment; use soft red on the wash for category selection and soft red on its own for source labels and focus outlines.

## Typography

**Body fonts:** `system-ui, sans-serif` by default; `Noto Sans Bengali, Kohinoor Bangla, Nirmala UI, Vrinda, sans-serif` for content tagged `lang="bn"`. The condensed wordmark is SVG artwork, not a font used for headings. The ramp is role-based: headings are fluid, with fixed sizes for metadata and controls.

### Hierarchy

- **Feed heading:** `clamp(1.75rem, 4vw, 2.3125rem)`, `1.15` line height. Names the category or Saved view.
- **Story titles:** Standard cards use `clamp(1.125rem, 2vw, 1.375rem)` at `1.23` line height, and the Front Page text-only row uses `1.1875rem`. Front Page and Photo Grid give their lead a larger scale (`1.6–2.125rem` and `1.4–1.875rem`, respectively). The Focus headline goes up to `2.4375rem` and caps its measure at `25ch`.
- **Body:** Default line height is `1.45`; snippets cap at `72ch`. Focus raises its snippet to `1.0625rem`.
- **Labels:** Sources use `.875rem` at weight `650`; the quieter language and time metadata use `.75rem` at `400`. Reader and story controls use `.875rem`; the Focus counter uses tabular numerals.

**The Bengali Rhythm Rule.** Let language tags switch the type stack. Bengali story titles use normal tracking and `1.38` line height in every view; Bengali body copy uses `1.4`.

## Layout

The masthead and reader share a `90rem` maximum width with per-side gutters clamped from `1rem` to `3.375rem` (`3.75vw` preferred). Desktop places the lockup, view switch, and reader tools in a `1fr auto 1fr` masthead, with a `194px` category rail and `35px` gap beside the feed. Related controls group tightly (the rail and view switch both use `4px` gaps); story actions can wrap.

- **Front Page:** A `1.15fr : 1fr` pair puts a `2:1` lead photo beside up to three compact headline rows. Stack photos sit to the right of the text, up to `132px` wide at `132:92`. An image-free three-column continuation spans both columns underneath.
- **Focus:** One centered stage (maximum `850px`) with a ruled navigation strip above an `850:323` image, then the story and its actions.
- **Photo Grid:** Three equal columns with `17px` gaps. The lead spans two tracks with a `55:45` media-to-text split; other cards use `2.25:1` image crops. If the lead image is missing, the text spans the card instead of leaving an empty track.
- **Saved:** A single ruled list with optional thumbnails up to `12rem` wide, not another layout of the live edition.

| At and below | What changes |
| --- | --- |
| `1050px` | The category rail narrows to `155px`, the shell gap to `23px`, and Front Page gaps to `18px`. |
| `850px` | Tools move to their own masthead row and search flexes across available space. The category rail becomes a horizontally scrolling row above the feed, with a scroll hint. Photo Grid drops to two columns. |
| `600px` | Front Page and its continuation stack; lead and Focus body insets drop to `1rem`. Focus uses a `16:9` image and `44px` minimum navigation-button height. Photo Grid becomes one column; its lead stacks with a `2.6:1` image and hides the snippet. |
| `470px` | The masthead becomes one column; the view switch fills its row and segments flex. |

## Elevation & Depth

Flat, without authored box shadows. A warm panel, one-pixel rules, and clipping separate enclosed stories from the page. The native Filters dialog adds a dark translucent backdrop (`#0c0908c9`) rather than a drop shadow.

Focus is the only authored animation: entering stories settle from `+12px` (next) or `-12px` (previous) over `220ms` with `cubic-bezier(.16, 1, .3, 1)`. CSS gates it on no reduced-motion preference, and runtime leaves the direction attribute off when reduction is requested.

## Shapes

Control corners are gently squared (`6px`), the view-switch frame is `9px`, and thumbnails and the app mark use `8px`. Enclosed cards and Filters use `14px` corners with a one-pixel border. Feature cards clip photos to the panel; rectangular publisher photos use `object-fit: cover`, and missing or failed images leave no placeholder box.

## Components

- **Masthead and view switch:** The `32px` app mark and `110 × 24px` rendered wordmark sit `10px` apart. The three view options sit inside a thin framed group (`4px` padding). Options use `7px 16px` padding at desktop, wash on inactive hover, and solid NewsHead Red with dark text for the pressed view.
- **Category navigation:** Compact, start-aligned controls (`.55rem .75rem`) are transparent at rest, washed on hover, and use soft red and weight `700` for the current category. The desktop rail lays them out vertically; narrow layouts keep each label on one line in the scroll row.
- **Reader tools:** Search, Filters, Saved, and icon-only Refresh form a utility group. Search has a muted border and placeholder, a soft-red caret, and a `2.375rem` minimum height shared by the utility buttons. Utility controls get a washed hover; pressed Saved pairs wash with soft-red text.
- **Story cards:** Source and language sit above the linked headline; the headline underlines on hover. Feature cards turn media and text into one clipped panel. Front Page stack rows and Saved entries use dividers instead of enclosing every story. Focus groups Previous, Next, counter, and Auto-scroll above the story, separate from the publisher, save, and share actions below. Its navigation buttons disable when fewer than two stories are available.
- **Story actions:** The standard secondary button is an outlined warm surface. “Read at publisher” uses a stronger wash and pale red text; pressed controls pick up the same palette. Front Page uses quiet, unfilled Save and Share buttons and `44px` minimum action heights. Enabled outlined and publisher actions warm to `#492925` on hover; Front Page's unfilled buttons instead use the wash.
- **Filters:** A native dialog slides in as a right drawer on desktop and a full-width bottom sheet at `600px` and below. Languages, Categories, and Sources collapse independently and show their counts in the headers. Sources has its own search. Filters apply immediately; Reset filters and Done stay visible below the scrollable groups. Reduced motion skips the slide.
- **Control states:** Interactive elements share a `2px` soft-red `:focus-visible` outline with `3px` offset. Native disabled buttons use `.55` opacity and the default cursor. Loading, empty, and error messages are readable text, not a separate red error-control variant.
- **Story coverage:** Front Page, Focus, and Photo Grid cards may disclose “Covered by N sources,” listing other reports with source, language, and publisher link. The native disclosure leaves the lead report's actions unchanged; Saved has no coverage control.

## Do's and Don'ts

### Do:

- **Do** use the `2px` soft-red outline with `3px` offset for visible keyboard focus.
- **Do** use `14px` clipped panels for enclosed feature cards and `1px` rules for compact story lists.
- **Do** keep directional Focus motion to the `220ms` settle and omit it when reduced motion is requested.

### Don't:

- **Don't** put the solid `#e1483a` view fill on category selections; use `#381f1c` and `#ff9d92` instead.
- **Don't** apply the standard headline's `-.02em` or the lead's `-.035em` tracking to Bengali story titles; keep `normal` tracking and `1.38` line height.
- **Don't** reserve a photo-shaped gap when a story image is absent; let the text close up.
