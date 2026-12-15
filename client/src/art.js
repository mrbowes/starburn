// Art that ships with the game: Aseprite sprite sheets exported into client/art as PNG + JSON.
// Every file found there is bundled automatically; anything missing falls back to the built-in art.
// See docs/ART_GUIDE.md for file names, sizes and animation tags.

const pngs = import.meta.glob('../art/**/*.png', { eager: true, query: '?url', import: 'default' });
const jsons = import.meta.glob('../art/**/*.json', { eager: true, import: 'default' });

export const SHEETS = {};
const base = p => p.replace(/^.*\//, '').replace(/\.(png|json)$/i, '');
// Tags that play once and hold their last frame; everything else loops.
const ONCE = /^(attack|attack-.+|hurt|death|windup|fire|explode|deflect)$/;

for (const [path, url] of Object.entries(pngs)) {
  const key = base(path).toLowerCase();
  const jsonPath = path.replace(/\.png$/i, '.json');
  const sheet = parseSheet(jsons[jsonPath]);
  sheet.key = key; sheet.img = new Image(); sheet.ready = false;
  sheet.img.onload = () => {
    if (!sheet.frames.length) { sheet.w = sheet.img.width; sheet.h = sheet.img.height; sheet.frames = [{ x: 0, y: 0, w: sheet.w, h: sheet.h, ox: 0, oy: 0, dur: 100 }]; }
    sheet.ready = true;
  };
  sheet.img.src = url;
  if (SHEETS[key]) console.warn(`Two art files are named "${key}"; using ${path}`);
  SHEETS[key] = sheet;
}

// Aseprite JSON (array or hash): frames, tags (with direction and repeat) and slices (with pivots).
function parseSheet(data) {
  const sheet = { frames: [], tags: {}, slices: {}, w: 0, h: 0 };
  if (!data) return sheet;
  const list = Array.isArray(data.frames) ? data.frames : Object.values(data.frames || {});
  for (const f of list) {
    const ss = f.spriteSourceSize || { x: 0, y: 0 }, src = f.sourceSize || { w: f.frame.w, h: f.frame.h };
    sheet.w = Math.max(sheet.w, src.w); sheet.h = Math.max(sheet.h, src.h);
    sheet.frames.push({ x: f.frame.x, y: f.frame.y, w: f.frame.w, h: f.frame.h, ox: ss.x, oy: ss.y, dur: f.duration || 100 });
  }
  for (const t of data.meta?.frameTags || []) sheet.tags[t.name.toLowerCase()] = { from: t.from, to: t.to, dir: t.direction || 'forward', repeat: t.repeat ? +t.repeat : 0 };
  for (const s of data.meta?.slices || []) {
    sheet.slices[s.name.toLowerCase()] = (s.keys || []).map(k => ({ frame: k.frame, x: k.bounds.x, y: k.bounds.y, w: k.bounds.w, h: k.bounds.h, px: k.bounds.x + (k.pivot ? k.pivot.x : k.bounds.w / 2), py: k.bounds.y + (k.pivot ? k.pivot.y : k.bounds.h / 2) }));
  }
  return sheet;
}

export const art = key => { const s = SHEETS[key]; return s && s.ready ? s : null; };
export const firstArt = keys => { for (const k of keys) { const s = art(k); if (s) return s; } return null; };
export const resolveTag = (sheet, names) => names.find(n => sheet.tags[n]) || null;

// Frame index for a tag `t` seconds after it started. No tag: the whole sheet loops.
export function frameAt(sheet, tag, t, loopOverride) {
  const T = tag && sheet.tags[tag], from = T ? T.from : 0, to = T ? T.to : sheet.frames.length - 1;
  const seq = []; for (let i = from; i <= to; i++) seq.push(i);
  if (T?.dir === 'reverse') seq.reverse();
  if (T?.dir === 'pingpong' && seq.length > 2) seq.push(...seq.slice(1, -1).reverse());
  const loop = loopOverride ?? (!(tag && ONCE.test(tag)) && !(T?.repeat === 1));
  let ms = t * 1000; const total = seq.reduce((a, i) => a + sheet.frames[i].dur, 0) || 1;
  if (loop) ms %= total; else if (ms >= total) return seq[seq.length - 1];
  for (const i of seq) { ms -= sheet.frames[i].dur; if (ms < 0) return i; }
  return seq[seq.length - 1];
}
export const tagSeconds = (sheet, tag) => { const T = sheet.tags[tag]; if (!T) return 0; let s = 0; for (let i = T.from; i <= T.to; i++) s += sheet.frames[i].dur; return s / 1000; };

// A slice's pivot for a frame (Aseprite slices can move per frame), in sheet-canvas pixels.
export function slicePoint(sheet, name, fi) {
  const keys = sheet.slices[name]; if (!keys || !keys.length) return null;
  let k = keys[0]; for (const key of keys) if (key.frame <= fi) k = key;
  return k;
}

// White flash, dark corpse and one-colour silhouette (for outlines) versions, made once per sheet.
function variant(sheet, v) {
  const id = '_' + v; if (sheet[id]) return sheet[id];
  const c = document.createElement('canvas'); c.width = sheet.img.width; c.height = sheet.img.height;
  const g = c.getContext('2d'); g.drawImage(sheet.img, 0, 0);
  const solid = v === 'w' || v[0] === '#';
  g.globalCompositeOperation = solid ? 'source-in' : 'source-atop';
  g.fillStyle = v === 'w' ? '#ffffff' : solid ? v : 'rgba(24,0,2,.62)'; g.fillRect(0, 0, c.width, c.height);
  return (sheet[id] = c);
}

// Draw frame `fi` with its anchor at (x, y). `u` is screen pixels per art pixel.
// anchor: 'feet' (slice "feet" or bottom centre), 'center', or a slice name such as 'grip'.
// outline: a colour for a 1-pixel outline around the sprite (magic gear).
export function drawFrame(ctx, sheet, fi, x, y, u, { flip = false, flipY = false, rot = 0, anchor = 'feet', v = '', alpha = 1, outline = null } = {}) {
  const f = sheet.frames[fi]; if (!f) return;
  let ax = sheet.w / 2, ay = sheet.h;
  if (anchor === 'center') ay = sheet.h / 2;
  else { const s = slicePoint(sheet, anchor === 'feet' ? 'feet' : anchor, fi); if (s) { ax = s.px; ay = s.py; } else if (anchor !== 'feet') { ax = 0; ay = sheet.h / 2; } }
  ctx.save(); ctx.translate(x, y); if (rot) ctx.rotate(rot); ctx.scale(flip ? -u : u, flipY ? -u : u);
  if (alpha !== 1) ctx.globalAlpha *= alpha;
  if (outline) { const o = variant(sheet, outline); for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) ctx.drawImage(o, f.x, f.y, f.w, f.h, f.ox - ax + dx, f.oy - ay + dy, f.w, f.h); }
  ctx.drawImage(v ? variant(sheet, v) : sheet.img, f.x, f.y, f.w, f.h, f.ox - ax, f.oy - ay, f.w, f.h);
  ctx.restore();
}
