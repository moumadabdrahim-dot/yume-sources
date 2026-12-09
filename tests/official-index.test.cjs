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
const ids = root => JSON.parse(generate(root)).plugins.map(p => p.id);

test('current production manifests are discovered with matching hashes', () => {
  const root = path.resolve(__dirname, '..');
  const list = JSON.parse(generate(root)).plugins;
  for (const id of ['oscar','5tv','anime3rb','cimacloud','dramaworld','egywatch','kisskh']) assert.ok(list.some(e => e.id === id), id);
  assert.ok(list.every(e => /^[a-f0-9]{64}$/.test(e.manifestSha256) && /^[a-f0-9]{64}$/.test(e.scriptSha256)));
});
test('new plugin is discovered and its removal removes it', t => {
  const root = setup(t); plugin(root, 'newsource');
  assert.deepEqual(ids(root), ['newsource','oscar']);
  fs.rmSync(path.join(root, 'plugins', 'newsource'), { recursive:true });
  assert.deepEqual(ids(root), ['oscar']);
});
test('opted out and lab directories are excluded', t => {
  const root = setup(t); plugin(root, 'optout', { autoInstall:false }); plugin(root, 'foo-lab-phase4');
  assert.deepEqual(ids(root), ['oscar']);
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
  assert.equal(generate(root), generate(root));
  const script = path.resolve(__dirname, '../tools/generate-official-index.cjs');
  assert.equal(spawnSync(process.execPath, [script,root]).status, 0);
  const before = fs.readFileSync(path.join(root,'official-index.json'),'utf8');
  assert.equal(spawnSync(process.execPath, [script,root,'--check']).status, 0);
  plugin(root, 'broken', { filename:'missing.js' });
  assert.notEqual(spawnSync(process.execPath, [script,root]).status, 0);
  assert.equal(fs.readFileSync(path.join(root,'official-index.json'),'utf8'), before);
  fs.writeFileSync(path.join(root,'official-index.json'), '{}');
  assert.notEqual(spawnSync(process.execPath, [script,root,'--check']).status, 0);
  assert.equal(fs.readFileSync(path.join(root,'official-index.json'),'utf8'), '{}');
});
