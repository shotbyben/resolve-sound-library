// Reads the loudness of a WAV file: 16, 24 or 32-bit whole numbers, or 32-bit float.
'use strict';
const fs = require('fs');
async function read(file) {
  const b = await fs.promises.readFile(file);
  if (b.length < 12 || b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WAVE') throw new Error('not a WAV file');
  let i = 12, f = null;
  while (i + 8 <= b.length) {
    const id = b.toString('latin1', i, i + 4), size = b.readUInt32LE(i + 4), at = i + 8;
    if (id === 'fmt ' && at + 16 <= b.length) {
      let tag = b.readUInt16LE(at); if (tag === 0xFFFE && size >= 26 && at + 26 <= b.length) tag = b.readUInt16LE(at + 24);
      f = { tag, channels: b.readUInt16LE(at + 2), rate: b.readUInt32LE(at + 4), bits: b.readUInt16LE(at + 14) };
    } else if (id === 'data') {
      if (!f || !f.channels || !f.rate) break;
      const w = f.bits / 8, ok = (f.tag === 1 && [2, 3, 4].includes(w)) || (f.tag === 3 && w === 4);
      if (!ok) throw new Error(`this kind of WAV is not supported (${f.bits}-bit, type ${f.tag})`);
      const step = w * f.channels, frames = Math.floor(Math.min(size, b.length - at) / step);
      const one = f.tag === 3 ? o => b.readFloatLE(o) : w === 2 ? o => b.readInt16LE(o) : o => b.readIntLE(o, w);
      const level = n => { let m = 0; for (let c = 0; c < f.channels; c++) { const v = Math.abs(one(at + n * step + c * w)); if (v > m) m = v; } return m; };
      return { frames, rate: f.rate, duration: frames / f.rate, level };
    }
    i = at + size + size % 2;
  }
  throw new Error('no sound in this file');
}
// n loudness steps, loudest = 1
function steps(w, n) {
  const out = new Array(n).fill(0);
  for (let q = 0; q < n; q++) { let m = 0; const z = Math.floor((q + 1) * w.frames / n); for (let f = Math.floor(q * w.frames / n); f < z; f++) { const v = w.level(f); if (v > m) m = v; } out[q] = m; }
  const top = out.reduce((a, v) => v > a ? v : a, 0) || 1; return out.map(v => v / top);
}
// the middle of the loudest 60 ms, in seconds
function loudest(w) {
  const n = Math.max(1, Math.round(w.rate * .06)); let best = -1, at = 0;
  for (let i = 0; i < w.frames; i += n) { let sum = 0; const z = Math.min(w.frames, i + n); for (let f = i; f < z; f++) sum += w.level(f) ** 2; if (sum > best) { best = sum; at = (i + z) / 2; } }
  return at / w.rate;
}
module.exports = { read, steps, loudest };
