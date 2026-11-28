const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const scriptPath = path.join(root, 'plugins', '5tv', '5tv.js');
const manifestPath = path.join(root, 'plugins', '5tv', 'manifest.json');
const fixtureDir = path.join(__dirname, 'fixtures', '5tv');
const script = fs.readFileSync(scriptPath, 'utf8');
const fixture = name => fs.readFileSync(path.join(fixtureDir, name), 'utf8');
const homeCatalogs = [
  ['korean-drama', 'series', 'الدراما الكورية'],
  ['chinese-drama', 'series', 'الدراما الصينية'],
  ['japanese-drama', 'series', 'الدراما اليابانية'],
  ['foreign-movies', 'movie', 'الأفلام الأجنبية'],
  ['korean-movies', 'movie', 'الأفلام الكورية'],
  ['asian-programs', 'series', 'البرامج الآسيوية'],
  ['anime-series', 'series', 'مسلسلات الأنمي'],
];
const catalogPaths = {
  'korean-drama': '/category/%D8%A7%D9%84%D8%AF%D8%B1%D8%A7%D9%85%D8%A7-%D8%A7%D9%84%D9%83%D9%88%D8%B1%D9%8A%D8%A9/',
  'chinese-drama': '/category/%D8%A7%D9%84%D8%AF%D8%B1%D8%A7%D9%85%D8%A7-%D8%A7%D9%84%D8%B5%D9%8A%D9%86%D9%8A%D8%A9/',
  'japanese-drama': '/category/%D8%A7%D9%84%D8%AF%D8%B1%D8%A7%D9%85%D8%A7-%D8%A7%D9%84%D9%8A%D8%A7%D8%A8%D8%A7%D9%86%D9%8A%D8%A9/',
  'foreign-movies': '/category/%D8%A7%D9%84%D8%A3%D9%81%D9%84%D8%A7%D9%85-%D8%A7%D9%84%D8%A3%D8%AC%D9%86%D8%A8%D9%8A%D8%A9/',
  'korean-movies': '/category/%D8%A7%D9%84%D8%A3%D9%81%D9%84%D8%A7%D9%85-%D8%A7%D9%84%D9%83%D9%88%D8%B1%D9%8A%D8%A9/',
  'asian-programs': '/category/%D8%A7%D9%84%D8%A8%D8%B1%D8%A7%D9%85%D8%AC-%D8%A7%D9%84%D8%A3%D8%B3%D9%8A%D9%88%D9%8A%D8%A9/',
  'anime-series': '/category/%D8%A3%D9%86%D9%85%D9%8A/',
};
function homeRoutes() {
  return Object.fromEntries(homeCatalogs.map(([id, type]) => [
    `https://5tv.rest${catalogPaths[id]}`, type === 'movie' ? fixture('catalog.html') : fixture('tax-catalog.html'),
  ]));
}

function htmlResponse(body, url, status = 200) {
  return { ok: status >= 200 && status < 300, status, url, async text() { return body; } };
}

function dataPageResponse(mediaUrl, props = {}) {
  const data = JSON.stringify({
    component: 'Video/Embed',
    props: { url: mediaUrl, title: 'Fixture', mime: 'video/mp4', has_source: true, status: 'ready', ...props },
  });
  const encoded = data.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  return `<html><div id="app" data-page="${encoded}"></div></html>`;
}

function loadPlugin(routes = {}, extra = {}) {
  const calls = [];
  const diagnostics = [];
  const context = {
    module: { exports: {} }, exports: {}, console, Date, Promise, JSON, Object, Array, Math, URL, URLSearchParams,
    Number, String, RegExp, Error, isFinite, encodeURIComponent, decodeURIComponent,
    __YUME_5TV_TESTING__: true,
    __yume_diagnostic(value) { diagnostics.push(JSON.parse(value)); },
    async fetch(url, options = {}) {
      calls.push({ url, options });
      const route = routes[url];
      if (!route) throw new Error(`unexpected route ${url}`);
      const value = await (typeof route === 'function' ? route(url, options) : route);
      return htmlResponse(value.body || value, value.url || url, value.status || 200);
    },
    ...extra,
  };
  context.globalThis = context;
  vm.runInNewContext(script, context, { filename: scriptPath });
  return { plugin: context.module.exports, calls, diagnostics };
}

function vkFixtureFlow({ apiBody, refreshBody = JSON.stringify({ type: 'okay', data: { access_token: 'anonym.refreshed.fixture' } }), apiStatus = 200, pageOverride } = {}) {
  const id = '5tv:episode:meet-you-at-the-blossom-1x1';
  const embed = 'https://vk.com/video_ext.php?oid=852093534&id=456242353';
  const token = JSON.stringify({ v: 1, id, url: embed, page: 'https://5tv.rest/episode/meet-you-at-the-blossom-1x1/', ordinal: 0, name: 'VK', kind: 'server' });
  const scriptUrl = 'https://st.vk.com/dist/projects/vkvideo-embed/entrypoints/core_spa.fixture123.js';
  const page = pageOverride || `<html><script async fetchpriority="high" onerror="void 0" src="${scriptUrl}"></script><script>webToken : {"access_token":"anonym.page.fixture"}</script></html>`;
  const routes = {
    [embed]: page,
    [scriptUrl]: '(c=6287487,l="abcdefghijklmnop",d=123456,{clientId:c,clientSecret:l})',
    'https://login.vk.com/?act=get_anonym_token': { body: refreshBody },
    'https://api.vk.ru/method/video.getEmbed?v=5.291&client_id=6287487&vk_platform=vkvideo': { body: apiBody || JSON.stringify({ response: { video: { owner_id: 852093534, id: 456242353, files: {
      mp4_720: 'https://vkvd196.okcdn.ru/video.mp4?expires=4102444800&sig=fixture-token',
      mp4_480: 'https://vkvd196.okcdn.ru/video480.mp4?expires=4102444800&sig=fixture-token',
      mp4_360: 'https://vkvd196.okcdn.ru/video360.mp4?expires=4102444800&sig=fixture-token',
      hls: 'https://vkvd196.okcdn.ru/master.m3u8?expires=4102444800&sig=fixture-token',
      hls_fmp4: 'https://vkvd196.okcdn.ru/fmp4.m3u8?expires=4102444800&sig=fixture-token',
      dash_sep: 'https://vkvd196.okcdn.ru/manifest.mpd?expires=4102444800&sig=fixture-token',
      mp4_1080: 'http://vkvd196.okcdn.ru/insecure.mp4',
      unsupported: 'https://vkvd196.okcdn.ru/file.bin',
    } } } }), status: apiStatus },
  };
  const extractorCalls = [];
  const { plugin, calls, diagnostics } = loadPlugin(routes, {
    async __yume_extract_v1(raw) {
      const request = JSON.parse(raw);
      extractorCalls.push(request);
      const type = request.url.endsWith('.mpd?expires=4102444800&sig=fixture-token') ? 'dash'
        : request.url.includes('.m3u8?') ? 'hls' : 'mp4';
      return JSON.stringify({ streams: [{ url: request.url, type, quality: undefined, headers: { Referer: 'https://vk.com/' } }] });
    },
  });
  return { id, embed, token, scriptUrl, plugin, calls, diagnostics, extractorCalls };
}

test('VK options are parsed strictly and malformed IDs or untrusted hosts are ignored', () => {
  const { plugin } = loadPlugin();
  assert.deepEqual({ ...plugin.__test.vkVideoExt('https://vk.com/video_ext.php?id=456242353&oid=852093534') }, {
    ownerId: '852093534', videoId: '456242353', url: 'https://vk.com/video_ext.php?id=456242353&oid=852093534',
  });
  for (const invalid of [
    'https://evil.example/video_ext.php?oid=1&id=2',
    'http://vk.com/video_ext.php?oid=1&id=2',
    'https://vk.com/video_ext.php?oid=1&id=bad',
    'https://vk.com/video_ext.php?oid=1&oid=2&id=3',
    'https://vk.com/video.php?oid=1&id=2',
  ]) assert.equal(plugin.__test.vkVideoExt(invalid), null, invalid);
});

test('VK plugin flow refreshes token, requests all formats, verifies through central engine, and redacts diagnostics', async () => {
  const flow = vkFixtureFlow();
  const resolved = await flow.plugin.resolveStreamOption({ id: flow.id, token: flow.token });
  const postCalls = flow.calls.filter(call => call.options.method === 'POST');
  assert.equal(flow.calls[0].url, flow.embed);
  assert.equal(flow.calls[1].url, flow.scriptUrl, 'core_spa hash is discovered from script src despite extra attributes');
  assert.deepEqual(postCalls.map(call => call.url), [
    'https://login.vk.com/?act=get_anonym_token',
    'https://api.vk.ru/method/video.getEmbed?v=5.291&client_id=6287487&vk_platform=vkvideo',
  ]);
  assert.ok(postCalls.every(call => call.options.redirect === 'manual'));
  const refreshForm = new URLSearchParams(postCalls[0].options.body);
  assert.equal(refreshForm.get('type'), null);
  assert.equal(refreshForm.get('client_id'), '6287487');
  assert.equal(refreshForm.get('anonymous_token'), 'anonym.page.fixture');
  const apiForm = new URLSearchParams(postCalls[1].options.body);
  assert.deepEqual(Object.fromEntries(apiForm.entries()), {
    owner_id: '852093534', video_id: '456242353', hash: '', partner_name: '', ref_url: 'https://5tv.rest/', track_code: '', access_token: 'anonym.refreshed.fixture',
  });
  assert.equal(postCalls[1].options.headers.Origin, 'https://vk.com');
  assert.equal(postCalls[1].options.headers.Referer, 'https://vk.com/');
  assert.equal(postCalls[1].options.headers['Content-Type'], 'application/x-www-form-urlencoded');
  assert.equal(postCalls[1].options.headers['User-Agent'].includes('Chrome/154.0.0.0'), true);
  assert.equal(resolved.streams.length, 6);
  assert.deepEqual(Array.from(resolved.streams, stream => [stream.type, stream.quality]), [
    ['mp4', '720p'], ['mp4', '480p'], ['mp4', '360p'], ['dash', undefined], ['hls', undefined], ['hls', undefined],
  ]);
  assert.ok(flow.diagnostics.some(row => row.stage === 'vk_token_refresh' && row.responseKind === 'type_okay_token_present'));
  assert.ok(flow.diagnostics.some(row => row.stage === 'vk_video_get_embed' && row.responseKind === 'files_present' && row.itemCount === 6));
  assert.ok(flow.diagnostics.some(row => row.stage === 'vk_media_options' && row.responseKind === 'central_verification_complete' && row.acceptedCount === 6));
  assert.ok(!JSON.stringify(flow.diagnostics).includes('anonym.'));
  assert.ok(!JSON.stringify(flow.diagnostics).includes('fixture-token'));
  assert.ok(!JSON.stringify(flow.diagnostics).includes('vkvd196'));
});

test('VK error 15 is reported as access denied and is never treated as streams', async () => {
  const flow = vkFixtureFlow({ apiBody: JSON.stringify({ error: { error_code: 15 } }) });
  await assert.rejects(() => flow.plugin.resolveStreamOption({ id: flow.id, token: flow.token }), /5TV_VK_ACCESS_DENIED/);
  assert.equal(flow.calls.filter(call => call.url.includes('/method/video.getEmbed')).length, 2, 'page token is tried once after refreshed token rejection');
  assert.ok(flow.diagnostics.some(row => row.stage === 'vk_video_get_embed' && row.failureCode === '5TV_VK_ACCESS_DENIED'));
  assert.ok(!flow.diagnostics.some(row => row.stage === 'resolve_success'));
});

test('VK falls back to the page token after a failed refresh and rejects missing page tokens', async () => {
  const fallback = vkFixtureFlow({ refreshBody: JSON.stringify({ type: 'error', error: 'fixture' }) });
  const resolved = await fallback.plugin.resolveStreamOption({ id: fallback.id, token: fallback.token });
  assert.equal(resolved.streams.length, 6);
  const apiCall = fallback.calls.find(call => call.url.includes('/method/video.getEmbed'));
  assert.equal(new URLSearchParams(apiCall.options.body).get('access_token'), 'anonym.page.fixture');
  assert.ok(fallback.diagnostics.some(row => row.stage === 'vk_token_refresh' && row.failureCode === '5TV_VK_TOKEN_REFRESH_FAILED'));

  const missing = vkFixtureFlow({ pageOverride: '<html><script src="https://st.vk.com/dist/projects/vkvideo-embed/entrypoints/core_spa.fixture123.js"></script></html>' });
  await assert.rejects(() => missing.plugin.resolveStreamOption({ id: missing.id, token: missing.token }), /5TV_VK_ANONYMOUS_TOKEN_MISSING/);
  assert.equal(missing.calls.some(call => call.url.includes('login.vk.com')), false);
});

test('VK file extraction deduplicates formats and rejects insecure or mismatched media', () => {
  const { plugin } = loadPlugin();
  const ids = { ownerId: '852093534', videoId: '456242353' };
  const result = plugin.__test.vkFiles({ response: { video: { owner_id: 852093534, id: 456242353, files: {
    mp4_1080: 'https://cdn.example/video.mp4?sig=fixture',
    mp4_720: 'https://cdn.example/video720.mp4?sig=fixture',
    mp4_480: 'https://cdn.example/video720.mp4?sig=fixture',
    hls: 'https://cdn.example/master.m3u8?sig=fixture',
    dash_sep: 'https://cdn.example/manifest.mpd?sig=fixture',
    insecure: 'http://cdn.example/video.mp4',
    unsupported: 'https://cdn.example/video.bin',
  } } } }, ids);
  assert.deepEqual(Array.from(result.files, row => [row.format, row.type, row.quality]), [
    ['mp4_1080', 'mp4', '1080p'], ['mp4_720', 'mp4', '720p'], ['dash_sep', 'dash', ''], ['hls', 'hls', ''],
  ]);
  assert.throws(() => plugin.__test.vkFiles({ response: { video: { owner_id: 1, id: 2, files: {} } } }, ids), /5TV_VK_VIDEO_IDENTITY_MISMATCH/);
});

test('VK malformed response and missing files are rejected before central verification', async () => {
  for (const apiBody of ['not-json', JSON.stringify({ response: { video: { id: 456242353, owner_id: 852093534 } } })]) {
    const flow = vkFixtureFlow({ apiBody });
    flow.plugin.__test.vkVideoExt('https://vk.com/video_ext.php?oid=852093534&id=456242353');
    await assert.rejects(() => flow.plugin.resolveStreamOption({ id: flow.id, token: flow.token }));
    assert.deepEqual(flow.extractorCalls, []);
  }
});

test('manifest declares an isolated API v2 release candidate with stable catalogs', () => {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.equal(manifest.apiVersion, 2);
  assert.equal(manifest.version, '0.2.0-rc.13');
  assert.equal(manifest.scrapers[0].version, '0.2.0-rc.13');
  assert.match(script, /var PLUGIN_VERSION = "0\.2\.0-rc\.13";/);
  assert.equal(manifest.scrapers.length, 1);
  const source = manifest.scrapers[0];
  assert.equal(source.id, '5tv');
  assert.equal(source.pluginId, '5tv');
  assert.equal(source.autoInstall, false);
  assert.deepEqual(source.capabilities, ['home', 'search', 'details', 'streams']);
  assert.ok(!source.catalogs.some(row => row.id === 'latest-episodes'));
  assert.deepEqual(source.catalogs.filter(row => row.capabilities.includes('home')).map(row => [row.id, row.type, row.title]), homeCatalogs);
  assert.ok(source.catalogs.filter(row => row.capabilities.includes('home')).every(row => row.presentation.posterShape === 'portrait'));
  assert.ok(!source.catalogs.some(row => ['latest-series', 'latest-movies', 'upcoming-series', 'korean-picks', 'romance-series', 'asian-drama'].includes(row.id)));
  assert.ok(source.catalogs.some(row => row.id === 'discover-movies' && row.filters.every(filter => filter.dynamic)));
  assert.ok(source.catalogs.some(row => row.id === 'discover-series' && row.filters.every(filter => filter.dynamic)));
  assert.deepEqual(source.catalogs.find(row => row.id === 'discover-movies').filters.map(filter => filter.key), ['category', 'genre', 'year']);
  assert.deepEqual(source.catalogs.find(row => row.id === 'discover-series').filters.map(filter => filter.key), ['category', 'genre', 'year']);
});

test('TMDB title cleanup extracts confident Latin series titles without changing the source title', () => {
  const { plugin } = loadPlugin();
  const clean = plugin.__test.cleanTitleForTmdb;
  const samples = [
    ['أسطورة البحر الأزرق The Legend of the Blue Sea', 'The Legend of the Blue Sea'],
    ['أصدقائي الأعزاء Dear My Friends', 'Dear My Friends'],
    ["غريب: حكايات جونجي إيتو للليالي التي لا نوم فيها Strange: Junji Ito's Tales for Sleepless Nights", "Strange: Junji Ito's Tales for Sleepless Nights"],
    ['Attack on Titan', 'Attack on Titan'],
    ['مسلسل عربي فقط', 'مسلسل عربي فقط'],
    ['مسلسل Alpha', 'مسلسل Alpha'],
    ['مسلسل عربي S2: الحلقة 10', 'مسلسل عربي S2: الحلقة 10'],
  ];
  for (const [title, expected] of samples) assert.equal(clean(title, 'series'), expected);
  const searchTitle = plugin.__test.searchTitleForTmdb;
  assert.equal(searchTitle(samples[0][0], 'series'), samples[0][1]);
  assert.equal(searchTitle(samples[1][0], 'series'), samples[1][1]);
  assert.equal(searchTitle(samples[2][0], 'series'), samples[2][1]);
  assert.equal(searchTitle(samples[3][0], 'series'), undefined);
  assert.equal(searchTitle(samples[4][0], 'series'), undefined);

  const sourceItem = { pluginId: '5tv', nativeId: '5tv:series:the-legend', type: 'series', title: samples[0][0], year: 2022 };
  const snapshot = structuredClone(sourceItem);
  assert.equal(clean(sourceItem.title, sourceItem.type, sourceItem.year), 'The Legend of the Blue Sea');
  assert.deepEqual(sourceItem, snapshot);
});

test('TMDB movie title cleanup removes only a matching trusted trailing production year', () => {
  const { plugin } = loadPlugin();
  const clean = plugin.__test.cleanTitleForTmdb;
  assert.equal(clean('The Batman 2022', 'movie', 2022), 'The Batman');
  assert.equal(clean('Inception 2010', 'movie', '2010'), 'Inception');
  assert.equal(clean('Avatar 2026', 'movie', 2026), 'Avatar');
  assert.equal(clean('Dune (2021)', 'movie', 2021), 'Dune');
  assert.equal(clean('Dune (٢٠٢١)', 'movie', 2021), 'Dune');
  assert.equal(clean('Interstellar', 'movie', 2014), 'Interstellar');
  assert.equal(clean('The Batman 2022', 'movie'), 'The Batman 2022');
  assert.equal(clean('The Batman 2022', 'movie', 2021), 'The Batman 2022');
  assert.equal(clean('2001: A Space Odyssey', 'movie', 1968), '2001: A Space Odyssey');
  assert.equal(clean('Blade Runner 2049', 'movie', 2017), 'Blade Runner 2049');
  assert.equal(clean('Film 2021 Remastered', 'movie', 2021), 'Film 2021 Remastered');
  assert.equal(clean('The Batman 2022', 'series', 2022), 'The Batman 2022');
  assert.equal(clean('The Batman 2022', 'unknown', 2022), 'The Batman 2022');
  const searchTitle = plugin.__test.searchTitleForTmdb;
  assert.equal(searchTitle('The Batman 2022', 'movie', 2022), 'The Batman');
  assert.equal(searchTitle('Inception 2010', 'movie', 2010), 'Inception');
  assert.equal(searchTitle('Dune (2021)', 'movie', 2021), 'Dune');
  assert.equal(searchTitle('Blade Runner 2049', 'movie', 2017), undefined);
  assert.equal(searchTitle('Blade Runner 2049', 'movie', 2049), 'Blade Runner');
});

test('title normalization is emitted only as a separate searchTitle field', async () => {
  const { plugin } = loadPlugin({
    'https://5tv.rest/movie/home-alone-2022/': '<section class="ftv-content-hero"><h1 class="ftv-content-hero__title">Home Alone 2022</h1><div class="ftv-content-hero__year"><a>2022</a></div></section>',
  });
  const cardHtml = '<article class="ftv-home-poster-card"><a class="ftv-home-poster-card__title" href="https://5tv.rest/movie/home-alone-2022/">Home Alone 2022</a><span class="ftv-poster-badge--year">2022</span></article>';
  const catalogItem = plugin.__test.posterCard(cardHtml);
  assert.equal(catalogItem.title, 'Home Alone 2022');
  assert.equal(catalogItem.searchTitle, 'Home Alone');
  assert.equal(catalogItem.originalTitle, undefined);

  const details = await plugin.getDetails({ id: '5tv:movie:home-alone-2022' });
  assert.equal(details.item.title, 'Home Alone 2022');
  assert.equal(details.item.searchTitle, 'Home Alone');
});

test('clean search titles reach Home, Catalog, Search, and Details without changing display titles', async () => {
  const seriesCard = '<article class="ftv-home-poster-card"><a class="ftv-home-poster-card__title" href="https://5tv.rest/series/legend/">أسطورة البحر الأزرق The Legend of the Blue Sea</a><img src="https://5tv.rest/legend.jpg"></article>';
  const movieCard = '<article class="ftv-home-poster-card"><a class="ftv-home-poster-card__title" href="https://5tv.rest/movie/the-batman/">The Batman 2022</a><span class="ftv-poster-badge--year">2022</span><img src="https://5tv.rest/batman.jpg"></article>';
  const detailPage = '<section class="ftv-content-hero"><h1 class="ftv-content-hero__title">The Batman 2022</h1><div class="ftv-content-hero__year"><a>2022</a></div></section>';
  const routes = {};
  for (const [id, type] of homeCatalogs) routes[`https://5tv.rest${catalogPaths[id]}`] = type === 'movie' ? movieCard : seriesCard;
  routes['https://5tv.rest/search/?q=Legend'] = seriesCard;
  routes['https://5tv.rest/movie/the-batman/'] = detailPage;
  const { plugin } = loadPlugin(routes);

  const home = await plugin.getHome();
  const homeSeries = home.sections.find(section => section.id === 'korean-drama').items[0];
  assert.equal(homeSeries.title, 'أسطورة البحر الأزرق The Legend of the Blue Sea');
  assert.equal(homeSeries.searchTitle, 'The Legend of the Blue Sea');

  const catalog = await plugin.getCatalog({ catalogId: 'korean-drama', type: 'series' });
  assert.equal(catalog.items[0].title, homeSeries.title);
  assert.equal(catalog.items[0].searchTitle, homeSeries.searchTitle);

  const search = await plugin.search({ groupId: 'series', query: 'Legend' });
  assert.equal(search.items[0].title, homeSeries.title);
  assert.equal(search.items[0].searchTitle, homeSeries.searchTitle);

  const details = await plugin.getDetails({ id: '5tv:movie:the-batman' });
  assert.equal(details.item.title, 'The Batman 2022');
  assert.equal(details.item.searchTitle, 'The Batman');
});

test('native identities are reversible, source-scoped, and separate all kinds', () => {
  const { plugin } = loadPlugin();
  assert.deepEqual({ ...plugin.__test.parseId('5tv:movie:home-alone-1990') }, { kind: 'm', slug: 'home-alone-1990' });
  assert.deepEqual({ ...plugin.__test.parseId('5tv:series:هجوم-العمالقة') }, { kind: 's', slug: 'هجوم-العمالقة' });
  assert.deepEqual({ ...plugin.__test.parseId('5tv:episode:show-2x16') }, { kind: 'e', slug: 'show-2x16' });
  assert.deepEqual({ ...plugin.__test.parseId('5tv:series:episode@show-2x16') }, { kind: 'a', slug: 'show-2x16' });
  assert.throws(() => plugin.__test.parseId('5tv:series:bad id'), /INVALID_NATIVE_ID/);
  assert.throws(() => plugin.__test.parseId('5tv:s:legacy-id'), /INVALID_NATIVE_ID/);
});

test('URL policy accepts only exact public 5tv content URLs', () => {
  const { plugin } = loadPlugin();
  assert.deepEqual({ ...plugin.__test.pathParts('https://5tv.rest/movie/home-alone-1990/') }, { kind: 'movie', slug: 'home-alone-1990' });
  assert.equal(plugin.__test.pathParts('https://evil.example/movie/home-alone-1990/'), null);
  assert.equal(plugin.__test.pathParts('http://5tv.rest/movie/home-alone-1990/'), null);
  assert.equal(plugin.__test.pathParts('https://5tv.rest/wp-admin/'), null);
});

test('access verification pages are classified explicitly without attempting a bypass', async () => {
  const body = '<html><title>Just a moment...</title><body>Please wait while your request is being verified...</body></html>';
  const url = `https://5tv.rest${catalogPaths['korean-drama']}`;
  const { plugin, diagnostics } = loadPlugin({ [url]: body });
  assert.equal(plugin.__test.isVerificationPage(body), true);
  await assert.rejects(() => plugin.getCatalog({ catalogId: 'korean-drama', type: 'series' }), /ACCESS_VERIFICATION_REQUIRED/);
  assert.equal(diagnostics.at(-1).failureCode, 'ACCESS_VERIFICATION_REQUIRED');
});

test('Home loads exactly the seven ordered taxonomy catalogs with portrait-ready typed cards', async () => {
  const { plugin, calls } = loadPlugin(homeRoutes());
  const result = await plugin.getHome();
  assert.deepEqual(Array.from(result.sections, row => [row.id, row.title]), homeCatalogs.map(([id, , title]) => [id, title]));
  assert.equal(calls.length, 7);
  assert.ok(!result.sections.some(section => section.id === 'latest-episodes'));
  assert.ok(!result.sections.some(section => ['upcoming-series', 'latest-series', 'latest-movies', 'korean-picks', 'romance-series', 'asian-drama'].includes(section.id)));
  assert.ok(result.sections.every((section, index) => section.items.every(item => item.type === homeCatalogs[index][1] && item.poster)));
  assert.ok(result.sections.flatMap(section => section.items).every(item => {
    const parts = item.nativeId.split(':', 3);
    return parts.length === 3 && parts[0] === '5tv' && parts[1] === item.type && parts[2];
  }), 'every Home card must pass YumeTV source:type:id detail routing');
});

test('Home bounds taxonomy concurrency and isolates one failed catalog', async () => {
  let active = 0;
  let maxActive = 0;
  const routes = homeRoutes();
  Object.keys(routes).forEach(url => {
    const body = routes[url];
    routes[url] = async () => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise(resolve => setTimeout(resolve, 5));
      active -= 1;
      return url.includes(catalogPaths['chinese-drama']) ? { body: '<html></html>', status: 404 } : body;
    };
  });
  const { plugin, calls, diagnostics } = loadPlugin(routes);
  const result = await plugin.getHome();
  assert.equal(calls.length, 7);
  assert.ok(maxActive <= 4);
  assert.equal(result.sections.length, 6);
  assert.ok(!result.sections.some(section => section.id === 'chinese-drama'));
  assert.ok(diagnostics.some(event => event.stage === 'home_catalog_failed'));
});

test('The Detox Project details use the host-compatible series identity and expose six episodes', async () => {
  const url = 'https://5tv.rest/series/%D9%85%D8%B4%D8%B1%D9%88%D8%B9-%D8%A5%D8%B2%D8%A7%D9%84%D8%A9-%D8%A7%D9%84%D8%B3%D9%85%D9%88%D9%85-the-detox-project/';
  const id = '5tv:series:مشروع-إزالة-السموم-the-detox-project';
  const detox = fixture('series.html')
    .replaceAll('Attack on Titan', 'مشروع إزالة السموم The Detox Project')
    .replaceAll('attack-on-titan', 'مشروع-إزالة-السموم-the-detox-project');
  const { plugin } = loadPlugin({ [url]: detox });
  const result = await plugin.getDetails({ id });
  assert.equal(result.item.nativeId, id);
  assert.equal(result.item.type, 'series');
  assert.ok(result.item.description);
  assert.ok(result.episodes.length >= 4);
  assert.ok(result.episodes.every(episode => episode.nativeId.startsWith('5tv:episode:')));
});

test('search encodes the query and separates movies from series', async () => {
  const encoded = 'https://5tv.rest/search/?q=home%20alone%20%26%20family';
  const { plugin, calls } = loadPlugin({ [encoded]: fixture('search.html') });
  const movies = await plugin.search({ query: 'home alone & family', groupId: 'movies' });
  assert.equal(movies.items.length, 6);
  assert.ok(movies.items.every(item => item.type === 'movie'));
  assert.equal(calls[0].url, encoded);
  const empty = loadPlugin({ 'https://5tv.rest/search/?q=nothing': '<html><body><div class="ftv-search-grid"></div></body></html>' });
  assert.equal((await empty.plugin.search({ query: 'nothing', groupId: 'series' })).items.length, 0);
});

test('movie details preserve source metadata and expose parent streams', async () => {
  const url = 'https://5tv.rest/movie/home-alone-1990/';
  const { plugin } = loadPlugin({ [url]: fixture('movie.html') });
  const result = await plugin.getDetails({ id: '5tv:movie:home-alone-1990' });
  assert.equal(result.item.nativeId, '5tv:movie:home-alone-1990');
  assert.equal(result.item.type, 'movie');
  assert.equal(result.item.title, 'Home Alone 1990');
  assert.equal(result.item.year, 1990);
  assert.deepEqual(Array.from(result.item.genres), ['عائلي', 'كوميدي']);
  assert.equal(result.item.hasParentStreams, true);
});

test('series details parse explicit season panels and stable episode identities', async () => {
  const url = 'https://5tv.rest/series/attack-on-titan/';
  const { plugin } = loadPlugin({ [url]: fixture('series.html') });
  const result = await plugin.getDetails({ id: '5tv:series:attack-on-titan' });
  assert.equal(result.item.title, 'Attack on Titan');
  assert.equal(result.item.hasParentStreams, false);
  assert.deepEqual(Array.from(result.episodes, ep => `${ep.season}:${ep.episode}`), ['1:1', '1:2', '2:1', '2:2']);
  assert.equal(new Set(result.episodes.map(ep => ep.nativeId)).size, 4);
});

test('latest-episode alias follows the explicit parent link without changing requested identity', async () => {
  const episodeUrl = 'https://5tv.rest/episode/%D8%A7%D9%84%D9%85%D8%AC%D8%AF-%D9%8A%D8%AA%D9%84%D8%A7%D8%B4%D9%89-the-glory-fades-2x16/';
  const parentUrl = 'https://5tv.rest/series/%d8%a7%d9%84%d9%85%d8%ac%d8%af-%d9%8a%d8%aa%d9%84%d8%a7%d8%b4%d9%89-the-glory-fades/';
  const id = '5tv:series:episode@المجد-يتلاشى-the-glory-fades-2x16';
  const { plugin, calls } = loadPlugin({ [episodeUrl]: fixture('episode.html'), [parentUrl]: fixture('parent-series.html') });
  const result = await plugin.getDetails({ id });
  assert.equal(result.item.nativeId, id);
  assert.equal(result.item.type, 'series');
  assert.match(result.item.title, /The Glory Fades/i);
  assert.ok(result.episodes.some(ep => ep.season === 2));
  assert.deepEqual(Array.from(calls, call => call.url), [episodeUrl, parentUrl]);
});

test('Arabic, Persian, and Latin digits produce explicit episode numbers', () => {
  const { plugin } = loadPlugin();
  assert.equal(plugin.__test.normalizeDigits('الحلقة ٨'), 'الحلقة 8');
  assert.equal(plugin.__test.normalizeDigits('الحلقة ۸'), 'الحلقة 8');
  assert.equal(plugin.__test.normalizeDigits('episode 8'), 'episode 8');
});

test('stream options preserve source order, exact selected URL, and proven labels', async () => {
  const page = 'https://5tv.rest/movie/home-alone-1990/';
  const id = '5tv:movie:home-alone-1990';
  const { plugin } = loadPlugin({ [page]: fixture('movie.html') });
  const result = await plugin.getStreams({ id, mode: 'options' });
  assert.equal(result.options.length, 2);
  assert.deepEqual(Array.from(result.options, option => option.name), ['71Stream', 'Ultra4Vid']);
  const first = JSON.parse(result.options[0].token);
  const second = JSON.parse(result.options[1].token);
  assert.equal(first.url, 'https://71stream.one/embed/PD4AEWZuud');
  assert.equal(second.url, 'https://ult4vid.one/embed/7SmMlbb4jjlgbPk');
  assert.equal(first.id, id);
  assert.equal(first.page, page);
  assert.equal(first.objectId, 110058);
  assert.equal(first.serverId, 542395);
  assert.equal(second.serverId, 542396);
});

test('getStreams returns two ordered watch servers and excludes both download links', async () => {
  const id = '5tv:movie:sample';
  const page = 'https://5tv.rest/movie/sample/';
  const html = `
    <script>window.FTV_SERVER_FRONTEND = {"objectId":99};</script>
    <button class="ftv-watch-tab" data-server-id="11" data-server-url="https://71stream.one/embed/a"><strong>One</strong><small>480p</small></button>
    <button class="ftv-watch-tab" data-server-id="22" data-server-url="https://ult4vid.one/embed/b"><strong>Two</strong><small>720p</small></button>
    <article class="ftv-download-server"><strong>Download One</strong><a href="https://download.example/file/a"></a></article>
    <article class="ftv-download-server"><strong>Download Two</strong><a href="https://download.example/file/b"></a></article>`;
  const { plugin, diagnostics } = loadPlugin({ [page]: html });
  const result = await plugin.getStreams({ id });
  assert.equal(result.options.length, 2);
  assert.deepEqual(Array.from(result.options, option => JSON.parse(option.token).kind), ['server', 'server']);
  assert.deepEqual(Array.from(result.options, option => JSON.parse(option.token).url), [
    'https://71stream.one/embed/a', 'https://ult4vid.one/embed/b',
  ]);
  assert.deepEqual(Array.from(result.options, option => JSON.parse(option.token).serverId), [11, 22]);
  assert.deepEqual(Array.from(result.options, option => JSON.parse(option.token).objectId), [99, 99]);
  assert.deepEqual(Array.from(result.options, option => option.quality), ['480p', '720p']);
  assert.ok(result.options.every(option => JSON.parse(option.token).kind !== 'download'));
  const summary = diagnostics.find(row => row.stage === 'stream_options_result');
  assert.equal(summary.watchOptionCount, 2);
  assert.equal(summary.downloadOptionCount, 2);
  assert.equal(summary.sourceCount, 2);
});

test('one watch server remains the only option when the page has several download links', async () => {
  const id = '5tv:movie:sample';
  const page = 'https://5tv.rest/movie/sample/';
  const html = `
    <button class="ftv-watch-tab" data-server-id="42" data-server-url="https://watch.example/embed/a"><strong>Watch</strong></button>
    <article class="ftv-download-server"><a href="https://send.now/undef"></a></article>
    <article class="ftv-download-server"><a href="https://send.now/1AbCd"></a></article>
    <article class="ftv-download-server"><a href="https://download.example/file"></a></article>`;
  const { plugin } = loadPlugin({ [page]: html });
  const result = await plugin.getStreams({ id });
  assert.equal(result.options.length, 1);
  assert.equal(JSON.parse(result.options[0].token).url, 'https://watch.example/embed/a');
  assert.equal(JSON.parse(result.options[0].token).kind, 'server');
});

test('download-only pages produce no playback options', async () => {
  const id = '5tv:movie:sample';
  const page = 'https://5tv.rest/movie/sample/';
  const html = `
    <article class="ftv-download-server"><a href="https://download.example/file/a"></a></article>
    <article class="ftv-download-server"><a href="https://download.example/file/b"></a></article>`;
  const { plugin, diagnostics } = loadPlugin({ [page]: html });
  await assert.rejects(() => plugin.getStreams({ id }), /5TV_NO_STREAM_OPTIONS/);
  const summary = diagnostics.find(row => row.stage === 'stream_options_result');
  assert.equal(summary.sourceCount, 0);
  assert.equal(summary.watchOptionCount, 0);
  assert.equal(summary.downloadOptionCount, 2);
});

test('a duplicate main iframe never shadows its watch-tab identity or server metadata', () => {
  const id = '5tv:movie:sample';
  const page = 'https://5tv.rest/movie/sample/';
  const html = `
    <iframe class="ftv-player-iframe" src="https://71stream.one/embed/watch"></iframe>
    <button class="ftv-watch-tab" data-server-id="542395" data-server-url="https://71stream.one/embed/watch"><strong>71Stream</strong></button>`;
  const { plugin } = loadPlugin();
  const options = plugin.__test.serverOptions(html, id, page);
  assert.equal(options.length, 1);
  const token = JSON.parse(options[0].token);
  assert.equal(token.kind, 'server');
  assert.equal(token.serverId, 542395);
  assert.equal(token.url, 'https://71stream.one/embed/watch');
});

test('an independent main player remains available once alongside ordered watch servers', () => {
  const id = '5tv:movie:sample';
  const page = 'https://5tv.rest/movie/sample/';
  const html = `
    <iframe class="ftv-player-iframe" src="https://main.example/embed/a"></iframe>
    <button class="ftv-watch-tab" data-server-id="11" data-server-url="https://one.example/embed/a"><strong>One</strong></button>
    <button class="ftv-watch-tab" data-server-id="22" data-server-url="https://two.example/embed/b"><strong>Two</strong></button>`;
  const { plugin } = loadPlugin();
  const options = plugin.__test.serverOptions(html, id, page);
  assert.deepEqual(Array.from(options, option => JSON.parse(option.token).kind), ['player', 'server', 'server']);
  assert.deepEqual(Array.from(options, option => JSON.parse(option.token).url), [
    'https://main.example/embed/a', 'https://one.example/embed/a', 'https://two.example/embed/b',
  ]);
});

test('resolver sends only the selected option to the central extractor and preserves media headers', async () => {
  const id = '5tv:movie:home-alone-1990';
  const token = JSON.stringify({ v: 1, id, url: 'https://one.example/embed/PD4AEWZuud', page: 'https://5tv.rest/movie/home-alone-1990/', ordinal: 0, name: 'One' });
  const extractorCalls = [];
  const { plugin } = loadPlugin({}, {
    async __yume_extract_v1(raw) {
      extractorCalls.push(JSON.parse(raw));
      return JSON.stringify({ streams: [{ url: 'https://cdn.example/video/master.m3u8', type: 'hls', headers: { Referer: 'https://71stream.one/' } }] });
    },
  });
  const result = await plugin.resolveStreamOption({ id, token });
  assert.equal(extractorCalls.length, 1);
  assert.equal(extractorCalls[0].url, 'https://one.example/embed/PD4AEWZuud');
  assert.equal(extractorCalls[0].referrer, 'https://5tv.rest/movie/home-alone-1990/');
  assert.equal(result.streams[0].type, 'hls');
  assert.equal(result.streams[0].quality, undefined);
  assert.equal(result.streams[0].headers.Referer, 'https://71stream.one/');
});

test('HGCloud watch links use the observed Audinifer player route and keep HLS in central verification', async () => {
  const id = '5tv:episode:strange-junji-ito-episode-2';
  const page = 'https://5tv.rest/episode/strange-junji-ito-episode-2/';
  const watchUrl = 'https://hgcloud.to/e/mtja6nx2uvow';
  const playerUrl = 'https://audinifer.com/e/mtja6nx2uvow';
  const html = `
    <button class="ftv-watch-tab" data-server-id="529620" data-server-url="${watchUrl}"><strong>HGCloud</strong></button>
    <article class="ftv-download-server"><a href="https://hgcloud.to/mtja6nx2uvow">Download</a></article>`;
  const engineRequests = [];
  const { plugin, calls } = loadPlugin({ [page]: html }, {
    async __yume_extract_v1(raw) {
      const request = JSON.parse(raw);
      engineRequests.push(request);
      return JSON.stringify({ streams: [{
        url: 'https://cdn.example/hls/variant.m3u8',
        type: 'hls',
        headers: { Referer: playerUrl },
      }] });
    },
  });

  assert.equal(plugin.__test.hgCloudPlayerUrl(watchUrl), playerUrl);
  assert.equal(plugin.__test.hgCloudPlayerUrl('https://evil-hgcloud.to/e/mtja6nx2uvow'), '');
  assert.equal(plugin.__test.hgCloudPlayerUrl('https://hgcloud.to/mtja6nx2uvow'), '');
  assert.equal(plugin.__test.hgCloudPlayerUrl(`${watchUrl}?download=1`), '');

  const listed = await plugin.getStreams({ id });
  assert.equal(listed.options.length, 1);
  const token = JSON.parse(listed.options[0].token);
  assert.equal(token.kind, 'server');
  assert.equal(token.url, watchUrl);
  assert.equal(token.serverId, undefined, 'HGCloud does not use the 5TV signed-access endpoint');

  const resolved = await plugin.resolveStreamOption({ id, token: JSON.stringify(token) });
  assert.equal(calls.length, 1, 'only the 5TV episode page is fetched; no signed-access request is made');
  assert.equal(engineRequests.length, 1);
  assert.equal(engineRequests[0].scopeId, '5tv');
  assert.equal(engineRequests[0].url, playerUrl);
  assert.equal(engineRequests[0].referrer, 'https://audinifer.com/');
  assert.equal(engineRequests[0].headers.Referer, 'https://audinifer.com/');
  assert.equal(resolved.streams.length, 1);
  assert.equal(resolved.streams[0].type, 'hls');
  assert.equal(resolved.streams[0].url, 'https://cdn.example/hls/variant.m3u8');
  assert.equal(resolved.streams[0].headers.Referer, playerUrl);
});

test('selected 71Stream fetches the signed embed and forwards the original data-page MP4 to the central extractor', async () => {
  const id = '5tv:movie:home-alone-1990';
  const page = 'https://5tv.rest/movie/home-alone-1990/';
  const embed = 'https://71stream.one/embed/PD4AEWZuud';
  const signed = `${embed}?ftv_exp=4102444800&ftv_sig=short-lived-test-signature`;
  const originalMp4 = 'https://bucket.r2.cloudflarestorage.com/video.mp4?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=fixture&X-Amz-Date=20261126T230000Z&X-Amz-Expires=10800&X-Amz-Signature=fixture&X-Amz-SignedHeaders=host';
  const routes = { [page]: fixture('movie.html') };
  const extractorCalls = [];
  const { plugin, calls } = loadPlugin(routes, {
    async fetch(url, options = {}) {
      calls.push({ url, options });
      if (url.endsWith('/wp-admin/admin-ajax.php')) {
        assert.equal(options.method, 'POST');
        assert.equal(options.headers.Origin, 'https://5tv.rest');
        assert.equal(options.headers.Referer, page);
        return htmlResponse(JSON.stringify({ success: true, data: { url: signed } }), url);
      }
      if (url === signed) return htmlResponse(dataPageResponse(originalMp4), url);
      const route = routes[url];
      if (!route) throw new Error(`unexpected route ${url}`);
      return htmlResponse(route, url);
    },
    async __yume_extract_v1(raw) {
      extractorCalls.push(JSON.parse(raw));
      return JSON.stringify({ streams: [{ url: 'https://cdn.example/video.mp4', type: 'mp4' }] });
    },
  });
  const options = await plugin.getStreams({ id });
  assert.equal(calls.filter(call => call.options.method === 'POST').length, 0, 'listing options must not request or cache signatures');
  const token = options.options.map(option => JSON.parse(option.token)).find(value => value.url === embed);
  const result = await plugin.resolveStreamOption({ id, token: JSON.stringify(token) });
  const access = calls.find(call => call.options.method === 'POST');
  assert.equal(calls.filter(call => call.options.method === 'POST').length, 1, 'only the selected server should be signed');
  const params = new URLSearchParams(access.options.body);
  assert.equal(access.url, 'https://5tv.rest/wp-admin/admin-ajax.php');
  assert.deepEqual([...params.entries()], [
    ['action', 'ftv_71_access_url'], ['object_id', '110058'], ['server_id', '542395'], ['server_type', 'watch'],
  ]);
  assert.equal(extractorCalls.length, 1);
  assert.equal(extractorCalls[0].url, originalMp4);
  assert.equal(extractorCalls[0].scopeId, '5tv');
  assert.equal(result.streams[0].url, 'https://cdn.example/video.mp4');
  assert.ok(!JSON.stringify(options).includes('ftv_sig='), 'the short-lived signature must not be stored in the option token');
});

test('71Stream parses the original data-page MP4 and sends it unchanged to the central verifier', async () => {
  const id = '5tv:movie:home-alone-1990';
  const page = 'https://5tv.rest/movie/home-alone-1990/';
  const embed = 'https://71stream.one/embed/PD4AEWZuud';
  const signedEmbed = `${embed}?ftv_exp=4102444800&ftv_sig=short-lived-fixture`;
  const originalMp4 = 'https://1234abcd.r2.cloudflarestorage.com/object/video.mp4?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=fake%2Fscope&X-Amz-Date=20261126T230000Z&X-Amz-Expires=10800&X-Amz-Signature=fake-signature&X-Amz-SignedHeaders=host';
  const html = dataPageResponse(originalMp4, { downloadAccessUrl: 'https://71stream.one/download/file?ftv_exp=1&ftv_sig=not-media' });
  const routes = { [page]: fixture('movie.html') };
  const extractorCalls = [];
  const { plugin, calls, diagnostics } = loadPlugin(routes, {
    async fetch(url, options = {}) {
      calls.push({ url, options });
      if (options.method === 'POST') return htmlResponse(JSON.stringify({ success: true, data: { url: signedEmbed } }), url);
      if (url === signedEmbed) return htmlResponse(html, url);
      const body = routes[url];
      if (body) return htmlResponse(body, url);
      throw new Error('unexpected test request');
    },
    async __yume_extract_v1(raw) {
      extractorCalls.push(JSON.parse(raw));
      return JSON.stringify({ streams: [{ url: originalMp4, type: 'mp4' }] });
    },
  });

  const listed = await plugin.getStreams({ id });
  const option = listed.options.map(row => JSON.parse(row.token)).find(row => row.url === embed);
  const resolved = await plugin.resolveStreamOption({ id, token: JSON.stringify(option) });
  const embedCall = calls.find(call => call.url === signedEmbed);
  assert.equal(embedCall.options.timeoutMs, 15000);
  assert.equal(embedCall.options.headers.Referer, page);
  assert.equal(extractorCalls.length, 1);
  assert.equal(extractorCalls[0].url, originalMp4, 'props.url must retain every original X-Amz byte');
  assert.equal(extractorCalls[0].scopeId, '5tv');
  assert.equal(extractorCalls[0].referrer, page);
  assert.equal(extractorCalls[0].headers.Referer, page);
  assert.equal(extractorCalls[0].perAttemptTimeoutMs, 6000, 'the ordinary central verification budget remains enabled');
  assert.ok(!extractorCalls[0].url.includes('ftv_sig'));
  assert.ok(extractorCalls[0].url.includes('X-Amz-Signature=fake-signature'));
  assert.equal(resolved.streams[0].url, originalMp4);
  assert.equal(resolved.streams[0].type, 'mp4');
  assert.ok(!JSON.stringify(diagnostics).includes('short-lived-fixture'));
  assert.ok(!JSON.stringify(diagnostics).includes('fake-signature'));
  assert.ok(!JSON.stringify(diagnostics).includes('X-Amz-'));
  assert.ok(!JSON.stringify(diagnostics).includes('ftv_sig='));
});

test('71Stream data-page parser preserves signed MP4 and rejects malformed or untrusted media', () => {
  const { plugin } = loadPlugin();
  const parser = plugin.__test.extract71StreamMediaFromHtml;
  const media = 'https://bucket.r2.cloudflarestorage.com/video.mp4?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=fake&X-Amz-Date=20261126T230000Z&X-Amz-Expires=10800&X-Amz-Signature=fake&X-Amz-SignedHeaders=host';
  assert.deepEqual({ ...parser(dataPageResponse(media)) }, { url: media, type: 'mp4', host: 'bucket.r2.cloudflarestorage.com' });
  assert.throws(() => parser('<html><div id="app" data-page="not-json"></div></html>'), /DATA_PAGE_JSON_INVALID/);
  assert.throws(() => parser(dataPageResponse(media, { has_source: false })), /MEDIA_NOT_READY/);
  assert.throws(() => parser(dataPageResponse(media.replace('bucket.r2.cloudflarestorage.com', 'untrusted.example'))), /MEDIA_URL_INVALID/);
  assert.throws(() => parser(dataPageResponse(`${media}&ftv_exp=1&ftv_sig=wrong-domain-signature`)), /MIXED_SIGNATURES/);
});

test('71Stream data-page parser accepts only the trusted multi-quality HLS master URL and MIME', () => {
  const { plugin } = loadPlugin();
  const parser = plugin.__test.extract71StreamMediaFromHtml;
  const playlist = 'https://cdnvid.dramalvr.com/hls/season-one/episode-one/playlist.m3u8?asset=fixture';
  const parsed = parser(dataPageResponse(playlist, {
    mime: 'application/vnd.apple.mpegurl',
    downloadAccessUrl: 'https://cdnvid.dramalvr.com/hls/other/download.m3u8',
  }));
  assert.deepEqual({ ...parsed }, { url: playlist, type: 'hls', host: 'cdnvid.dramalvr.com' });
  assert.throws(() => parser(dataPageResponse(playlist.replace('cdnvid.dramalvr.com', 'attacker.example'), {
    mime: 'application/vnd.apple.mpegurl',
  })), /MEDIA_URL_INVALID/);
  assert.throws(() => parser(dataPageResponse(playlist.replace('/hls/', '/other/'), {
    mime: 'application/vnd.apple.mpegurl',
  })), /MEDIA_URL_INVALID/);
  assert.throws(() => parser(dataPageResponse(playlist.replace('https://', 'http://'), {
    mime: 'application/vnd.apple.mpegurl',
  })), /MEDIA_URL_INVALID/);
  assert.throws(() => parser(dataPageResponse(playlist, { mime: 'video/mp4' })), /MEDIA_URL_INVALID/);
  assert.throws(() => parser(dataPageResponse(playlist, {
    mime: 'application/vnd.apple.mpegurl', status: 'processing',
  })), /MEDIA_NOT_READY/);
});

test('71Stream HLS forwards one original master to central verification and preserves adaptive quality headers', async () => {
  const id = '5tv:movie:home-alone-1990';
  const page = 'https://5tv.rest/movie/home-alone-1990/';
  const embed = 'https://71stream.one/embed/PD4AEWZuud';
  const signedEmbed = `${embed}?ftv_exp=4102444800&ftv_sig=short-lived-hls-fixture`;
  const playlist = 'https://cdnvid.dramalvr.com/hls/story-untold/s01e01/playlist.m3u8';
  const html = dataPageResponse(playlist, {
    mime: 'application/vnd.apple.mpegurl',
    downloadAccessUrl: 'https://cdnvid.dramalvr.com/hls/story-untold/download.m3u8',
  });
  const extractorCalls = [];
  const playbackHeaders = { 'User-Agent': 'fixture-agent', Referer: 'https://71stream.one/' };
  const { plugin, calls, diagnostics } = loadPlugin({ [page]: fixture('movie.html') }, {
    async fetch(url, options = {}) {
      calls.push({ url, options });
      if (options.method === 'POST') return htmlResponse(JSON.stringify({ success: true, data: { url: signedEmbed } }), url);
      if (url === signedEmbed) return htmlResponse(html, url);
      if (url === page) return htmlResponse(fixture('movie.html'), url);
      throw new Error('unexpected HLS test request');
    },
    async __yume_extract_v1(raw) {
      extractorCalls.push(JSON.parse(raw));
      return JSON.stringify({ streams: [
        { url: playlist, type: 'hls', quality: 'Auto', headers: playbackHeaders },
        { url: 'https://cdnvid.dramalvr.com/hls/story-untold/s01e01/1080.m3u8', type: 'hls', quality: '1080p', headers: playbackHeaders },
        { url: 'https://cdnvid.dramalvr.com/hls/story-untold/s01e01/720.m3u8', type: 'hls', quality: '720p', headers: playbackHeaders },
        { url: 'https://cdnvid.dramalvr.com/hls/story-untold/s01e01/480.m3u8', type: 'hls', quality: '480p', headers: playbackHeaders },
        { url: 'https://cdnvid.dramalvr.com/hls/story-untold/s01e01/360.m3u8', type: 'hls', quality: '360p', headers: playbackHeaders },
      ] });
    },
  });
  const listed = await plugin.getStreams({ id });
  const option = listed.options.map(row => JSON.parse(row.token)).find(row => row.url === embed);
  const result = await plugin.resolveStreamOption({ id, token: JSON.stringify(option) });
  assert.equal(extractorCalls.length, 1, 'one master playlist request enters central verification');
  assert.equal(extractorCalls[0].url, playlist, 'props.url is passed through unchanged, not downloadAccessUrl');
  assert.equal(extractorCalls[0].scopeId, '5tv');
  assert.equal(extractorCalls[0].referrer, 'https://71stream.one/');
  assert.equal(extractorCalls[0].headers.Referer, 'https://71stream.one/');
  assert.equal(extractorCalls[0].headers.Origin, undefined, 'browser CORS Origin is not assumed necessary for native playback');
  assert.equal(result.streams.length, 5, 'the plugin only forwards central-engine master and verified renditions');
  assert.equal(result.streams.filter(row => row.url === playlist).length, 1);
  assert.equal(result.streams.find(row => row.url === playlist).type, 'hls');
  assert.deepEqual(Array.from(result.streams, row => row.quality), ['Auto', '1080p', '720p', '480p', '360p']);
  assert.ok(result.streams.every(row => row.type === 'hls' && row.headers.Referer === 'https://71stream.one/'));
  assert.ok(!JSON.stringify(diagnostics).includes('short-lived-hls-fixture'));
  assert.ok(!JSON.stringify(diagnostics).includes('playlist.m3u8'));
  assert.equal(calls.filter(call => call.options.method === 'POST').length, 1);
});

test('71Stream stops safely on an embed 403 or invalid data-page without calling the central verifier', async () => {
  const id = '5tv:movie:home-alone-1990';
  const page = 'https://5tv.rest/movie/home-alone-1990/';
  const embed = 'https://71stream.one/embed/PD4AEWZuud';
  const signedEmbed = `${embed}?ftv_exp=4102444800&ftv_sig=hidden-fixture`;
  const token = JSON.stringify({ v: 1, id, url: embed, page, ordinal: 0, kind: 'server', objectId: 1, serverId: 2 });

  for (const scenario of [
    { name: 'HTTP 403', status: 403, body: '<html>denied</html>', failure: /5TV_71STREAM_EMBED_HTTP_403/ },
    { name: 'invalid page', status: 200, body: '<html><div id="app" data-page="bad-json"></div></html>', failure: /5TV_71STREAM_DATA_PAGE_JSON_INVALID/ },
    { name: 'no source', status: 200, body: dataPageResponse('https://bucket.r2.cloudflarestorage.com/video.mp4?X-Amz-Algorithm=A&X-Amz-Content-Sha256=B&X-Amz-Credential=C&X-Amz-Date=D&X-Amz-Expires=1&X-Amz-Signature=E&X-Amz-SignedHeaders=host', { has_source: false }), failure: /5TV_71STREAM_MEDIA_NOT_READY/ },
  ]) {
    let extractorCalled = false;
    const { plugin, diagnostics } = loadPlugin({}, {
      async fetch(url, options = {}) {
        if (options.method === 'POST') return htmlResponse(JSON.stringify({ success: true, data: { url: signedEmbed } }), url);
        if (url === signedEmbed) return htmlResponse(scenario.body, url, scenario.status);
        throw new Error('unexpected test request');
      },
      async __yume_extract_v1() { extractorCalled = true; return JSON.stringify({ streams: [] }); },
    });
    await assert.rejects(() => plugin.resolveStreamOption({ id, token }), scenario.failure, scenario.name);
    assert.equal(extractorCalled, false, `${scenario.name} must not bypass or invoke central extraction`);
    assert.ok(!JSON.stringify(diagnostics).includes('hidden-fixture'));
  }
});

test('selected Ultra4Vid uses its page server ID and validates the signed host and path', async () => {
  const id = '5tv:movie:home-alone-1990';
  const page = 'https://5tv.rest/movie/home-alone-1990/';
  const changedPage = fixture('movie.html').replace('"objectId":110058', '"objectId":901234').replace('data-server-id="542396"', 'data-server-id="987654"');
  const embed = 'https://ult4vid.one/embed/7SmMlbb4jjlgbPk';
  const signed = `${embed}?ftv_exp=4102444800&ftv_sig=another-short-lived-signature`;
  const routes = { [page]: changedPage };
  const extractorCalls = [];
  const { plugin, calls } = loadPlugin(routes, {
    async fetch(url, options = {}) {
      calls.push({ url, options });
      if (options.method === 'POST') return htmlResponse(JSON.stringify({ success: true, data: { url: signed } }), url);
      return htmlResponse(routes[url], url);
    },
    async __yume_extract_v1(raw) {
      extractorCalls.push(JSON.parse(raw));
      return JSON.stringify({ streams: [{ url: 'https://cdn.example/video.mp4', type: 'mp4' }] });
    },
  });
  const options = await plugin.getStreams({ id });
  const token = options.options.map(option => JSON.parse(option.token)).find(value => value.url === embed);
  await plugin.resolveStreamOption({ id, token: JSON.stringify(token) });
  const params = new URLSearchParams(calls.find(call => call.options.method === 'POST').options.body);
  assert.equal(params.get('object_id'), '901234');
  assert.equal(params.get('server_id'), '987654');
  assert.equal(extractorCalls[0].url, signed);
  assert.equal(calls.some(call => call.url === signed), false, 'Ultra4Vid must retain its original no-embed-fetch path');
  assert.throws(() => plugin.__test.signedAccessUrl(embed, 'https://evil.example/embed/7SmMlbb4jjlgbPk?ftv_exp=4102444800&ftv_sig=x', 1), /HOST_OR_PATH_MISMATCH/);
  assert.throws(() => plugin.__test.signedAccessUrl(embed, 'https://ult4vid.one/embed/other?ftv_exp=4102444800&ftv_sig=x', 1), /HOST_OR_PATH_MISMATCH/);
});

test('download cards for 71Stream and Ultra4Vid never appear beside their watch options', async () => {
  const id = '5tv:movie:home-alone-1990';
  const page = 'https://5tv.rest/movie/home-alone-1990/';
  for (const host of ['71stream.one', 'ult4vid.one']) {
    const downloadUrl = `https://${host}/download/file.mp4`;
    const html = `${fixture('movie.html')}<article class="ftv-download-server"><strong>Download</strong><a href="${downloadUrl}"></a></article>`;
    const { plugin } = loadPlugin({ [page]: html });
    const listed = await plugin.getStreams({ id });
    assert.equal(listed.options.length, 2);
    assert.deepEqual(Array.from(listed.options, row => JSON.parse(row.token).url), [
      'https://71stream.one/embed/PD4AEWZuud', 'https://ult4vid.one/embed/7SmMlbb4jjlgbPk',
    ]);
    assert.ok(listed.options.every(row => JSON.parse(row.token).kind === 'server'));
    assert.ok(!listed.options.some(row => JSON.parse(row.token).url === downloadUrl));
  }
});

test('stale rc.4 watch token refreshes metadata once and matches the current link and kind', async () => {
  const id = '5tv:movie:home-alone-1990';
  const page = 'https://5tv.rest/movie/home-alone-1990/';
  const embed = 'https://71stream.one/embed/PD4AEWZuud';
  const signed = `${embed}?ftv_exp=4102444800&ftv_sig=private-short-lived-value`;
  const originalMp4 = 'https://bucket.r2.cloudflarestorage.com/video.mp4?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=fixture&X-Amz-Date=20261126T230000Z&X-Amz-Expires=10800&X-Amz-Signature=fixture&X-Amz-SignedHeaders=host';
  const token = { v: 1, id, url: embed, page, ordinal: 0, name: '71Stream', kind: 'server' };
  const calls = [];
  const diagnostics = [];
  const { plugin } = loadPlugin({}, {
    async fetch(url, options = {}) {
      calls.push({ url, options });
      if (options.method === 'POST') return htmlResponse(JSON.stringify({ success: true, data: { url: signed } }), url);
      if (url === signed) return htmlResponse(dataPageResponse(originalMp4), url);
      if (url === page) return htmlResponse(fixture('movie.html'), url);
      throw new Error(`unexpected route ${url}`);
    },
    __yume_diagnostic(value) { diagnostics.push(JSON.parse(value)); },
    async __yume_extract_v1(raw) {
      assert.equal(JSON.parse(raw).url, originalMp4);
      return JSON.stringify({ streams: [{ url: 'https://cdn.example/file.mp4', type: 'mp4' }] });
    },
  });
  await plugin.resolveStreamOption({ id, token: JSON.stringify(token) });
  assert.equal(calls.filter(call => call.url === page).length, 1, 'one bounded refresh fetches the current page');
  const params = new URLSearchParams(calls.find(call => call.options.method === 'POST').options.body);
  assert.equal(params.get('object_id'), '110058');
  assert.equal(params.get('server_id'), '542395');
  const correlated = diagnostics.filter(event => event.attemptId);
  assert.ok(correlated.length >= 5);
  assert.equal(new Set(correlated.map(event => event.attemptId)).size, 1);
  assert.ok(!JSON.stringify(diagnostics).includes('private-short-lived-value'));
  assert.ok(!JSON.stringify(diagnostics).includes('ftv_sig='));
});

test('stale signed option fails specifically when link or kind cannot be matched', async () => {
  const id = '5tv:movie:home-alone-1990';
  const page = 'https://5tv.rest/movie/home-alone-1990/';
  const tokenBase = { v: 1, id, page, ordinal: 0, name: '71Stream', kind: 'server' };
  const { plugin: mismatchPlugin, calls: mismatchCalls } = loadPlugin({ [page]: fixture('movie.html') }, {
    async __yume_extract_v1() { return JSON.stringify({ streams: [] }); },
  });
  await assert.rejects(() => mismatchPlugin.resolveStreamOption({ id, token: JSON.stringify({ ...tokenBase, url: 'https://71stream.one/embed/no-longer-listed' }) }), /5TV_SIGNED_OPTION_REFRESH_NOT_MATCHED/);
  assert.equal(mismatchCalls.filter(call => call.options.method === 'POST').length, 0);

  const legacyToken = { ...tokenBase, kind: undefined, url: 'https://71stream.one/embed/PD4AEWZuud' };
  const { plugin: legacyPlugin, calls: legacyCalls } = loadPlugin({ [page]: fixture('movie.html') }, {
    async __yume_extract_v1() { return JSON.stringify({ streams: [] }); },
  });
  await assert.rejects(() => legacyPlugin.resolveStreamOption({ id, token: JSON.stringify(legacyToken) }), /5TV_SIGNED_OPTION_TYPE_MISSING/);
  assert.equal(legacyCalls.filter(call => call.options.method === 'POST').length, 0);
});

test('stale signed option with missing current server metadata fails before the signing request', async () => {
  const id = '5tv:movie:home-alone-1990';
  const page = 'https://5tv.rest/movie/home-alone-1990/';
  const currentPage = fixture('movie.html').replace('data-server-id="542395"', '');
  const token = { v: 1, id, url: 'https://71stream.one/embed/PD4AEWZuud', page, ordinal: 0, name: '71Stream', kind: 'server' };
  const { plugin, calls } = loadPlugin({ [page]: currentPage }, {
    async __yume_extract_v1() { return JSON.stringify({ streams: [] }); },
  });
  await assert.rejects(() => plugin.resolveStreamOption({ id, token: JSON.stringify(token) }), /5TV_ACCESS_METADATA_MISSING/);
  assert.equal(calls.filter(call => call.options.method === 'POST').length, 0);
});

test('movie and episode pages without server controls report NO_STREAM_OPTIONS with page context', async () => {
  const cases = [
    ['5tv:movie:missing', 'https://5tv.rest/movie/missing/'],
    ['5tv:episode:missing-1x1', 'https://5tv.rest/episode/missing-1x1/'],
  ];
  for (const [id, url] of cases) {
    const { plugin, diagnostics } = loadPlugin({ [url]: '<html><body><main>Page has no player or server blocks</main></body></html>' });
    await assert.rejects(() => plugin.getStreams({ id }), /5TV_NO_STREAM_OPTIONS/);
    const event = diagnostics.find(row => row.stage === 'stream_options_result');
    assert.equal(event.responseKind, 'html_without_options');
    assert.equal(event.sourceCount, 0);
    assert.equal(event.httpStatus, 200);
    assert.ok(event.attemptId);
  }
});

test('extractor diagnostics report safe HTTP, candidate, accepted, and rejection summaries per attempt', async () => {
  const id = '5tv:movie:home-alone-1990';
  const page = 'https://5tv.rest/movie/home-alone-1990/';
  const embed = 'https://71stream.one/embed/x';
  const signed = `${embed}?ftv_exp=4102444800&ftv_sig=hidden`;
  const originalMp4 = 'https://bucket.r2.cloudflarestorage.com/video.mp4?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=fixture&X-Amz-Date=20261126T230000Z&X-Amz-Expires=10800&X-Amz-Signature=fixture&X-Amz-SignedHeaders=host';
  const token = JSON.stringify({ v: 1, id, url: embed, page, ordinal: 0, name: '71Stream', kind: 'server', objectId: 1, serverId: 2 });
  const { plugin, diagnostics } = loadPlugin({}, {
    async fetch(url, options = {}) {
      if (options.method === 'POST') return htmlResponse(JSON.stringify({ success: true, data: { url: signed } }), url);
      if (url === signed) return htmlResponse(dataPageResponse(originalMp4), url);
      throw new Error('unexpected test request');
    },
    async __yume_extract_v1() {
      return JSON.stringify({ streams: [], diagnostics: [
        { stage: 'PARSE', outcome: 'CANDIDATES', candidateCount: 2 },
        { stage: 'REQUEST', outcome: 'HTTP_FAILURE', httpStatus: 403, candidateCount: 2, acceptedCount: 0, errorKind: 'HTTP_403' },
        { stage: 'VERIFY', outcome: 'EMPTY', candidateCount: 2, validCount: 0 },
      ], errorCode: 'HTTP_REFUSED' });
    },
  });
  await assert.rejects(() => plugin.resolveStreamOption({ id, token }), /NO_PLAYABLE_STREAM/);
  const event = diagnostics.find(row => row.stage === 'extractor_result');
  assert.equal(event.httpStatus, 403);
  assert.equal(event.candidateCount, 2);
  assert.equal(event.acceptedCount, 0);
  assert.equal(event.extractorStage, 'REQUEST');
  assert.equal(event.extractorOutcome, 'HTTP_FAILURE');
  assert.equal(event.extractorErrorKind, 'HTTP_403');
  assert.equal(event.failureCode, 'HTTP_REFUSED');
  assert.ok(!JSON.stringify(diagnostics).includes('ftv_sig='));
});

test('signed access rejects expired, rejected, and malformed responses without calling the extractor', async () => {
  const embed = 'https://71stream.one/embed/example';
  assert.throws(() => pluginSignedAccessForTest(embed), /ACCESS_URL_EXPIRED/);

  async function attempt(responseBody, expectedError) {
    const id = '5tv:movie:home-alone-1990';
    const page = 'https://5tv.rest/movie/home-alone-1990/';
    const token = JSON.stringify({ v: 1, id, url: embed, page, ordinal: 0, name: '71Stream', kind: 'server', objectId: 110058, serverId: 542395 });
    let extractorCalled = false;
    const { plugin } = loadPlugin({}, {
      async fetch() { return htmlResponse(responseBody, 'https://5tv.rest/wp-admin/admin-ajax.php'); },
      async __yume_extract_v1() { extractorCalled = true; return JSON.stringify({ streams: [] }); },
    });
    await assert.rejects(() => plugin.resolveStreamOption({ id, token }), expectedError);
    assert.equal(extractorCalled, false);
  }
  await attempt(JSON.stringify({ success: false, data: { url: '' } }), /ACCESS_URL_REJECTED/);
  await attempt('not-json', /ACCESS_URL_INVALID_JSON/);
  await attempt(JSON.stringify({ success: true, data: { url: `${embed}?ftv_exp=1&ftv_sig=expired` } }), /ACCESS_URL_EXPIRED/);
});

function pluginSignedAccessForTest(embed) {
  const { plugin } = loadPlugin();
  return plugin.__test.signedAccessUrl(embed, `${embed}?ftv_exp=1&ftv_sig=expired`, 2);
}

test('resolver rejects cross-item, insecure, and malformed option tokens', async () => {
  const { plugin } = loadPlugin({}, { async __yume_extract_v1() { throw new Error('must not run'); } });
  const base = { v: 1, id: '5tv:movie:home-alone-1990', url: 'https://71stream.one/embed/x', page: 'https://5tv.rest/movie/home-alone-1990/', ordinal: 0, name: '71Stream' };
  await assert.rejects(() => plugin.resolveStreamOption({ id: '5tv:movie:other', token: JSON.stringify(base) }), /INVALID_STREAM_TOKEN/);
  await assert.rejects(() => plugin.resolveStreamOption({ id: base.id, token: JSON.stringify({ ...base, url: 'http://71stream.one/embed/x' }) }), /INVALID_STREAM_TOKEN/);
  await assert.rejects(() => plugin.resolveStreamOption({ id: base.id, token: '{bad' }), /INVALID_STREAM_TOKEN/);
});

test('pagination advances only when the next page link is present', () => {
  const { plugin } = loadPlugin();
  assert.equal(plugin.__test.hasNextPage(fixture('catalog.html'), 1), true);
  assert.equal(plugin.__test.hasNextPage('<html><body></body></html>', 1), false);
});

test('category catalogs support the verified tax-card layout', async () => {
  const url = 'https://5tv.rest/category/%D8%A3%D9%86%D9%85%D9%8A/';
  const { plugin } = loadPlugin({ [url]: fixture('tax-catalog.html') });
  const result = await plugin.getCatalog({ catalogId: 'anime-series', type: 'series' });
  assert.equal(result.items.length, 2);
  assert.ok(result.items.every(item => item.type === 'series' && item.nativeId.startsWith('5tv:series:')));
  assert.equal(result.items[0].year, 2026);
  assert.equal(result.page.nextCursor, '2');
});

test('custom catalog pagination preserves taxonomy path through page three and stops at the end', async () => {
  const path = catalogPaths['korean-drama'];
  const page1 = `https://5tv.rest${path}`;
  const page2 = `https://5tv.rest${path.replace(/\/$/, '')}/page/2/`;
  const page3 = `https://5tv.rest${path.replace(/\/$/, '')}/page/3/`;
  const first = fixture('tax-catalog.html');
  const second = first.replaceAll('devils-crest', 'second-page').replaceAll('/page/2/', '/page/3/');
  const third = first.replaceAll('devils-crest', 'third-page').replace(/<a class="page-numbers"[\s\S]*$/i, '</body></html>');
  const { plugin, calls } = loadPlugin({ [page1]: first, [page2]: second, [page3]: third });
  const a = await plugin.getCatalog({ catalogId: 'korean-drama', type: 'series' });
  const b = await plugin.getCatalog({ catalogId: 'korean-drama', type: 'series', cursor: '2' });
  const c = await plugin.getCatalog({ catalogId: 'korean-drama', type: 'series', cursor: '3' });
  assert.equal(a.page.nextCursor, '2');
  assert.equal(b.page.nextCursor, '3');
  assert.equal(c.page.hasMore, false);
  assert.notEqual(a.items[0].nativeId, b.items[0].nativeId);
  assert.notEqual(b.items[0].nativeId, c.items[0].nativeId);
  assert.deepEqual(Array.from(calls, call => call.url), [page1, page2, page3]);
});

test('catalog failures distinguish HTTP errors, invalid HTML, and access verification', async () => {
  const url = `https://5tv.rest${catalogPaths['korean-drama']}`;
  await assert.rejects(() => loadPlugin({ [url]: { body: '<html></html>', status: 404 } }).plugin.getCatalog({ catalogId: 'korean-drama', type: 'series' }), /HTTP_404/);
  await assert.rejects(() => loadPlugin({ [url]: 'not html' }).plugin.getCatalog({ catalogId: 'korean-drama', type: 'series' }), /EXPECTED_HTML/);
  await assert.rejects(() => loadPlugin({ [url]: '<html>Please wait while your request is being verified</html>' }).plugin.getCatalog({ catalogId: 'korean-drama', type: 'series' }), /ACCESS_VERIFICATION_REQUIRED/);
});

test('advanced discover filters come from the real search form and are type specific', async () => {
  const searchUrl = 'https://5tv.rest/search/';
  const { plugin } = loadPlugin({ [searchUrl]: fixture('discover.html') });
  const series = await plugin.getCatalogFilters({ catalogId: 'discover-series', contentType: 'series', selectedFilters: {} });
  const movies = await plugin.getCatalogFilters({ catalogId: 'discover-movies', contentType: 'movie', selectedFilters: {} });
  assert.deepEqual(Array.from(series.filters, filter => filter.key), ['category', 'genre', 'year']);
  assert.deepEqual(Array.from(movies.filters, filter => filter.key), ['category', 'genre', 'year']);
  const seriesCategories = series.filters.find(filter => filter.key === 'category').options;
  const movieCategories = movies.filters.find(filter => filter.key === 'category').options;
  assert.ok(seriesCategories.some(option => option.label === 'الدراما الكورية'));
  assert.ok(seriesCategories.some(option => option.label === 'البرامج الأسيوية'));
  assert.ok(seriesCategories.some(option => option.label === 'أنمي'));
  assert.ok(seriesCategories.every(option => !option.label.startsWith('الأفلام ')));
  assert.ok(movieCategories.some(option => option.label === 'الأفلام الأجنبية'));
  assert.ok(movieCategories.every(option => option.label.startsWith('الأفلام ')));
  assert.ok(!seriesCategories.some(option => option.label === 'اسيوي'));
  assert.ok(!movieCategories.some(option => option.label === 'اسيوي'));
  assert.ok(!series.filters.find(filter => filter.key === 'genre').options.some(option => option.label === 'فيلم تلفزيوني'));
  assert.ok(!movies.filters.find(filter => filter.key === 'genre').options.some(option => option.label === 'مسلسل يومي'));
  assert.deepEqual(Array.from(series.filters.find(filter => filter.key === 'year').options, option => [option.value, option.label]), [['11', '2026'], ['79', '2025']]);
});

function filteredSearchPage(body, nextPage) {
  const withoutPager = body.replace(/<a\b[^>]*class=["'][^"']*page-numbers[^"']*["'][^>]*>[\s\S]*?<\/a>/gi, '');
  const pager = nextPage == null ? '' : `<a class="next page-numbers" href="https://www.5tv.rest/search/?q=&amp;category%5B0%5D=15&amp;genre%5B0%5D=23&amp;ftv_year_filter%5B0%5D=79&amp;pg=${nextPage}">التالي</a>`;
  return withoutPager.replace('</body>', `${pager}</body>`);
}

test('advanced discover combines filters and preserves them through pages one, two, and three', async () => {
  const routes = {};
  const { plugin, calls } = loadPlugin(routes);
  const filters = { category: '15', genre: '23', year: '79' };
  const urls = [1, 2, 3].map(page => `https://5tv.rest${plugin.__test.discoverSearchPath('series', filters, page)}`);
  routes[urls[0]] = filteredSearchPage(fixture('tax-catalog.html'), 2);
  routes[urls[1]] = filteredSearchPage(fixture('tax-catalog.html').replaceAll('devils-crest', 'second-page'), 3);
  routes[urls[2]] = filteredSearchPage(fixture('tax-catalog.html').replaceAll('devils-crest', 'third-page'), null);
  const first = await plugin.getCatalog({ catalogId: 'discover-series', type: 'series', filters });
  const second = await plugin.getCatalog({ catalogId: 'discover-series', type: 'series', filters, cursor: '2' });
  const third = await plugin.getCatalog({ catalogId: 'discover-series', type: 'series', filters, cursor: '3' });
  assert.deepEqual(Array.from(calls, call => call.url), urls);
  assert.ok(urls[0].includes('category%5B%5D=15') && urls[0].includes('genre%5B%5D=23') && urls[0].includes('ftv_year_filter%5B%5D=79'));
  assert.ok(!urls[0].includes('pg='));
  assert.ok(urls[1].endsWith('&pg=2'));
  assert.ok(urls[2].endsWith('&pg=3'));
  assert.equal(first.page.nextCursor, '2');
  assert.equal(second.page.nextCursor, '3');
  assert.equal(third.page.hasMore, false);
  assert.ok(first.items.every(item => item.type === 'series'));
  assert.notEqual(first.items[0].nativeId, second.items[0].nativeId);
  assert.notEqual(second.items[0].nativeId, third.items[0].nativeId);
});

test('genre or year-only discover requests inject all categories for the selected content type', () => {
  const { plugin } = loadPlugin();
  const moviePath = plugin.__test.discoverSearchPath('movie', { genre: '6', year: '74' }, 1);
  const seriesPath = plugin.__test.discoverSearchPath('series', { genre: '25', year: '11' }, 2);
  const movieCategories = new URL(`https://5tv.rest${moviePath}`).searchParams.getAll('category[]');
  const seriesCategories = new URL(`https://5tv.rest${seriesPath}`).searchParams.getAll('category[]');
  assert.ok(movieCategories.includes('88'));
  assert.ok(movieCategories.includes('68'));
  assert.ok(!movieCategories.includes('15'));
  assert.ok(seriesCategories.includes('15'));
  assert.ok(seriesCategories.includes('174'));
  assert.ok(!seriesCategories.includes('88'));
  assert.ok(seriesPath.includes('genre%5B%5D=25'));
  assert.ok(seriesPath.includes('ftv_year_filter%5B%5D=11'));
  assert.ok(seriesPath.endsWith('&pg=2'));
});

test('every visible filter option is forwarded under the matching live form field', () => {
  const { plugin } = loadPlugin();
  const html = fixture('discover.html');
  for (const type of ['movie', 'series']) {
    const filters = plugin.__test.categoryOptions(html, type);
    const genres = plugin.__test.searchFormOptions(html, 'genre').filter(option =>
      type === 'movie' ? option.label !== 'مسلسل يومي' : option.label !== 'فيلم تلفزيوني',
    );
    const years = plugin.__test.searchFormOptions(html, 'ftv_year_filter');
    for (const option of filters) {
      const params = new URL(`https://5tv.rest${plugin.__test.discoverSearchPath(type, { category: option.value }, 1)}`).searchParams;
      assert.deepEqual(params.getAll('category[]'), [option.value]);
    }
    for (const option of genres) {
      const params = new URL(`https://5tv.rest${plugin.__test.discoverSearchPath(type, { genre: option.value }, 1)}`).searchParams;
      assert.deepEqual(params.getAll('genre[]'), [option.value]);
      assert.ok(params.getAll('category[]').length > 0);
    }
    for (const option of years) {
      const params = new URL(`https://5tv.rest${plugin.__test.discoverSearchPath(type, { year: option.value }, 1)}`).searchParams;
      assert.deepEqual(params.getAll('ftv_year_filter[]'), [option.value]);
      assert.ok(params.getAll('category[]').length > 0);
    }
  }
});

test('search pagination parser recognizes the actual pg query links', () => {
  const { plugin } = loadPlugin();
  assert.equal(plugin.__test.hasNextPage('<a class="page-numbers" href="https://www.5tv.rest/search/?q&amp;genre%5B0%5D=23&amp;pg=2">2</a>', 1), true);
  assert.equal(plugin.__test.hasNextPage('<a class="page-numbers" href="https://www.5tv.rest/search/?q&amp;genre%5B0%5D=23&amp;pg=3">3</a>', 1), false);
});

test('an incompatible category is cleared without a technical combination error', async () => {
  const url = 'https://5tv.rest/latest-series/';
  const { plugin, calls } = loadPlugin({ [url]: filteredSearchPage(fixture('tax-catalog.html'), null) });
  const result = await plugin.getCatalog({ catalogId: 'discover-series', type: 'series', filters: { category: '88' } });
  assert.equal(calls[0].url, url);
  assert.ok(result.items.every(item => item.type === 'series'));
  assert.equal(result.page.hasMore, false);
});

test('empty filtered results are successful while network failures remain errors', async () => {
  const routes = {};
  const { plugin } = loadPlugin(routes);
  const filters = { category: '68', genre: '25' };
  const url = `https://5tv.rest${plugin.__test.discoverSearchPath('movie', filters, 1)}`;
  routes[url] = '<html><body><div class="ftv-search-empty">لا توجد نتائج مطابقة</div></body></html>';
  const empty = await plugin.getCatalog({ catalogId: 'discover-movies', type: 'movie', filters });
  assert.deepEqual(Array.from(empty.items), []);
  assert.equal(empty.page.hasMore, false);
  const failed = loadPlugin().plugin;
  await assert.rejects(() => failed.getCatalog({ catalogId: 'discover-movies', type: 'movie', filters }), /NETWORK_ERROR/);
});
