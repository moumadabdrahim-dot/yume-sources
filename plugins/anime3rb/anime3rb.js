(function (root) {
  "use strict";

  var PLUGIN_ID = "anime3rb";
  var PLUGIN_VERSION = "0.1.0-rc.9";
  var BASE = "https://anime3rb.com";
  var PLAYER_HOST = "video.vid3rb.com";
  var USER_AGENT = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/124.0 Mobile Safari/537.36";
  var MAX_BODY = 4000000;
  var MAX_ITEMS = 60;
  var MAX_EPISODES = 3000;
  var MAX_ALTERNATE_TITLES = 16;
  var MAX_ALTERNATE_TITLE_LENGTH = 180;
  var CATALOGS = {
    pinned: { path: "/", title: "الأنميات المثبتة", type: "series", homeSlice: "pinned" },
    "latest-episodes": { path: "/", title: "أحدث الحلقات", type: "series", homeSlice: "latest" },
    "latest-added": { path: "/titles/list/tv", title: "آخر المسلسلات المضافة", type: "series", filters: "sort" },
    "latest-movies": { path: "/titles/list/movie", title: "آخر الأفلام المضافة", type: "movie", filters: "sort" },
    tv: { path: "/titles/list/tv", title: "مسلسلات الأنمي", type: "series", filters: "browse" },
    movie: { path: "/titles/list/movie", title: "أفلام الأنمي", type: "movie", filters: "browse" },
    ova: { path: "/titles/list/ova", title: "أنميات OVA", type: "series", filters: "browse" },
    ona: { path: "/titles/list/ona", title: "أنميات ONA", type: "series", filters: "browse" },
    special: { path: "/titles/list/special", title: "حلقات الأنمي الخاصة", type: "series", filters: "browse" },
    "tv-special": { path: "/titles/list/tv-special", title: "حلقات خاصة تلفزيونية", type: "series", filters: "browse" },
    "discover-movies": { path: "/titles/list/movie", title: "استكشاف أفلام الأنمي", type: "movie", filters: "discover" },
    "discover-series": { path: "/titles/list/tv", title: "استكشاف مسلسلات الأنمي", type: "series", filters: "discover" }
  };
  var HOME_IDS = ["pinned", "latest-episodes", "latest-added", "latest-movies", "tv", "movie", "ova", "ona"];
  var GENRES = [
    ["action", "أكشن"], ["comedy", "كوميدي"], ["fantasy", "خيال"], ["adventure", "مغامرة"], ["drama", "دراما"],
    ["shounen", "شونين"], ["romance", "رومانسي"], ["school", "مدرسي"], ["sci-fi", "خيال علمي"], ["supernatural", "خارق للطبيعة"],
    ["seinen", "سينين"], ["mystery", "غموض"], ["adult-cast", "بطولة راشدين"], ["ecchi", "إيتشي"], ["historical", "تاريخي"],
    ["slice-of-life", "الحياة اليومية"], ["super-power", "قوى خارقة"], ["mecha", "ميكا"], ["harem", "حريم"], ["military", "عسكري"],
    ["sports", "رياضي"], ["isekai", "إيسيكاي"], ["suspense", "تشويق"], ["shoujo", "شوچو"], ["mythology", "أساطير"],
    ["psychological", "نفسي"], ["horror", "رعب"], ["music", "موسيقى"], ["gore", "دموي"], ["parody", "ساخر"],
    ["martial-arts", "قتالي"], ["detective", "بوليسي"], ["space", "فضاء"], ["cgdct", "كيوت"], ["award-winning", "حائز على جوائز"],
    ["team-sports", "رياضات جماعية"], ["gag-humor", "كوميديا حركية"], ["kids", "للأطفال"], ["urban-fantasy", "خيال حضري"],
    ["iyashikei", "إياشيكي"], ["reincarnation", "تناسخ وإعادة إحياء"], ["mahou-shoujo", "فتاة ساحرة"], ["workplace", "عمل"],
    ["anthropomorphic", "أنثروبولوجي"], ["vampire", "مصاصو دماء"], ["samurai", "ساموراي"], ["time-travel", "سفر عبر الزمن"],
    ["josei", "چوسي"], ["strategy-game", "استراتيجي"], ["love-polygon", "حب متعدد الأطراف"], ["otaku-culture", "ثقافة الأوتاكو"],
    ["idols-female", "أيدول إناث"], ["organized-crime", "جريمة منظمة"], ["video-game", "ألعاب فيديو"], ["gourmet", "طعام"],
    ["survival", "نجاة"], ["performing-arts", "فنون استعراضية"], ["racing", "سباق"], ["girls-love", "حب فتيات"],
    ["avant-garde", "ابتكاري"], ["reverse-harem", "عكس حريم"], ["combat-sports", "رياضات قتالية"], ["childcare", "رعاية أطفال"],
    ["visual-arts", "فنون بصرية"], ["high-stakes-game", "ألعاب عالية المخاطر"], ["love-status-quo", "حالة حب"], ["delinquents", "جانحون"],
    ["idols-male", "أيدول ذكور"], ["pets", "حيوانات أليفة"], ["crossdressing", "تنكر في ملابس الجنس الآخر"], ["medical", "طبي"],
    ["boys-love", "حب فتيان"], ["magical-sex-shift", "تبديل جنسي سحري"], ["showbiz", "صناعة الترفيه"], ["erotica", "ايروتيكا"],
    ["villainess", "شريرة"], ["educational", "تعليمية"]
  ];
  var SORT_BY = [
    { value: "addition_date", label: "تاريخ الإضافة" }, { value: "name", label: "الاسم" },
    { value: "release_date", label: "تاريخ الإصدار" }, { value: "rate", label: "التقييم" }
  ];
  var SORT_DIR = [{ value: "desc", label: "تنازلي" }, { value: "asc", label: "تصاعدي" }];
  var STATUSES = [
    { value: "finished", label: "منتهي" }, { value: "running", label: "قيد البث" },
    { value: "upcomming", label: "قادم" }
  ];
  var AGE_RATINGS = [
    { value: "g-all-ages", label: "للجميع G" }, { value: "pg-children", label: "للأطفال PG" },
    { value: "pg-13-teens-13-or-older", label: "للمراهقين من ١٣ عام PG-13" },
    { value: "r-17-violence-profanity", label: "عنف وألفاظ خارجة R-17+" },
    { value: "r-mild-nudity", label: "عري خفيف R+" }, { value: "none", label: "-" }
  ];

  function fail(code) { throw new Error(code); }
  function text(value) { return value == null ? "" : String(value).replace(/\s+/g, " ").trim(); }
  function bounded(value, max) { var out = text(value); return out && out.length <= max ? out : ""; }
  function episodeTitle(value) {
    if (typeof value !== "string") return "";
    var title = bounded(cleanHtml(value), 300);
    return /^\[(?:object|array)\s*\]$/i.test(title) ? "" : title;
  }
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
  function titleId(slug, type) {
    if (!/^[a-z0-9][a-z0-9-]{0,199}$/.test(slug || "")) fail("ANIME3RB_INVALID_TITLE_ID");
    return (type || "anime") + ":" + slug;
  }
  function episodeId(slug, number) {
    if (!/^[a-z0-9][a-z0-9-]{0,199}$/.test(slug || "") || !/^[^:\s]{1,32}$/.test(String(number || ""))) fail("ANIME3RB_INVALID_EPISODE_ID");
    return "episode:" + slug + ":" + encodeURIComponent(String(number));
  }
  function parseId(value) {
    var source = text(value), title = /^(movie|series|anime|title):([a-z0-9][a-z0-9-]{0,199})$/.exec(source);
    if (title) return { kind: "title", type: title[1] === "title" ? "anime" : title[1], legacy: title[1] === "title", slug: title[2] };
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
  function diagnostic(stage, data) {
    if (typeof root.__yume_diagnostic !== "function") return;
    var safe = { pluginId: PLUGIN_ID, version: PLUGIN_VERSION, stage: stage };
    data = data || {};
    ["host", "httpStatus", "responseKind", "itemCount", "episodeCount", "sourceCount", "streamCount", "failureCode", "elapsedMs", "filterCount", "page", "bodyChars"].forEach(function (key) {
      if (data[key] != null) safe[key] = data[key];
    });
    try { root.__yume_diagnostic(JSON.stringify(safe)); } catch (_) {}
  }
  function safeFailureCode(error, fallback) {
    var code = text(error && error.message);
    return /^ANIME3RB_[A-Z0-9_]{1,72}$/.test(code) ? code : fallback;
  }
  async function requestHtmlResponse(url, stage, options) {
    options = options || {};
    var response;
    try {
      response = await fetch(url, {
        timeoutMs: options.timeoutMs || 15000,
        method: options.method || "GET",
        body: options.body,
        maxResponseBytes: options.maxResponseBytes,
        headers: Object.assign({ "User-Agent": USER_AGENT, "Accept": options.accept || "text/html,application/xhtml+xml", "Referer": options.referer || BASE + "/" }, options.headers || {})
      });
    } catch (_) {
      diagnostic(stage + "_failed", { host: "anime3rb.com", responseKind: "network", failureCode: "ANIME3RB_" + stage.toUpperCase() + "_NETWORK_FAILED" });
      fail("ANIME3RB_" + stage.toUpperCase() + "_NETWORK_FAILED");
    }
    if (!response || !response.ok) {
      var status = Number(response && response.status) || 0;
      var httpCode = status === 419 ? "ANIME3RB_SESSION_EXPIRED" : "ANIME3RB_" + stage.toUpperCase() + "_HTTP_" + status;
      diagnostic(stage + "_failed", { host: "anime3rb.com", httpStatus: status, responseKind: "http", failureCode: httpCode });
      fail(httpCode);
    }
    var html = await response.text();
    if (html && html.slice(-"\n...[truncated]".length) === "\n...[truncated]") {
      diagnostic(stage + "_failed", { host: "anime3rb.com", httpStatus: response.status, responseKind: "truncated_body", bodyChars: html.length, failureCode: "ANIME3RB_" + stage.toUpperCase() + "_BODY_TRUNCATED" });
      fail("ANIME3RB_" + stage.toUpperCase() + "_BODY_TRUNCATED");
    }
    if (!html || html.length > MAX_BODY) {
      diagnostic(stage + "_failed", { host: "anime3rb.com", httpStatus: response.status, responseKind: "invalid_body", failureCode: "ANIME3RB_" + stage.toUpperCase() + "_INVALID_BODY" });
      fail("ANIME3RB_" + stage.toUpperCase() + "_INVALID_BODY");
    }
    if (isChallenge(html)) {
      diagnostic(stage + "_failed", { host: "anime3rb.com", httpStatus: response.status, responseKind: "challenge", failureCode: "ANIME3RB_CLOUDFLARE_CHALLENGE" });
      fail("ANIME3RB_CLOUDFLARE_CHALLENGE");
    }
    return { body: html, response: response };
  }
  async function requestHtml(url, stage, options) {
    return (await requestHtmlResponse(url, stage, options)).body;
  }
  function cookieHeader(setCookie) {
    var header = String(setCookie || ""), cookies = [], seen = Object.create(null);
    var re = /(?:^|,\s*)([!#$%&'*+.^_`|~0-9A-Za-z-]+=[^;,\s]+)(?=;|,|$)/g, match;
    while ((match = re.exec(header))) {
      var pair = match[1], key = pair.slice(0, pair.indexOf("=")).toLowerCase();
      if (!seen[key]) { seen[key] = true; cookies.push(pair); }
    }
    return cookies.join("; ");
  }
  function componentTag(html, componentName) {
    var name = String(componentName || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    var re = new RegExp("<[a-z][a-z0-9:-]*\\b[^>]*\\bwire:name\\s*=\\s*([\\\"'])" + name + "\\1[^>]*>", "i");
    var match = re.exec(html || "");
    return match ? match[0] : "";
  }
  function metaContent(html, name) {
    var re = /<meta\b[^>]*>/gi, match;
    while ((match = re.exec(html || ""))) {
      var tag = match[0];
      if (attr(tag, "name").toLowerCase() === name.toLowerCase()) return attr(tag, "content");
    }
    return "";
  }
  async function livewireSearch(query) {
    var page = await requestHtmlResponse(BASE + "/titles/list", "search_page");
    var tag = componentTag(page.body, "search"), snapshot = attr(tag, "wire:snapshot"), csrf = metaContent(page.body, "csrf-token");
    var updateTagMatch = /<[^>]*data-update-uri\s*=\s*(["'])[^"']+\1[^>]*>/i.exec(page.body || "");
    var updateUri = updateTagMatch ? attr(updateTagMatch[0], "data-update-uri") : "";
    var endpoint = siteUrl(safeUrl(updateUri));
    if (!tag || !snapshot || !csrf || !endpoint || !/^https:\/\/anime3rb\.com\/livewire-[a-z0-9-]+\/update\/?$/i.test(endpoint)) {
      diagnostic("search_failed", { host: "anime3rb.com", responseKind: "livewire_metadata", failureCode: "ANIME3RB_SEARCH_SESSION_INVALID" });
      fail("ANIME3RB_SEARCH_SESSION_INVALID");
    }
    var cookie = cookieHeader(page.response.headers && page.response.headers.get("set-cookie"));
    var payload = JSON.stringify({
      _token: csrf,
      components: [{ snapshot: snapshot, updates: { query: query, ready: true }, calls: [] }]
    });
    var headers = {
      "Accept": "application/json",
      "Content-Type": "application/json",
      "Origin": BASE,
      "Referer": BASE + "/titles/list",
      "X-Livewire": "true",
      "X-CSRF-TOKEN": csrf
    };
    if (cookie) headers.Cookie = cookie;
    var result = await requestHtmlResponse(endpoint, "search", {
      method: "POST", body: payload, timeoutMs: 20000, accept: "application/json", referer: BASE + "/titles/list", headers: headers
    });
    var responseJson;
    try { responseJson = JSON.parse(result.body); } catch (_) {
      diagnostic("search_failed", { host: "anime3rb.com", httpStatus: result.response.status, responseKind: "invalid_json", failureCode: "ANIME3RB_SEARCH_INVALID_RESPONSE" });
      fail("ANIME3RB_SEARCH_INVALID_RESPONSE");
    }
    var component = responseJson && Array.isArray(responseJson.components) && responseJson.components[0];
    var resultHtml = component && component.effects && component.effects.html;
    if (typeof resultHtml !== "string" || resultHtml.length > MAX_BODY) {
      diagnostic("search_failed", { host: "anime3rb.com", httpStatus: result.response.status, responseKind: "livewire_html_missing", failureCode: "ANIME3RB_SEARCH_INVALID_RESPONSE" });
      fail("ANIME3RB_SEARCH_INVALID_RESPONSE");
    }
    return { html: resultHtml, httpStatus: result.response.status };
  }
  function cardAnchors(html) {
    var re = /<a\b[^>]*href\s*=\s*(["'])(https:\/\/anime3rb\.com\/titles\/[a-z0-9-]+)\1[^>]*class\s*=\s*(["'])[^"']*\bw-full\b[^"']*\3[^>]*>[\s\S]*?<\/a>/gi;
    var rows = [], match;
    while ((match = re.exec(html || "")) && rows.length < MAX_ITEMS * 3) rows.push(match);
    return rows;
  }
  function mapTitleCards(html, contentType) {
    contentType = contentType || "anime";
    return dedupe(cardAnchors(html).map(function (match) {
      var block = match[0], slug = slugFromUrl(match[2], "titles");
      var title = first(block, /<h[23]\b[^>]*class=["'][^"']*\btitle-name\b[^"']*["'][^>]*>([\s\S]*?)<\/h[23]>/i);
      var img = /<img\b[^>]*>/i.exec(block);
      if (!slug || !title || !img) return null;
      return { pluginId: PLUGIN_ID, nativeId: titleId(slug, contentType), type: contentType, title: bounded(title, 300), poster: imageUrl(attr(img[0], "src")) };
    }).filter(function (item) { return item && item.poster; }), function (item) { return item.nativeId; }).slice(0, MAX_ITEMS);
  }
  function mapVideoCards(html, contentType) {
    contentType = contentType || "series";
    var re = /<a\b[^>]*href\s*=\s*(["'])(https:\/\/anime3rb\.com\/episode\/([a-z0-9-]+)\/[^"']+)\1[^>]*class\s*=\s*(["'])[^"']*\bvideo-card\b[^"']*\4[^>]*>[\s\S]*?<\/a>/gi;
    var items = [], match;
    while ((match = re.exec(html || "")) && items.length < MAX_ITEMS) {
      var block = match[0], title = first(block, /<h3\b[^>]*class=["'][^"']*\btitle-name\b[^"']*["'][^>]*>([\s\S]*?)<\/h3>/i);
      var img = /<img\b[^>]*>/i.exec(block);
      if (title && img) items.push({ pluginId: PLUGIN_ID, nativeId: titleId(match[3].toLowerCase(), contentType), type: contentType, title: bounded(title, 300), poster: imageUrl(attr(img[0], "src")) });
    }
    return dedupe(items.filter(function (item) { return item.poster; }), function (item) { return item.nativeId; });
  }
  function mapSearchCards(html, group) {
    var re = /<a\b[^>]*href\s*=\s*(["'])(https:\/\/anime3rb\.com\/titles\/[a-z0-9-]+)\1[^>]*class\s*=\s*(["'])[^"']*\bsimple-title-card\b[^"']*\3[^>]*>[\s\S]*?<\/a>/gi;
    var out = [], match;
    while ((match = re.exec(html || "")) && out.length < MAX_ITEMS * 3) {
      var block = match[0], slug = slugFromUrl(match[2], "titles");
      var title = first(block, /<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/i);
      var img = /<img\b[^>]*>/i.exec(block), visible = cleanHtml(block);
      if (!slug || !title || !img) continue;
      var type = /(?:\bmovie\b|\bfilm\b|فيلم)/i.test(visible) ? "movie" : "series";
      if (type !== group) continue;
      var poster = imageUrl(attr(img[0], "src"));
      if (poster) out.push({ pluginId: PLUGIN_ID, nativeId: titleId(slug, type), type: type, title: bounded(title, 300), poster: poster });
    }
    return dedupe(out, function (item) { return item.nativeId; }).slice(0, MAX_ITEMS);
  }
  function homeSlices(html) {
    function headingAt(label) {
      var re = /<h[1-6]\b[^>]*>[\s\S]*?<\/h[1-6]>/gi, match;
      while ((match = re.exec(html || ""))) {
        if (cleanHtml(match[0]) === label) return match.index;
      }
      return -1;
    }
    var pinnedAt = headingAt("الأنميات المثبتة");
    var latestAt = headingAt("أحدث الحلقات");
    var addedAt = headingAt("آخر الأنميات المضافة");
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
      if (["genre", "sort_by", "sort_dir", "status", "age"].indexOf(key) < 0) fail("ANIME3RB_INVALID_FILTER");
      var value = text(filters[key]);
      if (key === "genre" && !GENRES.some(function (entry) { return entry[0] === value; })) fail("ANIME3RB_INVALID_FILTER");
      if (key === "sort_by" && ["addition_date", "name", "release_date", "rate"].indexOf(value) < 0) fail("ANIME3RB_INVALID_FILTER");
      if (key === "sort_dir" && ["asc", "desc"].indexOf(value) < 0) fail("ANIME3RB_INVALID_FILTER");
      if (key === "status" && !STATUSES.some(function (option) { return option.value === value; })) fail("ANIME3RB_INVALID_FILTER");
      if (key === "age" && !AGE_RATINGS.some(function (option) { return option.value === value; })) fail("ANIME3RB_INVALID_FILTER");
      var queryKey = key === "status" || key === "age" ? key + "[]" : key;
      params.push(encodeURIComponent(queryKey) + "=" + encodeURIComponent(value));
    });
    if (query) params.push("q=" + encodeURIComponent(query));
    return BASE + path + (params.length ? "?" + params.join("&") : "");
  }
  function hasNext(html) { return /\brel\s*=\s*(["'])next\1/i.test(html || "") || /wire:click\s*=\s*(["'])nextPage\([^"']*\)\1/i.test(html || ""); }
  async function getCatalog(args) {
    args = args || {}; var id = text(args.catalogId), config = CATALOGS[id]; if (!config) fail("ANIME3RB_UNKNOWN_CATALOG");
    if (text(args.type) !== config.type) fail("ANIME3RB_CATALOG_TYPE_MISMATCH");
    var page = pageNumber(args.cursor);
    if (config.homeSlice && page !== 1) fail("ANIME3RB_CATALOG_NOT_PAGINATED");
    var html = await requestHtml(queryUrl(config.path, page, args.filters), "catalog"), items;
    if (config.homeSlice) {
      var slices = homeSlices(html);
      items = mapVideoCards(slices[config.homeSlice], config.type);
      return { catalogId: id, items: items, page: { nextCursor: null, hasMore: false } };
    }
    items = mapTitleCards(html, config.type);
    var more = hasNext(html);
    diagnostic("catalog_result", { host: "anime3rb.com", itemCount: items.length, page: page });
    return { catalogId: id, items: items, page: { nextCursor: more ? String(page + 1) : null, hasMore: more } };
  }
  async function getHome() {
    var homeHtml = await requestHtml(BASE + "/", "home"), slices = homeSlices(homeHtml);
    var immediate = { pinned: mapVideoCards(slices.pinned, "series"), "latest-episodes": mapVideoCards(slices.latest, "series") };
    var rows = await Promise.all(HOME_IDS.map(async function (id) {
      try {
        var items, more = false;
        if (Object.prototype.hasOwnProperty.call(immediate, id)) items = immediate[id];
        else { var result = await getCatalog({ catalogId: id, type: CATALOGS[id].type, filters: {} }); items = result.items; more = result.page.hasMore; }
        return items.length ? { id: id, title: CATALOGS[id].title, items: items, hasMore: more } : null;
      } catch (error) {
        diagnostic("home_catalog_failed", { host: "anime3rb.com", failureCode: safeFailureCode(error, "ANIME3RB_HOME_CATALOG_FAILED") });
        return null;
      }
    }));
    var sections = rows.filter(Boolean);
    diagnostic("home_result", { host: "anime3rb.com", itemCount: sections.reduce(function (sum, row) { return sum + row.items.length; }, 0) });
    return { sections: sections };
  }
  async function getCatalogFilters(args) {
    var id = text(args && args.catalogId), config = CATALOGS[id]; if (!config) fail("ANIME3RB_UNKNOWN_CATALOG");
    if (config.filters === "discover") return { catalogId: id, filters: [
      { key: "genre", kind: "select", label: "التصنيف", required: false, options: GENRES.map(function (entry) { return { value: entry[0], label: entry[1] }; }), discoverPresentation: { role: "genre", priority: 10 } },
      { key: "sort_by", kind: "select", label: "الترتيب", required: false, options: SORT_BY, discoverPresentation: { priority: 20 } },
      { key: "sort_dir", kind: "select", label: "اتجاه الترتيب", required: false, options: SORT_DIR, discoverPresentation: { priority: 30 } },
      { key: "status", kind: "select", label: "حالة العرض", required: false, options: STATUSES, discoverPresentation: { priority: 40 } },
      { key: "age", kind: "select", label: "التصنيف العمري", required: false, options: AGE_RATINGS, discoverPresentation: { priority: 50 } }
    ] };
    if (config.filters === "browse" || config.filters === "sort") return { catalogId: id, filters: [
      { key: "sort_by", kind: "select", label: "الترتيب", required: false, options: SORT_BY },
      { key: "sort_dir", kind: "select", label: "اتجاه الترتيب", required: false, options: SORT_DIR }
    ] };
    return { catalogId: id, filters: [] };
  }
  async function search(args) {
    args = args || {}; var query = bounded(args.query, 200); if (!query) fail("ANIME3RB_SEARCH_QUERY_REQUIRED");
    var group = text(args.groupId), contentType = group === "movies" ? "movie" : (group === "series" ? "series" : "");
    if (!contentType) fail("ANIME3RB_UNKNOWN_SEARCH_GROUP");
    if (args.cursor != null && args.cursor !== "") fail("ANIME3RB_SEARCH_PAGINATION_UNAVAILABLE");
    var page = 1, livewire = await livewireSearch(query), items = mapSearchCards(livewire.html, contentType);
    var more = false;
    diagnostic("search_result", { host: "anime3rb.com", itemCount: items.length, page: page });
    return { groupId: group, items: items, page: { nextCursor: more ? String(page + 1) : null, hasMore: more } };
  }
  function htmlEpisodeRows(html) {
    var re = /<a\b[^>]*href\s*=\s*(["'])(https:\/\/anime3rb\.com\/episode\/([a-z0-9-]+)\/([^"'/?#]+))\1[^>]*>[\s\S]*?<\/a>/gi;
    var out = [], match;
    while ((match = re.exec(html || "")) && out.length < MAX_EPISODES) {
      var block = match[0], number = decodeEntities(match[4]), label = first(block, /<span\b[^>]*>([\s\S]*?)<\/span>/i) || ("الحلقة " + number);
      var numeric = /^[0-9]+(?:\.[0-9]+)?$/.test(number) ? Number(number) : undefined;
      var image = /<img\b[^>]*>/i.exec(block);
      out.push({ pluginId: PLUGIN_ID, nativeId: episodeId(match[3].toLowerCase(), number), season: 1, episode: numeric, title: bounded(label, 300), thumbnail: image ? imageUrl(attr(image[0], "src")) : undefined });
    }
    out = dedupe(out, function (row) { return row.nativeId; });
    out.sort(function (a, b) { return (a.episode == null ? 999999 : a.episode) - (b.episode == null ? 999999 : b.episode); });
    return out;
  }
  function jsonLdTypes(value) {
    var types = value && value["@type"];
    return Array.isArray(types) ? types : (types ? [types] : []);
  }
  function hasJsonLdType(value, accepted) {
    return jsonLdTypes(value).some(function (type) {
      var name = String(type).split(/[\/#]/).pop();
      return accepted.indexOf(name) >= 0;
    });
  }
  function pathOfAnime3rb(value) {
    var url = decodeEntities(String(value || "")).replace(/\\\//g, "/").trim();
    if (/^\/\//.test(url)) url = "https:" + url;
    var match = /^https:\/\/([^\/?#]+)(\/[^?#]*)?(?:\?[^#]*)?(?:#.*)?$/i.exec(url);
    if (!match || !/^(?:anime3rb\.com|anime3rb\.com:443)$/i.test(match[1])) return "";
    var path = match[2] || "/";
    // Site work and episode identifiers use unescaped path characters. Reject encoded
    // separators, traversal aliases, backslashes, and whitespace instead of normalizing them.
    if (/[\\%\s\u0000-\u001f\u007f]/.test(path)) return "";
    return path;
  }
  function jsonLdRef(value) {
    var raw = decodeEntities(String(value || "")).trim();
    var match = /^https:\/\/([^\/?#]+)(\/[^?#]*)?(?:#([a-z0-9._:-]{1,80}))?$/i.exec(raw);
    if (!match) return "";
    var path = pathOfAnime3rb(raw);
    if (!path) return "";
    return path.replace(/\/$/, "") + (match[3] ? "#" + match[3] : "");
  }
  function jsonLdEntities(html) {
    var re = /<script\b[^>]*\btype\s*=\s*(["'])application\/ld\+json(?:\s*;[^"']*)?\1[^>]*>([\s\S]*?)<\/script>/gi;
    var match, scanned = 0, entities = [];
    function collect(value, depth) {
      if (!value || typeof value !== "object" || depth > 3) return;
      if (Array.isArray(value)) {
        value.slice(0, 64).forEach(function (entry) { collect(entry, depth + 1); });
        return;
      }
      entities.push(value);
      if (Array.isArray(value["@graph"])) collect(value["@graph"], depth + 1);
      if (value.mainEntity && typeof value.mainEntity === "object") collect(value.mainEntity, depth + 1);
    }
    while ((match = re.exec(html || "")) && scanned < 32) {
      scanned++;
      if (match[2].length > MAX_BODY) continue;
      try { collect(JSON.parse(match[2]), 0); } catch (_) {}
    }
    return entities;
  }
  function detailsContentType(html, slug) {
    var expectedPath = "/titles/" + slug;
    var entities = jsonLdEntities(html), linkedRefs = [];
    entities.forEach(function (entity) {
      if (!hasJsonLdType(entity, ["ItemPage", "WebPage"])) return;
      var pageUrl = pathOfAnime3rb(entity.url || entity["@id"]);
      if (pageUrl !== expectedPath && pageUrl !== expectedPath + "/") return;
      var mainEntity = entity.mainEntity;
      var ref = typeof mainEntity === "string" ? jsonLdRef(mainEntity) : jsonLdRef(mainEntity && mainEntity["@id"]);
      if (ref) linkedRefs.push(ref);
    });
    linkedRefs = dedupe(linkedRefs, function (value) { return value; });
    if (linkedRefs.length > 1) return null;
    var expectedRef = linkedRefs[0] || "";
    var matches = [];
    entities.forEach(function (entity) {
      var isMovie = hasJsonLdType(entity, ["Movie"]);
      var isSeries = hasJsonLdType(entity, ["TVSeries", "CreativeWorkSeries"]);
      if (isMovie === isSeries) return;
      var entityUrl = entity.url ? pathOfAnime3rb(entity.url) : "";
      var entityId = entity["@id"] ? jsonLdRef(entity["@id"]) : "";
      var idPath = entityId ? entityId.split("#")[0] : "";
      if ((entityUrl !== expectedPath && entityUrl !== expectedPath + "/") &&
          (idPath !== expectedPath && idPath !== expectedPath + "/")) return;
      if (entityUrl && entityUrl !== expectedPath && entityUrl !== expectedPath + "/") return;
      if (entityId && idPath !== expectedPath && idPath !== expectedPath + "/") return;
      if (expectedRef && entityId !== expectedRef) return;
      matches.push(isMovie ? "movie" : "series");
    });
    matches = dedupe(matches, function (value) { return value; });
    if (matches.length === 1) return matches[0];

    // Fallback only to a type explicitly printed beside the title, never its name or URL.
    var heading = firstRaw(html, /<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
    var markers = [], markerRe = /\(([^()]*)\)/g, marker;
    while ((marker = markerRe.exec(heading || ""))) markers.push(cleanHtml(marker[1]).toLowerCase());
    if (markers.some(function (value) { return /(?:^|\b)(?:movie|film)(?:\b|$)|فيلم/.test(value); })) return "movie";
    if (markers.some(function (value) { return /(?:tv\s*series|television\s*series)|مسلسل\s*(?:تلفزيوني)?/.test(value); })) return "series";
    return null;
  }
  function jsonLdSeriesMatches(value, slug) {
    if (!value || typeof value !== "object" || !hasJsonLdType(value, ["TVSeries", "CreativeWorkSeries"])) return false;
    var expected = "/titles/" + slug;
    return [value.url, value["@id"]].some(function (candidate) {
      var path = pathOfAnime3rb(candidate);
      return path === expected || path === expected + "/";
    });
  }
  function jsonLdEpisodeRows(html, slug) {
    var re = /<script\b[^>]*\btype\s*=\s*(["'])application\/ld\+json(?:\s*;[^"']*)?\1[^>]*>([\s\S]*?)<\/script>/gi;
    var match, scanned = 0, series = null;
    while ((match = re.exec(html || "")) && scanned < 32) {
      scanned++;
      if (match[2].length > MAX_BODY) continue;
      var document; try { document = JSON.parse(match[2]); } catch (_) { continue; }
      var roots = Array.isArray(document) ? document : [document];
      for (var i = 0; i < roots.length && !series; i++) {
        var root = roots[i];
        var entities = root && Array.isArray(root["@graph"]) ? root["@graph"] : [root];
        for (var j = 0; j < entities.length; j++) {
          if (jsonLdSeriesMatches(entities[j], slug) && Array.isArray(entities[j].episode)) {
            series = entities[j]; break;
          }
        }
      }
    }
    if (!series || !series.episode.length || series.episode.length > MAX_EPISODES) return null;
    var rows = [], seen = Object.create(null), complete = true;
    series.episode.forEach(function (episode) {
      if (!episode || typeof episode !== "object" || !hasJsonLdType(episode, ["Episode", "TVEpisode"])) { complete = false; return; }
      var path = pathOfAnime3rb(episode.url || episode["@id"]);
      var match = new RegExp("^/episode/" + slug + "/([^/]+)/?$").exec(path);
      if (!match) { complete = false; return; }
      var number; try { number = decodeURIComponent(match[1]); } catch (_) { complete = false; return; }
      if (!/^[^\s/:?#]{1,32}$/.test(number) || text(episode.episodeNumber) !== number) { complete = false; return; }
      var id = episodeId(slug, number);
      if (seen[id]) { complete = false; return; }
      seen[id] = true;
      rows.push({
        pluginId: PLUGIN_ID, nativeId: id, season: 1,
        episode: /^[0-9]+(?:\.[0-9]+)?$/.test(number) ? Number(number) : undefined,
        title: episodeTitle(episode.name)
      });
    });
    rows.sort(function (a, b) { return (a.episode == null ? 999999 : a.episode) - (b.episode == null ? 999999 : b.episode); });
    return { rows: rows, complete: complete && rows.length === series.episode.length };
  }
  function episodeRows(html, expectedSlug) {
    var htmlRows = htmlEpisodeRows(html);
    if (!expectedSlug || !/^[a-z0-9][a-z0-9-]{0,199}$/.test(expectedSlug)) return htmlRows;
    var structured = jsonLdEpisodeRows(html, expectedSlug);
    if (!structured || !structured.rows.length) return htmlRows;
    // Partial structured data may enrich neither names nor identities: keep the known-good
    // HTML list intact until the entire JSON-LD episode list validates.
    if (!structured.complete) return htmlRows;
    var htmlById = Object.create(null), jsonById = Object.create(null);
    htmlRows.forEach(function (row) { htmlById[row.nativeId] = row; });
    structured.rows.forEach(function (row) { jsonById[row.nativeId] = row; });
    var htmlIsSubset = htmlRows.every(function (row) { return !!jsonById[row.nativeId]; });
    var useStructured = htmlRows.length === 0 || htmlIsSubset;
    var base = useStructured ? structured.rows : htmlRows;
    return base.map(function (row) {
      var htmlRow = htmlById[row.nativeId], jsonRow = jsonById[row.nativeId];
      var merged = Object.assign({}, htmlRow || {}, row, jsonRow || {});
      var number = String(row.nativeId).slice(("episode:" + expectedSlug + ":").length);
      var htmlTitle = bounded(htmlRow && htmlRow.title, 300);
      var jsonTitle = bounded(jsonRow && jsonRow.title, 300);
      var isGenericTitle = function (title) {
        var normalized = text(title).toLowerCase();
        var id = text(number).toLowerCase();
        return normalized === "الحلقة " + id || normalized === "episode " + id;
      };
      if (jsonTitle && (!isGenericTitle(jsonTitle) || !htmlTitle || isGenericTitle(htmlTitle))) merged.title = jsonTitle;
      else if (htmlTitle) merged.title = htmlTitle;
      else merged.title = "الحلقة " + number;
      if (htmlRow && htmlRow.thumbnail) merged.thumbnail = htmlRow.thumbnail;
      return merged;
    });
  }
  function alternateTitleKey(value) {
    return text(value).toLowerCase().replace(/[\s\u200b.,:;!?'’"“”()\[\]{}\-–—_]+/g, "");
  }
  function alternateTitlePriority(value) {
    if (/[A-Za-z]/.test(value)) return 0;
    if (/[\u3040-\u30ff\u3400-\u9fff]/.test(value)) return 1;
    return 2;
  }
  function alternateTitleRows(html) {
    var section = /<label\b[^>]*>\s*أسماء\s+أخرى\s*:\s*<\/label>\s*<div\b[^>]*>([\s\S]{0,16000}?)<\/div>/i.exec(html || "");
    if (!section) return [];
    var re = /<h2\b[^>]*>([\s\S]*?)<\/h2>/gi, match, rows = [], seen = Object.create(null), order = 0;
    while ((match = re.exec(section[1])) && rows.length < MAX_ALTERNATE_TITLES) {
      var title = bounded(cleanHtml(match[1]), MAX_ALTERNATE_TITLE_LENGTH);
      var key = alternateTitleKey(title);
      if (title && key && !seen[key]) {
        seen[key] = true;
        rows.push({ title: title, priority: alternateTitlePriority(title), order: order++ });
      }
    }
    rows.sort(function (a, b) { return a.priority - b.priority || a.order - b.order; });
    return rows.map(function (row) { return row.title; });
  }
  function externalIdsFromDetails(html) {
    var mal = /https:\/\/(?:www\.)?myanimelist\.net\/anime\/(\d{1,12})(?:[/?#"']|$)/i.exec(html || "");
    var anidb = /https:\/\/anidb\.net\/perl-bin\/animedb\.pl\?[^"']*?\baid=(\d{1,12})(?:&|&amp;|["']|$)/i.exec(html || "");
    var ids = {};
    if (mal) ids.mal = mal[1];
    if (anidb) ids.anidb = anidb[1];
    return Object.keys(ids).length ? ids : undefined;
  }
  function parseDetails(html, id, typeOverride) {
    var parsed = parseId(id), title = first(html, /<h1\b[^>]*>[\s\S]*?<span\b[^>]*>([\s\S]*?)<\/span>/i);
    if (!title) fail("ANIME3RB_DETAILS_TITLE_MISSING");
    var contentType = typeOverride || detailsContentType(html, parsed.slug) || parsed.type;
    var posterTag = /<img\b[^>]*alt\s*=\s*(["'])بوستر[\s\S]{0,500}?\1[^>]*>/i.exec(html);
    var backdropMatch = /<section\b[^>]*style\s*=\s*["'][^"']*background\s*:\s*url\(\s*['"]?([^)'"]+)/i.exec(html || "");
    var genres = [], genreRe = /<a\b[^>]*href\s*=\s*(["'])https:\/\/anime3rb\.com\/genre\/[^"']+\1[^>]*>([\s\S]*?)<\/a>/gi, gm;
    while ((gm = genreRe.exec(html || "")) && genres.length < 30) genres.push(cleanHtml(gm[2]));
    var rating = Number(first(html, /<span\b[^>]*class=["']sr-only["'][^>]*>التقييم<\/span>\s*([0-9.]+)/i));
    var yearMatch = /title\s*=\s*(["'])((?:19|20)\d{2})-[^"']*\1/i.exec(html || "");
    var alternateTitles = alternateTitleRows(html), preferredSearchTitle = "";
    for (var i = 0; i < alternateTitles.length; i++) {
      if (/[A-Za-z]/.test(alternateTitles[i])) { preferredSearchTitle = alternateTitles[i]; break; }
    }
    if (!preferredSearchTitle && alternateTitles.length) preferredSearchTitle = alternateTitles[0];
    return {
      pluginId: PLUGIN_ID, nativeId: parsed.legacy ? "title:" + parsed.slug : titleId(parsed.slug, contentType), type: contentType, title: bounded(title, 300),
      poster: posterTag ? imageUrl(attr(posterTag[0], "src")) : undefined,
      backdrop: backdropMatch ? imageUrl(backdropMatch[1]) : undefined,
      description: bounded(first(html, /<p\b[^>]*class=["']synopsis["'][^>]*>([\s\S]*?)<\/p>/i), 10000) || undefined,
      year: yearMatch ? Number(yearMatch[2]) : undefined,
      rating: isFinite(rating) && rating > 0 ? rating : undefined,
      genres: dedupe(genres.filter(Boolean), function (value) { return value; }),
      searchTitle: bounded(preferredSearchTitle, MAX_ALTERNATE_TITLE_LENGTH) || undefined,
      alternateTitles: alternateTitles,
      externalIds: externalIdsFromDetails(html),
      hasParentStreams: false
    };
  }
  async function getDetails(args) {
    var parsed = parseId(args && args.id); if (parsed.kind === "episode") parsed = { kind: "title", type: "series", slug: parsed.slug };
    var id = parsed.legacy ? "title:" + parsed.slug : titleId(parsed.slug, parsed.type);
    var html = await requestHtml(urlFor(parsed), "details", { maxResponseBytes: MAX_BODY });
    var detectedType = detailsContentType(html, parsed.slug);
    // Keep the caller's typed identity for legacy series/title IDs: the host rejects a
    // details result whose nativeId or type differs from the identity used to open it.
    var identityType = parsed.type;
    if (parsed.type === "movie" && detectedType === "series") {
      diagnostic("details_failed", { host: "anime3rb.com", responseKind: "type_mismatch", failureCode: "ANIME3RB_DETAILS_TYPE_MISMATCH" });
      fail("ANIME3RB_DETAILS_TYPE_MISMATCH");
    }
    var episodes = episodeRows(html, parsed.slug);
    if (detectedType === "movie" && parsed.type === "movie" && episodes.length === 1) episodes = [];
    var item = parseDetails(html, id, identityType);
    if (item.type !== parsed.type || (!parsed.legacy && item.nativeId !== id)) {
      diagnostic("details_failed", { host: "anime3rb.com", responseKind: "type_mismatch", episodeCount: episodes.length, failureCode: "ANIME3RB_DETAILS_TYPE_MISMATCH" });
      fail("ANIME3RB_DETAILS_TYPE_MISMATCH");
    }
    diagnostic("details_result", { host: "anime3rb.com", itemCount: 1, episodeCount: episodes.length });
    return { item: item, episodes: episodes };
  }
  function playerUrl(html) {
    var raw = firstRaw(html, /&quot;video_url&quot;:&quot;([\s\S]{1,12000}?)&quot;/i) || firstRaw(html, /"video_url"\s*:\s*"([^"]{1,12000})"/i);
    var url = safeUrl(raw);
    if (!url || hostOf(url) !== PLAYER_HOST || !/^https:\/\/video\.vid3rb\.com\/player\/[a-z0-9-]+\?(?=[^#]*\btoken=)(?=[^#]*\bexpires=)/i.test(url)) return "";
    return url;
  }
  async function getStreams(args) {
    var id = text(args && args.id), parsed = parseId(id), episode = parsed;
    if (parsed.kind === "title") {
      var titleHtml = await requestHtml(urlFor(parsed), "streams", { maxResponseBytes: MAX_BODY });
      var detectedType = detailsContentType(titleHtml, parsed.slug);
      if (parsed.type !== "movie" && detectedType !== "movie") fail("ANIME3RB_EPISODE_STREAM_REQUIRED");
      if (parsed.type === "movie" && detectedType === "series") fail("ANIME3RB_DETAILS_TYPE_MISMATCH");
      var availableEpisodes = episodeRows(titleHtml, parsed.slug);
      if (availableEpisodes.length !== 1) {
        var movieFailure = availableEpisodes.length ? "ANIME3RB_MOVIE_PART_SELECTION_REQUIRED" : "ANIME3RB_EPISODE_MAPPING_FAILED";
        diagnostic("streams_failed", { host: "anime3rb.com", episodeCount: availableEpisodes.length, failureCode: movieFailure });
        fail(movieFailure);
      }
      episode = parseId(availableEpisodes[0].nativeId);
    }
    if (episode.kind !== "episode") fail("ANIME3RB_EPISODE_STREAM_REQUIRED");
    var page = urlFor(episode), html = await requestHtml(page, "streams", { maxResponseBytes: MAX_BODY }), player = playerUrl(html);
    if (!player) fail("ANIME3RB_PLAYER_URL_MISSING");
    return { options: [{ pluginId: PLUGIN_ID, nativeId: id, token: JSON.stringify({ v: 2, id: id, episodeId: episodeId(episode.slug, episode.number), page: page, player: player }), title: "سيرفر 1", name: "Vid3rb", provider: "Anime3rb" }] };
  }
  function streamToken(value, id) {
    var token; try { token = JSON.parse(text(value)); } catch (_) { fail("ANIME3RB_INVALID_STREAM_TOKEN"); }
    var episode = token && token.episodeId ? parseId(token.episodeId) : token && token.v === 1 ? parseId(token.id) : null;
    if (!token || (token.v !== 1 && token.v !== 2) || token.id !== id || !episode || episode.kind !== "episode" || siteUrl(token.page) !== token.page || hostOf(token.player) !== PLAYER_HOST || !/^https:\/\/video\.vid3rb\.com\/player\//i.test(token.player)) fail("ANIME3RB_INVALID_STREAM_TOKEN");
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
    var id = text(args && args.id); parseId(id);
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
  if (root && root.__YUME_ANIME3RB_TESTING__ && root.module) root.module.exports.__test = { decodeEntities: decodeEntities, mapTitleCards: mapTitleCards, mapVideoCards: mapVideoCards, mapSearchCards: mapSearchCards, homeSlices: homeSlices, parseId: parseId, titleId: titleId, episodeId: episodeId, episodeRows: episodeRows, detailsContentType: detailsContentType, alternateTitleRows: alternateTitleRows, externalIdsFromDetails: externalIdsFromDetails, parseDetails: parseDetails, playerUrl: playerUrl, mapStreams: mapStreams, hasNext: hasNext, queryUrl: queryUrl, cookieHeader: cookieHeader, componentTag: componentTag, catalogIds: HOME_IDS.slice() };
})(typeof globalThis !== "undefined" ? globalThis : this);
