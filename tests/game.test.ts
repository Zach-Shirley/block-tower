import { describe, it, expect } from 'vitest';
import { Tower, DROP_GAP } from '../src/game';

const DT = 1 / 60;
const run = (t: Tower, secs: number, each?: (t: Tower) => void) => { for (let i = 0; i < secs * 60 && !t.over; i++) { each?.(t); t.step(DT); } };
/** Wait for the crane to pass over the middle, then drop. */
function dropCentre(t: Tower) { for (let i = 0; i < 600 && !(t.ready && Math.abs(t.craneX) < 0.06); i++) t.step(DT); t.drop(); }

describe('Block Tower', () => {
  it('the crane swings over the platform and a block needs a moment to be ready again', () => {
    const t = new Tower('normal', 1);
    let min = 9, max = -9;
    run(t, 6, x => { min = Math.min(min, x.craneX); max = Math.max(max, x.craneX); });
    expect(min).toBeLessThan(-1.5); expect(max).toBeGreaterThan(1.5);
    expect(t.drop()).toBe(true);
    expect(t.drop()).toBe(false);
    run(t, DROP_GAP + 0.05);
    expect(t.ready).toBe(true);
  });
  it('blocks dropped in the middle stack up and the height grows', () => {
    const t = new Tower('easy', 2);
    for (let i = 0; i < 6; i++) { dropCentre(t); run(t, 1.5); }
    run(t, 3);
    expect(t.lost).toBe(0);
    expect(t.height).toBeGreaterThan(1.5);
    expect(t.best).toBeGreaterThanOrEqual(t.height);
  });
  it('a block dropped past the edge is lost and costs a heart', () => {
    const t = new Tower('normal', 3);
    for (let i = 0; i < 600 && !(t.ready && t.craneX > t.craneRange - 0.1); i++) t.step(DT);
    t.drop(); run(t, 4);
    expect(t.lost).toBe(1);
    expect(t.hearts).toBe(2);
  });
  it('losing every heart ends the game', () => {
    const t = new Tower('hard', 4);
    for (let k = 0; k < 3; k++) { for (let i = 0; i < 600 && !(t.ready && t.craneX > t.craneRange - 0.1); i++) t.step(DT); t.drop(); run(t, 4); }
    expect(t.over).toBe(true);
    expect(t.drainEvents().some(e => e.type === 'over')).toBe(true);
    // nothing ever stood, so there is no height record
    expect(t.best).toBe(0);
  });
  it('a block only counts for height once it has landed and rested', () => {
    const t = new Tower('easy', 6);
    dropCentre(t);
    for (let i = 0; i < 20; i++) { t.step(DT); expect(t.best).toBe(0); }
    run(t, 3);
    expect(t.best).toBeGreaterThan(0.3); expect(t.best).toBeLessThan(1.2);
  });
  it('turning works during the gap after a drop', () => {
    const t = new Tower('normal', 7);
    dropCentre(t); t.step(DT);
    const a = t.currentSize(); t.rotate(); const b = t.currentSize();
    expect(b.w).toBeCloseTo(a.h);
  });
  it('rotating turns the next block on its side', () => {
    const t = new Tower('normal', 5);
    run(t, 0.1);
    const a = t.currentSize(); t.rotate(); const b = t.currentSize();
    expect(b.w).toBeCloseTo(a.h); expect(b.h).toBeCloseTo(a.w);
  });
  it('a careful player builds a tall tower on every difficulty', () => {
    for (const d of ['easy', 'normal', 'hard'] as const) {
      const t = new Tower(d, 9);
      for (let i = 0; i < 18 && !t.over; i++) {
        // lay tall pieces flat
        const s = t.currentSize(); if (s.h > s.w) t.rotate();
        dropCentre(t); run(t, 2.2);
      }
      run(t, 3);
      console.log(d, 'height', t.best.toFixed(2), 'lost', t.lost, 'blocks', t.blocks.length);
      expect(t.best).toBeGreaterThan(3);
    }
  }, 120000);
});
