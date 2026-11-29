// joints.js — the connectors of LOOSE BOLTS: springs, ropes and rods
// (distance joints), axles (revolute joints, optionally motorised so a built
// car drives), and the mouse joint the grab tool holds parts with.

function effInvMass(b) {
  return b.sleeping ? 0 : b.invMass;
}

function effInvInertia(b) {
  return b.sleeping ? 0 : b.invInertia;
}

function anchorWorld(body, local) {
  return body.localToWorld(local.x, local.y);
}

function pointVelocity(body, px, py) {
  const rx = px - body.x;
  const ry = py - body.y;
  return { x: body.vx - body.spin * ry, y: body.vy + body.spin * rx };
}

function applyImpulseAt(body, jx, jy, px, py) {
  const im = effInvMass(body);
  body.vx += jx * im;
  body.vy += jy * im;
  const rx = px - body.x;
  const ry = py - body.y;
  body.spin += effInvInertia(body) * (rx * jy - ry * jx);
}

export class DistanceJoint {
  // kind: 'spring' (soft, solved as a force), 'rope' (max distance only),
  // 'rod' (exact distance). Anchors are stored in each body's local space.
  constructor(a, b, localA, localB, kind, opts = {}) {
    this.a = a;
    this.b = b;
    this.localA = localA;
    this.localB = localB;
    this.kind = kind;
    const pa = anchorWorld(a, localA);
    const pb = anchorWorld(b, localB);
    this.rest = opts.rest !== undefined ? opts.rest : Math.hypot(pb.x - pa.x, pb.y - pa.y);
    this.stiffness = opts.stiffness || 150;
    this.damping = opts.damping || 7;
  }

  anchors() {
    return { pa: anchorWorld(this.a, this.localA), pb: anchorWorld(this.b, this.localB) };
  }

  strain() {
    const { pa, pb } = this.anchors();
    const dist = Math.hypot(pb.x - pa.x, pb.y - pa.y);
    const c = dist - this.rest;
    if (this.kind === 'rope') return Math.max(0, c / Math.max(this.rest, 1));
    return Math.abs(c) / Math.max(this.rest, 1);
  }
}

export class RevoluteJoint {
  // An axle pinning two bodies at one shared world point. motorSpeed is the
  // target spin of b relative to a (rad/s); 0 means a free axle.
  constructor(a, b, worldX, worldY, opts = {}) {
    this.a = a;
    this.b = b;
    this.localA = a.worldToLocal(worldX, worldY);
    this.localB = b.worldToLocal(worldX, worldY);
    this.motorSpeed = opts.motorSpeed || 0;
    this.motorPower = opts.motorPower || 5600;
    this.kind = 'axle';
  }

  anchors() {
    return { pa: anchorWorld(this.a, this.localA), pb: anchorWorld(this.b, this.localB) };
  }

  strain() {
    const { pa, pb } = this.anchors();
    return Math.hypot(pb.x - pa.x, pb.y - pa.y) / 26;
  }
}

export class MouseJoint {
  constructor(body, worldX, worldY) {
    this.a = null; // no second body: the other end is the cursor
    this.b = body;
    this.localB = body.worldToLocal(worldX, worldY);
    this.target = { x: worldX, y: worldY };
    this.kind = 'mouse';
  }

  anchors() {
    return { pa: this.target, pb: anchorWorld(this.b, this.localB) };
  }

  strain() {
    return 0;
  }
}

// Soft joints act as forces once per substep, before integration.
export function applySpringForces(world, h) {
  for (const j of world.joints) {
    if (j instanceof DistanceJoint && j.kind === 'spring') {
      springForce(j, h);
    } else if (j instanceof MouseJoint) {
      mouseForce(j, h);
    }
  }
}

function springForce(j, h) {
  const { pa, pb } = j.anchors();
  const dx = pb.x - pa.x;
  const dy = pb.y - pa.y;
  const dist = Math.hypot(dx, dy) || 0.001;
  const nx = dx / dist;
  const ny = dy / dist;
  const va = pointVelocity(j.a, pa.x, pa.y);
  const vb = pointVelocity(j.b, pb.x, pb.y);
  const vn = (vb.x - va.x) * nx + (vb.y - va.y) * ny;
  const stretch = dist - j.rest;
  const f = j.stiffness * stretch + j.damping * vn;
  const jx = f * h * nx;
  const jy = f * h * ny;
  applyImpulseAt(j.a, jx, jy, pa.x, pa.y);
  applyImpulseAt(j.b, -jx, -jy, pb.x, pb.y);
}

function mouseForce(j, h) {
  const { pb } = j.anchors();
  const v = pointVelocity(j.b, pb.x, pb.y);
  // Chase the cursor: desired anchor velocity points at the target, capped.
  let dx = (j.target.x - pb.x) * 11;
  let dy = (j.target.y - pb.y) * 11;
  const cap = 1500;
  const len = Math.hypot(dx, dy);
  if (len > cap) {
    dx = (dx / len) * cap;
    dy = (dy / len) * cap;
  }
  const im = effInvMass(j.b);
  if (im === 0) return;
  const rx = pb.x - j.b.x;
  const ry = pb.y - j.b.y;
  const k = im + effInvInertia(j.b) * (rx * rx + ry * ry);
  const gain = 0.4;
  const jx = ((dx - v.x) / k) * gain * 0.16;
  const jy = ((dy - v.y) / k) * gain * 0.16;
  applyImpulseAt(j.b, jx, jy, pb.x, pb.y);
}

// Rigid joints are solved as impulses inside the contact iteration loop.
export function solveJoints(world, h) {
  for (const j of world.joints) {
    if (j instanceof DistanceJoint && j.kind !== 'spring') {
      solveDistance(j, h);
    } else if (j instanceof RevoluteJoint) {
      solveRevolute(j, h);
      solveMotor(j, h);
    }
  }
}

function solveDistance(j, h) {
  const { pa, pb } = j.anchors();
  const dx = pb.x - pa.x;
  const dy = pb.y - pa.y;
  const dist = Math.hypot(dx, dy) || 0.001;
  const nx = dx / dist;
  const ny = dy / dist;
  const c = dist - j.rest;
  if (j.kind === 'rope' && c <= 0) return;
  const va = pointVelocity(j.a, pa.x, pa.y);
  const vb = pointVelocity(j.b, pb.x, pb.y);
  const vn = (vb.x - va.x) * nx + (vb.y - va.y) * ny;
  const ima = effInvMass(j.a);
  const imb = effInvMass(j.b);
  const raCrossN = (pa.x - j.a.x) * ny - (pa.y - j.a.y) * nx;
  const rbCrossN = (pb.x - j.b.x) * ny - (pb.y - j.b.y) * nx;
  const kn =
    ima + imb +
    effInvInertia(j.a) * raCrossN * raCrossN +
    effInvInertia(j.b) * rbCrossN * rbCrossN;
  if (kn === 0) return;
  const bias = Math.max(-420, Math.min(420, (-0.22 / h) * c));
  let lambda = (bias - vn) / kn;
  if (j.kind === 'rope') lambda = Math.min(0, lambda);
  applyImpulseAt(j.a, -lambda * nx, -lambda * ny, pa.x, pa.y);
  applyImpulseAt(j.b, lambda * nx, lambda * ny, pb.x, pb.y);
}

function solveRevolute(j, h) {
  const { pa, pb } = j.anchors();
  const ima = effInvMass(j.a);
  const imb = effInvMass(j.b);
  const iia = effInvInertia(j.a);
  const iib = effInvInertia(j.b);
  if (ima + imb === 0) return;
  const rax = pa.x - j.a.x;
  const ray = pa.y - j.a.y;
  const rbx = pb.x - j.b.x;
  const rby = pb.y - j.b.y;
  // 2x2 effective mass for pinning the two anchor points together.
  const m00 = ima + imb + iia * ray * ray + iib * rby * rby;
  const m01 = -(iia * rax * ray + iib * rbx * rby);
  const m11 = ima + imb + iia * rax * rax + iib * rbx * rbx;
  const va = pointVelocity(j.a, pa.x, pa.y);
  const vb = pointVelocity(j.b, pb.x, pb.y);
  const beta = 0.2 / h;
  let bx = (vb.x - va.x) + beta * (pb.x - pa.x);
  let by = (vb.y - va.y) + beta * (pb.y - pa.y);
  const biasCap = 480;
  bx = Math.max(-biasCap, Math.min(biasCap, bx));
  by = Math.max(-biasCap, Math.min(biasCap, by));
  const det = m00 * m11 - m01 * m01;
  if (Math.abs(det) < 1e-9) return;
  const lx = (-bx * m11 + by * m01) / det;
  const ly = (-m00 * by + m01 * bx) / det;
  applyImpulseAt(j.a, -lx, -ly, pa.x, pa.y);
  applyImpulseAt(j.b, lx, ly, pb.x, pb.y);
}

function solveMotor(j, h) {
  if (!j.motorSpeed) return;
  const iia = effInvInertia(j.a);
  const iib = effInvInertia(j.b);
  const sum = iia + iib;
  if (sum === 0) return;
  const rel = j.b.spin - j.a.spin;
  let lambda = ((j.motorSpeed - rel) / sum) * 0.65;
  const cap = j.motorPower * h;
  lambda = Math.max(-cap, Math.min(cap, lambda));
  j.a.spin -= lambda * iia;
  j.b.spin += lambda * iib;
}
