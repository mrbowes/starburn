import { Room } from '@colyseus/core';
import { createSim, validateLaunch, cleanLook } from '../../shared/sim.js';
import { topSkills, clamp, DIFF } from '../../shared/constants.js';
import { profiles } from './profiles.js';
import { rooms, statusChanged } from './status.js';

// An online room runs the same rules as Solo (shared/sim.js). The browser can't join yet
// (client/src/config.js has ONLINE_ENABLED = false); this is the server half, ready for it.
const TICK_MS = 50;          // 20 simulation ticks per second
const VIEW = 1300;           // send things within this distance of each pilot
const r = v => Math.round(v);
const f2 = v => Math.round(v * 100) / 100;
const clean = s => String(s || '').replace(/[^\p{L}\p{N} _'-]/gu, '').trim().slice(0, 16);

export class StarRoom extends Room {
  maxClients = 50;

  onCreate(options) {
    this.diff = clamp(options?.diff ?? 1, 0, DIFF.length - 1) | 0;
    this.fast = process.env.FAST_SKILLS === '1';
    this.events = [];
    this.byClient = new Map();
    const pos = (e, ev) => this.events.push({ x: e?.x ?? 0, y: e?.y ?? 0, e: ev });
    const priv = (h, ev) => { if (h?.isPlayer) this.events.push({ h, e: ev }); };
    const env = {
      log: (h, s, c) => priv(h, ['log', s, c]),
      ann: (s, c) => this.events.push({ g: 1, e: ['ann', s, c] }),
      fx: f => pos(f, ['fx', { ...f, x: r(f.x), y: r(f.y) }]),
      sfx: (n, e) => pos(e, ['sfx', n, r(e?.x ?? 0), r(e?.y ?? 0)]),
      float: (e, s, c, size) => pos(e, ['tx', r(e.x), r(e.y), String(s), c, size]),
      death: e => pos(e, ['die', e.id, r(e.x), r(e.y)]),
      died: (h, by) => priv(h, ['died', by]),
      hit: (t, d) => priv(t, ['hit', r(d)]),
      stat: (h, k) => { if (k === 'boon') priv(h, ['pick', h.pendingBoon]); },
      wiped: () => { this.wiped = true; statusChanged(); },
      score: h => { if (!h.isPlayer) return 0; const rank = profiles.score(h, this.sim.W.wipeId); if (rank) statusChanged(); return rank; },
      fast: () => this.fast,
    };
    this.sim = createSim(env, { bots: Number(process.env.BOTS ?? 4), diff: () => DIFF[this.diff].m });
    this.setMetadata({ name: options?.roomName || 'Haven Dock' });
    rooms.add(this); statusChanged();

    this.onMessage('in', (client, m) => {
      const h = this.byClient.get(client.sessionId); if (!h || !m) return;
      const tx = clamp(+m.tx || 0, -1.5, 1.5), ty = clamp(+m.ty || 0, -1.5, 1.5);
      h.input = { tx, ty, a: Number.isFinite(+m.a) ? +m.a : h.input?.a || 0, fire: !!m.fire, shield: !!m.shield, brake: !!m.brake, boost: !!m.boost };
    });
    this.onMessage('act', (client, m) => {
      const h = this.byClient.get(client.sessionId); if (!h || !m) return;
      const a = String(m.a); if (['respawn', 'pickup', 'trap', 'boon'].includes(a)) this.sim.act(h, a, m.v | 0);
    });
    this.onMessage('look', (client, m) => { const h = this.byClient.get(client.sessionId); if (h) { h.look = cleanLook(m); if (!h.guest) profiles.save(h.name, h); } });
    this.onMessage('board', client => client.send('board', this.board()));
    this.setSimulationInterval(dt => this.tick(Math.min(dt, 100) / 1000), TICK_MS);
  }

  onJoin(client, options = {}) {
    const name = clean(options.name) || 'Pilot', guest = !!options.guest;
    // Returning pilots keep the skills the server has for them. The browser can't raise them.
    const saved = guest ? null : profiles.get(name);
    const prof = saved || { skills: validateLaunch(options.skills), look: cleanLook(options.look) };
    if (!guest && !saved) profiles.set(name, prof);
    const h = this.sim.addPlayer({ name, guest, skills: prof.skills, look: cleanLook(options.look || prof.look) });
    this.byClient.set(client.sessionId, h);
    client.send('world', this.worldMsg(h));
    statusChanged();
  }

  onLeave(client) {
    const h = this.byClient.get(client.sessionId); if (!h) return;
    if (!h.guest) profiles.save(h.name, h);
    this.sim.removePlayer(h); this.byClient.delete(client.sessionId);
    statusChanged();
  }

  onDispose() { rooms.delete(this); statusChanged(); }

  // The ring layout is rebuilt in the browser from the seed (shared/geo.js), so it is never sent.
  worldMsg(h) { const W = this.sim.W; return { id: h.id, name: h.name, seed: W.seed, t: W.t, wipeAt: W.wipeAt, wiped: !!this.wiped }; }

  board() {
    const W = this.sim.W;
    return { wipe: W.humans.map(h => [h.name, topSkills(h), h.score, h.kills, h.pk, h.isPlayer ? 1 : 0]).sort((a, b) => b[2] - a[2]), all: profiles.top() };
  }

  tick(dt) {
    this.sim.update(dt);
    if (this.wiped) { for (const c of this.clients) { const h = this.byClient.get(c.sessionId); if (h) c.send('world', this.worldMsg(h)); } this.wiped = false; }
    for (const c of this.clients) { const h = this.byClient.get(c.sessionId); if (h) c.send('snap', this.snap(h)); }
    this.events = [];
  }

  snap(me) {
    const W = this.sim.W, near = e => Math.abs(e.x - me.x) < VIEW && Math.abs(e.y - me.y) < VIEW;
    const hs = [], ms = [], ss = [], mn = [], its = [], ev = [];
    for (const o of W.humans) {
      if (o !== me && !near(o)) continue;
      hs.push([o.id, r(o.x), r(o.y), r(o.vx), r(o.vy), f2(o.a), o.dead ? 1 : 0, f2(o.hull / o.maxHull), o.name, o.look, o.isPlayer ? 1 : 0,
        f2(o.thrustV.x), f2(o.thrustV.y), (o.boosting ? 1 : 0) | (o.braking ? 2 : 0) | (o.shielding ? 4 : 0) | (o.pu.reflector > 0 ? 8 : 0), o.gun.type, o.gun.tier]);
    }
    for (const m of W.mobs) if (near(m)) ms.push([m.id, m.type, r(m.x), r(m.y), f2(m.a), f2(m.hp / m.maxHp), f2(Math.max(0, m.wind)), m.boss ? m.name : 0]);
    for (const s of W.shots) if (near(s)) ss.push([r(s.x), r(s.y), r(s.vx), r(s.vy), s.kind, s.team]);
    for (const m of W.mines) if (near(m)) mn.push([m.id, r(m.x), r(m.y), m.arm <= 0 ? 1 : 0, m.from === me ? 1 : 0]);
    for (const it of W.items) if (near(it)) its.push([it.id, it.k, r(it.x), r(it.y), it.k === 'pu' ? it.pu : it.g.type, it.k === 'gun' ? it.g.tier : 0]);
    for (const e of this.events) if (e.h ? e.h === me : e.g || near(e)) ev.push(e.e);
    return {
      t: f2(W.t), h: hs, m: ms, s: ss, n: mn, i: its, e: ev,
      you: { id: me.id, hull: f2(me.hull), maxHull: me.maxHull, shield: f2(me.shield), energy: f2(me.energy), gun: me.gun, pu: me.pu, bn: me.bn,
        score: me.score, kills: me.kills, pk: me.pk, deaths: me.deaths, dead: me.dead ? 1 : 0, kp: me.killProg, kt: me.killsTo, sk: me.skills },
    };
  }
}
