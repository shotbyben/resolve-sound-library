// Runs the real plugin, page included, in Electron with a stand-in for Resolve and generated sounds.
'use strict';
const { app, BrowserWindow, dialog } = require('electron'), Module = require('module'), fs = require('fs'), os = require('os'), path = require('path');
const { make } = require('./fake-resolve.js'), sounds = require('./make-sounds.js');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'plugin-')), dir = path.join(tmp, 'My sounds');
sounds.indexed(dir); process.env.SOUND_LIBRARY_DATA = path.join(tmp, 'data');
const fake = make({ now: '01:00:10:00', opt: { dur: { frames: 75 } }, tracks: [{ name: 'Voice', items: [[90000, 91000]] }, { name: 'SFX' }] });
const load = Module._load;
Module._load = function (id, ...a) {
  if (String(id).endsWith('WorkflowIntegration.node')) return { InitializePromise: async () => true, GetResolvePromise: async () => fake.resolve, RegisterCallback: () => true, CleanUp: () => true };
  return load.call(this, id, ...a);
};
dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] });
const problems = [], R = [], ok = (n, v) => { R.push((v ? 'ok   ' : 'FAIL ') + n); };
app.on('web-contents-created', (_e, w) => { w.on('console-message', e => { if (e.level === 'error') problems.push(e.message); }); w.on('preload-error', (_x, _p, e) => problems.push(String(e))); });
require('../plugin/com.shotbyben.soundlibrary/main.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
const done = code => { console.log(R.join('\n')); if (problems.length) console.log('page errors:\n' + problems.join('\n')); app.exit(code); };
setTimeout(() => { R.push('FAIL timeout'); done(2); }, 60000);
app.whenReady().then(async () => {
  try {
    await wait(300);
    const w = BrowserWindow.getAllWindows()[0]; if (w.webContents.isLoading()) await new Promise(r => w.webContents.once('did-finish-load', r));
    const js = s => w.webContents.executeJavaScript(s), text = id => js(`document.getElementById('${id}').innerText`), rows = () => js(`document.querySelectorAll('.row').length`);
    const until = async (n, f) => { for (let i = 0; i < 60; i++) { if (await f()) return ok(n, true); await wait(100); } ok(n, false); };
    const key = k => js(`dispatchEvent(new KeyboardEvent('keydown',{key:${JSON.stringify(k)},bubbles:true}))`);
    await until('asks for a folder at first', async () => /Choose the folder/.test(await text('emptyText')) && js(`!document.getElementById('pick').hidden`));
    await js(`document.querySelector('#kinds button').click()`);
    ok('still asks for a folder after a click on a filter', /Choose the folder/.test(await text('emptyText')) && await js(`!document.getElementById('pick').hidden`));
    await js(`document.getElementById('pick').click()`);
    await until('lists the chosen folder', async () => await rows() === 2);
    ok('shows maker, pack and mix sources', /Test Maker · Test Pack/.test(await text('list')) && /Mix of A, B/.test(await text('list')));
    ok('shows the layer filter', await js(`!document.getElementById('layers').hidden`));
    await js(`document.querySelector('.row').click()`);
    await until('plays a sound with an awkward file name', async () => /^0\.[1-9]|^[1-9]/.test(await text('time')));
    await key('s'); await until('stars', async () => JSON.stringify(await js('SFX_HOST.loadStars()')).includes('riser #1'));
    await js(`document.getElementById('add').click()`);
    await until('adds with its peak on the playhead', async () => /On A2 SFX, peak on the playhead/.test(await text('toast')));
    const c = fake.T[1].items[0]; ok('the clip starts 2.5 s before the playhead', c && c.a === 90250 - Math.round(2.5 * 25));
    await js(`document.getElementById('pool').click()`); await until('media pool', async () => /bin/.test(await text('toast')));
    ok('voice clip untouched', fake.T[0].items.length === 1 && fake.T[0].items[0].a === 90000);
    ok('readable error', await js(`SFX_HOST.addToTimeline({id:'../x'},{}).then(()=>0,e=>e.message)`) === 'This sound is not in the library.');
    ok('no Node in the page', await js(`typeof require=='undefined'&&typeof process=='undefined'`));
    ok('no page errors', !problems.length);
    ok('internet blocked', await js(`fetch('https://example.com').then(()=>false,()=>true)`));
    if (process.env.SHOT) fs.writeFileSync(process.env.SHOT, (await w.webContents.capturePage()).toPNG());
  } catch (e) { R.push('FAIL ' + (e.stack || e)); }
  done(R.some(l => l.startsWith('FAIL')) ? 1 : 0);
});
