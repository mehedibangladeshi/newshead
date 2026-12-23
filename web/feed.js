const FEED_URL = 'https://mehedibangladeshi.github.io/newshead/articles.json';
const CACHE_KEY = 'newshead.feed.v1';
const TIMEOUT_MS = 15_000;

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function isEditionDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function publishedDate(value) {
  if (typeof value !== 'string') return null;
  const match = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.exec(value);
  return match && isEditionDate(match[1]) && Number.isFinite(Date.parse(value)) ? value : null;
}

function webURL(value, httpsOnly = false) {
  if (typeof value !== 'string' || /[\s\x00-\x1f\x7f\\]/.test(value) ||
      !/^https?:\/\/[^/?#]+/i.test(value)) return null;
  try {
    const url = new URL(value);
    if (!url.hostname || url.username || url.password) return null;
    return url.protocol === 'https:' || (!httpsOnly && url.protocol === 'http:') ? url.href : null;
  } catch {
    return null;
  }
}

function validateFeed(raw) {
  const generated_at = text(raw?.generated_at);
  if (!isEditionDate(generated_at) || !Array.isArray(raw.categories) || !Array.isArray(raw.articles)) {
    throw new Error('Invalid feed format');
  }

  const categories = [];
  const categoryKeys = new Set();
  for (const row of raw.categories) {
    const key = text(row?.key);
    const label = text(row?.label);
    if (!key || !label || categoryKeys.has(key)) continue;
    categoryKeys.add(key);
    categories.push({ key, label });
  }

  const articles = [];
  const ids = new Set();
  for (const row of raw.articles) {
    const id = text(row?.id);
    const category = text(row?.category);
    const source = text(row?.source);
    const headline = text(row?.headline);
    const articleUrl = webURL(row?.articleUrl);
    if (!id || ids.has(id) || !categoryKeys.has(category) || !source || !headline || !articleUrl) continue;
    if (row.snippet != null && typeof row.snippet !== 'string') continue;
    if (row.language != null && typeof row.language !== 'string') continue;

    ids.add(id);
    articles.push({
      id, category, source, headline,
      snippet: row.snippet ?? '',
      imageUrl: webURL(row.imageUrl, true),
      articleUrl,
      language: text(row.language) || 'en',
      publishedAt: publishedDate(row.publishedAt),
    });
  }

  // The publisher omits the entire edition when no stories are collected.
  if (!articles.length) throw new Error('Feed has no usable articles');
  return { generated_at, categories, articles };
}

async function fetchFeed(refresh) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(FEED_URL, {
      cache: refresh ? 'no-cache' : 'default',
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`Feed request failed (${response.status})`);
    return validateFeed(await response.json());
  } finally {
    clearTimeout(timeout);
  }
}

export async function loadFeed({ refresh = false } = {}) {
  let feed;
  try {
    feed = await fetchFeed(refresh);
  } catch (error) {
    try {
      const raw = JSON.parse(globalThis.localStorage.getItem(CACHE_KEY));
      const cached = validateFeed(raw);
      if (cached.categories.length === raw.categories.length && cached.articles.length === raw.articles.length) {
        return { feed: cached, cached: true };
      }
    } catch {
      // A missing or unreadable snapshot leaves the fetch error as the cause.
    }
    throw new Error('No usable news feed is available', { cause: error });
  }

  try {
    // An atomic setItem leaves the previous snapshot intact if quota is exceeded.
    globalThis.localStorage.setItem(CACHE_KEY, JSON.stringify(feed));
  } catch {
    // A storage failure does not invalidate the fetched edition.
  }
  return { feed, cached: false };
}
