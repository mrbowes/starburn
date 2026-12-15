// Controls: keyboard, mouse and game controllers, all feeding the same named actions.
// Players can rebind every action (saved in their own browser). Menus can be driven with a controller.

export const ACTIONS = [
  { id: 'thrust', name: 'Thrust toward the pointer', hold: 1, kbOnly: 1 },
  { id: 'up', name: 'Thrust up', hold: 1, kbOnly: 1 },
  { id: 'down', name: 'Thrust down', hold: 1, kbOnly: 1 },
  { id: 'left', name: 'Thrust left', hold: 1, kbOnly: 1 },
  { id: 'right', name: 'Thrust right', hold: 1, kbOnly: 1 },
  { id: 'fire', name: 'Fire guns', hold: 1 },
  { id: 'shield', name: 'Brace shields (tap to deflect)', hold: 1 },
  { id: 'brake', name: 'Brake', hold: 1 },
  { id: 'boost', name: 'Afterburner', hold: 1 },
  { id: 'trap', name: 'Lay a mine' },
  { id: 'pickup', name: 'Fit a gun module' },
  { id: 'sheet', name: 'Pilot sheet' },
  { id: 'board', name: 'Leaderboard' },
  { id: 'map', name: 'Map' },
];
export const ACT = Object.fromEntries(ACTIONS.map(a => [a.id, a]));

// Mouse aims; hold right-click to burn toward the pointer, or steer with WASD.
const KB_DEFAULT = {
  thrust: ['Mouse2'], up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'], fire: ['Mouse0'], shield: ['KeyF'], brake: ['Space'],
  boost: ['ShiftLeft', 'ShiftRight'], trap: ['KeyE'], pickup: ['KeyG'], sheet: ['KeyI'], board: ['Tab'], map: ['KeyM'],
};
// Standard gamepad layout: 0 A, 1 B, 2 X, 3 Y, 4 LB, 5 RB, 6 LT, 7 RT, 8 View, 9 Menu, 10 L3, 11 R3, 12–15 D-pad up/down/left/right.
// Left stick thrusts, right stick aims.
const PAD_DEFAULT = {
  fire: [7], shield: [6], brake: [0], boost: [4], trap: [2], pickup: [3], sheet: [8], board: [13], map: [14],
};
const START = 9, HOME = 16;
const DEAD = 0.25, AIM_DEAD = 0.3, TRIGGER = 0.35;

const PAD_NAMES = {
  xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'L3', 'R3', 'D-pad ↑', 'D-pad ↓', 'D-pad ←', 'D-pad →', 'Home'],
  ps: ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Share', 'Options', 'L3', 'R3', 'D-pad ↑', 'D-pad ↓', 'D-pad ←', 'D-pad →', 'PS'],
};
const KEY_NAMES = {
  Mouse0: 'Click', Mouse1: 'Middle click', Mouse2: 'Right-click', Mouse3: 'Mouse 4', Mouse4: 'Mouse 5',
  Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'Shift', ControlLeft: 'Ctrl', ControlRight: 'Right Ctrl', AltLeft: 'Alt', AltRight: 'Right Alt',
  MetaLeft: 'Win', MetaRight: 'Right Win', Tab: 'Tab', Enter: 'Enter', Backspace: 'Backspace', CapsLock: 'Caps Lock',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']',
  Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Delete: 'Delete', Insert: 'Insert', Home: 'Home', End: 'End',
  PageUp: 'Page Up', PageDown: 'Page Down',
};
export function keyName(c) {
  if (KEY_NAMES[c]) return KEY_NAMES[c];
  let m;
  if ((m = /^Key([A-Z])$/.exec(c))) return m[1];
  if ((m = /^Digit(\d)$/.exec(c))) return m[1];
  if ((m = /^Numpad(.+)$/.exec(c))) return 'Num ' + m[1];
  return c;
}

const isText = el => el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && /^(text|search|email|password)$/.test(el.type)));
const visible = el => !!el.getClientRects().length && !el.closest('[hidden]');
const NAV_SEL = 'button:not([disabled]), input:not([disabled]):not([type=hidden]), [data-nav]';

export function createInput({ load, save, hooks }) {
  const stored = load() || {};
  const binds = { kb: { ...KB_DEFAULT, ...(stored.kb || {}) }, pad: { ...PAD_DEFAULT, ...(stored.pad || {}) } };
  const persist = () => save({ kb: binds.kb, pad: binds.pad });
  const B = dev => dev === 'pad' ? binds.pad : binds.kb;

  const down = new Set();          // keyboard codes and Mouse<n> currently held
  const mouse = { x: 0, y: 0 };
  let device = 'kb', aimSrc = 'mouse', style = 'xbox', padId = '';
  let pad = null, prevBtn = [];    // the controller in use this frame and last frame's buttons
  let capture = null;              // waiting for a new binding: { dev, cb }
  const navRep = { dir: null, t: 0 };
  let swallow = null;              // the click or context menu that follows a captured mouse button
  const eat = type => e => { if (swallow === type) { swallow = null; e.preventDefault(); e.stopImmediatePropagation(); } };
  addEventListener('click', eat('click'), true);
  addEventListener('contextmenu', eat('contextmenu'), true);

  function setDevice(d) { if (d === device) return; device = d; hooks.onDevice?.(d); }

  // ----- keyboard and mouse -----
  addEventListener('keydown', e => {
    if (capture && capture.dev === 'kb') {
      e.preventDefault(); e.stopImmediatePropagation();
      const c = capture; capture = null; c.cb(e.code === 'Escape' ? null : e.code); return;
    }
    if (isText(e.target)) return;
    setDevice('kb');
    down.add(e.code);
    if (hooks.onKeyDown(e)) return;  // the game handled it (menus, boon picks) or isn't playing
    if (e.repeat) return;
    for (const a of actionsFor('kb', e.code)) { e.preventDefault(); if (!ACT[a].hold) hooks.onPress(a, 'kb'); }
  }, true);
  addEventListener('keyup', e => { down.delete(e.code); if (e.key === 'Shift') { down.delete('ShiftLeft'); down.delete('ShiftRight'); } });
  addEventListener('blur', () => down.clear());
  addEventListener('mousemove', e => {
    const moved = Math.abs(e.clientX - mouse.x) + Math.abs(e.clientY - mouse.y);
    mouse.x = e.clientX; mouse.y = e.clientY;
    if (moved > 6) { aimSrc = 'mouse'; setDevice('kb'); }
  });
  addEventListener('mousedown', e => {
    if (capture && capture.dev === 'kb') {
      e.preventDefault(); e.stopImmediatePropagation();
      const c = capture; capture = null; swallow = e.button === 0 ? 'click' : e.button === 2 ? 'contextmenu' : null; c.cb('Mouse' + e.button); return;
    }
    setDevice('kb'); aimSrc = 'mouse';
    if (!hooks.canvasTarget(e.target)) return;
    down.add('Mouse' + e.button);
    if (hooks.playing()) for (const a of actionsFor('kb', 'Mouse' + e.button)) if (!ACT[a].hold) hooks.onPress(a, 'kb');
  }, true);
  addEventListener('mouseup', e => down.delete('Mouse' + e.button));
  addEventListener('contextmenu', e => { if (capture || hooks.canvasTarget(e.target)) e.preventDefault(); }, true);

  function actionsFor(dev, code) { const out = []; const b = B(dev); for (const a in b) if (b[a].includes(code)) out.push(a); return out; }

  // ----- controller -----
  addEventListener('gamepadconnected', e => { hooks.onPadChange?.(); });
  addEventListener('gamepaddisconnected', () => { pad = null; hooks.onPadChange?.(); if (device === 'pad') setDevice('kb'); });
  const getPad = () => { const list = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : []; return list.find(p => p.connected) || null; };
  const pressed = (p, i) => { const b = p?.buttons[i]; return !!b && (b.pressed || b.value > TRIGGER); };
  const stick = (p, i) => { if (!p) return { x: 0, y: 0, m: 0 }; const x = p.axes[i] || 0, y = p.axes[i + 1] || 0, m = Math.hypot(x, y); return { x, y, m }; };

  function poll(dt) {
    pad = getPad();
    if (!pad) { prevBtn = []; return; }
    if (pad.id !== padId) { padId = pad.id; style = /054c|playstation|dualsense|dualshock/i.test(pad.id) ? 'ps' : 'xbox'; hooks.onPadChange?.(); }
    const now = pad.buttons.map((_, i) => pressed(pad, i));
    const edge = i => now[i] && !prevBtn[i];
    const L = stick(pad, 0), R = stick(pad, 2);
    if (now.some((v, i) => v && !prevBtn[i]) || L.m > .5 || R.m > .5) setDevice('pad');
    if (R.m > AIM_DEAD) aimSrc = 'pad';

    if (capture && capture.dev === 'pad') {
      if (!capture.armed) { if (!now.some(Boolean)) capture.armed = true; }
      else for (let i = 0; i < now.length; i++) if (edge(i)) {
        if (i === HOME) continue;
        const c = capture; capture = null; c.cb(i === START ? null : i); break;
      }
      prevBtn = now; return;
    }

    const root = hooks.navRoot();
    if (root) navigate(root, now, edge, L, R, dt);
    else if (hooks.playing()) {
      if (edge(START)) hooks.onStart();
      for (const a in binds.pad) if (!ACT[a].hold && binds.pad[a].some(edge)) hooks.onPress(a, 'pad');
    }
    prevBtn = now;
  }

  // ----- menus with a controller -----
  function navigate(root, now, edge, L, R, dt) {
    if (device !== 'pad') return; // the mouse or keyboard is driving the menus
    if (edge(START)) { hooks.onStart(); return; }
    if (edge(1)) { hooks.onBack(root); return; }
    const items = [...root.querySelectorAll(NAV_SEL)].filter(visible);
    if (!items.length) return;
    let dir = null;
    if (now[12] || L.y < -.5) dir = 'up'; else if (now[13] || L.y > .5) dir = 'down';
    else if (now[14] || L.x < -.5) dir = 'left'; else if (now[15] || L.x > .5) dir = 'right';
    let cur = document.activeElement;
    if (!items.includes(cur)) { cur = (lastKey && items.find(el => el.matches(lastKey))) || items.find(el => el.dataset.autofocus != null) || items[0]; focus(cur); navRep.dir = dir; navRep.t = .38; return; }
    if (edge(0)) {
      if (isText(cur)) hooks.onTextField?.(cur);
      else cur.click();
      return;
    }
    if (edge(4) || edge(5)) { const tabs = cur.closest('.tabs, .seg'); if (tabs) { const bs = [...tabs.querySelectorAll('button')]; const i = bs.indexOf(cur); const n = bs[i + (edge(5) ? 1 : -1)]; if (n) { focus(n); n.click(); } } }
    // D-pad or left stick, repeating while held
    if (dir !== navRep.dir) { navRep.dir = dir; navRep.t = .38; if (dir) step(root, items, cur, dir); }
    else if (dir) { navRep.t -= dt; if (navRep.t <= 0) { navRep.t = .1; step(root, items, cur, dir); } }
    // right stick scrolls long screens
    if (Math.abs(R.y) > AIM_DEAD) { const sc = scrollParent(cur) || root; sc.scrollTop += R.y * dt * 700; }
  }
  function scrollParent(el) { for (let e = el?.parentElement; e; e = e.parentElement) if (e.scrollHeight > e.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(e).overflowY)) return e; return null; }
  // Menus re-render their buttons; remember what was focused so focus can come back to its replacement.
  let lastKey = null;
  const keyOf = el => { if (el.id) return '#' + CSS.escape(el.id); for (const a of el.attributes) if (a.name.startsWith('data-') && a.name !== 'data-autofocus') return `[${a.name}="${CSS.escape(a.value)}"]`; return null; };
  function focus(el) { lastKey = keyOf(el); el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  function step(root, items, cur, dir) {
    if (cur.type === 'range' && (dir === 'left' || dir === 'right')) {
      cur.value = +cur.value + (dir === 'right' ? 1 : -1) * (+cur.step || 1);
      cur.dispatchEvent(new Event('input', { bubbles: true })); return;
    }
    const r = cur.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let best = null, bs = Infinity;
    for (const el of items) {
      if (el === cur) continue;
      const q = el.getBoundingClientRect(), ex = q.left + q.width / 2, ey = q.top + q.height / 2;
      let main, side, overlap;
      if (dir === 'down') { main = q.top - r.bottom; side = Math.abs(ex - cx); overlap = q.left < r.right && q.right > r.left; }
      else if (dir === 'up') { main = r.top - q.bottom; side = Math.abs(ex - cx); overlap = q.left < r.right && q.right > r.left; }
      else if (dir === 'right') { main = q.left - r.right; side = Math.abs(ey - cy); overlap = q.top < r.bottom && q.bottom > r.top; }
      else { main = r.left - q.right; side = Math.abs(ey - cy); overlap = q.top < r.bottom && q.bottom > r.top; }
      if (main < -4) continue;
      const score = Math.max(0, main) + (overlap ? side * .3 : side * 2.5 + 40);
      if (score < bs) { bs = score; best = el; }
    }
    if (best) focus(best);
  }

  return {
    binds, ACTIONS, mouse,
    get device() { return device; }, get aimSrc() { return aimSrc; }, get style() { return style; },
    get padName() { const p = getPad(); return p ? p.id.replace(/\s*\(.*?Vendor.*\)\s*/i, '').trim() : ''; },
    poll,
    held(a) {
      if ((B('kb')[a] || []).some(c => down.has(c))) return true;
      return !!pad && (binds.pad[a] || []).some(i => pressed(pad, i));
    },
    stickL: () => { const s = stick(pad, 0); return s.m > DEAD ? s : null; },
    stickR: () => { const s = stick(pad, 2); return s.m > AIM_DEAD ? s : null; },
    release() { down.clear(); },
    // Display name of what an action is bound to, for the device in use (or a given one).
    label(a, dev = device, short = false) {
      if (dev === 'pad') { const i = (binds.pad[a] || [])[0]; const n = i == null ? '—' : PAD_NAMES[style][i] || 'Button ' + i; return short ? n.replace('D-pad ', 'D') : n; }
      const c = (B('kb')[a] || [])[0]; return c ? keyName(c) : '—';
    },
    labels(a, dev) {
      if (dev === 'pad') return (binds.pad[a] || []).map(i => PAD_NAMES[style][i] || 'Button ' + i);
      return [...new Set((B('kb')[a] || []).map(keyName))];
    },
    padButtonName: i => PAD_NAMES[style][i],
    // Wait for the next key, mouse button or controller button and bind it. Returns what it swapped with, if anything.
    rebind(dev, a, done) {
      capture = { dev, cb: code => {
        if (code == null) { done(null); return; }
        let swapped = null;
        const b = B(dev);
        for (const o in b) if (o !== a && b[o].includes(code)) {
          const old = b[a] || [];
          b[o] = b[o].filter(c => c !== code);
          if (!b[o].length && old.length) b[o] = [old[0]];
          swapped = o;
        }
        b[a] = [code]; persist(); done(swapped);
      } };
    },
    cancelRebind() { capture = null; },
    get rebinding() { return !!capture; },
    reset(dev) { const b = B(dev); Object.keys(b).forEach(k => delete b[k]); Object.assign(b, dev === 'pad' ? PAD_DEFAULT : KB_DEFAULT); persist(); },
    rumble(strong, weak, ms) {
      const p = getPad(); const v = p?.vibrationActuator;
      if (!v || device !== 'pad') return;
      try { v.playEffect('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }); } catch (e) {}
    },
  };
}
