# Plan: NewsHead web
Status: Complete
Host: other · Planner: host · Providers: codex
Allowed providers: codex (user-selected; no deep models)

## Goal / Done when / Non-goals
- Build a responsive NewsHead reader with the mobile app's use case and features, using Impeccable.
- Ready for the user to deploy on Vercel at `newshead.greytechlab.com`; no dedicated backend or publishing in this run.
- Done when the site has three responsive, switchable views: Front Page (first-visit default), Focus (swipe and optional auto-scroll), and Photo Grid (image-led browsing), all using the same category, filters, search, and saved stories.
- Non-goals: accounts, cross-device sync, a separate content pipeline, changes to the Flutter app or scraper, or other mockup views.

## Open questions
- [x] Confirmed: quick catch-up for Bengali/English readers; no promotional page. Plain HTML, CSS, and JavaScript in `web/`, no build step.
- [x] Inventory mobile parity: looping cards and categories, headline/snippet search, persistent filters, refresh and last-good cache, saved snapshots, auto-scroll, share, and publisher links.
- [x] Check direct live-feed feasibility: the existing GitHub Pages JSON allows cross-origin reads and advertises `max-age=600`; use it without a proxy unless the user asks otherwise.
- [x] Confirmed: full stories open at the publisher; native share with copy-link fallback; saves, preferences, and last loaded feed stay in the browser.
- [x] Keep the mobile app’s dark surfaces, red accent, and NewsHead wordmark.
- [x] Reviewed desktop mockups and selected Focus, Front Page, and Photo Grid. Front Page opens by default; remember a reader's later view choice in that browser.

## Contracts
- `web/` is the Vercel project root; serve as static HTML/CSS/JS, no build command or runtime packages.
- `feed.js` exports `loadFeed({ refresh = false } = {})`, returning `{ feed, cached }`. `feed` contains `generated_at`, ordered `categories: {key,label}[]`, and `articles: {id,category,source,headline,snippet,imageUrl,articleUrl,language,publishedAt}[]`. Keep the last valid snapshot on fetch failure; reject or safely omit malformed rows and unsafe URLs. `publishedAt` and `imageUrl` can be null. Use the existing GitHub Pages feed directly.
- `index.html`/`styles.css` provide a shared shell for categories, view switch, search, filters, Saved, and an accessible feed region. Document stable IDs and CSS hooks for the controller in the builder report.
- `app.js` imports `feed.js`; views share one filtered dataset. Front Page leads with the first visible story and shows more headlines; Focus supports swipe, buttons and arrows, and pauses auto-scroll while interacting, hidden or outside Focus; Photo Grid shows images where available and preserves access to imageless stories. Use safe text rendering and validated publisher/image URLs. Preserve category, search and filters across view switches; Saved snapshots ignore filters.
- Use browser-local storage, native share with copy-link fallback; full article opens at the publisher. Make loading, empty, cache/offline, retry and storage errors recoverable. No service worker or installable PWA in this scope.

## Waves
| # | Task | Tier | Provider | Needs | Files owned | Depends on | Acceptance |
|---|---|---|---|---|---|---|---|
| 1.1 | Static responsive shell and three view layouts | standard → Sol (A1/B1/R1) | Codex | none | `web/index.html`, `web/styles.css`, `web/newshead.svg` | — | Matches approved compositions; usable desktop/mobile, keyboard and Bengali text. |
| 1.2 | Feed fetch, validation and last-good cache | standard → Sol (A1/B1/R2; user model cap) | Codex | none | `web/feed.js`, `tests/web-feed.test.mjs` | — | Validate remote records and URLs; cached fallback; Node tests with fixtures/stubs. |
| 2.1 | View rendering, navigation, and reader interactions | standard → Sol (A1/B1/R2; user model cap) | Codex | none | `web/app.js` | 1.1, 1.2 | All three modes and parity controls work; untrusted content never becomes HTML. |
| 2.2 | Static Vercel deployment instructions | light → Luna (A0/B0/R0) | Codex | none | `README.md` | 1.1 | Document `web/` root, no build step, live feed and `newshead.greytechlab.com`. |

## Verification
- `node --test tests/web-feed.test.mjs`; `node --check web/feed.js`; `node --check web/app.js`; `git diff --check`.
- Serve `web/` with `python3 -m http.server --directory web`; browser smoke-test desktop/mobile, all three views, parity controls, and cache/error behavior. Capture both sizes, run the Impeccable detector and a fresh finish review, document the shipped design; fresh Codex Sol defensive review of feed parsing, URL handling, and safe DOM rendering.
- User explicitly caps the standard tier. Do not escalate to deep or switch providers; pause and report if standard Codex cannot complete the work. Keep the boundary checks for 1.2 and 2.1.

## Log
- MAP: none
- Baseline: `?? .DS_Store` (leave untouched).
- `lane.py host`: other; Claude and Codex CLIs available; Pi worker tools present.
- Capability probes: Claude net/write ok, skills/MCP unknown; Codex net/write/MCP ok, skills unknown.
- Scout `w1` (Codex standard): mobile parity, brand assets and feed contract inventoried; no tracked web scaffold.
- Live feed HEAD with the corrected Vercel origin returned HTTP 200, `Access-Control-Allow-Origin: *`, and `Cache-Control: max-age=600`.
- Product interview confirmed; recorded in `PRODUCT.md`. Impeccable 4.13.20 installed.
- Desktop mockups served in two rounds (`seed:94f78ec3c4f441d2`, `seed:8b8aefc7bccc1f49`). User selected Focus, Front Page (default), and Photo Grid.
- Initial budget route: default. Leave unrelated `.DS_Store` and `.gemini/` untouched.
- Preview edit: user requested Codex only and no deep models. Codex-only budget route: default.
- Revised preview approved. Wave 1 budget: default. Baseline before execution: `?? .DS_Store`, `?? .gemini/`, `?? PRODUCT.md`, `?? docs/plans/`; orchestrator created `.impeccable/surfaces/web-index-html.md` after recording baseline.
- Launched 1.1 `w2` and 1.2 `w3` via Codex Sol.
- 1.1 and 1.2 done. Apparent OUTSIDE-OWN `web/` reports were concurrent owned files; Sol verifier `w7` verified exact paths, 6 tests, all 2,055 sample stories across 17 categories, and HTML shell. Luna `w5` could not access the shell; switched verifier to Sol.
- Reviews `w4` and `w6`: no blockers. Controller will serialize requests to mitigate staggered completion within a session. VERIFY fix 1.1 (≤5 lines): pad mobile category focus outline; stack Photo Grid below 600px.
- Wave 2 budget route: default. `w8` implemented controller; `w9` documented Vercel setup. Both completed syntax/whitespace checks; builder browser sandbox blocked.
- Parent captured all three views on desktop and mobile against the live feed; initial mobile viewport script captured before async loading, so re-captured with explicit ready-state waits. Impeccable detector: zero findings.
- Fresh Sol review `w10`: no security findings; Focus scroll position and interaction pause blockers, snapshot undo correction. `w11` fixed all three. Native share cancellation intentionally does not trigger a clipboard write.
- Independent Codex Sol Playwright smoke: nine scenarios passed, plus final interaction checks for long mobile Focus cards, timer pause, snapshot undo after refresh, Bengali normalization and language announcement markup, and clipboard fallback. No new console errors or 390px overflow. Physical-device and native OS share were not tested.
- Impeccable finish review: `fix`, followed by `w12`'s batched mobile controls, layout and accessibility fixes. Re-captured after visible live images decoded. `w13` fixed the remaining desktop Photo Grid graphic crop; row two moved from y=638 to y=558. Captured and verified the copied-link notice at mobile width. Final Impeccable verdict: `ship` for all seven scored fixes.
- VERIFY fix 2.2 (1 line): put the existing mobile APK instructions under their own heading rather than under Web.
- Impeccable documenter recorded the shipped system in `DESIGN.md` and `.impeccable/design.json`; schema and stamp checks passed. No generated raster assets ship.
- Actual build mix: 1 light (Luna), 3 standard (Sol), 0 deep, two waves, Codex only. Verification retries and finish work also stayed on standard Codex. No commit or publication.
