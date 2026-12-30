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
  const FILTERS = [
    [[".anime-filter-options"], ["anime-category", "anime-genre", "anime-type", "anime-season"]],
    [[".e-alphabetical-filter", ".a-alphabetical-filter"], ["en-anime-letter", "ar-anime-letter"]]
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
    "ok.ru", "odnoklassniki.ru", "vk.com", "vk.ru", "vkvideo.ru", "uqload.com", "uqload.to", "uqload.vc",
    "playmogo.com", "4b.zby630s.shop", "megamax.me", "share4max.com", "mega.nz", "mega.co.nz",
    "voe.sx", "mp4upload.com", "doodstream.com", "dood.to", "dood.watch", "dood.so",
    "dood.wf", "dood.pm", "dood.yt", "dood.la", "dood.li", "dood.ws"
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
  function filterOptions($, type) {
    const options = [];
    for (const [selectors, families] of FILTERS) {
      $(selectors.map(selector => selector + " a[href]").join(", ")).each((_, link) => {
        const value = sitePath(link.attr("href"));
        const name = clean(link.text(), 100);
        const family = value.split("/")[1];
        if (!name || !families.includes(family) || !/^\/[^/]+\/[^/?]+\/$/.test(value)) return;
        if (family === "anime-type" && (type === "movie" || typeFor(name) !== type)) return;
        options.push({ value, label: name });
      });
    }
    return unique(options, option => option.value).slice(0, 500);
  }
  function selectedFilter(filters, options) {
    const selected = Object.entries(filters || {}).filter(([, value]) => value !== "");
    if (selected.length > 1) fail("FILTER_COMBINATION_UNSUPPORTED");
    if (!selected.length) return undefined;
    const [key, value] = selected[0];
    if (key !== "route" || !options.some(option => option.value === value)) fail("INVALID_FILTER");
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
      const options = filterOptions(await page(first, "FILTERS"), type);
      first = selectedFilter(args.filters, options);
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
    const options = filterOptions(await page(path, "FILTERS"), type);
    if (!options.length) fail("UNRECOGNIZED_FILTERS");
    selectedFilter(args.selectedFilters, options);
    // These links select separate WordPress archives. One choice keeps Yume's
    // Discover UI from combining routes the service never exposed together.
    return { catalogId: args.catalogId, filters: [{ key: "route", label: "التصفية", kind: "select",
      required: false, dynamic: true, options }] };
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
    if (type !== id.kind) fail("DETAILS_TYPE_MISMATCH");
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
    const item = { pluginId: ID, nativeId: id.value, type, title, searchTitle: title, alternateTitles,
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
      title: row.title, quality: row.quality || undefined, provider: "Anime4Up",
      token: JSON.stringify({ id: args.id, episode: result.episode.value, key: row.key, watchId: row.watchId }) })) };
  }
  function streamRows(payload, row, id) {
    const streams = payload && Array.isArray(payload.streams) ? payload.streams.slice(0, 40) : [];
    return streams.flatMap(source => {
      const type = clean(source && source.type, 20).toLowerCase();
      if (!Object.hasOwn(MEDIA, type) || !secureUrl(source.url)) return [];
      const headers = {};
      for (const [name, value] of Object.entries(source.headers || {})) {
        if (/^(user-agent|accept|accept-language|origin|referer)$/i.test(name) &&
            typeof value === "string" && value.length <= 8192 && !/[\r\n]/.test(value)) headers[name] = value;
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
  async function resolveStreamOption(args) {
    const id = args && args.id;
    readId(id);
    let token;
    try { token = typeof args.token === "string" && args.token.length <= 1024 ? JSON.parse(args.token) : null; }
    catch (_) { fail("INVALID_OPTION"); }
    if (!token || token.id !== id || typeof token.key !== "string" || readId(token.episode).kind !== "episode") fail("INVALID_OPTION");
    if (typeof root.__yume_extract_v1 !== "function") fail("EXTRACTOR_UNAVAILABLE");
    const result = await watch(id);
    if (token.episode !== result.episode.value) fail("STALE_OPTION");
    const matches = result.rows.filter(row => row.key === token.key);
    if (matches.length !== 1) fail(matches.length ? "AMBIGUOUS_WATCH_OPTIONS" : "STALE_OPTION");
    const row = matches[0];
    const target = await requestWatchMedia(result, row);
    let payload;
    try {
      const raw = await root.__yume_extract_v1(JSON.stringify({ scopeId: ID, url: target,
        referrer: result.pageUrl, timeoutMs: 18000, perAttemptTimeoutMs: 6000 }));
      payload = typeof raw === "string" ? JSON.parse(raw) : raw;
    } catch (_) { fail("EXTRACTION_FAILED"); }
    const streams = streamRows(payload, row, id);
    if (!streams.length) fail("NO_PLAYABLE_STREAM");
    return { streams };
  }

  root.module.exports = { getHome, getCatalog, getCatalogFilters, search, getDetails, getStreams, resolveStreamOption };
})(globalThis);
