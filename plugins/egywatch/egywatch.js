/* Egywatch API v2 plugin for YumeTV. */
var PLUGIN_ID = "egywatch";
var API_BASES = [
  "https://gateway.egywatch.live/egywatchapp/public/api/",
  "https://rn62mwg.com/egywatchapp/public/api/"
];
// Public client API path code documented by the CS-AR Egywatch integration.
var API_CODE = "p2lbgWkFrykA4QyUmpHihzmc5BNzIABq";
var MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
var MAX_RESPONSE_CHARS = 2 * 1024 * 1024;
var ANIME3RB_BASE = "https://anime3rb.com";
var MAX_ANIME3RB_PAGE_BYTES = 4 * 1024 * 1024;
var MAX_ANIME3RB_PAGE_CHARS = 4 * 1024 * 1024;
var MAX_CATALOG_PAGES = 5000;
var MAX_SEASON_PAGES = 100;
var MAX_SEASONS = 80;
var MAX_EPISODES = 5000;

var CATALOGS = {
  "latest-movies": { type: "movie", route: "movies/latestadded", title: "أحدث الأفلام" },
  "top-rated-movies": { type: "movie", route: "movies/byrating", title: "الأفلام الأعلى تقييمًا" },
  "most-viewed-movies": { type: "movie", route: "movies/byviews", title: "الأفلام الأكثر مشاهدة" },
  "latest-series": { type: "series", route: "series/latestadded", title: "أحدث المسلسلات" },
  "top-rated-series": { type: "series", route: "series/byrating", title: "المسلسلات الأعلى تقييمًا" },
  "most-viewed-series": { type: "series", route: "series/byviews", title: "المسلسلات الأكثر مشاهدة" },
  // The native app's anime library is Networks network 7869. Its records are
  // operationally series, so the API v2 catalog and item types must be series.
  "latest-anime": { type: "series", library: "anime", route: "networks/media/show/7869-vide-created-vide-anime", title: "أحدث الأنمي" }
};
var DISCOVER = {
  "discover-movies": { type: "movie", routeType: "movies", title: "استكشاف الأفلام" },
  "discover-series": { type: "series", routeType: "series", title: "استكشاف المسلسلات" },
  "discover-anime": { type: "series", library: "anime", routeType: "animes", title: "استكشاف الأنمي" }
};
var SORT_VALUES = ["vide", "created", "createddes", "toprated", "view"];

function error(code, message) {
  var value = new Error(message || code);
  value.code = code;
  return value;
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function text(value, maxLength) {
  if (typeof value !== "string" && typeof value !== "number") return "";
  var result = String(value).replace(/\s+/g, " ").trim();
  if (!result || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(result)) return "";
  return maxLength && result.length > maxLength ? result.slice(0, maxLength) : result;
}

function positiveInteger(value) {
  if (typeof value === "number") return isFinite(value) && value > 0 && Math.floor(value) === value ? value : null;
  if (typeof value !== "string" || !/^[1-9][0-9]{0,11}$/.test(value.trim())) return null;
  var result = Number(value);
  return isFinite(result) && result > 0 ? result : null;
}

function nonNegativeInteger(value) {
  if (typeof value === "number") return isFinite(value) && value >= 0 && Math.floor(value) === value ? value : null;
  if (typeof value !== "string" || !/^(?:0|[1-9][0-9]{0,11})$/.test(value.trim())) return null;
  var result = Number(value);
  return isFinite(result) && result >= 0 ? result : null;
}

function safePublicUrl(value) {
  if (typeof value === "string" && /[\u0000-\u0020\\]/.test(value)) return null;
  var candidate = text(value, 8000);
  if (!candidate) return null;
  var match = /^(https?):\/\/([^/?#]+)(?:[/?#][^\s]*)?$/i.exec(candidate);
  if (!match) return null;
  if (match[1].toLowerCase() !== "https") return null;
  var authority = match[2];
  if (!authority || authority.indexOf("@") >= 0 || authority.indexOf("%") >= 0) return null;
  var hostMatch = /^([a-z0-9](?:[a-z0-9.-]*[a-z0-9])?)(?::([0-9]{1,5}))?$/i.exec(authority);
  if (!hostMatch || hostMatch[1].indexOf("..") >= 0) return null;
  if (hostMatch[2]) {
    var port = Number(hostMatch[2]);
    if (port < 1 || port > 65535) return null;
    if (port !== 443) return null;
  }
  return candidate;
}

function imageUrl(value) {
  var candidate = text(value, 2048);
  if (!candidate) return null;
  var absolute = safePublicUrl(candidate);
  if (absolute) return absolute;
  var legacyTmdbImage = /^http:\/\/image\.tmdb\.org(?::80)?(\/[^\s]*)?$/i.exec(candidate);
  if (legacyTmdbImage) return safePublicUrl("https://image.tmdb.org" + (legacyTmdbImage[1] || "/"));
  if (/^\/\//.test(candidate)) return safePublicUrl("https:" + candidate);
  if (candidate.charAt(0) === "/" && candidate.indexOf("//") !== 0) {
    return safePublicUrl("https://gateway.egywatch.live" + candidate);
  }
  return null;
}

function apiUrl(route) {
  var normalized = route.replace(/^\/+/, "");
  var queryIndex = normalized.indexOf("?");
  var path = queryIndex < 0 ? normalized : normalized.slice(0, queryIndex);
  var query = queryIndex < 0 ? "" : normalized.slice(queryIndex);
  return API_BASES[0] + path + "/" + API_CODE + query;
}

async function requestJson(route) {
  var lastError = null;
  for (var index = 0; index < API_BASES.length; index += 1) {
    var normalized = route.replace(/^\/+/, "");
    var queryIndex = normalized.indexOf("?");
    var path = queryIndex < 0 ? normalized : normalized.slice(0, queryIndex);
    var query = queryIndex < 0 ? "" : normalized.slice(queryIndex);
    var endpoint = API_BASES[index] + path + "/" + API_CODE + query;
    try {
      var response = await fetch(endpoint, {
        method: "GET",
        headers: { Accept: "application/json" },
        maxResponseBytes: MAX_RESPONSE_BYTES
      });
      if (!response || typeof response.text !== "function") throw error("EGYWATCH_HTTP_INVALID", "Invalid HTTP response");
      var body = await response.text();
      if (typeof body !== "string" || body.length > MAX_RESPONSE_CHARS) {
        throw error("EGYWATCH_RESPONSE_LIMIT", "Egywatch response is empty or too large");
      }
      if (body.slice(-"\n...[truncated]".length) === "\n...[truncated]") {
        throw error("EGYWATCH_RESPONSE_TRUNCATED", "Egywatch response was truncated by the host");
      }
      var contentType = response.headers && typeof response.headers.get === "function"
        ? text(response.headers.get("content-type"), 100).toLowerCase() : "";
      if (!response.ok) {
        var httpError = error("EGYWATCH_HTTP_" + String(response.status || 0), "Egywatch request failed");
        httpError.status = Number(response.status) || 0;
        if (httpError.status >= 500 && index + 1 < API_BASES.length) {
          lastError = httpError;
          continue;
        }
        throw httpError;
      }
      if (contentType && contentType.indexOf("json") < 0) {
        throw error("EGYWATCH_RESPONSE_NOT_JSON", "Egywatch returned a non-JSON response");
      }
      if (!body.trim()) throw error("EGYWATCH_RESPONSE_EMPTY", "Egywatch returned an empty response");
      var parsed;
      try { parsed = JSON.parse(body); }
      catch (_) { throw error("EGYWATCH_JSON_INVALID", "Egywatch returned invalid JSON"); }
      if (!isObject(parsed) && !Array.isArray(parsed)) {
        throw error("EGYWATCH_JSON_INVALID", "Egywatch returned an unexpected JSON value");
      }
      return parsed;
    } catch (cause) {
      lastError = cause && cause.code ? cause : error("EGYWATCH_NETWORK_ERROR", "Egywatch network request failed");
      if (index + 1 >= API_BASES.length || (lastError.status && lastError.status < 500)) throw lastError;
    }
  }
  throw lastError || error("EGYWATCH_NETWORK_ERROR", "Egywatch network request failed");
}

function queryPage(route, page) {
  return route + "?page=" + String(page);
}

function pageRows(value, route) {
  if (!isObject(value) || !Array.isArray(value.data)) {
    throw error("EGYWATCH_PAGE_INVALID", "Egywatch returned an invalid page for " + route);
  }
  var current = positiveInteger(value.current_page);
  var last = positiveInteger(value.last_page);
  var perPage = positiveInteger(value.per_page);
  var total = nonNegativeInteger(value.total);
  return {
    rows: value.data,
    currentPage: current,
    lastPage: last,
    perPage: perPage,
    total: total,
    nextPageUrl: text(value.next_page_url, 2048)
  };
}

function cursorPage(cursor) {
  if (cursor === null || cursor === undefined || cursor === "") return 1;
  var match = /^(?:p:)?([1-9][0-9]{0,5})$/.exec(String(cursor));
  if (!match) throw error("EGYWATCH_INVALID_CURSOR", "Invalid Egywatch page cursor");
  var page = Number(match[1]);
  if (page > MAX_CATALOG_PAGES) throw error("EGYWATCH_PAGE_LIMIT", "Egywatch page limit reached");
  return page;
}

function normalizeType(value) {
  var type = text(value, 40).toLowerCase();
  if (type === "movie" || type === "film" || type === "فيلم") return "movie";
  if (type === "serie" || type === "series" || type === "tv" || type === "tvseries" || type === "مسلسل") return "series";
  if (type === "anime" || type === "animes" || type === "أنمي") return "anime";
  return null;
}

function mediaIdentity(type, id) {
  return "egywatch:" + type + ":" + String(id);
}

function nativeId(value) {
  var id = text(value, 160);
  var match = /^egywatch:(movie|series|anime):([1-9][0-9]{0,11})$/.exec(id);
  if (match) return { kind: match[1], id: Number(match[2]), nativeId: id };
  var episode = /^egywatch:episode:(series|anime):([1-9][0-9]{0,11}):([1-9][0-9]{0,11}):([1-9][0-9]{0,11})$/.exec(id);
  if (episode) return {
    kind: "episode", mediaKind: episode[1], workId: Number(episode[2]), seasonId: Number(episode[3]), episodeId: Number(episode[4]), nativeId: id
  };
  throw error("EGYWATCH_INVALID_ID", "Invalid Egywatch content identifier");
}

function stringList(value, limit) {
  if (!Array.isArray(value)) return [];
  var out = [];
  var seen = Object.create(null);
  value.slice(0, limit || 40).forEach(function (entry) {
    var label = isObject(entry) ? text(entry.name || entry.title || entry.genre, 160) : text(entry, 160);
    if (!label) return;
    var key = label.toLowerCase();
    if (seen[key]) return;
    seen[key] = true;
    out.push(label);
  });
  return out;
}

function sourceTitleAliases(item) {
  var original = text(item.original_name || item.original_title, 1200);
  if (!original) return [];
  var seen = Object.create(null);
  var values = [];
  original.split("|").slice(0, 20).forEach(function (value) {
    var label = text(value, 300);
    var key = label.toLowerCase();
    if (!label || seen[key]) return;
    seen[key] = true;
    values.push(label);
  });
  return values;
}

function isSupportedYear(value) {
  if (!/^(?:19|20|21)[0-9]{2}$/.test(value)) return false;
  var year = Number(value);
  return year >= 1900 && year <= new Date().getFullYear();
}

function alternateTitles(item, title) {
  var titleKey = title.toLowerCase();
  return sourceTitleAliases(item).filter(function (value) { return value.toLowerCase() !== titleKey; });
}

function importedAnimeProvenance(item) {
  var aliases = sourceTitleAliases(item);
  if (aliases.length > 1) return true;
  var description = text(item.subtitle || item.description, 1000).toLowerCase();
  if (/(?:anime|ova|\u0623\u0646\u0645\u064a|\u0627\u0646\u0645\u064a|\u0623\u0648\u0641\u0627|\u0627\u0648\u0641\u0627)/.test(description)) return true;
  var images = text(item.poster_path || item.poster || item.image, 2048) + " " +
    text(item.backdrop_path || item.backdrop_path_tv || item.backdrop, 2048);
  return /(?:myanimelist\.net|anime3rb)/i.test(images);
}

function yearFrom(item) {
  var source = text(item.release_date || item.first_air_date || item.air_date, 40);
  var match = /(?:^|\D)((?:19|20|21)[0-9]{2})(?:\D|$)/.exec(source);
  return match ? Number(match[1]) : null;
}

function mapMedia(item, expectedType) {
  if (!isObject(item)) return null;
  var sourceType = normalizeType(item.type);
  var type = expectedType || sourceType;
  // Network 7869 is anime-library membership, not the record type. The source
  // stores these works as series, so keep the operational type for host checks
  // and series-native details, season, and episode routes.
  if (expectedType && sourceType && sourceType !== expectedType) {
    if (expectedType === "anime" && sourceType === "series") type = "series";
    else return null;
  }
  var id = positiveInteger(item.id);
  var title = text(item.title || item.name || item.original_name, 300);
  if (!id || !title) return null;
  var ratingValue = item.vote_average !== undefined ? item.vote_average : item.rating;
  if (typeof ratingValue === "string" && !/^(?:[0-9]+)(?:\.[0-9]+)?$/.test(ratingValue.trim())) ratingValue = null;
  if (typeof ratingValue === "string") ratingValue = Number(ratingValue);
  var result = {
    pluginId: PLUGIN_ID,
    nativeId: mediaIdentity(type, id),
    type: type,
    title: title,
    originalTitle: sourceTitleAliases(item)[0] || undefined,
    poster: imageUrl(item.poster_path || item.poster || item.image),
    backdrop: imageUrl(item.backdrop_path || item.backdrop_path_tv || item.backdrop),
    year: yearFrom(item),
    rating: typeof ratingValue === "number" && isFinite(ratingValue) && ratingValue >= 0 && ratingValue <= 10
      ? ratingValue : null,
    description: text(item.overview || item.subtitle || item.description, 12000),
    genres: stringList(arrayField(item, ["genres", "genreslist"]), 30),
    externalIds: {},
    searchTitle: text(item.title || item.name, 300),
    alternateTitles: alternateTitles(item, title)
  };
  var tmdb = positiveInteger(item.tmdb_id);
  var imdb = text(item.imdb_external_id || item.imdb_id, 40);
  if (tmdb) result.externalIds.tmdb = String(tmdb);
  // Prefer one explicit TMDB identity when supplied. Egywatch's imported anime
  // records can also reuse an unrelated standalone IMDb id across different
  // titles, identified by their alias/anime provenance; never promote that id.
  if (/^tt[0-9]{5,12}$/.test(imdb) && !tmdb && !importedAnimeProvenance(item)) result.externalIds.imdb = imdb;
  if (!Object.keys(result.externalIds).length) delete result.externalIds;
  if (!result.poster) delete result.poster;
  if (!result.backdrop) delete result.backdrop;
  if (result.year === null) delete result.year;
  if (result.rating === null) delete result.rating;
  if (!result.description) delete result.description;
  if (!result.genres.length) delete result.genres;
  if (!result.searchTitle) delete result.searchTitle;
  if (!result.originalTitle) delete result.originalTitle;
  if (!result.alternateTitles.length) delete result.alternateTitles;
  return result;
}

function arrayField(value, fields) {
  for (var i = 0; i < fields.length; i += 1) {
    var current = value && value[fields[i]];
    if (Array.isArray(current)) return current;
  }
  return [];
}

function dedupeMedia(rows, expectedType) {
  var seen = Object.create(null);
  var out = [];
  rows.forEach(function (row) {
    var item = mapMedia(row, expectedType);
    if (!item || seen[item.nativeId]) return;
    seen[item.nativeId] = true;
    out.push(item);
  });
  return out;
}

function pageResult(catalogId, pageValue, rows, expectedType, requestedPage) {
  var page = pageRows(pageValue, catalogId);
  var items = dedupeMedia(rows || page.rows, expectedType);
  var current = page.currentPage || requestedPage || cursorPage(null);
  var last = page.lastPage;
  var hasMore = last !== null ? current < last : !!page.nextPageUrl;
  var resultPage = { hasMore: hasMore };
  if (hasMore) resultPage.nextCursor = String(current + 1);
  if (page.total !== null) resultPage.total = page.total;
  return { catalogId: catalogId, items: items, page: resultPage };
}

function routeForCatalog(definition, filters) {
  var networkId;
  var year;
  var sort;
  var genreId;
  var type;
  if (definition.library === "anime") {
    if (Object.keys(filters).some(function (key) {
      return ["network_id", "year", "sort"].indexOf(key) < 0;
    })) throw error("EGYWATCH_INVALID_FILTER", "Unsupported Egywatch anime filter");
    if (!Object.keys(filters).length) return "networks/media/show/7869";
    networkId = positiveInteger(filters.network_id) || 7869;
    year = filters.year || "vide";
    if (year !== "vide" && !isSupportedYear(year)) throw error("EGYWATCH_INVALID_FILTER", "Select a valid Egywatch anime year");
    sort = filters.sort || "vide";
    if (SORT_VALUES.indexOf(sort) < 0) throw error("EGYWATCH_INVALID_FILTER", "Unsupported Egywatch anime sort option");
    return "networks/media/show/" + networkId + "-" + year + "-" + sort + "-vide-anime";
  }
  if (Object.keys(filters).some(function (key) { return ["network_id", "year", "sort", "genre_id"].indexOf(key) < 0; })) {
    throw error("EGYWATCH_INVALID_FILTER", "Unsupported Egywatch filter");
  }
  networkId = filters.network_id ? positiveInteger(filters.network_id) : null;
  if (filters.network_id && !networkId) throw error("EGYWATCH_INVALID_FILTER", "Select a valid Egywatch network");
  year = filters.year || "vide";
  if (year !== "vide" && !isSupportedYear(year)) throw error("EGYWATCH_INVALID_FILTER", "Select a valid Egywatch year");
  sort = filters.sort || "vide";
  if (SORT_VALUES.indexOf(sort) < 0) throw error("EGYWATCH_INVALID_FILTER", "Unsupported Egywatch sort option");
  genreId = filters.genre_id ? positiveInteger(filters.genre_id) : null;
  if (filters.genre_id && !genreId) throw error("EGYWATCH_INVALID_FILTER", "Select a valid Egywatch genre");
  type = definition.routeType === "movies" ? "movie" : "serie";
  if (!networkId && year === "vide" && sort === "vide" && !genreId) return "genres/" + definition.routeType + "/all";
  return "networks/media/show/" + (networkId || "vide") + "-" + year + "-" + sort + "-" + (genreId || "vide") + "-" + type;
}

function normalizedFilters(value) {
  if (!isObject(value)) return {};
  var allowed = { sort: true, genre_id: true, network_id: true, year: true };
  Object.keys(value).forEach(function (key) {
    if (!allowed[key]) throw error("EGYWATCH_INVALID_FILTER", "Unsupported Egywatch filter");
  });
  var filters = {};
  Object.keys(value).forEach(function (key) {
    var selected = text(value[key], 80);
    if (selected) filters[key] = selected;
  });
  return filters;
}

async function requestCatalogPage(catalogId, type, route, cursor) {
  var page = cursorPage(cursor);
  var raw = await requestJson(queryPage(route, page));
  var parsed = pageRows(raw, route);
  var result = pageResult(catalogId, raw, parsed.rows, type, page);
  return result;
}

async function getHome() {
  var ids = Object.keys(CATALOGS);
  var output = new Array(ids.length);
  var next = 0;
  var failures = 0;
  async function worker() {
    while (true) {
      var index = next;
      next += 1;
      if (index >= ids.length) return;
      var id = ids[index];
      try {
        var result = await requestCatalogPage(id, CATALOGS[id].type, CATALOGS[id].route, null);
        if (result.items.length) {
          output[index] = { id: id, title: CATALOGS[id].title, items: result.items, hasMore: result.page.hasMore, nextPage: result.page.nextCursor };
        }
      } catch (_) {
        failures += 1;
      }
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  var sections = output.filter(Boolean);
  if (!sections.length && failures) throw error("EGYWATCH_HOME_UNAVAILABLE", "Egywatch Home catalogs are unavailable");
  return { sections: sections };
}

async function getCatalog(args) {
  args = isObject(args) ? args : {};
  var id = text(args.catalogId, 80);
  var type = text(args.type, 30);
  var fixed = CATALOGS[id];
  if (fixed) {
    if (type && type !== fixed.type) throw error("EGYWATCH_CATALOG_TYPE_MISMATCH", "Catalog type does not match Egywatch catalog");
    var fixedFilters = normalizedFilters(args.filters);
    if (Object.keys(fixedFilters).length) throw error("EGYWATCH_INVALID_FILTER", "This Egywatch catalog has no filters");
    return requestCatalogPage(id, fixed.type, fixed.route, args.cursor);
  }
  var definition = DISCOVER[id];
  if (!definition) throw error("EGYWATCH_INVALID_CATALOG", "Unknown Egywatch catalog");
  if (type && type !== definition.type) throw error("EGYWATCH_CATALOG_TYPE_MISMATCH", "Catalog type does not match Egywatch catalog");
  var filters = normalizedFilters(args.filters);
  var route = routeForCatalog(definition, filters);
  return requestCatalogPage(id, definition.type, route, args.cursor);
}

function filterDescriptor(key, label, options, priority, dependsOn, role) {
  var filter = { key: key, kind: "select", label: label, required: false, options: options || [], dynamic: true };
  if (dependsOn && dependsOn.length) filter.dependsOn = dependsOn;
  filter.discoverPresentation = { priority: priority };
  if (role) filter.discoverPresentation.role = role;
  return filter;
}

async function genreOptions(routeType) {
  // The native app's genres/list endpoint returns its shared genresPlayer list for
  // movies and series. It carries no per-type discriminator; anime IDs are not
  // exposed until the composite anime route proves support, so keep anime out.
  if (routeType !== "movies" && routeType !== "series") {
    throw error("EGYWATCH_UNSUPPORTED_GENRE_LIBRARY", "Egywatch genres are not validated for this library");
  }
  var raw = await requestJson("genres/list");
  var rows = arrayField(raw, ["genres", "data"]);
  var seen = Object.create(null);
  return rows.map(function (row) {
    if (!isObject(row)) return null;
    var id = positiveInteger(row.id);
    var label = text(row.name, 120);
    if (!id || !label || seen[String(id)]) return null;
    seen[String(id)] = true;
    return { value: String(id), label: label };
  }).filter(Boolean).slice(0, 300);
}

async function networkOptions(expectedType) {
  var raw = await requestJson("networks/lists");
  var rows = arrayField(raw, ["networks", "data"]);
  var seen = Object.create(null);
  return rows.map(function (row) {
    if (!isObject(row) || text(row.type, 40).toLowerCase() !== expectedType) return null;
    var id = positiveInteger(row.id);
    var label = text(row.name, 120);
    if (!id || !label || seen[String(id)]) return null;
    seen[String(id)] = true;
    return { value: String(id), label: label };
  }).filter(Boolean);
}

async function animeNetworkOptions() {
  var raw = await requestJson("networks/lists");
  var rows = arrayField(raw, ["networks", "data"]);
  var seen = Object.create(null);
  return rows.map(function (row) {
    if (!isObject(row) || text(row.type, 40).toLowerCase() !== "anime") return null;
    var id = positiveInteger(row.id);
    var label = text(row.name, 120);
    if (!id || !label || seen[String(id)]) return null;
    seen[String(id)] = true;
    return { value: String(id), label: label };
  }).filter(Boolean);
}

function yearOptions() {
  var options = [];
  for (var year = new Date().getFullYear(); year >= 1900; year -= 1) {
    options.push({ value: String(year), label: String(year) });
  }
  return options;
}

async function getCatalogFilters(args) {
  args = isObject(args) ? args : {};
  var catalogId = text(args.catalogId, 80);
  var definition = DISCOVER[catalogId];
  if (!definition) {
    if (!CATALOGS[catalogId]) throw error("EGYWATCH_INVALID_CATALOG", "Unknown Egywatch catalog");
    return { catalogId: catalogId, filters: [] };
  }
  var contentType = text(args.contentType, 30);
  if (contentType && contentType !== definition.type) throw error("EGYWATCH_CATALOG_TYPE_MISMATCH", "Catalog type does not match Egywatch catalog");
  var selected = normalizedFilters(args.selectedFilters);
  if (definition.library === "anime") {
    if (Object.keys(selected).some(function (key) { return ["network_id", "year", "sort"].indexOf(key) < 0; })) throw error("EGYWATCH_INVALID_FILTER", "Unsupported Egywatch anime filter");
    return {
      catalogId: catalogId,
      filters: [
        filterDescriptor("network_id", "القسم", await animeNetworkOptions(), 10, [], null),
        filterDescriptor("year", "السنة", yearOptions(), 20, [], null),
      ]
    };
  }
  if (Object.keys(selected).some(function (key) { return ["network_id", "year", "sort", "genre_id"].indexOf(key) < 0; })) throw error("EGYWATCH_INVALID_FILTER", "Unsupported Egywatch filter");
  return {
    catalogId: catalogId,
    filters: [
      filterDescriptor("network_id", "القسم", await networkOptions(definition.routeType === "movies" ? "movie" : "serie"), 10, [], null),
      filterDescriptor("genre_id", "النوع الفني", await genreOptions(definition.routeType), 20, [], "genre"),
      filterDescriptor("year", "السنة", yearOptions(), 30, [], null)
    ]
  };
}

function searchGroupType(groupId) {
  if (groupId === "movies") return "movie";
  if (groupId === "series") return "series";
  if (groupId === "anime") return "anime";
  throw error("EGYWATCH_INVALID_SEARCH_GROUP", "Unknown Egywatch search group");
}

async function search(args) {
  args = isObject(args) ? args : {};
  var query = text(args.query, 200);
  if (!query) throw error("EGYWATCH_INVALID_SEARCH", "Search query must not be blank");
  var wanted = searchGroupType(text(args.groupId, 40));
  if (args.cursor) throw error("EGYWATCH_SEARCH_PAGINATION_UNAVAILABLE", "Egywatch search does not expose pagination metadata");
  var raw = await requestJson("search/" + encodeURIComponent(query));
  if (!Array.isArray(raw.search)) throw error("EGYWATCH_SEARCH_INVALID", "Egywatch returned invalid search results");
  var items = dedupeMedia(raw.search, null).filter(function (item) { return item.type === wanted; });
  return { groupId: text(args.groupId, 40), items: items, page: { hasMore: false } };
}

function detailRoute(identity) {
  if (identity.kind === "movie") return "media/detail/" + identity.id;
  if (identity.kind === "series") return "series/show/" + identity.id;
  if (identity.kind === "anime") return "animes/show/" + identity.id;
  throw error("EGYWATCH_INVALID_ID", "Unsupported Egywatch details type");
}

function responseObject(value) {
  if (isObject(value.data)) return value.data;
  if (isObject(value.media)) return value.media;
  return value;
}

function episodeNumber(value) {
  if (typeof value === "number") return isFinite(value) && Math.floor(value) === value && value >= 0 ? value : null;
  var match = /^(0|[1-9][0-9]{0,5})$/.exec(text(value, 30));
  return match ? Number(match[1]) : null;
}

function episodeNativeId(kind, workId, seasonId, episodeId) {
  return "egywatch:episode:" + kind + ":" + workId + ":" + seasonId + ":" + episodeId;
}

function mapEpisode(row, kind, workId, season) {
  if (!isObject(row)) return null;
  var episodeId = positiveInteger(row.id);
  if (!episodeId) return null;
  var seasonId = positiveInteger(season.id);
  if (!seasonId) return null;
  var number = episodeNumber(row.episode_number);
  var seasonNumber = episodeNumber(season.season_number);
  var title = text(row.name || row.episode_name || row.title, 300);
  if (!title) title = number !== null ? "الحلقة " + number : "حلقة خاصة";
  var result = {
    pluginId: PLUGIN_ID,
    nativeId: episodeNativeId(kind, workId, seasonId, episodeId),
    title: title,
    thumbnail: imageUrl(row.still_path || row.still_path_tv || row.poster_path),
    description: text(row.overview || row.description, 5000),
    season: seasonNumber,
    episode: number,
    released: text(row.air_date, 40)
  };
  // Episode-level ids are not work ids. Keeping them out of externalIds prevents
  // a season/episode number from ever entering the work metadata resolver.
  ["thumbnail", "description", "season", "episode", "released", "externalIds"].forEach(function (key) {
    if (result[key] === null || result[key] === "" || result[key] === undefined) delete result[key];
  });
  return result;
}

function orderedEpisodes(rows, kind, workId, season) {
  var seen = Object.create(null);
  var out = [];
  rows.forEach(function (row, index) {
    var episode = mapEpisode(row, kind, workId, season);
    if (!episode || seen[episode.nativeId]) return;
    seen[episode.nativeId] = true;
    out.push({ item: episode, source: row, index: index });
  });
  out.sort(function (a, b) {
    var seasonOrder = (a.item.season === undefined ? 999999 : a.item.season) - (b.item.season === undefined ? 999999 : b.item.season);
    if (seasonOrder) return seasonOrder;
    var episodeOrder = (a.item.episode === undefined ? 999999 : a.item.episode) - (b.item.episode === undefined ? 999999 : b.item.episode);
    return episodeOrder || a.index - b.index;
  });
  return out.map(function (entry) { return entry.item; });
}

function seasonRoute(kind, seasonId, paginated) {
  if (kind === "series") return paginated ? "series/seasonspaginate/" + seasonId : "series/season/" + seasonId;
  return paginated ? "animes/seasons/" + seasonId : "animes/season/" + seasonId;
}

async function loadPagedSeason(kind, season) {
  var seasonId = positiveInteger(season.id);
  if (!seasonId) return [];
  var pageRoute = seasonRoute(kind, seasonId, true);
  var fullSeasonAttempted = false;
  if (kind === "series") {
    fullSeasonAttempted = true;
    try {
      var fullSeason = await requestJson(seasonRoute(kind, seasonId, false));
      var fullEpisodes = isObject(fullSeason) ? fullSeason.episodes : null;
      if (Array.isArray(fullEpisodes) && fullEpisodes.length > 0 && fullEpisodes.length <= MAX_EPISODES) {
        var fullIds = Object.create(null);
        var fullIsComplete = fullEpisodes.every(function (episode) {
          if (!isObject(episode)) return false;
          var episodeId = positiveInteger(episode.id);
          if (!episodeId || fullIds[String(episodeId)]) return false;
          fullIds[String(episodeId)] = true;
          return true;
        });
        if (fullIsComplete) return fullEpisodes;
      }
    } catch (fullSeasonError) {
      // A missing, malformed, truncated, or unavailable full-season response
      // may still be recoverable from the paginated endpoint below.
    }
  }
  var first = await requestJson(queryPage(pageRoute, 1));
  if (!isObject(first) || !Array.isArray(first.data)) throw error("EGYWATCH_EPISODE_PAGE_INVALID", "Egywatch episode page is invalid");
  var firstHasPageMeta = positiveInteger(first.last_page) !== null || positiveInteger(first.per_page) !== null || nonNegativeInteger(first.total) !== null;
  var rows = [];
  if (first.data.length) rows = rows.concat(first.data);
  if (first.data.length && firstHasPageMeta) {
    var current = positiveInteger(first.current_page) || 1;
    var last = positiveInteger(first.last_page);
    var expectedTotal = nonNegativeInteger(first.total);
    if (last && last > MAX_SEASON_PAGES) throw error("EGYWATCH_SEASON_PAGE_LIMIT", "Egywatch season has too many pages");
    while (last ? current < last : !!first.next_page_url) {
      current += 1;
      if (current > MAX_SEASON_PAGES) throw error("EGYWATCH_SEASON_PAGE_LIMIT", "Egywatch season page limit reached");
      var page = await requestJson(queryPage(pageRoute, current));
      if (!isObject(page) || !Array.isArray(page.data)) throw error("EGYWATCH_EPISODE_PAGE_INVALID", "Egywatch episode page is invalid");
      var actualCurrent = positiveInteger(page.current_page);
      if (actualCurrent && actualCurrent !== current) throw error("EGYWATCH_EPISODE_PAGE_MISMATCH", "Egywatch returned the wrong season page");
      rows = rows.concat(page.data);
      first = page;
      if (rows.length > MAX_EPISODES) throw error("EGYWATCH_EPISODE_LIMIT", "Egywatch season exceeded the supported episode limit");
      if (last === null && !page.next_page_url) break;
    }
    if (expectedTotal !== null && rows.length < expectedTotal) {
      throw error("EGYWATCH_EPISODE_PAGE_TRUNCATED", "Egywatch season pagination ended before the reported total");
    }
    return rows;
  }

  // Anime uses its paginator as the primary contract. When it cannot provide
  // usable pagination, retain the full-season fallback. For series, the full
  // endpoint was already attempted first; do not issue it twice.
  if (fullSeasonAttempted) {
    if (first.data.length === 0 && nonNegativeInteger(first.total) === 0) return [];
    throw error("EGYWATCH_EPISODE_PAGE_INVALID", "Egywatch series season has no complete full-season or paginated response");
  }
  var full = await requestJson(seasonRoute(kind, seasonId, false));
  var fullRows = kind === "series" ? full.episodes : arrayField(full, ["episodes", "data"]);
  if (!Array.isArray(fullRows)) throw error("EGYWATCH_SEASON_INVALID", "Egywatch full-season response is invalid");
  if (fullRows.length > MAX_EPISODES) throw error("EGYWATCH_EPISODE_LIMIT", "Egywatch season exceeded the supported episode limit");
  return fullRows;
}

async function mapLimit(values, limit, callback) {
  var out = new Array(values.length);
  var cursor = 0;
  async function worker() {
    while (true) {
      var index = cursor;
      cursor += 1;
      if (index >= values.length) return;
      out[index] = await callback(values[index], index);
    }
  }
  var workers = [];
  for (var i = 0; i < Math.min(limit, values.length); i += 1) workers.push(worker());
  await Promise.all(workers);
  return out;
}

async function loadWorkEpisodes(kind, workId, seasons) {
  if (!Array.isArray(seasons)) return [];
  if (seasons.length > MAX_SEASONS) throw error("EGYWATCH_SEASON_LIMIT", "Egywatch work has too many seasons");
  var seenSeasonIds = Object.create(null);
  var ordered = seasons.map(function (season, index) {
    return { season: season, index: index, id: isObject(season) ? positiveInteger(season.id) : null };
  }).filter(function (entry) {
    if (!entry.id || seenSeasonIds[String(entry.id)]) return false;
    seenSeasonIds[String(entry.id)] = true;
    return true;
  }).sort(function (a, b) {
    var aNumber = episodeNumber(a.season.season_number);
    var bNumber = episodeNumber(b.season.season_number);
    if (aNumber !== null && bNumber !== null && aNumber !== bNumber) return aNumber - bNumber;
    if (aNumber !== null && bNumber === null) return -1;
    if (aNumber === null && bNumber !== null) return 1;
    return a.index - b.index;
  });
  var rowsBySeason = await mapLimit(ordered, 2, function (entry) {
    var season = entry.season;
    if (!isObject(season) || !positiveInteger(season.id)) return Promise.resolve([]);
    return loadPagedSeason(kind, season);
  });
  var all = [];
  rowsBySeason.forEach(function (rows, index) {
    var season = ordered[index].season;
    orderedEpisodes(rows, kind, workId, season).forEach(function (episode) { all.push(episode); });
    if (all.length > MAX_EPISODES) throw error("EGYWATCH_EPISODE_LIMIT", "Egywatch work exceeded the supported episode limit");
  });
  return all;
}

async function getDetails(args) {
  args = isObject(args) ? args : {};
  var identity = nativeId(args.id || args.nativeId);
  if (identity.kind === "episode") throw error("EGYWATCH_DETAILS_EPISODE_UNSUPPORTED", "Episode identities are not work detail pages");
  var raw = await requestJson(detailRoute(identity));
  var item = responseObject(raw);
  var actualId = positiveInteger(item.id);
  if (!actualId || actualId !== identity.id) throw error("EGYWATCH_DETAILS_ID_MISMATCH", "Egywatch detail response did not match the requested work");
  var mapped = mapMedia(item, identity.kind);
  if (!mapped) throw error("EGYWATCH_DETAILS_INVALID", "Egywatch returned invalid work details");
  var seasons = Array.isArray(item.seasons) ? item.seasons : [];
  var episodes = identity.kind === "movie" ? [] : await loadWorkEpisodes(identity.kind, identity.id, seasons);
  var runtime = positiveInteger(item.runtime);
  var details = {
    pluginId: PLUGIN_ID,
    nativeId: mapped.nativeId,
    type: mapped.type,
    title: mapped.title,
    hasParentStreams: identity.kind === "movie",
    episodes: episodes
  };
  ["originalTitle", "poster", "backdrop", "description", "year", "rating", "genres", "externalIds", "searchTitle", "alternateTitles"].forEach(function (key) {
    if (mapped[key] !== undefined) details[key] = mapped[key];
  });
  if (runtime) details.runtime = runtime;
  return details;
}

function truthyFlag(value) {
  if (value === true || value === 1) return true;
  var normalized = text(value, 20).toLowerCase();
  return normalized === "1" || normalized === "true" || normalized === "yes" || normalized === "premium";
}

function parseHeaders(value, userAgent) {
  var source = {};
  if (isObject(value)) source = value;
  else if (typeof value === "string" && value.trim()) {
    try {
      var parsed = JSON.parse(value);
      if (isObject(parsed)) source = parsed;
    } catch (_) { return { headers: {}, blocked: false }; }
  }
  var headers = {};
  var blocked = false;
  Object.keys(source).forEach(function (key) {
    var normalized = key.toLowerCase().replace(/_/g, "-").trim();
    var headerValue = text(source[key], 2048);
    if (!headerValue) return;
    if (normalized === "cookie" || normalized === "authorization" || normalized === "proxy-authorization") {
      blocked = true;
      return;
    }
    if (normalized === "user-agent") headers["User-Agent"] = headerValue;
    else if (normalized === "referer" || normalized === "referrer") headers.Referer = headerValue;
    else if (normalized === "origin") headers.Origin = headerValue;
    else if (normalized === "accept") headers.Accept = headerValue;
    else if (normalized === "accept-language") headers["Accept-Language"] = headerValue;
  });
  var ua = text(userAgent, 500);
  if (ua && !headers["User-Agent"]) headers["User-Agent"] = ua;
  return { headers: headers, blocked: blocked };
}

function qualityLabel(row) {
  var hd = positiveInteger(row.hd);
  if (hd && hd <= 4320) return String(hd) + "p";
  var name = text(row.video_name || row.quality, 100);
  var match = /(?:^|\D)(2160|1440|1080|720|576|480|360|240)p?(?:\D|$)/i.exec(name);
  return match ? match[1] + "p" : null;
}

function rowUrl(row) {
  return safePublicUrl(row && row.link);
}

function playableRow(row) {
  if (!isObject(row) || !positiveInteger(row.id)) return false;
  if (truthyFlag(row.downloadonly) || truthyFlag(row.linkpremuim) || truthyFlag(row.premuim) || truthyFlag(row.premium)) return false;
  if (truthyFlag(row.drm) || truthyFlag(row.youtubelink)) return false;
  if (row.status !== undefined && !truthyFlag(row.status)) return false;
  return !!rowUrl(row);
}

function streamRowsForMovie(item) {
  if (item.enable_stream !== undefined && !truthyFlag(item.enable_stream)) return [];
  if (truthyFlag(item.premuim) || truthyFlag(item.premium)) return [];
  return Array.isArray(item.videos) ? item.videos : [];
}

async function loadSourceRows(identity) {
  if (identity.kind === "movie") {
    var raw = await requestJson("media/detail/" + identity.id);
    var item = responseObject(raw);
    if (positiveInteger(item.id) !== identity.id) throw error("EGYWATCH_STREAM_ID_MISMATCH", "Egywatch movie response did not match the selected work");
    if (normalizeType(item.type) && normalizeType(item.type) !== "movie") throw error("EGYWATCH_STREAM_TYPE_MISMATCH", "Egywatch returned a different content type");
    if (item.active !== undefined && !truthyFlag(item.active)) throw error("EGYWATCH_CONTENT_UNAVAILABLE", "Egywatch work is unavailable");
    return { rows: streamRowsForMovie(item), parent: item };
  }
  if (identity.kind === "episode") {
    var episode = await findEpisode(identity);
    if (!episode) throw error("EGYWATCH_EPISODE_NOT_FOUND", "Selected Egywatch episode is no longer available");
    if (episode.active !== undefined && !truthyFlag(episode.active)) throw error("EGYWATCH_CONTENT_UNAVAILABLE", "Egywatch episode is unavailable");
    if (episode.enable_stream !== undefined && !truthyFlag(episode.enable_stream)) return { rows: [], parent: episode };
    return { rows: Array.isArray(episode.videos) ? episode.videos : [], parent: episode };
  }
  throw error("EGYWATCH_INVALID_ID", "Unsupported Egywatch stream identity");
}

async function findEpisode(identity) {
  var season = { id: identity.seasonId };
  var rows = await loadPagedSeason(identity.mediaKind, season);
  for (var i = 0; i < rows.length; i += 1) {
    if (positiveInteger(rows[i] && rows[i].id) === identity.episodeId) return rows[i];
  }
  return null;
}

function streamToken(identity, videoId) {
  if (identity.kind === "movie") return "eyw1:movie:" + identity.id + ":" + videoId;
  return "eyw1:" + identity.mediaKind + ":" + identity.workId + ":" + identity.seasonId + ":" + identity.episodeId + ":" + videoId;
}

function parseStreamToken(value) {
  var token = text(value, 240);
  var movie = /^eyw1:movie:([1-9][0-9]{0,11}):([1-9][0-9]{0,11})$/.exec(token);
  if (movie) return { kind: "movie", id: Number(movie[1]), videoId: Number(movie[2]) };
  var episode = /^eyw1:(series|anime):([1-9][0-9]{0,11}):([1-9][0-9]{0,11}):([1-9][0-9]{0,11}):([1-9][0-9]{0,11})$/.exec(token);
  if (episode) return {
    kind: "episode", mediaKind: episode[1], workId: Number(episode[2]), seasonId: Number(episode[3]),
    episodeId: Number(episode[4]), videoId: Number(episode[5])
  };
  throw error("EGYWATCH_INVALID_STREAM_TOKEN", "Invalid Egywatch server selection");
}

function publicSubtitles(value) {
  var rows = Array.isArray(value) ? value : [];
  return rows.map(function (row) {
    if (!isObject(row)) return null;
    var url = safePublicUrl(row.url || row.link || row.subtitle_url);
    var language = text(row.lang || row.language || row.label, 40);
    if (!url || !language) return null;
    return { url: url, language: language, name: text(row.name || row.title, 100) || undefined };
  }).filter(Boolean).slice(0, 20);
}

function mapExtractedStreams(payload, identity, title, quality, subtitles) {
  var rows = payload && Array.isArray(payload.streams) ? payload.streams : [];
  return rows.map(function (row) {
    if (!isObject(row)) return null;
    var url = safePublicUrl(row.url);
    var type = text(row.type, 20).toLowerCase();
    if (!url || ["mp4", "hls", "dash"].indexOf(type) < 0) return null;
    // Keep only the extractor's output headers: it has already scoped the
    // original request headers to the verified media host and redirects.
    var headers = parseHeaders(row.headers);
    if (headers.blocked) return null;
    var stream = {
      pluginId: PLUGIN_ID,
      nativeId: identity.nativeId,
      url: url,
      title: "Egywatch",
      name: title,
      provider: "Egywatch",
      type: type,
      headers: headers.headers,
      subtitles: subtitles
    };
    var extractedQuality = text(row.quality, 80) || quality;
    if (extractedQuality) stream.quality = extractedQuality;
    return stream;
  }).filter(Boolean);
}

async function extractSelectedSource(identity, url, headers, title, quality, subtitles, sourceId, sourceName, referrer) {
  var bridge = typeof globalThis !== "undefined" && globalThis.__yume_extract_v1;
  if (typeof bridge !== "function") {
    throw error("EGYWATCH_EXTRACTOR_UNAVAILABLE", "YumeTV media verification is unavailable");
  }
  var request = {
    scopeId: PLUGIN_ID,
    url: url,
    sourceId: text(sourceId, 128) || undefined,
    sourceName: text(sourceName, 160) || undefined,
    headers: headers,
    timeoutMs: 20000,
    perAttemptTimeoutMs: 6000
  };
  if (referrer) request.referrer = referrer;
  else if (headers.Referer) request.referrer = headers.Referer;
  var raw;
  try {
    raw = await bridge(JSON.stringify(request));
  } catch (_) {
    throw error("EGYWATCH_EXTRACTION_FAILED", "YumeTV could not verify the selected media source");
  }
  var payload;
  try { payload = typeof raw === "string" ? JSON.parse(raw) : raw; }
  catch (_) { throw error("EGYWATCH_EXTRACTOR_INVALID_RESPONSE", "YumeTV returned an invalid media verification response"); }
  if (!isObject(payload) || !Array.isArray(payload.streams)) {
    throw error("EGYWATCH_EXTRACTOR_INVALID_RESPONSE", "YumeTV returned an invalid media verification response");
  }
  var streams = mapExtractedStreams(payload, identity, title, quality, subtitles);
  if (!streams.length) throw error("EGYWATCH_NO_PLAYABLE_STREAM", "YumeTV did not verify a playable media source");
  return streams;
}

function anime3rbEpisodePageUrl(value) {
  var url = safePublicUrl(value);
  return url && /^https:\/\/anime3rb\.com\/episode\/[a-z0-9][a-z0-9-]{0,199}\/[a-z0-9][a-z0-9-]{0,95}$/i.test(url)
    ? url : "";
}

function isAnime3rbHostUrl(value) {
  var url = safePublicUrl(value);
  return !!url && /^https:\/\/anime3rb\.com(?:\/|$)/i.test(url);
}

function anime3rbPlayerUrl(html) {
  var body = typeof html === "string" ? html : "";
  var match = /&quot;video_url&quot;:&quot;([\s\S]{1,12000}?)&quot;/i.exec(body) ||
    /"video_url"\s*:\s*"([^"\n]{1,12000})"/i.exec(body);
  if (!match) return "";
  var raw = match[1]
    .replace(/\\\//g, "/")
    .replace(/\\u0026/gi, "&")
    .replace(/&amp;/gi, "&")
    .replace(/&#0*38;/gi, "&")
    .replace(/&#x0*26;/gi, "&");
  var url = safePublicUrl(raw);
  if (!url) return "";
  var player = /^https:\/\/video\.vid3rb\.com\/player\/[a-z0-9-]{1,200}\?([^#\s]{1,8000})$/i.exec(url);
  if (!player || !/(?:^|&)token=[^&#\s]{1,2048}(?:&|$)/i.test(player[1]) ||
      !/(?:^|&)expires=[0-9]{1,16}(?:&|$)/i.test(player[1])) return "";
  return url;
}

async function prepareAnime3rbPlayer(url, headers) {
  var episodePage = anime3rbEpisodePageUrl(url);
  if (!episodePage) throw error("EGYWATCH_ANIME3RB_SOURCE_INVALID", "Egywatch Anime3rb source page is invalid");
  var pageHeaders = { Accept: "text/html,application/xhtml+xml", Referer: ANIME3RB_BASE + "/" };
  Object.keys(headers || {}).forEach(function (key) { pageHeaders[key] = headers[key]; });
  if (!pageHeaders.Referer) pageHeaders.Referer = ANIME3RB_BASE + "/";
  var response;
  try {
    response = await fetch(episodePage, {
      method: "GET",
      headers: pageHeaders,
      timeoutMs: 6000,
      maxResponseBytes: MAX_ANIME3RB_PAGE_BYTES
    });
  } catch (_) {
    throw error("EGYWATCH_ANIME3RB_PAGE_NETWORK_FAILED", "Egywatch Anime3rb episode page request failed");
  }
  if (!response || typeof response.text !== "function") {
    throw error("EGYWATCH_ANIME3RB_PAGE_INVALID", "Egywatch Anime3rb episode page response is invalid");
  }
  if (!response.ok) {
    throw error("EGYWATCH_ANIME3RB_PAGE_HTTP_" + String(response.status || 0), "Egywatch Anime3rb episode page request was refused");
  }
  var contentType = response.headers && typeof response.headers.get === "function"
    ? text(response.headers.get("content-type"), 120).toLowerCase() : "";
  if (contentType && contentType.indexOf("html") < 0) {
    throw error("EGYWATCH_ANIME3RB_PAGE_INVALID", "Egywatch Anime3rb response is not an HTML episode page");
  }
  var html;
  try { html = await response.text(); }
  catch (_) { throw error("EGYWATCH_ANIME3RB_PAGE_INVALID", "Egywatch Anime3rb episode page could not be read"); }
  if (typeof html !== "string" || !html.trim()) {
    throw error("EGYWATCH_ANIME3RB_PAGE_INVALID", "Egywatch Anime3rb episode page is empty");
  }
  if (html.slice(-"\n...[truncated]".length) === "\n...[truncated]") {
    throw error("EGYWATCH_ANIME3RB_PAGE_TRUNCATED", "Egywatch Anime3rb episode page was truncated");
  }
  if (html.length > MAX_ANIME3RB_PAGE_CHARS) {
    throw error("EGYWATCH_ANIME3RB_PAGE_TOO_LARGE", "Egywatch Anime3rb episode page exceeded its response limit");
  }
  var playerUrl = anime3rbPlayerUrl(html);
  if (!playerUrl) {
    throw error("EGYWATCH_ANIME3RB_PLAYER_URL_MISSING", "Egywatch Anime3rb episode page has no valid Vid3rb player URL");
  }
  return { url: playerUrl, referrer: episodePage };
}

function mapStreamOptions(identity, rows) {
  var output = [];
  var seen = Object.create(null);
  var seenUrls = Object.create(null);
  rows.forEach(function (row) {
    if (!playableRow(row)) return;
    var id = positiveInteger(row.id);
    var url = rowUrl(row);
    if (!id || seen[String(id)] || seenUrls[url]) return;
    var headers = parseHeaders(row.header, row.useragent);
    if (headers.blocked) return;
    seen[String(id)] = true;
    seenUrls[url] = true;
    var ordinal = output.length + 1;
    var label = "سيرفر " + ordinal;
    var option = {
      pluginId: PLUGIN_ID,
      nativeId: identity.nativeId,
      token: streamToken(identity, id),
      title: label,
      name: label,
      provider: "Egywatch"
    };
    var quality = qualityLabel(row);
    var language = text(row.lang, 40);
    if (quality) option.quality = quality;
    if (language) option.language = language;
    output.push(option);
  });
  return output;
}

async function getStreams(args) {
  args = isObject(args) ? args : {};
  var identity = nativeId(args.id || args.nativeId);
  if (identity.kind === "series" || identity.kind === "anime") {
    throw error("EGYWATCH_EPISODE_REQUIRED", "Select an Egywatch episode before requesting streams");
  }
  var source = await loadSourceRows(identity);
  var options = mapStreamOptions(identity, source.rows);
  return { options: options, streams: [] };
}

async function resolveStreamOption(args) {
  args = isObject(args) ? args : {};
  var identity = nativeId(args.id || args.nativeId);
  var selection = parseStreamToken(args.token);
  var valid = selection.kind === "movie"
    ? identity.kind === "movie" && selection.id === identity.id
    : identity.kind === "episode" && selection.mediaKind === identity.mediaKind && selection.workId === identity.workId &&
      selection.seasonId === identity.seasonId && selection.episodeId === identity.episodeId;
  if (!valid) throw error("EGYWATCH_STREAM_TOKEN_MISMATCH", "Selected Egywatch server belongs to a different work or episode");
  var source = await loadSourceRows(identity);
  var selected = null;
  for (var i = 0; i < source.rows.length; i += 1) {
    if (positiveInteger(source.rows[i] && source.rows[i].id) === selection.videoId && playableRow(source.rows[i])) {
      selected = source.rows[i];
      break;
    }
  }
  if (!selected) throw error("EGYWATCH_SERVER_UNAVAILABLE", "Selected Egywatch server is no longer available");
  var url = rowUrl(selected);
  var headers = parseHeaders(selected.header, selected.useragent);
  if (!url || headers.blocked) throw error("EGYWATCH_SERVER_UNAVAILABLE", "Selected Egywatch server is not available for playback");
  var label = text(selected.video_name, 100) || "Egywatch";
  var quality = qualityLabel(selected);
  var subtitles = publicSubtitles(source.parent && (source.parent.substitles || source.parent.subtitles));
  var extractorUrl = url;
  var extractorReferrer = null;
  if (isAnime3rbHostUrl(url)) {
    if (!anime3rbEpisodePageUrl(url)) {
      throw error("EGYWATCH_ANIME3RB_SOURCE_INVALID", "Egywatch Anime3rb source page path is not supported");
    }
    var prepared = await prepareAnime3rbPlayer(url, headers.headers);
    extractorUrl = prepared.url;
    extractorReferrer = prepared.referrer;
    if (!headers.headers.Referer) headers.headers.Referer = ANIME3RB_BASE + "/";
  }
  var streams = await extractSelectedSource(
    identity,
    extractorUrl,
    headers.headers,
    label,
    quality,
    subtitles,
    "row:" + String(selection.videoId),
    text(selected.server, 100) || label,
    extractorReferrer
  );
  var language = text(selected.lang, 40);
  if (language) streams.forEach(function (stream) { stream.language = language; });
  return { streams: streams, options: [] };
}

var plugin = {
  getHome: getHome,
  getCatalog: getCatalog,
  getCatalogFilters: getCatalogFilters,
  search: search,
  getDetails: getDetails,
  getStreams: getStreams,
  resolveStreamOption: resolveStreamOption
};

if (typeof module !== "undefined" && module.exports) module.exports = plugin;
if (typeof globalThis !== "undefined" && globalThis.__YUME_EGYWATCH_TESTING__ && typeof module !== "undefined" && module.exports) {
  module.exports.__test = {
    mapMedia: mapMedia,
    mapEpisode: mapEpisode,
    mapStreamOptions: mapStreamOptions,
    pageRows: pageRows,
    nativeId: nativeId,
    parseStreamToken: parseStreamToken,
    safePublicUrl: safePublicUrl,
    anime3rbEpisodePageUrl: anime3rbEpisodePageUrl,
    isAnime3rbHostUrl: isAnime3rbHostUrl,
    anime3rbPlayerUrl: anime3rbPlayerUrl,
    imageUrl: imageUrl,
    routeForCatalog: routeForCatalog
  }
}
