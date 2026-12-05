# Yume source plugins

This repository publishes Yume Plugin API v2 sources. Each plugin has its own
manifest URL under `plugins/<id>/manifest.json`; add that manifest URL in YumeTV
to install or update the corresponding source. The repository-root `manifest.json`
is the legacy OscarTV manifest and is not a central index of all plugins.

## Kisskh

- ID: `kisskh`
- Version: `0.1.0-rc.12` (release candidate)
- Manifest: `https://raw.githubusercontent.com/moumadabdrahim-dot/yume-sources/main/plugins/kisskh/manifest.json`
- Runtime: `plugins/kisskh/kisskh.js`
- Local tests: `node --test tests/kisskh.test.cjs`
- Bounded live smoke: `node tests/kisskh-live-smoke.cjs`

The Kisskh plugin provides Arabic-subtitle-filtered movie and series catalogs
with explicit movie/series Discover route types, static Arabic Discover
filters, search, details, episodes, stream resolution, inline SRT subtitles,
Upcoming exclusion, and conservative trailing release-year normalization for
metadata matching. Anime remains
available in its home catalog and its separate search group, but is excluded
from Discover: the host has only movie/series selectors, and an anime catalog
mapped to `series` is combined with ordinary series routes when no category is
selected. List rows omit their content type; when a row does provide a
recognized type, the mapper now rejects a mismatch with the requested catalog
or search group. Kisskh's Search endpoint ignores the subtitle filter, so
search remains general; the plugin does not claim Arabic-only search. Live
checks use public episode data and do not download complete video files.

rc.10 filters explicit 18+ ratings/adult flags/adult tags and the Kisskh
`Uncensored` label from catalog and search cards, and rechecks details before
showing details or permitting legacy stream tokens. A bounded metadata-only
probe confirmed Search returns `Laplap` (ID `14165`) with `label: " Uncensored"`;
the details response omits that label, so the ID is also explicitly blocked.
This is a conservative partial safeguard, not a guarantee that Kisskh exposes
reliable age metadata for every adult work; unknown or unlabeled items cannot be
reliably classified from the observed API schema.

rc.11 exposes one explicit Discover route per type (the base Arabic-subtitled
series and movie catalogs). The four specialized series catalogs retain their
Home, browse, and pagination capabilities but have no `discoverType`, so the
host keeps their Home sections and View All targets without adding duplicate
Discover filter controls. Discover's optional country and status filters omit
their explicit `0` rows because the host supplies an automatic All/reset
choice; reset still removes the selection and the plugin sends `country=0` or
`status=0`. Sort is required in Discover and starts at `order=2` (آخر تحديث).

rc.12 resolves the video endpoint and subtitle endpoint concurrently, starts
central source verification as soon as the video endpoint succeeds, and treats
subtitle-only HTTP/network/decryption failures as nonfatal. The combined API v2
response still waits for the subtitle attempt so available Arabic subtitle data
is retained. Playback API failures now preserve stage/status-specific codes.

## OscarTV

This repository publishes the OscarTV plugin for Yume Plugin API v2. Production executes the single-file plugin in Yume's QuickJS runtime using its built-in `fetch`, `CryptoJS`, and Cheerio-compatible bridge. Node.js is used only for local and live smoke tests.

## Runtime files

- `manifest.json` — v2 manifest with independent movies, series, and anime catalogs.
- `plugins/oscartv-v2.js` — self-contained API v2 runtime plugin.
- `plugins/oscartv.js` — retained API v1 rollout file for clients with a cached old manifest.
- `tests/` — deterministic API mapping/signer tests, live smoke, and the signer vector.
- `docs/OSCARTV_RECONSTRUCTION.md` — architecture, API mapping, playback behavior, evidence status, monitoring design, and production gaps.

## API map and current evidence

API host declared by the extracted app: `https://ostvapp.cam`. The Yume v2 plugin uses the published OscarTV API origin `https://ostv-11-11.xyz`, which was verified from Windows during this update.

- Catalogs/search: `GET /api/movies/`, `/api/series/`, `/api/anime/` with `page`, `limit`, optional `search`, and supported catalog filters. Each Yume catalog request calls one matching endpoint.
- Movie details and embedded watch links: `GET /api/movies/show.php?id=…`.
- Series details: `GET /api/series/show.php?id=…`; seasons: `/api/seasons/?series_id=…`; episode pages: `/api/episodes/?season_id=…&per_page=100&page=…`.
- Anime details (including embedded seasons): `/api/anime/show.php?id=…`; episode pages: `/api/anime/episodes/?season_id=…&per_page=100&page=…`.
- Episode links: series `/api/episodes/show.php?id=…`, then `/api/watch_links/?episode_id=…`; anime `/api/anime/episodes/show.php?id=…`.
- Iron signature compatibility code runs locally; the third-party `flech.tn` signer is not called. `tests/fixtures/iron-signer.json` remains a deterministic vector, while live requests using the local signer returned HTTP 200 from `ostv-11-11.xyz` and retrieved current catalog, details, episode and WatchLink data. Requests to the extracted app host `ostvapp.cam` returned a Cloudflare HTML 403, including when the published signer helper was used.

Catalog cursors are Oscar's positive numeric page numbers encoded as strings. Metadata includes source-provided titles, posters, banner, release year, rating, story, genres, native IDs, and validated `tmdb_id` / `imdb_id` values when Oscar supplies them. The plugin does not make extra details requests for catalog items or perform TMDB lookup.

The old CloudStream resolver delegates arbitrary hosts to a dynamic extractor system and does not enumerate a stable host list. This plugin only handles direct media, SeriesMP4 iframe wrappers, explicit HTML media nodes, and Yandex direct/redirect media when the final URL or MIME identifies playable media. No CloudStream dependency or generic extractor framework is included; unknown embed hosts can remain unresolved.

The v1 file remains available during rollout. Stream options with a provider WatchLink ID keep only that ID in their token and fetch a fresh selected link at resolution time; legacy links without an ID retain the compatible URL-bearing token. A fresh Windows check retrieved House of the Dragon S1E1 WatchLinks, resolved the fourth Yume option by stable ID, and read its HLS manifest: the response was a finite 65:36 VOD playlist with no redirect. No media segment was fetched or played, so actual episode content and full playback remain unverified; the one-minute warning was not observed in the manifest response.

## Update monitoring

The Windows GitHub Actions workflow checks the official OscarTV APK release, verifies package/version/digest/certificate, compares relevant JADX source fingerprints, runs the plugin suite, and uploads a review artifact. It does not change the baseline, publish code, or deploy automatically. A new signing identity or breaking source change requires manual review.

## Tests

From this directory:

- `node --test tests/oscartv.test.cjs tests/oscartv-v2.test.cjs`
- `node tests/live-smoke.cjs` (bounded requests to the live API)

The deterministic plugin suite currently passes 80 tests. A live smoke returning HTTP 403 is reported as an access failure, not as a content/playback result.
