# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Plain HTML, CSS, and JavaScript in `web/`, with no framework or build step. Static hosting on Vercel at `newshead.greytechlab.com`; no dedicated backend.

## Users

People who want to catch up quickly on Bengali and English headlines across publishers, whether on a phone or a desktop browser.

## Product Purpose

NewsHead is a reader, not a promotional site. It brings articles from multiple publishers into a swipeable feed organized by category. Readers can skim headlines and snippets, then open the original article at the publisher.

## Capabilities and Constraints

- Share the mobile app's existing live feed, category order, and bilingual content.
- Offer three interchangeable web views: Front Page (default), Focus (single-story swipe reader), and Photo Grid. They share the same categories, search results, and filters.
- Preserve mobile reader features: swipe navigation, search, category/language/source filters, saved stories, auto-scroll, and refresh.
- Saves, preferences, and the last loaded feed stay in the current browser. Saved stories remain independent of feed refreshes and filters.
- Use native sharing where supported and offer a copy-link fallback. Full articles open at the publisher instead of being embedded.

## Brand Commitments

Use the existing NewsHead name and brand assets. The mobile lockup is in `docs/branding/newshead-lockup-reference@2x.png`.

## Evidence on Hand

- Live article data: `https://mehedibangladeshi.github.io/newshead/articles.json`.
- Mobile behavior: `app/lib/`; shared terminology: `CONTEXT.md`.
