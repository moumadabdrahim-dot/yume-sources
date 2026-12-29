(function (root) {
  "use strict";

  var ID = "witanime";
  var VERSION = "0.1.7";
  var BASE = "https://witanime.site";
  // WitAnime's edge rejects generic/empty clients on non-home routes. This is
  // a normal browser identification header, not an access token or a bypass.
  var USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36";
  var ACCEPT_LANGUAGE = "ar,en-US;q=0.9,en;q=0.8";
  var MAX_BODY = 1500000;
  var HOME = [
    ["popular-episodes", "series", "الأكثر مشاهدة", "الحلقات الأكثر مشاهدة"],
    ["latest-episodes", "series", "أحدث الحلقات"],
    ["latest-movies", "movie", "أحدث الأفلام"],
    ["popular-series", "series", "أكثر الأنميات مشاهدة"],
    ["popular-movies", "movie", "أكثر الأفلام مشاهدة"],
    ["season-highlights", "series", "أشهر أنميات الموسم"]
  ];
  var BROWSE = {
    "browse-series": { path: "/browse", type: "series" },
    "browse-movies": { path: "/movies", type: "movie" }
  };
  var EMBED_HOSTS = ["ok.ru", "m.ok.ru", "www.ok.ru", "odnoklassniki.ru", "mp4upload.com", "www.mp4upload.com", "mediafire.com", "www.mediafire.com", "app.videas.com", "app.videas.fr", "videa.hu", "mega.nz", "mega.co.nz", "my.mail.ru", "dotplay.net", "www.dotplay.net", "4shared.com", "www.4shared.com", "mid.yonaplay.net"];
  // WitAnime's watch page is a normal same-origin session: the page issues
  // anonymous cookies, then uses the CSRF token from that same page for the
  // sources/gate calls. Keep this jar in memory only; never put cookies or
  // CSRF values in a stream option token.
  var VOID = /^(?:area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/;
  var ENTITIES = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " " };

  function fail(code) { throw new Error("WITANIME_" + code); }
  function has(object, key) { return Object.prototype.hasOwnProperty.call(object, key); }
  function decode(value) {
    return String(value == null ? "" : value).replace(/&(#x[0-9a-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi, function (original, name) {
      name = name.toLowerCase();
      if (has(ENTITIES, name)) return ENTITIES[name];
      var code = name[1] === "x" ? parseInt(name.slice(2), 16) : Number(name.slice(1));
      return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : original;
    });
  }
  function clean(value, limit) {
    return decode(value).replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").replace(/\s+/g, " ").trim().slice(0, limit);
  }
  function https(value, base) {
    var url = String(value || "").trim();
    if (!url || url.length > 4096 || /[\u0000-\u0020\u007f\\]/.test(url)) return "";
    if (/^\/\//.test(url)) url = "https:" + url;
    else if (url[0] === "/") url = (base || BASE) + url;
    if (!/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:[/?#]|$)/i.test(url)) return "";
    return url;
  }
  function sitePath(url) {
    var absolute = https(url);
    return absolute === BASE ? "/" : absolute.indexOf(BASE + "/") === 0 ? absolute.slice(BASE.length) : "";
  }
  function route(value) {
    var path = sitePath(value).split(/[?#]/, 1)[0].replace(/\/$/, "");
    var match = /^\/(anime|movie)\/([a-z0-9][a-z0-9_-]{0,179})$/i.exec(path);
    if (match) return { slug: match[2], type: match[1] === "movie" ? "movie" : "series" };
    match = /^\/watch\/movie\/([a-z0-9][a-z0-9_-]{0,179})$/i.exec(path);
    if (match) return { slug: match[1], type: "movie", watch: path };
    match = /^\/watch\/([a-z0-9][a-z0-9_-]{0,179})\/([a-z0-9][a-z0-9._-]{0,59})$/i.exec(path);
    return match ? { slug: match[1], type: "series", episode: match[2], watch: path } : null;
  }
  function itemId(value) { return value.type + ":" + value.slug; }
  function inputId(value) {
    var id = typeof value === "string" ? value : "";
    var match = /^(series|movie):([a-z0-9][a-z0-9_-]{0,179})$/i.exec(id);
    if (match && (match[1] === "series" || match[1] === "movie")) {
      return { type: match[1], slug: match[2], path: "/" + (match[1] === "movie" ? "movie" : "anime") + "/" + match[2] };
    }
    match = /^episode:([a-z0-9][a-z0-9_-]{0,179})\/([a-z0-9][a-z0-9._-]{0,59})$/i.exec(id);
    if (match) return { type: "series", slug: match[1], watch: "/watch/" + match[1] + "/" + match[2] };
    fail("INVALID_ID");
  }

  // Small inert HTML reader. Script text is skipped as markup and JSON-LD is parsed as data.
  function document(html) {
    var nodes = [], stack = [], item;
    var tags = /<!--[\s\S]*?-->|<\/?[a-z][\w:-]*(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi;
    while ((item = tags.exec(html))) {
      var token = item[0], name = /^<\/?([\w:-]+)/.exec(token);
      if (!name) continue;
      name = name[1].toLowerCase();
      if (token[1] === "/") {
        for (var i = stack.length - 1; i >= 0; i--) {
          if (stack[i].tag !== name) continue;
          while (stack.length > i) stack.pop().end = item.index;
          break;
        }
        continue;
      }
      if (nodes.length >= 25000 || stack.length >= 96) fail("HTML_LIMIT");
      var attributes = Object.create(null), attr;
      var parts = /([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<=\x60>]+)))?/g;
      parts.lastIndex = name.length + 1;
      while ((attr = parts.exec(token))) {
        var key = attr[1].toLowerCase();
        if (!has(attributes, key)) attributes[key] = decode(attr[2] || attr[3] || attr[4] || "");
      }
      var node = { tag: name, a: attributes, start: tags.lastIndex, end: tags.lastIndex, parent: stack[stack.length - 1] || null, children: [] };
      if (node.parent) node.parent.children.push(node);
      nodes.push(node);
      if (/^(?:script|style|textarea)$/.test(name)) {
        var close = new RegExp("</" + name + "\\s*>", "gi");
        close.lastIndex = tags.lastIndex;
        var ending = close.exec(html);
        node.end = ending ? ending.index : html.length;
        tags.lastIndex = ending ? close.lastIndex : html.length;
      } else if (!VOID.test(name) && !/\/>$/.test(token)) {
        stack.push(node);
      }
    }
    while (stack.length) stack.pop().end = html.length;
    return { html: html, nodes: nodes, main: nodes.find(function (node) { return node.tag === "main"; }) };
  }
  function descendants(node) {
    var result = [], work = node.children.slice().reverse();
    while (work.length) {
      var current = work.pop();
      result.push(current);
      for (var i = current.children.length - 1; i >= 0; i--) work.push(current.children[i]);
    }
    return result;
  }
  function content(doc, node, limit) {
    if (!node) return "";
    return clean(doc.html.slice(node.start, node.end).replace(/<(?:script|style)\b[^>]*>[\s\S]*?<\/(?:script|style)>/gi, "").replace(/<[^>]*>/g, " "), limit);
  }
  function find(nodes, tag) { return nodes.find(function (n) { return n.tag === tag; }); }
  function insidePlayer(node, boundary) {
    for (var current = node.parent; current && current !== boundary; current = current.parent) {
      if (has(current.a, "data-player")) return true;
    }
    return false;
  }
  function cookieHeader(session) {
    session = session || Object.create(null);
    return Object.keys(session).map(function (key) {
      return key + "=" + session[key];
    }).join("; ");
  }
  function rememberCookies(response, session) {
    session = session || Object.create(null);
    if (!response || !response.headers || typeof response.headers.get !== "function") return;
    var raw = String(response.headers.get("set-cookie") || "");
    if (!raw) return;
    // FetchBridge exposes response headers as a bounded string. Cookie values
    // used by this site do not contain unquoted commas; split only at cookie
    // boundaries and retain the first name=value pair of each Set-Cookie.
    raw.split(/,\s*(?=[^;,\s]+=)/).forEach(function (part) {
      var pair = String(part).split(";", 1)[0], match = /^\s*([^=\s;]+)=([^;]*)$/.exec(pair);
      if (!match || /[\u0000-\u001f\u007f]/.test(match[2])) return;
      session[match[1]] = match[2];
    });
  }
  function requestUrl(value) {
    var raw = String(value || "");
    return /^https:\/\//i.test(raw) ? raw : BASE + (raw[0] === "/" ? raw : "/" + raw);
  }
  function resolveSameSiteUrl(value, baseUrl) {
    var raw = String(value || "").trim();
    if (!raw) return "";
    if (/^https:\/\//i.test(raw)) return https(raw);
    if (raw[0] === "/") return https(BASE + raw);
    var basePath = sitePath(baseUrl) || "/";
    var slash = basePath.lastIndexOf("/");
    var directory = slash >= 0 ? basePath.slice(0, slash + 1) : "/";
    return https(BASE + directory + raw.replace(/^\.\//, ""));
  }
  async function request(value, options, session) {
    options = options || {};
    session = session || Object.create(null);
    var headers = Object.assign({}, options.headers || {}), cookies = cookieHeader(session);
    var url = requestUrl(value);
    if (cookies && /^https:\/\/witanime\.site(?:\/|$)/i.test(url) && !Object.keys(headers).some(function (key) { return key.toLowerCase() === "cookie"; })) headers.Cookie = cookies;
    var next = Object.assign({}, options, { headers: headers });
    var response = await root.fetch(url, next);
    rememberCookies(response, session);
    return response;
  }
  // CloudStream's OkHttp client follows ordinary same-site redirects for the
  // watch document. FetchBridge exposes manual redirects to plugins, so follow
  // only bounded redirects that remain on witanime.site and keep the same
  // in-memory cookie jar. Never forward this session to a third-party host.
  async function requestSameSite(value, options, session) {
    var current = requestUrl(value);
    for (var hop = 0; hop < 4; hop++) {
      var response = await request(current, Object.assign({}, options || {}, { redirect: "manual" }), session);
      var status = Number(response && response.status);
      if (status < 300 || status >= 400) return response;
      var location = response && response.headers && typeof response.headers.get === "function" ?
        response.headers.get("location") : "";
      var target = resolveSameSiteUrl(location, current);
      if (!target || !sitePath(target)) fail("INVALID_REDIRECT");
      current = target;
    }
    fail("REDIRECT_LIMIT");
  }
  async function readPage(path, session) {
    var response;
    try {
      response = await request(path, {
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
          "Accept-Language": ACCEPT_LANGUAGE,
          "Upgrade-Insecure-Requests": "1",
          "Sec-Fetch-Dest": "document",
          "Sec-Fetch-Mode": "navigate",
          "Sec-Fetch-User": "?1",
          "Sec-Fetch-Site": "same-origin",
          Referer: BASE + "/"
        }, redirect: "manual", timeoutMs: 5500, maxResponseBytes: MAX_BODY
      }, session);
    } catch (_) { fail("NETWORK"); }
    if (!response || !response.ok) {
      var status = Number(response && response.status);
      fail(status >= 300 && status <= 599 ? "HTTP_" + status : "NETWORK");
    }
    if (response.url && !sitePath(response.url)) fail("INVALID_REDIRECT");
    var html;
    try { html = await response.text(); } catch (_) { fail("NETWORK"); }
    if (typeof html !== "string" || !html.trim() || html.length > MAX_BODY) fail("INVALID_BODY");
    var doc = document(html);
    if (!doc.main) fail("UNRECOGNIZED_PAGE");
    return doc;
  }

  function cards(doc, scope, type, watch) {
    var items = [], seen = Object.create(null), count = 0, matched = 0;
    for (var anchor of descendants(scope)) {
      if (anchor.tag !== "a") continue;
      var target = route(anchor.a.href);
      if (!target || (!watch && target.watch)) continue;
      count++;
      var id = itemId(target);
      if (target.type !== type || seen[id]) continue;
      matched++;
      var parts = descendants(anchor), heading = parts.find(function (n) { return /^h[2-5]$/.test(n.tag); });
      var images = parts.filter(function (n) { return n.tag === "img"; });
      var image = images.find(function (n) { return n.a.alt; }) || images[0];
      var inlineTitle = parts.find(function (n) { return n.tag === "span" && n.a.dir === "ltr"; });
      var title = content(doc, heading || inlineTitle, 180) || clean((image && image.a.alt) || anchor.a.title || anchor.a["aria-label"], 180);
      if (!title) continue;
      seen[id] = true;
      items.push({ pluginId: ID, nativeId: id, type: target.type, title: title, poster: image ? https(image.a["data-src"] || image.a.src) || undefined : undefined });
      if (items.length === 100) break;
    }
    if (matched && !items.length) fail("UNRECOGNIZED_CARDS");
    return { items: items, recognized: count };
  }
  function homeRows(doc) {
    var scopes = descendants(doc.main).filter(function (n) { return n.tag === "section" || n.tag === "aside"; });
    var sections = [];
    for (var row of HOME) {
      var scope = scopes.find(function (n) { return content(doc, find(descendants(n), "h2"), 160) === row[2]; });
      if (!scope) continue;
      var result = cards(doc, scope, row[1], row[0] === "popular-episodes" || row[0] === "latest-episodes");
      sections.push({ id: row[0], title: row[3] || row[2], items: result.items, hasMore: false });
    }
    if (!sections.length || !sections.some(function (section) { return section.items.length > 0; })) fail("UNRECOGNIZED_HOME");
    return sections;
  }
  async function getHome() { return { sections: homeRows(await readPage("/")) }; }

  function filterValue(value, key) {
    if (Array.isArray(value)) value = value.length ? value[0] : "";
    value = clean(value, 80);
    if (!value || !/^[a-z0-9][a-z0-9 _-]{0,79}$/i.test(value)) return "";
    if (key === "year" && !/^(?:19|20|21)[0-9]{2}$/.test(value)) return "";
    return value;
  }
  function catalogFilterQuery(filters, type) {
    filters = filters && typeof filters === "object" && !Array.isArray(filters) ? filters : {};
    var allowed = type === "series" ? ["genres", "status", "type", "year", "season", "studio", "source", "country", "version", "sort"] :
      ["genres", "year", "country", "version", "sort"];
    Object.keys(filters).forEach(function (key) { if (allowed.indexOf(key) < 0) fail("UNSUPPORTED_FILTER"); });
    var pairs = [];
    allowed.forEach(function (key) {
      var value = filterValue(filters[key], key); if (!value) return;
      pairs.push([key === "genres" ? "genres[]" : key, value]);
    });
    return pairs.length ? "?" + pairs.map(function (pair) { return encodeURIComponent(pair[0]) + "=" + encodeURIComponent(pair[1]); }).join("&") : "";
  }
  function queryPage(path) {
    var query = path.split("?", 2)[1] || "", page = 1, pairs = [];
    for (var part of query.split("&")) {
      if (!part) continue;
      var pieces = part.split("=", 2), key, value;
      try { key = decodeURIComponent(pieces[0] || ""); value = decodeURIComponent(pieces[1] || ""); }
      catch (_) { return null; }
      if (key === "page") { if (!/^[1-9][0-9]{0,4}$/.test(value)) return null; page = Number(value); }
      else pairs.push([key, value]);
    }
    return { page: page, pairs: pairs };
  }
  function browsePath(value, base) {
    var path = typeof value === "string" && /^\?/.test(value) ? base + value : sitePath(value);
    if (!path || (path !== base && path.indexOf(base + "?") !== 0 && path.indexOf(base + "/page/") !== 0)) return null;
    var parsed = queryPage(path);
    if (!parsed) return null;
    if (path.indexOf(base + "/page/") === 0) {
      var pageMatch = new RegExp("^" + base + "/page/([1-9][0-9]{0,4})/?$").exec(path);
      if (!pageMatch) return null;
      parsed.page = Number(pageMatch[1]);
    }
    return { path: path, page: parsed.page };
  }
  function filterOptions(doc, field) {
    var model = field === "sortBy" ? "sortBy" : (/^selected/.test(field) ? field : "selected" + field.charAt(0).toUpperCase() + field.slice(1));
    var nodes = doc.nodes.filter(function (node) {
      return node.tag === "input" && (node.a["wire:model"] || node.a["wire:model.live"] || "").replace(".live", "") === model;
    });
    var seen = Object.create(null), result = [];
    for (var node of nodes) {
      var value = clean(node.a.value, 80); if (!value || seen[value]) continue;
      var label = clean(node.a["data-genre-name"] || content(doc, node.parent, 100), 100) || value;
      seen[value] = true; result.push({ value: value, label: label });
      if (result.length === 400) break;
    }
    return result;
  }
  function nextPage(doc, base, current) {
    for (var anchor of doc.nodes) {
      if (anchor.tag !== "a" && anchor.tag !== "link") continue;
      if (!/(^|\s)next(\s|$)/i.test(anchor.a.rel || "") &&
          !/^(?:التالي|next(?: page)?)$/i.test(clean(anchor.a["aria-label"] || content(doc, anchor, 50), 50))) continue;
      var next = browsePath(anchor.a.href, base);
      if (next && next.page > current) return next.path;
    }
    return undefined;
  }
  function listItems(doc, type) {
    var result = cards(doc, doc.main, type, false);
    if (!result.recognized && !/(?:لا توجد نتائج|لم يتم العثور على|لا توجد أعمال|لا توجد أنميات|لا توجد أفلام|no results)/i.test(content(doc, doc.main, MAX_BODY))) {
      fail("UNRECOGNIZED_LIST");
    }
    return result.items;
  }
  function catalogType(id) {
    if (has(BROWSE, id)) return BROWSE[id].type;
    var row = HOME.find(function (value) { return value[0] === id; });
    if (!row) fail("UNKNOWN_CATALOG");
    return row[1];
  }
  async function getCatalog(args) {
    var id = args.catalogId, type = catalogType(id);
    if (args.type !== type) fail("CATALOG_TYPE");
    if (!has(BROWSE, id)) {
      if (args.filters && Object.keys(args.filters).length) fail("UNSUPPORTED_FILTERS");
      if (args.cursor) fail("INVALID_CURSOR");
      var row = (await getHome()).sections.find(function (section) { return section.id === id; });
      if (!row) fail("MISSING_HOME_SECTION");
      return { catalogId: id, items: row.items, page: { hasMore: false } };
    }
    var base = BROWSE[id].path, filterQuery = catalogFilterQuery(args.filters, type);
    var initial = base + filterQuery;
    var current = browsePath(args.cursor || initial, base);
    if (!current) fail("INVALID_CURSOR");
    if (!args.cursor && current.path !== initial) fail("INVALID_CURSOR");
    var doc = await readPage(current.path);
    var items = listItems(doc, type), next = nextPage(doc, base, current.page);
    return { catalogId: id, items: items, page: { hasMore: Boolean(next), nextCursor: next } };
  }
  async function getCatalogFilters(args) {
    var type = catalogType(args.catalogId), base = BROWSE[args.catalogId] && BROWSE[args.catalogId].path;
    if (!base) return { catalogId: args.catalogId, filters: [] };
    var doc = await readPage(base), model = type === "series" ? {
      selectedGenres: ["genres", "التصنيف", 10, "genre"], selectedStatus: ["status", "الحالة", 20],
      selectedType: ["type", "النوع", 30], selectedYear: ["year", "السنة", 40],
      selectedSeason: ["season", "الموسم", 50], selectedStudio: ["studio", "الاستوديو", 60],
      selectedSource: ["source", "المصدر", 70], selectedCountry: ["country", "الدولة", 80],
      selectedVersion: ["version", "النسخة", 90], sortBy: ["sort", "الترتيب", 100]
    } : {
      selectedGenres: ["genres", "التصنيف", 10, "genre"], selectedYear: ["year", "السنة", 20],
      selectedCountry: ["country", "الدولة", 30], selectedVersion: ["version", "النسخة", 40], sortBy: ["sort", "الترتيب", 50]
    };
    var filters = [];
    Object.keys(model).forEach(function (field) {
      var spec = model[field], options = filterOptions(doc, field);
      if (!options.length) return;
      var definition = { key: spec[0], kind: "select", label: spec[1], required: false, dynamic: true,
        dependsOn: [], options: options, discoverPresentation: { priority: spec[2] } };
      if (spec[3]) definition.discoverPresentation.role = spec[3];
      filters.push(definition);
    });
    return { catalogId: args.catalogId, filters: filters };
  }
  async function search(args) {
    var group = args.groupId;
    if (group !== "series" && group !== "movies") fail("UNKNOWN_SEARCH_GROUP");
    if (args.cursor) fail("INVALID_CURSOR");
    var query = String(args.query || "").trim();
    if (query.length > 200) fail("QUERY_LIMIT");
    var items = query ? listItems(await readPage("/search?q=" + encodeURIComponent(query)), group === "movies" ? "movie" : "series") : [];
    return { groupId: group, items: items, page: { hasMore: false } };
  }

  function meta(doc, name) {
    var tag = doc.nodes.find(function (n) { return n.tag === "meta" && (n.a.property === name || n.a.name === name); });
    return tag && tag.a.content;
  }
  function schema(doc, target) {
    var kind = target.type === "movie" ? ["Movie"] : ["TVSeries", "TVSeason"];
    var candidates = [];
    for (var node of doc.nodes) {
      if (node.tag !== "script" || node.a.type !== "application/ld+json" || node.end - node.start > 100000) continue;
      var data;
      try { data = JSON.parse(doc.html.slice(node.start, node.end)); } catch (_) { continue; }
      if (Array.isArray(data)) candidates = candidates.concat(data.slice(0, 30));
      else if (data && Array.isArray(data["@graph"])) candidates = candidates.concat(data["@graph"].slice(0, 30));
      else candidates.push(data);
    }
    var matching = [], unbound = [];
    for (var obj of candidates) {
      if (!obj || ![].concat(obj["@type"] || []).some(function (t) { return kind.indexOf(t) >= 0; })) continue;
      var address = obj.url || obj.mainEntityOfPage;
      if (address && typeof address === "object") address = address["@id"];
      if (!address) { unbound.push(obj); continue; }
      var ref = route(address);
      if (ref && ref.type === target.type && ref.slug === target.slug && !ref.watch) matching.push(obj);
    }
    if (matching.length === 1) return matching[0];
    return !matching.length && unbound.length === 1 ? unbound[0] : {};
  }
  function artwork(value) {
    if (Array.isArray(value)) value = value[0];
    if (value && typeof value === "object") value = value.contentUrl || value.url;
    return typeof value === "string" ? https(value) || undefined : undefined;
  }
  function distinctTexts(values, limit, length) {
    var seen = Object.create(null), output = [];
    for (var value of values) {
      if (typeof value !== "string") continue;
      var label = clean(value, length);
      if (label && !seen[label.toLowerCase()]) { seen[label.toLowerCase()] = true; output.push(label); }
      if (output.length === limit) break;
    }
    return output;
  }
  function linkedIds(data, nodes, type) {
    var ids = {}, candidates = { imdb: [], tmdb: [], mal: [], anidb: [] }, urls = [].concat(data.sameAs || []);
    for (var n of nodes) if (n.a.itemprop === "sameAs" && n.a.href) urls.push(n.a.href);
    for (var url of urls.slice(0, 40)) {
      if (typeof url !== "string") continue;
      var m = /^https:\/\/(?:www\.)?imdb\.com\/title\/(tt[0-9]+)\/?(?:[?#].*)?$/i.exec(url);
      if (m) candidates.imdb.push(m[1]);
      m = /^https:\/\/(?:www\.)?themoviedb\.org\/(movie|tv)\/([0-9]+)(?:-[^/?#]+)?\/?(?:[?#].*)?$/i.exec(url);
      if (m && m[1] === (type === "movie" ? "movie" : "tv")) candidates.tmdb.push(m[2]);
      m = /^https:\/\/(?:www\.)?myanimelist\.net\/anime\/([0-9]+)(?:\/[^?#]*)?(?:[?#].*)?$/i.exec(url);
      if (m) candidates.mal.push(m[1]);
      m = /^https:\/\/(?:www\.)?anidb\.net\/anime\/([0-9]+)\/?(?:[?#].*)?$/i.exec(url);
      if (m) candidates.anidb.push(m[1]);
    }
    for (var key of Object.keys(candidates)) {
      var values = candidates[key];
      if (values.length && values.every(function (value) { return value === values[0]; })) ids[key] = values[0];
    }
    return Object.keys(ids).length ? ids : undefined;
  }
  function positiveInteger(value) {
    return /^[1-9][0-9]{0,8}$/.test(String(value || "")) ? Number(value) : undefined;
  }
  function episodeRows(doc, nodes, target) {
    var result = [], seen = Object.create(null);
    var scopes = nodes.filter(function (n) { return has(n.a, "data-episode-list"); });
    var anchors = scopes.length ? scopes.flatMap(descendants) : nodes;
    for (var anchor of anchors) {
      if (anchor.tag !== "a") continue;
      var ep = route(anchor.a.href);
      if (!ep || !ep.episode || ep.slug !== target.slug || seen[ep.episode]) continue;
      seen[ep.episode] = true;
      var number = anchor.a["data-episode"] || ep.episode, season;
      for (var current = anchor; current; current = current.parent) {
        season = positiveInteger(current.a["data-season"]);
        if (season || current === doc.main) break;
      }
      var title = clean(anchor.a.title, 180) || content(doc, anchor, 180) || (/^\d+(?:\.\d+)?$/.test(number) ? "الحلقة " + number : ep.episode);
      var children = descendants(anchor), image = find(children, "img"), time = find(children, "time");
      result.push({ order: result.length, numeric: /^\d+(?:\.\d+)?$/.test(number) ? Number(number) : null, row: {
        pluginId: ID, nativeId: "episode:" + ep.slug + "/" + ep.episode, title: title,
        episode: positiveInteger(number), season: season, thumbnail: image ? artwork(image.a["data-src"] || image.a.src) : undefined,
        released: time && /^\d{4}-\d{2}-\d{2}(?:T|$)/.test(time.a.datetime || "") ? time.a.datetime : undefined
      } });
      if (result.length === 3000) break;
    }
    result.sort(function (a, b) {
      return (a.row.season || 0) - (b.row.season || 0) ||
        (a.numeric === null ? Infinity : a.numeric) - (b.numeric === null ? Infinity : b.numeric) || a.order - b.order;
    });
    return result.map(function (item) { return item.row; });
  }
  function movieWatch(nodes, target) {
    for (var anchor of nodes) {
      if (anchor.tag !== "a") continue;
      var match = route(anchor.a.href);
      if (match && match.watch && match.type === "movie" && match.slug === target.slug) return match.watch;
    }
    return "";
  }
  async function getDetails(args) {
    var target = inputId(args.id);
    if (!target.path) fail("TITLE_REQUIRED");
    var doc = await readPage(target.path), nodes = descendants(doc.main), data = schema(doc, target);
    var canonical = doc.nodes.find(function (n) { return n.tag === "link" && n.a.rel === "canonical"; });
    if (canonical && sitePath(canonical.a.href).replace(/\/$/, "") !== target.path) fail("DETAILS_ID_MISMATCH");
    var title = clean(data.name, 180) || content(doc, find(nodes, "h1"), 180) || clean(meta(doc, "og:title"), 180);
    if (!title) fail("UNRECOGNIZED_DETAILS");
    var alternate = distinctTexts([].concat(data.alternateName || []).concat(nodes.filter(function (n) {
      return n.a.itemprop === "alternateName";
    }).map(function (n) { return n.a.content || content(doc, n, 180); })), 16, 180)
      .filter(function (name) { return name.toLowerCase() !== title.toLowerCase(); });
    var genres = [].concat(data.genre || []);
    for (var n of nodes) if (n.a.itemprop === "genre" || (n.tag === "a" && /^\S*[?&]genre=/.test(n.a.href || ""))) genres.push(content(doc, n, 80));
    var poster = nodes.find(function (n) { return n.tag === "img" && /\/posters\//.test(n.a.src || ""); });
    var banner = nodes.find(function (n) { return n.tag === "img" && /\/banners\//.test(n.a.src || ""); });
    var synopsis = nodes.find(function (n) { return n.tag === "p" && /(^|\s)leading-relaxed(\s|$)/.test(n.a.class || ""); });
    var year = /^(19\d{2}|20\d{2}|21\d{2})(?:-|$)/.exec(String(data.datePublished || data.startDate || ""));
    var duration = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:\d+S)?$/i.exec(String(data.duration || ""));
    var runtime = duration && (Number(duration[1] || 0) * 60 + Number(duration[2] || 0));
    var rating = Number(data.aggregateRating && data.aggregateRating.ratingValue);
    return {
      item: {
        pluginId: ID, nativeId: args.id, type: target.type, title: title, alternateTitles: alternate,
        originalTitle: clean(data.originalName, 180) || undefined,
        searchTitle: alternate.find(function (name) { return /[a-z]/i.test(name); }) || title,
        poster: artwork(poster && poster.a.src) || artwork(data.image) || artwork(meta(doc, "og:image")),
        backdrop: artwork(banner && banner.a.src),
        logo: artwork(data.logo),
        description: clean(data.description || content(doc, synopsis, 4000) || meta(doc, "description") || meta(doc, "og:description"), 4000) || undefined,
        genres: distinctTexts(genres, 24, 80), year: year ? Number(year[1]) : undefined,
        rating: rating > 0 && rating <= 10 ? rating : undefined, runtime: runtime > 0 && runtime <= 1440 ? runtime : undefined,
        externalIds: linkedIds(data, nodes, target.type), hasParentStreams: target.type === "movie" && Boolean(movieWatch(nodes, target))
      },
      episodes: target.type === "series" ? episodeRows(doc, nodes, target) : []
    };
  }

  function mediaType(url, mime) {
    var path = url.split(/[?#]/, 1)[0].toLowerCase();
    if (/\.(?:rar|zip|7z|html?|php|pdf|exe|apk|torrent)$/.test(path)) return "";
    if (/\.m3u8$/.test(path) || /^(?:application\/(?:x-mpegurl|vnd\.apple\.mpegurl)|audio\/mpegurl)$/i.test(mime || "")) return "hls";
    if (/\.mpd$/.test(path) || /^application\/dash\+xml$/i.test(mime || "")) return "dash";
    if (/\.mp4$/.test(path) || /^video\/mp4$/i.test(mime || "")) return "mp4";
    if (/\.webm$/.test(path) || /^video\/webm$/i.test(mime || "")) return "webm";
    return "";
  }
  function subtitle(value, title, language) {
    var url = https(value);
    return /\.(?:vtt|srt|ass|ssa|ttml)(?:[?#]|$)/i.test(url) ?
      { url: url, name: clean(title, 80) || undefined, language: clean(language, 20) || "und" } : null;
  }
  async function verifyMedia(row, referrer) {
    var response;
    var headers = { "User-Agent": USER_AGENT };
    if (referrer) headers.Referer = referrer;
    try {
      response = await root.fetch(row.url, {
        method: "HEAD", redirect: "manual", timeoutMs: 5000, maxResponseBytes: 1024,
        headers: headers
      });
    } catch (_) { fail("MEDIA_NETWORK"); }
    if (!response || !response.ok) {
      var status = Number(response && response.status);
      fail(status >= 300 && status <= 599 ? "MEDIA_HTTP_" + status : "MEDIA_UNAVAILABLE");
    }
    var mime = response.headers && typeof response.headers.get === "function" ?
      String(response.headers.get("content-type") || "").split(";", 1)[0].trim().toLowerCase() : "";
    var expected = {
      mp4: ["video/mp4"],
      hls: ["application/vnd.apple.mpegurl", "application/x-mpegurl", "audio/mpegurl"],
      dash: ["application/dash+xml"],
      webm: ["video/webm"]
    };
    if (expected[row.type].indexOf(mime) < 0) fail("INVALID_MEDIA_TYPE");
  }
  async function readWatchPage(path, session) {
    var response;
    try {
      response = await requestSameSite(path, {
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
          "Accept-Language": ACCEPT_LANGUAGE,
          "Upgrade-Insecure-Requests": "1",
          "Sec-Fetch-Dest": "document",
          "Sec-Fetch-Mode": "navigate",
          "Sec-Fetch-User": "?1",
          "Sec-Fetch-Site": "same-origin",
          Referer: BASE + "/"
        },
        redirect: "manual", timeoutMs: 5500, maxResponseBytes: MAX_BODY
      }, session);
    } catch (_) { fail("NETWORK"); }
    if (!response || !response.ok) {
      var status = Number(response && response.status);
      fail(status >= 300 && status <= 599 ? "HTTP_" + status : "NETWORK");
    }
    if (response.url && !sitePath(response.url)) fail("INVALID_REDIRECT");
    var finalPath = response.url && sitePath(response.url) || path;
    finalPath = finalPath.split(/[?#]/, 1)[0].replace(/\/$/, "") || "/";
    if (finalPath.indexOf("/watch/") !== 0) fail("INVALID_WATCH_REDIRECT");
    var html;
    try { html = await response.text(); } catch (_) { fail("NETWORK"); }
    if (typeof html !== "string" || !html.trim() || html.length > MAX_BODY) fail("INVALID_BODY");
    var doc = document(html);
    var csrfNode = doc.nodes.find(function (node) { return node.tag === "meta" && node.a.name === "csrf-token"; });
    var csrf = csrfNode && csrfNode.a.content || "";
    var sourceMatch = /sourcesUrl\s*:\s*["']([^"']+)/i.exec(html);
    var configuredSources = "";
    var configNode = doc.nodes.find(function (node) { return node.a && node.a["data-watch-config"]; });
    if (configNode) {
      var configRaw = decode(configNode.a["data-watch-config"]);
      var config;
      try { config = JSON.parse(configRaw); } catch (_) { config = null; }
      if (config && typeof config.sourcesUrl === "string") configuredSources = config.sourcesUrl;
    }
    // A watch document is not required to contain a semantic <main>. The
    // reference provider accepts the page when it has the CSRF/watch config;
    // requiring <main> here discarded valid source manifests for some titles.
    if (!doc.main && !csrf && !sourceMatch && !configuredSources) fail("UNRECOGNIZED_PAGE");
    var sourceValue = sourceMatch ? sourceMatch[1] : configuredSources;
    if (!sourceValue) sourceValue = finalPath + "/sources";
    sourceValue = decode(sourceValue).replace(/\\\//g, "/");
    var sourcesUrl = resolveSameSiteUrl(sourceValue, finalPath);
    if (!sourcesUrl || !sitePath(sourcesUrl)) fail("INVALID_SOURCES_URL");
    return {
      path: finalPath,
      doc: doc,
      csrf: csrf,
      sourcesUrl: sourcesUrl
    };
  }
  function parseWatchSourcesPayload(payload) {
    var result = [], seen = Object.create(null);
    var ambiguousBuckets = Object.create(null);
    function collect(group, kind, defaultVersion) {
      if (!group || typeof group !== "object") return;
      function add(item, qualityKey, versionHint) {
        if (!item || typeof item !== "object" || Array.isArray(item)) return;
        // Some response variants put a typed source in a generic `sources`
        // array.  The response type is authoritative; never reinterpret a
        // download item as a playback player based on its label or host.
        var sourceType = clean(item.type || item.sourceType || item.category, 20).toLowerCase();
        if (sourceType === "download" || sourceType === "downloads") return;
        var token = clean(item.token || item.sourceToken, 4096);
        if (!token) return;
        var provider = clean(item.provider || item.host || item.server || item.source || item.label || item.name, 80);
        var explicitId = clean(item.id || item.serverId || item.sourceId || item.providerId, 80);
        var name = clean(item.label || item.name || provider, 80) || "سيرفر";
        var version = clean(item.version || item.kind || versionHint || defaultVersion || "sub", 20) || "sub";
        var language = clean(item.lang || item.language || (version === "dub" ? "ar" : "jp"), 20) || undefined;
        var quality = clean(item.quality || item.resolution || item.qualityLabel || qualityKey, 35) || undefined;
        // The service rotates the gate token between otherwise identical
        // sources responses. Keep the option identity descriptive and stable;
        // only the current response token is used for stream-source.
        provider = provider || name;
        var baseKey = JSON.stringify(["gate", kind, provider.toLowerCase(), version, language || "", quality || ""]);
        var bucket = ambiguousBuckets[baseKey] || [];
        if (explicitId) {
          var explicitKey = JSON.stringify([baseKey, "id", explicitId.toLowerCase()]);
          if (seen[explicitKey]) return;
          seen[explicitKey] = true;
          bucket = [];
        } else {
          var occurrence = bucket.length;
          bucket.forEach(function (previous, index) {
            previous.ambiguous = true;
            previous.displayName = previous.name + " (" + (index + 1) + ")";
          });
          var key = JSON.stringify([baseKey, "ambiguous", occurrence]);
          seen[key] = true;
        }
        var row = {
          mode: "gate", kind: kind, token: token, name: name, displayName: name,
          quality: quality, language: language, version: version,
          key: explicitId ? JSON.stringify([baseKey, "id", explicitId.toLowerCase()]) : key,
          ambiguous: false, baseKey: baseKey
        };
        if (!explicitId) {
          bucket.push(row);
          ambiguousBuckets[baseKey] = bucket;
          if (bucket.length > 1) {
            row.ambiguous = true;
            row.displayName = row.name + " (" + bucket.length + ")";
          }
        }
        result.push(row);
      }
      if (Array.isArray(group)) {
        group.forEach(function (item) { add(item, undefined, defaultVersion); });
        return;
      }
      Object.keys(group).forEach(function (qualityKey) {
        var value = group[qualityKey];
        if (Array.isArray(value)) value.forEach(function (item) { add(item, qualityKey, defaultVersion); });
        else if (value && typeof value === "object") add(value, qualityKey, defaultVersion);
      });
    }
    // Only `players` are playback choices.  `downloads` are a separate
    // product flow and must never be exposed as stream options (their
    // tokens use a different endpoint and cannot be resolved by the player).
    collect(payload && payload.players, "stream", "sub");
    var versions = payload && payload.versions;
    if (versions && typeof versions === "object" && !Array.isArray(versions)) {
      Object.keys(versions).forEach(function (version) {
        var group = versions[version];
        if (!group || typeof group !== "object") return;
        if (group.players || group.downloads) {
          collect(group.players, "stream", version);
        } else {
          collect(group, "stream", version);
        }
      });
    } else if (Array.isArray(versions)) {
      versions.forEach(function (group) {
        if (!group || typeof group !== "object") return;
        var version = clean(group.version || group.name, 20) || "sub";
        if (group.players || group.downloads) {
          // A version may contain both playback and download groups.  Never
          // pass the whole version object to collect: that would reinterpret
          // a download-only group as a player list.
          collect(group.players, "stream", version);
        } else {
          collect(group.sources || group, "stream", version);
        }
      });
    }
    return result.slice(0, 32);
  }
  async function watchGateSources(path, page, session) {
    // Reuse the page/CSRF/session that was already fetched by watchSources.
    // Fetching the watch page a second time can rotate the anonymous session
    // or trigger an edge challenge before the sources POST.
    page = page || await readWatchPage(path);
    if (!page.sourcesUrl) return null;
    var response;
    try {
      response = await request(page.sourcesUrl, {
        method: "POST", body: "", redirect: "manual", timeoutMs: 7000, maxResponseBytes: 512000,
        headers: {
          "User-Agent": USER_AGENT, Accept: "application/json", "X-CSRF-TOKEN": page.csrf,
          "Accept-Language": ACCEPT_LANGUAGE, "Cache-Control": "no-cache", Pragma: "no-cache",
          Origin: BASE, Referer: BASE + path, "Sec-Fetch-Site": "same-origin",
          "Sec-Fetch-Mode": "cors", "Sec-Fetch-Dest": "empty"
        }
      }, session);
    } catch (_) { fail("SOURCES_NETWORK"); }
    if (!response || !response.ok) {
      var status = Number(response && response.status);
      fail(status >= 300 && status <= 599 ? "SOURCES_HTTP_" + status : "SOURCES_UNAVAILABLE");
    }
    var raw;
    try { raw = await response.text(); } catch (_) { fail("SOURCES_NETWORK"); }
    var payload;
    try { payload = JSON.parse(raw); } catch (_) { fail("SOURCES_INVALID_JSON"); }
    var rows = parseWatchSourcesPayload(payload);
    if (!rows.length) fail("SOURCES_EMPTY");
    return { path: path, mode: "gate", rows: rows };
  }
  function absoluteWatchUrl(value) {
    var raw = String(value || "").trim();
    if (/^https:\/\//i.test(raw)) return https(raw);
    return https(raw, BASE);
  }
  function supportedEmbed(url) {
    var match = /^https:\/\/([^/?#]+)(\/[^?#]*)?/i.exec(url);
    if (!match) return false;
    var host = match[1].toLowerCase(), path = match[2] || "/";
    if (EMBED_HOSTS.indexOf(host) < 0) return false;
    if (host === "4shared.com" || host === "www.4shared.com") {
      return /^\/(?:web\/embed\/file|file|video|embed|s)\/[a-z0-9_-]+(?:\/|$)/i.test(path);
    }
    if (host === "mid.yonaplay.net" || host === "dotplay.net" || host === "www.dotplay.net") {
      return /^\/embed\/[a-z0-9_-]+\/?$/i.test(path);
    }
    if (host === "videa.hu") return /^\/player(?:\/|$)/i.test(path);
    if (host === "mega.nz" || host === "mega.co.nz") return /^\/(?:file|embed)\/[a-z0-9_-]+\/?$/i.test(path) && /#[a-z0-9_-]{8,256}$/i.test(url);
    if (host === "my.mail.ru") return /^\/video\//i.test(path);
    return true;
  }
  async function resolveGateSource(path, row, page, session) {
    page = page || await readWatchPage(path, session);
    var encoded = encodeURIComponent(row.token);
    var sourcePath = "/watch/" + (row.kind === "download" ? "download" : "stream") + "-source/" + encoded;
    var response;
    try {
      response = await request(sourcePath, {
        method: "POST", body: "", redirect: "manual", timeoutMs: 7000, maxResponseBytes: 128000,
        headers: {
          "User-Agent": USER_AGENT, Accept: "application/json", "X-CSRF-TOKEN": page.csrf,
          "Accept-Language": ACCEPT_LANGUAGE, "Cache-Control": "no-cache", Pragma: "no-cache",
          Origin: BASE, Referer: BASE + path, "Sec-Fetch-Site": "same-origin",
          "Sec-Fetch-Mode": "cors", "Sec-Fetch-Dest": "empty"
        }
      }, session);
    } catch (_) { fail("GATE_NETWORK"); }
    if (!response || !response.ok) {
      var sourceStatus = Number(response && response.status);
      fail(sourceStatus >= 300 && sourceStatus <= 599 ? "GATE_HTTP_" + sourceStatus : "GATE_UNAVAILABLE");
    }
    var gatePath = "/watch/" + (row.kind === "download" ? "download" : "stream") + "-gate/" + encoded;
    var referrerPolicy = "no-referrer", sourceBody = "";
    try {
      sourceBody = await response.text();
      var sourceJson = JSON.parse(sourceBody);
      if (sourceJson && typeof sourceJson.gateUrl === "string" && sourceJson.gateUrl.trim()) gatePath = sourceJson.gateUrl.trim();
      if (sourceJson && typeof sourceJson.referrerPolicy === "string" && sourceJson.referrerPolicy.trim()) referrerPolicy = sourceJson.referrerPolicy.trim();
    } catch (_) {
      // The documented endpoint returns JSON. A non-JSON success is not a
      // playable response and must fail closed rather than scraping it.
      fail("GATE_INVALID_JSON");
    }
    var gateUrl = resolveSameSiteUrl(gatePath, sourcePath);
    if (!gateUrl || !sitePath(gateUrl)) fail("GATE_INVALID_URL");
    var gateResponse;
    var gateHeaders = {
      "User-Agent": USER_AGENT, Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": ACCEPT_LANGUAGE, "Upgrade-Insecure-Requests": "1", "Sec-Fetch-Site": "same-origin",
      "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "iframe"
    };
    if (referrerPolicy.toLowerCase() === "origin") gateHeaders.Referer = BASE + "/";
    try {
      gateResponse = await request(gateUrl, {
        method: "GET", redirect: "manual", timeoutMs: 7000, maxResponseBytes: 512000,
        headers: gateHeaders
      }, session);
    } catch (_) { fail("GATE_NETWORK"); }
    if (!gateResponse || (gateResponse.status < 200 || gateResponse.status >= 400) && gateResponse.status !== 304) {
      var gateStatus = Number(gateResponse && gateResponse.status);
      fail(gateStatus >= 300 && gateStatus <= 599 ? "GATE_HTTP_" + gateStatus : "GATE_UNAVAILABLE");
    }
    var location = gateResponse && gateResponse.headers && typeof gateResponse.headers.get === "function" ? gateResponse.headers.get("location") : "";
    var target = absoluteWatchUrl(location);
    if (!target && gateResponse) {
      var gateBody = "";
      try { gateBody = await gateResponse.text(); } catch (_) { gateBody = ""; }
      var match = /<(?:iframe|source)[^>]+src=["']([^"']+)/i.exec(gateBody) || /\b(?:url|src)\s*=\s*["']([^"']+)/i.exec(gateBody);
      target = match ? absoluteWatchUrl(decode(match[1])) : "";
    }
    if (!target) fail("GATE_URL_UNAVAILABLE");
    var type = mediaType(target, "");
    if (type) return { url: target, type: type, referrer: gateHeaders.Referer, headers: gateHeaders.Referer ? { Referer: gateHeaders.Referer } : {}, quality: row.quality, language: row.language };
    if (!supportedEmbed(target)) fail("UNSUPPORTED_GATE_HOST");
    return { url: target, type: "embed", referrer: gateHeaders.Referer, quality: row.quality, language: row.language };
  }
  function sources(doc) {
    var nodes = doc.main ? descendants(doc.main) : [], result = [], seen = Object.create(null);
    for (var node of nodes) {
      if (result.length === 32) break;
      var video = node.tag === "video" ? node : node.tag === "source" && node.parent && node.parent.tag === "video" ? node.parent : null;
      var embed = node.tag === "iframe" && insidePlayer(node, doc.main);
      if (!video && !embed) continue;
      var url = https(node.a.src), host = /^https:\/\/([^/?#]+)/i.exec(url);
      if (!host) continue;
      var type = embed ? (supportedEmbed(url) ? "embed" : "") : mediaType(url, node.a.type);
      var quality = clean(node.a["data-quality"] || node.a.label, 35), language = clean(node.a["data-language"] || (video && video.a["data-language"]), 25);
      var key = JSON.stringify([type, url.split(/[?#]/, 1)[0], quality, language]);
      if (!type || seen[key]) continue;
      seen[key] = true;
      var subtitles = video ? video.children.filter(function (track) {
        return track.tag === "track" && /^(subtitles|captions)$/.test(track.a.kind || "");
      }).slice(0, 32).map(function (track) { return subtitle(track.a.src, track.a.label, track.a.srclang); }).filter(Boolean) : [];
      result.push({ url: url, type: type, quality: quality || undefined, language: language || undefined, subtitles: subtitles, key: key });
    }
    return result;
  }
  async function watchSources(id, session) {
    session = session || Object.create(null);
    var target = inputId(id), path = target.watch;
    if (target.type === "movie") {
      var details = await readPage(target.path, session);
      path = movieWatch(descendants(details.main), target);
    }
    if (!path) fail("WATCH_LINK_UNAVAILABLE");
    var watchPage = await readWatchPage(path, session);
    path = watchPage.path;
    // Current WitAnime uses a CSRF-protected sources manifest. Keep the old
    // direct-player parser as a compatibility fallback for older pages that
    // have no sourcesUrl at all.
    if (watchPage.sourcesUrl) {
      try {
        var gated = await watchGateSources(path, watchPage, session);
        if (gated && gated.rows.length) return { path: path, page: watchPage, session: session, sources: gated.rows, mode: "gate" };
      } catch (error) {
        if (/^WITANIME_SOURCES_HTTP_(?:401|403|429)$/.test(error && error.message)) throw error;
        var directAfterFailure = sources(watchPage.doc);
        if (directAfterFailure.length) return { path: path, page: watchPage, session: session, sources: directAfterFailure, mode: "direct" };
        throw error;
      }
    }
    var found = sources(watchPage.doc);
    if (!found.length) fail("PUBLIC_PLAYBACK_SOURCE_UNAVAILABLE");
    return { path: path, page: watchPage, session: session, sources: found, mode: "direct" };
  }
  async function getStreams(args) {
    var found = await watchSources(args.id);
    return { options: found.sources.map(function (row, i) {
      return {
        pluginId: ID, nativeId: args.id, title: row.displayName || row.name || "سيرفر " + (i + 1), quality: row.quality, language: row.language,
        token: JSON.stringify(found.mode === "gate" ?
          { version: VERSION, id: args.id, mode: "gate", key: row.key, ambiguous: row.ambiguous === true } :
          { version: VERSION, id: args.id, key: row.key })
      };
    }) };
  }
  async function resolveStreamOption(args) {
    var token;
    if (typeof args.token !== "string" || args.token.length > 8192) fail("INVALID_OPTION");
    try { token = JSON.parse(args.token); } catch (_) { fail("INVALID_OPTION"); }
    if (!token || token.version !== VERSION || token.id !== args.id ||
      (token.mode === "gate" ? (typeof token.key !== "string" &&
        (typeof token.kind !== "string" || typeof token.token !== "string")) : typeof token.key !== "string")) fail("INVALID_OPTION");
    if (token.mode === "gate" && token.ambiguous === true) fail("AMBIGUOUS_OPTION");
    var found = await watchSources(args.id, Object.create(null));
    var selected = found.sources.find(function (row) {
      return token.mode === "gate" ? row.mode === "gate" && (row.key === token.key ||
        (!token.key && row.kind === token.kind && row.token === token.token)) : row.key === token.key;
    });
    if (!selected) fail("STALE_OPTION");
    if (selected.ambiguous) fail("AMBIGUOUS_OPTION");
    var referrer = BASE + found.path;
    if (token.mode === "gate") {
      var gated = await resolveGateSource(found.path, selected, found.page, found.session);
      if (gated.type !== "embed") {
        await verifyMedia(gated, gated.referrer);
        return { streams: [{ pluginId: ID, nativeId: args.id, url: gated.url, type: gated.type, title: selected.name || "WitAnime", quality: gated.quality, language: gated.language, headers: gated.headers, subtitles: [] }] };
      }
      if (typeof root.__yume_extract_v1 !== "function") fail("EXTRACTOR_UNAVAILABLE");
      var gatedRaw, gatedResponse;
      try {
        gatedRaw = await root.__yume_extract_v1(JSON.stringify({ url: gated.url, referrer: gated.referrer, timeoutMs: 12000, perAttemptTimeoutMs: 6000 }));
        gatedResponse = typeof gatedRaw === "string" ? JSON.parse(gatedRaw) : gatedRaw;
      } catch (_) { fail("EXTRACTION_FAILED"); }
      var gatedStreams = (gatedResponse && Array.isArray(gatedResponse.streams) ? gatedResponse.streams : []).slice(0, 32).map(function (row) {
        if (!row || !https(row.url)) return null;
        var type = String(row.type || "").toLowerCase(), mime = { hls: "application/vnd.apple.mpegurl", dash: "application/dash+xml", mp4: "video/mp4", webm: "video/webm" };
        if (!has(mime, type) || mediaType(row.url, mime[type]) !== type) return null;
        return { pluginId: ID, nativeId: args.id, url: row.url, type: type, title: selected.name || "WitAnime", quality: clean(row.quality, 35) || selected.quality, language: clean(row.language || row.lang, 20) || selected.language, headers: extractorHeaders(row), subtitles: Array.isArray(row.subtitles) ? row.subtitles.slice(0, 32).map(function (s) { return s && subtitle(s.url, s.title || s.label, s.language || s.lang); }).filter(Boolean) : [] };
      }).filter(Boolean);
      if (!gatedStreams.length) fail("NO_PLAYABLE_STREAM");
      return { streams: gatedStreams };
    }
    function stream(row) {
      return {
        pluginId: ID, nativeId: args.id, url: row.url, type: row.type, title: "WitAnime",
        quality: row.quality || selected.quality, language: row.language || selected.language,
        headers: row.headers || { Referer: referrer }, subtitles: row.subtitles || []
      };
    }
    if (selected.type !== "embed") {
      await verifyMedia(selected, referrer);
      return { streams: [stream(selected)] };
    }
    if (typeof root.__yume_extract_v1 !== "function") fail("EXTRACTOR_UNAVAILABLE");
    var raw, response;
    try {
      raw = await root.__yume_extract_v1(JSON.stringify({ url: selected.url, referrer: referrer, timeoutMs: 12000, perAttemptTimeoutMs: 6000 }));
      response = typeof raw === "string" ? JSON.parse(raw) : raw;
    } catch (_) { fail("EXTRACTION_FAILED"); }
    var results = response && Array.isArray(response.streams) ? response.streams : [];
    var streams = results.slice(0, 32).map(function (row) {
      if (!row || !https(row.url)) return null;
      var type = String(row.type || "").toLowerCase();
      var mime = { hls: "application/vnd.apple.mpegurl", dash: "application/dash+xml", mp4: "video/mp4", webm: "video/webm" };
      if (!has(mime, type) || mediaType(row.url, mime[type]) !== type) return null;
      var subs = Array.isArray(row.subtitles) ? row.subtitles.slice(0, 32).map(function (s) {
        return s && subtitle(s.url, s.title || s.label, s.language || s.lang);
      }).filter(Boolean) : [];
      return stream({ url: row.url, type: type, quality: clean(row.quality, 35), language: clean(row.language || row.lang, 20), headers: extractorHeaders(row), subtitles: subs });
    }).filter(Boolean);
    if (!streams.length) fail("NO_PLAYABLE_STREAM");
    return { streams: streams };
  }

  function extractorHeaders(row) {
    var headers = Object.assign({}, row.headers);
    if (!Object.keys(headers).some(function (key) { return key.toLowerCase() === "referer"; }) && https(row.referrer)) {
      headers.Referer = row.referrer;
    }
    return headers;
  }

  root.module.exports = { getHome: getHome, getCatalog: getCatalog, getCatalogFilters: getCatalogFilters,
    search: search, getDetails: getDetails, getStreams: getStreams, resolveStreamOption: resolveStreamOption };
})(typeof globalThis !== "undefined" ? globalThis : this);
