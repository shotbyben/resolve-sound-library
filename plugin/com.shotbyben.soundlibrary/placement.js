// Where a sound goes on the timeline. No Resolve or Electron in here except through the objects passed in, so it can be tested alone.
'use strict';
const BIN = 'Sound Library';
class PlaceError extends Error {}
const fail = m => { throw new PlaceError(m); };

// "23.976" -> 24000/1001, "29.97 DF" -> drop frame
function rate(label, timecode = '') {
  const s = String(label ?? '').trim(), n = parseFloat(s);
  if (!(n > 0)) fail(`Resolve gave an unknown frame rate: ${label}`);
  const nominal = Math.round(n), whole = Math.abs(n - nominal) < 0.001;
  const drop = (/DF$/i.test(s) || timecode.includes(';')) && nominal % 30 === 0;
  return { fps: whole ? nominal : nominal * 1000 / 1001, nominal, drop };
}
function frames(timecode, r) {
  const m = /^(\d{1,2}):(\d{2}):(\d{2})[:;.](\d{2,3})$/.exec(String(timecode).trim());
  if (!m) fail(`Resolve gave an unknown timecode: ${timecode}`);
  const [h, mi, s, f] = m.slice(1).map(Number), min = h * 60 + mi;
  const n = (min * 60 + s) * r.nominal + f;
  return r.drop ? n - (r.nominal / 15) * (min - Math.floor(min / 10)) : n;
}
// auto: sounds with "(peak 1s)" in their name land their peak, everything else starts on the playhead
const landsOnPeak = (sound, mode) => mode === 'peak' || (mode !== 'start' && /\(peak \d+s\)/.test(sound.file));

function plan(sound, mode, playhead, timelineStart, fps) {
  const lead = landsOnPeak(sound, mode) ? Math.round(sound.hit * fps) : 0;
  const wanted = playhead - lead, trim = Math.max(0, timelineStart - wanted);
  const length = Math.ceil(sound.dur * fps - 1e-6);
  return { record: wanted + trim, trim, length: length - trim, lead };
}
const list = (v, what) => Array.isArray(v) ? v : fail(`Resolve did not answer about ${what}, so nothing was placed.`);

async function isFree(timeline, index, from, to) {
  // no answer is not the same as an empty track: list() stops there
  for (const item of list(await timeline.GetItemListInTrack('audio', index), `track A${index}`)) {
    const a = await item.GetStart(), b = await item.GetEnd();
    if (!Number.isFinite(a) || !Number.isFinite(b)) fail(`Resolve did not answer about a clip on A${index}, so nothing was placed.`);
    if (a < to && b > from) return false;
  }
  return true;
}
async function trackInfo(timeline) {
  const n = await timeline.GetTrackCount('audio');
  if (!Number.isInteger(n)) fail('Resolve did not answer about the audio tracks, so nothing was placed.');
  const T = [];
  for (let i = 1; i <= n; i++) T.push({
    index: i, name: String(await timeline.GetTrackName('audio', i) || `Audio ${i}`),
    locked: !!(await timeline.GetIsTrackLocked('audio', i)), type: String(await timeline.GetTrackSubType('audio', i) || '')
  });
  return T;
}
// Chosen track: only if it is free there. Auto: a free track with SFX in its name, then an entirely empty track, then a new one. Never a voice or music track.
async function chooseTrack(timeline, want, from, to, layer) {
  const T = await trackInfo(timeline);
  if (want !== 'auto' && want !== 'new') {
    const t = T.find(x => x.index === Number(want)) || fail(`Track A${want} is not in this timeline any more.`);
    if (t.locked) fail(`A${t.index} ${t.name} is locked.`);
    if (!(await isFree(timeline, t.index, from, to))) fail(`A${t.index} ${t.name} already has a clip there. Nothing was changed. Move the playhead or choose another track.`);
    return { index: t.index, name: t.name, added: false };
  }
  if (want === 'auto') {
    const usable = T.filter(t => !t.locked && (!t.type || /stereo/i.test(t.type)));
    const sfx = usable.filter(t => /\bsfx\b|\bfx\b|sound effects?/i.test(t.name));
    const mine = t => layer && new RegExp(`\\b${layer}\\b`, 'i').test(t.name) ? 0 : /\b(low|mid|high)\b/i.test(t.name) ? 2 : 1;
    sfx.sort((a, b) => mine(a) - mine(b) || a.index - b.index);
    for (const t of sfx) if (await isFree(timeline, t.index, from, to)) return { index: t.index, name: t.name, added: false };
    for (const t of usable) if (!sfx.includes(t) && !list(await timeline.GetItemListInTrack('audio', t.index), `track A${t.index}`).length) return { index: t.index, name: t.name, added: false };
  }
  if (!(await timeline.AddTrack('audio', 'stereo'))) fail('Resolve could not add an audio track.');
  const index = await timeline.GetTrackCount('audio');
  if (index !== T.length + 1) fail('Resolve did not add the track as expected, so nothing was placed.');
  if (!list(await timeline.GetItemListInTrack('audio', index), 'the new track').length) await timeline.SetTrackName('audio', index, 'SFX');
  return { index, name: 'SFX', added: true };
}

async function context(resolve) {
  if (!resolve) fail('No connection to Resolve.');
  const manager = await resolve.GetProjectManager(), project = manager && await manager.GetCurrentProject();
  if (!project) fail('Open a project in Resolve first.');
  return project;
}
async function clipFor(project, path) {
  const pool = await project.GetMediaPool(), root = pool && await pool.GetRootFolder();
  if (!root) fail('Resolve did not open its media pool.');
  let bin = null;
  for (const f of list(await root.GetSubFolderList(), 'the media pool')) if (await f.GetName() === BIN) { bin = f; break; }
  if (bin) for (const c of list(await bin.GetClipList(), 'the Sound Library bin')) if (await c.GetClipProperty('File Path') === path) return { pool, clip: c, reused: true };
  const before = await pool.GetCurrentFolder();
  if (!bin) { bin = await pool.AddSubFolder(root, BIN); if (!bin) fail('Resolve could not make the Sound Library bin.'); }
  try {
    if (!(await pool.SetCurrentFolder(bin))) fail('Resolve could not open the Sound Library bin.');
    const got = await pool.ImportMedia([path]);
    if (!Array.isArray(got) || !got[0]) fail('Resolve could not import this sound.');
    return { pool, clip: got[0], reused: false };
  } finally { if (before) await pool.SetCurrentFolder(before); }   // leave the user in the bin they were in
}

async function toMediaPool(resolve, path) {
  const { reused } = await clipFor(await context(resolve), path);
  return reused ? `Already in the ${BIN} bin.` : `Added to the ${BIN} bin.`;
}
async function toTimeline(resolve, sound, path, { mode = 'auto', track = 'auto' } = {}) {
  const project = await context(resolve), timeline = await project.GetCurrentTimeline();
  if (!timeline) fail('Open a timeline first.');
  const id = await timeline.GetUniqueId(), now = await timeline.GetCurrentTimecode(), startTc = await timeline.GetStartTimecode();
  const r = rate(await timeline.GetSetting('timelineFrameRate') || await project.GetSetting('timelineFrameRate'), now);
  const start = await timeline.GetStartFrame();
  if (!Number.isFinite(start)) fail('Resolve did not answer about the timeline, so nothing was placed.');
  const playhead = start + frames(now, r) - frames(startTc, r), p = plan(sound, mode, playhead, start, r.fps);
  if (p.length < 1) fail('The sound would end before the timeline starts.');
  const { pool, clip } = await clipFor(project, path);
  const info = { mediaPoolItem: clip, mediaType: 2, recordFrame: p.record };
  if (p.trim) {   // too close to the start of the timeline: leave out the first part so the peak still lands
    const own = parseFloat(await clip.GetClipProperty('FPS')) || r.fps, k = own / r.fps;
    info.startFrame = Math.round(p.trim * k); info.endFrame = Math.floor(sound.dur * own + 1e-6);   // Resolve leaves endFrame itself out
  }
  const still = await project.GetCurrentTimeline();
  if (!still || await still.GetUniqueId() !== id) fail('The timeline changed while adding. Nothing was placed.');
  const t = await chooseTrack(timeline, track, p.record, p.record + p.length + 1, sound.label);
  if (!(await isFree(timeline, t.index, p.record, p.record + p.length + 1))) fail(`A${t.index} is no longer free there. Nothing was placed.`);
  let got;
  try { got = await pool.AppendToTimeline([{ ...info, trackIndex: t.index }]); }
  finally { await timeline.SetCurrentTimecode(now); }   // Resolve jumps to the end of the new clip; go back, so the next sound can be layered on the same moment
  const item = Array.isArray(got) ? got[0] : null;
  if (!item) {
    if (t.added && !list(await timeline.GetItemListInTrack('audio', t.index), 'the new track').length) await timeline.DeleteTrack('audio', t.index);
    fail('Resolve did not place the sound.');
  }
  const at = await item.GetStart();
  if (Math.abs(at - p.record) > 1) {   // in the wrong place: take back only the clip that was just added
    await timeline.DeleteClips([item], false);
    fail(`Resolve put the sound ${at - p.record} frames away from where it belongs, so it was taken out again.`);
  }
  const what = landsOnPeak(sound, mode) ? 'peak on the playhead' : 'starts on the playhead';
  return { message: `On A${t.index} ${t.name}, ${what}${p.trim ? `, first ${(p.trim / r.fps).toFixed(1)} s left out` : ''}.`, track: t.index, record: p.record, playhead, ...p };
}
module.exports = { rate, frames, plan, landsOnPeak, toTimeline, toMediaPool, PlaceError, BIN };
