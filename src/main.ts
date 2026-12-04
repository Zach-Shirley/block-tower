import './style.css';
import { DIFFS, DIFF_CFG, Tower, type Diff, type Event } from './game';
import { getPrefs, setMusic, setPlaying, setSfx, sfx, unlock } from './audio';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const cv = $<HTMLCanvasElement>('scene');
const g = cv.getContext('2d')!;
const bestOf = (d: Diff) => Number(localStorage.getItem(`block-tower.best.${d}`) || 0);
const setBest = (d: Diff, v: number) => localStorage.setItem(`block-tower.best.${d}`, String(v));
let diff: Diff = (localStorage.getItem('block-tower.diff') as Diff) || 'normal';
if (!DIFFS.includes(diff)) diff = 'normal';

let tower = new Tower(diff, 3);
let demo = true;
let state: 'menu' | 'play' | 'paused' | 'over' = 'menu';
let last = performance.now(), acc = 0, clock = 0, shake = 0;
let camY = -1.4;            // world y at the bottom of the screen
let W = 0, H = 0, K = 60, dpr = 1;
const TOP = 58;             // HUD room
const pops: { x: number; y: number; text: string; t: number }[] = [];
let demoNext = 0;

function resize() {
  dpr = Math.min(2, devicePixelRatio || 1);
  W = innerWidth; H = innerHeight;
  cv.width = W * dpr; cv.height = H * dpr;
  cv.style.width = `${W}px`; cv.style.height = `${H}px`;
  K = Math.min(W / 8, (H - TOP) / 9.5);
}
addEventListener('resize', resize); resize();
const X = (x: number) => W / 2 + x * K;
const Y = (y: number) => H - (y - camY) * K;

// ---------- drawing ----------
const BLOCK_COLORS = ['#e8564f', '#f2a23a', '#f5d547', '#58c27d', '#4d9de0', '#9a6ad6'];
const DARKER = ['#a83a35', '#b5761f', '#b89a26', '#3a8a57', '#3170a8', '#6c4aa0'];
type RGB = [number, number, number];
const mix = (a: RGB, b: RGB, t: number): RGB => [0, 1, 2].map(i => a[i] + (b[i] - a[i]) * Math.max(0, Math.min(1, t))) as RGB;
const css = (c: RGB) => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
function sky() {
  // the sky darkens from day to sunset to night as the view climbs
  const h = camY + (H - TOP) / K / 2;
  const t1 = h / 12, t2 = (h - 12) / 12;
  const top = h < 12 ? mix([90, 166, 214], [70, 80, 160], t1) : mix([70, 80, 160], [16, 18, 50], t2);
  const bot = h < 12 ? mix([190, 228, 246], [255, 170, 120], t1) : mix([255, 170, 120], [50, 40, 90], t2);
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, css(top)); grad.addColorStop(1, css(bot));
  g.fillStyle = grad; g.fillRect(0, 0, W, H);
  if (h > 14) { // stars
    const a = Math.min(1, (h - 14) / 8);
    for (let i = 0; i < 80; i++) { g.fillStyle = `rgba(255,255,255,${a * (0.3 + 0.4 * Math.abs(Math.sin(clock + i)))})`; g.fillRect(((i * 7919) % 1000) / 1000 * W, ((i * 104729) % 1000) / 1000 * H, 2, 2); }
  }
  // drifting clouds at fixed world heights
  for (let i = 0; i < 8; i++) {
    const wy = 3 + i * 4.3, sy = Y(wy);
    if (sy < -60 || sy > H + 60) continue;
    const sx = ((i * 263 + clock * (8 + i * 2)) % (W + 300)) - 150;
    g.fillStyle = `rgba(255,255,255,${h > 16 ? 0.12 : 0.55})`;
    for (const [dx, dy, r] of [[0, 0, 26], [24, -10, 22], [48, 0, 24], [22, 6, 24]]) { g.beginPath(); g.arc(sx + dx, sy + dy, r, 0, 7); g.fill(); }
  }
}
function drawBlock(corners: { x: number; y: number }[], color: number, alpha = 1) {
  g.globalAlpha = alpha;
  g.beginPath(); corners.forEach((c, i) => i ? g.lineTo(X(c.x), Y(c.y)) : g.moveTo(X(c.x), Y(c.y))); g.closePath();
  g.fillStyle = BLOCK_COLORS[color]; g.fill();
  g.lineWidth = Math.max(2, K * 0.04); g.strokeStyle = DARKER[color]; g.stroke();
  // a lighter inset panel, like a painted toy block
  const cx = corners.reduce((s, c) => s + c.x, 0) / 4, cy = corners.reduce((s, c) => s + c.y, 0) / 4;
  g.beginPath(); corners.forEach((c, i) => { const px = cx + (c.x - cx) * 0.7, py = cy + (c.y - cy) * 0.7; i ? g.lineTo(X(px), Y(py)) : g.moveTo(X(px), Y(py)); }); g.closePath();
  g.fillStyle = 'rgba(255,255,255,0.18)'; g.fill();
  g.globalAlpha = 1;
}
function rectCorners(cx: number, cy: number, w: number, h: number) { return [{ x: cx - w / 2, y: cy - h / 2 }, { x: cx + w / 2, y: cy - h / 2 }, { x: cx + w / 2, y: cy + h / 2 }, { x: cx - w / 2, y: cy + h / 2 }]; }
function draw() {
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  sky();
  g.save();
  if (shake > 0) g.translate((Math.random() - 0.5) * 8 * shake, 0);
  // ground and platform
  const pw = tower.cfg.platform;
  g.fillStyle = '#6cbf5c'; g.fillRect(0, Y(-1.0), W, H);
  g.fillStyle = '#5aa84c'; for (let i = 0; i < 30; i++) g.fillRect(((i * 97) % 100) / 100 * W, Y(-1.0) + 6 + (i % 3) * 8, 14, 3);
  g.fillStyle = '#8a5a3a'; g.fillRect(X(-pw / 2), Y(0), pw * K, K * 1.0);
  g.fillStyle = '#a8724a'; g.fillRect(X(-pw / 2), Y(0), pw * K, K * 0.18);
  g.fillStyle = '#6a4228'; g.fillRect(X(-pw / 2) + K * 0.2, Y(-0.18), K * 0.25, K * 0.82); g.fillRect(X(pw / 2) - K * 0.45, Y(-0.18), K * 0.25, K * 0.82);
  // height marks
  g.font = `800 ${Math.max(11, K * 0.2)}px ui-rounded, system-ui, sans-serif`; g.textAlign = 'right';
  for (let m = 2; m < 80; m += 2) {
    const sy = Y(m); if (sy < TOP - 10 || sy > H) continue;
    g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(W - 46, sy, 34, 2);
    g.fillText(`${m} m`, W - 50, sy + 4);
  }
  if (tower.best > 0.3 && !demo) {
    const sy = Y(tower.best);
    g.strokeStyle = 'rgba(255,214,90,0.85)'; g.setLineDash([8, 6]); g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, sy); g.lineTo(W, sy); g.stroke(); g.setLineDash([]);
  }
  // blocks
  for (const b of tower.blocks) drawBlock(b.corners(), b.tag);
  // crane
  const cy = tower.craneY;
  g.fillStyle = '#3b3f58'; g.fillRect(0, Y(cy + 0.55), W, Math.max(4, K * 0.08));
  const cx = X(tower.craneX);
  g.fillStyle = '#ffcc3a'; g.beginPath(); g.roundRect(cx - K * 0.35, Y(cy + 0.62), K * 0.7, K * 0.3, 6); g.fill();
  g.strokeStyle = '#3b3f58'; g.lineWidth = 3; g.beginPath(); g.moveTo(cx, Y(cy + 0.35)); g.lineTo(cx, Y(cy - 0.3)); g.stroke();
  if (!tower.over) {
    const s = tower.currentSize(), ready = tower.ready;
    const by = cy - 0.35 - s.h / 2;
    // drop guide
    if (ready && !demo) { g.strokeStyle = 'rgba(255,255,255,0.35)'; g.setLineDash([4, 8]); g.beginPath(); g.moveTo(cx, Y(by - s.h / 2)); g.lineTo(cx, Y(tower.height)); g.stroke(); g.setLineDash([]); }
    drawBlock(rectCorners(tower.craneX, by, s.w, s.h), tower.current.color, ready ? 1 : 0.35);
    // claws
    g.fillStyle = '#3b3f58'; g.fillRect(X(tower.craneX - s.w / 2) - 4, Y(by + s.h / 2) - 2, 6, K * 0.2); g.fillRect(X(tower.craneX + s.w / 2) - 2, Y(by + s.h / 2) - 2, 6, K * 0.2);
  }
  g.restore();
  // next block preview
  if (!demo) {
    const n = tower.next, sc = Math.min(22, 60 / Math.max(n.w, n.h));
    g.fillStyle = 'rgba(30,40,70,0.5)'; g.beginPath(); g.roundRect(10, TOP + 4, 74, 66, 14); g.fill();
    g.fillStyle = '#fff'; g.font = '800 11px ui-rounded, system-ui, sans-serif'; g.textAlign = 'center'; g.fillText('NEXT', 47, TOP + 18);
    g.fillStyle = BLOCK_COLORS[n.color]; g.strokeStyle = DARKER[n.color]; g.lineWidth = 2;
    g.beginPath(); g.rect(47 - n.w * sc / 2, TOP + 44 - n.h * sc / 2, n.w * sc, n.h * sc); g.fill(); g.stroke();
  }
  g.font = `900 ${Math.max(16, K * 0.32)}px ui-rounded, system-ui, sans-serif`; g.textAlign = 'center';
  for (const p of pops) { g.globalAlpha = Math.max(0, 1 - p.t / 1.2); g.fillStyle = '#fff'; g.strokeStyle = 'rgba(30,40,70,0.6)'; g.lineWidth = 4; const yy = Y(p.y) - p.t * 30; g.strokeText(p.text, X(p.x), yy); g.fillText(p.text, X(p.x), yy); }
  g.globalAlpha = 1;
}

// ---------- loop ----------
const STEP = 1 / 60;
function frame(now: number) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
  clock += dt;
  if (state === 'play' || state === 'menu' || state === 'over') {
    acc += dt;
    let n = 0;
    while (acc >= STEP && n < 4) { if (demo) demoBot(); tower.step(STEP); acc -= STEP; n++; handle(tower.drainEvents()); }
    if (n >= 4) acc = 0;
    if (demo && (tower.over || tower.dropped > 22)) tower = new Tower('easy', (Math.random() * 1e9) | 0);
  }
  // camera keeps the crane near the top of the view
  const viewH = (H - TOP) / K;
  const target = Math.max(-1.4, tower.craneY + 1.1 - viewH);
  camY += (target - camY) * Math.min(1, dt * 2.5);
  shake = Math.max(0, shake - dt * 3);
  for (const p of pops) p.t += dt;
  while (pops.length && pops[0].t > 1.2) pops.shift();
  if (state === 'play') hud();
  draw();
  requestAnimationFrame(frame);
}
function demoBot() {
  demoNext -= STEP;
  if (tower.ready && demoNext <= 0 && Math.abs(tower.craneX) < 0.1) {
    const s = tower.currentSize(); if (s.h > s.w) tower.rotate();
    tower.drop(); demoNext = 1.6;
  }
}
function handle(events: Event[]) {
  const quiet = demo;
  for (const e of events) {
    switch (e.type) {
      case 'drop': if (!quiet) sfx('drop'); break;
      case 'land': if (!quiet) sfx('land', e.speed); break;
      case 'rotate': if (!quiet) sfx('rotate'); break;
      case 'lost': if (!quiet) { sfx('lost'); shake = 0.6; banner(tower.hearts > 0 ? (tower.hearts === 1 ? 'Last heart!' : 'Oops! −1 ♥') : 'Tower down!'); } break;
      case 'height': if (!quiet) { sfx('height'); pops.push({ x: 0, y: e.m, text: `${e.m} m!`, t: 0 }); } break;
      case 'over': if (!quiet) gameOver(); break;
    }
  }
}
function hud() {
  $('h-height').textContent = `${tower.height.toFixed(2)} m`;
  $('h-best').textContent = `${tower.best.toFixed(2)} m`;
  $('h-hearts').textContent = '♥'.repeat(Math.max(0, tower.hearts)) + '♡'.repeat(Math.max(0, tower.cfg.hearts - tower.hearts));
}
function banner(text: string) { const b = $('banner'); b.textContent = text; b.classList.remove('show'); void b.offsetWidth; b.classList.add('show'); }

function start() {
  tower = new Tower(diff, (Math.random() * 1e9) | 0); demo = false; pops.length = 0;
  state = 'play'; hideAll();
  $('hud').hidden = false; $('rotate').hidden = false;
  setPlaying(true); sfx('go'); banner('Build!');
  last = performance.now(); acc = 0;
  tower.drainEvents(); hud();
}
function gameOver() {
  state = 'over'; setPlaying(false); $('rotate').hidden = true;
  sfx('over');
  const h = Math.round(tower.best * 100) / 100, prev = bestOf(diff), isBest = h > prev;
  if (isBest) setBest(diff, h);
  setTimeout(() => {
    $('end-title').textContent = isBest && prev ? 'New record!' : 'Tower down!';
    $('end-score').textContent = `${h.toFixed(2)} m`;
    $('end-text').textContent = `${tower.dropped} blocks dropped on ${diff}. ` + (isBest ? (prev ? `Beat your old best of ${prev.toFixed(2)} m!` : 'Your first record!') : prev ? `Your best is ${prev.toFixed(2)} m.` : 'Nothing stayed on the table. Tip: drop when the crane is over the middle.');
    if (isBest && prev) sfx('best');
    show('end');
  }, 1200);
}
function pause() {
  if (state !== 'play') return; state = 'paused'; setPlaying(false); show('paused');
  // don't leave Resume focused: a reflex Space (drop) press would unpause
  (document.activeElement as HTMLElement | null)?.blur();
}
function resume() { if (state !== 'paused') return; state = 'play'; hideAll(); setPlaying(true); last = performance.now(); acc = 0; }

// ---------- overlays ----------
const OVERLAYS = ['menu', 'how', 'paused', 'end'];
function show(id: string) {
  for (const o of OVERLAYS) $(o).hidden = o !== id;
  if (id === 'end') (document.activeElement as HTMLElement | null)?.blur();
  else ($(id).querySelector('.btn.primary') as HTMLElement | null)?.focus({ preventScroll: true });
}
function hideAll() { for (const o of OVERLAYS) $(o).hidden = true; }
function syncToggles() {
  const p = getPrefs();
  $('music-btn').setAttribute('aria-pressed', String(p.music)); $('music-btn').textContent = `♪ Music: ${p.music ? 'On' : 'Off'}`;
  $('sfx-btn').setAttribute('aria-pressed', String(p.sfx)); $('sfx-btn').textContent = `🔊 Sound: ${p.sfx ? 'On' : 'Off'}`;
}
function buildDiffs() {
  $('diffs').innerHTML = DIFFS.map(d => `<button class="diff" type="button" data-d="${d}" aria-pressed="${d === diff}">${d[0].toUpperCase() + d.slice(1)}<em>${bestOf(d) ? `best ${bestOf(d).toFixed(2)} m` : `${DIFF_CFG[d].hearts} ♥`}</em></button>`).join('');
}
$('diffs').addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest('.diff') as HTMLElement | null; if (!b) return;
  unlock(); sfx('click'); diff = b.dataset.d as Diff; localStorage.setItem('block-tower.diff', diff); buildDiffs();
});
function openMenu() {
  state = 'menu'; setPlaying(false); demo = true;
  tower = new Tower('easy', 3);
  $('hud').hidden = true; $('rotate').hidden = true;
  const any = DIFFS.some(d => bestOf(d));
  $('records').textContent = any ? 'Records: ' + DIFFS.filter(d => bestOf(d)).map(d => `${d} ${bestOf(d).toFixed(2)} m`).join(' · ') : '';
  buildDiffs(); syncToggles(); show('menu');
}

const click = (id: string, fn: () => void) => $(id).addEventListener('click', () => { unlock(); sfx('click'); fn(); });
click('play', start);
click('how-btn', () => show('how'));
click('how-close', () => { localStorage.setItem('block-tower.seenHow', '1'); openMenu(); });
click('pause', pause);
click('resume', resume);
click('restart', start);
click('quit', openMenu);
click('end-primary', start);
click('end-secondary', openMenu);
$('music-btn').addEventListener('click', () => { unlock(); setMusic(!getPrefs().music); syncToggles(); });
$('sfx-btn').addEventListener('click', () => { unlock(); setSfx(!getPrefs().sfx); syncToggles(); sfx('click'); });
$('rotate').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); unlock(); if (state === 'play') tower.rotate(); });

// ---------- controls ----------
let dropLatch = 0;   // a press just before the block is ready still counts
function tryDrop() { if (state !== 'play') return; if (!tower.drop()) dropLatch = performance.now(); }
cv.addEventListener('pointerdown', e => { unlock(); if (state === 'play') { e.preventDefault(); tryDrop(); } });
setInterval(() => { if (dropLatch && state === 'play' && performance.now() - dropLatch < 250 && tower.ready) { tower.drop(); dropLatch = 0; } else if (performance.now() - dropLatch >= 250) dropLatch = 0; }, 16);
addEventListener('keydown', e => {
  unlock();
  const k = e.key.toLowerCase();
  if (state === 'play') {
    if (k === ' ' || k === 'arrowdown' || k === 'enter' || k === 's') { e.preventDefault(); if (!e.repeat) tryDrop(); return; }
    if (k === 'r' || k === 'arrowup' || k === 'w') { e.preventDefault(); if (!e.repeat) tower.rotate(); return; }
  }
  if (k === 'escape' || k === 'p') {
    if (state === 'play') return pause();
    if (state === 'paused') return resume();
    if (k === 'escape' && !$('how').hidden) { localStorage.setItem('block-tower.seenHow', '1'); return openMenu(); }
    if (k === 'escape' && !$('end').hidden) return openMenu();
  }
  if (!$('end').hidden && k === 'enter' && document.activeElement === document.body) { e.preventDefault(); $('end-primary').click(); }
});
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
addEventListener('blur', () => pause());

if (!localStorage.getItem('block-tower.seenHow')) { openMenu(); show('how'); } else openMenu();
requestAnimationFrame(frame);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  addEventListener('load', () => navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {}));
}

(window as unknown as Record<string, unknown>).__tower = {
  get tower() { return tower; },
  get state() { return state; },
  start,
};
