import { describe, it, expect } from 'vitest';
import { Body, World } from '../src/physics';

const DT = 1 / 60;
describe('physics', () => {
  it('a box falls and comes to rest on the ground', () => {
    const w = new World(); w.add(new Body(0, -0.5, 10, 1, 0)); const b = w.add(new Body(0, 3, 1, 1));
    for (let i = 0; i < 240; i++) w.step(DT);
    expect(b.pos.y).toBeGreaterThan(0.45); expect(b.pos.y).toBeLessThan(0.55);
    expect(Math.abs(b.rot)).toBeLessThan(0.01);
    expect(Math.hypot(b.vel.x, b.vel.y)).toBeLessThan(0.05);
  });
  it('a stack of 8 boxes stands still for 20 seconds', () => {
    const w = new World(); w.add(new Body(0, -0.5, 10, 1, 0));
    const boxes = Array.from({ length: 8 }, (_, i) => w.add(new Body(0, 0.5 + i * 1.02, 1, 1)));
    for (let i = 0; i < 1200; i++) w.step(DT);
    for (const b of boxes) expect(Math.abs(b.pos.x)).toBeLessThan(0.05);
    expect(boxes[7].pos.y).toBeGreaterThan(7.3);
  });
  it('a plank hanging too far over the edge tips off; one balanced stays', () => {
    const w = new World(); w.add(new Body(0, -0.5, 2, 1, 0));
    const over = w.add(new Body(1.5, 0.2, 2, 0.4));   // centre beyond the edge at x=1
    for (let i = 0; i < 240; i++) w.step(DT);
    expect(over.pos.y).toBeLessThan(-0.5);
    const w2 = new World(); w2.add(new Body(0, -0.5, 2, 1, 0));
    const ok = w2.add(new Body(0.6, 0.2, 2, 0.4));    // centre still over the platform
    for (let i = 0; i < 240; i++) w2.step(DT);
    expect(ok.pos.y).toBeGreaterThan(0.1);
  });
  it('a box on its corner falls over flat', () => {
    const w = new World(); w.add(new Body(0, -0.5, 10, 1, 0));
    const b = w.add(new Body(0, 1.2, 1, 1, 1, 0.5));
    for (let i = 0; i < 300; i++) w.step(DT);
    const r = ((b.rot % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2);
    expect(Math.min(r, Math.PI / 2 - r)).toBeLessThan(0.02);
    expect(b.pos.y).toBeLessThan(0.56);
  });
});
