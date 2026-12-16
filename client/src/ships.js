// Ships: built-in pixel hulls from simple shapes, or Aseprite art (`ship-<hull>`) recoloured to the
// pilot's chosen colours. Drawn pointing right; rendered per direction and cached so they stay crisp.
import { art, frameAt, resolveTag, drawFrame } from './art.js';

// Hull outlines in ship units (radius about 12, nose toward +x). trim: stripes; jets: where flames come out.
export const HULL_SHAPES = {
  dart: { body: [[14, 0], [4, -3], [-9, -5], [-6, 0], [-9, 5], [4, 3]], trim: [[[2, -3], [-7, -7], [-5, -4]], [[2, 3], [-7, 7], [-5, 4]]], cockpit: [5, 0, 2.4, 1.4], jets: [[-7, 0]] },
  arrow: { body: [[13, 0], [-8, -10], [-4, -3], [-6, 0], [-4, 3], [-8, 10]], trim: [[[8, -2], [-6, -9], [-4, -6]], [[8, 2], [-6, 9], [-4, 6]]], cockpit: [3, 0, 3, 1.8], jets: [[-6, -3], [-6, 3]] },
  wing: { body: [[12, 0], [3, -3], [-6, -12], [-3, -3], [-8, 0], [-3, 3], [-6, 12], [3, 3]], trim: [[[-1, -5], [-5, -11], [-3, -6]], [[-1, 5], [-5, 11], [-3, 6]]], cockpit: [4, 0, 2.6, 1.6], jets: [[-7, 0]] },
  saucer: { circle: 10, trim: 'ring', cockpit: [0, 0, 3.2, 3.2], jets: [[-9, -4], [-9, 4]] },
  talon: { body: [[6, 0], [13, -8], [9, -9], [0, -5], [-8, -5], [-6, 0], [-8, 5], [0, 5], [9, 9], [13, 8]], trim: [[[11, -8], [6, -6], [8, -8]], [[11, 8], [6, 6], [8, 8]]], cockpit: [-1, 0, 2.6, 2], jets: [[-7, -3], [-7, 3]] },
  manta: { body: [[11, 0], [6, -4], [-1, -12], [-7, -11], [-5, -4], [-8, 0], [-5, 4], [-7, 11], [-1, 12], [6, 4]], trim: [[[0, -10], [-5, -10], [-3, -7]], [[0, 10], [-5, 10], [-3, 7]]], cockpit: [4, 0, 2.6, 1.6], jets: [[-7, 0]] },
  crescent: { body: [[11, -10], [4, -12], [-5, -8], [-9, 0], [-5, 8], [4, 12], [11, 10], [3, 7], [-2, 0], [3, -7]], trim: [[[10, -10], [4, -9], [6, -11]], [[10, 10], [4, 9], [6, 11]]], cockpit: [-4, 0, 2, 2.6], jets: [[-8, -3], [-8, 3]] },
  hornet: { body: [[14, 0], [8, -3], [2, -4], [-2, -7], [-10, -6], [-7, 0], [-10, 6], [-2, 7], [2, 4], [8, 3]], trim: [[[1, -4.5], [-1, -6.8], [-1, 6.8], [1, 4.5]], [[-4, -6.9], [-6, -6.6], [-6, 6.6], [-4, 6.9]]], cockpit: [6, 0, 2.4, 1.5], jets: [[-8, 0]] },
};
const DIRS = 48;
const cache = new Map();
const rgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const shade = (h, f) => { const [r, g, b] = rgb(h); const c = v => Math.max(0, Math.min(255, Math.round(v * f))); return `rgb(${c(r)},${c(g)},${c(b)})`; };

// The ship as a small canvas at angle a (radians), `s` screen pixels per ship unit.
export function shipSprite(look, a, s, variant = '') {
  const di = ((Math.round(a / (Math.PI * 2) * DIRS) % DIRS) + DIRS) % DIRS, key = `${look.hull}|${look.color}|${look.trim}|${look.glow}|${s}|${di}|${variant}`;
  let c = cache.get(key); if (c) return c;
  const A = art('ship-' + look.hull);
  c = A ? fromArt(A, look, di, s, variant) : build(look, di * Math.PI * 2 / DIRS, s, variant);
  if (cache.size > 2000) cache.clear();
  cache.set(key, c); return c;
}
function build(look, a, s, variant) {
  const S = HULL_SHAPES[look.hull] || HULL_SHAPES.arrow, size = Math.ceil(32 * s) | 1, c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d', { willReadFrequently: true }), m = size / 2, ca = Math.cos(a), sa = Math.sin(a), P = ([x, y]) => [m + (x * ca - y * sa) * s, m + (x * sa + y * ca) * s];
  const poly = (pts, fill) => { g.fillStyle = fill; g.beginPath(); pts.forEach((p, i) => { const [x, y] = P(p); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); g.fill(); };
  const white = variant === 'w';
  // underside (darker, offset down-right a pixel for depth), then the hull, then trim and cockpit
  if (S.circle) {
    g.fillStyle = white ? '#fff' : shade(look.color, .55); g.beginPath(); g.arc(m + .6, m + .8, S.circle * s, 0, Math.PI * 2); g.fill();
    g.fillStyle = white ? '#fff' : look.color; g.beginPath(); g.arc(m, m, S.circle * s, 0, Math.PI * 2); g.fill();
    g.strokeStyle = white ? '#fff' : look.trim; g.lineWidth = Math.max(1, s * 1.6); g.beginPath(); g.arc(m, m, S.circle * s * .68, 0, Math.PI * 2); g.stroke();
    const [fx, fy] = P([S.circle - 1.5, 0]); g.fillStyle = white ? '#fff' : look.trim; g.fillRect(fx - s, fy - s, 2 * s, 2 * s);
  } else {
    poly(S.body.map(([x, y]) => [x - .5, y + .7]), white ? '#fff' : shade(look.color, .5));
    poly(S.body, white ? '#fff' : look.color);
    for (const t of S.trim) poly(t, white ? '#fff' : look.trim);
  }
  const [cx, cy] = P(S.cockpit), rx = S.cockpit[2] * s, ry = S.cockpit[3] * s;
  g.fillStyle = white ? '#fff' : '#0a1428'; g.beginPath(); g.ellipse(cx, cy, rx, ry, a, 0, Math.PI * 2); g.fill();
  g.fillStyle = white ? '#fff' : 'rgba(170,230,255,.9)'; g.fillRect(Math.round(cx - rx * .3), Math.round(cy - ry * .5), Math.max(1, s * .8), Math.max(1, s * .8));
  crisp(g, size);
  outline(g, size, white ? '#fff' : '#05070e');
  return c;
}
// Hard pixel edges: drop half-transparent pixels so the rotated shapes stay pixel art.
function crisp(g, size) { const d = g.getImageData(0, 0, size, size); for (let i = 3; i < d.data.length; i += 4) d.data[i] = d.data[i] > 110 ? 255 : 0; g.putImageData(d, 0, 0); }
function outline(g, size, col) {
  const d = g.getImageData(0, 0, size, size), src = new Uint8Array(size * size), [r, gg, b] = rgb(col.length === 7 ? col : '#ffffff');
  for (let i = 0; i < size * size; i++) src[i] = d.data[i * 4 + 3] > 0 ? 1 : 0;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x; if (src[i]) continue;
    if ((x > 0 && src[i - 1]) || (x < size - 1 && src[i + 1]) || (y > 0 && src[i - size]) || (y < size - 1 && src[i + size])) { d.data[i * 4] = r; d.data[i * 4 + 1] = gg; d.data[i * 4 + 2] = b; d.data[i * 4 + 3] = 255; }
  }
  g.putImageData(d, 0, 0);
}
// Aseprite ship art: pure-ish red pixels take the hull colour, green the trim, blue the engine glow,
// keeping their brightness. Everything else stays as drawn.
const recolored = new Map();
// Art is drawn 24 px = 24 ship units (one ship), then scaled to the zoom like the built-in hulls.
function fromArt(A, look, di, s, variant) {
  const key = A.key + look.color + look.trim + look.glow + variant;
  let base = recolored.get(key);
  if (!base) {
    base = document.createElement('canvas'); base.width = A.img.width; base.height = A.img.height;
    const g = base.getContext('2d'); g.drawImage(A.img, 0, 0); const d = g.getImageData(0, 0, base.width, base.height), H = rgb(look.color), T = rgb(look.trim), L = rgb(look.glow);
    for (let i = 0; i < d.data.length; i += 4) {
      const r = d.data[i], gr = d.data[i + 1], b = d.data[i + 2], mx = Math.max(r, gr, b), mn = Math.min(r, gr, b);
      if (variant === 'w') { if (d.data[i + 3]) d.data[i] = d.data[i + 1] = d.data[i + 2] = 255; continue; }
      if (mx < 30 || mx - mn < mx * .6) continue; // not a key colour
      const k = mx / 255, to = r === mx ? H : gr === mx ? T : L;
      d.data[i] = to[0] * k; d.data[i + 1] = to[1] * k; d.data[i + 2] = to[2] * k;
    }
    g.putImageData(d, 0, 0); recolored.set(key, base);
  }
  const k = s * 24 / Math.max(A.w, A.h), fi = frameAt(A, resolveTag(A, ['idle']), 0), f = A.frames[fi], size = Math.ceil(Math.hypot(A.w, A.h) * k) + 2, c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingEnabled = false; g.translate(size / 2, size / 2); g.rotate(di * Math.PI * 2 / DIRS); g.scale(k, k);
  g.drawImage(base, f.x, f.y, f.w, f.h, -A.w / 2 + f.ox, -A.h / 2 + f.oy, f.w, f.h);
  crisp(g, size);
  return c;
}
// Where the engines are, in world units relative to the ship's centre, for flames.
export const jetPoints = (look, a, s = 1) => (HULL_SHAPES[look.hull] || HULL_SHAPES.arrow).jets.map(([x, y]) => [(x * Math.cos(a) - y * Math.sin(a)) * s, (x * Math.sin(a) + y * Math.cos(a)) * s]);
