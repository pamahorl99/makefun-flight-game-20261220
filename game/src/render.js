// render.js — everything the pilot sees: aurora sky, the projected fjord
// terrain, villages and rings, the mail plane from chase or cockpit view,
// and the lit instruments (compass, speed and altitude tapes, gauges and
// minimap). Canvas 2D with a hand-rolled perspective projection.

import { RUNWAY, VILLAGES, fjordCenterX, terrainHeight } from './world.js';
import { feet, headingDegrees, knots } from './flight.js';

const TAU = Math.PI * 2;

function makeStars() {
  const stars = [];
  let s = 987654321;
  const rand = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < 260; i++) stars.push({ x: rand(), y: rand() * 0.62, r: rand() * 1.5 + 0.4, tw: rand() * TAU });
  return stars;
}
const STARS = makeStars();

export function drawSky(ctx, w, h, plane, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, h * 0.72);
  grad.addColorStop(0, '#05081f');
  grad.addColorStop(0.42, '#0d1b3e');
  grad.addColorStop(0.72, '#274067');
  grad.addColorStop(1, '#7d86a8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  for (const star of STARS) {
    const a = 0.35 + 0.65 * Math.abs(Math.sin(time * 0.7 + star.tw));
    ctx.fillStyle = `rgba(235,242,255,${(a * (1 - star.y)).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(star.x * w, star.y * h, star.r, 0, TAU);
    ctx.fill();
  }

  // The moon, high over the eastern ridge.
  const mx = w * 0.82, my = h * 0.14;
  const glow = ctx.createRadialGradient(mx, my, 4, mx, my, 90);
  glow.addColorStop(0, 'rgba(240,246,255,0.85)');
  glow.addColorStop(0.25, 'rgba(190,210,255,0.28)');
  glow.addColorStop(1, 'rgba(190,210,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(mx - 95, my - 95, 190, 190);
  ctx.fillStyle = '#eef3ff';
  ctx.beginPath(); ctx.arc(mx, my, 21, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(170,185,215,0.55)';
  ctx.beginPath(); ctx.arc(mx - 7, my - 4, 4.5, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(mx + 6, my + 8, 3.2, 0, TAU); ctx.fill();

  drawAurora(ctx, w, h, time, 0.1, 'rgba(64,255,176,', 1);
  drawAurora(ctx, w, h, time * 0.8 + 40, 0.2, 'rgba(120,140,255,', 0.55);
}

// One rippling aurora curtain: a translucent ribbon whose lower edge waves.
function drawAurora(ctx, w, h, time, baseY, rgb, strength) {
  for (let band = 0; band < 3; band++) {
    ctx.beginPath();
    const top = h * (baseY + band * 0.035);
    ctx.moveTo(-20, top);
    for (let x = -20; x <= w + 20; x += 26) {
      const wave = Math.sin(x * 0.004 + time * 0.35 + band) * 26 + Math.sin(x * 0.011 - time * 0.22) * 12;
      ctx.lineTo(x, top + wave);
    }
    for (let x = w + 20; x >= -20; x -= 26) {
      const wave = Math.sin(x * 0.004 + time * 0.35 + band) * 26 + Math.sin(x * 0.011 - time * 0.22) * 12;
      ctx.lineTo(x, top + wave + h * (0.16 - band * 0.035));
    }
    ctx.closePath();
    const g = ctx.createLinearGradient(0, top, 0, top + h * 0.2);
    g.addColorStop(0, `${rgb}${(0.16 * strength).toFixed(3)})`);
    g.addColorStop(0.6, `${rgb}${(0.07 * strength).toFixed(3)})`);
    g.addColorStop(1, `${rgb}0)`);
    ctx.fillStyle = g;
    ctx.fill();
  }
}

// Camera basis shared by terrain, rings and villages.
export function makeCamera(plane, w, h) {
  const fwd = { x: Math.sin(plane.heading), z: Math.cos(plane.heading) };
  const right = { x: Math.cos(plane.heading), z: -Math.sin(plane.heading) };
  return {
    fwd, right,
    camX: plane.x - fwd.x * 40,
    camZ: plane.z - fwd.z * 40,
    camY: plane.y + 12,
    cx: w / 2,
    horizon: h * 0.47 + plane.pitch * h * 0.62,
    focal: h * 1.02,
    roll: plane.roll,
  };
}

export function project(cam, x, y, z) {
  const relX = x - cam.camX;
  const relZ = z - cam.camZ;
  const dist = relX * cam.fwd.x + relZ * cam.fwd.z;
  if (dist < 6) return null;
  const lateral = relX * cam.right.x + relZ * cam.right.z;
  let sx = cam.cx + (lateral / dist) * cam.focal;
  let sy = cam.horizon - ((y - cam.camY) / dist) * cam.focal;
  // Bank the whole world a little against the wings.
  const a = -cam.roll * 0.5;
  const dx = sx - cam.cx;
  const dy = sy - cam.horizon;
  sx = cam.cx + dx * Math.cos(a) - dy * Math.sin(a);
  sy = cam.horizon + dx * Math.sin(a) + dy * Math.cos(a);
  return { x: sx, y: sy, dist };
}

function terrainColour(y, slope, dist) {
  const fog = Math.min(1, dist / 5200);
  let r, g, b;
  if (y < 0) { r = 16; g = 52; b = 92; }                    // fjord water
  else if (y < 9) { r = 38; g = 64; b = 58; }              // shore meadow
  else if (y < 120) { r = 34; g = 74; b = 62; }            // pine slopes
  else if (y < 300) { r = 66; g = 84; b = 96; }            // rock
  else { r = 205; g = 220; b = 240; }                      // snowfields
  const shade = 1 - Math.min(0.45, Math.abs(slope) * 0.5);
  r *= shade; g *= shade; b *= shade;
  r += (96 - r) * fog; g += (116 - g) * fog; b += (156 - b) * fog;
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

// The fjord as a projected grid, painted far to near so ridges overlap
// the water correctly. Moonlit sparkle is sprinkled on the channel.
export function drawTerrain(ctx, w, h, plane, cam, time) {
  const rows = [];
  for (let i = 0; i < 46; i++) rows.push(34 * Math.pow(1.135, i));
  const cols = 33;
  const grid = rows.map((dist) => {
    const halfWidth = 260 + dist * 1.25;
    const row = [];
    for (let c = 0; c < cols; c++) {
      const lat = -halfWidth + (2 * halfWidth * c) / (cols - 1);
      const x = plane.x + cam.fwd.x * dist + cam.right.x * lat;
      const z = plane.z + cam.fwd.z * dist + cam.right.z * lat;
      const y = terrainHeight(x, z);
      row.push({ x, y, z, dist, p: project(cam, x, y, z) });
    }
    return row;
  });

  for (let r = rows.length - 2; r >= 0; r--) {
    for (let c = 0; c < cols - 1; c++) {
      const a = grid[r][c], b = grid[r][c + 1], d = grid[r + 1][c + 1], e = grid[r + 1][c];
      if (!a.p || !b.p || !d.p || !e.p) continue;
      const midY = (a.y + b.y + d.y + e.y) / 4;
      ctx.fillStyle = terrainColour(midY, (d.y - a.y) / Math.max(1, d.dist - a.dist), a.dist);
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(a.p.x, a.p.y); ctx.lineTo(b.p.x, b.p.y);
      ctx.lineTo(d.p.x, d.p.y); ctx.lineTo(e.p.x, e.p.y);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  }

  drawRunway(ctx, cam, time);
  drawVillages(ctx, cam);
}

function drawRunway(ctx, cam, time) {
  const hw = RUNWAY.width / 2;
  const hl = RUNWAY.length / 2;
  const corners = [
    [RUNWAY.x - hw, RUNWAY.z - hl], [RUNWAY.x + hw, RUNWAY.z - hl],
    [RUNWAY.x + hw, RUNWAY.z + hl], [RUNWAY.x - hw, RUNWAY.z + hl],
  ].map(([x, z]) => project(cam, x, RUNWAY.y + 0.5, z));
  if (corners.some((p) => !p)) return;
  ctx.fillStyle = '#39445c';
  ctx.beginPath();
  corners.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath(); ctx.fill();
  // Centreline dashes and threshold bars.
  ctx.strokeStyle = 'rgba(245,248,255,0.9)';
  for (let i = 0; i < 9; i++) {
    const z0 = RUNWAY.z - hl + 60 + i * 96;
    const p0 = project(cam, RUNWAY.x, RUNWAY.y + 0.7, z0);
    const p1 = project(cam, RUNWAY.x, RUNWAY.y + 0.7, z0 + 44);
    if (!p0 || !p1) continue;
    ctx.lineWidth = Math.max(1, 260 / p0.dist);
    ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
  }
  // Edge lights, amber, pulsing gently so the strip reads at a glance.
  for (let i = 0; i <= 10; i++) {
    const z = RUNWAY.z - hl + (RUNWAY.length * i) / 10;
    for (const side of [-1, 1]) {
      const p = project(cam, RUNWAY.x + side * (hw + 7), RUNWAY.y + 2, z);
      if (!p || p.dist > 6000) continue;
      const pulse = 0.7 + 0.3 * Math.sin(time * 3 + i);
      ctx.fillStyle = `rgba(255,190,80,${pulse.toFixed(2)})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.4, 300 / p.dist), 0, TAU); ctx.fill();
    }
  }
}

function drawVillages(ctx, cam) {
  for (const village of VILLAGES) {
    for (const cabin of village.cabins) {
      const p = project(cam, cabin.x, cabin.y + 7, cabin.z);
      if (!p || p.dist > 5200) continue;
      const size = Math.max(1.2, 620 / p.dist);
      ctx.fillStyle = 'rgba(24,20,28,0.92)';
      ctx.fillRect(p.x - size, p.y - size * 0.7, size * 2, size * 1.1);
      ctx.fillStyle = cabin.warm > 0.35 ? 'rgba(255,196,96,0.95)' : 'rgba(255,230,170,0.8)';
      ctx.fillRect(p.x - size * 0.32, p.y - size * 0.3, size * 0.64, size * 0.5);
    }
  }
}

// Aurora rings: the next one burns green and gold, later ones wait dim,
// threaded ones fade to a memory. A beacon of light marks the target.
export function drawRings(ctx, plane, cam, time) {
  plane.rings.forEach((ring, index) => {
    const centre = project(cam, ring.x, ring.y, ring.z);
    if (!centre || centre.dist > 6500) return;
    const isNext = index === plane.ringIndex;
    const radiusPx = (ring.radius / centre.dist) * cam.focal;
    if (radiusPx < 2) return;
    ctx.save();
    ctx.translate(centre.x, centre.y);
    ctx.rotate(-plane.roll * 0.5);
    ctx.scale(1, 0.94);
    const colour = ring.passed ? 'rgba(120,255,190,0.28)'
      : ring.missed ? 'rgba(150,150,170,0.25)'
      : isNext ? 'rgba(84,255,176,0.95)' : 'rgba(110,190,255,0.55)';
    ctx.strokeStyle = colour;
    ctx.lineWidth = Math.max(2, radiusPx * 0.07);
    ctx.shadowColor = colour;
    ctx.shadowBlur = isNext ? 22 : 8;
    ctx.beginPath(); ctx.arc(0, 0, radiusPx, 0, TAU); ctx.stroke();
    ctx.strokeStyle = isNext ? 'rgba(255,214,110,0.9)' : 'rgba(255,255,255,0.25)';
    ctx.lineWidth = Math.max(1, radiusPx * 0.025);
    ctx.beginPath(); ctx.arc(0, 0, radiusPx * 0.9, 0, TAU); ctx.stroke();
    // Spokes of light on the active ring, turning slowly.
    if (isNext) {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + time * 0.7;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * radiusPx * 0.9, Math.sin(a) * radiusPx * 0.9);
        ctx.lineTo(Math.cos(a) * radiusPx * 1.08, Math.sin(a) * radiusPx * 1.08);
        ctx.stroke();
      }
    }
    ctx.restore();
  });
}

// Low cloud wisps drifting over the fjord, thicker in the storm sortie.
export function drawClouds(ctx, w, h, plane, time) {
  const base = plane.mission.cloudBase;
  ctx.save();
  for (let i = 0; i < 14; i++) {
    const seed = i * 733.7;
    const cx = ((seed + time * 6 - plane.x * 0.02) % (w + 480)) - 240;
    const cy = h * 0.16 + ((i * 53) % 190) + (900 - base) * 0.08;
    const rx = 130 + (i % 5) * 46;
    const alpha = plane.mission.id === 'storm-post' ? 0.34 : 0.16;
    const g = ctx.createRadialGradient(cx, cy, 6, cx, cy, rx);
    g.addColorStop(0, `rgba(210,222,245,${alpha})`);
    g.addColorStop(1, 'rgba(210,222,245,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(cx, cy, rx, rx * 0.24, 0, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

// The mail plane from behind: cream fuselage, red wings, spinning prop
// disc, nav lights and the letter satchel strapped behind the cockpit.
export function drawPlaneChase(ctx, w, h, plane, time) {
  const cx = w / 2;
  const cy = h * 0.66 - plane.pitch * h * 0.1;
  const scale = Math.min(w, h) / 620;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(plane.roll * 0.92);
  ctx.scale(scale, scale);

  // Soft shadow of the wings on cloud and water far below is skipped;
  // instead a faint aurora rim light keeps the silhouette readable.
  ctx.shadowColor = 'rgba(80,255,190,0.35)';
  ctx.shadowBlur = 18;

  // Main wing with red tips and aileron lines.
  const wingGrad = ctx.createLinearGradient(-190, 0, 190, 0);
  wingGrad.addColorStop(0, '#a52f35');
  wingGrad.addColorStop(0.5, '#e8dfc8');
  wingGrad.addColorStop(1, '#a52f35');
  ctx.fillStyle = wingGrad;
  ctx.beginPath();
  ctx.moveTo(-196, 16); ctx.lineTo(-40, -6); ctx.lineTo(40, -6); ctx.lineTo(196, 16);
  ctx.lineTo(188, 34); ctx.lineTo(36, 16); ctx.lineTo(-36, 16); ctx.lineTo(-188, 34);
  ctx.closePath(); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(60,40,40,0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-150, 12); ctx.lineTo(-150, 27); ctx.moveTo(150, 12); ctx.lineTo(150, 27); ctx.stroke();

  // Tailplane and fin.
  ctx.fillStyle = '#c33d42';
  ctx.beginPath();
  ctx.moveTo(-74, 74); ctx.lineTo(74, 74); ctx.lineTo(64, 90); ctx.lineTo(-64, 90);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-7, 44); ctx.lineTo(7, 44); ctx.lineTo(10, 92); ctx.lineTo(-10, 92);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f3ead2';
  ctx.font = 'bold 15px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('✉', 0, 74);

  // Fuselage tapering to the tail, cream over a red belly stripe.
  const body = ctx.createLinearGradient(0, -34, 0, 92);
  body.addColorStop(0, '#f6efdb');
  body.addColorStop(0.65, '#e3d5b8');
  body.addColorStop(1, '#b8453f');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -38);
  ctx.bezierCurveTo(27, -30, 30, 6, 20, 44);
  ctx.bezierCurveTo(14, 72, 8, 88, 0, 92);
  ctx.bezierCurveTo(-8, 88, -14, 72, -20, 44);
  ctx.bezierCurveTo(-30, 6, -27, -30, 0, -38);
  ctx.closePath(); ctx.fill();

  // Canopy glass with a warm instrument glow inside.
  const glass = ctx.createLinearGradient(0, -26, 0, 16);
  glass.addColorStop(0, '#bfe6ff');
  glass.addColorStop(0.55, '#3d6f9e');
  glass.addColorStop(1, '#173a5c');
  ctx.fillStyle = glass;
  ctx.beginPath(); ctx.ellipse(0, -6, 16, 24, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,205,110,0.85)';
  ctx.beginPath(); ctx.ellipse(0, 8, 10, 6, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.beginPath(); ctx.ellipse(-6, -15, 4.5, 10, 0.4, 0, TAU); ctx.fill();

  // Propeller disc ahead of the nose, blurred by speed.
  ctx.save();
  ctx.translate(0, -40);
  ctx.scale(1, 0.32);
  ctx.strokeStyle = `rgba(230,238,255,${0.24 + plane.throttle * 0.3})`;
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(0, 0, 62, 0, TAU); ctx.stroke();
  ctx.rotate(time * (9 + plane.throttle * 26));
  ctx.strokeStyle = 'rgba(40,32,28,0.55)';
  ctx.lineWidth = 7;
  ctx.beginPath(); ctx.moveTo(-58, 0); ctx.lineTo(58, 0); ctx.stroke();
  ctx.restore();

  // Fixed gear with skis for the ice strip.
  ctx.strokeStyle = '#2c2c34';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(-16, 34); ctx.lineTo(-34, 66); ctx.moveTo(16, 34); ctx.lineTo(34, 66);
  ctx.stroke();
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(-52, 70); ctx.lineTo(-18, 70); ctx.moveTo(18, 70); ctx.lineTo(52, 70);
  ctx.stroke();

  // Navigation lights: red port, green starboard, white tail strobe.
  const strobe = (time * 1.4) % 1 < 0.08;
  ctx.fillStyle = '#ff4a4a';
  ctx.beginPath(); ctx.arc(-194, 20, 5, 0, TAU); ctx.fill();
  ctx.fillStyle = '#3dff8e';
  ctx.beginPath(); ctx.arc(194, 20, 5, 0, TAU); ctx.fill();
  if (strobe) {
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath(); ctx.arc(0, 92, 6, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

// Cockpit view: nose and prop ahead, a lit panel of round gauges below.
export function drawCockpit(ctx, w, h, plane, time) {
  const cx = w / 2;
  // Engine cowling and spinner.
  const cowl = ctx.createLinearGradient(0, h * 0.52, 0, h * 0.86);
  cowl.addColorStop(0, '#8e2f34');
  cowl.addColorStop(1, '#571d24');
  ctx.fillStyle = cowl;
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.085, h * 0.86);
  ctx.quadraticCurveTo(cx - w * 0.045, h * 0.62, cx, h * 0.605);
  ctx.quadraticCurveTo(cx + w * 0.045, h * 0.62, cx + w * 0.085, h * 0.86);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(246,239,219,0.9)';
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.02, h * 0.86);
  ctx.quadraticCurveTo(cx - w * 0.012, h * 0.64, cx, h * 0.615);
  ctx.quadraticCurveTo(cx + w * 0.012, h * 0.64, cx + w * 0.02, h * 0.86);
  ctx.closePath(); ctx.fill();
  ctx.save();
  ctx.translate(cx, h * 0.605);
  ctx.scale(1, 0.92);
  ctx.strokeStyle = `rgba(235,242,255,${0.13 + plane.throttle * 0.2})`;
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(0, 0, h * 0.145, 0, TAU); ctx.stroke();
  ctx.rotate(time * (9 + plane.throttle * 26));
  ctx.strokeStyle = 'rgba(35,28,24,0.55)';
  ctx.lineWidth = 9;
  ctx.beginPath(); ctx.moveTo(-h * 0.14, 0); ctx.lineTo(h * 0.14, 0); ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#e8dfc8';
  ctx.beginPath(); ctx.arc(cx, h * 0.605, 11, 0, TAU); ctx.fill();

  // Wing roots sweeping in from the lower corners.
  ctx.fillStyle = '#a52f35';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(cx + side * w * 0.5, h * 0.94);
    ctx.lineTo(cx + side * w * 0.16, h * 0.8);
    ctx.lineTo(cx + side * w * 0.14, h * 0.9);
    ctx.lineTo(cx + side * w * 0.5, h);
    ctx.closePath(); ctx.fill();
  }

  // Instrument panel with six lit gauges.
  const panelY = h * 0.82;
  ctx.fillStyle = '#14161f';
  ctx.beginPath();
  ctx.moveTo(w * 0.18, h);
  ctx.lineTo(w * 0.22, panelY);
  ctx.quadraticCurveTo(cx, panelY - h * 0.045, w * 0.78, panelY);
  ctx.lineTo(w * 0.82, h);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,120,0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();
  const gauges = [
    ['KT', knots(plane) / 200], ['FT', (feet(plane) % 1000) / 1000],
    ['HDG', headingDegrees(plane) / 360], ['FUEL', plane.fuel / 100],
    ['RPM', plane.throttle], ['VS', 0.5 + plane.verticalSpeed / 60],
  ];
  gauges.forEach(([label, frac], i) => {
    const gx = w * (0.3 + i * 0.08);
    const gy = panelY + h * 0.075;
    drawGauge(ctx, gx, gy, h * 0.042, frac, label);
  });
}

export function drawGauge(ctx, x, y, r, frac, label) {
  ctx.fillStyle = '#0b0e18';
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(255,214,140,0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.strokeStyle = 'rgba(240,240,230,0.75)';
    ctx.lineWidth = i % 5 === 0 ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * r * 0.78, y + Math.sin(a) * r * 0.78);
    ctx.lineTo(x + Math.cos(a) * r * 0.92, y + Math.sin(a) * r * 0.92);
    ctx.stroke();
  }
  const needle = Math.PI * 0.75 + Math.max(0, Math.min(1, frac)) * Math.PI * 1.5;
  ctx.strokeStyle = '#ffb347';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + Math.cos(needle) * r * 0.8, y + Math.sin(needle) * r * 0.8);
  ctx.stroke();
  ctx.fillStyle = '#f5eeda';
  ctx.font = `bold ${Math.max(9, r * 0.34)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(label, x, y + r * 0.62);
}

// ---- HUD: compass tape, speed and altitude tapes, objective, minimap ----

function tape(ctx, x, y, w, h, value, step, format, label) {
  ctx.save();
  ctx.fillStyle = 'rgba(8,12,26,0.62)';
  ctx.strokeStyle = 'rgba(140,220,255,0.5)';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 8); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 8); ctx.clip();
  ctx.fillStyle = '#dff3ff';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  const pxPerUnit = h / (step * 6);
  const first = Math.floor((value - step * 3) / step) * step;
  for (let v = first; v <= value + step * 3; v += step) {
    const yy = y + h / 2 - (v - value) * pxPerUnit;
    ctx.fillRect(x + w - 16, yy - 1, 12, 2);
    ctx.fillText(format(v), x + w / 2 - 4, yy + 5);
  }
  ctx.restore();
  // Current-value window in the middle.
  ctx.fillStyle = 'rgba(10,26,20,0.9)';
  ctx.strokeStyle = '#54ffb0';
  ctx.beginPath(); ctx.roundRect(x - 4, y + h / 2 - 15, w + 8, 30, 6); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#a9ffd6';
  ctx.font = 'bold 19px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(format(Math.round(value)), x + w / 2, y + h / 2 + 7);
  ctx.fillStyle = 'rgba(220,240,255,0.85)';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.fillText(label, x + w / 2, y - 8);
}

export function drawHud(ctx, w, h, plane, time) {
  // Compass tape across the top.
  const heading = headingDegrees(plane);
  ctx.save();
  ctx.fillStyle = 'rgba(8,12,26,0.6)';
  ctx.strokeStyle = 'rgba(140,220,255,0.5)';
  const cw = Math.min(560, w * 0.52);
  ctx.beginPath(); ctx.roundRect(w / 2 - cw / 2, 14, cw, 40, 9); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.roundRect(w / 2 - cw / 2, 14, cw, 40, 9); ctx.clip();
  ctx.textAlign = 'center';
  for (let d = -90; d <= 90; d += 15) {
    const deg = ((Math.round(heading / 15) * 15 + d) % 360 + 360) % 360;
    const xx = w / 2 + (d - (heading - Math.round(heading / 15) * 15)) * (cw / 150);
    const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
    ctx.fillStyle = names[deg] ? '#ffd76e' : '#cfe9ff';
    ctx.font = names[deg] ? 'bold 19px system-ui, sans-serif' : 'bold 13px system-ui, sans-serif';
    ctx.fillText(names[deg] || String(deg).padStart(3, '0'), xx, 40);
    ctx.fillRect(xx - 1, 44, 2, 7);
  }
  ctx.restore();
  ctx.fillStyle = '#54ffb0';
  ctx.beginPath();
  ctx.moveTo(w / 2 - 8, 58); ctx.lineTo(w / 2 + 8, 58); ctx.lineTo(w / 2, 68);
  ctx.closePath(); ctx.fill();
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`HDG ${String(Math.round(heading)).padStart(3, '0')}°`, w / 2, 86);

  tape(ctx, 22, h * 0.3, 84, h * 0.34, knots(plane), 20, (v) => String(Math.max(0, v)), 'SPEED KT');
  tape(ctx, w - 106, h * 0.3, 84, h * 0.34, feet(plane), 200, (v) => String(Math.max(0, v)), 'ALTITUDE FT');

  // Vertical speed and throttle readouts under the tapes.
  ctx.fillStyle = 'rgba(8,12,26,0.62)';
  ctx.beginPath(); ctx.roundRect(18, h * 0.3 + h * 0.34 + 14, 116, 30, 7); ctx.fill();
  ctx.fillStyle = '#dff3ff';
  ctx.font = 'bold 14px system-ui, sans-serif';
  const vsFpm = Math.round(plane.verticalSpeed * 196.85 / 50) * 50;
  ctx.fillText(`VS ${vsFpm >= 0 ? '+' : ''}${vsFpm} fpm`, 76, h * 0.3 + h * 0.34 + 34);

  drawObjective(ctx, w, plane);
  drawMinimap(ctx, w, h, plane, time);
  drawGauges(ctx, h, plane);

  if (plane.message && plane.time < plane.messageUntil) {
    ctx.font = 'bold 25px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(6,10,22,0.55)';
    const tw = ctx.measureText(plane.message).width;
    ctx.beginPath(); ctx.roundRect(w / 2 - tw / 2 - 18, h * 0.16, tw + 36, 42, 12); ctx.fill();
    ctx.fillStyle = '#ffe9b0';
    ctx.fillText(plane.message, w / 2, h * 0.16 + 29);
  }
}

function drawObjective(ctx, w, plane) {
  const done = plane.rings.filter((r) => r.passed).length;
  const ring = plane.rings[plane.ringIndex];
  ctx.save();
  ctx.fillStyle = 'rgba(8,12,26,0.66)';
  ctx.strokeStyle = 'rgba(255,214,110,0.55)';
  ctx.beginPath(); ctx.roundRect(18, 16, 292, 104, 12); ctx.fill(); ctx.stroke();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd76e';
  ctx.font = 'bold 17px Georgia, serif';
  ctx.fillText(plane.mission.name.toUpperCase(), 34, 42);
  ctx.fillStyle = '#eaf4ff';
  ctx.font = 'bold 16px system-ui, sans-serif';
  if (ring) {
    const dist = Math.round(Math.hypot(plane.x - ring.x, plane.z - ring.z) / 10) * 10;
    ctx.fillText(`✉ Ring ${plane.ringIndex + 1} of ${plane.rings.length} · ${dist} m`, 34, 68);
  } else {
    const dist = Math.round(Math.hypot(plane.x - RUNWAY.x, plane.z - RUNWAY.z) / 10) * 10;
    ctx.fillText(`🛬 Land on the ice strip · ${dist} m`, 34, 68);
  }
  ctx.fillText(`Score ${plane.score}   Rings ${done}/${plane.rings.length}`, 34, 92);
  const mins = Math.floor(plane.time / 60);
  const secs = String(Math.floor(plane.time % 60)).padStart(2, '0');
  ctx.fillStyle = 'rgba(210,230,255,0.85)';
  ctx.font = '14px system-ui, sans-serif';
  ctx.fillText(`Time ${mins}:${secs} · par ${Math.floor(plane.mission.par / 60)}:${String(plane.mission.par % 60).padStart(2, '0')}`, 34, 112);
  ctx.restore();
}

function drawGauges(ctx, h, plane) {
  const bars = [
    ['THROTTLE', plane.throttle, '#54ffb0'],
    ['FUEL', plane.fuel / 100, plane.fuel < 18 ? '#ff6b5e' : '#ffd76e'],
    ['HULL', 1 - plane.damage / 100, plane.damage > 55 ? '#ff6b5e' : '#7ec8ff'],
  ];
  bars.forEach(([label, frac, colour], i) => {
    const y = h - 104 + i * 30;
    ctx.fillStyle = 'rgba(8,12,26,0.62)';
    ctx.beginPath(); ctx.roundRect(18, y, 196, 22, 6); ctx.fill();
    ctx.fillStyle = colour;
    ctx.beginPath(); ctx.roundRect(92, y + 5, 112 * Math.max(0, Math.min(1, frac)), 12, 4); ctx.fill();
    ctx.fillStyle = '#eaf4ff';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(label, 26, y + 15);
  });
  if (plane.flaps) {
    ctx.fillStyle = '#ffd76e';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillText('FLAPS DOWN', 18, h - 116);
  }
}

function drawMinimap(ctx, w, h, plane, time) {
  const mw = 168, mh = 232;
  const x0 = w - mw - 18, y0 = h - mh - 18;
  ctx.save();
  ctx.fillStyle = 'rgba(7,14,30,0.78)';
  ctx.strokeStyle = 'rgba(140,220,255,0.55)';
  ctx.beginPath(); ctx.roundRect(x0, y0, mw, mh, 12); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.roundRect(x0, y0, mw, mh, 12); ctx.clip();
  const mapX = (wx) => x0 + mw / 2 + wx * 0.052;
  const mapY = (wz) => y0 + mh - 16 - (wz + 900) * 0.0195;
  // Fjord channel.
  ctx.strokeStyle = 'rgba(70,150,220,0.85)';
  ctx.lineWidth = 17;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let z = -900; z <= RUNWAY.z + 500; z += 260) {
    const px = mapX(fjordCenterX(z)), py = mapY(z);
    if (z === -900) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.stroke();
  // Villages as warm dots, runway as a lit strip.
  ctx.fillStyle = '#ffca6a';
  for (const v of VILLAGES) { ctx.beginPath(); ctx.arc(mapX(v.x), mapY(v.z), 2.6, 0, TAU); ctx.fill(); }
  ctx.fillStyle = '#f5f8ff';
  ctx.fillRect(mapX(RUNWAY.x) - 3, mapY(RUNWAY.z + 450), 6, 18);
  // Rings: next pulses.
  plane.rings.forEach((ring, i) => {
    const px = mapX(ring.x), py = mapY(ring.z);
    ctx.strokeStyle = ring.passed ? 'rgba(120,255,190,0.5)' : i === plane.ringIndex ? '#54ffb0' : 'rgba(140,200,255,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(px, py, i === plane.ringIndex ? 6 + Math.sin(time * 5) * 1.6 : 4.5, 0, TAU); ctx.stroke();
  });
  // The plane as a heading arrow.
  const px = mapX(plane.x), py = mapY(plane.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(plane.heading);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3); ctx.lineTo(-6, 7);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.restore();
  ctx.fillStyle = 'rgba(220,240,255,0.9)';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('FJORD CHART', x0 + 12, y0 + 18);
}
