// Browser shell: input, the frame loop, and wiring game events to sound and
// visuals. All rules live in core.js.
import { W, STAGES, LAST } from './assets.js';
import { createGame } from './core.js';
import { createRenderer } from './render.js';
import { AudioEngine } from './audio.js';
import { setupAbout } from './about.js';

const $ = (id) => document.getElementById(id);
const canvas = $('game'), screen = $('screen'), win = $('win');
const params = new URLSearchParams(location.search);
const STEP = 1 / 120, HI_KEY = 'brickmas.hi';

let hi = 0, drawMs = 0;
try { hi = Number(localStorage.getItem(HI_KEY)) || 0; } catch { /* private mode */ }

const game = createGame({ hi, seed: Number(params.get('seed')) || (Date.now() & 0xffff), autopilot: params.has('demo') });
const s = game.s;
const audio = new AudioEngine();
const renderer = createRenderer(canvas);

let mode = 'title', paused = false, last = 0, acc = 0, loading = 1.3, lastBorder = '', savedHi = hi;
let steerId = null, touch = false; // the finger that moves the bat; whether this is a touch device
const reduced = () => $('reduced').checked;

function saveHi() {
  if (s.hi <= savedHi) return;
  savedHi = s.hi;
  try { localStorage.setItem(HI_KEY, String(s.hi)); } catch { /* ignore */ }
}

/**
 * The giant error window is a rarity: it turns up on one visit to the desktop
 * stage out of every five to ten, tracked across sessions. `?popup=1` forces it.
 */
function rollPopup() {
  if (params.has('popup')) return true;
  const fresh = () => 5 + Math.floor(Math.random() * 6);
  let st = null;
  try { st = JSON.parse(localStorage.getItem('brickmas.popup')); } catch { /* ignore */ }
  if (!st || !(st.at >= 5 && st.at <= 10)) st = { n: 0, at: fresh() };
  st.n++;
  const hit = st.n >= st.at;
  if (hit) st = { n: 0, at: fresh() };
  try { localStorage.setItem('brickmas.popup', JSON.stringify(st)); } catch { /* ignore */ }
  return hit;
}

const about = setupAbout({ onOpen: () => togglePause(true), onChange: () => setStatus() });

function setStatus() {
  $('fire').hidden = !(touch && mode === 'play' && !paused && s.stage === 5);
  $('install').hidden = !(mode === 'title' && about.canInstall()); // never reflow the page mid-game
  $('status').textContent = mode === 'title' ? 'Ready' : paused ? 'Paused' : STAGES[s.stage].name;
  $('pause').textContent = paused ? 'Resume' : 'Pause';
}

function start(stage = Number($('mode').value)) {
  game.start(stage);
  renderer.reset();
  mode = 'play'; paused = false; acc = 0; loading = stage === 0 ? 0.9 : 0;
  audio.init().then(() => {
    audio.setStage(stage, true);
    if (stage === 0) audio.jingle();
  }).catch(() => {});
  setStatus();
  canvas.focus({ preventScroll: true });
}

function toTitle() {
  saveHi();
  s.running = false; mode = 'title'; paused = false;
  audio.setStage(0, true);
  game.start(0); s.running = false; renderer.reset();
  setStatus();
}

function togglePause(force) {
  if (mode !== 'play') return;
  const want = force ?? !paused;
  if (want === paused) return;
  paused = want;
  if (paused) { audio.suspend(); saveHi(); game.setDir(0); keys.clear(); }
  else audio.init().catch(() => {});
  setStatus();
}

function toggleMute() {
  audio.setMuted(!audio.muted);
  $('mute').textContent = audio.muted ? 'Sound: off' : 'Sound: on';
}

function fullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else win.requestFullscreen?.().catch(() => {});
}

function primary() { // space / tap / click
  if (mode === 'title') start();
  else if (paused) togglePause(false);
  else if (!game.launch()) game.fire();
}

// ---- events from the simulation --------------------------------------
function dispatch(events) {
  for (const e of events) {
    switch (e.type) {
      case 'brick': audio.brick(s.stage, e.combo, e.dead); break;
      case 'paddle': audio.paddle(s.stage); break;
      case 'wall': audio.wall(s.stage); break;
      case 'launch': audio.launch(s.stage); if (params.has('danmaku')) game.give('D'); break;
      case 'shot': audio.shot(); break;
      case 'danmaku': audio.danmaku(e.n); break;
      case 'lost': audio.lost(s.stage); saveHi(); break;
      case 'power': audio.power(e.kind); break;
      case 'invader': audio.invader(); break;
      case 'invstep': audio.march(e.n); break;
      case 'bauble': audio.bauble(); break;
      case 'glitch': case 'surprise': audio.glitch(); break;
      case 'clear': case 'finale': audio.clear(); saveHi(); break;
      case 'stage': audio.setStage(e.n); setStatus(); if (e.n === 4) s.special = rollPopup(); break;
      case 'popup': if (e.dead) audio.clear(); else audio.error(); break;
    }
  }
  renderer.handle(events, s, reduced());
  events.length = 0;
}

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000 || 0);
  last = now;
  if (mode === 'play' && !paused) {
    acc += dt;
    let n = 0;
    while (acc >= STEP && n++ < 8) { game.update(STEP); acc -= STEP; }
    // Queue the next stage's music one bar early so the fill lands on the change.
    if (s.stage < LAST && STAGES[s.stage + 1].at - s.clock < 1.9) audio.setStage(s.stage + 1);
    dispatch(s.events);
  }
  if (loading > 0) loading -= dt;
  const view = { mode, reduced: reduced(), pulse: reduced() ? 0 : audio.pulse(), hi: s.hi, frozen: paused, loading };
  const t0 = performance.now();
  renderer.draw(s, view, dt);
  drawMs += (performance.now() - t0 - drawMs) * 0.05;
  const b = renderer.border(s, view);
  if (b !== lastBorder) { screen.style.background = b; lastBorder = b; }
  requestAnimationFrame(frame);
}

// ---- input ------------------------------------------------------------
const keys = new Set();
const isControl = (el) => ['BUTTON', 'SELECT', 'INPUT'].includes(el?.tagName);
function syncDir() {
  const l = keys.has('ArrowLeft') || keys.has('a'), r = keys.has('ArrowRight') || keys.has('d');
  game.setDir(l === r ? (keys.lastDir && l ? keys.lastDir : 0) : l ? -1 : 1);
}
function pointerX(e) {
  const r = canvas.getBoundingClientRect();
  return (e.clientX - r.left) * W / r.width;
}
// The first finger down steers. Any other finger, on the screen or on the FIRE
// button, only shoots: it must never drag the bat away from the first one.
const isSteering = (e) => e.pointerType !== 'touch' || e.pointerId === steerId;
canvas.addEventListener('pointermove', (e) => { if (mode === 'play' && !paused && isSteering(e)) game.setPaddleX(pointerX(e)); });
canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  canvas.setPointerCapture?.(e.pointerId);
  const second = e.pointerType === 'touch' && steerId !== null;
  if (e.pointerType === 'touch' && !second) steerId = e.pointerId;
  if (mode === 'play' && !paused && !second) game.setPaddleX(pointerX(e));
  if (e.pointerType === 'touch' && !second && mode === 'play' && !paused) game.launch();
  else primary();
});
for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, (e) => { if (e.pointerId === steerId) steerId = null; });
window.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch' && !touch) { touch = true; setStatus(); } }, true);
$('fire').addEventListener('pointerdown', (e) => { e.preventDefault(); primary(); });
$('fire').addEventListener('contextmenu', (e) => e.preventDefault()); // long press
window.addEventListener('keydown', (e) => {
  if (about.isOpen()) return;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (isControl(e.target) && (k === ' ' || k === 'Enter' || k.startsWith('Arrow'))) return;
  if ([' ', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(k)) e.preventDefault();
  if (e.repeat) return;
  keys.add(k);
  if (k === 'ArrowLeft' || k === 'a') keys.lastDir = -1;
  if (k === 'ArrowRight' || k === 'd') keys.lastDir = 1;
  syncDir();
  if (k === ' ' || k === 'Enter' || k === 'ArrowUp') primary();
  else if (k === 'p' || k === 'Escape') togglePause();
  else if (k === 'm') toggleMute();
  else if (k === 'f') fullscreen();
  else if (k === 'r') toTitle();
});
window.addEventListener('keyup', (e) => { keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key); syncDir(); });
window.addEventListener('blur', () => { keys.clear(); game.setDir(0); togglePause(true); });
document.addEventListener('visibilitychange', () => { if (document.hidden) togglePause(true); });
window.addEventListener('pagehide', saveHi);

$('pause').onclick = () => togglePause();
$('mute').onclick = toggleMute;
$('restart').onclick = toTitle;
$('full').onclick = fullscreen;
$('tb-min').onclick = () => togglePause();
$('tb-max').onclick = fullscreen;
$('tb-close').onclick = () => { if (game.egg()) audio.glitch(); };
$('reduced').checked = matchMedia('(prefers-reduced-motion: reduce)').matches || params.get('fx') === '0';
for (const el of document.querySelectorAll('button')) el.addEventListener('click', () => el.blur());

if (params.has('mute')) toggleMute();
game.start(0); s.running = false;
setStatus();
if (params.has('demo')) start(Number(params.get('stage')) || 0);
requestAnimationFrame(frame);
navigator.serviceWorker?.register('sw.js').catch(() => {}); // offline play and installability

// Hook for automated tests and README captures.
window.__brickmas = {
  game, audio, start, togglePause,
  get mode() { return mode; }, get paused() { return paused; }, get drawMs() { return drawMs; },
  /** Run the simulation ahead without rendering (used by tests). */
  skip(seconds) { for (let i = 0; i < seconds * 120; i++) { game.update(STEP); s.events.length = 0; } },
};
