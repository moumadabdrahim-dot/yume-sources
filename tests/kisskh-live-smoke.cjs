"use strict";

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const crypto = require("node:crypto");

function wordArray(bytes) {
  const value = Buffer.from(bytes), words = [];
  for (let i = 0; i < value.length; i++) words[i >>> 2] = (words[i >>> 2] || 0) | (value[i] << (24 - (i % 4) * 8));
  return { words, sigBytes: value.length, _bytes: value, toString(encoder) { return encoder ? encoder.stringify(this) : value.toString("hex"); } };
}
function bytesOf(value) {
  if (value && Buffer.isBuffer(value._bytes)) return value._bytes;
  const out = Buffer.alloc(value.sigBytes);
  for (let i = 0; i < value.sigBytes; i++) out[i] = (value.words[i >>> 2] >>> (24 - (i % 4) * 8)) & 255;
  return out;
}
const CryptoJS = {
  enc: {
    Utf8: { parse: value => wordArray(Buffer.from(String(value), "utf8")), stringify: value => bytesOf(value).toString("utf8") },
    Latin1: { parse: value => wordArray(Buffer.from(String(value), "latin1")) },
    Hex: { parse: value => wordArray(Buffer.from(String(value), "hex")), stringify: value => bytesOf(value).toString("hex") },
    Base64: { parse: value => wordArray(Buffer.from(String(value), "base64")) }
  },
  mode: { CBC: "CBC" }, pad: { NoPadding: "NoPadding", Pkcs7: "Pkcs7" },
  AES: {
    encrypt(value, key, options) { const cipher = crypto.createCipheriv("aes-128-cbc", bytesOf(key), bytesOf(options.iv)); cipher.setAutoPadding(options.padding !== "NoPadding"); return { ciphertext: wordArray(Buffer.concat([cipher.update(bytesOf(value)), cipher.final()])) }; },
    decrypt(value, key, options) { const decipher = crypto.createDecipheriv("aes-128-cbc", bytesOf(key), bytesOf(options.iv)); decipher.setAutoPadding(options.padding !== "NoPadding"); return wordArray(Buffer.concat([decipher.update(bytesOf(value.ciphertext || value)), decipher.final()])); }
  }
};

function boundedFetch(url, init = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Number(init.timeoutMs) || 15000);
  const options = { method: init.method || "GET", headers: init.headers || {}, signal: controller.signal };
  return fetch(url, options).finally(() => clearTimeout(timer));
}

function loadPlugin(extractor) {
  const source = fs.readFileSync(path.resolve(__dirname, "..", "plugins", "kisskh", "kisskh.js"), "utf8");
  const context = { module: { exports: {} }, console, JSON, Promise, Date, Math, Number, String, Object, Array, RegExp, encodeURIComponent, decodeURIComponent, isFinite, setTimeout, clearTimeout, fetch: boundedFetch, CryptoJS, __YUME_KISSKH_TESTING__: true, __yume_extract_v1: extractor };
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(source, context, { filename: "kisskh.js" });
  return context.module.exports;
}

async function main() {
  const extractionRequests = [];
  const plugin = loadPlugin(async raw => {
    const request = JSON.parse(raw); extractionRequests.push(request);
    const manifest = await boundedFetch(request.url, { headers: request.headers, timeoutMs: 15000 });
    const body = await manifest.text();
    if (!manifest.ok || !/^#EXTM3U/m.test(body)) return JSON.stringify({ streams: [], errorCode: "MEDIA_SIGNATURE_INVALID" });
    return JSON.stringify({ streams: [{ url: request.url, type: "HLS", quality: "Auto", headers: request.headers, extractorId: "hls" }] });
  });
  const manifest = JSON.parse(fs.readFileSync(path.resolve(__dirname, "..", "plugins", "kisskh", "manifest.json"), "utf8"));
  const catalogs = manifest.scrapers[0].catalogs;
  const catalogResults = [];
  for (const catalog of catalogs) {
    const result = await plugin.getCatalog({ catalogId: catalog.id, type: catalog.type, filters: {}, cursor: null });
    if (!result.items.length) throw new Error(`empty live catalog: ${catalog.id}`);
    catalogResults.push({ id: catalog.id, count: result.items.length, total: result.page.total, firstId: result.items[0].nativeId });
  }

  const search = await plugin.search({ query: "Love", groupId: "series" });
  if (!search.items.length) throw new Error("live search returned no items");
  const details = await plugin.getDetails({ id: search.items[0].nativeId });
  if (!details.item || !details.item.nativeId) throw new Error("live details missing item");
  if (!Array.isArray(details.episodes)) throw new Error("live details missing episodes array");

  const liveId = "kisskh:episode:series:10606:201756";
  const streamOptions = await plugin.getStreams({ id: liveId });
  const resolved = await plugin.resolveStreamOption({ id: liveId, token: streamOptions.options[0].token });
  if (!resolved.streams.length) throw new Error("live playback returned no streams");
  const additionalPlayback = [];
  for (const sample of [
    { title: "Saving Cherry (2026)", type: "series", workId: 10606, episodeId: 230479 },
    { title: "Against the Gods Season 2", type: "anime", workId: 12814, episodeId: 230456 }
  ]) {
    const id = `kisskh:episode:${sample.type}:${sample.workId}:${sample.episodeId}`;
    const options = await plugin.getStreams({ id });
    const beforeResolve = extractionRequests.length;
    const result = await plugin.resolveStreamOption({ id, token: options.options[0].token });
    if (!result.streams.length) throw new Error(`live playback returned no streams for ${sample.episodeId}`);
    additionalPlayback.push({
      title: sample.title,
      episodeId: sample.episodeId,
      sourceCount: extractionRequests.length - beforeResolve,
      streamCount: result.streams.length,
      type: result.streams[0].type
    });
  }
  const subtitleKey = plugin.__test.generateKkey(201756, "VgV52sWhwvBSf8BsM3BRY9weWiiCbtGp");
  const subtitleRows = await (await boundedFetch(`https://kisskh.is${plugin.__test.subtitleApiPath(201756, subtitleKey)}`)).json();
  const arabicRow = subtitleRows.find(row => row.label === "Arabic");
  if (!arabicRow) throw new Error("live Arabic subtitle missing");
  const transformedArabic = plugin.__test.transformTxtBody(await (await boundedFetch(arabicRow.src)).text(), true);

  process.stdout.write(JSON.stringify({
    checkedAt: new Date().toISOString(),
    origin: "https://kisskh.is",
    catalogs: catalogResults,
    search: { count: search.items.length, firstId: search.items[0].nativeId },
    details: { id: details.item.nativeId, type: details.item.type, episodeCount: details.episodes.length },
    playback: { episodeId: 201756, sourceCount: 1, streamCount: resolved.streams.length, type: resolved.streams[0].type },
    additionalPlayback,
    subtitles: { listed: subtitleRows.length, languages: subtitleRows.map(row => row.label), arabicDecrypted: /[\u0600-\u06ff]/.test(transformedArabic.text), arabicCueCount: (transformedArabic.text.match(/^\d+$/gm) || []).length, playerVisibleCount: resolved.streams[0].subtitles.length }
  }, null, 2) + "\n");
}

main().catch(error => {
  process.stderr.write(JSON.stringify({ ok: false, error: String(error && error.message || error) }) + "\n");
  process.exitCode = 1;
});
