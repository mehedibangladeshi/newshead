# Plan: free, efficient story grouping
Status: Complete
Host: other · Planner: host · Providers: claude+codex
Allowed providers: claude+codex

## Goal / Done when / Non-goals
Goal: replace the paid gpt-6-luna grouping call with a free method the CachyOS runner can handle without strain, run scrape + grouping 3 times a day, and pick the best architecture from compared options.
Done when: grouping runs free on GitHub-hosted runners with saved pair scores; scraper reuses known photos/summaries and drops >7-day stories; web shows the feed without waiting for groups; 3 runs a day.
Non-goals: parallel scraping (user: do NOT); machine-side timer (no access now).

## Open questions
- [x] Replace Luna: yes, but only after checking the machine can handle it (user).
- [x] Scrape 3x/day instead of 7; grouping 3x/day (user).
- [x] CachyOS hardware: i5-6300HQ 4C/4T AVX2, 15 GiB RAM, 15 GiB swap, 222 GB disk, GTX 960M 4 GB. Free RAM/disk and Docker GPU support unknown. User has no access right now.
- [x] Grouping and the trial run on GitHub-hosted runners, not the machine (user).
- [x] Runs at 07:00, 13:00, 19:00 Asia/Dhaka (user). Prefer fewer wrong groups (user).
- [x] Drop stories older than 7 days, Netra News and The Dissent exempt (user).
- [x] Solution A chosen. Options were: A GitHub-hosted grouping (recommended) / B home, BGE / C home, smaller reranker (untested) / D all on GitHub / E e5-base only.

## Contracts
MAP: none (graphify-out predates the grouping code).

- CLI: `python scripts/group_stories.py --feed <url|path> --out <path> [--cache <path>] [--reranker <hf id>] [--threshold <float>]`. groups.json format unchanged. Failure: nonzero exit, nothing written to --out. Missing/corrupt cache: score everything.
- Rerankers: BAAI/bge-reranker-v2-m3 @953dc6f6f85a1b2dbfca4c34a2796e7dde08d41e (default), Alibaba-NLP/gte-multilingual-reranker-base @9ba3cad4568fc0c9299265c963d1eb11df23840d; no remote code. Default threshold 0.7.
- Candidates: e5-small, top 5 cross-source neighbours with cosine >= .82, publishedAt gap <= 48h (either missing: keep). Complete linkage; groups need 2+ sources.
- Log lines: "N articles, M candidate pairs, K cached, J scored in Ss" and "G groups written".
- Scraper age limit: listing items with publishedAt older than 7 days dropped before enrichment; netranews and thedissent exempt; undated kept.
- Scraper reuse: previous feed https://mehedibangladeshi.github.io/newshead/articles.json; unreadable: behave as today.

Facts (2026-12-28):
- Repo PUBLIC. Runner cachyos-newshead: self-hosted, Linux, X64.
- Scrape `docker run` step: ~2,350-2,400s. Grouping step (e5-small + one Luna call): 104-328s.
- Feed ~2,450 articles; 9,356 candidate pairs at e5-small cosine >= .82, top 5 per article.
- Mac CPU test: e5-small 19s, e5-base 49s, bge-reranker-v2-m3 (max_length 256) 1,286s.
- Sample precision (24 pairs each, host-judged, one day): e5-small d<.10 54%, e5-base d<.08 79%, e5-small+reranker >.7 88%, e5-small+Luna 79%. Recall vs Luna pairs: 44%, 35%, 49% (bn-en 6%, 0%, 53%).

## Waves
| # | Task | Tier | Provider | Needs | Files owned | Depends on | Acceptance |
|---|------|------|----------|-------|-------------|------------|------------|
| 1.1 | Scraper: reuse last feed + 7-day limit (ideas 1, 3) | standard -> gpt-6.2-sol | codex | none | scraper/generate_data.py, scraper/config.py, tests/test_feed_memory.py | - | known URL not re-fetched; old items dropped; tests pass |
| 1.2 | Web: show feed before groups (idea 6) | standard -> claude-sonnet-5-6 | claude | none | web/feed.js, web/app.js, tests/web-feed.test.mjs | - | first render never waits for groups; node tests pass |
| 1.3 | Reranker grouping with saved scores (idea 4, replaces Luna) | standard -> gpt-6.2-sol | codex | none | scraper/story_groups.py, scripts/group_stories.py, scraper/requirements-groups.txt, tests/test_story_groups.py | - | no API call/key; cached pairs not rescored; tests pass |
| 2.1 | Workflows: hosted grouping chained after scrape, 3x/day, score cache, branch-only trial | deep -> claude-opus-5-6 (security: workflow permissions) | claude | none | .github/workflows/*, Dockerfile.groups | 1.3 | least-privilege tokens; no secrets; trial publishes nothing |
| 3.1 | Docs | light | claude | none | README.md, CONTEXT.md, docs/runner-setup-cachyos.md, scraper/CLAUDE.md | 2.1 | matches the code |

Delta from preview (user reply): idea 2 removed; 4 and 6 added.

## Log
- launch: task 1 ideation, deep (openai-codex/gpt-6.3-astra), run 49caa9c7-6910-4ca5-af36-498fb2d597f7 (user asked for deep astra)
- result: task 1 done except web checks (researcher had no web tools); host verified them with curl.
- verified: public-repo ubuntu-latest = 4 vCPU, 16 GB RAM, 14 GB SSD, free and unlimited; 6 h job limit. Terms bar hosted runners for activity unrelated to the repo's software project. bge-reranker-v2-m3 apache-2.0 2.27 GB; gte-multilingual-reranker-base apache-2.0 0.61 GB, lists bn.
- measured (reranker matches >.7 kept): within 48h = 73% of pairs, 92% of matches; top 3 + cosine>=.86 = 37% / 78%; same category only = 32% / 45%.
- verified: repo pins torch 2.16.0 (CPU wheel in Dockerfile.groups). GTX 960M is Maxwell: CUDA 13 builds will not run it; torch 2.14.1+cu126 cp312 wheel exists (2.8 notes remove Maxwell only from cu128/cu129). Runner online 2026-12-28.
- result: efficiency ideation, deep (openai-codex/gpt-6.3-astra), run c54c84e2, done. Host confirmed enrich_item fetches without any cache.
- measured: consecutive scrapes 70-91% stories already seen; two runs apart 65-75% (6 published feeds, 26-28 Dec).
- launch: wave 1 group 30cf4015-7555-4f2a-a482-ec5cd88cb45d (task-1=1.1 gpt-6.2-sol, task-2=1.2 claude-sonnet-5-6, task-3=1.3 gpt-6.2-sol)
- result: wave 1 builders done (1.1, 1.2, 1.3); own check clean
- result: wave 1 verifier pass (159 pytest + 1 known Chromium failure; 12/12 node). Review (claude-sonnet-5-6): no blockers.
- VERIFY fix 1.1 (1 line): old URL added to seen_urls.
- retry: resumed 1.2 (scroll shift, share-dialog focus) and 1.3 (cache dir, lone surrogate). Accepted as is: refetch of logo-only items, cache prune per contract.
- launch: 2.1 deep claude-opus-5-6.

- result: 1.2 and 1.3 fixes done; 2.1 done (claude-opus-5-6); own check run over all waves
- result: full checks pass (161 pytest + 1 known; 12/12 node; browser a-e pass). Security review (openai-codex/gpt-6.3-astra): 1 blocker (publish race), 4 minor.
- retry: resumed 2.1 (blocker + 2), 1.3 (2 minor), 1.2 (refocused Share button off-screen).
- result: 2.1 fixes done (lease publish). Security re-review: 1 minor. 3.1 docs done.
- VERIFY fix 2.1 (2 lines): publish a re-serialised {generatedAt, groups}, not the artifact bytes.
- result: final checks 164 pytest passed + 1 known Chromium failure; 12/12 node; workflow YAML parses; browser checks pass; own check clean.
- paused: awaiting user approval to commit on branch grouping-trial and push it (runs the trial only). Main untouched.
- committed (user yes) 9e5f2a9 13cc371 842f4d4 0bdeab9 7d08f03 on grouping-trial; pushed (user yes).
- trial run 52255960931 success. BGE: cold 2979 s, peak 3412 MiB, cached 49 s, 279 groups @0.7 / 218 @0.9, bn-en pairs 128 / 93, sample precision (30, host-judged) 80% / 83%. GTE: cold 213 s, 2048 MiB, cached 35 s, 149 / 66 groups, bn-en pairs 9 / 1, precision 87% / 100%.
- published (user asked): main fast-forwarded to 7d08f03 and pushed; group-stories dispatched, run 52264358943.
- live: run 52264358943 success (scoring 2047 s, 279 groups); site shows 5/12 grouped cards on Main, no page errors.
- follow-up (user yes): default threshold 0.7 -> 0.9, light claude-haiku-5-5; 24 grouping tests pass. Applies from the next scrape.
- tier mix: 1 deep (2.1), 3 standard builders, light verifier/docs; no escalations; retries after review: 1.2 (x2), 1.3 (x2), 2.1.

