'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { generate } = require('../tools/generate-official-index.cjs');

function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'yume-index-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'plugins'));
  fs.writeFileSync(path.join(root, 'oscar.js'), 'var oscar = 1;');
  fs.writeFileSync(path.join(root, 'manifest.json'), JSON.stringify({ id:'oscar', name:'Oscar', version:'1.0.0', filename:'oscar.js', apiVersion:2, capabilities:['home'], catalogs:[{id:'home',title:'Home',type:'movie',capabilities:['home']}] }));
  return root;
}
function plugin(root, folder, opts = {}) {
  const dir = path.join(root, 'plugins', folder);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'source.js'), 'var plugin = 1;');
  const scraper = { id:folder, name:folder, version:'1.0.0', filename:'source.js', apiVersion:2, autoInstall:true, capabilities:['home'], catalogs:[{id:'home',title:'Home',type:'movie',capabilities:['home']}], ...opts };
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ name:folder, version:'1.0.0', scrapers:[scraper] }));
}
const index = root => JSON.parse(generate(root));
const ids = root => index(root).plugins.map(p => p.id);

test('current production manifests are discovered with matching hashes', () => {
  const root = path.resolve(__dirname, '..');
  const { schemaVersion, plugins: list, disabledPluginIds } = index(root);
  assert.equal(schemaVersion, 1);
  const ids = ['5tv', 'anime3rb', 'anime4up', 'cimacloud', 'dramaworld', 'egywatch', 'kisskh', 'oscar'];
  const manifests = ids.map(id => {
    const filename = id === 'oscar' ? 'manifest.json' : `plugins/${id}/manifest.json`;
    const manifest = JSON.parse(fs.readFileSync(path.join(root, filename), 'utf8'));
    return id === 'oscar' ? manifest : manifest.scrapers[0];
  });
  assert.deepEqual(manifests.map(manifest => manifest.id), ids);
  const retired = JSON.parse(fs.readFileSync(path.join(root, 'plugins/retired-plugin-ids.json'), 'utf8'));
  assert.deepEqual(retired, ['witanime']);
  assert.deepEqual(disabledPluginIds, [
    ...manifests.filter(manifest => manifest.enabled === false).map(manifest => manifest.id), ...retired
  ].sort());
  assert.deepEqual(list.map(entry => entry.id), manifests.filter(manifest =>
    manifest.enabled !== false && (manifest.id === 'oscar' || manifest.autoInstall === true)
  ).map(manifest => manifest.id));
  assert.ok(list.every(e => /^[a-f0-9]{64}$/.test(e.manifestSha256) && /^[a-f0-9]{64}$/.test(e.scriptSha256)));
});
test('new plugin is discovered and its removal removes it', t => {
  const root = setup(t); plugin(root, 'newsource');
  assert.deepEqual(ids(root), ['newsource','oscar']);
  fs.rmSync(path.join(root, 'plugins', 'newsource'), { recursive:true });
  assert.deepEqual(ids(root), ['oscar']);
});
test('retired IDs remain disabled without plugin files and cannot be reintroduced accidentally', t => {
  const root = setup(t);
  const retiredPath = path.join(root, 'plugins', 'retired-plugin-ids.json');
  fs.writeFileSync(retiredPath, JSON.stringify(['retired']));
  assert.deepEqual(ids(root), ['oscar']);
  assert.deepEqual(index(root).disabledPluginIds, ['retired']);
  plugin(root, 'source', { id: 'RETIRED', autoInstall: false });
  assert.throws(() => generate(root), /Retired plugin id still has a manifest/);
  fs.rmSync(path.join(root, 'plugins', 'source'), { recursive: true });
  fs.writeFileSync(retiredPath, JSON.stringify(['retired', 'RETIRED']));
  assert.throws(() => generate(root), /Duplicate retired plugin id/);
  fs.writeFileSync(retiredPath, JSON.stringify(['../invalid']));
  assert.throws(() => generate(root), /Invalid retired plugin id/);
});
test('opted out and lab directories are excluded', t => {
  const root = setup(t);
  plugin(root, 'optout', { autoInstall: false });
  plugin(root, 'foo-lab-phase4', { enabled: false });
  assert.deepEqual(ids(root), ['oscar']);
  assert.deepEqual(index(root).disabledPluginIds, []);
});
test('explicit disable and re-enable preserve automatic installation policy', t => {
  const root = setup(t);
  plugin(root, 'active', { enabled: true });
  plugin(root, 'first', { id: 'z-disabled', enabled: false });
  plugin(root, 'second', { id: 'a-disabled', enabled: false, autoInstall: false });
  assert.deepEqual(ids(root), ['active', 'oscar']);
  assert.deepEqual(index(root).disabledPluginIds, ['a-disabled', 'z-disabled']);

  plugin(root, 'first', { id: 'z-disabled', enabled: true });
  plugin(root, 'second', { id: 'a-disabled', enabled: true, autoInstall: false });
  assert.deepEqual(ids(root), ['active', 'oscar', 'z-disabled']);
  assert.deepEqual(index(root).disabledPluginIds, []);
});
test('the root single-plugin manifest supports disable and re-enable', t => {
  const root = setup(t);
  const filename = path.join(root, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(filename, 'utf8'));
  fs.writeFileSync(filename, JSON.stringify({ ...manifest, enabled: false }));
  assert.deepEqual(ids(root), []);
  assert.deepEqual(index(root).disabledPluginIds, ['oscar']);

  fs.writeFileSync(filename, JSON.stringify({ ...manifest, enabled: true }));
  assert.deepEqual(ids(root), ['oscar']);
  assert.deepEqual(index(root).disabledPluginIds, []);
});
test('invalid IDs and case-insensitive conflicts are rejected across both lists', t => {
  const root = setup(t);
  plugin(root, 'source', { id: '../invalid' });
  assert.throws(() => generate(root), /Invalid or unsupported plugin/);
  plugin(root, 'source', { id: '../invalid', enabled: false, autoInstall: false });
  assert.throws(() => generate(root), /Invalid or unsupported plugin/);
  plugin(root, 'source', { id: 'OSCAR', enabled: false });
  assert.throws(() => generate(root), /Duplicate plugin id/);
  plugin(root, 'source', { id: 'disabled', enabled: false });
  plugin(root, 'other', { id: 'DISABLED', enabled: false, autoInstall: false });
  assert.throws(() => generate(root), /Duplicate plugin id/);
});
test('disabled entries still require valid manifests and scripts', t => {
  const root = setup(t);
  const disabled = { enabled: false, autoInstall: false };
  plugin(root, 'source', { ...disabled, catalogs: [] });
  assert.throws(() => generate(root), /Invalid or unsupported plugin/);
  plugin(root, 'source', { ...disabled, filename: '../outside.js' });
  assert.throws(() => generate(root), /Unsafe path/);
  plugin(root, 'source', { ...disabled, filename: 'missing.js' });
  assert.throws(() => generate(root), /ENOENT/);
  plugin(root, 'source', disabled);
  fs.writeFileSync(path.join(root, 'plugins', 'source', 'source.js'), 'const = ;');
  assert.throws(() => generate(root), SyntaxError);
});
test('duplicate IDs, unsafe paths, missing or malformed files fail generation', t => {
  const root = setup(t); plugin(root, 'a', { id:'oscar' });
  assert.throws(() => generate(root), /Duplicate/);
  plugin(root, 'a', { filename:'../outside.js' }); assert.throws(() => generate(root), /Unsafe/);
  plugin(root, 'a'); fs.unlinkSync(path.join(root,'plugins','a','source.js')); assert.throws(() => generate(root));
  plugin(root, 'a'); fs.writeFileSync(path.join(root,'plugins','a','source.js'), 'const = ;'); assert.throws(() => generate(root));
});
test('generation is deterministic and failure leaves existing index untouched', t => {
  const root = setup(t); plugin(root, 'valid');
  plugin(root, 'disabled', { enabled: false });
  assert.equal(generate(root), generate(root));
  const script = path.resolve(__dirname, '../tools/generate-official-index.cjs');
  const inputPaths = ['manifest.json', 'oscar.js', 'plugins/valid/manifest.json', 'plugins/valid/source.js',
    'plugins/disabled/manifest.json', 'plugins/disabled/source.js'];
  const inputBytes = () => inputPaths.map(relative => fs.readFileSync(path.join(root, relative)));
  const inputsBefore = inputBytes();
  assert.equal(spawnSync(process.execPath, [script,root]).status, 0);
  const before = fs.readFileSync(path.join(root,'official-index.json'),'utf8');
  assert.equal(spawnSync(process.execPath, [script,root,'--check']).status, 0);
  assert.deepEqual(inputBytes(), inputsBefore);
  plugin(root, 'broken', { filename:'missing.js' });
  assert.notEqual(spawnSync(process.execPath, [script,root]).status, 0);
  assert.equal(fs.readFileSync(path.join(root,'official-index.json'),'utf8'), before);
  fs.writeFileSync(path.join(root,'official-index.json'), '{}');
  assert.notEqual(spawnSync(process.execPath, [script,root,'--check']).status, 0);
  assert.equal(fs.readFileSync(path.join(root,'official-index.json'),'utf8'), '{}');
});
