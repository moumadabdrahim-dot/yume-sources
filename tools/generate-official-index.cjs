#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');

const ORIGIN = 'https://raw.githubusercontent.com/moumadabdrahim-dot/yume-sources/main/';
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const validId = value => typeof value === 'string' && /^[a-z0-9][a-z0-9._-]*$/i.test(value);

function readFile(root, relative) {
  if (typeof relative !== 'string' || !relative || relative.includes('\\') ||
      relative.startsWith('/') || relative.split('/').some(part => !part || part === '.' || part === '..') ||
      !/^[a-zA-Z0-9._/-]+$/.test(relative)) throw Error(`Unsafe path: ${relative}`);
  let current = root;
  for (const part of relative.split('/')) {
    current = path.join(current, part);
    if (fs.lstatSync(current).isSymbolicLink()) throw Error(`Symlink not allowed: ${relative}`);
  }
  if (!fs.statSync(current).isFile()) throw Error(`Not a file: ${relative}`);
  // Repository text files are normalized to LF in Git; hash the published bytes
  // even when Windows has checked them out using CRLF.
  const text = new TextDecoder('utf-8', { fatal: true }).decode(fs.readFileSync(current));
  return Buffer.from(text.replace(/\r\n/g, '\n'), 'utf8');
}

function generate(root) {
  const entries = [];
  const disabledPluginIds = [];
  const ids = new Set();
  const retiredIds = new Set();
  const retiredPath = 'plugins/retired-plugin-ids.json';
  if (fs.existsSync(path.join(root, retiredPath))) {
    const retired = JSON.parse(readFile(root, retiredPath).toString('utf8'));
    if (!Array.isArray(retired)) throw Error('Retired plugin IDs must be an array');
    for (const id of retired) {
      if (!validId(id)) throw Error('Invalid retired plugin id');
      const lower = id.toLowerCase();
      if (retiredIds.has(lower)) throw Error(`Duplicate retired plugin id: ${id}`);
      retiredIds.add(lower);
      ids.add(lower);
      disabledPluginIds.push(id);
    }
  }
  function addManifest(manifestPath, single = false) {
    const bytes = readFile(root, manifestPath);
    const manifest = JSON.parse(bytes.toString('utf8'));
    if (!manifest || typeof manifest.name !== 'string' || !manifest.name.trim() ||
        typeof manifest.version !== 'string' || !manifest.version.trim()) throw Error(`Invalid manifest: ${manifestPath}`);
    const scrapers = single ? [manifest] : manifest.scrapers;
    if (!Array.isArray(scrapers) || scrapers.length !== 1) throw Error(`Expected one scraper: ${manifestPath}`);
    for (const s of scrapers) {
      if (!s || typeof s !== 'object' || Array.isArray(s)) throw Error(`Invalid scraper: ${manifestPath}`);
      if (typeof s.id === 'string' && retiredIds.has(s.id.toLowerCase())) {
        throw Error(`Retired plugin id still has a manifest: ${s.id}`);
      }
      const disabled = s.enabled === false;
      if (!disabled && !single && s.autoInstall !== true) continue;
      const api = s.apiVersion ?? manifest.apiVersion;
      const capabilities = s.capabilities ?? manifest.capabilities;
      const catalogs = s.catalogs ?? manifest.catalogs;
      const groups = s.searchGroups ?? manifest.searchGroups;
      if (!validId(s.id) || (s.pluginId != null && s.pluginId !== s.id) ||
          typeof s.name !== 'string' || !s.name.trim() || typeof s.version !== 'string' || !s.version.trim() ||
          api !== 2 || !Array.isArray(capabilities) || capabilities.some(c => !['home','search','details','streams'].includes(c)) ||
          !Array.isArray(catalogs) || !catalogs.length || (capabilities.includes('search') && (!Array.isArray(groups) || !groups.length))) {
        throw Error(`Invalid or unsupported plugin: ${manifestPath}`);
      }
      const catalogIds = new Set();
      for (const catalog of catalogs) {
        if (!catalog || typeof catalog.id !== 'string' || !catalog.id.trim() || catalogIds.has(catalog.id) ||
            typeof catalog.title !== 'string' || !catalog.title.trim() ||
            !['movie','series','anime'].includes(catalog.type) || !Array.isArray(catalog.capabilities) ||
            !catalog.capabilities.length || catalog.capabilities.some(c => !['home','browse','search','pagination'].includes(c))) {
          throw Error(`Invalid catalog: ${manifestPath}`);
        }
        catalogIds.add(catalog.id);
      }
      const lower = s.id.toLowerCase();
      if (ids.has(lower)) throw Error(`Duplicate plugin id: ${s.id}`);
      ids.add(lower);
      if (typeof s.filename !== 'string' || !s.filename.endsWith('.js')) throw Error(`Invalid script filename: ${manifestPath}`);
      const scriptPath = single ? s.filename : `${path.posix.dirname(manifestPath)}/${s.filename}`;
      const code = readFile(root, scriptPath);
      const source = new TextDecoder('utf-8', { fatal: true }).decode(code);
      if (!source.trim() || source.includes('\0')) throw Error(`Invalid script: ${scriptPath}`);
      new vm.Script(source, { filename: scriptPath });
      if (disabled) {
        disabledPluginIds.push(s.id);
        continue;
      }
      entries.push({ id: s.id, name: s.name, version: s.version, apiVersion: api,
        autoInstall: true, manifestUrl: ORIGIN + manifestPath, manifestSha256: digest(bytes),
        scriptUrl: ORIGIN + scriptPath, scriptSha256: digest(code), capabilities });
    }
  }
  addManifest('manifest.json', true);
  const pluginsDir = path.join(root, 'plugins');
  for (const dir of fs.readdirSync(pluginsDir, { withFileTypes: true }).sort((a,b) => a.name.localeCompare(b.name, 'en'))) {
    if (!dir.isDirectory() || /(^|[-_.])lab($|[-_.])/i.test(dir.name)) continue;
    const manifestPath = `plugins/${dir.name}/manifest.json`;
    if (fs.existsSync(path.join(root, manifestPath))) addManifest(manifestPath);
  }
  entries.sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  disabledPluginIds.sort();
  return JSON.stringify({ schemaVersion: 1, plugins: entries, disabledPluginIds }, null, 2) + '\n';
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const check = args.includes('--check');
  const root = path.resolve(args.find(arg => arg !== '--check') || path.join(__dirname, '..'));
  const output = path.join(root, 'official-index.json');
  const result = generate(root); // Validate all inputs before touching output.
  if (!fs.existsSync(output) || fs.readFileSync(output, 'utf8') !== result) {
    if (check) throw Error('Official index is missing or out of date');
    const tmp = `${output}.${process.pid}.tmp`;
    try { fs.writeFileSync(tmp, result, { flag: 'wx' }); fs.renameSync(tmp, output); }
    finally { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); }
  }
}
module.exports = { generate };
