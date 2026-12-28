import { collapseGroups, groupingChanged, loadEdition } from './feed.js';

const $ = (id) => document.getElementById(id);
const feedRegion = $('feed');
const categories = $('categories');
const heading = $('feed-heading');
const note = $('feed-note');
const status = $('status');
const edition = $('edition');
const search = $('search-input');
const savedButton = $('saved-button');
const refreshButton = $('refresh-button');
const filtersButton = $('filters-button');
const filtersDialog = $('filters-dialog');
const filterSections = $('filter-groups');
const filterReset = $('filter-reset');
const viewButtons = [...document.querySelectorAll('#view-switch button[data-view]')];
const views = {
  'front-page': 'Lead story and highlights',
  'focus': 'Swipe sideways for categories. Swipe up or down at page edges for stories.',
  'photo-grid': 'Stories in photos',
};
const filterGroups = { language: 'Languages', category: 'Categories', source: 'Sources' };
const languageNames = new Map([['bn', 'বাংলা'], ['en', 'English']]);
const storyArrows = new Map([['ArrowRight', 1], ['ArrowDown', 1], ['ArrowLeft', -1], ['ArrowUp', -1]]);
const batchSize = 12;
const refreshAfter = 30 * 60_000;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const editionCalendar = new Intl.DateTimeFormat('en', {
  timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit', day: '2-digit',
});
const editionDate = new Intl.DateTimeFormat('en', { timeZone: 'UTC', dateStyle: 'medium' });
const relativeDate = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

let notice = '';
let refreshStatus = 'Loading stories…';
let preferenceError = '';
let savedReadError = '';
let editionFeed = null;
let cached = false;
let lastLive = null;
let refreshing = false;
let attemptedRefresh = false;
let categoryKey = null;
let allowedCategories = [];
let query = '';
let showingSaved = false;
let storyLimit = batchSize;
let savedLimit = batchSize;
let matching = [];
let groups = [];
let deferredGroups = null;
let coverage = new Map();
const openCoverage = new Set();
let focusIndex = 0;
let autoTimer;
let touching = false;
let swipe = null;
let sharing = false;
let shareNoticeTimer;
let removed = null;
const focusByCategory = new Map();
const failedImages = new Set();

function element(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

function button(label, onClick, className, control) {
  const node = element('button', className, label);
  node.type = 'button';
  if (control) node.dataset.control = control;
  node.addEventListener('click', onClick);
  return node;
}

function readLocal(key, fallback) {
  const raw = localStorage.getItem(`newshead.${key}.v1`);
  return raw === null ? fallback : JSON.parse(raw);
}

function readPreference(key, fallback) {
  try {
    return readLocal(key, fallback);
  } catch {
    preferenceError = 'Could not load some reader preferences from this browser.';
    return fallback;
  }
}

function writeLocal(key, value) {
  localStorage.setItem(`newshead.${key}.v1`, JSON.stringify(value));
}

function writePreference(key, value) {
  try {
    writeLocal(key, value);
  } catch {
    preferenceError = 'Could not store reader preferences. Changes apply to this session.';
  }
  renderStatus();
}

const storedView = readPreference('view', 'front-page');
let view = typeof storedView === 'string' && Object.hasOwn(views, storedView) ? storedView : 'front-page';
let autoScroll = readPreference('auto-scroll', false) === true;
const storedFilters = readPreference('filters', {});
const excluded = Object.fromEntries(Object.keys(filterGroups).map((group) => {
  const values = storedFilters?.[group];
  return [group, new Set(Array.isArray(values) ? values.filter((value) => typeof value === 'string') : [])];
}));

function savedURL(value, image = false) {
  if (typeof value !== 'string' || /[\s\x00-\x1f\x7f\\]/.test(value) ||
      !/^https?:\/\/[^/?#]+/i.test(value)) return null;
  try {
    const url = new URL(value);
    if (!url.hostname || url.username || url.password) return null;
    return url.protocol === 'https:' || (!image && url.protocol === 'http:') ? url.href : null;
  } catch {
    return null;
  }
}

function readSaved() {
  try {
    const rows = readLocal('saved', []);
    if (!Array.isArray(rows)) throw new Error('Invalid saved stories');
    const snapshots = new Map();
    for (const row of rows) {
      if (!['id', 'category', 'source', 'headline'].every((key) =>
        typeof row?.[key] === 'string' && row[key].trim())) continue;
      const articleUrl = savedURL(row.articleUrl);
      if (!articleUrl || snapshots.has(row.id)) continue;
      snapshots.set(row.id, {
        id: row.id, category: row.category, source: row.source, headline: row.headline,
        snippet: typeof row.snippet === 'string' ? row.snippet : '',
        language: (typeof row.language === 'string' && row.language.trim()) || 'en',
        publishedAt: typeof row.publishedAt === 'string' && Number.isFinite(Date.parse(row.publishedAt))
          ? new Date(row.publishedAt).toISOString() : null,
        imageUrl: savedURL(row.imageUrl, true),
        articleUrl,
      });
    }
    if (snapshots.size !== rows.length) savedReadError = 'Some saved stories could not be restored.';
    return [...snapshots.values()];
  } catch {
    savedReadError = 'Could not load saved stories from this browser.';
    return [];
  }
}

let saved = readSaved();
let savedIds = new Set(saved.map((story) => story.id));
const undoButton = button('Undo', undoRemoval, 'button');
undoButton.hidden = true;
status.after(undoButton);
const focusStatus = element('p', 'visually-hidden');
focusStatus.setAttribute('role', 'status');
focusStatus.setAttribute('aria-atomic', 'true');
feedRegion.before(focusStatus);
const shareStatus = element('p', 'share-status');
shareStatus.setAttribute('role', 'status');
shareStatus.setAttribute('aria-atomic', 'true');
document.body.append(shareStatus);

const shareDialog = element('dialog');
shareDialog.setAttribute('aria-labelledby', 'share-title');
shareDialog.style.maxWidth = 'calc(100% - 2rem)';
const shareTitle = element('h2', '', 'Copy story link');
shareTitle.id = 'share-title';
const shareInput = element('input');
shareInput.type = 'url';
shareInput.readOnly = true;
shareInput.size = 40;
shareInput.style.maxWidth = '100%';
shareInput.setAttribute('aria-label', 'Story link');
shareDialog.append(shareTitle, shareInput, button('Close', () => shareDialog.close(), 'button'));
document.body.append(shareDialog);

function renderStatus() {
  const message = [refreshStatus, preferenceError, savedReadError, notice].filter(Boolean).join(' ');
  if (status.textContent !== message) status.textContent = message;
  undoButton.hidden = !removed;
}

function renderEdition() {
  if (!editionFeed) return;
  const date = new Date(editionFeed.generated_at);
  const parts = Object.fromEntries(editionCalendar.formatToParts(new Date()).map(({ type, value }) => [type, value]));
  const today = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day));
  const age = Math.round((date.getTime() - today) / 86_400_000);
  const time = element('time', '', editionDate.format(date));
  time.dateTime = editionFeed.generated_at;
  edition.replaceChildren(cached ? 'Cached edition · ' : 'Edition · ', time,
    age <= 0 ? ` · ${relativeDate.format(age, 'day')}` : '');
}

function updateCategories() {
  const present = new Set(editionFeed.articles.map((story) => story.category));
  allowedCategories = editionFeed.categories.filter(({ key }) => present.has(key) && !excluded.category.has(key));
  if (!allowedCategories.some(({ key }) => key === categoryKey)) categoryKey = allowedCategories[0]?.key ?? null;
  const existing = [...categories.children];
  if (existing.length !== allowedCategories.length || allowedCategories.some(({ key, label }, i) =>
    existing[i].dataset.category !== key || existing[i].textContent !== label)) {
    const activeKey = categories.contains(document.activeElement) ? document.activeElement.dataset.category : null;
    categories.replaceChildren(...allowedCategories.map(({ key, label }) => {
      const pill = button(label, () => chooseCategory(key));
      pill.dataset.category = key;
      return pill;
    }));
    if (activeKey !== null) {
      const target = [...categories.children].find((pill) => pill.dataset.category === activeKey);
      (target ?? categories.firstElementChild ?? filtersButton).focus({ preventScroll: true });
    }
  }
}

function chooseCategory(key, direction) {
  if (categoryKey === key && !showingSaved) return;
  categoryKey = key;
  showingSaved = false;
  storyLimit = batchSize;
  renderReader(direction);
  if (!direction) return;
  const rail = categories.getBoundingClientRect();
  const pill = categories.querySelector('[aria-current="true"]');
  const bounds = pill.getBoundingClientRect();
  if (bounds.left < rail.left || bounds.right > rail.right) {
    categories.scrollLeft += bounds.left - rail.left - (rail.width - bounds.width) / 2;
  }
}

const sourceSearch = element('input');
sourceSearch.type = 'search';
sourceSearch.id = 'filter-source-search';
sourceSearch.placeholder = 'Find a source';
sourceSearch.setAttribute('aria-label', 'Find a source');

const sections = Object.entries(filterGroups).map(([group, title]) => {
  const details = element('details');
  const summary = element('summary', '', title);
  const count = element('span', 'filter-count');
  const panel = element('div', 'filter-panel');
  const options = element('div', 'filter-options');
  const empty = element('p', 'filter-empty');
  empty.setAttribute('role', 'status');
  summary.append(count);
  if (group === 'source') panel.append(sourceSearch);
  panel.append(options, empty);
  details.append(summary, panel);
  details.open = group === 'language';
  filterSections.append(details);
  options.addEventListener('change', ({ target }) => {
    if (target.checked) excluded[group].delete(target.value);
    else excluded[group].add(target.value);
    applyFilters();
  });
  return { group, title, summary, count, options, empty, keys: [] };
});

function updateFilterControls() {
  for (const { group, count, keys } of sections) {
    const hidden = keys.filter(([key]) => excluded[group].has(key)).length;
    count.textContent = hidden ? `${hidden} hidden` : keys.length ? `All ${keys.length} shown` : 'None available';
    count.classList.toggle('has-hidden', hidden > 0);
  }
  filterReset.setAttribute('aria-disabled', !Object.values(excluded).some((keys) => keys.size));
}

function renderFilterSection({ group, title, summary, options, empty, keys }) {
  const previous = options.contains(document.activeElement) ? document.activeElement : null;
  const term = group === 'source' ? sourceSearch.value.trim().normalize('NFC').toLowerCase() : '';
  const visible = keys.filter(([, label]) => !term || label.normalize('NFC').toLowerCase().includes(term));
  options.replaceChildren(...visible.map(([key, label]) => {
    const input = element('input');
    input.type = 'checkbox';
    input.value = key;
    input.checked = !excluded[group].has(key);
    const text = element('span', '', label);
    if (group === 'language' && key === 'bn') text.lang = 'bn';
    const option = element('label');
    option.append(input, text);
    return option;
  }));
  empty.textContent = visible.length ? '' : term ? 'No sources match your search.' : `No ${title.toLowerCase()} available.`;
  if (previous) {
    const next = [...options.querySelectorAll('input')].find((input) => input.value === previous.value);
    (next ?? summary).focus();
  }
}

function renderFilters() {
  for (const section of sections) {
    const { group } = section;
    section.keys = group === 'category'
      ? editionFeed.categories.map(({ key, label }) => [key, label])
      : [...new Set(editionFeed.articles.map((story) => story[group]))]
        .sort((a, b) => a.localeCompare(b)).map((key) => [key, group === 'language' ? languageNames.get(key) ?? key : key]);
    renderFilterSection(section);
  }
  updateFilterControls();
}

function publisherLink(story, label, control, className) {
  const link = element('a', className, label);
  link.href = story.articleUrl;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.dataset.control = control;
  return link;
}

function updateSaveButton(control, storyId) {
  const isSaved = savedIds.has(storyId);
  control.textContent = showingSaved ? 'Remove' : (isSaved ? 'Saved' : 'Save');
  if (showingSaved) control.setAttribute('aria-label', 'Remove from Saved');
  else {
    control.setAttribute('aria-label', 'Save story');
    control.setAttribute('aria-pressed', String(isSaved));
  }
}

function articleActions(story, showRead) {
  const actions = element('div', 'article-actions');
  if (showRead) actions.append(publisherLink(story, 'Read at publisher', 'publisher', 'read-link'));
  const save = button('Save', () => toggleSaved(story), '', 'save');
  updateSaveButton(save, story.id);
  actions.append(save, button('Share', () => shareStory(story), '', 'share'));
  return actions;
}

function languageLabel(code, className) {
  const label = element('span', className, languageNames.get(code) ?? code);
  label.lang = code;
  return label;
}

function coverageList(lead, others) {
  const stories = [lead, ...others];
  const details = element('details', 'coverage');
  const summary = element('summary');
  summary.dataset.control = 'coverage';
  const languages = element('span', 'coverage-languages');
  [...new Set(stories.map((story) => story.language))].forEach((code, i) => {
    if (i) languages.append(' · ');
    languages.append(languageLabel(code));
  });
  summary.append(element('span', '', `Covered by ${new Set(stories.map((story) => story.source)).size} sources`), languages);
  const list = element('ul');
  list.append(...others.map((story) => {
    const link = publisherLink(story, '', `coverage:${story.id}`);
    const meta = element('span', 'article-meta');
    meta.append(element('span', 'article-source', story.source), languageLabel(story.language, 'article-language'));
    const title = element('span', 'coverage-title', story.headline);
    title.lang = story.language;
    link.append(meta, title);
    const item = element('li');
    item.append(link);
    return item;
  }));
  details.append(summary, list);
  // Any member may lead after a refresh or filter change, so remember all of them.
  details.open = stories.some((story) => openCoverage.has(story.id));
  details.addEventListener('toggle', () => {
    // The whole group, so closing also forgets members that are filtered out right now.
    for (const id of groups.find((ids) => ids.includes(lead.id)) ?? []) {
      if (details.open) openCoverage.add(id);
      else openCoverage.delete(id);
    }
    scheduleAuto();
  });
  return details;
}

function storyCard(story, layout, { image = true, lead = false, snippet = false } = {}) {
  const focus = layout === 'focus-stage';
  const card = element('article', `article-card ${layout}`.trim());
  card.dataset.storyId = story.id;
  if (image && story.imageUrl && !failedImages.has(story.imageUrl)) {
    const media = element('figure', 'article-media');
    const photo = element('img');
    photo.alt = '';
    photo.loading = lead ? 'eager' : 'lazy';
    photo.decoding = 'async';
    photo.referrerPolicy = 'no-referrer';
    photo.addEventListener('error', () => {
      failedImages.add(story.imageUrl);
      media.remove();
    }, { once: true });
    photo.src = story.imageUrl;
    media.append(photo);
    card.append(media);
  }
  const body = element('div', 'article-body');
  const meta = element('p', 'article-meta');
  meta.append(element('span', 'article-source', story.source));
  meta.append(languageLabel(story.language, 'article-language'));
  const title = element('h2', 'article-title');
  title.lang = story.language;
  title.append(publisherLink(story, story.headline, 'headline'));
  body.append(meta, title);
  if (snippet && story.snippet) {
    const summary = element('p', 'article-snippet', story.snippet);
    summary.lang = story.language;
    body.append(summary);
  }
  const others = coverage.get(story.id);
  if (others) body.append(coverageList(story, others));
  if (!focus) body.append(articleActions(story, lead || showingSaved));
  if (layout === 'photo-lead') card.prepend(body);
  else card.append(body);
  return card;
}

function emptyState(title, description, action) {
  const box = element('div', 'empty-state');
  box.append(element('h2', '', title), element('p', '', description));
  if (action) {
    const actions = element('div', 'article-actions');
    actions.append(action);
    box.append(actions);
  }
  return box;
}

function renderList(stories) {
  const layout = showingSaved ? 'saved-list' : view;
  let limit = showingSaved ? savedLimit : storyLimit;
  const list = element('div', layout);
  let target = list;
  let initial = 0;
  let makeCard = (story) => storyCard(story, '', { snippet: showingSaved });
  if (layout === 'front-page') {
    list.append(storyCard(stories[0], 'front-lead', { lead: true, snippet: true }));
    const stack = element('div', 'front-stack');
    stack.append(...stories.slice(1, 4).map((story) => storyCard(story, 'front-row')));
    if (stack.childElementCount) list.append(stack);
    target = element('div', 'front-more');
    if (stories.length > 4) list.append(target);
    initial = 4;
    makeCard = (story) => storyCard(story, '', { image: false });
  } else if (layout === 'photo-grid') {
    list.append(storyCard(stories[0], 'photo-lead', { lead: true, snippet: true }));
    initial = 1;
  }
  for (const story of stories.slice(initial, limit)) target.append(makeCard(story));
  feedRegion.append(list);
  if (stories.length > limit) {
    const actions = element('div', 'article-actions');
    actions.append(button('Show more stories', () => {
      const start = limit;
      limit += batchSize;
      if (showingSaved) savedLimit = limit;
      else storyLimit = limit;
      const cards = stories.slice(start, limit).map(makeCard);
      target.append(...cards);
      if (stories.length <= limit) actions.remove();
      cards[0].querySelector('a').focus();
    }, 'button', 'more'));
    feedRegion.append(actions);
  }
}

function loop(index, length) {
  return (index + length) % length;
}

function renderFocus(direction) {
  const story = matching[focusIndex];
  const stage = storyCard(story, 'focus-stage', { lead: true, snippet: true });
  if (direction && !reducedMotion.matches) stage.dataset.direction = direction;
  const controls = element('div', 'focus-controls');
  const navigation = element('div', 'focus-controls focus-navigation');
  const previous = button('Previous', () => advanceStory(-1), '', 'previous');
  const next = button('Next', () => advanceStory(1), '', 'next');
  previous.disabled = next.disabled = matching.length < 2;
  const auto = button('Auto-scroll', () => {
    autoScroll = !autoScroll;
    updateAuto();
    writePreference('auto-scroll', autoScroll);
    scheduleAuto();
  }, '', 'auto');
  const updateAuto = () => {
    auto.textContent = `Auto-scroll: ${autoScroll ? 'On' : 'Off'}`;
    auto.setAttribute('aria-pressed', String(autoScroll));
  };
  auto.setAttribute('aria-label', 'Auto-scroll');
  updateAuto();
  auto.disabled = matching.length < 2;
  navigation.append(previous, element('span', '', `${focusIndex + 1} / ${matching.length}`), next, auto);
  stage.prepend(navigation);
  controls.append(articleActions(story, true));
  stage.append(controls);
  feedRegion.append(stage);
  if (direction) {
    const headline = element('span', '', story.headline);
    headline.lang = story.language;
    focusStatus.replaceChildren(`Story ${focusIndex + 1} of ${matching.length}: `, headline);
  }
}

function passesFilters(story) {
  return !excluded.category.has(story.category) &&
    !excluded.source.has(story.source) && !excluded.language.has(story.language);
}

function foundStories() {
  return editionFeed.articles.filter((story) => story.category === categoryKey && passesFilters(story) &&
    (!query || searchText(story.headline).includes(query) || searchText(story.snippet).includes(query)));
}

function applyGroups(next) {
  // Rebuilding now would remove the Share button that focus returns to.
  if (sharing || shareDialog.open) {
    deferredGroups = next;
    return;
  }
  const changed = !showingSaved &&
    groupingChanged(foundStories(), editionFeed.articles, groups, next, passesFilters);
  groups = next;
  if (changed) renderInPlace();
}

function applyDeferredGroups() {
  const next = deferredGroups;
  deferredGroups = null;
  if (next) applyGroups(next);
}

// Keeps the topmost story still on screen where a scrolled reader last saw it.
function renderInPlace() {
  const cards = () => [...feedRegion.querySelectorAll('[data-story-id]')];
  const seen = window.scrollY > 0
    ? cards().map((card) => [card.dataset.storyId, card.getBoundingClientRect()]).filter(([, box]) => box.bottom > 0)
    : [];
  renderReader();
  const rebuilt = new Map(cards().map((card) => [card.dataset.storyId, card]));
  const anchor = seen.find(([id]) => rebuilt.has(id));
  if (!anchor) return;
  const [id, { top }] = anchor;
  window.scrollBy({ top: rebuilt.get(id).getBoundingClientRect().top - top, behavior: 'instant' });
}

function renderReader(direction) {
  const active = document.activeElement;
  const control = feedRegion.contains(active) ? active.dataset.control : null;
  const previousId = active.closest('[data-story-id]')?.dataset.storyId;
  feedRegion.replaceChildren();
  feedRegion.dataset.view = showingSaved ? 'saved' : view;
  for (const tab of viewButtons) tab.setAttribute('aria-pressed', String(!showingSaved && tab.dataset.view === view));
  savedButton.setAttribute('aria-pressed', String(showingSaved));
  search.disabled = showingSaved;
  filtersButton.disabled = !editionFeed || showingSaved;
  const filterCount = Object.values(excluded).reduce((count, keys) => count + keys.size, 0);
  filtersButton.textContent = filterCount ? `Filters (${filterCount})` : 'Filters';
  for (const pill of categories.children) {
    if (!showingSaved && pill.dataset.category === categoryKey) pill.setAttribute('aria-current', 'true');
    else pill.removeAttribute('aria-current');
  }
  heading.textContent = showingSaved ? 'Saved' : allowedCategories.find(({ key }) => key === categoryKey)?.label ?? 'Stories';
  note.textContent = showingSaved ? '' : views[view];
  if (!direction) focusStatus.textContent = '';
  coverage = new Map();

  if (showingSaved) {
    if (saved.length) renderList(saved);
    else feedRegion.append(emptyState('No saved stories', 'Use Save on a story to find it here later.'));
  } else if (!editionFeed) {
    if (!refreshing) feedRegion.append(emptyState('Could not load the edition', 'Check your connection and try again.',
      button('Retry', () => refresh(), 'button-primary', 'retry')));
  } else {
    ({ stories: matching, coverage } = collapseGroups(foundStories(), editionFeed.articles, groups, passesFilters));
    if (!matching.length) {
      const title = allowedCategories.length ? 'No matching stories' : 'No categories are visible';
      let details = 'Adjust your filters to show stories.';
      if (allowedCategories.length) {
        details = query ? 'Try another search or adjust your filters.' : 'Adjust your filters or choose another category.';
      }
      feedRegion.append(emptyState(title, details));
    } else if (view === 'focus') {
      const current = focusByCategory.get(categoryKey);
      focusIndex = Math.max(0, matching.findIndex((story) =>
        story.id === current || coverage.get(story.id)?.some(({ id }) => id === current)));
      focusByCategory.set(categoryKey, matching[focusIndex].id);
      renderFocus(direction);
    } else {
      renderList(matching);
    }
  }

  if (control) {
    const candidates = [...feedRegion.querySelectorAll('[data-control]:not(:disabled)')]
      .filter((node) => node.dataset.control === control);
    if (!candidates.length && control.startsWith('coverage:')) {
      const id = control.slice('coverage:'.length);
      const group = groups.find((ids) => ids.includes(id)) ?? groups.find((ids) => ids.includes(previousId));
      candidates.push(...[...feedRegion.querySelectorAll('[data-control="coverage"]')]
        .filter((node) => group?.includes(node.closest('[data-story-id]').dataset.storyId)));
    }
    let replacement = candidates.find((node) => node.closest('[data-story-id]')?.dataset.storyId === previousId);
    if (!replacement) {
      // Regrouping can move a story between its own card and another card's coverage list.
      const id = control.startsWith('coverage:') ? control.slice('coverage:'.length) : previousId;
      replacement = [...feedRegion.querySelectorAll('[data-control="headline"]')]
        .find((node) => node.closest('[data-story-id]').dataset.storyId === id);
      if (!replacement) {
        replacement = [...feedRegion.querySelectorAll('.coverage a')]
          .find((node) => node.dataset.control === `coverage:${id}`);
        if (replacement) replacement.closest('details').open = true;
      }
    }
    (replacement ?? candidates[0] ?? (control === 'retry' ? refreshButton : $('main')))
      .focus({ preventScroll: true });
  }
  scheduleAuto();
  renderStatus();
}

function setSaved(next) {
  try {
    writeLocal('saved', next);
  } catch {
    notice = 'Could not change Saved. Check this browser’s storage settings or available space.';
    renderStatus();
    return false;
  }
  saved = next;
  savedReadError = '';
  savedIds = new Set(saved.map((story) => story.id));
  return true;
}

function renderSavedChange() {
  if (showingSaved) renderReader();
  else {
    for (const control of feedRegion.querySelectorAll('[data-control="save"]')) {
      updateSaveButton(control, control.closest('[data-story-id]').dataset.storyId);
    }
    renderStatus();
  }
}

function toggleSaved(story) {
  const index = saved.findIndex((item) => item.id === story.id);
  if (index < 0) {
    if (!setSaved([story, ...saved])) return;
    removed = null;
    notice = 'Story saved.';
  } else {
    const snapshot = saved[index];
    if (!setSaved(saved.filter((item) => item.id !== story.id))) return;
    removed = { story: snapshot, index };
    notice = 'Story removed from Saved.';
  }
  renderSavedChange();
}

function undoRemoval() {
  if (!removed) return;
  const { story, index } = removed;
  const next = [...saved];
  next.splice(index, 0, story);
  if (!setSaved(next)) return;
  removed = null;
  notice = 'Story restored to Saved.';
  renderSavedChange();
  if (showingSaved) {
    const card = [...feedRegion.querySelectorAll('[data-story-id]')].find((node) => node.dataset.storyId === story.id);
    (card?.querySelector('[data-control="save"]') ?? savedButton).focus();
  } else {
    const save = [...feedRegion.querySelectorAll('[data-control="save"]')].find((node) =>
      node.closest('[data-story-id]').dataset.storyId === story.id);
    (save ?? savedButton).focus({ preventScroll: true });
  }
}

async function shareStory(story) {
  if (sharing) return;
  sharing = true;
  scheduleAuto();
  try {
    if (navigator.share) {
      try {
        await navigator.share({ title: story.headline, url: story.articleUrl });
        return;
      } catch (error) {
        if (error.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(story.articleUrl);
      shareStatus.replaceChildren('Story link copied.');
      clearTimeout(shareNoticeTimer);
      shareNoticeTimer = setTimeout(() => shareStatus.replaceChildren(), 4000);
    } catch {
      shareInput.value = story.articleUrl;
      shareDialog.showModal();
      shareInput.focus();
      shareInput.select();
    }
  } finally {
    sharing = false;
    applyDeferredGroups();
    scheduleAuto();
    renderStatus();
  }
}

async function refresh(manual = true) {
  if (refreshing) return;
  refreshing = true;
  refreshButton.setAttribute('aria-disabled', 'true');
  refreshStatus = editionFeed ? (manual ? 'Refreshing stories…' : '') : 'Loading stories…';
  renderStatus();
  feedRegion.querySelector('[data-control="retry"]')?.setAttribute('aria-disabled', 'true');
  const refreshNetwork = manual || attemptedRefresh;
  attemptedRefresh = true;
  let updated = false;
  let followGroups;
  try {
    const result = await loadEdition({ refresh: refreshNetwork });
    if (!result.cached || !editionFeed) {
      followGroups = result.followGroups;
      editionFeed = result.feed;
      cached = result.cached;
      updated = true;
      updateCategories();
      if (filtersDialog.open) renderFilters();
    }
    if (!result.cached) lastLive = Date.now();
    refreshStatus = result.cached
      ? (cached ? 'Live stories unavailable. Showing the cached edition.' : 'Could not refresh. Still showing the last loaded edition.')
      : (manual ? 'Edition refreshed.' : '');
  } catch {
    refreshStatus = editionFeed ? 'Could not refresh. Still showing the last loaded edition.' : '';
  } finally {
    refreshing = false;
    refreshButton.removeAttribute('aria-disabled');
    renderEdition();
    if (!showingSaved && (updated || !editionFeed)) renderReader();
    else renderStatus();
    followGroups?.(applyGroups);
  }
}

function inFocus() {
  return view === 'focus' && !showingSaved && !filtersDialog.open && !shareDialog.open && !sharing;
}

function advanceStory(step) {
  if (!inFocus() || matching.length < 2) return;
  const wasClipped = feedRegion.querySelector('.article-title').getBoundingClientRect().top < 0;
  focusByCategory.set(categoryKey, matching[loop(focusIndex + step, matching.length)].id);
  renderReader(step > 0 ? 'next' : 'previous');
  const { top } = feedRegion.querySelector('.article-title').getBoundingClientRect();
  if (top < 0 || (wasClipped && top >= window.innerHeight)) {
    window.scrollBy({ top: top - 16, behavior: 'instant' });
  }
}

function canAutoAdvance() {
  if (!inFocus() || !autoScroll || touching || document.hidden || matching.length < 2 ||
      document.activeElement.closest('.article-actions, .article-title, .coverage, input, select')) return false;
  const selection = getSelection();
  const card = feedRegion.querySelector('.focus-stage');
  return card && !card.querySelector('.coverage[open]') && !(selection && !selection.isCollapsed && selection.containsNode(card, true));
}

function scheduleAuto() {
  clearTimeout(autoTimer);
  if (!canAutoAdvance()) return;
  const { headline, snippet, language } = matching[focusIndex];
  const wordCount = `${headline} ${snippet}`.trim().split(/\s+/).length;
  const seconds = Math.min(20, Math.max(6, 3 + wordCount * (language === 'bn' ? 0.4 : 0.3)));
  autoTimer = setTimeout(() => {
    if (canAutoAdvance()) advanceStory(1);
  }, Math.round(seconds * 1000));
}

for (const tab of viewButtons) {
  tab.addEventListener('click', () => {
    showingSaved = false;
    view = tab.dataset.view;
    if (!removed) notice = '';
    writePreference('view', view);
    renderReader();
  });
}

savedButton.addEventListener('click', () => {
  showingSaved = !showingSaved;
  if (!removed) notice = '';
  renderReader();
});

function searchText(value) {
  return value.toLowerCase().normalize('NFC');
}

search.addEventListener('input', () => {
  query = searchText(search.value.trim());
  storyLimit = batchSize;
  renderReader();
});

refreshButton.addEventListener('click', () => refresh());
document.addEventListener('visibilitychange', () => {
  touching = false;
  swipe = null;
  scheduleAuto();
  if (document.hidden) return;
  renderEdition();
  if (lastLive === null || Date.now() - lastLive >= refreshAfter) refresh(false);
});

filtersButton.addEventListener('click', () => {
  sourceSearch.value = '';
  renderFilters();
  filtersDialog.showModal();
  filterSections.scrollTop = 0;
  scheduleAuto();
});
filtersDialog.addEventListener('close', scheduleAuto);
shareDialog.addEventListener('close', () => {
  const focused = document.activeElement;
  applyDeferredGroups();
  // A rebuild can push the refocused Share button out of view.
  const next = document.activeElement;
  if (next !== focused && feedRegion.contains(next)) next.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  scheduleAuto();
});
sourceSearch.addEventListener('input', () => renderFilterSection(sections.find(({ group }) => group === 'source')));

function applyFilters() {
  writePreference('filters', Object.fromEntries(Object.entries(excluded).map(([group, keys]) => [group, [...keys]])));
  updateCategories();
  storyLimit = batchSize;
  renderReader();
  updateFilterControls();
}

filterReset.addEventListener('click', () => {
  if (filterReset.getAttribute('aria-disabled') === 'true') return;
  for (const keys of Object.values(excluded)) keys.clear();
  applyFilters();
  renderFilters();
});

document.addEventListener('focusin', scheduleAuto);
document.addEventListener('focusout', () => queueMicrotask(scheduleAuto));
document.addEventListener('selectionchange', scheduleAuto);
window.addEventListener('wheel', scheduleAuto, { passive: true });
window.addEventListener('scroll', scheduleAuto, { passive: true });
document.addEventListener('keydown', (event) => {
  if (!inFocus() || matching.length < 2 || event.defaultPrevented || event.altKey || event.ctrlKey ||
      event.metaKey || event.shiftKey ||
      event.target.closest('a, input, select, textarea, [contenteditable], #view-switch, #categories, .reader-tools, .article-actions, .coverage')) return;
  const step = storyArrows.get(event.key);
  if (!step) return;
  if ((event.key === 'ArrowUp' || event.key === 'ArrowDown') && !event.target.closest('.focus-navigation')) {
    const { scrollTop, scrollHeight, clientHeight } = document.scrollingElement;
    if (step < 0 ? scrollTop > 2 : scrollTop < scrollHeight - clientHeight - 2) return;
  }
  event.preventDefault();
  advanceStory(step);
});

document.addEventListener('touchstart', (event) => {
  touching = true;
  scheduleAuto();
  const stage = event.target.closest('.focus-stage');
  swipe = null;
  if (!stage || !inFocus() || event.touches.length !== 1 ||
      event.target.closest('a, button, input, select, textarea, [contenteditable], .coverage')) return;
  const { clientX: x, clientY: y } = event.touches[0];
  const scroller = document.scrollingElement;
  swipe = { stage, x, y, top: scroller.scrollTop, bottom: scroller.scrollHeight - scroller.clientHeight };
}, { passive: true });

document.addEventListener('touchend', (event) => {
  touching = event.touches.length > 0;
  const start = swipe;
  swipe = null;
  scheduleAuto();
  if (!start || touching || !inFocus() || !start.stage.isConnected || getSelection()?.toString()) return;
  const dx = event.changedTouches[0].clientX - start.x;
  const dy = event.changedTouches[0].clientY - start.y;
  if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4 && allowedCategories.length > 1) {
    const step = dx < 0 ? 1 : -1;
    const index = allowedCategories.findIndex(({ key }) => key === categoryKey);
    chooseCategory(allowedCategories[loop(index + step, allowedCategories.length)].key, step > 0 ? 'next' : 'previous');
  } else if (Math.abs(dy) > 55 && Math.abs(dy) > Math.abs(dx) * 1.4) {
    // shortcut: vertical swipes turn stories at page edges, revisit if Focus gains a dedicated gesture surface.
    if (Math.abs(document.scrollingElement.scrollTop - start.top) > 2) return;
    if (dy < 0 && start.top >= start.bottom - 2) advanceStory(1);
    if (dy > 0 && start.top <= 2) advanceStory(-1);
  }
}, { passive: true });

document.addEventListener('touchcancel', (event) => {
  touching = event.touches.length > 0;
  swipe = null;
  scheduleAuto();
}, { passive: true });

refresh(false);
renderReader();
