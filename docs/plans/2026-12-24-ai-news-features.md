# Plan: One story, many sources
Status: Complete
Host: other · Planner: host · Providers: claude+codex
Allowed providers: claude+codex

## Goal / Done when / Non-goals
Goal: group reports of the same event across sources and languages ("Covered by N sources") on the web reader, at minimal AI cost.

Done when:
- 8:00 and 18:00 Asia/Dhaka, a job makes exactly one `openai/gpt-6-luna` call and publishes `groups.json`.
- Scrape runs (7x/day) keep `groups.json` published.
- Web shows one card per group with its other reports; without `groups.json` it behaves as today.

Non-goals: Flutter app, briefing, translation, ranking, grouping new stories between AI runs.

## Open questions
- [x] Feature: story grouping only
- [x] AI access: tokens.bd (`https://api.tokens.bd/v1`), Actions secret `TOKENS_BD_API_KEY`; local `tokens.env` is git-ignored
- [x] Model: GPT-6 Luna; 2 calls/day, no retry (a failed run keeps the previous groups)
- [x] Pre-filter: separate script with a free local multilingual embedding model
- [x] Lock confirmed (web first; Dhaka time; card mockup approved before UI build)

## Contracts
`groups.json`: `{"generatedAt": ISO8601, "groups": [[articleId, ...], ...]}`; each group spans 2+ sources. IDs are sha1-of-URL, stable across scrapes. Both scrape workflows publish with `force_orphan`, so they must carry the file over.

- Command: `python scripts/group_stories.py --feed <url|path> --out <path>`; key from `TOKENS_BD_API_KEY`, model from `STORY_GROUP_MODEL` (default `openai/gpt-6-luna`). One streamed API request; on any failure exit nonzero and write nothing. `Dockerfile.groups` runs it.
- Web: `loadGroups()` in `web/feed.js` returns `string[][]`, `[]` on any failure; unknown IDs are ignored.
- Workflow `group-stories.yml`: cron `0 2,12 * * *` UTC, concurrency group `scrape-and-publish`, publishes the current `articles.json` with `groups.json`. Both scrape workflows carry `groups.json` over.

## Waves
| # | Task | Tier | Provider | Needs | Files owned | Depends on | Acceptance |
|---|------|------|----------|-------|-------------|------------|------------|
| 1.1 | Grouping script (shortlist, one Luna call, validation) | deep → claude-opus-5-6 | claude | net | scraper/story_groups.py, scripts/group_stories.py, scraper/requirements-groups.txt, Dockerfile.groups, tests/test_story_groups.py | — | tests pass offline; one real run gives 50+ multi-source groups with one request; bad replies write nothing |
| 1.2 | Publishing workflows | deep → claude-opus-5-6 | claude | none | .github/workflows/{group-stories,scrape,scrape-fallback}.yml | — | runs 8:00 and 18:00 Dhaka; scrapes keep groups.json; key only in the grouping step |
| 1.3 | Card mockups, desktop and mobile | standard → claude-sonnet-5-6 | claude | skill | .impeccable/mocks/groups/ | — | closed and open card states at 1440 and 390, real feed text |
| 2.1 | Web grouped cards | standard → claude-sonnet-5-6 | claude | skill | web/feed.js, web/app.js, web/styles.css, web/index.html, tests/web-feed.test.mjs | 1.3 approved | matches mockup in all three views; filters respected; no groups.json behaves as today |
| 2.2 | Docs | light → gpt-6-luna | codex | none | README.md, CONTEXT.md, DESIGN.md, .impeccable/design-full.md, .impeccable/design.json | 1.1, 2.1 | describes schedule, secret, card; design fingerprint matches |

Deep reasons: 1.1 handles an API key and validates untrusted model output; 1.2 handles the Actions secret with write access.
## Log
- Map: graphify (graphify-out/graph.json)
- Facts: 807 stories (553 en, 254 bn), 10 sources, 626 with publishedAt. Self-hosted scrape at 07,11,13,16,19,22,04 Dhaka; runner hardware unverified.
- Shortlist test (one feed; truth = AI-judged pairs, not ground truth): word overlap found 0% bn-en; multilingual-e5-small, ~55s CPU on this Mac, top-5 found 87% of cross-source pairs, 75% bn-en.
- Full chain: e5-small, average-linkage blocks (cosine distance 0.16, 2+ sources), one Luna call that must answer every block: 99% precision, 67% found (56% bn-en), 79 multi-source cards, 26.8k in / 2.1k out, ~$0.005.
- Luna variants rejected: whole feed 36-41% found; free-form blocks 36-38%; neighbour lists 68% precision; yes/no pairs 44-57% found.
- API: plan caps concurrent requests; stream (non-streaming returned 502 at ~60s).
- Approved: go (3 slots). Route: default (Pi). Engine: pi-subagents.
- Baseline:  M .gitignore;?? .DS_Store;?? .gemini/;?? .pi/;?? docs/plans/2026-12-24-ai-news-features.md;?? graphify-out/;
- Launch wave 1: group 38ba76dd-95fa-4989-9f10-15f4cd453292 (1.1 opus deep, 1.2 opus deep, 1.3 sonnet standard). Added .dockerignore to 1.1 Own (tokens.env would be copied into local images).
- Results: 1.1 done (f92fd984; 156 pass, 1 pre-existing env failure: Playwright Chromium missing; real run 78 groups, 26.8k in/2.3k out; docker untested, daemon off). 1.2 done (64d78484). 1.3 done (7acf45f2). own check clean.
- Verify wave 1: verifier pass (78 groups valid; it skipped pytest, rerun at final). Security review ee1a4c2a (gpt-6.3-astra): fix partial-reply threshold + input bounds + injection line → 1.1 retry (deep, resume). VERIFY fix 1.2 (2 lines): reject symlinks from gh-pages.
- Accepted, not fixed: seconds-wide publish race with scrape-fallback (self-heals next run); [DONE] marker not required; checkout@v7 unpinned (repo convention).
- 1.1 retry done (db5a0017: 158 pass + known env failure). Orchestrator real run after the change: exit 0, 75 groups, 26.8k in/2.2k out. Waiting for mockup approval before 2.1.
- Mockups approved. Wave 2: 2.1 first; 2.2 after it verifies.
- Launch 2.1: run 6979448e-efde-487d-bd5d-cc59811e4b2f (sonnet standard).
- 2.1 done (6979448e; 10/10 node tests; own check clean). Verify wave 2: group a78e1997 (verifier haiku, review sol, security re-review astra).
- Verify wave 2: verifier pass (10/10 node, 158 pytest + known env failure, browser check). Review 1c4801ef: fix open-state and focus restore → 2.1 resumed. Accepted: up to 3s first-render wait (within contract); "unknown id claims article" (script puts an article in at most one group). Security 494dcdd0: fixes verified; accepted: groups.json parsed unbounded, same trust as articles.json.
- Launch 2.2 (luna light) alongside the 2.1 retry.
- 2.2 done (6c5edc97). 2.1 fixes done (10eb48dc). Final verify (8e8222da): 10/10 node, 158 pytest + 1 known env failure, YAML ok, browser check pass (verifier unsure on two lines; orchestrator confirmed they match), design fingerprint ok.
- Close: mix 1 light · 2 standard · 2 deep; retries: 1.1 once, 2.1 once; no tier escalations. Not tested: Docker build, workflows on the runner. Not committed.
