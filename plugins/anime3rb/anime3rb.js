(function (root) {
  "use strict";

  var PLUGIN_ID = "anime3rb";
  var PLUGIN_VERSION = "0.1.0-rc.1";
  var BASE = "https://anime3rb.com";
  var PLAYER_HOST = "video.vid3rb.com";
  var USER_AGENT = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/124.0 Mobile Safari/537.36";
  var MAX_BODY = 4000000;
  var MAX_ITEMS = 60;
  var MAX_EPISODES = 3000;
  var CATALOGS = {
    pinned: { path: "/", title: "الأنميات المثبتة", homeSlice: "pinned" },
    "latest-episodes": { path: "/", title: "أحدث الحلقات", homeSlice: "latest" },
    "latest-added": { path: "/titles/list", title: "آخر الأنميات المضافة" },
    tv: { path: "/titles/list/tv", title: "مسلسلات الأنمي" },
    movie: { path: "/titles/list/movie", title: "أفلام الأنمي" },
    ova: { path: "/titles/list/ova", title: "قائمة الأوفا" },
    ona: { path: "/titles/list/ona", title: "قائمة الأونا" },
    special: { path: "/titles/list/special", title: "حلقات الأنمي الخاصة" },
    "tv-special": { path: "/titles/list/tv-special", title: "حلقات خاصة تلفزيونية" }
  };
  var HOME_IDS = ["pinned", "latest-episodes", "latest-added", "tv", "movie", "ova", "ona"];

  function fail(code) { throw new Error(code); }
  function text(value) { return value == null ? "" : String(value).replace(/\s+/g, " ").trim(); }
  function bounded(value, max) { var out = text(value); return out && out.length <= max ? out : ""; }
  function decodeEntities(value) {
    var named = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " " };
    return String(value || "").replace(/&#(x?[0-9a-f]+);|&([a-z]+);/gi, function (raw, number, name) {
      if (number) {
        var code = number.charAt(0).toLowerCase() === "x" ? parseInt(number.slice(1), 16) : parseInt(number, 10);
        return isFinite(code) && code >= 0 && code <= 65535 ? String.fromCharCode(code) : raw;
      }
      return named[String(name).toLowerCase()] || raw;
    });
  }
  function cleanHtml(value) { return text(decodeEntities(String(value || "").replace(/<[^>]*>/g, " "))); }
  function attr(tag, name) {
    var match = new RegExp("\\b" + name + "\\s*=\\s*([\\\"'])([\\s\\S]*?)\\1", "i").exec(tag || "");
    return match ? decodeEntities(match[2]) : "";
  }
  function first(html, pattern) { var match = pattern.exec(html || ""); return match ? cleanHtml(match[1]) : ""; }
  function firstRaw(html, pattern) { var match = pattern.exec(html || ""); return match ? match[1] : ""; }
  function dedupe(values, keyOf) {
    var seen = Object.create(null), out = [];
    values.forEach(function (value) { var key = value && keyOf(value); if (key && !seen[key]) { seen[key] = true; out.push(value); } });
    return out;
  }
  function safeUrl(value) {
    var url = decodeEntities(value).replace(/\\\//g, "/").trim();
    if (/^\/\//.test(url)) url = "https:" + url;
    if (/^\//.test(url)) url = BASE + url;
    return /^https:\/\/[^\s@]+$/i.test(url) ? url : "";
  }
  function hostOf(value) { var match = /^https:\/\/([^\/?#]+)/i.exec(value || ""); return match ? match[1].replace(/:\d+$/, "").toLowerCase() : ""; }
  function siteUrl(value) { var url = safeUrl(value); return hostOf(url) === "anime3rb.com" ? url : ""; }
  function imageUrl(value) { var url = safeUrl(value); return hostOf(url) === "images.anime3rb.com" ? url : undefined; }
  function slugFromUrl(value, kind) {
    var url = siteUrl(value), match = new RegExp("^https://anime3rb\\.com/" + kind + "/([a-z0-9][a-z0-9-]{0,199})(?:[/?#]|$)", "i").exec(url);
    return match ? match[1].toLowerCase() : "";
  }
  function titleId(slug) { if (!/^[a-z0-9][a-z0-9-]{0,199}$/.test(slug || "")) fail("ANIME3RB_INVALID_TITLE_ID"); return "title:" + slug; }
  function episodeId(slug, number) {
    if (!/^[a-z0-9][a-z0-9-]{0,199}$/.test(slug || "") || !/^[^:\s]{1,32}$/.test(String(number || ""))) fail("ANIME3RB_INVALID_EPISODE_ID");
    return "episode:" + slug + ":" + encodeURIComponent(String(number));
  }
  function parseId(value) {
    var source = text(value), title = /^title:([a-z0-9][a-z0-9-]{0,199})$/.exec(source);
    if (title) return { kind: "title", slug: title[1] };
    var episode = /^episode:([a-z0-9][a-z0-9-]{0,199}):([^:\s]{1,96})$/.exec(source);
    if (episode) {
      var number; try { number = decodeURIComponent(episode[2]); } catch (_) { fail("ANIME3RB_INVALID_EPISODE_ID"); }
      if (!/^[^\s/:?#]{1,32}$/.test(number)) fail("ANIME3RB_INVALID_EPISODE_ID");
      return { kind: "episode", slug: episode[1], number: number };
    }
    fail("ANIME3RB_INVALID_ID");
  }
  function urlFor(parsed) { return parsed.kind === "title" ? BASE + "/titles/" + parsed.slug : BASE + "/episode/" + parsed.slug + "/" + encodeURIComponent(parsed.number); }
  function isChallenge(html) {
    var value = html || "";
    var challengeMarker = /(?:cf-chl-|challenge-platform|Just a moment|Enable JavaScript and cookies)/i.test(value);
    var contentMarker = /(?:\bwire:snapshot\s*=|\bclass\s*=\s*["'][^"']*\b(?:title-card|video-card|video-list)\b)/i.test(value);
    return challengeMarker && !contentMarker;
  }
  async function requestHtml(url, stage) {
    var response;
    try { response = await fetch(url, { timeoutMs: 15000, headers: { "User-Agent": USER_AGENT, "Accept": "text/html,application/xhtml+xml", "Referer": BASE + "/" } }); }
    catch (_) { fail("ANIME3RB_" + stage.toUpperCase() + "_NETWORK_ERROR"); }
    if (!response || !response.ok) fail("ANIME3RB_" + stage.toUpperCase() + "_HTTP_" + Number(response && response.status || 0));
    var html = await response.text();
    if (!html || html.length > MAX_BODY) fail("ANIME3RB_" + stage.toUpperCase() + "_INVALID_BODY");
    if (isChallenge(html)) fail("ANIME3RB_CLOUDFLARE_CHALLENGE");
    return html;
  }
  function cardAnchors(html) {
    var re = /<a\b[^>]*href\s*=\s*(["'])(https:\/\/anime3rb\.com\/titles\/[a-z0-9-]+)\1[^>]*class\s*=\s*(["'])[^"']*\bw-full\b[^"']*\3[^>]*>[\s\S]*?<\/a>/gi;
    var rows = [], match;
    while ((match = re.exec(html || "")) && rows.length < MAX_ITEMS * 3) rows.push(match);
    return rows;
  }
  function mapTitleCards(html) {
    return dedupe(cardAnchors(html).map(function (match) {
      var block = match[0], slug = slugFromUrl(match[2], "titles");
      var title = first(block, /<h[23]\b[^>]*class=["'][^"']*\btitle-name\b[^"']*["'][^>]*>([\s\S]*?)<\/h[23]>/i);
      var img = /<img\b[^>]*>/i.exec(block);
      if (!slug || !title || !img) return null;
      return { pluginId: PLUGIN_ID, nativeId: titleId(slug), type: "anime", title: bounded(title, 300), poster: imageUrl(attr(img[0], "src")) };
    }).filter(function (item) { return item && item.poster; }), function (item) { return item.nativeId; }).slice(0, MAX_ITEMS);
  }
  function mapVideoCards(html) {
    var re = /<a\b[^>]*href\s*=\s*(["'])(https:\/\/anime3rb\.com\/episode\/([a-z0-9-]+)\/[^"']+)\1[^>]*class\s*=\s*(["'])[^"']*\bvideo-card\b[^"']*\4[^>]*>[\s\S]*?<\/a>/gi;
    var items = [], match;
    while ((match = re.exec(html || "")) && items.length < MAX_ITEMS) {
      var block = match[0], title = first(block, /<h3\b[^>]*class=["'][^"']*\btitle-name\b[^"']*["'][^>]*>([\s\S]*?)<\/h3>/i);
      var img = /<img\b[^>]*>/i.exec(block);
      if (title && img) items.push({ pluginId: PLUGIN_ID, nativeId: titleId(match[3].toLowerCase()), type: "anime", title: bounded(title, 300), poster: imageUrl(attr(img[0], "src")) });
    }
    return dedupe(items.filter(function (item) { return item.poster; }), function (item) { return item.nativeId; });
  }
  function homeSlices(html) {
    var pinnedAt = (html || "").indexOf("الأنميات المثبتة");
    var latestAt = (html || "").indexOf("أحدث الحلقات", Math.max(0, pinnedAt));
    var addedAt = (html || "").indexOf("آخر الأنميات المضافة", Math.max(0, latestAt));
    return {
      pinned: pinnedAt >= 0 ? (html || "").slice(pinnedAt, latestAt > pinnedAt ? latestAt : undefined) : "",
      latest: latestAt >= 0 ? (html || "").slice(latestAt, addedAt > latestAt ? addedAt : undefined) : "",
      added: addedAt >= 0 ? (html || "").slice(addedAt) : ""
    };
  }
  function pageNumber(cursor) { if (cursor == null || cursor === "") return 1; if (!/^[1-9][0-9]{0,3}$/.test(String(cursor))) fail("ANIME3RB_INVALID_CURSOR"); return Number(cursor); }
  function queryUrl(path, page, filters, query) {
    var params = [];
    if (page > 1) params.push("page=" + page);
    filters = filters && typeof filters === "object" && !Array.isArray(filters) ? filters : {};
    Object.keys(filters).forEach(function (key) {
      if (["sort_by", "sort_dir"].indexOf(key) < 0) fail("ANIME3RB_INVALID_FILTER");
      var value = text(filters[key]);
      if (key === "sort_by" && ["addition_date", "name", "release_date", "rate"].indexOf(value) < 0) fail("ANIME3RB_INVALID_FILTER");
      if (key === "sort_dir" && ["asc", "desc"].indexOf(value) < 0) fail("ANIME3RB_INVALID_FILTER");
      params.push(encodeURIComponent(key) + "=" + encodeURIComponent(value));
    });
    if (query) params.push("q=" + encodeURIComponent(query));
    return BASE + path + (params.length ? "?" + params.join("&") : "");
  }
  function hasNext(html) { return /\brel\s*=\s*(["'])next\1/i.test(html || "") || /wire:click\s*=\s*(["'])nextPage\([^"']*\)\1/i.test(html || ""); }
  async function getCatalog(args) {
    args = args || {}; var id = text(args.catalogId), config = CATALOGS[id]; if (!config) fail("ANIME3RB_UNKNOWN_CATALOG");
    if (text(args.type) !== "anime") fail("ANIME3RB_CATALOG_TYPE_MISMATCH");
    var page = pageNumber(args.cursor);
    if (config.homeSlice && page !== 1) fail("ANIME3RB_CATALOG_NOT_PAGINATED");
    var html = await requestHtml(queryUrl(config.path, page, args.filters), "catalog"), items;
    if (config.homeSlice) {
      var slices = homeSlices(html);
      items = mapVideoCards(slices[config.homeSlice]);
      return { catalogId: id, items: items, page: { nextCursor: null, hasMore: false } };
    }
    items = mapTitleCards(html);
    return { catalogId: id, items: items, page: { nextCursor: hasNext(html) ? String(page + 1) : null, hasMore: hasNext(html) } };
  }
  async function getHome() {
    var homeHtml = await requestHtml(BASE + "/", "home").catch(function () { return ""; }), slices = homeSlices(homeHtml);
    var immediate = { pinned: mapVideoCards(slices.pinned), "latest-episodes": mapVideoCards(slices.latest), "latest-added": mapTitleCards(slices.added) };
    var rows = await Promise.all(HOME_IDS.map(async function (id) {
      try {
        var items, more = false;
        if (Object.prototype.hasOwnProperty.call(immediate, id)) items = immediate[id];
        else { var result = await getCatalog({ catalogId: id, type: "anime", filters: {} }); items = result.items; more = result.page.hasMore; }
        return items.length ? { id: id, title: CATALOGS[id].title, items: items, hasMore: more } : null;
      } catch (_) { return null; }
    }));
    return { sections: rows.filter(Boolean) };
  }
  async function getCatalogFilters(args) {
    var id = text(args && args.catalogId); if (!CATALOGS[id]) fail("ANIME3RB_UNKNOWN_CATALOG");
    return { catalogId: id, filters: [
      { key: "sort_by", kind: "select", label: "الترتيب", required: false, options: [{ value: "addition_date", label: "تاريخ الإضافة" }, { value: "name", label: "الاسم" }, { value: "release_date", label: "تاريخ الإصدار" }, { value: "rate", label: "التقييم" }] },
      { key: "sort_dir", kind: "select", label: "الاتجاه", required: false, options: [{ value: "desc", label: "تنازلي" }, { value: "asc", label: "تصاعدي" }] }
    ] };
  }
  async function search(args) {
    args = args || {}; var query = bounded(args.query, 200); if (!query) fail("ANIME3RB_SEARCH_QUERY_REQUIRED");
    var group = text(args.groupId), path = group === "movies" ? "/titles/list/movie" : (group === "series" ? "/titles/list/tv" : "");
    if (!path) fail("ANIME3RB_UNKNOWN_SEARCH_GROUP");
    var page = pageNumber(args.cursor), html = await requestHtml(queryUrl(path, page, {}, query), "search"), items = mapTitleCards(html);
    return { groupId: group, items: items, page: { nextCursor: hasNext(html) ? String(page + 1) : null, hasMore: hasNext(html) } };
  }
  function episodeRows(html) {
    var re = /<a\b[^>]*href\s*=\s*(["'])(https:\/\/anime3rb\.com\/episode\/([a-z0-9-]+)\/([^"'/?#]+))\1[^>]*>[\s\S]*?<\/a>/gi;
    var out = [], match;
    while ((match = re.exec(html || "")) && out.length < MAX_EPISODES) {
      var block = match[0], number = decodeEntities(match[4]), label = first(block, /<span\b[^>]*>([\s\S]*?)<\/span>/i) || ("الحلقة " + number);
      var numeric = /^[0-9]+(?:\.[0-9]+)?$/.test(number) ? Number(number) : undefined;
      out.push({ pluginId: PLUGIN_ID, nativeId: episodeId(match[3].toLowerCase(), number), season: 1, episode: numeric, title: bounded(label, 300) });
    }
    out = dedupe(out, function (row) { return row.nativeId; });
    out.sort(function (a, b) { return (a.episode == null ? 999999 : a.episode) - (b.episode == null ? 999999 : b.episode); });
    return out;
  }
  function parseDetails(html, id) {
    var parsed = parseId(id), title = first(html, /<h1\b[^>]*>[\s\S]*?<span\b[^>]*>([\s\S]*?)<\/span>/i);
    if (!title) fail("ANIME3RB_DETAILS_TITLE_MISSING");
    var posterTag = /<img\b[^>]*alt\s*=\s*(["'])بوستر[\s\S]{0,500}?\1[^>]*>/i.exec(html);
    var background = firstRaw(html, /<section\b[^>]*style\s*=\s*(["'])[^"']*background\s*:\s*url\(\s*['"]?([^)'"]+)/i);
    if (background && /^['"]$/.test(background)) background = "";
    var backdropMatch = /<section\b[^>]*style\s*=\s*["'][^"']*background\s*:\s*url\(\s*['"]?([^)'"]+)/i.exec(html || "");
    var genres = [], genreRe = /<a\b[^>]*href\s*=\s*(["'])https:\/\/anime3rb\.com\/genre\/[^"']+\1[^>]*>([\s\S]*?)<\/a>/gi, gm;
    while ((gm = genreRe.exec(html || "")) && genres.length < 30) genres.push(cleanHtml(gm[2]));
    var rating = Number(first(html, /<span\b[^>]*class=["']sr-only["'][^>]*>التقييم<\/span>\s*([0-9.]+)/i));
    var yearMatch = /title\s*=\s*(["'])((?:19|20)\d{2})-[^"']*\1/i.exec(html || "");
    return {
      pluginId: PLUGIN_ID, nativeId: titleId(parsed.slug), type: "anime", title: bounded(title, 300),
      poster: posterTag ? imageUrl(attr(posterTag[0], "src")) : undefined,
      backdrop: backdropMatch ? imageUrl(backdropMatch[1]) : undefined,
      description: bounded(first(html, /<p\b[^>]*class=["']synopsis["'][^>]*>([\s\S]*?)<\/p>/i), 10000) || undefined,
      year: yearMatch ? Number(yearMatch[2]) : undefined,
      rating: isFinite(rating) && rating > 0 ? rating : undefined,
      genres: dedupe(genres.filter(Boolean), function (value) { return value; }), hasParentStreams: false
    };
  }
  async function getDetails(args) {
    var parsed = parseId(args && args.id); if (parsed.kind === "episode") parsed = { kind: "title", slug: parsed.slug };
    var id = titleId(parsed.slug), html = await requestHtml(urlFor(parsed), "details"), episodes = episodeRows(html);
    return { item: parseDetails(html, id), episodes: episodes };
  }
  function playerUrl(html) {
    var raw = firstRaw(html, /&quot;video_url&quot;:&quot;([\s\S]{1,12000}?)&quot;/i) || firstRaw(html, /"video_url"\s*:\s*"([^"]{1,12000})"/i);
    var url = safeUrl(raw);
    if (!url || hostOf(url) !== PLAYER_HOST || !/^https:\/\/video\.vid3rb\.com\/player\/[a-z0-9-]+\?(?=[^#]*\btoken=)(?=[^#]*\bexpires=)/i.test(url)) return "";
    return url;
  }
  async function getStreams(args) {
    var id = text(args && args.id), parsed = parseId(id); if (parsed.kind !== "episode") fail("ANIME3RB_EPISODE_STREAM_REQUIRED");
    var page = urlFor(parsed), html = await requestHtml(page, "streams"), player = playerUrl(html);
    if (!player) fail("ANIME3RB_PLAYER_URL_MISSING");
    return { options: [{ pluginId: PLUGIN_ID, nativeId: id, token: JSON.stringify({ v: 1, id: id, page: page, player: player }), title: "سيرفر 1", name: "Vid3rb", provider: "Anime3rb" }] };
  }
  function streamToken(value, id) {
    var token; try { token = JSON.parse(text(value)); } catch (_) { fail("ANIME3RB_INVALID_STREAM_TOKEN"); }
    if (!token || token.v !== 1 || token.id !== id || siteUrl(token.page) !== token.page || hostOf(token.player) !== PLAYER_HOST || !/^https:\/\/video\.vid3rb\.com\/player\//i.test(token.player)) fail("ANIME3RB_INVALID_STREAM_TOKEN");
    return token;
  }
  function mapStreams(payload) {
    var rows = payload && Array.isArray(payload.streams) ? payload.streams : [];
    return rows.map(function (row) {
      if (!row || typeof row !== "object" || ["mp4", "hls", "dash"].indexOf(text(row.type).toLowerCase()) < 0 || !safeUrl(row.url)) return null;
      return { pluginId: PLUGIN_ID, url: row.url, type: text(row.type).toLowerCase(), title: "Anime3rb " + (bounded(row.quality, 40) || ""), name: "Vid3rb", provider: "Anime3rb", quality: bounded(row.quality, 40) || undefined, headers: row.headers && typeof row.headers === "object" ? row.headers : {}, subtitles: Array.isArray(row.subtitles) ? row.subtitles : [] };
    }).filter(Boolean);
  }
  async function resolveStreamOption(args) {
    var id = text(args && args.id), parsed = parseId(id); if (parsed.kind !== "episode") fail("ANIME3RB_EPISODE_STREAM_REQUIRED");
    var token = streamToken(args && args.token, id); if (typeof root.__yume_extract_v1 !== "function") fail("ANIME3RB_EXTRACTOR_UNAVAILABLE");
    var raw;
    try { raw = await root.__yume_extract_v1(JSON.stringify({ scopeId: PLUGIN_ID, url: token.player, referrer: token.page, headers: { "User-Agent": USER_AGENT, "Referer": BASE + "/" }, timeoutMs: 20000, perAttemptTimeoutMs: 7000 })); }
    catch (_) { fail("ANIME3RB_EXTRACTION_FAILED"); }
    var payload; try { payload = typeof raw === "string" ? JSON.parse(raw) : raw; } catch (_) { fail("ANIME3RB_INVALID_EXTRACTOR_RESPONSE"); }
    var streams = mapStreams(payload); if (!streams.length) fail("ANIME3RB_NO_PLAYABLE_STREAM");
    return { streams: streams };
  }

  var plugin = { getHome: getHome, getCatalog: getCatalog, getCatalogFilters: getCatalogFilters, search: search, getDetails: getDetails, getStreams: getStreams, resolveStreamOption: resolveStreamOption };
  if (root && root.module) root.module.exports = plugin;
  if (root && root.__YUME_ANIME3RB_TESTING__ && root.module) root.module.exports.__test = { decodeEntities: decodeEntities, mapTitleCards: mapTitleCards, mapVideoCards: mapVideoCards, homeSlices: homeSlices, parseId: parseId, titleId: titleId, episodeId: episodeId, episodeRows: episodeRows, parseDetails: parseDetails, playerUrl: playerUrl, mapStreams: mapStreams, hasNext: hasNext, catalogIds: HOME_IDS.slice() };
})(typeof globalThis !== "undefined" ? globalThis : this);
