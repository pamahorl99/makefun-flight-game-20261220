// world.js — the fjord itself: a winding water channel between snow-capped
// ridges, fishing villages with lit windows, aurora mail rings and the ice
// runway where every sortie ends. Pure functions of position, so the terrain
// is the same for the renderer, the collision check and the minimap.

export const WATER_Y = 0;
export const RUNWAY = { x: 0, z: 9200, heading: 0, length: 900, width: 46, y: 14 };

// The fjord bends like a river: its centreline drifts east and west with z.
export function fjordCenterX(z) {
  return 620 * Math.sin(z * 0.00034) + 260 * Math.sin(z * 0.00091 + 1.7);
}

function ridgeNoise(x, z) {
  return (
    Math.sin(x * 0.0016 + z * 0.0007) * 0.55 +
    Math.sin(x * 0.0042 - z * 0.0021) * 0.3 +
    Math.sin((x + z) * 0.009) * 0.15
  );
}

// Height of the ground in metres. Inside the channel it is below water;
// the walls climb steeply to snowy ridges either side. A flattened shelf
// holds the runway and the home village at the far end of the fjord.
export function terrainHeight(x, z) {
  const dx = Math.abs(x - fjordCenterX(z));
  const channelHalf = 330;
  let h;
  if (dx < channelHalf) {
    h = -26 + (dx / channelHalf) * 22;
  } else {
    const t = (dx - channelHalf) / 900;
    h = -4 + Math.pow(Math.min(t, 2.4), 1.55) * 430 + ridgeNoise(x, z) * 90 * Math.min(t, 1);
  }
  // Gentle shore meadows just outside the waterline.
  if (dx >= channelHalf && dx < channelHalf + 130) h = Math.min(h, 6 + (dx - channelHalf) * 0.12);
  // Runway shelf: blend everything near the strip to its flat height.
  const rdx = Math.abs(x - RUNWAY.x);
  const rdz = Math.abs(z - RUNWAY.z);
  if (rdx < 420 && rdz < 900) {
    const blend = Math.max(0, 1 - Math.max(rdx / 420, rdz / 900));
    h = h * (1 - blend * blend) + RUNWAY.y * blend * blend;
  }
  // The world fades to open sea behind the start so turning back is safe.
  if (z < -1400) h = Math.min(h, -18 + Math.max(0, (z + 2600) / 1200) * 18);
  return h;
}

export function isWater(x, z) {
  return terrainHeight(x, z) < WATER_Y;
}

// Villages cling to the shore: clusters of cabins whose windows the
// renderer lights. Positions are seeded, never random at run time.
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export const VILLAGES = (() => {
  const rand = seeded(20261220);
  const villages = [];
  for (let i = 0; i < 9; i++) {
    const z = 500 + i * 1020 + rand() * 420;
    const side = i % 2 === 0 ? 1 : -1;
    const cx = fjordCenterX(z) + side * (395 + rand() * 90);
    const cabins = [];
    const count = 7 + Math.floor(rand() * 8);
    for (let c = 0; c < count; c++) {
      const x = cx + (rand() - 0.5) * 230;
      const cz = z + (rand() - 0.5) * 300;
      cabins.push({ x, z: cz, y: Math.max(terrainHeight(x, cz), 2), warm: rand() });
    }
    villages.push({ name: ['Skardvik', 'Nordlys', 'Fjellheim', 'Isbre', 'Havna', 'Trollnes', 'Bjorg', 'Svalbardvik', 'Lysnes'][i], x: cx, z, cabins });
  }
  return villages;
})();

// The three sorties. Rings hang over the fjord; each must be threaded in
// order before the final landing on the ice strip.
export const MISSIONS = [
  {
    id: 'fjord-mail', name: '1 · Fjord Mail', brief: 'Six easy rings down the fjord, then land on the ice strip.',
    rings: 6, ringRadius: 62, wind: 0, fuel: 100, cloudBase: 900, par: 150,
  },
  {
    id: 'aurora-slalom', name: '2 · Aurora Slalom', brief: 'Nine tighter rings, higher and lower. Beat the par time.',
    rings: 9, ringRadius: 46, wind: 2.5, fuel: 88, cloudBase: 760, par: 175,
  },
  {
    id: 'storm-post', name: '3 · Storm Post', brief: 'Gusts, low cloud and a lean tank. The villages still need their letters.',
    rings: 7, ringRadius: 52, wind: 7, fuel: 72, cloudBase: 430, par: 165,
  },
];

// Ring centres follow the fjord bends, alternating height so the pilot
// must climb and dive, never just hold the stick still.
export function buildRings(mission) {
  const rings = [];
  const span = RUNWAY.z - 1900;
  for (let i = 0; i < mission.rings; i++) {
    const t = mission.rings === 1 ? 0.5 : i / (mission.rings - 1);
    const z = 900 + t * span;
    const sway = Math.sin(i * 1.9) * 190;
    const x = fjordCenterX(z) + sway;
    const y = 165 + Math.sin(i * 2.4 + 0.6) * 95 + (i % 3) * 26;
    rings.push({ x, y, z, radius: mission.ringRadius, passed: false, missed: false });
  }
  return rings;
}

export function distanceToRunway(x, z) {
  return Math.hypot(x - RUNWAY.x, z - RUNWAY.z);
}

// True when the aircraft is over the strip itself, aligned enough to land.
export function overRunway(x, z, heading) {
  const along = Math.abs(z - RUNWAY.z);
  const across = Math.abs(x - RUNWAY.x);
  const align = Math.abs(Math.atan2(Math.sin(heading), Math.cos(heading)));
  return along < RUNWAY.length / 2 && across < RUNWAY.width && align < 0.35;
}
