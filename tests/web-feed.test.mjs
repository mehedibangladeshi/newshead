import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collapseGroups, groupingChanged, loadEdition, loadFeed, loadGroups } from '../web/feed.js';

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

const generatedAt = '2026-12-23T12:00:00+00:00';

test('loads groups, dropping invalid ids and undersized groups and bounding the size', async (t) => {
  const stub = browser(t);
  stub.serve({ generatedAt, groups: [['a', 'b', 5, null, ''], ['c'], ['d', 'd'], 'ef', null, ['g', 'h']] });
  assert.deepEqual(await loadGroups(), [['a', 'b'], ['g', 'h']]);
  assert.equal(stub.fetch.mock.calls[0].arguments[0],
    'https://mehedibangladeshi.github.io/newshead/groups.json');
  assert.equal(stub.items.size, 0);

  const ids = Array.from({ length: 80 }, (_, i) => `id${i}`);
  stub.serve({ generatedAt, groups: Array.from({ length: 2500 }, () => ids) });
  const bounded = await loadGroups();
  assert.equal(bounded.length, 2000);
  assert.equal(bounded[0].length, 50);
});

test('returns null on any failure', async (t) => {
  const stub = browser(t);
  assert.equal(await loadGroups(), null);
  stub.respond(() => ({ ok: false, status: 404 }));
  assert.equal(await loadGroups(), null);
  stub.respond(() => ({ ok: true, json: async () => { throw new SyntaxError('Bad JSON'); } }));
  assert.equal(await loadGroups(), null);
  for (const raw of [null, [], {}, { generatedAt }, { groups: [['a', 'b']] }, { generatedAt, groups: {} }]) {
    stub.serve(raw);
    assert.equal(await loadGroups(), null);
  }
  stub.serve({ generatedAt, groups: [] });
  assert.deepEqual(await loadGroups(), []);

  t.mock.method(globalThis, 'setTimeout', (callback, delay) => {
    assert.equal(delay, 3_000);
    queueMicrotask(callback);
    return 1;
  });
  t.mock.method(globalThis, 'clearTimeout', () => {});
  stub.respond((_url, { signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  }));
  assert.equal(await loadGroups(), null);
});

test('hands over the edition before its groups and drops groups a newer edition replaced', async (t) => {
  const stub = browser(t);
  const answers = [];
  stub.respond((url) => url.endsWith('/groups.json')
    ? new Promise((resolve) => answers.push((groups) => resolve(
      groups ? { ok: true, json: async () => ({ generatedAt, groups }) } : { ok: false })))
    : { ok: true, json: async () => edition() });
  const applied = [];
  const apply = (groups) => applied.push(groups);

  const older = await loadEdition();
  assert.equal(older.feed.articles.length, 1);
  const olderDone = older.followGroups(apply);
  const newer = await loadEdition({ refresh: true });
  const newerDone = newer.followGroups(apply);
  answers[1]([['c', 'd']]);
  await newerDone;
  answers[0]([['a', 'b']]);
  await olderDone;
  assert.deepEqual(applied, [[['c', 'd']]]);

  const failed = (await loadEdition()).followGroups(apply);
  answers[2](null);
  await failed;
  assert.equal(applied.length, 1);

  // A refresh that is never adopted does not silence the edition still on screen.
  const shown = (await loadEdition()).followGroups(apply);
  await loadEdition();
  answers[3]([['e', 'f']]);
  await shown;
  assert.deepEqual(applied.at(-1), [['e', 'f']]);
  answers[4](null);
});

test('reports a grouping change only when the shown stories would differ', () => {
  const articles = [report('a', 'A'), report('b', 'B')];
  const changed = (before, after) => groupingChanged(articles, articles, before, after, () => true);
  assert.equal(changed([], [['a', 'b']]), true);
  assert.equal(changed([['a', 'b']], []), true);
  assert.equal(changed([], [['gone', 'missing']]), false);
  assert.equal(changed([['a', 'b']], [['b', 'a', 'gone']]), false);
});

const report = (id, source, category = 'world', language = 'en') => ({ id, source, category, language });
const ids = (stories) => stories.map(({ id }) => id);

test('collapses an event under its first matching report and lists other categories', () => {
  const articles = [report('x', 'X'), report('a', 'A'), report('b', 'B'), report('c', 'C', 'main'),
    report('a2', 'A')];
  const found = articles.filter(({ category }) => category === 'world');
  const { stories, coverage } = collapseGroups(found, articles, [['c', 'b', 'a', 'a2', 'gone']], () => true);
  assert.deepEqual(ids(stories), ['x', 'a']);
  assert.deepEqual([...coverage.keys()], ['a']);
  assert.deepEqual(ids(coverage.get('a')), ['c', 'b', 'a2']);
});

test('omits filtered reports and leaves events with under two sources alone', () => {
  const articles = [report('a', 'A'), report('a2', 'A'), report('b', 'B'), report('c', 'C', 'main', 'bn')];
  const groups = [['a', 'a2', 'b', 'c']];
  const found = articles.slice(0, 3);
  assert.deepEqual(ids(collapseGroups(found, articles, groups, ({ language }) => language !== 'bn')
    .coverage.get('a')), ['a2', 'b']);

  const single = collapseGroups(found.slice(0, 2), articles, groups, ({ source }) => source === 'A');
  assert.deepEqual(ids(single.stories), ['a', 'a2']);
  assert.equal(single.coverage.size, 0);

  const unknown = collapseGroups(found, articles, [['a', 'gone'], ['nope', 'missing']], () => true);
  assert.deepEqual(ids(unknown.stories), ['a', 'a2', 'b']);
  assert.equal(unknown.coverage.size, 0);
});
