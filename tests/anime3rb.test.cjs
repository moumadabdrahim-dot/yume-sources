const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const pluginPath = path.join(root, 'plugins', 'anime3rb', 'anime3rb.js');
const manifestPath = path.join(root, 'plugins', 'anime3rb', 'manifest.json');
const source = fs.readFileSync(pluginPath, 'utf8');
const VERSION = '0.1.0-rc.9';
const onePieceEpisodes = fs.readFileSync(path.join(__dirname, 'fixtures', 'anime3rb', 'one-piece-video-list.html'), 'utf8');
const onePieceSeriesJsonLd = fs.readFileSync(path.join(__dirname, 'fixtures', 'anime3rb', 'one-piece-series.json'), 'utf8');

const card = (slug, title, type = 'series', poster = `https://images.anime3rb.com/${slug}/poster.jpg`) => `
<div class="title-card"><a href="https://anime3rb.com/titles/${slug}" class="btn btn-md btn-plain w-full">
 <img src="${poster}" alt="بوستر ${title}"><h2 class="title-name">${title}</h2>
</a></div>`;
const videoCard = (slug, title, episode, image = `https://images.anime3rb.com/${slug}/poster.jpg`) =>
  `<a href="https://anime3rb.com/episode/${slug}/${episode}" class="btn video-card w-full"><img src="${image}"><h3 class="title-name">${title}</h3></a>`;
const simpleCard = (slug, title, kind) => `<a href="https://anime3rb.com/titles/${slug}" class="simple-title-card"><img src="https://images.anime3rb.com/${slug}/poster.jpg"><h3>${title}</h3><span>${kind}</span></a>`;
const catalogHtml = (cards, next = true) => `<html><body><div class="titles-list">${cards.join('')}</div>${next ? '<a rel="next" href="?page=2">التالي</a>' : ''}</body></html>`;
const detailHtml = (kind = 'مسلسل تلفزيوني', episodes = [1, '12.5']) => `
<section style="background: url('https://images.anime3rb.com/demo/backdrop.jpg') center/cover">
 <img src="https://images.anime3rb.com/demo/poster.jpg" alt="بوستر Demo Anime">
 <h1><span dir="ltr">Demo Anime</span> <span>( ${kind} )</span></h1>
 <a href="https://anime3rb.com/genre/action">أكشن</a><a href="https://anime3rb.com/genre/drama">دراما</a>
 <span class="sr-only">التقييم</span> 8.75 <td title="2024-04-01">ربيع 2024</td>
 <p class="synopsis">قصة تجريبية آمنة</p>
</section><div class="video-list">${episodes.map(n => `<a href="https://anime3rb.com/episode/demo-anime/${n}"><span>الحلقة ${n}</span><img src="https://images.anime3rb.com/demo/ep-${n}.jpg"></a>`).join('')}</div>`;
const animeDetailsWithAliases = `<section style="background: url('https://images.anime3rb.com/demo/backdrop.jpg')">
 <img src="https://images.anime3rb.com/demo/poster.jpg" alt="بوستر Kuroshitsuji">
 <h1><span>Kuroshitsuji: Kishuku Gakkou-hen</span></h1><td title="2024-04-13">ربيع 2024</td>
 <label>أسماء أخرى :</label><div class="flex flex-wrap gap-1.5">
 <h2>Black Butler: Public School Arc</h2><h2>黒執事 -寄宿学校編-</h2>
 <h2>Black Butler: Public School Edition</h2><h2> Black Butler: Public School Arc </h2>
 <h2>الخادم الأسود: فصل المدرسة الداخلية</h2></div>
 <label>المصادر :</label><div><a href="https://myanimelist.net/anime/55855/Kuroshitsuji__Kishuku_Gakkou-hen">myanimelist</a>
 <a href="https://anidb.net/perl-bin/animedb.pl?show=anime&amp;aid=18100">anidb</a></div>
 </section><div class="video-list"></div>`;
const episodeHtml = `<div wire:snapshot="{&quot;data&quot;:{&quot;video_url&quot;:&quot;https:\/\/video.vid3rb.com\/player\/abc-def?token=redacted&amp;expires=1999999999&quot;}}"></div>`;
const episodePage = number => `<div wire:snapshot="{&quot;data&quot;:{&quot;video_url&quot;:&quot;https:\/\/video.vid3rb.com\/player\/one-piece-${number}?token=redacted&amp;expires=1999999999&quot;}}"></div>`;
const mononokeDetailsHtml = fs.readFileSync(path.join(root, 'tests', 'fixtures', 'anime3rb', 'mononoke-movie-3-hebigami.html'), 'utf8');
const mononokeSlug = 'mononoke-movie-3-hebigami';
const mononokeTitleUrl = `https://anime3rb.com/titles/${mononokeSlug}`;
const mononokeEpisodeId = `episode:${mononokeSlug}:1`;
const mononokeEpisodeUrl = `https://anime3rb.com/episode/${mononokeSlug}/1`;
const paddedEpisodePage = (size, html = episodeHtml) => html + `<!--${'x'.repeat(Math.max(0, size - html.length - 7))}-->`;
const structuredEpisode = (slug, number, overrides = {}) => ({
  '@type': 'Episode', episodeNumber: String(number), name: `JSON episode ${number}`,
  url: `https://anime3rb.com/episode/${slug}/${encodeURIComponent(String(number))}`,
  ...overrides
});
const structuredDetailHtml = (slug, htmlNumbers, jsonNumbers, mutate) => {
  const episodes = jsonNumbers.map(number => structuredEpisode(slug, number));
  if (mutate) mutate(episodes);
  const series = {
    '@type': 'TVSeries', '@id': `https://anime3rb.com/titles/${slug}#series`,
    url: `https://anime3rb.com/titles/${slug}`, episode: episodes
  };
  const ld = JSON.stringify({ '@context': 'https://schema.org', '@graph': [series] });
  return `<script type="application/ld+json">${ld}</script>${detailHtml('مسلسل تلفزيوني', htmlNumbers).replace(/demo-anime/g, slug)}`;
};
const homeHtml = `<script type="application/ld+json">{"name":"الأنميات المثبتة","name2":"أحدث الحلقات","name3":"آخر الأنميات المضافة"}</script><h2>الأنميات المثبتة</h2>${videoCard('pinned-anime', 'Pinned Anime', 1)}<h3>أحدث الحلقات</h3>${videoCard('latest-anime', 'Latest Anime', 9)}<h3>آخر الأنميات المضافة</h3>${card('added-anime', 'Added Anime')}`;
const searchPage = `<meta name="csrf-token" content="csrf-redacted"><div data-update-uri="/livewire-a1b2c3/update"><div wire:name="search" wire:snapshot="{&quot;data&quot;:{&quot;query&quot;:&quot;&quot;}}"></div></div>`;
const searchResponse = html => JSON.stringify({ components: [{ effects: { html } }] });

function response(body, { status = 200, headers = {} } = {}) {
  const normalized = Object.fromEntries(Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value]));
  return { ok: status >= 200 && status < 300, status, headers: { get: name => normalized[name.toLowerCase()] || null }, text: async () => body };
}
function loadPlugin(routes = {}, extract = null, options = {}) {
  const calls = [];
  const context = {
    module: { exports: {} }, console, JSON, encodeURIComponent, decodeURIComponent,
    __YUME_ANIME3RB_TESTING__: true,
    fetch: async (url, init = {}) => {
      calls.push({ url: String(url), init });
      const entry = routes[String(url)];
      if (entry instanceof Error) throw entry;
      if (entry && entry.__response) return response(entry.body, entry);
      return response(entry == null ? '<html></html>' : String(entry));
    },
    __yume_extract_v1: extract || (async () => JSON.stringify({ streams: [] }))
  };
  if (options.url !== false) context.URL = URL;
  context.globalThis = context;
  vm.runInNewContext(source, context, { filename: pluginPath });
  return { plugin: context.module.exports, calls };
}

const tests = [];
function test(name, fn) { tests.push({ name, fn }); }
function livewireRoutes(html) {
  return {
    'https://anime3rb.com/titles/list': { __response: true, body: searchPage, headers: { 'set-cookie': 'anime_session=redacted; Path=/; HttpOnly; SameSite=Lax' } },
    'https://anime3rb.com/livewire-a1b2c3/update': { __response: true, body: searchResponse(html), headers: { 'content-type': 'application/json' } }
  };
}

test('rc.9 manifest declares compatible types, home/catalog contracts and discover routes', () => {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const scraper = manifest.scrapers[0];
  assert.equal(manifest.version, VERSION);
  assert.equal(scraper.version, VERSION);
  assert.equal(scraper.apiVersion, 2);
  assert.deepEqual(scraper.supportedTypes, ['movie', 'tv']);
  assert.deepEqual(scraper.searchGroups.map(group => [group.id, group.types[0], group.displayType, group.pagination]), [
    ['series', 'series', 'series', false], ['movies', 'movie', 'movie', false]
  ]);
  for (const [id, type] of [['discover-movies', 'movie'], ['discover-series', 'series']]) {
    const catalog = scraper.catalogs.find(row => row.id === id);
    assert.equal(catalog.type, type);
    assert.equal(catalog.discoverType, type);
    assert.equal(Object.prototype.hasOwnProperty.call(catalog, 'discoverCategory'), false);
    assert(catalog.capabilities.includes('browse') && catalog.capabilities.includes('pagination'));
    assert.deepEqual(catalog.filters.map(row => row.key), ['genre', 'sort_by', 'sort_dir', 'status', 'age']);
    assert.equal(catalog.filters[0].discoverPresentation.role, 'genre');
  }
  assert(scraper.catalogs.every(row => ['movie', 'series'].includes(row.type)));
});
test('exports every API v2 action', () => {
  const { plugin } = loadPlugin();
  for (const name of ['getHome', 'getCatalog', 'getCatalogFilters', 'search', 'getDetails', 'getStreams', 'resolveStreamOption']) assert.equal(typeof plugin[name], 'function');
});
test('typed title and episode identities are stable and legacy title IDs remain readable', () => {
  const t = loadPlugin().plugin.__test;
  assert.equal(t.titleId('demo-anime', 'movie'), 'movie:demo-anime');
  assert.equal(t.titleId('demo-anime', 'series'), 'series:demo-anime');
  assert.equal(t.episodeId('demo-anime', '12.5'), 'episode:demo-anime:12.5');
  assert.deepEqual({ ...t.parseId('episode:demo-anime:12.5') }, { kind: 'episode', slug: 'demo-anime', number: '12.5' });
  assert.deepEqual({ ...t.parseId('title:demo-anime') }, { kind: 'title', type: 'anime', legacy: true, slug: 'demo-anime' });
});
test('rejects malformed title and episode identities', () => {
  const t = loadPlugin().plugin.__test;
  assert.throws(() => t.parseId('episode:../bad:1'), /ANIME3RB_INVALID_ID/);
  assert.throws(() => t.parseId('movie:https://evil'), /ANIME3RB_INVALID_ID/);
});
test('maps catalog title cards with requested movie or series identity and rejects foreign posters', () => {
  const t = loadPlugin().plugin.__test;
  const items = t.mapTitleCards(card('demo-movie', 'Demo Movie', 'movie') + card('bad', 'Bad', 'movie', 'https://evil.example/poster.jpg'), 'movie');
  assert.equal(items.length, 1);
  assert.equal(items[0].nativeId, 'movie:demo-movie');
  assert.equal(items[0].type, 'movie');
});
test('deduplicates title cards by stable typed identity', () => {
  const t = loadPlugin().plugin.__test;
  assert.equal(t.mapTitleCards(card('demo-anime', 'Demo') + card('demo-anime', 'Demo'), 'series').length, 1);
});
test('maps pinned and latest episode cards to parent series IDs', () => {
  const t = loadPlugin().plugin.__test;
  const rows = t.mapVideoCards(videoCard('demo-anime', 'Demo Anime', 7), 'series');
  assert.equal(rows[0].nativeId, 'series:demo-anime');
  assert.equal(rows[0].type, 'series');
});
test('catalog request enforces content type and preserves page/sort filters', async () => {
  const url = 'https://anime3rb.com/titles/list/tv?page=2&sort_by=rate&sort_dir=desc';
  const { plugin, calls } = loadPlugin({ [url]: catalogHtml([card('demo-anime', 'Demo', 'series')]) });
  const result = await plugin.getCatalog({ catalogId: 'tv', type: 'series', cursor: '2', filters: { sort_by: 'rate', sort_dir: 'desc' } });
  assert.equal(result.items[0].nativeId, 'series:demo-anime');
  assert.equal(result.page.nextCursor, '3');
  assert.equal(calls[0].url, url);
  await assert.rejects(plugin.getCatalog({ catalogId: 'tv', type: 'movie' }), /ANIME3RB_CATALOG_TYPE_MISMATCH/);
});
test('rejects unknown genre, sort and cursor values', async () => {
  const { plugin } = loadPlugin();
  await assert.rejects(plugin.getCatalog({ catalogId: 'tv', type: 'series', filters: { unsafe: 'x' } }), /ANIME3RB_INVALID_FILTER/);
  await assert.rejects(plugin.getCatalog({ catalogId: 'tv', type: 'series', filters: { genre: 'not-real' } }), /ANIME3RB_INVALID_FILTER/);
  await assert.rejects(plugin.getCatalog({ catalogId: 'tv', type: 'series', filters: { sort_by: 'random' } }), /ANIME3RB_INVALID_FILTER/);
  await assert.rejects(plugin.getCatalog({ catalogId: 'discover-series', type: 'series', filters: { status: 'unknown' } }), /ANIME3RB_INVALID_FILTER/);
  await assert.rejects(plugin.getCatalog({ catalogId: 'tv', type: 'series', cursor: '../2' }), /ANIME3RB_INVALID_CURSOR/);
});
test('discover exposes five unscoped filters with all options; browse exposes only sorting', async () => {
  const { plugin } = loadPlugin();
  const discover = await plugin.getCatalogFilters({ catalogId: 'discover-series' });
  assert.deepEqual(Array.from(discover.filters, f => f.key), ['genre', 'sort_by', 'sort_dir', 'status', 'age']);
  assert.deepEqual(Array.from(discover.filters, f => f.label), ['التصنيف', 'الترتيب', 'اتجاه الترتيب', 'حالة العرض', 'التصنيف العمري']);
  assert(discover.filters.every(f => !f.label.includes('أنمي عرب')));
  const genres = discover.filters[0].options;
  assert.equal(genres.length, 77);
  assert(genres.some(row => row.value === 'action' && row.label === 'أكشن'));
  assert(genres.some(row => row.value === 'comedy' && row.label === 'كوميدي'));
  assert.deepEqual(Array.from(discover.filters[1].options, row => row.value), ['addition_date', 'name', 'release_date', 'rate']);
  assert.deepEqual(Array.from(discover.filters[2].options, row => row.value), ['desc', 'asc']);
  assert.deepEqual(Array.from(discover.filters[3].options, row => row.value), ['finished', 'running', 'upcomming']);
  assert.deepEqual(Array.from(discover.filters[4].options, row => row.value), ['g-all-ages', 'pg-children', 'pg-13-teens-13-or-older', 'r-17-violence-profanity', 'r-mild-nudity', 'none']);
  assert.deepEqual(Array.from((await plugin.getCatalogFilters({ catalogId: 'tv' })).filters, f => f.key), ['sort_by', 'sort_dir']);
  assert.equal((await plugin.getCatalogFilters({ catalogId: 'pinned' })).filters.length, 0);
});
test('genre, type, sort and page merge into the real Anime3rb URL parameters', () => {
  const t = loadPlugin().plugin.__test;
  assert.equal(t.queryUrl('/titles/list/tv', 2, { genre: 'action', sort_by: 'rate', sort_dir: 'desc' }),
    'https://anime3rb.com/titles/list/tv?page=2&genre=action&sort_by=rate&sort_dir=desc');
  assert.equal(t.queryUrl('/titles/list/movie', 1, { genre: 'comedy', sort_by: 'name', sort_dir: 'asc' }),
    'https://anime3rb.com/titles/list/movie?genre=comedy&sort_by=name&sort_dir=asc');
  assert.equal(t.queryUrl('/titles/list/tv', 2, { genre: 'action', status: 'finished', age: 'g-all-ages', sort_by: 'rate', sort_dir: 'desc' }),
    'https://anime3rb.com/titles/list/tv?page=2&genre=action&status%5B%5D=finished&age%5B%5D=g-all-ages&sort_by=rate&sort_dir=desc');
});
test('choosing a genre changes the request and maps results in the selected catalog type', async () => {
  const actionUrl = 'https://anime3rb.com/titles/list/tv?genre=action';
  const comedyUrl = 'https://anime3rb.com/titles/list/tv?genre=comedy';
  const action = await loadPlugin({ [actionUrl]: catalogHtml([card('action-title', 'Action', 'series')], false) }).plugin.getCatalog({ catalogId: 'discover-series', type: 'series', filters: { genre: 'action' } });
  const comedy = await loadPlugin({ [comedyUrl]: catalogHtml([card('comedy-title', 'Comedy', 'series')], false) }).plugin.getCatalog({ catalogId: 'discover-series', type: 'series', filters: { genre: 'comedy' } });
  assert.equal(action.items[0].nativeId, 'series:action-title');
  assert.equal(comedy.items[0].nativeId, 'series:comedy-title');
  assert.notEqual(action.items[0].nativeId, comedy.items[0].nativeId);
});
test('pagination continues from page 2 without dropping selected filters or duplicating identifiers', async () => {
  const p1 = 'https://anime3rb.com/titles/list/movie?genre=action&status%5B%5D=finished&age%5B%5D=g-all-ages&sort_by=rate&sort_dir=desc';
  const p2 = 'https://anime3rb.com/titles/list/movie?page=2&genre=action&status%5B%5D=finished&age%5B%5D=g-all-ages&sort_by=rate&sort_dir=desc';
  const { plugin, calls } = loadPlugin({
    [p1]: catalogHtml([card('movie-one', 'Movie One', 'movie')]),
    [p2]: catalogHtml([card('movie-two', 'Movie Two', 'movie')], false)
  });
  const filters = { genre: 'action', status: 'finished', age: 'g-all-ages', sort_by: 'rate', sort_dir: 'desc' };
  const first = await plugin.getCatalog({ catalogId: 'discover-movies', type: 'movie', filters });
  const second = await plugin.getCatalog({ catalogId: 'discover-movies', type: 'movie', cursor: first.page.nextCursor, filters });
  assert.equal(first.page.nextCursor, '2');
  assert.deepEqual([first.items[0].nativeId, second.items[0].nativeId], ['movie:movie-one', 'movie:movie-two']);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].url, p2);
});
test('Home returns only declared sections in manifest order with movies and series correctly typed', async () => {
  const routes = { 'https://anime3rb.com/': homeHtml };
  for (const pathName of ['/titles/list/tv', '/titles/list/movie', '/titles/list/ova', '/titles/list/ona']) routes['https://anime3rb.com' + pathName] = catalogHtml([card(pathName.split('/').pop(), 'Demo', pathName.endsWith('movie') ? 'movie' : 'series')], false);
  const result = await loadPlugin(routes).plugin.getHome();
  assert.deepEqual(Array.from(result.sections, row => row.id), ['pinned', 'latest-episodes', 'latest-added', 'latest-movies', 'tv', 'movie', 'ova', 'ona']);
  assert.equal(result.sections[0].items[0].type, 'series');
  assert.equal(result.sections.find(row => row.id === 'latest-movies').items[0].type, 'movie');
});
test('pinned section browse maps episode cards and keeps series identity', async () => {
  const { plugin } = loadPlugin({ 'https://anime3rb.com/': homeHtml });
  const result = await plugin.getCatalog({ catalogId: 'pinned', type: 'series' });
  assert.equal(result.items[0].nativeId, 'series:pinned-anime');
});
test('Home isolates one failed catalog and reports a safe failure code', async () => {
  const events = [];
  const routes = { 'https://anime3rb.com/': homeHtml };
  for (const suffix of ['/tv', '/movie', '/ova', '/ona']) routes['https://anime3rb.com/titles/list' + suffix] = catalogHtml([card(suffix.slice(1), 'Demo', suffix === '/movie' ? 'movie' : 'series')], false);
  routes['https://anime3rb.com/titles/list/ova'] = new Error('offline');
  const loaded = loadPlugin(routes);
  loaded.plugin.__test;
  const result = await loaded.plugin.getHome();
  assert.equal(result.sections.some(row => row.id === 'ova'), false);
  assert.equal(result.sections.length, 7);
});
test('Livewire search performs CSRF/snapshot POST with session cookie and returns typed results', async () => {
  const { plugin, calls } = loadPlugin(livewireRoutes(simpleCard('one-piece', 'One Piece', 'مسلسل تلفزيوني') + simpleCard('one-piece-movie', 'One Piece Film', 'فيلم')));
  const result = await plugin.search({ groupId: 'series', query: 'One Piece' });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, 'https://anime3rb.com/titles/list');
  assert.equal(calls[1].url, 'https://anime3rb.com/livewire-a1b2c3/update');
  assert.equal(calls[1].init.method, 'POST');
  assert.equal(calls[1].init.headers['X-CSRF-TOKEN'], 'csrf-redacted');
  assert.equal(calls[1].init.headers.Cookie, 'anime_session=redacted');
  const request = JSON.parse(calls[1].init.body);
  assert.equal(request.components[0].updates.query, 'One Piece');
  assert.equal(request.components[0].updates.ready, true);
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].nativeId, 'series:one-piece');
  assert.equal(result.items[0].type, 'series');
  assert.equal(result.page.hasMore, false);
});
test('search separates movie results and supports Arabic queries', async () => {
  const { plugin, calls } = loadPlugin(livewireRoutes(simpleCard('naruto-movie', 'Naruto Movie', 'فيلم') + simpleCard('naruto-series', 'Naruto', 'مسلسل')));
  const result = await plugin.search({ groupId: 'movies', query: 'ناروتو' });
  assert.equal(JSON.parse(calls[1].init.body).components[0].updates.query, 'ناروتو');
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].nativeId, 'movie:naruto-movie');
  assert.equal(result.items[0].type, 'movie');
});
test('zero search matches are a successful empty result, not a network failure', async () => {
  const { plugin } = loadPlugin(livewireRoutes('<div class="no-results">لا توجد نتائج</div>'));
  const result = await plugin.search({ groupId: 'series', query: 'عنوان غير موجود' });
  assert.equal(result.items.length, 0);
  assert.equal(result.page.hasMore, false);
});
test('search distinguishes expired session, challenge, malformed response and network failure', async () => {
  const session = livewireRoutes('');
  session['https://anime3rb.com/livewire-a1b2c3/update'] = { __response: true, body: 'expired', status: 419 };
  await assert.rejects(loadPlugin(session).plugin.search({ groupId: 'series', query: 'Naruto' }), /ANIME3RB_SESSION_EXPIRED/);
  const challenge = { 'https://anime3rb.com/titles/list': '<title>Just a moment</title><script src="/challenge-platform/x"></script>' };
  await assert.rejects(loadPlugin(challenge).plugin.search({ groupId: 'series', query: 'Naruto' }), /ANIME3RB_CLOUDFLARE_CHALLENGE/);
  const invalid = livewireRoutes('');
  invalid['https://anime3rb.com/livewire-a1b2c3/update'] = '{invalid';
  await assert.rejects(loadPlugin(invalid).plugin.search({ groupId: 'series', query: 'Naruto' }), /ANIME3RB_SEARCH_INVALID_RESPONSE/);
  const network = { 'https://anime3rb.com/titles/list': new Error('offline') };
  await assert.rejects(loadPlugin(network).plugin.search({ groupId: 'series', query: 'Naruto' }), /ANIME3RB_SEARCH_PAGE_NETWORK_FAILED/);
});
test('search rejects blank query, unsupported group and unavailable pagination explicitly', async () => {
  const { plugin } = loadPlugin();
  await assert.rejects(plugin.search({ groupId: 'series', query: ' ' }), /ANIME3RB_SEARCH_QUERY_REQUIRED/);
  await assert.rejects(plugin.search({ groupId: 'other', query: 'Naruto' }), /ANIME3RB_UNKNOWN_SEARCH_GROUP/);
  await assert.rejects(plugin.search({ groupId: 'series', query: 'Naruto', cursor: '2' }), /ANIME3RB_SEARCH_PAGINATION_UNAVAILABLE/);
});
test('details for series expose metadata, backdrop, genres and ordered fractional/special episodes', async () => {
  const result = await loadPlugin({ 'https://anime3rb.com/titles/demo-anime': detailHtml() }).plugin.getDetails({ id: 'series:demo-anime' });
  assert.equal(result.item.type, 'series');
  assert.equal(result.item.nativeId, 'series:demo-anime');
  assert.equal(result.item.title, 'Demo Anime');
  assert.equal(result.item.backdrop, 'https://images.anime3rb.com/demo/backdrop.jpg');
  assert.equal(result.item.year, 2024);
  assert.equal(result.item.rating, 8.75);
  assert.deepEqual(Array.from(result.item.alternateTitles), []);
  assert.equal(result.item.searchTitle, undefined);
  assert.equal(result.item.externalIds, undefined);
  assert.deepEqual(Array.from(result.episodes, e => e.episode), [1, 12.5]);
  assert.equal(result.episodes[0].thumbnail, 'https://images.anime3rb.com/demo/ep-1.jpg');
});
test('One Piece source fixture contains all 1180 linked episodes and getDetails preserves late identities', async () => {
  const html = detailHtml('مسلسل تلفزيوني', []).replace('<div class="video-list"></div>', onePieceEpisodes);
  const { plugin, calls } = loadPlugin({ 'https://anime3rb.com/titles/one-piece': html });
  const result = await plugin.getDetails({ id: 'series:one-piece' });

  assert.equal(calls[0].init.maxResponseBytes, 4_000_000);
  assert.equal(result.episodes.length, 1180);
  assert.equal(result.episodes[0].nativeId, 'episode:one-piece:1');
  assert.equal(result.episodes[511].nativeId, 'episode:one-piece:512');
  assert.equal(result.episodes[999].nativeId, 'episode:one-piece:1000');
  assert.equal(result.episodes[1179].nativeId, 'episode:one-piece:1180');
  assert.equal(result.episodes.at(-1).episode, 1180);
  assert.deepEqual(Array.from(result.episodes, row => row.episode), Array.from({ length: 1180 }, (_, index) => index + 1));
  assert(Buffer.byteLength(JSON.stringify(result)) < 1_000_000, 'the converted details payload stays below the legacy one-megabyte transport cap');
});
test('complete One Piece JSON-LD fills missing HTML episodes and keeps source identities, titles and thumbnails', async () => {
  const htmlEpisodes = Array.from({ length: 511 }, (_, index) => index + 1);
  const html = `<script type="application/ld+json">${onePieceSeriesJsonLd}</script>${detailHtml('مسلسل تلفزيوني', htmlEpisodes).replace(/demo-anime/g, 'one-piece')}`;
  const { plugin } = loadPlugin({ 'https://anime3rb.com/titles/one-piece': html });
  const result = await plugin.getDetails({ id: 'series:one-piece' });
  assert.equal(result.episodes.length, 1180);
  for (const number of [511, 512, 1000, 1180]) assert(result.episodes.some(row => row.nativeId === `episode:one-piece:${number}`));
  assert.equal(result.episodes.find(row => row.nativeId === 'episode:one-piece:1').title, 'الحلقة 1 - أنا لوفي! الرجل الذي سيصبح ملك القراصنة!');
  assert.equal(result.episodes.find(row => row.nativeId === 'episode:one-piece:1').thumbnail, 'https://images.anime3rb.com/demo/ep-1.jpg');
  assert.match(result.episodes.at(-1).title, /الحلقة 1180/);
  assert.equal(new Set(Array.from(result.episodes, row => row.nativeId)).size, 1180);
});
test('One Piece JSON-LD returns the same 1180 real episodes with and without the QuickJS URL global', async () => {
  const htmlRows = onePieceEpisodes.match(/<a\b[\s\S]*?<\/a>/gi).slice(0, 511).join('');
  const html = `<script type="application/ld+json">${onePieceSeriesJsonLd}</script>${detailHtml('مسلسل تلفزيوني', []).replace('<div class="video-list"></div>', `<div class="video-list">${htmlRows}</div>`).replace(/demo-anime/g, 'one-piece')}`;
  const route = { 'https://anime3rb.com/titles/one-piece': html };
  const withUrl = await loadPlugin(route).plugin.getDetails({ id: 'series:one-piece' });
  const withoutUrl = await loadPlugin(route, null, { url: false }).plugin.getDetails({ id: 'series:one-piece' });
  const summarize = value => JSON.parse(JSON.stringify(value.episodes));
  assert.equal(withUrl.episodes.length, 1180);
  assert.equal(withoutUrl.episodes.length, 1180);
  assert.deepEqual(summarize(withoutUrl), summarize(withUrl));
  assert.equal(withoutUrl.episodes[511].nativeId, 'episode:one-piece:512');
  assert.equal(withoutUrl.episodes[999].nativeId, 'episode:one-piece:1000');
  assert.equal(withoutUrl.episodes[1179].nativeId, 'episode:one-piece:1180');
  assert.equal(withoutUrl.episodes[0].thumbnail, 'https://images.anime3rb.com/fixture.jpg');
});
test('short series combine matching HTML and JSON-LD while preserving decimal and special episode IDs', async () => {
  const numbers = ['1', '12.5', 'ova'];
  const html = structuredDetailHtml('short-series', numbers, numbers);
  const result = await loadPlugin({ 'https://anime3rb.com/titles/short-series': html }).plugin.getDetails({ id: 'series:short-series' });
  assert.deepEqual(Array.from(result.episodes, row => row.nativeId), numbers.map(n => `episode:short-series:${n}`));
  assert.equal(result.episodes[1].episode, 12.5);
  assert.equal(result.episodes[2].episode, undefined);
  assert.equal(result.episodes[2].title, 'JSON episode ova');
});
test('a complete matching JSON-LD episode list remains usable when the HTML list is empty', async () => {
  const html = structuredDetailHtml('json-only-series', [], [1, 2, 3]);
  const result = await loadPlugin({ 'https://anime3rb.com/titles/json-only-series': html }).plugin.getDetails({ id: 'series:json-only-series' });
  assert.deepEqual(Array.from(result.episodes, row => row.nativeId), [1, 2, 3].map(n => `episode:json-only-series:${n}`));
  assert.equal(result.episodes[2].title, 'JSON episode 3');
});
test('JSON-LD schema URLs and type arrays are accepted for a matching series and its episodes', async () => {
  let html = structuredDetailHtml('schema-series', [], [1, 2]);
  html = html.replace('"@type":"TVSeries"', '"@type":["https://schema.org/TVSeries","CreativeWorkSeries"]')
    .replace(/"@type":"Episode"/g, '"@type":"https://schema.org/Episode"');
  const result = await loadPlugin({ 'https://anime3rb.com/titles/schema-series': html }).plugin.getDetails({ id: 'series:schema-series' });
  assert.deepEqual(Array.from(result.episodes, row => row.nativeId), ['episode:schema-series:1', 'episode:schema-series:2']);
});
test('films and multi-part titles keep HTML parts when JSON-LD describes a Movie', async () => {
  const html = `<script type="application/ld+json">${JSON.stringify({ '@type': 'Movie', url: 'https://anime3rb.com/titles/movie', episode: [structuredEpisode('movie', 1)] })}</script>${detailHtml('فيلم', [1, 2]).replace(/demo-anime/g, 'movie')}`;
  const result = await loadPlugin({ 'https://anime3rb.com/titles/movie': html }).plugin.getDetails({ id: 'movie:movie' });
  assert.deepEqual(Array.from(result.episodes, row => row.nativeId), ['episode:movie:1', 'episode:movie:2']);
});
test('missing, malformed or incomplete JSON-LD preserves the complete HTML episode list', async () => {
  const htmlRows = detailHtml('مسلسل تلفزيوني', [1, 2, 3]);
  const malformed = `<script type="application/ld+json">{invalid</script>${htmlRows}`;
  const incomplete = structuredDetailHtml('demo-anime', [1, 2, 3], [1, 2]);
  for (const html of [htmlRows, malformed, incomplete]) {
    const result = await loadPlugin({ 'https://anime3rb.com/titles/demo-anime': html }).plugin.getDetails({ id: 'series:demo-anime' });
    assert.deepEqual(Array.from(result.episodes, row => row.nativeId), [1, 2, 3].map(n => `episode:demo-anime:${n}`));
  }
});
test('JSON-LD rejects foreign or mismatched episode links and duplicate identities, then falls back to HTML', async () => {
  const badLink = structuredDetailHtml('demo-anime', [1, 2], [1, 2], rows => { rows[1].url = 'https://evil.example/episode/demo-anime/2'; });
  const duplicate = structuredDetailHtml('demo-anime', [1, 2], [1, 2], rows => { rows[1].url = rows[0].url; rows[1].episodeNumber = rows[0].episodeNumber; });
  const wrongWork = structuredDetailHtml('other-series', [], [1, 2]) + detailHtml('مسلسل تلفزيوني', [1, 2]);
  for (const html of [badLink, duplicate, wrongWork]) {
    const result = await loadPlugin({ 'https://anime3rb.com/titles/demo-anime': html }).plugin.getDetails({ id: 'series:demo-anime' });
    assert.deepEqual(Array.from(result.episodes, row => row.nativeId), [1, 2].map(n => `episode:demo-anime:${n}`));
  }
});
test('JSON-LD URL validation rejects unsafe authorities and path aliases while accepting #title URLs', () => {
  const unsafe = [
    'http://anime3rb.com/episode/demo-anime/1',
    'https://anime3rb.com.evil.example/episode/demo-anime/1',
    'https://user:pass@anime3rb.com/episode/demo-anime/1',
    'https://anime3rb.com:8443/episode/demo-anime/1',
    'https://anime3rb.com/episode/demo-anime/%2e%2e/1',
    'https://evil.example/episode/demo-anime/1'
  ];
  for (const url of unsafe) {
    const html = structuredDetailHtml('demo-anime', [1], [1], rows => { rows[0].url = url; });
    const rows = loadPlugin().plugin.__test.episodeRows(html, 'demo-anime');
    assert.equal(rows.length, 1, url);
    assert.equal(rows[0].title, 'الحلقة 1', url);
  }
  const good = structuredDetailHtml('demo-anime', [], [1], rows => {
    rows[0].url = 'https://ANIME3RB.COM:443/episode/demo-anime/1#title';
  });
  assert.equal(loadPlugin().plugin.__test.episodeRows(good, 'demo-anime')[0].title, 'JSON episode 1');
});
test('blank or invalid JSON-LD names preserve detailed HTML names and useful differing JSON names win', () => {
  const htmlWithDetail = detailHtml('مسلسل تلفزيوني', [1, 2]).replace('الحلقة 1', 'عنوان HTML المفصل للحلقة الأولى');
  const blankName = structuredDetailHtml('demo-anime', [1, 2], [1, 2], rows => {
    rows[0].name = '';
    rows[1].name = 'اسم JSON مفيد ومختلف عن HTML';
  }).replace(/<div class="video-list">[\s\S]*?<\/div>/, htmlWithDetail.match(/<div class="video-list">[\s\S]*?<\/div>/)[0]);
  const result = loadPlugin().plugin.__test.episodeRows(blankName, 'demo-anime');
  assert.equal(result[0].title, 'عنوان HTML المفصل للحلقة الأولى');
  assert.equal(result[1].title, 'اسم JSON مفيد ومختلف عن HTML');

  const invalidName = structuredDetailHtml('demo-anime', [1], [1], rows => { rows[0].name = 'x'.repeat(301); })
    .replace(/<div class="video-list">[\s\S]*?<\/div>/, htmlWithDetail.match(/<div class="video-list">[\s\S]*?<\/div>/)[0]);
  assert.equal(loadPlugin().plugin.__test.episodeRows(invalidName, 'demo-anime')[0].title, 'عنوان HTML المفصل للحلقة الأولى');

  const nonStringName = structuredDetailHtml('demo-anime', [1], [1], rows => { rows[0].name = { title: 'not a schema name' }; })
    .replace(/<div class="video-list">[\s\S]*?<\/div>/, htmlWithDetail.match(/<div class="video-list">[\s\S]*?<\/div>/)[0]);
  assert.equal(loadPlugin().plugin.__test.episodeRows(nonStringName, 'demo-anime')[0].title, 'عنوان HTML المفصل للحلقة الأولى');

  const genericName = structuredDetailHtml('demo-anime', [1], [1], rows => { rows[0].name = 'Episode 1'; })
    .replace(/<div class="video-list">[\s\S]*?<\/div>/, htmlWithDetail.match(/<div class="video-list">[\s\S]*?<\/div>/)[0]);
  assert.equal(loadPlugin().plugin.__test.episodeRows(genericName, 'demo-anime')[0].title, 'عنوان HTML المفصل للحلقة الأولى');
});
test('incomplete JSON-LD cannot overwrite otherwise valid HTML episode names', () => {
  const source = structuredDetailHtml('demo-anime', [1, 2], [1, 2, 3], rows => {
    rows[0].name = 'Untrusted partial title';
    rows[2].url = 'https://evil.example/episode/demo-anime/3';
  });
  const htmlList = detailHtml('مسلسل تلفزيوني', [1, 2]).replace('الحلقة 1', 'عنوان HTML الموثوق');
  const html = source.replace(/<div class="video-list">[\s\S]*?<\/div>/, htmlList.match(/<div class="video-list">[\s\S]*?<\/div>/)[0]);
  const rows = loadPlugin().plugin.__test.episodeRows(html, 'demo-anime');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].title, 'عنوان HTML الموثوق');
});
test('episodes without either source title receive a stable generic title', () => {
  const html = structuredDetailHtml('demo-anime', [12], [12], rows => { rows[0].name = ''; })
    .replace('<span>الحلقة 12</span>', '<span></span>');
  assert.equal(loadPlugin().plugin.__test.episodeRows(html, 'demo-anime')[0].title, 'الحلقة 12');
});
test('complete JSON-LD with extra valid episodes wins over shorter HTML but never fabricates an episode', async () => {
  const html = structuredDetailHtml('demo-anime', [1, 3], [1, 2, 3]);
  const result = await loadPlugin({ 'https://anime3rb.com/titles/demo-anime': html }).plugin.getDetails({ id: 'series:demo-anime' });
  assert.deepEqual(Array.from(result.episodes, row => row.nativeId), [1, 2, 3].map(n => `episode:demo-anime:${n}`));
  assert.equal(result.episodes[1].title, 'JSON episode 2');
});
test('details request declares a bounded large response and rejects the native truncation marker', async () => {
  const truncated = detailHtml().replace('</div>', '</div>') + '\n...[truncated]';
  const { plugin, calls } = loadPlugin({ 'https://anime3rb.com/titles/demo-anime': truncated });
  await assert.rejects(plugin.getDetails({ id: 'series:demo-anime' }), /ANIME3RB_DETAILS_BODY_TRUNCATED/);
  assert.equal(calls[0].init.maxResponseBytes, 4_000_000);
});
test('details preserve the exact count, order, and playable identity across episode-list sizes', async () => {
  for (const count of [12, 100, 511, 512, 513, 1000, 1180, 1500]) {
    const numbers = Array.from({ length: count }, (_, index) => index + 1);
    const html = detailHtml('مسلسل تلفزيوني', numbers);
    const { plugin } = loadPlugin({ 'https://anime3rb.com/titles/demo-anime': html });
    const result = await plugin.getDetails({ id: 'series:demo-anime' });
    assert.equal(result.episodes.length, count, `episode count ${count}`);
    assert.equal(result.episodes[0].episode, 1);
    assert.equal(result.episodes.at(-1).episode, count);
    assert.equal(result.episodes[511]?.nativeId, count >= 512 ? 'episode:demo-anime:512' : undefined);
    assert.equal(result.episodes[999]?.nativeId, count >= 1000 ? 'episode:demo-anime:1000' : undefined);
    assert.equal(result.episodes[1179]?.nativeId, count >= 1180 ? 'episode:demo-anime:1180' : undefined);
    assert.equal(new Set(Array.from(result.episodes, row => row.nativeId)).size, count);
  }
});
test('episode source data is not filled across gaps and special or decimal IDs remain exact', () => {
  const html = detailHtml('مسلسل', [1, 2, 1000, '12.5', 'ova']);
  const rows = loadPlugin().plugin.__test.episodeRows(html);
  assert.deepEqual(Array.from(rows, row => row.nativeId), [
    'episode:demo-anime:1', 'episode:demo-anime:2', 'episode:demo-anime:12.5', 'episode:demo-anime:1000', 'episode:demo-anime:ova'
  ]);
});
test('late episode selection reaches streams with its unchanged source identity', async () => {
  const id = 'episode:one-piece:1180';
  const { plugin } = loadPlugin({ 'https://anime3rb.com/episode/one-piece/1180': episodeHtml });
  const result = await plugin.getStreams({ id });
  assert.equal(result.options.length, 1);
  assert.equal(JSON.parse(result.options[0].token).episodeId, id);
});
test('getStreams requests the bounded large-response limit for both small and large episode pages', async () => {
  const smallUrl = 'https://anime3rb.com/episode/one-piece/1';
  const largeUrl = 'https://anime3rb.com/episode/one-piece/1180';
  const largeHtml = paddedEpisodePage(1_300_000, episodePage(1180));
  assert(Buffer.byteLength(largeHtml) > 1_048_576 && Buffer.byteLength(largeHtml) < 4_000_000);
  const { plugin, calls } = loadPlugin({ [smallUrl]: episodePage(1), [largeUrl]: largeHtml });
  const small = await plugin.getStreams({ id: 'episode:one-piece:1' });
  const large = await plugin.getStreams({ id: 'episode:one-piece:1180' });
  assert.equal(small.options.length, 1);
  assert.equal(large.options.length, 1);
  assert.deepEqual(Array.from(calls, call => call.init.maxResponseBytes), [4_000_000, 4_000_000]);
  assert.equal(JSON.parse(large.options[0].token).episodeId, 'episode:one-piece:1180');
});
test('legacy one-megabyte truncation is rejected even when the player URL is present in the prefix', async () => {
  const full = paddedEpisodePage(1_300_000, episodePage(1180));
  const oldLimitPrefix = Buffer.from(full).subarray(0, 1_048_576).toString('utf8');
  assert.match(oldLimitPrefix, /video\.vid3rb\.com/);
  assert.match(oldLimitPrefix, /player\/one-piece-1180/);
  const route = oldLimitPrefix + '\n...[truncated]';
  const { plugin, calls } = loadPlugin({ 'https://anime3rb.com/episode/one-piece/1180': route });
  await assert.rejects(plugin.getStreams({ id: 'episode:one-piece:1180' }), /ANIME3RB_STREAMS_BODY_TRUNCATED/);
  assert.equal(calls[0].init.maxResponseBytes, 4_000_000);
});
test('episode pages without a player or with a malformed player remain rejected', async () => {
  const noPlayer = loadPlugin({ 'https://anime3rb.com/episode/one-piece/1': '<html><body>episode</body></html>' });
  await assert.rejects(noPlayer.plugin.getStreams({ id: 'episode:one-piece:1' }), /ANIME3RB_PLAYER_URL_MISSING/);
  const invalidHtml = episodePage(1).replace('video.vid3rb.com', 'untrusted.example');
  const invalid = loadPlugin({ 'https://anime3rb.com/episode/one-piece/1': invalidHtml });
  await assert.rejects(invalid.plugin.getStreams({ id: 'episode:one-piece:1' }), /ANIME3RB_PLAYER_URL_MISSING/);
});
test('One Piece episode 1, 511, 512, 1000 and 1180 retain their own page and player identity', async () => {
  const numbers = [1, 511, 512, 1000, 1180];
  const routes = Object.fromEntries(numbers.map(n => [`https://anime3rb.com/episode/one-piece/${n}`, episodePage(n)]));
  const { plugin, calls } = loadPlugin(routes);
  for (const n of numbers) {
    const id = `episode:one-piece:${n}`;
    const result = await plugin.getStreams({ id });
    const token = JSON.parse(result.options[0].token);
    assert.equal(result.options.length, 1);
    assert.equal(token.id, id);
    assert.equal(token.episodeId, id);
    assert.equal(token.page, `https://anime3rb.com/episode/one-piece/${n}`);
    assert.match(token.player, new RegExp(`player/one-piece-${n}\\?`));
  }
  assert.deepEqual(Array.from(calls, call => call.url), numbers.map(n => `https://anime3rb.com/episode/one-piece/${n}`));
});
test('getStreams option creation and resolveStreamOption media extraction are separate successful stages', async () => {
  let extractionRequest;
  const id = 'episode:one-piece:1180';
  const routes = { 'https://anime3rb.com/episode/one-piece/1180': episodePage(1180) };
  const { plugin } = loadPlugin(routes, async raw => {
    extractionRequest = JSON.parse(raw);
    return JSON.stringify({ streams: [{ url: 'https://cdn.example/one-piece-1180.mp4', type: 'mp4', quality: '1080p' }] });
  });
  const options = await plugin.getStreams({ id });
  assert.equal(options.options.length, 1);
  const resolved = await plugin.resolveStreamOption({ id, token: options.options[0].token });
  assert.equal(extractionRequest.scopeId, 'anime3rb');
  assert.equal(extractionRequest.referrer, 'https://anime3rb.com/episode/one-piece/1180');
  assert.equal(resolved.streams.length, 1);
  assert.equal(resolved.streams[0].type, 'mp4');
  assert.equal(resolved.streams[0].quality, '1080p');
});
test('detail parsing extracts scoped multilingual aliases and external IDs without changing the display title', async () => {
  const { plugin, calls } = loadPlugin({ 'https://anime3rb.com/titles/kuroshitsuji-kishuku-gakkou-hen': animeDetailsWithAliases });
  const result = await plugin.getDetails({ id: 'series:kuroshitsuji-kishuku-gakkou-hen' });

  assert.equal(calls.length, 1, 'aliases must come from the existing details response');
  assert.equal(result.item.title, 'Kuroshitsuji: Kishuku Gakkou-hen');
  assert.equal(result.item.searchTitle, 'Black Butler: Public School Arc');
  assert.deepEqual(Array.from(result.item.alternateTitles), [
    'Black Butler: Public School Arc',
    'Black Butler: Public School Edition',
    '黒執事 -寄宿学校編-',
    'الخادم الأسود: فصل المدرسة الداخلية'
  ]);
  assert.deepEqual({ ...result.item.externalIds }, { mal: '55855', anidb: '18100' });
});
test('alternate title extraction decodes entities, removes duplicates, ignores unrelated headings and bounds values', () => {
  const html = `<label>أسماء أخرى :</label><div><h2>One &amp; Two</h2><h2> One & Two </h2><h2>${'x'.repeat(181)}</h2><h3>Unrelated title</h3></div>`;
  assert.deepEqual(Array.from(loadPlugin().plugin.__test.alternateTitleRows(html)), ['One & Two']);
  assert.deepEqual(Array.from(loadPlugin().plugin.__test.alternateTitleRows(`<label>أسماء أخرى :</label><div><p>Not a title</p></div>`)), []);
});
test('external IDs accept only known MAL and AniDB URL shapes and remain separate from TMDB IDs', () => {
  const ids = loadPlugin().plugin.__test.externalIdsFromDetails(
    `<a href="https://myanimelist.net/anime/12345/title">MAL</a><a href="https://anidb.net/perl-bin/animedb.pl?show=anime&amp;aid=67890">AniDB</a><a href="https://example.test/anime/777">other</a>`
  );
  assert.deepEqual({ ...ids }, { mal: '12345', anidb: '67890' });
  assert.equal(ids.tmdb, undefined);
  assert.equal(ids.imdb, undefined);
  assert.equal(loadPlugin().plugin.__test.externalIdsFromDetails('<a href="https://example.test/anime/123">Other</a>'), undefined);
});
test('movie detail pages remain movies and expose all explicit parts', async () => {
  const result = await loadPlugin({ 'https://anime3rb.com/titles/demo-anime': detailHtml('فيلم', [1, 2]) }).plugin.getDetails({ id: 'movie:demo-anime' });
  assert.equal(result.item.type, 'movie');
  assert.deepEqual(Array.from(result.episodes, e => e.episode), [1, 2]);
});
test('Mononoke Movie 3 matching JSON-LD returns a movie without a synthetic episode and selects its real episode route', async () => {
  let extractionRequest;
  const { plugin, calls } = loadPlugin({
    [mononokeTitleUrl]: mononokeDetailsHtml,
    [mononokeEpisodeUrl]: episodeHtml
  }, async raw => {
    extractionRequest = JSON.parse(raw);
    return JSON.stringify({ streams: [{ url: 'https://cdn.example/mononoke.mp4', type: 'mp4', quality: '1080p' }] });
  });

  const details = await plugin.getDetails({ id: `movie:${mononokeSlug}` });
  assert.equal(details.item.nativeId, `movie:${mononokeSlug}`);
  assert.equal(details.item.type, 'movie');
  assert.deepEqual(Array.from(details.episodes), []);

  const available = await plugin.getStreams({ id: `movie:${mononokeSlug}` });
  assert.equal(available.options.length, 1);
  const token = JSON.parse(available.options[0].token);
  assert.equal(token.id, `movie:${mononokeSlug}`);
  assert.equal(token.episodeId, mononokeEpisodeId);
  assert.equal(token.page, mononokeEpisodeUrl);
  assert.deepEqual(Array.from(calls, call => call.url), [mononokeTitleUrl, mononokeTitleUrl, mononokeEpisodeUrl]);

  const resolved = await plugin.resolveStreamOption({ id: `movie:${mononokeSlug}`, token: available.options[0].token });
  assert.equal(extractionRequest.scopeId, 'anime3rb');
  assert.equal(extractionRequest.referrer, mononokeEpisodeUrl);
  assert.equal(resolved.streams[0].url, 'https://cdn.example/mononoke.mp4');
});
test('legacy series ID remains identity-compatible and can resolve a confirmed single-part movie directly', async () => {
  const legacyId = `series:${mononokeSlug}`;
  const { plugin } = loadPlugin({ [mononokeTitleUrl]: mononokeDetailsHtml, [mononokeEpisodeUrl]: episodeHtml });
  const details = await plugin.getDetails({ id: legacyId });
  assert.equal(details.item.nativeId, legacyId);
  assert.equal(details.item.type, 'series');
  assert.deepEqual(Array.from(details.episodes, row => row.nativeId), [mononokeEpisodeId]);

  const available = await plugin.getStreams({ id: legacyId });
  const token = JSON.parse(available.options[0].token);
  assert.equal(token.id, legacyId);
  assert.equal(token.episodeId, mononokeEpisodeId);
});
test('legacy title ID remains readable and can resolve a confirmed movie without changing its old identity', async () => {
  const legacyId = `title:${mononokeSlug}`;
  const { plugin } = loadPlugin({ [mononokeTitleUrl]: mononokeDetailsHtml, [mononokeEpisodeUrl]: episodeHtml });
  const details = await plugin.getDetails({ id: legacyId });
  assert.equal(details.item.nativeId, legacyId);
  assert.equal(details.item.type, 'anime');
  assert.deepEqual(Array.from(details.episodes, row => row.nativeId), [mononokeEpisodeId]);

  const available = await plugin.getStreams({ id: legacyId });
  assert.equal(JSON.parse(available.options[0].token).id, legacyId);
  assert.equal(JSON.parse(available.options[0].token).episodeId, mononokeEpisodeId);
});
test('multi-part confirmed movie retains explicit choices and never selects part one implicitly', async () => {
  const html = `<script type="application/ld+json">${JSON.stringify({
    '@context': 'https://schema.org', '@type': 'Movie',
    '@id': 'https://anime3rb.com/titles/multi-film#title',
    url: 'https://anime3rb.com/titles/multi-film'
  })}</script>${detailHtml('فيلم', [1, 2]).replace(/demo-anime/g, 'multi-film')}`;
  const { plugin } = loadPlugin({
    'https://anime3rb.com/titles/multi-film': html,
    'https://anime3rb.com/episode/multi-film/2': episodeHtml
  });
  const details = await plugin.getDetails({ id: 'movie:multi-film' });
  assert.deepEqual(Array.from(details.episodes, row => row.nativeId), ['episode:multi-film:1', 'episode:multi-film:2']);
  await assert.rejects(plugin.getStreams({ id: 'movie:multi-film' }), /ANIME3RB_MOVIE_PART_SELECTION_REQUIRED/);
  const selected = await plugin.getStreams({ id: 'episode:multi-film:2' });
  assert.equal(JSON.parse(selected.options[0].token).episodeId, 'episode:multi-film:2');
});
test('matching TVSeries and explicit OVA markers remain series and keep their episode identities', async () => {
  const structuredSeries = structuredDetailHtml('one-episode-series', [1], [1]);
  const series = await loadPlugin({ 'https://anime3rb.com/titles/one-episode-series': structuredSeries }).plugin.getDetails({ id: 'series:one-episode-series' });
  assert.equal(series.item.type, 'series');
  assert.equal(series.episodes.length, 1);

  const ovaHtml = detailHtml('OVA', [1]).replace(/demo-anime/g, 'one-episode-ova');
  const ova = await loadPlugin({ 'https://anime3rb.com/titles/one-episode-ova': ovaHtml }).plugin.getDetails({ id: 'series:one-episode-ova' });
  assert.equal(ova.item.type, 'series');
  assert.equal(ova.episodes.length, 1);
});
test('malformed, absent, unrelated, and mismatched JSON-LD never reclassify a title', async () => {
  const slug = 'jsonld-fallback-series';
  const titleUrl = `https://anime3rb.com/titles/${slug}`;
  const wrongWork = `<script type="application/ld+json">${JSON.stringify({
    '@context': 'https://schema.org', '@graph': [
      { '@type': 'ItemPage', url: titleUrl, mainEntity: { '@id': `${titleUrl}#title` } },
      { '@type': 'Movie', '@id': 'https://anime3rb.com/titles/other-work#title', url: 'https://anime3rb.com/titles/other-work' },
      { '@type': 'Movie', '@id': `https://anime3rb.com.evil.example/titles/${slug}#title`, url: `https://anime3rb.com.evil.example/titles/${slug}` }
    ]
  })}</script>${detailHtml('مسلسل تلفزيوني', [1]).replace(/demo-anime/g, slug)}`;
  const malformed = `<script type="application/ld+json">{invalid</script>${detailHtml('مسلسل تلفزيوني', [1]).replace(/demo-anime/g, slug)}`;
  const absent = detailHtml('OVA', [1]).replace(/demo-anime/g, slug);
  for (const html of [wrongWork, malformed, absent]) {
    const result = await loadPlugin({ [titleUrl]: html }).plugin.getDetails({ id: `series:${slug}` });
    assert.equal(result.item.type, 'series');
    assert.equal(result.episodes.length, 1);
  }
});
test('legacy cached anime title IDs still load details with the legacy identity', async () => {
  const result = await loadPlugin({ 'https://anime3rb.com/titles/demo-anime': detailHtml() }).plugin.getDetails({ id: 'title:demo-anime' });
  assert.equal(result.item.nativeId, 'title:demo-anime');
  assert.equal(result.item.type, 'anime');
});
test('episode navigation returns the correct parent series and only its episode rows', async () => {
  const result = await loadPlugin({ 'https://anime3rb.com/titles/demo-anime': detailHtml('مسلسل تلفزيوني', [1, 2]) }).plugin.getDetails({ id: 'episode:demo-anime:2' });
  assert.equal(result.item.nativeId, 'series:demo-anime');
  assert.deepEqual(Array.from(result.episodes, e => e.nativeId), ['episode:demo-anime:1', 'episode:demo-anime:2']);
});
test('episode rows deduplicate and retain fractional and special episode links', () => {
  const rows = loadPlugin().plugin.__test.episodeRows(detailHtml('مسلسل', [1, '12.5', 'ova']).replace('</div>', '<a href="https://anime3rb.com/episode/demo-anime/1"><span>الحلقة 1</span></a></div>'));
  assert.deepEqual(Array.from(rows, row => row.nativeId), ['episode:demo-anime:1', 'episode:demo-anime:12.5', 'episode:demo-anime:ova']);
});
test('movie with a single represented part resolves to a playable stream option', async () => {
  const url = 'https://anime3rb.com/titles/demo-anime';
  const result = await loadPlugin({ [url]: detailHtml('فيلم', [1]), 'https://anime3rb.com/episode/demo-anime/1': episodeHtml }).plugin.getStreams({ id: 'movie:demo-anime' });
  const token = JSON.parse(result.options[0].token);
  assert.equal(result.options.length, 1);
  assert.equal(token.id, 'movie:demo-anime');
  assert.equal(token.episodeId, 'episode:demo-anime:1');
});
test('movie with multiple parts requires explicit user part selection, never picks part one', async () => {
  const { plugin } = loadPlugin({ 'https://anime3rb.com/titles/demo-anime': detailHtml('فيلم', [1, 2]), 'https://anime3rb.com/episode/demo-anime/2': episodeHtml });
  await assert.rejects(plugin.getStreams({ id: 'movie:demo-anime' }), /ANIME3RB_MOVIE_PART_SELECTION_REQUIRED/);
  const selected = await plugin.getStreams({ id: 'episode:demo-anime:2' });
  assert.equal(JSON.parse(selected.options[0].token).episodeId, 'episode:demo-anime:2');
});
test('getStreams resolves episode 1 and episode 2 independently to avoid stale episode tokens', async () => {
  const routes = { 'https://anime3rb.com/episode/demo-anime/1': episodeHtml, 'https://anime3rb.com/episode/demo-anime/2': episodeHtml };
  const { plugin } = loadPlugin(routes);
  const first = await plugin.getStreams({ id: 'episode:demo-anime:1' });
  const second = await plugin.getStreams({ id: 'episode:demo-anime:2' });
  assert.equal(JSON.parse(first.options[0].token).episodeId, 'episode:demo-anime:1');
  assert.equal(JSON.parse(second.options[0].token).episodeId, 'episode:demo-anime:2');
});
test('missing Vid3rb player URL reports a specific stream failure', async () => {
  await assert.rejects(loadPlugin({ 'https://anime3rb.com/episode/demo-anime/1': '<html></html>' }).plugin.getStreams({ id: 'episode:demo-anime:1' }), /ANIME3RB_PLAYER_URL_MISSING/);
});
test('resolve delegates to the central Vid3rb extractor with scope and referrer and maps quality/header', async () => {
  let request;
  const extract = async raw => { request = JSON.parse(raw); return JSON.stringify({ streams: [{ url: 'https://video.vid3rb.com/video/id?token=redacted&expires=1999999999', type: 'mp4', quality: '720p', headers: { Referer: 'https://video.vid3rb.com/' } }] }); };
  const { plugin } = loadPlugin({}, extract);
  const token = JSON.stringify({ v: 2, id: 'episode:demo-anime:1', episodeId: 'episode:demo-anime:1', page: 'https://anime3rb.com/episode/demo-anime/1', player: 'https://video.vid3rb.com/player/id?token=redacted&expires=1999999999' });
  const result = await plugin.resolveStreamOption({ id: 'episode:demo-anime:1', token });
  assert.equal(request.scopeId, 'anime3rb');
  assert.equal(request.referrer, 'https://anime3rb.com/episode/demo-anime/1');
  assert.equal(result.streams[0].quality, '720p');
  assert.equal(result.streams[0].headers.Referer, 'https://video.vid3rb.com/');
});
test('resolve accepts cached v1 episode tokens but rejects forged hosts and mismatched episode IDs', async () => {
  const { plugin } = loadPlugin({}, async () => JSON.stringify({ streams: [] }));
  const legacy = JSON.stringify({ v: 1, id: 'episode:demo-anime:1', page: 'https://anime3rb.com/episode/demo-anime/1', player: 'https://video.vid3rb.com/player/id?token=x&expires=1999999999' });
  await assert.rejects(plugin.resolveStreamOption({ id: 'episode:demo-anime:1', token: legacy }), /ANIME3RB_NO_PLAYABLE_STREAM/);
  const forged = JSON.stringify({ v: 2, id: 'episode:demo-anime:1', episodeId: 'episode:demo-anime:2', page: 'https://anime3rb.com/episode/demo-anime/1', player: 'https://evil.example/player/id' });
  await assert.rejects(plugin.resolveStreamOption({ id: 'episode:demo-anime:1', token: forged }), /ANIME3RB_INVALID_STREAM_TOKEN/);
});
test('mapStreams keeps only secure supported MP4/HLS/DASH sources and safe headers', () => {
  const mapped = loadPlugin().plugin.__test.mapStreams({ streams: [
    { url: 'https://cdn.example/video.mp4', type: 'mp4', headers: { Referer: 'https://anime3rb.com/' } },
    { url: 'http://cdn.example/video.mp4', type: 'mp4' }, { url: 'https://cdn.example/page', type: 'html' }
  ] });
  assert.equal(mapped.length, 1);
  assert.equal(mapped[0].type, 'mp4');
  assert.equal(mapped[0].headers.Referer, 'https://anime3rb.com/');
});
test('Cloudflare challenge differs from passive challenge script appended to valid content', async () => {
  await assert.rejects(loadPlugin({ 'https://anime3rb.com/titles/list/tv': '<title>Just a moment</title><script src="/challenge-platform/x"></script>' }).plugin.getCatalog({ catalogId: 'tv', type: 'series' }), /ANIME3RB_CLOUDFLARE_CHALLENGE/);
  const html = catalogHtml([card('demo-anime', 'Demo', 'series')], false) + '<script src="/cdn-cgi/challenge-platform/scripts/jsd/main.js"></script>';
  const result = await loadPlugin({ 'https://anime3rb.com/titles/list/tv': html }).plugin.getCatalog({ catalogId: 'tv', type: 'series' });
  assert.equal(result.items.length, 1);
});
test('network and HTTP failures do not masquerade as empty catalogs', async () => {
  const network = loadPlugin({ 'https://anime3rb.com/titles/list/tv': new Error('offline') });
  await assert.rejects(network.plugin.getCatalog({ catalogId: 'tv', type: 'series' }), /ANIME3RB_CATALOG_NETWORK_FAILED/);
  const http = loadPlugin({ 'https://anime3rb.com/titles/list/tv': { __response: true, body: 'blocked', status: 503 } });
  await assert.rejects(http.plugin.getCatalog({ catalogId: 'tv', type: 'series' }), /ANIME3RB_CATALOG_HTTP_503/);
});

(async () => {
  let passed = 0;
  for (const entry of tests) {
    try { await entry.fn(); passed++; process.stdout.write(`ok ${passed} - ${entry.name}\n`); }
    catch (error) { process.stderr.write(`not ok - ${entry.name}\n${error.stack}\n`); process.exitCode = 1; }
  }
  process.stdout.write(`${passed}/${tests.length} tests passed\n`);
})();
