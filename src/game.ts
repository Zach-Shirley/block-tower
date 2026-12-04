// Block Tower rules: a crane swings blocks of different shapes over a little platform.
// Drop them to build the tallest tower you can. Blocks that fall off the platform cost a heart.
import { Body, World } from './physics';

export type Diff = 'easy' | 'normal' | 'hard';
export const DIFFS: Diff[] = ['easy', 'normal', 'hard'];
export const DIFF_CFG: Record<Diff, { platform: number; craneSpeed: number; friction: number; hearts: number }> = {
  easy: { platform: 4.4, craneSpeed: 1.1, friction: 0.9, hearts: 4 },
  normal: { platform: 3.4, craneSpeed: 1.5, friction: 0.75, hearts: 3 },
  hard: { platform: 2.6, craneSpeed: 2.0, friction: 0.6, hearts: 3 },
};
export interface Shape { name: string; w: number; h: number; color: number }
export const SHAPES: Shape[] = [
  { name: 'plank', w: 2.0, h: 0.35, color: 0 },
  { name: 'brick', w: 1.1, h: 0.5, color: 1 },
  { name: 'cube', w: 0.65, h: 0.65, color: 2 },
  { name: 'pillar', w: 0.4, h: 1.3, color: 3 },
  { name: 'slab', w: 1.5, h: 0.3, color: 4 },
  { name: 'crate', w: 1.0, h: 0.8, color: 5 },
];
export const DROP_GAP = 0.9;        // seconds before the next block is ready
const LOST_Y = -1.5;
export type Event = { type: 'drop' } | { type: 'land'; speed: number } | { type: 'lost' } | { type: 'over' } | { type: 'height'; m: number } | { type: 'rotate' };

export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

export class Tower {
  world = new World();
  platform: Body;
  blocks: Body[] = [];
  cfg: typeof DIFF_CFG[Diff];
  hearts: number;
  dropped = 0;
  lost = 0;
  height = 0;          // current height of the settled tower (top of the highest resting block)
  best = 0;            // best height reached this game
  craneX = 0;
  craneDir = 1;
  craneT = 0;
  current: Shape;
  next: Shape;
  rotated = false;     // turn the current block 90°
  readyIn = 0;
  over = false;
  time = 0;
  events: Event[] = [];
  private r: () => number;
  private marks = 0;
  /** Seconds each block has been slow; a block only counts once it has rested a moment (not the instant it's released). */
  private slowFor = new Map<Body, number>();
  constructor(public diff: Diff, seed = Date.now()) {
    this.r = rng(seed);
    this.cfg = DIFF_CFG[diff];
    this.hearts = this.cfg.hearts;
    this.platform = this.world.add(new Body(0, -0.5, this.cfg.platform, 1, 0));
    this.platform.friction = 1;
    this.current = this.pick(true); this.next = this.pick();
  }
  private pick(first = false): Shape {
    // the first block is always an easy brick; planks and slabs are a little more common
    if (first) return SHAPES[1];
    const bag = [0, 0, 1, 1, 2, 3, 4, 4, 5, 5];
    return SHAPES[bag[Math.floor(this.r() * bag.length)]];
  }
  /** Height the crane hangs at: always well above the tower. */
  get craneY() { return Math.max(3.2, this.height + 2.6, this.top + 1.9); }
  /** Highest point of any block on the tower that isn't still falling (it may be swaying). */
  top = 0;
  get craneRange() { return this.cfg.platform / 2 + 0.9; }
  get ready() { return this.readyIn <= 0 && !this.over; }
  currentSize() { const s = this.current; return this.rotated ? { w: s.h, h: s.w } : { w: s.w, h: s.h }; }
  // turning works during the short gap after a drop too: it applies to the next block
  rotate() { if (this.over) return; this.rotated = !this.rotated; this.events.push({ type: 'rotate' }); }
  drop() {
    if (!this.ready) return false;
    const { w, h } = this.currentSize();
    const b = new Body(this.craneX, this.craneY - 0.35 - h / 2, w, h, 1);
    b.friction = this.cfg.friction; b.tag = this.current.color;
    b.vel = { x: this.craneDir * this.cfg.craneSpeed * 0.15, y: 0 };
    this.world.add(b); this.blocks.push(b);
    this.dropped++;
    this.current = this.next; this.next = this.pick(); this.rotated = false;
    this.readyIn = DROP_GAP;
    this.events.push({ type: 'drop' });
    return true;
  }
  step(dt: number) {
    if (this.over) return;
    this.time += dt;
    this.readyIn -= dt;
    // the crane swings side to side, a little faster as the tower grows
    this.craneT += dt * this.cfg.craneSpeed * (1 + Math.min(0.6, this.height * 0.04));
    this.craneX = Math.sin(this.craneT) * this.craneRange;
    this.craneDir = Math.cos(this.craneT) >= 0 ? 1 : -1;
    this.world.step(dt);
    for (const im of this.world.impacts) if (im.speed > 0.8) this.events.push({ type: 'land', speed: im.speed });
    // blocks that fell off
    for (const b of [...this.blocks]) {
      if (b.pos.y < LOST_Y) {
        this.world.remove(b); this.blocks = this.blocks.filter(x => x !== b); this.slowFor.delete(b);
        this.lost++; this.hearts--; this.events.push({ type: 'lost' });
        if (this.hearts <= 0) { this.over = true; this.events.push({ type: 'over' }); return; }
      }
    }
    for (const b of this.blocks) {
      const slow = Math.hypot(b.vel.x, b.vel.y) <= 0.4 && Math.abs(b.w) <= 0.6;
      this.slowFor.set(b, slow ? (this.slowFor.get(b) ?? 0) + dt : 0);
    }
    this.height = this.measure();
    let top = 0;
    for (const b of this.blocks) {
      if (b.vel.y < -1 || Math.abs(b.pos.x) > this.cfg.platform / 2 + 1.5) continue;
      for (const c of b.corners()) if (c.y > top) top = c.y;
    }
    // ease the crane up smoothly rather than jumping
    this.top += (top - this.top) * Math.min(1, dt * 3);
    if (this.height > this.best) this.best = this.height;
    const m = Math.floor(this.best / 2) * 2;
    if (m > this.marks) { this.marks = m; this.events.push({ type: 'height', m }); }
  }
  /** Top of the highest block that's resting (slow) and above the platform. */
  measure() {
    let top = 0;
    for (const b of this.blocks) {
      if ((this.slowFor.get(b) ?? 0) < 0.3) continue;
      if (Math.abs(b.pos.x) > this.cfg.platform / 2 + 1.5) continue;
      for (const c of b.corners()) if (c.y > top) top = c.y;
    }
    return top;
  }
  /** Score: best height in centimetres, plus a little for every block still standing. */
  get score() { return Math.round(this.best * 100) + this.blocks.length * 10; }
  drainEvents() { const e = this.events; this.events = []; return e; }
}
