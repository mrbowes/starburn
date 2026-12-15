// Scoring and the leaderboard. See docs/GAME_RULES.md, "Score and leaderboard".
import { SKILLS } from './constants.js';

// Points for each alien in the 50 ring. Tougher aliens are worth more.
export const MOB_POINTS = { drone: 10, mite: 5, scav: 15, spitter: 15, jelly: 25, lancer: 30, hulk: 45, brood: 60, swarmer: 8, hivelord: 50, wraith: 70, watcher: 120 };
export const RING_POINTS = [1, 1.5, 2, 3, 4.5, 6];   // 50, 60, 70, 80, 90, 100 ring
export const BOSS_POINTS = 5;
export const PK_PER_SKILL = 5;                       // shooting down a pilot: 5 points per skill point they have
export const HOF_SIZE = 10;

export const mobPoints = m => Math.round((MOB_POINTS[m.type] || 10) * (RING_POINTS[m.z] || 1) * (m.boss ? BOSS_POINTS : 1));
export const skillTotal = h => SKILLS.reduce((a, s) => a + (h.skills[s] || 0), 0);
export const pkPoints = (victim, times = 0) => Math.max(1, Math.round(skillTotal(victim) * PK_PER_SKILL * Math.max(1 / 8, .5 ** times)));
export const topThree = h => SKILLS.slice().sort((a, b) => h.skills[b] - h.skills[a]).slice(0, 3).map(s => [s, Math.floor(h.skills[s])]);

// One entry per pilot per wipe, best score first, top 10 kept: { n, w, s, k, at }.
export function hofRecord(list, h, wipe) {
  let e = list.find(x => x.n === h.name && x.w === wipe);
  if (!e) {
    if (list.length >= HOF_SIZE && h.score <= list[list.length - 1].s) return 0;
    e = { n: h.name, w: wipe, s: 0, k: [], at: 0 }; list.push(e);
  }
  e.s = h.score; e.k = topThree(h); e.at = Date.now();
  list.sort((a, b) => b.s - a.s || a.at - b.at);
  list.length = Math.min(list.length, HOF_SIZE);
  return list.indexOf(e) + 1;
}
export function hofClean(list) {
  if (!Array.isArray(list)) return [];
  return list.filter(e => e && typeof e.n === 'string' && Number.isFinite(e.s) && Array.isArray(e.k))
    .map(e => ({ n: e.n.slice(0, 20), w: String(e.w || ''), s: Math.max(0, Math.round(e.s)), k: e.k.filter(k => Array.isArray(k) && SKILLS.includes(k[0])).slice(0, 3).map(k => [k[0], Math.floor(+k[1] || 0)]), at: +e.at || 0 }))
    .sort((a, b) => b.s - a.s || a.at - b.at)
    .filter((e, i, all) => all.findIndex(o => o.n === e.n && o.w === e.w) === i)
    .slice(0, HOF_SIZE);
}
