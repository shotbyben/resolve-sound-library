/* The interface talks to Resolve and the sound files only through window.SFX_HOST:
   list()                 -> Promise<[{id,name,maker,pack,kind,layer,duration,peak,sources}]>  layer: low|mid|high|wide|full|""
   audioUrl(sound)        -> URL the page can play
   peaks(sound, n)        -> Promise<number[]> n values from 0 to 1
   loadStars()/saveStars(ids)
   addToTimeline(sound,{align:"peak"|"start"}) -> Promise<string> message to show
   addToPool(sound)       -> Promise<string>
   chooseFolder()         -> Promise<boolean> true when a folder was chosen; list() gives null while there is none */
(() => {
const H = window.SFX_HOST, $ = s => document.getElementById(s);
const STAR = '<svg viewBox="0 0 16 16"><path d="m8 1.8 1.9 4 4.3.6-3.1 3 .8 4.3L8 11.6l-3.9 2.1.8-4.3-3.1-3 4.3-.6z"/></svg>';
const PLAY = '<svg viewBox="0 0 12 12"><path d="M2.5 1v10l8.5-5z"/></svg>', STOP = '<svg viewBox="0 0 12 12"><path d="M2 1h3v10H2zM7 1h3v10H7z"/></svg>';
const LAYERS = [['', 'All'], ['low', 'Low'], ['mid', 'Mid'], ['high', 'High'], ['wide', 'Wide']];
const ALIGN = [['peak', 'Peak on playhead'], ['start', 'Start on playhead']];
let all = [], shown = [], stars = new Set(), kind = '', layer = '', align = 'peak', cur = null, wave = [], busy = false, notice = null;
const audio = new Audio();
const secs = s => s == null ? '' : s.toFixed(s < 10 ? 2 : 1) + 's';
const src = s => [s.maker, s.pack].filter(Boolean).join(' · ') || (s.sources?.length ? 'Mix of ' + s.sources.join(', ') : '');
const el = (t, p = {}, ...k) => { const e = Object.assign(document.createElement(t), p); e.append(...k); return e; };

const rid = s => 'r-' + all.indexOf(s);

function seg(box, items, get, set) {
  box.replaceChildren(...items.map(([v, t]) => {
    const b = el('button', { type: 'button', textContent: t, onclick() { set(v); seg(box, items, get, set); } });
    b.setAttribute('aria-pressed', get() === v); return b;
  }));
}
function drawKinds() {
  const count = {}; all.forEach(s => count[s.kind] = (count[s.kind] || 0) + 1);
  const mk = (v, t, n) => { const b = el('button', { type: 'button', onclick() { kind = v; drawKinds(); filter(); } }, t, el('span', { textContent: n })); b.setAttribute('aria-pressed', kind === v); return b; };
  $('kinds').replaceChildren(mk('', 'All sounds', all.length), mk('*', 'Starred', stars.size), el('hr'), ...Object.keys(count).map(k => mk(k, k, count[k])));
}
function filter() {
  const words = $('q').value.toLowerCase().split(/\s+/).filter(Boolean);
  shown = all.filter(s => (!kind || (kind === '*' ? stars.has(s.id) : s.kind === kind)) && (!layer || s.layer === layer) &&
    words.every(w => (s.name + ' ' + src(s) + ' ' + s.kind).toLowerCase().includes(w)));
  $('list').replaceChildren(...shown.map(row));
  $('list').scrollTop = 0;
  $('empty').hidden = shown.length > 0;
  $('pick').hidden = !notice?.pick;
  $('emptyText').textContent = notice ? notice.text : kind === '*' && !stars.size ? 'No starred sounds yet. Press S on a sound to star it.' : 'No sounds match. Try fewer words or another layer.';
  if (!shown.includes(cur)) select(shown[0] || null, false); else mark();
}
function row(s) {
  const st = el('button', { type: 'button', className: 'star', innerHTML: STAR, tabIndex: -1, onclick(e) { e.stopPropagation(); star(s); } });
  st.setAttribute('aria-pressed', stars.has(s.id)); st.setAttribute('aria-label', 'Star');
  const r = el('div', { className: 'row', id: rid(s), onclick() { select(s, true); }, ondblclick() { add(); } }, st,
    el('span', { textContent: s.name, title: s.name }), el('span', { className: 'c-src', textContent: src(s) }),
    el('span', { className: 'c-num', textContent: secs(s.peak) }), el('span', { className: 'c-num', textContent: secs(s.duration) }));
  r.setAttribute('role', 'option'); r.setAttribute('aria-selected', s === cur); return r;
}
function mark() {
  $('list').querySelectorAll('[aria-selected=true]').forEach(r => r.setAttribute('aria-selected', false));
  const r = cur && document.getElementById(rid(cur));
  if (r) { r.setAttribute('aria-selected', true); r.scrollIntoView({ block: 'nearest' }); $('list').setAttribute('aria-activedescendant', r.id); }
}
async function select(s, play) {
  cur = s; mark(); audio.pause(); wave = [];
  $('nName').textContent = s ? s.name : 'No sound selected'; $('nSrc').textContent = s ? src(s) : '';
  buttons(); draw();
  if (!s) return;
  audio.src = H.audioUrl(s);
  if (play) toggle(true);
  const w = await H.peaks(s, 240).catch(() => []); if (cur === s) { wave = w; draw(); }
}
function toggle(on = audio.paused) { if (!cur) return; on ? audio.play().catch(e => { if (e.name !== 'AbortError') toast("This sound couldn't be played."); }) : audio.pause(); }
function star(s = cur) {
  if (!s) return; stars.has(s.id) ? stars.delete(s.id) : stars.add(s.id); H.saveStars([...stars]);
  document.getElementById(rid(s))?.firstChild.setAttribute('aria-pressed', stars.has(s.id)); drawKinds(); if (kind === '*') filter();
}
function buttons() { $('add').disabled = $('pool').disabled = !cur || busy; $('play').disabled = !cur; }
async function run(fn) {
  if (!cur || busy) return; busy = true; buttons();
  try { toast(await fn(cur)); } catch (e) { toast(e.message || "Resolve didn't accept the sound."); }
  busy = false; buttons();
}
const add = () => run(s => H.addToTimeline(s, { align }));
let tt; function toast(m) { $('toast').textContent = m; $('toast').classList.add('on'); clearTimeout(tt); tt = setTimeout(() => $('toast').classList.remove('on'), 2600); }
function draw() {
  const c = $('wave'), r = devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight, g = c.getContext('2d'), css = getComputedStyle(document.documentElement);
  c.width = w * r; c.height = h * r; g.scale(r, r); g.clearRect(0, 0, w, h);
  const d = cur?.duration || 0, pos = d ? audio.currentTime / d : 0, n = Math.floor(w / 4);
  for (let i = 0; i < n && wave.length; i++) {
    const v = wave[Math.floor(i / n * wave.length)], bh = Math.max(1.5, v * (h - 16));
    g.fillStyle = css.getPropertyValue(i / n < pos ? '--accent' : '--faint'); g.fillRect(i * 4, (h - bh) / 2, 2.5, bh);
  }
  if (cur && d && cur.peak != null) { const x = Math.min(w - 2, cur.peak / d * w); g.fillStyle = css.getPropertyValue('--text'); g.fillRect(x, 0, 1.5, h); g.beginPath(); g.moveTo(x - 4, 0); g.lineTo(x + 5.5, 0); g.lineTo(x + .75, 6); g.fill(); }
  $('time').textContent = cur ? secs(audio.currentTime) + ' / ' + secs(d) : '';
}
const tick = () => { draw(); if (!audio.paused) requestAnimationFrame(tick); };
const icon = () => { $('play').innerHTML = audio.paused ? PLAY : STOP; $('play').setAttribute('aria-label', audio.paused ? 'Play' : 'Pause'); };
audio.onplay = () => { icon(); tick(); }; audio.onpause = audio.onended = () => { icon(); draw(); };
$('play').onclick = () => toggle(); $('add').onclick = add; $('pool').onclick = () => run(s => H.addToPool(s));
$('q').oninput = filter; addEventListener('resize', draw);
$('wave').onclick = e => { if (cur) { audio.currentTime = e.offsetX / e.target.clientWidth * cur.duration; draw(); toggle(true); } };
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const typing = e.target === $('q'), btn = e.target.tagName === 'BUTTON', i = shown.indexOf(cur);
  const go = f => { e.preventDefault(); f(); };
  if (e.key === 'ArrowDown') go(() => shown[i + 1] && select(shown[i + 1], true));
  else if (e.key === 'ArrowUp') go(() => i > 0 && select(shown[i - 1], true));
  else if (e.key === 'Escape' && typing) go(() => { $('q').value = ''; filter(); $('list').focus(); });
  else if (e.key === 'Enter' && !btn) go(add);
  else if (typing) return;
  else if (e.key === '/') go(() => $('q').focus());
  else if (e.key === ' ' && !btn) go(() => toggle());
  else if (e.key === 's') go(() => star());
});
seg($('layers'), LAYERS, () => layer, v => { layer = v; filter(); });
seg($('align'), ALIGN, () => align, v => { align = v; });
icon();
function message(text, pick) { notice = { text, pick }; all = []; drawKinds(); filter(); }   // stays until a list is loaded, whatever is clicked meanwhile
async function load() {
  message('Reading your sounds…', false);
  try {
    const got = await H.list();
    if (!got) return message('Choose the folder that holds your sound effects.', true);
    if (!got.length) return message('This folder has no WAV files that can be read.', true);
    stars = new Set(await H.loadStars()); all = got; notice = null;
  } catch (e) { return message(e.message || "The sound folder couldn't be read.", true); }
  $('layers').hidden = !all.some(s => s.layer); if ($('layers').hidden) layer = '';
  kind = ''; drawKinds(); filter(); $('list').focus();
}
$('pick').onclick = $('folder').onclick = async () => { try { if (await H.chooseFolder()) load(); } catch (e) { toast(e.message); } };
load();
})();
