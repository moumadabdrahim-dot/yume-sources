(function (root) {
  "use strict";

  var PLUGIN_ID = "kisskh";
  var BASE = "https://kisskh.is";
  var API = BASE + "/api";
  var USER_AGENT = "YumeTV-Kisskh/0.1.0-rc.12";
  var TIMEOUT_MS = 15000;
  var MAX_BODY = 1000000;
  var MAX_ITEMS = 100;
  var MAX_EPISODES = 5000;
  var MAX_UPCOMING_PAGES = 100;
  var UPCOMING_CACHE_TTL_MS = 60000;
  var UPCOMING_CACHE = Object.create(null);
  var DIAGNOSTIC_ATTEMPT_SEQUENCE = 0;
  var KNOWN_ADULT_WORK_IDS = { "14165": true };
  var VIDEO_GUID = "62f176f3bb1b5b8e70e39932ad34a0c7";
  var SUBTITLE_GUID = "VgV52sWhwvBSf8BsM3BRY9weWiiCbtGp";
  var KKEY_AES_KEY_HEX = "4f6bdaa39e2f8cb07f5e722d9edef314";
  var KKEY_AES_IV_HEX = "01504af356e619cf2e42bba68c3f70f9";
  var CLIENT_VERSION = "2.8.10";
  var PLATFORM_VERSION = "4830201";
  var CLIENT_NAME = "kisskh";
  var TXT_KEYS = [
    { key: "AmSmZVcH93UQUezi", iv: "5265424b5757386371646a50456e4636" },
    { key: "8056483646328763", iv: "36383532363132333730313835323733" },
    { key: "sWODXX04QRTkHdlZ", iv: "3870776861704a65433468725339684f" }
  ];

  var CATALOGS = {
    "latest-arabic-series": { type: "series", sourceType: "1", subtitle: "10", country: "0", status: "0", order: "2", filters: ["country", "status", "order"], title: "أحدث المسلسلات المترجمة بالعربية" },
    "arabic-movies": { type: "movie", sourceType: "2", subtitle: "10", country: "0", status: "0", order: "2", filters: ["country", "status", "order"], title: "الأفلام المترجمة بالعربية" },
    "korean-drama": { type: "series", sourceType: "1", subtitle: "10", country: "2", status: "0", order: "2", filters: ["status", "order"], title: "الدراما الكورية" },
    "chinese-drama": { type: "series", sourceType: "1", subtitle: "10", country: "1", status: "0", order: "2", filters: ["status", "order"], title: "الدراما الصينية" },
    "popular-series": { type: "series", sourceType: "1", subtitle: "10", country: "0", status: "0", order: "1", filters: ["country", "status", "order"], title: "المسلسلات الأكثر شعبية" },
    "ongoing-series": { type: "series", sourceType: "1", subtitle: "10", country: "0", status: "1", order: "2", filters: ["country", "order"], title: "المسلسلات المستمرة" },
    "latest-anime": { type: "anime", sourceType: "3", subtitle: "10", country: "0", status: "0", order: "2", filters: ["country", "status", "order"], title: "أحدث الأنمي" }
  };
  var HOME_IDS = ["latest-arabic-series", "arabic-movies", "korean-drama", "chinese-drama", "popular-series", "ongoing-series", "latest-anime"];
  var SEARCH_GROUPS = { series: { type: "series", sourceType: "1" }, movies: { type: "movie", sourceType: "2" }, anime: { type: "anime", sourceType: "3" } };
  var FILTERS = {
    country: [
      { value: "0", label: "جميع الدول" }, { value: "1", label: "الصين" },
      { value: "2", label: "كوريا الجنوبية" }, { value: "3", label: "اليابان" },
      { value: "4", label: "هونغ كونغ" }, { value: "5", label: "تايلاند" },
      { value: "6", label: "الولايات المتحدة" }, { value: "7", label: "تايوان" },
      { value: "8", label: "الفلبين" }
    ],
    status: [
      { value: "0", label: "جميع الأعمال المتاحة" }, { value: "1", label: "مستمر" },
      { value: "2", label: "مكتمل" }
    ],
    order: [
      { value: "1", label: "الأكثر شعبية" }, { value: "2", label: "آخر تحديث" },
      { value: "3", label: "تاريخ الإصدار" }
    ]
  };
  var LANGUAGE_NAMES = {
    arabic: { code: "ar", name: "العربية" }, english: { code: "en", name: "English" },
    indonesian: { code: "id", name: "Bahasa Indonesia" }, indonesia: { code: "id", name: "Bahasa Indonesia" },
    malay: { code: "ms", name: "Bahasa Melayu" }, thai: { code: "th", name: "ไทย" },
    vietnamese: { code: "vi", name: "Tiếng Việt" }, chinese: { code: "zh", name: "中文" },
    japanese: { code: "ja", name: "日本語" }, myanmar: { code: "my", name: "မြန်မာ" },
    khmer: { code: "km", name: "ខ្មែរ" }
  };

  function fail(code) { throw new Error(code); }
  function diagnosticAttemptId() { DIAGNOSTIC_ATTEMPT_SEQUENCE = (DIAGNOSTIC_ATTEMPT_SEQUENCE + 1) % 1000000; return Date.now().toString(36) + "-" + Math.floor(Math.random() * 0x100000000).toString(36) + "-" + DIAGNOSTIC_ATTEMPT_SEQUENCE.toString(36); }
  function diagnosticErrorCode(error) {
    var value = text(error && error.message);
    return /^[A-Z][A-Z0-9_]{1,71}$/.test(value) ? value : "UNCLASSIFIED_ERROR";
  }
  function diagnosticExceptionType(error) {
    var value = text(error && (error.diagnosticExceptionType || error.name));
    if (/^(?:AbortError|CancellationException|TimeoutCancellationException|TimeoutError|NetworkError|TypeError|SyntaxError|Error)$/.test(value)) return value;
    return "OtherError";
  }
  function logPlaybackDiagnostic(event, context, fields) {
    if (!context || !context.attemptId || !root || !root.console || typeof root.console.info !== "function") return;
    var row = { prefix: "KISSKH_DIAG", attemptId: context && context.attemptId || "", workId: context && context.workId || null, episodeId: context && context.episodeId || null, stage: event };
    Object.keys(fields || {}).forEach(function (key) {
      var value = fields[key];
      if (value == null || typeof value === "boolean" || typeof value === "number") row[key] = value;
      else if (typeof value === "string" && value.length <= 80 && /^[A-Za-z0-9_.:-]+$/.test(value)) row[key] = value;
    });
    try { root.console.info("KISSKH_DIAG " + JSON.stringify(row)); } catch (_) { /* Diagnostics must not affect playback. */ }
  }
  function diagnosticSource(url) {
    var host = hostFromUrl(url), path = text(url).split(/[?#]/)[0].toLowerCase();
    return { host: /^[a-z0-9.-]{1,253}$/.test(host) ? host : "unknown", sourceKind: /\.m3u8$/.test(path) ? "direct_hls_candidate" : /\.(?:mp4|mpd)$/.test(path) ? "direct_media_candidate" : "embed_page" };
  }
  function isCancellationError(error) {
    var name = text(error && error.name), message = text(error && error.message);
    return name === "AbortError" || /CancellationException$/.test(name) || /cancel(?:led|lation)/i.test(message);
  }
  function cryptoApi() { if (!root || !root.CryptoJS) fail("KISSKH_CRYPTO_UNAVAILABLE"); return root.CryptoJS; }
  function text(value) { return value == null ? "" : String(value).replace(/\s+/g, " ").trim(); }
  function bounded(value, max) { var v = text(value); return v && v.length <= max ? v : ""; }
  function positiveInt(value) { var n = Number(value); return isFinite(n) && n > 0 && Math.floor(n) === n ? n : null; }
  function pageNumber(cursor) { if (cursor == null || cursor === "") return 1; if (!/^[1-9][0-9]{0,5}$/.test(String(cursor))) fail("KISSKH_INVALID_CURSOR"); return Number(cursor); }
  function hostFromUrl(value) { var m = /^https:\/\/([^\/?#]+)(?:[\/?#]|$)/i.exec(text(value)); return m ? m[1].replace(/:[0-9]+$/, "").toLowerCase() : ""; }
  function safeHttpsUrl(value) {
    var v = text(value);
    if (/^\/\//.test(v)) v = "https:" + v;
    if (/^http:\/\//i.test(v)) v = "https://" + v.slice(7);
    if (!/^https:\/\/[^\s@]+$/i.test(v)) return "";
    var host = hostFromUrl(v);
    if (!host || host === "localhost" || /\.(?:local|internal|lan|home)$/.test(host)) return "";
    if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(host)) return "";
    return v;
  }
  function isUpcomingStatus(value) {
    var v = text(value).toLowerCase();
    return v === "3" || v === "upcoming" || v === "coming soon" || v === "comingsoon" || v === "to be aired" || v === "not aired" || v === "not released";
  }
  function siteUrl(path) { return BASE + path; }
  function encodePairs(pairs) { return pairs.map(function (p) { return encodeURIComponent(p[0]) + "=" + encodeURIComponent(p[1]); }).join("&"); }
  function yearFrom(value) { var m = /(?:^|[^0-9])((?:19|20)[0-9]{2})(?:[^0-9]|$)/.exec(text(value)); return m ? Number(m[1]) : undefined; }
  function validYear(value) { var year = positiveInt(value); return year && year >= 1900 && year <= 2099 ? year : undefined; }
  function normalizeMediaTitle(value, corroboratingYear) {
    var title = bounded(value, 180); if (!title) return { title: "", year: undefined };
    var explicit = /\s+(?:\(((?:19|20)[0-9]{2})\)|\[((?:19|20)[0-9]{2})\])$/.exec(title);
    if (explicit) {
      var explicitYear = validYear(explicit[1] || explicit[2]), withoutExplicitYear = title.slice(0, explicit.index).trim();
      if (explicitYear && withoutExplicitYear) return { title: withoutExplicitYear, year: explicitYear };
    }
    var separated = /\s+((?:19|20)[0-9]{2})$/.exec(title), trustedYear = validYear(corroboratingYear);
    if (separated && trustedYear === Number(separated[1])) {
      var withoutSeparatedYear = title.slice(0, separated.index).trim();
      if (withoutSeparatedYear) return { title: withoutSeparatedYear, year: trustedYear };
    }
    return { title: title, year: undefined };
  }
  function sourceYear(row) { return validYear(row && (row.releaseYear != null ? row.releaseYear : row.year)); }
  function mappedTitleFields(rawTitle, row) {
    var normalized = normalizeMediaTitle(rawTitle, sourceYear(row));
    var year = normalized.year || sourceYear(row) || yearFrom(row && row.releaseDate);
    return { title: normalized.title, searchTitle: normalized.title !== bounded(rawTitle, 180) ? normalized.title : undefined, year: year };
  }
  function djb2Hash(value) {
    var hash = 0, input = String(value);
    for (var i = 0; i < input.length; i++) hash = (hash << 5) - hash + input.charCodeAt(i);
    return String(hash);
  }
  function kkeyParts(episode, guid) {
    return ["", String(episode), "", "mg3c3b04ba", CLIENT_VERSION, guid, PLATFORM_VERSION,
      CLIENT_NAME, CLIENT_NAME, CLIENT_NAME, CLIENT_NAME, CLIENT_NAME, CLIENT_NAME, "00", ""];
  }
  function encryptKkeyPayload(payload) {
    var c = cryptoApi(), pad = 16 - (payload.length % 16), padded = payload + new Array(pad + 1).join(String.fromCharCode(pad));
    var result = c.AES.encrypt(c.enc.Latin1.parse(padded), c.enc.Hex.parse(KKEY_AES_KEY_HEX), {
      iv: c.enc.Hex.parse(KKEY_AES_IV_HEX), mode: c.mode.CBC, padding: c.pad.NoPadding
    });
    return result.ciphertext.toString(c.enc.Hex).toUpperCase();
  }
  function generateV25Kkey(episode, guid) {
    var parts = kkeyParts(episode, guid);
    parts[1] = djb2Hash(parts.join("|"));
    return encryptKkeyPayload(parts.join("|"));
  }
  function generateKkey(episode, guid) {
    var parts = kkeyParts(episode, guid);
    parts.splice(1, 0, djb2Hash(parts.join("|")));
    return encryptKkeyPayload(parts.join("|"));
  }
  function episodeApiPath(episode, key) {
    return "/api/DramaList/Episode/" + episode + ".png?err=false&ts=&time=&kkey=" + encodeURIComponent(key);
  }
  function subtitleApiPath(episode, key) { return "/api/Sub/" + episode + "?kkey=" + encodeURIComponent(key); }
  async function requestProtectedJson(path, stage, referer, diagnosticContext) {
    var startedAt = Date.now(), response, status = null, context = diagnosticContext || {}, eventStage = stage;
    logPlaybackDiagnostic(eventStage + "_START", context, { elapsedMs: Date.now() - (context.startedAt || startedAt) });
    try {
      try { response = await fetch(siteUrl(path), { timeoutMs: TIMEOUT_MS, headers: { "User-Agent": USER_AGENT, "Accept": "application/json, text/plain, */*", "Referer": referer || BASE + "/" } }); }
      catch (error) {
        if (isCancellationError(error)) throw error;
        var networkError = new Error("KISSKH_" + stage + "_" + (error && error.name === "TimeoutError" ? "TIMEOUT" : "NETWORK_ERROR"));
        networkError.diagnosticExceptionType = diagnosticExceptionType(error);
        throw networkError;
      }
      status = Number(response.status || 0);
      var body = await response.text();
      if (!response.ok) {
        if (status === 403) fail("KISSKH_" + stage + "_ACCESS_DENIED");
        if (status === 404) fail("KISSKH_" + stage + "_NOT_FOUND");
        if (status === 429) fail("KISSKH_" + stage + "_RATE_LIMITED");
        fail("KISSKH_" + stage + "_HTTP_" + status);
      }
      if (!body || body.length > MAX_BODY) fail(body ? "KISSKH_RESPONSE_TOO_LARGE" : "KISSKH_EMPTY_RESPONSE");
      var value; try { value = JSON.parse(body); } catch (_) { fail("KISSKH_" + stage + "_INVALID_JSON"); }
      logPlaybackDiagnostic(eventStage + "_OK", context, { elapsedMs: Date.now() - (context.startedAt || startedAt), requestDurationMs: Date.now() - startedAt, httpStatus: status, rowCount: Array.isArray(value) ? value.length : 1 });
      return value;
    } catch (error) {
      logPlaybackDiagnostic(eventStage + "_FAILED", context, { elapsedMs: Date.now() - (context.startedAt || startedAt), requestDurationMs: Date.now() - startedAt, httpStatus: status, exceptionType: diagnosticExceptionType(error), errorCode: diagnosticErrorCode(error) });
      if (isCancellationError(error)) logPlaybackDiagnostic("RESOLVE_CANCELLED", context, { elapsedMs: Date.now() - (context.startedAt || startedAt), phase: eventStage, exceptionType: diagnosticExceptionType(error) });
      throw error;
    }
  }
  function sourceTypeFromPayload(value) {
    var v = text(value).toLowerCase();
    if (v === "movie") return "movie";
    if (v === "anime") return "anime";
    if (v === "tvseries") return "series";
    return null;
  }
  function sourceTypeToPlugin(value, fallback) {
    return sourceTypeFromPayload(value) || fallback || "series";
  }
  function adultRatingValue(value) {
    var v = text(value).toLowerCase().replace(/[‐‑‒–—]/g, "-").replace(/\s+/g, " ").trim();
    return /^(?:18\+?|18\s*plus|18\s*and\s*over|18\s*years?\s*(?:old|and\s*over)?|r18\+?|nc-?17|21\+|21\s*plus|adult|adults?\s*only|mature\s*18\+?)$/.test(v);
  }
  function explicitAdultTag(value) {
    var v = text(value).toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
    return /^(?:adult|adults only|mature|18\+|18 plus|nc 17|r18|erotic|pornographic|porn|uncensored)$/.test(v);
  }
  function tagRows(value) {
    if (Array.isArray(value)) return value.map(function (entry) { return entry && typeof entry === "object" ? (entry.name || entry.label || entry.value) : entry; });
    return typeof value === "string" ? value.split(/[,;|]/) : [];
  }
  function classifyAdultContent(row) {
    row = row && typeof row === "object" ? row : {};
    var id = positiveInt(row.id);
    if (id && KNOWN_ADULT_WORK_IDS[String(id)]) return { blocked: true, reason: "verified_adult_work_id" };
    if ([row.isAdult, row.adult, row.mature].some(function (value) { return value === true || typeof value === "string" && /^(?:true|yes)$/i.test(text(value)); })) {
      return { blocked: true, reason: "explicit_adult_flag" };
    }
    var ratingFields = [row.ageRating, row.age_rating, row.contentRating, row.content_rating, row.certification, row.rating];
    if (ratingFields.some(adultRatingValue)) return { blocked: true, reason: "explicit_18_plus_rating" };
    if ([].concat(tagRows(row.genres), tagRows(row.tags), tagRows(row.warnings)).some(explicitAdultTag)) {
      return { blocked: true, reason: "explicit_adult_tag" };
    }
    // Kisskh's Search API returns the exact "Uncensored" label; the word "Uncut" is not equivalent.
    if (/^uncensored$/i.test(text(row.label))) return { blocked: true, reason: "uncensored_label" };
    return { blocked: false, reason: "no_trusted_adult_signal" };
  }
  function assertNotAdultContent(row) {
    var decision = classifyAdultContent(row);
    if (decision.blocked) fail("KISSKH_ADULT_CONTENT_BLOCKED");
    return decision;
  }
  function kindFor(type) { return type === "movie" ? "movie" : (type === "anime" ? "anime" : "series"); }
  function workId(type, id) { var n = positiveInt(id); if (!n) fail("KISSKH_INVALID_WORK_ID"); return "kisskh:" + kindFor(type) + ":" + n; }
  function parseWorkId(value) { var m = /^kisskh:(movie|series|anime):([1-9][0-9]{0,11})$/.exec(text(value)); if (!m) fail("KISSKH_INVALID_WORK_ID"); return { type: m[1], id: Number(m[2]) }; }
  function episodeId(parentType, work, episode) { return "kisskh:episode:" + kindFor(parentType) + ":" + work + ":" + episode; }
  function parseEpisodeId(value) { var m = /^kisskh:episode:(movie|series|anime):([1-9][0-9]{0,11}):([1-9][0-9]{0,11})$/.exec(text(value)); if (!m) fail("KISSKH_EPISODE_ID_REQUIRED"); return { parentType: m[1], workId: Number(m[2]), episodeId: Number(m[3]) }; }

  async function requestJson(path, stage, diagnosticContext) {
    var startedAt = Date.now(), response, status = null, context = diagnosticContext || {};
    logPlaybackDiagnostic(stage + "_START", context, { elapsedMs: Date.now() - (context.startedAt || startedAt) });
    try {
      try { response = await fetch(siteUrl(path), { timeoutMs: TIMEOUT_MS, headers: { "User-Agent": USER_AGENT, "Accept": "application/json", "Referer": BASE + "/" } }); }
      catch (error) {
        if (isCancellationError(error)) throw error;
        var networkError = new Error("KISSKH_" + stage + "_" + (error && error.name === "TimeoutError" ? "TIMEOUT" : "NETWORK_ERROR"));
        networkError.diagnosticExceptionType = diagnosticExceptionType(error);
        throw networkError;
      }
      status = Number(response.status || 0);
      var body = await response.text();
      if (!response.ok) {
        if (status === 403) fail("KISSKH_ACCESS_DENIED");
        if (status === 404) fail("KISSKH_NOT_FOUND");
        fail("KISSKH_HTTP_" + status);
      }
      if (!body || body.length > MAX_BODY) fail(body ? "KISSKH_RESPONSE_TOO_LARGE" : "KISSKH_EMPTY_RESPONSE");
      var contentType = response.headers && typeof response.headers.get === "function" ? text(response.headers.get("content-type")).toLowerCase() : "";
      if (contentType && contentType.indexOf("json") < 0) fail("KISSKH_EXPECTED_JSON");
      var value; try { value = JSON.parse(body); } catch (_) { fail("KISSKH_INVALID_JSON"); }
      logPlaybackDiagnostic(stage + "_OK", context, { elapsedMs: Date.now() - (context.startedAt || startedAt), requestDurationMs: Date.now() - startedAt, httpStatus: status, rowCount: Array.isArray(value) ? value.length : 1 });
      return value;
    } catch (error) {
      logPlaybackDiagnostic(stage + "_FAILED", context, { elapsedMs: Date.now() - (context.startedAt || startedAt), requestDurationMs: Date.now() - startedAt, httpStatus: status, exceptionType: diagnosticExceptionType(error), errorCode: diagnosticErrorCode(error) });
      if (isCancellationError(error)) logPlaybackDiagnostic("RESOLVE_CANCELLED", context, { elapsedMs: Date.now() - (context.startedAt || startedAt), phase: stage, exceptionType: diagnosticExceptionType(error) });
      throw error;
    }
  }

  function mapCard(row, forcedType, excludedIds) {
    if (!row || typeof row !== "object") return null;
    if (classifyAdultContent(row).blocked) return null;
    var id = positiveInt(row.id), titles = mappedTitleFields(row.title, row), title = titles.title;
    if (!id || !title || isUpcomingStatus(row.status) || excludedIds && excludedIds[id]) return null;
    var sourceType = sourceTypeFromPayload(row.type);
    if (forcedType && sourceType && sourceType !== forcedType) return null;
    var type = forcedType || sourceType || "series";
    var item = { pluginId: PLUGIN_ID, nativeId: workId(type, id), type: type, title: title };
    if (titles.searchTitle) item.searchTitle = titles.searchTitle;
    var poster = safeHttpsUrl(row.thumbnail); if (poster) item.poster = poster;
    if (titles.year) item.year = titles.year;
    var count = positiveInt(row.episodesCount); if (count) item.badges = [{ text: String(count), kind: "episode" }];
    return item;
  }
  function mapListPayload(payload, forcedType, excludedIds, previouslySeen) {
    if (!payload || typeof payload !== "object" || !Array.isArray(payload.data)) fail("KISSKH_INVALID_LIST_RESPONSE");
    var seen = Object.create(null), items = [];
    payload.data.slice(0, MAX_ITEMS).forEach(function (row) {
      var id = row && positiveInt(row.id);
      if (id && previouslySeen && previouslySeen[id]) return;
      var item = mapCard(row, forcedType, excludedIds);
      if (item && !seen[item.nativeId]) { seen[item.nativeId] = true; items.push(item); }
    });
    var page = positiveInt(payload.page) || 1, pageSize = positiveInt(payload.pageSize) || items.length, total = Number(payload.totalCount);
    if (!isFinite(total) || total < 0) fail("KISSKH_INVALID_LIST_TOTAL");
    var hasMore = page * pageSize < total;
    return { items: items, page: { nextCursor: hasMore ? String(page + 1) : null, hasMore: hasMore, total: total } };
  }
  function normalizedFilterValue(key, value) { var v = text(value); return key === "status" && v === "3" ? "0" : v; }
  function optionAllowed(key, value) { return FILTERS[key] && FILTERS[key].some(function (option) { return option.value === normalizedFilterValue(key, value); }); }
  function catalogQuery(config, cursor, filters) {
    filters = filters && typeof filters === "object" && !Array.isArray(filters) ? filters : {};
    var selected = { subtitle: "10", country: config.country, status: config.status, order: config.order };
    Object.keys(filters).forEach(function (key) {
      if (key === "subtitle") return;
      if (FILTERS[key] && config.filters.indexOf(key) < 0) return;
      if (!Object.prototype.hasOwnProperty.call(selected, key) || !optionAllowed(key, filters[key])) fail("KISSKH_INVALID_FILTER");
      selected[key] = normalizedFilterValue(key, filters[key]);
    });
    return "/api/DramaList/List?" + encodePairs([["page", String(pageNumber(cursor))], ["type", config.sourceType], ["sub", selected.subtitle], ["country", selected.country], ["status", selected.status], ["order", selected.order]]);
  }
  function selectedStatus(config, filters) {
    filters = filters && typeof filters === "object" && !Array.isArray(filters) ? filters : {};
    return normalizedFilterValue("status", Object.prototype.hasOwnProperty.call(filters, "status") ? filters.status : config.status);
  }
  function validateListPage(payload, expectedPage) {
    if (!payload || typeof payload !== "object" || !Array.isArray(payload.data)) fail("KISSKH_INVALID_LIST_RESPONSE");
    var page = positiveInt(payload.page), pageSize = positiveInt(payload.pageSize), total = Number(payload.totalCount);
    if (page !== expectedPage || !pageSize || !isFinite(total) || total < 0) fail("KISSKH_INVALID_LIST_TOTAL");
    return { page: page, pageSize: pageSize, total: total, hasMore: page * pageSize < total };
  }
  function upcomingListQuery(sourceType, page) {
    return "/api/DramaList/List?" + encodePairs([["page", String(page)], ["type", sourceType], ["sub", "0"], ["country", "0"], ["status", "3"], ["order", "2"]]);
  }
  async function loadUpcomingIndex(sourceType) {
    var first = await requestJson(upcomingListQuery(sourceType, 1), "UPCOMING"), firstMeta = validateListPage(first, 1);
    var pageCount = Math.ceil(firstMeta.total / firstMeta.pageSize);
    if (pageCount > MAX_UPCOMING_PAGES) fail("KISSKH_UPCOMING_INDEX_TOO_LARGE");
    var pages = [first];
    if (pageCount > 1) {
      for (var start = 2; start <= pageCount; start += 4) {
        var requests = [];
        for (var page = start; page <= Math.min(pageCount, start + 3); page++) requests.push(requestJson(upcomingListQuery(sourceType, page), "UPCOMING"));
        pages = pages.concat(await Promise.all(requests));
      }
    }
    var ids = Object.create(null), rowCount = 0, uniqueCount = 0, invalidId = false;
    pages.forEach(function (payload, index) {
      var meta = validateListPage(payload, index + 1);
      if (meta.total !== firstMeta.total || meta.pageSize !== firstMeta.pageSize) fail("KISSKH_UPCOMING_INDEX_CHANGED");
      var expectedCount = Math.min(meta.pageSize, Math.max(0, meta.total - (index * meta.pageSize)));
      if (payload.data.length !== expectedCount) fail("KISSKH_UPCOMING_INDEX_INCOMPLETE");
      rowCount += payload.data.length;
      payload.data.forEach(function (row) {
        var id = row && positiveInt(row.id);
        if (!id) invalidId = true;
        else if (!ids[id]) { ids[id] = true; uniqueCount++; }
      });
    });
    if (rowCount !== firstMeta.total || uniqueCount !== firstMeta.total || invalidId) fail("KISSKH_UPCOMING_INDEX_INCOMPLETE");
    return ids;
  }
  async function upcomingIndex(sourceType) {
    var key = String(sourceType), now = Date.now(), cached = UPCOMING_CACHE[key];
    if (cached && cached.expiresAt > now) return cached.promise;
    var entry = { expiresAt: now + UPCOMING_CACHE_TTL_MS };
    entry.promise = loadUpcomingIndex(key).catch(function (error) { if (UPCOMING_CACHE[key] === entry) delete UPCOMING_CACHE[key]; throw error; });
    UPCOMING_CACHE[key] = entry;
    return entry.promise;
  }
  function parseCatalogCursor(cursor) {
    if (cursor == null || cursor === "") return { page: 1, seen: Object.create(null), seenIds: [] };
    var value = text(cursor);
    if (/^[1-9][0-9]{0,5}$/.test(value)) return { page: Number(value), seen: Object.create(null), seenIds: [] };
    if (value.length > 200000 || value.slice(0, 3) !== "k4:") fail("KISSKH_INVALID_CURSOR");
    var state; try { state = JSON.parse(decodeURIComponent(value.slice(3))); } catch (_) { fail("KISSKH_INVALID_CURSOR"); }
    if (!state || state.v !== 1 || !positiveInt(state.page) || !Array.isArray(state.seen) || state.seen.length > 100000) fail("KISSKH_INVALID_CURSOR");
    var seen = Object.create(null), seenIds = [];
    state.seen.forEach(function (value) { var id = positiveInt(value); if (!id) fail("KISSKH_INVALID_CURSOR"); if (!seen[id]) { seen[id] = true; seenIds.push(id); } });
    return { page: state.page, seen: seen, seenIds: seenIds };
  }
  function makeCatalogCursor(page, seenIds) { return "k4:" + encodeURIComponent(JSON.stringify({ v: 1, page: page, seen: seenIds })); }
  function addPageIds(payload, state) {
    payload.data.forEach(function (row) { var id = row && positiveInt(row.id); if (id && !state.seen[id]) { state.seen[id] = true; state.seenIds.push(id); } });
  }
  async function getCatalog(args) {
    args = args || {}; var id = text(args.catalogId), config = CATALOGS[id]; if (!config) fail("KISSKH_UNKNOWN_CATALOG");
    if (text(args.type) !== config.type) fail("KISSKH_CATALOG_TYPE_MISMATCH");
    var status = selectedStatus(config, args.filters), state = parseCatalogCursor(args.cursor), excluded = status === "0" ? await upcomingIndex(config.sourceType) : null;
    var payload, meta, items = [], scanned = 0;
    do {
      payload = await requestJson(catalogQuery(config, String(state.page), args.filters), "CATALOG");
      meta = validateListPage(payload, state.page);
      var mapped = mapListPayload(payload, config.type, excluded, state.seen);
      items = mapped.items;
      addPageIds(payload, state);
      state.page++;
      scanned++;
      if (items.length || !meta.hasMore) break;
    } while (scanned < MAX_UPCOMING_PAGES);
    if (!payload) fail("KISSKH_INVALID_LIST_RESPONSE");
    var nextCursor = meta.hasMore ? makeCatalogCursor(state.page, state.seenIds) : null;
    var pageResult = { nextCursor: nextCursor, hasMore: meta.hasMore };
    if (status !== "0") pageResult.total = meta.total;
    return { catalogId: id, items: items, page: pageResult };
  }
  async function getHome() {
    var sections = [];
    for (var i = 0; i < HOME_IDS.length; i++) {
      var id = HOME_IDS[i], config = CATALOGS[id];
      try {
        var result = await getCatalog({ catalogId: id, type: config.type });
        if (result.items.length) sections.push({ id: id, title: config.title, items: result.items, hasMore: result.page.hasMore, nextPage: result.page.nextCursor });
      } catch (_) { /* One failed catalog must not erase the other home sections. */ }
    }
    if (!sections.length) fail("KISSKH_HOME_UNAVAILABLE");
    return { sections: sections };
  }
  function filterDefinition(key, discoverBaseCatalog) {
    var labels = { country: "الدولة", status: "حالة العرض", order: "الترتيب" };
    var priority = { country: 20, status: 30, order: 40 };
    var options = FILTERS[key].slice();
    if (discoverBaseCatalog && (key === "country" || key === "status")) options = options.filter(function (option) { return option.value !== "0"; });
    if (discoverBaseCatalog && key === "order") options.sort(function (a, b) { return Number(a.value === "2" ? 0 : a.value === "1" ? 1 : 2) - Number(b.value === "2" ? 0 : b.value === "1" ? 1 : 2); });
    return { key: key, kind: "select", label: labels[key], required: discoverBaseCatalog && key === "order", dynamic: false, dependsOn: [], options: options, discoverPresentation: { priority: priority[key] } };
  }
  async function getCatalogFilters(args) {
    args = args || {}; var id = text(args.catalogId), config = CATALOGS[id]; if (!config) fail("KISSKH_UNKNOWN_CATALOG");
    var keys = config.filters;
    var selected = args.selectedFilters && typeof args.selectedFilters === "object" ? args.selectedFilters : {};
    Object.keys(selected).forEach(function (key) {
      if (key === "subtitle") return;
      if (keys.indexOf(key) < 0) { if (FILTERS[key]) return; fail("KISSKH_INVALID_FILTER"); }
      if (!optionAllowed(key, selected[key])) fail("KISSKH_INVALID_FILTER");
    });
    var discoverBaseCatalog = id === "latest-arabic-series" || id === "arabic-movies";
    return { catalogId: id, filters: keys.map(function (key) { return filterDefinition(key, discoverBaseCatalog); }) };
  }
  function mapSearchPayload(payload, type, excludedIds) {
    if (!Array.isArray(payload)) fail("KISSKH_INVALID_SEARCH_RESPONSE");
    var seen = Object.create(null), items = [];
    payload.slice(0, MAX_ITEMS).forEach(function (row) { var item = mapCard(row, type, excludedIds); if (item && !seen[item.nativeId]) { seen[item.nativeId] = true; items.push(item); } });
    return items;
  }
  async function search(args) {
    args = args || {}; var query = bounded(args.query, 200); if (!query) fail("KISSKH_SEARCH_QUERY_REQUIRED");
    if (args.cursor != null && text(args.cursor)) fail("KISSKH_SEARCH_PAGINATION_UNSUPPORTED");
    var groupId = text(args.groupId), group = SEARCH_GROUPS[groupId]; if (!group) fail("KISSKH_UNKNOWN_SEARCH_GROUP");
    var results = await Promise.all([
      requestJson("/api/DramaList/Search?" + encodePairs([["q", query], ["type", group.sourceType]]), "SEARCH"),
      upcomingIndex(group.sourceType)
    ]);
    var payload = results[0], excluded = results[1];
    var items = mapSearchPayload(payload, group.type, excluded);
    return { groupId: groupId, items: items, page: { nextCursor: null, hasMore: false, total: items.length } };
  }

  function mapEpisodes(rows, parentType, work) {
    if (!Array.isArray(rows)) return [];
    var seen = Object.create(null), episodes = [];
    rows.forEach(function (row) {
      if (!row || typeof row !== "object" || episodes.length >= MAX_EPISODES) return;
      var id = positiveInt(row.id), number = Number(row.number); if (!id || !isFinite(number) || number < 0 || seen[id]) return;
      seen[id] = true;
      var display = Math.floor(number) === number ? String(number) : String(number);
      episodes.push({ pluginId: PLUGIN_ID, nativeId: episodeId(parentType, work, id), episode: Math.floor(number) === number && number > 0 ? number : undefined, title: number > 0 ? "الحلقة " + display : "حلقة خاصة" });
    });
    episodes.sort(function (a, b) { return (a.episode == null ? 1000000 : a.episode) - (b.episode == null ? 1000000 : b.episode) || a.nativeId.localeCompare(b.nativeId); });
    return episodes;
  }
  function moviePlaybackRecords(rows) {
    if (!Array.isArray(rows)) return [];
    var seen = Object.create(null), records = [];
    rows.forEach(function (row) {
      if (!row || typeof row !== "object" || records.length >= MAX_EPISODES) return;
      var id = positiveInt(row.id); if (!id || seen[id]) return;
      seen[id] = true;
      records.push({ videoId: id, number: Number(row.number) });
    });
    return records;
  }
  function validateWorkDetails(payload, requested) {
    if (!payload || typeof payload !== "object" || positiveInt(payload.id) !== requested.id) fail("KISSKH_DETAILS_ID_MISMATCH");
    assertNotAdultContent(payload);
    if (sourceTypeToPlugin(payload.type, requested.type) !== requested.type) fail("KISSKH_DETAILS_TYPE_MISMATCH");
    if (isUpcomingStatus(payload.status)) fail("KISSKH_UPCOMING_NOT_PLAYABLE");
    return payload;
  }
  function mapDetailsPayload(payload, requested) {
    if (!payload || typeof payload !== "object") fail("KISSKH_INVALID_DETAILS_RESPONSE");
    var id = positiveInt(payload.id); if (!id || id !== requested.id) fail("KISSKH_DETAILS_ID_MISMATCH");
    assertNotAdultContent(payload);
    var actualType = sourceTypeToPlugin(payload.type, requested.type);
    if (actualType !== requested.type) fail("KISSKH_DETAILS_TYPE_MISMATCH");
    var titles = mappedTitleFields(payload.title, payload), title = titles.title; if (!title) fail("KISSKH_DETAILS_TITLE_MISSING");
    var upcoming = isUpcomingStatus(payload.status);
    var movieRecords = requested.type === "movie" && !upcoming ? moviePlaybackRecords(payload.episodes) : [];
    var item = { pluginId: PLUGIN_ID, nativeId: workId(requested.type, id), type: requested.type, title: title, hasParentStreams: requested.type === "movie" && movieRecords.length > 0 };
    if (titles.searchTitle) item.searchTitle = titles.searchTitle;
    var poster = safeHttpsUrl(payload.thumbnail); if (poster) item.poster = poster;
    var description = bounded(payload.description, 12000); if (description) item.description = description;
    if (titles.year) item.year = titles.year;
    var genres = [bounded(payload.country, 80), bounded(payload.status, 80), bounded(payload.type, 80)].filter(function (v) { return !!v; }); if (genres.length) item.genres = genres;
    return { item: item, episodes: requested.type === "movie" || upcoming ? [] : mapEpisodes(payload.episodes, requested.type, id) };
  }
  async function getDetails(args) {
    var requested = parseWorkId(args && args.id);
    return mapDetailsPayload(await requestJson("/api/DramaList/Drama/" + requested.id + "?isq=false", "DETAILS"), requested);
  }

  function streamToken(id, videoId) {
    if (/^kisskh:movie:/.test(id)) {
      var movie = parseWorkId(id), internalId = positiveInt(videoId);
      if (movie.type !== "movie" || !internalId) fail("KISSKH_INVALID_MOVIE_VIDEO_ID");
      return JSON.stringify({ v: 2, kind: "movie", id: id, workId: movie.id, videoId: internalId });
    }
    var episode = parseEpisodeId(id); return JSON.stringify({ v: 1, id: id, episodeId: episode.episodeId, workId: episode.workId, parentType: episode.parentType });
  }
  function parseStreamToken(value, id) {
    var token; try { token = JSON.parse(text(value)); } catch (_) { fail("KISSKH_INVALID_STREAM_TOKEN"); }
    if (/^kisskh:movie:/.test(id)) {
      var movie = parseWorkId(id);
      if (!token || token.v !== 2 || token.kind !== "movie" || token.id !== id || token.workId !== movie.id || !positiveInt(token.videoId)) fail("KISSKH_INVALID_STREAM_TOKEN");
      return token;
    }
    var episode = parseEpisodeId(id);
    if (!token || token.v !== 1 || token.id !== id || token.episodeId !== episode.episodeId || token.workId !== episode.workId || token.parentType !== episode.parentType) fail("KISSKH_INVALID_STREAM_TOKEN");
    return token;
  }
  async function getStreams(args) {
    var id = text(args && args.id), records;
    if (/^kisskh:movie:/.test(id)) {
      var movie = parseWorkId(id);
      if (movie.type !== "movie") fail("KISSKH_INVALID_WORK_ID");
      var details = validateWorkDetails(await requestJson("/api/DramaList/Drama/" + movie.id + "?isq=false", "DETAILS"), movie);
      records = moviePlaybackRecords(details.episodes);
      if (!records.length) fail("KISSKH_MOVIE_VIDEO_NOT_FOUND");
      return { streams: [], options: records.map(function (record, index) {
        return { pluginId: PLUGIN_ID, nativeId: id, token: streamToken(id, record.videoId), title: records.length > 1 ? "الفيلم - النسخة " + (index + 1) : "الفيلم", name: "سيرفر Kisskh", provider: "Kisskh" };
      }) };
    }
    var episode = parseEpisodeId(id), parent = { type: episode.parentType, id: episode.workId };
    validateWorkDetails(await requestJson("/api/DramaList/Drama/" + parent.id + "?isq=false", "DETAILS"), parent);
    return { streams: [], options: [{ pluginId: PLUGIN_ID, nativeId: id, token: streamToken(id), title: "سيرفر Kisskh", name: "السيرفر الرئيسي", provider: "Kisskh" }] };
  }
  function normalizeLanguage(label) {
    var raw = bounded(label, 100) || "Unknown", key = raw.toLowerCase().replace(/[^a-z]+/g, " ").trim().split(" ")[0];
    var known = LANGUAGE_NAMES[key]; return known || { code: "und", name: raw };
  }
  function subtitleFormat(url) { var clean = text(url).split(/[?#]/)[0].toLowerCase(); if (/\.srt$/.test(clean)) return "srt"; if (/\.vtt$/.test(clean)) return "vtt"; if (/\.ass$/.test(clean)) return "ass"; if (/\.ssa$/.test(clean)) return "ssa"; if (/\.(?:ttml|xml)$/.test(clean)) return "ttml"; if (/\.txt\d*$/.test(clean)) return "txt"; return "unknown"; }
  function mapSubtitleRows(rows) {
    if (!Array.isArray(rows)) return [];
    var seen = Object.create(null), out = [];
    rows.forEach(function (row) {
      if (!row || typeof row !== "object") return;
      var url = safeHttpsUrl(row.src || row.url), label = bounded(row.label || row.name, 100); if (!url || !label) return;
      var lang = normalizeLanguage(label), format = subtitleFormat(url), key = url + "\n" + lang.code + "\n" + label; if (seen[key]) return;
      seen[key] = true;
      var name = lang.name; if (format !== "unknown") name += " (" + format.toUpperCase() + ")";
      var subtitle = { url: url, language: lang.code, name: name };
      if (row.headers && typeof row.headers === "object" && !Array.isArray(row.headers)) subtitle.headers = row.headers;
      out.push(subtitle);
    });
    return out;
  }
  function mapExtractedStreams(payload, nativeId, subtitles) {
    var rows = payload && Array.isArray(payload.streams) ? payload.streams : [];
    return rows.map(function (row, index) {
      if (!row || typeof row !== "object") return null;
      var url = safeHttpsUrl(row.url), type = text(row.type).toLowerCase(); if (!url || ["hls", "mp4", "dash"].indexOf(type) < 0) return null;
      return { pluginId: PLUGIN_ID, nativeId: nativeId, url: url, type: type, title: "سيرفر Kisskh " + (index + 1), name: "سيرفر " + (index + 1), provider: "Kisskh", quality: bounded(row.quality, 80) || undefined, headers: row.headers && typeof row.headers === "object" && !Array.isArray(row.headers) ? row.headers : {}, subtitles: subtitles || [] };
    }).filter(Boolean);
  }
  function tickCounterCountdownUrl(value) {
    var original = text(value);
    if (!/^https:\/\//i.test(original)) return "";
    var url = safeHttpsUrl(original);
    return url && /^https:\/\/(?:www\.)?tickcounter\.com\/widget\/countdown\/[1-9][0-9]{0,11}\/?(?:\?[^\s#]*)?(?:#[^\s]*)?$/i.test(url) ? url : "";
  }
  function isTickCounterUrl(value) {
    var url = safeHttpsUrl(value);
    return !!url && /(?:^|\.)tickcounter\.com(?:\.|$)/i.test(hostFromUrl(url));
  }
  function directSourceRows(payload) {
    if (!payload || typeof payload !== "object") fail("KISSKH_INVALID_EPISODE_RESPONSE");
    var rows = [], direct = safeHttpsUrl(payload.Video || payload.video), third = safeHttpsUrl(payload.ThirdParty || payload.thirdParty);
    if (direct && !isTickCounterUrl(direct)) rows.push({ url: direct, sourceId: "video", sourceName: "Kisskh video" });
    if (third && third !== direct && !isTickCounterUrl(third)) rows.push({ url: third, sourceId: "third-party", sourceName: "Kisskh third party" });
    return rows;
  }
  function decryptSubtitleLine(value) {
    var c = cryptoApi(), encrypted;
    try { encrypted = c.enc.Base64.parse(String(value).trim()); } catch (_) { return null; }
    for (var i = 0; i < TXT_KEYS.length; i++) {
      try {
        var decoded = c.AES.decrypt({ ciphertext: encrypted }, c.enc.Utf8.parse(TXT_KEYS[i].key), {
          iv: c.enc.Hex.parse(TXT_KEYS[i].iv), mode: c.mode.CBC, padding: c.pad.Pkcs7
        });
        var output = c.enc.Utf8.stringify(decoded);
        if (output && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(output)) return { text: output, keyIndex: i + 1 };
      } catch (_) { /* Try the next v25 key/IV pair. */ }
    }
    return null;
  }
  function transformTxtBody(body, forceEncrypted) {
    var raw = String(body == null ? "" : body).replace(/\r\n?/g, "\n");
    var chunks = raw.split(/^\d+\s*$/m).map(function (part) { return part.trim(); }).filter(Boolean), cues = [], keys = [];
    for (var i = 0; i < chunks.length; i++) {
      var lines = chunks[i].split("\n"), timing = lines.shift();
      if (!/^\d{1,2}:\d{2}:\d{2}[,.]\d{3}\s+-->\s+\d{1,2}:\d{2}:\d{2}[,.]\d{3}/.test(timing || "")) fail("KISSKH_TXT_INVALID_TIMING");
      var decoded = [];
      for (var j = 0; j < lines.length; j++) {
        if (!lines[j].trim()) continue;
        var result = decryptSubtitleLine(lines[j]);
        if (!result) {
          if (forceEncrypted || keys.length || decoded.length) fail("KISSKH_TXT_DECRYPT_FAILED");
          return { text: raw.replace(/\n$/, ""), encrypted: false, keyIndexes: [] };
        }
        decoded.push(result.text); keys.push(result.keyIndex);
      }
      if (!decoded.length) fail("KISSKH_TXT_DECRYPT_FAILED");
      cues.push([String(i + 1), timing].concat(decoded).join("\n"));
    }
    if (!cues.length) fail("KISSKH_TXT_DECRYPT_FAILED");
    return { text: cues.join("\n\n"), encrypted: true, keyIndexes: keys };
  }
  async function materializeSubtitles(rows) {
    var mapped = mapSubtitleRows(rows).slice(0, 16), out = [], totalBytes = 0;
    var converted = await Promise.all(mapped.map(async function (subtitle) {
      if (subtitleFormat(subtitle.url) !== "txt") return { subtitle: subtitle, bytes: 0 };
      try {
        var response = await fetch(subtitle.url, {
          timeoutMs: 3000, maxResponseBytes: 512 * 1024,
          headers: { "User-Agent": USER_AGENT, "Accept": "text/plain, */*", "Referer": BASE + "/" }
        });
        if (!response.ok) return null;
        var body = await response.text();
        if (!body || body.length > 512000) return null;
        var transformed = transformTxtBody(body, false);
        if (!transformed.text || transformed.text.length > 512000) return null;
        var bytes = encodeURIComponent(transformed.text).replace(/%[A-F\d]{2}|./g, "x").length;
        if (bytes > 512 * 1024) return null;
        return { subtitle: { language: subtitle.language, name: subtitle.name, content: transformed.text, format: "srt" }, bytes: bytes };
      } catch (error) {
        if (isCancellationError(error)) throw error;
        return null;
      }
    }));
    converted.forEach(function (row) {
      if (!row || totalBytes + row.bytes > 2 * 1024 * 1024) return;
      totalBytes += row.bytes;
      out.push(row.subtitle);
    });
    return out;
  }
  async function resolveStreamOption(args) {
    var id = text(args && args.id), token = parseStreamToken(args && args.token, id), episode = token.v === 2 ? token.videoId : token.episodeId;
    var requested = token.v === 2 ? parseWorkId(id) : (function () { var parsed = parseEpisodeId(id); return { type: parsed.parentType, id: parsed.workId }; })();
    var attemptStartedAt = Date.now(), context = { attemptId: diagnosticAttemptId(), workId: requested.id, episodeId: episode, startedAt: attemptStartedAt };
    logPlaybackDiagnostic("RESOLVE_START", context, { elapsedMs: 0 });
    try {
      var details = validateWorkDetails(await requestJson("/api/DramaList/Drama/" + requested.id + "?isq=false", "DETAILS", context), requested);
      if (token.v === 2 && !moviePlaybackRecords(details.episodes).some(function (record) { return record.videoId === token.videoId; })) fail("KISSKH_INVALID_STREAM_TOKEN");
      var referer = BASE + "/", videoKey = generateKkey(episode, VIDEO_GUID), subtitleKey = generateKkey(episode, SUBTITLE_GUID);
      // These independent endpoints run concurrently. Diagnostics are observational only;
      // they do not serialize these requests or change their timeout budgets.
      if (typeof root.__yume_extract_v1 !== "function") fail("KISSKH_EXTRACTOR_UNAVAILABLE");
      var subtitleTask = requestProtectedJson(subtitleApiPath(episode, subtitleKey), "SUBTITLE", referer, context)
        .catch(function (error) {
          if (isCancellationError(error)) throw error;
          if (root.console && typeof root.console.warn === "function") {
            root.console.warn("KISSKH playback subtitle API unavailable episodeId=" + episode + " reason=" + diagnosticErrorCode(error));
          }
          return [];
        });
      var videoTask = requestProtectedJson(episodeApiPath(episode, videoKey), "VIDEO", referer, context)
        .then(function (value) { return { ok: true, value: value }; }, function (error) { return { ok: false, error: error }; });
      var videoOutcome = await videoTask;
      if (!videoOutcome.ok) {
        await subtitleTask;
        throw videoOutcome.error;
      }
      var episodePayload = videoOutcome.value;
      var sources = directSourceRows(episodePayload);
      logPlaybackDiagnostic("VIDEO_SOURCES", context, { elapsedMs: Date.now() - attemptStartedAt, sourceCount: sources.length });
      if (!sources.length) {
        var countdownUrl = tickCounterCountdownUrl(episodePayload.Video || episodePayload.video) ||
          tickCounterCountdownUrl(episodePayload.ThirdParty || episodePayload.thirdParty);
        if (countdownUrl) {
          logPlaybackDiagnostic("COUNTDOWN_READY", context, { elapsedMs: Date.now() - attemptStartedAt, sourceHost: "tickcounter.com" });
          return { streams: [{ pluginId: PLUGIN_ID, nativeId: id, url: countdownUrl, type: "kisskh-countdown", title: "مؤقت Kisskh", name: "Kisskh countdown", provider: "Kisskh" }] };
        }
        await subtitleTask;
        fail("KISSKH_NO_VIDEO_SOURCE");
      }
      var extractedRows = [], extractionAttempts = [];
      for (var i = 0; i < sources.length; i++) {
        var sourceInfo = diagnosticSource(sources[i].url), extractStartedAt = Date.now();
        logPlaybackDiagnostic("EXTRACT_START", context, { elapsedMs: extractStartedAt - attemptStartedAt, sourceIndex: i + 1, sourceKind: sourceInfo.sourceKind, sourceHost: sourceInfo.host, extractorCalled: true });
        var raw;
        try { raw = await root.__yume_extract_v1(JSON.stringify({ scopeId: PLUGIN_ID, url: sources[i].url, referrer: referer, headers: { "User-Agent": USER_AGENT, "Referer": referer }, sourceId: sources[i].sourceId, sourceName: sources[i].sourceName, timeoutMs: 20000, perAttemptTimeoutMs: 7000 })); }
        catch (error) {
          if (isCancellationError(error)) {
            logPlaybackDiagnostic("EXTRACT_FAILED", context, { elapsedMs: Date.now() - attemptStartedAt, requestDurationMs: Date.now() - extractStartedAt, sourceIndex: i + 1, sourceKind: sourceInfo.sourceKind, sourceHost: sourceInfo.host, extractorCalled: true, exceptionType: diagnosticExceptionType(error), errorCode: "CANCELLED" });
            throw error;
          }
          var thrownCode = diagnosticErrorCode(error);
          extractionAttempts.push(thrownCode);
          logPlaybackDiagnostic("EXTRACT_FAILED", context, { elapsedMs: Date.now() - attemptStartedAt, requestDurationMs: Date.now() - extractStartedAt, sourceIndex: i + 1, sourceKind: sourceInfo.sourceKind, sourceHost: sourceInfo.host, extractorCalled: true, exceptionType: diagnosticExceptionType(error), errorCode: thrownCode });
          continue;
        }
        var extracted;
        try { extracted = typeof raw === "string" ? JSON.parse(raw) : raw; }
        catch (error) {
          extractionAttempts.push("INVALID_EXTRACTOR_JSON");
          logPlaybackDiagnostic("EXTRACT_FAILED", context, { elapsedMs: Date.now() - attemptStartedAt, requestDurationMs: Date.now() - extractStartedAt, sourceIndex: i + 1, sourceKind: sourceInfo.sourceKind, sourceHost: sourceInfo.host, extractorCalled: true, exceptionType: diagnosticExceptionType(error), errorCode: "INVALID_EXTRACTOR_JSON" });
          continue;
        }
        var extractedStreams = mapExtractedStreams(extracted, id, []), extractorCode = diagnosticErrorCode({ message: extracted && extracted.errorCode });
        if (!extractedStreams.length) extractionAttempts.push(extractorCode === "UNCLASSIFIED_ERROR" ? "ZERO_STREAMS" : extractorCode);
        logPlaybackDiagnostic("EXTRACT_OK", context, { elapsedMs: Date.now() - attemptStartedAt, requestDurationMs: Date.now() - extractStartedAt, sourceIndex: i + 1, sourceKind: sourceInfo.sourceKind, sourceHost: sourceInfo.host, extractorCalled: true, streamCount: extractedStreams.length, errorCode: extractedStreams.length ? null : (extractorCode === "UNCLASSIFIED_ERROR" ? "ZERO_STREAMS" : extractorCode) });
        extractedRows = extractedRows.concat(extractedStreams);
        if (extractedRows.length) break;
      }
      // Extraction can run while the independent subtitle API is still pending. The API v2
      // response is atomic, so wait for subtitles before returning, but don't make them gate
      // the source-verification budget or discard verified video for a subtitle-only failure.
      var subtitlePayload = await subtitleTask;
      var subtitles = await materializeSubtitles(subtitlePayload);
      var streams = extractedRows.map(function (row) { row.subtitles = subtitles; return row; });
      if (!streams.length) fail("KISSKH_NO_PLAYABLE_STREAM");
      logPlaybackDiagnostic("STREAMS_READY", context, { elapsedMs: Date.now() - attemptStartedAt, streamCount: streams.length, subtitleCount: subtitles.length });
      return { streams: streams };
    } catch (error) {
      if (isCancellationError(error)) logPlaybackDiagnostic("RESOLVE_CANCELLED", context, { elapsedMs: Date.now() - attemptStartedAt, exceptionType: diagnosticExceptionType(error) });
      else logPlaybackDiagnostic("RESOLVE_FAILED", context, { elapsedMs: Date.now() - attemptStartedAt, exceptionType: diagnosticExceptionType(error), errorCode: diagnosticErrorCode(error), extractionAttemptCount: extractionAttempts ? extractionAttempts.length : 0 });
      throw error;
    }
  }

  var plugin = { getHome: getHome, getCatalog: getCatalog, getCatalogFilters: getCatalogFilters, search: search, getDetails: getDetails, getStreams: getStreams, resolveStreamOption: resolveStreamOption };
  if (root && root.module) root.module.exports = plugin;
  if (root && root.__YUME_KISSKH_TESTING__ && root.module) root.module.exports.__test = {
    mapCard: mapCard, mapListPayload: mapListPayload, mapSearchPayload: mapSearchPayload,
    classifyAdultContent: classifyAdultContent,
    mapDetailsPayload: mapDetailsPayload, mapEpisodes: mapEpisodes, moviePlaybackRecords: moviePlaybackRecords, isUpcomingStatus: isUpcomingStatus, upcomingIndex: upcomingIndex, mapSubtitleRows: mapSubtitleRows, normalizeMediaTitle: normalizeMediaTitle,
    mapExtractedStreams: mapExtractedStreams, normalizeLanguage: normalizeLanguage,
    subtitleFormat: subtitleFormat, workId: workId, parseWorkId: parseWorkId,
    episodeId: episodeId, parseEpisodeId: parseEpisodeId, catalogQuery: catalogQuery, parseCatalogCursor: parseCatalogCursor, makeCatalogCursor: makeCatalogCursor,
    parseStreamToken: parseStreamToken, catalogs: CATALOGS, homeIds: HOME_IDS.slice(), filters: FILTERS,
    djb2Hash: djb2Hash, generateV25Kkey: generateV25Kkey, generateKkey: generateKkey,
    episodeApiPath: episodeApiPath, subtitleApiPath: subtitleApiPath, directSourceRows: directSourceRows,
    tickCounterCountdownUrl: tickCounterCountdownUrl, isTickCounterUrl: isTickCounterUrl,
    decryptSubtitleLine: decryptSubtitleLine, transformTxtBody: transformTxtBody,
    materializeSubtitles: materializeSubtitles
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
