'use strict';
const { test } = require('node:test'), A = require('node:assert'), p = require('../plugin/com.shotbyben.soundlibrary/placement.js'), { make } = require('./fake-resolve.js');
const riser = { file: 'Sounds/02 Risers/R (peak 4s).wav', hit: 4, dur: 6, label: '' }, hit = { file: 'Sounds/03 Hits/H.wav', hit: .2, dur: 2, label: '' };
const olds = r => JSON.stringify(r.T.map(t => t.items.filter(x => x.tag === 'old').map(x => [x.a, x.b])));
const news = r => r.T.flatMap((t, i) => t.items.filter(x => x.tag === 'new').map(x => [i + 1, x.a, x.b]));
const go = (r, s, o) => p.toTimeline(r.resolve, s, '/x/' + s.file, o);
test('timecode', () => {
  const f = (t, l) => p.frames(t, p.rate(l, t));
  A.equal(f('01:00:00:00', '25'), 90000); A.equal(f('01:00:00:00', '23.976'), 86400); A.equal(f('00:01:00;02', '29.97'), 1800); A.equal(f('00:10:00;00', '29.97 DF'), 17982);
  A.equal(f('01:00:00;00', '59.94'), 215784); A.equal(f('00:00:01:00', '29.97'), 30); A.equal(f('00:00:01:100', '120'), 220); A.equal(p.rate('23.976').fps, 24000 / 1001);
  A.throws(() => p.rate('?')); A.throws(() => p.frames('nope', p.rate('25')));
});
test('peak lands on the playhead', async () => {
  for (const [fps, sec] of [['24', 24], ['23.976', 24000 / 1001], ['25', 25], ['29.97', 30000 / 1001], ['50', 50], ['60', 60]]) {
    const r = make({ fps, now: '01:00:10:00', start: 3600 * Math.round(sec), tracks: [{ name: 'SFX' }] }), g = await go(r, riser);
    A.ok(Math.abs((g.record / sec + 4) - g.playhead / sec) <= .5 / sec + 1e-9, fps); A.equal(news(r).length, 1);
  }
});
test('the playhead stays, so a second sound lands on the same moment', async () => {
  const r = make({ tracks: [{ name: 'SFX' }] }), a = await go(r, riser), b = await go(r, riser);
  A.equal(r.now(), '01:00:10:00'); A.equal(b.record, a.record); A.notEqual(b.track, a.track);
});
test('hits start on the playhead, align can be forced', async () => {
  let g = await go(make({ tracks: [{ name: 'SFX' }] }), hit); A.equal(g.record, g.playhead);
  g = await go(make({ tracks: [{ name: 'SFX' }] }), hit, { mode: 'peak' }); A.equal(g.record, g.playhead - 5);
  g = await go(make({ tracks: [{ name: 'SFX' }] }), riser, { mode: 'start' }); A.equal(g.record, g.playhead);
});
test('never touches existing clips: SFX track busy, voice track free there', async () => {
  const r = make({ opt: { dur: { frames: 150 } }, tracks: [{ name: 'Voice', items: [[90000, 90100]] }, { name: 'SFX', items: [[90200, 90260]] }] }), o = olds(r);
  const g = await go(r, riser); A.equal(JSON.stringify(JSON.parse(olds(r)).slice(0, 2)), o); A.equal(g.track, 3); A.equal(r.T[2].name, 'SFX');
});
test('chosen busy or locked track is refused and nothing changes', async () => {
  const r = make({ tracks: [{ name: 'SFX', items: [[90200, 90260]] }, { name: 'B', locked: true }] }), o = olds(r);
  await A.rejects(go(r, riser, { track: 1 }), /already has a clip/); await A.rejects(go(r, riser, { track: 2 }), /locked/); await A.rejects(go(r, riser, { track: 9 }), /not in this timeline/);
  A.equal(olds(r), o); A.equal(news(r).length, 0); A.equal(r.T.length, 2);
});
test('a silent answer about a track is not taken for an empty track', async () => {
  const r = make({ tracks: [{ name: 'SFX', items: [[90200, 90260]] }], opt: { mute: 1 } }); await A.rejects(go(r, riser), /nothing was placed/); A.equal(news(r).length, 0);
});
test('layers go to their own track when there is one', async () => {
  const t = () => ({ tracks: [{ name: 'SFX Low' }, { name: 'SFX Mid' }, { name: 'SFX High' }] });
  A.equal((await go(make(t()), { ...hit, label: 'High' })).track, 3); A.equal((await go(make(t()), { ...hit, label: 'Low' })).track, 1);
});
test('near the start of the timeline the front is left out and the peak still lands', async () => {
  const r = make({ now: '01:00:01:00', tracks: [{ name: 'SFX' }] }), g = await go(r, riser), i = r.T[0].items[0].info;
  A.equal(g.record, 90000); A.equal(i.startFrame, 75); A.equal(90000 + 100 - i.startFrame, g.playhead); A.equal(i.endFrame, 150);
});
test('wrong place: only the new clip is taken out', async () => {
  const r = make({ tracks: [{ name: 'SFX', items: [[91000, 91100]] }], opt: { shift: 40 } }), o = olds(r); await A.rejects(go(r, hit), /taken out/); A.equal(olds(r), o); A.equal(news(r).length, 0);
});
test('failed append removes the empty track it made', async () => { const r = make({ tracks: [{ name: 'Voice', items: [[1, 2]] }], opt: { noAppend: true } }); await A.rejects(go(r, hit)); A.equal(r.T.length, 1); });
test('media pool: own bin, no second import, user stays in their bin', async () => {
  const r = make({ tracks: [{ name: 'SFX' }] }); A.match(await p.toMediaPool(r.resolve, '/a.wav'), /Added/); A.match(await p.toMediaPool(r.resolve, '/a.wav'), /Already/);
  A.equal(r.log.filter(x => x === 'Import').length, 1); A.equal(r.current(), 'Interviews'); A.equal(r.rootF.subs.filter(f => f.name === p.BIN).length, 1);
});
test('readable errors', async () => {
  await A.rejects(go(make({ opt: { noTimeline: true } }), hit), /Open a timeline/); await A.rejects(go(make({ opt: { noProject: true } }), hit), /Open a project/); await A.rejects(go(make({ opt: { noImport: true }, tracks: [{ name: 'SFX' }] }), hit), /could not import/);
});
