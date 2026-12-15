import { hofClean } from '../shared/scores.js';
// Cloudflare Worker for the Starburn website.
// Serves the built game (static files) and one small API: the server status shown on the main menu.
//   POST /api/status  from the game server, with the shared secret: stores the latest summary in KV.
//   GET  /api/status  from browsers: returns the summary, cached for 30 s so refreshes never pile up.
// Browsers never reach the game server through this, so looking at the menu can't wake it.

const KEY = 'status';
const CACHE_SECONDS = 30;
const STALE_MS = 25 * 60 * 1000; // no word from the server for this long: treat it as asleep
let memo = null; // per-isolate copy, so the cache still works on workers.dev

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname === '/api/status') {
      if (req.method === 'POST') return save(req, env);
      if (req.method === 'GET' || req.method === 'HEAD') return read(url, env, ctx);
      return new Response('Method not allowed', { status: 405 });
    }
    return env.ASSETS.fetch(req);
  },
};

async function save(req, env) {
  const auth = req.headers.get('authorization') || '';
  if (!env.STATUS_SECRET || !(await same(auth, `Bearer ${env.STATUS_SECRET}`))) return new Response('Forbidden', { status: 403 });
  if (!env.STATUS) return new Response('No KV binding', { status: 500 });
  const text = await req.text();
  if (text.length > 8000) return new Response('Too large', { status: 413 });
  let s; try { s = JSON.parse(text); } catch { return new Response('Bad JSON', { status: 400 }); }
  const clean = {
    state: s.state === 'asleep' ? 'asleep' : 'awake',
    rooms: (Array.isArray(s.rooms) ? s.rooms : []).slice(0, 20).map(r => ({
      name: String(r.name || 'Haven Dock').slice(0, 40), players: Math.max(0, r.players | 0), max: Math.max(0, r.max | 0), wipeAt: Number(r.wipeAt) || 0,
    })),
    top: hofClean(s.top),
    at: Date.now(),
  };
  await env.STATUS.put(KEY, JSON.stringify(clean));
  memo = null;
  return new Response(null, { status: 204 });
}

async function read(url, env, ctx) {
  const now = Date.now();
  if (memo && now - memo.made < CACHE_SECONDS * 1000) return respond(memo.body);
  const cache = caches.default, key = new Request(`${url.origin}/api/status`);
  const hit = await cache.match(key);
  if (hit) return hit;
  let s = { state: 'unknown', rooms: [] };
  if (env.STATUS) { try { s = JSON.parse((await env.STATUS.get(KEY)) || 'null') || s; } catch { /* keep unknown */ } }
  if (s.state === 'awake' && s.at && now - s.at > STALE_MS) s = { ...s, state: 'asleep', rooms: [] };
  if (s.state === 'asleep') s.rooms = [];
  const body = JSON.stringify({ ...s, now });
  memo = { body, made: now };
  const res = respond(body);
  ctx.waitUntil(cache.put(key, res.clone()));
  return res;
}

const respond = body => new Response(body, { headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${CACHE_SECONDS}` } });

// Compare secrets without leaking their length or contents through timing.
async function same(a, b) {
  const enc = new TextEncoder(), [x, y] = await Promise.all([a, b].map(v => crypto.subtle.digest('SHA-256', enc.encode(v))));
  return crypto.subtle.timingSafeEqual ? crypto.subtle.timingSafeEqual(x, y) : new Uint8Array(x).every((v, i) => v === new Uint8Array(y)[i]);
}
