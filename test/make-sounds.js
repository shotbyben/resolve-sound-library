// Writes generated test sounds: noise swells with a known loudest point. No recordings are used anywhere in the tests.
'use strict';
const fs = require('fs'), path = require('path');
function wav(file, { seconds, peak, bits = 24, float = false, rate = 48000, channels = 2 }) {
  const n = Math.round(seconds * rate), w = bits / 8, b = Buffer.alloc(44 + n * channels * w); let seed = 1;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647 * 2 - 1;
  b.write('RIFF', 0); b.writeUInt32LE(b.length - 8, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(float ? 3 : 1, 20); b.writeUInt16LE(channels, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * channels * w, 28); b.writeUInt16LE(channels * w, 32); b.writeUInt16LE(bits, 34); b.write('data', 36); b.writeUInt32LE(n * channels * w, 40);
  for (let i = 0; i < n; i++) { const t = i / rate, a = Math.exp(-(((t - peak) / .04) ** 2)) * .8 + .02; for (let c = 0; c < channels; c++) { const v = rnd() * a, at = 44 + (i * channels + c) * w; float ? b.writeFloatLE(v, at) : b.writeIntLE(Math.round(v * (2 ** (bits - 1) - 1)), at, w); } }
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, b);
}
function folder(root) {
  wav(path.join(root, 'Risers/Test riser #1 & 50%.wav'), { seconds: 3, peak: 2.5 });
  wav(path.join(root, 'Risers/Test riser 2.wav'), { seconds: 2, peak: 1.5, bits: 16 });
  wav(path.join(root, 'Hits/Test hit.wav'), { seconds: 1, peak: .1, bits: 32, float: true, channels: 1 });
  wav(path.join(root, 'Loose sound.WAV'), { seconds: 1, peak: .5, rate: 44100 });
  fs.writeFileSync(path.join(root, 'Hits/Broken.wav'), 'not a sound'); fs.writeFileSync(path.join(root, 'notes.txt'), 'x');
}
// the same sounds with an index, as a library with makers and layers has
function indexed(root) {
  folder(root);
  const x = (file, name, more) => ({ file, name, by: 'Test Maker - Test Pack', cat: 'Risers', dur: 3, hit: 2.5, layer: 'Wide', label: '', src: [], ...more });
  fs.writeFileSync(path.join(root, 'library.js'), 'window.LIBRARY=' + JSON.stringify([x('Risers/Test riser #1 & 50%.wav', 'Riser one'), x('Hits/Test hit.wav', 'Mix', { by: '', cat: 'Hits', dur: 1, hit: .1, layer: 'Low', label: 'Full', src: ['A', 'B'] })]) + ';');
}
module.exports = { wav, folder, indexed };
