// main.js — LOOSE BOLTS entry point: builds the world, runs the fixed-step
// loop, tracks the challenges (golden crates, flag zone, tower height),
// plays the tiny synthesized sounds, and stages scenes from ?scene= links.

import { World, makeBox, makeCircle, makeWedge } from './engine.js';
import { DistanceJoint, RevoluteJoint } from './joints.js';
import { drawWorld } from './render.js';
import { createTools, bindToolbar } from './tools.js';
import { attachInput } from './input.js';
import {
  buildEnclosure, groundTop,
  sceneTower, sceneBridge, sceneCar, sceneDomino, sceneCastle, sceneCover, sceneCrates,
} from './scenes.js';

const canvas = document.getElementById('stage');
const ctx = canvas.getContext('2d');

const SCENES = {
  cover: sceneCover,
  tower: sceneTower,
  bridge: sceneBridge,
  car: sceneCar,
  domino: sceneDomino,
  castle: sceneCastle,
  crates: sceneCrates,
};

const world = new World(1024, 768);
const ui = {
  mouse: { x: 0, y: 0 },
  ghost: null,
  connectStart: null,
  mouseJoint: null,
  flag: null,
  groundY: 0,
  banner: null,
  towerNowPx: null,
  towerBestPx: null,
};

const state = {
  paused: false,
  sceneName: 'cover',
  flag: null,
  banner: null,
  cratesWon: false,
  simTime: 0,
  staged: [],
};

const tools = createTools(world, ui, {
  onBomb: () => playNoise(0.35, 0.4),
});

function loadScene(name) {
  const builder = SCENES[name] || sceneCover;
  const result = builder(world);
  state.sceneName = name;
  state.flag = result && result.flag ? result.flag : null;
  ui.flag = state.flag;
  state.cratesWon = false;
  ui.towerBestPx = null;
  syncHudLabels();
}

function showBanner(text, seconds = 2.8) {
  state.banner = { text, ttl: seconds };
}

function fitCanvas() {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (w === 0 || h === 0) return;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    world.width = w;
    world.height = h;
    ui.groundY = groundTop(world);
    loadScene(state.sceneName);
  }
}

// --- challenges -----------------------------------------------------------

function angleDelta(a) {
  let d = a % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

function trackChallenges() {
  // Golden crates: knocked when shoved, dropped or tipped from home.
  const golds = world.bodies.filter((b) => b.golden);
  let down = 0;
  for (const g of golds) {
    const moved = Math.hypot(g.x - g.homeX, g.y - g.homeY);
    if (moved > 48 || angleDelta(g.angle) > 0.85) down++;
  }
  if (golds.length > 0 && down === golds.length && !state.cratesWon) {
    state.cratesWon = true;
    showBanner('ALL GOLDEN CRATES DOWN!');
    for (const g of golds) {
      world.spawnDust(g.x, g.y, 10, { speed: 240, color: '#ffd95e', size: 4, life: 0.9, grav: 320 });
    }
    playArpeggio();
  }
  // Flag zone: any dynamic part reaching it wins the flag.
  if (state.flag && !state.flag.reached) {
    const f = state.flag;
    for (const b of world.bodies) {
      if (b.isStatic) continue;
      if (b.x > f.x && b.x < f.x + f.w && b.y > f.y && b.y < f.y + f.h) {
        f.reached = true;
        showBanner('FLAG REACHED!');
        world.spawnDust(f.x + f.w / 2, f.y + f.h / 2, 22, { speed: 260, color: '#54c76a', size: 4, life: 0.9, grav: 300 });
        playArpeggio();
        break;
      }
    }
  }
  // Tower meter: highest point any dynamic part reaches.
  let top = null;
  for (const b of world.bodies) {
    if (b.isStatic) continue;
    if (top === null || b.aabb.minY < top) top = b.aabb.minY;
  }
  ui.towerNowPx = top;
  if (top !== null && (ui.towerBestPx === null || top < ui.towerBestPx)) {
    ui.towerBestPx = top;
  }
  return { goldTotal: golds.length, goldDown: down };
}

// --- HUD ------------------------------------------------------------------

const hudBodies = document.getElementById('hud-bodies');
const hudCrates = document.getElementById('hud-crates');
const hudFlag = document.getElementById('hud-flag');

function syncHudLabels() {
  hudFlag.textContent = state.flag ? (state.flag.reached ? 'Flag: reached!' : 'Flag: waiting') : 'Flag: —';
}

function refreshHud(stats) {
  const dynamics = world.bodies.reduce((n, b) => n + (b.isStatic ? 0 : 1), 0);
  hudBodies.textContent = `Parts: ${dynamics}`;
  hudCrates.textContent = stats.goldTotal
    ? `Golden crates: ${stats.goldDown}/${stats.goldTotal} down`
    : 'Golden crates: —';
  if (state.flag) hudFlag.textContent = state.flag.reached ? 'Flag: reached!' : 'Flag: waiting';
}

// --- sound (synthesized, no audio files) -----------------------------------

let audioCtx = null;
let lastThudAt = 0;

function ensureAudio() {
  if (!audioCtx) {
    try {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    } catch {
      audioCtx = null;
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
}

function playNoise(seconds, volume) {
  if (!audioCtx) return;
  const len = Math.floor(audioCtx.sampleRate * seconds);
  const buffer = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = audioCtx.createBufferSource();
  src.buffer = buffer;
  const filter = audioCtx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 700;
  const gain = audioCtx.createGain();
  gain.gain.value = volume;
  src.connect(filter).connect(gain).connect(audioCtx.destination);
  src.start();
}

function playTone(freq, delay, seconds = 0.12, volume = 0.12) {
  if (!audioCtx) return;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  const t0 = audioCtx.currentTime + delay;
  osc.type = 'triangle';
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(volume, t0);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + seconds);
  osc.connect(gain).connect(audioCtx.destination);
  osc.start(t0);
  osc.stop(t0 + seconds);
}

function playArpeggio() {
  playTone(523, 0);
  playTone(659, 0.09);
  playTone(784, 0.18);
}

function drainImpacts() {
  const now = performance.now();
  for (const hit of world.impacts) {
    if (hit.speed > 300) {
      world.spawnDust(hit.x, hit.y, 3, { speed: 90, color: '#c9b18a', size: 3.4, life: 0.5 });
      if (now - lastThudAt > 80) {
        lastThudAt = now;
        playNoise(0.07, Math.min(0.2, hit.speed / 5000));
      }
    }
  }
  world.impacts.length = 0;
}

// --- staging for screenshots ----------------------------------------------

function applyStaging() {
  const params = new URLSearchParams(location.search);
  const scene = params.get('scene') || 'cover';
  if (scene === 'collapse') {
    // The tall tower plus a bomb at its base: the castle's own wrecking
    // ball gets to its walls first and the collapse is over too quietly.
    loadScene('tower');
    state.staged.push({
      at: 0.8,
      fn: () => {
        world.explode(world.width * 0.5, groundTop(world) - 30, 210, 720);
        playNoise(0.35, 0.4);
      },
    });
  } else if (scene === 'flight') {
    loadScene('car');
  } else {
    loadScene(scene);
  }
}

// --- boot and loop ----------------------------------------------------------

buildEnclosure(world);
fitCanvas();
applyStaging();
tools.setTool('box');
tools.setMaterial('wood');

bindToolbar(tools, world, {
  loadScene,
  togglePause: () => {
    state.paused = !state.paused;
  },
  isPaused: () => state.paused,
  stepOnce: () => {
    if (state.paused) {
      world.step(1 / 60);
      trackChallenges();
    }
  },
  clearAll: () => {
    world.clearDynamics();
    state.flag = null;
    ui.flag = null;
    state.cratesWon = false;
    syncHudLabels();
  },
});

attachInput(canvas, tools, ui, {
  togglePause: () => {
    state.paused = !state.paused;
    const btn = document.getElementById('pause-btn');
    btn.textContent = state.paused ? '▶ Play' : '⏸ Pause';
  },
  onFirstGesture: ensureAudio,
});

window.addEventListener('resize', fitCanvas);

let lastStamp = performance.now();
let accumulator = 0;

function frame(now) {
  requestAnimationFrame(frame);
  let elapsed = (now - lastStamp) / 1000;
  lastStamp = now;
  if (elapsed > 0.12) elapsed = 0.12;
  accumulator += elapsed;
  const dt = 1 / 60;
  let steps = 0;
  while (accumulator >= dt && steps < 3) {
    if (!state.paused) {
      world.step(dt);
      state.simTime += dt;
      for (const job of state.staged) {
        if (!job.done && state.simTime >= job.at) {
          job.done = true;
          job.fn();
        }
      }
      drainImpacts();
    }
    accumulator -= dt;
    steps++;
  }
  if (steps > 0 && !state.paused) {
    const stats = trackChallenges();
    refreshHud(stats);
  }
  if (state.banner) {
    state.banner.ttl -= elapsed;
    if (state.banner.ttl <= 0) state.banner = null;
  }
  ui.banner = state.banner;
  ui.ghost = tools.dragStart ? tools.dragGhost() : tools.ghostDescriptor();
  drawWorld(ctx, world, ui);
}

requestAnimationFrame(frame);

// Playtest hook: lets automated checks drive the game and read its state.
window.__looseBolts = {
  world,
  state,
  ui,
  tools,
  loadScene,
  factories: { makeBox, makeCircle, makeWedge },
  jointKinds: { DistanceJoint, RevoluteJoint },
  bodyCount: () => world.bodies.filter((b) => !b.isStatic).length,
  dynamics: () => world.bodies.filter((b) => !b.isStatic),
  explode: (x, y) => world.explode(x, y),
  ready: true,
};
