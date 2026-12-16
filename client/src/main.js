// Starburn web client: drawing, sound, input and menus. The rules run in shared/sim.js, here in the
// browser for Solo (the game server runs the same file for online rooms later).
import { TAU, rnd, clamp, hyp, angDiff, hash, ZL, RAD, WALL_T, GATE_W, ZNAME, ZDESC, ZCOL, SURF, SKILLS, SKN, SKD, NEW_POINTS, NEW_MAX, HULLS, HULL_COLORS, TRIM_COLORS, GLOW_COLORS, DEFAULT_LOOK,
  GUNS, TIER_REQ, TIER_C, gunName, POWERUPS, MT, BOONS, BOON_BY_ID, DIFF, zoneOf, zoneIdx, sensorRange, topSkills } from '../../shared/constants.js';
import { createSim, validateLaunch, cleanLook, SHIP, TRAP, gunDamage, gunCooldown, WIPE_SECONDS } from '../../shared/sim.js';
import { wallSurface, inGate, queryObs } from '../../shared/geo.js';
import { hofRecord, hofClean } from '../../shared/scores.js';
import { levelFor, xpFor, MAX_LEVEL, RING_XP, SURVIVE_XP, STARTER, FEATS, HOW, COLOR_NAMES, freshStats, unlockedSet, featsDone, fitLook, itemName } from '../../shared/unlocks.js';
import { art, firstArt, frameAt, drawFrame, resolveTag } from './art.js';
import { shipSprite, jetPoints } from './ships.js';
import { createInput } from './input.js';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const store = { get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const settings = Object.assign({ music: true, sfx: true, shake: true, fast: false, diff: 1, aimAssist: true, rumble: true, zoom: 1 }, store.get('sb.settings', {}));
const saveSettings = () => store.set('sb.settings', settings);
const fmtN = n => Math.round(n || 0).toLocaleString('en-US');
const fmtT = s => { s = Math.max(0, Math.floor(s)); return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };

/* ---------- canvas ---------- */
const cv = $('#cv'), mctx = cv.getContext('2d');
const low = document.createElement('canvas'), lctx = low.getContext('2d');
const fog = document.createElement('canvas'), fctx = fog.getContext('2d');
let W = 0, H = 0, DPR = 1, PIX = 2, LW = 0, LH = 0, ctx = lctx;
// Zoom: low-res pixels per world unit. Smaller is further out (more of space on screen).
const ZOOMS = [.4, .5, .6, .75];
let S = ZOOMS[clamp(settings.zoom ?? 1, 0, ZOOMS.length - 1)];
function setZoom(i) { settings.zoom = clamp(i, 0, ZOOMS.length - 1); S = ZOOMS[settings.zoom]; saveSettings(); const z = document.querySelector('#optZoom'); if (z) z.value = settings.zoom; }
cv.addEventListener('wheel', e => { if (state !== 'play') return; e.preventDefault(); setZoom(settings.zoom + (e.deltaY > 0 ? -1 : 1)); }, { passive: false });
addEventListener('keydown', e => { if (state !== 'play' || e.target.closest?.('input,textarea')) return; if (e.key === '-' || e.key === '_') setZoom(settings.zoom - 1); else if (e.key === '=' || e.key === '+') setZoom(settings.zoom + 1); });
function resize() {
  DPR = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = W * DPR; cv.height = H * DPR; cv.style.width = W + 'px'; cv.style.height = H + 'px';
  PIX = Math.max(2, Math.round(Math.min(W, H * 1.3) / 420)); LW = Math.ceil(W / PIX); LH = Math.ceil(H / PIX);
  low.width = fog.width = LW; low.height = fog.height = LH; lctx.imageSmoothingEnabled = false;
}
addEventListener('resize', resize); resize();

let state = 'title', sim = null, G = null, prof = null;

/* ---------- sound ---------- */
let AC = null, sfxG = null, musG = null, engine = null;
function audioInit() {
  if (AC) return; try { AC = new AudioContext(); } catch { return; }
  sfxG = AC.createGain(); sfxG.gain.value = settings.sfx ? .45 : 0; sfxG.connect(AC.destination);
  musG = AC.createGain(); musG.gain.value = settings.music ? .07 : 0; musG.connect(AC.destination);
  // engine hum: filtered noise that swells with thrust
  const n = AC.sampleRate * 2, b = AC.createBuffer(1, n, AC.sampleRate), ch = b.getChannelData(0); for (let i = 0; i < n; i++) ch[i] = Math.random() * 2 - 1;
  const src = AC.createBufferSource(); src.buffer = b; src.loop = true; const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 400; const g = AC.createGain(); g.gain.value = 0;
  src.connect(f); f.connect(g); g.connect(sfxG); src.start(); engine = { f, g };
}
addEventListener('pointerdown', audioInit); addEventListener('keydown', audioInit);
function tone(f, t, d, type, v, f2) { const o = AC.createOscillator(), g = AC.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + d); o.connect(g); g.connect(sfxG); o.start(t); o.stop(t + d + .02); }
function noise(t, d, v, freq, q, f2) { const n = Math.ceil(AC.sampleRate * d), b = AC.createBuffer(1, n, AC.sampleRate), ch = b.getChannelData(0); for (let i = 0; i < n; i++) ch[i] = Math.random() * 2 - 1; const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain(); s.buffer = b; f.type = 'bandpass'; f.frequency.setValueAtTime(freq, t); if (f2) f.frequency.exponentialRampToValueAtTime(f2, t + d); f.Q.value = q; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + d); s.connect(f); f.connect(g); g.connect(sfxG); s.start(t); }
const lastS = {};
function sfx(n, e) {
  if (!AC || !settings.sfx) return; const t = AC.currentTime; if (lastS[n] > t - .035) return; lastS[n] = t;
  if (e && G?.P) { const P = G.P; if (hyp(e.x - P.x, e.y - P.y) > sensorRange(P) + 200) return; }
  switch (n) {
    case 'gun-blaster': tone(880, t, .08, 'square', .08, 300); break;
    case 'gun-scatter': noise(t, .12, .25, 2000, 1, 600); tone(200, t, .1, 'square', .1, 90); break;
    case 'gun-rail': tone(1800, t, .25, 'sawtooth', .1, 120); noise(t, .2, .15, 5000, 2); break;
    case 'gun-plasma': tone(300, t, .25, 'sine', .14, 700); break;
    case 'spit': tone(500, t, .14, 'triangle', .1, 200); break;
    case 'mine': tone(260, t, .12, 'square', .1, 520); break;
    case 'boom': noise(t, .6, .5, 600, .7, 50); tone(80, t, .4, 'sine', .3, 30); break;
    case 'pop': noise(t, .2, .3, 900, 1, 200); break;
    case 'pop-big': noise(t, .35, .35, 700, .8, 90); break;
    case 'explode': noise(t, 1.1, .6, 500, .5, 40); tone(60, t, .9, 'sine', .4, 25); break;
    case 'clang': tone(220, t, .3, 'square', .18, 110); noise(t, .15, .3, 3000, 3); break;
    case 'tap': noise(t, .05, .12, 1500, 2); break;
    case 'boing': tone(220, t, .25, 'sine', .2, 660); break;
    case 'zap': noise(t, .25, .3, 6000, 4, 2500); tone(1200, t, .2, 'sawtooth', .06, 400); break;
    case 'squelch': noise(t, .3, .3, 300, 2, 120); break;
    case 'warp': tone(200, t, .5, 'sine', .15, 1600); tone(203, t, .5, 'sine', .15, 1580); break;
    case 'deflect': tone(1400, t, .3, 'triangle', .2, 2800); noise(t, .15, .2, 7000, 3); break;
    case 'shieldhit': tone(600, t, .1, 'triangle', .1, 300); break;
    case 'shieldpop': tone(900, t, .4, 'sawtooth', .12, 100); break;
    case 'power': tone(523, t, .1, 'square', .1); tone(784, t + .08, .14, 'square', .1); break;
    case 'fit': tone(330, t, .08, 'square', .1); tone(440, t + .07, .1, 'square', .1); break;
    case 'lunge': noise(t, .25, .2, 800, 1.5, 2500); break;
    case 'brood': noise(t, .4, .2, 400, 3, 900); break;
    case 'levelup': [523, 659, 784, 1047].forEach((f, i) => tone(f, t + i * .09, .22, 'square', .09)); break;
  }
}
// Music: slow chords that grow stranger the further out you are.
const SCALES = [[0, 4, 7, 11, 14], [0, 3, 7, 10, 14], [0, 2, 3, 7, 8], [0, 1, 5, 7, 10], [0, 1, 6, 7, 11], [0, 1, 6, 11, 13]];
let musT = 0;
function music(dt) {
  if (!AC || !settings.music) return; musT -= dt; if (musT > 0) return; musT = 3.2;
  const z = G ? zoneOf(G.P) : 0, sc = SCALES[z], root = 110 * (z % 2 ? 1.122 : 1), t = AC.currentTime;
  for (let i = 0; i < 3; i++) {
    const f = root * 2 ** (sc[(i * 2 + Math.floor(Math.random() * 2)) % sc.length] / 12) * (i ? 2 : 1), o = AC.createOscillator(), o2 = AC.createOscillator(), fl = AC.createBiquadFilter(), g = AC.createGain();
    o.type = o2.type = 'sawtooth'; o.frequency.value = f; o2.frequency.value = f * 1.004; fl.type = 'lowpass'; fl.frequency.value = 500 + z * 120;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.25, t + 1.4); g.gain.linearRampToValueAtTime(0, t + 4.4);
    o.connect(fl); o2.connect(fl); fl.connect(g); g.connect(musG); o.start(t); o2.start(t); o.stop(t + 4.5); o2.stop(t + 4.5);
  }
}

/* ---------- input ---------- */
const IN = createInput({
  load: () => store.get('sb.binds', null), save: v => store.set('sb.binds', v),
  hooks: {
    onKeyDown, onPress: press, onStart: padStart, onBack: padBack, onTextField: openOsk, onDevice, onPadChange: () => { if (!$('#controls').hidden) renderControls(); },
    navRoot: () => { for (const id of ['#osk', '#controls', '#hofScr', '#hangar', '#menu', '#pick', '#dead', '#title']) if (!$(id).hidden) return $(id); return null; },
    playing: () => state === 'play' && !!G && !uiBlocking(), canvasTarget: t => t === cv, moveMode: () => 'keys',
  },
});
const uiBlocking = () => !$('#menu').hidden || !$('#pick').hidden || !$('#dead').hidden || !$('#controls').hidden || !$('#hangar').hidden;
function onKeyDown(e) {
  const k = e.key;
  if (k === 'Escape') { if (!$('#hofScr').hidden) { closeHof(); return true; } if (!$('#osk').hidden) { closeOsk(); return true; } if (!$('#controls').hidden) { closeControls(); return true; } }
  if (state !== 'play' || !G) return true;
  if (k === 'Escape') { if (!$('#menu').hidden) closeMenu(); else if ($('#pick').hidden && $('#dead').hidden && $('#hangar').hidden) openMenu(); return true; }
  if (!$('#pick').hidden) { if (['1', '2', '3'].includes(k)) choose(+k - 1); return true; }
  return uiBlocking();
}
function press(a) {
  if (state !== 'play' || !G) return;
  if (a === 'map') { G.showMap = !G.showMap; return; }
  if (a === 'sheet') { const s = $('#sheet'); s.hidden = !s.hidden; $('#board').hidden = true; if (!s.hidden) renderSheet(); return; }
  if (a === 'board') { const s = $('#board'); $('#sheet').hidden = true; if (IN.device === 'pad' && !s.hidden && boardTab === 'wipe') { boardTab = 'all'; renderBoard(); return; } if (IN.device === 'pad' && s.hidden) boardTab = 'wipe'; s.hidden = !s.hidden; if (!s.hidden) renderBoard(); return; }
  if (G.P.dead) return;
  if (a === 'trap' || a === 'pickup') sim.act(G.P, a);
}
function padStart() { if (!$('#osk').hidden || !$('#controls').hidden) return; if (state !== 'play' || !G) return; if (!$('#menu').hidden) closeMenu(); else if ($('#pick').hidden && $('#dead').hidden && $('#hangar').hidden) openMenu(); }
function padBack(root) { if (root.id === 'osk') closeOsk(); else if (root.id === 'controls') closeControls(); else if (root.id === 'menu') closeMenu(); else if (root.id === 'hangar') $('#hangarBack').click(); else if (root.id === 'hofScr') closeHof(); }
function onDevice(d) { document.body.classList.toggle('pad', d === 'pad'); syncPrompts(); }
function readInput() {
  const P = G.P, L = IN.stickL(), R = IN.stickR(), held = IN.held;
  let tx = (held('right') ? 1 : 0) - (held('left') ? 1 : 0), ty = (held('down') ? 1 : 0) - (held('up') ? 1 : 0), a = P.aim;
  if (L) { tx = L.x; ty = L.y; }
  if (IN.aimSrc === 'pad') { if (R) a = Math.atan2(R.y, R.x); else if (L) a = Math.atan2(L.y, L.x); a = assist(P, a); G.reticle = a; }
  else { const [sx, sy] = toScreen(P.x, P.y); a = Math.atan2(IN.mouse.y / PIX - sy, IN.mouse.x / PIX - sx); G.reticle = null; }
  if (held('thrust')) { tx += Math.cos(a); ty += Math.sin(a); }
  if (uiBlocking()) return { tx: 0, ty: 0, a, fire: false, shield: false, brake: false, boost: false };
  return { tx, ty, a, fire: held('fire'), shield: held('shield'), brake: held('brake'), boost: held('boost') };
}
function assist(P, a) { // a light pull toward the nearest enemy close to where the stick points
  if (!settings.aimAssist) return a; let best = null, bs = .26;
  for (const m of sim.W.mobs) { const d = hyp(m.x - P.x, m.y - P.y); if (d > 600) continue; const df = Math.abs(angDiff(Math.atan2(m.y - P.y, m.x - P.x), a)); if (df < bs) { bs = df; best = m; } }
  return best ? a + angDiff(Math.atan2(best.y - P.y, best.x - P.x), a) * .6 : a;
}

/* ---------- starting a game ---------- */
function start(p) {
  prof = p;
  G = { t: 0, P: null, visited: new Set([0]), cam: { x: 0, y: 0 }, fx: [], parts: [], texts: [], logs: [], banner: null, shake: 0, deathT: 0, showMap: false, memo: {}, reticle: null };
  sim = createSim({
    log: (h, s, c) => clog(s, c), ann: (s, c) => { G.banner = { s, c, t: G.t }; if (G.P) clog(s, c); }, fx: f => G.fx.push({ ...f, t0: G.t }), sfx, float: floatText, death: onDeath,
    died: (h, by) => { G.deathT = 2.2; G.killer = by; }, wiped: () => { G.memo = {}; G.decor = null; G.visited = new Set([0]); }, hit: (t, d) => { if (t === G.P) { if (settings.shake) G.shake = Math.min(12, G.shake + d * .4); rumble(.3 + Math.min(.7, d / 30), 120); } },
    score: (h, pts) => { if (!h.isPlayer) return 0; if (h === G.P && pts > 0) progress(() => { prof.xp += pts; prof.stats.best = Math.max(prof.stats.best || 0, h.score); }); const r = hofRecord(HOF, h, sim.W.wipeId); if (r) store.set('sb.hof', HOF); return r; },
    stat: (h, k, arg) => { if (h !== G.P) return; if (k === 'boon') openPick(h.pendingBoon); else pilotStat(k, arg); },
    fast: () => settings.fast,
  }, { bots: 4, diff: () => DIFF[settings.diff].m });
  const P = G.P = sim.addPlayer({ name: p.name, guest: p.guest, skills: p.skills, look: p.look });
  if (!p.guest) P.skills = p.skills; // the profile keeps rising skills as you play
  G.cam.x = P.x; G.cam.y = P.y;
  state = 'play'; hideAll(); clog(ZDESC[0], '#9fb4d8');
}
/* ---------- experience and unlocks (named pilots only; guests earn nothing) ---------- */
function progress(fn) {
  if (!prof || prof.guest || !G?.P) return;
  const had = unlockedSet(prof), feats0 = featsDone(prof), lvl0 = levelFor(prof.xp);
  fn();
  const lvl = levelFor(prof.xp);
  if (lvl > lvl0) { G.banner = { s: `Level ${lvl}!`, c: '#ffd36b', t: G.t }; clog(`You reach pilot level ${lvl}.`, '#ffd36b'); sfx('levelup'); }
  for (const id of featsDone(prof)) if (!feats0.includes(id)) { const f = FEATS.find(f => f.id === id); G.banner = { s: `Feat: ${f.n}`, c: '#ff9ad5', t: G.t }; clog(`Feat earned: ${f.n} (${f.d.toLowerCase()}).`, '#ff9ad5'); sfx('levelup'); }
  for (const k of unlockedSet(prof)) if (!had.has(k)) clog(`Unlocked ${itemName(k)}. Find it in the hangar.`, '#9fe8ff');
  G.P.dirty = true;
}
function pilotStat(k, arg) {
  progress(() => {
    const st = prof.stats;
    if (k === 'bounce') st.bounces++;
    else if (k === 'deflect') st.deflects++;
    else if (k === 'pk') st.pk++;
    else if (k === 'kill') { st.kills++; if (arg?.boss) st.bosses++; if (arg?.mine) st.mineKills++; }
    else if (k === 'survive') { st.survived++; prof.xp += SURVIVE_XP; clog(`You were still flying when the rings collapsed: +${SURVIVE_XP} XP.`, '#ffd36b'); }
  });
}
// The first time you reach each ring in a wipe earns a bonus.
function ringCheck() {
  const P = G.P; if (P.dead) return; const z = zoneOf(P); if (G.visited.has(z)) return; G.visited.add(z);
  progress(() => { prof.xp += RING_XP[z]; prof.stats.ring = Math.max(prof.stats.ring, z); clog(`First time in the ${ZL[z]} ring this wipe: +${RING_XP[z]} XP.`, '#ffd36b'); });
}
function hideAll() { for (const id of ['#title', '#hangar', '#pick', '#dead', '#menu', '#sheet', '#board', '#hofScr', '#controls', '#osk']) $(id).hidden = true; }
function clog(s, c = '#dbe8ff') { if (!G) return; G.logs.push({ s, c, t: G.t }); if (G.logs.length > 7) G.logs.shift(); }
function floatText(e, s, c, size = 13) { if (!G?.P || !e) return; const P = G.P; if (hyp(e.x - P.x, e.y - P.y) > sensorRange(P)) return; G.texts.push({ x: e.x + rnd(-6, 6), y: e.y - (e.rad || 10) - 4, s: String(s), c, size, t: G.t }); if (G.texts.length > 60) G.texts.shift(); }
function onDeath(e) {
  const P = G?.P; if (!P) return; if (hyp(e.x - P.x, e.y - P.y) > sensorRange(P) + 300) return;
  const n = e.kind === 'h' ? 70 : e.boss ? 60 : 18 + e.rad, col = e.kind === 'h' ? e.look.color : MT[e.type].col;
  for (let i = 0; i < n; i++) { const a = rnd(TAU), v = rnd(30, e.kind === 'h' ? 260 : 180); G.parts.push({ x: e.x, y: e.y, vx: Math.cos(a) * v + e.vx * .5, vy: Math.sin(a) * v + e.vy * .5, life: rnd(.4, 1.6), max: 1.6, c: Math.random() < .5 ? col : Math.random() < .5 ? '#ffb347' : '#fff3c0', s: Math.random() < .2 ? 2 : 1 }); }
  G.fx.push({ type: 'blast', x: e.x, y: e.y, r: e.kind === 'h' ? 70 : e.rad * 2.4, c: '#ffb347', t0: G.t });
  if (e === P) { G.shake = 14; rumble(1, 500); }
}
function rumble(f, ms) { if (settings.rumble) IN.rumble(f, f * .7, ms); }

/* ---------- drawing ---------- */
const toScreen = (x, y) => [(x - G.cam.x) * S + LW / 2, (y - G.cam.y) * S + LH / 2];
const onScreen = (x, y, m = 40) => { const [sx, sy] = toScreen(x, y); return sx > -m && sy > -m && sx < LW + m && sy < LH + m; };
function drawSpace() {
  const P = G.P, z = zoneOf(G.cam), Z = ZCOL[z];
  ctx.fillStyle = Z.space; ctx.fillRect(0, 0, LW, LH);
  // nebula: big soft clouds, drifting slower than the ship
  const par = .5, cx = G.cam.x * par, cy = G.cam.y * par, cell = 420;
  ctx.globalCompositeOperation = 'lighter';
  for (let i = Math.floor((cx - LW / S) / cell); i <= Math.floor((cx + LW / S) / cell); i++) for (let j = Math.floor((cy - LH / S) / cell); j <= Math.floor((cy + LH / S) / cell); j++) {
    const h = hash(i, j); if (h < .45) continue;
    const wx = (i + hash(j, i)) * cell, wy = (j + hash(i * 3, j)) * cell, zz = zoneIdx(hyp(wx / par, wy / par)), col = ZCOL[zz].neb[h > .75 ? 1 : 0];
    const sx = (wx - cx) * S + LW / 2, sy = (wy - cy) * S + LH / 2, r = (120 + h * 220) * S;
    const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, r); g.addColorStop(0, col + 'aa'); g.addColorStop(1, col + '00'); ctx.fillStyle = g; ctx.fillRect(sx - r, sy - r, r * 2, r * 2);
  }
  ctx.globalCompositeOperation = 'source-over';
  // stars in three layers
  for (const [p, n, b] of [[.15, 60, .45], [.35, 45, .7], [.7, 30, 1]]) {
    const ox = G.cam.x * p * S, oy = G.cam.y * p * S, tile = 160;
    for (let i = Math.floor(ox / tile) - 1; i <= Math.floor((ox + LW) / tile) + 1; i++) for (let j = Math.floor(oy / tile) - 1; j <= Math.floor((oy + LH) / tile) + 1; j++) {
      for (let k = 0; k < n / 10; k++) {
        const hx = hash(i * 13 + k, j * 7 + p * 100), hy = hash(j * 17 + k, i * 5 + p * 50), sx = i * tile + hx * tile - ox + LW / 2, sy = j * tile + hy * tile - oy + LH / 2;
        if (sx < 0 || sy < 0 || sx > LW || sy > LH) continue;
        const tw = .6 + .4 * Math.sin(G.t * (1 + hx * 3) + hy * 9);
        ctx.globalAlpha = b * tw; ctx.fillStyle = hx > .92 ? Z.glow : Z.star; ctx.fillRect(Math.round(sx), Math.round(sy), hx > .97 && p > .5 ? 2 : 1, 1);
      }
    }
  }
  ctx.globalAlpha = 1;
}
// Ring walls, coloured and animated by surface, with beacons at the gates.
function drawWalls() {
  const geo = sim.W.geo, cr = hyp(G.cam.x, G.cam.y), ca = Math.atan2(G.cam.y, G.cam.x), view = hyp(LW, LH) / S / 2 + 40;
  const [ox, oy] = toScreen(0, 0);
  for (let i = 1; i <= 5; i++) {
    const R = RAD[i]; if (Math.abs(cr - R) > view) continue;
    const span = Math.min(Math.PI, view / Math.max(1, R) * 1.2), a0 = ca - span, a1 = ca + span, w = WALL_T * S;
    for (const seg of geo.walls[i]) {
      // overlap of this segment with the visible arc. Segment angles can run past a full turn,
      // so bring the start into 0..2π first; then one turn either way covers every case.
      const b0 = seg.a0 - Math.floor(seg.a0 / TAU) * TAU, b1 = b0 + (seg.a1 - seg.a0);
      for (const k of [-TAU, 0, TAU]) {
        const s0 = Math.max(b0 + k, a0), s1 = Math.min(b1 + k, a1); if (s1 <= s0) continue;
        wallArc(ox, oy, R * S, s0, s1, w, seg.s, i);
      }
    }
    // gates: lit edges and the ring number
    for (const g of geo.gates[i]) {
      const half = GATE_W / 2 / R;
      for (const e of [-1, 1]) { const a = g.a + e * half, x = ox + Math.cos(a) * R * S, y = oy + Math.sin(a) * R * S; if (x < -10 || y < -10 || x > LW + 10 || y > LH + 10) continue; const on = Math.sin(G.t * 4 + e) > -.3; ctx.fillStyle = on ? ZCOL[i].glow : '#203040'; ctx.fillRect(Math.round(x) - 1, Math.round(y) - 1, 3, 3); if (on) { ctx.globalAlpha = .25; ctx.beginPath(); ctx.arc(x, y, 6, 0, TAU); ctx.fill(); ctx.globalAlpha = 1; } }
      const lx = ox + Math.cos(g.a) * (R + 40) * S, ly = oy + Math.sin(g.a) * (R + 40) * S;
      if (lx > 0 && ly > 0 && lx < LW && ly < LH) { ctx.fillStyle = ZCOL[i].glow; ctx.font = '8px "Press Start 2P", monospace'; ctx.textAlign = 'center'; ctx.globalAlpha = .7; ctx.fillText(String(ZL[i]), lx, ly + 3); ctx.globalAlpha = 1; }
      const P = G.P; if (hyp(P.x - Math.cos(g.a) * R, P.y - Math.sin(g.a) * R) < sensorRange(P)) G.memo[i + ':' + g.a.toFixed(3)] = { i, a: g.a };
    }
  }
}
function wallArc(ox, oy, r, a0, a1, w, s, ring) {
  const t = G.t;
  ctx.lineCap = 'butt';
  const arc = (rr, col, lw, dash, off) => { ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.setLineDash(dash || []); ctx.lineDashOffset = off || 0; ctx.beginPath(); ctx.arc(ox, oy, rr, a0, a1); ctx.stroke(); ctx.setLineDash([]); };
  if (s === 'metal') { arc(r, '#3a4352', w); arc(r - w * .3, '#59657a', 1); arc(r + w * .3, '#252c38', 1); arc(r, '#7d889c', 1, [1, 9]); }
  else if (s === 'bouncy') { const p = .6 + .4 * Math.sin(t * 5); arc(r, `rgba(255,80,200,${.25 * p})`, w + 4); arc(r, '#5a1a4a', w * .7); arc(r - w * .25, '#ff6ad5', 1, [2, 2], t * 8); arc(r + w * .25, '#ff6ad5', 1, [2, 2], -t * 8); }
  else if (s === 'shock') {
    arc(r, '#0e2a36', w); arc(r, 'rgba(120,240,255,.18)', w + 4);
    ctx.strokeStyle = '#a8f6ff'; ctx.lineWidth = 1; ctx.beginPath(); const n = Math.max(4, Math.ceil((a1 - a0) * r / 5));
    for (let k = 0; k <= n; k++) { const a = a0 + (a1 - a0) * k / n, rr = r + (hash(k, Math.floor(t * 18)) - .5) * w * .9, x = ox + Math.cos(a) * rr, y = oy + Math.sin(a) * rr; k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    ctx.stroke();
  }
  else if (s === 'slime') {
    arc(r, '#1c3a18', w + 2); ctx.strokeStyle = '#5adf3a'; ctx.lineWidth = 1; ctx.beginPath(); const n = Math.max(4, Math.ceil((a1 - a0) * r / 3));
    for (let k = 0; k <= n; k++) { const a = a0 + (a1 - a0) * k / n, rr = r - w * .35 + Math.sin(a * r * .15 + t * 2) * 1.5, x = ox + Math.cos(a) * rr, y = oy + Math.sin(a) * rr; k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    ctx.stroke(); arc(r + w * .2, '#2e5a24', 2, [1, 4], t * 3);
  }
  else { const p = .5 + .5 * Math.sin(t * 7); arc(r, `rgba(255,226,122,${.15 + .15 * p})`, w + 6); arc(r, '#3a2a08', w * .5); arc(r, '#ffe27a', 1, [3, 5], t * 30); }
}
// Obstacles: rendered once each (from Aseprite art obs-<kind> if drawn), then animated bits drawn live.
const OBC = new Map();
function obsSprite(o) {
  let c = OBC.get(o); if (c && c.s === S) return c;
  const A = art('obs-' + o.k); const R = o.r * S, size = Math.ceil(R * 2 + 6); c = document.createElement('canvas'); c.s = S; c.width = c.height = size; const g = c.getContext('2d'), m = size / 2;
  if (A) { const fi = A.tags.idle ? 0 : Math.floor(o.v * A.frames.length); drawFrame(g, A, fi, m, m, R * 2 / A.w, { anchor: 'center' }); OBC.set(o, c); return c; }
  const lump = (n, f, col, dark) => { g.fillStyle = col; g.beginPath(); for (let k = 0; k < n; k++) { const a = k / n * TAU, rr = R * (f + (1 - f) * hash(o.id, k)); const x = m + Math.cos(a) * rr, y = m + Math.sin(a) * rr; k ? g.lineTo(x, y) : g.moveTo(x, y); } g.closePath(); g.fill(); if (dark) { g.fillStyle = dark; for (let k = 0; k < 4; k++) { const a = hash(o.id, k + 9) * TAU, rr = R * .5 * hash(k, o.id); g.beginPath(); g.arc(m + Math.cos(a) * rr, m + Math.sin(a) * rr, Math.max(1, R * .15 * hash(o.id + k, 3)), 0, TAU); g.fill(); } } };
  switch (o.k) {
    case 'rock': lump(11, .72, ['#5a5450', '#4a4640', '#625a4e'][o.id % 3], 'rgba(0,0,0,.35)'); g.fillStyle = 'rgba(255,255,255,.1)'; g.fillRect(m - R * .5, m - R * .55, R * .4, 1); break;
    case 'crate': g.fillStyle = '#4a5466'; g.fillRect(m - R * .75, m - R * .75, R * 1.5, R * 1.5); g.fillStyle = '#d0a03a'; for (let k = -1; k <= 1; k += 2) g.fillRect(m - R * .75, m + k * R * .45, R * 1.5, 1); g.strokeStyle = '#2a3040'; g.strokeRect(m - R * .75 + .5, m - R * .75 + .5, R * 1.5 - 1, R * 1.5 - 1); break;
    case 'buoy': g.fillStyle = '#4a2a52'; g.beginPath(); g.arc(m, m, R, 0, TAU); g.fill(); g.strokeStyle = '#ff6ad5'; g.lineWidth = 2; g.beginPath(); g.arc(m, m, Math.max(1, R - 1), 0, TAU); g.stroke(); g.fillStyle = '#ffb8ec'; g.fillRect(Math.round(m) - 1, Math.round(m) - 1, 2, 2); break;
    case 'crystal': { g.fillStyle = '#1e5a6a'; g.beginPath(); for (let k = 0; k < 10; k++) { const a = k / 10 * TAU + o.v, rr = k % 2 ? R * .45 : R * (.8 + .2 * hash(o.id, k)); const x = m + Math.cos(a) * rr, y = m + Math.sin(a) * rr; k ? g.lineTo(x, y) : g.moveTo(x, y); } g.closePath(); g.fill(); g.fillStyle = '#7ff3ff'; g.fillRect(m - 1, m - R * .4, 2, R * .8); break; }
    case 'well': g.fillStyle = '#05060a'; g.beginPath(); g.arc(m, m, R, 0, TAU); g.fill(); g.strokeStyle = '#3a4352'; g.lineWidth = 2; g.stroke(); break;
    case 'wreck': lump(9, .55, '#3a3e44', 'rgba(0,0,0,.4)'); g.fillStyle = '#9cff7a'; for (let k = 0; k < 4; k++) g.fillRect(m + (hash(o.id, k) - .5) * R, m + (hash(k, o.id) - .5) * R * .6, 1, 1); break;
    case 'polyp': lump(14, .8, '#2e5a24', 'rgba(140,255,90,.35)'); break;
    case 'spore': g.fillStyle = '#7a2a5a'; g.beginPath(); g.arc(m, m, R, 0, TAU); g.fill(); g.fillStyle = '#ff9ad5'; for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; g.fillRect(m + Math.cos(a) * R * .6, m + Math.sin(a) * R * .6, 1, 1); } break;
    case 'eye': g.fillStyle = '#e8e2d0'; g.beginPath(); g.arc(m, m, R, 0, TAU); g.fill(); g.strokeStyle = '#a02040'; g.lineWidth = 1; for (let k = 0; k < 6; k++) { const a = hash(o.id, k) * TAU; g.beginPath(); g.moveTo(m + Math.cos(a) * R, m + Math.sin(a) * R); g.lineTo(m + Math.cos(a + .3) * R * .5, m + Math.sin(a + .3) * R * .5); g.stroke(); } break;
    case 'shard': g.fillStyle = '#5a2a8a'; g.beginPath(); g.moveTo(m + Math.cos(o.v * 6) * R, m + Math.sin(o.v * 6) * R); g.lineTo(m + Math.cos(o.v * 6 + 2.6) * R * .5, m + Math.sin(o.v * 6 + 2.6) * R * .5); g.lineTo(m + Math.cos(o.v * 6 + 3.14) * R, m + Math.sin(o.v * 6 + 3.14) * R); g.lineTo(m + Math.cos(o.v * 6 + 5.6) * R * .5, m + Math.sin(o.v * 6 + 5.6) * R * .5); g.closePath(); g.fill(); g.strokeStyle = '#d0a0ff'; g.stroke(); break;
    case 'rift': break;
  }
  OBC.set(o, c); return c;
}
function drawObstacles() {
  const P = G.P, view = hyp(LW, LH) / S / 2 + 60;
  for (const o of queryObs(sim.W.geo, G.cam.x, G.cam.y, view)) {
    const [sx, sy] = toScreen(o.x, o.y), R = o.r * S;
    if (o.k === 'well') { // the pull, drawn as a slow spiral
      ctx.strokeStyle = 'rgba(160,190,255,.25)'; ctx.lineWidth = 1; for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(sx, sy, R + 8 + ((G.t * 20 + k * 25) % 75) * S * 1.4, 0, TAU); ctx.globalAlpha = .5 - ((G.t * 20 + k * 25) % 75) / 160; ctx.stroke(); } ctx.globalAlpha = 1;
    }
    if (o.k === 'rift') { const p = .5 + .5 * Math.sin(G.t * 6 + o.id); ctx.fillStyle = `rgba(255,226,122,${.25 + .2 * p})`; ctx.beginPath(); ctx.ellipse(sx, sy, R * .5, R, o.v * 3, 0, TAU); ctx.fill(); ctx.fillStyle = '#fff6c8'; ctx.beginPath(); ctx.ellipse(sx, sy, R * .15, R * .8, o.v * 3, 0, TAU); ctx.fill(); continue; }
    const c = obsSprite(o); ctx.drawImage(c, Math.round(sx - c.width / 2), Math.round(sy - c.height / 2));
    if (o.k === 'eye') { const a = Math.atan2(P.y - o.y, P.x - o.x); ctx.fillStyle = '#a0103a'; ctx.beginPath(); ctx.arc(sx + Math.cos(a) * R * .45, sy + Math.sin(a) * R * .45, R * .38, 0, TAU); ctx.fill(); ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(sx + Math.cos(a) * R * .52, sy + Math.sin(a) * R * .52, R * .16, 0, TAU); ctx.fill(); }
    if (o.k === 'crystal' && Math.random() < .03) { ctx.strokeStyle = '#a8f6ff'; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + rnd(-R, R) * 1.4, sy + rnd(-R, R) * 1.4); ctx.stroke(); }
  }
}
// Pilots: the ship, its thruster flames, shields and name.
function drawShip(h) {
  const [sx, sy] = toScreen(h.x, h.y), spr = shipSprite(h.look, h.a, S, h.flash > 0 ? 'w' : '');
  // thrusters: flames opposite to the push, longer on the afterburner; white puffs when braking
  const tl = hyp(h.thrustV.x, h.thrustV.y);
  if (tl > .05) {
    const ta = Math.atan2(h.thrustV.y, h.thrustV.x), along = Math.cos(angDiff(ta, h.a)), len = (h.boosting ? 14 : 7) * Math.min(1, tl) * S;
    if (along > .5) for (const [jx, jy] of jetPoints(h.look, h.a, S)) flame(sx + jx, sy + jy, h.a + Math.PI, len * (.8 + Math.random() * .4), h.look.glow);
    else { const r = h.rad * S * .8; flame(sx - Math.cos(ta) * r, sy - Math.sin(ta) * r, ta + Math.PI, len * .7 * (.7 + Math.random() * .5), h.look.glow); }
  }
  if (h.braking && hyp(h.vx, h.vy) > 10) { const va = Math.atan2(h.vy, h.vx); for (const e of [-1, 1]) flame(sx + Math.cos(va + e * .6) * h.rad * S, sy + Math.sin(va + e * .6) * h.rad * S, va + e * .3, 4 * S, '#e8f4ff'); }
  ctx.drawImage(spr, Math.round(sx - spr.width / 2), Math.round(sy - spr.height / 2));
  // shields: a faint bubble while they hold, bright arc while braced
  const ms = SHIP.maxShield(h), f = h.shield / ms;
  if (h.shielding) { ctx.strokeStyle = h.deflectT < SHIP.deflectWindow(h) ? '#ffffff' : '#7ff3ff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(sx, sy, h.rad * S + 4, h.a - SHIP.arc, h.a + SHIP.arc); ctx.stroke(); }
  else if (h.shield > 1 && h.shieldT < .4) { ctx.strokeStyle = `rgba(127,243,255,${.6 * f})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(sx, sy, h.rad * S + 3, 0, TAU); ctx.stroke(); }
  if (h.pu.reflector > 0) { ctx.strokeStyle = `rgba(182,92,255,${.5 + .3 * Math.sin(G.t * 10)})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(sx, sy, h.rad * S + 5, 0, TAU); ctx.stroke(); }
  if (h.stuckT > 0) { ctx.fillStyle = 'rgba(110,230,70,.5)'; for (let k = 0; k < 4; k++) ctx.fillRect(sx + Math.cos(k * 1.7 + G.t) * 7, sy + Math.sin(k * 1.7 + G.t) * 7, 1, 2); }
  if (h.stunT > 0 && Math.random() < .5) { ctx.strokeStyle = '#a8f6ff'; ctx.beginPath(); ctx.moveTo(sx + rnd(-8, 8), sy + rnd(-8, 8)); ctx.lineTo(sx + rnd(-8, 8), sy + rnd(-8, 8)); ctx.stroke(); }
}
function flame(x, y, a, len, col) {
  const g = ctx.createLinearGradient(x, y, x + Math.cos(a) * len, y + Math.sin(a) * len); g.addColorStop(0, '#ffffff'); g.addColorStop(.3, col); g.addColorStop(1, col + '00');
  ctx.strokeStyle = g; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); ctx.stroke();
}
// Aliens: built-in shapes per kind, or Aseprite art named after the alien (drawn pointing right).
function drawMob(m) {
  const [sx, sy] = toScreen(m.x, m.y), T = MT[m.type], R = m.rad * S, A = art(m.type);
  if (m.boss) { const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, R * 2.2); g.addColorStop(0, 'rgba(255,90,40,.25)'); g.addColorStop(1, 'rgba(255,90,40,0)'); ctx.fillStyle = g; ctx.fillRect(sx - R * 2.2, sy - R * 2.2, R * 4.4, R * 4.4); }
  if (m.wind > 0 || m.dashT > 0) { ctx.strokeStyle = m.beh === 'lancer' ? '#ff5a3a' : T.eye; ctx.globalAlpha = .5 + .5 * Math.sin(G.t * 30); ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(sx, sy, R + 3, 0, TAU); ctx.stroke(); if (m.beh === 'lancer' && m.wind > 0) { ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + Math.cos(m.dashA) * 160 * S, sy + Math.sin(m.dashA) * 160 * S); ctx.stroke(); } ctx.globalAlpha = 1; }
  if (A) { const tag = resolveTag(A, m.wind > 0 ? ['windup', 'idle'] : ['idle']); drawFrame(ctx, A, tag ? frameAt(A, tag, G.t) : 0, sx, sy, R * 2 / A.w, { rot: m.a, anchor: 'center', v: m.flash > 0 ? 'w' : '' }); }
  else alienShape(m, sx, sy, R, T, m.flash > 0);
  if (m.hp < m.maxHp) { const bw = Math.max(10, R * 2); ctx.fillStyle = '#200a10'; ctx.fillRect(sx - bw / 2, sy - R - 5, bw, 2); ctx.fillStyle = m.boss ? '#ff7a2a' : '#ff4f6b'; ctx.fillRect(sx - bw / 2, sy - R - 5, bw * Math.max(0, m.hp / m.maxHp), 2); }
}
function alienShape(m, sx, sy, R, T, white) {
  const col = white ? '#fff' : T.col, t = G.t + m.id, a = m.a;
  ctx.save(); ctx.translate(sx, sy); ctx.rotate(a);
  ctx.fillStyle = col; ctx.strokeStyle = '#05060a'; ctx.lineWidth = 1;
  const blob = (n, f, wob) => { ctx.beginPath(); for (let k = 0; k < n; k++) { const q = k / n * TAU, rr = R * (f + (1 - f) * (.5 + .5 * Math.sin(q * 3 + t * wob))); const x = Math.cos(q) * rr, y = Math.sin(q) * rr; k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.closePath(); ctx.fill(); ctx.stroke(); };
  switch (m.type) {
    case 'drone': case 'scav': ctx.fillRect(-R * .7, -R * .7, R * 1.4, R * 1.4); ctx.strokeRect(-R * .7, -R * .7, R * 1.4, R * 1.4); ctx.fillStyle = white ? '#fff' : '#3a4352'; for (const e of [-1, 1]) ctx.fillRect(-R * .2, e * R - (e > 0 ? 2 : 0), R * .6, 2); break;
    case 'mite': case 'swarmer': ctx.beginPath(); ctx.moveTo(R, 0); ctx.lineTo(-R, -R * .8); ctx.lineTo(-R * .4, 0); ctx.lineTo(-R, R * .8); ctx.closePath(); ctx.fill(); break;
    case 'spitter': case 'hivelord': blob(10, .7, 3); ctx.fillStyle = white ? '#fff' : '#203010'; ctx.beginPath(); ctx.arc(R * .6, 0, R * .3, 0, TAU); ctx.fill(); break;
    case 'jelly': ctx.globalAlpha = .85; blob(12, .8, 2); ctx.globalAlpha = 1; ctx.strokeStyle = col; for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.moveTo(-R * .6, (k - 1.5) * R * .35); ctx.lineTo(-R * 1.5 - Math.sin(t * 4 + k) * 3, (k - 1.5) * R * .45); ctx.stroke(); } break;
    case 'lancer': ctx.beginPath(); ctx.moveTo(R * 1.4, 0); ctx.lineTo(-R, -R * .6); ctx.lineTo(-R * .6, 0); ctx.lineTo(-R, R * .6); ctx.closePath(); ctx.fill(); ctx.stroke(); break;
    case 'hulk': case 'watcher': ctx.beginPath(); for (let k = 0; k < 8; k++) { const q = k / 8 * TAU + Math.PI / 8; ctx.lineTo(Math.cos(q) * R, Math.sin(q) * R); } ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = white ? '#fff' : 'rgba(0,0,0,.3)'; ctx.fillRect(-R * .5, -R * .5, R, R); break;
    case 'brood': blob(16, .75, 1.5); ctx.fillStyle = white ? '#fff' : '#ff9ad5'; for (let k = 0; k < 5; k++) ctx.fillRect(Math.cos(k * 1.3) * R * .5, Math.sin(k * 1.3) * R * .5, 2, 2); break;
    case 'wraith': ctx.globalAlpha = .6 + .3 * Math.sin(t * 5); blob(9, .5, 6); ctx.globalAlpha = 1; break;
  }
  // the eye: every alien has one, and it glows
  ctx.fillStyle = white ? '#fff' : T.eye; const er = m.type === 'watcher' ? R * .45 : Math.max(1, R * .22);
  ctx.beginPath(); ctx.arc(m.type === 'watcher' ? 0 : R * .35, 0, er, 0, TAU); ctx.fill();
  if (m.type === 'watcher') { ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(er * .4, 0, er * .45, 0, TAU); ctx.fill(); }
  ctx.restore();
}
function drawShot(s) {
  const [sx, sy] = toScreen(s.x, s.y), a = Math.atan2(s.vy, s.vx), A = art('proj-' + s.kind);
  if (A) { drawFrame(ctx, A, frameAt(A, null, G.t), sx, sy, 1, { rot: a, anchor: 'center' }); return; }
  const c = s.team === 'm' ? (s.from?.type ? MT[s.from.type]?.eye || '#ff5a3a' : '#ff5a3a') : s.kind === 'plasma' ? '#ff9a2a' : s.kind === 'rail' ? '#bff4ff' : s.kind === 'scatter' ? '#ffe27a' : '#7ff3ff';
  if (s.kind === 'plasma' || s.team === 'm') { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(sx, sy, s.kind === 'plasma' ? 3 : 2, 0, TAU); ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillRect(Math.round(sx), Math.round(sy), 1, 1); return; }
  const len = s.kind === 'rail' ? 18 : s.kind === 'scatter' ? 3 : 6;
  ctx.strokeStyle = c; ctx.lineWidth = s.kind === 'rail' ? 2 : 1; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx - Math.cos(a) * len, sy - Math.sin(a) * len); ctx.stroke();
}
function drawItem(it) {
  const [sx, sy] = toScreen(it.x, it.y), bob = Math.sin(G.t * 3 + it.id) * 1.2;
  if (it.k === 'pu') {
    const P = POWERUPS[it.pu], A = art('pu-' + it.pu);
    if (A) { drawFrame(ctx, A, frameAt(A, null, G.t), sx, sy + bob, 1, { anchor: 'center' }); return; }
    ctx.fillStyle = P.c + '44'; ctx.beginPath(); ctx.arc(sx, sy + bob, 7, 0, TAU); ctx.fill(); ctx.strokeStyle = P.c; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(sx, sy + bob, 5, 0, TAU); ctx.stroke();
    ctx.fillStyle = P.c; ctx.font = '6px "Press Start 2P", monospace'; ctx.textAlign = 'center'; ctx.fillText(P.n[0], sx + .5, sy + bob + 3);
  } else {
    const A = art('item-gun'); if (A) { drawFrame(ctx, A, 0, sx, sy + bob, 1, { anchor: 'center' }); return; }
    ctx.fillStyle = '#1a2440'; ctx.fillRect(sx - 5, sy - 4 + bob, 10, 8); ctx.strokeStyle = TIER_C[it.g.tier]; ctx.strokeRect(sx - 5.5, sy - 4.5 + bob, 11, 9); ctx.fillStyle = TIER_C[it.g.tier]; ctx.fillRect(sx - 3, sy - 1 + bob, 6, 2);
  }
}
function drawMine(m) {
  const [sx, sy] = toScreen(m.x, m.y), armed = m.arm <= 0, mine = m.from === G.P;
  ctx.fillStyle = '#2a3040'; ctx.fillRect(Math.round(sx) - 2, Math.round(sy) - 2, 4, 4);
  ctx.fillStyle = armed ? (Math.sin(G.t * 10) > 0 ? '#ff3040' : '#601018') : '#ffb347'; ctx.fillRect(Math.round(sx) - 1, Math.round(sy) - 1, 2, 2);
  if (mine && armed) { ctx.strokeStyle = 'rgba(255,80,60,.15)'; ctx.beginPath(); ctx.arc(sx, sy, TRAP.trigger * S, 0, TAU); ctx.stroke(); }
}
function drawFx(f) {
  const age = G.t - f.t0, life = { blast: .5, ring: .35, sparks: .25, zap: .2, warp: .5, deflect: .3, shieldpop: .4, puff: .2 }[f.type] || .3;
  if (age > life) return false;
  const k = age / life, [sx, sy] = toScreen(f.x, f.y), A = art('fx-' + f.type);
  if (A) { drawFrame(ctx, A, Math.min(A.frames.length - 1, Math.floor(k * A.frames.length)), sx, sy, f.r ? Math.max(.4, f.r * 2 * S / A.w) : 1, { anchor: 'center', rot: f.a || 0 }); return true; }
  ctx.globalAlpha = 1 - k;
  if (f.type === 'blast') { const r = (f.r || 40) * S * (.3 + k * .9); const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, r); g.addColorStop(0, '#fff3c0'); g.addColorStop(.4, f.c || '#ffb347'); g.addColorStop(1, 'rgba(255,80,20,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sx, sy, r, 0, TAU); ctx.fill(); }
  else if (f.type === 'ring' || f.type === 'shieldpop') { ctx.strokeStyle = f.c || '#7ff3ff'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(sx, sy, (f.r || 20) * S * (.4 + k), 0, TAU); ctx.stroke(); }
  else if (f.type === 'sparks' || f.type === 'puff') { ctx.fillStyle = f.c || '#ffd9a8'; for (let i = 0; i < 5; i++) ctx.fillRect(sx + Math.cos(i * 1.3) * k * 8, sy + Math.sin(i * 1.3) * k * 8, 1, 1); }
  else if (f.type === 'zap') { ctx.strokeStyle = f.c; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + rnd(-12, 12), sy + rnd(-12, 12)); ctx.stroke(); } }
  else if (f.type === 'warp') { ctx.strokeStyle = '#ffe27a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(sx, sy, 3 + k * 16, (1 - k) * 18 + 2, 0, 0, TAU); ctx.stroke(); }
  else if (f.type === 'deflect') { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(sx, sy, 14 + k * 10, (f.a || 0) - 1.3, (f.a || 0) + 1.3); ctx.stroke(); }
  ctx.globalAlpha = 1; return true;
}
// What your sensors can't reach is dark; the dock is lit by station lamps.
function drawFog() {
  const P = G.P, [px, py] = toScreen(P.x, P.y), r = sensorRange(P) * S;
  fctx.globalCompositeOperation = 'source-over'; fctx.clearRect(0, 0, LW, LH); fctx.fillStyle = 'rgba(0,0,0,.82)'; fctx.fillRect(0, 0, LW, LH);
  fctx.globalCompositeOperation = 'destination-out';
  const g = fctx.createRadialGradient(px, py, r * .55, px, py, r); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)'); fctx.fillStyle = g; fctx.fillRect(px - r, py - r, r * 2, r * 2);
  for (const f of G.fx) if (f.type === 'blast') { const [x, y] = toScreen(f.x, f.y), rr = (f.r || 40) * S * 1.6, gg = fctx.createRadialGradient(x, y, 0, x, y, rr); gg.addColorStop(0, 'rgba(0,0,0,.8)'); gg.addColorStop(1, 'rgba(0,0,0,0)'); fctx.fillStyle = gg; fctx.fillRect(x - rr, y - rr, rr * 2, rr * 2); }
  fctx.globalCompositeOperation = 'source-over'; ctx.drawImage(fog, 0, 0);
}
function seen(e) { const P = G.P; return hyp(e.x - P.x, e.y - P.y) < sensorRange(P) + (e.rad || 0); }

/* ---------- HUD ---------- */
function text(s, x, y, size, c, align = 'left', font = 'VT323') { mctx.font = `${size}px ${font === 'VT323' ? 'VT323, monospace' : `"${font}", monospace`}`; mctx.textAlign = align; mctx.fillStyle = 'rgba(0,0,0,.75)'; mctx.fillText(s, x + 1, y + 1); mctx.fillStyle = c; mctx.fillText(s, x, y); }
function bar(x, y, w, f, c, label) { mctx.fillStyle = '#0a1228'; mctx.fillRect(x, y, w, 10); mctx.fillStyle = c; mctx.fillRect(x, y, w * clamp(f, 0, 1), 10); mctx.strokeStyle = '#22345a'; mctx.strokeRect(x - .5, y - .5, w + 1, 11); if (label) text(label, x + w + 8, y + 10, 17, '#9fb4d8'); }
function drawHUD() {
  const P = G.P, pad = 16;
  if (P.dead) { const k = clamp(1 - G.deathT / 2.2, 0, 1), g = mctx.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, Math.max(W, H) * (.6 - .35 * k)); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${.5 + .4 * k})`); mctx.fillStyle = g; mctx.fillRect(0, 0, W, H); return; }
  bar(pad, pad, 190, P.hull / P.maxHull, '#ff4f6b', `Hull ${Math.ceil(P.hull)}`);
  bar(pad, pad + 16, 190, P.shield / SHIP.maxShield(P), '#4dd2ff', `Shields ${Math.ceil(P.shield)}`);
  bar(pad, pad + 32, 190, P.energy / SHIP.maxEnergy, '#ffd36b', 'Energy');
  const sp = hyp(P.vx, P.vy); text(`${Math.round(sp)} m/s`, pad, pad + 66, 20, sp > SHIP.vmax(P) * .75 ? '#ffd36b' : '#9fb4d8');
  text(gunName(P.gun), pad, pad + 88, 22, TIER_C[P.gun.tier]);
  const mines = sim.W.mines.filter(m => m.from === P).length; text(`Mines ${TRAP.max(P) - mines}/${TRAP.max(P)}   [${IN.label('trap', IN.device, true)}]`, pad, pad + 108, 18, '#ffb347');
  let px = pad; for (const k in P.pu) if (P.pu[k] > 0 && POWERUPS[k].t) { const p = POWERUPS[k]; text(`${p.n} ${Math.ceil(P.pu[k])}`, px, pad + 130, 18, p.c); px += mctx.measureText(`${p.n} ${Math.ceil(P.pu[k])}`).width + 16; }
  const z = zoneOf(P); text(`${ZNAME[z]} · ${ZL[z]}`, W / 2, pad + 20, 24, ZCOL[z].glow, 'center', 'Audiowide');
  text(`The rings collapse in ${fmtT(sim.W.wipeAt - sim.W.t)}`, W / 2, pad + 42, 18, '#8895b0', 'center');
  text(`Score ${fmtN(P.score)}`, W - pad, pad + 22, 26, '#ffd36b', 'right'); text(`Kills ${P.kills} · Pilots ${P.pk} · Lost ${P.deaths}`, W - pad, pad + 42, 18, '#9fb4d8', 'right');
  if (prof && !prof.guest) { const lv = levelFor(prof.xp); text(lv >= MAX_LEVEL ? `Level ${lv} · ${fmtN(prof.xp)} XP` : `Level ${lv} · ${fmtN(prof.xp - xpFor(lv))}/${fmtN(xpFor(lv + 1) - xpFor(lv))} XP`, W - pad, pad + 76, 16, '#c9b38a', 'right'); }
  const bw = 150; mctx.fillStyle = '#0a1228'; mctx.fillRect(W - pad - bw, pad + 50, bw, 6); mctx.fillStyle = '#ffb347'; mctx.fillRect(W - pad - bw, pad + 50, bw * P.killProg / P.killsTo, 6); text(`Boon ${P.killProg}/${P.killsTo}`, W - pad - bw - 8, pad + 57, 16, '#c9a070', 'right');
  if (G.banner && G.t - G.banner.t < 5) { mctx.globalAlpha = clamp(5 - (G.t - G.banner.t), 0, 1); text(G.banner.s, W / 2, pad + 76, 22, G.banner.c, 'center'); mctx.globalAlpha = 1; }
  const boss = sim.W.mobs.find(m => m.boss && seen(m)); if (boss) { const w = Math.min(420, W * .5); text(boss.name, W / 2, H - 70, 20, '#ff9a5a', 'center'); mctx.fillStyle = '#200a10'; mctx.fillRect(W / 2 - w / 2, H - 62, w, 8); mctx.fillStyle = '#ff7a2a'; mctx.fillRect(W / 2 - w / 2, H - 62, w * boss.hp / boss.maxHp, 8); }
  const ls = G.logs.filter(l => G.t - l.t < 9); ls.forEach((l, i) => { mctx.globalAlpha = clamp(9 - (G.t - l.t), 0, 1); text(l.s, pad, H - pad - (G.t < 14 ? 26 : 0) - (ls.length - 1 - i) * 20, 19, l.c); }); mctx.globalAlpha = 1;
  const it = sim.nearestItem(P, 'gun'); if (it) { const [sx, sy] = toScreen(it.x, it.y - 16); const ok = P.skills.guns >= TIER_REQ[it.g.tier]; text(`[${IN.label('pickup', IN.device, true)}] Fit ${gunName(it.g)}${ok ? '' : ` (needs ${TIER_REQ[it.g.tier]} Guns)`}`, sx * PIX, sy * PIX, 18, ok ? TIER_C[it.g.tier] : '#e09a9a', 'center'); }
  if (G.reticle != null) { const r = 70, x = W / 2 + (P.x - G.cam.x) * S * PIX + Math.cos(G.reticle) * r, y = H / 2 + (P.y - G.cam.y) * S * PIX + Math.sin(G.reticle) * r; mctx.strokeStyle = 'rgba(219,232,255,.8)'; mctx.lineWidth = 2; mctx.beginPath(); mctx.arc(x, y, 7, 0, TAU); mctx.stroke(); }
  if (G.t < 14) { mctx.globalAlpha = clamp(14 - G.t, 0, 1); text(IN.device === 'pad' ? 'Left stick thrust · right stick aim · RT fire · LT shields · A brake · LB afterburner · X mine' : 'Mouse aims · right-click thrust (or WASD) · click fire · Space brake · Shift afterburner · F shields · E mine', W / 2, H - pad - 6, 19, '#9fb4d8', 'center'); mctx.globalAlpha = 1; }
  radar();
  if (G.showMap) drawMap();
}
function radar() {
  const P = G.P, R = 70, cx = W - 16 - R, cy = H - 16 - R, scale = R / 1400;
  mctx.fillStyle = 'rgba(4,8,20,.75)'; mctx.beginPath(); mctx.arc(cx, cy, R, 0, TAU); mctx.fill(); mctx.strokeStyle = '#22345a'; mctx.stroke();
  mctx.save(); mctx.beginPath(); mctx.arc(cx, cy, R, 0, TAU); mctx.clip();
  for (let i = 1; i <= 5; i++) { mctx.strokeStyle = ZCOL[i].glow + '66'; mctx.lineWidth = 1; mctx.beginPath(); mctx.arc(cx - P.x * scale, cy - P.y * scale, RAD[i] * scale, 0, TAU); mctx.stroke(); }
  for (const g of Object.values(G.memo)) { mctx.fillStyle = ZCOL[g.i].glow; mctx.fillRect(cx + (Math.cos(g.a) * RAD[g.i] - P.x) * scale - 1.5, cy + (Math.sin(g.a) * RAD[g.i] - P.y) * scale - 1.5, 3, 3); }
  const sr = sensorRange(P);
  for (const m of sim.W.mobs) { const d = hyp(m.x - P.x, m.y - P.y); if (d > sr) continue; mctx.fillStyle = m.boss ? '#ff9a3a' : '#ff4f6b'; mctx.fillRect(cx + (m.x - P.x) * scale - 1, cy + (m.y - P.y) * scale - 1, m.boss ? 3 : 2, m.boss ? 3 : 2); }
  for (const h of sim.W.humans) { if (h === P || h.dead || hyp(h.x - P.x, h.y - P.y) > sr) continue; mctx.fillStyle = '#ffe27a'; mctx.fillRect(cx + (h.x - P.x) * scale - 1, cy + (h.y - P.y) * scale - 1, 3, 3); }
  mctx.strokeStyle = 'rgba(77,210,255,.3)'; mctx.beginPath(); mctx.arc(cx, cy, sr * scale, 0, TAU); mctx.stroke();
  mctx.restore(); mctx.fillStyle = '#ffffff'; mctx.fillRect(cx - 1, cy - 1, 3, 3);
}
function drawMap() {
  const P = G.P, R = Math.min(W, H) * .42, cx = W / 2, cy = H / 2, k = R / RAD[6];
  mctx.fillStyle = 'rgba(2,3,8,.88)'; mctx.fillRect(0, 0, W, H);
  for (let i = 1; i <= 5; i++) for (const w of sim.W.geo.walls[i]) { mctx.strokeStyle = { metal: '#59657a', bouncy: '#ff6ad5', shock: '#7ff3ff', slime: '#5adf3a', warp: '#ffe27a' }[w.s]; mctx.lineWidth = 2; mctx.beginPath(); mctx.arc(cx, cy, RAD[i] * k, w.a0, w.a1); mctx.stroke(); }
  mctx.strokeStyle = '#22345a'; mctx.beginPath(); mctx.arc(cx, cy, RAD[6] * k, 0, TAU); mctx.stroke();
  for (const g of Object.values(G.memo)) { mctx.fillStyle = '#ffffff'; mctx.beginPath(); mctx.arc(cx + Math.cos(g.a) * RAD[g.i] * k, cy + Math.sin(g.a) * RAD[g.i] * k, 4, 0, TAU); mctx.fill(); }
  mctx.fillStyle = '#ffb347'; mctx.beginPath(); mctx.arc(cx + P.x * k, cy + P.y * k, 4, 0, TAU); mctx.fill();
  text('Gates you have found are white. Walls show their surface: grey metal, pink bounce, cyan arc, green membrane, gold warp.', cx, cy + R + 30, 18, '#9fb4d8', 'center');
}

/* ---------- the frame ---------- */
let last = performance.now();
function frame(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  try {
    IN.poll(dt); music(dt);
    if (state === 'play' && G) {
      const paused = !$('#menu').hidden || !$('#pick').hidden || !$('#controls').hidden || (!$('#hangar').hidden && !G.P.dead);
      if (!paused) { G.P.input = readInput(); sim.update(dt); G.t += dt; if (G.P) ringCheck(); }
      if (G.deathT > 0) { G.deathT -= dt; if (G.deathT <= 0) openDead(); }
      if (!G.P.guest && G.P.dirty && Math.floor(G.t) % 5 === 0) { saveProf(); G.P.dirty = false; }
      render(dt);
      if (engine) { const tl = G.P.dead || paused ? 0 : Math.min(1, hyp(G.P.thrustV.x, G.P.thrustV.y)); engine.g.gain.setTargetAtTime(tl * (G.P.boosting ? .22 : .1), AC.currentTime, .05); engine.f.frequency.setTargetAtTime(300 + tl * (G.P.boosting ? 900 : 400), AC.currentTime, .1); }
    } else if (state === 'title') renderTitleBg(dt);
  } catch (e) { console.error(e); }
  requestAnimationFrame(frame);
}
function render(dt) {
  const P = G.P;
  // camera leads the ship in the way it's moving
  const lx = clamp(P.vx * .35, -140, 140), ly = clamp(P.vy * .35, -140, 140);
  G.cam.x += (P.x + lx - G.cam.x) * Math.min(1, dt * 4); G.cam.y += (P.y + ly - G.cam.y) * Math.min(1, dt * 4);
  G.shake = Math.max(0, G.shake - dt * 30);
  ctx = lctx; ctx.setTransform(1, 0, 0, 1, settings.shake ? Math.round(rnd(-1, 1) * G.shake * .3) : 0, settings.shake ? Math.round(rnd(-1, 1) * G.shake * .3) : 0);
  drawSpace(); drawWalls(); drawObstacles();
  for (const it of sim.W.items) if (onScreen(it.x, it.y) && seen(it)) drawItem(it);
  for (const m of sim.W.mines) if (onScreen(m.x, m.y) && (m.from === P || seen(m))) drawMine(m);
  for (const m of sim.W.mobs) if (onScreen(m.x, m.y) && seen(m)) drawMob(m);
  for (const h of sim.W.humans) if (!h.dead && onScreen(h.x, h.y) && (h === P || seen(h))) drawShip(h);
  for (const s of sim.W.shots) if (onScreen(s.x, s.y) && seen(s)) drawShot(s);
  G.fx = G.fx.filter(drawFx);
  for (const p of G.parts) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= .98; p.vy *= .98; const [sx, sy] = toScreen(p.x, p.y); ctx.globalAlpha = clamp(p.life / p.max * 1.5, 0, 1); ctx.fillStyle = p.c; ctx.fillRect(Math.round(sx), Math.round(sy), p.s, p.s); }
  ctx.globalAlpha = 1; G.parts = G.parts.filter(p => p.life > 0);
  // engine smoke trail
  if (!P.dead && hyp(P.thrustV.x, P.thrustV.y) > .2 && Math.random() < .5) G.parts.push({ x: P.x - Math.cos(P.a) * 10, y: P.y - Math.sin(P.a) * 10, vx: -P.thrustV.x * 60 + rnd(-10, 10), vy: -P.thrustV.y * 60 + rnd(-10, 10), life: .5, max: .5, c: P.look.glow, s: 1 });
  drawFog();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  mctx.setTransform(DPR, 0, 0, DPR, 0, 0); mctx.imageSmoothingEnabled = false; mctx.drawImage(low, 0, 0, LW * PIX, LH * PIX);
  const vg = mctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .35, W / 2, H / 2, Math.max(W, H) * .75); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.55)'); mctx.fillStyle = vg; mctx.fillRect(0, 0, W, H);
  for (const t of G.texts) { const age = G.t - t.t; if (age > 1) continue; const [sx, sy] = toScreen(t.x, t.y - age * 30); mctx.globalAlpha = clamp(1 - age, 0, 1); text(t.s, sx * PIX, sy * PIX, t.size + 4, t.c, 'center'); }
  mctx.globalAlpha = 1; G.texts = G.texts.filter(t => G.t - t.t < 1);
  drawHUD();
}
// The title screen's backdrop: the six rings glowing in the dark, slowly turning.
let titleT = 0;
function renderTitleBg(dt) {
  titleT += dt; mctx.setTransform(DPR, 0, 0, DPR, 0, 0); mctx.fillStyle = '#03040a'; mctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 160; i++) { const x = hash(i, 1) * W, y = hash(1, i) * H; mctx.globalAlpha = .3 + .5 * Math.abs(Math.sin(titleT * (.5 + hash(i, 3)) + i)); mctx.fillStyle = '#cfe0ff'; mctx.fillRect(x, y, 1.5, 1.5); }
  mctx.globalAlpha = 1; const cx = W / 2, cy = H * .55, k = Math.min(W, H) * .52 / RAD[6];
  for (let i = 1; i <= 6; i++) { mctx.strokeStyle = ZCOL[Math.min(5, i - 1)].glow; mctx.globalAlpha = .18 + .1 * Math.sin(titleT + i); mctx.lineWidth = 2; mctx.beginPath(); mctx.ellipse(cx, cy, RAD[i] * k, RAD[i] * k * .42, 0, 0, TAU); mctx.stroke(); }
  mctx.globalAlpha = 1;
  for (let i = 0; i < 5; i++) { const a = titleT * (.2 + i * .07) + i * 1.3, r = RAD[i + 1] * k * .95; mctx.fillStyle = ZCOL[i + 1].glow; mctx.fillRect(cx + Math.cos(a) * r - 1.5, cy + Math.sin(a) * r * .42 - 1.5, 3, 3); }
}
requestAnimationFrame(frame);

/* ---------- profiles and the title screen ---------- */
const HOF = hofClean(store.get('sb.hof', []));
const profiles = () => store.get('sb.profiles', {});
function saveProf() { if (!prof || prof.guest) return; const all = profiles(); all[prof.name] = { name: prof.name, skills: prof.skills, look: prof.look, xp: prof.xp, stats: prof.stats, granted: prof.granted, seen: prof.seen }; store.set('sb.profiles', all); }
// Pilots made before unlocks existed keep whatever their ship already wore.
function migrate(p) {
  p = { ...p }; p.look = cleanLook(p.look);
  if (typeof p.xp !== 'number') { p.xp = 0; const st = new Set(STARTER); p.granted = [`hull:${p.look.hull}`, `color:${p.look.color}`, `trim:${p.look.trim}`, `glow:${p.look.glow}`].filter(k => !st.has(k)); }
  p.stats = { ...freshStats(), ...(p.stats || {}) }; p.granted = p.granted || [];
  if (!Array.isArray(p.seen)) p.seen = [...unlockedSet(p)];
  p.look = fitLook(p.look, p); return p;
}
const newUnlocks = p => { const seen = new Set(p.seen || []); return [...unlockedSet(p)].filter(k => !seen.has(k)); };
let delArmed = null;
function renderTitle() {
  const all = Object.values(profiles());
  $('#profiles').innerHTML = all.length ? all.map(migrate).map(p => { const nu = newUnlocks(p).length; return `<div class="prof"><button class="pl" data-p="${esc(p.name)}"><span>${esc(p.name)} <small>Lv ${levelFor(p.xp)}${nu ? ` · <em class="newtag">${nu} new</em>` : ''}</small></span><small>${esc(topSkills({ skills: p.skills }))}</small></button><button data-del="${esc(p.name)}" aria-label="Delete ${esc(p.name)}">${delArmed === p.name ? 'Sure?' : '×'}</button></div>`; }).join('') : '<p class="dim small">No pilots yet. Name one to start.</p>';
  renderHof(); syncPrompts();
}
$('#profiles').addEventListener('click', e => {
  const d = e.target.closest('[data-del]'); if (d) { if (delArmed === d.dataset.del) { const all = profiles(); delete all[d.dataset.del]; store.set('sb.profiles', all); delArmed = null; } else delArmed = d.dataset.del; renderTitle(); return; }
  const b = e.target.closest('[data-p]'); if (!b) return; const p = profiles()[b.dataset.p]; if (p) openHangar(migrate(p), 'pilot');
});
$('#newProf').addEventListener('submit', e => { e.preventDefault(); const name = $('#pname').value.trim().slice(0, 16); if (!name) return; if (profiles()[name]) { $('#pname').value = ''; $('#pname').placeholder = 'That name is taken'; return; } openHangar({ name, skills: Object.fromEntries(SKILLS.map(s => [s, 20])), look: { ...DEFAULT_LOOK }, xp: 0, stats: freshStats(), granted: [], seen: [...STARTER] }, 'new'); });
$('#guestBtn').onclick = () => openHangar({ name: 'Guest' + Math.floor(100 + Math.random() * 900), guest: true, skills: Object.fromEntries(SKILLS.map(s => [s, 20])), look: { ...DEFAULT_LOOK, color: STARTER.filter(k => k.startsWith('color:')).map(k => k.slice(6))[Math.floor(Math.random() * 3)] } }, 'guest');
for (const el of document.querySelectorAll('.ver')) el.textContent = typeof __VERSION__ === 'string' ? __VERSION__ : 'dev';
function showTitle() { state = 'title'; sim = null; G = null; hideAll(); $('#title').hidden = false; renderTitle(); }

/* ---------- the hangar: your ship's look, and a new pilot's skills ---------- */
let hang = null, hangMode = 'new';
function openHangar(p, mode) {
  hang = JSON.parse(JSON.stringify(p)); hangMode = mode; hideAll(); $('#hangar').hidden = false;
  $('#hangarTitle').textContent = mode === 'new' ? `New pilot: ${hang.name}` : mode === 'guest' ? `${hang.name} (guest)` : mode === 'refit' ? 'Hangar' : hang.name;
  $('#launchBtn').textContent = mode === 'refit' ? 'Relaunch' : 'Launch';
  renderLooks(); renderSkills(); previewT = 0;
  // everything on show is now seen: the 'new' dots clear next time
  if (!hang.guest && hangMode !== 'new') { const p = hangMode === 'refit' ? prof : hang; p.seen = [...unlockedSet(p)]; if (hangMode === 'refit') saveProf(); else { const all = profiles(); if (all[p.name]) { all[p.name].seen = p.seen; store.set('sb.profiles', all); } } }
}
// Hulls and colours: unlocked ones to pick, locked ones dimmed with how to earn them.
function renderLooks() {
  const p = hang.guest ? null : hang, u = unlockedSet(p), seen = new Set(hang.seen || []);
  const cls = k => (u.has(k) ? '' : ' locked') + (u.has(k) && hang.seen && !seen.has(k) ? ' fresh' : '');
  const tip = (k, name) => u.has(k) ? name : `${name}: locked. ${HOW[k]?.text || ''}`;
  $('#hulls').innerHTML = Object.entries(HULLS).map(([k, h]) => `<button class="${cls('hull:' + k)}" data-h="${k}" aria-pressed="${hang.look.hull === k}" aria-label="${esc(tip('hull:' + k, h.n))}"><canvas width="32" height="32"></canvas></button>`).join('');
  hullIcons();
  const sw = (id, list, key) => { $(id).innerHTML = list.map(c => { const k = `${key}:${c}`; return `<button class="sw${cls(k)}" data-k="${key}" data-c="${c}" style="background:${c}" title="${esc(tip(k, COLOR_NAMES[c] || c))}" aria-label="${esc(tip(k, COLOR_NAMES[c] || c))}" aria-pressed="${hang.look[key] === c}"></button>`; }).join(''); };
  sw('#swColor', HULL_COLORS, 'color'); sw('#swTrim', TRIM_COLORS, 'trim'); sw('#swGlow', GLOW_COLORS, 'glow');
  const lv = levelFor(hang.xp || 0), next = Object.keys(HOW).filter(k => HOW[k].level === lv + 1).map(itemName);
  $('#xpRow').innerHTML = hang.guest ? 'Guests can only fly the starter ships. Make a pilot to earn more hulls and colours.'
    : `<b>Level ${lv}</b> · ${fmtN(hang.xp)} XP${lv < MAX_LEVEL ? ` · ${fmtN(xpFor(lv + 1) - hang.xp)} to level ${lv + 1}${next.length ? ` (${esc(next.join(', '))})` : ''}` : ''}<div class="bar"><i style="width:${lv >= MAX_LEVEL ? 100 : clamp((hang.xp - xpFor(lv)) / (xpFor(lv + 1) - xpFor(lv)) * 100, 0, 100)}%"></i></div>`;
  pickNames(); unlockHint();
}
// Each hull button shows that hull in the pilot's current colours.
function hullIcons() {
  for (const b of document.querySelectorAll('#hulls [data-h]')) {
    const c = b.querySelector('canvas'), g = c.getContext('2d'), spr = shipSprite({ ...hang.look, hull: b.dataset.h }, -Math.PI / 2, 1);
    g.clearRect(0, 0, 32, 32); g.imageSmoothingEnabled = false; g.drawImage(spr, Math.round(16 - spr.width / 2), Math.round(16 - spr.height / 2));
  }
}
function pickNames() {
  $('#nmHull').textContent = HULLS[hang.look.hull]?.n || ''; $('#nmColor').textContent = COLOR_NAMES[hang.look.color] || '';
  $('#nmTrim').textContent = COLOR_NAMES[hang.look.trim] || ''; $('#nmGlow').textContent = COLOR_NAMES[hang.look.glow] || '';
}
function unlockHint() { const u = unlockedSet(hang.guest ? null : hang); $('#unlockNote').textContent = `${u.size} of ${Object.keys(HOW).length} unlocked · dim ones are locked: point at one to see how to earn it.`; }
// One line about whichever hull, colour or skill you point at.
function itemInfo(b) {
  const k = b.dataset.h ? 'hull:' + b.dataset.h : `${b.dataset.k}:${b.dataset.c}`, name = b.dataset.h ? `${HULLS[b.dataset.h].n}: ${HULLS[b.dataset.h].d.replace(/\.$/, '')}` : COLOR_NAMES[b.dataset.c] || b.dataset.c;
  return b.classList.contains('locked') ? `${name} · locked. ${HOW[k]?.text || ''}${hang.guest ? ' (named pilots only)' : ''}` : name;
}
const skillHelpText = s => `<b>${esc(SKN[s])}.</b> ${esc(SKD[s])}`;
function renderSkills() {
  const edit = hangMode === 'new', used = SKILLS.reduce((a, s) => a + hang.skills[s], 0);
  $('#ptsLeft').textContent = edit ? `${NEW_POINTS - used} left` : '';
  $('#skillNote').textContent = edit ? `Spend ${NEW_POINTS} points, at most ${NEW_MAX} in any one skill. Skills rise as you use them.` : hangMode === 'guest' ? 'Guests fly with 20 in every skill and keep nothing when they leave.' : 'Your skills, earned in flight.';
  $('#skillSliders').innerHTML = SKILLS.map(s => `<div class="sk" data-sk="${s}"><span>${esc(SKN[s].replace('Firepower: ', 'Fire: '))}</span>${edit ? `<input type="range" min="0" max="${NEW_MAX}" step="1" value="${hang.skills[s]}" data-s="${s}" aria-label="${esc(SKN[s])}">` : `<div class="bar"><i style="width:${hang.skills[s]}%"></i></div>`}<b>${Math.floor(hang.skills[s] * 10) / 10}</b></div>`).join('');
  $('#skillHelp').textContent = 'Point at a skill to see what it does.';
  $('#launchBtn').disabled = edit && used !== NEW_POINTS;
}
$('#skillSliders').addEventListener('input', e => {
  const s = e.target.dataset.s; if (!s) return; const others = SKILLS.reduce((a, k) => a + (k === s ? 0 : hang.skills[k]), 0);
  hang.skills[s] = Math.min(+e.target.value, NEW_POINTS - others); e.target.value = hang.skills[s];
  e.target.parentElement.querySelector('b').textContent = hang.skills[s]; const used = SKILLS.reduce((a, k) => a + hang.skills[k], 0); $('#ptsLeft').textContent = `${NEW_POINTS - used} left`; $('#launchBtn').disabled = used !== NEW_POINTS;
});
$('#hangar').addEventListener('click', e => {
  const b = e.target.closest('[data-h],[data-c]'); if (!b) return;
  $('#unlockNote').textContent = itemInfo(b); if (b.classList.contains('locked')) return;
  if (b.dataset.h) hang.look.hull = b.dataset.h; else hang.look[b.dataset.k] = b.dataset.c;
  b.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); b.classList.remove('fresh');
  pickNames(); if (!b.dataset.h) hullIcons();
});
for (const ev of ['pointerover', 'focusin']) $('#hangar').addEventListener(ev, e => {
  const b = e.target.closest?.('[data-h],[data-c]'); if (b) { $('#unlockNote').textContent = itemInfo(b); return; }
  const sk = e.target.closest?.('[data-sk]'); if (sk) $('#skillHelp').innerHTML = skillHelpText(sk.dataset.sk);
});
$('#hangar').addEventListener('pointerout', e => { const b = e.target.closest?.('[data-h],[data-c]'); if (b && !b.contains(e.relatedTarget)) unlockHint(); });
$('#hangarBack').onclick = () => { if (hangMode === 'refit') { $('#hangar').hidden = true; openDead(); } else showTitle(); };
$('#launchBtn').onclick = () => {
  if (hangMode === 'refit') { hang.look = fitLook(hang.look, prof); prof.look = hang.look; G.P.look = hang.look; saveProf(); $('#hangar').hidden = true; sim.act(G.P, 'respawn'); return; }
  if (hangMode === 'new') hang.skills = validateLaunch(hang.skills);
  hang.look = fitLook(cleanLook(hang.look), hang.guest ? null : hang);
  if (!hang.guest) { prof = hang; saveProf(); }
  start(hang);
};
let previewT = 0;
(function preview() {
  if (!$('#hangar').hidden && hang) {
    previewT += 1 / 60; const pc = $('#preview'), g = pc.getContext('2d'); g.imageSmoothingEnabled = false; g.fillStyle = '#02030a'; g.fillRect(0, 0, 96, 96);
    for (let i = 0; i < 30; i++) { g.fillStyle = `rgba(207,224,255,${.3 + .4 * hash(i, 2)})`; g.fillRect(hash(i, 5) * 96, (hash(5, i) * 96 + previewT * 8 * (1 + hash(i, 9))) % 96, 1, 1); }
    const a = -Math.PI / 2 + Math.sin(previewT * .8) * .5, spr = shipSprite(hang.look, a, 2);
    for (const [jx, jy] of jetPoints(hang.look, a, 2)) { const len = 8 + Math.random() * 4; const gr = g.createLinearGradient(48 + jx, 52 + jy, 48 + jx - Math.cos(a) * len, 52 + jy - Math.sin(a) * len); gr.addColorStop(0, '#fff'); gr.addColorStop(.3, hang.look.glow); gr.addColorStop(1, hang.look.glow + '00'); g.strokeStyle = gr; g.lineWidth = 3; g.beginPath(); g.moveTo(48 + jx, 52 + jy); g.lineTo(48 + jx - Math.cos(a) * len, 52 + jy - Math.sin(a) * len); g.stroke(); }
    g.drawImage(spr, Math.round(48 - spr.width / 2), Math.round(52 - spr.height / 2));
  }
  requestAnimationFrame(preview);
})();

/* ---------- boons, death, menu ---------- */
function openPick(ids) {
  if (!ids) return; $('#cards').innerHTML = ids.map((id, i) => { const b = BOON_BY_ID[id]; return `<button class="card" data-i="${i}"><b>${esc(b.n)}</b><span>${esc(b.d)}</span><kbd>${i + 1}</kbd></button>`; }).join('');
  $('#pick').hidden = false; IN.release(); $('#cards button').focus();
}
function choose(i) { sim.act(G.P, 'boon', i); $('#pick').hidden = true; }
$('#cards').addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) choose(+b.dataset.i); });
const GIVE_UP = ["That's enough space for me", 'Ground me, please', 'I miss gravity', 'Return to base!', 'My ship is a smear', 'Eject. Eject. EJECT.', 'I would like to go home now', 'Space was a mistake'];
function openDead() {
  const P = G.P; if (!P.dead) return; $('#deadBy').textContent = `Lost to ${G.killer || 'the void'}.`;
  const i = HOF.findIndex(e => e.n === P.name && e.s === P.score); $('#deadScore').textContent = `Score this wipe: ${fmtN(P.score)}${P.score && i >= 0 ? ` · #${i + 1} on the leaderboard` : ''}. Losing a ship doesn't cost points.`;
  $('#giveUpBtn').textContent = GIVE_UP[Math.floor(Math.random() * GIVE_UP.length)];
  $('#dead').hidden = false; $('#relaunchBtn').focus();
}
$('#relaunchBtn').onclick = () => { sim.act(G.P, 'respawn'); $('#dead').hidden = true; };
$('#redressBtn').onclick = () => { $('#dead').hidden = true; openHangar({ ...prof, look: G.P.look, skills: G.P.skills }, 'refit'); };
$('#giveUpBtn').onclick = () => { saveProf(); showTitle(); };
function openMenu() {
  $('#menu').hidden = false; IN.release(); $('#sheet').hidden = $('#board').hidden = true;
  $('#diffSeg').innerHTML = DIFF.map((d, i) => `<button data-d="${i}" aria-pressed="${settings.diff === i}">${d.n}</button>`).join('');
  $('#optMusic').checked = settings.music; $('#optSfx').checked = settings.sfx; $('#optShake').checked = settings.shake; $('#optFast').checked = settings.fast; $('#optZoom').value = settings.zoom ?? 1;
  $('#wipeNote').textContent = `The rings collapse in ${fmtT(sim.W.wipeAt - sim.W.t)}. Skills stay; ship, gear, boons and score reset.`;
  syncPrompts(); $('#resumeBtn').focus();
}
function closeMenu() { $('#menu').hidden = true; }
$('#resumeBtn').onclick = closeMenu;
$('#quitBtn').onclick = () => { saveProf(); showTitle(); };
$('#wipeBtn').onclick = () => { sim.wipe(); closeMenu(); };
$('#diffSeg').addEventListener('click', e => { const b = e.target.closest('[data-d]'); if (!b) return; settings.diff = +b.dataset.d; saveSettings(); document.querySelectorAll('#diffSeg button').forEach(x => x.setAttribute('aria-pressed', x === b)); });
$('#optZoom').addEventListener('input', e => setZoom(+e.target.value));
for (const [id, k] of [['#optMusic', 'music'], ['#optSfx', 'sfx'], ['#optShake', 'shake'], ['#optFast', 'fast']]) $(id).addEventListener('change', e => { settings[k] = e.target.checked; saveSettings(); if (AC) { sfxG.gain.value = settings.sfx ? .45 : 0; musG.gain.value = settings.music ? .07 : 0; } });
function helpText(dev) {
  const L = a => IN.label(a, dev);
  if (dev === 'pad') return `Left stick thrust · right stick aim · ${L('fire')} fire · ${L('shield')} brace shields (tap just before a hit to deflect) · ${L('brake')} brake · ${L('boost')} afterburner · ${L('trap')} lay a mine · ${L('pickup')} fit a gun · ${L('sheet')} pilot · ${L('board')} leaderboard · ${L('map')} map · ${IN.padButtonName(9)} menu`;
  return `Mouse aims · hold ${L('thrust').toLowerCase()} to burn toward the pointer, or ${['up', 'left', 'down', 'right'].map(L).join('')} to steer · ${L('fire')} fire · ${L('shield')} brace shields (tap just before a hit to deflect) · ${L('brake')} brake · ${L('boost')} afterburner · ${L('trap')} lay a mine · ${L('pickup')} fit a gun · ${L('sheet')} pilot · ${L('board')} leaderboard · ${L('map')} map · mouse wheel or - and = zoom · Esc menu`;
}
function syncPrompts() { $('#helpText').textContent = helpText(IN.device); $('#inputNote').textContent = IN.device === 'pad' ? `Controller: ${IN.padName || 'connected'}.` : 'Keyboard and mouse, or a controller (press any button on it).'; }

/* ---------- pilot sheet and leaderboard ---------- */
function renderSheet() {
  const P = G.P, z = zoneOf(P), cap = ZL[z];
  const sk = SKILLS.map(s => `<div class="skrow"><span>${esc(SKN[s])}</span><b>${P.skills[s].toFixed(1)}</b></div><div class="bar"><i style="width:${P.skills[s]}%"></i><u style="left:${cap}%"></u></div>`).join('');
  const boons = Object.entries(P.bn).filter(([, v]) => v).map(([k, v]) => `${k} ${v}`).join(', ') || 'none yet';
  const lv = prof && !prof.guest ? levelFor(prof.xp) : 0;
  $('#sheet').innerHTML = `<h2>${esc(P.name)}</h2>${lv ? `<p class="small" style="color:#c9b38a">Pilot level ${lv} · ${fmtN(prof.xp)} XP${lv < MAX_LEVEL ? `, ${fmtN(xpFor(lv + 1) - prof.xp)} to the next level` : ''}</p>` : ''}<p class="dim small">Skills can rise to ${cap} in this ring (the orange mark).</p>${sk}
  <h3>Ship</h3><div class="skrow"><span>Thrust</span><b>${Math.round(SHIP.thrust(P))}</b></div><div class="skrow"><span>Top speed</span><b>${Math.round(SHIP.vmax(P))}</b></div><div class="skrow"><span>Brakes</span><b>${Math.round(SHIP.brake(P))}</b></div>
  <div class="skrow"><span>Shields</span><b>${Math.round(SHIP.maxShield(P))}</b></div><div class="skrow"><span>Deflect window</span><b>${(SHIP.deflectWindow(P) * 1000).toFixed(0)} ms</b></div><div class="skrow"><span>Sensor range</span><b>${Math.round(sensorRange(P))}</b></div>
  <h3>Weapons</h3><div class="skrow"><span>${esc(gunName(P.gun))}</span><b>${gunDamage(P, P.gun).toFixed(1)} dmg · ${(1 / gunCooldown(P, P.gun)).toFixed(1)}/s</b></div><div class="skrow"><span>Mines</span><b>${TRAP.max(P)} × ${Math.round(TRAP.dmg(P))} dmg</b></div>
  <h3>Boons</h3><p class="small">${esc(boons)}</p>
  ${prof && !prof.guest ? `<h3>Feats</h3>${FEATS.map(f => { const done = featsDone(prof).includes(f.id); return `<p class="small feat${done ? ' done' : ''}">${done ? '★' : '☆'} ${esc(f.n)}<br><span class="dim">${esc(f.d)}</span></p>`; }).join('')}` : ''}<p class="dim small">${esc(IN.label('sheet'))} to close</p>`;
}
let boardTab = 'wipe';
function renderBoard() {
  const P = G.P; let body;
  if (boardTab === 'wipe') { const rows = sim.W.humans.slice().sort((a, b) => b.score - a.score).map(h => `<tr class="${h === P ? 'me' : ''}"><td>${esc(h.name)}</td><td>${esc(topSkills(h))}</td><td class="n">${fmtN(h.score)}</td><td class="n">${h.kills}</td><td class="n">${h.pk}</td></tr>`); body = `<table><thead><tr><th>Pilot</th><th>Top skills</th><th class="n">Score</th><th class="n">Kills</th><th class="n">Pilots</th></tr></thead><tbody>${rows.join('')}</tbody></table>`; }
  else { const rows = HOF.map((e, i) => `<tr class="${e.n === P.name ? 'me' : ''}"><td class="n">#${i + 1}</td><td>${esc(e.n)}</td><td>${esc(e.k.map(([k, v]) => `${SKN[k].replace('Firepower: ', '')} ${v}`).join(', '))}</td><td class="n">${fmtN(e.s)}</td></tr>`); body = `<table><thead><tr><th class="n">#</th><th>Pilot</th><th>Top skills</th><th class="n">Score</th></tr></thead><tbody>${rows.join('') || '<tr><td colspan="4" class="dim">No scores yet</td></tr>'}</tbody></table>`; }
  $('#board').innerHTML = `<h2>Leaderboard</h2><div class="tabs"><button data-t="wipe" aria-pressed="${boardTab === 'wipe'}">This wipe</button><button data-t="all" aria-pressed="${boardTab === 'all'}">Top 10</button></div>${body}<p class="dim small" style="margin-top:8px">${boardTab === 'wipe' ? 'Rival pilots are AI. Scores reset when the rings collapse.' : 'The best score anyone has reached in one wipe, on this device.'} ${esc(IN.label('board'))} to close.</p>`;
}
$('#board').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (b) { boardTab = b.dataset.t; renderBoard(); } });
setInterval(() => { if (G && !$('#sheet').hidden) renderSheet(); if (G && !$('#board').hidden) renderBoard(); }, 1000);

/* ---------- arcade high scores ---------- */
const SKA = { guns: 'GUN', traps: 'TRP', speed: 'SPD', braking: 'BRK', shields: 'SHD' };
function hofRows(list, n, head) {
  const me = prof?.name; let h = head ? '<li class="hd" aria-hidden="true"><span>RANK</span><span>PILOT</span><span class="sks">SKILLS</span><span class="sc">SCORE</span></li>' : '';
  for (let i = 0; i < n; i++) { const e = list[i], cls = `r${Math.min(i + 1, 4)}${e && e.n === me ? ' me' : ''}${e ? '' : ' empty'}`, sc = String(e ? e.s : 0).padStart(7, '0'), lead = e && e.s ? sc.match(/^0*/)[0] : sc;
    h += `<li class="${cls}"><span class="rk">#${i + 1}</span><span class="nm">${e ? esc(e.n.toUpperCase()) : '---'}</span><span class="sks">${e ? e.k.map(([k, v]) => `${SKA[k]} ${v}`).join(' ') : ''}</span><span class="sc"><i>${lead}</i>${sc.slice(lead.length)}</span></li>`; }
  return h;
}
function renderHof() { $('#hofMini').innerHTML = hofRows(HOF, 3); if (!$('#hofScr').hidden) $('#hofList').innerHTML = hofRows(HOF, 10, true); }
function closeHof() { $('#hofScr').hidden = true; $('#title').hidden = false; $('#hofBtn').focus(); }
$('#hofBtn').onclick = () => { $('#title').hidden = true; $('#hofScr').hidden = false; renderHof(); $('#hofBack').focus(); };
$('#hofBack').onclick = closeHof;

/* ---------- controls ---------- */
let ctlDev = 'kb', ctlFrom = null, ctlWait = null;
function openControls() { ctlFrom = !$('#menu').hidden ? 'menu' : 'title'; $(ctlFrom === 'menu' ? '#menu' : '#title').hidden = true; ctlDev = IN.device; $('#ctlMsg').textContent = ''; $('#controls').hidden = false; renderControls(); }
function closeControls() { IN.cancelRebind(); ctlWait = null; $('#controls').hidden = true; if (ctlFrom === 'menu' && state === 'play') { $('#menu').hidden = false; syncPrompts(); } else { $('#title').hidden = false; syncPrompts(); } }
function renderControls() {
  const pad = ctlDev === 'pad';
  document.querySelectorAll('#ctlTabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.dev === ctlDev));
  $('#ctlNote').textContent = pad ? (IN.padName ? `${IN.padName}. Left stick thrusts and right stick aims. ${IN.padButtonName(9)} pauses.` : 'No controller found. Connect one and press any button on it.') : 'The mouse aims. Esc opens the menu. 1, 2 and 3 pick a boon.';
  $('#ctlList').innerHTML = IN.ACTIONS.filter(a => !(pad && a.kbOnly)).map(a => `<div class="bind"><span>${esc(a.name)}</span><button data-bind="${a.id}"${ctlWait === a.id ? ' class="wait"' : ''}>${ctlWait === a.id ? 'Press…' : esc(IN.labels(a.id, ctlDev).join(' or ') || '—')}</button></div>`).join('');
  $('#padOpts').hidden = !pad; $('#optAssist').checked = settings.aimAssist; $('#optRumble').checked = settings.rumble;
}
$('#ctlTabs').addEventListener('click', e => { const b = e.target.closest('[data-dev]'); if (!b) return; IN.cancelRebind(); ctlWait = null; ctlDev = b.dataset.dev; renderControls(); });
$('#ctlList').addEventListener('click', e => {
  const b = e.target.closest('[data-bind]'); if (!b || ctlWait) return; const id = b.dataset.bind, name = n => IN.ACTIONS.find(a => a.id === n).name; ctlWait = id; renderControls();
  $('#ctlMsg').textContent = ctlDev === 'pad' ? `Press the button for ${name(id)}. ${IN.padButtonName(9)} cancels.` : `Press the key or mouse button for ${name(id)}. Esc cancels.`;
  IN.rebind(ctlDev, id, sw => { ctlWait = null; $('#ctlMsg').textContent = sw ? `${name(id)} swapped with ${name(sw)}.` : ''; renderControls(); syncPrompts(); });
});
$('#ctlReset').onclick = () => { IN.cancelRebind(); ctlWait = null; IN.reset(ctlDev); renderControls(); syncPrompts(); };
$('#ctlDone').onclick = closeControls;
$('#optAssist').addEventListener('change', e => { settings.aimAssist = e.target.checked; saveSettings(); });
$('#optRumble').addEventListener('change', e => { settings.rumble = e.target.checked; saveSettings(); });
$('#ctlBtn').onclick = openControls; $('#ctlTitleBtn').onclick = openControls;

/* ---------- on-screen keyboard (names with a controller) ---------- */
let oskField = null;
function openOsk(el) { oskField = el; $('#oskOut').textContent = el.value || ''; $('#osk').hidden = false; $('#oskKeys button').focus(); }
function closeOsk() { $('#osk').hidden = true; if (oskField) oskField.focus(); oskField = null; }
$('#oskKeys').innerHTML = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'].map(c => `<button data-k="${c}">${c}</button>`).join('') + '<button data-k=" " class="wide2">Space</button><button data-k="del" class="wide2">Delete</button><button data-k="done" class="primary wide2">Done</button>';
$('#oskKeys').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (!b || !oskField) return; const k = b.dataset.k, out = $('#oskOut'); let v = out.textContent; if (k === 'done') { oskField.value = v.trim(); closeOsk(); return; } if (k === 'del') v = v.slice(0, -1); else if (v.length < 16) v += v.length && v.slice(-1) !== ' ' ? k.toLowerCase() : k; out.textContent = v; });

addEventListener('pagehide', saveProf);
showTitle();
if (new URLSearchParams(location.search).has('debug')) window.__sb = { get sim() { return sim; }, get G() { return G; }, start };
