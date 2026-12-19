/**
 * Pure domain rules and spline centerline geometry for Crestfall's connected
 * whole-map river network.
 *
 * Kept free of Three.js/DOM dependencies so 3D water ribbons, walkable bridges,
 * movement blocking, the 2D survey map/radar, and node:test suites share the
 * exact same river coordinates.
 */

export const MAIN_RIVER = {
  waterY: 0.045,
  halfWidth: 12,
  bridgeX: 46,
  bridgeLength: 64,
  bridgeWidth: 10,
  centerZ(x) {
    return -118 + 6 * Math.sin((x - 20) * 0.012);
  },
  slope(x) {
    return 6 * 0.012 * Math.cos((x - 20) * 0.012);
  },
};

export const WATER_CHANNELS = [
  {
    id: 'arno-valley-circuit',
    name: 'Arno Valley River Loop',
    halfWidth: 5.6,
    waterY: 0.043,
    subdivisions: 22,
    uvScale: 0.045,
    points: [
      [-258, -117],  // Junction inside West River Arno (west of West Railway Trestle)
      [-278, -82],   // West Arno Bend
      [-292, -16],   // West Meadow Canal (clear west of Whispering Woods railway)
      [-294, 58],    // Outer Whispering Woods flank
      [-288, 128],   // Southwest Timberland bend
      [-276, 184],   // Redrock Gorge approach
      [-254, 214.4], // Redrock Quarry Sawmill & Waterwheel (-254, 219.85)
      [-226, 220.5], // East of Quarry Timber Bridge
      [-198, 223],   // South-West Quarry outlet
      [-128, 218],   // Meadow Run
      [-54, 202],    // Approaching South Gate Valley
      [15.5, 198],   // South Gate Riverside Pier (south of South Gate Depot)
      [88, 214],     // Southeast Pasture bend
      [158, 240],    // South of Sentinel Ridge (r=52 -> z=230)
      [228, 226],    // Southeast Valley bend
      [288, 182],    // Approaching Val d'Oro lowlands
      [348, 138],    // South-East Vineyard Bend
      [380, 68],     // East of Val d'Oro Vineyard Hill (304+66=370)
      [376, -12],    // East Aurelian Floodplain
      [360, -76],    // East of Port Aurelia Lighthouse (x=332)
      [352, -122],   // Junction back into Main River Arno east of Harbor
    ],
  },
  {
    id: 'frostcrest-gorge-stream',
    name: 'Frostcrest Glacier Stream',
    halfWidth: 3.6,
    waterY: 0.043,
    subdivisions: 18,
    uvScale: 0.06,
    points: [
      [-356, -400],  // NW Alpine Massif Gorge source
      [-346, -328],  // Frostcrest Upper Valley
      [-354, -254],  // West slope below Frostcrest Ruined Abbey plateau
      [-340, -194],  // Frostcrest Canyon mouth
      [-302, -148],  // Northwest Valley bend
      [-262, -117],  // Confluence with West River Arno
    ],
  },
  {
    id: 'east-highland-river',
    name: 'Silverfall–Aurelia Stream',
    halfWidth: 4.2,
    waterY: 0.043,
    subdivisions: 18,
    uvScale: 0.055,
    points: [
      [242, -400],   // NE Alpine Massif source
      [214, -318],   // Upper Highland Gorge
      [172, -248],   // Silverfall North Divide bend
      [216, -214],   // Northeast Valley pass
      [258, -172],   // North Harbor Approach (clear east of East Rail Viaduct x=216)
      [276, -119],   // Confluence with Main River Arno by Port Aurelia Harbor
    ],
  },
];

function catmullRomValue(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

/**
 * Sample an open Catmull-Rom channel into dense { x, z } points.
 * Used identically by 3D water ribbons, 2D survey map painting, and collision checks.
 */
export function sampleRiverChannel(channel) {
  const pts = channel.points;
  const subs = channel.subdivisions ?? 18;
  const out = [];
  const last = pts.length - 1;

  for (let i = 0; i < last; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(last, i + 2)];
    for (let s = 0; s < subs; s++) {
      const t = s / subs;
      out.push({
        x: catmullRomValue(p0[0], p1[0], p2[0], p3[0], t),
        z: catmullRomValue(p0[1], p1[1], p2[1], p3[1], t),
      });
    }
  }
  out.push({ x: pts[last][0], z: pts[last][1] });
  return out;
}

export const SAMPLED_CHANNELS = WATER_CHANNELS.map((ch) => ({
  ...ch,
  samples: sampleRiverChannel(ch),
}));

function findChannelCrossingZ(channelId, targetX) {
  const ch = SAMPLED_CHANNELS.find((c) => c.id === channelId);
  if (!ch) return 218;
  let bestZ = 218;
  let bestDx = Infinity;
  for (let i = 0; i < ch.samples.length - 1; i++) {
    const a = ch.samples[i];
    const b = ch.samples[i + 1];
    const minX = Math.min(a.x, b.x);
    const maxX = Math.max(a.x, b.x);
    if (targetX >= minX && targetX <= maxX && Math.abs(b.x - a.x) > 1e-4) {
      const u = (targetX - a.x) / (b.x - a.x);
      return a.z + (b.z - a.z) * u;
    }
    const dx = Math.abs(a.x - targetX);
    if (dx < bestDx) {
      bestDx = dx;
      bestZ = a.z;
    }
  }
  return bestZ;
}

/**
 * Arched timber bridge carrying Redrock Quarry Trail across the Quarry bend
 * of the Arno Valley River Loop east of the Sawmill.
 */
export const QUARRY_BRIDGE = {
  x: -241,
  z: findChannelCrossingZ('arno-valley-circuit', -241),
  length: 18,
  width: 4.4,
  endY: 0.35,
  midY: 2.35,
  rampLength: 3.4,
};

export function quarryBridgeHeightAt(x, z) {
  const halfW = QUARRY_BRIDGE.width / 2 - 0.28;
  const halfL = QUARRY_BRIDGE.length / 2;
  if (Math.abs(x - QUARRY_BRIDGE.x) > halfW) return null;
  const dz = z - QUARRY_BRIDGE.z;
  if (Math.abs(dz) <= halfL) {
    return (
      QUARRY_BRIDGE.endY +
      (QUARRY_BRIDGE.midY - QUARRY_BRIDGE.endY) * Math.cos((dz / QUARRY_BRIDGE.length) * Math.PI)
    );
  }
  if (Math.abs(dz) <= halfL + QUARRY_BRIDGE.rampLength) {
    const t = (Math.abs(dz) - halfL) / QUARRY_BRIDGE.rampLength;
    return QUARRY_BRIDGE.endY * (1 - t);
  }
  return null;
}

export function isOnQuarryBridgeParapet(x, z) {
  const dx = Math.abs(x - QUARRY_BRIDGE.x);
  const dz = Math.abs(z - QUARRY_BRIDGE.z);
  const halfDeck = QUARRY_BRIDGE.width / 2 - 0.28;
  const halfLen = QUARRY_BRIDGE.length / 2;
  return dz <= halfLen && dx > halfDeck && dx < QUARRY_BRIDGE.width / 2 + 1.0;
}

function pointToSegmentDistSq(px, pz, ax, az, bx, bz) {
  const vx = bx - ax;
  const vz = bz - az;
  const wx = px - ax;
  const wz = pz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq <= 1e-8) return wx * wx + wz * wz;
  let t = (wx * vx + wz * vz) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const dx = ax + vx * t - px;
  const dz = az + vz * t - pz;
  return dx * dx + dz * dz;
}

/**
 * True when (x, z) lies inside Main River Arno or any linked tributary channel.
 */
export function isInLinkedRiver(x, z, margin = 0.7) {
  if (Math.abs(z - MAIN_RIVER.centerZ(x)) < MAIN_RIVER.halfWidth + margin) {
    return true;
  }
  for (const ch of SAMPLED_CHANNELS) {
    const r = ch.halfWidth + margin;
    const rSq = r * r;
    const pts = ch.samples;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      // Fast axis-aligned bounding reject
      const minX = (a.x < b.x ? a.x : b.x) - r;
      const maxX = (a.x > b.x ? a.x : b.x) + r;
      if (x < minX || x > maxX) continue;
      const minZ = (a.z < b.z ? a.z : b.z) - r;
      const maxZ = (a.z > b.z ? a.z : b.z) + r;
      if (z < minZ || z > maxZ) continue;
      if (pointToSegmentDistSq(x, z, a.x, a.z, b.x, b.z) < rSq) {
        return true;
      }
    }
  }
  return false;
}
