// main.js — Aurora Post: fly the night mail over a moonlit fjord, thread
// the aurora rings village to village, and land on the ice strip.
// This file owns the game loop, keyboard and mouse input, the title /
// pause / debrief screens, the title-screen autopilot demo and the
// screenshot presets (?shot=cover|cockpit|landing|title).

import { MISSIONS, RUNWAY } from './world.js';
import { checkGround, checkRing, newSortie, stepFlight } from './flight.js';
import { SoundBank } from './audio.js';
import {
  drawClouds, drawCockpit, drawHud, drawPlaneChase, drawRings,
  drawSky, drawTerrain, makeCamera,
} from './render.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusLine = document.getElementById('status');
const sound = new SoundBank();

let W = 1280;
let H = 720;
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth;
  H = window.innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');

let screen = 'title'; // title | flying | paused | debrief
let missionIndex = 0;
let plane = newSortie(MISSIONS[0]);
let view = 'chase'; // chase | cockpit
let demoTime = 0;
let lastStamp = performance.now();
const keys = new Set();
const mouse = { x: 0.5, y: 0.5, active: false, lastMove: -9 };
let missionButtons = [];

function announce(text) {
  statusLine.textContent = text;
}

function startSortie(index) {
  missionIndex = index;
  plane = newSortie(MISSIONS[index]);
  screen = 'flying';
  sound.unlock();
  sound.click();
  announce(`${MISSIONS[index].name}. ${MISSIONS[index].brief}`);
}

// The title demo flies itself down the fjord so the first thing a player
// sees is the game in motion, aurora and all.
function autopilotControls(p) {
  const ring = p.rings[p.ringIndex];
  const target = ring || { x: RUNWAY.x, y: RUNWAY.y + 60, z: RUNWAY.z };
  const wantHeading = Math.atan2(target.x - p.x, target.z - p.z);
  let turn = wantHeading - p.heading;
  while (turn > Math.PI) turn -= Math.PI * 2;
  while (turn < -Math.PI) turn += Math.PI * 2;
  const dist = Math.max(120, Math.hypot(target.x - p.x, target.z - p.z));
  const wantPitch = Math.max(-0.3, Math.min(0.3, Math.atan2(target.y - p.y, dist)));
  return {
    roll: Math.max(-1, Math.min(1, turn * 1.7)),
    pitch: Math.max(-1, Math.min(1, wantPitch / 0.42)),
    throttleDelta: p.throttle < 0.68 ? 0.4 : -0.2,
  };
}

function readControls(now) {
  let pitch = 0;
  let roll = 0;
  let throttleDelta = 0;
  if (keys.has('arrowup') || keys.has('w')) pitch += 1;
  if (keys.has('arrowdown') || keys.has('s')) pitch -= 1;
  if (keys.has('arrowleft') || keys.has('a')) roll -= 1;
  if (keys.has('arrowright') || keys.has('d')) roll += 1;
  if (keys.has('shift')) throttleDelta += 1;
  if (keys.has('control')) throttleDelta -= 1;
  // Mouse steering: offset from centre banks and climbs, gently.
  if (mouse.active && now - mouse.lastMove < 4 && pitch === 0 && roll === 0) {
    roll = Math.max(-1, Math.min(1, (mouse.x - 0.5) * 2.6));
    pitch = Math.max(-1, Math.min(1, (0.5 - mouse.y) * 2.4));
  }
  return { pitch, roll, throttleDelta };
}

function update(dt, now) {
  if (screen === 'title') {
    demoTime += dt;
    stepFlight(plane, autopilotControls(plane), dt);
    const ringEvent = checkRing(plane);
    if (ringEvent === 'ring') plane.ringFlashAt = plane.time;
    if (plane.ringIndex >= plane.rings.length || plane.z > RUNWAY.z - 500 || plane.y < 60) {
      plane = newSortie(MISSIONS[missionIndex]);
    }
    sound.setEngine(0, 0, false);
    return;
  }
  if (screen !== 'flying') {
    sound.setEngine(0, 0, false);
    return;
  }
  const events = stepFlight(plane, readControls(now), dt);
  for (const event of events) {
    if (event === 'stall') sound.stallWarning();
  }
  const ringEvent = checkRing(plane);
  if (ringEvent === 'ring') sound.ringChime(plane.streak);
  if (ringEvent === 'miss') sound.missBuzz();
  const groundEvent = checkGround(plane);
  if (groundEvent === 'scrape') sound.thump(true);
  if (groundEvent && groundEvent !== 'scrape') {
    screen = 'debrief';
    sound.thump(groundEvent !== 'landed');
    if (groundEvent === 'landed') sound.fanfare();
    announce(plane.message);
  }
  sound.setEngine(plane.throttle, plane.speed, plane.state === 'flying');
}

// Snow streaks rushing past sell the speed, thicker in the storm sortie.
const snowflakes = Array.from({ length: 130 }, (_, i) => ({
  x: (i * 0.618) % 1, y: (i * 0.381) % 1, depth: 0.3 + ((i * 37) % 70) / 100,
}));
function drawSnow(now) {
  if (screen === 'title' && shot !== 'title') return;
  const density = plane.mission.id === 'storm-post' ? 1 : 0.45;
  ctx.strokeStyle = 'rgba(240,248,255,0.55)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  snowflakes.forEach((flake, i) => {
    if (i / snowflakes.length > density) return;
    const speed = plane.speed * flake.depth;
    const x = ((flake.x + now * 0.004 * flake.depth) % 1) * W;
    const y = ((flake.y + now * speed * 0.00045) % 1) * H;
    ctx.moveTo(x, y);
    ctx.lineTo(x - plane.roll * 14 * flake.depth, y + 7 + speed * 0.09);
  });
  ctx.stroke();
}

function drawWorld(now) {
  drawSky(ctx, W, H, plane, now);
  const cam = makeCamera(plane, W, H);
  drawTerrain(ctx, W, H, plane, cam, now);
  drawRings(ctx, plane, cam, now);
  drawClouds(ctx, W, H, plane, now);
  if (view === 'cockpit' && screen !== 'title') drawCockpit(ctx, W, H, plane, now);
  else drawPlaneChase(ctx, W, H, plane, now);
  drawSnow(now);
  if (screen !== 'title') drawHud(ctx, W, H, plane, now);
}

// ---- Screens drawn over the living fjord ----

function panel(x, y, w, h) {
  ctx.fillStyle = 'rgba(6,11,26,0.78)';
  ctx.strokeStyle = 'rgba(120,255,196,0.45)';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 18); ctx.fill(); ctx.stroke();
}

function drawTitle(now) {
  const pw = Math.min(620, W * 0.92);
  const px = W * 0.06;
  const py = H * 0.07;
  panel(px, py, pw, Math.min(600, H * 0.88));
  ctx.textAlign = 'left';
  ctx.fillStyle = '#8affd2';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText('NIGHT MAIL · OVER THE FJORDS', px + 34, py + 44);
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold ${Math.min(72, pw * 0.13)}px Georgia, serif`;
  ctx.fillText('Aurora Post', px + 32, py + 112);
  ctx.fillStyle = '#d7e9ff';
  ctx.font = '17px Georgia, serif';
  ctx.fillText('Thread the glowing rings village to village, mind your', px + 34, py + 146);
  ctx.fillText('fuel and the stall, then land on the ice strip.', px + 34, py + 170);

  missionButtons = [];
  MISSIONS.forEach((mission, i) => {
    const by = py + 196 + i * 82;
    const bw = pw - 68;
    const hover = mouse.active && mouse.x * W > px + 34 && mouse.x * W < px + 34 + bw
      && mouse.y * H > by && mouse.y * H < by + 68;
    ctx.fillStyle = hover ? 'rgba(84,255,176,0.24)' : 'rgba(30,48,86,0.72)';
    ctx.strokeStyle = hover ? '#54ffb0' : 'rgba(150,200,255,0.5)';
    ctx.beginPath(); ctx.roundRect(px + 34, by, bw, 68, 12); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffd76e';
    ctx.font = 'bold 21px Georgia, serif';
    ctx.fillText(mission.name, px + 54, by + 30);
    ctx.fillStyle = '#e6f1ff';
    ctx.font = '14.5px system-ui, sans-serif';
    ctx.fillText(mission.brief, px + 54, by + 53);
    missionButtons.push({ x: px + 34, y: by, w: bw, h: 68, index: i });
  });

  ctx.fillStyle = 'rgba(215,233,255,0.92)';
  ctx.font = '14.5px system-ui, sans-serif';
  const lines = [
    'Steer: WASD / arrows, or move the mouse · Throttle: Shift / Ctrl or wheel',
    'F flaps · V cockpit/chase · P pause · R restart · M mute',
    'Press 1, 2 or 3 — or click a sortie — to take off.',
  ];
  lines.forEach((line, i) => ctx.fillText(line, px + 34, py + 196 + 3 * 82 + 30 + i * 24));
  void now;
}

function drawPaused() {
  ctx.fillStyle = 'rgba(4,8,20,0.55)';
  ctx.fillRect(0, 0, W, H);
  panel(W / 2 - 240, H / 2 - 130, 480, 260);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 44px Georgia, serif';
  ctx.fillText('Holding pattern', W / 2, H / 2 - 52);
  ctx.fillStyle = '#d7e9ff';
  ctx.font = '17px system-ui, sans-serif';
  ctx.fillText('P or Esc to resume · R to restart the sortie', W / 2, H / 2 - 8);
  ctx.fillText('WASD / arrows / mouse steer · Shift/Ctrl throttle', W / 2, H / 2 + 28);
  ctx.fillText('F flaps · V view · M mute', W / 2, H / 2 + 60);
}

function drawDebrief() {
  const ringsDone = plane.rings.filter((r) => r.passed).length;
  const mins = Math.floor(plane.time / 60);
  const secs = String(Math.floor(plane.time % 60)).padStart(2, '0');
  panel(W / 2 - 300, H * 0.16, 600, 400);
  ctx.textAlign = 'center';
  ctx.fillStyle = plane.state === 'landed' ? '#8affd2' : '#ffb0a0';
  ctx.font = 'bold 46px Georgia, serif';
  const headline = plane.state === 'landed' ? 'Mail delivered ✉'
    : plane.state === 'ditched' ? 'Soggy landing' : 'Down in the snow';
  ctx.fillText(headline, W / 2, H * 0.16 + 68);
  ctx.fillStyle = '#eaf4ff';
  ctx.font = '18px Georgia, serif';
  ctx.fillText(plane.landingGrade || plane.message, W / 2, H * 0.16 + 104);
  ctx.font = '17px system-ui, sans-serif';
  const rows = [
    `Rings threaded   ${ringsDone} / ${plane.rings.length}`,
    `Best streak   ${plane.bestStreak}`,
    `Time   ${mins}:${secs}   (par ${Math.floor(plane.mission.par / 60)}:${String(plane.mission.par % 60).padStart(2, '0')})`,
    `Fuel remaining   ${Math.round(plane.fuel)}%`,
    `Hull damage   ${Math.round(plane.damage)}%`,
  ];
  rows.forEach((row, i) => ctx.fillText(row, W / 2, H * 0.16 + 152 + i * 32));
  ctx.fillStyle = '#ffd76e';
  ctx.font = 'bold 34px Georgia, serif';
  ctx.fillText(`Score ${plane.score}`, W / 2, H * 0.16 + 152 + rows.length * 32 + 26);
  ctx.fillStyle = '#d7e9ff';
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillText('R fly this sortie again · Enter next sortie · Esc title', W / 2, H * 0.16 + 152 + rows.length * 32 + 62);
}

// ---- Input ----

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  keys.add(key);
  sound.unlock();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();

  if (screen === 'title') {
    if (key === '1' || key === '2' || key === '3') startSortie(Number(key) - 1);
    if (key === 'enter') startSortie(missionIndex);
    return;
  }
  if (key === 'p' || (key === 'escape' && screen === 'flying')) {
    screen = screen === 'paused' ? 'flying' : 'paused';
  } else if (key === 'escape' && screen === 'debrief') {
    screen = 'title';
    plane = newSortie(MISSIONS[missionIndex]);
  } else if (key === 'r' && (screen === 'flying' || screen === 'paused' || screen === 'debrief')) {
    startSortie(missionIndex);
  } else if (key === 'enter' && screen === 'debrief') {
    startSortie((missionIndex + 1) % MISSIONS.length);
  } else if (key === 'v') {
    view = view === 'chase' ? 'cockpit' : 'chase';
    announce(view === 'cockpit' ? 'Cockpit view' : 'Chase view');
  } else if (key === 'f' && screen === 'flying') {
    plane.flaps = !plane.flaps;
    announce(plane.flaps ? 'Flaps down' : 'Flaps up');
  } else if (key === 'm') {
    announce(sound.toggleMute() ? 'Sound muted' : 'Sound on');
  }
});
window.addEventListener('keyup', (event) => keys.delete(event.key.toLowerCase()));

canvas.addEventListener('pointermove', (event) => {
  mouse.x = event.clientX / W;
  mouse.y = event.clientY / H;
  mouse.active = true;
  mouse.lastMove = performance.now() / 1000;
});
canvas.addEventListener('pointerdown', (event) => {
  sound.unlock();
  if (screen === 'title') {
    const hit = missionButtons.find((b) => event.clientX >= b.x && event.clientX <= b.x + b.w
      && event.clientY >= b.y && event.clientY <= b.y + b.h);
    if (hit) startSortie(hit.index);
  } else if (screen === 'debrief') {
    startSortie(missionIndex);
  }
});
canvas.addEventListener('wheel', (event) => {
  if (screen !== 'flying') return;
  event.preventDefault();
  plane.throttle = Math.max(0, Math.min(1, plane.throttle - Math.sign(event.deltaY) * 0.06));
}, { passive: false });

// ---- Screenshot presets: deterministic poses of the real game ----

function applyShotPreset(name) {
  if (name === 'title') {
    screen = 'title';
    plane = newSortie(MISSIONS[0]);
    plane.x = plane.rings[0].x - 60;
    plane.y = plane.rings[0].y + 26;
    plane.z = plane.rings[0].z - 900;
    plane.heading = 0.08;
    plane.roll = 0.32;
    return;
  }
  screen = 'flying';
  if (name === 'cockpit') {
    plane = newSortie(MISSIONS[1]);
    view = 'cockpit';
    const ring = plane.rings[2];
    plane.ringIndex = 2;
    plane.rings[0].passed = true;
    plane.rings[1].passed = true;
    plane.x = ring.x - 30;
    plane.y = ring.y + 6;
    plane.z = ring.z - 620;
    plane.heading = 0.03;
    plane.roll = -0.18;
    plane.speed = 64;
    plane.throttle = 0.72;
    plane.score = 1180;
    plane.time = 74;
    plane.message = 'Ring threaded! +285';
    plane.messageUntil = 9999;
    plane.time = 74;
    plane.messageUntil = 9999;
  } else if (name === 'landing') {
    plane = newSortie(MISSIONS[0]);
    plane.rings.forEach((r) => { r.passed = true; });
    plane.ringIndex = plane.rings.length;
    plane.x = RUNWAY.x - 10;
    plane.y = RUNWAY.y + 46;
    plane.z = RUNWAY.z - 600;
    plane.heading = 0.01;
    plane.pitch = -0.07;
    plane.roll = 0.05;
    plane.speed = 41;
    plane.throttle = 0.3;
    plane.flaps = true;
    plane.fuel = 46;
    plane.score = 2140;
    plane.time = 138;
  } else {
    // cover: banking toward the first great ring over the fjord
    plane = newSortie(MISSIONS[0]);
    const ring = plane.rings[1];
    plane.ringIndex = 1;
    plane.rings[0].passed = true;
    plane.x = ring.x - 72;
    plane.y = ring.y + 10;
    plane.z = ring.z - 470;
    plane.heading = 0.13;
    plane.roll = 0.42;
    plane.pitch = 0.04;
    plane.speed = 63;
    plane.throttle = 0.7;
    plane.score = 640;
    plane.time = 41;
    plane.message = 'Dead centre! +305';
    plane.messageUntil = 9999;
  }
}
if (shot) applyShotPreset(shot);

// ---- Loop ----

function frame(stamp) {
  const dt = Math.min(0.05, (stamp - lastStamp) / 1000);
  lastStamp = stamp;
  const now = stamp / 1000;
  if (!shot) update(dt, now);
  drawWorld(shot ? 14.5 : now);
  if (screen === 'title') drawTitle(now);
  if (screen === 'paused') drawPaused();
  if (screen === 'debrief') drawDebrief();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
announce('Aurora Post. Press 1, 2 or 3 to choose a sortie.');
