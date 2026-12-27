// Gives the page one object, window.SFX_HOST. The page has no other access to the computer or to Resolve.
'use strict';
const { contextBridge, ipcRenderer } = require('electron');
const idOf = s => typeof s === 'string' ? s : String(s?.id ?? '');
const call = async (name, ...a) => { const r = await ipcRenderer.invoke(name, ...a); if (!r.ok) throw new Error(r.message); return r.value; };
contextBridge.exposeInMainWorld('SFX_HOST', {
  list: () => call('list'),
  chooseFolder: () => call('chooseFolder'),
  audioUrl: sound => ipcRenderer.sendSync('base') + idOf(sound).split('/').map(encodeURIComponent).join('/'),
  peaks: (sound, n) => call('peaks', idOf(sound), n),
  loadStars: () => call('loadStars'),
  saveStars: ids => call('saveStars', Array.from(ids, String)),
  addToTimeline: (sound, o) => call('addToTimeline', idOf(sound), { align: o?.align, track: o?.track }),
  addToPool: sound => call('addToPool', idOf(sound)),
});
