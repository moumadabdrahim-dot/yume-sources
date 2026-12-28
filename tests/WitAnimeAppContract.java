import com.nuvio.app.features.plugins.PluginAction;
import com.nuvio.app.features.plugins.PluginActionResult;
import com.nuvio.app.features.plugins.PluginManifestParser;
import com.nuvio.app.features.plugins.runtime.PluginActionResponseParser;
import com.nuvio.app.features.streams.StreamFetchSupportKt;
import com.nuvio.app.features.watchprogress.WatchProgressModelsKt;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import kotlinx.serialization.json.Json;
import kotlinx.serialization.json.JsonArray;
import kotlinx.serialization.json.JsonObject;
import kotlinx.serialization.json.JsonPrimitive;

/**
 * Run against the Full Android classes.jar and its Kotlin/serialization dependencies.
 * Receives the contract payloads emitted by witanime.test.cjs on UTF-8 stdin.
 */
class WitAnimeAppContract {
    public static void main(String[] args) throws Exception {
        var manifest = PluginManifestParser.INSTANCE.parse(Files.readString(Path.of(args[0])));
        var plugin = manifest.getScrapers().get(0);
        require("witanime".equals(plugin.getId()), "Manifest identity");
        require(plugin.getCatalogs().size() == 8, "Manifest catalogs");
        require(plugin.getCatalogs().get(6).getFilters().size() == 10, "Series filter declarations");
        require(plugin.getCatalogs().get(7).getFilters().size() == 5, "Movie filter declarations");
        require(plugin.getSearchGroups().size() == 2, "Manifest search groups");
        var raw = new String(System.in.readAllBytes(), StandardCharsets.UTF_8);
        var records = (JsonArray) Json.Default.parseToJsonElement(raw);
        require(records.size() == 8, "Expected one record per action plus movie details");
        for (var record : records) {
            var entry = (JsonObject) record;
            var action = PluginAction.valueOf(((JsonPrimitive) entry.get("action")).getContent());
            var actionArgs = (JsonObject) entry.get("args");
            var result = PluginActionResponseParser.INSTANCE.parse(
                plugin.getId(), action, actionArgs, entry.get("output").toString(),
                plugin.getCatalogs(), plugin.getSearchGroups()
            );
            switch (action) {
                case HOME -> require(((PluginActionResult.Home) result).getSections().size() == 6, "Home section contract");
                case CATALOG -> require(((PluginActionResult.Catalog) result).getResult().getPage().getHasMore(), "Browse cursor");
                case CATALOG_FILTERS -> require(((PluginActionResult.CatalogFilters) result).getResult().getFilters().isEmpty(), "No invented filters");
                case SEARCH -> require(((PluginActionResult.Search) result).getItems().get(0).getType().equals("movie"), "Typed search");
                case DETAILS -> {
                    var details = ((PluginActionResult.Details) result).getItem();
                    if (details.getType().equals("movie")) {
                        require(details.getHasParentStreams() && details.getEpisodes().isEmpty(), "Movie playback contract");
                    } else {
                        var episodes = details.getEpisodes();
                        require(episodes.size() == 4, "Retained episodes");
                        var fractional = episodes.get(1);
                        require(fractional.getNativeId().endsWith("/12.5") && fractional.getEpisode() == null, "Fractional episode identity");
                        require(StreamFetchSupportKt.isValidYumeStreamRequestId(fractional.getNativeId(), "series", plugin.getId()), "Fractional episode stream routing");
                        require(WatchProgressModelsKt.buildPlaybackVideoId(
                            details.getNativeId(), fractional.getSeason(), fractional.getEpisode(), fractional.getNativeId()
                        ).equals(fractional.getNativeId()), "Progress identity falls back to the native episode ID");
                        require(details.getExternalIds().getTmdb().equals("11"), "Typed TMDB identity");
                    }
                }
                case STREAMS -> require(((PluginActionResult.Streams) result).getOptions().size() == 4, "Deferred options");
                case RESOLVE_STREAM_OPTION -> {
                    var stream = ((PluginActionResult.Streams) result).getStreams().get(0);
                    require(stream.getType().equals("hls") && stream.getUrl().endsWith("/master.m3u8"), "HLS master manifest");
                    require(stream.getSubtitles().size() == 2, "Explicit subtitle tracks");
                }
                default -> throw new AssertionError("Unexpected action " + action);
            }
            System.out.println("PASS " + action);
        }
    }

    private static void require(boolean condition, String message) {
        if (!condition) throw new AssertionError(message);
    }
}
