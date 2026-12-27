'use strict';
const { test } = require('node:test'), A = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path');
const { open } = require('../plugin/com.shotbyben.soundlibrary/library.js'), make = require('./make-sounds.js');
const tmp = t => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sounds-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
test('a plain folder: names, groups, length and loudest point', async t => {
  const d = tmp(t), cache = path.join(d, '.cache/index.json'); make.folder(d); const lib = open(d, cache), L = await lib.list(), by = n => L.find(s => s.name === n);
  A.deepEqual(L.map(s => s.name).sort(), ['Loose sound', 'Test hit', 'Test riser #1 & 50%', 'Test riser 2']);
  A.equal(by('Test hit').kind, 'Hits'); A.equal(by('Loose sound').kind, 'Sounds');
  for (const [n, dur, peak] of [['Test riser #1 & 50%', 3, 2.5], ['Test riser 2', 2, 1.5], ['Test hit', 1, .1], ['Loose sound', 1, .5]]) { A.ok(Math.abs(by(n).duration - dur) < .001, n); A.ok(Math.abs(by(n).peak - peak) < .05, n + ' ' + by(n).peak); }
  const p = await lib.peaks(by('Test riser 2').id, 100), i = p.indexOf(1); A.equal(p.length, 100); A.ok(i > 68 && i < 82);
  A.deepEqual(await open(d, cache).list(), L);   // second time from the cache
  make.wav(path.join(d, 'Hits/New.wav'), { seconds: 1, peak: .3 }); A.equal((await lib.list()).length, 5);
});
test('a folder with an index', async t => {
  const d = tmp(t); make.indexed(d); const L = await open(d).list();
  A.equal(L.length, 2); A.equal(L[0].maker, 'Test Maker'); A.equal(L[0].pack, 'Test Pack'); A.equal(L[0].layer, 'wide'); A.equal(L[1].layer, 'full'); A.deepEqual(L[1].sources, ['A', 'B']);
});
test('only files in the library', async t => {
  const d = tmp(t); make.folder(d); const lib = open(d, path.join(d, '.c.json')); await lib.list();
  A.throws(() => lib.one('../../etc/hosts'), /not in the library/); A.throws(() => lib.one('notes.txt'), /not in the library/);
  await A.rejects(open(path.join(d, 'gone')).list(), /not there/);
});
