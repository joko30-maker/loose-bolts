// materials.js — the stuff LOOSE BOLTS parts are made of.
// Each material carries the physics numbers the engine reads (density drives
// mass, friction and restitution are combined pairwise at contact time) plus
// the paint recipe the renderer uses, so a part's look and feel never drift
// apart: steel is heavy and grey-blue wherever it shows up.

export const MATERIALS = {
  wood: {
    label: 'Wood',
    density: 0.85,
    friction: 0.55,
    restitution: 0.08,
    base: '#b5803f',
    dark: '#7d5525',
    light: '#d9a55e',
    swatch: '#b5803f',
  },
  steel: {
    label: 'Steel',
    density: 2.7,
    friction: 0.32,
    restitution: 0.24,
    base: '#8fa3b8',
    dark: '#5b6d80',
    light: '#c3d2e0',
    swatch: '#8fa3b8',
  },
  rubber: {
    label: 'Rubber',
    density: 0.7,
    friction: 0.95,
    restitution: 0.84,
    base: '#d84f3d',
    dark: '#9c3226',
    light: '#f0836f',
    swatch: '#d84f3d',
  },
  ice: {
    label: 'Ice',
    density: 0.95,
    friction: 0.03,
    restitution: 0.12,
    base: '#bfe6f2',
    dark: '#7fb8cc',
    light: '#eefaff',
    swatch: '#bfe6f2',
  },
  gold: {
    label: 'Golden crate',
    density: 3.1,
    friction: 0.42,
    restitution: 0.16,
    base: '#f2b824',
    dark: '#b97f0e',
    light: '#ffd95e',
    swatch: '#f2b824',
  },
};

export const MATERIAL_KEYS = ['wood', 'steel', 'rubber', 'ice'];

// Pairwise mixes, Box2D-flavoured: friction by geometric mean so ice really
// does make everything slide, bounce by max so rubber bounces off anything.
export function mixFriction(a, b) {
  return Math.sqrt(a.friction * b.friction);
}

export function mixRestitution(a, b) {
  return Math.max(a.restitution, b.restitution);
}
