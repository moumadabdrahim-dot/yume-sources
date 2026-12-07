"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const crypto = require("node:crypto");

const root = path.resolve(__dirname, "..");
const pluginSource = fs.readFileSync(path.join(root, "plugins", "kisskh", "kisskh.js"), "utf8");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "plugins", "kisskh", "manifest.json"), "utf8"));
const catalogFixture = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "kisskh", "catalog-page.json"), "utf8")).response;
const detailsFixture = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "kisskh", "details.json"), "utf8")).response;
const movieDetailsFixture = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "kisskh", "saving-cherry-details.json"), "utf8")).response;
const ongoingDetailsFixture = { ...detailsFixture, status: "Ongoing" };
const completedDetailsFixture = { ...detailsFixture, status: "Completed" };
const subtitleFixture = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "kisskh", "subtitles.json"), "utf8")).rows;
const keyFixture = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "kisskh", "kkey-vectors.json"), "utf8")).vectors;
const txtFixture = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "kisskh", "txt-v25.json"), "utf8"));

function wordArray(bytes) {
  const value = Buffer.from(bytes), words = [];
  for (let i = 0; i < value.length; i++) words[i >>> 2] = (words[i >>> 2] || 0) | (value[i] << (24 - (i % 4) * 8));
  return { words, sigBytes: value.length, _bytes: value, toString(encoder) { return encoder ? encoder.stringify(this) : value.toString("hex"); } };
}
function bytesOf(value) {
  if (value && Buffer.isBuffer(value._bytes)) return value._bytes;
  const bytes = Buffer.alloc(value.sigBytes);
  for (let i = 0; i < value.sigBytes; i++) bytes[i] = (value.words[i >>> 2] >>> (24 - (i % 4) * 8)) & 255;
  return bytes;
}
const CryptoJS = {
  enc: {
    Utf8: { parse: value => wordArray(Buffer.from(String(value), "utf8")), stringify: value => bytesOf(value).toString("utf8") },
    Latin1: { parse: value => wordArray(Buffer.from(String(value), "latin1")), stringify: value => bytesOf(value).toString("latin1") },
    Hex: { parse: value => wordArray(Buffer.from(String(value), "hex")), stringify: value => bytesOf(value).toString("hex") },
    Base64: { parse: value => wordArray(Buffer.from(String(value), "base64")), stringify: value => bytesOf(value).toString("base64") }
  },
  mode: { CBC: "CBC" }, pad: { NoPadding: "NoPadding", Pkcs7: "Pkcs7" },
  AES: {
    encrypt(value, key, options) {
      const cipher = crypto.createCipheriv("aes-128-cbc", bytesOf(key), bytesOf(options.iv));
      cipher.setAutoPadding(options.padding !== "NoPadding");
      return { ciphertext: wordArray(Buffer.concat([cipher.update(bytesOf(value)), cipher.final()])) };
    },
    decrypt(value, key, options) {
      const decipher = crypto.createDecipheriv("aes-128-cbc", bytesOf(key), bytesOf(options.iv));
      decipher.setAutoPadding(options.padding !== "NoPadding");
      return wordArray(Buffer.concat([decipher.update(bytesOf(value.ciphertext || value)), decipher.final()]));
    }
  }
};

function response(body, status = 200, contentType = "application/json; charset=utf-8") {
  return {
    ok: status >= 200 && status < 300,
    status,
    url: "https://kisskh.is/api/test",
    headers: { get(name) { return String(name).toLowerCase() === "content-type" ? contentType : null; } },
    async text() { return typeof body === "string" ? body : JSON.stringify(body); }
  };
}
function withEmptyUpcoming(fetchImpl) {
  return async url => {
    if (/([?&])status=3(?:&|$)/.test(String(url))) return response({ page: 1, pageSize: 10, totalCount: 0, data: [] });
    return fetchImpl(url);
  };
}

function loadPlugin(fetchImpl = async () => response({}), extractor, consoleImpl = { log() {}, info() {}, warn() {}, error() {}, debug() {} }) {
  const context = {
    module: { exports: {} }, console: consoleImpl, JSON, Promise, Date, Math, Number, String, Object, Array, RegExp,
    encodeURIComponent, decodeURIComponent, isFinite, setTimeout, clearTimeout,
    fetch: fetchImpl, CryptoJS,
    __YUME_KISSKH_TESTING__: true
  };
  if (extractor) context.__yume_extract_v1 = extractor;
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(pluginSource, context, { filename: "kisskh.js" });
  return context.module.exports;
}

function plain(value) { return JSON.parse(JSON.stringify(value)); }
async function rejectsCode(promise, code) { await assert.rejects(promise, error => error && error.message === code); }
function encryptTxtThirdKey(value) {
  const cipher = crypto.createCipheriv("aes-128-cbc", Buffer.from("sWODXX04QRTkHdlZ", "utf8"), Buffer.from("3870776861704a65433468725339684f", "hex"));
  return Buffer.concat([cipher.update(Buffer.from(value, "utf8")), cipher.final()]).toString("base64");
}
function arabic58CueTxt() {
  return Array.from({ length: 58 }, (_, index) => {
    const n = index + 1, start = String(index).padStart(2, "0"), end = String(index + 1).padStart(2, "0");
    return `${n}\n00:00:${start},000 --> 00:00:${end},000\n${encryptTxtThirdKey(`السطر العربي ${n}`)}`;
  }).join("\n\n");
}

test("manifest declares API v2 rc.14 and one Kisskh scraper", () => {
  assert.equal(manifest.apiVersion, 2);
  assert.equal(manifest.scrapers.length, 1);
  assert.equal(manifest.scrapers[0].id, "kisskh");
  assert.equal(manifest.version, "0.1.0-rc.14");
  assert.equal(manifest.scrapers[0].version, "0.1.0-rc.14");
});

test("manifest exposes exactly seven non-empty home catalog definitions", () => {
  const catalogs = manifest.scrapers[0].catalogs;
  assert.equal(catalogs.length, 7);
  assert.equal(new Set(catalogs.map(row => row.id)).size, 7);
  assert.ok(catalogs.every(row => row.capabilities.includes("home")));
});

test("rc.11 exposes one Discover route per supported type and keeps specialized Home catalogs", () => {
  const catalogs = manifest.scrapers[0].catalogs;
  const discoverCatalogs = catalogs.filter(catalog => catalog.discoverType != null);
  assert.deepEqual(discoverCatalogs.map(row => [row.id, row.discoverType]), [
    ["latest-arabic-series", "series"], ["arabic-movies", "movie"]
  ]);
  assert.equal(discoverCatalogs.filter(row => row.discoverType === "movie").length, 1);
  assert.equal(discoverCatalogs.filter(row => row.discoverType === "series").length, 1);
  assert.equal(catalogs.filter(row => row.capabilities.includes("home")).length, 7);
  for (const catalogId of ["korean-drama", "chinese-drama", "popular-series", "ongoing-series"]) {
    const catalog = catalogs.find(row => row.id === catalogId);
    assert.ok(catalog, `missing stable catalog ${catalogId}`);
    assert.equal(catalog.type, "series");
    assert.equal(catalog.discoverType, undefined, `${catalogId} must remain Home-only`);
    assert.deepEqual(catalog.capabilities, ["home", "browse", "pagination"], "browse/pagination are retained for Home View All");
  }
  assert.ok(discoverCatalogs.every(row => row.capabilities.includes("home") && row.capabilities.includes("browse")));
  const anime = catalogs.find(row => row.id === "latest-anime");
  assert.equal(anime.type, "anime");
  assert.equal(anime.discoverType, undefined);
  assert.ok(!anime.capabilities.includes("browse"));
  assert.ok(anime.capabilities.includes("home"));
  assert.ok(manifest.scrapers[0].searchGroups.some(group => group.id === "anime" && group.types.includes("anime")));
});

test("each Discover type declares the three unique Arabic filters exactly once", () => {
  const catalogs = manifest.scrapers[0].catalogs;
  for (const type of ["series", "movie"]) {
    const source = catalogs.find(catalog => catalog.discoverType === type);
    assert.ok(source, `missing ${type} route`);
    assert.deepEqual(source.filters.map(filter => filter.key), ["country", "status", "order"]);
    assert.equal(new Set(source.filters.map(filter => filter.key)).size, 3);
    for (const filter of source.filters) {
      assert.ok(filter.label && /[\u0600-\u06FF]/.test(filter.label));
      assert.ok(filter.options.every(option => /[\u0600-\u06FF]/.test(option.label)));
    }
    assert.deepEqual(source.filters.find(filter => filter.key === "country").options.map(option => option.value), ["1", "2", "3", "4", "5", "6", "7", "8"]);
    assert.deepEqual(source.filters.find(filter => filter.key === "status").options.map(option => option.value), ["1", "2"]);
    assert.deepEqual(source.filters.find(filter => filter.key === "order").options.map(option => option.value), ["2", "1", "3"]);
    assert.equal(source.filters.find(filter => filter.key === "order").required, true);
  }
});

test("automatic All reset maps both Discover routes to Kisskh defaults without another filter option", () => {
  const t = loadPlugin().__test;
  const defaults = [
    ["latest-arabic-series", "series", "1"],
    ["arabic-movies", "movie", "2"]
  ];
  for (const [catalogId, type, sourceType] of defaults) {
    const config = t.catalogs[catalogId];
    const resetQuery = new URL(t.catalogQuery(config, null, {}), "https://kisskh.is");
    assert.equal(resetQuery.searchParams.get("type"), sourceType);
    assert.equal(resetQuery.searchParams.get("country"), "0");
    assert.equal(resetQuery.searchParams.get("status"), "0");
    assert.equal(resetQuery.searchParams.get("order"), "2");
    assert.equal(resetQuery.searchParams.get("sub"), "10");
    assert.equal(resetQuery.searchParams.get("page"), "1");
    assert.equal(config.type, type);
  }
});

test("manifest publishes Arabic static Discover filters matching the plugin filter definitions", async () => {
  const plugin = loadPlugin();
  const catalogs = manifest.scrapers[0].catalogs;
  const expectedKeys = {
    "latest-arabic-series": ["country", "status", "order"],
    "arabic-movies": ["country", "status", "order"],
    "korean-drama": ["status", "order"],
    "chinese-drama": ["status", "order"],
    "popular-series": ["country", "status", "order"],
    "ongoing-series": ["country", "order"],
    "latest-anime": ["country", "status", "order"]
  };
  const discoverBaseIds = new Set(["latest-arabic-series", "arabic-movies"]);
  for (const catalog of catalogs) {
    const expected = expectedKeys[catalog.id];
    assert.deepEqual(catalog.filters.map(filter => filter.key), expected, `${catalog.id} exposed the wrong filters`);
    assert.ok(catalog.filters.every(filter => filter.dynamic === false && filter.options.length > 0), `${catalog.id} must be usable without an async filter action`);
    assert.ok(catalog.filters.every(filter => filter.label && /[\u0600-\u06FF]/.test(filter.label)), `${catalog.id} filter label must be Arabic`);
    for (const filter of catalog.filters) {
      const expectAllChoiceInOptions = !discoverBaseIds.has(catalog.id);
      const values = filter.options.map(option => option.value);
      if (filter.key === "country") assert.deepEqual(values, expectAllChoiceInOptions ? ["0", "1", "2", "3", "4", "5", "6", "7", "8"] : ["1", "2", "3", "4", "5", "6", "7", "8"]);
      if (filter.key === "status") assert.deepEqual(values, expectAllChoiceInOptions ? ["0", "1", "2"] : ["1", "2"]);
      if (filter.key === "order") {
        assert.deepEqual(values, discoverBaseIds.has(catalog.id) ? ["2", "1", "3"] : ["1", "2", "3"]);
        assert.equal(Boolean(filter.required), discoverBaseIds.has(catalog.id), "Discover order uses required default order=2 to avoid a meaningless All option");
      }
      assert.ok(filter.options.every(option => /[\u0600-\u06FF]/.test(option.label)), `${catalog.id}/${filter.key} options must be Arabic`);
      assert.ok(!filter.options.some(option => option.value === "3" && filter.key === "status"), "Upcoming must not be offered");
    }
    const resolved = await plugin.getCatalogFilters({ catalogId: catalog.id, selectedFilters: {} });
    assert.deepEqual(plain(resolved.filters.map(filter => ({
      key: filter.key,
      label: filter.label,
      dynamic: filter.dynamic,
      options: plain(filter.options)
    }))), catalog.filters.map(filter => ({
      key: filter.key,
      label: filter.label,
      dynamic: filter.dynamic,
      options: filter.options
    })));
  }
  const anime = catalogs.find(row => row.id === "latest-anime");
  assert.equal(anime.type, "anime");
  assert.ok(anime.capabilities.includes("home"));
  assert.ok(!anime.capabilities.includes("browse"), "anime must not enter the host Discover route set");
  assert.equal(anime.discoverType, undefined);
  assert.equal(anime.discoverCategory, undefined, "do not add a duplicate anime category chip for a source that is not in Discover");
  assert.ok(catalogs.every(catalog => catalog.filters.every(filter => filter.key !== "subtitle" && filter.key !== "type")));
});

test("manifest keeps movies, series, and anime search groups separate", () => {
  assert.deepEqual(manifest.scrapers[0].searchGroups.map(row => row.id), ["series", "movies", "anime"]);
});

test("anime remains a distinct home/search catalog and is not advertised as series Discover", () => {
  const anime = manifest.scrapers[0].catalogs.find(row => row.id === "latest-anime");
  assert.equal(anime.type, "anime");
  assert.deepEqual(anime.capabilities, ["home", "pagination"]);
  assert.equal(manifest.scrapers[0].searchGroups.find(row => row.id === "anime").types[0], "anime");
  assert.equal(manifest.scrapers[0].catalogs.find(row => row.id === "latest-arabic-series").discoverType, "series");
});

test("stable work identities use source type and numeric id", () => {
  const t = loadPlugin().__test;
  assert.equal(t.workId("movie", 9), "kisskh:movie:9");
  assert.equal(t.workId("series", 9), "kisskh:series:9");
  assert.equal(t.workId("anime", 9), "kisskh:anime:9");
});

test("work identity parser rejects titles and URLs", () => {
  const t = loadPlugin().__test;
  assert.throws(() => t.parseWorkId("Some Title"), /KISSKH_INVALID_WORK_ID/);
  assert.throws(() => t.parseWorkId("https://kisskh.is/Drama/9"), /KISSKH_INVALID_WORK_ID/);
});

test("episode identities retain parent type and work id", () => {
  const t = loadPlugin().__test;
  const id = t.episodeId("series", 14187, 230429);
  assert.equal(id, "kisskh:episode:series:14187:230429");
  assert.deepEqual(plain(t.parseEpisodeId(id)), { parentType: "series", workId: 14187, episodeId: 230429 });
});

test("catalog fixture maps live paging and upgrades poster HTTPS", () => {
  const mapped = loadPlugin().__test.mapListPayload(catalogFixture, "series");
  assert.equal(mapped.items.length, 2);
  assert.equal(mapped.items[0].nativeId, "kisskh:series:14187");
  assert.match(mapped.items[0].poster, /^https:\/\//);
  assert.deepEqual(plain(mapped.page), { nextCursor: "2", hasMore: true, total: 1779 });
});

test("adult classifier blocks only explicit trusted indicators and the verified Laplap id", () => {
  const classify = loadPlugin().__test.classifyAdultContent;
  const blocked = [
    [{ id: 1, ageRating: "18+" }, "explicit_18_plus_rating"],
    [{ id: 2, contentRating: "NC-17" }, "explicit_18_plus_rating"],
    [{ id: 3, certification: "R18" }, "explicit_18_plus_rating"],
    [{ id: 15, rating: "18+" }, "explicit_18_plus_rating"],
    [{ id: 4, adult: true }, "explicit_adult_flag"],
    [{ id: 5, isAdult: "yes" }, "explicit_adult_flag"],
    [{ id: 6, mature: true }, "explicit_adult_flag"],
    [{ id: 7, tags: ["Drama", { name: "Adult" }] }, "explicit_adult_tag"],
    [{ id: 8, genres: ["romance", "Erotic"] }, "explicit_adult_tag"],
    [{ id: 9, label: " Uncensored " }, "uncensored_label"],
    [{ id: 14165, title: "Laplap (2026)", label: null }, "verified_adult_work_id"]
  ];
  for (const [row, reason] of blocked) assert.deepEqual(plain(classify(row)), { blocked: true, reason });
  const safe = [
    { id: 10, title: "Romance 18", genres: ["romance", "drama"], rating: "8.7" },
    { id: 11, title: "Uncut ver.", label: "Uncut" },
    { id: 12, title: "Normal title", ageRating: null, contentRating: "TV-14", adult: false },
    { id: 13, title: "Missing metadata" },
    { id: 14, title: "Uncensored maybe", label: "uncensored (check source)" }
  ];
  for (const row of safe) assert.deepEqual(plain(classify(row)), { blocked: false, reason: "no_trusted_adult_signal" });
});

test("adult rows are removed from catalog and search mapping before cards are built", () => {
  const t = loadPlugin().__test;
  const rows = [
    { id: 14165, title: "Laplap (2026)", label: " Uncensored" },
    { id: 22, title: "A safe romance", genres: ["romance"], rating: "8.1" }
  ];
  const page = t.mapListPayload({ page: 1, pageSize: 2, totalCount: 20, data: rows }, "movie");
  assert.deepEqual(plain(page.items.map(row => row.nativeId)), ["kisskh:movie:22"]);
  assert.equal(page.page.total, 20);
  assert.deepEqual(plain(t.mapSearchPayload(rows, "movie").map(row => row.nativeId)), ["kisskh:movie:22"]);
  assert.equal(t.mapCard(rows[0], "movie"), null);
});

test("adult filtering advances catalog pagination without skipping later safe rows", async () => {
  const calls = [];
  const plugin = loadPlugin(withEmptyUpcoming(async rawUrl => {
    const url = new URL(rawUrl); calls.push(url);
    const page = Number(url.searchParams.get("page"));
    if (page === 1) return response({ page, pageSize: 2, totalCount: 4, data: [{ id: 14165, title: "Laplap", label: "Uncensored" }, { id: 30, title: "Adult title", ageRating: "18+" }] });
    return response({ page, pageSize: 2, totalCount: 4, data: [{ id: 31, title: "Safe romance", genres: ["romance"] }, { id: 32, title: "Safe drama" }] });
  }));
  const first = await plugin.getCatalog({ catalogId: "arabic-movies", type: "movie" });
  assert.deepEqual(plain(first.items.map(row => row.nativeId)), ["kisskh:movie:31", "kisskh:movie:32"]);
  assert.equal(first.page.hasMore, false);
  assert.deepEqual(calls.filter(url => url.searchParams.has("country") && url.searchParams.get("status") !== "3").map(url => url.searchParams.get("page")), ["1", "2"]);
});

test("Laplap is blocked from details, old stream tokens, and media endpoint requests", async () => {
  const laplap = { id: 14165, title: "Laplap (2026)", type: "Movie", label: null, status: "Completed", country: "Philippines", episodes: [{ id: 229835, number: 1 }] };
  for (const operation of ["getDetails", "getStreams", "resolveStreamOption"]) {
    const calls = [];
    const plugin = loadPlugin(async url => { calls.push(String(url)); return response(laplap); });
    const args = operation === "resolveStreamOption"
      ? { id: "kisskh:movie:14165", token: JSON.stringify({ v: 2, kind: "movie", id: "kisskh:movie:14165", workId: 14165, videoId: 229835 }) }
      : { id: "kisskh:movie:14165" };
    await rejectsCode(plugin[operation](args), "KISSKH_ADULT_CONTENT_BLOCKED");
    assert.equal(calls.length, 1, `${operation} should make only the metadata lookup`);
    assert.match(calls[0], /\/api\/DramaList\/Drama\/14165/);
    assert.ok(calls.every(url => !/\/Episode\/|\/Sub\//.test(url)));
  }
});

test("catalog mapping preserves source episode count as a badge", () => {
  const item = loadPlugin().__test.mapCard(catalogFixture.data[0], "series");
  assert.equal(item.badges[0].text, "4");
  assert.equal(item.badges[0].kind, "episode");
});

test("catalog and search mappings reject explicit cross-type rows without deleting Japanese series", () => {
  const t = loadPlugin().__test;
  const japaneseSeries = { id: 13812, title: "Extraordinary Attorney Minami (2026)", type: "TVSeries", country: "Japan", status: "Ongoing" };
  const confirmedAnime = { id: 13894, title: "The Ramparts of Ice Season 2", type: "Anime", country: "Japan", status: "Ongoing" };

  const seriesCard = t.mapCard(japaneseSeries, "series");
  assert.equal(seriesCard.nativeId, "kisskh:series:13812");
  assert.equal(seriesCard.type, "series");
  assert.equal(t.mapCard(confirmedAnime, "series"), null, "an explicit Anime source type must not be forced to series");
  assert.equal(t.mapCard(japaneseSeries, "anime"), null, "a Japanese TVSeries must not be forced to anime");
  assert.deepEqual(plain(t.mapSearchPayload([confirmedAnime], "series")), []);
  assert.equal(t.mapSearchPayload([confirmedAnime], "anime")[0].nativeId, "kisskh:anime:13894");

  const mixedPage = t.mapListPayload({ page: 1, pageSize: 10, totalCount: 2, data: [confirmedAnime, japaneseSeries] }, "series");
  assert.deepEqual(plain(mixedPage.items.map(item => item.nativeId)), ["kisskh:series:13812"]);
  assert.equal(mixedPage.page.total, 2, "retain the source total; never fabricate a count after dropping a mismatched row");

  const details = { id: 13812, title: japaneseSeries.title, type: "TVSeries", country: "Japan", status: "Ongoing", episodes: [] };
  assert.equal(t.mapDetailsPayload(details, { type: "series", id: 13812 }).item.nativeId, "kisskh:series:13812");
  assert.throws(() => t.mapDetailsPayload({ ...details, id: 13894, title: confirmedAnime.title, type: "Anime" }, { type: "series", id: 13894 }), /KISSKH_DETAILS_TYPE_MISMATCH/);
});

test("trailing release years normalize conservatively without damaging numeric titles", () => {
  const normalize = loadPlugin().__test.normalizeMediaTitle;
  const cases = [
    ["Saving Cherry (2026)", undefined, "Saving Cherry", 2026],
    ["My Film (2017)", undefined, "My Film", 2017],
    ["The First Frost (2025)", undefined, "The First Frost", 2025],
    ["Anime Story (2024)", undefined, "Anime Story", 2024],
    ["My Movie [2026]", undefined, "My Movie", 2026],
    ["My Movie 2026", 2026, "My Movie", 2026],
    ["My Movie 2026", undefined, "My Movie 2026", undefined],
    ["1917", undefined, "1917", undefined],
    ["1984", 2020, "1984", undefined],
    ["2012", undefined, "2012", undefined],
    ["9-1-1", undefined, "9-1-1", undefined],
    ["The 100", 2020, "The 100", undefined],
    ["Twenty Five Twenty One", 2022, "Twenty Five Twenty One", undefined],
    ["Film 2017 Remastered", 2017, "Film 2017 Remastered", undefined],
    ["Blade Runner 2049", 2017, "Blade Runner 2049", undefined],
    ["Part 2 Season 3", 2024, "Part 2 Season 3", undefined],
    ["1984 (2020)", 1984, "1984", 2020],
    ["Dune: Part 2 (2024)", undefined, "Dune: Part 2", 2024],
    ["", 2020, "", undefined],
    [null, undefined, "", undefined]
  ];
  for (const [title, year, expectedTitle, expectedYear] of cases) {
    const expected = { title: expectedTitle };
    if (expectedYear != null) expected.year = expectedYear;
    assert.deepEqual(plain(normalize(title, year)), expected);
  }
});

test("title mapping keeps clean title, searchTitle, release year, and source identity aligned", () => {
  const t = loadPlugin().__test;
  const liveMovie = t.mapCard(movieDetailsFixture, "movie");
  assert.equal(liveMovie.title, "Saving Cherry");
  assert.equal(liveMovie.searchTitle, "Saving Cherry");
  assert.equal(liveMovie.year, 2026);
  assert.equal(liveMovie.nativeId, "kisskh:movie:14190");

  const details = t.mapDetailsPayload(movieDetailsFixture, { type: "movie", id: 14190 });
  assert.equal(details.item.title, liveMovie.title);
  assert.equal(details.item.searchTitle, liveMovie.searchTitle);
  assert.equal(details.item.year, liveMovie.year);
  assert.equal(details.item.nativeId, liveMovie.nativeId);
  assert.equal(details.item.originalTitle, undefined);
  assert.equal(details.item.hasParentStreams, true);
  assert.deepEqual(plain(details.episodes), []);
  const option = loadPlugin(async () => response(movieDetailsFixture)).getStreams({ id: "kisskh:movie:14190" });
  return option.then(result => {
    assert.equal(result.options[0].nativeId, "kisskh:movie:14190");
    assert.equal(JSON.parse(result.options[0].token).videoId, 230479);
  });
});

test("series and anime title mapping is identical across catalog, search, and details", () => {
  const t = loadPlugin().__test;
  for (const [type, sourceType, title, id] of [
    ["series", "TvSeries", "The First Frost (2025)", 51],
    ["anime", "Anime", "Anime Story (2024)", 52]
  ]) {
    const row = { id, title, type: sourceType, releaseDate: "2026-12-03T12:56:28" };
    const catalog = t.mapCard(row, type);
    const search = t.mapSearchPayload([row], type)[0];
    const detailPayload = { ...detailsFixture, id, title, type: sourceType, status: "Ongoing" };
    const detailsResult = t.mapDetailsPayload(detailPayload, { type, id });
    const details = detailsResult.item;
    assert.equal(catalog.title, title.replace(/ \((?:19|20)[0-9]{2}\)$/, ""));
    assert.equal(catalog.year, Number(title.slice(-5, -1)));
    assert.equal(search.title, catalog.title);
    assert.equal(search.searchTitle, catalog.searchTitle);
    assert.equal(details.title, catalog.title);
    assert.equal(details.year, catalog.year);
    assert.equal(details.nativeId, `kisskh:${type}:${id}`);
    assert.equal(detailsResult.episodes[0].nativeId, `kisskh:episode:${type}:${id}:230429`);
  }
});

test("release year in title takes precedence over an unreliable releaseDate", () => {
  const t = loadPlugin().__test;
  const item = t.mapCard({ id: 45, title: "1984 (2020)", releaseDate: "1984-01-01" }, "movie");
  assert.equal(item.title, "1984");
  assert.equal(item.year, 2020);
  const plainNumeric = t.mapCard({ id: 46, title: "1984", releaseDate: "2020-05-01" }, "movie");
  assert.equal(plainNumeric.title, "1984");
  assert.equal(plainNumeric.year, 2020);
});

test("a separated trailing year is stripped only when an independent year field corroborates it", () => {
  const t = loadPlugin().__test;
  const corroborated = t.mapCard({ id: 47, title: "My Movie 2017", releaseYear: 2017 }, "movie");
  assert.equal(corroborated.title, "My Movie");
  assert.equal(corroborated.year, 2017);
  const conflicting = t.mapCard({ id: 48, title: "Blade Runner 2049", releaseYear: 2017 }, "movie");
  assert.equal(conflicting.title, "Blade Runner 2049");
  assert.equal(conflicting.year, 2017);
});

test("catalog mapping rejects malformed envelopes", () => {
  assert.throws(() => loadPlugin().__test.mapListPayload([], "series"), /KISSKH_INVALID_LIST_RESPONSE/);
});

test("catalog mapping rejects invalid totals", () => {
  const fixture = { ...catalogFixture, totalCount: -1 };
  assert.throws(() => loadPlugin().__test.mapListPayload(fixture, "series"), /KISSKH_INVALID_LIST_TOTAL/);
});

test("Arabic catalog query uses the proven sub=10 filter", () => {
  const t = loadPlugin().__test;
  const url = t.catalogQuery(t.catalogs["latest-arabic-series"], null, null);
  assert.match(url, /(?:\?|&)sub=10(?:&|$)/);
  assert.match(url, /(?:\?|&)type=1(?:&|$)/);
});

test("movie, series, and anime upstream type codes preserve Japan/China/Korea filters and Arabic sub=10", () => {
  const t = loadPlugin().__test;
  const probes = [
    ["latest-arabic-series", "1", "3"],
    ["arabic-movies", "2", "3"],
    ["latest-anime", "3", "3"],
    ["latest-arabic-series", "1", "1"],
    ["latest-arabic-series", "1", "2"]
  ];
  for (const [catalogId, type, country] of probes) {
    const query = new URL(t.catalogQuery(t.catalogs[catalogId], null, { country, status: "2", order: "3" }), "https://kisskh.is");
    assert.equal(query.searchParams.get("type"), type);
    assert.equal(query.searchParams.get("country"), country);
    assert.equal(query.searchParams.get("sub"), "10");
    assert.equal(query.searchParams.get("status"), "2");
    assert.equal(query.searchParams.get("order"), "3");
  }
});

test("catalog filters always keep Arabic while applying country, status, and order", () => {
  const t = loadPlugin().__test;
  const url = t.catalogQuery(t.catalogs["latest-arabic-series"], "3", { subtitle: "1", country: "5", status: "2", order: "3" });
  assert.match(url, /page=3/);
  assert.match(url, /sub=10&country=5&status=2&order=3/);
  assert.equal((url.match(/(?:\?|&)sub=/g) || []).length, 1);
});

test("fixed-country and ongoing catalogs ignore stale locked-filter selections", () => {
  const t = loadPlugin().__test;
  const korean = t.catalogQuery(t.catalogs["korean-drama"], "2", { country: "5", status: "2", order: "3" });
  assert.match(korean, /page=2/);
  assert.match(korean, /sub=10&country=2&status=2&order=3/);
  const chinese = t.catalogQuery(t.catalogs["chinese-drama"], null, { country: "5", status: "1", order: "1" });
  assert.match(chinese, /sub=10&country=1&status=1&order=1/);
  const ongoing = t.catalogQuery(t.catalogs["ongoing-series"], "2", { status: "2", country: "3", order: "3" });
  assert.match(ongoing, /page=2/);
  assert.match(ongoing, /sub=10&country=3&status=1&order=3/);
});

test("catalog filter reset restores defaults and later pages preserve selected values", () => {
  const t = loadPlugin().__test;
  const config = t.catalogs["latest-arabic-series"];
  const reset = new URL(t.catalogQuery(config, null, {}), "https://kisskh.is");
  assert.equal(reset.searchParams.get("page"), "1");
  assert.equal(reset.searchParams.get("sub"), "10");
  assert.equal(reset.searchParams.get("country"), "0");
  assert.equal(reset.searchParams.get("status"), "0");
  assert.equal(reset.searchParams.get("order"), "2");
  const selected = { country: "5", status: "2", order: "3" };
  const pageOne = new URL(t.catalogQuery(config, null, selected), "https://kisskh.is");
  const pageTwo = new URL(t.catalogQuery(config, "2", selected), "https://kisskh.is");
  assert.equal(pageOne.searchParams.get("page"), "1");
  assert.equal(pageTwo.searchParams.get("page"), "2");
  for (const page of [pageOne, pageTwo]) {
    assert.equal(page.searchParams.get("sub"), "10");
    assert.equal(page.searchParams.get("country"), "5");
    assert.equal(page.searchParams.get("status"), "2");
    assert.equal(page.searchParams.get("order"), "3");
  }
});

test("legacy subtitle filters including invalid language values are ignored safely", () => {
  const t = loadPlugin().__test;
  for (const subtitle of ["0", "1", "5", "99", "legacy-value"]) {
    const url = t.catalogQuery(t.catalogs["latest-anime"], null, { subtitle });
    assert.match(url, /(?:\?|&)sub=10(?:&|$)/);
  }
  assert.throws(() => t.catalogQuery(t.catalogs["latest-anime"], null, { country: "99" }), /KISSKH_INVALID_FILTER/);
});

test("catalog rejects unknown and fabricated filter values", () => {
  const t = loadPlugin().__test;
  assert.throws(() => t.catalogQuery(t.catalogs["latest-anime"], null, { year: "2026" }), /KISSKH_INVALID_FILTER/);
});

test("all seven catalogs exclude Upcoming ids even when List rows omit status", async () => {
  const upcomingByType = { "1": 14187, "2": 14190, "3": 12814 };
  const plugin = loadPlugin(async rawUrl => {
    const url = new URL(rawUrl), type = url.searchParams.get("type"), status = url.searchParams.get("status");
    if (status === "3") return response({ page: 1, pageSize: 10, totalCount: 1, data: [{ id: upcomingByType[type], title: "Pre-release fixture", episodesCount: 4 }] });
    const futureId = upcomingByType[type];
    const validId = Number(type) === 1 ? 13880 : Number(type) === 2 ? 14191 : 12815;
    const rows = status === "1" ? [{ id: validId, title: "Ongoing fixture", episodesCount: 5 }] : [
      { id: futureId, title: "Pre-release fixture", episodesCount: 4 },
      { id: validId, title: "Available fixture", episodesCount: 5 }
    ];
    return response({ page: Number(url.searchParams.get("page")), pageSize: 10, totalCount: rows.length, data: rows });
  });
  for (const catalog of manifest.scrapers[0].catalogs) {
    const result = await plugin.getCatalog({ catalogId: catalog.id, type: catalog.type });
    assert.ok(result.items.length > 0, `${catalog.id} should retain an available result`);
    assert.ok(result.items.every(item => !item.title.includes("Pre-release")), `${catalog.id} exposed a future title`);
    if (catalog.id === "ongoing-series") assert.equal(result.page.total, 1);
    else assert.equal(result.page.total, undefined, "filtered source total must not be reported as the available total");
  }
});

test("Upcoming id index paginates to completion and caches without detail lookups", async () => {
  const calls = [];
  const ids = Array.from({ length: 11 }, (_, index) => 14187 + index);
  const plugin = loadPlugin(async rawUrl => {
    const url = new URL(rawUrl); calls.push(url);
    if (url.pathname.endsWith("/Search")) return response([{ id: 14187, title: "Upcoming 14187" }]);
    if (url.searchParams.get("status") === "3") {
      const page = Number(url.searchParams.get("page"));
      return response({ page, pageSize: 10, totalCount: ids.length, data: ids.slice((page - 1) * 10, page * 10).map(id => ({ id, title: `Upcoming ${id}` })) });
    }
    return response({ page: 1, pageSize: 10, totalCount: 1, data: [{ id: 14187, title: "Upcoming 14187", episodesCount: 4 }] });
  });
  await plugin.getCatalog({ catalogId: "chinese-drama", type: "series" });
  await plugin.search({ query: "Upcoming 14187", groupId: "series" });
  assert.equal(calls.filter(url => url.searchParams.get("status") === "3").length, 2);
  assert.equal(calls.filter(url => url.pathname.includes("/Drama/")).length, 0);
});

test("incomplete Upcoming index fails closed instead of returning unfiltered catalog cards", async () => {
  const plugin = loadPlugin(async rawUrl => {
    const url = new URL(rawUrl);
    if (url.searchParams.get("status") === "3") return response({ page: Number(url.searchParams.get("page")), pageSize: 10, totalCount: 11, data: [] });
    return response(catalogFixture);
  });
  await rejectsCode(plugin.getCatalog({ catalogId: "latest-arabic-series", type: "series" }), "KISSKH_UPCOMING_INDEX_INCOMPLETE");
});

test("catalog scans past a page containing only Upcoming rows and deduplicates across cursors", async () => {
  const plugin = loadPlugin(async rawUrl => {
    const url = new URL(rawUrl), status = url.searchParams.get("status"), page = Number(url.searchParams.get("page"));
    if (status === "3") return response({ page: 1, pageSize: 10, totalCount: 2, data: [{ id: 14187 }, { id: 14188 }] });
    if (page === 1) return response({ page, pageSize: 2, totalCount: 6, data: [{ id: 14187, title: "Future one" }, { id: 14188, title: "Future two" }] });
    if (page === 2) return response({ page, pageSize: 2, totalCount: 6, data: [{ id: 13880, title: "Available one" }, { id: 13881, title: "Available two" }] });
    return response({ page, pageSize: 2, totalCount: 6, data: [{ id: 13881, title: "Available two" }, { id: 13882, title: "Available three" }] });
  });
  const first = await plugin.getCatalog({ catalogId: "chinese-drama", type: "series" });
  assert.deepEqual(plain(first.items.map(item => item.nativeId)), ["kisskh:series:13880", "kisskh:series:13881"]);
  assert.equal(first.page.hasMore, true);
  assert.match(first.page.nextCursor, /^k4:/);
  const second = await plugin.getCatalog({ catalogId: "chinese-drama", type: "series", cursor: first.page.nextCursor });
  assert.deepEqual(plain(second.items.map(item => item.nativeId)), ["kisskh:series:13882"]);
  assert.equal(second.page.hasMore, false);
});

test("search filters upcoming works from complete cached status-3 ids, without per-result details", async () => {
  const calls = [];
  const plugin = loadPlugin(async rawUrl => {
    const url = new URL(rawUrl); calls.push(url);
    if (url.pathname.endsWith("/Search")) return response([{ id: 14187, title: "Yunchu's Vengeance (2026)", episodesCount: 4 }, { id: 13880, title: "Available Series", episodesCount: 18 }]);
    return response({ page: 1, pageSize: 10, totalCount: 1, data: [{ id: 14187, title: "Yunchu's Vengeance (2026)" }] });
  });
  const result = await plugin.search({ query: "Vengeance", groupId: "series" });
  assert.deepEqual(plain(result.items.map(item => item.nativeId)), ["kisskh:series:13880"]);
  assert.equal(calls.filter(url => url.pathname.includes("/Drama/")).length, 0);
});

test("explicit Upcoming status is filtered from lists and search even without the cache", () => {
  const rows = [{ id: 1, title: "Future", status: "Upcoming" }, { id: 2, title: "Available", status: "Ongoing" }];
  assert.deepEqual(plain(loadPlugin().__test.mapSearchPayload(rows, "series").map(item => item.nativeId)), ["kisskh:series:2"]);
  assert.deepEqual(plain(loadPlugin().__test.mapListPayload({ page: 1, pageSize: 10, totalCount: 2, data: rows }, "series").items.map(item => item.nativeId)), ["kisskh:series:2"]);
});

test("catalog validates numeric advancing cursors", () => {
  const t = loadPlugin().__test;
  assert.throws(() => t.catalogQuery(t.catalogs["latest-anime"], "next", {}), /KISSKH_INVALID_CURSOR/);
});

test("legacy Upcoming catalog status is normalized to all available statuses", () => {
  const t = loadPlugin().__test;
  assert.match(t.catalogQuery(t.catalogs["latest-anime"], null, { status: "3" }), /status=0/);
  assert.ok(!t.filters.status.some(row => row.value === "3"));
});

test("getCatalog sends the exact source-side filter request", async () => {
  let requested = "";
  const plugin = loadPlugin(withEmptyUpcoming(async url => { requested = url; return response(catalogFixture); }));
  const result = await plugin.getCatalog({ catalogId: "chinese-drama", type: "series", filters: {}, cursor: null });
  assert.match(requested, /type=1&sub=10&country=1&status=0&order=2/);
  assert.equal(result.catalogId, "chinese-drama");
  assert.equal(result.items[0].type, "series");
});

test("all seven catalogs force sub=10 despite persisted non-Arabic filters", async () => {
  const seen = [];
  const plugin = loadPlugin(withEmptyUpcoming(async url => { seen.push(url); return response(catalogFixture); }));
  for (const catalog of manifest.scrapers[0].catalogs) {
    const before = seen.length;
    await plugin.getCatalog({ catalogId: catalog.id, type: catalog.type, filters: { subtitle: "1" } });
    const listUrl = seen.slice(before).find(url => url.includes("/api/DramaList/List?") && !/[?&]status=3(?:&|$)/.test(url));
    assert.ok(listUrl, `${catalog.id} did not request its list`);
    assert.match(listUrl, /(?:\?|&)sub=10(?:&|$)/, `${catalog.id} did not force Arabic subtitles`);
  }
});

test("getCatalog rejects manifest type mismatch before fetching", async () => {
  let calls = 0;
  const plugin = loadPlugin(async () => { calls++; return response(catalogFixture); });
  await rejectsCode(plugin.getCatalog({ catalogId: "arabic-movies", type: "series" }), "KISSKH_CATALOG_TYPE_MISMATCH");
  assert.equal(calls, 0);
});

test("Arabic subtitle filter is fixed and hidden from every catalog UI", async () => {
  const plugin = loadPlugin();
  for (const catalog of manifest.scrapers[0].catalogs) {
    const result = await plugin.getCatalogFilters({ catalogId: catalog.id, selectedFilters: { subtitle: "1" } });
    assert.ok(result.filters.every(row => row.key !== "subtitle"), `${catalog.id} exposed a locked language filter`);
    assert.ok(catalog.filters.every(row => row.key !== "subtitle"), `${catalog.id} manifest exposes a locked language filter`);
  }
});

test("Discover All is represented once while source defaults remain valid API values", async () => {
  const result = await loadPlugin().getCatalogFilters({ catalogId: "latest-arabic-series", selectedFilters: { status: "3" } });
  const status = result.filters.find(row => row.key === "status");
  const country = result.filters.find(row => row.key === "country");
  const order = result.filters.find(row => row.key === "order");
  assert.deepEqual(plain(status.options.map(row => row.value)), ["1", "2"]);
  assert.deepEqual(plain(country.options.map(row => row.value)), ["1", "2", "3", "4", "5", "6", "7", "8"]);
  assert.deepEqual(plain(order.options.map(row => row.value)), ["2", "1", "3"]);
  assert.equal(order.required, true);
  assert.equal(status.required, false);
  assert.equal(country.required, false);
  const defaultQuery = new URL("https://kisskh.is" + loadPlugin().__test.catalogQuery(loadPlugin().__test.catalogs["latest-arabic-series"], null, {}));
  assert.equal(defaultQuery.searchParams.get("type"), "1");
  assert.equal(defaultQuery.searchParams.get("country"), "0");
  assert.equal(defaultQuery.searchParams.get("status"), "0");
  assert.equal(defaultQuery.searchParams.get("order"), "2");
  assert.equal(defaultQuery.searchParams.get("sub"), "10");
  assert.equal(loadPlugin().__test.catalogQuery(loadPlugin().__test.catalogs["latest-arabic-series"], null, { country: "0", status: "0" }).includes("country=0"), true);
});

test("search encodes Unicode, separates types, and remains unfiltered by subtitle", async () => {
  let requested = "";
  const plugin = loadPlugin(withEmptyUpcoming(async url => { requested = url; return response(catalogFixture.data); }));
  const result = await plugin.search({ query: "حب صيني", groupId: "movies" });
  assert.match(requested, /q=%D8%AD%D8%A8%20%D8%B5%D9%8A%D9%86%D9%8A/);
  assert.match(requested, /type=2/);
  assert.ok(!/[?&]sub=/.test(requested));
  assert.ok(result.items.every(item => item.type === "movie"));
});

test("search does not merge distinct native ids with similar titles", () => {
  const rows = [{ id: 1, title: "Love", thumbnail: "https://img.example/a.jpg" }, { id: 2, title: "Love", thumbnail: "https://img.example/b.jpg" }];
  assert.equal(loadPlugin().__test.mapSearchPayload(rows, "series").length, 2);
});

test("search rejects blank queries and unsupported pagination", async () => {
  const plugin = loadPlugin();
  await rejectsCode(plugin.search({ query: " ", groupId: "series" }), "KISSKH_SEARCH_QUERY_REQUIRED");
  await rejectsCode(plugin.search({ query: "Love", groupId: "series", cursor: "2" }), "KISSKH_SEARCH_PAGINATION_UNSUPPORTED");
});

test("upcoming details preserve movie/series type but hide pre-release episodes", () => {
  const mapped = loadPlugin().__test.mapDetailsPayload(detailsFixture, { type: "series", id: 14187 });
  assert.equal(mapped.item.type, "series");
  assert.equal(mapped.item.year, 2026);
  assert.equal(mapped.item.hasParentStreams, false);
  assert.equal(mapped.episodes.length, 0);
});

test("upcoming series with episodeCount and seeded episodes is not playable", async () => {
  const mapped = loadPlugin().__test.mapDetailsPayload(detailsFixture, { type: "series", id: 14187 });
  assert.equal(mapped.item.type, "series");
  assert.equal(detailsFixture.episodesCount, 4);
  assert.equal(mapped.episodes.length, 0);
  const plugin = loadPlugin(async () => response(detailsFixture));
  await rejectsCode(plugin.getStreams({ id: "kisskh:episode:series:14187:230429" }), "KISSKH_UPCOMING_NOT_PLAYABLE");
});

test("ongoing and completed series retain their real episode rows", () => {
  for (const details of [ongoingDetailsFixture, completedDetailsFixture]) {
    const mapped = loadPlugin().__test.mapDetailsPayload(details, { type: "series", id: 14187 });
    assert.equal(mapped.episodes.length, 4);
    assert.equal(mapped.episodes[0].nativeId, "kisskh:episode:series:14187:230429");
  }
});

test("upcoming movie records do not create parent streams or options", async () => {
  const upcomingMovie = { ...movieDetailsFixture, status: "Upcoming" };
  const mapped = loadPlugin().__test.mapDetailsPayload(upcomingMovie, { type: "movie", id: 14190 });
  assert.equal(mapped.item.hasParentStreams, false);
  assert.deepEqual(plain(mapped.episodes), []);
  await rejectsCode(loadPlugin(async () => response(upcomingMovie)).getStreams({ id: "kisskh:movie:14190" }), "KISSKH_UPCOMING_NOT_PLAYABLE");
});

test("movie with no valid internal source record does not claim parent streams", () => {
  const missing = { ...movieDetailsFixture, episodes: [{ id: 0, number: 1 }, { id: "bad", number: 2 }] };
  const mapped = loadPlugin().__test.mapDetailsPayload(missing, { type: "movie", id: 14190 });
  assert.equal(mapped.item.hasParentStreams, false);
  assert.deepEqual(plain(mapped.episodes), []);
});

test("movie with no valid internal source record creates no playback option", async () => {
  const missing = { ...movieDetailsFixture, episodes: [{ id: 0, number: 1 }] };
  await rejectsCode(loadPlugin(async () => response(missing)).getStreams({ id: "kisskh:movie:14190" }), "KISSKH_MOVIE_VIDEO_NOT_FOUND");
});

test("episodes are ordered ascending without an artificial season", () => {
  const episodes = loadPlugin().__test.mapDetailsPayload(ongoingDetailsFixture, { type: "series", id: 14187 }).episodes;
  assert.deepEqual(plain(episodes.map(row => row.episode)), [1, 2, 3, 4]);
  assert.ok(episodes.every(row => !("season" in row)));
});

test("details rejects mismatched source identity and content type", () => {
  const t = loadPlugin().__test;
  assert.throws(() => t.mapDetailsPayload(detailsFixture, { type: "series", id: 999 }), /KISSKH_DETAILS_ID_MISMATCH/);
  assert.throws(() => t.mapDetailsPayload(detailsFixture, { type: "movie", id: 14187 }), /KISSKH_DETAILS_TYPE_MISMATCH/);
});

test("getDetails calls only the requested work endpoint", async () => {
  let calls = 0, requested = "";
  const plugin = loadPlugin(async url => { calls++; requested = url; return response(ongoingDetailsFixture); });
  const result = await plugin.getDetails({ id: "kisskh:series:14187" });
  assert.equal(calls, 1);
  assert.match(requested, /\/api\/DramaList\/Drama\/14187\?isq=false$/);
  assert.equal(result.episodes[0].nativeId, "kisskh:episode:series:14187:230429");
});

test("rc.3 movie details preserve movie identity and hide fake episodes", () => {
  const mapped = loadPlugin().__test.mapDetailsPayload(movieDetailsFixture, { type: "movie", id: 14190 });
  assert.equal(mapped.item.type, "movie");
  assert.equal(mapped.item.nativeId, "kisskh:movie:14190");
  assert.equal(mapped.item.hasParentStreams, true);
  assert.deepEqual(plain(mapped.episodes), []);
});

test("movie stream option maps the stable work id to the internal video id", async () => {
  const calls = [];
  const plugin = loadPlugin(async url => { calls.push(url); return response(movieDetailsFixture); });
  const id = "kisskh:movie:14190", result = await plugin.getStreams({ id });
  assert.equal(calls.length, 1);
  assert.match(calls[0], /\/Drama\/14190\?isq=false$/);
  assert.equal(result.options[0].nativeId, id);
  assert.deepEqual(plain(plugin.__test.parseStreamToken(result.options[0].token, id)), { v: 2, kind: "movie", id, workId: 14190, videoId: 230479 });
});

test("movie token is bound to the exact work id and internal record", async () => {
  const plugin = loadPlugin(async () => response(movieDetailsFixture));
  const id = "kisskh:movie:14190", token = JSON.stringify({ v: 2, kind: "movie", id, workId: 14190, videoId: 230479 });
  assert.throws(() => plugin.__test.parseStreamToken(token, "kisskh:movie:14191"), /KISSKH_INVALID_STREAM_TOKEN/);
  await rejectsCode(plugin.resolveStreamOption({ id, token: JSON.stringify({ v: 2, kind: "movie", id, workId: 14190, videoId: 999999 }) }), "KISSKH_INVALID_STREAM_TOKEN");
});

test("invalid movie ids and tokens for a different film are rejected", async () => {
  const plugin = loadPlugin(async () => response(movieDetailsFixture));
  await rejectsCode(plugin.getStreams({ id: "kisskh:movie:0" }), "KISSKH_INVALID_WORK_ID");
  await rejectsCode(plugin.getStreams({ id: "kisskh:movie:abc" }), "KISSKH_INVALID_WORK_ID");
  const id = "kisskh:movie:14190", token = JSON.stringify({ v: 2, kind: "movie", id, workId: 14190, videoId: 230479 });
  assert.throws(() => plugin.__test.parseStreamToken(token, "kisskh:movie:14191"), /KISSKH_INVALID_STREAM_TOKEN/);
});

test("multiple true movie records become options, not user-visible episodes", async () => {
  const details = { ...movieDetailsFixture, episodes: [{ id: 230481, number: 2 }, { id: 230479, number: 1 }] };
  const plugin = loadPlugin(async () => response(details));
  const id = "kisskh:movie:14190", mapped = plugin.__test.mapDetailsPayload(details, { type: "movie", id: 14190 });
  const result = await plugin.getStreams({ id });
  assert.deepEqual(plain(mapped.episodes), []);
  assert.deepEqual(plain(result.options.map(row => JSON.parse(row.token).videoId)), [230481, 230479]);
});

test("movie playback resolves through its internal API id but returns movie identity and Arabic subtitles", async () => {
  const seen = [];
  const plugin = loadPlugin(async url => {
    seen.push(url);
    if (url.includes("/Drama/")) return response(movieDetailsFixture);
    if (url.includes("/Episode/")) return response({ Video: "https://video.example/embed/movie", ThirdParty: "" });
    return response([{ src: "https://subs.example/movie-ar.srt", label: "Arabic" }]);
  }, async raw => { const request = JSON.parse(raw); seen.push(request); return JSON.stringify({ streams: [{ url: "https://cdn.example/movie.m3u8", type: "HLS", quality: "Auto", headers: {} }] }); });
  const id = "kisskh:movie:14190", option = (await plugin.getStreams({ id })).options[0];
  const result = await plugin.resolveStreamOption({ id, token: option.token });
  assert.equal(result.streams[0].nativeId, id);
  assert.equal(result.streams[0].type, "hls");
  assert.equal(result.streams[0].subtitles[0].language, "ar");
  assert.ok(seen.some(value => typeof value === "string" && /\/Episode\/230479\.png\?err=false&ts=&time=&kkey=[0-9A-F]+$/.test(value)));
  assert.ok(seen.some(value => typeof value === "string" && /\/api\/Sub\/230479\?kkey=[0-9A-F]+$/.test(value)));
});

test("opening available series stream choices checks parent status without requesting video", async () => {
  let calls = 0;
  const requested = [];
  const plugin = loadPlugin(async url => { calls++; requested.push(url); return response(ongoingDetailsFixture); });
  const id = "kisskh:episode:series:14187:230429";
  const result = await plugin.getStreams({ id });
  assert.equal(calls, 1);
  assert.match(requested[0], /\/Drama\/14187\?isq=false$/);
  assert.ok(requested.every(url => !url.includes("/Episode/") && !url.includes("/api/Sub/")));
  assert.equal(result.streams.length, 0);
  assert.equal(result.options.length, 1);
  assert.equal(result.options[0].nativeId, id);
});

test("stream option token is bound to the selected episode", async () => {
  const plugin = loadPlugin(async () => response(ongoingDetailsFixture));
  const id = "kisskh:episode:series:14187:230429";
  const option = (await plugin.getStreams({ id })).options[0];
  assert.deepEqual(plain(plugin.__test.parseStreamToken(option.token, id)), { v: 1, id, episodeId: 230429, workId: 14187, parentType: "series" });
  assert.throws(() => plugin.__test.parseStreamToken(option.token, "kisskh:episode:series:14187:230430"), /KISSKH_INVALID_STREAM_TOKEN/);
});

test("anime episode identities still receive v1 lazy playback options", async () => {
  const animeDetails = { ...ongoingDetailsFixture, id: 12814, type: "Anime" };
  const plugin = loadPlugin(async () => response(animeDetails));
  const id = "kisskh:episode:anime:12814:230429", result = await plugin.getStreams({ id });
  assert.equal(result.options.length, 1);
  assert.equal(result.options[0].nativeId, id);
  assert.deepEqual(plain(plugin.__test.parseStreamToken(result.options[0].token, id)), { v: 1, id, episodeId: 230429, workId: 12814, parentType: "anime" });
});

test("resolve signs both APIs and passes only the selected source to the central extractor", async () => {
  const seen = [];
  const plugin = loadPlugin(async url => {
    seen.push(url);
    if (url.includes("/Drama/")) return response(ongoingDetailsFixture);
    if (url.includes("/Episode/")) return response({ Video: "https://video.example/embed/1", ThirdParty: "https://backup.example/embed/1" });
    return response([{ src: "https://subs.example/ar.srt", label: "Arabic" }]);
  }, async raw => {
    const request = JSON.parse(raw); seen.push(request);
    return JSON.stringify({ streams: [{ url: "https://cdn.example/master.m3u8", type: "HLS", quality: "Auto", headers: {} }] });
  });
  const id = "kisskh:episode:series:14187:230429";
  const option = (await plugin.getStreams({ id })).options[0];
  const result = await plugin.resolveStreamOption({ id, token: option.token });
  assert.equal(result.streams.length, 1);
  assert.equal(result.streams[0].subtitles[0].language, "ar");
  assert.match(seen[0], /\/Drama\/14187\?isq=false$/);
  assert.match(seen[1], /\/Drama\/14187\?isq=false$/);
  assert.ok(seen.some(value => typeof value === "string" && /\/Episode\/230429\.png\?err=false&ts=&time=&kkey=[0-9A-F]+$/.test(value)));
  assert.ok(seen.some(value => typeof value === "string" && /\/api\/Sub\/230429\?kkey=[0-9A-F]+$/.test(value)));
  const extractionRequest = seen.find(value => value && value.url);
  assert.equal(extractionRequest.url, "https://video.example/embed/1");
  assert.deepEqual(Object.keys(extractionRequest.headers).sort(), ["Referer", "User-Agent"]);
  assert.equal(seen.filter(value => value && value.url).length, 1);
});

test("protected Episode 403 and network timeout remain distinguishable", async () => {
  const id = "kisskh:episode:series:14187:230429";
  for (const [fetchImpl, code] of [
    [async url => url.includes("/Drama/") ? response(ongoingDetailsFixture) : response("forbidden", 403, "text/plain"), "KISSKH_VIDEO_ACCESS_DENIED"],
    [async url => url.includes("/Drama/") ? response(ongoingDetailsFixture) : Promise.reject(new Error("connection reset")), "KISSKH_VIDEO_NETWORK_ERROR"],
    [async url => url.includes("/Drama/") ? response(ongoingDetailsFixture) : Promise.reject(Object.assign(new Error("network deadline"), { name: "TimeoutError" })), "KISSKH_VIDEO_TIMEOUT"]
  ]) {
    const plugin = loadPlugin(fetchImpl, async () => JSON.stringify({ streams: [] }));
    const option = (await plugin.getStreams({ id })).options[0];
    await rejectsCode(plugin.resolveStreamOption({ id, token: option.token }), code);
  }
});

test("subtitle API failures never prevent a verified video from resolving", async () => {
  const id = "kisskh:episode:series:14187:230429";
  for (const status of [403, 404, 429, 500]) {
    const plugin = loadPlugin(async url => {
      if (url.includes("/Drama/")) return response(ongoingDetailsFixture);
      if (url.includes("/Episode/")) return response({ Video: "https://video.example/embed/1", ThirdParty: "" });
      return response("upstream error", status, "text/plain");
    }, async raw => JSON.stringify({ streams: [{ url: "https://cdn.example/master.m3u8", type: "HLS", quality: "Auto", headers: {} }] }));
    const option = (await plugin.getStreams({ id })).options[0];
    const result = await plugin.resolveStreamOption({ id, token: option.token });
    assert.equal(result.streams.length, 1, `subtitle HTTP ${status} must not discard video`);
    assert.deepEqual(plain(result.streams[0].subtitles), []);
  }
});

test("video and subtitle APIs run concurrently and successful Arabic subtitles are retained", async () => {
  const id = "kisskh:episode:series:14187:230429";
  let subtitleSettled = false, extractorStartedBeforeSubtitleSettled = false;
  const plugin = loadPlugin(async url => {
    if (url.includes("/Drama/")) return response(ongoingDetailsFixture);
    if (url.includes("/Episode/")) return response({ Video: "https://video.example/embed/1", ThirdParty: "" });
    await new Promise(resolve => setTimeout(resolve, 80));
    subtitleSettled = true;
    return response([{ src: "https://subs.example/ar.srt", label: "Arabic" }]);
  }, async raw => {
    extractorStartedBeforeSubtitleSettled = !subtitleSettled;
    return JSON.stringify({ streams: [{ url: "https://cdn.example/master.m3u8", type: "HLS", quality: "Auto", headers: {} }] });
  });
  const option = (await plugin.getStreams({ id })).options[0];
  const result = await plugin.resolveStreamOption({ id, token: option.token });
  assert.equal(extractorStartedBeforeSubtitleSettled, true);
  assert.equal(result.streams[0].subtitles[0].language, "ar");
});

test("subtitle network timeout and invalid TXT are nonfatal to video playback", async () => {
  const id = "kisskh:episode:series:14187:230429";
  for (const subtitleResult of [
    () => Promise.reject(Object.assign(new Error("network timeout"), { name: "TimeoutError" })),
    () => response([{ src: "https://subs.example/ar.txt1", label: "Arabic" }]),
  ]) {
    const plugin = loadPlugin(async url => {
      if (url.includes("/Drama/")) return response(ongoingDetailsFixture);
      if (url.includes("/Episode/")) return response({ Video: "https://video.example/embed/1", ThirdParty: "" });
      if (url.includes("/api/Sub/")) return subtitleResult();
      return response("not encrypted subtitle data", 200, "text/plain");
    }, async () => JSON.stringify({ streams: [{ url: "https://cdn.example/master.m3u8", type: "HLS", quality: "Auto", headers: {} }] }));
    const option = (await plugin.getStreams({ id })).options[0];
    const result = await plugin.resolveStreamOption({ id, token: option.token });
    assert.equal(result.streams.length, 1);
    assert.deepEqual(plain(result.streams[0].subtitles), []);
  }
});

test("subtitle cancellation is propagated rather than converted to missing subtitles", async () => {
  const id = "kisskh:episode:series:14187:230429";
  const plugin = loadPlugin(async url => {
    if (url.includes("/Drama/")) return response(ongoingDetailsFixture);
    if (url.includes("/Episode/")) return response({ Video: "https://video.example/embed/1", ThirdParty: "" });
    throw Object.assign(new Error("Timed out waiting for 60000 ms"), { name: "TimeoutCancellationException" });
  }, async () => JSON.stringify({ streams: [{ url: "https://cdn.example/master.m3u8", type: "HLS", quality: "Auto", headers: {} }] }));
  const option = (await plugin.getStreams({ id })).options[0];
  await rejectsCode(plugin.resolveStreamOption({ id, token: option.token }), "Timed out waiting for 60000 ms");
});

test("rc.13 diagnostics correlate stages, preserve parallel requests, and redact signed URLs", async () => {
  const id = "kisskh:episode:series:14187:230429", lines = [];
  const diagnosticConsole = { info: value => lines.push(String(value)), warn() {}, error() {}, log() {} };
  let subtitleSettled = false, extractorSawPendingSubtitle = false;
  const plugin = loadPlugin(async url => {
    if (url.includes("/Drama/")) return response(ongoingDetailsFixture);
    if (url.includes("/Episode/")) return response({ Video: "https://video.example/master.m3u8?kkey=VIDEO_SECRET", ThirdParty: "" });
    await new Promise(resolve => setTimeout(resolve, 20)); subtitleSettled = true;
    return response([{ src: "https://subs.example/ar.srt?sig=SUBTITLE_SECRET", label: "Arabic" }]);
  }, async () => {
    extractorSawPendingSubtitle = !subtitleSettled;
    return JSON.stringify({ streams: [{ url: "https://cdn.example/master.m3u8?signature=STREAM_SECRET", type: "HLS", headers: {} }] });
  }, diagnosticConsole);
  const option = (await plugin.getStreams({ id })).options[0];
  const result = await plugin.resolveStreamOption({ id, token: option.token });
  const events = lines.filter(line => line.startsWith("KISSKH_DIAG ")).map(line => JSON.parse(line.slice("KISSKH_DIAG ".length)));
  assert.equal(result.streams.length, 1);
  assert.equal(extractorSawPendingSubtitle, true, "diagnostic logging must not serialize video and subtitle requests");
  assert.ok(events.some(row => row.stage === "DETAILS_OK" && row.httpStatus === 200));
  assert.ok(events.some(row => row.stage === "VIDEO_OK" && row.httpStatus === 200));
  assert.ok(events.some(row => row.stage === "SUBTITLE_OK" && row.httpStatus === 200));
  assert.ok(events.some(row => row.stage === "EXTRACT_OK" && row.streamCount === 1));
  assert.ok(events.some(row => row.stage === "STREAMS_READY" && row.streamCount === 1));
  assert.equal(new Set(events.map(row => row.attemptId)).size, 1);
  assert.ok(events.every(row => row.workId === 14187 && row.episodeId === 230429));
  assert.ok(events.every(row => Number.isFinite(row.elapsedMs) && row.elapsedMs >= 0));
  const logs = lines.join("\n");
  for (const secret of ["VIDEO_SECRET", "SUBTITLE_SECRET", "STREAM_SECRET", "kkey=", "signature="]) assert.ok(!logs.includes(secret));
  assert.ok(logs.includes("video.example"));
});

test("rc.13 diagnostics retain each extractor failure and later success without URL details", async () => {
  const id = "kisskh:episode:series:14187:230429", lines = [], calls = [];
  const diagnosticConsole = { info: value => lines.push(String(value)), warn() {}, error() {}, log() {} };
  const plugin = loadPlugin(async url => {
    if (url.includes("/Drama/")) return response(ongoingDetailsFixture);
    if (url.includes("/Episode/")) return response({ Video: "https://video.example/embed/1?sig=SECRET_ONE", ThirdParty: "https://backup.example/embed/2?sig=SECRET_TWO" });
    return response([]);
  }, async raw => {
    const request = JSON.parse(raw); calls.push(request);
    if (calls.length === 1) throw new Error("failed https://video.example/embed/1?sig=SECRET_ONE");
    return JSON.stringify({ streams: [{ url: "https://cdn.example/master.m3u8", type: "HLS", headers: {} }] });
  }, diagnosticConsole);
  const option = (await plugin.getStreams({ id })).options[0];
  const result = await plugin.resolveStreamOption({ id, token: option.token });
  const events = lines.filter(line => line.startsWith("KISSKH_DIAG ")).map(line => JSON.parse(line.slice("KISSKH_DIAG ".length)));
  const extractEvents = events.filter(row => row.stage === "EXTRACT_START" || row.stage === "EXTRACT_FAILED" || row.stage === "EXTRACT_OK");
  assert.equal(result.streams.length, 1);
  assert.equal(calls.length, 2);
  assert.equal(extractEvents.filter(row => row.stage === "EXTRACT_START").length, 2);
  assert.equal(extractEvents.filter(row => row.stage === "EXTRACT_FAILED").length, 1);
  assert.equal(extractEvents.filter(row => row.stage === "EXTRACT_OK" && row.streamCount === 1).length, 1);
  assert.equal(new Set(events.map(row => row.attemptId)).size, 1);
  const logs = lines.join("\n");
  assert.ok(!logs.includes("SECRET_ONE") && !logs.includes("SECRET_TWO") && !logs.includes("/embed/"));
  assert.ok(logs.includes("video.example") && logs.includes("backup.example"));
});

test("rc.13 diagnostics report an extractor zero-stream code and final no-playable code", async () => {
  const id = "kisskh:episode:series:14187:230429", lines = [];
  const diagnosticConsole = { info: value => lines.push(String(value)), warn() {}, error() {}, log() {} };
  const plugin = loadPlugin(async url => {
    if (url.includes("/Drama/")) return response(ongoingDetailsFixture);
    if (url.includes("/Episode/")) return response({ Video: "https://video.example/embed/1", ThirdParty: "" });
    return response([]);
  }, async () => JSON.stringify({ streams: [], errorCode: "MEDIA_SIGNATURE_INVALID" }), diagnosticConsole);
  const option = (await plugin.getStreams({ id })).options[0];
  await rejectsCode(plugin.resolveStreamOption({ id, token: option.token }), "KISSKH_NO_PLAYABLE_STREAM");
  const events = lines.filter(line => line.startsWith("KISSKH_DIAG ")).map(line => JSON.parse(line.slice("KISSKH_DIAG ".length)));
  assert.ok(events.some(row => row.stage === "EXTRACT_OK" && row.streamCount === 0 && row.errorCode === "MEDIA_SIGNATURE_INVALID"));
  assert.ok(events.some(row => row.stage === "RESOLVE_FAILED" && row.errorCode === "KISSKH_NO_PLAYABLE_STREAM"));
});

test("rc.13 diagnostics identify extractor cancellation without converting it to a network failure", async () => {
  const id = "kisskh:episode:series:14187:230429", lines = [];
  const diagnosticConsole = { info: value => lines.push(String(value)), warn() {}, error() {}, log() {} };
  const plugin = loadPlugin(async url => {
    if (url.includes("/Drama/")) return response(ongoingDetailsFixture);
    if (url.includes("/Episode/")) return response({ Video: "https://video.example/embed/1", ThirdParty: "" });
    return response([]);
  }, async () => { throw Object.assign(new Error("operation cancelled"), { name: "CancellationException" }); }, diagnosticConsole);
  const option = (await plugin.getStreams({ id })).options[0];
  await assert.rejects(plugin.resolveStreamOption({ id, token: option.token }), /operation cancelled/);
  const events = lines.filter(line => line.startsWith("KISSKH_DIAG ")).map(line => JSON.parse(line.slice("KISSKH_DIAG ".length)));
  assert.ok(events.some(row => row.stage === "EXTRACT_FAILED" && row.errorCode === "CANCELLED"));
  assert.ok(events.some(row => row.stage === "RESOLVE_CANCELLED"));
  assert.ok(!events.some(row => row.errorCode === "KISSKH_VIDEO_NETWORK_ERROR" || row.errorCode === "KISSKH_DETAILS_NETWORK_ERROR"));
});

test("rc.13 Details diagnostics distinguish HTTP errors, timeouts, invalid JSON, and cancellation", async () => {
  const id = "kisskh:episode:series:14187:230429";
  const cases = [
    [400, "KISSKH_HTTP_400", 400], [403, "KISSKH_ACCESS_DENIED", 403], [404, "KISSKH_NOT_FOUND", 404],
    [429, "KISSKH_HTTP_429", 429], [500, "KISSKH_HTTP_500", 500],
    [{ kind: "timeout" }, "KISSKH_DETAILS_TIMEOUT", null],
    [{ kind: "invalid_json" }, "KISSKH_INVALID_JSON", 200]
  ];
  for (const [failure, code, expectedStatus] of cases) {
    const lines = [], diagnosticConsole = { info: value => lines.push(String(value)), warn() {}, error() {}, log() {} };
    let detailCalls = 0;
    const plugin = loadPlugin(async url => {
      if (url.includes("/Drama/")) {
        detailCalls++;
        if (detailCalls === 1) return response(ongoingDetailsFixture);
        if (failure && failure.kind === "timeout") throw Object.assign(new Error("deadline"), { name: "TimeoutError" });
        if (failure && failure.kind === "invalid_json") return response("not-json", 200, "application/json");
        return response("failed", failure, "text/plain");
      }
      return response([]);
    }, async () => JSON.stringify({ streams: [] }), diagnosticConsole);
    const option = (await plugin.getStreams({ id })).options[0];
    await rejectsCode(plugin.resolveStreamOption({ id, token: option.token }), code);
    const events = lines.filter(line => line.startsWith("KISSKH_DIAG ")).map(line => JSON.parse(line.slice("KISSKH_DIAG ".length)));
    const failed = events.find(row => row.stage === "DETAILS_FAILED");
    assert.ok(failed, `expected DETAILS_FAILED for ${code}`);
    assert.equal(failed.errorCode, code);
    assert.equal(failed.httpStatus, expectedStatus);
  }
  const lines = [], diagnosticConsole = { info: value => lines.push(String(value)), warn() {}, error() {}, log() {} };
  let detailCalls = 0;
  const cancelled = Object.assign(new Error("cancelled"), { name: "AbortError" });
  const plugin = loadPlugin(async url => {
    if (url.includes("/Drama/")) { detailCalls++; if (detailCalls > 1) throw cancelled; return response(ongoingDetailsFixture); }
    return response([]);
  }, async () => JSON.stringify({ streams: [] }), diagnosticConsole);
  const option = (await plugin.getStreams({ id })).options[0];
  await assert.rejects(plugin.resolveStreamOption({ id, token: option.token }), error => error.name === "AbortError");
  const events = lines.filter(line => line.startsWith("KISSKH_DIAG ")).map(line => JSON.parse(line.slice("KISSKH_DIAG ".length)));
  assert.ok(events.some(row => row.stage === "RESOLVE_CANCELLED"));
  assert.ok(events.some(row => row.stage === "DETAILS_FAILED" && row.exceptionType === "AbortError"));
});

test("v25 key vectors match byte-for-byte while current keys preserve episodeId", () => {
  const t = loadPlugin().__test;
  for (const vector of keyFixture) {
    assert.equal(t.generateV25Kkey(vector.episodeId, vector.guid), vector.v25);
    if (vector.current) assert.equal(t.generateKkey(vector.episodeId, vector.guid), vector.current);
  }
  assert.notEqual(t.generateV25Kkey(230429, keyFixture[1].guid), t.generateKkey(230429, keyFixture[1].guid));
});

test("video and subtitle URLs keep separate GUID-derived keys and empty legacy parameters", () => {
  const t = loadPlugin().__test, video = t.generateKkey(230429, keyFixture[1].guid), sub = t.generateKkey(230429, keyFixture[2].guid);
  assert.notEqual(video, sub);
  assert.equal(t.episodeApiPath(230429, video), `/api/DramaList/Episode/230429.png?err=false&ts=&time=&kkey=${video}`);
  assert.equal(t.subtitleApiPath(230429, sub), `/api/Sub/230429?kkey=${sub}`);
});

test("v25 third TXT key decrypts Arabic and preserves cue timing", () => {
  const result = loadPlugin().__test.transformTxtBody(txtFixture.encrypted);
  assert.equal(result.text, txtFixture.plain);
  assert.equal(result.encrypted, true);
  assert.deepEqual(plain(result.keyIndexes), [3, 3]);
});

test("TXT subtitles become inline SRT and never expose the encrypted URL", async () => {
  const encrypted = arabic58CueTxt();
  const rows = ["Arabic", "English", "Indonesia", "Malay", "Khmer"].map((label, index) => ({
    src: `https://subs.example/${index}.txt1`, label
  }));
  const plugin = loadPlugin(async url => response(encrypted, url.includes("/4.txt1") ? 500 : 200, "text/plain"));
  const mapped = await plugin.__test.materializeSubtitles(rows);
  assert.equal(mapped.length, 4);
  const arabic = mapped.find(row => row.language === "ar");
  assert.ok(arabic);
  assert.equal(arabic.format, "srt");
  assert.equal("url" in arabic, false);
  assert.equal((arabic.content.match(/^\d+$/gm) || []).length, 58);
  assert.match(arabic.content, /السطر العربي 58/);
  assert.match(arabic.content, /00:00:57,000 --> 00:00:58,000/);
  const allValid = await loadPlugin(async () => response(encrypted, 200, "text/plain"))
    .__test.materializeSubtitles(rows.concat(rows[0]));
  assert.equal(allValid.length, 5);
});

test("standard TXT subtitles pass through and invalid encrypted TXT fails closed", () => {
  const t = loadPlugin().__test, standard = t.transformTxtBody(txtFixture.plain);
  assert.equal(standard.text, txtFixture.plain);
  assert.equal(standard.encrypted, false);
  assert.throws(() => t.transformTxtBody("1\n00:00:01,000 --> 00:00:02,000\nnot-base64", true), /KISSKH_TXT_DECRYPT_FAILED/);
});

test("countdown placeholders are not treated as video sources", () => {
  const t = loadPlugin().__test;
  assert.deepEqual(plain(t.directSourceRows({ Video: "//www.tickcounter.com/widget/countdown/1", ThirdParty: null })), []);
  assert.equal(t.directSourceRows({ Video: null, ThirdParty: "https://embed.example/watch/1" })[0].sourceId, "third-party");
});

test("unreleased episode returns its original trusted TickCounter URL without extracting it", async () => {
  const calls = [], extractorCalls = [];
  const id = "kisskh:episode:series:14187:230429";
  const countdownUrl = "https://www.tickcounter.com/widget/countdown/5847336?theme=dark#timer";
  const plugin = loadPlugin(async url => {
    calls.push(url);
    if (url.includes("/Drama/")) return response(ongoingDetailsFixture);
    if (url.includes("/Episode/")) return response({ Video: countdownUrl, ThirdParty: "" });
    return response([]);
  }, async raw => { extractorCalls.push(JSON.parse(raw)); return JSON.stringify({ streams: [] }); });
  const option = (await plugin.getStreams({ id })).options[0];
  const result = await plugin.resolveStreamOption({ id, token: option.token });
  assert.deepEqual(plain(result.streams), [{
    pluginId: "kisskh", nativeId: id, url: countdownUrl, type: "kisskh-countdown",
    title: "مؤقت Kisskh", name: "Kisskh countdown", provider: "Kisskh"
  }]);
  assert.equal(extractorCalls.length, 0);
  assert.ok(calls.some(url => url.includes("/Episode/")));
  assert.ok(calls.some(url => url.includes("/api/Sub/")));
});

test("published video wins over a TickCounter alternative and keeps Arabic subtitles", async () => {
  const extractorCalls = [];
  const id = "kisskh:episode:series:14187:230429";
  const countdownUrl = "https://tickcounter.com/widget/countdown/5847336";
  for (const episodeResponse of [
    { Video: "https://video.example/embed/1", ThirdParty: countdownUrl },
    { Video: countdownUrl, ThirdParty: "https://video.example/embed/1" }
  ]) {
    const plugin = loadPlugin(async url => {
      if (url.includes("/Drama/")) return response(ongoingDetailsFixture);
      if (url.includes("/Episode/")) return response(episodeResponse);
      return response([{ src: "https://subs.example/ar.srt", label: "Arabic" }]);
    }, async raw => {
      const request = JSON.parse(raw); extractorCalls.push(request);
      return JSON.stringify({ streams: [{ url: "https://cdn.example/master.m3u8", type: "HLS", headers: {} }] });
    });
    const option = (await plugin.getStreams({ id })).options[0];
    const result = await plugin.resolveStreamOption({ id, token: option.token });
    assert.equal(result.streams.length, 1);
    assert.equal(result.streams[0].type, "hls");
    assert.equal(result.streams[0].url, "https://cdn.example/master.m3u8");
    assert.equal(result.streams[0].subtitles[0].language, "ar");
  }
  assert.equal(extractorCalls.length, 2);
  assert.ok(extractorCalls.every(request => request.url === "https://video.example/embed/1"));
});

test("only HTTPS TickCounter countdown widgets are returned as special streams", async () => {
  const id = "kisskh:episode:series:14187:230429";
  const t = loadPlugin().__test;
  assert.equal(t.tickCounterCountdownUrl("https://www.tickcounter.com/widget/countdown/5847336"), "https://www.tickcounter.com/widget/countdown/5847336");
  for (const url of [
    "http://www.tickcounter.com/widget/countdown/5847336",
    "https://tickcounter.com.evil/widget/countdown/5847336",
    "https://www.tickcounter.com/widget/other/5847336",
    "https://sub.tickcounter.com/widget/countdown/5847336"
  ]) {
    assert.equal(t.tickCounterCountdownUrl(url), "");
  }
  assert.equal(t.isTickCounterUrl("https://tickcounter.com/widget/not-a-countdown"), true);
  assert.equal(t.isTickCounterUrl("https://tickcounter.com.evil/widget/countdown/1"), true);

  for (const invalidUrl of [
    "http://www.tickcounter.com/widget/countdown/5847336",
    "https://tickcounter.com.evil/widget/countdown/5847336",
    "https://www.tickcounter.com/widget/other/5847336"
  ]) {
    let extractorCalls = 0;
    const plugin = loadPlugin(async url => {
      if (url.includes("/Drama/")) return response(ongoingDetailsFixture);
      if (url.includes("/Episode/")) return response({ Video: invalidUrl, ThirdParty: "" });
      return response([]);
    }, async () => { extractorCalls++; return JSON.stringify({ streams: [] }); });
    const option = (await plugin.getStreams({ id })).options[0];
    await rejectsCode(plugin.resolveStreamOption({ id, token: option.token }), "KISSKH_NO_VIDEO_SOURCE");
    assert.equal(extractorCalls, 0, `untrusted countdown reached extractor: ${invalidUrl}`);
  }
});

test("subtitle mapper normalizes Arabic and English", () => {
  const subtitles = loadPlugin().__test.mapSubtitleRows(subtitleFixture);
  assert.equal(subtitles.find(row => row.url.includes("e1-ar.srt")).language, "ar");
  assert.equal(subtitles.find(row => row.url.includes("e1-en.vtt")).language, "en");
  assert.match(subtitles.find(row => row.language === "ar").name, /^العربية/);
});

test("subtitle mapper preserves two distinct files in the same language", () => {
  const subtitles = loadPlugin().__test.mapSubtitleRows(subtitleFixture).filter(row => row.language === "ar");
  assert.equal(subtitles.length, 2);
  assert.notEqual(subtitles[0].url, subtitles[1].url);
});

test("subtitle mapper recognizes SRT, WebVTT, ASS, SSA, TTML, and TXT", () => {
  const t = loadPlugin().__test;
  assert.deepEqual(["a.srt", "a.vtt", "a.ass", "a.ssa", "a.ttml", "a.txt", "a.txt1"].map(name => t.subtitleFormat("https://s.example/" + name)), ["srt", "vtt", "ass", "ssa", "ttml", "txt", "txt"]);
});

test("subtitle mapper preserves independent subtitle headers", () => {
  const row = loadPlugin().__test.mapSubtitleRows(subtitleFixture).find(item => item.url.endsWith("e1-id.txt"));
  assert.deepEqual(plain(row.headers), { Referer: "https://subs.example.invalid/" });
});

test("subtitle mapper rejects unsafe URLs and only removes true duplicates", () => {
  const t = loadPlugin().__test;
  const rows = subtitleFixture.concat([subtitleFixture[0], { src: "http://localhost/private.srt", label: "Arabic" }]);
  const mapped = t.mapSubtitleRows(rows);
  assert.equal(mapped.length, subtitleFixture.length);
  assert.ok(mapped.every(row => row.url.startsWith("https://")));
});

test("video headers never leak into mapped subtitle objects", () => {
  const t = loadPlugin().__test;
  const subtitles = t.mapSubtitleRows([{ src: "https://subs.example/a.srt", label: "Arabic" }]);
  const streams = t.mapExtractedStreams({ streams: [{ url: "https://video.example/master.m3u8", type: "hls", headers: { Authorization: "video-only" } }] }, "kisskh:episode:series:1:2", subtitles);
  assert.equal(streams[0].headers.Authorization, "video-only");
  assert.equal(streams[0].subtitles[0].headers, undefined);
});

test("mapped streams keep subtitles after central-extractor output mapping", () => {
  const t = loadPlugin().__test;
  const subtitles = t.mapSubtitleRows(subtitleFixture);
  const streams = t.mapExtractedStreams({ streams: [{ url: "https://video.example/file.mp4", type: "mp4", quality: "720p" }] }, "kisskh:episode:series:1:2", subtitles);
  assert.equal(streams[0].subtitles.length, subtitleFixture.length);
  assert.equal(streams[0].quality, "720p");
});

test("invalid and unsupported media links are rejected during mapping", () => {
  const rows = { streams: [{ url: "javascript:alert(1)", type: "mp4" }, { url: "https://video.example/file.bin", type: "binary" }] };
  assert.deepEqual(plain(loadPlugin().__test.mapExtractedStreams(rows, "kisskh:episode:series:1:2", [])), []);
});

test("HTTP 403 is distinguished from network and malformed JSON failures", async () => {
  await rejectsCode(loadPlugin(async () => response("forbidden", 403, "text/plain")).getCatalog({ catalogId: "latest-anime", type: "anime", filters: { status: "1" } }), "KISSKH_ACCESS_DENIED");
  await rejectsCode(loadPlugin(async () => { throw new Error("timeout"); }).getCatalog({ catalogId: "latest-anime", type: "anime", filters: { status: "1" } }), "KISSKH_CATALOG_NETWORK_ERROR");
  await rejectsCode(loadPlugin(async () => response("{", 200)).getCatalog({ catalogId: "latest-anime", type: "anime", filters: { status: "1" } }), "KISSKH_INVALID_JSON");
});

test("home tolerates one failed catalog without claiming an empty section", async () => {
  let calls = 0;
  const plugin = loadPlugin(withEmptyUpcoming(async url => { calls++; return calls === 1 ? response("denied", 403, "text/plain") : response(catalogFixture); }));
  const home = await plugin.getHome();
  assert.equal(home.sections.length, 6);
  assert.ok(home.sections.every(section => section.items.length > 0));
});

test("no Node-only APIs are referenced by production plugin", () => {
  assert.doesNotMatch(pluginSource, /\brequire\s*\(|\bBuffer\b|\bfs\.|\bnew URL\s*\(/);
});
