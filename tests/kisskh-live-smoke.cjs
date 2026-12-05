"use strict";

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const crypto = require("node:crypto");
const assert = require("node:assert/strict");
const apiCalls = [];

function wordArray(bytes) {
  const value = Buffer.from(bytes), words = [];
  for (let i = 0; i < value.length; i++) words[i >>> 2] = (words[i >>> 2] || 0) | (value[i] << (24 - (i % 4) * 8));
  return { words, sigBytes: value.length, _bytes: value, toString(encoder) { return encoder ? encoder.stringify(this) : value.toString("hex"); } };
}
function bytesOf(value) {
  if (value && Buffer.isBuffer(value._bytes)) return value._bytes;
  const out = Buffer.alloc(value.sigBytes);
  for (let i = 0; i < value.sigBytes; i++) out[i] = (value.words[i >>> 2] >>> (24 - (i % 4) * 8)) & 255;
  return out;
}
const CryptoJS = {
  enc: {
    Utf8: { parse: value => wordArray(Buffer.from(String(value), "utf8")), stringify: value => bytesOf(value).toString("utf8") },
    Latin1: { parse: value => wordArray(Buffer.from(String(value), "latin1")) },
    Hex: { parse: value => wordArray(Buffer.from(String(value), "hex")), stringify: value => bytesOf(value).toString("hex") },
    Base64: { parse: value => wordArray(Buffer.from(String(value), "base64")) }
  },
  mode: { CBC: "CBC" }, pad: { NoPadding: "NoPadding", Pkcs7: "Pkcs7" },
  AES: {
    encrypt(value, key, options) { const cipher = crypto.createCipheriv("aes-128-cbc", bytesOf(key), bytesOf(options.iv)); cipher.setAutoPadding(options.padding !== "NoPadding"); return { ciphertext: wordArray(Buffer.concat([cipher.update(bytesOf(value)), cipher.final()])) }; },
    decrypt(value, key, options) { const decipher = crypto.createDecipheriv("aes-128-cbc", bytesOf(key), bytesOf(options.iv)); decipher.setAutoPadding(options.padding !== "NoPadding"); return wordArray(Buffer.concat([decipher.update(bytesOf(value.ciphertext || value)), decipher.final()])); }
  }
};

function boundedFetch(url, init = {}) {
  apiCalls.push(String(url));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Number(init.timeoutMs) || 15000);
  const options = { method: init.method || "GET", headers: init.headers || {}, signal: controller.signal };
  return fetch(url, options).finally(() => clearTimeout(timer));
}

function loadPlugin(extractor) {
  const source = fs.readFileSync(path.resolve(__dirname, "..", "plugins", "kisskh", "kisskh.js"), "utf8");
  const context = { module: { exports: {} }, console, JSON, Promise, Date, Math, Number, String, Object, Array, RegExp, encodeURIComponent, decodeURIComponent, isFinite, setTimeout, clearTimeout, fetch: boundedFetch, CryptoJS, __YUME_KISSKH_TESTING__: true, __yume_extract_v1: extractor };
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(source, context, { filename: "kisskh.js" });
  return context.module.exports;
}

async function main() {
  const extractionRequests = [];
  const plugin = loadPlugin(async raw => {
    const request = JSON.parse(raw); extractionRequests.push(request);
    const manifest = await boundedFetch(request.url, { headers: request.headers, timeoutMs: 15000 });
    const body = await manifest.text();
    if (!manifest.ok || !/^#EXTM3U/m.test(body)) return JSON.stringify({ streams: [], errorCode: "MEDIA_SIGNATURE_INVALID" });
    return JSON.stringify({ streams: [{ url: request.url, type: "HLS", quality: "Auto", headers: request.headers, extractorId: "hls" }] });
  });
  const manifest = JSON.parse(fs.readFileSync(path.resolve(__dirname, "..", "plugins", "kisskh", "manifest.json"), "utf8"));
  const catalogs = manifest.scrapers[0].catalogs;
  assert.equal(manifest.version, "0.1.0-rc.12");
  assert.equal(manifest.scrapers[0].version, "0.1.0-rc.12");
  const animeCatalog = catalogs.find(catalog => catalog.id === "latest-anime");
  assert.equal(animeCatalog.type, "anime");
  assert.equal(animeCatalog.discoverType, undefined);
  assert.equal(animeCatalog.discoverCategory, undefined);
  assert.ok(!animeCatalog.capabilities.includes("browse"));
  const discoverCatalogs = catalogs.filter(catalog => catalog.capabilities.includes("browse"));
  assert.equal(discoverCatalogs.length, 6);
  assert.equal(discoverCatalogs.filter(catalog => catalog.discoverType === "movie").length, 1);
  assert.equal(discoverCatalogs.filter(catalog => catalog.discoverType === "series").length, 5);
  assert.ok(discoverCatalogs.every(catalog => catalog.type === catalog.discoverType));

  const statusPages = {};
  for (const status of ["0", "1", "2", "3"]) {
    const url = `https://kisskh.is/api/DramaList/List?${new URLSearchParams({ page: "1", type: "1", sub: "0", country: "0", status, order: "2" })}`;
    statusPages[status] = await (await boundedFetch(url)).json();
  }
  assert.equal(statusPages["0"].totalCount, statusPages["1"].totalCount + statusPages["2"].totalCount + statusPages["3"].totalCount);

  const upcomingByType = {};
  for (const type of ["1", "2", "3"]) upcomingByType[type] = await plugin.__test.upcomingIndex(type);
  const upcomingSampleId = upcomingByType["1"][14187] ? 14187 : Number(Object.keys(upcomingByType["1"])[0]);
  if (!upcomingSampleId) throw new Error("status=3 no longer returns an Upcoming series to test");
  const upcomingDetail = await (await boundedFetch(`https://kisskh.is/api/DramaList/Drama/${upcomingSampleId}?isq=false`)).json();
  assert.equal(String(upcomingDetail.status).toLowerCase(), "upcoming", "status=3 sample should have Upcoming details");
  assert.equal(statusPages["1"].data.some(row => row.id === upcomingSampleId), false, "status=1 must exclude the selected upcoming work on page 1");
  assert.equal(statusPages["2"].data.some(row => row.id === upcomingSampleId), false, "status=2 must exclude the selected upcoming work on page 1");
  if (upcomingSampleId === 14187) {
    assert.ok(statusPages["3"].data.some(row => row.id === upcomingSampleId));
    assert.ok(statusPages["0"].data.some(row => row.id === upcomingSampleId));
  }

  const catalogResults = [];
  for (const catalog of catalogs) {
    const beforeCatalog = apiCalls.length;
    const result = await plugin.getCatalog({ catalogId: catalog.id, type: catalog.type, filters: { subtitle: "1" }, cursor: null });
    if (!result.items.length) throw new Error(`empty live catalog: ${catalog.id}`);
    const catalogListRequest = apiCalls.slice(beforeCatalog).find(url => /\/api\/DramaList\/List\?/.test(url) && !/[?&]status=3(?:&|$)/.test(url));
    assert.ok(catalogListRequest && /[?&]sub=10(?:&|$)/.test(catalogListRequest), `${catalog.id} did not keep Arabic when given a legacy subtitle filter`);
    const catalogFilters = await plugin.getCatalogFilters({ catalogId: catalog.id, selectedFilters: { subtitle: "1" } });
    assert.ok(catalogFilters.filters.every(filter => filter.key !== "subtitle"), `${catalog.id} exposed a locked subtitle filter`);
    assert.ok(catalogFilters.filters.every(filter => filter.dynamic === false && filter.options.length > 0), `${catalog.id} relies on a runtime-only filter list`);
    assert.ok(catalog.filters.every(filter => filter.key !== "subtitle"), `${catalog.id} manifest exposed a locked subtitle filter`);
    assert.ok(catalog.filters.every(filter => filter.dynamic === false && filter.options.length > 0), `${catalog.id} manifest has no static filter options`);
    const typeCode = catalog.type === "movie" ? "2" : catalog.type === "anime" ? "3" : "1";
    assert.ok(result.items.every(item => !upcomingByType[typeCode][Number(item.nativeId.split(":").pop())]), `${catalog.id} exposed an Upcoming id on page 1`);
    const seen = new Set(result.items.map(item => item.nativeId));
    let secondPage = null;
    if (result.page.hasMore) {
      secondPage = await plugin.getCatalog({ catalogId: catalog.id, type: catalog.type, cursor: result.page.nextCursor });
      assert.ok(secondPage.items.every(item => !seen.has(item.nativeId)), `${catalog.id} duplicated an item across pages`);
      assert.ok(secondPage.items.every(item => !upcomingByType[typeCode][Number(item.nativeId.split(":").pop())]), `${catalog.id} exposed an Upcoming id on page 2`);
    }
    catalogResults.push({ id: catalog.id, page1Count: result.items.length, page2Count: secondPage ? secondPage.items.length : 0, total: result.page.total, hasMore: result.page.hasMore, firstId: result.items[0].nativeId });
  }

  const arabicListMeta = {};
  for (const type of ["1", "2", "3"]) {
    const first = await (await boundedFetch(`https://kisskh.is/api/DramaList/List?page=1&type=${type}&sub=10&country=0&status=0&order=2`)).json();
    if (!Array.isArray(first.data) || !Number.isInteger(first.totalCount) || !Number.isInteger(first.pageSize)) throw new Error(`invalid Arabic list metadata for type=${type}`);
    arabicListMeta[type] = { total: first.totalCount, pageSize: first.pageSize, pages: Math.ceil(first.totalCount / first.pageSize), firstIds: first.data.map(row => row.id) };
  }

  const fullArabicAnimeIds = new Set(), animeDuplicates = [];
  for (let page = 1; page <= arabicListMeta["3"].pages; page++) {
    const payload = await (await boundedFetch(`https://kisskh.is/api/DramaList/List?page=${page}&type=3&sub=10&country=0&status=0&order=2`)).json();
    if (payload.page !== page || payload.totalCount !== arabicListMeta["3"].total || payload.pageSize !== arabicListMeta["3"].pageSize || !Array.isArray(payload.data)) throw new Error(`Arabic anime list pagination changed at page ${page}`);
    const expectedRows = Math.min(payload.pageSize, Math.max(0, payload.totalCount - ((page - 1) * payload.pageSize)));
    if (payload.data.length !== expectedRows) throw new Error(`Arabic anime list page ${page} was incomplete`);
    for (const row of payload.data) {
      if (!Number.isInteger(row.id) || row.id <= 0) throw new Error(`Arabic anime list page ${page} had an invalid id`);
      if (fullArabicAnimeIds.has(row.id)) animeDuplicates.push(row.id);
      fullArabicAnimeIds.add(row.id);
    }
  }
  assert.equal(fullArabicAnimeIds.size, arabicListMeta["3"].total, "full Arabic anime index must be complete and unique");
  assert.deepEqual(animeDuplicates, [], "full Arabic anime index must not repeat IDs");

  const searchFilterProbes = [];
  for (const probe of [
    { type: "1", query: "The Melody of Love", positiveId: 11186 },
    { type: "2", query: "Saving Cherry", positiveId: 14190 },
    { type: "3", query: "2024", positiveId: 10327, negativeId: 9625 }
  ]) {
    const q = encodeURIComponent(probe.query);
    const [baseRows, subtitleRows] = await Promise.all([
      boundedFetch(`https://kisskh.is/api/DramaList/Search?q=${q}&type=${probe.type}`).then(response => response.json()),
      boundedFetch(`https://kisskh.is/api/DramaList/Search?q=${q}&type=${probe.type}&sub=10`).then(response => response.json())
    ]);
    assert.ok(Array.isArray(baseRows) && Array.isArray(subtitleRows), `Search response was invalid for type=${probe.type}`);
    const baseIds = baseRows.map(row => row.id), subtitleIds = subtitleRows.map(row => row.id);
    assert.deepEqual(Array.from(new Set(subtitleIds)).sort((a, b) => a - b), Array.from(new Set(baseIds)).sort((a, b) => a - b), `Search sub=10 changed results for type=${probe.type}`);
    assert.ok(baseIds.includes(probe.positiveId), `Arabic-list positive sample disappeared from Search type=${probe.type}`);
    if (probe.negativeId) {
      assert.ok(!fullArabicAnimeIds.has(probe.negativeId), "negative anime sample must be absent from the complete Arabic List index");
      assert.ok(baseIds.includes(probe.negativeId), "Search must demonstrate a non-Arabic result for the negative sample");
    }
    searchFilterProbes.push({ type: probe.type, query: probe.query, count: baseIds.length, resultsUnchangedBySub10: true, positiveId: probe.positiveId, negativeId: probe.negativeId });
  }

  const [listBase, listWithQuery] = await Promise.all([
    boundedFetch("https://kisskh.is/api/DramaList/List?page=1&type=2&sub=10&country=0&status=0&order=2").then(response => response.json()),
    boundedFetch("https://kisskh.is/api/DramaList/List?page=1&type=2&sub=10&country=0&status=0&order=2&q=Saving%20Cherry").then(response => response.json())
  ]);
  assert.equal(listWithQuery.totalCount, listBase.totalCount, "List q parameter must not be mistaken for supported search");
  assert.deepEqual(listWithQuery.data.map(row => row.id), listBase.data.map(row => row.id), "List q parameter did not change results");

  const beforeSearch = apiCalls.length;
  const q = encodeURIComponent(upcomingDetail.title);
  const baseSearchUrl = `https://kisskh.is/api/DramaList/Search?q=${q}&type=1`;
  const statusSearchUrl = `https://kisskh.is/api/DramaList/Search?q=${q}&type=1&status=1`;
  const [baseSearchRows, statusSearchRows] = await Promise.all([
    boundedFetch(baseSearchUrl).then(response => response.json()),
    boundedFetch(statusSearchUrl).then(response => response.json())
  ]);
  assert.deepEqual(Array.from(new Set(statusSearchRows.map(row => row.id))).sort((a, b) => a - b), Array.from(new Set(baseSearchRows.map(row => row.id))).sort((a, b) => a - b), "Search status parameter is ignored by upstream");
  assert.ok(baseSearchRows.some(row => row.id === upcomingSampleId), "unfiltered Search should show the selected upcoming work");
  const search = await plugin.search({ query: upcomingDetail.title, groupId: "series" });
  assert.ok(!search.items.some(item => item.nativeId === `kisskh:series:${upcomingSampleId}`), "search exposed the confirmed upcoming work");
  assert.equal(apiCalls.slice(beforeSearch).filter(url => /\/Drama\//.test(url)).length, 0, "search must not look up details per result");
  const searchCounts = { upcomingQueryResults: search.items.length };
  const warmSearch = await plugin.search({ query: "Love", groupId: "series" });
  if (!warmSearch.items.length) throw new Error("live search returned no available items");
  searchCounts.warmAvailableResults = warmSearch.items.length;

  // Measure the cold-search cost in a fresh runtime: one Search call plus the fully paged status=3 index (45 rows today).
  const coldPlugin = loadPlugin(async raw => {
    const request = JSON.parse(raw); extractionRequests.push(request);
    return JSON.stringify({ streams: [] });
  });
  const coldStart = Date.now(), coldBefore = apiCalls.length;
  const coldSearch = await coldPlugin.search({ query: upcomingDetail.title, groupId: "series" });
  const coldSearchMs = Date.now() - coldStart;
  const coldSearchCalls = apiCalls.slice(coldBefore);
  if (coldSearch.items.some(item => item.nativeId === `kisskh:series:${upcomingSampleId}`)) throw new Error("cold search exposed an Upcoming series");
  searchCounts.coldRequests = coldSearchCalls.length;
  searchCounts.coldElapsedMs = coldSearchMs;

  const availableSamples = [
    { title: "The Melody of Love (2026)", type: "series", workId: 11186, expectedStatus: "Ongoing", episodeId: 230477 },
    { title: "Empress of Flames (2026)", type: "series", workId: 14189, expectedStatus: "Completed" },
    { title: "Saving Cherry (2026)", type: "movie", workId: 14190, expectedStatus: "Completed" },
    { title: "Against the Gods Season 2", type: "anime", workId: 12814, expectedStatus: "Ongoing", episodeId: 230456 }
  ];
  const playableSamples = [];
  for (const sample of availableSamples) {
    const parentId = `kisskh:${sample.type}:${sample.workId}`;
    const details = await plugin.getDetails({ id: parentId });
    if (details.item.type !== sample.type || details.item.nativeId !== parentId) throw new Error(`available sample details missing for ${sample.title}`);
    if (sample.type === "movie" ? !details.item.hasParentStreams : details.episodes.length === 0) throw new Error(`available sample playback metadata missing for ${sample.title}`);
    const rawDetail = await (await boundedFetch(`https://kisskh.is/api/DramaList/Drama/${sample.workId}?isq=false`)).json();
    if (rawDetail.status !== sample.expectedStatus) throw new Error(`${sample.title} changed status from expected ${sample.expectedStatus}`);
    const videoId = sample.type === "movie" ? null : sample.episodeId || Number(details.episodes[details.episodes.length - 1].nativeId.split(":").pop());
    const playId = sample.type === "movie" ? parentId : `kisskh:episode:${sample.type}:${sample.workId}:${videoId}`;
    const options = await plugin.getStreams({ id: playId });
    let result;
    try { result = await plugin.resolveStreamOption({ id: playId, token: options.options[0].token }); }
    catch (error) { throw new Error(`${sample.title} playback failed: ${error && error.message || error}`); }
    if (!result.streams.length) throw new Error(`${sample.title} did not resolve a playable stream`);
    playableSamples.push({ title: sample.title, status: rawDetail.status, workId: sample.workId, internalVideoId: videoId, streamType: result.streams[0].type });
  }

  const upDetail = await plugin.getDetails({ id: `kisskh:series:${upcomingSampleId}` });
  if (upDetail.item.type !== "series" || upDetail.episodes.length !== 0) throw new Error("old link exposed Upcoming episode rows");
  let upcomingPlaybackRejected = false;
  const seededUpcomingEpisodeId = Number((upcomingDetail.episodes || [])[0]?.id);
  try { await plugin.getStreams({ id: `kisskh:episode:series:${upcomingSampleId}:${seededUpcomingEpisodeId}` }); }
  catch (error) { upcomingPlaybackRejected = /KISSKH_UPCOMING_NOT_PLAYABLE/.test(String(error && error.message)); }
  if (!upcomingPlaybackRejected) throw new Error("old Upcoming episode identity still produced stream options");

  const liveId = "kisskh:episode:series:10606:201756";
  const streamOptions = await plugin.getStreams({ id: liveId });
  const resolved = await plugin.resolveStreamOption({ id: liveId, token: streamOptions.options[0].token });
  if (!resolved.streams.length) throw new Error("legacy series playback returned no streams");
  const subtitles = resolved.streams[0].subtitles;
  const arabicInline = subtitles.find(row => row.language === "ar" && row.content);
  if (!arabicInline || !/\d+\n\d{2}:\d{2}:\d{2},\d{3} -->/.test(arabicInline.content)) throw new Error("Arabic inline SRT regressed");

  process.stdout.write(JSON.stringify({
    checkedAt: new Date().toISOString(), origin: "https://kisskh.is",
    statusSemantics: { counts: Object.fromEntries(["0", "1", "2", "3"].map(status => [status, statusPages[status].totalCount])), seriesSplitMatchesAll: true, upcomingTitle: upcomingDetail.title, upcomingId: upcomingSampleId, detailStatus: upcomingDetail.status },
    upcomingIndex: { seriesCount: Object.keys(upcomingByType["1"]).length, movieCount: Object.keys(upcomingByType["2"]).length, animeCount: Object.keys(upcomingByType["3"]).length, ttlMs: 60000 },
    catalogs: catalogResults,
    arabicLists: arabicListMeta,
    searchFilterProbes,
    arabicAnimeIndex: { pages: arabicListMeta["3"].pages, uniqueIds: fullArabicAnimeIds.size, duplicates: animeDuplicates.length, nonArabicNegativeId: 9625 },
    listQueryIsNotSearch: true,
    search: searchCounts,
    playableSamples,
    oldUpcomingLink: { workId: upcomingSampleId, episodesVisible: upDetail.episodes.length, playbackRejected: upcomingPlaybackRejected },
    legacyPlayback: { episodeId: 201756, type: resolved.streams[0].type, subtitleCount: subtitles.length, arabicInlineSrt: true }
  }, null, 2) + "\n");
}

main().catch(error => {
  process.stderr.write(JSON.stringify({ ok: false, error: String(error && error.message || error) }) + "\n");
  process.exitCode = 1;
});
