import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadFeed } from '../web/feed.js';

const publisher = 'https://publisher.example/story';
const story = {
  id: 'first',
  category: 'world',
  source: 'Publisher',
  headline: 'বিশ্ব সংবাদ',
  articleUrl: publisher,
};

function edition(articles = [story]) {
  return {
    generated_at: '2026-12-23',
    categories: [{ key: 'world', label: 'World' }, { key: 'main', label: 'Main' }],
    articles,
  };
}

function browser(t) {
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const items = new Map();
  const storage = {
    getItem(key) { return items.get(key) ?? null; },
    setItem(key, value) { items.set(key, value); },
  };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  t.after(() => {
    if (previousStorage) Object.defineProperty(globalThis, 'localStorage', previousStorage);
    else delete globalThis.localStorage;
  });
  let reply = () => { throw new Error('Offline'); };
  const fetch = t.mock.method(globalThis, 'fetch', (...args) => reply(...args));
  return {
    fetch, items, storage,
    respond: (next) => { reply = next; },
    serve: (raw) => { reply = () => ({ ok: true, json: async () => raw }); },
  };
}

test('fetches the published feed and preserves category and article order', async (t) => {
  const stub = browser(t);
  const newer = {
    ...story, id: 'second', language: 'bn', snippet: 'সংবাদ',
    imageUrl: 'https://images.example/story.jpg',
    publishedAt: '2026-12-23T12:00:00.123456+06:00',
  };
  const raw = edition([newer, story]);
  stub.serve(raw);

  const expected = {
    feed: { ...raw, articles: [
      newer, { ...story, snippet: '', language: 'en', imageUrl: null, publishedAt: null },
    ] },
    cached: false,
  };
  assert.deepEqual(await loadFeed(), expected);
  assert.deepEqual(await loadFeed({ refresh: true }), expected);
  assert.deepEqual(stub.fetch.mock.calls.map(({ arguments: [url, options] }) => [url, options.cache]), [
    ['https://mehedibangladeshi.github.io/newshead/articles.json', 'default'],
    ['https://mehedibangladeshi.github.io/newshead/articles.json', 'no-cache'],
  ]);
  assert.deepEqual(JSON.parse(stub.items.get('newshead.feed.v1')), expected.feed);
});

test('drops malformed rows and accepts only absolute web links and HTTPS images', async (t) => {
  const stub = browser(t);
  const invalidLinks = [
    'javascript:alert(1)', 'data:text/html,hi', '//publisher.example/story', '/story',
    'https:publisher.example', 'https:///publisher.example', 'https://user@publisher.example',
    'https://publisher.example\\story', 'https://invalid host/story', 'https://',
  ];
  const raw = edition([
    null, { ...story, headline: '  ' }, { ...story, snippet: false },
    { ...story, category: 'unknown' },
    ...invalidLinks.map((articleUrl) => ({ ...story, articleUrl })),
    { ...story, articleUrl: 'http://publisher.example/story', imageUrl: 'http://images.example/a',
      publishedAt: '2026-02-30T10:00:00+06:00' },
    { ...story, id: 'second', imageUrl: 'javascript:alert(1)', publishedAt: 'unknown' },
    { ...story, id: 'first', headline: 'Duplicate' },
  ]);
  raw.categories.splice(1, 0, null, { key: 'bad', label: 42 }, { key: 'world', label: 'Duplicate' });
  stub.serve(raw);

  const { feed } = await loadFeed();
  assert.deepEqual(feed.categories, edition().categories);
  assert.deepEqual(feed.articles.map(({ id, articleUrl, imageUrl, publishedAt }) =>
    [id, articleUrl, imageUrl, publishedAt]), [
    ['first', 'http://publisher.example/story', null, null],
    ['second', publisher, null, null],
  ]);
});

test('falls back to the same snapshot on failed, malformed or empty responses', async (t) => {
  const stub = browser(t);
  stub.serve(edition());
  const { feed } = await loadFeed();
  const saved = stub.items.get('newshead.feed.v1');
  const expected = { feed, cached: true };

  stub.respond(() => ({ ok: false, status: 503 }));
  assert.deepEqual(await loadFeed(), expected);
  stub.respond(() => ({ ok: true, json: async () => { throw new SyntaxError('Bad JSON'); } }));
  assert.deepEqual(await loadFeed(), expected);
  for (const raw of [edition([]), edition([{}]), { ...edition(), categories: {} },
    { ...edition(), generated_at: '2026-02-30' }]) {
    stub.serve(raw);
    assert.deepEqual(await loadFeed({ refresh: true }), expected);
    assert.equal(stub.items.get('newshead.feed.v1'), saved);
  }
});

test('rejects a cold failure and corrupted snapshots', async (t) => {
  const stub = browser(t);
  await assert.rejects(loadFeed(), { message: 'No usable news feed is available' });
  for (const snapshot of ['{', JSON.stringify(edition([{}])), JSON.stringify(edition([story, null]))]) {
    stub.items.set('newshead.feed.v1', snapshot);
    await assert.rejects(loadFeed(), { message: 'No usable news feed is available' });
  }
});

test('returns a fresh edition when storage is unavailable or exceeds quota', async (t) => {
  const stub = browser(t);
  stub.serve(edition());
  const { feed } = await loadFeed();
  t.mock.method(stub.storage, 'setItem', () => { throw new DOMException('Full', 'QuotaExceededError'); });
  stub.serve(edition([{ ...story, headline: 'Next story' }]));
  const fresh = await loadFeed();
  assert.equal(fresh.cached, false);
  assert.equal(fresh.feed.articles[0].headline, 'Next story');

  stub.respond(() => { throw new Error('Offline'); });
  assert.deepEqual(await loadFeed(), { feed, cached: true });
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() { throw new DOMException('Blocked', 'SecurityError'); },
  });
  await assert.rejects(loadFeed());
  stub.serve(edition());
  assert.deepEqual(await loadFeed(), { feed, cached: false });
});

test('aborts a stalled JSON body within the fetch timeout', async (t) => {
  const stub = browser(t);
  stub.serve(edition());
  const { feed } = await loadFeed();
  let abortRequest;
  const timer = t.mock.method(globalThis, 'setTimeout', (callback, delay) => {
    assert.equal(delay, 15_000);
    abortRequest = callback;
    return 1;
  });
  const clear = t.mock.method(globalThis, 'clearTimeout', () => {});
  stub.respond((_url, { signal }) => ({
    ok: true,
    json: () => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      abortRequest();
    }),
  }));

  assert.deepEqual(await loadFeed(), { feed, cached: true });
  assert.equal(timer.mock.callCount(), 1);
  assert.deepEqual(clear.mock.calls.map(({ arguments: args }) => args), [[1]]);
});
