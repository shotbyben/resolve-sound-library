'use strict';
const { app, BrowserWindow, dialog, ipcMain, session } = require('electron');
const fs = require('fs'), path = require('path'), os = require('os');
const Resolve = require('./WorkflowIntegration.node'), place = require('./placement.js'), library = require('./library.js');
const ID = 'com.shotbyben.soundlibrary', PAGE = path.join(__dirname, 'ui', 'index.html');
const DATA = process.env.SOUND_LIBRARY_DATA || path.join(process.platform === 'win32' ? process.env.APPDATA : path.join(os.homedir(), 'Library/Application Support'), 'Sound Library Plugin');
const SETTINGS = path.join(DATA, 'settings.json');   // the chosen sound folder and the stars
app.setPath('userData', path.join(DATA, 'Electron'));

function settings() {
  let t; try { t = fs.readFileSync(SETTINGS, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return {}; throw e; }
  return JSON.parse(t);   // a damaged file is an error, so saving never replaces stars it could not read
}
function save(change) {
  const all = { ...settings(), ...change }; fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(SETTINGS + '.new', JSON.stringify(all, null, 1)); fs.renameSync(SETTINGS + '.new', SETTINGS);
}
let lib = null;
function useFolder(dir) { lib = library.open(dir, path.join(DATA, 'index.json')); }
try { const dir = settings().library; if (dir) useFolder(dir); } catch (e) { console.error(e); }
const need = () => { if (!lib) throw new library.LibraryError('Choose your sound folder first.'); return lib; };

let link = null;
async function resolve() {
  if (!link) {
    if (!(await Resolve.InitializePromise(ID))) throw new place.PlaceError('No connection to Resolve. Close this window and open it again from Workspace > Workflow Integrations.');
    link = await Resolve.GetResolvePromise();
    try { Resolve.RegisterCallback('ResolveQuit', () => app.quit()); } catch {}
  }
  return link;
}
let queue = Promise.resolve();   // one change in Resolve at a time, also with fast double clicks
const inTurn = fn => { const r = queue.then(fn); queue = r.catch(() => {}); return r; };
const handle = (name, fn) => ipcMain.handle(name, async (_e, ...a) => {
  try { return { ok: true, value: await fn(...a) }; }
  catch (e) {
    if (e instanceof place.PlaceError || e instanceof library.LibraryError) return { ok: false, message: e.message };
    console.error(name, e); return { ok: false, message: `Something went wrong (${name}): ${e?.message || e}` };
  }
});
ipcMain.on('base', e => { e.returnValue = lib ? lib.base : ''; });
handle('list', () => lib ? lib.list() : null);   // null: no folder chosen yet
handle('chooseFolder', async () => {
  const r = await dialog.showOpenDialog(BrowserWindow.getAllWindows()[0], { title: 'Choose your sound folder', properties: ['openDirectory'] });
  if (r.canceled || !r.filePaths[0]) return false;
  save({ library: r.filePaths[0] }); useFolder(r.filePaths[0]); return true;
});
handle('peaks', (id, n) => need().peaks(id, n));
handle('loadStars', () => settings().stars || []);
handle('saveStars', ids => { save({ stars: ids }); });
handle('addToTimeline', (id, o) => inTurn(async () => { const [s, p] = need().one(id); return (await place.toTimeline(await resolve(), s, p, { mode: o.align || 'auto', track: o.track || 'auto' })).message; }));
handle('addToPool', id => inTurn(async () => place.toMediaPool(await resolve(), need().one(id)[1])));

app.whenReady().then(() => {
  // the plugin works offline: the page can load local files only
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (_d, done) => done({ cancel: true }));
  const win = new BrowserWindow({ width: 1180, height: 780, minWidth: 380, minHeight: 320, title: 'Sound Library', backgroundColor: '#1b1b1c',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true, nodeIntegration: false } });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.loadFile(PAGE);
});
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => { try { if (link) Resolve.CleanUp(); } catch {} link = null; });
