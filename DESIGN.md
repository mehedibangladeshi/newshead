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
    rounded: "{rounded.panel}"
    width: "min(100% - 2rem, 41.25rem)"
---

# Design System: NewsHead

<!-- impeccable:design-map -->
Name: NewsHead
Colors: primary: newshead-red #e1483a; neutral: matte-page #121212; primary: soft-red #ff9d92; primary: red-wash #381f1c; neutral: warm-masthead #211715; neutral: warm-card #201816 (+3 more in the sidecar)
Fonts: system-ui (body); Noto Sans Bengali (bengali-body)
Type sizes: body 100%, feed-heading clamp(1.75rem, 4vw, 2.3125rem), story-title clamp(1.125rem, 2vw, 1.375rem), front-lead-title clamp(1.6rem, 3vw, 2.125rem) (+5 more in the frontmatter)
Spacing: navigation-gap 4px, list-gap 1rem, card-inset 22px
Radius: control 6px, thumbnail 8px, switch 9px, panel 14px
North Star: "One Edition, Three Densities"
Rules:
- The Two Reds Rule. Use the solid brand red for the app mark and selected view segment; use soft red on the wash for category selection and soft red on its own for source labels and focus outlines.
- The Bengali Rhythm Rule. Let language tags switch the type stack.
Don't:
- Don't put the solid `#e1483a` view fill on category selections; use `#381f1c` and `#ff9d92` instead.
- Don't apply the standard headline's `-.02em` or the lead's `-.035em` tracking to Bengali story titles; keep `normal` tracking and `1.38` line height.
- Don't reserve a photo-shaped gap when a story image is absent; let the text close up.
Do:
- Do use the `2px` soft-red outline with `3px` offset for visible keyboard focus.
- Do use `14px` clipped panels for enclosed feature cards and `1px` rules for compact story lists.
- Do keep directional Focus motion to the `220ms` settle and omit it when reduced motion is requested.
Components (16): Category navigation, Reader tools, Story cards, Story actions, Filters, Control states, View Switch, Category Option, Search Input, Utility Buttons, Outlined Story Button, Publisher Link, Front Page Lead, Focus Stage, Photo Grid Lead, Filters Dialog
Full: .impeccable/design-full.md (read a section when you need its detail)
