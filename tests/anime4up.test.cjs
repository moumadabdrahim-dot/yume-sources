'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { generate } = require('../tools/generate-official-index.cjs');

const repo = path.resolve(__dirname, '..');
const code = fs.readFileSync(path.join(repo, 'plugins/anime4up/anime4up.js'), 'utf8');
const manifest = require('../plugins/anime4up/manifest.json');
const base = 'https://animee4up.com';
const list = '/' + encodeURIComponent('قائمة-الانمي') + '/';
const movieList = '/anime-type/movie-3/';
const action = '/anime-genre/' + encodeURIComponent('أكشن') + '/';
const key = value => value.replace(/%[a-f0-9]{2}/gi, match => match.toUpperCase());

// Tests use ordinary HTML. The tiny adapter covers the selectors used by the
// plugin and matches the app's each() wrapper contract.
function fixtureCheerio() {
  function load(html) {
    const root = { tag: '', attrs: {}, children: [] };
    const stack = [root];
    for (const part of html.match(/<[^>]+>|[^<]+/g) || []) {
      if (part.startsWith('</')) { stack.pop(); continue; }
      if (!part.startsWith('<')) { stack.at(-1).children.push(part); continue; }
      const [, tag, tail] = /^<([\w-]+)([^>]*)>/.exec(part) || [];
      if (!tag) continue;
      const attrs = Object.fromEntries(Array.from(tail.matchAll(/([\w-]+)="([^"]*)"/g), m => [m[1], m[2]]));
      const node = { tag, attrs, children: [], parent: stack.at(-1) };
      node.parent.children.push(node);
      if (!/^(img|input|meta|link)$/.test(tag)) stack.push(node);
    }
    function descendants(node) {
      return node.children.filter(child => typeof child !== 'string')
        .flatMap(child => [child, ...descendants(child)]);
    }
    function matches(node, selector) {
      if (!node) return false;
      const tag = /^[a-z][\w-]*/i.exec(selector)?.[0];
      const id = /#([\w-]+)/.exec(selector)?.[1];
      const classes = Array.from(selector.matchAll(/\.([\w-]+)/g), m => m[1]);
      const attr = /\[([\w-]+)(?:=([\w-]+))?\]/.exec(selector);
      return (!tag || tag === node.tag) && (!id || node.attrs.id === id) &&
        classes.every(name => (node.attrs.class || '').split(/\s+/).includes(name)) &&
        (!attr || (Object.hasOwn(node.attrs, attr[1]) && (!attr[2] || node.attrs[attr[1]] === attr[2])));
    }
    function selects(node, parts) {
      if (!matches(node, parts.at(-1))) return false;
      let ancestor = node.parent;
      for (let i = parts.length - 2; i >= 0; i--) {
        while (ancestor && !matches(ancestor, parts[i])) ancestor = ancestor.parent;
        if (!ancestor) return false;
        ancestor = ancestor.parent;
      }
      return true;
    }
    function text(node) {
      return node.children.map(child => typeof child === 'string' ? child : text(child)).join('');
    }
    function wrap(nodes) {
      return {
        length: nodes.length, first: () => wrap(nodes.slice(0, 1)),
        find: selector => select(nodes, selector), attr: name => nodes[0]?.attrs[name],
        text: () => nodes.map(text).join(' '), each: cb => nodes.forEach((node, i) => cb(i, wrap([node])))
      };
    }
    function select(nodes, selector) {
      const groups = selector.split(',').map(item => item.trim().split(/\s+/));
      return wrap(Array.from(new Set(nodes.flatMap(descendants)))
        .filter(node => groups.some(parts => selects(node, parts))));
    }
    return selector => select([root], selector);
  }
  return { load };
}

function load(routes, extractor, cheerio = fixtureCheerio()) {
  const calls = [];
  const requests = [];
  const environment = {
    module: { exports: {} },
    require(name) { assert.equal(name, 'cheerio'); return cheerio; },
    async fetch(url, options) {
      const siteRequest = url.startsWith(base + '/');
      const route = key(url.slice(base.length));
      calls.push(route);
      assert.equal(options.redirect, 'manual');
      assert.ok(options.maxResponseBytes <= 4 * 1024 * 1024);
      const method = (options.method || 'GET').toUpperCase();
      const fixture = routes[siteRequest ? route : url];
      assert.notEqual(fixture, undefined, 'unexpected request ' + route);
      if (fixture === null) throw new Error('offline');
      const selected = method === 'POST' && fixture && fixture.post ? fixture.post : fixture;
      const status = selected && typeof selected === 'object' ? (selected.status || 200) : 200;
      const body = selected && typeof selected === 'object' && Object.hasOwn(selected, 'body')
        ? selected.body : (selected && typeof selected === 'object' ? selected.html : selected);
      return { ok: status >= 200 && status < 300, status, url: selected && selected.url || url,
        headers: { get: name => name === 'content-type'
          ? ((selected && selected.mime) || (method === 'POST' ? 'application/json' : 'text/html'))
          : selected && selected.retryAfter },
        text: async () => body || '' };
    }
  };
  if (extractor) environment.__yume_extract_v1 = async raw => {
    const request = JSON.parse(raw);
    requests.push(request);
    return JSON.stringify(extractor(request));
  };
  vm.runInNewContext(code, environment);
  return { api: environment.module.exports, calls, requests };
}

const asJson = value => JSON.parse(JSON.stringify(value));
const card = (slug, type, title = slug, ep = '') =>
  '<div class="anime-card-themex"><div class="anime-card-poster"><img src="/placeholder.jpg" data-image="/poster.jpg">' +
  (ep ? '<div class="ep_num"><a href="/episode/' + slug + '-ep/">' + ep + '</a></div>' : '') +
  '</div><div class="anime-card-type">' + type + '</div><div class="anime-card-title">' +
  '<h3><a href="/anime/' + slug + '/">' + title + '</a></h3></div></div>';
const widget = (title, cards) => '<div class="main-widget"><div class="main-didget-head"><h3>' + title +
  '</h3></div>' + cards + '</div>';
const grid = (cards, next = '') => '<div class="anime-grid">' + cards + '</div>' +
  (next ? '<div class="pagination"><a class="next page-numbers" href="' + next + '">next</a></div>' : '');
const info = (label, value) => '<div class="anime-info"><span>' + label + ':</span> ' + value + '</div>';
const episode = (slug, title) => '<div class="anime-card-themex"><div class="ep_num"><a href="/episode/' +
  slug + '/">' + title + '</a></div></div>';
const details = (title, type, episodes, extra = '') => '<div class="anime-info-container"><h1 class="anime-details-title">' +
  title + '</h1><div class="anime-thumbnail"><img src="/cover.jpg"></div><p class="anime-story">وصف عربي</p>' +
  '<ul class="anime-genres"><li><a>مغامرات</a></li></ul>' + info('نوع الأنمي', type) + info('بداية العرض', 'خريف 1999') +
  info('مدة الحلقة', '24 دقيقة') + info('الاسم العربي', 'اسم بديل') +
  '<div class="anime-external-links"><a href="https://myanimelist.net/anime/21/fixture">MAL</a></div></div>' +
  '<div id="episodesList">' + episodes + '</div>' + extra;
const server = (title, quality, target) => '<li data-watch="' + target + '"><bdi class="watch-server-name">' +
  title + '</bdi><span class="quality">' + quality + '</span></li>';
const watch = (...rows) => '<script>const episodeId = 42;</script><ul id="episode-servers">' + rows.join('') + '</ul>' +
  '<div class="download-list"><li data-watch="https://example.org/download.mp4">Download</li></div>';
const filterHtml = grid(card('tv-work', 'TV') + card('film-work', 'Movie')) +
  '<div class="anime-filter-options"><a href="/anime-genre/action/">أكشن</a><a href="/anime-type/movie-3/">Movie</a>' +
  '<a href="/anime-type/ova1/">OVA</a><a href="/anime-type/ona1/">ONA</a><a href="/anime-type/special1/">Special</a>' +
  '<a href="/anime-category/dub/">مدبلج</a><a href="/anime-season/autumn/">الخريف</a></div>' +
  '<div class="e-alphabetical-filter"><a href="/en-anime-letter/o/">O</a></div>' +
  '<div class="a-alphabetical-filter"><a href="/ar-anime-letter/w/">و</a></div>';

test('disabled Anime4Up manifest is excluded from the active official index', () => {
  const scraper = manifest.scrapers[0];
  assert.equal(manifest.version, '0.2.8');
  assert.equal(scraper.version, manifest.version);
  assert.equal(scraper.apiVersion, 2);
  assert.equal(scraper.enabled, false);
  assert.equal(scraper.autoInstall, true);
  assert.deepEqual(scraper.supportedTypes, ['series', 'movie']);
  const configured = JSON.parse(generate(repo));
  const published = JSON.parse(fs.readFileSync(path.join(repo, 'official-index.json'), 'utf8'));
  assert.deepEqual(configured, published);
  assert.equal(configured.plugins.some(plugin => plugin.id === 'anime4up'), false);
  assert.ok(configured.disabledPluginIds.includes('anime4up'));
});

test('home builds independent rows and removes repeated titles globally', async () => {
  const { api } = load({
    '/': widget('الأنميات المثبتة', card('tv-work', 'TV')) +
      widget('أخر الحلقات المضافة', card('tv-work', 'TV', 'Show', 'الحلقة 10') +
        card('tv-latest', 'TV', 'Latest Show', 'الحلقة ١٢٫٥') +
        card('film-work', 'Movie', 'Film', 'الحلقة 1')) +
      widget('أحدث أنميات موسم خريف 2026', card('ova-work', 'OVA') + card('film-work', 'Movie', 'Film')),
    [action]: grid(card('action-work', 'TV', 'Action Work')),
    [movieList]: grid(card('film-work', 'Movie', 'Film') + card('film-new', 'Movie', 'New Film'))
  });
  const result = asJson(await api.getHome());
  assert.deepEqual(result.sections.map(section => section.id),
    ['pinned-series', 'latest-episodes', 'current-season-series', 'action-series', 'latest-episode-movies']);
  const item = result.sections[1].items[0];
  assert.equal(item.nativeId, 'series:tv-latest');
  assert.equal(item.poster, base + '/poster.jpg');
  assert.deepEqual(item.badges, [{ kind: 'episode', text: 'الحلقة 12.5' }]);
  assert.equal(result.sections[2].items[0].type, 'series');
  assert.equal(result.sections[3].items[0].type, 'series');
  const ids = result.sections.flatMap(section => section.items.map(row => row.nativeId));
  assert.equal(new Set(ids).size, ids.length);
});

test('current-season and archive-backed home rows resolve real browse routes', async () => {
  const { api, calls } = load({
    '/': widget('أحدث أنميات موسم خريف 2026', card('season-work', 'TV')) +
      '<div class="anime-filter-options"><a href="/anime-season/autumn-2026/">خريف 2026</a></div>',
    '/anime-season/autumn-2026/': grid(card('season-work', 'TV')),
    '/anime-type/tv2/': grid(card('latest-work', 'TV')),
    [movieList]: grid(card('latest-film', 'Movie')),
    [list]: filterHtml
  });
  const season = await api.getCatalog({ catalogId: 'current-season-series', type: 'series' });
  assert.equal(season.items[0].nativeId, 'series:season-work');
  const latest = await api.getCatalog({ catalogId: 'latest-series', type: 'series' });
  assert.equal(latest.items[0].nativeId, 'series:latest-work');
  assert.ok(calls.includes('/anime-season/autumn-2026/'));
});

test('filters come from the site and independent filters cannot silently combine', async () => {
  const filter = { route: '/anime-genre/action/' };
  const { api, calls } = load({ [list]: filterHtml, [movieList]: filterHtml, [filter.route]: filterHtml });
  const series = { catalogId: 'browse-series', type: 'series' };
  const movie = { catalogId: 'browse-movies', type: 'movie' };
  const available = asJson(await api.getCatalogFilters(series));
  assert.deepEqual(available.filters.map(row => row.key), ['route']);
  assert.deepEqual(available.filters[0].options.map(row => row.label), ['أكشن', 'OVA', 'ONA', 'Special', 'مدبلج', 'الخريف', 'O', 'و']);
  assert.equal((await api.getCatalogFilters(movie)).filters[0].options.some(row => row.label === 'OVA'), false);
  const selected = await api.getCatalogFilters({ ...series, selectedFilters: filter });
  assert.deepEqual(asJson(selected), available);
  assert.equal((await api.getCatalog({ ...movie, filters: filter })).items[0].nativeId, 'movie:film-work');
  await assert.rejects(api.getCatalog({ ...series, filters: { ...filter, season: '/anime-season/autumn/' } }),
    /FILTER_COMBINATION_UNSUPPORTED/);
  await assert.rejects(api.getCatalog({ ...series, filters: { route: 'https://example.org/' } }), /INVALID_FILTER/);
  assert.ok(calls.includes('/anime-genre/action/'));
});

test('pagination accepts only server cursors for the same catalog or search', async () => {
  const query = 'ون بيس / Fate & Yūki';
  const search = '/?s=' + encodeURIComponent(query);
  const next = '/page/2/' + search.slice(1);
  const { api } = load({
    [search]: grid(card('work', 'ONA') + card('film', 'Movie'), next),
    [next]: grid(card('work-2', 'Special')),
    [list]: grid(card('work', 'ONA'), list + 'page/2/'),
    [list + 'page/2/']: grid(card('work-2', 'Special'), 'https://example.org/page/3/')
  });
  const group = { groupId: 'series', query };
  const first = await api.search(group);
  assert.equal(first.items[0].nativeId, 'series:work');
  assert.equal(first.page.nextCursor, next);
  assert.equal((await api.search({ ...group, cursor: next })).page.hasMore, false);
  assert.equal((await api.search({ ...group, groupId: 'movies' })).items[0].nativeId, 'movie:film');
  await assert.rejects(api.search({ ...group, cursor: '/page/2/?s=other' }), /INVALID_CURSOR/);
  const args = { catalogId: 'browse-series', type: 'series' };
  assert.equal((await api.getCatalog(args)).page.hasMore, true);
  assert.equal((await api.getCatalog({ ...args, cursor: list + 'page/2/' })).page.hasMore, false);
});

test('latest added movies use the movie listing and preserve pagination', async () => {
  const next = movieList + '?page=2';
  const { api, calls } = load({
    [movieList]: grid(card('film-a', 'Movie', 'Film A'), next),
    [next]: grid(card('film-b', 'Movie', 'Film B'))
  });
  const args = { catalogId: 'latest-episode-movies', type: 'movie' };
  const first = await api.getCatalog(args);
  assert.deepEqual(asJson(first.items.map(item => item.nativeId)), ['movie:film-a']);
  assert.equal(first.page.nextCursor, next);
  assert.equal(first.page.hasMore, true);
  const second = await api.getCatalog({ ...args, cursor: next });
  assert.deepEqual(asJson(second.items.map(item => item.nativeId)), ['movie:film-b']);
  assert.equal(second.page.hasMore, false);
  assert.deepEqual(calls, [movieList, next]);
});

test('long sidebar preserves episode IDs, numbered order and fractional/special titles', async () => {
  const episodes = Array.from({ length: 1202 }, (_, i) =>
    '<li><a href="/episode/work-' + (i + 1) + '/">الحلقة ' + (i + 1) + '</a></li>');
  episodes.push('<li><a href="/episode/work-extra/">الموسم 3 الحلقة 12.5</a></li>');
  episodes.push('<li><a href="/episode/work-special/">حلقة خاصة</a></li>', episodes[0]);
  const { api, calls } = load({
    '/anime/work/': details('Work', 'TV', episode('work-1202', 'الحلقة 1202'),
      '<a class="episodes-load-more" href="/anime/work/page/2/">عرض المزيد</a>'),
    '/episode/work-1202/': '<a href="/anime/work/">جميع حلقات Work</a><ul class="all-episodes-list">' +
      episodes.join('') + '</ul>'
  });
  const result = asJson(await api.getDetails({ id: 'series:work' }));
  assert.equal(result.item.externalIds.mal, '21');
  assert.equal(result.item.externalIds.tmdb, undefined);
  assert.equal(result.item.year, 1999);
  assert.equal(result.item.runtime, 24);
  assert.deepEqual(result.item.alternateTitles, ['اسم بديل']);
  assert.equal(result.episodes.length, 1204);
  assert.equal(result.episodes[0].nativeId, 'episode:work-1');
  assert.equal(result.episodes[12].nativeId, 'episode:work-extra');
  assert.equal(result.episodes[12].episode, undefined);
  assert.equal(result.episodes.at(-1).nativeId, 'episode:work-special');
  assert.equal(calls.length, 2);
});

test('movie launch handles a single episode and refuses to choose among multiple parts', async () => {
  const { api } = load({
    '/anime/film/': details('Film', 'Movie', episode('film-full', 'الحلقة 1')),
    '/anime/parts/': details('Parts', 'Movie', episode('part-2', 'الجزء 2') + episode('part-1', 'الجزء 1')),
    '/episode/film-full/': watch(server('Public', '720p', 'https://media.example.org/clip.mp4'))
  });
  assert.equal((await api.getDetails({ id: 'movie:film' })).item.hasParentStreams, true);
  assert.equal((await api.getDetails({ id: 'movie:film' })).episodes.length, 0);
  const multi = await api.getDetails({ id: 'movie:parts' });
  assert.equal(multi.item.hasParentStreams, false);
  assert.deepEqual(asJson(multi.episodes.map(row => row.nativeId)), ['episode:part-1', 'episode:part-2']);
  assert.equal((await api.getStreams({ id: 'movie:film' })).options.length, 1);
  await assert.rejects(api.getStreams({ id: 'movie:parts' }), /MOVIE_PART_SELECTION_REQUIRED/);
});

test('stale movie identity is corrected to a series when Anime4Up reports ONA episodes', async () => {
  const { api } = load({
    '/anime/fool-night/': details('Fool Night', 'ONA', episode('fool-night-2', 'الأونا 2') + episode('fool-night-1', 'الأونا 1'))
  });
  const result = await api.getDetails({ id: 'movie:fool-night' });
  assert.equal(result.item.type, 'series');
  assert.equal(result.item.nativeId, 'series:fool-night');
  assert.equal(result.episodes.length, 2);
  assert.equal(result.item.hasParentStreams, false);
});

test('listed playback options exclude download rows, and resolution calls the bridge once for the selection', async () => {
  const target = 'https://unsupported.example.org/player.html';
  const first = 'https://www.mp4upload.com/embed-clip.html';
  const { api, requests } = load({
    '/episode/work-1/': watch(server('MP4Upload', '720p', first),
      server('Archive', '1080p', 'https://example.org/archive.zip'),
      server('Unsupported HTML', '', target),
      server('Other', '1080p', 'https://ok.ru/videoembed/2'))
  }, () => ({ streams: [{ url: 'https://media.example.org/master.m3u8', type: 'HLS', quality: 'Auto',
    headers: { Cookie: 'do-not-copy', Referer: 'https://www.mp4upload.com/' },
    subtitles: [{ url: 'https://media.example.org/ar.vtt', language: 'ar' }] }] }));
  const id = 'episode:work-1';
  const options = (await api.getStreams({ id })).options;
  assert.equal(options.length, 2);
  assert.equal(requests.length, 0);
  assert.equal(options[0].token.includes(first), false);
  const result = asJson(await api.resolveStreamOption({ id, token: options[0].token }));
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, first);
  assert.equal(requests[0].referrer, base + '/episode/work-1/');
  assert.equal(result.streams[0].type, 'hls');
  assert.equal(result.streams[0].quality, 'Auto');
  assert.equal(result.streams[0].headers.Cookie, undefined);
  assert.equal(result.streams[0].subtitles[0].language, 'ar');
  await assert.rejects(api.resolveStreamOption({ id: 'episode:work-2', token: options[0].token }), /INVALID_OPTION/);
});

test('opaque watch ids use the public a4sl_media exchange, while unavailable pages stay explicit', async () => {
  const { api, requests, calls } = load({
    '/episode/gated/': watch(server('MP4Upload', 'HD', 'opaque-choice')),
    '/episode/gated/?a4sl_media=1': { post: { body: JSON.stringify({ play: 'https://www.mp4upload.com/embed-gated.html' }) } },
    '/episode/missing/': '<div>generic HTML</div>',
    '/episode/rate/': { status: 429, retryAfter: '25' },
    '/episode/offline/': null,
    '/episode/forbidden/': { status: 403 },
    '/episode/redirect/': { status: 302 }
  }, () => ({ streams: [{ url: 'https://media.example.org/gated.mp4', type: 'MP4' }] }));
  const options = (await api.getStreams({ id: 'episode:gated' })).options;
  assert.equal(options.length, 1);
  const result = await api.resolveStreamOption({ id: 'episode:gated', token: options[0].token });
  assert.equal(result.streams[0].type, 'mp4');
  assert.equal(requests.length, 1);
  assert.ok(calls.includes('/episode/gated/?a4sl_media=1'));
  for (const [episodeId, error] of [
    ['missing', /WATCH_SERVER_LIST_UNRECOGNIZED/],
    ['rate', /HTTP_429_RETRY_AFTER_SECONDS_25/], ['offline', /WATCH_NETWORK/],
    ['forbidden', /WATCH_HTTP_403/], ['redirect', /WATCH_HTTP_302/]
  ]) await assert.rejects(api.getStreams({ id: 'episode:' + episodeId }), error);
  assert.equal(calls.length, 8);
  assert.equal(requests.length, 1);
});

test('uqload.vc is passed to the central extractor when the source returns it', async () => {
  const target = 'https://uqload.vc/embed-authorized';
  const { api, requests } = load({
    '/episode/uqload/': watch(server('Uqload', '720p', 'opaque-uqload')),
    '/episode/uqload/?a4sl_media=1': {
      post: { body: JSON.stringify({ play: target }) }
    }
  }, request => ({ streams: [{ url: request.url, type: 'mp4' }] }));
  const listed = await api.getStreams({ id: 'episode:uqload' });
  const result = await api.resolveStreamOption({ id: 'episode:uqload', token: listed.options[0].token });
  assert.equal(result.streams[0].url, target);
  assert.equal(requests[0].url, target);
});

test('the fifteen watch rows are exposed while the download list stays hidden', async () => {
  const rows = Array.from({ length: 15 }, (_, index) =>
    server('Watch ' + (index + 1), (index % 2 ? '720p' : '1080p'), 'opaque-' + (index + 1)));
  const { api } = load({ '/episode/fifteen/': watch(...rows) });
  const result = await api.getStreams({ id: 'episode:fifteen' });
  assert.equal(result.options.length, 15);
  assert.equal(result.options.some(option => /download/i.test(option.title)), false);
});

test('existing Playmogo and internal Anime4Up targets reach the central bridge', async () => {
  const playmogo = 'https://playmogo.com/e/fixture';
  const vnx = 'https://4b.zby630s.shop/e/fixture';
  const { api, requests } = load({
    '/episode/known-hosts/': watch(server('Playmogo', '720p', playmogo), server('Anime4Up', 'HD', vnx))
  }, request => ({ streams: [{ url: request.url, type: 'MP4' }] }));
  const options = (await api.getStreams({ id: 'episode:known-hosts' })).options;
  assert.equal(options.length, 2);
  await api.resolveStreamOption({ id: 'episode:known-hosts', token: options[0].token });
  await api.resolveStreamOption({ id: 'episode:known-hosts', token: options[1].token });
  assert.deepEqual(requests.map(request => request.url), [playmogo, vnx]);
});

test('Uqload fallback resolves the current .is host when the central extractor is empty', async () => {
  const target = 'https://uqload.is/e/xxhtvm7dq6ct';
  const embed = 'https://uqload.is/embed-xxhtvm7dq6ct.html';
  const { api } = load({
    '/episode/uqload/': watch(server('Uqload', 'FHD', target)),
    [embed]: { body: '<script>sources: ["https://cdn.example.org/one-piece.mp4"]</script>' }
  }, () => ({ streams: [] }));
  const options = (await api.getStreams({ id: 'episode:uqload' })).options;
  const result = asJson(await api.resolveStreamOption({ id: 'episode:uqload', token: options[0].token }));
  assert.equal(result.streams[0].url, 'https://cdn.example.org/one-piece.mp4');
  assert.equal(result.streams[0].type, 'mp4');
});

test('Uqload fallback resolves the current packed HLS master playlist', async () => {
  const target = 'https://uqload.is/e/xxhtvm7dq6ct';
  const embed = 'https://uqload.vc/embed-xxhtvm7dq6ct.html';
  const master = 'https://strm2.uqload.vc/hls2/04/02275/xxhtvm7dq6ct_n/master.m3u8?token=fixture';
  const variant = 'https://strm2.uqload.vc/hls2/04/02275/xxhtvm7dq6ct_n/index-v1-a1.m3u8?token=fixture';
  const { api } = load({
    '/episode/uqload-hls/': watch(server('Uqload', 'FHD', target)),
    '/episode/uqload-hls/?a4sl_media=1': { post: { body: JSON.stringify({ play: target }) } },
    [embed]: { body: '<script>eval(function(p,a,c,k,e,d){return p}(\'jwplayer().setup({sources:[{file:"' + master + '"}]})\',10,0,\'\'.split(\'|\')))</script>' },
    [master]: { body: '#EXTM3U\n#EXT-X-STREAM-INF:RESOLUTION=640x360\n' + variant, mime: 'application/vnd.apple.mpegurl' }
  }, () => ({ streams: [] }));
  const options = (await api.getStreams({ id: 'episode:uqload-hls' })).options;
  const result = asJson(await api.resolveStreamOption({ id: 'episode:uqload-hls', token: options[0].token }));
  assert.equal(result.streams[0].type, 'hls');
  assert.equal(result.streams[0].url, variant);
});

test('premium Anime4Up rows are hidden while public server names remain intact', async () => {
  const { api } = load({ '/episode/public-only/':
    watch(server('anime4up2', 'Multi', 'opaque-1'), server('megamax', 'FHD', 'opaque-2'),
      server('uqload', 'FHD', 'opaque-3'))
      .replace('</ul>', '<li class="watch-server-premium" data-watch="opaque-premium"><bdi class="watch-server-name">Anime4up1 Premium</bdi></li></ul>')
  });
  const result = await api.getStreams({ id: 'episode:public-only' });
  assert.deepEqual(asJson(result.options.map(item => item.title)), ['anime4up2', 'megamax', 'uqload']);
  assert.deepEqual(asJson(result.options.map(item => item.label)), ['anime4up2', 'megamax', 'uqload']);
});

test('duplicate server entries differing only by a query grant are not resolved by guessing', async () => {
  const { api, requests } = load({ '/episode/work/': watch(
    server('Same', 'HD', 'https://ok.ru/videoembed/1?grant=a'), server('Same', 'HD', 'https://ok.ru/videoembed/1?grant=b')
  ) }, () => assert.fail('no arbitrary choice'));
  await assert.rejects(api.getStreams({ id: 'episode:work' }), /AMBIGUOUS_WATCH_OPTIONS/);
  assert.equal(requests.length, 0);
});

test('a refreshed list must still contain the selected address, even when labels match', async () => {
  const id = 'episode:work';
  const route = '/episode/work/';
  const routes = { [route]: watch(server('Same', 'HD', 'https://ok.ru/videoembed/1?grant=a'),
    server('Same', 'HD', 'https://ok.ru/videoembed/2?grant=b')) };
  const { api, requests } = load(routes, () => ({ streams: [{ url: 'https://example.org/fixture.mp4', type: 'MP4' }] }));
  const choices = (await api.getStreams({ id })).options;
  assert.equal(choices.length, 2);
  routes[route] = watch(server('Same', 'HD', 'https://ok.ru/videoembed/2?grant=c'));
  await assert.rejects(api.resolveStreamOption({ id, token: choices[0].token }), /STALE_OPTION/);
  await api.resolveStreamOption({ id, token: choices[1].token });
  assert.equal(requests[0].url, 'https://ok.ru/videoembed/2?grant=c');
});

test('a refreshed opaque watch id is stale and never replaced by a similarly labelled server', async () => {
  const route = '/episode/opaque-refresh/';
  const routes = { [route]: watch(server('Same', 'HD', 'opaque-a')) };
  const { api, requests } = load(routes, () => assert.fail('stale opaque option must not reach the bridge'));
  const choices = (await api.getStreams({ id: 'episode:opaque-refresh' })).options;
  routes[route] = watch(server('Same', 'HD', 'opaque-b'));
  await assert.rejects(api.resolveStreamOption({ id: 'episode:opaque-refresh', token: choices[0].token }), /STALE_OPTION/);
  assert.equal(requests.length, 0);
});

test('public page captures replay the live layout', { skip: !process.env.ANIME4UP_CAPTURE_DIR }, async () => {
  const directory = process.env.ANIME4UP_CAPTURE_DIR;
  const cheerio = require(path.join(directory, 'node_modules/cheerio'));
  const escaped = n => fs.readFileSync(path.join(directory, n + '.html'), 'utf8');
  // The test adapter exposes wrapper objects just like Yume's Cheerio binding.
  const adapter = { load(html) {
    const $ = cheerio.load(html);
    const wrap = selection => ({
      length: selection.length, first: () => wrap(selection.first()), find: selector => wrap(selection.find(selector)),
      attr: name => selection.attr(name), text: () => selection.text(),
      each: fn => selection.each((i, node) => fn(i, wrap($(node))))
    });
    return selector => wrap($(selector));
  } };
  const longEpisode = '/episode/' + encodeURIComponent('انمي-ون-بيس-one-piece-الحلقة-1180-مترجمة') + '/';
  const dubRoute = '/anime-category/' + encodeURIComponent('الانمي-المدبلج') + '/';
  const dubSlug = 'captain-tsubasa-season-2-junior-youth-hen-مدبلج';
  const dubDetails = '/anime/' + encodeURIComponent(dubSlug) + '/';
  const { api } = load({
    '/': escaped(0), [list]: escaped(1), [movieList]: escaped(2), '/?s=one%20piece': escaped(3),
    '/anime/one-piece-gfjgfh/': escaped(4), '/anime/grotesqqque/': escaped(5), [longEpisode]: escaped(7),
    '/episode/': escaped(8), ['/?s=' + encodeURIComponent('Fate/stay night & أنمي')]: escaped(9),
    '/episode/page/2/': escaped(10), [dubRoute]: escaped(11), [dubDetails]: escaped(12)
  }, null, adapter);
  const home = await api.getHome();
  assert.ok(home.sections.find(section => section.id === 'latest-episodes').items.length > 10);
  const movie = await api.getCatalog({ catalogId: 'browse-movies', type: 'movie' });
  assert.ok(movie.items.length > 10);
  assert.ok(movie.page.hasMore);
  const filters = await api.getCatalogFilters({ catalogId: 'browse-series', contentType: 'series' });
  assert.equal(filters.filters.length, 1);
  assert.ok(filters.filters[0].options.length > 100);
  const dubbed = await api.getCatalog({ catalogId: 'browse-series', type: 'series', filters: { route: dubRoute } });
  const dub = dubbed.items.find(item => item.nativeId === 'series:' + dubSlug);
  assert.ok(dub);
  assert.equal((await api.getDetails({ id: dub.nativeId })).item.nativeId, dub.nativeId);
  const archive = await api.getCatalog({ catalogId: 'latest-episodes', type: 'series' });
  assert.ok(archive.page.hasMore);
  const later = await api.getCatalog({ catalogId: 'latest-episodes', type: 'series', cursor: archive.page.nextCursor });
  assert.ok(later.items.length);
  const search = await api.search({ query: 'one piece', groupId: 'series' });
  const work = search.items.find(item => item.nativeId === 'series:one-piece-gfjgfh');
  assert.ok(work);
  const full = await api.getDetails({ id: work.nativeId });
  assert.equal(full.episodes.length, 1202);
  assert.equal(full.item.externalIds.mal, '21');
  assert.equal(full.episodes[0].episode, 1);
  const multipart = await api.getDetails({ id: 'movie:grotesqqque' });
  assert.equal(multipart.episodes.length, 3);
  const liveOptions = await api.getStreams({ id: 'episode:' + decodeURIComponent(longEpisode.split('/')[2]) });
  assert.ok(liveOptions.options.length > 0);
  assert.equal((await api.search({ query: 'Fate/stay night & أنمي', groupId: 'series' })).items.length, 0);
});

test('QuickJS executes all seven actions and can emit payloads for the app parser', {
  skip: !process.env.ANIME4UP_QUICKJS
}, async () => {
  const { getQuickJS } = require(process.env.ANIME4UP_QUICKJS);
  const context = (await getQuickJS()).newContext();
  const routes = {
    '/': widget('الأنميات المثبتة', card('work', 'TV')), [list]: filterHtml,
    '/?s=work': grid(card('work', 'TV')), '/anime/work/': details('Work', 'TV', episode('work-1', 'الحلقة 1')),
    '/episode/work-1/': watch(server('OK', 'HD', 'https://ok.ru/videoembed/1'))
  };
  try {
    const globals = context.unwrapResult(context.evalCode(
      'var module={exports:{}}; var require=() => (' + fixtureCheerio.toString() + ')(); ' +
      'var fixtures=' + JSON.stringify(routes) + '; var fetch=async (url) => ({ok:true,url,headers:{get:()=>null},text:async()=>fixtures[url.slice(' +
      base.length + ')]}); var __yume_extract_v1=async()=>JSON.stringify({streams:[{url:"https://example.org/fixture.mp4",type:"MP4"}]});'
    ));
    globals.dispose();
    context.unwrapResult(context.evalCode(code)).dispose();
    const execute = async (action, args = {}) => {
      const handle = context.unwrapResult(context.evalCode('module.exports[' + JSON.stringify(action) + '](' + JSON.stringify(args) + ')'));
      try {
        const promise = context.resolvePromise(handle);
        const jobs = context.runtime.executePendingJobs();
        if (jobs.error) context.unwrapResult(jobs);
        const output = context.unwrapResult(await promise);
        try { return context.dump(output); } finally { output.dispose(); }
      } finally { handle.dispose(); }
    };
    const calls = [
      ['HOME', 'getHome', {}], ['CATALOG', 'getCatalog', { catalogId: 'browse-series', type: 'series' }],
      ['CATALOG_FILTERS', 'getCatalogFilters', { catalogId: 'browse-series', contentType: 'series' }],
      ['SEARCH', 'search', { query: 'work', groupId: 'series' }], ['DETAILS', 'getDetails', { id: 'series:work' }],
      ['STREAMS', 'getStreams', { id: 'episode:work-1' }]
    ];
    const responses = [];
    for (const [action, method, args] of calls) responses.push({ action, args, result: await execute(method, args) });
    const option = responses.at(-1).result.options[0];
    const args = { id: 'episode:work-1', token: option.token };
    responses.push({ action: 'RESOLVE_STREAM_OPTION', args, result: await execute('resolveStreamOption', args) });
    assert.equal(responses.at(-1).result.streams[0].type, 'mp4');
    if (process.env.ANIME4UP_CONTRACT_OUTPUT) {
      fs.writeFileSync(process.env.ANIME4UP_CONTRACT_OUTPUT, JSON.stringify(responses));
    }
  } finally { context.dispose(); }
});
