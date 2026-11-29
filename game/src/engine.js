// engine.js — the rigid-body world of LOOSE BOLTS: bodies, integration,
// sleeping, explosions and dust. Collision maths lives in collisions.js and
// joint solving in joints.js; this file owns the state and the step order.
//
// Step order per substep: spring forces -> integrate -> broad/narrow phase ->
// velocity iterations (joints + contacts) -> positional tidy-up -> sleep book.

import { MATERIALS } from './materials.js';
import { findContacts, solveContacts } from './collisions.js';
import { applySpringForces, solveJoints } from './joints.js';

let nextBodyId = 1;

const MASS_SCALE = 1 / 900; // px^2 of area -> mass units, keeps numbers tame

export class Body {
  constructor(shape, x, y, materialKey, opts = {}) {
    this.id = nextBodyId++;
    this.kind = shape.kind; // 'poly' | 'circle'
    this.x = x;
    this.y = y;
    this.angle = opts.angle || 0;
    this.vx = 0;
    this.vy = 0;
    this.spin = 0; // angular velocity, rad/s, clockwise positive (y is down)
    this.material = MATERIALS[materialKey] || MATERIALS.wood;
    this.materialKey = materialKey;
    this.isStatic = !!opts.isStatic;
    this.golden = !!opts.golden;
    this.homeX = x; // challenge bookkeeping: where the part started
    this.homeY = y;
    this.sleeping = false;
    this.sleepTime = 0;
    this.touching = 0; // contacts found last substep, drives sleep/wake
    this.tag = opts.tag || '';

    if (shape.kind === 'circle') {
      this.r = shape.r;
      this.area = Math.PI * this.r * this.r;
      const mass = this.material.density * this.area * MASS_SCALE;
      this.invMass = this.isStatic ? 0 : 1 / mass;
      const inertia = 0.5 * mass * this.r * this.r;
      this.invInertia = this.isStatic ? 0 : 1 / inertia;
      this.localVerts = null;
    } else {
      // Convex polygon in local space, recentred on its centroid below.
      let verts = shape.verts.map((v) => ({ x: v.x, y: v.y }));
      const m = polygonMassProps(verts, this.material.density);
      verts = verts.map((v) => ({ x: v.x - m.cx, y: v.y - m.cy }));
      this.localVerts = verts;
      this.area = m.area;
      this.invMass = this.isStatic ? 0 : 1 / m.mass;
      this.invInertia = this.isStatic ? 0 : 1 / m.inertia;
      this.r = 0;
    }
    this.worldVerts = this.localVerts
      ? this.localVerts.map(() => ({ x: 0, y: 0 }))
      : null;
    this.aabb = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
    this.syncShape();
  }

  // Recompute world-space corners and the bounding box from x/y/angle.
  syncShape() {
    const c = Math.cos(this.angle);
    const s = Math.sin(this.angle);
    if (this.kind === 'circle') {
      this.aabb.minX = this.x - this.r;
      this.aabb.maxX = this.x + this.r;
      this.aabb.minY = this.y - this.r;
      this.aabb.maxY = this.y + this.r;
      return;
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < this.localVerts.length; i++) {
      const v = this.localVerts[i];
      const wx = this.x + v.x * c - v.y * s;
      const wy = this.y + v.x * s + v.y * c;
      this.worldVerts[i].x = wx;
      this.worldVerts[i].y = wy;
      if (wx < minX) minX = wx;
      if (wx > maxX) maxX = wx;
      if (wy < minY) minY = wy;
      if (wy > maxY) maxY = wy;
    }
    this.aabb.minX = minX;
    this.aabb.maxX = maxX;
    this.aabb.minY = minY;
    this.aabb.maxY = maxY;
  }

  localToWorld(lx, ly) {
    const c = Math.cos(this.angle);
    const s = Math.sin(this.angle);
    return { x: this.x + lx * c - ly * s, y: this.y + lx * s + ly * c };
  }

  worldToLocal(wx, wy) {
    const c = Math.cos(this.angle);
    const s = Math.sin(this.angle);
    const dx = wx - this.x;
    const dy = wy - this.y;
    return { x: dx * c + dy * s, y: -dx * s + dy * c };
  }

  speed2() {
    return this.vx * this.vx + this.vy * this.vy;
  }

  wake() {
    if (this.sleeping) {
      this.sleeping = false;
      this.sleepTime = 0;
    }
  }

  // Highest point of the body above a ground line, for the tower meter.
  topAt() {
    return this.aabb.minY;
  }
}

// Area, centroid and moment of inertia of a simple polygon (density-scaled).
function polygonMassProps(verts, density) {
  let twiceArea = 0;
  let cx = 0;
  let cy = 0;
  let inertiaSum = 0;
  for (let i = 0; i < verts.length; i++) {
    const p = verts[i];
    const q = verts[(i + 1) % verts.length];
    const cross = p.x * q.y - q.x * p.y;
    twiceArea += cross;
    cx += (p.x + q.x) * cross;
    cy += (p.y + q.y) * cross;
    inertiaSum += cross * (p.x * q.x + p.x * p.x + q.x * q.x + p.y * q.y + p.y * p.y + q.y * q.y);
  }
  const area = twiceArea / 2;
  cx /= 6 * area;
  cy /= 6 * area;
  const mass = density * Math.abs(area) * MASS_SCALE;
  // Inertia about the centroid via the parallel-axis shift of the raw sum.
  const rawInertia = (density * MASS_SCALE * inertiaSum) / 12;
  const inertia = Math.abs(rawInertia) - mass * (cx * cx + cy * cy);
  return { area: Math.abs(area), cx, cy, mass, inertia: Math.max(inertia, mass * 40) };
}

export function makeBox(x, y, w, h, materialKey, opts = {}) {
  const hw = w / 2;
  const hh = h / 2;
  const body = new Body(
    { kind: 'poly', verts: [{ x: -hw, y: -hh }, { x: hw, y: -hh }, { x: hw, y: hh }, { x: -hw, y: hh }] },
    x, y, materialKey, opts,
  );
  body.w = w;
  body.h = h;
  return body;
}

export function makeCircle(x, y, r, materialKey, opts = {}) {
  return new Body({ kind: 'circle', r }, x, y, materialKey, opts);
}

// A ramp wedge: low lip on the left, tall face on the right, so a car
// driving right climbs the slope and launches off the top.
export function makeWedge(x, y, w, h, materialKey, opts = {}) {
  return new Body(
    { kind: 'poly', verts: [{ x: -w / 2, y: h / 2 }, { x: w / 2, y: h / 2 }, { x: w / 2, y: -h / 2 }] },
    x, y, materialKey, opts,
  );
}

export class World {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.bodies = [];
    this.joints = [];
    this.particles = [];
    this.flashes = []; // bomb rings: {x, y, r, ttl}
    this.impacts = []; // drained by main each frame for dust + sound
    this.gravity = 1600; // px/s^2
    this.time = 0;
    this.contactCache = new Map(); // warm-start impulses, keyed by body pair
  }

  addBody(body) {
    this.bodies.push(body);
    return body;
  }

  removeBody(body) {
    this.joints = this.joints.filter((j) => j.a !== body && j.b !== body);
    this.bodies = this.bodies.filter((b) => b !== body);
    for (const other of this.bodies) other.wake();
  }

  addJoint(joint) {
    this.joints.push(joint);
    return joint;
  }

  removeJoint(joint) {
    this.joints = this.joints.filter((j) => j !== joint);
  }

  clearDynamics() {
    this.bodies = this.bodies.filter((b) => b.isStatic);
    this.joints = [];
    this.particles = [];
    this.flashes = [];
  }

  bodyAt(x, y) {
    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const b = this.bodies[i];
      if (b.isStatic) continue;
      if (pointInBody(b, x, y)) return b;
    }
    return null;
  }

  explode(x, y, radius = 200, power = 700) {
    for (const b of this.bodies) {
      if (b.isStatic) continue;
      const dx = b.x - x;
      const dy = b.y - y;
      const dist = Math.hypot(dx, dy) || 1;
      if (dist > radius + 40) continue;
      const fall = Math.max(0, 1 - dist / (radius + 40));
      const ux = dx / dist;
      const uy = dy / dist;
      b.wake();
      b.vx += ux * power * fall;
      b.vy += uy * power * fall - 210 * fall;
      b.spin += (ux * 3.1 - uy * 1.7) * fall;
    }
    // The shock breaks contact grip: drop all warm-started impulses, or
    // the solver politely cancels much of the blast on the next substep.
    this.contactCache.clear();
    this.flashes.push({ x, y, r: 12, ttl: 0.32 });
    this.spawnDust(x, y, 26, { speed: 340, color: '#caa06a', size: 5, life: 0.7 });
    this.spawnDust(x, y, 12, { speed: 200, color: '#6b5136', size: 8, life: 1.0 });
  }

  spawnDust(x, y, n, opts = {}) {
    const speed = opts.speed || 90;
    for (let i = 0; i < n; i++) {
      if (this.particles.length > 420) this.particles.shift();
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.25 + Math.random() * 0.75);
      this.particles.push({
        x, y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v - 30,
        life: 0,
        maxLife: (opts.life || 0.6) * (0.6 + Math.random() * 0.7),
        size: (opts.size || 4) * (0.6 + Math.random() * 0.8),
        color: opts.color || '#c9b18a',
        grav: opts.grav !== undefined ? opts.grav : 130,
      });
    }
  }

  step(dt) {
    const sub = 2;
    const h = dt / sub;
    for (let s = 0; s < sub; s++) this.substep(h);
    this.updateParticles(dt);
    for (const f of this.flashes) {
      f.r += 620 * dt;
      f.ttl -= dt;
    }
    this.flashes = this.flashes.filter((f) => f.ttl > 0);
    this.time += dt;
  }

  substep(h) {
    applySpringForces(this, h);

    // Integrate forces and positions for awake dynamic bodies.
    for (const b of this.bodies) {
      if (b.isStatic || b.sleeping) continue;
      b.vy += this.gravity * h;
      b.vx *= 0.999;
      b.vy *= 0.999;
      b.spin *= 0.998;
      b.x += b.vx * h;
      b.y += b.vy * h;
      b.angle += b.spin * h;
      b.syncShape();
    }

    const contacts = findContacts(this.bodies, this.contactCache);
    for (const b of this.bodies) b.touching = 0;
    for (const c of contacts) {
      c.a.touching++;
      c.b.touching++;
      // A resting body prodded by a moving one wakes up.
      if (c.a.sleeping && !c.b.sleeping) c.a.wake();
      if (c.b.sleeping && !c.a.sleeping) c.b.wake();
    }
    // A sleeper left floating with nothing under it should fall.
    for (const b of this.bodies) {
      if (b.sleeping && b.touching === 0) b.wake();
    }

    for (let it = 0; it < 16; it++) {
      solveJoints(this, h);
      solveContacts(contacts, this, h);
    }
    // Remember the solved impulses so the next substep warm-starts.
    this.contactCache.clear();
    for (const c of contacts) {
      this.contactCache.set(c.key, { accN: c.accN, accT: c.accT, reported: c.reported });
    }
    // Positional tidy-up: push overlaps apart directly, split by inverse
    // mass, using the penetration the narrow phase measured for this pair.
    for (const c of contacts) {
      const a = c.a;
      const b = c.b;
      const ima = a.sleeping ? 0 : a.invMass;
      const imb = b.sleeping ? 0 : b.invMass;
      const sum = ima + imb;
      if (sum === 0) continue;
      if (c.pen <= 0.5) continue;
      const push = Math.min(c.pen - 0.5, 4) * 0.6;
      a.x -= c.nx * push * (ima / sum);
      a.y -= c.ny * push * (ima / sum);
      b.x += c.nx * push * (imb / sum);
      b.y += c.ny * push * (imb / sum);
      a.syncShape();
      b.syncShape();
    }

    // Sleep bookkeeping.
    for (const b of this.bodies) {
      if (b.isStatic || b.sleeping) continue;
      if (b.speed2() < 90 && Math.abs(b.spin) < 0.22 && b.touching > 0) {
        b.sleepTime += h;
        if (b.sleepTime > 0.55) {
          b.sleeping = true;
          b.vx = 0;
          b.vy = 0;
          b.spin = 0;
        }
      } else {
        b.sleepTime = 0;
      }
    }
  }

  updateParticles(dt) {
    const keep = [];
    for (const p of this.particles) {
      p.life += dt;
      if (p.life >= p.maxLife) continue;
      p.vy += p.grav * dt;
      p.vx *= 0.985;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      keep.push(p);
    }
    this.particles = keep;
  }
}

export function pointInBody(b, x, y) {
  if (x < b.aabb.minX || x > b.aabb.maxX || y < b.aabb.minY || y > b.aabb.maxY) return false;
  if (b.kind === 'circle') {
    const dx = x - b.x;
    const dy = y - b.y;
    return dx * dx + dy * dy <= b.r * b.r;
  }
  // Convex polygon: the point must sit on the inner side of every edge.
  // Winding differs between shape factories, so accept either sign as long
  // as every edge agrees.
  const verts = b.worldVerts;
  let sign = 0;
  for (let i = 0; i < verts.length; i++) {
    const p = verts[i];
    const q = verts[(i + 1) % verts.length];
    const cross = (q.x - p.x) * (y - p.y) - (q.y - p.y) * (x - p.x);
    if (cross !== 0) {
      const s = Math.sign(cross);
      if (sign === 0) sign = s;
      else if (s !== sign) return false;
    }
  }
  return true;
}
