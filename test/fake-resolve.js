// Stand-in for Resolve's API. It overwrites what is already on a track, so a careless placement shows up as damage. Like Resolve, it moves the playhead when a clip is added.
'use strict';
const tick = () => new Promise(r => setTimeout(r, 1));
const slow = o => new Proxy(o, { get: (t, k) => typeof t[k] === 'function' && /^[A-Z]/.test(String(k)) ? async (...a) => { await tick(); return t[k](...a); } : t[k] });
let n = 0;
function make({ fps = '25', startTc = '01:00:00:00', start = 90000, now = '01:00:10:00', tracks = [], opt = {} } = {}) {
  const T = tracks.map(t => ({ name: t.name, locked: !!t.locked, type: t.type || 'stereo', items: (t.items || []).map(([a, b]) => item(a, b, 'old')) }));
  function item(a, b, tag) { const o = { a, b, tag, id: ++n }; o.api = slow({ o, GetStart: () => o.a, GetEnd: () => o.b }); return o; }
  const log = [], folder = name => { const f = { name, clips: [], subs: [] }; f.api = slow({ f, GetName: () => f.name, GetSubFolderList: () => f.subs.map(s => s.api), GetClipList: () => f.clips.map(c => c.api) }); return f; };
  const rootF = folder('Master'), other = folder('Interviews'); rootF.subs.push(other); let cur = other, dur = opt.dur || {};
  const timeline = slow({
    GetUniqueId: () => 'tl1', GetCurrentTimecode: () => now, GetStartTimecode: () => startTc, GetStartFrame: () => start, GetSetting: k => k === 'timelineFrameRate' ? fps : '',
    GetTrackCount: () => T.length, GetTrackName: (_, i) => T[i - 1].name, GetIsTrackLocked: (_, i) => T[i - 1].locked, GetTrackSubType: (_, i) => T[i - 1].type,
    GetItemListInTrack: (_, i) => opt.mute === i ? null : T[i - 1].items.map(x => x.api),
    AddTrack: (_, type) => { log.push('AddTrack ' + type); T.push({ name: 'Audio ' + (T.length + 1), type, items: [] }); return true; },
    SetCurrentTimecode: v => { now = v; return true; }, SetTrackName: (_, i, v) => { T[i - 1].name = v; return true; }, DeleteTrack: (_, i) => { log.push('DeleteTrack ' + i); T.splice(i - 1, 1); return true; },
    DeleteClips: L => { for (const x of L) for (const t of T) t.items = t.items.filter(y => y.id !== x.o.id); log.push('DeleteClips ' + L.length); return true; }
  });
  const pool = slow({
    GetRootFolder: () => rootF.api, GetCurrentFolder: () => cur.api, SetCurrentFolder: f => { cur = f.f; return true; },
    AddSubFolder: (p, name) => { const f = folder(name); p.f.subs.push(f); return f.api; },
    ImportMedia: L => opt.noImport ? [] : L.filter(f => typeof f === 'string').map(FilePath => { log.push('Import'); const c = { path: FilePath }; c.api = slow({ c, GetClipProperty: k => k === 'File Path' ? c.path : k === 'FPS' ? String(parseFloat(fps)) : '' }); cur.clips.push(c); return c.api; }),
    AppendToTimeline: L => opt.noAppend ? [] : L.map(i => {
      const t = T[i.trackIndex - 1], len = i.endFrame != null ? i.endFrame - i.startFrame : dur.frames || 50, a = i.recordFrame + (opt.shift || 0), x = item(a, a + len, 'new');
      if (t.locked) throw new Error('locked'); t.items = t.items.filter(y => y.b <= x.a || y.a >= x.b); t.items.push(x); x.info = i; now = '01:59:00:00'; log.push('Append'); return x.api; })
  });
  const project = slow({ GetName: () => 'Test', GetCurrentTimeline: () => opt.noTimeline ? null : timeline, GetMediaPool: () => pool, GetSetting: () => fps });
  return { now: () => now, resolve: slow({ GetProjectManager: () => slow({ GetCurrentProject: () => opt.noProject ? null : project }) }), T, log, rootF, current: () => cur.name };
}
module.exports = { make };
