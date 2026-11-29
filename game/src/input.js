// input.js — mouse and keyboard for LOOSE BOLTS: translates DOM events on
// the canvas into tool actions, keeps the shared cursor position fresh, and
// owns the shortcuts (R rotates the ghost, Space pauses, G grabs, B bombs).

const QUICK_TOOLS = { 1: 'box', 2: 'plank', 3: 'ball', 4: 'wheel', 5: 'wedge' };

export function attachInput(canvas, tools, ui, hooks = {}) {
  function toWorld(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (canvas.width / rect.width),
      y: (e.clientY - rect.top) * (canvas.height / rect.height),
    };
  }

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    const p = toWorld(e);
    ui.mouse = p;
    if (hooks.onFirstGesture) hooks.onFirstGesture();
    tools.pointerDown(p.x, p.y);
  });

  canvas.addEventListener('pointermove', (e) => {
    const p = toWorld(e);
    ui.mouse = p;
    tools.pointerMove(p.x, p.y, e.buttons);
  });

  canvas.addEventListener('pointerup', (e) => {
    const p = toWorld(e);
    ui.mouse = p;
    tools.pointerUp(p.x, p.y);
  });

  canvas.addEventListener('pointercancel', () => {
    tools.pointerUp(ui.mouse.x, ui.mouse.y);
  });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    tools.rotateGhost(e.deltaY > 0 ? 1 : -1);
  }, { passive: false });

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  window.addEventListener('keydown', (e) => {
    if (e.key === ' ') {
      e.preventDefault();
      if (hooks.togglePause) hooks.togglePause();
    } else if (e.key === 'r' || e.key === 'R') {
      tools.rotateGhost(e.shiftKey ? -1 : 1);
    } else if (e.key === 'Escape') {
      tools.cancelConnect();
    } else if (e.key === 'g' || e.key === 'G') {
      tools.setTool('grab');
    } else if (e.key === 'b' || e.key === 'B') {
      tools.setTool('bomb');
    } else if (QUICK_TOOLS[e.key]) {
      tools.setTool(QUICK_TOOLS[e.key]);
    }
  });
}
