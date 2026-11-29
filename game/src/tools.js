// tools.js — the workshop tools of LOOSE BOLTS: part placement with a live
// ghost, the grab hand, spring/rope/axle connectors, the eraser and the
// bomb, plus the wiring between the HTML toolbar and those tools.

import { makeBox, makeCircle, makeWedge, pointInBody } from './engine.js';
import { DistanceJoint, RevoluteJoint, MouseJoint } from './joints.js';
import { groundTop } from './scenes.js';

export const PART_DEFS = {
  box: { label: 'Box', shape: 'box', w: 46, h: 46 },
  plank: { label: 'Plank', shape: 'box', w: 132, h: 20 },
  ball: { label: 'Ball', shape: 'circle', r: 20 },
  wheel: { label: 'Wheel', shape: 'circle', r: 19 },
  wedge: { label: 'Wedge', shape: 'wedge', w: 76, h: 54 },
};

export const CONNECT_TOOLS = ['spring', 'rope', 'axle'];

export function createTools(world, ui, hooks = {}) {
  const tools = {
    tool: 'box',
    materialKey: 'wood',
    sizeScale: 1,
    angle: 0,
    motorOn: false,
    dragStart: null,

    setTool(name) {
      tools.tool = name;
      ui.connectStart = null;
      document.querySelectorAll('[data-tool]').forEach((el) => {
        el.classList.toggle('active', el.dataset.tool === name);
      });
    },

    setMaterial(key) {
      tools.materialKey = key;
      document.querySelectorAll('[data-material]').forEach((el) => {
        el.classList.toggle('active', el.dataset.material === key);
      });
    },

    rotateGhost(dir) {
      tools.angle += dir * (Math.PI / 12);
    },

    ghostDescriptor() {
      if (!PART_DEFS[tools.tool] || tools.dragStart) return null;
      const def = PART_DEFS[tools.tool];
      const s = tools.sizeScale;
      return {
        shape: def.shape,
        materialKey: tools.materialKey,
        x: ui.mouse.x,
        y: ui.mouse.y,
        angle: tools.angle,
        w: (def.w || 0) * s,
        h: (def.h || 0) * s,
        r: (def.r || 0) * s,
      };
    },

    dragGhost() {
      if (!tools.dragStart || !PART_DEFS[tools.tool]) return null;
      const d = tools.dragStart;
      return {
        shape: 'box',
        materialKey: tools.materialKey,
        x: (d.x + ui.mouse.x) / 2,
        y: (d.y + ui.mouse.y) / 2,
        angle: 0,
        w: Math.abs(ui.mouse.x - d.x),
        h: Math.abs(ui.mouse.y - d.y),
        r: 0,
      };
    },

    spawnPart(x, y, w, h) {
      const def = PART_DEFS[tools.tool];
      const s = tools.sizeScale;
      const mat = tools.materialKey;
      const gy = groundTop(world);
      const cy = Math.min(y, gy - 6);
      let body;
      if (def.shape === 'circle') {
        body = makeCircle(x, cy, def.r * s, mat);
        if (tools.tool === 'wheel') body.tag = 'wheel';
      } else if (def.shape === 'wedge') {
        body = makeWedge(x, cy, def.w * s, def.h * s, mat, { angle: tools.angle });
      } else {
        // Drag-sized boxes are axis-aligned; click-placed parts keep the
        // ghost's rotation.
        const ang = w || h ? 0 : tools.angle;
        body = makeBox(x, cy, w || def.w * s, h || def.h * s, mat, { angle: ang });
      }
      body.wake();
      world.addBody(body);
      if (hooks.onSpawn) hooks.onSpawn(body);
      return body;
    },

    pickBody(x, y, includeStatic) {
      for (let i = world.bodies.length - 1; i >= 0; i--) {
        const b = world.bodies[i];
        if (b.isStatic && !includeStatic) continue;
        if (pointInBody(b, x, y)) return b;
      }
      return null;
    },

    pointerDown(x, y) {
      const tool = tools.tool;
      if (PART_DEFS[tool]) {
        const def = PART_DEFS[tool];
        if (def.shape === 'box') {
          tools.dragStart = { x, y };
        } else {
          tools.spawnPart(x, y);
        }
        return;
      }
      if (tool === 'grab') {
        const body = tools.pickBody(x, y, false);
        if (body) {
          body.wake();
          ui.mouseJoint = new MouseJoint(body, x, y);
          world.addJoint(ui.mouseJoint);
        }
        return;
      }
      if (CONNECT_TOOLS.includes(tool)) {
        const body = tools.pickBody(x, y, true);
        if (!body) return;
        if (!ui.connectStart) {
          ui.connectStart = { body, local: body.worldToLocal(x, y), x, y };
          return;
        }
        const first = ui.connectStart;
        ui.connectStart = null;
        if (first.body === body && tool !== 'axle') return;
        if (tool === 'axle') {
          const joint = new RevoluteJoint(first.body, body, x, y, {
            motorSpeed: tools.motorOn ? 12 : 0,
          });
          world.addJoint(joint);
        } else {
          const localB = body.worldToLocal(x, y);
          world.addJoint(new DistanceJoint(first.body, body, first.local, localB, tool));
        }
        if (hooks.onConnect) hooks.onConnect();
        return;
      }
      if (tool === 'delete') {
        const body = tools.pickBody(x, y, false);
        if (body) world.removeBody(body);
        return;
      }
      if (tool === 'bomb') {
        world.explode(x, y);
        if (hooks.onBomb) hooks.onBomb(x, y);
      }
    },

    pointerMove(x, y, buttons) {
      if (ui.mouseJoint) ui.mouseJoint.target = { x, y };
      if (tools.tool === 'delete' && buttons) {
        const body = tools.pickBody(x, y, false);
        if (body) world.removeBody(body);
      }
    },

    pointerUp(x, y) {
      if (ui.mouseJoint) {
        world.removeJoint(ui.mouseJoint);
        ui.mouseJoint = null;
      }
      if (tools.dragStart) {
        const d = tools.dragStart;
        tools.dragStart = null;
        const w = Math.abs(x - d.x);
        const h = Math.abs(y - d.y);
        if (w > 12 && h > 10) {
          tools.spawnPart((x + d.x) / 2, (y + d.y) / 2, Math.min(w, 430), Math.min(h, 300));
        } else {
          tools.spawnPart(d.x, d.y);
        }
      }
    },

    cancelConnect() {
      ui.connectStart = null;
    },
  };
  return tools;
}

// Wire every toolbar control in index.html to the tools and scene actions.
export function bindToolbar(tools, world, actions) {
  document.querySelectorAll('[data-tool]').forEach((el) => {
    el.addEventListener('click', () => tools.setTool(el.dataset.tool));
  });
  document.querySelectorAll('[data-material]').forEach((el) => {
    el.addEventListener('click', () => tools.setMaterial(el.dataset.material));
  });
  document.querySelectorAll('[data-scene]').forEach((el) => {
    el.addEventListener('click', () => actions.loadScene(el.dataset.scene));
  });
  const gravity = document.getElementById('gravity');
  gravity.addEventListener('input', () => {
    world.gravity = Number(gravity.value);
  });
  const size = document.getElementById('size');
  size.addEventListener('input', () => {
    tools.sizeScale = Number(size.value);
  });
  const motor = document.getElementById('motor');
  motor.addEventListener('change', () => {
    tools.motorOn = motor.checked;
  });
  document.getElementById('pause-btn').addEventListener('click', (e) => {
    actions.togglePause();
    e.currentTarget.textContent = actions.isPaused() ? '▶ Play' : '⏸ Pause';
  });
  document.getElementById('step-btn').addEventListener('click', () => actions.stepOnce());
  document.getElementById('clear-btn').addEventListener('click', () => actions.clearAll());
  document.getElementById('challenge-btn').addEventListener('click', () => actions.loadScene('crates'));
}
