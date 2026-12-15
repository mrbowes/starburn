// Pilot store for the proof of concept: kept in memory, so it resets when the server restarts.
// The next step swaps this for a database (same methods), written only by the server.
import { hofRecord, hofClean } from '../../shared/scores.js';

const store = new Map();   // name -> { skills, look }
let hof = [];              // the leaderboard: top 10 scores in any wipe

export const profiles = {
  get(name) { const p = store.get(name); return p ? structuredClone(p) : null; },
  set(name, p) { store.set(name, structuredClone(p)); },
  save(name, h) { store.set(name, { skills: { ...h.skills }, look: { ...h.look } }); },
  score(h, wipe) { return hofRecord(hof, h, wipe); },
  top() { return hofClean(hof); },
  // Restore a saved leaderboard, merged with anything scored since this server started.
  seed(list) { hof = hofClean([...hofClean(list), ...hof]); },
};
