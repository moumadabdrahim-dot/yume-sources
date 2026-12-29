const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const pluginPath = path.join(root, 'plugins', 'witanime', 'witanime.js');
const code = fs.readFileSync(pluginPath, 'utf8');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'plugins', 'witanime', 'manifest.json'), 'utf8'));
const base = 'https://witanime.site';
const media = 'https://media.example.test';
const poster = 'https://images.witanime.site/posters/sample.jpg';
const ids = ['popular-episodes', 'latest-episodes', 'latest-movies', 'popular-series', 'popular-movies', 'season-highlights'];

const main = (body) => '<html><main>' + body + '</main></html>';
const card = (url, title) => '<a href="' + url + '"><img alt="" src="' + poster + '"><h3><bdi>' + title + '</bdi></h3></a>';
const section = (title, body, tag = 'section') => '<' + tag + '><h2>' + title + '</h2>' + body + '</' + tag + '>';
const seriesCard = card(base + '/anime/same', 'الاسم &amp; Same');
const movieCard = card('/movie/same', 'Same Movie');
const home = main(
  section('الأكثر مشاهدة', card('/watch/same/12', 'Same')) +
  section('أحدث الحلقات', card('/watch/same/13', 'Same') + card('/watch/same/12.5', 'Same') + card('/watch/another/1', 'Another')) +
  section('أحدث الأفلام', movieCard) +
  section('أكثر الأنميات مشاهدة', seriesCard) +
  section('أكثر الأفلام مشاهدة', card('/movie/other', 'Other Movie')) +
  section('أشهر أنميات الموسم', '<a href="/anime/another"><img alt="" src="' + poster + '"><span dir="ltr">Another</span></a>', 'aside') +
  section('تابع المشاهدة', card('/anime/private', 'Not in plugin'))
);
const series = main('<h1>الاسم</h1><script type="application/ld+json">' + JSON.stringify({
  '@context': 'https://schema.org', '@type': 'TVSeries', url: base + '/anime/same',
  name: 'الاسم', alternateName: ['同じ', 'Same & Different', 'SAME & DIFFERENT'], originalName: '同じ',
  datePublished: '2024-01-02', genre: ['Action', 'Action', 'Drama'], aggregateRating: { ratingValue: 8.2 },
  description: 'A fictional title.', image: poster, logo: media + '/logo.png',
  sameAs: [
    'https://www.imdb.com/title/tt1234567/',
    'https://www.themoviedb.org/movie/10',
    'https://www.themoviedb.org/tv/11',
    'https://myanimelist.net/anime/12/Same',
    'https://anidb.net/anime/13'
  ]
}) + '</script><div data-episode-list><div data-season="2">' +
  '<a href="/watch/same/special">الحلقة الخاصة</a><a href="/watch/same/13">الحلقة 13</a>' +
  '<a href="/watch/same/12.5">الحلقة 12.5</a><a href="/watch/same/12">الحلقة 12</a>' +
  '<a href="/watch/same/12">Repeated episode</a><a href="/watch/other/1">Wrong title</a>' +
  '</div></div>');
const movie = main('<h1>Same Movie</h1><script type="application/ld+json">' + JSON.stringify({
  '@type': 'Movie', name: 'Same Movie', duration: 'PT1H41M'
}) + '</script><a href="/watch/movie/same">شاهد الفيلم</a>');
const watch = main(
  '<iframe src="https://www.ok.ru/videoembed/999"></iframe>' +
  '<div data-player><iframe src="https://www.ok.ru/videoembed/123"></iframe>' +
  '<iframe src="https://www.4shared.com/ad.html"></iframe></div>' +
  '<video data-language="ja" src="' + media + '/master.m3u8" type="application/vnd.apple.mpegurl">' +
  '<track kind="subtitles" src="' + media + '/ar.vtt" srclang="ar" label="العربية">' +
  '<track kind="subtitles" src="' + media + '/unknown.srt">' +
  '<track kind="chapters" src="' + media + '/hidden.vtt"></video>' +
  '<video><source src="' + media + '/episode.mp4" data-quality="720p" data-language="ar">' +
  '<source src="' + media + '/manifest.mpd"><source src="' + media + '/advert.html" type="video/mp4">' +
  '<source src="' + media + '/archive.zip" type="video/mp4"></video>' +
  '<a href="' + media + '/download.mp4" download>download</a>'
);
const fixture = {
  '/': home, '/browse': main(seriesCard + seriesCard + movieCard + '<a rel="next" href="/browse/page/2">التالي</a>'),
  '/browse/page/2': main(card('/anime/another', 'Another')),
  '/movies': main(movieCard + seriesCard + '<a rel="next" href="?page=2">Next</a>'),
  '/movies?page=2': main('<p>لا توجد أفلام</p>'),
  '/anime/same': series, '/movie/same': movie,
  '/watch/same/12.5': watch, '/watch/movie/same': watch
};
function createRoutes(extra = {}) {
  const routes = Object.fromEntries(Object.entries(fixture).map(([key, value]) => [base + key, { body: value }]));
  for (const [name, type] of [['master.m3u8','application/vnd.apple.mpegurl'], ['episode.mp4','video/mp4'], ['manifest.mpd','application/dash+xml']]) {
    routes[media + '/' + name] = { mime: type };
  }
  return Object.assign(routes, extra);
}
function bootstrap(routes) {
  globalThis.module = { exports: {} };
  globalThis.calls = [];
  globalThis.routeCounts = {};
  globalThis.fetch = async function (url, options) {
    calls.push({ url, options });
    var value = routes[url];
    if (!value || value.error) throw new Error("Fixture network failure");
    if (Array.isArray(value.body)) {
      var index = routeCounts[url] || 0;
      routeCounts[url] = index + 1;
      value = Object.assign({}, value, { body: value.body[Math.min(index, value.body.length - 1)] });
    }
    var status = value.status || 200;
    return {
      status: status, ok: status >= 200 && status < 300, url: value.url || url,
      headers: { get: function (name) {
        name = String(name).toLowerCase();
        if (name === "content-type") return value.mime || null;
        return value.headers && value.headers[name] || null;
      } },
      text: async function () { return value.body; }
    };
  };
}
function load(routes = createRoutes()) {
  const context = vm.createContext({});
  vm.runInContext('(' + bootstrap.toString() + ')(' + JSON.stringify(routes) + ');\n' + code, context);
  return { plugin: context.module.exports, calls: context.calls, context };
}
function json(value) { return JSON.parse(JSON.stringify(value)); }
function catalog(catalogId, type, extra = {}) { return { catalogId, type, ...extra }; }

if (process.argv.includes('--contract') || process.argv.includes('--quickjs')) {
  Promise.resolve().then(async () => {
    const routes = createRoutes({ [base + '/search?q=Same']: { body: main(seriesCard + movieCard) } });
    const cases = [
      ['HOME', 'getHome', {}],
      ['CATALOG', 'getCatalog', catalog('browse-series', 'series')],
      ['CATALOG_FILTERS', 'getCatalogFilters', catalog('browse-series', 'series')],
      ['SEARCH', 'search', { groupId: 'movies', query: 'Same' }],
      ['DETAILS', 'getDetails', { id: 'series:same' }],
      ['DETAILS', 'getDetails', { id: 'movie:same' }],
      ['STREAMS', 'getStreams', { id: 'episode:same/12.5' }]
    ];
    let invoke;
    let dispose = () => {};
    if (process.argv.includes('--quickjs')) {
      const { getQuickJS } = require(process.argv[process.argv.indexOf('--quickjs') + 1]);
      const engine = (await getQuickJS()).newContext();
      const initialized = engine.unwrapResult(engine.evalCode('(' + bootstrap.toString() + ')(' + JSON.stringify(routes) + ');\n' + code));
      initialized.dispose();
      dispose = () => engine.dispose();
      invoke = (method, args) => {
        const call = 'module.exports[' + JSON.stringify(method) + '](' + JSON.stringify(args) + ')';
        const started = engine.unwrapResult(engine.evalCode('globalThis.contractResult = null; ' + call +
          '.then(value => { contractResult = JSON.stringify({ value }); }, error => { contractResult = JSON.stringify({ error: String(error) }); }); void 0;'));
        started.dispose();
        const jobs = engine.runtime.executePendingJobs();
        if (jobs.error) {
          try { throw new Error(JSON.stringify(engine.dump(jobs.error))); } finally { jobs.error.dispose(); }
        }
        const result = engine.getProp(engine.global, 'contractResult');
        try {
          const output = JSON.parse(engine.getString(result));
          if (output.error) throw new Error(output.error);
          return output.value;
        } finally { result.dispose(); }
      };
    } else {
      const { plugin } = load(routes);
      invoke = (method, args) => plugin[method](args);
    }
    try {
      const records = [];
      for (const [action, method, args] of cases) records.push({ action, args, output: await invoke(method, args) });
      const id = 'episode:same/12.5';
      const token = records.at(-1).output.options[1].token;
      const args = { id, token };
      records.push({ action: 'RESOLVE_STREAM_OPTION', args, output: await invoke('resolveStreamOption', args) });
      assert.equal(records[0].output.sections.length, 6);
      assert.equal(records.at(-1).output.streams[0].type, 'hls');
      console.log(JSON.stringify(records));
    } finally { dispose(); }
  }).catch((error) => { console.error(error); process.exitCode = 1; });
} else {
  test('manifest matches HOME, browse and action contract, and is published in the official index', async () => {
    const { plugin } = load();
    const source = manifest.scrapers[0];
    assert.equal(manifest.apiVersion, 2);
    assert.equal(source.version, '0.1.7');
    assert.equal(source.autoInstall, true);
    assert.match(code, /VERSION = "0\.1\.7"/);
    assert.deepEqual(Object.keys(plugin).sort(), ['getCatalog','getCatalogFilters','getDetails','getHome','getStreams','resolveStreamOption','search'].sort());
    assert.deepEqual(source.catalogs.filter(row => row.capabilities.includes('home')).map(row => row.id), ids);
    assert.ok(source.catalogs.every(row => !row.discoverCategory));
    const index = JSON.parse(fs.readFileSync(path.join(root, 'official-index.json'), 'utf8'));
    const entry = index.plugins.find(row => row.id === 'witanime');
    assert.equal(entry.version, '0.1.7');
    assert.equal(entry.autoInstall, true);
  });

  test('all real Home section shapes share stable series identities and deduplicate episodes', async () => {
    const { plugin, calls } = load();
    const { sections } = json(await plugin.getHome());
    assert.deepEqual(sections.map(row => row.id), ids);
    assert.deepEqual(sections[1].items.map(row => row.nativeId), ['series:same', 'series:another']);
    assert.equal(sections[1].items[0].poster, poster);
    assert.equal(sections[2].items[0].nativeId, 'movie:same');
    assert.equal(sections[3].items[0].nativeId, 'series:same');
    assert.equal(sections[4].items[0].nativeId, 'movie:other');
    assert.equal(sections[5].items[0].nativeId, 'series:another');
    assert.equal(calls.length, 1);
  });

  test('browse follows only server-provided next cursors, rejects mismatches, and preserves explicit empty results', async () => {
    const { plugin, calls } = load();
    const page = json(await plugin.getCatalog(catalog('browse-series', 'series')));
    assert.deepEqual(page.items.map(row => row.nativeId), ['series:same']);
    assert.equal(page.page.nextCursor, '/browse/page/2');
    assert.equal((await plugin.getCatalog(catalog('browse-series', 'series', { cursor: page.page.nextCursor }))).items[0].nativeId, 'series:another');
    const films = await plugin.getCatalog(catalog('browse-movies', 'movie'));
    assert.deepEqual(json(films.items).map(row => row.nativeId), ['movie:same']);
    assert.deepEqual(json(await plugin.getCatalog(catalog('browse-movies', 'movie', { cursor: films.page.nextCursor }))), {
      catalogId: 'browse-movies', items: [], page: { hasMore: false }
    });
    await assert.rejects(plugin.getCatalog(catalog('browse-movies', 'movie', { cursor: '/browse/page/2' })), /INVALID_CURSOR/);
    await assert.rejects(plugin.getCatalog(catalog('browse-movies', 'series')), /CATALOG_TYPE/);
    await assert.rejects(plugin.getCatalog(catalog('browse-series', 'series', { cursor: 'https://evil.example.test/browse/page/2' })), /INVALID_CURSOR/);
    await assert.rejects(plugin.getCatalog(catalog('browse-series', 'series', { cursor: '?page=%E0%A4%A' })), /INVALID_CURSOR/);
    assert.equal(calls.length, 4);
  });

test('unknown filters are rejected and a cleared selection starts at page one', async () => {
    const { plugin } = load();
  for (const filters of [{ genre: '1' }, { unknown: '2024' }]) {
    await assert.rejects(plugin.getCatalog(catalog('browse-series', 'series', { filters })), /UNSUPPORTED_FILTER/);
    }
    assert.equal((await plugin.getCatalog(catalog('browse-series', 'series', { filters: {} }))).items[0].nativeId, 'series:same');
  });

test('dynamic filters mirror the real WitAnime controls and encode selected values', async () => {
  const filterPage = main(
    '<input type="checkbox" value="action" data-genre-name="أكشن" wire:model="selectedGenres">' +
    '<label><input type="radio" value="ongoing" wire:model="selectedStatus">مستمر</label>' +
    '<label><input type="radio" value="2024" wire:model="selectedYear">2024</label>' +
    seriesCard + '<a rel="next" href="/browse?genres%5B%5D=action&status=ongoing&page=2">التالي</a>'
  );
  const routes = createRoutes({
    [base + '/browse']: { body: filterPage },
    [base + '/browse?genres%5B%5D=action&status=ongoing']: { body: main(seriesCard + '<a rel="next" href="/browse?genres%5B%5D=action&status=ongoing&page=2">التالي</a>') },
    [base + '/browse?genres%5B%5D=action&status=ongoing&page=2']: { body: main(card('/anime/another', 'Another')) }
  });
  const { plugin, calls } = load(routes);
  const result = json(await plugin.getCatalogFilters(catalog('browse-series', 'series')));
  assert.deepEqual(result.filters.map(row => row.key), ['genres', 'status', 'year']);
  assert.deepEqual(result.filters[0].options, [{ value: 'action', label: 'أكشن' }]);
  assert.equal(result.filters[1].options[0].label, 'مستمر');
  const first = await plugin.getCatalog(catalog('browse-series', 'series', { filters: { genres: 'action', status: 'ongoing' } }));
  assert.equal(first.items[0].nativeId, 'series:same');
  assert.equal(first.page.nextCursor, '/browse?genres%5B%5D=action&status=ongoing&page=2');
  assert.equal((await plugin.getCatalog(catalog('browse-series', 'series', { filters: { genres: 'action', status: 'ongoing' }, cursor: first.page.nextCursor }))).items[0].nativeId, 'series:another');
  assert.ok(calls.some(call => call.url.endsWith('/browse?genres%5B%5D=action&status=ongoing')));
});

  test('search preserves Unicode and punctuation, splits movie and series groups and deduplicates', async () => {
    const queries = ['العربية + &', 'English alt', '同じ', 'Tōkyō'];
    const routes = createRoutes(Object.fromEntries(queries.map(q => [base + '/search?q=' + encodeURIComponent(q), {
      body: main(movieCard + seriesCard + seriesCard)
    }])));
    const { plugin, calls } = load(routes);
    for (const query of queries) {
      assert.deepEqual(json((await plugin.search({ groupId: 'series', query })).items).map(row => row.nativeId), ['series:same']);
      assert.deepEqual(json((await plugin.search({ groupId: 'movies', query })).items).map(row => row.nativeId), ['movie:same']);
    }
    assert.equal(calls.length, 8);
    assert.deepEqual(json((await plugin.search({ groupId: 'series', query: ' ' })).items), []);
    await assert.rejects(plugin.search({ groupId: 'movies', query: 'Same', cursor: '2' }), /INVALID_CURSOR/);
  });

  test('details carry confirmed identity fields and retain fractional and special episode routes', async () => {
    const { plugin } = load();
    const details = json(await plugin.getDetails({ id: 'series:same' }));
    assert.equal(details.item.title, 'الاسم');
    assert.equal(details.item.searchTitle, 'Same & Different');
    assert.deepEqual(details.item.alternateTitles, ['同じ', 'Same & Different']);
    assert.deepEqual(details.item.externalIds, { imdb: 'tt1234567', tmdb: '11', mal: '12', anidb: '13' });
    assert.deepEqual(details.item.genres, ['Action', 'Drama']);
    assert.equal(details.item.year, 2024);
    assert.equal(details.item.rating, 8.2);
    assert.equal(details.item.logo, media + '/logo.png');
    assert.deepEqual(details.episodes.map(ep => ep.nativeId), ['episode:same/12', 'episode:same/12.5', 'episode:same/13', 'episode:same/special']);
    assert.deepEqual(details.episodes.map(ep => ep.episode ?? null), [12, null, 13, null]);
    assert.ok(details.episodes.every(ep => ep.season === 2));
    const film = json(await plugin.getDetails({ id: 'movie:same' }));
    assert.equal(film.item.type, 'movie');
    assert.equal(film.item.runtime, 101);
    assert.equal(film.item.hasParentStreams, true);
    assert.deepEqual(film.episodes, []);
  });

  test('large episode lists stay ordered without invented seasons; malformed data fails explicitly', async () => {
    const large = Array.from({ length: 1400 }, (_, idx) => '<a href="/watch/same/' + (1400 - idx) + '">Episode</a>').join('');
    const { plugin } = load(createRoutes({ [base + '/anime/same']: { body: main('<h1>Title</h1><div data-episode-list>' + large + '</div>') } }));
    const episodes = (await plugin.getDetails({ id: 'series:same' })).episodes;
    assert.equal(episodes.length, 1400);
    assert.equal(episodes[0].episode, 1);
    assert.equal(episodes.at(-1).episode, 1400);
    assert.equal(episodes[0].season, undefined);
    await assert.rejects(plugin.getDetails({ id: 'episode:same/1' }), /TITLE_REQUIRED/);
    await assert.rejects(plugin.getDetails({ id: 'movie:../same' }), /INVALID_ID/);
  });

  test('public options are deferred, keep HLS master/subtitles and preserve audio labels', async () => {
    const { plugin, calls } = load();
    const id = 'episode:same/12.5';
    const options = (await plugin.getStreams({ id })).options;
    assert.equal(options.length, 4);
    assert.equal(options[0].title, 'سيرفر 1');
    assert.ok(calls.every(entry => entry.url.startsWith(base)));
    assert.equal(options[1].language, 'ja');
    assert.equal(options[2].language, 'ar');
    assert.equal(options[2].quality, '720p');
    const hls = json((await plugin.resolveStreamOption({ id, token: options[1].token })).streams[0]);
    assert.equal(hls.url, media + '/master.m3u8');
    assert.equal(hls.type, 'hls');
    assert.deepEqual(hls.subtitles.map(s => s.language), ['ar', 'und']);
    assert.equal(calls.at(-1).options.method, 'HEAD');
    assert.equal((await plugin.resolveStreamOption({ id, token: options[2].token })).streams[0].type, 'mp4');
    assert.equal((await plugin.resolveStreamOption({ id, token: options[3].token })).streams[0].type, 'dash');
    await assert.rejects(plugin.resolveStreamOption({ id: 'episode:same/13', token: options[1].token }), /INVALID_OPTION/);
    const film = (await plugin.getStreams({ id: 'movie:same' })).options;
    assert.equal(film[0].nativeId, 'movie:same');
    await assert.rejects(plugin.getStreams({ id: 'series:same' }), /WATCH_LINK_UNAVAILABLE/);
  });

  test('registered public embed uses native bridge at resolution; other frames and archives never become streams', async () => {
    const { plugin, context } = load();
    const id = 'episode:same/12.5';
    const token = (await plugin.getStreams({ id })).options[0].token;
    await assert.rejects(plugin.resolveStreamOption({ id, token }), /EXTRACTOR_UNAVAILABLE/);
    let request;
    context.__yume_extract_v1 = async (raw) => {
      request = JSON.parse(raw);
      return { streams: [
        { url: media + '/master.m3u8', type: 'HLS' },
        { url: media + '/opaque-video', type: 'WEBM' },
        { url: media + '/archive.zip', type: 'MP4' }
      ] };
    };
    const result = await plugin.resolveStreamOption({ id, token });
    assert.equal(request.url, 'https://www.ok.ru/videoembed/123');
    assert.equal(result.streams.length, 2);
    assert.equal(result.streams[0].type, 'hls');
    assert.equal(result.streams[1].type, 'webm');
  });

  test('CSRF sources manifest exposes deferred servers and resolves only the selected gate', async () => {
    const embed = 'https://app.videas.fr/embed/media/01234567-0123-4567-89ab-0123456789ab/';
    const watchPage = main('<meta name="csrf-token" content="csrf-fixture">' +
      '<div data-player x-data="watchPlayer({ sourcesUrl: \'/watch/same/12.5/sources\' })"></div>');
    const payload = JSON.stringify({
      players: { FHD: [{ token: 'stream-token', label: 'Videa', version: 'sub', lang: 'jp' }] },
      downloads: { HD: [{ token: 'download-token', label: 'GoFile', version: 'sub', lang: 'jp' }] }
    });
    const routes = createRoutes({
      [base + '/watch/same/12.5']: { body: watchPage, headers: { 'set-cookie': 'XSRF-TOKEN=csrf-fixture; Path=/, witanime-session=session-fixture; Path=/' } },
      [base + '/watch/same/12.5/sources']: { body: payload },
      [base + '/watch/stream-source/stream-token']: { body: JSON.stringify({ gateUrl: '/watch/stream-gate/stream-token' }) },
      [base + '/watch/stream-gate/stream-token']: { status: 302, headers: { location: embed } }
    });
    const { plugin, context, calls } = load(routes);
    const id = 'episode:same/12.5';
    const options = (await plugin.getStreams({ id })).options;
    // `downloads` are not playback choices and must not reach the player.
    assert.deepEqual(Array.from(options, option => option.title), ['Videa']);
    assert.equal(options[0].quality, 'FHD');
    assert.equal(options[0].language, 'jp');
    const pageCall = calls.find(call => call.url.endsWith('/watch/same/12.5'));
    assert.ok(pageCall);
    assert.equal(pageCall.options.headers['Accept-Language'], 'ar,en-US;q=0.9,en;q=0.8');
    assert.equal(pageCall.options.headers['Upgrade-Insecure-Requests'], '1');
    assert.equal(pageCall.options.headers['Sec-Fetch-Dest'], 'document');
    assert.equal(pageCall.options.headers['Sec-Fetch-Mode'], 'navigate');
    assert.equal(pageCall.options.headers['Sec-Fetch-Site'], 'same-origin');
    assert.equal(pageCall.options.headers.Referer, base + '/');
    const sourceCall = calls.find(call => call.url.endsWith('/sources') && call.options.method === 'POST');
    assert.ok(sourceCall);
    assert.equal(calls.filter(call => call.url.endsWith('/watch/same/12.5')).length, 1);
    assert.match(sourceCall.options.headers.Cookie, /XSRF-TOKEN=csrf-fixture/);
    assert.match(sourceCall.options.headers.Cookie, /witanime-session=session-fixture/);
    context.__yume_extract_v1 = async raw => {
      const request = JSON.parse(raw);
      assert.equal(request.url, embed);
      assert.equal(request.headers, undefined);
      return { streams: [
        { url: media + '/selected.m3u8', type: 'hls', headers: {}, referrer: 'https://app.videas.fr/' },
        { url: media + '/opaque', type: 'WEBM' }
      ] };
    };
    const resolved = await plugin.resolveStreamOption({ id, token: options[0].token });
    assert.equal(resolved.streams[0].url, media + '/selected.m3u8');
    assert.equal(resolved.streams[0].type, 'hls');
    assert.equal(resolved.streams[0].headers.Referer, 'https://app.videas.fr/');
    assert.equal(resolved.streams[1].type, 'webm');
    const externalCalls = calls.filter(call => call.url.startsWith(media + '/'));
    assert.equal(externalCalls.length, 0);
    assert.equal(calls.filter(call => call.url.endsWith('/stream-source/stream-token')).length, 1);
    assert.equal(calls.filter(call => call.url.endsWith('/stream-source/download-token')).length, 0);
  });

  test('watch redirects stay same-site and data-watch-config supplies the sources endpoint', async () => {
    const embed = 'https://app.videas.com/embed/media/01234567-0123-4567-89ab-0123456789ab/';
    const watchPage = main('<meta content="csrf-config" name="csrf-token">' +
      '<div data-watch-config="{&quot;sourcesUrl&quot;:&quot;\\/watch\\/same\\/12.5\\/sources&quot;}"></div>');
    const routes = createRoutes({
      [base + '/watch/same/12.5']: { status: 302, headers: { location: '/watch/same/12.5/final' } },
      [base + '/watch/same/12.5/final']: { body: watchPage, headers: { 'set-cookie': 'session-config=one; Path=/' } },
      [base + '/watch/same/12.5/sources']: { body: JSON.stringify({ players: { HD: [{ token: 'config-token', label: 'Videas', lang: 'jp' }] } }) },
      [base + '/watch/stream-source/config-token']: { body: JSON.stringify({ gateUrl: '/watch/stream-gate/config-token' }) },
      [base + '/watch/stream-gate/config-token']: { status: 302, headers: { location: embed } }
    });
    const { plugin, calls } = load(routes);
    const options = (await plugin.getStreams({ id: 'episode:same/12.5' })).options;
    assert.equal(options.length, 1);
    const sourceCall = calls.find(call => call.url.endsWith('/sources'));
    assert.ok(sourceCall);
    assert.equal(sourceCall.options.headers.Referer, base + '/watch/same/12.5/final');
    assert.equal(sourceCall.options.headers['X-CSRF-TOKEN'], 'csrf-config');
    assert.match(sourceCall.options.headers.Cookie, /session-config=one/);
    assert.equal(calls.filter(call => call.url.endsWith('/watch/same/12.5')).length, 1);
    assert.equal(calls.filter(call => call.url.endsWith('/watch/same/12.5/final')).length, 1);
  });

  test('watch manifests do not require a semantic main element', async () => {
    const watchPage = '<html><head><meta name="csrf-token" content="csrf-no-main"></head>' +
      '<div data-watch-config="{&quot;sourcesUrl&quot;:&quot;\/watch\/same\/12.5\/sources&quot;}"></div></html>';
    const routes = createRoutes({
      [base + '/watch/same/12.5']: { body: watchPage },
      [base + '/watch/same/12.5/sources']: { body: JSON.stringify({ players: { HD: [{ token: 'no-main-token', label: 'Videas' }] } }) }
    });
    const { plugin } = load(routes);
    assert.equal((await plugin.getStreams({ id: 'episode:same/12.5' })).options.length, 1);
  });

  test('watch source configuration cannot redirect the session to another origin', async () => {
    const watchPage = main('<meta name="csrf-token" content="csrf-external">' +
      '<div data-watch-config="{&quot;sourcesUrl&quot;:&quot;https://evil.example.test/sources&quot;}"></div>');
    const { plugin } = load(createRoutes({ [base + '/watch/same/12.5']: { body: watchPage } }));
    await assert.rejects(plugin.getStreams({ id: 'episode:same/12.5' }), /INVALID_SOURCES_URL/);
  });

  test('rate-limited sources stop before any fallback even when a player is present', async () => {
    const { plugin, calls } = load(createRoutes({
      [base + '/watch/same/12.5/sources']: { status: 429, headers: { 'retry-after': '60' } }
    }));
    await assert.rejects(plugin.getStreams({ id: 'episode:same/12.5' }), /SOURCES_HTTP_429/);
    assert.equal(calls.length, 2);
  });

  test('a gate URL supplied by sources cannot send browser session data to another origin', async () => {
    const id = 'episode:same/12.5';
    const { plugin, calls } = load(createRoutes({
      [base + '/watch/same/12.5/sources']: { body: '{"players":[{"token":"fixture-option","label":"OK.ru"}]}' },
      [base + '/watch/stream-source/fixture-option']: { body: '{"gateUrl":"https://unrelated.example.org/iframe"}' }
    }));
    const [option] = (await plugin.getStreams({ id })).options;
    await assert.rejects(plugin.resolveStreamOption({ id, token: option.token }), /GATE_INVALID_URL/);
    assert.ok(calls.every(call => call.url.startsWith(base + '/')));
  });

  test('gate option identity survives rotating source tokens and uses the current session token once', async () => {
    const embed = 'https://app.videas.com/embed/media/01234567-0123-4567-89ab-0123456789ab/';
    const watchPage = main('<meta name="csrf-token" content="csrf-fixture">' +
      '<div data-player x-data="watchPlayer({ sourcesUrl: \'/watch/same/12.5/sources\' })"></div>');
    const first = JSON.stringify({ players: { HD: [{ token: 'rotated-token-a', label: 'Videa', version: 'sub', lang: 'jp' }] } });
    const second = JSON.stringify({ players: { HD: [{ token: 'rotated-token-b', label: 'Videa', version: 'sub', lang: 'jp' }] } });
    const routes = createRoutes({
      [base + '/watch/same/12.5']: { body: watchPage, headers: { 'set-cookie': 'XSRF-TOKEN=csrf-fixture; Path=/, witanime-session=session-fixture; Path=/' } },
      [base + '/watch/same/12.5/sources']: { body: [first, second] },
      [base + '/watch/stream-source/rotated-token-b']: { body: JSON.stringify({ gateUrl: '/watch/stream-gate/rotated-token-b' }) },
      [base + '/watch/stream-gate/rotated-token-b']: { status: 302, headers: { location: embed } }
    });
    const { plugin, context, calls } = load(routes);
    const id = 'episode:same/12.5';
    const option = (await plugin.getStreams({ id })).options[0];
    assert.doesNotMatch(option.token, /rotated-token-a|rotated-token-b/);
    context.__yume_extract_v1 = async raw => {
      assert.equal(JSON.parse(raw).url, embed);
      return { streams: [{ url: media + '/master.m3u8', type: 'HLS' }] };
    };
    const resolved = await plugin.resolveStreamOption({ id, token: option.token });
    assert.equal(resolved.streams[0].type, 'hls');
    assert.equal(calls.filter(call => call.url.endsWith('/watch/same/12.5')).length, 2);
    assert.equal(calls.filter(call => call.url.endsWith('/stream-source/rotated-token-a')).length, 0);
    assert.equal(calls.filter(call => call.url.endsWith('/stream-source/rotated-token-b')).length, 1);
  });

  test('sources parser accepts array and version-group payloads without silently dropping unnamed servers', async () => {
    const watchPage = main('<meta name="csrf-token" content="csrf-fixture">' +
      '<div data-player x-data="watchPlayer({ sourcesUrl: \'/watch/same/12.5/sources\' })"></div>');
    const payload = JSON.stringify({
      players: [{ token: 'array-token', host: 'Videas', quality: 'HD', lang: 'jp' }],
      versions: { dub: { players: [{ token: 'dub-token', provider: 'OK.ru', quality: 'FHD', lang: 'ar' }] } }
    });
    const routes = createRoutes({
      [base + '/watch/same/12.5']: { body: watchPage },
      [base + '/watch/same/12.5/sources']: { body: payload }
    });
    const { plugin } = load(routes);
    const options = (await plugin.getStreams({ id: 'episode:same/12.5' })).options;
    assert.deepEqual(Array.from(options, option => [option.title, option.quality, option.language]), [
      ['Videas', 'HD', 'jp'], ['OK.ru', 'FHD', 'ar']
    ]);
  });

  test('players-only filtering excludes top-level and nested version downloads', async () => {
    const watchPage = main('<meta name="csrf-token" content="csrf-downloads">' +
      '<div data-player x-data="watchPlayer({ sourcesUrl: \'/watch/same/12.5/sources\' })"></div>');
    const payload = JSON.stringify({
      players: { HD: [{ token: 'player-top', label: 'Videas', lang: 'jp' }] },
      downloads: { HD: [{ token: 'download-top', label: 'GoFile', lang: 'jp' }] },
      versions: [
        { version: 'sub', players: [{ token: 'player-version', label: 'OK.ru', quality: 'FHD', lang: 'jp' }],
          downloads: [{ token: 'download-version', label: 'Mega', quality: 'FHD', lang: 'jp' }] },
        { version: 'dub', downloads: [{ token: 'download-array', label: 'GoFile', quality: 'HD', lang: 'ar' }] },
        { version: 'typed', sources: [
          { token: 'typed-player', label: 'Videas', type: 'stream', quality: 'HD', lang: 'jp' },
          { token: 'typed-download', label: 'MediaFire', type: 'download', quality: 'HD', lang: 'jp' }
        ] }
      ]
    });
    const { plugin } = load(createRoutes({
      [base + '/watch/same/12.5']: { body: watchPage },
      [base + '/watch/same/12.5/sources']: { body: payload }
    }));
    const options = (await plugin.getStreams({ id: 'episode:same/12.5' })).options;
    assert.deepEqual(Array.from(options, option => option.title), ['Videas', 'OK.ru', 'Videas']);
    assert.equal(options.some(option => /GoFile|Mega|MediaFire/.test(option.title)), false);
  });

  test('concurrent watch sessions keep cookies isolated per episode', async () => {
    const page = key => main('<meta name="csrf-token" content="csrf-' + key + '">' +
      '<div data-player x-data="watchPlayer({ sourcesUrl: \'/watch/' + key + '/sources\' })"></div>');
    const routes = createRoutes({
      [base + '/watch/same/12.5']: { body: page('a'), headers: { 'set-cookie': 'session-a=one; Path=/' } },
      [base + '/watch/another/1']: { body: page('b'), headers: { 'set-cookie': 'session-b=two; Path=/' } },
      [base + '/watch/a/sources']: { body: JSON.stringify({ players: { HD: [{ token: 'token-a', label: 'Videa' }] } }) },
      [base + '/watch/b/sources']: { body: JSON.stringify({ players: { HD: [{ token: 'token-b', label: 'Videa' }] } }) }
    });
    const { plugin, calls } = load(routes);
    await Promise.all([
      plugin.getStreams({ id: 'episode:same/12.5' }),
      plugin.getStreams({ id: 'episode:another/1' })
    ]);
    const sourceCalls = calls.filter(call => call.url.endsWith('/sources'));
    assert.equal(sourceCalls.length, 2);
    assert.match(sourceCalls.find(call => call.url.endsWith('/a/sources')).options.headers.Cookie, /session-a=one/);
    assert.doesNotMatch(sourceCalls.find(call => call.url.endsWith('/a/sources')).options.headers.Cookie, /session-b=two/);
    assert.match(sourceCalls.find(call => call.url.endsWith('/b/sources')).options.headers.Cookie, /session-b=two/);
    assert.doesNotMatch(sourceCalls.find(call => call.url.endsWith('/b/sources')).options.headers.Cookie, /session-a=one/);
  });

  test('ambiguous duplicate gate servers are kept visible but never resolved as another server', async () => {
    const watchPage = main('<meta name="csrf-token" content="csrf-fixture">' +
      '<div data-player x-data="watchPlayer({ sourcesUrl: \'/watch/same/12.5/sources\' })"></div>');
    const payload = JSON.stringify({ players: { HD: [
      { token: 'duplicate-a', label: 'Videa', lang: 'jp' },
      { token: 'duplicate-b', label: 'Videa', lang: 'jp' }
    ] } });
    const routes = createRoutes({
      [base + '/watch/same/12.5']: { body: watchPage },
      [base + '/watch/same/12.5/sources']: { body: payload }
    });
    const { plugin } = load(routes);
    const options = (await plugin.getStreams({ id: 'episode:same/12.5' })).options;
    assert.deepEqual(Array.from(options, option => option.title), ['Videa (1)', 'Videa (2)']);
    await assert.rejects(
      plugin.resolveStreamOption({ id: 'episode:same/12.5', token: options[0].token }),
      /AMBIGUOUS_OPTION/
    );
  });

  test('network, access denial, empty markup, redirects and HTML masquerading as video are distinguished', async () => {
    const cases = [
      [{ status: 403 }, /HTTP_403/], [{ status: 429 }, /HTTP_429/], [{ status: 503 }, /HTTP_503/],
      [{ error: true }, /NETWORK/], [{ body: '' }, /INVALID_BODY/],
      [{ body: '<html>Access denied</html>' }, /UNRECOGNIZED_PAGE/],
      [{ body: main('<div>Unknown format</div>') }, /UNRECOGNIZED_LIST/],
      [{ body: main(seriesCard), url: 'https://evil.example.test/browse' }, /INVALID_REDIRECT/]
    ];
    for (const [fixture, error] of cases) {
      const { plugin, calls } = load(createRoutes({ [base + '/browse']: fixture }));
      await assert.rejects(plugin.getCatalog(catalog('browse-series', 'series')), error);
      assert.equal(calls.length, 1);
      assert.equal(calls[0].options.redirect, 'manual');
    }
    const gated = load(createRoutes({ [base + '/watch/same/12.5']: { body: main('<div data-sources="/protected"></div>') } }));
    await assert.rejects(gated.plugin.getStreams({ id: 'episode:same/12.5' }), /SOURCES_NETWORK/);
    assert.equal(gated.calls.length, 2);
    const wrongMime = load(createRoutes({ [media + '/master.m3u8']: { mime: 'text/html' } }));
    const args = { id: 'episode:same/12.5' };
    const option = (await wrongMime.plugin.getStreams(args)).options[1];
    await assert.rejects(wrongMime.plugin.resolveStreamOption({ ...args, token: option.token }), /INVALID_MEDIA_TYPE/);
  });
}
