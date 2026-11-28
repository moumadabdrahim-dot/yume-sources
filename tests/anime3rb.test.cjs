const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const pluginPath = path.join(root, 'plugins', 'anime3rb', 'anime3rb.js');
const manifestPath = path.join(root, 'plugins', 'anime3rb', 'manifest.json');
const source = fs.readFileSync(pluginPath, 'utf8');

const card = (slug, title, poster = `https://images.anime3rb.com/${slug}/poster.jpg`) => `
<div class="title-card" data-title="${slug}">
 <a href="https://anime3rb.com/titles/${slug}" class="btn btn-md btn-plain w-full" wire:ignore="">
  <img src="${poster}" alt="بوستر ${title}"><h2 class="title-name">${title}</h2>
 </a>
</div>`;
const catalogHtml = (cards, next = true) => `<html><body><div class="titles-list">${cards.join('')}</div>${next ? '<button rel="next" wire:click="nextPage(\'page\')">next</button>' : ''}</body></html>`;
const detailHtml = `
<section style="background: url('https://images.anime3rb.com/demo/backdrop.jpg') center/cover">
 <img src="https://images.anime3rb.com/demo/poster.jpg" alt="بوستر Demo Anime">
 <h1><span dir="ltr">Demo Anime</span> <span>( مسلسل تلفزيوني )</span></h1>
 <a href="https://anime3rb.com/genre/action">أكشن</a><a href="https://anime3rb.com/genre/drama">دراما</a>
 <span class="sr-only">التقييم</span> 8.75
 <td title="2024-04-01">ربيع 2024</td>
 <p class="synopsis">قصة تجريبية آمنة</p>
</section>
<div class="video-list">
 <a href="https://anime3rb.com/episode/demo-anime/12.5"><span>الحلقة 12.5 الخاصة</span></a>
 <a href="https://anime3rb.com/episode/demo-anime/1"><span>الحلقة 1</span></a>
</div>`;
const episodeHtml = `<div wire:snapshot="{&quot;data&quot;:{&quot;video_url&quot;:&quot;https:\/\/video.vid3rb.com\/player\/abc-def?token=redacted&amp;expires=1999999999&quot;}}"></div>`;
const videoCard = (slug, title, episode) => `<a href="https://anime3rb.com/episode/${slug}/${episode}" class="btn video-card w-full"><img src="https://images.anime3rb.com/${slug}/poster.jpg"><h3 class="title-name">${title}</h3></a>`;
const homeHtml = `الأنميات المثبتة${videoCard('pinned-anime', 'Pinned Anime', 1)}أحدث الحلقات${videoCard('latest-anime', 'Latest Anime', 9)}آخر الأنميات المضافة${card('added-anime', 'Added Anime')}`;

function loadPlugin(routes = {}, extract = null) {
  const calls = [];
  const context = {
    module: { exports: {} }, console, URL, JSON, encodeURIComponent, decodeURIComponent,
    __YUME_ANIME3RB_TESTING__: true,
    fetch: async (url, init) => {
      calls.push({ url: String(url), init });
      const entry = routes[String(url)];
      if (entry instanceof Error) throw entry;
      const body = entry == null ? '<html></html>' : String(entry);
      return { ok: true, status: 200, url: String(url), text: async () => body };
    },
    __yume_extract_v1: extract || (async () => JSON.stringify({ streams: [] }))
  };
  context.globalThis = context;
  vm.runInNewContext(source, context, { filename: pluginPath });
  return { plugin: context.module.exports, calls };
}

const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

test('manifest is valid API v2 rc.1', () => {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.equal(manifest.version, '0.1.0-rc.1');
  assert.equal(manifest.apiVersion, 2);
  assert.equal(manifest.scrapers[0].version, manifest.version);
  assert.deepEqual(manifest.scrapers[0].capabilities, ['home', 'search', 'details', 'streams']);
  assert.equal(manifest.scrapers[0].catalogs.filter(c => c.capabilities.includes('home')).length, 7);
  assert.equal(manifest.scrapers[0].searchGroups.length, 2);
});
test('exports every API v2 action', () => {
  const { plugin } = loadPlugin();
  for (const name of ['getHome', 'getCatalog', 'getCatalogFilters', 'search', 'getDetails', 'getStreams', 'resolveStreamOption']) assert.equal(typeof plugin[name], 'function');
});
test('stable title and episode identities', () => {
  const t = loadPlugin().plugin.__test;
  assert.equal(t.titleId('demo-anime'), 'title:demo-anime');
  assert.equal(t.episodeId('demo-anime', '12.5'), 'episode:demo-anime:12.5');
  assert.deepEqual({ ...t.parseId('episode:demo-anime:12.5') }, { kind: 'episode', slug: 'demo-anime', number: '12.5' });
});
test('rejects malformed identities', () => assert.throws(() => loadPlugin().plugin.__test.parseId('episode:../bad:1'), /ANIME3RB_INVALID_ID/));
test('maps title cards and rejects foreign posters', () => {
  const t = loadPlugin().plugin.__test;
  const items = t.mapTitleCards(card('demo-anime', 'Demo Anime') + card('bad', 'Bad', 'https://evil.example/poster.jpg'));
  assert.equal(items.length, 1); assert.equal(items[0].nativeId, 'title:demo-anime');
});
test('deduplicates title cards', () => assert.equal(loadPlugin().plugin.__test.mapTitleCards(card('demo-anime', 'Demo') + card('demo-anime', 'Demo')).length, 1));
test('maps home episode cards to parent title identity', () => {
  const html = `<a href="https://anime3rb.com/episode/demo-anime/7" class="btn video-card w-full"><img src="https://images.anime3rb.com/demo/poster.jpg"><h3 class="title-name">Demo Anime</h3></a>`;
  const items = loadPlugin().plugin.__test.mapVideoCards(html);
  assert.equal(items[0].nativeId, 'title:demo-anime');
});
test('catalog preserves pagination', async () => {
  const url = 'https://anime3rb.com/titles/list/tv?page=2&sort_by=rate&sort_dir=desc';
  const { plugin } = loadPlugin({ [url]: catalogHtml([card('demo-anime', 'Demo')]) });
  const result = await plugin.getCatalog({ catalogId: 'tv', type: 'anime', cursor: '2', filters: { sort_by: 'rate', sort_dir: 'desc' } });
  assert.equal(result.items.length, 1); assert.equal(result.page.nextCursor, '3');
});
test('catalog rejects unknown filters', async () => {
  const { plugin } = loadPlugin();
  await assert.rejects(plugin.getCatalog({ catalogId: 'tv', type: 'anime', filters: { unsafe: 'x' } }), /ANIME3RB_INVALID_FILTER/);
});
test('catalog rejects invalid cursor', async () => await assert.rejects(loadPlugin().plugin.getCatalog({ catalogId: 'tv', type: 'anime', cursor: '../2' }), /ANIME3RB_INVALID_CURSOR/));
test('filter definitions match accepted request keys', async () => {
  const result = await loadPlugin().plugin.getCatalogFilters({ catalogId: 'tv' });
  assert.deepEqual(Array.from(result.filters, f => f.key), ['sort_by', 'sort_dir']);
});
test('home returns seven declared sections in stable order', async () => {
  const routes = { 'https://anime3rb.com/': homeHtml };
  for (const pathName of ['/titles/list/tv', '/titles/list/movie', '/titles/list/ova', '/titles/list/ona']) routes['https://anime3rb.com' + pathName] = catalogHtml([card(pathName.split('/').pop(), 'Demo')], false);
  const result = await loadPlugin(routes).plugin.getHome();
  assert.deepEqual(Array.from(result.sections, row => row.id), ['pinned', 'latest-episodes', 'latest-added', 'tv', 'movie', 'ova', 'ona']);
});
test('home isolates a failed section', async () => {
  const routes = { 'https://anime3rb.com/': homeHtml };
  for (const suffix of ['/tv', '/movie', '/ova', '/ona']) routes['https://anime3rb.com/titles/list' + suffix] = catalogHtml([card(suffix.slice(1), 'Demo')], false);
  routes['https://anime3rb.com/titles/list/ova'] = new Error('offline');
  const result = await loadPlugin(routes).plugin.getHome(); assert.equal(result.sections.length, 6);
});
test('search sends query through the list route', async () => {
  const url = 'https://anime3rb.com/titles/list/tv?q=One%20Piece';
  const { plugin, calls } = loadPlugin({ [url]: catalogHtml([card('one-piece', 'One Piece')], false) });
  const result = await plugin.search({ groupId: 'series', query: 'One Piece' });
  assert.equal(result.items[0].nativeId, 'title:one-piece'); assert.equal(calls[0].url, url);
});
test('search rejects blank queries', async () => await assert.rejects(loadPlugin().plugin.search({ groupId: 'series', query: ' ' }), /SEARCH_QUERY_REQUIRED/));
test('details map metadata and fractional/special episodes', async () => {
  const url = 'https://anime3rb.com/titles/demo-anime';
  const result = await loadPlugin({ [url]: detailHtml }).plugin.getDetails({ id: 'title:demo-anime' });
  assert.equal(result.item.title, 'Demo Anime'); assert.equal(result.item.year, 2024); assert.equal(result.item.rating, 8.75);
  assert.deepEqual(Array.from(result.episodes, e => e.episode), [1, 12.5]);
});
test('details reached from an episode resolve the parent page', async () => {
  const url = 'https://anime3rb.com/titles/demo-anime';
  const result = await loadPlugin({ [url]: detailHtml }).plugin.getDetails({ id: 'episode:demo-anime:1' });
  assert.equal(result.item.nativeId, 'title:demo-anime');
});
test('episode rows are deduplicated', () => {
  const doubled = detailHtml + '<a href="https://anime3rb.com/episode/demo-anime/1"><span>الحلقة 1</span></a>';
  assert.equal(loadPlugin().plugin.__test.episodeRows(doubled).length, 2);
});
test('extracts only the signed vid3rb player URL', () => {
  const t = loadPlugin().plugin.__test;
  assert.match(t.playerUrl(episodeHtml), /^https:\/\/video\.vid3rb\.com\/player\//);
  assert.equal(t.playerUrl(episodeHtml.replace('video.vid3rb.com', 'evil.example')), '');
});
test('getStreams returns one opaque server option', async () => {
  const url = 'https://anime3rb.com/episode/demo-anime/1';
  const result = await loadPlugin({ [url]: episodeHtml }).plugin.getStreams({ id: 'episode:demo-anime:1' });
  assert.equal(result.options.length, 1); assert.equal(result.options[0].title, 'سيرفر 1');
  assert.doesNotMatch(result.options[0].title, /token|expires/);
});
test('getStreams rejects title ids', async () => await assert.rejects(loadPlugin().plugin.getStreams({ id: 'title:demo-anime' }), /EPISODE_STREAM_REQUIRED/));
test('missing player URL is a specific failure', async () => {
  const url = 'https://anime3rb.com/episode/demo-anime/1';
  await assert.rejects(loadPlugin({ [url]: '<html></html>' }).plugin.getStreams({ id: 'episode:demo-anime:1' }), /PLAYER_URL_MISSING/);
});
test('resolve delegates to the central extractor with scope and referrer', async () => {
  let request;
  const extract = async raw => { request = JSON.parse(raw); return JSON.stringify({ streams: [{ url: 'https://video.vid3rb.com/video/id?token=redacted&expires=1999999999', type: 'mp4', quality: '720p', headers: { Referer: 'https://video.vid3rb.com/' } }] }); };
  const { plugin } = loadPlugin({}, extract);
  const token = JSON.stringify({ v: 1, id: 'episode:demo-anime:1', page: 'https://anime3rb.com/episode/demo-anime/1', player: 'https://video.vid3rb.com/player/id?token=redacted&expires=1999999999' });
  const result = await plugin.resolveStreamOption({ id: 'episode:demo-anime:1', token });
  assert.equal(request.scopeId, 'anime3rb'); assert.equal(request.referrer, 'https://anime3rb.com/episode/demo-anime/1'); assert.equal(result.streams[0].quality, '720p');
});
test('resolve rejects forged token hosts', async () => {
  const { plugin } = loadPlugin();
  const token = JSON.stringify({ v: 1, id: 'episode:demo-anime:1', page: 'https://anime3rb.com/episode/demo-anime/1', player: 'https://evil.example/player/id' });
  await assert.rejects(plugin.resolveStreamOption({ id: 'episode:demo-anime:1', token }), /INVALID_STREAM_TOKEN/);
});
test('resolve rejects empty extractor results', async () => {
  const { plugin } = loadPlugin({}, async () => JSON.stringify({ streams: [] }));
  const token = JSON.stringify({ v: 1, id: 'episode:demo-anime:1', page: 'https://anime3rb.com/episode/demo-anime/1', player: 'https://video.vid3rb.com/player/id?token=x&expires=1999999999' });
  await assert.rejects(plugin.resolveStreamOption({ id: 'episode:demo-anime:1', token }), /NO_PLAYABLE_STREAM/);
});
test('Cloudflare pages are classified separately from empty catalogs', async () => {
  const url = 'https://anime3rb.com/titles/list';
  await assert.rejects(loadPlugin({ [url]: '<title>Just a moment...</title><script src="/challenge-platform/x"></script>' }).plugin.getCatalog({ catalogId: 'latest-added', type: 'anime' }), /CLOUDFLARE_CHALLENGE/);
});
test('a complete page remains usable when Cloudflare appends its passive script', async () => {
  const url = 'https://anime3rb.com/titles/list';
  const html = catalogHtml([card('demo-anime', 'Demo')], false) + '<script src="/cdn-cgi/challenge-platform/scripts/jsd/main.js"></script>';
  const result = await loadPlugin({ [url]: html }).plugin.getCatalog({ catalogId: 'latest-added', type: 'anime' });
  assert.equal(result.items.length, 1);
});
test('mapStreams accepts only supported secure media', () => {
  const mapped = loadPlugin().plugin.__test.mapStreams({ streams: [{ url: 'https://cdn.example/video', type: 'hls' }, { url: 'http://cdn.example/video', type: 'mp4' }, { url: 'https://cdn.example/page', type: 'html' }] });
  assert.equal(mapped.length, 1); assert.equal(mapped[0].type, 'hls');
});

(async () => {
  let passed = 0;
  for (const entry of tests) {
    try { await entry.fn(); passed++; process.stdout.write(`ok ${passed} - ${entry.name}\n`); }
    catch (error) { process.stderr.write(`not ok - ${entry.name}\n${error.stack}\n`); process.exitCode = 1; }
  }
  process.stdout.write(`${passed}/${tests.length} tests passed\n`);
})();
