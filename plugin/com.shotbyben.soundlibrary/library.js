// Reads a folder of sounds. Nothing is copied or changed there.
// With a library.js index in the folder, names, makers and layers come from it. Without one, every WAV file is listed under its own file name, grouped by subfolder.
'use strict';
const fs = require('fs'), path = require('path'), { pathToFileURL } = require('url'), wav = require('./wav.js');
class LibraryError extends Error {}
function open(root, cacheFile) {
  let sounds = new Map(), stamp = 0;
  const index = path.join(root, 'library.js');
  function fromIndex(mtime) {
    if (mtime === stamp) return;   // also picks up sounds added while the window is open
    const s = fs.readFileSync(index, 'utf8');
    sounds = new Map(JSON.parse(s.slice(s.indexOf('=') + 1).trim().replace(/;$/, '')).map(x => [x.file, x])); stamp = mtime;
  }
  async function walk(dir, out = []) {
    for (const e of await fs.promises.readdir(dir, { withFileTypes: true })) {
      if (e.name.startsWith('.')) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) await walk(p, out); else if (e.isFile() && /\.wav$/i.test(e.name)) out.push(p);
    }
    return out;
  }
  async function fromFiles() {
    let old = {}; try { old = JSON.parse(fs.readFileSync(cacheFile, 'utf8')); } catch {}
    const files = (await walk(root)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })), now = {}, found = new Map(); let next = 0;
    await Promise.all([0, 1, 2, 3].map(async () => {
      while (next < files.length) {
        const p = files[next++], s = await fs.promises.stat(p), key = `${p}|${s.size}|${s.mtimeMs}`;
        if (key in old) { now[key] = old[key]; continue; }
        try { const w = await wav.read(p); now[key] = w.frames ? [w.duration, wav.loudest(w)] : null; } catch { now[key] = null; }   // null: cannot be read, so it is left out
      }
    }));
    const byPath = new Map(Object.entries(now).map(([k, v]) => [k.split('|').slice(0, -2).join('|'), v]));
    for (const p of files) {
      const m = byPath.get(p); if (!m) continue;
      const file = path.relative(root, p).split(path.sep).join('/'), parts = file.split('/');
      found.set(file, { file, name: path.basename(p).replace(/\.wav$/i, ''), by: '', cat: parts.length > 1 ? parts[0] : 'Sounds', dur: m[0], hit: m[1], layer: '', label: '', src: [] });
    }
    sounds = found; stamp = 0;
    if (cacheFile) { fs.mkdirSync(path.dirname(cacheFile), { recursive: true }); fs.writeFileSync(cacheFile, JSON.stringify(now)); }
  }
  async function load() {
    if (!fs.existsSync(root)) throw new LibraryError(`The sound folder is not there any more: ${root}`);
    let t = 0; try { t = fs.statSync(index).mtimeMs; } catch {}
    if (t) fromIndex(t); else await fromFiles();
  }
  function one(id) {
    const s = sounds.get(id), p = path.resolve(root, String(id));
    if (!s || !p.startsWith(path.resolve(root) + path.sep)) throw new LibraryError('This sound is not in the library.');
    if (!fs.existsSync(p)) throw new LibraryError(`The file is missing: ${id}`);
    return [s, p];
  }
  async function list() {
    await load();
    return [...sounds.values()].map(s => {
      const m = /^(.*?)\s+-\s*(.+)$/.exec(s.by || '');   // "Maker - Pack"
      return { id: s.file, name: s.name, maker: m ? m[1] : s.by || '', pack: m ? m[2] : '', kind: s.cat,
        layer: (s.label || s.layer || '').toLowerCase(), duration: s.dur, peak: s.hit, group: s.group, loop: !!s.loop, sources: s.src || [] };
    });
  }
  async function peaks(id, n) {
    const p = one(id)[1];
    try { return wav.steps(await wav.read(p), Math.max(1, Math.min(4000, Math.round(Number(n)) || 100))); }
    catch (e) { throw new LibraryError(`This file could not be read: ${e.message}`); }
  }
  return { list, one, peaks, base: pathToFileURL(root + path.sep).href };
}
module.exports = { open, LibraryError };
