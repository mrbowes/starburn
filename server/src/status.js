// Pushes a small "who's online" summary to the website (Cloudflare) so the main menu can show it
// without ever calling this server. Players browsing the menu therefore never wake the server up.
//
// Cloudflare's free KV storage allows about 1,000 writes a day, so pushes are rationed:
// right away when the server wakes or goes to sleep, otherwise at most every 90 s when the
// player count changes, plus a heartbeat every 10 minutes.
const URL = process.env.STATUS_URL;
const SECRET = process.env.STATUS_SECRET;
const MIN_GAP = 90_000, HEARTBEAT = 600_000;

import { profiles } from './profiles.js';

export const rooms = new Set();
let lastAt = 0, lastBody = '', dirty = false, timer = null;

function summary(state) {
  return {
    state,
    rooms: [...rooms].map(r => ({
      name: r.metadata?.name || 'Haven Dock',
      players: r.clients.length,
      max: r.maxClients,
      wipeAt: Math.round((Date.now() + (r.sim.W.wipeAt - r.sim.W.t) * 1000) / 10000) * 10000,
    })),
    top: profiles.top(),
  };
}

async function push(state = 'awake', force = false) {
  if (!URL || !SECRET) return;
  const body = JSON.stringify(summary(state));
  dirty = false;
  if (!force && body === lastBody) return; // nothing new to say
  lastAt = Date.now(); lastBody = body;
  try {
    const res = await fetch(URL, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${SECRET}` }, body, signal: AbortSignal.timeout(5000) });
    if (!res.ok) console.warn(`status push: HTTP ${res.status}`);
  } catch (e) { console.warn(`status push failed: ${e.message}`); }
}

// A player joined or left, or a world wiped.
let lastPlayers = 0;
export function statusChanged() {
  dirty = true;
  // Someone arriving in an empty dock, or the last one leaving, is worth saying at once.
  const n = [...rooms].reduce((a, r) => a + r.clients.length, 0);
  if ((n > 0) !== (lastPlayers > 0) && timer) { lastPlayers = n; push('awake'); } else lastPlayers = n;
}

export async function startStatus() {
  if (!URL || !SECRET) { console.log('Status push off (set STATUS_URL and STATUS_SECRET to turn it on).'); return; }
  // The leaderboard lives in memory here, so pick it back up from the website after a restart.
  try {
    const res = await fetch(URL, { signal: AbortSignal.timeout(5000) });
    if (res.ok) { const s = await res.json(); profiles.seed(s.top); }
  } catch (e) { console.warn(`leaderboard restore failed: ${e.message}`); }
  push('awake', true);
  timer = setInterval(() => {
    const since = Date.now() - lastAt;
    if (dirty && since >= MIN_GAP) push('awake');
    else if (since >= HEARTBEAT) push('awake', true);
  }, 15_000);
  timer.unref?.();
}

// Called as Fly stops the machine, so the menu shows "asleep" straight away.
export async function stopStatus() { clearInterval(timer); rooms.clear(); await push('asleep', true); }
