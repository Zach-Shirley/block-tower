// A small 2D rigid-box physics engine (sequential impulses with warm starting), written for
// this game. Units are metres, y points up, gravity pulls down.

export interface V { x: number; y: number }
const v = (x: number, y: number): V => ({ x, y });
const add = (a: V, b: V) => v(a.x + b.x, a.y + b.y);
const sub = (a: V, b: V) => v(a.x - b.x, a.y - b.y);
const mul = (a: V, s: number) => v(a.x * s, a.y * s);
const dot = (a: V, b: V) => a.x * b.x + a.y * b.y;
const crossVV = (a: V, b: V) => a.x * b.y - a.y * b.x;
const crossSV = (s: number, a: V) => v(-s * a.y, s * a.x);
const neg = (a: V) => v(-a.x, -a.y);

interface M { c1: V; c2: V }   // 2×2 matrix as columns
const rotM = (a: number): M => { const c = Math.cos(a), s = Math.sin(a); return { c1: v(c, s), c2: v(-s, c) }; };
const mulMV = (m: M, a: V) => v(m.c1.x * a.x + m.c2.x * a.y, m.c1.y * a.x + m.c2.y * a.y);
const tr = (m: M): M => ({ c1: v(m.c1.x, m.c2.x), c2: v(m.c1.y, m.c2.y) });
const mulMM = (a: M, b: M): M => ({ c1: mulMV(a, b.c1), c2: mulMV(a, b.c2) });
const absM = (m: M): M => ({ c1: v(Math.abs(m.c1.x), Math.abs(m.c1.y)), c2: v(Math.abs(m.c2.x), Math.abs(m.c2.y)) });
const absV = (a: V) => v(Math.abs(a.x), Math.abs(a.y));

let nextBodyId = 1;
export class Body {
  id = nextBodyId++;
  pos: V; rot: number; vel = v(0, 0); w = 0;
  size: V; mass: number; invMass: number; I: number; invI: number;
  friction = 0.6;
  tag = 0;          // game data
  constructor(x: number, y: number, wd: number, ht: number, density = 1, rot = 0) {
    this.pos = v(x, y); this.rot = rot; this.size = v(wd, ht);
    if (density > 0) {
      this.mass = wd * ht * density; this.invMass = 1 / this.mass;
      this.I = this.mass * (wd * wd + ht * ht) / 12; this.invI = 1 / this.I;
    } else { this.mass = Infinity; this.invMass = 0; this.I = Infinity; this.invI = 0; }
  }
  get isStatic() { return this.invMass === 0; }
  /** The four corners in world space. */
  corners(): V[] {
    const R = rotM(this.rot), h = mul(this.size, 0.5);
    return [v(-h.x, -h.y), v(h.x, -h.y), v(h.x, h.y), v(-h.x, h.y)].map(c => add(this.pos, mulMV(R, c)));
  }
}

// ---- box vs box contact (separating axes + clipping) ----
const NO_EDGE = 0, EDGE1 = 1, EDGE2 = 2, EDGE3 = 3, EDGE4 = 4;
interface FP { in1: number; out1: number; in2: number; out2: number }
interface ClipV { v: V; fp: FP }
export interface Contact { pos: V; normal: V; sep: number; Pn: number; Pt: number; massN: number; massT: number; bias: number; key: number }
const fpKey = (f: FP) => f.in1 | (f.out1 << 4) | (f.in2 << 8) | (f.out2 << 12);
const flip = (f: FP): FP => ({ in1: f.in2, out1: f.out2, in2: f.in1, out2: f.out1 });

function clipSegment(vin: ClipV[], n: V, offset: number, clipEdge: number): ClipV[] {
  const out: ClipV[] = [];
  const d0 = dot(n, vin[0].v) - offset, d1 = dot(n, vin[1].v) - offset;
  if (d0 <= 0) out.push(vin[0]);
  if (d1 <= 0) out.push(vin[1]);
  if (d0 * d1 < 0) {
    const t = d0 / (d0 - d1);
    const p = add(vin[0].v, mul(sub(vin[1].v, vin[0].v), t));
    if (d0 > 0) out.push({ v: p, fp: { ...vin[0].fp, in1: clipEdge, in2: NO_EDGE } });
    else out.push({ v: p, fp: { ...vin[1].fp, out1: clipEdge, out2: NO_EDGE } });
  }
  return out;
}
function incidentEdge(h: V, pos: V, R: M, normal: V): ClipV[] {
  const n = neg(mulMV(tr(R), normal)), na = absV(n);
  let c: ClipV[];
  const e = (in2: number, out2: number): FP => ({ in1: 0, out1: 0, in2, out2 });
  if (na.x > na.y) {
    c = n.x > 0 ? [{ v: v(h.x, -h.y), fp: e(EDGE3, EDGE4) }, { v: v(h.x, h.y), fp: e(EDGE4, EDGE1) }]
      : [{ v: v(-h.x, h.y), fp: e(EDGE1, EDGE2) }, { v: v(-h.x, -h.y), fp: e(EDGE2, EDGE3) }];
  } else {
    c = n.y > 0 ? [{ v: v(h.x, h.y), fp: e(EDGE4, EDGE1) }, { v: v(-h.x, h.y), fp: e(EDGE1, EDGE2) }]
      : [{ v: v(-h.x, -h.y), fp: e(EDGE2, EDGE3) }, { v: v(h.x, -h.y), fp: e(EDGE3, EDGE4) }];
  }
  return c.map(k => ({ v: add(pos, mulMV(R, k.v)), fp: k.fp }));
}
export function collide(A: Body, B: Body): Contact[] {
  const hA = mul(A.size, 0.5), hB = mul(B.size, 0.5);
  const RA = rotM(A.rot), RB = rotM(B.rot), RAT = tr(RA), RBT = tr(RB);
  const dp = sub(B.pos, A.pos), dA = mulMV(RAT, dp), dB = mulMV(RBT, dp);
  const C = mulMM(RAT, RB), absC = absM(C), absCT = tr(absC);
  const faceA = sub(sub(absV(dA), hA), mulMV(absC, hB));
  if (faceA.x > 0 || faceA.y > 0) return [];
  const faceB = sub(sub(absV(dB), mulMV(absCT, hA)), hB);
  if (faceB.x > 0 || faceB.y > 0) return [];
  const relTol = 0.95, absTol = 0.01;
  let axis = 0, sepn = faceA.x, normal = dA.x > 0 ? RA.c1 : neg(RA.c1);
  if (faceA.y > relTol * sepn + absTol * hA.y) { axis = 1; sepn = faceA.y; normal = dA.y > 0 ? RA.c2 : neg(RA.c2); }
  if (faceB.x > relTol * sepn + absTol * hB.x) { axis = 2; sepn = faceB.x; normal = dB.x > 0 ? RB.c1 : neg(RB.c1); }
  if (faceB.y > relTol * sepn + absTol * hB.y) { axis = 3; sepn = faceB.y; normal = dB.y > 0 ? RB.c2 : neg(RB.c2); }
  let front: number, frontN: V, sideN: V, negSide: number, posSide: number, negEdge: number, posEdge: number, inc: ClipV[];
  if (axis === 0) { frontN = normal; front = dot(A.pos, frontN) + hA.x; sideN = RA.c2; const s = dot(A.pos, sideN); negSide = -s + hA.y; posSide = s + hA.y; negEdge = EDGE3; posEdge = EDGE1; inc = incidentEdge(hB, B.pos, RB, frontN); }
  else if (axis === 1) { frontN = normal; front = dot(A.pos, frontN) + hA.y; sideN = RA.c1; const s = dot(A.pos, sideN); negSide = -s + hA.x; posSide = s + hA.x; negEdge = EDGE2; posEdge = EDGE4; inc = incidentEdge(hB, B.pos, RB, frontN); }
  else if (axis === 2) { frontN = neg(normal); front = dot(B.pos, frontN) + hB.x; sideN = RB.c2; const s = dot(B.pos, sideN); negSide = -s + hB.y; posSide = s + hB.y; negEdge = EDGE3; posEdge = EDGE1; inc = incidentEdge(hA, A.pos, RA, frontN); }
  else { frontN = neg(normal); front = dot(B.pos, frontN) + hB.y; sideN = RB.c1; const s = dot(B.pos, sideN); negSide = -s + hB.x; posSide = s + hB.x; negEdge = EDGE2; posEdge = EDGE4; inc = incidentEdge(hA, A.pos, RA, frontN); }
  const c1 = clipSegment(inc, neg(sideN), negSide, negEdge);
  if (c1.length < 2) return [];
  const c2 = clipSegment(c1, sideN, posSide, posEdge);
  if (c2.length < 2) return [];
  const out: Contact[] = [];
  for (const cp of c2) {
    const s = dot(frontN, cp.v) - front;
    if (s <= 0) {
      const fp = axis >= 2 ? flip(cp.fp) : cp.fp;
      out.push({ pos: sub(cp.v, mul(frontN, s)), normal, sep: s, Pn: 0, Pt: 0, massN: 0, massT: 0, bias: 0, key: fpKey(fp) });
    }
  }
  return out;
}

class Arbiter {
  contacts: Contact[] = [];
  friction: number;
  constructor(public a: Body, public b: Body) { this.friction = Math.sqrt(a.friction * b.friction); }
  update(fresh: Contact[]) {
    for (const c of fresh) {
      const old = this.contacts.find(o => o.key === c.key);
      if (old) { c.Pn = old.Pn; c.Pt = old.Pt; }
    }
    this.contacts = fresh;
  }
  preStep(invDt: number) {
    const { a, b } = this;
    for (const c of this.contacts) {
      const r1 = sub(c.pos, a.pos), r2 = sub(c.pos, b.pos);
      const rn1 = dot(r1, c.normal), rn2 = dot(r2, c.normal);
      c.massN = 1 / (a.invMass + b.invMass + a.invI * (dot(r1, r1) - rn1 * rn1) + b.invI * (dot(r2, r2) - rn2 * rn2));
      const t = v(c.normal.y, -c.normal.x);
      const rt1 = dot(r1, t), rt2 = dot(r2, t);
      c.massT = 1 / (a.invMass + b.invMass + a.invI * (dot(r1, r1) - rt1 * rt1) + b.invI * (dot(r2, r2) - rt2 * rt2));
      c.bias = -0.2 * invDt * Math.min(0, c.sep + 0.005);
      const P = add(mul(c.normal, c.Pn), mul(t, c.Pt));
      a.vel = sub(a.vel, mul(P, a.invMass)); a.w -= a.invI * crossVV(r1, P);
      b.vel = add(b.vel, mul(P, b.invMass)); b.w += b.invI * crossVV(r2, P);
    }
  }
  applyImpulse() {
    const { a, b } = this;
    for (const c of this.contacts) {
      const r1 = sub(c.pos, a.pos), r2 = sub(c.pos, b.pos);
      let dv = sub(sub(add(b.vel, crossSV(b.w, r2)), a.vel), crossSV(a.w, r1));
      const vn = dot(dv, c.normal);
      let dPn = c.massN * (-vn + c.bias);
      const Pn0 = c.Pn; c.Pn = Math.max(Pn0 + dPn, 0); dPn = c.Pn - Pn0;
      let P = mul(c.normal, dPn);
      a.vel = sub(a.vel, mul(P, a.invMass)); a.w -= a.invI * crossVV(r1, P);
      b.vel = add(b.vel, mul(P, b.invMass)); b.w += b.invI * crossVV(r2, P);
      dv = sub(sub(add(b.vel, crossSV(b.w, r2)), a.vel), crossSV(a.w, r1));
      const t = v(c.normal.y, -c.normal.x);
      const vt = dot(dv, t);
      let dPt = c.massT * -vt;
      const maxPt = this.friction * c.Pn;
      const Pt0 = c.Pt; c.Pt = Math.max(-maxPt, Math.min(maxPt, Pt0 + dPt)); dPt = c.Pt - Pt0;
      P = mul(t, dPt);
      a.vel = sub(a.vel, mul(P, a.invMass)); a.w -= a.invI * crossVV(r1, P);
      b.vel = add(b.vel, mul(P, b.invMass)); b.w += b.invI * crossVV(r2, P);
    }
  }
}

export class World {
  bodies: Body[] = [];
  arbiters = new Map<string, Arbiter>();
  gravity = v(0, -9.8);
  iterations = 12;
  /** Fresh contacts this step, as [bodyA, bodyB, normal speed] — for sounds. */
  impacts: { a: Body; b: Body; speed: number }[] = [];
  add(b: Body) { this.bodies.push(b); return b; }
  remove(b: Body) {
    this.bodies = this.bodies.filter(x => x !== b);
    for (const k of [...this.arbiters.keys()]) { const ar = this.arbiters.get(k)!; if (ar.a === b || ar.b === b) this.arbiters.delete(k); }
  }
  step(dt: number) {
    const invDt = dt > 0 ? 1 / dt : 0;
    this.impacts = [];
    // broad phase: bounding circles
    const bs = this.bodies;
    for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
      let a = bs[i], b = bs[j];
      if (a.isStatic && b.isStatic) continue;
      if (a.id > b.id) [a, b] = [b, a];
      const key = `${a.id}:${b.id}`;
      const ra = Math.hypot(a.size.x, a.size.y) / 2, rb = Math.hypot(b.size.x, b.size.y) / 2;
      const d = Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y);
      const cs = d < ra + rb ? collide(a, b) : [];
      if (cs.length) {
        let ar = this.arbiters.get(key);
        if (!ar) {
          ar = new Arbiter(a, b); this.arbiters.set(key, ar);
          const rel = sub(b.vel, a.vel);
          this.impacts.push({ a, b, speed: Math.abs(dot(rel, cs[0].normal)) });
        }
        ar.update(cs);
      } else this.arbiters.delete(key);
    }
    for (const b of bs) {
      if (b.isStatic) continue;
      b.vel = add(b.vel, mul(this.gravity, dt));
      // a touch of damping keeps resting stacks calm
      b.vel = mul(b.vel, 1 - 0.02 * dt * 60 * 0.05); b.w *= 1 - 0.02 * dt * 60 * 0.15;
    }
    for (const ar of this.arbiters.values()) ar.preStep(invDt);
    for (let i = 0; i < this.iterations; i++) for (const ar of this.arbiters.values()) ar.applyImpulse();
    for (const b of bs) {
      if (b.isStatic) continue;
      b.pos = add(b.pos, mul(b.vel, dt)); b.rot += b.w * dt;
    }
  }
}
