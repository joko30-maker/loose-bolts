// scenes.js — one-click builds for LOOSE BOLTS: the enclosure (ground and
// walls), a motorised car other scenes reuse, and the preset scenes the
// toolbar buttons load. Every scene returns its flag zone, if it has one.

import { makeBox, makeCircle, makeWedge } from './engine.js';
import { RevoluteJoint, DistanceJoint } from './joints.js';

export function groundTop(world) {
  return world.height - 38;
}

// (Re)build the static ground from [x1, x2] segments plus the side walls.
// The bridge scene is the one that asks for a gap. Scene fixtures from a
// previous scene (cranes, ramps, shelves — all tagged 'beam') are removed
// too, or they would leak into the next scene and overlap its parts.
export function buildEnclosure(world, segments = null) {
  world.bodies = world.bodies.filter(
    (b) => b.tag !== 'ground' && b.tag !== 'wall' && b.tag !== 'beam',
  );
  const gy = groundTop(world);
  const spans = segments || [[-20, world.width + 20]];
  for (const [x1, x2] of spans) {
    const ground = makeBox((x1 + x2) / 2, gy + 19, x2 - x1, 38, 'steel', { isStatic: true });
    ground.tag = 'ground';
    world.addBody(ground);
  }
  for (const x of [-24, world.width + 24]) {
    const wall = makeBox(x, world.height / 2, 44, world.height * 2, 'steel', { isStatic: true });
    wall.tag = 'wall';
    world.addBody(wall);
  }
}

// A little workshop car: wooden chassis, rubber wheels, axle joints. With a
// motor speed the axles drive it; parked cars get free axles. The wheel tops
// just kiss the chassis underside so the axles never fight a collision.
export function buildCar(world, x, floorY, motorSpeed = 0) {
  // The chassis rides 6px clear of the wheel tops: its weight must travel
  // through the axles, never through tyre-to-body contact (that contact's
  // friction locks the wheels solid once it starts carrying load).
  const chassis = makeBox(x, floorY - 52, 118, 24, 'wood');
  chassis.tag = 'car';
  world.addBody(chassis);
  const cabin = makeBox(x, floorY - 76, 52, 22, 'steel');
  cabin.tag = 'car';
  world.addBody(cabin);
  const wheels = [];
  for (const dx of [-40, 40]) {
    const wheel = makeCircle(x + dx, floorY - 17, 17, 'rubber');
    wheel.tag = 'wheel';
    world.addBody(wheel);
    wheels.push(wheel);
    world.addJoint(new RevoluteJoint(chassis, wheel, wheel.x, wheel.y, { motorSpeed }));
  }
  // The cabin is decoration unless pinned: two short rods keep it aboard.
  world.addJoint(new DistanceJoint(chassis, cabin, { x: -20, y: -12 }, { x: -20, y: 11 }, 'rod'));
  world.addJoint(new DistanceJoint(chassis, cabin, { x: 20, y: -12 }, { x: 20, y: 11 }, 'rod'));
  return { chassis, wheels };
}

function stackTower(world, cx, baseY, levels, w = 46, h = 34, materialKey = 'wood') {
  let top = baseY;
  for (let i = 0; i < levels; i++) {
    const b = makeBox(cx, top - h / 2, w, h, materialKey);
    world.addBody(b);
    top -= h;
  }
  return top;
}

export function sceneTower(world) {
  world.clearDynamics();
  buildEnclosure(world);
  const gy = groundTop(world);
  const cx = world.width * 0.5;
  let y = gy;
  for (let i = 0; i < 6; i++) {
    const plank = makeBox(cx, y - 9, 168, 18, i % 2 ? 'steel' : 'wood');
    world.addBody(plank);
    y -= 18;
    const left = makeBox(cx - 56, y - 22, 44, 44, 'wood');
    const right = makeBox(cx + 56, y - 22, 44, 44, 'wood');
    world.addBody(left);
    world.addBody(right);
    y -= 44;
  }
  const cap = makeBox(cx, y - 11, 120, 22, 'steel');
  world.addBody(cap);
  const ball = makeCircle(cx, y - 34, 13, 'rubber');
  world.addBody(ball);
  const crate = makeBox(world.width * 0.2, gy - 21, 42, 42, 'gold', { golden: true });
  world.addBody(crate);
  return { flag: null };
}

export function sceneBridge(world) {
  world.clearDynamics();
  const W = world.width;
  const gy = groundTop(world);
  const gapL = W * 0.44;
  const gapR = W * 0.68;
  buildEnclosure(world, [[-20, gapL], [gapR, W + 20]]);
  // The deck lies flush with the banks so the car can drive straight on:
  // two planks butted over the middle of the gap, ends resting on the
  // ground tops, pinned together by a pair of short rods at the joint.
  const mid = (gapL + gapR) / 2;
  const deckY = gy - 7;
  const left = world.addBody(makeBox((gapL - 70 + mid) / 2, deckY, mid - gapL + 70, 14, 'wood'));
  const right = world.addBody(makeBox((mid + gapR + 70) / 2, deckY, gapR + 70 - mid, 14, 'wood'));
  const halfL = (mid - gapL + 70) / 2;
  const halfR = (gapR + 70 - mid) / 2;
  world.addJoint(new DistanceJoint(left, right, { x: halfL - 12, y: -4 }, { x: -halfR + 12, y: -4 }, 'rod'));
  world.addJoint(new DistanceJoint(left, right, { x: halfL - 12, y: 4 }, { x: -halfR + 12, y: 4 }, 'rod'));
  // A static pier rises from the chasm to carry the butt joint — two
  // planks on friction alone fold into a V under the car's weight.
  const pier = makeBox(mid, gy + 47, 34, 90, 'steel', { isStatic: true });
  pier.tag = 'beam';
  world.addBody(pier);
  // Approach wedges smooth the 14px step where the deck meets each bank:
  // a rolling wheel cannot climb that vertical face, but it rolls up a
  // ramp happily. Wedge (x, y) is the centroid: a 90x14 wedge spans
  // x-60..x+30 and y-9.3..y+4.7, flipped for the far side.
  const rampL = makeWedge(gapL - 100, gy - 4.7, 90, 14, 'steel', { isStatic: true });
  rampL.tag = 'beam';
  world.addBody(rampL);
  const rampR = makeWedge(gapR + 100, gy - 9.3, 90, 14, 'steel', { isStatic: true, angle: Math.PI });
  rampR.tag = 'beam';
  world.addBody(rampR);
  buildCar(world, 120, gy, 12.5);
  const crate = makeBox(W - 45, gy - 21, 42, 42, 'gold', { golden: true });
  world.addBody(crate);
  return {
    golden: [crate],
    // The crate waits past the flag line; the zone itself must start
    // empty or the challenge would complete itself at spawn.
    flag: { x: W - 170, y: gy - 96, w: 100, h: 96, reached: false },
  };
}

export function sceneCar(world) {
  world.clearDynamics();
  buildEnclosure(world);
  const W = world.width;
  const gy = groundTop(world);
  // A big static wedge is the launch ramp; the car starts at full motor.
  // Wedge (x, y) is the triangle's centroid, not its bounding-box centre:
  // for a 300x150 ramp the shape spans x-200..x+100 and y-100..y+50, so
  // this puts its foot at (W-450, gy) and its lip at (W-150, gy-150).
  const ramp = makeWedge(W - 250, gy - 50, 300, 150, 'steel', { isStatic: true });
  ramp.tag = 'beam';
  world.addBody(ramp);
  buildCar(world, 130, gy, 15);
  return { flag: { x: W - 150, y: gy - 200, w: 120, h: 200, reached: false } };
}

export function sceneDomino(world) {
  world.clearDynamics();
  buildEnclosure(world);
  const W = world.width;
  const gy = groundTop(world);
  const startX = 210;
  const step = 54;
  const count = Math.floor((W - startX - 190) / step);
  for (let i = 0; i < count; i++) {
    const domino = makeBox(startX + i * step, gy - 43, 15, 86, i % 3 === 2 ? 'ice' : 'wood');
    world.addBody(domino);
  }
  // A ball on a shelf tips the first domino, then physics does the rest.
  const shelf = makeBox(120, gy - 118, 96, 14, 'steel', { isStatic: true });
  shelf.tag = 'beam';
  world.addBody(shelf);
  const ball = makeCircle(96, gy - 141, 15, 'rubber');
  ball.vx = 66;
  world.addBody(ball);
  const lastX = startX + (count - 1) * step;
  const crate = makeBox(lastX + 84, gy - 21, 42, 42, 'gold', { golden: true });
  world.addBody(crate);
  return { flag: { x: lastX + 40, y: gy - 96, w: 110, h: 96, reached: false } };
}

// The castle: two towers, a wall walk and golden crates on top, with a crane
// and wrecking ball alongside. crates lets the cover scene reuse a lighter
// version. The ball starts pulled aside, so it swings as soon as it loads.
export function buildCastle(world, cx, crates = 5) {
  const gy = groundTop(world);
  const leftTop = stackTower(world, cx - 120, gy, 5, 52, 36, 'wood');
  const rightTop = stackTower(world, cx + 120, gy, 5, 52, 36, 'wood');
  // Wall between the towers and a roof plank across the top.
  for (let i = 0; i < 3; i++) {
    const wall = makeBox(cx, gy - 18 - i * 36, 190, 36, 'wood');
    world.addBody(wall);
  }
  const roof = makeBox(cx, Math.min(leftTop, rightTop) - 10, 300, 20, 'steel');
  world.addBody(roof);
  for (const dx of [-120, 120]) {
    const merlon = makeBox(cx + dx, Math.min(leftTop, rightTop) - 32, 40, 24, 'steel');
    world.addBody(merlon);
  }
  const top = Math.min(leftTop, rightTop);
  const spots = [
    [cx - 120, top - 65], // balanced on the left merlon
    [cx + 120, top - 65], // balanced on the right merlon
    [cx, gy - 129], // on the wall walk between the towers
    [cx - 52, top - 41], // on the roof
    [cx + 52, top - 41], // on the roof
  ];
  for (let i = 0; i < Math.min(crates, spots.length); i++) {
    const crate = makeBox(spots[i][0], spots[i][1], 42, 42, 'gold', { golden: true });
    world.addBody(crate);
  }
  // Crane: a static post and arm, a rope, and a heavy steel wrecking ball.
  const craneX = cx - 300;
  const post = makeBox(craneX, gy - 190, 22, 380, 'steel', { isStatic: true });
  post.tag = 'beam';
  world.addBody(post);
  const arm = makeBox(craneX + 88, gy - 372, 196, 18, 'steel', { isStatic: true });
  arm.tag = 'beam';
  world.addBody(arm);
  const anchorX = craneX + 168;
  const anchorY = gy - 363;
  const anchor = makeBox(anchorX, anchorY, 10, 10, 'steel', { isStatic: true });
  anchor.tag = 'beam';
  world.addBody(anchor);
  const ball = makeCircle(anchorX - 128, anchorY + 128, 23, 'steel');
  ball.tag = 'wrecking-ball';
  world.addBody(ball);
  world.addJoint(new DistanceJoint(anchor, ball, { x: 0, y: 0 }, { x: 0, y: 0 }, 'rope'));
  return { leftTop, rightTop };
}

export function sceneCastle(world) {
  world.clearDynamics();
  buildEnclosure(world);
  buildCastle(world, world.width * 0.62, 5);
  return { flag: null };
}

// The cover composition: castle and crane on the right, a tower on the left,
// the car parked in front with a few loose balls for colour.
export function sceneCover(world) {
  world.clearDynamics();
  buildEnclosure(world);
  const gy = groundTop(world);
  buildCastle(world, world.width * 0.66, 3);
  let y = gy;
  for (let i = 0; i < 4; i++) {
    const block = makeBox(world.width * 0.13, y - 22, 58, 44, i % 2 ? 'steel' : 'wood');
    world.addBody(block);
    y -= 44;
  }
  const cap = makeBox(world.width * 0.13, y - 10, 96, 20, 'wood');
  world.addBody(cap);
  buildCar(world, world.width * 0.34, gy, 0);
  const ballA = makeCircle(world.width * 0.47, gy - 16, 16, 'rubber');
  const ballB = makeCircle(world.width * 0.5, gy - 13, 13, 'ice');
  world.addBody(ballA);
  world.addBody(ballB);
  return { flag: null };
}

// The golden-crate challenge on its own: three perches of different heights,
// one crate each, and a wrecking ball plus loose parts to knock them down.
export function sceneCrates(world) {
  world.clearDynamics();
  buildEnclosure(world);
  const W = world.width;
  const gy = groundTop(world);
  const perches = [
    [W * 0.3, 3],
    [W * 0.52, 5],
    [W * 0.74, 4],
  ];
  for (const [cx, levels] of perches) {
    const top = stackTower(world, cx, gy, levels, 50, 36, 'steel');
    const crate = makeBox(cx, top - 21, 42, 42, 'gold', { golden: true });
    world.addBody(crate);
  }
  const ball = makeCircle(W * 0.12, gy - 120, 21, 'steel');
  world.addBody(ball);
  const loose = makeCircle(W * 0.12, gy - 60, 15, 'rubber');
  world.addBody(loose);
  const plank = makeBox(W * 0.9, gy - 9, 150, 18, 'wood');
  world.addBody(plank);
  return { flag: null };
}
