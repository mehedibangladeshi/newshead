const FEED_URL = 'https://mehedibangladeshi.github.io/newshead/articles.json';
const CACHE_KEY = 'newshead.feed.v1';
const TIMEOUT_MS = 15_000;
const GROUPS_URL = 'https://mehedibangladeshi.github.io/newshead/groups.json';
const GROUPS_TIMEOUT_MS = 3_000;
const MAX_GROUPS = 2_000;
const MAX_GROUP_SIZE = 50;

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

// Grouping is optional: every failure means null ("nothing new"), never a feed error.
export async function loadGroups() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), GROUPS_TIMEOUT_MS);
  try {
    const response = await fetch(GROUPS_URL, { cache: 'no-cache', signal: controller.signal });
    if (!response.ok) return null;
    const raw = await response.json();
    if (!Number.isFinite(Date.parse(raw?.generatedAt)) || !Array.isArray(raw.groups)) return null;
    return raw.groups.slice(0, MAX_GROUPS)
      .map((group) => Array.isArray(group)
        ? [...new Set(group.slice(0, MAX_GROUP_SIZE).filter((id) => typeof id === 'string' && id))]
        : [])
      .filter((group) => group.length > 1);
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

let adoptedEditions = 0;

// Both requests start together, but the edition never waits for its groups.
export async function loadEdition(options) {
  const pending = loadGroups();
  const result = await loadFeed(options);
  // Call once this edition is on screen. A newer adopted edition silences these groups.
  const followGroups = (apply) => {
    const turn = ++adoptedEditions;
    return pending.then((groups) => {
      if (groups && turn === adoptedEditions) apply(groups);
    });
  };
  return { ...result, followGroups };
}

// The first matching member leads its event; `passes` decides which other reports it may list.
export function collapseGroups(matching, articles, groups, passes) {
  const byId = new Map(articles.map((story) => [story.id, story]));
  const groupOf = new Map();
  for (const group of groups) {
    for (const id of group) if (!groupOf.has(id)) groupOf.set(id, group);
  }
  const seen = new Set();
  const hidden = new Set();
  const coverage = new Map();
  for (const lead of matching) {
    const group = groupOf.get(lead.id);
    if (!group || seen.has(group)) continue;
    seen.add(group);
    const others = group.filter((id) => id !== lead.id && groupOf.get(id) === group)
      .map((id) => byId.get(id)).filter((story) => story && passes(story));
    if (new Set([lead, ...others].map((story) => story.source)).size < 2) continue;
    coverage.set(lead.id, others);
    for (const story of others) hidden.add(story.id);
  }
  return { stories: matching.filter((story) => !hidden.has(story.id)), coverage };
}

export function groupingChanged(matching, articles, before, after, passes) {
  const shape = (groups) => {
    const { stories, coverage } = collapseGroups(matching, articles, groups, passes);
    return JSON.stringify(stories.map(({ id }) => [id, coverage.get(id)?.map((other) => other.id)]));
  };
  return shape(before) !== shape(after);
}
