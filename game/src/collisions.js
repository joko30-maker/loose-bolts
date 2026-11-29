// collisions.js — finding and resolving contact between LOOSE BOLTS parts.
// Narrow phase: SAT for convex polygons, closest-point for circles. Solver:
// sequential impulses with accumulated normal clamping and Coulomb friction,
// run for several iterations per substep from engine.js.

import { mixFriction, mixRestitution } from './materials.js';

function effInvMass(b) {
  return b.sleeping ? 0 : b.invMass;
}

function effInvInertia(b) {
  return b.sleeping ? 0 : b.invInertia;
}

function aabbOverlap(a, b) {
  return (
    a.aabb.minX <= b.aabb.maxX + 1 &&
    a.aabb.maxX + 1 >= b.aabb.minX &&
    a.aabb.minY <= b.aabb.maxY + 1 &&
    a.aabb.maxY + 1 >= b.aabb.minY
  );
}

export function findContacts(bodies, cache) {
  const contacts = [];
  for (let i = 0; i < bodies.length; i++) {
    const a = bodies[i];
    for (let j = i + 1; j < bodies.length; j++) {
      const b = bodies[j];
      if (a.isStatic && b.isStatic) continue;
      if (a.sleeping && b.sleeping) continue;
      if (!aabbOverlap(a, b)) continue;
      const hit = narrow(a, b);
      if (!hit) continue;
      hit.a = a;
      hit.b = b;
      hit.friction = mixFriction(a.material, b.material);
      hit.restitution = mixRestitution(a.material, b.material);
      // Warm start: a pair still touching from last substep keeps its
      // accumulated impulses, so a stack's support does not restart from
      // zero 120 times a second — tall piles stand on this.
      const key = a.id * 100000 + b.id;
      const warm = cache ? cache.get(key) : undefined;
      hit.key = key;
      hit.accN = warm ? warm.accN : 0;
      hit.accT = warm ? warm.accT : 0;
      hit.reported = warm ? warm.reported : false;
      // Approach speed before any solving, for bounce bias and dust/sound.
      const rv = relPointVelocity(a, b, hit.x, hit.y);
      hit.vn0 = rv.x * hit.nx + rv.y * hit.ny;
      contacts.push(hit);
    }
  }
  return contacts;
}

function relPointVelocity(a, b, px, py) {
  const rax = px - a.x;
  const ray = py - a.y;
  const rbx = px - b.x;
  const rby = py - b.y;
  return {
    x: b.vx - b.spin * rby - (a.vx - a.spin * ray),
    y: b.vy + b.spin * rbx - (a.vy + a.spin * rax),
  };
}

function narrow(a, b) {
  if (a.kind === 'circle' && b.kind === 'circle') return circleCircle(a, b);
  if (a.kind === 'circle' && b.kind === 'poly') {
    const hit = circlePoly(a, b);
    if (hit) {
      // circlePoly reports the normal from polygon to circle; flip to a->b.
      hit.nx = -hit.nx;
      hit.ny = -hit.ny;
    }
    return hit;
  }
  if (a.kind === 'poly' && b.kind === 'circle') return circlePoly(b, a);
  return polyPoly(a, b);
}

function circleCircle(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const rr = a.r + b.r;
  const d2 = dx * dx + dy * dy;
  if (d2 >= rr * rr) return null;
  const d = Math.sqrt(d2) || 0.001;
  const nx = dx / d;
  const ny = dy / d;
  return {
    nx, ny,
    pen: rr - d,
    x: a.x + nx * (a.r - (rr - d) / 2),
    y: a.y + ny * (a.r - (rr - d) / 2),
  };
}

function circlePoly(circle, poly) {
  // Returns the contact with the normal pointing from polygon to circle.
  const verts = poly.worldVerts;
  let bestDist2 = Infinity;
  let bestX = 0;
  let bestY = 0;
  for (let i = 0; i < verts.length; i++) {
    const p = verts[i];
    const q = verts[(i + 1) % verts.length];
    const cp = closestPointOnSegment(p, q, circle.x, circle.y);
    const dx = circle.x - cp.x;
    const dy = circle.y - cp.y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestDist2) {
      bestDist2 = d2;
      bestX = cp.x;
      bestY = cp.y;
    }
  }
  const inside = pointInConvex(verts, circle.x, circle.y);
  const dist = Math.sqrt(bestDist2);
  if (!inside && dist >= circle.r) return null;
  if (inside) {
    // Centre is inside the polygon: push out along the nearest edge normal.
    let bestEdgeDist = Infinity;
    let enx = 0;
    let eny = 0;
    let ex = 0;
    let ey = 0;
    for (let i = 0; i < verts.length; i++) {
      const p = verts[i];
      const q = verts[(i + 1) % verts.length];
      const exx = q.x - p.x;
      const eyy = q.y - p.y;
      const len = Math.hypot(exx, eyy) || 1;
      // Both candidate normals; pick the one facing away from the centroid.
      let nx = -eyy / len;
      let ny = exx / len;
      if (nx * (p.x - poly.x) + ny * (p.y - poly.y) < 0) {
        nx = -nx;
        ny = -ny;
      }
      const d = (circle.x - p.x) * nx + (circle.y - p.y) * ny;
      if (d < bestEdgeDist) {
        bestEdgeDist = d;
        enx = nx;
        eny = ny;
        ex = circle.x - nx * d;
        ey = circle.y - ny * d;
      }
    }
    return { nx: enx, ny: eny, pen: circle.r + bestEdgeDist, x: ex, y: ey };
  }
  const nx = (circle.x - bestX) / (dist || 1);
  const ny = (circle.y - bestY) / (dist || 1);
  return { nx, ny, pen: circle.r - dist, x: bestX, y: bestY };
}

function closestPointOnSegment(p, q, x, y) {
  const ex = q.x - p.x;
  const ey = q.y - p.y;
  const len2 = ex * ex + ey * ey || 1;
  let t = ((x - p.x) * ex + (y - p.y) * ey) / len2;
  t = Math.max(0, Math.min(1, t));
  return { x: p.x + ex * t, y: p.y + ey * t };
}

export function pointInConvex(verts, x, y) {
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

// Separating-axis test between two convex polygons. On overlap, returns the
// least-penetration axis (oriented from a to b) and a contact point made
// from whichever vertices have sunk into the other shape.
function polyPoly(a, b) {
  let minOverlap = Infinity;
  let bestNx = 0;
  let bestNy = 0;
  for (const poly of [a, b]) {
    const verts = poly.worldVerts;
    for (let i = 0; i < verts.length; i++) {
      const p = verts[i];
      const q = verts[(i + 1) % verts.length];
      let nx = -(q.y - p.y);
      let ny = q.x - p.x;
      const len = Math.hypot(nx, ny) || 1;
      nx /= len;
      ny /= len;
      const pa = projectRange(a, nx, ny);
      const pb = projectRange(b, nx, ny);
      const overlap = Math.min(pa.max, pb.max) - Math.max(pa.min, pb.min);
      if (overlap <= 0) return null;
      if (overlap < minOverlap) {
        minOverlap = overlap;
        bestNx = nx;
        bestNy = ny;
      }
    }
  }
  // Orient the normal from a toward b.
  if (bestNx * (b.x - a.x) + bestNy * (b.y - a.y) < 0) {
    bestNx = -bestNx;
    bestNy = -bestNy;
  }
  // Contact point: the average of the vertices each polygon has sunk into
  // the other (the middle of the shared edge for a face resting on a face).
  let px = 0;
  let py = 0;
  let count = 0;
  for (const v of b.worldVerts) {
    if (pointInConvex(a.worldVerts, v.x, v.y)) {
      px += v.x;
      py += v.y;
      count++;
    }
  }
  for (const v of a.worldVerts) {
    if (pointInConvex(b.worldVerts, v.x, v.y)) {
      px += v.x;
      py += v.y;
      count++;
    }
  }
  if (count === 0) {
    px = (a.x + b.x) / 2;
    py = (a.y + b.y) / 2;
  } else {
    px /= count;
    py /= count;
  }
  return { nx: bestNx, ny: bestNy, pen: minOverlap, x: px, y: py };
}

function projectRange(body, nx, ny) {
  let min = Infinity;
  let max = -Infinity;
  for (const v of body.worldVerts) {
    const d = v.x * nx + v.y * ny;
    if (d < min) min = d;
    if (d > max) max = d;
  }
  return { min, max };
}

function applyImpulse(body, jx, jy, px, py) {
  const im = effInvMass(body);
  if (im === 0 && effInvInertia(body) === 0) return;
  body.vx += jx * im;
  body.vy += jy * im;
  const rx = px - body.x;
  const ry = py - body.y;
  body.spin += effInvInertia(body) * (rx * jy - ry * jx);
}

export function solveContacts(contacts, world, h) {
  for (const c of contacts) {
    const a = c.a;
    const b = c.b;
    const ima = effInvMass(a);
    const imb = effInvMass(b);
    if (ima === 0 && imb === 0) continue;
    const iia = effInvInertia(a);
    const iib = effInvInertia(b);
    const rax = c.x - a.x;
    const ray = c.y - a.y;
    const rbx = c.x - b.x;
    const rby = c.y - b.y;

    // --- normal impulse, accumulated and clamped to pushes only ---
    // The target separating speed is the larger of the bounce and a
    // Baumgarte bias proportional to penetration: the bias is what lets a
    // tall stack hold its own weight instead of slowly sinking through
    // itself, because support no longer waits for the positional pass.
    const rv = relPointVelocity(a, b, c.x, c.y);
    const vn = rv.x * c.nx + rv.y * c.ny;
    const raCrossN = rax * c.ny - ray * c.nx;
    const rbCrossN = rbx * c.ny - rby * c.nx;
    const kn = ima + imb + iia * raCrossN * raCrossN + iib * rbCrossN * rbCrossN;
    const bounce = c.vn0 < -55 ? -c.restitution * c.vn0 : 0;
    const bias = Math.min(140, (0.12 / h) * Math.max(0, c.pen - 0.6));
    const target = Math.max(bounce, bias);
    let lambda = (target - vn) / kn;
    const newAccN = Math.max(0, c.accN + lambda);
    lambda = newAccN - c.accN;
    c.accN = newAccN;
    applyImpulse(a, -lambda * c.nx, -lambda * c.ny, c.x, c.y);
    applyImpulse(b, lambda * c.nx, lambda * c.ny, c.x, c.y);

    if (!c.reported && c.vn0 < -150) {
      c.reported = true;
      world.impacts.push({ x: c.x, y: c.y, speed: -c.vn0, a: a.materialKey, b: b.materialKey });
    }

    // --- friction impulse along the tangent, capped by mu * normal load ---
    const rv2 = relPointVelocity(a, b, c.x, c.y);
    const tx = -c.ny;
    const ty = c.nx;
    const vt = rv2.x * tx + rv2.y * ty;
    const raCrossT = rax * ty - ray * tx;
    const rbCrossT = rbx * ty - rby * tx;
    const kt = ima + imb + iia * raCrossT * raCrossT + iib * rbCrossT * rbCrossT;
    let lambdaT = -vt / kt;
    const maxFriction = c.friction * c.accN;
    const newAccT = Math.max(-maxFriction, Math.min(maxFriction, c.accT + lambdaT));
    lambdaT = newAccT - c.accT;
    c.accT = newAccT;
    applyImpulse(a, -lambdaT * tx, -lambdaT * ty, c.x, c.y);
    applyImpulse(b, lambdaT * tx, lambdaT * ty, c.x, c.y);
  }
}
