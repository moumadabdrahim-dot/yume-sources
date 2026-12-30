/* Anime4Up public HTML adapter for Yume Plugin API v2.
 * Independently implemented from observed markup. The CloudStream Anime4up
 * provider was consulted for route discovery, episode-sidebar and player layout.
 */
(function (root) {
  "use strict";

  const ID = "anime4up";
  const BASE = "https://animee4up.com";
  const LIST = "/" + encodeURIComponent("قائمة-الانمي") + "/";
  const TV = "/anime-type/tv2/";
  const MOVIES = "/anime-type/movie-3/";
  const ACTION = "/anime-genre/" + encodeURIComponent("أكشن") + "/";
  const ARCHIVE = "/episode/";
  const MAX_BODY = 2 * 1024 * 1024;
  const MAX_EPISODES = 5000;
  // Anime4Up exposes independent archive families rather than one generic
  // "filter" list. Keep the families separate so Yume can present the same
  // controls as the site: section, genre, type, season and both alphabets.
  const FILTERS = [
    { key: "category", label: "القسم", selectors: [".anime-filter-options"], families: ["anime-category"] },
    { key: "genre", label: "التصنيف", selectors: [".anime-filter-options"], families: ["anime-genre"] },
    { key: "animeType", label: "النوع", selectors: [".anime-filter-options"], families: ["anime-type"] },
    { key: "season", label: "الموسم", selectors: [".anime-filter-options"], families: ["anime-season"] },
    { key: "englishLetter", label: "الحرف الإنجليزي", selectors: [".e-alphabetical-filter"], families: ["en-anime-letter"] },
    { key: "arabicLetter", label: "الحرف العربي", selectors: [".a-alphabetical-filter"], families: ["ar-anime-letter"] }
  ];
  const CATALOGS = {
    // Every home row has a real browse target. Pinned items themselves are a
    // finite homepage widget, so their expansion falls back to the matching
    // complete archive instead of showing the same five cards again.
    "pinned-series": ["series", LIST, true], "pinned-movies": ["movie", MOVIES, true],
    "latest-episodes": ["series", ARCHIVE],
    // The episode archive mixes series and movies on the home page, but its
    // paginated listing is episode-oriented and is not a reliable movie
    // catalog. Anime4Up exposes the complete, newest-first movie listing at
    // this route; use it for both expansion and pagination of the home row.
    "latest-episode-movies": ["movie", MOVIES, true],
    "current-season-series": ["series", "", true, "current-season"],
    "action-series": ["series", ACTION, true],
    "latest-series": ["series", TV, true], "latest-movies": ["movie", MOVIES, true],
    "browse-series": ["series", LIST, true], "browse-movies": ["movie", MOVIES, true]
  };
  const HOME = [
    ["pinned-series", "pinned-movies", /المثبتة|المثبّتة/],
    ["latest-episodes", "latest-episode-movies", /الحلقات المضافة/],
    ["current-season-series", "action-series", /أنميات موسم/],
    ["latest-series", "latest-movies", /^أحدث الأنميات$/]
  ];
  const EMBED_HOSTS = [
    "ok.ru", "odnoklassniki.ru", "vk.com", "vk.ru", "vkvideo.ru", "uqload.com", "uqload.to", "uqload.vc", "uqload.is", "uqload.net", "uqload.io",
    "playmogo.com", "myvidplay.com", "4b.zby630s.shop", "megamax.me", "share4max.com", "mega.nz", "mega.co.nz",
    "voe.sx", "mp4upload.com", "doodstream.com", "dood.to", "dood.watch", "dood.so",
    "dood.wf", "dood.pm", "dood.yt", "dood.la", "dood.li", "dood.ws", "dsvplay.com", "ds2play.com",
    "doply.net", "streamwish.to", "streamwish.fun", "wishembed.pro", "wishfast.top", "dwish.pro",
    "embedwish.com", "strwish.com", "vidhidepro.com", "filelions.to", "vidlions.to", "morencius.com",
    "earnvids.com", "vibuxer.com", "streamhg.com", "hgcloud.com", "hanerix.com", "upns.one", "uns.bio",
    "upnshare.com", "strp2p.site", "p2pstream.vip", "rpmplay.me", "rpmshare.com", "byse.sx",
    "byseqekaho.com", "byseraguci.com", "bysezejataos.com", "lulustream.com", "luluvdo.com",
    "videoland.sbs", "updown.icu", "okstream.online", "streamtape.com", "shavetape.com", "lolololu.website",
    "tuktuk.upns.one", "mixdrop.ag", "firestream.to", "vidaraa.cc", "yonaplay.net", "dotplay.net",
    "app.videas.com", "videa.hu", "www.mediafire.com", "mediafire.com", "pixeldrain.com", "4shared.com",
    "www.4shared.com", "gofile.io", "workupload.com", "vikingfile.com", "vik1ngfile.com", "anime4up2.com",
    "anime4up3.com", "animee4up.com"
  ];
  const MEDIA = { hls: "hls", dash: "dash", mp4: "mp4" };

  function fail(code) { throw new Error("ANIME4UP_" + code); }
  function clean(value, limit) {
    return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, limit || 180) : "";
  }
  function unique(items, key) {
    const seen = new Set();
    return items.filter(item => {
      const value = key(item);
      if (seen.has(value)) return false;
      seen.add(value);
      return true;
    });
  }
  function decoded(value) {
    try { return decodeURIComponent(value); } catch (_) { return ""; }
  }
  function secureUrl(raw) {
    const value = typeof raw === "string" ? raw.trim() : "";
    if (value.length > 8192 || /[\u0000-\u0020\u007f\\]/.test(value)) return "";
    const url = value.startsWith("//") ? "https:" + value : value;
    return /^https:\/\/(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*(?=[/?#]|$)/i.test(url) ? url : "";
  }
  function optionAddressKey(url) {
    // Detect a same-label replacement without storing a provider URL in the option.
    // Query grants can change between reading the list and selecting the same address.
    let hash = 2166136261;
    const path = url.split("?")[0];
    for (let i = 0; i < path.length; i++) hash = Math.imul(hash ^ path.charCodeAt(i), 16777619);
    return (hash >>> 0).toString(16);
  }
  function sitePath(raw) {
    if (typeof raw !== "string") return "";
    let value = raw.trim();
    if (value.startsWith(BASE + "/")) value = value.slice(BASE.length);
    if (!/^\/(?!\/)[^#]*$/.test(value) || /[\u0000-\u0020\\]/.test(value)) return "";
    const path = value.split("?")[0];
    const segments = path.split("/").slice(1).map(decoded);
    if (segments.some(segment => /[\/\\\u0000-\u0020]/.test(segment) || segment === "." || segment === "..")) return "";
    if (path.split("/").slice(1).some((segment, i) => segment && !segments[i])) return "";
    return "/" + segments.map(encodeURIComponent).join("/") + value.slice(path.length);
  }
  function identity(raw, prefix) {
    const path = sitePath(raw).split("?")[0];
    const match = /^\/(anime|episode)\/([^/]+)\/?$/.exec(path);
    if (!match || match[1] !== prefix) return "";
    const slug = decoded(match[2]);
    return slug && slug.length <= 220 && !/[:?#\s]/.test(slug) ? slug : "";
  }
  function typeFor(value) {
    const type = clean(value, 28).toLowerCase();
    if (type === "movie" || type === "فيلم") return "movie";
    return /^(tv|ova|ona|special|music|tv special)$/.test(type) ? "series" : "";
  }
  function readId(value) {
    const match = typeof value === "string" && /^(series|movie|episode):([^:]{1,220})$/.exec(value);
    if (!match) fail("INVALID_ID");
    const route = match[1] === "episode" ? "episode" : "anime";
    let path;
    try { path = "/" + route + "/" + encodeURIComponent(match[2]) + "/"; }
    catch (_) { fail("INVALID_ID"); }
    if (identity(path, route) !== match[2]) fail("INVALID_ID");
    return { value, kind: match[1], slug: match[2], path };
  }

  async function fetchPage(path, stage) {
    const route = sitePath(path);
    if (!route) fail("INVALID_ROUTE");
    let response;
    try {
      response = await root.fetch(BASE + route, {
        method: "GET", redirect: "manual", timeoutMs: 8000, maxResponseBytes: MAX_BODY,
        headers: { Accept: "text/html,application/xhtml+xml" }
      });
    } catch (_) {
      fail(stage + "_NETWORK");
    }
    if (!response || !response.ok) {
      const status = response && Number(response.status);
      if (status === 429) {
        const retry = response.headers && response.headers.get("retry-after");
        const delay = /^\d{1,7}$/.test(retry || "") ? Number(retry) :
          Math.max(0, Math.ceil((Date.parse(retry || "") - Date.now()) / 1000));
        fail(stage + "_HTTP_429" + (Number.isFinite(delay) ? "_RETRY_AFTER_SECONDS_" + delay : ""));
      }
      fail(stage + "_HTTP_" + (Number.isInteger(status) ? status : "UNKNOWN"));
    }
    if (response.url && sitePath(response.url) !== route) fail(stage + "_UNEXPECTED_REDIRECT");
    const contentType = response.headers && response.headers.get("content-type");
    if (contentType && !/^(?:text\/html|application\/xhtml\+xml)(?:;|$)/i.test(contentType)) fail(stage + "_NOT_HTML");
    let html;
    try { html = await response.text(); } catch (_) { fail(stage + "_READ_FAILED"); }
    if (typeof html !== "string" || !html.trim() || html.length > MAX_BODY) fail(stage + "_INVALID_BODY");
    const $ = require("cheerio").load(html);
    return { $, html, url: response.url || BASE + route };
  }

  async function page(path, stage) {
    return (await fetchPage(path, stage)).$;
  }

  function image(el) {
    for (const name of ["data-src", "data-lazy-src", "data-image", "src"]) {
      const raw = el.attr(name);
      const url = secureUrl(raw) || (sitePath(raw) ? BASE + sitePath(raw) : "");
      if (url) return url;
    }
    return undefined;
  }
  function episodeNumber(label) {
    const normalized = label.replace(/[٠-٩۰-۹]/g, digit => String("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹".indexOf(digit) % 10));
    const match = /(?:الحلقة|حلقة|الجزء|(?:episode|part|ep)\.?)\s*[:#-]?\s*(\d+(?:[.٫,]\d+)?)/i.exec(normalized);
    return match ? Number(match[1].replace(/[٫,]/, ".")) : undefined;
  }
  function cards(list, expectedType) {
    const items = [];
    list.each((_, card) => {
      const titleNode = card.find(".anime-card-title a").first();
      const slug = identity(titleNode.attr("href"), "anime");
      const title = clean(titleNode.text());
      const type = typeFor(card.find(".anime-card-type").first().text());
      if (!slug || !title || !type || (expectedType && type !== expectedType)) return;
      const badge = clean(card.find(".ep_num").first().text(), 45);
      const number = episodeNumber(badge);
      const item = { pluginId: ID, nativeId: type + ":" + slug, type, title, searchTitle: title,
        poster: image(card.find(".anime-card-poster img").first()) };
      if (number !== undefined) item.badges = [{ kind: "episode", text: "الحلقة " + number }];
      items.push({ item, number });
    });
    const byId = new Map();
    for (const row of items) {
      const previous = byId.get(row.item.nativeId);
      if (!previous || (row.number ?? -1) > (previous.number ?? -1)) byId.set(row.item.nativeId, row);
    }
    return Array.from(byId.values(), row => row.item);
  }

  function numberedRoute(value, first) {
    const route = sitePath(value);
    if (!route) return null;
    const [path, query = ""] = route.split("?");
    const parts = path.match(/^(.*\/)page\/([1-9]\d{0,3})\/?$/);
    const base = parts ? parts[1] : path;
    const fields = new Map();
    for (const part of query.split("&").filter(Boolean)) {
      const split = part.indexOf("=");
      const key = part.slice(0, split);
      if (split < 0 || !["s", "page", "paged"].includes(key) || fields.has(key)) return null;
      fields.set(key, decoded(part.slice(split + 1).replace(/\+/g, "%20")));
    }
    const index = parts ? parts[2] : fields.get("page") || fields.get("paged") || "1";
    if (!/^[1-9]\d{0,3}$/.test(index) || (fields.has("page") && fields.has("paged")) ||
        (parts && (fields.has("page") || fields.has("paged")))) return null;
    if (first) {
      const expected = numberedRoute(first);
      if (!expected || expected.base !== base || expected.search !== fields.get("s")) return null;
    }
    return { route, base, index: Number(index), search: fields.get("s") };
  }
  function cursorPath(first, cursor) {
    if (!cursor) return first;
    const parsed = numberedRoute(cursor, first);
    if (!parsed || parsed.index < 2) fail("INVALID_CURSOR");
    return parsed.route;
  }
  function nextPage($, first, current, selector) {
    const currentPage = numberedRoute(current, first);
    const next = numberedRoute($(selector || ".pagination a.next, .pagination a[rel=next]").first().attr("href"), first);
    const nextCursor = next && currentPage && next.index === currentPage.index + 1 ? next.route : null;
    return { nextCursor, hasMore: nextCursor !== null };
  }
  function catalogConfig(args) {
    const config = args && Object.hasOwn(CATALOGS, args.catalogId) && CATALOGS[args.catalogId];
    if (!config) fail("UNKNOWN_CATALOG");
    if ((args.type || args.contentType) && (args.type || args.contentType) !== config[0]) fail("CATALOG_TYPE_MISMATCH");
    return config;
  }
  function filterOptions($, type, filter) {
    const options = [];
    $(filter.selectors.map(selector => selector + " a[href]").join(", ")).each((_, link) => {
        const value = sitePath(link.attr("href"));
        const name = clean(link.text(), 100);
        const family = value.split("/")[1];
        if (!name || !filter.families.includes(family) || !/^\/[^/]+\/[^/?]+\/$/.test(value)) return;
        if (family === "anime-type" && (type === "movie" || typeFor(name) !== type)) return;
        options.push({ value, label: name });
    });
    return unique(options, option => option.value).slice(0, 500);
  }
  function filterDefinitions($, type) {
    return FILTERS.map(filter => {
      const options = filterOptions($, type, filter);
      return options.length ? { key: filter.key, label: filter.label, kind: "select",
        required: false, dynamic: true, options,
        discoverPresentation: { role: "exclusive" } } : null;
    }).filter(Boolean);
  }
  function selectedFilter(filters, definitions) {
    const selected = Object.entries(filters || {}).filter(([, value]) => value !== "");
    if (selected.length > 1) fail("FILTER_COMBINATION_UNSUPPORTED");
    if (!selected.length) return undefined;
    const [key, value] = selected[0];
    const definition = definitions.find(filter => filter.key === key);
    if (!definition || !definition.options.some(option => option.value === value)) fail("INVALID_FILTER");
    return value;
  }
  function listedItems($, type) {
    const grid = $(".anime-grid");
    if (!grid.length && !$("body.search-no-results").length) fail("UNRECOGNIZED_LIST");
    const rows = $(".anime-grid .anime-card-themex");
    const items = cards(rows);
    if (rows.length && !items.length) fail("UNRECOGNIZED_CARDS");
    return items.filter(item => item.type === type);
  }

  function currentSeasonRoute($) {
    let heading = "";
    $(".main-widget").each((_, widget) => {
      const title = clean(widget.find(".main-didget-head h1, .main-didget-head h3").first().text(), 140);
      if (!heading && /أنميات\s+موسم/.test(title)) heading = title.replace(/^أحدث\s+أنميات\s+موسم\s*/i, "");
    });
    let firstSeason = "";
    let exact = "";
    $(".anime-filter-options a[href]").each((_, link) => {
      const value = sitePath(link.attr("href"));
      if (value.split("/")[1] !== "anime-season") return;
      const name = clean(link.text(), 100);
      if (!name || !firstSeason) firstSeason = value;
      if (heading && name.toLowerCase() === heading.toLowerCase()) exact = value;
      if (!exact && heading && (heading.includes(name) || name.includes(heading))) exact = value;
    });
    return exact || firstSeason || LIST;
  }

  async function catalogPath(catalogId, config) {
    return config[3] === "current-season" ? currentSeasonRoute(await page("/", "HOME_ROUTE")) : config[1];
  }

  async function getHome() {
    const $ = await page("/", "HOME");
    const widgets = [];
    $(".main-widget").each((_, widget) => {
      const title = clean(widget.find(".main-didget-head h1, .main-didget-head h3").first().text(), 140);
      const group = HOME.find(row => row[2].test(title));
      if (group) widgets.push({ group, title, items: cards(widget.find(".anime-card-themex")) });
    });
    const sections = [];
    const seen = new Set();
    const add = (id, title, items, hasMore = true) => {
      const filtered = items.filter(item => {
        if (seen.has(item.nativeId)) return false;
        seen.add(item.nativeId);
        return true;
      }).slice(0, 100);
      if (filtered.length) sections.push({ id, title, items: filtered, hasMore });
    };
    const widget = id => widgets.find(row => row.group[0] === id || row.group[1] === id);
    const pinned = widget("pinned-series");
    if (pinned) {
      add("pinned-series", "الأنميات المثبتة", pinned.items.filter(item => item.type === "series"));
      add("pinned-movies", "الأفلام المثبتة", pinned.items.filter(item => item.type === "movie"));
    }
    const latestEpisodes = widget("latest-episodes");
    // A movie appearing in the episode widget is not an episode catalog item;
    // it is handled once by the dedicated movie listing below.
    if (latestEpisodes) add("latest-episodes", "أخر الحلقات المضافة",
      latestEpisodes.items.filter(item => item.type === "series"));
    const season = widget("current-season-series");
    if (season) {
      add("current-season-series", season.title, season.items.filter(item => item.type === "series"));
    }
    try {
      const action$ = await page(ACTION, "HOME_ACTION");
      add("action-series", "أنميات الأكشن", listedItems(action$, "series"), true);
    } catch (_) {}
    // The source homepage has no separate movie widget and can repeat a movie
    // in several sections. Build this row from the canonical movie archive and
    // deduplicate it against the rows already emitted above.
    try {
      const movie$ = await page(MOVIES, "HOME_MOVIES");
      add("latest-episode-movies", "أحدث الأفلام المضافة", listedItems(movie$, "movie"), true);
    } catch (_) {}
    const latest = widget("latest-series");
    if (latest) add("latest-series", "أحدث الأنميات", latest.items.filter(item => item.type === "series"));
    if (!sections.length) fail("UNRECOGNIZED_HOME");
    return { sections };
  }
  async function getCatalog(args) {
    const config = catalogConfig(args);
    const [type, , discover] = config;
    let first = await catalogPath(args.catalogId, config);
    if (Object.values(args.filters || {}).some(value => value !== "")) {
      if (!discover) fail("INVALID_FILTER");
      const definitions = filterDefinitions(await page(first, "FILTERS"), type);
      first = selectedFilter(args.filters, definitions);
    }
    const current = cursorPath(first, args.cursor);
    const $ = await page(current, "CATALOG");
    return { catalogId: args.catalogId, items: listedItems($, type), page: nextPage($, first, current) };
  }
  async function getCatalogFilters(args) {
    const config = catalogConfig(args);
    const [type, , discover] = config;
    if (!discover) return { catalogId: args.catalogId, filters: [] };
    const path = await catalogPath(args.catalogId, config);
    const definitions = filterDefinitions(await page(path, "FILTERS"), type);
    if (!definitions.length) fail("UNRECOGNIZED_FILTERS");
    selectedFilter(args.selectedFilters, definitions);
    return { catalogId: args.catalogId, filters: definitions };
  }
  async function search(args) {
    const query = clean(args && args.query, 200);
    if (!query) fail("SEARCH_QUERY_REQUIRED");
    const groupId = args.groupId;
    const type = groupId === "series" ? "series" : groupId === "movies" ? "movie" : "";
    if (!type) fail("UNKNOWN_SEARCH_GROUP");
    const first = "/?s=" + encodeURIComponent(query);
    const current = cursorPath(first, args.cursor);
    const $ = await page(current, "SEARCH");
    return { groupId, items: listedItems($, type), page: nextPage($, first, current) };
  }

  function episodeRows(links, fromCard) {
    const rows = [];
    links.each((_, element) => {
      const link = fromCard ? element.find(".ep_num a, .anime-card-poster a.overlay").first() : element;
      const slug = identity(link.attr("href"), "episode");
      if (!slug) return;
      const title = clean(link.text()) || clean(link.attr("aria-label")) || clean(slug.replace(/-/g, " "));
      const number = episodeNumber(title);
      const integer = Number.isSafeInteger(number) && number >= 0 && number <= 2147483647;
      rows.push({ sortNumber: number, episode: { pluginId: ID, nativeId: "episode:" + slug,
        title, season: integer ? 1 : undefined, episode: integer ? number : undefined } });
    });
    return unique(rows, row => row.episode.nativeId);
  }
  function knownExternalIds($) {
    const selectors = [
      ["mal", /^https:\/\/myanimelist\.net\/anime\/(\d+)(?:[/?#]|$)/i],
      ["imdb", /^https:\/\/(?:www\.)?imdb\.com\/title\/(tt\d+)(?:[/?#]|$)/i],
      ["tmdb", /^https:\/\/(?:www\.)?themoviedb\.org\/(movie|tv)\/(\d+)(?:[-/?#]|$)/i],
      ["anidb", /^https:\/\/anidb\.net\/anime\/(\d+)(?:[/?#]|$)/i]
    ];
    const ids = {};
    $(".anime-external-links a").each((_, link) => {
      for (const [key, pattern] of selectors) {
        const match = pattern.exec(link.attr("href") || "");
        if (match && !ids[key]) ids[key] = match[match.length - 1];
      }
    });
    return Object.keys(ids).length ? ids : undefined;
  }
  function orderEpisodes(rows) {
    return rows.sort((a, b) => (a.sortNumber ?? Infinity) - (b.sortNumber ?? Infinity)).map(row => row.episode);
  }
  async function details(id) {
    const $ = await page(id.path, "DETAILS");
    const title = clean($(".anime-details-title").first().text());
    const fields = new Map();
    $(".anime-info-container .anime-info").each((_, row) => {
      const label = clean(row.find("span").first().text(), 60);
      const value = clean(row.text(), 800).slice(label.length).trim();
      if (label && value) fields.set(label.replace(/:$/, "").trim(), value);
    });
    const type = typeFor(fields.get("نوع الأنمي"));
    if (!title || !type) fail("UNRECOGNIZED_DETAILS");
    // A previous plugin version could cache an ONA/TV title as movie.  The
    // site's detail page is authoritative: keep reading the real type instead
    // of rejecting the stale movie identity, then return the canonical native
    // id below so the app can migrate the cached item to series automatically.
    const genres = [];
    $(".anime-genres li a").each((_, link) => { const name = clean(link.text(), 70); if (name) genres.push(name); });
    const year = /\b(?:19|20)\d\d\b/.exec(fields.get("بداية العرض") || "");
    const runtime = /^(\d{1,3})\s*(?:دقيقة|دقائق|min)/i.exec(fields.get("مدة الحلقة") || "");
    const alternateTitles = unique(["الاسم العربي", "الاسم الإنجليزي", "أسماء أخرى", "الأسماء البديلة"]
      .map(label => clean(fields.get(label))).filter(name => name && name !== title), name => name);
    let rows = episodeRows($("#episodesList .anime-card-themex"), true);
    const next = nextPage($, id.path, id.path, "a.episodes-load-more, .episodes-pagination-holder a.next");
    if (next.hasMore && rows.length) {
      const first = readId(rows[0].episode.nativeId);
      const $$ = await page(first.path, "EPISODE_LIST");
      let parentMatches = false;
      $$("a[href]").each((_, link) => {
        if (identity(link.attr("href"), "anime") === id.slug && /^جميع حلقات/.test(clean(link.text()))) parentMatches = true;
      });
      if (!parentMatches) fail("EPISODE_LIST_PARENT_MISMATCH");
      const sidebar = episodeRows($$(".all-episodes-list li a"), false);
      const declared = Number(fields.get("عدد الحلقات"));
      const sidebarIds = new Set(sidebar.map(row => row.episode.nativeId));
      const homeIds = rows.every(row => sidebarIds.has(row.episode.nativeId));
      if (sidebar.length < rows.length || !homeIds || (declared > 0 && sidebar.length < declared)) fail("EPISODE_LIST_INCOMPLETE");
      rows = sidebar;
    } else if (next.hasMore) {
      fail("EPISODE_LIST_INCOMPLETE");
    }
    if (rows.length > MAX_EPISODES) fail("EPISODE_LIMIT");
    const episodes = orderEpisodes(rows);
    const item = { pluginId: ID, nativeId: type + ":" + id.slug, type, title, searchTitle: title, alternateTitles,
      poster: image($(".anime-thumbnail img").first()),
      description: clean($(".anime-story").first().text(), 6000) || undefined,
      year: year ? Number(year[0]) : undefined, runtime: runtime ? Number(runtime[1]) : undefined,
      genres: unique(genres, name => name), externalIds: knownExternalIds($),
      hasParentStreams: type === "movie" && episodes.length === 1 };
    return { item, episodes };
  }
  async function getDetails(args) {
    const id = readId(args && args.id);
    if (id.kind === "episode") fail("TITLE_ID_REQUIRED");
    const result = await details(id);
    if (result.item.hasParentStreams) result.episodes = [];
    return result;
  }

  function playbackTarget(raw) {
    const url = secureUrl(raw);
    const match = /^https:\/\/([^/?#]+)(\/[^?#]*)?(?:\?[^#]*)?$/i.exec(url);
    if (!match) return "";
    const host = match[1].toLowerCase();
    const path = match[2] || "/";
    if (/\.(zip|rar|7z|exe|pdf)$/i.test(path) || /\/(?:download|ads?)(?:\/|$)/i.test(path)) return "";
    return /\.(m3u8|mpd|mp4)$/i.test(path) || EMBED_HOSTS.some(domain => host === domain || host.endsWith("." + domain)) ? url : "";
  }

  function episodeId($, html) {
    const dataId = clean($("#ep-comments").first().attr("data-ep"), 32);
    if (/^\d+$/.test(dataId)) return dataId;
    const match = /\bepisodeId\s*=\s*["']?(\d{1,18})/.exec(html || "");
    return match ? match[1] : "";
  }

  function formEncode(value) {
    return encodeURIComponent(String(value)).replace(/%20/g, "+");
  }

  function watchEndpoint(pageUrl) {
    const cleanUrl = pageUrl.split("#")[0];
    const query = cleanUrl.indexOf("?");
    return (query < 0 ? cleanUrl : cleanUrl.slice(0, query)) + "?a4sl_media=1";
  }

  async function requestWatchMedia(result, row) {
    if (row.target) return row.target;
    if (!result.episodeId || !row.watchId) fail("WATCH_EPISODE_ID_MISSING");
    let response;
    try {
      response = await root.fetch(watchEndpoint(result.pageUrl), {
        method: "POST", redirect: "manual", timeoutMs: 12000, maxResponseBytes: 256 * 1024,
        headers: {
          Accept: "application/json",
          "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
          Origin: BASE,
          Referer: result.pageUrl,
          "X-Requested-With": "XMLHttpRequest"
        },
        body: "ep=" + formEncode(result.episodeId) + "&kind=watch&id=" + formEncode(row.watchId)
      });
    } catch (_) {
      fail("WATCH_RESOLVE_NETWORK");
    }
    if (!response || !response.ok) {
      const status = response && Number(response.status);
      if (status === 429) fail("WATCH_RESOLVE_HTTP_429");
      fail("WATCH_RESOLVE_HTTP_" + (Number.isInteger(status) ? status : "UNKNOWN"));
    }
    const contentType = response.headers && response.headers.get("content-type");
    if (contentType && !/application\/json(?:;|$)/i.test(contentType)) fail("WATCH_RESOLVE_NOT_JSON");
    let payload;
    try { payload = JSON.parse(await response.text()); } catch (_) { fail("WATCH_RESOLVE_INVALID_JSON"); }
    const target = payload && typeof payload.play === "string" ? playbackTarget(payload.play) : "";
    if (!target) fail("WATCH_RESOLVE_NO_PLAYABLE_LINK");
    return target;
  }

  async function watch(value) {
    const id = readId(value);
    let episode = id;
    if (id.kind === "series") fail("EPISODE_ID_REQUIRED");
    if (id.kind === "movie") {
      const result = await details(id);
      if (result.episodes.length !== 1) fail("MOVIE_PART_SELECTION_REQUIRED");
      episode = readId(result.episodes[0].nativeId);
    }
    const fetched = await fetchPage(episode.path, "WATCH");
    const $ = fetched.$;
    if (!$("#episode-servers").length) fail("WATCH_SERVER_LIST_UNRECOGNIZED");
    const parsedEpisodeId = episodeId($, fetched.html);
    const rows = [];
    $("#episode-servers li[data-watch]").each((_, row) => {
      // Anime4Up embeds two premium-only rows in the HTML even when the
      // visible public player shows only the five ordinary servers.  They
      // return premium-vps URLs and cannot be played by a normal account, so
      // never expose them as selectable Yume options.
      const classes = clean(row.attr("class"), 240).split(/\s+/).filter(Boolean);
      if (classes.includes("watch-server-premium")) return;
      const raw = clean(row.attr("data-watch"), 8192);
      const target = playbackTarget(raw);
      if (!raw) return;
      if (!target && secureUrl(raw)) return;
      const watchId = target ? undefined : raw.length <= 512 ? raw : undefined;
      if (!target && !watchId) return;
      const title = clean(row.find(".watch-server-name").first().text(), 70);
      const quality = clean(row.find(".quality").first().text(), 40);
      if (title) rows.push({ target, watchId, title, quality,
        key: JSON.stringify([title, quality, optionAddressKey(target || (BASE + "/watch/" + raw))]) });
    });
    if (!rows.length) fail("NO_SUPPORTED_WATCH_SERVERS");
    if (rows.some(row => row.watchId) && !parsedEpisodeId) fail("WATCH_EPISODE_ID_MISSING");
    return { episode, rows, episodeId: parsedEpisodeId, pageUrl: fetched.url };
  }
  async function getStreams(args) {
    const result = await watch(args && args.id);
    const options = result.rows.filter(row => result.rows.filter(other => other.key === row.key).length === 1);
    if (!options.length) fail("AMBIGUOUS_WATCH_OPTIONS");
    return { options: options.slice(0, 40).map(row => ({ pluginId: ID, nativeId: args.id,
      // Keep the canonical title and the compatibility aliases used by older
      // Yume clients.  This prevents the UI from replacing real server names
      // with generic labels such as "سيرفر 2".
      title: row.title, label: row.title, name: row.title,
      quality: row.quality || undefined, provider: "Anime4Up",
      token: JSON.stringify({ id: args.id, episode: result.episode.value, key: row.key, watchId: row.watchId }) })) };
  }
  function streamRows(payload, row, id, includeCookies) {
    const streams = payload && Array.isArray(payload.streams) ? payload.streams.slice(0, 40) : [];
    return streams.flatMap(source => {
      const type = clean(source && source.type, 20).toLowerCase();
      if (!Object.hasOwn(MEDIA, type) || !secureUrl(source.url)) return [];
      const headers = {};
      for (const [name, value] of Object.entries(source.headers || {})) {
        if (/^(user-agent|accept|accept-language|origin|referer)$/i.test(name) ||
            (includeCookies && /^cookie$/i.test(name))) {
          if (typeof value === "string" && value.length <= 8192 && !/[\r\n]/.test(value)) headers[name] = value;
        }
      }
      const subtitles = (Array.isArray(source.subtitles) ? source.subtitles : []).slice(0, 32).flatMap(subtitle => {
        if (!subtitle || !secureUrl(subtitle.url)) return [];
        const name = clean(subtitle.label || subtitle.name, 70);
        return [{ url: subtitle.url, language: clean(subtitle.language, 25) || name || "und", name: name || undefined }];
      });
      return [{ pluginId: ID, nativeId: id, url: source.url, type, title: row.title,
        provider: "Anime4Up", quality: clean(source.quality, 40) || row.quality || undefined,
        language: clean(source.language, 25) || undefined, headers, subtitles }];
    });
  }

  function urlHost(value) {
    const match = /^https:\/\/([^/?#]+)/i.exec(value || "");
    return match ? match[1].toLowerCase() : "";
  }
  function urlOrigin(value) {
    const match = /^https:\/\/([^/?#]+)/i.exec(value || "");
    return match ? "https://" + match[1] : "";
  }
  function absoluteMedia(raw, base) {
    const value = decodeEscaped(raw);
    if (!value) return "";
    if (/^https:\/\//i.test(value)) return secureUrl(value);
    if (value.startsWith("//")) return secureUrl("https:" + value);
    const origin = urlOrigin(base);
    if (!origin) return "";
    if (value.startsWith("/")) return secureUrl(origin + value);
    const prefix = (base || "").replace(/[?#].*$/, "").replace(/\/[^/]*$/, "/");
    return secureUrl(prefix + value) || secureUrl(origin + "/" + value);
  }
  function decodeEscaped(value) {
    return typeof value === "string" ? value.trim()
      .replace(/\\\//g, "/").replace(/\\u0026/gi, "&").replace(/&amp;/gi, "&") : "";
  }
  function base64Text(value) {
    try {
      const decoder = root.atob;
      if (typeof decoder !== "function") return "";
      const binary = decoder(value.replace(/\s+/g, ""));
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      return typeof root.TextDecoder === "function" ? new root.TextDecoder().decode(bytes) : binary;
    } catch (_) { return ""; }
  }
  function unpackPacker(html) {
    let output = typeof html === "string" ? html : "";
    const packed = /}\(\s*(['"])((?:\\.|[\s\S])*?)\1\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(['"])((?:\\.|[\s\S])*?)\5\.split\(\s*['"]\|['"]\s*\)/g;
    const alphabet = "0123456789abcdefghijklmnopqrstuvwxyz";
    const decodeQuoted = value => value.replace(/\\([\\'"{}])/g, "$1");
    const token = (number, radix) => {
      if (!Number.isInteger(number) || radix < 2 || radix > alphabet.length) return "";
      let result = "";
      do { result = alphabet[number % radix] + result; number = Math.floor(number / radix); } while (number > 0);
      return result;
    };
    let match;
    while ((match = packed.exec(html || ""))) {
      const source = decodeQuoted(match[2]);
      const radix = Number(match[3]);
      const count = Number(match[4]);
      const dictionary = decodeQuoted(match[6]).split("|");
      let unpacked = source;
      for (let index = count - 1; index >= 0; index--) {
        const word = token(index, radix);
        const replacement = dictionary[index];
        if (!word || !replacement) continue;
        unpacked = unpacked.replace(new RegExp("\\b" + word.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\$&") + "\\b", "g"), replacement);
      }
      output += "\n" + unpacked;
    }
    return output;
  }
  function qualityText(value, fallback) {
    const text = clean(value, 40) || clean(fallback, 40);
    const match = /(?:2160|1440|1080|720|480|360|240)\s*[pP]?/i.exec(text);
    return match ? match[0].replace(/\s+/g, "") : text || undefined;
  }
  function source(url, type, title, quality, headers, subtitles) {
    const target = secureUrl(url);
    if (!target || !Object.values(MEDIA).includes(type)) return null;
    return { url: target, type, title, quality: qualityText(quality), headers: headers || {}, subtitles: subtitles || [] };
  }
  function payloadOf(sources) {
    const seen = new Set();
    const streams = (sources || []).filter(Boolean).filter(item => {
      if (seen.has(item.url)) return false;
      seen.add(item.url);
      return true;
    });
    return streams.length ? { streams } : null;
  }
  async function externalRequest(url, options) {
    const target = secureUrl(url);
    if (!target) return null;
    const opts = options || {};
    try {
      const response = await root.fetch(target, {
        method: opts.method || "GET", redirect: "manual", timeoutMs: opts.timeoutMs || 12000,
        maxResponseBytes: opts.maxResponseBytes || 4 * 1024 * 1024,
        headers: opts.headers || {}, body: opts.body
      });
      if (!response || !response.ok) return null;
      const finalUrl = secureUrl(response.url || target);
      if (!finalUrl) return null;
      const text = await response.text();
      return typeof text === "string" ? { text, url: finalUrl, headers: response.headers } : null;
    } catch (_) { return null; }
  }
  async function hlsSources(url, referrer, title, quality, subtitles) {
    const target = secureUrl(url);
    if (!target) return null;
    const origin = urlOrigin(target);
    const headers = { "User-Agent": "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/137.0.0.0 Mobile Safari/537.36" };
    if (referrer) headers.Referer = referrer;
    if (origin) headers.Origin = origin;
    const response = await externalRequest(target, { headers, maxResponseBytes: 4 * 1024 * 1024 });
    if (!response) return payloadOf([source(target, "hls", title, quality, headers, subtitles)]);
    const lines = response.text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    const variants = [];
    for (let i = 0; i < lines.length; i++) {
      if (!/^#EXT-X-STREAM-INF:/i.test(lines[i])) continue;
      const resolution = /RESOLUTION=\d+x(\d+)/i.exec(lines[i]);
      const next = lines.slice(i + 1).find(line => line && !line.startsWith("#"));
      if (next) variants.push(source(absoluteMedia(next, target), "hls", title,
        resolution ? resolution[1] + "p" : quality, headers, subtitles));
    }
    return payloadOf(variants.length ? variants : [source(target, "hls", title, quality, headers, subtitles)]);
  }
  async function extractVnx(target, referrer) {
    const response = await externalRequest(target, { headers: { Referer: referrer || target } });
    if (!response) return null;
    const subtitles = Array.from(response.text.matchAll(/["']file["']\s*:\s*["']([^"']+\.vtt[^"']*)["']/gi))
      .map(match => ({ url: absoluteMedia(match[1], response.url), language: "ar", name: "Arabic" }))
      .filter(item => item.url);
    const match = /let\s+streamUrl\s*=\s*["']([^"']+)["']/i.exec(response.text);
    const streamUrl = match && absoluteMedia(match[1], response.url);
    if (!streamUrl) return null;
    return streamUrl.includes(".m3u8") || streamUrl.includes(".txt")
      ? hlsSources(streamUrl, response.url, "Anime4Up", undefined, subtitles)
      : payloadOf([source(streamUrl, "mp4", "Anime4Up", undefined, { Referer: response.url }, subtitles)]);
  }
  async function extractDood(target, referrer) {
    const host = urlOrigin(target);
    const id = /\/(?:e|d)\/([A-Za-z0-9]+)/i.exec(target);
    if (!host || !id) return null;
    const page = await externalRequest(host + "/e/" + id[1], { headers: { Referer: referrer || host + "/" } });
    if (!page) return null;
    const pass = /\/pass_md5\/[A-Za-z0-9/?=_-]+/i.exec(page.text);
    if (!pass) return null;
    const activeOrigin = urlOrigin(page.url) || host;
    const token = pass[0].split("/").pop();
    const base = await externalRequest(activeOrigin + pass[0], {
      headers: { Referer: page.url, "X-Requested-With": "XMLHttpRequest" }
    });
    if (!base || !/^https:\/\//i.test(base.text.trim())) return null;
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    let suffix = "";
    for (let i = 0; i < 10; i++) suffix += alphabet.charAt((Date.now() + i * 31) % alphabet.length);
    const finalUrl = base.text.trim() + suffix + "?token=" + encodeURIComponent(token) + "&expiry=" + Date.now();
    return payloadOf([source(finalUrl, "mp4", "DoodStream", "720p", { Referer: activeOrigin + "/" })]);
  }
  async function extractUqload(target, referrer) {
    const match = /uqload\.[a-z]+\/(?:e\/|embed-)?([A-Za-z0-9_-]{8,})(?:\.html)?/i.exec(target);
    if (!match) return null;
    const incoming = urlHost(target).replace(/^www\./, "");
    const domains = Array.from(new Set([incoming, "uqload.vc", "uqload.is", "uqload.net", "uqload.to"]));
    for (const domain of domains) {
      const embed = "https://" + domain + "/embed-" + match[1] + ".html";
      const response = await externalRequest(embed, { headers: { Referer: referrer || target } });
      if (!response) continue;
      const body = unpackPacker(response.text).replace(/\\\//g, "/");
      // Current Uqload embeds configure JWPlayer with an HLS master playlist
      // inside the unpacked script (sources:[{file:"...master.m3u8?..."}]).
      // The old extractor only looked for MP4 and therefore returned no
      // source even though the browser player had a valid 25-minute stream.
      const hls = Array.from(body.matchAll(/https?:\/\/[^"'<>\\\s]+\.m3u8(?:\?[^"'<>\\\s]*)?/gi))
        .map(item => secureUrl(item[0])).filter(Boolean)[0];
      if (hls) return hlsSources(hls, response.url, "Uqload", "1080p");
      const mp4 = /sources\s*:\s*\[\s*["'](https?:\/\/[^"']+\.mp4[^"']*)["']/i.exec(body);
      if (mp4) return payloadOf([source(mp4[1], "mp4", "Uqload", "1080p", { Referer: urlOrigin(response.url) + "/" })]);
      const sourceTag = /<source[^>]+src=["'](https?:\/\/[^"']+\.mp4[^"']*)["']/i.exec(body);
      if (sourceTag) return payloadOf([source(sourceTag[1], "mp4", "Uqload", "1080p", { Referer: urlOrigin(response.url) + "/" })]);
    }
    return null;
  }
  async function extractGenericPage(target, referrer, title) {
    const response = await externalRequest(target, { headers: { Referer: referrer || target } });
    if (!response) return null;
    const html = decodeEscaped(response.text);
    const pageOrigin = urlOrigin(response.url) || urlOrigin(target);
    const headers = { Referer: pageOrigin + "/" };
    const hls = Array.from(html.matchAll(/https?:\/\/[^\s"'<>\\]+\.(?:m3u8|txt)(?:\?[^\s"'<>\\]*)?/gi))
      .map(match => match[0]).filter(url => /(?:\.m3u8|\/hls\d*\/|\/master\.)/i.test(url));
    if (hls.length) return hlsSources(hls[0], response.url, title, undefined);
    const mp4 = /(?:["'](?:file|src)["']?\s*[:=]\s*["']|player\.src\(\s*\{[^}]*src\s*:\s*["'])((?:https?:)?\/\/[^"']+\.mp4[^"']*)/i.exec(html);
    if (mp4) return payloadOf([source(absoluteMedia(mp4[1], response.url), "mp4", title, "720p", headers)]);
    const raw = /MDCore\.wurl\s*=\s*["']([^"']+)["']/i.exec(html);
    if (raw) return payloadOf([source(absoluteMedia(raw[1], response.url), "mp4", title, "720p", headers)]);
    return null;
  }
  async function extractVoe(target, referrer) {
    const response = await externalRequest(/\/e\//i.test(target) ? target : target.replace(/\/([^/?#]+)(?:\?.*)?$/, "/e/$1"),
      { headers: { Referer: referrer || urlOrigin(target) + "/" } });
    if (!response) return null;
    const raw = /<script[^>]*type=["']application\/json["'][^>]*>\s*\[\s*"([^"]+)"/i.exec(response.text);
    if (raw) {
      let value = raw[1];
      for (const marker of ["@$", "^^", "~@", "%?", "*~", "!!", "#&"]) value = value.split(marker).join("");
      const rot = value.replace(/[A-Za-z]/g, char => {
        const code = char.charCodeAt(0), base = code < 91 ? 65 : 97;
        return String.fromCharCode(base + (code - base + 13) % 26);
      });
      const step1 = base64Text(rot);
      const shifted = Array.from(step1, char => String.fromCharCode(char.charCodeAt(0) - 3)).join("").split("").reverse().join("");
      const decoded = base64Text(shifted);
      try {
        const item = JSON.parse(decoded);
        const hls = secureUrl(item.source);
        const mp4 = secureUrl(item.direct_access_url);
        if (hls) return hlsSources(hls, response.url, "VOE", undefined);
        if (mp4) return payloadOf([source(mp4, "mp4", "VOE", "720p", { Referer: urlOrigin(response.url) + "/" })]);
      } catch (_) {}
    }
    const hls = /["']hls["']\s*:\s*["']([^"']+)["']/i.exec(response.text);
    return hls ? hlsSources(absoluteMedia(hls[1], response.url), response.url, "VOE") : null;
  }
  async function extractStreamTape(target, referrer) {
    const origin = urlOrigin(target);
    const code = /\/(?:e|v)\/([A-Za-z0-9_-]+)/i.exec(target);
    if (!origin || !code) return null;
    const response = await externalRequest(origin + "/e/" + code[1] + "/", { headers: { Referer: referrer || origin + "/" } });
    if (!response) return null;
    const match = /getElementById\(['"](?:robot|ideoo)link['"]\)\.innerHTML\s*=\s*['"]([^'"]+)['"]\s*\+\s*\(?['"]([^'"]+)['"]\)?(?:\.substring\((\d+)\))?/i.exec(response.text);
    if (!match) return null;
    let tail = match[2];
    const cut = Number(match[3]);
    if (Number.isInteger(cut) && cut >= 0 && cut <= tail.length) tail = tail.slice(cut);
    let finalUrl = match[1] + tail;
    if (finalUrl.startsWith("//")) finalUrl = "https:" + finalUrl;
    if (!finalUrl.includes("&stream=")) finalUrl += "&stream=1";
    return payloadOf([source(finalUrl, "mp4", "StreamTape", "720p", { Referer: origin + "/e/" + code[1] + "/" })]);
  }
  async function extractVk(target) {
    const response = await externalRequest(target, { headers: { Referer: "https://vk.ru/" } });
    if (!response) return null;
    const variants = [];
    for (const [field, quality] of [["url1080", "1080p"], ["url720", "720p"], ["url480", "480p"], ["url360", "360p"]]) {
      const match = new RegExp('"' + field + '\\s*"?\\s*:\\s*"([^"]+)"', "i").exec(decodeEscaped(response.text));
      if (match) variants.push(source(match[1], "mp4", "VK Video", quality, { Referer: "https://vk.ru/" }));
    }
    return payloadOf(variants);
  }
  async function extractMediaFire(target) {
    if (/\.(zip|rar|7z)(?:$|\?)/i.test(target)) return null;
    const response = await externalRequest(target, {});
    if (!response) return null;
    const scrambled = /data-scrambled-url=["']([^"']+)["']/i.exec(response.text);
    const decoded = scrambled && base64Text(scrambled[1]).trim();
    const direct = secureUrl(decoded) || ((/href=["'](https?:\/\/download\d*\.mediafire\.com\/[^"']+)["']/i.exec(response.text) || [])[1]);
    return direct ? payloadOf([source(direct, "mp4", "MediaFire", "1080p", { Referer: "https://www.mediafire.com/" })]) : null;
  }
  async function extractPixelDrain(target) {
    const match = /pixeldrain\.[^/]+\/(?:u|api\/file)\/([A-Za-z0-9_-]+)/i.exec(target);
    if (!match) return null;
    const origin = urlOrigin(target) || "https://pixeldrain.com";
    return payloadOf([source(origin + "/api/file/" + match[1], "mp4", "PixelDrain", "1080p", { Referer: origin + "/" })]);
  }
  async function extractFourShared(target) {
    const match = /4shared\.[^/]+\/(?:web\/embed\/file|embed|video|file|s)\/([A-Za-z0-9_-]+)/i.exec(target);
    if (!match) return null;
    const embed = "https://www.4shared.com/web/embed/file/" + match[1];
    const response = await externalRequest(embed, {});
    if (!response) return null;
    const direct = ((/<video[^>]+(?:src|data-src)=["']([^"']+)["']/i.exec(response.text) || [])[1]) ||
      ((/https?:\/\/dc\d+\.4shared\.com\/[^\s"'<>]+\.mp4[^\s"'<>]*/i.exec(response.text) || [])[0]);
    return direct ? payloadOf([source(absoluteMedia(direct, embed), "mp4", "4Shared", "720p", { Referer: embed })]) : null;
  }
  async function extractGoFile(target) {
    const contentId = target.replace(/\/$/, "").split("/").pop().split("?")[0];
    if (!contentId) return null;
    const account = await externalRequest("https://api.gofile.io/accounts", { method: "POST", headers: { "User-Agent": "Mozilla/5.0" }, body: "" });
    if (!account) return null;
    let token;
    try { token = JSON.parse(account.text).data.token; } catch (_) { return null; }
    if (typeof token !== "string" || !token) return null;
    const content = await externalRequest("https://api.gofile.io/contents/" + encodeURIComponent(contentId) + "?wt=4fd6sg89d7s6", {
      headers: { Authorization: "Bearer " + token, "X-Website-Token": "4fd6sg89d7s6" }
    });
    if (!content) return null;
    let children;
    try { children = JSON.parse(content.text).data.children; } catch (_) { return null; }
    const variants = [];
    for (const item of Object.values(children || {})) {
      if (!item || typeof item.link !== "string" || /\.(zip|rar|7z)(?:$|\?)/i.test(item.name || "")) continue;
      variants.push(source(item.link, "mp4", "GoFile", "1080p", { Referer: "https://gofile.io/", Cookie: "accountToken=" + token }));
    }
    return payloadOf(variants);
  }
  async function extractFireStream(target, referrer) {
    const match = /\/(?:e|d|v)\/([A-Za-z0-9_-]+)/i.exec(target);
    if (!match) return null;
    const origin = urlOrigin(target);
    const response = await externalRequest(origin + "/e/" + match[1], { headers: { Referer: referrer || origin + "/" } });
    if (!response) return null;
    const blob = (/<script[^>]*id=["']token-blob["'][^>]*>([\s\S]*?)<\/script>/i.exec(response.text) || [])[1];
    if (!blob) return null;
    const resolved = await externalRequest(origin + "/api/videos/" + match[1] + "/resolve", {
      method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json", Referer: response.url, Origin: origin },
      body: JSON.stringify({ blob: blob.trim() })
    });
    if (!resolved) return null;
    try {
      const json = JSON.parse(resolved.text);
      const variants = [];
      for (const [key, quality] of [["signedVideoUrl", "1080p"], ["signedVideoSdUrl", "480p"]]) {
        const link = secureUrl(json[key]);
        if (link) variants.push(link.includes(".m3u8") ? source(link, "hls", "FireStream", quality, { Referer: origin + "/" }) : source(link, "mp4", "FireStream", quality, { Referer: origin + "/" }));
      }
      return payloadOf(variants);
    } catch (_) { return null; }
  }
  async function extractVidara(target, referrer) {
    const match = /\/(?:e|d|v)\/([A-Za-z0-9_-]+)/i.exec(target);
    if (!match) return null;
    const origin = urlOrigin(target), code = match[1];
    const response = await externalRequest(origin + "/api/stream", {
      method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json", Referer: referrer || origin + "/e/" + code, Origin: origin },
      body: JSON.stringify({ filecode: code, device: "web", codecs: [] })
    });
    if (!response) return null;
    try {
      const json = JSON.parse(response.text), link = secureUrl(json.streaming_url);
      if (!link) return null;
      return link.includes(".m3u8") ? hlsSources(link, origin + "/", "Vidara") : payloadOf([source(link, "mp4", "Vidara", qualityText(json.title), { Referer: origin + "/" })]);
    } catch (_) { return null; }
  }
  async function extractMegabox(target, referrer, bridge, depth) {
    if ((depth || 0) > 1) return null;
    const page = await externalRequest(target, { headers: { Referer: referrer || target } });
    if (!page) return null;
    const raw = (/<script[^>]*data-page=["']app["'][^>]*>([\s\S]*?)<\/script>/i.exec(page.text) || [])[1] ||
      ((/<[^>]+id=["']app["'][^>]+data-page=["']([^"']+)["']/i.exec(page.text) || [])[1]);
    if (!raw) return null;
    let version, component = "files/mirror/video";
    try {
      const pageData = JSON.parse(raw.replace(/&quot;/g, '"'));
      version = pageData.version;
      if (typeof pageData.component === "string" && pageData.component) component = pageData.component;
    } catch (_) { return null; }
    const partial = await externalRequest(target, { headers: {
      "X-Inertia": "true", "X-Inertia-Partial-Component": component, "X-Inertia-Partial-Data": "streams",
      "X-Inertia-Version": version || "", "X-Requested-With": "XMLHttpRequest", Referer: target
    }});
    if (!partial) return null;
    let data;
    try { data = JSON.parse(partial.text).props.streams.data; } catch (_) { return null; }
    const mirrors = [];
    for (const quality of Array.isArray(data) ? data : []) {
      const resolution = quality && (quality.resolution || quality.label || "");
      const q = qualityText(resolution);
      for (const mirror of (quality && Array.isArray(quality.mirrors) ? quality.mirrors : [])) {
        const link = secureUrl(mirror && mirror.link);
        if (!link) continue;
        let result = typeof bridge === "function" ? await bridge(link, target, mirror.driver, q) : null;
        if (!result || !Array.isArray(result.streams) || !result.streams.length) result = await cloudstreamFallback(link, target, bridge, (depth || 0) + 1);
        if (result && Array.isArray(result.streams)) {
          for (const item of result.streams) if (!item.quality) item.quality = q;
          mirrors.push(...result.streams);
        }
      }
    }
    return payloadOf(mirrors);
  }
  async function cloudstreamFallback(target, referrer, bridge, depth) {
    const host = urlHost(target);
    const path = target.split("?")[0].toLowerCase();
    if (/\.(m3u8|mpd|mp4)$/i.test(path)) {
      const type = /\.mpd$/i.test(path) ? "dash" : /\.mp4$/i.test(path) ? "mp4" : "hls";
      return payloadOf([source(target, type, "Anime4Up", undefined, referrer ? { Referer: referrer } : {})]);
    }
    if (host.includes("megamax") || host.includes("share4max")) return extractMegabox(target, referrer, bridge, depth);
    if (host.includes("uqload")) return extractUqload(target, referrer);
    if (host.includes("dood") || host.includes("dsvplay") || host.includes("ds2play") || host.includes("doply") || host.includes("playmogo") || host.includes("myvidplay")) return extractDood(target, referrer);
    if (host.includes("voe.")) return extractVoe(target, referrer);
    if (host.includes("streamtape") || host.includes("shavetape")) return extractStreamTape(target, referrer);
    if (host.includes("vk.") || host.includes("vkvideo") || host.includes("odnoklassniki") || host === "ok.ru") return extractVk(target);
    if (host.includes("mediafire")) return extractMediaFire(target);
    if (host.includes("pixeldrain")) return extractPixelDrain(target);
    if (host.includes("4shared")) return extractFourShared(target);
    if (host.includes("gofile")) return extractGoFile(target);
    if (host.includes("firestream")) return extractFireStream(target, referrer);
    if (host.includes("vidara")) return extractVidara(target, referrer);
    if (host.includes("mp4upload")) return extractGenericPage(target, referrer, "Mp4Upload");
    if (host.includes("mixdrop")) return extractGenericPage(target, referrer, "MixDrop");
    if (host.includes("streamwish") || host.includes("wish") || host.includes("vidhide") || host.includes("filelions") ||
        host.includes("morencius") || host.includes("earnvids") || host.includes("vibuxer") || host.includes("streamhg") ||
        host.includes("hgcloud") || host.includes("hanerix") || host.includes("lulu") || host.includes("videoland") ||
        host.includes("updown") || host.includes("okstream") || host.includes("upstream") || host.includes("tuktuk") ||
        host.includes("lolololu") || host.includes("dotplay") || host.includes("videa")) {
      return extractGenericPage(target, referrer, host.split(".")[0]);
    }
    return extractVnx(target, referrer);
  }
  async function invokeCentral(url, referrer, serverName, qualityHint) {
    if (typeof root.__yume_extract_v1 !== "function") return null;
    try {
      const request = { scopeId: ID, url, referrer, timeoutMs: 18000, perAttemptTimeoutMs: 6000 };
      if (serverName) request.serverName = serverName;
      if (qualityHint) request.qualityHint = qualityHint;
      const raw = await root.__yume_extract_v1(JSON.stringify(request));
      return typeof raw === "string" ? JSON.parse(raw) : raw;
    } catch (_) { return null; }
  }
  async function resolveStreamOption(args) {
    const id = args && args.id;
    readId(id);
    let token;
    try { token = typeof args.token === "string" && args.token.length <= 1024 ? JSON.parse(args.token) : null; }
    catch (_) { fail("INVALID_OPTION"); }
    if (!token || token.id !== id || typeof token.key !== "string" || readId(token.episode).kind !== "episode") fail("INVALID_OPTION");
    const result = await watch(id);
    if (token.episode !== result.episode.value) fail("STALE_OPTION");
    const matches = result.rows.filter(row => row.key === token.key);
    if (matches.length !== 1) fail(matches.length ? "AMBIGUOUS_WATCH_OPTIONS" : "STALE_OPTION");
    const row = matches[0];
    const target = await requestWatchMedia(result, row);
    let payload = await invokeCentral(target, result.pageUrl, row.title, row.quality);
    let streams = streamRows(payload, row, id, false);
    if (!streams.length) {
      payload = await cloudstreamFallback(target, result.pageUrl, invokeCentral, 0);
      streams = streamRows(payload, row, id, true);
    }
    if (!streams.length) fail("NO_PLAYABLE_STREAM");
    return { streams };
  }

  root.module.exports = { getHome, getCatalog, getCatalogFilters, search, getDetails, getStreams, resolveStreamOption };
})(globalThis);
