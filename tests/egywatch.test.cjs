const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const pluginPath = path.join(root, 'plugins', 'egywatch', 'egywatch.js');
const manifestPath = path.join(root, 'plugins', 'egywatch', 'manifest.json');
const fixture = name => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'egywatch', name), 'utf8'));
const VERSION = '0.1.0-rc.11';
const source = fs.readFileSync(pluginPath, 'utf8');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const scraper = manifest.scrapers[0];
const API_CODE = source.match(/var API_CODE = "([^"]+)"/)[1];
const BASES = [
  'https://gateway.egywatch.live/egywatchapp/public/api/',
  'https://rn62mwg.com/egywatchapp/public/api/'
];

function routeOf(rawUrl) {
  const url = new URL(rawUrl);
  for (const base of BASES) {
    const prefix = new URL(base).pathname;
    if (url.pathname.startsWith(prefix)) {
      const parts = url.pathname.slice(prefix.length).split('/');
      assert.equal(parts.pop(), API_CODE);
      return `${parts.join('/')}${url.search}`;
    }
  }
  throw new Error('Unexpected API endpoint');
}

function response(body, status = 200, contentType = 'application/json') {
  const serialized = typeof body === 'string' ? body : JSON.stringify(body);
  return { ok: status >= 200 && status < 300, status, headers: { get: name => name.toLowerCase() === 'content-type' ? contentType : null }, text: async () => serialized };
}

function loadPlugin(routes = {}, options = {}) {
  const calls = [];
  const extractionCalls = [];
  const context = {
    module: { exports: {} }, JSON, encodeURIComponent, decodeURIComponent,
    __YUME_EGYWATCH_TESTING__: true,
    fetch: async (url, init) => {
      const requestUrl = new URL(String(url));
      if (requestUrl.hostname === 'anime3rb.com') {
        calls.push({ route: requestUrl.href, init });
        const entry = options.pages && options.pages[requestUrl.href];
        if (entry instanceof Error) throw entry;
        if (typeof entry === 'function') return entry(requestUrl.href, init);
        if (entry === undefined) return response('', 404, 'text/html');
        if (entry && entry.__http) return response(entry.body, entry.status, entry.contentType || 'text/html');
        return response(entry, 200, 'text/html');
      }
      const route = routeOf(String(url));
      calls.push({ route, init });
      const entry = routes[route];
      if (entry instanceof Error) throw entry;
      if (typeof entry === 'function') return entry(route, init);
      if (entry === undefined) return response({ error: 'not found' }, 404);
      if (entry && entry.__http) return response(entry.body, entry.status, entry.contentType);
      return response(entry);
    }
  };
  if (options.extractor) context.__yume_extract_v1 = async raw => {
    const request = JSON.parse(String(raw));
    extractionCalls.push(request);
    return options.extractor(request);
  };
  if (options.urlGlobal) context.URL = URL;
  context.globalThis = context;
  vm.runInNewContext(source, context, { filename: pluginPath });
  return { plugin: context.module.exports, calls, extractionCalls };
}

function page(rows, current = 1, last = 1) {
  return { current_page: current, last_page: last, per_page: rows.length || 12, total: rows.length, data: rows };
}
function animeEpisodeUrl(slug = 'one-piece', episode = 1) { return `https://anime3rb.com/episode/${slug}/${episode}`; }
function animeEpisodePage(playerUrl = 'https://video.vid3rb.com/player/episode-1?token=redacted&expires=1999999999') {
  return `<div wire:snapshot="&quot;video_url&quot;:&quot;${playerUrl.replace(/\//g, '\\/').replace(/&/g, '&amp;')}&quot;"></div>`;
}
function animeVideoRow(overrides = {}) {
  return {
    id: 4249357, server: 'Server AN', video_name: 'Server Anime3rb', useragent: 'Authorized source UA',
    link: animeEpisodeUrl(), status: 1, lang: 'ar', ...overrides
  };
}
function animeEpisodeRoutes(row, parent = {}) {
  return { 'series/season/301': { episodes: [{ id: 401, episode_number: 1, active: 1, enable_stream: 1, videos: [row], ...parent }] } };
}
function plain(value) { return JSON.parse(JSON.stringify(value)); }
function rejectsCode(promise, code) { return assert.rejects(promise, cause => cause && cause.code === code); }

const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

test('manifest exposes the seven home catalogs and compatible discovery/search types', () => {
  assert.equal(manifest.version, VERSION);
  assert.equal(scraper.version, VERSION);
  assert.equal(scraper.apiVersion, 2);
  assert.deepEqual(scraper.catalogs.filter(row => row.capabilities.includes('home')).map(row => row.id), [
    'latest-movies', 'top-rated-movies', 'most-viewed-movies', 'latest-series', 'top-rated-series', 'most-viewed-series', 'latest-anime'
  ]);
  assert.equal(scraper.catalogs.find(row => row.id === 'discover-anime').discoverType, 'series');
  assert.equal(scraper.catalogs.find(row => row.id === 'latest-anime').type, 'series');
  assert.equal(scraper.catalogs.find(row => row.id === 'discover-anime').type, 'series');
  assert.deepEqual(scraper.catalogs.find(row => row.id === 'discover-anime').discoverCategory, { id: 'anime', label: 'الأنمي' });
  assert.deepEqual(scraper.catalogs.find(row => row.id === 'discover-anime').filters.map(row => row.key), ['network_id', 'year', 'sort']);
  assert.equal(scraper.catalogs.find(row => row.id === 'discover-anime').discoverCategory.id, 'anime');
  assert.deepEqual(scraper.catalogs.find(row => row.id === 'discover-series').discoverCategory, { id: 'series', label: 'المسلسلات' });
  for (const id of ['discover-movies', 'discover-series']) {
    const catalog = scraper.catalogs.find(row => row.id === id);
    assert.deepEqual(catalog.filters.map(row => row.key), ['network_id', 'genre_id', 'year', 'sort']);
    assert.deepEqual(catalog.filters.find(row => row.key === 'sort').options.map(option => option.value), ['created', 'createddes', 'toprated', 'view']);
    assert.ok(!catalog.filters.some(row => row.key === 'browse_mode'));
  }
  assert.deepEqual(scraper.catalogs.find(row => row.id === 'discover-anime').filters.find(row => row.key === 'sort').options.map(row => row.value), ['created', 'createddes', 'toprated', 'view']);
  assert.deepEqual(scraper.searchGroups.map(group => group.id), ['movies', 'series', 'anime']);
  assert.equal(scraper.searchGroups.find(group => group.id === 'anime').displayType, 'series');
  for (const name of ['getHome', 'getCatalog', 'getCatalogFilters', 'search', 'getDetails', 'getStreams', 'resolveStreamOption']) assert.equal(typeof loadPlugin().plugin[name], 'function');
});

test('catalog mapping preserves source metadata, namespaced IDs and pagination', async () => {
  const fixturePage = fixture('movies-page.json');
  const { plugin } = loadPlugin({ 'movies/latestadded?page=1': fixturePage, 'movies/latestadded?page=2': page([{ id: 103, type: 'movie', title: 'ثالث' }], 2, 2) });
  const first = await plugin.getCatalog({ catalogId: 'latest-movies', type: 'movie' });
  assert.equal(first.items.length, 2);
  assert.equal(first.items[0].nativeId, 'egywatch:movie:101');
  assert.equal(first.items[0].originalTitle, 'Sample Film');
  assert.equal(first.items[0].externalIds.tmdb, '550');
  assert.equal(first.items[0].externalIds.imdb, undefined);
  assert.equal(first.items[0].year, 2025);
  assert.deepEqual(plain(first.items[0].genres), ['دراما']);
  assert.deepEqual(plain(first.page), { hasMore: true, nextCursor: '2', total: 3 });
  const second = await plugin.getCatalog({ catalogId: 'latest-movies', type: 'movie', cursor: first.page.nextCursor });
  assert.equal(second.items[0].nativeId, 'egywatch:movie:103');
  assert.equal(second.page.hasMore, false);
});

test('catalog cursor remains stable when the API omits current_page', async () => {
  const { plugin } = loadPlugin({
    'movies/latestadded?page=1': { last_page: 3, data: [{ id: 1, title: 'أ' }] },
    'movies/latestadded?page=2': { last_page: 3, data: [{ id: 2, title: 'ب' }] }
  });
  const second = await plugin.getCatalog({ catalogId: 'latest-movies', cursor: '2' });
  assert.equal(second.page.nextCursor, '3');
  assert.equal(second.items[0].nativeId, 'egywatch:movie:2');
});

test('home returns only the seven media catalogs in declared order', async () => {
  const routes = {};
  for (const row of scraper.catalogs.filter(item => item.capabilities.includes('home'))) {
    const definition = row.id === 'latest-movies' ? 'movies/latestadded' :
      row.id === 'top-rated-movies' ? 'movies/byrating' : row.id === 'most-viewed-movies' ? 'movies/byviews' :
      row.id === 'latest-series' ? 'series/latestadded' : row.id === 'top-rated-series' ? 'series/byrating' :
      row.id === 'most-viewed-series' ? 'series/byviews' : 'networks/media/show/7869-vide-created-vide-anime';
    const type = row.id === 'latest-anime' ? 'series' : row.type;
    routes[`${definition}?page=1`] = page([{ id: Object.keys(routes).length + 1, title: row.title, type }]);
  }
  const { plugin, calls } = loadPlugin(routes);
  const home = await plugin.getHome();
  assert.deepEqual(plain(home.sections.map(section => section.id)), scraper.catalogs.filter(row => row.capabilities.includes('home')).map(row => row.id));
  assert.equal(home.sections.length, 7);
  assert.equal(calls.length, 7);
  assert.ok(home.sections.every(section => section.items.length === 1));
  for (const section of home.sections) {
    const descriptor = scraper.catalogs.find(row => row.id === section.id);
    assert.ok(section.items.every(item => item.type === descriptor.type), `${section.id} items must match the API v2 catalog type`);
  }
  assert.ok(calls.some(call => call.route === 'networks/media/show/7869-vide-created-vide-anime?page=1'));
  const anime = home.sections.find(section => section.id === 'latest-anime');
  const animeDescriptor = scraper.catalogs.find(row => row.id === anime.id);
  assert.equal(anime.items[0].type, animeDescriptor.type);
  assert.equal(anime.items[0].nativeId, 'egywatch:series:7');
});

test('home tolerates empty catalogs but reports total outage', async () => {
  const emptyRoutes = {};
  for (const route of ['movies/latestadded', 'movies/byrating', 'movies/byviews', 'series/latestadded', 'series/byrating', 'series/byviews', 'networks/media/show/7869-vide-created-vide-anime']) emptyRoutes[`${route}?page=1`] = page([]);
  assert.deepEqual(plain((await loadPlugin(emptyRoutes).plugin.getHome()).sections), []);
  const broken = loadPlugin(Object.fromEntries(Object.keys(emptyRoutes).map(key => [key, new Error('offline')]))).plugin;
  await rejectsCode(broken.getHome(), 'EGYWATCH_HOME_UNAVAILABLE');
});

test('home preserves pagination metadata so a 12-item first page can open all results', async () => {
  const routes = {};
  const homeCatalogs = scraper.catalogs.filter(row => row.capabilities.includes('home'));
  homeCatalogs.forEach((row, index) => {
    const route = ['movies/latestadded', 'movies/byrating', 'movies/byviews', 'series/latestadded', 'series/byrating', 'series/byviews', 'networks/media/show/7869-vide-created-vide-anime'][index];
    const itemType = row.id === 'latest-anime' ? 'series' : row.type;
    routes[`${route}?page=1`] = page(Array.from({ length: 12 }, (_, n) => ({ id: index * 100 + n + 1, type: itemType, title: `عنصر ${n + 1}` })), 1, 2);
  });
  const { plugin } = loadPlugin(routes);
  const result = await plugin.getHome();
  assert.ok(result.sections.every(section => section.items.length === 12 && section.hasMore === true && section.nextPage === '2'));
});

test('discover exposes direct dynamic filters and filters networks by native source type', async () => {
  const { plugin, calls } = loadPlugin({
    'genres/list': fixture('genres.json'),
    'networks/lists': { networks: [
      { id: 7, name: 'قناة أفلام', type: 'movie' }, { id: 8, name: 'قناة مسلسلات', type: 'serie' },
      { id: 7869, name: 'إنمي', type: 'anime' }, { id: 9262, name: 'إنمي سرفر أنمي العرب', type: 'anime' },
      { id: 9, name: 'دراما مدبلجة', type: 'modablej' }, { id: 10, name: 'أفلام أطفال', type: 'movie-kids' }
    ] }
  });
  const initial = await plugin.getCatalogFilters({ catalogId: 'discover-movies', contentType: 'movie', selectedFilters: {} });
  assert.deepEqual(plain(initial.filters.map(row => row.key)), ['network_id', 'genre_id', 'year']);
  assert.ok(initial.filters.every(row => row.dynamic === true));
  assert.deepEqual(plain(initial.filters[0].options), [{ value: '7', label: 'قناة أفلام' }]);
  const series = await plugin.getCatalogFilters({ catalogId: 'discover-series', selectedFilters: { genre_id: '18' } });
  assert.deepEqual(plain(series.filters.map(row => row.key)), ['network_id', 'genre_id', 'year']);
  assert.deepEqual(plain(series.filters[0].options), [{ value: '8', label: 'قناة مسلسلات' }]);
  assert.deepEqual(plain(series.filters[1].options), [{ value: '12', label: 'مغامرة' }, { value: '18', label: 'دراما' }]);
  const anime = await plugin.getCatalogFilters({ catalogId: 'discover-anime', contentType: 'series' });
  assert.deepEqual(plain(anime.filters.map(row => row.key)), ['network_id', 'year']);
  assert.deepEqual(plain(anime.filters[0].options), [
    { value: '7869', label: 'إنمي' }, { value: '9262', label: 'إنمي سرفر أنمي العرب' }
  ]);
  assert.equal(anime.filters[1].options[0].value, String(new Date().getFullYear()));
  assert.equal(anime.filters[1].options.at(-1).value, '1900');
  await rejectsCode(plugin.getCatalogFilters({ catalogId: 'discover-anime', contentType: 'anime' }), 'EGYWATCH_CATALOG_TYPE_MISMATCH');
  assert.deepEqual(calls.map(call => call.route), ['networks/lists', 'genres/list', 'networks/lists', 'genres/list', 'networks/lists']);
});

test('dynamic filter responses match declarations across catalog switches, restored selections and retry', async () => {
  const { plugin } = loadPlugin({
    'genres/list': fixture('genres.json'),
    'networks/lists': { networks: [{ id: 7869, name: 'إنمي', type: 'anime' }, { id: 4, name: 'أ', type: 'movie' }, { id: 5, name: 'ب', type: 'serie' }] }
  });
  const requests = [
    ['discover-movies', {}],
    ['discover-movies', { genre_id: '18', year: '2024', sort: 'created' }],
    ['discover-series', { network_id: '5', year: '2023', sort: 'view' }],
    ['discover-anime', {}],
    ['discover-anime', { network_id: '7869', year: '2024', sort: 'created' }],
    // Repeated calls model leaving Discover and restoring the same selections, then retrying.
    ['discover-series', { genre_id: '18' }],
    ['discover-anime', { network_id: '7869', year: '2024' }]
  ];
  for (const [catalogId, selectedFilters] of requests) {
    const catalog = scraper.catalogs.find(row => row.id === catalogId);
    const result = await plugin.getCatalogFilters({ catalogId, contentType: catalog.type, selectedFilters });
    assert.equal(result.catalogId, catalogId);
    for (const filter of plain(result.filters)) {
      const declared = catalog.filters.find(row => row.key === filter.key);
      assert.ok(declared, `${catalogId}: undeclared filter ${filter.key}`);
      assert.equal(declared.dynamic, true, `${catalogId}: ${filter.key} must be declared dynamic`);
      assert.equal(filter.dynamic, true);
      assert.equal(filter.kind, 'select');
      assert.ok(Array.isArray(filter.options));
      assert.ok(filter.options.every(option => typeof option.value === 'string' && typeof option.label === 'string'));
    }
    assert.ok(!result.filters.some(row => row.key === 'browse_mode' || row.key === 'sort'));
  }
});

test('anime catalog defaults to source network 7869 and preserves series operational identity across pagination', async () => {
  const animePage1 = page([{ id: 20109, type: 'serie', name: 'One Piece', subtitle: 'إنمي : سرفر أنمي العرب' }], 1, 290);
  const animePage2 = page([{ id: 20108, type: 'serie', name: 'Naruto', subtitle: 'إنمي : سرفر أنمي العرب' }], 2, 290);
  const { plugin, calls } = loadPlugin({
    'networks/media/show/7869?page=1': animePage1,
    'networks/media/show/7869?page=2': animePage2,
    'series/show/20109': { id: 20109, type: 'series', name: 'One Piece', seasons: [] }
  });
  const first = await plugin.getCatalog({ catalogId: 'discover-anime', type: 'series' });
  assert.equal(first.items[0].type, 'series');
  assert.equal(first.items[0].nativeId, 'egywatch:series:20109');
  assert.equal(first.items[0].type, scraper.catalogs.find(row => row.id === 'discover-anime').type);
  assert.deepEqual(plain(first.page), { hasMore: true, nextCursor: '2', total: 1 });
  const second = await plugin.getCatalog({ catalogId: 'discover-anime', cursor: first.page.nextCursor });
  assert.equal(second.items[0].nativeId, 'egywatch:series:20108');
  const details = await plugin.getDetails({ id: first.items[0].nativeId });
  assert.equal(details.type, 'series');
  assert.deepEqual(calls.map(call => call.route), ['networks/media/show/7869?page=1', 'networks/media/show/7869?page=2', 'series/show/20109']);
});

test('anime library cards satisfy the host v2 type contract and remain detail-navigable', async () => {
  const { plugin } = loadPlugin({
    'networks/media/show/7869-vide-created-vide-anime?page=1': page([
      { id: 20109, type: 'serie', name: 'One Piece' }
    ]),
    'networks/media/show/7869?page=1': page([
      { id: 20109, type: 'serie', name: 'One Piece' }
    ]),
    'series/show/20109': { id: 20109, type: 'series', name: 'One Piece', seasons: [] }
  });
  const home = await plugin.getHome();
  const animeSection = home.sections.find(section => section.id === 'latest-anime');
  const homeDescriptor = scraper.catalogs.find(row => row.id === 'latest-anime');
  assert.equal(animeSection.items[0].type, homeDescriptor.type);
  assert.equal(animeSection.items[0].nativeId, 'egywatch:series:20109');

  const catalog = await plugin.getCatalog({ catalogId: 'discover-anime', type: 'series' });
  const discoverDescriptor = scraper.catalogs.find(row => row.id === 'discover-anime');
  assert.equal(catalog.items[0].type, discoverDescriptor.type);
  assert.equal(catalog.items[0].nativeId, 'egywatch:series:20109');
  const details = await plugin.getDetails({ id: catalog.items[0].nativeId });
  assert.equal(details.type, 'series');
  assert.equal(details.nativeId, 'egywatch:series:20109');
});

test('movies and series use complete libraries by default and compose all supported native filters', async () => {
  const result = page([{ id: 9, title: 'شبكة/نوع' }]);
  const { plugin, calls } = loadPlugin({
    'genres/movies/all?page=1': result,
    'genres/series/all?page=1': result,
    'networks/media/show/vide-2024-vide-vide-movie?page=1': result,
    'networks/media/show/vide-vide-created-vide-movie?page=1': result,
    'networks/media/show/55-2024-createddes-18-movie?page=1': result,
    'networks/media/show/55-vide-vide-vide-movie?page=1': result,
    'networks/media/show/vide-vide-vide-28-movie?page=1': result,
    'networks/media/show/vide-vide-toprated-18-serie?page=1': result,
    'networks/media/show/vide-vide-view-vide-serie?page=1': result
  });
  await plugin.getCatalog({ catalogId: 'discover-movies' });
  await plugin.getCatalog({ catalogId: 'discover-series' });
  await plugin.getCatalog({ catalogId: 'discover-movies', filters: { year: '2024' } });
  await plugin.getCatalog({ catalogId: 'discover-movies', filters: { network_id: '55', genre_id: '18', year: '2024', sort: 'createddes' } });
  await plugin.getCatalog({ catalogId: 'discover-movies', filters: { sort: 'created' } });
  await plugin.getCatalog({ catalogId: 'discover-movies', filters: { network_id: '55' } });
  await plugin.getCatalog({ catalogId: 'discover-movies', filters: { genre_id: '28' } });
  await plugin.getCatalog({ catalogId: 'discover-series', filters: { genre_id: '18', sort: 'toprated' } });
  await plugin.getCatalog({ catalogId: 'discover-series', filters: { sort: 'view' } });
  assert.deepEqual(calls.map(call => call.route), [
    'genres/movies/all?page=1', 'genres/series/all?page=1',
    'networks/media/show/vide-2024-vide-vide-movie?page=1', 'networks/media/show/55-2024-createddes-18-movie?page=1', 'networks/media/show/vide-vide-created-vide-movie?page=1',
    'networks/media/show/55-vide-vide-vide-movie?page=1', 'networks/media/show/vide-vide-vide-28-movie?page=1',
    'networks/media/show/vide-vide-toprated-18-serie?page=1', 'networks/media/show/vide-vide-view-vide-serie?page=1'
  ]);
  await rejectsCode(plugin.getCatalog({ catalogId: 'discover-movies', filters: { browse_mode: 'genre' } }), 'EGYWATCH_INVALID_FILTER');
  await rejectsCode(plugin.getCatalog({ catalogId: 'discover-movies', filters: { year: '1800' } }), 'EGYWATCH_INVALID_FILTER');
  await rejectsCode(plugin.getCatalog({ catalogId: 'discover-anime', filters: { genre_id: '18' } }), 'EGYWATCH_INVALID_FILTER');
  const anime = loadPlugin({ 'networks/media/show/7869-2024-created-vide-anime?page=1': result });
  await anime.plugin.getCatalog({ catalogId: 'discover-anime', filters: { network_id: '7869', year: '2024', sort: 'created' } });
  assert.equal(anime.calls[0].route, 'networks/media/show/7869-2024-created-vide-anime?page=1');
});

test('search maps Arabic and English queries into the requested typed group', async () => {
  const { plugin, calls } = loadPlugin({
    'search/%D9%88%D9%86%20%D8%A8%D9%8A%D8%B3': { search: [
      { id: 1, type: 'movie', title: 'ون بيس فيلم' }, { id: 2, type: 'anime', title: 'ون بيس' }, { id: 3, type: 'series', title: 'ون بيس مسلسل' }
    ] },
    'search/one%20piece': { search: [{ id: 4, type: 'anime', name: 'One Piece' }] }
  });
  const ar = await plugin.search({ groupId: 'anime', query: 'ون بيس' });
  const en = await plugin.search({ groupId: 'anime', query: 'one piece' });
  assert.deepEqual(plain(ar.items.map(item => item.nativeId)), ['egywatch:anime:2']);
  assert.equal(en.items[0].title, 'One Piece');
  assert.deepEqual(calls.map(call => call.route), ['search/%D9%88%D9%86%20%D8%A8%D9%8A%D8%B3', 'search/one%20piece']);
  await rejectsCode(plugin.search({ groupId: 'movies', query: '  ' }), 'EGYWATCH_INVALID_SEARCH');
});

test('One Piece imports keep trusted TMDB ids but reject conflicting or uncorroborated IMDb ids', () => {
  const { plugin } = loadPlugin();
  const imported = fixture('one-piece-regressions.json');
  const longSeries = plugin.__test.mapMedia(imported.longSeriesDetail);
  const special = plugin.__test.mapMedia(imported.specialWithoutTmdb);
  const film = plugin.__test.mapMedia(imported.animeFilm);
  assert.equal(longSeries.nativeId, 'egywatch:series:20109');
  assert.deepEqual(plain(longSeries.externalIds), { tmdb: '37854' });
  assert.equal(special.nativeId, 'egywatch:series:16041');
  assert.equal(special.externalIds, undefined);
  assert.equal(longSeries.originalTitle, 'One Piece');
  assert.ok(longSeries.alternateTitles.includes('OP'));
  assert.ok(longSeries.alternateTitles.includes('وان بيس'));
  assert.deepEqual(plain(film.externalIds), { tmdb: '900667' });
  assert.equal(film.type, 'movie');
});

test('ordinary standalone IMDb ids remain available when source provenance is not an anime import', () => {
  const { plugin } = loadPlugin();
  const mapped = plugin.__test.mapMedia({ id: 91, type: 'Serie', title: 'Drama', original_name: 'Drama', imdb_external_id: 'tt1234567' });
  assert.deepEqual(plain(mapped.externalIds), { imdb: 'tt1234567' });
});

test('details map movie metadata without inventing external identifiers', async () => {
  const detail = fixture('movie-detail.json');
  const { plugin } = loadPlugin({ 'media/detail/101': detail });
  const result = await plugin.getDetails({ id: 'egywatch:movie:101' });
  assert.equal(result.nativeId, 'egywatch:movie:101');
  assert.equal(result.type, 'movie');
  assert.equal(result.hasParentStreams, true);
  assert.equal(result.runtime, 113);
  assert.equal(result.originalTitle, 'Sample Film');
  assert.deepEqual(plain(result.episodes), []);
  assert.deepEqual(result.externalIds, undefined);
});

test('flat details response matches the Yume Plugin API v2 host parser contract', async () => {
  const { plugin } = loadPlugin({ 'media/detail/101': fixture('movie-detail.json') });
  const result = await plugin.getDetails({ id: 'egywatch:movie:101' });
  // PluginActionResponseParser accepts root as the item when `item` is absent,
  // reads runtime/hasParentStreams from that object, and episodes from root.
  assert.equal(result.item, undefined);
  for (const key of ['pluginId', 'nativeId', 'type', 'runtime', 'hasParentStreams', 'episodes']) {
    assert.ok(Object.hasOwn(result, key), `host contract field ${key}`);
  }
  assert.equal(result.pluginId, 'egywatch');
  assert.equal(result.nativeId, 'egywatch:movie:101');
  assert.equal(result.type, 'movie');
  assert.equal(result.runtime, 113);
  assert.equal(result.hasParentStreams, true);
  assert.deepEqual(plain(result.episodes), []);
});

test('mapping accepts the live API rating and genre field variants without guessing IDs', () => {
  const { plugin } = loadPlugin();
  const mapped = plugin.__test.mapMedia({ id: 77, type: 'movie', title: 'عمل', rating: '7.4', genres: ['دراما', { name: 'إثارة' }] });
  assert.equal(mapped.rating, 7.4);
  assert.deepEqual(plain(mapped.genres), ['دراما', 'إثارة']);
  assert.equal(mapped.externalIds, undefined);
});

test('series episode mapping uses collision-safe work/season/episode IDs and stable order', async () => {
  const detail = fixture('series-detail.json');
  const season = fixture('series-season.json');
  const { plugin, calls } = loadPlugin({
    'series/show/201': detail,
    'series/season/301': season
  });
  const result = await plugin.getDetails({ id: 'egywatch:series:201' });
  assert.deepEqual(plain(result.episodes.map(row => row.nativeId)), ['egywatch:episode:series:201:301:401', 'egywatch:episode:series:201:301:402']);
  assert.deepEqual(plain(result.episodes.map(row => row.episode)), [1, 2]);
  assert.equal(result.episodes[0].thumbnail, 'https://gateway.egywatch.live/images/episode.jpg');
  assert.equal(result.episodes[0].externalIds, undefined);
  assert.equal(result.hasParentStreams, false);
  assert.deepEqual(plain(calls.map(call => call.route)), ['series/show/201', 'series/season/301']);
});

test('details sort unordered seasons and deduplicate repeated season records without changing episode IDs', async () => {
  const detail = {
    id: 201, type: 'series', title: 'عمل', seasons: [
      { id: 302, season_number: 2 }, { id: 301, season_number: 1 }, { id: 301, season_number: 1 }
    ]
  };
  const { plugin, calls } = loadPlugin({
    'series/show/201': detail,
    'series/season/301': { episodes: [{ id: 401, episode_number: 1, name: 'أولى' }] },
    'series/season/302': { episodes: [{ id: 402, episode_number: 1, name: 'ثانية' }] }
  });
  const result = await plugin.getDetails({ id: 'egywatch:series:201' });
  assert.deepEqual(plain(result.episodes.map(row => row.nativeId)), [
    'egywatch:episode:series:201:301:401', 'egywatch:episode:series:201:302:402'
  ]);
  assert.deepEqual(plain(result.episodes.map(row => row.season)), [1, 2]);
  assert.equal(calls.filter(call => call.route.startsWith('series/season/')).length, 2);
  assert.equal(calls.filter(call => call.route.startsWith('series/seasonspaginate/')).length, 0);
});

test('series details use one complete full-season request before considering pagination', async () => {
  const { plugin, calls } = loadPlugin({
    'series/show/201': fixture('series-detail.json'),
    'series/season/301': fixture('series-season.json')
  });
  const result = await plugin.getDetails({ id: 'egywatch:series:201' });
  assert.equal(result.episodes.length, 2);
  assert.deepEqual(plain(calls.map(call => call.route)), ['series/show/201', 'series/season/301']);
});

test('series season falls back to complete paginated data when full-season route is unavailable', async () => {
  const { plugin, calls } = loadPlugin({
    'series/show/201': fixture('series-detail.json'),
    'series/season/301': { __http: true, status: 404, body: { error: 'not found' } },
    'series/seasonspaginate/301?page=1': page([{ id: 401, episode_number: 1 }])
  });
  const result = await plugin.getDetails({ id: 'egywatch:series:201' });
  assert.equal(result.episodes.length, 1);
  assert.deepEqual(plain(calls.map(call => call.route)), ['series/show/201', 'series/season/301', 'series/seasonspaginate/301?page=1']);
});

test('series season rejects malformed, duplicate-id, or truncated full responses and recovers via paginator', async () => {
  const badFullSeasons = [
    { episodes: [{ episode_number: 1 }] },
    { episodes: [{ id: 401 }, { id: 401 }] },
    { __http: true, body: '{"episodes":[{"id":401}]}\n...[truncated]' }
  ];
  for (const badSeason of badFullSeasons) {
    const { plugin, calls } = loadPlugin({
      'series/show/201': fixture('series-detail.json'),
      'series/season/301': badSeason,
      'series/seasonspaginate/301?page=1': page([{ id: 402, episode_number: 1 }])
    });
    const result = await plugin.getDetails({ id: 'egywatch:series:201' });
    assert.equal(result.episodes[0].nativeId, 'egywatch:episode:series:201:301:402');
    assert.equal(calls.filter(call => call.route === 'series/seasonspaginate/301?page=1').length, 1);
  }
});

test('series season requests remain bounded to two concurrent seasons', async () => {
  let active = 0;
  let maximum = 0;
  const routes = { 'series/show/201': { id: 201, type: 'series', title: 'عمل', seasons: [301, 302, 303, 304].map(id => ({ id })) } };
  for (const id of [301, 302, 303, 304]) routes[`series/season/${id}`] = async () => {
    active += 1;
    maximum = Math.max(maximum, active);
    await new Promise(resolve => setTimeout(resolve, 5));
    active -= 1;
    return response({ episodes: [{ id: id + 1000, episode_number: 1 }] });
  };
  await loadPlugin(routes).plugin.getDetails({ id: 'egywatch:series:201' });
  assert.equal(maximum, 2);
});

test('anime season details follow API pagination and retain source episode IDs', async () => {
  const { plugin, calls } = loadPlugin({
    'animes/show/501': fixture('anime-detail.json'),
    'animes/seasons/601?page=1': fixture('anime-season-page-1.json'),
    'animes/seasons/601?page=2': fixture('anime-season-page-2.json')
  });
  const result = await plugin.getDetails({ id: 'egywatch:anime:501' });
  assert.deepEqual(plain(result.episodes.map(row => row.nativeId)), ['egywatch:episode:anime:501:601:701', 'egywatch:episode:anime:501:601:702']);
  assert.deepEqual(plain(result.episodes.map(row => row.episode)), [1, 2]);
  assert.deepEqual(plain(calls.map(call => call.route)), ['animes/show/501', 'animes/seasons/601?page=1', 'animes/seasons/601?page=2']);
});

test('getStreams exposes only permitted playback options, with no signed URL in opaque token', async () => {
  const movie = fixture('movie-detail.json');
  const { plugin, calls } = loadPlugin({ 'media/detail/101': movie });
  const result = await plugin.getStreams({ id: 'egywatch:movie:101' });
  assert.equal(result.options.length, 1);
  assert.equal(result.options[0].title, 'سيرفر 1');
  assert.equal(result.options[0].token, 'eyw1:movie:101:9001');
  assert.equal(result.options[0].token.includes('media.example'), false);
  assert.deepEqual(plain(result.streams), []);
  assert.deepEqual(plain(calls.map(call => call.route)), ['media/detail/101']);
});

test('explicit disabled streaming flag suppresses options', async () => {
  const movie = { id: 1, type: 'movie', title: 'غير متاح', enable_stream: 0, videos: [{ id: 2, link: 'https://media.example.invalid/a.mp4', status: 1 }] };
  const { plugin } = loadPlugin({ 'media/detail/1': movie });
  assert.deepEqual(plain((await plugin.getStreams({ id: 'egywatch:movie:1' })).options), []);
});

test('resolve re-fetches the selected row and forwards safe headers and format to the central engine', async () => {
  const movie = fixture('movie-detail.json');
  const { plugin, extractionCalls } = loadPlugin({ 'media/detail/101': movie }, {
    extractor: async request => JSON.stringify({ streams: [{ url: request.url, type: 'MP4', headers: request.headers, quality: '1080p' }] })
  });
  const options = await plugin.getStreams({ id: 'egywatch:movie:101' });
  const resolved = await plugin.resolveStreamOption({ id: 'egywatch:movie:101', token: options.options[0].token });
  assert.equal(resolved.streams.length, 1);
  assert.equal(resolved.streams[0].url, 'https://media.example.invalid/movie.mp4');
  assert.equal(resolved.streams[0].headers.Referer, 'https://player.example.invalid/');
  assert.equal(resolved.streams[0].type, 'mp4');
  assert.equal(resolved.streams[0].quality, '1080p');
  assert.equal(resolved.streams[0].subtitles[0].language, 'ar');
  assert.equal(extractionCalls.length, 1);
  assert.equal(extractionCalls[0].url, 'https://media.example.invalid/movie.mp4');
  assert.equal(extractionCalls[0].referrer, 'https://player.example.invalid/');
  assert.equal(extractionCalls[0].sourceId, 'row:9001');
  assert.equal(typeof extractionCalls[0].sourceName, 'string');
});

test('episode stream resolution refetches the exact season and verifies returned media through Yume extractor', async () => {
  const routes = {
    'series/season/301': fixture('series-season.json')
  };
  const { plugin, extractionCalls } = loadPlugin(routes, {
    extractor: async request => JSON.stringify({ streams: [{ url: 'https://cdn.example.invalid/verified.mp4', type: 'MP4', headers: request.headers }] })
  });
  const resolved = await plugin.resolveStreamOption({
    id: 'egywatch:episode:series:201:301:401', token: 'eyw1:series:201:301:401:7001'
  });
  assert.equal(resolved.streams[0].url, 'https://cdn.example.invalid/verified.mp4');
  assert.equal(resolved.streams[0].type, 'mp4');
  assert.equal(extractionCalls.length, 1);
  assert.equal(extractionCalls[0].scopeId, 'egywatch');
  assert.equal(extractionCalls[0].url, 'https://media.example.invalid/episode.mp4');
  assert.deepEqual(plain(extractionCalls[0].headers), { 'User-Agent': 'Test Player' });
  assert.equal(resolved.streams[0].headers['User-Agent'], 'Test Player');
});

test('selected MP4, HLS and supported embed URLs are all verified and only verified media is returned', async () => {
  const sources = [
    { id: 1, link: 'https://media.example.invalid/movie.mp4', status: 1 },
    { id: 2, link: 'https://media.example.invalid/master.m3u8', hls: 1, status: 1 },
    { id: 3, link: 'https://embed.example.invalid/watch/3', embed: 1, status: 1 }
  ];
  const detail = { id: 77, type: 'movie', title: 'فيلم', enable_stream: 1, videos: sources };
  const { plugin, extractionCalls } = loadPlugin({ 'media/detail/77': detail }, {
    extractor: async request => {
      const index = extractionCalls.length - 1;
      const type = ['MP4', 'HLS', 'DASH'][index];
      const url = ['https://cdn.example.invalid/verified.mp4', 'https://cdn.example.invalid/verified.m3u8', 'https://cdn.example.invalid/verified.mpd'][index];
      return JSON.stringify({ streams: [{ url, type, quality: '720p', headers: { Referer: request.url } }] });
    }
  });
  const options = await plugin.getStreams({ id: 'egywatch:movie:77' });
  assert.equal(options.options.length, 3);
  const resolved = [];
  for (const option of options.options) {
    const result = await plugin.resolveStreamOption({ id: 'egywatch:movie:77', token: option.token });
    resolved.push(result.streams[0]);
  }
  assert.deepEqual(plain(resolved.map(stream => stream.type)), ['mp4', 'hls', 'dash']);
  assert.deepEqual(plain(extractionCalls.map(request => request.url)), sources.map(row => row.link));
  assert.ok(resolved.every(stream => stream.url.includes('cdn.example.invalid/verified')));
});

test('an HTTPS source is not returned as playable when the extractor verifies no media', async () => {
  const { plugin } = loadPlugin({
    'media/detail/88': { id: 88, type: 'movie', title: 'رابط غير صالح', videos: [{ id: 9, link: 'https://embed.example.invalid/watch/9', embed: 1, status: 1 }] }
  }, { extractor: async () => JSON.stringify({ streams: [], errorCode: 'NO_MEDIA_CANDIDATES' }) });
  const listing = await plugin.getStreams({ id: 'egywatch:movie:88' });
  await rejectsCode(plugin.resolveStreamOption({ id: 'egywatch:movie:88', token: listing.options[0].token }), 'EGYWATCH_NO_PLAYABLE_STREAM');
});

test('missing central extractor never falls back to returning an embed URL as playable', async () => {
  const { plugin } = loadPlugin({
    'media/detail/89': { id: 89, type: 'movie', title: 'تضمين', videos: [{ id: 10, link: 'https://embed.example.invalid/watch/10', embed: 1, status: 1 }] }
  });
  const listing = await plugin.getStreams({ id: 'egywatch:movie:89' });
  await rejectsCode(plugin.resolveStreamOption({ id: 'egywatch:movie:89', token: listing.options[0].token }), 'EGYWATCH_EXTRACTOR_UNAVAILABLE');
});

test('verified output headers are authoritative and source referrers are not re-added after host scoping', async () => {
  const { plugin } = loadPlugin({
    'media/detail/90': { id: 90, type: 'movie', title: 'إحالة', videos: [{ id: 11, link: 'https://embed.example.invalid/watch/11', embed: 1, header: { Referer: 'https://player.example.invalid/' }, status: 1 }] }
  }, { extractor: async () => JSON.stringify({ streams: [{ url: 'https://cdn.example.invalid/verified.mp4', type: 'MP4', headers: {} }] }) });
  const listing = await plugin.getStreams({ id: 'egywatch:movie:90' });
  const resolved = await plugin.resolveStreamOption({ id: 'egywatch:movie:90', token: listing.options[0].token });
  assert.deepEqual(plain(resolved.streams[0].headers), {});
});

test('stream selection rejects tokens from another episode or removed server', async () => {
  const { plugin } = loadPlugin({
    'series/season/301': fixture('series-season.json')
  });
  await rejectsCode(plugin.resolveStreamOption({ id: 'egywatch:episode:series:201:301:401', token: 'eyw1:series:201:301:402:7002' }), 'EGYWATCH_STREAM_TOKEN_MISMATCH');
  await rejectsCode(plugin.resolveStreamOption({ id: 'egywatch:episode:series:201:301:401', token: 'eyw1:series:201:301:401:7999' }), 'EGYWATCH_SERVER_UNAVAILABLE');
});

test('URL validation rejects unsafe protocols, credentials, ports, malformed hosts and control input', () => {
  const { plugin } = loadPlugin();
  const check = plugin.__test.safePublicUrl;
  for (const value of [
    'javascript:alert(1)', 'http://example.invalid/a', 'http://user:pass@example.invalid/a', 'https://example.invalid:444/a',
    'https://example..invalid/a', 'https://example.invalid:99999/a', 'https://example.invalid\\@evil.invalid/a',
    'https://example.invalid/a\n'
  ]) assert.equal(check(value), null, value);
  assert.equal(check('https://media.example.invalid/movie.mp4'), 'https://media.example.invalid/movie.mp4');
});

test('legacy TMDB image URLs are upgraded only for the known image host', () => {
  const { plugin } = loadPlugin();
  assert.equal(plugin.__test.imageUrl('http://image.tmdb.org/t/p/w500/poster.jpg'), 'https://image.tmdb.org/t/p/w500/poster.jpg');
  assert.equal(plugin.__test.imageUrl('http://other.example.invalid/poster.jpg'), null);
});

test('API request uses only the public JSON contract and falls back on server errors', async () => {
  const { plugin, calls } = loadPlugin({
    'movies/latestadded?page=1': () => response('not-json'),
  });
  // The route response is validated as JSON, so this branch deliberately checks a bad body.
  await rejectsCode(plugin.getCatalog({ catalogId: 'latest-movies' }), 'EGYWATCH_JSON_INVALID');
  const fallback = loadPlugin({
    'movies/latestadded?page=1': { __http: true, status: 503, body: { error: 'temporary' } }
  });
  // Both API hosts fail; the request remains bounded to the configured pair.
  await rejectsCode(fallback.plugin.getCatalog({ catalogId: 'latest-movies' }), 'EGYWATCH_HTTP_503');
  assert.equal(fallback.calls.length, 2);
  assert.ok(calls.every(call => call.init.method === 'GET' && call.init.headers.Accept === 'application/json'));
});

test('invalid JSON, HTML responses, and oversized response bodies are rejected', async () => {
  const invalid = loadPlugin({ 'movies/latestadded?page=1': { __http: true, body: '{bad' } }).plugin;
  await rejectsCode(invalid.getCatalog({ catalogId: 'latest-movies' }), 'EGYWATCH_JSON_INVALID');
  const html = loadPlugin({ 'movies/latestadded?page=1': { __http: true, body: '<html>blocked</html>', contentType: 'text/html' } }).plugin;
  await rejectsCode(html.getCatalog({ catalogId: 'latest-movies' }), 'EGYWATCH_RESPONSE_NOT_JSON');
  const large = loadPlugin({ 'movies/latestadded?page=1': { __http: true, body: ' '.repeat(2 * 1024 * 1024 + 1) } }).plugin;
  await rejectsCode(large.getCatalog({ catalogId: 'latest-movies' }), 'EGYWATCH_RESPONSE_LIMIT');
});

test('Anime3rb recognition requires the exact HTTPS host and episode path', () => {
  const { plugin } = loadPlugin();
  const check = plugin.__test.anime3rbEpisodePageUrl;
  assert.equal(check(animeEpisodeUrl()), animeEpisodeUrl());
  for (const url of [
    'http://anime3rb.com/episode/one-piece/1',
    'https://anime3rb.com.evil.example/episode/one-piece/1',
    'https://evil-anime3rb.com/episode/one-piece/1',
    'https://sub.anime3rb.com/episode/one-piece/1',
    'https://anime3rb.com/titles/one-piece',
    'https://anime3rb.com/episode/one-piece/%2e%2e'
  ]) assert.equal(check(url), '', url);
  assert.equal(plugin.__test.isAnime3rbHostUrl('https://anime3rb.com.evil.example/episode/one-piece/1'), false);
});

test('selected Server AN prepares the authorized player URL only after selection and reuses the Egywatch bridge scope', async () => {
  const pageUrl = animeEpisodeUrl();
  const playerUrl = 'https://video.vid3rb.com/player/episode-1?token=redacted&expires=1999999999';
  const row = animeVideoRow({ id: 4249357, link: pageUrl });
  const routes = animeEpisodeRoutes(row, { subtitles: [{ url: 'https://subtitles.example.invalid/one-piece.srt', lang: 'ar' }] });
  const { plugin, calls, extractionCalls } = loadPlugin(routes, {
    pages: { [pageUrl]: { __http: true, body: animeEpisodePage(playerUrl), contentType: 'text/html; charset=utf-8' } },
    extractor: async request => JSON.stringify({ streams: [{
      url: 'https://media.example.invalid/verified.mp4', type: 'MP4', quality: '1080p', headers: request.headers
    }] })
  });
  const listing = await plugin.getStreams({ id: 'egywatch:episode:series:201:301:401' });
  assert.equal(listing.options.length, 1);
  assert.equal(calls.length, 1, 'listing servers must not fetch the Anime3rb episode page');
  const result = await plugin.resolveStreamOption({ id: 'egywatch:episode:series:201:301:401', token: listing.options[0].token });
  assert.equal(calls.filter(call => call.route === pageUrl).length, 1);
  const pageRequest = calls.find(call => call.route === pageUrl);
  assert.equal(pageRequest.init.maxResponseBytes, 4 * 1024 * 1024);
  assert.equal(pageRequest.init.timeoutMs, 6000);
  assert.equal(extractionCalls.length, 1);
  assert.equal(extractionCalls[0].scopeId, 'egywatch');
  assert.equal(extractionCalls[0].url, playerUrl);
  assert.equal(extractionCalls[0].referrer, pageUrl);
  assert.equal(extractionCalls[0].headers.Referer, 'https://anime3rb.com/');
  assert.equal(extractionCalls[0].headers['User-Agent'], 'Authorized source UA');
  assert.equal(extractionCalls[0].timeoutMs, 20000);
  assert.equal(extractionCalls[0].perAttemptTimeoutMs, 6000);
  assert.equal(extractionCalls[0].sourceId, 'row:4249357');
  assert.equal(extractionCalls[0].sourceName, 'Server AN');
  assert.equal(result.streams[0].quality, '1080p');
  assert.equal(result.streams[0].language, 'ar');
  assert.equal(result.streams[0].subtitles[0].language, 'ar');
  assert.equal(result.streams[0].url, 'https://media.example.invalid/verified.mp4');
});

test('the published One Piece and Naruto episode-one Server AN identities both resolve through the player handoff', async () => {
  const cases = [
    { title: 'One Piece', work: 20109, season: 30852, episode: 607639, video: 4249357, slug: 'one-piece' },
    { title: 'Naruto: Shippuden', work: 20107, season: 30850, episode: 606919, video: 4248637, slug: 'naruto-shippuden' }
  ];
  for (const item of cases) {
    const pageUrl = animeEpisodeUrl(item.slug);
    const row = animeVideoRow({ id: item.video, link: pageUrl });
    const route = { [`series/season/${item.season}`]: { episodes: [{ id: item.episode, episode_number: 1, active: 1, enable_stream: 1, videos: [row] }] } };
    const { plugin, extractionCalls } = loadPlugin(route, {
      pages: { [pageUrl]: animeEpisodePage() },
      extractor: async request => JSON.stringify({ streams: [{ url: 'https://media.example.invalid/verified.mp4', type: 'MP4', quality: '720p' }] })
    });
    const identity = `egywatch:episode:series:${item.work}:${item.season}:${item.episode}`;
    const listing = await plugin.getStreams({ id: identity });
    assert.equal(listing.options.length, 1, item.title);
    await plugin.resolveStreamOption({ id: identity, token: listing.options[0].token });
    assert.equal(extractionCalls.length, 1, item.title);
    assert.equal(extractionCalls[0].scopeId, 'egywatch', item.title);
    assert.equal(extractionCalls[0].sourceId, `row:${item.video}`, item.title);
    assert.match(extractionCalls[0].url, /^https:\/\/video\.vid3rb\.com\/player\//, item.title);
  }
});

test('Anime3rb resolver rejects spoofed player hosts instead of passing them to the central extractor', async () => {
  const pageUrl = animeEpisodeUrl();
  const row = animeVideoRow({ link: pageUrl });
  const { plugin, extractionCalls } = loadPlugin(animeEpisodeRoutes(row), {
    pages: { [pageUrl]: animeEpisodePage('https://video.vid3rb.com.evil.example/player/episode-1?token=x&expires=1999999999') },
    extractor: async () => JSON.stringify({ streams: [] })
  });
  const listing = await plugin.getStreams({ id: 'egywatch:episode:series:201:301:401' });
  await rejectsCode(plugin.resolveStreamOption({ id: 'egywatch:episode:series:201:301:401', token: listing.options[0].token }), 'EGYWATCH_ANIME3RB_PLAYER_URL_MISSING');
  assert.equal(extractionCalls.length, 0);
});

test('Anime3rb preparation rejects truncated and invalid page responses without reporting playback', async () => {
  for (const [body, expectedCode] of [
    ['<html>partial</html>\n...[truncated]', 'EGYWATCH_ANIME3RB_PAGE_TRUNCATED'],
    ['<html><body>no player</body></html>', 'EGYWATCH_ANIME3RB_PLAYER_URL_MISSING']
  ]) {
    const pageUrl = animeEpisodeUrl();
    const { plugin, extractionCalls } = loadPlugin(animeEpisodeRoutes(animeVideoRow()), {
      pages: { [pageUrl]: { __http: true, body, contentType: 'text/html' } },
      extractor: async () => JSON.stringify({ streams: [{ url: 'https://media.example.invalid/false-success.mp4', type: 'MP4' }] })
    });
    const listing = await plugin.getStreams({ id: 'egywatch:episode:series:201:301:401' });
    await rejectsCode(plugin.resolveStreamOption({ id: 'egywatch:episode:series:201:301:401', token: listing.options[0].token }), expectedCode);
    assert.equal(extractionCalls.length, 0);
  }
});

test('Anime3rb page larger than its dedicated four-megabyte bound is rejected before extraction', async () => {
  const pageUrl = animeEpisodeUrl();
  const body = '<html>' + 'x'.repeat(4 * 1024 * 1024) + '</html>';
  const { plugin, calls, extractionCalls } = loadPlugin(animeEpisodeRoutes(animeVideoRow()), {
    pages: { [pageUrl]: { __http: true, body, contentType: 'text/html' } },
    extractor: async () => JSON.stringify({ streams: [{ url: 'https://media.example.invalid/false-success.mp4', type: 'MP4' }] })
  });
  const listing = await plugin.getStreams({ id: 'egywatch:episode:series:201:301:401' });
  await rejectsCode(plugin.resolveStreamOption({ id: 'egywatch:episode:series:201:301:401', token: listing.options[0].token }), 'EGYWATCH_ANIME3RB_PAGE_TOO_LARGE');
  assert.equal(calls.find(call => call.route === pageUrl).init.maxResponseBytes, 4 * 1024 * 1024);
  assert.equal(extractionCalls.length, 0);
});

test('protected Anime3rb rows remain unavailable and never trigger page or extractor requests', async () => {
  const pageUrl = animeEpisodeUrl();
  for (const protectedFlag of ['premium', 'premuim', 'linkpremuim', 'downloadonly', 'drm', 'youtubelink']) {
    const { plugin, calls, extractionCalls } = loadPlugin(animeEpisodeRoutes(animeVideoRow({ [protectedFlag]: 1 })), {
      pages: { [pageUrl]: animeEpisodePage() },
      extractor: async () => JSON.stringify({ streams: [{ url: 'https://media.example.invalid/not-allowed.mp4', type: 'MP4' }] })
    });
    const listing = await plugin.getStreams({ id: 'egywatch:episode:series:201:301:401' });
    assert.equal(listing.options.length, 0, protectedFlag);
    await rejectsCode(plugin.resolveStreamOption({ id: 'egywatch:episode:series:201:301:401', token: 'eyw1:series:201:301:401:4249357' }), 'EGYWATCH_SERVER_UNAVAILABLE');
    assert.equal(calls.some(call => call.route === pageUrl), false, protectedFlag);
    assert.equal(extractionCalls.length, 0, protectedFlag);
  }
});

test('invalid Anime3rb source paths fail clearly and other server hosts keep the existing resolver route', async () => {
  const spoofPath = 'https://anime3rb.com/players/one-piece/1';
  const { plugin, extractionCalls } = loadPlugin(animeEpisodeRoutes(animeVideoRow({ link: spoofPath })), {
    extractor: async request => JSON.stringify({ streams: [{ url: 'https://media.example.invalid/verified.mp4', type: 'MP4', headers: request.headers }] })
  });
  const listing = await plugin.getStreams({ id: 'egywatch:episode:series:201:301:401' });
  await rejectsCode(plugin.resolveStreamOption({ id: 'egywatch:episode:series:201:301:401', token: listing.options[0].token }), 'EGYWATCH_ANIME3RB_SOURCE_INVALID');
  assert.equal(extractionCalls.length, 0);

  const ordinaryRow = animeVideoRow({ id: 4249000, server: 'Server Egy', video_name: 'Server Egy', link: 'https://embed.example.invalid/watch/1' });
  const ordinary = loadPlugin(animeEpisodeRoutes(ordinaryRow), {
    extractor: async request => JSON.stringify({ streams: [{ url: 'https://media.example.invalid/egy.mp4', type: 'MP4', headers: request.headers }] })
  });
  const ordinaryListing = await ordinary.plugin.getStreams({ id: 'egywatch:episode:series:201:301:401' });
  await ordinary.plugin.resolveStreamOption({ id: 'egywatch:episode:series:201:301:401', token: ordinaryListing.options[0].token });
  assert.equal(ordinary.extractionCalls[0].url, 'https://embed.example.invalid/watch/1');
  assert.equal(ordinary.calls.some(call => call.route.startsWith('https://anime3rb.com/')), false);
});

test('requests opt into the bounded 2 MiB FetchBridge limit and detect host truncation explicitly', async () => {
  const truncated = loadPlugin({
    'movies/latestadded?page=1': { __http: true, body: '{"data":[]}' + '\n...[truncated]' }
  });
  await rejectsCode(truncated.plugin.getCatalog({ catalogId: 'latest-movies' }), 'EGYWATCH_RESPONSE_TRUNCATED');
  assert.ok(truncated.calls.every(call => call.init.maxResponseBytes === 2 * 1024 * 1024));
});

test('a full season response larger than 1 MiB is accepted and all episode ids survive', async () => {
  const count = 1180;
  const rows = Array.from({ length: count }, (_, index) => ({
    id: 700000 + index,
    episode_number: index + 1,
    name: `Episode ${index + 1}`,
    overview: 'x'.repeat(850)
  }));
  const { plugin, calls } = loadPlugin({
    'series/show/20109': fixture('one-piece-regressions.json').longSeriesDetail,
    'series/season/30852': { episodes: rows }
  });
  const result = await plugin.getDetails({ id: 'egywatch:series:20109' });
  assert.equal(JSON.stringify({ episodes: rows }).length > 1024 * 1024, true);
  assert.equal(result.episodes.length, count);
  assert.equal(result.episodes[0].nativeId, 'egywatch:episode:series:20109:30852:700000');
  assert.equal(result.episodes[count - 1].nativeId, `egywatch:episode:series:20109:30852:${700000 + count - 1}`);
  assert.ok(calls.every(call => call.init.maxResponseBytes === 2 * 1024 * 1024));
});

test('plugin does not depend on URL, XMLHttpRequest, browser DOM or Node globals', async () => {
  const { plugin } = loadPlugin({ 'movies/latestadded?page=1': fixture('movies-page.json') });
  const result = await plugin.getCatalog({ catalogId: 'latest-movies' });
  assert.equal(result.items.length, 2);
});

test('source episode IDs remain namespaced and cannot collide across media types', () => {
  const { plugin } = loadPlugin();
  const idMovie = plugin.__test.mapMedia({ id: 1, type: 'movie', title: 'واحد' }).nativeId;
  const idSeries = plugin.__test.mapMedia({ id: 1, type: 'series', title: 'واحد' }).nativeId;
  const seriesEpisode = plugin.__test.mapEpisode({ id: 1, episode_number: 1 }, 'series', 2, { id: 3, season_number: 1 }).nativeId;
  const animeEpisode = plugin.__test.mapEpisode({ id: 1, episode_number: 1 }, 'anime', 2, { id: 3, season_number: 1 }).nativeId;
  assert.notEqual(idMovie, idSeries);
  assert.notEqual(seriesEpisode, animeEpisode);
});

async function run() {
  let failures = 0;
  for (const current of tests) {
    try { await current.fn(); process.stdout.write(`ok - ${current.name}\n`); }
    catch (cause) { failures += 1; process.stderr.write(`not ok - ${current.name}\n${cause.stack || cause}\n`); }
  }
  process.stdout.write(`${tests.length - failures}/${tests.length} Egywatch tests passed\n`);
  if (failures) process.exitCode = 1;
}

run();
