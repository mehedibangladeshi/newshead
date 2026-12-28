# NewsHead

A self-scraping news app: a Python pipeline scrapes 17 Bengali/English news
sources 3x/day, classifies articles into an 18-category taxonomy (17 topics
plus a per-source Main), tags each with a publish timestamp and language, and
publishes the result to GitHub Pages. The Flutter app fetches that JSON at
launch and presents it as a reels-style (TikTok/Instagram-like) vertical,
swipeable card feed that loops seamlessly in both directions — never a dead
end scrolling down or between categories. Only categories that actually have
a story today are shown, and the reader can hide any category permanently via
a filter sheet.

## Scraper

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements-dev.txt
.venv/bin/python scripts/generate.py   # writes articles.json at the repo root
.venv/bin/python -m pytest tests/ -v
```

`.github/workflows/scrape.yml` runs this automatically 3x/day (07:00 / 13:00 / 19:00
Asia/Dhaka) and publishes `articles.json` to the `gh-pages` branch, served at
`https://mehedibangladeshi.github.io/newshead/articles.json`. Each run reuses thumbnails
and summaries from the last published feed and drops stories older than 7 days (Netra News
and The Dissent are exempt; undated stories are kept).

5 of the sources (jugantor, dhakatribune, ittefaq, banglatribune, samakal)
are Cloudflare-blocked from GitHub-hosted runner IPs (bot protection keyed on
IP reputation — see `docs/test-plan.md` §2). To fix this without a recurring
proxy-service cost, the scrape job runs Dockerized (`Dockerfile` at the repo
root) on a self-hosted GitHub Actions runner on a residential IP — see
`docs/runner-setup-cachyos.md` for how it's set up. `scrape-fallback.yml`
covers the case where that runner is offline, re-running on a GitHub-hosted
runner 2 hours later (only the already-CI-clean sources succeed there, but
it keeps the feed from going fully stale).

netranews and kalerkantho are Cloudflare-protected with a JS challenge
rather than a plain IP-reputation block, so a residential IP alone doesn't
help - `scraper/browser_client.py` gives their source modules a headless-
Chromium (Playwright) fallback for when a plain `requests` fetch fails
(the same pattern jugantor.py already used before the runner moved to a
residential IP). The Docker image installs Playwright + Chromium for this;
running the scraper outside Docker needs `playwright install chromium` once.

Use `scripts/discover_sections.py` to audit each source's full raw navigation
(bypassing the per-source discovery allowlists) when auditing or redesigning
the category taxonomy later.

### Data contract

`articles.json` has three top-level keys:

- `generated_at` — the run's edition date (`YYYY-MM-DD`).
- `categories` — the full 18-entry taxonomy in display order, each
  `{"key": ..., "label": ...}`, `main` first.
- `articles` — one object per article:
  - `id`, `category`, `source`, `headline`, `snippet`, `imageUrl`, `articleUrl`
    — always present.
  - `language` — `"bn"` or `"en"`, set per-source (see `SOURCE_LANGUAGE` in
    `scraper/generate_data.py` for the current full split).
  - `publishedAt` — an ISO-8601 datetime with a UTC offset, or `null` when the
    source's own listing gave no parseable signal. dailystar's and tbsnews's
    are both approximate (parsed from a relative phrase like "5 HOUR(s)" or
    an abbreviated "1h", anchored to the scrape run's own start time) since
    getting an exact one would need an extra per-article fetch; Dhaka
    Tribune's and Bangla Tribune's listings only carry a timestamp on some
    cards (same CMS), so a null rate there reflects the source, not a bug.

## Story groups

The web reader groups reports about the same event, showing a “Covered by N sources” disclosure on cards; stories show before groups load. `.github/workflows/group-stories.yml` runs after every scrape on a GitHub-hosted `ubuntu-latest` runner, with no paid AI API and no secret. It uses `intfloat/multilingual-e5-small` to pick candidate pairs and `BAAI/bge-reranker-v2-m3` to score them (threshold 0.9), saves pair scores in `actions/cache`, and publishes `groups.json` beside `articles.json`. `.github/workflows/grouping-trial.yml` compares rerankers on a feed snapshot; it runs only on a push to the `grouping-trial` branch and publishes nothing. Run grouping locally with:

```bash
uv run --no-project --python 3.12 --with-requirements scraper/requirements-groups.txt python scripts/group_stories.py --feed https://mehedibangladeshi.github.io/newshead/articles.json --out groups.json
```

There is no retry: a failed grouping run keeps the previous groups, and stories published since remain ungrouped until a later run succeeds. If a scrape cannot read `groups.json`, it is missing until the next grouping run.

## App

```bash
cd app
flutter pub get
flutter run -d <device>
flutter test
```

The app fetches the published JSON at launch and caches it locally, falling back
to that cache if the fetch fails (no network, GitHub Pages unreachable). The
app bar's filter icon opens a bottom sheet listing the full taxonomy; unchecking
a category hides it immediately and the choice persists locally
(`shared_preferences`) across launches. A refresh button next to it re-fetches
on demand (there's no pull-to-refresh — it was replaced so the vertical feed
could loop infinitely instead of stopping dead at the last article).

The app has a single dark theme (`lib/theme/app_theme.dart`'s `AppColors`/
`AppTypography`, no light mode) built around the brand red from the app icon;
the wordmark and category pills use the Anton display font, but fetched
article headlines/snippets never do, since Anton has no Bengali glyphs and
half the sources publish in Bengali. Tapping a card opens the article in an
in-app WebView that's pushed into a dark reading mode via an injected CSS
invert filter — `<header>`/`<nav>` images (site logos) are excluded from the
re-invert so they stay legible against the now-dark header, and elements
with an inline `background-image` style (lazy-load placeholders) are
included so they don't flash the wrong colors while loading.

See `docs/superpowers/specs/2026-08-20-newshead-v1-design.md` for the full design,
and `docs/superpowers/plans/2026-08-23-dynamic-categories-and-filters.md` for the
category-filtering/timestamp/branding feature's implementation plan.

## Web

Run the static site locally from the repository root:

```bash
python3 -m http.server --directory web 8000
```

Open `http://localhost:8000`. The web reader defaults to Front Page and also
offers Focus and Photo Grid views. Category filters, preferences, and saved
stories are stored in the browser.

Import this repository into Vercel and leave **Root Directory** at the
repository root. The root `vercel.json` tells Vercel to publish `web/` without
an install or build step. Use `main` as the production branch and add
`newshead.greytechlab.com` under **Domains**. The reader loads the existing
GitHub Pages JSON feed directly; feed updates need no proxy or web redeploy.

## Mobile release build

Always build release APKs with `app/scripts/build_release_apk.sh` (splits the
build into one APK per CPU architecture instead of one ~49MB universal APK).
See `docs/release.md` for the full breakdown and why this is a script instead
of a Gradle config flag.
