// flight.js — the little mail plane and how it flies: throttle and drag,
// lift and stall, banked turns, fuel burn, gusts, ring checks and the
// landing judgement. The renderer only reads this state; input only
// nudges the controls.

import { RUNWAY, buildRings, overRunway, terrainHeight } from './world.js';

export const STALL_SPEED = 27; // m/s, about 52 knots
export const MAX_SPEED = 96;

export function newSortie(mission) {
  return {
    mission,
    rings: buildRings(mission),
    ringIndex: 0,
    x: 0, y: 240, z: -650,
    heading: 0, pitch: 0, roll: 0,
    speed: 58, throttle: 0.62, flaps: false,
    fuel: mission.fuel, damage: 0,
    score: 0, streak: 0, bestStreak: 0,
    time: 0, verticalSpeed: 0,
    state: 'flying', // flying | landed | crashed | ditched | stranded
    message: '', messageUntil: 0,
    landingGrade: '', gustPhase: Math.random() * 10,
    stallWarnedAt: -9, ringFlashAt: -9,
  };
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// controls: { pitch, roll, throttleDelta } each roughly in -1..1.
export function stepFlight(plane, controls, dt) {
  if (plane.state !== 'flying') return [];
  const events = [];
  plane.time += dt;

  // Stick: pitch and roll ease toward the pilot's demand, so the plane
  // feels weighted rather than teleported. Authority fades near the stall.
  const authority = clamp(plane.speed / 46, 0.35, 1);
  const wantPitch = clamp(controls.pitch, -1, 1) * 0.42;
  const wantRoll = clamp(controls.roll, -1, 1) * 1.05;
  plane.pitch += (wantPitch - plane.pitch) * Math.min(1, dt * 2.6 * authority);
  plane.roll += (wantRoll - plane.roll) * Math.min(1, dt * 3.1 * authority);
  plane.throttle = clamp(plane.throttle + controls.throttleDelta * dt * 0.55, 0, 1);

  // Energy: the engine pulls toward a throttle speed, gravity trades
  // height for pace in a dive and bleeds it in a climb, flaps add drag.
  const engineSpeed = plane.fuel > 0 ? 16 + plane.throttle * (MAX_SPEED - 16) : 14;
  const drag = plane.flaps ? 9 : 0;
  plane.speed += ((engineSpeed - drag - plane.speed) * 0.16 - Math.sin(plane.pitch) * 9.5) * dt;
  plane.speed = clamp(plane.speed, 8, MAX_SPEED + 18);

  // Banked turn: heading follows roll, tighter when slow and steep.
  plane.heading += Math.sin(plane.roll) * (26 / Math.max(plane.speed, 20)) * dt * 1.55;

  const stalled = plane.speed < STALL_SPEED && !plane.flaps;
  const liftSink = stalled ? (STALL_SPEED - plane.speed) * 0.85 : 0;
  plane.verticalSpeed = Math.sin(plane.pitch) * plane.speed - liftSink;
  if (stalled && plane.time - plane.stallWarnedAt > 0.9) {
    plane.stallWarnedAt = plane.time;
    events.push('stall');
  }

  // Storm gusts shove the plane sideways and knock the wings about.
  const wind = plane.mission.wind;
  plane.gustPhase += dt;
  const gust = wind > 0 ? Math.sin(plane.gustPhase * 0.9) * wind + Math.sin(plane.gustPhase * 2.7) * wind * 0.4 : 0;
  plane.roll += gust * dt * 0.012;

  const vx = Math.sin(plane.heading) * Math.cos(plane.pitch) * plane.speed + gust * 0.55;
  const vz = Math.cos(plane.heading) * Math.cos(plane.pitch) * plane.speed;
  plane.x += vx * dt;
  plane.z += vz * dt;
  plane.y += plane.verticalSpeed * dt;
  plane.y = Math.min(plane.y, 1500);

  // Fuel burns with throttle; an empty tank turns the sortie into a glide.
  if (plane.fuel > 0) {
    plane.fuel = Math.max(0, plane.fuel - dt * (0.32 + plane.throttle * 0.95));
    if (plane.fuel === 0) {
      plane.message = 'Tank dry — glide her home!';
      plane.messageUntil = plane.time + 4;
      events.push('fuel-empty');
    }
  }
  return events;
}

// Ring check: threading the hoop means passing close to its centre while
// crossing its plane. Flying well past it counts as a miss and moves on,
// so one bad ring never ends the sortie.
export function checkRing(plane) {
  const ring = plane.rings[plane.ringIndex];
  if (!ring) return null;
  const dx = plane.x - ring.x;
  const dy = plane.y - ring.y;
  const dz = plane.z - ring.z;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < ring.radius * 0.92) {
    ring.passed = true;
    plane.ringIndex += 1;
    plane.streak += 1;
    plane.bestStreak = Math.max(plane.bestStreak, plane.streak);
    const centreBonus = Math.round(60 * (1 - dist / ring.radius));
    const gained = 220 + centreBonus + plane.streak * 25;
    plane.score += gained;
    plane.ringFlashAt = plane.time;
    plane.message = centreBonus > 38 ? `Dead centre! +${gained}` : `Ring threaded! +${gained}`;
    plane.messageUntil = plane.time + 2.4;
    return 'ring';
  }
  if (plane.z > ring.z + 420 && Math.abs(dz) > 420) {
    ring.missed = true;
    plane.ringIndex += 1;
    plane.streak = 0;
    plane.message = 'Ring missed — the next village still waits.';
    plane.messageUntil = plane.time + 2.6;
    return 'miss';
  }
  return null;
}

// Ground contact: a gentle, aligned arrival on the ice strip is a landing;
// anything else is damage, a ditching or a crash depending on the surface.
export function checkGround(plane) {
  const ground = terrainHeight(plane.x, plane.z);
  const clearance = plane.y - ground;
  if (clearance > 3) return null;
  const sink = -plane.verticalSpeed;
  const onStrip = overRunway(plane.x, plane.z, plane.heading);
  plane.y = ground + 3;

  if (onStrip && sink < 7.5 && plane.speed < 62 && Math.abs(plane.roll) < 0.5) {
    plane.state = 'landed';
    const ringsDone = plane.rings.filter((r) => r.passed).length;
    const allRings = plane.ringIndex >= plane.rings.length;
    plane.landingGrade = sink < 2.2 ? 'Feather-soft touchdown' : sink < 4.5 ? 'Firm, honest landing' : 'Heavy arrival — she held together';
    plane.score += 500 + Math.round(plane.fuel) * 6 + Math.max(0, Math.round((plane.mission.par - plane.time) * 4));
    if (allRings && ringsDone === plane.rings.length) plane.score += 400;
    plane.message = allRings ? 'Mail delivered. The fjord sleeps.' : 'Down safe, though some rings went unthreaded.';
    return 'landed';
  }
  if (ground < 0) {
    plane.state = 'ditched';
    plane.message = 'Ditched in the fjord. The mail is soggy, the pilot is fine.';
    return 'ditched';
  }
  if (sink > 13 || plane.speed > 78 || Math.abs(plane.roll) > 0.95) {
    plane.state = 'crashed';
    plane.damage = 100;
    plane.message = 'She came down too hard. Walk away, fly tomorrow.';
    return 'crashed';
  }
  // A survivable scrape: bounce back into the air with damage to show for it.
  plane.damage = Math.min(96, plane.damage + 22 + sink * 2);
  plane.y = ground + 26;
  plane.pitch = Math.max(plane.pitch, 0.12);
  plane.speed = Math.max(plane.speed * 0.82, 34);
  plane.message = 'Scraped the ground! Climb, climb!';
  plane.messageUntil = plane.time + 3;
  return 'scrape';
}

export function headingDegrees(plane) {
  const deg = ((plane.heading * 180) / Math.PI) % 360;
  return (deg + 360) % 360;
}

export function knots(plane) {
  return Math.round(plane.speed * 1.944);
}

export function feet(plane) {
  return Math.round(plane.y * 3.281);
}

export { RUNWAY };
