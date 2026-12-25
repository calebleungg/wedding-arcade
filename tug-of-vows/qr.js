// Draws the QR code guests scan to join a match. It makes one fixed size of code
// (version 4, low error correction), which holds a link of up to 78 characters.
window.drawQR = (() => {
'use strict';
const SIZE = 33, DATA = 80, EC = 20, FORMAT = 0b111011111000100;   // FORMAT = low error correction, mask 0

// Reed-Solomon error correction over GF(256).
const EXP = [], LOG = [];
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);
function errorWords(data) {
  let gen = [1];
  for (let i = 0; i < EC; i++) {
    const next = [...gen, 0];
    gen.forEach((c, k) => { next[k + 1] ^= mul(c, EXP[i]); });
    gen = next;
  }
  const rem = [...data, ...new Array(EC).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const f = rem[i];
    gen.forEach((c, k) => { rem[i + k] ^= mul(c, f); });
  }
  return rem.slice(data.length);
}

function modules(text) {
  const bytes = [...new TextEncoder().encode(text)];
  if (bytes.length > DATA - 2) return null;
  // Byte mode (0100), the length, the text, then padding.
  let bits = '0100' + bytes.length.toString(2).padStart(8, '0') + bytes.map((b) => b.toString(2).padStart(8, '0')).join('') + '0000';
  const words = bits.match(/.{8}/g).map((b) => parseInt(b, 2));
  for (let pad = 0xec; words.length < DATA; pad ^= 0xec ^ 0x11) words.push(pad);
  bits = [...words, ...errorWords(words)].map((b) => b.toString(2).padStart(8, '0')).join('');

  const dark = Array.from({ length: SIZE }, () => new Array(SIZE).fill(null));     // dark[y][x]
  const set = (x, y, v) => { if (x >= 0 && y >= 0 && x < SIZE && y < SIZE) dark[y][x] = !!v; };
  for (const [cx, cy] of [[3, 3], [SIZE - 4, 3], [3, SIZE - 4]]) {                   // corner squares
    for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) {
      const d = Math.max(Math.abs(x), Math.abs(y));
      set(cx + x, cy + y, d !== 2 && d !== 4);
    }
  }
  for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(26 + x, 26 + y, Math.max(Math.abs(x), Math.abs(y)) !== 1);
  for (let i = 8; i < SIZE - 8; i++) { set(i, 6, i % 2 === 0); set(6, i, i % 2 === 0); }
  const f = (i) => (FORMAT >> i) & 1;
  for (let i = 0; i < 6; i++) set(8, i, f(i));
  set(8, 7, f(6)); set(8, 8, f(7)); set(7, 8, f(8));
  for (let i = 9; i < 15; i++) set(14 - i, 8, f(i));
  for (let i = 0; i < 8; i++) set(SIZE - 1 - i, 8, f(i));
  for (let i = 8; i < 15; i++) set(8, SIZE - 15 + i, f(i));
  set(8, SIZE - 8, 1);

  // The data zigzags up and down in two-wide columns, from the bottom right.
  let n = 0, up = true;
  for (let right = SIZE - 1; right > 0; right -= 2) {
    if (right === 6) right = 5;
    for (let v = 0; v < SIZE; v++) {
      const y = up ? SIZE - 1 - v : v;
      for (const x of [right, right - 1]) {
        if (dark[y][x] !== null) continue;
        dark[y][x] = (bits[n++] === '1') !== ((x + y) % 2 === 0);
      }
    }
    up = !up;
  }
  return dark;
}

/** Fills the canvas with a QR code for the text. Returns false if the text is too long. */
return (canvas, text, color = '#000') => {
  const dark = modules(text);
  if (!dark) return false;
  const quiet = 3, px = Math.max(1, Math.floor(canvas.width / (SIZE + quiet * 2))), g = canvas.getContext('2d');
  canvas.width = canvas.height = px * (SIZE + quiet * 2);
  g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = color;
  dark.forEach((row, y) => row.forEach((on, x) => { if (on) g.fillRect((x + quiet) * px, (y + quiet) * px, px, px); }));
  return true;
};
})();
