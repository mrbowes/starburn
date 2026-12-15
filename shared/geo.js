// Ring walls, gates, obstacles and how ships bounce off them. Pure functions, so the server and every
// browser build the same world from one seed.
import { RAD, WALL_T, GATE_W, GATES, WALL_MIX, ZOBS, OBS_DENSITY, SURF, WELL, TAU, hyp, angDiff, zoneIdx } from './constants.js';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const CELL = 256, cellKey = (cx, cy) => cx * 100003 + cy;
const pickWeighted = (mix, r) => { let acc = 0; for (const k in mix) { acc += mix[k]; if (r < acc) return k; } return Object.keys(mix)[0]; };

// Gates, wall segments (each with a surface) and obstacles for one wipe.
export function buildGeo(seed) {
  const rng = mulberry32(seed), gates = [null], walls = [null];
  for (let i = 1; i <= 5; i++) {
    const n = GATES[i], a0 = rng() * TAU, step = TAU / n;
    gates[i] = []; for (let k = 0; k < n; k++) gates[i].push({ a: a0 + k * step + (rng() - .5) * step * .5 });
    gates[i].sort((p, q) => p.a - q.a);
    // the wall between each pair of gates, in a few segments of different surfaces
    walls[i] = [];
    const half = GATE_W / 2 / RAD[i];
    for (let k = 0; k < n; k++) {
      const s = gates[i][k].a + half, e = gates[i][(k + 1) % n].a - half + (k === n - 1 ? TAU : 0), parts = 2 + Math.floor(rng() * 3);
      for (let p = 0; p < parts; p++) walls[i].push({ a0: s + (e - s) * p / parts, a1: s + (e - s) * (p + 1) / parts, s: pickWeighted(WALL_MIX[i], rng()) });
    }
  }
  const obs = [], grid = new Map();
  const add = o => { obs.push(o); const k = cellKey(Math.floor(o.x / CELL), Math.floor(o.y / CELL)); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(o); };
  const nearGate = (x, y) => { for (let i = 1; i <= 5; i++) for (const g of gates[i]) if (hyp(x - Math.cos(g.a) * RAD[i], y - Math.sin(g.a) * RAD[i]) < 230) return true; return false; };
  for (let z = 0; z < 6; z++) {
    const r0 = RAD[z] + WALL_T + 70, r1 = RAD[z + 1] - WALL_T - 70, n = Math.round(Math.PI * (r1 * r1 - r0 * r0) / OBS_DENSITY), kinds = ZOBS[z];
    for (let q = 0, tries = 0; q < n && tries < n * 8; tries++) {
      const r = Math.sqrt(r0 * r0 + rng() * (r1 * r1 - r0 * r0)), a = rng() * TAU, x = Math.cos(a) * r, y = Math.sin(a) * r;
      const kind = kinds[Math.floor(rng() * kinds.length)], rad = kind.r[0] + rng() * (kind.r[1] - kind.r[0]);
      if (z === 0 && r < 260) continue;
      if (nearGate(x, y) || queryObs({ grid }, x, y, rad + 110).length) continue;
      add({ id: obs.length, x, y, r: rad, k: kind.k, s: kind.s, z, v: rng(), spin: (rng() - .5) * .6 });
    }
  }
  return { seed, gates, walls, obs, grid };
}

export function queryObs(geo, x, y, range) {
  const out = [], g = geo.grid; if (!g) return out;
  const c0 = Math.floor((x - range - 60) / CELL), c1 = Math.floor((x + range + 60) / CELL), r0 = Math.floor((y - range - 60) / CELL), r1 = Math.floor((y + range + 60) / CELL);
  for (let cx = c0; cx <= c1; cx++) for (let cy = r0; cy <= r1; cy++) { const a = g.get(cellKey(cx, cy)); if (a) for (const o of a) if (hyp(o.x - x, o.y - y) < range + o.r) out.push(o); }
  return out;
}
export const inGate = (geo, i, a) => geo.gates[i].some(g => Math.abs(angDiff(a, g.a)) * RAD[i] < GATE_W / 2);
export function wallSurface(geo, i, a) {
  for (const w of geo.walls[i]) { let d = (a - w.a0) % TAU; if (d < 0) d += TAU; if (d <= w.a1 - w.a0) return w.s; }
  return 'metal';
}

// Keeps a round body out of walls and obstacles and bounces it. Returns the hardest hit this step:
// { s: surface, vn: impact speed, o: obstacle or null }, or null.
export function collide(e, geo, bounceScale = 1) {
  let hit = null;
  const r = hyp(e.x, e.y) || .01, a = Math.atan2(e.y, e.x), z = zoneIdx(r);
  for (const i of [z, z + 1]) {
    if (i < 1 || i > 5) continue;
    const R = RAD[i], gap = WALL_T / 2 + e.rad;
    if (Math.abs(r - R) >= gap || inGate(geo, i, a)) continue;
    const side = r < R ? -1 : 1, nx = Math.cos(a) * side, ny = Math.sin(a) * side;
    const nr = R + side * gap; e.x = Math.cos(a) * nr; e.y = Math.sin(a) * nr;
    hit = bounce(e, nx, ny, wallSurface(geo, i, a), null, hit, bounceScale);
  }
  for (const o of queryObs(geo, e.x, e.y, e.rad)) {
    const dx = e.x - o.x, dy = e.y - o.y, d = hyp(dx, dy) || .01, min = e.rad + o.r;
    if (d >= min) continue;
    const nx = dx / d, ny = dy / d; e.x = o.x + nx * min; e.y = o.y + ny * min;
    hit = bounce(e, nx, ny, o.s, o, hit, bounceScale);
  }
  return hit;
}
function bounce(e, nx, ny, s, o, hit, k) {
  const vn = e.vx * nx + e.vy * ny; if (vn >= 0) return hit;
  const S = SURF[s], b = S.bounce * k;
  e.vx -= (1 + b) * vn * nx; e.vy -= (1 + b) * vn * ny;
  // a bounce field can't fling you faster than a fast ship flies
  const sp = hyp(e.vx, e.vy); if (s === 'bouncy' && sp > 720) { e.vx *= 720 / sp; e.vy *= 720 / sp; }
  return !hit || -vn > hit.vn ? { s, vn: -vn, o, nx, ny } : hit;
}

// Gravity wells pull ships toward them.
export function wellPull(e, geo, dt) {
  for (const o of queryObs(geo, e.x, e.y, WELL.range)) {
    if (o.k !== 'well') continue;
    const dx = o.x - e.x, dy = o.y - e.y, d = hyp(dx, dy) || 1; if (d > WELL.range) continue;
    const f = WELL.pull * (1 - d / WELL.range) * dt / d; e.vx += dx * f; e.vy += dy * f;
  }
}
// A random open spot in ring z (for warp veils and spawning).
export function openSpot(geo, z, rng = Math.random) {
  for (let t = 0; t < 40; t++) {
    const r0 = RAD[z] + 60, r1 = RAD[z + 1] - 60, r = z === 0 ? 120 + rng() * (r1 - 120) : r0 + rng() * (r1 - r0), a = rng() * TAU, x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (!queryObs(geo, x, y, 30).length) return { x, y };
  }
  return { x: (RAD[z] + 100), y: 0 };
}
// Does a straight line cross a wall (outside a gate) or an obstacle? For shots and sight.
export function lineBlocked(geo, x1, y1, x2, y2) {
  const n = Math.ceil(hyp(x2 - x1, y2 - y1) / 24);
  for (let k = 1; k < n; k++) {
    const x = x1 + (x2 - x1) * k / n, y = y1 + (y2 - y1) * k / n, r = hyp(x, y), a = Math.atan2(y, x), z = zoneIdx(r);
    for (const i of [z, z + 1]) if (i >= 1 && i <= 5 && Math.abs(r - RAD[i]) < WALL_T / 2 && !inGate(geo, i, a)) return true;
    for (const o of queryObs(geo, x, y, 0)) if (hyp(o.x - x, o.y - y) < o.r && o.k !== 'well') return true;
  }
  return false;
}
