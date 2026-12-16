// Starburn's game rules: one world of six rings, pilots (players and AI rivals), aliens, shots, mines,
// power-ups and loot. Runs on the game server, or in the browser for Solo. No browser code in here.
// `env` hooks let each side turn events into sound, effects and messages.
import {
  TAU, rnd, ri, pick, clamp, hyp, angDiff, ZL, RAD, ZNAME, SURF, SKILLS, SKN, HULL, BOTNAMES, HULLS, HULL_COLORS, TRIM_COLORS, GLOW_COLORS,
  GUNS, GUN_TYPES, TIER_REQ, gunName, POWERUPS, POWERUP_IDS, MT, ZMOBS, ZCOUNT, BOSSPRE, BOONS, freshBoons, zoneOf, zoneIdx, sensorRange,
} from './constants.js';
import { buildGeo, collide, wellPull, openSpot, lineBlocked, queryObs } from './geo.js';
import { mobPoints, pkPoints } from './scores.js';

const noop = () => {};
export const WIPE_SECONDS = 2 * 60 * 60;

// Ship handling, from skills (0–100). Tuned so 20 in everything is flyable and 100 feels like a race ship.
export const SHIP = {
  thrust: h => (230 + h.skills.speed * 2.2) * (1 + h.bn.thrust),
  vmax: h => (250 + h.skills.speed * 2.6) * (1 + h.bn.thrust),
  boost: 1.55, boostAcc: 1.7, boostCost: 28,
  brake: h => 200 + h.skills.braking * 5,
  brakeCost: h => 8 - h.skills.braking * .045,
  turn: h => 6 + h.skills.braking * .06,
  drag: .12,
  maxShield: h => (30 + h.skills.shields * 1.1 + h.bn.shield) * (h.pu.overcharge > 0 ? 1.6 : 1),
  shieldDelay: h => 2.5 - h.skills.shields * .012,
  shieldRate: h => 5 + h.skills.shields * .15,
  energyRate: h => (16 + h.skills.braking * .08) * (1 + h.bn.energy),
  maxEnergy: 100,
  deflectWindow: h => .2 + h.skills.shields * .0012,
  holdReduce: .75, holdCost: 10, tapCost: 6, arc: 1.3,
};
export const TRAP = {
  dmg: h => 34 * (.5 + h.skills.traps / 100) * (1 + h.bn.mineDmg),
  radius: h => 60 + h.skills.traps * .5,
  max: h => 2 + Math.floor(h.skills.traps / 34) + h.bn.mines,
  arm: h => .9 - h.skills.traps * .006,
  cd: .8, cost: 12, life: 45, trigger: 34,
};
export const gunDamage = (h, g) => GUNS[g.type].dmg[g.tier] * (.5 + h.skills.guns / 100) * (1 + g.lvl * .15) * (1 + h.bn.dmg);
export const gunCooldown = (h, g) => GUNS[g.type].cd / (1 + h.bn.rof) / (h.pu.overdrive > 0 ? 1.6 : 1) * (1 - h.skills.guns * .002);
export const gunSpread = (h, g) => GUNS[g.type].spread + .06 * (1 - h.skills.guns / 100);

export function validateLaunch(skills) {
  const out = {}; let left = 100;
  for (const s of SKILLS) { const v = clamp(Math.round(+skills?.[s] || 0), 0, 50); out[s] = Math.min(v, left); left -= out[s]; }
  return out;
}
export const cleanLook = l => ({ hull: HULLS[l?.hull] ? l.hull : 'arrow', color: HULL_COLORS.includes(l?.color) ? l.color : HULL_COLORS[0], trim: TRIM_COLORS.includes(l?.trim) ? l.trim : TRIM_COLORS[0], glow: GLOW_COLORS.includes(l?.glow) ? l.glow : GLOW_COLORS[0] });

export function createSim(env = {}, opts = {}) {
  env = { log: noop, ann: noop, fx: noop, sfx: noop, float: noop, death: noop, died: noop, wiped: noop, hit: noop, score: noop, stat: noop, fast: () => false, ...env };
  const W = { t: 0, seed: 0, geo: null, wipeAt: opts.wipeSeconds || WIPE_SECONDS, wipeId: '', humans: [], mobs: [], shots: [], mines: [], items: [], warned: {} };
  let nextId = 1;
  const diff = () => opts.diff ? opts.diff() : 1;
  const players = () => W.humans.filter(h => h.isPlayer);
  const log = (h, s, c) => { if (h.isPlayer) env.log(h, s, c); };
  const pvpOK = (a, b) => a !== b && zoneOf(a) > 0 && zoneOf(b) > 0;

  function newWorld() { W.seed = (Math.random() * 2 ** 31) | 0; W.geo = buildGeo(W.seed); W.wipeId = Date.now().toString(36) + '-' + W.seed.toString(36); }

  /* ---------- pilots ---------- */
  function launch(h) {
    const p = openSpot(W.geo, 0); p.x *= .3; p.y *= .3;
    Object.assign(h, {
      x: p.x, y: p.y, vx: 0, vy: 0, a: rnd(TAU), aim: 0, rad: 12, dead: false, deadT: 0,
      gun: { type: h.prefGun || 'blaster', tier: 0, lvl: 0 }, maxHull: HULL, hull: HULL, energy: SHIP.maxEnergy, shieldT: 9, deflectT: 9, shielding: false,
      cd: 0, mineCd: 0, pu: Object.fromEntries(POWERUP_IDS.map(k => [k, 0])), bn: freshBoons(), killProg: 0, killsTo: 8, pendingBoon: null,
      stuckT: 0, stunT: 0, surfCd: 0, flash: 0, thrustV: { x: 0, y: 0 }, braking: false, boosting: false, speedAcc: 0, brakeAcc: 0, mines: 0,
    });
    h.shield = SHIP.maxShield(h);
  }
  function addPlayer(p) {
    const h = { id: nextId++, kind: 'h', isPlayer: true, name: p.name, guest: !!p.guest, skills: { ...p.skills }, look: p.look, prefGun: 'blaster', score: 0, kills: 0, pk: 0, deaths: 0, pkTimes: {}, capWarn: {}, input: {} };
    launch(h); W.humans.push(h);
    log(h, `You launch from ${ZNAME[0]}. Nobody can hurt another pilot in the dock. Gates in the ring walls lead outward.`, '#9fd8ff');
    return h;
  }
  function removePlayer(id) { const i = W.humans.findIndex(h => h.id === id); if (i >= 0) W.humans.splice(i, 1); }
  function makeBot(i) {
    const skills = {}; let left = 100 + ri(0, 140); for (const s of SKILLS) { skills[s] = Math.min(100, ri(10, 40)); }
    for (let k = 0; k < 6 && left > 0; k++) { const s = pick(SKILLS), add = Math.min(left, ri(5, 30)); skills[s] = Math.min(100, skills[s] + add); left -= add; }
    const look = { hull: pick(Object.keys(HULLS)), color: pick(HULL_COLORS), trim: pick(TRIM_COLORS), glow: pick(GLOW_COLORS) };
    const h = { id: nextId++, kind: 'h', isPlayer: false, name: BOTNAMES[i % BOTNAMES.length], skills, look, prefGun: pick(GUN_TYPES), score: 0, kills: 0, pk: 0, deaths: 0, pkTimes: {}, capWarn: {}, input: {},
      aggr: rnd(.3, 1), goal: null, goalT: 0, think: 0 };
    launch(h); W.humans.push(h); return h;
  }

  function shipTick(h, dt) {
    if (h.dead) { h.deadT += dt; if (!h.isPlayer && h.deadT > 8) launch(h); return; }
    const inp = h.input || {};
    h.cd -= dt; h.mineCd -= dt; h.surfCd -= dt; h.flash -= dt; h.shieldT += dt; h.deflectT += dt; h.stuckT -= dt; h.stunT -= dt;
    for (const k in h.pu) if (h.pu[k] > 0) h.pu[k] -= dt;
    // aim and turning: the nose swings toward the aim point
    if (Number.isFinite(inp.a)) h.aim = inp.a;
    h.a += clamp(angDiff(h.aim, h.a), -SHIP.turn(h) * dt, SHIP.turn(h) * dt);
    // thrusters: a direction (any length up to 1). Scrambled for a moment after an arc fence.
    let tx = +inp.tx || 0, ty = +inp.ty || 0; const tl = hyp(tx, ty); if (tl > 1) { tx /= tl; ty /= tl; }
    if (h.stunT > 0) { tx = ty = 0; }
    h.boosting = !!inp.boost && (tx || ty) && h.energy > 2;
    let acc = SHIP.thrust(h), vmax = SHIP.vmax(h);
    if (h.boosting) { acc *= SHIP.boostAcc; vmax *= SHIP.boost; h.energy -= SHIP.boostCost * dt; }
    h.vx += tx * acc * dt; h.vy += ty * acc * dt; h.thrustV.x = tx; h.thrustV.y = ty;
    // brakes: retro thrusters that kill your momentum
    h.braking = !!inp.brake && h.energy > 1;
    let sp = hyp(h.vx, h.vy);
    if (h.braking && sp > 1) {
      const dv = Math.min(sp, SHIP.brake(h) * dt); h.vx -= h.vx / sp * dv; h.vy -= h.vy / sp * dv; h.energy -= SHIP.brakeCost(h) * dt;
      if (sp > 150) { h.brakeAcc += dv; if (h.brakeAcc > 900) { h.brakeAcc = 0; gainSkill(h, 'braking'); } }
    }
    // a little drag, and a lot above top speed; bio-membrane drags you to a crawl
    sp = hyp(h.vx, h.vy);
    let drag = SHIP.drag + (sp > vmax ? 2.5 * (sp - vmax) / vmax : 0) + (h.stuckT > 0 ? 3.2 : 0);
    const k = Math.max(0, 1 - drag * dt); h.vx *= k; h.vy *= k;
    wellPull(h, W.geo, dt);
    h.x += h.vx * dt; h.y += h.vy * dt;
    const hit = collide(h, W.geo);
    if (hit) surfaceHit(h, hit);
    sp = hyp(h.vx, h.vy);
    if (sp > vmax * .75) { h.speedAcc += sp * dt; if (h.speedAcc > 700) { h.speedAcc = 0; gainSkill(h, 'speed'); } }
    // shields: hold to brace the front; tap just before a hit to deflect it
    const want = !!inp.shield && h.energy > 3;
    if (want && !h.shielding) { h.deflectT = 0; h.energy -= SHIP.tapCost; }
    h.shielding = want; if (want) h.energy -= SHIP.holdCost * dt;
    const ms = SHIP.maxShield(h);
    if (h.shieldT > SHIP.shieldDelay(h) && !h.shielding) h.shield = Math.min(ms, h.shield + SHIP.shieldRate(h) * dt);
    if (h.shield > ms) h.shield = ms;
    if (!h.boosting && !h.shielding) h.energy = Math.min(SHIP.maxEnergy, h.energy + SHIP.energyRate(h) * dt * (h.braking ? .3 : 1));
    h.energy = Math.max(0, h.energy);
    if (inp.fire) fire(h);
    if (inp.trap) layMine(h);
  }
  function surfaceHit(h, hit) {
    const S = SURF[hit.s]; if (h.surfCd > 0 && hit.s !== 'metal') return; h.surfCd = .15;
    if (hit.s === 'metal') { const d = Math.max(0, hit.vn - S.soft) * S.dmg; if (d >= 1) { damage(h, d, null, { wall: 'Hull plating' }); env.sfx('clang', h); env.fx({ type: 'sparks', x: h.x - hit.nx * h.rad, y: h.y - hit.ny * h.rad, c: '#ffd9a8' }); } else if (hit.vn > 30) env.sfx('tap', h); }
    else if (hit.s === 'bouncy') { if (h.isPlayer) env.stat(h, 'bounce'); env.sfx('boing', h); env.fx({ type: 'ring', x: h.x - hit.nx * h.rad, y: h.y - hit.ny * h.rad, r: 24, c: '#ff8adf' }); }
    else if (hit.s === 'shock') { damage(h, S.shock, null, { wall: 'an arc fence', shieldOnly: true }); h.energy = Math.max(0, h.energy - S.drain); h.stunT = .45; env.sfx('zap', h); env.fx({ type: 'zap', x: h.x, y: h.y, c: '#7ff3ff' }); if (h.isPlayer) env.float(h, 'thrusters scrambled', '#7ff3ff', 13); }
    else if (hit.s === 'slime') { h.stuckT = S.stick; damage(h, S.acid, null, { wall: 'bio-membrane' }); env.sfx('squelch', h); if (h.isPlayer) env.float(h, 'stuck', '#9cff7a', 13); }
    else if (hit.s === 'warp') { const p = openSpot(W.geo, zoneOf(h)); env.fx({ type: 'warp', x: h.x, y: h.y }); h.x = p.x; h.y = p.y; env.fx({ type: 'warp', x: h.x, y: h.y }); env.sfx('warp', h); log(h, 'The veil flings you somewhere else in the ring.', '#ffe27a'); }
  }

  /* ---------- guns, mines ---------- */
  function fire(h) {
    if (h.cd > 0 || h.dead) return;
    const g = h.gun, G = GUNS[g.type]; h.cd = gunCooldown(h, g);
    const n = (G.pellets || 1) * (h.pu.twin > 0 ? 2 : 1), dmg = gunDamage(h, g), spread = gunSpread(h, g);
    for (let i = 0; i < n; i++) {
      const off = G.pellets ? (i % G.pellets - (G.pellets - 1) / 2) / (G.pellets - 1) * spread * 2 : 0, twinOff = h.pu.twin > 0 ? (i < n / 2 ? -5 : 5) : 0;
      const a = h.a + off + rnd(-spread, spread) * (G.pellets ? .3 : 1), sx = h.x + Math.cos(h.a) * 14 - Math.sin(h.a) * twinOff, sy = h.y + Math.sin(h.a) * 14 + Math.cos(h.a) * twinOff;
      W.shots.push({ id: nextId++, x: sx, y: sy, vx: Math.cos(a) * G.speed + h.vx * .5, vy: Math.sin(a) * G.speed + h.vy * .5, life: G.life, dmg, from: h, team: 'h', kind: g.type, tier: g.tier,
        pierce: (G.pierce || 0) + h.bn.pierce, hit: new Set(), splash: G.splash || 0, seek: h.pu.seeker > 0, bounces: h.bn.ricochet });
    }
    env.sfx('gun-' + g.type, h);
  }
  function layMine(h) {
    if (h.mineCd > 0 || h.dead || h.energy < TRAP.cost) return;
    const mine = W.mines.filter(m => m.from === h);
    if (mine.length >= TRAP.max(h)) { const old = mine[0]; W.mines.splice(W.mines.indexOf(old), 1); }
    h.mineCd = TRAP.cd; h.energy -= TRAP.cost;
    W.mines.push({ id: nextId++, x: h.x - Math.cos(h.a) * 16, y: h.y - Math.sin(h.a) * 16, vx: h.vx * .3, vy: h.vy * .3, from: h, arm: TRAP.arm(h), life: TRAP.life, dmg: TRAP.dmg(h), r: TRAP.radius(h) });
    env.sfx('mine', h);
  }
  function mineTick(m, dt) {
    m.life -= dt; m.arm -= dt; const k = Math.max(0, 1 - 1.5 * dt); m.vx *= k; m.vy *= k; m.x += m.vx * dt; m.y += m.vy * dt;
    if (m.arm > 0) return;
    const owner = m.from, near = e => hyp(e.x - m.x, e.y - m.y) < TRAP.trigger + e.rad;
    const trig = W.mobs.some(e => !e.dead && near(e)) || W.humans.some(e => !e.dead && e !== owner && pvpOK(owner, e) && near(e));
    if (trig) explodeMine(m);
  }
  function explodeMine(m) {
    m.life = 0; env.fx({ type: 'blast', x: m.x, y: m.y, r: m.r, c: '#ff7a1a' }); env.sfx('boom', m);
    const owner = m.from;
    for (const e of [...W.mobs, ...W.humans]) {
      if (e.dead || e === owner) continue; if (e.kind === 'h' && !pvpOK(owner, e)) continue;
      const d = hyp(e.x - m.x, e.y - m.y); if (d > m.r + e.rad) continue;
      const f = 1 - .5 * d / (m.r + e.rad); e.vx += (e.x - m.x) / (d || 1) * 260 * f; e.vy += (e.y - m.y) / (d || 1) * 260 * f;
      damage(e, m.dmg * f, owner, { mine: true }); if (owner && !owner.dead) gainSkill(owner, 'traps', 2);
    }
  }
  function shotTick(s, dt) {
    const steps = Math.ceil(hyp(s.vx, s.vy) * dt / 10);
    if (s.seek) { // seeker rounds curve toward the nearest enemy ahead
      let best = null, bd = 320; for (const e of enemiesOf(s)) { const d = hyp(e.x - s.x, e.y - s.y); if (d < bd) { bd = d; best = e; } }
      if (best) { const a = Math.atan2(s.vy, s.vx), want = Math.atan2(best.y - s.y, best.x - s.x), sp = hyp(s.vx, s.vy), na = a + clamp(angDiff(want, a), -4 * dt, 4 * dt); s.vx = Math.cos(na) * sp; s.vy = Math.sin(na) * sp; }
    }
    for (let k = 0; k < steps && s.life > 0; k++) {
      const px = s.x, py = s.y; s.x += s.vx * dt / steps; s.y += s.vy * dt / steps;
      const probe = { x: s.x, y: s.y, vx: s.vx, vy: s.vy, rad: 2 };
      const hit = collide(probe, W.geo);
      if (hit) {
        if (s.bounces > 0) { s.bounces--; s.x = probe.x; s.y = probe.y; s.vx = probe.vx; s.vy = probe.vy; const sp = hyp(s.vx, s.vy), want = GUNS[s.kind]?.speed || sp; s.vx *= want / (sp || 1); s.vy *= want / (sp || 1); }
        else { s.life = 0; if (s.splash) splash(s); env.fx({ type: 'puff', x: px, y: py, c: shotColor(s) }); return; }
      }
      for (const e of enemiesOf(s)) {
        if (s.hit.has(e.id) || hyp(e.x - s.x, e.y - s.y) > e.rad + 3) continue;
        s.hit.add(e.id);
        const r = damage(e, s.dmg, s.from, { shot: s });
        if (r === 'deflect') return;
        if (s.team === 'h' && s.from && !s.from.dead) { gainSkill(s.from, 'guns', .6); }
        if (s.splash) { splash(s); s.life = 0; return; }
        if (s.pierce-- <= 0) { s.life = 0; return; }
      }
    }
    s.life -= dt;
  }
  const shotColor = s => s.team === 'm' ? '#ff5a3a' : s.kind === 'plasma' ? '#ff9a2a' : s.kind === 'rail' ? '#9fe6ff' : s.kind === 'scatter' ? '#ffe27a' : '#7ff3ff';
  function enemiesOf(s) {
    if (s.team === 'm') return W.humans.filter(h => !h.dead);
    return [...W.mobs.filter(m => !m.dead), ...W.humans.filter(h => !h.dead && h !== s.from && pvpOK(s.from, h))];
  }
  function splash(s) {
    env.fx({ type: 'blast', x: s.x, y: s.y, r: s.splash, c: '#ff9a2a' }); env.sfx('pop', s);
    for (const e of enemiesOf(s)) { if (s.hit.has(e.id)) continue; const d = hyp(e.x - s.x, e.y - s.y); if (d < s.splash + e.rad) damage(e, s.dmg * .6, s.from, { splash: true }); }
  }

  /* ---------- damage ---------- */
  // Returns 'deflect' when a shot is turned back, otherwise 'hit' or 'none'.
  function damage(t, dmg, src, o = {}) {
    if (t.dead || dmg <= 0) return 'none';
    if (t.kind === 'm') return hurtMob(t, dmg, src, o);
    if (src && src.kind === 'h' && !pvpOK(src, t)) return 'none';
    dmg *= src && src.kind === 'm' ? diff() : 1;
    // deflect: a well-timed tap, or the Reflector power-up, sends shots back and shoves rammers away
    const from = src ? Math.atan2(src.y - t.y, src.x - t.x) : null, front = from !== null && Math.abs(angDiff(from, t.a)) < SHIP.arc;
    if (!o.wall && !o.mine && ((t.shielding && front && t.deflectT <= SHIP.deflectWindow(t)) || t.pu.reflector > 0)) {
      if (o.shot) { const s = o.shot; s.vx *= -1; s.vy *= -1; s.team = s.team === 'm' ? 'h' : 'm'; s.from = t; s.hit = new Set([t.id]); s.dmg *= 1.5; s.life = Math.max(s.life, .6); }
      else if (src) { src.vx += Math.cos(from) * 380; src.vy += Math.sin(from) * 380; if (src.kind === 'm') src.stun = .8; }
      env.fx({ type: 'deflect', x: t.x, y: t.y, a: t.a, c: '#b6f0ff' }); env.sfx('deflect', t); if (t.isPlayer) env.float(t, 'DEFLECT', '#b6f0ff', 16);
      gainSkill(t, 'shields', 2); if (t.isPlayer) env.stat(t, 'deflect'); return 'deflect';
    }
    if (t.shielding && front && !o.wall) { dmg *= 1 - SHIP.holdReduce; env.sfx('shieldhit', t); }
    t.shieldT = 0; t.flash = .1;
    const before = t.shield;
    if (t.shield > 0) { const a = Math.min(t.shield, dmg); t.shield -= a; dmg -= a; if (a >= 4) gainSkill(t, 'shields', .8); if (t.shield <= 0 && before > 0) { env.fx({ type: 'shieldpop', x: t.x, y: t.y }); env.sfx('shieldpop', t); log(t, 'Shields down!', '#7ff3ff'); } }
    if (o.shieldOnly) dmg = 0;
    if (dmg > 0) { t.hull -= dmg; env.hit(t, dmg); }
    env.float(t, Math.round(dmg + (before - t.shield)), dmg > 0 ? '#ff6a5a' : '#7ff3ff', 13);
    if (t.hull <= 0) killShip(t, src, o);
    return 'hit';
  }
  function hurtMob(m, dmg, src, o) {
    if (m.armor > 0 && !o.mine) dmg = Math.max(1, dmg - m.armor * .5);
    m.hp -= dmg; m.flash = .08; m.act = true; if (src && src.kind === 'h') m.target = src;
    env.float(m, Math.round(dmg), o.mine ? '#ffb347' : '#ffe8c0', 13);
    if (m.hp <= 0) killMob(m, src, o);
    return 'hit';
  }
  function killMob(m, src, o = {}) {
    m.dead = true; env.death(m); env.sfx('pop-big', m);
    if (src && src.kind === 'h' && !src.dead) {
      if (src.isPlayer) env.stat(src, 'kill', { boss: !!m.boss, mine: !!o.mine, type: m.type });
      src.kills++; const pts = mobPoints(m); addScore(src, pts, m);
      src.killProg++; if (src.killProg >= src.killsTo) offerBoon(src);
      if (m.boss) { src.hull = Math.min(src.maxHull, src.hull + 40); src.gun.lvl = Math.min(3, src.gun.lvl + 1); log(src, `${m.name} is destroyed. Your hull is patched and your gun runs hotter.`, '#ffb347'); ann(`${src.name} destroyed ${m.name}`, '#ffb347'); }
    }
    drop(m);
  }
  function killShip(t, src, o) {
    t.dead = true; t.deadT = 0; t.hull = 0; t.deaths++; t.shielding = false; env.death(t); env.sfx('explode', t);
    // what you carry floats free: your gun module, and one power-up
    W.items.push({ id: nextId++, k: 'gun', g: { ...t.gun }, x: t.x, y: t.y, vx: t.vx * .4 + rnd(-40, 40), vy: t.vy * .4 + rnd(-40, 40), life: 90 });
    const pu = POWERUP_IDS.find(k => t.pu[k] > 0) || (Math.random() < .5 ? pick(POWERUP_IDS) : null);
    if (pu) W.items.push({ id: nextId++, k: 'pu', pu, x: t.x, y: t.y, vx: rnd(-60, 60), vy: rnd(-60, 60), life: 40 });
    for (const m of W.mines) if (m.from === t) m.life = Math.min(m.life, 4);
    const by = src ? src.name : o.wall || 'the void';
    if (src && src.kind === 'h') {
      if (src.isPlayer) env.stat(src, 'pk', t); src.pk++; const times = src.pkTimes[t.name] || 0; src.pkTimes[t.name] = times + 1; addScore(src, pkPoints(t, times), t);
      src.killProg += 3; if (src.killProg >= src.killsTo) offerBoon(src);
      const z = zoneOf(t); ann(`${src.name} shot down ${t.name} in the ${ZL[z]} ring (${Math.round(t.x)}, ${Math.round(-t.y)})`, '#ff6a5a');
    }
    log(t, `Your ship breaks apart. ${src ? `${src.name} got you.` : `Killed by ${by}.`}`, '#ff6a5a');
    if (t.isPlayer) env.died(t, by);
  }
  function addScore(h, pts, at) {
    h.score += pts; const rank = env.score(h, pts) || 0;
    env.float(at, '+' + pts, '#ffd36b', pts >= 500 ? 20 : 15);
    if (h.isPlayer && rank && rank < (h.bestRank || 11)) { h.bestRank = rank; log(h, rank === 1 ? `You hold #1 on the leaderboard with ${h.score.toLocaleString('en-US')} points!` : `You're #${rank} on the leaderboard.`, '#ffd36b'); if (rank === 1) { ann(`${h.name} takes #1 on the leaderboard`, '#ffd36b'); env.stat(h, 'top1'); } }
  }
  const ann = (s, c) => env.ann(s, c);

  /* ---------- skills ---------- */
  function gainSkill(h, sk, mult = 1) {
    if (!h.isPlayer) return; const z = zoneOf(h), cap = ZL[z], v = h.skills[sk]; if (v >= 100) return;
    if (v >= cap) { const k = sk + z; if (!h.capWarn[k]) { h.capWarn[k] = 1; log(h, `You can learn nothing more of ${SKN[sk]} here. Push out to the ${Math.min(100, cap + 10)} ring.`, '#c9a0ff'); } return; }
    let ch = .35 * (1 - v / 115) * mult; if (env.fast()) ch = 1;
    if (Math.random() < ch) { const inc = env.fast() ? 1 : .1; h.skills[sk] = Math.min(cap, Math.round((v + inc) * 10) / 10); h.dirty = true; log(h, `Your ${SKN[sk]} skill has increased by ${inc.toFixed(1)}. It is now ${h.skills[sk].toFixed(1)}.`, '#8fd0ff'); }
  }

  /* ---------- boons ---------- */
  function offerBoon(h) {
    h.killProg = 0; h.killsTo += 3;
    const pool = BOONS.slice().sort(() => Math.random() - .5).slice(0, 3);
    if (!h.isPlayer) { pool[0].f(h); return; }
    h.pendingBoon = pool.map(b => b.id); env.stat(h, 'boon');
  }

  /* ---------- loot ---------- */
  function rollTier(z, boss) { const r = Math.random() + (boss ? .35 : 0) + z * .05; return r > 1.25 && z >= 4 ? 3 : r > 1.05 && z >= 3 ? 2 : r > .85 && z >= 1 ? 1 : 0; }
  function drop(m) {
    const at = () => ({ id: nextId++, x: m.x + rnd(-12, 12), y: m.y + rnd(-12, 12), vx: rnd(-50, 50), vy: rnd(-50, 50) });
    if (m.boss) { W.items.push({ k: 'gun', g: { type: pick(GUN_TYPES), tier: rollTier(m.z, true), lvl: 1 }, life: 120, ...at() }, { k: 'pu', pu: pick(POWERUP_IDS), life: 40, ...at() }, { k: 'pu', pu: pick(POWERUP_IDS), life: 40, ...at() }); return; }
    if (Math.random() < .13) W.items.push({ k: 'pu', pu: pick(POWERUP_IDS), life: 40, ...at() });
    if (Math.random() < .045) W.items.push({ k: 'gun', g: { type: pick(GUN_TYPES), tier: rollTier(m.z, false), lvl: Math.random() < .1 ? 1 : 0 }, life: 90, ...at() });
    if (W.items.length > 160) W.items.splice(0, W.items.length - 160);
  }
  function itemTick(it, dt) { it.life -= dt; const k = Math.max(0, 1 - 1.2 * dt); it.vx *= k; it.vy *= k; it.x += it.vx * dt; it.y += it.vy * dt; it.rad = 8; collide(it, W.geo, .5); }
  const nearestItem = (h, k) => { let best = null, bd = 34; for (const it of W.items) if (!k || it.k === k) { const d = hyp(it.x - h.x, it.y - h.y); if (d < bd) { bd = d; best = it; } } return best; };
  function grabPowerups(h) {
    for (const it of W.items) {
      if (it.k !== 'pu' || it.life <= 0 || hyp(it.x - h.x, it.y - h.y) > h.rad + 14) continue;
      it.life = 0; const P = POWERUPS[it.pu];
      if (it.pu === 'nanites') h.hull = Math.min(h.maxHull, h.hull + 35);
      else { h.pu[it.pu] = Math.max(0, h.pu[it.pu]) + P.t; if (it.pu === 'overcharge') h.shield = SHIP.maxShield(h); }
      log(h, `${P.n}: ${P.d}${P.t ? ` for ${P.t} s` : ''}.`, P.c); env.sfx('power', h); env.fx({ type: 'ring', x: h.x, y: h.y, r: 30, c: P.c });
    }
  }
  function swapGun(h) {
    const it = nearestItem(h, 'gun'); if (!it || h.dead) return;
    if (h.skills.guns < TIER_REQ[it.g.tier]) { log(h, `You need ${TIER_REQ[it.g.tier]} Guns to fit the ${gunName(it.g)}.`, '#e09a9a'); return; }
    W.items.push({ id: nextId++, k: 'gun', g: h.gun, x: h.x, y: h.y, vx: -h.vx * .2 + rnd(-30, 30), vy: -h.vy * .2 + rnd(-30, 30), life: 90 });
    h.gun = it.g; it.life = 0; log(h, `You fit the ${gunName(it.g)}.`, '#e8dcc4'); env.sfx('fit', h);
  }

  /* ---------- aliens ---------- */
  function spawnMob(z, boss = false) {
    const pool = boss ? ZMOBS[z].filter(t => MT[t].beh !== 'swarm') : ZMOBS[z], type = pick(pool); let p;
    for (let t = 0; t < 12; t++) { p = openSpot(W.geo, z); if (!W.humans.some(h => !h.dead && h.isPlayer && hyp(p.x - h.x, p.y - h.y) < 650)) break; }
    return addMob(type, z, p.x, p.y, boss);
  }
  function addMob(type, z, x, y, boss = false, parent = null) {
    const T = MT[type], mult = 1 + z * .5, hp = T.hp * mult * (boss ? 6 : 1);
    const m = { id: nextId++, kind: 'm', type, z, beh: T.beh, name: boss ? pick(BOSSPRE) + ' ' + T.n : T.n, x, y, vx: 0, vy: 0, rad: T.rad * (boss ? 1.5 : 1), hp, maxHp: hp,
      dmg: T.dmg * (1 + z * .35) * (boss ? 1.6 : 1), spd: T.spd * (boss ? .85 : 1), armor: Math.round((T.armor || 0) * (1 + z * .25) * (boss ? 2 : 1)), range: T.range || 0, shot: T.shot || 0,
      boss, act: false, target: null, cd: rnd(1.5), wind: 0, stun: 0, dashT: 0, dashA: 0, blinkCd: rnd(2, 4), spawnCd: 3, a: rnd(TAU), flash: 0, wander: rnd(TAU), parent, shock: T.shock };
    W.mobs.push(m); if (boss) ann(`${m.name} stirs in the ${ZL[z]} ring`, '#ff9a3a'); return m;
  }
  function mobTick(m, dt) {
    m.cd -= dt; m.flash -= dt; m.blinkCd -= dt; m.spawnCd -= dt; m.hitCd = (m.hitCd || 0) - dt;
    // wake up near pilots
    let near = null, nd = 1e9;
    for (const h of W.humans) if (!h.dead) { const d = hyp(h.x - m.x, h.y - m.y); if (d < nd) { nd = d; near = h; } }
    m.act = nd < 1200; if (!m.act) return;
    const aggro = 420 + m.z * 40 + (m.boss ? 160 : 0);
    if (!m.target || m.target.dead || hyp(m.target.x - m.x, m.target.y - m.y) > aggro * 1.6) m.target = nd < aggro ? near : null;
    const t = m.target;
    if (m.stun > 0) { m.stun -= dt; m.wind = 0; move(m, 0, 0, dt, 200); return; }
    let want = { x: 0, y: 0 }, sp = m.spd;
    if (!t) { m.wander += rnd(-1, 1) * dt; want = { x: Math.cos(m.wander) * .35, y: Math.sin(m.wander) * .35 }; move(m, want.x, want.y, dt, 260); return; }
    const dx = t.x - m.x, dy = t.y - m.y, d = hyp(dx, dy) || 1, ux = dx / d, uy = dy / d, ang = Math.atan2(dy, dx);
    m.a = ang;
    if (m.dashT > 0) { // a lancer's charge: fast, straight, committed
      m.dashT -= dt; m.vx = Math.cos(m.dashA) * m.spd * 3.4; m.vy = Math.sin(m.dashA) * m.spd * 3.4; m.x += m.vx * dt; m.y += m.vy * dt; collide(m, W.geo, .4); contact(m, 1.4); return;
    }
    if (m.wind > 0) { m.wind -= dt; move(m, 0, 0, dt, 300); if (m.wind <= 0) release(m, t, d); return; }
    switch (m.beh) {
      case 'rammer': case 'swarm': {
        // lead the target a little, then lunge when close
        const lx = t.x + t.vx * .3 - m.x, ly = t.y + t.vy * .3 - m.y, ll = hyp(lx, ly) || 1; want = { x: lx / ll, y: ly / ll };
        if (m.beh === 'rammer' && d < 150 && m.cd <= 0) { m.wind = .35; m.cd = 1.4; }
        contact(m, 1); break;
      }
      case 'shooter': case 'tank': {
        const keep = m.range * .65, orbit = (m.id % 2 ? 1 : -1);
        want = d > keep + 40 ? { x: ux, y: uy } : d < keep - 60 ? { x: -ux, y: -uy } : { x: -uy * orbit * .7, y: ux * orbit * .7 };
        if (m.beh === 'tank') sp *= .9;
        if (m.cd <= 0 && d < m.range && !lineBlocked(W.geo, m.x, m.y, t.x, t.y)) { m.wind = m.beh === 'tank' ? .55 : .4; m.cd = m.beh === 'tank' ? 2.2 : 1.6; }
        contact(m, .6); break;
      }
      case 'lancer': {
        want = d > 260 ? { x: ux, y: uy } : { x: -uy * .5, y: ux * .5 };
        if (d < 330 && m.cd <= 0 && !lineBlocked(W.geo, m.x, m.y, t.x, t.y)) { m.wind = .7; m.cd = 2.4; m.dashA = ang; }
        break;
      }
      case 'phaser': {
        want = { x: -uy * .6, y: ux * .6 };
        if (m.blinkCd <= 0) { m.blinkCd = rnd(3, 4.5); env.fx({ type: 'warp', x: m.x, y: m.y }); const a = rnd(TAU), r = rnd(180, 260), p = { x: t.x + Math.cos(a) * r, y: t.y + Math.sin(a) * r, vx: 0, vy: 0, rad: m.rad }; collide(p, W.geo); m.x = p.x; m.y = p.y; env.fx({ type: 'warp', x: m.x, y: m.y }); env.sfx('warp', m); m.cd = Math.min(m.cd, .5); }
        if (m.cd <= 0 && d < m.range + 60) { m.wind = .35; m.cd = 1.1; }
        break;
      }
      case 'brood': {
        want = d > 220 ? { x: ux * .6, y: uy * .6 } : { x: 0, y: 0 };
        if (m.spawnCd <= 0 && W.mobs.filter(c => c.parent === m.id && !c.dead).length < 6) { m.spawnCd = 4.2; for (let i = 0; i < 2; i++) addMob('swarmer', m.z, m.x + rnd(-20, 20), m.y + rnd(-20, 20), false, m.id); env.sfx('brood', m); }
        contact(m, 1); break;
      }
    }
    // steer around obstacles
    for (const o of queryObs(W.geo, m.x, m.y, m.rad + 50)) { const ox = m.x - o.x, oy = m.y - o.y, od = hyp(ox, oy) || 1; want.x += ox / od * .7; want.y += oy / od * .7; }
    const wl = hyp(want.x, want.y); if (wl > 1) { want.x /= wl; want.y /= wl; }
    move(m, want.x * sp, want.y * sp, dt, m.beh === 'swarm' ? 700 : 420);
  }
  function move(m, wx, wy, dt, acc) {
    m.vx += clamp(wx - m.vx, -acc * dt, acc * dt); m.vy += clamp(wy - m.vy, -acc * dt, acc * dt);
    m.x += m.vx * dt; m.y += m.vy * dt; collide(m, W.geo, .4);
  }
  function release(m, t, d) {
    if (m.beh === 'rammer') { const a = Math.atan2(t.y - m.y, t.x - m.x); m.vx = Math.cos(a) * m.spd * 2.2; m.vy = Math.sin(a) * m.spd * 2.2; env.sfx('lunge', m); return; }
    if (m.beh === 'lancer') { m.dashT = .45; env.sfx('lunge', m); return; }
    // shooters aim where you'll be
    const n = m.beh === 'tank' ? 3 : m.beh === 'phaser' ? 2 : 1, lead = d / m.shot;
    const a0 = Math.atan2(t.y + t.vy * lead * .8 - m.y, t.x + t.vx * lead * .8 - m.x);
    for (let i = 0; i < n; i++) {
      const a = a0 + (n === 3 ? (i - 1) * .18 : n === 2 ? (i - .5) * .1 : 0);
      W.shots.push({ id: nextId++, x: m.x + Math.cos(a) * m.rad, y: m.y + Math.sin(a) * m.rad, vx: Math.cos(a) * m.shot, vy: Math.sin(a) * m.shot, life: m.range / m.shot + .4, dmg: m.dmg, from: m, team: 'm', kind: 'alien', pierce: 0, hit: new Set(), bounces: 0 });
    }
    env.sfx('spit', m);
  }
  // Running into a pilot hurts them (and pushes both apart).
  function contact(m, mult) {
    for (const h of W.humans) {
      if (h.dead) continue; const dx = h.x - m.x, dy = h.y - m.y, d = hyp(dx, dy) || 1; if (d > h.rad + m.rad) continue;
      const nx = dx / d, ny = dy / d; h.vx += nx * 200; h.vy += ny * 200; m.vx -= nx * 160; m.vy -= ny * 160;
      if (m.hitCd > 0) continue; m.hitCd = m.beh === 'swarm' ? 1 : .8;
      if (damage(h, m.dmg * mult, m) === 'hit' && m.shock) { h.energy = Math.max(0, h.energy - 15); h.stunT = .3; }
    }
  }

  /* ---------- AI rival pilots ---------- */
  function botTick(b, dt) {
    if (b.dead) return;
    b.think -= dt; b.goalT -= dt;
    const inp = b.input = b.input || {};
    if (b.think <= 0) {
      b.think = .2;
      // fight the nearest alien, or another pilot when feeling bold (never in the dock)
      let best = null, bd = 520;
      for (const m of W.mobs) if (!m.dead) { const d = hyp(m.x - b.x, m.y - b.y); if (d < bd) { bd = d; best = m; } }
      for (const h of W.humans) if (!h.dead && pvpOK(b, h) && Math.random() < b.aggr * .5) { const d = hyp(h.x - b.x, h.y - b.y); if (d < bd * .8) { bd = d; best = h; } }
      b.foe = best;
      // somewhere to go: a spot in a ring that suits its skill
      if (!b.goal || b.goalT <= 0 || hyp(b.goal.x - b.x, b.goal.y - b.y) < 120) {
        const tot = SKILLS.reduce((a, s) => a + b.skills[s], 0), z = clamp(Math.floor((tot - 80) / 70), 0, 5);
        const cur = zoneOf(b), tz = cur < z ? cur + 1 : cur > z ? cur - 1 : z;
        if (tz !== cur) { const gs = W.geo.gates[Math.max(cur, tz)], g = gs.reduce((p, q) => Math.abs(angDiff(q.a, Math.atan2(b.y, b.x))) < Math.abs(angDiff(p.a, Math.atan2(b.y, b.x))) ? q : p), R = RAD[Math.max(cur, tz)] + (tz > cur ? 90 : -90); b.goal = { x: Math.cos(g.a) * R, y: Math.sin(g.a) * R }; }
        else b.goal = openSpot(W.geo, tz);
        b.goalT = 12;
      }
    }
    const f = b.foe && !b.foe.dead ? b.foe : null;
    let tx, ty;
    if (f) {
      const dx = f.x - b.x, dy = f.y - b.y, d = hyp(dx, dy) || 1, keep = b.gun.type === 'scatter' ? 140 : 240;
      const lead = d / (GUNS[b.gun.type].speed || 700); inp.a = Math.atan2(f.y + f.vy * lead - b.y, f.x + f.vx * lead - b.x);
      const orbit = b.id % 2 ? 1 : -1; tx = d > keep + 40 ? dx / d : d < keep - 40 ? -dx / d : -dy / d * orbit; ty = d > keep + 40 ? dy / d : d < keep - 40 ? -dy / d : dx / d * orbit;
      inp.fire = Math.abs(angDiff(inp.a, b.a)) < .25 && d < 560 && !lineBlocked(W.geo, b.x, b.y, f.x, f.y);
      inp.shield = b.shield < SHIP.maxShield(b) * .3 && Math.random() < .5;
      inp.trap = d < 160 && Math.random() < .02;
    } else {
      const dx = b.goal.x - b.x, dy = b.goal.y - b.y, d = hyp(dx, dy) || 1; tx = dx / d; ty = dy / d; inp.a = Math.atan2(b.vy, b.vx) || inp.a || 0; inp.fire = false; inp.shield = false; inp.trap = false;
    }
    for (const o of queryObs(W.geo, b.x, b.y, 90)) { const ox = b.x - o.x, oy = b.y - o.y, od = hyp(ox, oy) || 1; tx += ox / od * 1.4; ty += oy / od * 1.4; }
    const sp = hyp(b.vx, b.vy); inp.tx = tx; inp.ty = ty; inp.brake = sp > SHIP.vmax(b) * .8 && !f; inp.boost = false;
    if (b.pendingBoon) b.pendingBoon = null;
  }

  /* ---------- the world ---------- */
  function populate() { W.mobs = []; for (let z = 0; z < 6; z++) { for (let i = 0; i < ZCOUNT[z]; i++) spawnMob(z); if (z > 0) spawnMob(z, true); } }
  function wipe() {
    for (const h of players()) { log(h, `The wipe is over. Final score: ${h.score.toLocaleString('en-US')}.`, '#ffd36b'); if (!h.dead) env.stat(h, 'survive'); }
    newWorld(); W.t = 0; W.warned = {}; W.shots = []; W.mines = []; W.items = [];
    for (const h of W.humans) { h.kills = h.pk = h.deaths = h.score = 0; h.pkTimes = {}; h.bestRank = 0; launch(h); }
    populate(); env.wiped();
    ann('The rings collapse and reform. A new world.', '#9fd8ff');
  }
  let respawnT = 0;
  function update(dt) {
    W.t += dt;
    const left = W.wipeAt - W.t;
    for (const [m, s] of [[600, '10 minutes'], [300, '5 minutes'], [60, '1 minute']]) if (left < m && !W.warned[m]) { W.warned[m] = 1; ann(`The rings collapse in ${s}.`, '#ff9a3a'); }
    if (left <= 0) { wipe(); return; }
    for (const h of W.humans) { if (!h.isPlayer) botTick(h, dt); shipTick(h, dt); if (!h.dead) grabPowerups(h); }
    // pilots bump into each other
    for (let i = 0; i < W.humans.length; i++) for (let j = i + 1; j < W.humans.length; j++) {
      const a = W.humans[i], b = W.humans[j]; if (a.dead || b.dead) continue; const dx = b.x - a.x, dy = b.y - a.y, d = hyp(dx, dy) || 1, min = a.rad + b.rad;
      if (d < min) { const nx = dx / d, ny = dy / d, push = (min - d) / 2; a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push; const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny; if (rv < 0) { a.vx += nx * rv; a.vy += ny * rv; b.vx -= nx * rv; b.vy -= ny * rv; } }
    }
    for (const m of W.mobs) if (!m.dead) mobTick(m, dt);
    W.mobs = W.mobs.filter(m => !m.dead);
    for (const s of W.shots) shotTick(s, dt);
    W.shots = W.shots.filter(s => s.life > 0);
    for (const m of W.mines) mineTick(m, dt);
    W.mines = W.mines.filter(m => m.life > 0);
    for (const it of W.items) itemTick(it, dt);
    W.items = W.items.filter(it => it.life > 0);
    respawnT -= dt;
    if (respawnT <= 0) {
      respawnT = 3;
      for (let z = 0; z < 6; z++) { const n = W.mobs.filter(m => m.z === z && !m.parent).length; if (n < ZCOUNT[z]) spawnMob(z); if (z > 0 && !W.mobs.some(m => m.z === z && m.boss) && Math.random() < .03) spawnMob(z, true); }
    }
  }

  function act(h, a, arg) {
    if (a === 'respawn' && h.dead) { launch(h); return; }
    if (h.dead) return;
    if (a === 'pickup') swapGun(h);
    else if (a === 'trap') layMine(h);
    else if (a === 'boon' && h.pendingBoon) { const id = h.pendingBoon[arg | 0]; const b = BOONS.find(x => x.id === id); if (b) { b.f(h); log(h, `${b.n}: ${b.d}.`, '#ffb347'); } h.pendingBoon = null; }
  }

  newWorld();
  for (let i = 0; i < (opts.bots ?? 4); i++) makeBot(i);
  populate();
  return { W, update, addPlayer, removePlayer, act, wipe, pvpOK, nearestItem, launch };
}
