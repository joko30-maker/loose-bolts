// render.js — everything LOOSE BOLTS draws. Materials are painted
// procedurally (wood grain, steel rivets, ice streaks, rubber shine) so the
// game needs no image files; joints change colour as their strain grows.

import { MATERIALS } from './materials.js';

export function drawWorld(ctx, world, ui) {
  const W = world.width;
  const H = world.height;
  drawWorkshop(ctx, W, H, ui.groundY);

  if (ui.flag) drawFlagZone(ctx, ui.flag);
  drawJoints(ctx, world);
  for (const body of world.bodies) drawBody(ctx, body);
  drawAxleHubs(ctx, world);
  drawParticles(ctx, world);
  drawFlashes(ctx, world);

  if (ui.connectStart) drawConnectPreview(ctx, ui);
  if (ui.ghost) drawGhost(ctx, ui.ghost);
  drawHeightMeter(ctx, world, ui);
  if (ui.banner) drawBanner(ctx, ui.banner, W);
}

function drawWorkshop(ctx, W, H, groundY) {
  const wall = ctx.createLinearGradient(0, 0, 0, groundY);
  wall.addColorStop(0, '#31435a');
  wall.addColorStop(1, '#243447');
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, W, groundY);
  // Pegboard holes: a quiet dot grid so placed parts read against the wall.
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  for (let x = 18; x < W; x += 36) {
    for (let y = 16; y < groundY - 8; y += 36) {
      ctx.fillRect(x, y, 3, 3);
    }
  }
  // The workbench top the ground body sits on.
  ctx.fillStyle = '#6d4c2a';
  ctx.fillRect(0, groundY, W, H - groundY);
  ctx.fillStyle = '#573b1f';
  ctx.fillRect(0, groundY, W, 5);
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  for (let x = 40; x < W; x += 130) ctx.fillRect(x, groundY + 8, 3, H - groundY - 12);
  // A warm lamp glow from the top-left corner.
  const glow = ctx.createRadialGradient(90, 30, 10, 90, 30, 420);
  glow.addColorStop(0, 'rgba(255,214,140,0.20)');
  glow.addColorStop(1, 'rgba(255,214,140,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, groundY);
}

function bodyPath(ctx, body) {
  ctx.beginPath();
  if (body.kind === 'circle') {
    ctx.arc(0, 0, body.r, 0, Math.PI * 2);
  } else {
    const v = body.localVerts;
    ctx.moveTo(v[0].x, v[0].y);
    for (let i = 1; i < v.length; i++) ctx.lineTo(v[i].x, v[i].y);
    ctx.closePath();
  }
}

function localBounds(body) {
  if (body.kind === 'circle') return { minX: -body.r, minY: -body.r, maxX: body.r, maxY: body.r };
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const v of body.localVerts) {
    minX = Math.min(minX, v.x);
    maxX = Math.max(maxX, v.x);
    minY = Math.min(minY, v.y);
    maxY = Math.max(maxY, v.y);
  }
  return { minX, minY, maxX, maxY };
}

function drawBody(ctx, body) {
  const mat = body.material;
  ctx.save();
  ctx.translate(body.x, body.y);
  ctx.rotate(body.angle);
  if (body.isStatic) {
    drawStatic(ctx, body);
    ctx.restore();
    return;
  }
  bodyPath(ctx, body);
  ctx.fillStyle = mat.base;
  ctx.fill();
  ctx.save();
  bodyPath(ctx, body);
  ctx.clip();
  paintMaterial(ctx, body, mat);
  ctx.restore();
  bodyPath(ctx, body);
  ctx.lineWidth = 2;
  ctx.strokeStyle = mat.dark;
  ctx.stroke();
  if (body.kind === 'circle') drawCircleDetail(ctx, body, mat);
  if (body.golden) drawSparkle(ctx, 0, 0, 9);
  ctx.restore();
}

function drawStatic(ctx, body) {
  // Beams, ramps and shelves: dark painted steel with bolt heads.
  bodyPath(ctx, body);
  ctx.fillStyle = '#42556b';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#2b3949';
  ctx.stroke();
  const b = localBounds(body);
  ctx.fillStyle = '#2b3949';
  const step = 46;
  for (let x = b.minX + 14; x < b.maxX - 6; x += step) {
    ctx.beginPath();
    ctx.arc(x, (b.minY + b.maxY) / 2, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

function paintMaterial(ctx, body, mat) {
  const b = localBounds(body);
  const w = b.maxX - b.minX;
  const h = b.maxY - b.minY;
  if (body.materialKey === 'wood') {
    ctx.strokeStyle = 'rgba(125,85,37,0.55)';
    ctx.lineWidth = 1.4;
    const rows = Math.max(2, Math.round(h / 13));
    for (let i = 1; i <= rows; i++) {
      const y = b.minY + (h * i) / (rows + 0.5);
      ctx.beginPath();
      ctx.moveTo(b.minX + 3, y);
      ctx.bezierCurveTo(b.minX + w * 0.3, y - 2.5, b.minX + w * 0.7, y + 2.5, b.maxX - 3, y);
      ctx.stroke();
    }
    if (w > h * 2.6) {
      ctx.strokeStyle = 'rgba(125,85,37,0.8)';
      ctx.beginPath();
      ctx.moveTo(0, b.minY + 2);
      ctx.lineTo(0, b.maxY - 2);
      ctx.stroke();
    }
  } else if (body.materialKey === 'steel') {
    const grad = ctx.createLinearGradient(0, b.minY, 0, b.maxY);
    grad.addColorStop(0, mat.light);
    grad.addColorStop(0.5, mat.base);
    grad.addColorStop(1, mat.dark);
    ctx.fillStyle = grad;
    ctx.fillRect(b.minX, b.minY, w, h);
    ctx.fillStyle = mat.dark;
    const inset = Math.min(9, w / 4, h / 4);
    for (const [cx, cy] of [
      [b.minX + inset, b.minY + inset],
      [b.maxX - inset, b.minY + inset],
      [b.minX + inset, b.maxY - inset],
      [b.maxX - inset, b.maxY - inset],
    ]) {
      ctx.beginPath();
      ctx.arc(cx, cy, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (body.materialKey === 'rubber') {
    const grad = ctx.createRadialGradient(-w * 0.22, -h * 0.25, 2, 0, 0, Math.max(w, h) * 0.75);
    grad.addColorStop(0, mat.light);
    grad.addColorStop(1, mat.base);
    ctx.fillStyle = grad;
    ctx.fillRect(b.minX, b.minY, w, h);
  } else if (body.materialKey === 'ice') {
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(b.minX, b.minY, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 3; i++) {
      const x = b.minX + (w * (i + 0.6)) / 3.4;
      ctx.beginPath();
      ctx.moveTo(x, b.maxY - 3);
      ctx.lineTo(x + h * 0.5, b.minY + 3);
      ctx.stroke();
    }
  } else if (body.materialKey === 'gold') {
    const grad = ctx.createLinearGradient(0, b.minY, 0, b.maxY);
    grad.addColorStop(0, mat.light);
    grad.addColorStop(0.55, mat.base);
    grad.addColorStop(1, mat.dark);
    ctx.fillStyle = grad;
    ctx.fillRect(b.minX, b.minY, w, h);
    ctx.strokeStyle = 'rgba(185,127,14,0.85)';
    ctx.lineWidth = 2;
    ctx.strokeRect(b.minX + 5, b.minY + 5, w - 10, h - 10);
  }
}

function drawCircleDetail(ctx, body, mat) {
  if (body.tag === 'wheel') {
    // Tyre, hub and spokes so a rolling wheel reads as rolling.
    ctx.beginPath();
    ctx.arc(0, 0, body.r * 0.98, 0, Math.PI * 2);
    ctx.lineWidth = body.r * 0.3;
    ctx.strokeStyle = '#33383e';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, body.r * 0.34, 0, Math.PI * 2);
    ctx.fillStyle = mat.dark;
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * body.r * 0.8, Math.sin(a) * body.r * 0.8);
      ctx.stroke();
    }
  } else {
    // A single radius line and inner ring show spin on plain balls.
    ctx.beginPath();
    ctx.arc(0, 0, body.r * 0.68, 0, Math.PI * 2);
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(0,0,0,0.18)';
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(body.r * 0.92, 0);
    ctx.strokeStyle = 'rgba(0,0,0,0.3)';
    ctx.stroke();
  }
}

function drawSparkle(ctx, x, y, r) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(255,246,190,0.95)';
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.quadraticCurveTo(0, 0, r, 0);
  ctx.quadraticCurveTo(0, 0, 0, r);
  ctx.quadraticCurveTo(0, 0, -r, 0);
  ctx.quadraticCurveTo(0, 0, 0, -r);
  ctx.fill();
  ctx.restore();
}

function strainColor(strain) {
  const t = Math.min(1, strain);
  return `hsl(${130 - 130 * t} 75% 46%)`;
}

function drawJoints(ctx, world) {
  for (const j of world.joints) {
    if (j.kind === 'axle') continue; // hubs drawn over the bodies instead
    const { pa, pb } = j.anchors();
    ctx.save();
    if (j.kind === 'mouse') {
      ctx.setLineDash([5, 6]);
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.stroke();
    } else if (j.kind === 'spring') {
      ctx.strokeStyle = strainColor(j.strain());
      ctx.lineWidth = 2.4;
      drawCoil(ctx, pa, pb);
    } else if (j.kind === 'rope') {
      const dist = Math.hypot(pb.x - pa.x, pb.y - pa.y);
      const sag = Math.max(2, Math.min(20, (j.rest - dist) * 0.35 + 3));
      ctx.strokeStyle = strainColor(j.strain());
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.quadraticCurveTo((pa.x + pb.x) / 2, (pa.y + pb.y) / 2 + sag, pb.x, pb.y);
      ctx.stroke();
      drawAnchorDot(ctx, pa);
      drawAnchorDot(ctx, pb);
    } else if (j.kind === 'rod') {
      ctx.strokeStyle = strainColor(j.strain());
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.stroke();
      drawAnchorDot(ctx, pa);
      drawAnchorDot(ctx, pb);
    }
    ctx.restore();
  }
}

function drawCoil(ctx, pa, pb) {
  const coils = 9;
  const dx = pb.x - pa.x;
  const dy = pb.y - pa.y;
  const len = Math.hypot(dx, dy) || 1;
  const px = (-dy / len) * 6;
  const py = (dx / len) * 6;
  ctx.beginPath();
  ctx.moveTo(pa.x, pa.y);
  for (let i = 1; i < coils; i++) {
    const t = i / coils;
    const side = i % 2 === 0 ? 1 : -1;
    ctx.lineTo(pa.x + dx * t + px * side, pa.y + dy * t + py * side);
  }
  ctx.lineTo(pb.x, pb.y);
  ctx.stroke();
}

function drawAnchorDot(ctx, p) {
  ctx.beginPath();
  ctx.arc(p.x, p.y, 3.4, 0, Math.PI * 2);
  ctx.fillStyle = '#1d2733';
  ctx.fill();
}

function drawAxleHubs(ctx, world) {
  for (const j of world.joints) {
    if (j.kind !== 'axle') continue;
    const { pa } = j.anchors();
    ctx.beginPath();
    ctx.arc(pa.x, pa.y, 7, 0, Math.PI * 2);
    ctx.fillStyle = '#2b3949';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(pa.x, pa.y, 3, 0, Math.PI * 2);
    ctx.fillStyle = j.motorSpeed ? '#ffb02e' : '#c3d2e0';
    ctx.fill();
  }
}

function drawParticles(ctx, world) {
  for (const p of world.particles) {
    const t = 1 - p.life / p.maxLife;
    ctx.globalAlpha = t * 0.75;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (0.5 + t * 0.5), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawFlashes(ctx, world) {
  for (const f of world.flashes) {
    const t = Math.max(0, f.ttl / 0.32);
    ctx.globalAlpha = t * 0.8;
    ctx.beginPath();
    ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#ffb02e';
    ctx.stroke();
    ctx.globalAlpha = t * 0.25;
    ctx.fillStyle = '#ffd95e';
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawFlagZone(ctx, flag) {
  ctx.save();
  ctx.fillStyle = flag.reached ? 'rgba(84,199,106,0.30)' : 'rgba(84,199,106,0.13)';
  ctx.fillRect(flag.x, flag.y, flag.w, flag.h);
  ctx.setLineDash([7, 6]);
  ctx.strokeStyle = '#54c76a';
  ctx.lineWidth = 2;
  ctx.strokeRect(flag.x, flag.y, flag.w, flag.h);
  ctx.setLineDash([]);
  // Flag pole at the zone's left edge with a chequered flag.
  const poleTop = flag.y - 46;
  ctx.strokeStyle = '#d7dee6';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(flag.x + 4, flag.y + flag.h);
  ctx.lineTo(flag.x + 4, poleTop);
  ctx.stroke();
  const fw = 30;
  const fh = 20;
  const cell = fw / 5;
  for (let cx = 0; cx < 5; cx++) {
    for (let cy = 0; cy < 3; cy++) {
      ctx.fillStyle = (cx + cy) % 2 === 0 ? '#10151b' : '#f2f5f8';
      ctx.fillRect(flag.x + 7 + cx * cell, poleTop + cy * (fh / 3), cell, fh / 3);
    }
  }
  ctx.restore();
}

function drawConnectPreview(ctx, ui) {
  const start = ui.connectStart;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.setLineDash([4, 5]);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(start.x, start.y);
  ctx.lineTo(ui.mouse.x, ui.mouse.y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(start.x, start.y, 6 + Math.sin(performance.now() / 140) * 1.6, 0, Math.PI * 2);
  ctx.strokeStyle = '#ffb02e';
  ctx.stroke();
  ctx.restore();
}

function drawGhost(ctx, ghost) {
  const mat = MATERIALS[ghost.materialKey] || MATERIALS.wood;
  ctx.save();
  ctx.translate(ghost.x, ghost.y);
  ctx.rotate(ghost.angle);
  ctx.globalAlpha = 0.5;
  ctx.beginPath();
  if (ghost.shape === 'circle') {
    ctx.arc(0, 0, ghost.r, 0, Math.PI * 2);
  } else if (ghost.shape === 'wedge') {
    // Wedges are centroid-centred like the real bodies: the triangle's
    // centroid sits on the cursor, not its bounding-box centre.
    ctx.moveTo((-2 * ghost.w) / 3, ghost.h / 3);
    ctx.lineTo(ghost.w / 3, ghost.h / 3);
    ctx.lineTo(ghost.w / 3, (-2 * ghost.h) / 3);
    ctx.closePath();
  } else {
    ctx.rect(-ghost.w / 2, -ghost.h / 2, ghost.w, ghost.h);
  }
  ctx.fillStyle = mat.base;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.setLineDash([6, 4]);
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  ctx.restore();
}

function drawHeightMeter(ctx, world, ui) {
  const x = world.width - 26;
  const top = 56;
  const bottom = ui.groundY - 10;
  const span = bottom - top;
  ctx.save();
  ctx.fillStyle = 'rgba(10,16,22,0.45)';
  ctx.fillRect(x - 5, top - 22, 22, span + 46);
  ctx.fillStyle = '#3d5269';
  ctx.fillRect(x, top, 5, span);
  const metres = (px) => Math.max(0, (ui.groundY - px) / 46);
  if (ui.towerNowPx !== null && ui.towerNowPx !== undefined) {
    const t = Math.min(1, (ui.groundY - ui.towerNowPx) / span);
    ctx.fillStyle = '#ffb02e';
    ctx.fillRect(x, bottom - t * span, 5, t * span);
  }
  if (ui.towerBestPx !== null && ui.towerBestPx !== undefined) {
    const t = Math.min(1, (ui.groundY - ui.towerBestPx) / span);
    const y = bottom - t * span;
    ctx.strokeStyle = '#ffd95e';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - 4, y);
    ctx.lineTo(x + 9, y);
    ctx.stroke();
  }
  ctx.fillStyle = '#d7dee6';
  ctx.font = 'bold 9px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('M', x + 2, top - 10);
  ctx.fillText(metres(ui.towerBestPx ?? ui.groundY).toFixed(1), x + 2, bottom + 16);
  ctx.restore();
}

function drawBanner(ctx, banner, W) {
  const alpha = Math.min(1, banner.ttl / 0.5);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = 'bold 30px system-ui, sans-serif';
  const tw = ctx.measureText(banner.text).width + 44;
  const x = (W - tw) / 2;
  ctx.fillStyle = 'rgba(16,24,32,0.88)';
  ctx.beginPath();
  ctx.roundRect(x, 64, tw, 52, 12);
  ctx.fill();
  ctx.strokeStyle = '#ffb02e';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#ffd95e';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(banner.text, W / 2, 91);
  ctx.restore();
}
