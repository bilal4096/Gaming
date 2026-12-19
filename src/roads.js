import * as THREE from 'three';
import { mergeSafe } from './geometry.js';
import { mulberry32, clamp } from './util.js';
import { RIVER, BRIDGE } from './scenery.js';
import { CITY_WALL, computeWallRampartHeight } from './cityRules.js';
import { CITADEL, computeCitadelSurfaceHeight } from './citadelRules.js';
import {
  WEST_BRIDGE,
  westBridgeHeightAt,
  harborPierHeightAt,
  vineyardHeightAt,
  abbeyHeightAt,
} from './expansion.js';
import { railwayStationSurfaceAt } from './railwayRules.js';
import {
  quarryBridgeHeightAt,
  isOnQuarryBridgeParapet,
  isInLinkedRiver,
} from './riverRules.js';

/**
 * Crestfall's wayfarer network: the roads that tie the market, gates, wall,
 * viaduct, citadel, woods, waterfall and sentinel ridge together. The module
 * also owns the walkable height field (bridge deck, castle stair, wall walk
 * and ridge), so the on-foot camera can leave the flat piazza.
 */

export const RIDGE = {
  x: 158,
  z: 178,
  radius: 52,
  height: 24,
  summit: { x: 158, z: 174 },
};

export const WALL = CITY_WALL;

/** The Hourstone roof terrace shared by Golden Hour, Twilight and Nightfall. */
export const ROOFTOP = {
  x: 7,
  z: 25.9,
  y: 15.99,
  hw: 6.2,
  hd: 3.6,
};

export const FERRY = {
  x: 88,
  south: { x: 88, z: RIVER.centerZ(88) + RIVER.halfWidth + 2.2 },
  north: { x: 88, z: RIVER.centerZ(88) - RIVER.halfWidth - 2.2 },
};

export const CASTLE_WALK = {
  x: CITADEL.x,
  z: CITADEL.z,
  top: CITADEL.top,
  stairHalfWidth: CITADEL.stairHalfWidth,
  stairBaseZ: CITADEL.stairBaseZ,
  stairTopZ: CITADEL.stairTopZ,
  approach: CITADEL.approach,
  plateauRadius: CITADEL.plateauRadius,
  cragRadius: CITADEL.cragRadius,
};

const BRIDGE_HALF_DECK = BRIDGE.width / 2 - 0.34;
const BRIDGE_HALF_LENGTH = BRIDGE.length / 2;

/* ------------------------------------------------------------------ */
/* Height field                                                       */
/* ------------------------------------------------------------------ */

export function bridgeHeightAt(x, z) {
  if (Math.abs(x - BRIDGE.x) > BRIDGE_HALF_DECK) return null;
  const dz = z - BRIDGE.z;
  if (Math.abs(dz) <= BRIDGE_HALF_LENGTH) {
    return (
      BRIDGE.endY +
      (BRIDGE.midY - BRIDGE.endY) * Math.cos((dz / BRIDGE.length) * Math.PI)
    );
  }
  if (Math.abs(dz) <= BRIDGE_HALF_LENGTH + BRIDGE.rampLength) {
    const t = (Math.abs(dz) - BRIDGE_HALF_LENGTH) / BRIDGE.rampLength;
    return BRIDGE.endY * (1 - t);
  }
  return null;
}

export function inCastleApproach(x, z) {
  const a = CASTLE_WALK.approach;
  return (
    Math.abs(x - CASTLE_WALK.x) <= a.halfWidth && z >= a.z0 && z <= a.z1
  );
}

export function castleHeightAt(x, z, feet = 220, stepUp = 0.9) {
  return computeCitadelSurfaceHeight(x, z, feet, stepUp);
}

export function wallHeightAt(x, z) {
  return computeWallRampartHeight(x, z, WALL);
}

export function ridgeHeightAt(x, z) {
  const d = Math.hypot(x - RIDGE.x, z - RIDGE.z);
  if (d >= RIDGE.radius) return 0;
  const t = 1 - d / RIDGE.radius;
  return RIDGE.height * t * t * (3 - 2 * t);
}

export function roofHeightAt(x, z) {
  if (
    Math.abs(x - ROOFTOP.x) <= ROOFTOP.hw &&
    Math.abs(z - ROOFTOP.z) <= ROOFTOP.hd
  ) {
    return ROOFTOP.y;
  }
  return null;
}

/** Highest surface: used by road ribbons, signs and dressing. */
export function groundHeightAt(x, z) {
  let y = 0;
  const candidates = [
    bridgeHeightAt(x, z),
    westBridgeHeightAt(x, z),
    quarryBridgeHeightAt(x, z),
    harborPierHeightAt(x, z),
    castleHeightAt(x, z),
    wallHeightAt(x, z),
    roofHeightAt(x, z),
    vineyardHeightAt(x, z),
    abbeyHeightAt(x, z),
    railwayStationSurfaceAt(x, z),
  ];
  for (const height of candidates) {
    if (height !== null && height > y) y = height;
  }
  const r = ridgeHeightAt(x, z);
  if (r > y) y = r;
  return y;
}

/**
 * Select the walkable layer under a traveller. A roof or bridge only catches
 * the walker when they are already at (or stepping up to) its level, so the
 * arched street beneath the viaduct stays a street.
 */
export function walkSurfaceAt(x, z, feet, stepUp = 0.9) {
  const ceiling = feet + stepUp + 0.02;
  let best = 0;
  const candidates = [
    ridgeHeightAt(x, z),
    vineyardHeightAt(x, z),
    abbeyHeightAt(x, z),
    bridgeHeightAt(x, z),
    westBridgeHeightAt(x, z),
    quarryBridgeHeightAt(x, z),
    harborPierHeightAt(x, z),
    castleHeightAt(x, z, feet, stepUp),
    wallHeightAt(x, z),
    roofHeightAt(x, z),
    railwayStationSurfaceAt(x, z),
  ];
  for (const height of candidates) {
    if (height !== null && height > best && height <= ceiling) best = height;
  }
  return best;
}

export function inRiver(x, z) {
  return isInLinkedRiver(x, z);
}

/**
 * World-space blockers the old 2D collider list cannot describe: the river,
 * the bridge parapets and the sheer sides of the castle crag. Building boxes
 * still live in world.colliders.
 */
export function blockedAt(x, z) {
  const dx = x - BRIDGE.x;
  const dz = z - BRIDGE.z;

  // Parapets keep the player on the viaduct deck.
  if (
    Math.abs(dz) <= BRIDGE_HALF_LENGTH &&
    Math.abs(dx) > BRIDGE_HALF_DECK &&
    Math.abs(dx) < BRIDGE.width / 2 + 1.4
  ) {
    return true;
  }

  // Guardrails keep the player on the West Timber Bridge deck.
  const wdx = x - WEST_BRIDGE.x;
  const wdz = z - WEST_BRIDGE.z;
  const westHalfDeck = WEST_BRIDGE.width / 2 - 0.3;
  const westHalfLen = WEST_BRIDGE.length / 2;
  if (
    Math.abs(wdz) <= westHalfLen &&
    Math.abs(wdx) > westHalfDeck &&
    Math.abs(wdx) < WEST_BRIDGE.width / 2 + 1.1
  ) {
    return true;
  }

  if (isOnQuarryBridgeParapet(x, z)) {
    return true;
  }

  // The linked rivers are only crossable via bridges.
  if (
    inRiver(x, z) &&
    bridgeHeightAt(x, z) === null &&
    westBridgeHeightAt(x, z) === null &&
    quarryBridgeHeightAt(x, z) === null
  ) {
    return true;
  }

  // The crag is climbed by its stair, not its cliffs.
  const cd = Math.hypot(x - CASTLE_WALK.x, z - CASTLE_WALK.z);
  if (
    cd < CASTLE_WALK.cragRadius &&
    cd > CASTLE_WALK.plateauRadius &&
    !inCastleApproach(x, z)
  ) {
    return true;
  }

  return false;
}

export function surfaceAt(x, z) {
  if (bridgeHeightAt(x, z) !== null) return 'stone';
  if (westBridgeHeightAt(x, z) !== null || quarryBridgeHeightAt(x, z) !== null || harborPierHeightAt(x, z) !== null) return 'stone';
  if (railwayStationSurfaceAt(x, z) !== null) return 'stone';
  if (wallHeightAt(x, z) !== null) return 'stone';
  if (castleHeightAt(x, z) !== null) return 'stone';
  if (abbeyHeightAt(x, z) > 13.8) return 'stone';
  if (ridgeHeightAt(x, z) > 0.2) return 'grass';
  if (Math.abs(x) < 150 && z > -108 && z < 121) return 'stone';
  return 'grass';
}

/* ------------------------------------------------------------------ */
/* Routes                                                             */
/* ------------------------------------------------------------------ */

const ROUTES = [
  {
    id: 'south-ring',
    name: 'The South Way',
    width: 4.4,
    surface: 'dirt',
    points: [
      [-148, 61.5], [-156, 64], [-158, 85], [-158, 105], [-157, 114],
      [-158, 122], [-154, 128], [-142, 131], [-125, 132], [-100, 133],
      [-70, 134], [-35, 135], [0, 135], [15.5, 135], [45, 135],
      [75, 135], [105, 134], [132, 132], [148, 131], [152, 126],
      [158, 118], [160, 100], [160, 80], [158, 61.5],
    ],
  },
  {
    id: 'forest-path',
    name: 'The Whispering Path',
    width: 3.2,
    surface: 'trail',
    points: [
      [-148, 61.5], [-155, 62], [-166, 65], [-183, 59], [-196, 50],
      [-202, 54], [-211, 55], [-218, 49], [-219, 42],
    ],
  },
  {
    id: 'forest-loop',
    name: 'The West Loop',
    width: 3.3,
    surface: 'trail',
    points: [
      [-219, 42], [-226, 55], [-230, 75], [-229, 98], [-222, 118],
      [-210, 128], [-195, 132], [-175, 134], [-155, 134], [-142, 127],
    ],
  },
  {
    id: 'ridge-trail',
    name: 'The Sentinel Switchbacks',
    width: 2.8,
    surface: 'trail',
    points: [
      [150, 131], [144, 136], [140, 143], [146, 149], [157, 148],
      [165, 152], [166, 160], [158, 162], [150, 166], [151, 169],
      [153, 171],
    ],
  },
  {
    id: 'viaduct-approach',
    name: 'The Viaduct Approach',
    width: 4.3,
    surface: 'stone',
    points: [
      [46.5, -18], [46.5, -42], [46.5, -64], [46, -78], [46, -86.4],
    ],
  },
  {
    id: 'gate-avenue',
    name: 'The Gate Avenue',
    width: 3.6,
    surface: 'stone',
    points: [
      [15.5, 118.5], [15.5, 92], [15.5, 62], [15.5, 38],
    ],
  },
  {
    id: 'south-depot-spur',
    name: 'South Gate Depot Forecourt',
    width: 3.8,
    surface: 'stone',
    points: [
      [15.5, 135], [15.5, 149],
    ],
  },
  {
    id: 'south-valley-pier-walk',
    name: 'South Valley Riverside Walk',
    width: 3.4,
    surface: 'stone',
    points: [
      [15.5, 160], [15.5, 190],
    ],
  },
  {
    id: 'palazzo-lane',
    name: 'The Palazzo Lane',
    width: 1.7,
    surface: 'stone',
    points: [
      [15.5, 38], [15.2, 36], [14.2, 34], [13.75, 32],
      [13.75, 18.8], [12, 17.3], [9.5, 16],
    ],
  },
  {
    id: 'piazza-way',
    name: 'The Piazza Way',
    width: 3,
    surface: 'stone',
    points: [
      [9.5, 16], [4, 12], [0, 6], [0, -20], [0, -40], [0, -46],
      [14, -46], [30, -46], [43, -46], [46.5, -42], [46.5, -30],
      [46.5, -18],
    ],
  },
  {
    id: 'wall-ramp-road',
    name: 'The Ramp Walk',
    width: 3.4,
    surface: 'stone',
    points: [
      [15.5, 119.5], [24, 118.2], [34, 116.6], [45, 116.2], [50, 116.2],
    ],
  },
  {
    id: 'city-cross-boulevard',
    name: 'The Guilds Boulevard',
    width: 3.8,
    surface: 'stone',
    points: [
      [-140, 61.5], [-93, 61.5], [-31, 61.5], [0, 61.5], [62, 61.5], [93, 61.5], [140, 61.5],
    ],
  },
  {
    id: 'cloister-avenue',
    name: 'West Cloister Way',
    width: 3.2,
    surface: 'stone',
    points: [
      [-93, 61.5], [-93, 20], [-93, -7], [-93, -47.5], [-93, -88],
    ],
  },
  {
    id: 'observatory-avenue',
    name: 'Scholars Walk',
    width: 3.2,
    surface: 'stone',
    points: [
      [93, 75], [93, 34.2], [93, -7], [93, -61], [93, -88],
    ],
  },
  {
    id: 'north-bank',
    name: 'The River Road',
    width: 4.1,
    surface: 'dirt',
    points: [
      [46, -149], [42, -150], [35, -147], [30, -143.5], [18, -143],
      [4, -144], [-16, -144], [-32, -142], [-48, -139], [-62, -137],
      [-70, -137], [-64, -138], [-56, -138],
    ],
  },
  {
    id: 'silverfall-road',
    name: 'The Silverfall Trail',
    width: 3.8,
    surface: 'dirt',
    points: [
      [46, -149], [48, -150.5], [55, -148.5], [60, -147], [75, -146],
      [90, -147], [100, -149], [105, -152],
    ],
  },
  {
    id: 'east-harbor-road',
    name: 'Port Aurelia Road',
    width: 4.1,
    surface: 'dirt',
    points: [
      [158, 61.5], [176, 40], [198, 12], [224, -22], [246, -62],
      [268, -89], [292, -91], [322, -94],
    ],
  },
  {
    id: 'vineyard-lane',
    name: "Val d'Oro Lane",
    width: 3.5,
    surface: 'dirt',
    points: [
      [198, 12], [228, 30], [254, 48], [274, 65], [292, 68],
      [278, 92], [244, 114], [198, 124], [158, 122],
    ],
  },
  {
    id: 'quarry-trail',
    name: 'Redrock Quarry Trail',
    width: 3.6,
    surface: 'trail',
    points: [
      [-164, 134], [-188, 152], [-214, 178], [-236, 202], [-241, 207], [-241, 229.5], [-249, 234], [-268, 240],
    ],
  },
  {
    id: 'west-crossing-south',
    name: 'West Timber Crossing',
    width: 3.4,
    surface: 'dirt',
    points: [
      [-183, 59], [-192, 22], [-196, -24], [-196, -70], [-196, -100],
    ],
  },
  {
    id: 'abbey-pass-road',
    name: 'Frostcrest Pass',
    width: 3.6,
    surface: 'trail',
    points: [
      [-64, -138], [-108, -144], [-154, -152], [-196, -158],
      [-226, -186], [-248, -214], [-266, -234], [-282, -246],
    ],
  },
  {
    id: 'west-crossing-north',
    name: 'West Crossing Approach',
    width: 3.4,
    surface: 'dirt',
    points: [
      [-196, -141], [-196, -158],
    ],
  },
];

/* ------------------------------------------------------------------ */
/* Build                                                              */
/* ------------------------------------------------------------------ */

export function buildRoads(world, materials, textures, colliders, atmosphere) {
  const rng = mulberry32(0x51a7);
  const group = new THREE.Group();
  group.name = 'roads';
  world.add(group);

  const roadMat = new THREE.MeshStandardMaterial({
    map: textures.dirt,
    color: 0xcbb58d,
    roughness: 1,
  });
  const trailMat = new THREE.MeshStandardMaterial({
    map: textures.dirt,
    color: 0xa38f6d,
    roughness: 1,
  });
  const edgeMat = new THREE.MeshStandardMaterial({
    color: 0x6f6049,
    roughness: 1,
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    map: textures.ashlar,
    color: 0xc8bca4,
    roughness: 0.96,
  });

  const roadParts = [];
  const roadEdgeParts = [];
  const trailParts = [];
  const stoneParts = [];

  for (const route of ROUTES) {
    const top = ribbon(route.points, route.width, 0.055);
    if (route.surface === 'trail') {
      trailParts.push(top);
    } else if (route.surface === 'stone') {
      stoneParts.push(top);
    } else {
      roadParts.push(top);
      roadEdgeParts.push(ribbon(route.points, route.width + 1.1, 0.025));
    }
  }

  if (roadParts.length) {
    const roads = new THREE.Mesh(mergeSafe(roadParts), roadMat);
    roads.receiveShadow = true;
    group.add(roads);
  }
  if (roadEdgeParts.length) {
    const edges = new THREE.Mesh(mergeSafe(roadEdgeParts), edgeMat);
    edges.receiveShadow = true;
    group.add(edges);
  }
  if (stoneParts.length) {
    const stoned = new THREE.Mesh(mergeSafe(stoneParts), stoneMat);
    stoned.receiveShadow = true;
    group.add(stoned);
  }
  if (trailParts.length) {
    const trails = new THREE.Mesh(mergeSafe(trailParts), trailMat);
    trails.receiveShadow = true;
    group.add(trails);
  }

  const ridgeDetails = addRidge(group, materials, textures, rng, colliders);
  addRoofTerrace(group, materials, textures, stoneMat, colliders);
  addWallWalk(group, materials, stoneMat);
  addCastleApron(group, materials, stoneMat);
  addSignposts(group, materials, textures);
  addRoadLamps(group, materials, textures);
  addWaystones(group, materials, textures);
  const traffic = addTraffic(group, materials);
  const ferryBoat = addFerry(group, materials, textures);
  const crossing = addCrossingFerry(group, materials, textures);
  const incline = addInclineLift(group, materials, stoneMat);
  const patrols = addWallPatrols(group, materials);

  addWallColliders(colliders);
  addRoofRailings(colliders);

  const beaconLight = new THREE.PointLight(0xffb36b, 3.2, 34, 2);
  beaconLight.position.set(RIDGE.summit.x, ridgeHeightAt(RIDGE.summit.x, RIDGE.summit.z) + 9.5, RIDGE.summit.z);
  group.add(beaconLight);

  colliders.circles.push({
    x: RIDGE.summit.x,
    z: RIDGE.summit.z,
    r: 3.4,
    minY: ridgeHeightAt(RIDGE.summit.x, RIDGE.summit.z),
    maxY: ridgeHeightAt(RIDGE.summit.x, RIDGE.summit.z) + 11,
  });

  return {
    root: group,
    heightAt: groundHeightAt,
    walkSurfaceAt,
    blockedAt,
    surfaceAt,
    routes: ROUTES,
    ridge: RIDGE,
    wall: WALL,
    castle: CASTLE_WALK,
    rooftop: ROOFTOP,
    ferry: {
      south: { ...FERRY.south },
      north: { ...FERRY.north },
      group: crossing.group,
      setProgress(k) {
        crossing.setProgress(k);
      },
    },
    incline,
    update(t, dt, weather = 'clear') {
      traffic.update(t, dt);
      ferryBoat.update(t, dt);
      crossing.update(t, dt);
      patrols.update(t, dt);
      incline.update(t, dt);
      const night = atmosphere?.palette?.night ?? 0;
      beaconLight.intensity =
        (1.1 + night * 4.2 + Math.sin(t * 2.1) * 0.18) *
        (0.92 + 0.08 * Math.sin(t * 8.7));
      ridgeDetails.update(t, dt, night, weather);
    },
  };
}

/* ------------------------------------------------------------------ */
/* Ribbon geometry                                                    */
/* ------------------------------------------------------------------ */

function ribbon(points, width, yOffset) {
  const samples = [];
  for (let i = 0; i < points.length; i++) {
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    const tx = next[0] - prev[0];
    const tz = next[1] - prev[1];
    const len = Math.hypot(tx, tz) || 1;
    samples.push({ x: points[i][0], z: points[i][1], nx: -tz / len, nz: tx / len });
  }

  const positions = [];
  const uvs = [];
  const indices = [];
  let distance = 0;

  for (let i = 0; i < samples.length; i++) {
    const p = samples[i];
    if (i > 0) {
      distance += Math.hypot(p.x - samples[i - 1].x, p.z - samples[i - 1].z);
    }
    const half = width / 2;
    const lx = p.x + p.nx * half;
    const lz = p.z + p.nz * half;
    const rx = p.x - p.nx * half;
    const rz = p.z - p.nz * half;
    positions.push(
      lx, groundHeightAt(lx, lz) + yOffset, lz,
      rx, groundHeightAt(rx, rz) + yOffset, rz,
    );
    uvs.push(distance * 0.22, 0, distance * 0.22, 1);
    if (i < samples.length - 1) {
      const k = i * 2;
      indices.push(k, k + 2, k + 3, k, k + 3, k + 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/* ------------------------------------------------------------------ */
/* Sentinel Ridge                                                     */
/* ------------------------------------------------------------------ */

function addRidge(group, materials, textures, rng, colliders) {
  const segments = 96;
  const rings = 22;
  const positions = [];
  const colors = [];
  const indices = [];
  const low = new THREE.Color(0x5f7447);
  const high = new THREE.Color(0x8b7c60);
  const rock = new THREE.Color(0x77705f);

  for (let r = 0; r <= rings; r++) {
    const radius = (r / rings) * RIDGE.radius;
    for (let s = 0; s <= segments; s++) {
      const a = (s / segments) * Math.PI * 2;
      const x = RIDGE.x + Math.cos(a) * radius;
      const z = RIDGE.z + Math.sin(a) * radius;
      const y = ridgeHeightAt(x, z);
      positions.push(x, y - 0.07, z);

      const t = clamp(y / RIDGE.height, 0, 1);
      const tint = low.clone().lerp(high, t);
      if (t > 0.72) tint.lerp(rock, (t - 0.72) * 2.2);
      const fleck = 0.94 + 0.08 * Math.sin(a * 9 + r * 1.7);
      colors.push(tint.r * fleck, tint.g * fleck, tint.b * fleck);
    }
  }

  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segments; s++) {
      const a = r * (segments + 1) + s;
      const b = a + segments + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const ridgeMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    flatShading: true,
  });
  const ridge = new THREE.Mesh(geo, ridgeMat);
  ridge.receiveShadow = true;
  group.add(ridge);

  // Faceted boulders give the smooth dome a rocky sentinel character. The
  // summit furniture keeps a clear apron, so boulders give it a wide berth.
  const boulders = [];
  const lichenParts = [];
  const summitClearings = [
    { x: 158, z: 174, r: 5.6 },
    { x: 151.4, z: 175.2, r: 3.0 },
    { x: 158.2, z: 168.9, r: 2.6 },
    { x: 161.7, z: 170.1, r: 2.2 },
  ];
  for (let i = 0; i < 34; i++) {
    const a = rng() * Math.PI * 2;
    const d = 10 + rng() * 38;
    const x = RIDGE.x + Math.cos(a) * d;
    const z = RIDGE.z + Math.sin(a) * d;
    const clear = summitClearings.some(
      (zone) => Math.hypot(x - zone.x, z - zone.z) < zone.r,
    );
    if (clear) continue;
    const y = ridgeHeightAt(x, z);
    const radius = 0.8 + rng() * 2.1;
    const yScale = 0.8 + rng() * 0.7;
    const rockMesh = new THREE.DodecahedronGeometry(radius, 0);
    rockMesh.scale(1.3, yScale, 1.0);
    rockMesh.rotateY(rng() * Math.PI);
    rockMesh.translate(x, y + 0.15, z);
    boulders.push(rockMesh);

    // Slow, crusty lichen rosettes on the sunward shoulders.
    if (rng() < 0.62) {
      const patches = 1 + Math.floor(rng() * 3);
      for (let k = 0; k < patches; k++) {
        const theta = rng() * Math.PI * 2;
        const dy = 0.35 + rng() * 0.55;
        const spread = Math.sqrt(1 - dy * dy);
        const dx = Math.cos(theta) * spread;
        const dz = Math.sin(theta) * spread;
        const patch = new THREE.IcosahedronGeometry(radius * (0.14 + rng() * 0.12), 0);
        patch.scale(1.0, 0.16, 1.0);
        patch.rotateY(rng() * Math.PI);
        const normal = new THREE.Vector3(dx, dy, dz).normalize();
        patch.applyQuaternion(
          new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal),
        );
        patch.translate(
          x + dx * radius * 1.22,
          y + 0.15 + dy * radius * yScale * 0.94,
          z + dz * radius * 0.94,
        );
        lichenParts.push(patch);
      }
    }
  }
  const rocks = new THREE.Mesh(mergeSafe(boulders), materials.stoneBase);
  rocks.castShadow = true;
  rocks.receiveShadow = true;
  group.add(rocks);
  if (lichenParts.length) {
    const lichen = new THREE.Mesh(
      mergeSafe(lichenParts),
      new THREE.MeshStandardMaterial({
        color: 0x9fae82,
        roughness: 1,
        flatShading: true,
      }),
    );
    lichen.name = 'ridge-lichen';
    lichen.receiveShadow = true;
    group.add(lichen);
  }

  // Wind-bent pines on the shoulders.
  const trunks = [];
  const crowns = [];
  for (let i = 0; i < 22; i++) {
    const a = rng() * Math.PI * 2;
    const d = 18 + rng() * 28;
    const x = RIDGE.x + Math.cos(a) * d;
    const z = RIDGE.z + Math.sin(a) * d;
    const y = ridgeHeightAt(x, z);
    const s = 0.7 + rng() * 0.7;
    const trunk = new THREE.CylinderGeometry(0.16 * s, 0.24 * s, 2.8 * s, 5);
    trunk.translate(x, y + 1.4 * s, z);
    trunks.push(trunk);
    for (let k = 0; k < 3; k++) {
      const cone = new THREE.ConeGeometry((1.25 - k * 0.3) * s, 2.2 * s, 6);
      cone.translate(x, y + (2.2 + k * 1.25) * s, z);
      crowns.push(cone);
    }
  }
  const trunkMesh = new THREE.Mesh(mergeSafe(trunks), materials.trunk);
  trunkMesh.castShadow = true;
  group.add(trunkMesh);
  const crownMesh = new THREE.Mesh(mergeSafe(crowns), materials.foliage);
  crownMesh.castShadow = true;
  group.add(crownMesh);

  // The beacon itself.
  const beacon = new THREE.Group();
  const baseY = ridgeHeightAt(RIDGE.summit.x, RIDGE.summit.z);
  beacon.position.set(RIDGE.summit.x, baseY, RIDGE.summit.z);
  const step = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.45, 0.28, 8), materials.darkStone);
  step.position.y = 0.14;
  step.receiveShadow = true;
  beacon.add(step);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.9, 0.8, 8), materials.stoneBase);
  base.position.y = 0.56;
  base.castShadow = true;
  base.receiveShadow = true;
  beacon.add(base);
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.15, 7.2, 8), materials.ashlar);
  column.position.y = 4.36;
  column.castShadow = true;
  beacon.add(column);
  for (const [height, radius] of [[2.5, 1.08], [5.4, 0.98]]) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.06, 5, 10), materials.iron);
    band.rotation.x = Math.PI / 2;
    band.position.y = height;
    beacon.add(band);
  }
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 0.8, 0.7, 8), materials.iron);
  bowl.position.y = 8.0;
  beacon.add(bowl);
  const fire = addBeaconFire(beacon, textures, materials);
  group.add(beacon);

  const details = addRidgeDetails(
    group,
    materials,
    textures,
    mulberry32(0x5e17),
    colliders,
  );

  return {
    update(t, dt, night, weather) {
      fire.update(t, night);
      details.update(t, dt, night, weather);
    },
  };
}

function addBeaconFire(parent, textures, materials) {
  const g = new THREE.Group();
  g.position.y = 8.4;
  parent.add(g);

  const coalMat = new THREE.MeshStandardMaterial({
    color: 0x2a1a10,
    emissive: 0xff6a20,
    emissiveIntensity: 2.4,
    roughness: 0.8,
  });
  const coals = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.15, 0.18, 8), coalMat);
  coals.position.y = 0.02;
  g.add(coals);

  // An iron lip keeps the firebowl readable against the coals.
  const lip = new THREE.Mesh(new THREE.TorusGeometry(1.13, 0.06, 5, 10), materials.iron);
  lip.rotation.x = Math.PI / 2;
  lip.position.y = 0.08;
  g.add(lip);

  const makeFlame = (color, opacity, width, height) => {
    const material = new THREE.SpriteMaterial({
      map: textures.glow,
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const sprite = new THREE.Sprite(material);
    sprite.scale.set(width, height, 1);
    g.add(sprite);
    return { sprite, material, baseOpacity: opacity, baseWidth: width, baseHeight: height };
  };
  const outer = makeFlame(0xff7a2d, 0.36, 2.7, 3.3);
  const inner = makeFlame(0xffd58a, 0.46, 1.4, 1.95);
  outer.sprite.position.y = 1.85;
  inner.sprite.position.y = 1.35;

  const emberCount = 18;
  const emberPositions = new Float32Array(emberCount * 3);
  const embers = [];
  for (let i = 0; i < emberCount; i++) {
    const angle = Math.random() * Math.PI * 2;
    const radius = 0.3 + Math.random() * 0.8;
    embers.push({
      x: Math.cos(angle) * radius,
      z: Math.sin(angle) * radius,
      phase: Math.random(),
      speed: 0.16 + Math.random() * 0.24,
      sway: 0.15 + Math.random() * 0.3,
    });
  }
  const emberGeo = new THREE.BufferGeometry();
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPositions, 3));
  const emberMat = new THREE.PointsMaterial({
    map: textures.glow,
    color: 0xffc06a,
    size: 0.18,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const emberPoints = new THREE.Points(emberGeo, emberMat);
  g.add(emberPoints);

  const smoke = [];
  for (let i = 0; i < 4; i++) {
    const material = new THREE.SpriteMaterial({
      map: textures.glow,
      color: 0x7d776d,
      transparent: true,
      opacity: 0.1,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    const sprite = new THREE.Sprite(material);
    sprite.scale.set(2.8, 3.2, 1);
    g.add(sprite);
    smoke.push({ sprite, material, phase: i / 4, speed: 0.035 + i * 0.006 });
  }

  return {
    update(t, night) {
      const flicker =
        0.82 + 0.12 * Math.sin(t * 9.7) + 0.06 * Math.sin(t * 21.3 + 1.2);
      outer.material.opacity = outer.baseOpacity * flicker;
      inner.material.opacity = inner.baseOpacity * (0.86 + 0.14 * Math.sin(t * 13.2));
      outer.sprite.scale.set(
        outer.baseWidth * (0.92 + 0.08 * Math.sin(t * 7.1)),
        outer.baseHeight * (0.94 + 0.07 * Math.sin(t * 5.3 + 0.6)),
        1,
      );
      inner.sprite.scale.set(
        inner.baseWidth * (0.9 + 0.12 * Math.sin(t * 11.4 + 0.8)),
        inner.baseHeight * (0.92 + 0.1 * Math.sin(t * 9.1 + 2.1)),
        1,
      );
      outer.sprite.position.x = Math.sin(t * 1.7) * 0.06;
      inner.sprite.position.x = Math.sin(t * 2.3 + 0.8) * 0.04;
      coalMat.emissiveIntensity = 1.9 + night * 1.4 + 0.4 * flicker;

      const attr = emberGeo.attributes.position;
      for (let i = 0; i < embers.length; i++) {
        const ember = embers[i];
        const life = (t * ember.speed + ember.phase) % 1;
        attr.setXYZ(
          i,
          ember.x + Math.sin(t * 1.8 + ember.phase * 6.2) * ember.sway * life,
          0.3 + life * 4.2,
          ember.z + Math.cos(t * 1.5 + ember.phase * 4.4) * ember.sway * life,
        );
      }
      attr.needsUpdate = true;
      emberMat.opacity = 0.55 + flicker * 0.28;

      for (const puff of smoke) {
        const life = (t * puff.speed + puff.phase) % 1;
        puff.sprite.position.set(
          Math.sin(t * 0.2 + puff.phase * 5) * 0.6,
          4.2 + life * 7.5,
          Math.cos(t * 0.17 + puff.phase * 4) * 0.5,
        );
        const size = 1.8 + life * 4.2;
        puff.sprite.scale.set(size, size * 1.15, 1);
        puff.material.opacity = 0.11 * (1 - life) * (0.6 + 0.4 * (1 - night));
      }
    },
  };
}

function makeAlpineTuftGeometry() {
  const positions = [];
  const tuftRng = mulberry32(0x7a12);
  for (let i = 0; i < 9; i++) {
    const angle = tuftRng() * Math.PI * 2;
    const spread = 0.04 + tuftRng() * 0.09;
    const baseX = Math.cos(angle) * spread;
    const baseZ = Math.sin(angle) * spread;
    const height = 0.28 + tuftRng() * 0.44;
    const width = 0.028 + tuftRng() * 0.032;
    const bow = (tuftRng() - 0.5) * 0.34;
    const px = Math.cos(angle + Math.PI / 2) * width;
    const pz = Math.sin(angle + Math.PI / 2) * width;
    positions.push(
      baseX - px,
      0,
      baseZ - pz,
      baseX + px,
      0,
      baseZ + pz,
      baseX + Math.cos(angle) * bow,
      height,
      baseZ + Math.sin(angle) * bow,
    );
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function addRidgeDetails(group, materials, textures, rng, colliders) {
  const sx = RIDGE.summit.x;
  const sz = RIDGE.summit.z;
  const town = { x: 10, z: 20 };
  const trail = ROUTES.find((route) => route.id === 'ridge-trail');
  const trailPoints = trail?.points ?? [];

  /* A worn earth apron gives the summit a proper floor. */
  const apronRadius = 4.9;
  const apronRings = 6;
  const apronSegments = 40;
  const apronPositions = [];
  const apronUvs = [];
  const apronIndices = [];
  for (let ring = 0; ring <= apronRings; ring++) {
    const radius = (ring / apronRings) * apronRadius;
    for (let s = 0; s <= apronSegments; s++) {
      const a = (s / apronSegments) * Math.PI * 2;
      const x = sx + Math.cos(a) * radius;
      const z = sz + Math.sin(a) * radius;
      apronPositions.push(x, ridgeHeightAt(x, z) + 0.045, z);
      apronUvs.push(
        0.5 + (Math.cos(a) * radius) / apronRadius / 2,
        0.5 + (Math.sin(a) * radius) / apronRadius / 2,
      );
    }
  }
  for (let ring = 0; ring < apronRings; ring++) {
    for (let s = 0; s < apronSegments; s++) {
      const a = ring * (apronSegments + 1) + s;
      const b = a + apronSegments + 1;
      apronIndices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const apronGeo = new THREE.BufferGeometry();
  apronGeo.setAttribute('position', new THREE.Float32BufferAttribute(apronPositions, 3));
  apronGeo.setAttribute('uv', new THREE.Float32BufferAttribute(apronUvs, 2));
  apronGeo.setIndex(apronIndices);
  apronGeo.computeVertexNormals();
  const apron = new THREE.Mesh(
    apronGeo,
    new THREE.MeshStandardMaterial({
      map: makeSummitApronTexture(),
      transparent: true,
      depthWrite: false,
      roughness: 1,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  apron.name = 'summit-apron';
  apron.receiveShadow = true;
  group.add(apron);

  /* A low dry-stone windbreak curls around the east rim. */
  const wallTints = [0x9b9488, 0xa8a092, 0x8d887e, 0xb0a798];
  const paintStone = (geometry, tint) => {
    const color = new THREE.Color(tint);
    const count = geometry.attributes.position.count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geometry;
  };
  const wallParts = [];
  for (let i = 0; i < 9; i++) {
    if (i === 4) continue; // a gap that frames the valley
    const a = -0.24 + i * 0.245;
    const radius = 7.9;
    const x = sx + Math.cos(a) * radius;
    const z = sz + Math.sin(a) * radius;
    const y = ridgeHeightAt(x, z);
    const tangentX = -Math.sin(a);
    const tangentZ = Math.cos(a);
    const yaw = Math.atan2(-tangentZ, tangentX);
    for (let course = 0; course < 3; course++) {
      for (let s = 0; s < 2; s++) {
        if (rng() < 0.08) continue;
        const length = 0.82 + rng() * 0.3;
        const height = 0.21 + rng() * 0.08;
        const depth = 0.5 + rng() * 0.14;
        const offset = -0.48 + s * 0.96 + (rng() - 0.5) * 0.1;
        const stone = new THREE.BoxGeometry(length, height, depth);
        stone.rotateY(yaw + (rng() - 0.5) * 0.14);
        stone.rotateZ((rng() - 0.5) * 0.05);
        stone.translate(
          x + tangentX * offset,
          y + 0.05 + course * 0.245 + height / 2,
          z + tangentZ * offset,
        );
        wallParts.push(paintStone(stone, wallTints[Math.floor(rng() * wallTints.length)]));
      }
    }
    for (let c = 0; c < 2; c++) {
      const cap = new THREE.BoxGeometry(0.76 + rng() * 0.24, 0.12, 0.62 + rng() * 0.08);
      cap.rotateY(yaw + (rng() - 0.5) * 0.18);
      cap.translate(
        x + tangentX * (-0.43 + c * 0.86) + (rng() - 0.5) * 0.06,
        y + 0.87 + rng() * 0.03,
        z + tangentZ * (-0.43 + c * 0.86) + (rng() - 0.5) * 0.06,
      );
      wallParts.push(paintStone(cap, wallTints[Math.floor(rng() * wallTints.length)]));
    }
    if (colliders) {
      colliders.circles.push({
        x,
        z,
        r: 1.08,
        minY: y - 0.4,
        maxY: y + 1.05,
      });
    }
  }
  const wall = new THREE.Mesh(
    mergeSafe(wallParts),
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 1,
      flatShading: true,
    }),
  );
  wall.name = 'sentinel-windbreak';
  wall.castShadow = true;
  wall.receiveShadow = true;
  group.add(wall);

  /* A split-log bench on the western lip, facing the valley. */
  const benchX = sx - 6.6;
  const benchZ = sz + 1.2;
  const benchY = ridgeHeightAt(benchX, benchZ);
  const bench = new THREE.Group();
  bench.name = 'sentinel-bench';
  bench.position.set(benchX, benchY - 0.06, benchZ);
  bench.rotation.y = Math.atan2(town.x - benchX, town.z - benchZ);
  const benchWood = new THREE.MeshStandardMaterial({
    map: textures.wood,
    color: 0xc9a273,
    roughness: 0.84,
  });
  for (const side of [-1, 1]) {
    const footing = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.1, 0.8), materials.darkStone);
    footing.position.set(side * 0.76, 0.05, 0.02);
    footing.receiveShadow = true;
    bench.add(footing);
    const support = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.46, 0.62), materials.darkStone);
    support.position.set(side * 0.76, 0.33, 0.02);
    support.castShadow = true;
    bench.add(support);
  }
  for (let i = 0; i < 4; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(2.06, 0.085, 0.15), benchWood);
    slat.position.set(0, 0.57, -0.28 + i * 0.18);
    slat.castShadow = true;
    bench.add(slat);
  }
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.78, 0.1), benchWood);
    post.position.set(side * 0.86, 0.91, -0.36);
    post.rotation.x = -0.1;
    post.castShadow = true;
    bench.add(post);
  }
  for (const height of [0.81, 1.05]) {
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.06, 0.16, 0.09), benchWood);
    back.position.set(0, height, -0.4);
    back.rotation.x = -0.1;
    back.castShadow = true;
    bench.add(back);
  }
  group.add(bench);
  if (colliders) {
    colliders.circles.push({
      x: benchX,
      z: benchZ,
      r: 1.05,
      minY: benchY - 0.2,
      maxY: benchY + 1.3,
    });
  }

  /* A carved panorama plaque on the north edge. */
  const plaqueX = sx + 0.2;
  const plaqueZ = sz - 5.1;
  const plaqueY = ridgeHeightAt(plaqueX, plaqueZ);
  const plaque = new THREE.Group();
  plaque.name = 'sentinel-plaque';
  plaque.position.set(plaqueX, plaqueY, plaqueZ);
  plaque.rotation.y = Math.atan2(town.x - plaqueX, town.z - plaqueZ);
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.28, 0.92), materials.stoneBase);
  plinth.position.y = 0.14;
  plinth.receiveShadow = true;
  plaque.add(plinth);
  const monolith = new THREE.Mesh(new THREE.BoxGeometry(1.58, 1.02, 0.34), materials.castleStone);
  monolith.position.y = 0.74;
  monolith.castShadow = true;
  plaque.add(monolith);
  const cap = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.14, 0.46), materials.stone);
  cap.position.y = 1.3;
  cap.castShadow = true;
  plaque.add(cap);
  const board = new THREE.Mesh(
    new THREE.PlaneGeometry(1.36, 0.7),
    new THREE.MeshStandardMaterial({
      map: makeRidgePlaqueTexture(),
      roughness: 0.78,
    }),
  );
  board.position.set(0, 0.81, 0.176);
  plaque.add(board);
  group.add(plaque);
  if (colliders) {
    colliders.circles.push({
      x: plaqueX,
      z: plaqueZ,
      r: 0.95,
      minY: plaqueY - 0.2,
      maxY: plaqueY + 1.4,
    });
  }

  /* A brass viewing telescope on the north-east lip. */
  const scopeX = sx + 3.7;
  const scopeZ = sz - 3.9;
  const scopeY = ridgeHeightAt(scopeX, scopeZ);
  const scope = new THREE.Group();
  scope.name = 'sentinel-telescope';
  scope.position.set(scopeX, scopeY, scopeZ);
  scope.rotation.y = Math.atan2(town.x - scopeX, town.z - scopeZ);
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.35;
    const foot = new THREE.Vector3(Math.cos(a) * 0.4, 0.06, Math.sin(a) * 0.4);
    const top = new THREE.Vector3(0, 1.16, 0);
    const dir = top.clone().sub(foot);
    const length = dir.length();
    const legGeo = new THREE.CylinderGeometry(0.032, 0.05, length, 5);
    legGeo.translate(0, length / 2, 0);
    const leg = new THREE.Mesh(legGeo, materials.iron);
    leg.position.copy(foot);
    leg.quaternion.setFromUnitVectors(up, dir.normalize());
    leg.castShadow = true;
    scope.add(leg);
  }
  const pivot = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), materials.gold);
  pivot.position.y = 1.16;
  scope.add(pivot);
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.115, 1.25, 8), materials.gold);
  tube.position.set(0, 1.4, 0.38);
  tube.rotation.x = Math.PI / 2 - 0.2;
  tube.castShadow = true;
  scope.add(tube);
  const lensRing = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.06, 10), materials.iron);
  lensRing.position.set(0, 1.523, 0.993);
  lensRing.rotation.x = Math.PI / 2 - 0.2;
  scope.add(lensRing);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.095, 12), materials.windowPane);
  lens.position.set(0, 1.529, 1.025);
  lens.rotation.x = -0.2;
  scope.add(lens);
  const eyepiece = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 0.18, 7), materials.iron);
  eyepiece.position.set(0, 1.277, -0.235);
  eyepiece.rotation.x = Math.PI / 2 - 0.2;
  scope.add(eyepiece);
  group.add(scope);
  if (colliders) {
    colliders.circles.push({
      x: scopeX,
      z: scopeZ,
      r: 0.62,
      minY: scopeY - 0.2,
      maxY: scopeY + 1.5,
    });
  }

  /* Cairns: a summit cluster and a chain down the switchbacks. */
  const cairnParts = [];
  const mossParts = [];
  const addCairn = (x, z, scale, solid = false) => {
    const y = ridgeHeightAt(x, z);
    let top = y;
    const stones = 4 + Math.floor(rng() * 3);
    for (let i = 0; i < stones; i++) {
      const radius = (0.35 - i * 0.032) * scale;
      const stone = new THREE.DodecahedronGeometry(radius, 0);
      stone.scale(1.18, 0.58, 1.0);
      stone.rotateY(rng() * Math.PI);
      stone.translate(
        x + (rng() - 0.5) * 0.1 * scale,
        top + radius * 0.4,
        z + (rng() - 0.5) * 0.1 * scale,
      );
      cairnParts.push(stone);
      top += radius * 0.68;
    }
    if (rng() < 0.55) {
      const moss = new THREE.DodecahedronGeometry(0.14 * scale, 0);
      moss.scale(1.25, 0.32, 1.25);
      moss.rotateY(rng() * Math.PI);
      moss.translate(x, top + 0.06, z);
      mossParts.push(moss);
    }
    if (solid && colliders) {
      colliders.circles.push({
        x,
        z,
        r: 0.48 * scale,
        minY: y - 0.2,
        maxY: y + 1.1 * scale,
      });
    }
  };

  addCairn(sx - 8.4, sz - 1.4, 1.15, true);
  addCairn(sx + 4.6, sz + 7.0, 1.0, true);
  addCairn(sx - 3.2, sz + 7.6, 0.92, true);
  addCairn(sx + 4.8, sz - 7.4, 0.82, false);

  for (const index of [1, 3, 5, 7]) {
    const p = trailPoints[index];
    if (!p) continue;
    const prev = trailPoints[Math.max(0, index - 1)];
    const next = trailPoints[Math.min(trailPoints.length - 1, index + 1)];
    const tx = next[0] - prev[0];
    const tz = next[1] - prev[1];
    const len = Math.hypot(tx, tz) || 1;
    const side = index % 2 === 0 ? 1 : -1;
    addCairn(
      p[0] + (-tz / len) * side * 1.65,
      p[1] + (tx / len) * side * 1.65,
      0.86 + rng() * 0.2,
    );
  }

  const cairnMat = new THREE.MeshStandardMaterial({
    color: 0x938c7c,
    roughness: 1,
    flatShading: true,
  });
  const cairns = new THREE.Mesh(mergeSafe(cairnParts), cairnMat);
  cairns.castShadow = true;
  cairns.receiveShadow = true;
  group.add(cairns);
  if (mossParts.length) {
    const moss = new THREE.Mesh(
      mergeSafe(mossParts),
      new THREE.MeshStandardMaterial({ color: 0x66744a, roughness: 1, flatShading: true }),
    );
    moss.receiveShadow = true;
    group.add(moss);
  }

  /* Alpine cushions, heather and lingering snow. */
  const tufts = [];
  const heathers = [];
  const snowPatches = [];
  for (let i = 0; i < 380; i++) {
    const a = rng() * Math.PI * 2;
    const d = 4.6 + rng() * 33;
    const x = sx + Math.cos(a) * d;
    const z = sz + Math.sin(a) * d;
    const y = ridgeHeightAt(x, z);
    if (y < 4.5) continue;
    if (ridgeTrailDistance(x, z, trailPoints) < 1.9) continue;
    if (Math.hypot(x - sx, z - sz) < 4.3) continue;
    const pick = rng();
    if (pick < 0.6) {
      if (tufts.length < 280) tufts.push({ x, z, y, s: 0.95 + rng() * 1.05, r: rng() * Math.PI * 2 });
    } else if (pick < 0.8) {
      if (heathers.length < 72) heathers.push({ x, z, y, s: 0.55 + rng() * 0.85, r: rng() * Math.PI * 2 });
    } else if (
      y > 13 &&
      z < sz + 5.5 &&
      snowPatches.length < 15 &&
      Math.hypot(x - benchX, z - benchZ) > 1.9 &&
      Math.hypot(x - plaqueX, z - plaqueZ) > 1.6 &&
      Math.hypot(x - scopeX, z - scopeZ) > 1.4
    ) {
      snowPatches.push({
        x,
        z,
        y,
        sx: 0.3 + rng() * 0.52,
        sz: 0.26 + rng() * 0.44,
        sy: 0.055 + rng() * 0.055,
        r: rng() * Math.PI * 2,
      });
    }
  }

  const tuftGeo = makeAlpineTuftGeometry();
  const tuftMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 1,
    flatShading: true,
    side: THREE.DoubleSide,
  });
  const tuftMesh = new THREE.InstancedMesh(tuftGeo, tuftMat, tufts.length);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  const tuftColors = [0x77824d, 0x8a8652, 0x687844, 0x948456];
  for (let i = 0; i < tufts.length; i++) {
    const t = tufts[i];
    dummy.position.set(t.x, t.y, t.z);
    dummy.rotation.set(0, t.r, (rng() - 0.5) * 0.12);
    dummy.scale.set(t.s * 0.95, t.s * (0.45 + rng() * 0.3), t.s * 0.95);
    dummy.updateMatrix();
    tuftMesh.setMatrixAt(i, dummy.matrix);
    tuftMesh.setColorAt(i, tint.setHex(tuftColors[i % tuftColors.length]));
  }
  tuftMesh.instanceMatrix.needsUpdate = true;
  if (tuftMesh.instanceColor) tuftMesh.instanceColor.needsUpdate = true;
  tuftMesh.receiveShadow = true;
  group.add(tuftMesh);

  /* Low cushions anchor the blades so the turf reads at a distance. */
  const cushionGeo = new THREE.IcosahedronGeometry(0.24, 0);
  cushionGeo.scale(1.15, 0.32, 1.15);
  const cushionMesh = new THREE.InstancedMesh(
    cushionGeo,
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true }),
    tufts.length,
  );
  const cushionColors = [0x5f6c3f, 0x6c7747, 0x566538, 0x7a744a];
  for (let i = 0; i < tufts.length; i++) {
    const t = tufts[i];
    dummy.position.set(t.x, t.y + 0.02, t.z);
    dummy.rotation.set(0, t.r, 0);
    dummy.scale.set(t.s * 0.9, t.s, t.s * 0.9);
    dummy.updateMatrix();
    cushionMesh.setMatrixAt(i, dummy.matrix);
    cushionMesh.setColorAt(i, tint.setHex(cushionColors[i % cushionColors.length]));
  }
  cushionMesh.instanceMatrix.needsUpdate = true;
  if (cushionMesh.instanceColor) cushionMesh.instanceColor.needsUpdate = true;
  cushionMesh.receiveShadow = true;
  group.add(cushionMesh);

  const heatherGeo = new THREE.IcosahedronGeometry(0.34, 0);
  heatherGeo.translate(0, 0.12, 0);
  const heatherMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true });
  const heatherMesh = new THREE.InstancedMesh(heatherGeo, heatherMat, heathers.length);
  const heatherColors = [0x815c70, 0x946b7a, 0x6f5f65, 0x7d6c58];
  for (let i = 0; i < heathers.length; i++) {
    const h = heathers[i];
    dummy.position.set(h.x, h.y, h.z);
    dummy.rotation.set(0, h.r, 0);
    dummy.scale.set(h.s, h.s * 0.5, h.s);
    dummy.updateMatrix();
    heatherMesh.setMatrixAt(i, dummy.matrix);
    heatherMesh.setColorAt(i, tint.setHex(heatherColors[i % heatherColors.length]));
  }
  heatherMesh.instanceMatrix.needsUpdate = true;
  if (heatherMesh.instanceColor) heatherMesh.instanceColor.needsUpdate = true;
  heatherMesh.receiveShadow = true;
  group.add(heatherMesh);

  const snowGeo = new THREE.IcosahedronGeometry(1, 0);
  const snowMat = new THREE.MeshStandardMaterial({
    color: 0xcbd7d9,
    roughness: 0.96,
    flatShading: true,
  });
  const snowMesh = new THREE.InstancedMesh(snowGeo, snowMat, snowPatches.length);
  for (let i = 0; i < snowPatches.length; i++) {
    const s = snowPatches[i];
    dummy.position.set(s.x, s.y + 0.015, s.z);
    dummy.rotation.set(0, s.r, 0);
    dummy.scale.set(s.sx, s.sy, s.sz);
    dummy.updateMatrix();
    snowMesh.setMatrixAt(i, dummy.matrix);
  }
  snowMesh.instanceMatrix.needsUpdate = true;
  snowMesh.receiveShadow = true;
  group.add(snowMesh);

  addWindPines(group, materials, rng, trailPoints);

  const eagle = addRidgeEagle(group, materials);

  /* Sleet over the summit whenever the valley weather turns. */
  const flakeCount = 160;
  const flakePositions = new Float32Array(flakeCount * 3);
  const flakes = [];
  for (let i = 0; i < flakeCount; i++) {
    const a = rng() * Math.PI * 2;
    const d = 1.5 + rng() * 21;
    const x = sx + Math.cos(a) * d;
    const z = sz + Math.sin(a) * d;
    const base = ridgeHeightAt(x, z);
    flakes.push({
      x,
      z,
      base,
      y: base + 1.5 + rng() * 16,
      speed: 0.75 + rng() * 1.05,
      sway: 0.25 + rng() * 0.5,
      phase: rng() * Math.PI * 2,
    });
  }
  const flakeGeo = new THREE.BufferGeometry();
  flakeGeo.setAttribute('position', new THREE.BufferAttribute(flakePositions, 3));
  const flakeMat = new THREE.PointsMaterial({
    map: textures.glow,
    color: 0xf2f7fb,
    size: 0.34,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const flurry = new THREE.Points(flakeGeo, flakeMat);
  flurry.name = 'sentinel-flurry';
  flurry.visible = false;
  flurry.frustumCulled = false;
  group.add(flurry);
  let flurryLevel = 0;

  return {
    update(t, dt, night, weather = 'clear') {
      eagle.update(t, night);
      const target = weather === 'rain' ? 0.68 : 0;
      flurryLevel += (target - flurryLevel) * Math.min(1, dt * 1.6);
      flurry.visible = flurryLevel > 0.015;
      flakeMat.opacity = flurryLevel;
      if (flurry.visible) {
        const attr = flakeGeo.attributes.position;
        for (let i = 0; i < flakes.length; i++) {
          const f = flakes[i];
          f.y -= f.speed * dt * (0.55 + night * 0.15);
          if (f.y < f.base + 0.15) f.y = f.base + 15 + rng() * 9;
          attr.setXYZ(
            i,
            f.x + Math.sin(t * 0.9 + f.phase) * f.sway,
            f.y,
            f.z + Math.cos(t * 0.8 + f.phase) * f.sway * 0.7,
          );
        }
        attr.needsUpdate = true;
      }
    },
  };
}

function makeSummitApronTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;

  g.beginPath();
  for (let i = 0; i <= 52; i++) {
    const a = (i / 52) * Math.PI * 2;
    const r = size * (0.455 + 0.03 * Math.sin(a * 5 + 1.3) + 0.017 * Math.sin(a * 11 + 0.4));
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
  g.save();
  g.clip();

  const grad = g.createRadialGradient(cx, cy, size * 0.05, cx, cy, size * 0.47);
  grad.addColorStop(0, 'rgba(166, 143, 110, 0.96)');
  grad.addColorStop(0.55, 'rgba(151, 126, 94, 0.92)');
  grad.addColorStop(0.82, 'rgba(135, 113, 85, 0.6)');
  grad.addColorStop(1, 'rgba(120, 102, 80, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);

  const speckle = mulberry32(0x51ee);
  for (let i = 0; i < 760; i++) {
    const a = speckle() * Math.PI * 2;
    const r = Math.sqrt(speckle()) * size * 0.46;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    const shade = 102 + Math.floor(speckle() * 62);
    g.fillStyle = `rgba(${shade + 24}, ${shade + 4}, ${shade - 16}, ${0.12 + speckle() * 0.24})`;
    g.beginPath();
    g.arc(x, y, 1 + speckle() * 4.2, 0, Math.PI * 2);
    g.fill();
  }

  for (let i = 0; i < 80; i++) {
    const a = speckle() * Math.PI * 2;
    const r = Math.sqrt(speckle()) * size * 0.42;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    const shade = 118 + Math.floor(speckle() * 44);
    g.fillStyle = `rgba(${shade + 14}, ${shade + 10}, ${shade + 2}, ${0.3 + speckle() * 0.3})`;
    g.beginPath();
    g.ellipse(x, y, 1.6 + speckle() * 4.6, 1 + speckle() * 2.6, speckle() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }

  // A trodden ring where boots circle the beacon.
  g.strokeStyle = 'rgba(105, 86, 64, 0.28)';
  g.lineWidth = size * 0.018;
  g.beginPath();
  g.arc(cx, cy, size * 0.3, 0, Math.PI * 2);
  g.stroke();

  g.restore();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function makeRidgePlaqueTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 384;
  const g = canvas.getContext('2d');
  g.fillStyle = '#544b3d';
  g.fillRect(0, 0, 768, 384);
  g.fillStyle = '#665c4b';
  g.fillRect(18, 18, 732, 348);
  g.strokeStyle = 'rgba(235, 218, 181, 0.45)';
  g.lineWidth = 3;
  g.strokeRect(34, 34, 700, 316);
  g.fillStyle = '#f0dfbd';
  g.textAlign = 'center';
  g.font = '600 54px "Cormorant Garamond", Georgia, serif';
  g.fillText('THE SENTINEL RIDGE', 384, 128);
  g.fillStyle = '#d9c59e';
  g.font = '500 31px "Cormorant Garamond", Georgia, serif';
  g.fillText('Crestfall · High Peaks', 384, 186);
  g.strokeStyle = 'rgba(236, 213, 170, 0.5)';
  g.beginPath();
  g.moveTo(250, 212);
  g.lineTo(518, 212);
  g.stroke();
  g.fillStyle = '#ead7b2';
  g.font = '500 28px "Cormorant Garamond", Georgia, serif';
  g.fillText('VALLEY OF THE ARNO', 384, 260);
  g.fillStyle = '#bda888';
  g.font = '500 22px "Cormorant Garamond", Georgia, serif';
  g.fillText('ELEV. 1,840 FT', 384, 302);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function addWindPines(group, materials, rng, trailPoints) {
  const trunks = [];
  const crowns = [];
  const sx = RIDGE.summit.x;
  const sz = RIDGE.summit.z;
  let planted = 0;
  for (let attempt = 0; attempt < 50 && planted < 6; attempt++) {
    const a = rng() * Math.PI * 2;
    const d = 12 + rng() * 22;
    const x = sx + Math.cos(a) * d;
    const z = sz + Math.sin(a) * d;
    const y = ridgeHeightAt(x, z);
    if (y < 7) continue;
    if (ridgeTrailDistance(x, z, trailPoints) < 3.2) continue;
    planted++;
    const scale = 0.85 + rng() * 0.55;
    const lean = 0.24 + rng() * 0.14;
    let bx = x;
    let by = y;
    let bz = z;
    let lastBend = 0;
    for (let s = 0; s < 3; s++) {
      const height = (1.45 - s * 0.14) * scale;
      const bottom = (0.26 - s * 0.055) * scale;
      const topRadius = bottom * 0.72;
      const segment = new THREE.CylinderGeometry(topRadius, bottom, height, 5);
      segment.translate(0, height / 2, 0);
      lastBend = lean * (0.65 + s * 0.35);
      segment.rotateZ(-lastBend);
      segment.translate(bx, by, bz);
      trunks.push(segment);
      bx += Math.sin(lastBend) * height;
      by += Math.cos(lastBend) * height;
    }
    for (let k = 0; k < 3; k++) {
      const size = (1.25 - k * 0.27) * scale;
      const cone = new THREE.ConeGeometry(size, (2.0 - k * 0.15) * scale, 6);
      cone.rotateZ(-lean * 1.35);
      const crownX = bx + Math.sin(lean) * (1.0 + k * 0.55) * scale;
      const crownY = by - 1.15 * scale + k * 0.95 * scale;
      cone.translate(crownX, crownY, bz + Math.cos(lean) * 0.1);
      crowns.push(cone);
    }
  }

  if (!trunks.length) return;
  const trunkMesh = new THREE.Mesh(mergeSafe(trunks), materials.trunk);
  trunkMesh.castShadow = true;
  trunkMesh.receiveShadow = true;
  group.add(trunkMesh);
  const crownMesh = new THREE.Mesh(mergeSafe(crowns), materials.foliage);
  crownMesh.castShadow = true;
  crownMesh.receiveShadow = true;
  group.add(crownMesh);
}

function addRidgeEagle(group, materials) {
  const eagle = new THREE.Group();
  const feather = new THREE.MeshStandardMaterial({
    color: 0x5c4a39,
    roughness: 0.92,
    flatShading: true,
    side: THREE.DoubleSide,
  });
  const pale = new THREE.MeshStandardMaterial({
    color: 0xcbb896,
    roughness: 0.95,
    flatShading: true,
  });
  const dark = new THREE.MeshStandardMaterial({
    color: 0x332b23,
    roughness: 0.9,
    flatShading: true,
  });

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.3, 7, 5), feather);
  body.scale.set(1, 1, 2.0);
  eagle.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.165, 6, 4), pale);
  head.position.set(0, 0.08, -0.62);
  eagle.add(head);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.2, 4), materials.gold);
  beak.rotation.x = -Math.PI / 2;
  beak.position.set(0, 0.03, -0.8);
  eagle.add(beak);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.7, 3), dark);
  tail.rotation.x = Math.PI / 2;
  tail.position.set(0, -0.02, 0.72);
  tail.scale.set(1, 1, 0.3);
  eagle.add(tail);

  const wingGeometry = (side) => {
    const v = new Float32Array([
      0, 0, 0.08,
      1.85 * side, 0.12, 0.42,
      1.22 * side, 0.02, -0.55,
      0, 0, 0.08,
      1.22 * side, 0.02, -0.55,
      0.68 * side, -0.01, -0.82,
      1.85 * side, 0.12, 0.42,
      1.55 * side, 0.04, -0.38,
      1.22 * side, 0.02, -0.55,
    ]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    geo.computeVertexNormals();
    return geo;
  };
  const wingL = new THREE.Mesh(wingGeometry(1), feather);
  const wingR = new THREE.Mesh(wingGeometry(-1), feather);
  wingL.castShadow = true;
  wingR.castShadow = true;
  eagle.add(wingL, wingR);

  eagle.name = 'ridge-eagle';
  eagle.scale.setScalar(1.15);
  group.add(eagle);

  return {
    update(t, night) {
      const a = t * 0.052 + 1.2;
      eagle.position.set(
        RIDGE.summit.x + Math.cos(a) * 36,
        43.5 + Math.sin(t * 0.43) * 1.8,
        RIDGE.summit.z + Math.sin(a) * 36,
      );
      eagle.rotation.y = Math.PI - a;
      const flap = 0.16 + Math.sin(t * 5.1) * 0.46;
      wingL.rotation.z = flap;
      wingR.rotation.z = -flap;
      eagle.visible = night < 0.62;
    },
  };
}

function ridgeTrailDistance(x, z, points) {
  let best = Infinity;
  for (let i = 0; i < points.length - 1; i++) {
    const [x0, z0] = points[i];
    const [x1, z1] = points[i + 1];
    const dx = x1 - x0;
    const dz = z1 - z0;
    const length = dx * dx + dz * dz || 1;
    const t = clamp(((x - x0) * dx + (z - z0) * dz) / length, 0, 1);
    best = Math.min(best, Math.hypot(x - (x0 + dx * t), z - (z0 + dz * t)));
  }
  return best;
}

/* ------------------------------------------------------------------ */
/* Rooftop terrace                                                     */
/* ------------------------------------------------------------------ */

function addRoofTerrace(group, materials, textures, stoneMat, colliders) {
  const deckMat = new THREE.MeshStandardMaterial({
    map: textures.wood,
    color: 0xc3a478,
    roughness: 0.9,
  });
  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(ROOFTOP.hw * 2 + 0.5, 0.22, ROOFTOP.hd * 2 + 0.5),
    deckMat,
  );
  deck.position.set(ROOFTOP.x, ROOFTOP.y - 0.11, ROOFTOP.z);
  deck.receiveShadow = true;
  deck.castShadow = true;
  group.add(deck);

  // A low iron rail keeps the terrace readable from the piazza.
  const posts = [];
  const rails = [];
  const x0 = ROOFTOP.x - ROOFTOP.hw;
  const x1 = ROOFTOP.x + ROOFTOP.hw;
  const z0 = ROOFTOP.z - ROOFTOP.hd;
  const z1 = ROOFTOP.z + ROOFTOP.hd;
  for (let x = x0 + 0.5; x <= x1 - 0.4; x += 1.55) {
    for (const z of [z0, z1]) {
      const post = new THREE.CylinderGeometry(0.045, 0.06, 1.05, 5);
      post.translate(x, ROOFTOP.y + 0.52, z);
      posts.push(post);
    }
  }
  for (let z = z0 + 0.8; z <= z1 - 0.6; z += 1.55) {
    for (const x of [x0, x1]) {
      const post = new THREE.CylinderGeometry(0.045, 0.06, 1.05, 5);
      post.translate(x, ROOFTOP.y + 0.52, z);
      posts.push(post);
    }
  }
  for (const z of [z0, z1]) {
    const rail = new THREE.BoxGeometry(x1 - x0, 0.06, 0.06);
    rail.translate((x0 + x1) / 2, ROOFTOP.y + 1.02, z);
    rails.push(rail);
  }
  for (const x of [x0, x1]) {
    const rail = new THREE.BoxGeometry(0.06, 0.06, z1 - z0);
    rail.translate(x, ROOFTOP.y + 1.02, (z0 + z1) / 2);
    rails.push(rail);
  }
  const railMesh = new THREE.Mesh(mergeSafe([...posts, ...rails]), materials.iron);
  group.add(railMesh);

  // A warm lantern and a pair of planting tubs dress the terrace.
  const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.4, 0.28), materials.windowPaneLit);
  lantern.position.set(x0 + 1.3, ROOFTOP.y + 1.8, z1 - 0.9);
  group.add(lantern);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 1.6, 5), materials.iron);
  pole.position.set(x0 + 1.3, ROOFTOP.y + 0.8, z1 - 0.9);
  group.add(pole);
  for (const side of [-1, 1]) {
    const tub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.34, 0.27, 0.58, 7),
      new THREE.MeshStandardMaterial({ color: 0x9a6a4a, roughness: 0.95 }),
    );
    tub.position.set(ROOFTOP.x + side * 4.4, ROOFTOP.y + 0.29, z0 + 0.85);
    tub.castShadow = true;
    group.add(tub);
    const shrub = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.52, 0),
      materials.foliage,
    );
    shrub.position.set(ROOFTOP.x + side * 4.4, ROOFTOP.y + 0.92, z0 + 0.85);
    shrub.castShadow = true;
    group.add(shrub);
  }

  // The Hourstone: one physical anchor for the three painted hours. Touching
  // it in walk mode turns golden light to dusk and dusk to night.
  const stone = new THREE.Group();
  stone.position.set(ROOFTOP.x, ROOFTOP.y, ROOFTOP.z - 0.2);
  const plinth = new THREE.Mesh(
    new THREE.CylinderGeometry(0.92, 1.06, 0.3, 8),
    stoneMat,
  );
  plinth.position.y = 0.15;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  stone.add(plinth);
  const monolith = new THREE.Mesh(
    new THREE.CylinderGeometry(0.27, 0.42, 2.25, 4),
    materials.ashlar,
  );
  monolith.rotation.y = Math.PI / 4;
  monolith.position.y = 1.42;
  monolith.castShadow = true;
  stone.add(monolith);
  const cap = new THREE.Mesh(
    new THREE.ConeGeometry(0.33, 0.42, 4),
    materials.gold,
  );
  cap.rotation.y = Math.PI / 4;
  cap.position.y = 2.76;
  stone.add(cap);
  const runeMat = new THREE.MeshStandardMaterial({
    color: 0xf4de9c,
    emissive: 0xf0b35d,
    emissiveIntensity: 2.4,
    roughness: 0.35,
  });
  const rune = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.1, 0.5), runeMat);
  rune.rotation.y = Math.PI / 4;
  rune.position.y = 1.7;
  stone.add(rune);
  const stoneGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: textures.glow,
      color: 0xffc077,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  stoneGlow.position.y = 1.8;
  stoneGlow.scale.setScalar(3.4);
  stone.add(stoneGlow);
  const stoneLight = new THREE.PointLight(0xffb56c, 2.6, 12, 2);
  stoneLight.position.y = 1.8;
  stone.add(stoneLight);
  group.add(stone);

  ROOFTOP.stone = { x: ROOFTOP.x, z: ROOFTOP.z - 0.2, r: 1.15 };

  if (colliders) {
    colliders.circles.push({
      x: ROOFTOP.x,
      z: ROOFTOP.z - 0.2,
      r: 0.72,
      minY: ROOFTOP.y,
      maxY: ROOFTOP.y + 2.8,
    });
  }
}

/* ------------------------------------------------------------------ */
/* Wall access                                                        */
/* ------------------------------------------------------------------ */

function addWallWalk(group, materials, stoneMat) {
  const buildSlopeX = (x0, x1, z0, z1, ascendRight) => {
    const shape = new THREE.Shape();
    shape.moveTo(x0, 0);
    shape.lineTo(x1, 0);
    shape.lineTo(ascendRight ? x1 : x0, WALL.top);
    shape.closePath();
    const ramp = new THREE.ExtrudeGeometry(shape, {
      depth: z1 - z0,
      bevelEnabled: false,
      steps: 1,
    });
    ramp.translate(0, 0, z0);
    const mesh = new THREE.Mesh(ramp, stoneMat);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    group.add(mesh);
  };

  // South-east ramp, landing & parapet walkway
  const r = WALL.ramp;
  buildSlopeX(r.x0, r.x1, r.z0, r.z1, true);
  const l = WALL.landing;
  const landing = new THREE.Mesh(
    new THREE.BoxGeometry(l.x1 - l.x0, 0.36, l.z1 - l.z0),
    stoneMat,
  );
  landing.position.set((l.x0 + l.x1) / 2, WALL.top - 0.18, (l.z0 + l.z1) / 2);
  landing.receiveShadow = true;
  group.add(landing);

  const walk = new THREE.Mesh(
    new THREE.BoxGeometry(WALL.walkMaxX - WALL.walkMinX, 0.12, 1.2),
    stoneMat,
  );
  walk.position.set((WALL.walkMinX + WALL.walkMaxX) / 2, WALL.top - 0.06, WALL.z - 0.32);
  walk.receiveShadow = true;
  group.add(walk);

  // South-west mirrored ramp, landing & parapet walkway
  const wr = WALL.westRamp;
  buildSlopeX(wr.x0, wr.x1, wr.z0, wr.z1, false);
  const wl = WALL.westLanding;
  const westLanding = new THREE.Mesh(
    new THREE.BoxGeometry(wl.x1 - wl.x0, 0.36, wl.z1 - wl.z0),
    stoneMat,
  );
  westLanding.position.set((wl.x0 + wl.x1) / 2, WALL.top - 0.18, (wl.z0 + wl.z1) / 2);
  westLanding.receiveShadow = true;
  group.add(westLanding);

  const westWalk = new THREE.Mesh(
    new THREE.BoxGeometry(WALL.westWalkMaxX - WALL.westWalkMinX, 0.12, 1.2),
    stoneMat,
  );
  westWalk.position.set(
    (WALL.westWalkMinX + WALL.westWalkMaxX) / 2,
    WALL.top - 0.06,
    WALL.z - 0.32,
  );
  westWalk.receiveShadow = true;
  group.add(westWalk);

  // Handrails along the inner edge of both south wall stretches
  const railParts = [];
  for (const [minX, maxX] of [
    [WALL.walkMinX, WALL.walkMaxX],
    [WALL.westWalkMinX, WALL.westWalkMaxX],
  ]) {
    for (let x = minX + 2; x <= maxX - 2; x += 4.5) {
      const post = new THREE.CylinderGeometry(0.05, 0.07, 0.9, 5);
      post.translate(x, WALL.top + 0.45, WALL.z - 0.9);
      railParts.push(post);
    }
    const rail = new THREE.BoxGeometry(maxX - minX - 4, 0.06, 0.06);
    rail.translate((minX + maxX) / 2, WALL.top + 0.9, WALL.z - 0.9);
    railParts.push(rail);
  }

  // East & West cantilevered timber-and-stone rampart galleries + access ramps
  const timberDecks = [];
  const stoneParts = [];
  for (const side of ['east', 'west']) {
    const gSpec = side === 'east' ? WALL.eastGallery : WALL.westGallery;
    const rSpec = side === 'east' ? WALL.eastGalleryRamp : WALL.westGalleryRamp;
    const lSpec = side === 'east' ? WALL.eastGalleryLanding : WALL.westGalleryLanding;
    const jSpec = side === 'east' ? WALL.eastBridgeJoin : WALL.westBridgeJoin;
    const gx = (gSpec.xMin + gSpec.xMax) / 2;
    const gw = gSpec.xMax - gSpec.xMin;
    const gl = gSpec.zMax - gSpec.zMin;
    const gz = (gSpec.zMin + gSpec.zMax) / 2;

    const deck = new THREE.BoxGeometry(gw, 0.24, gl);
    deck.translate(gx, WALL.top - 0.12, gz);
    timberDecks.push(deck);

    // Corner bridge join connecting side gallery into the south wall walk
    const join = new THREE.BoxGeometry(
      jSpec.xMax - jSpec.xMin,
      0.34,
      jSpec.zMax - jSpec.zMin,
    );
    join.translate((jSpec.xMin + jSpec.xMax) / 2, WALL.top - 0.17, (jSpec.zMin + jSpec.zMax) / 2);
    stoneParts.push(join);

    // Timber/stone corbel brackets beneath the gallery every 9m
    for (let bz = gSpec.zMin + 2; bz <= gSpec.zMax - 2; bz += 9) {
      const corbel = new THREE.BoxGeometry(gw * 1.15, 0.55, 0.42);
      corbel.translate(gx + (side === 'east' ? 0.2 : -0.2), WALL.top - 0.52, bz);
      stoneParts.push(corbel);
      const strut = new THREE.BoxGeometry(0.32, 1.35, 0.32);
      strut.rotateZ(side === 'east' ? 0.62 : -0.62);
      strut.translate(gx + (side === 'east' ? 0.55 : -0.55), WALL.top - 1.1, bz);
      timberDecks.push(strut);
    }

    // Sloped stone access ramp rising south (z0 -> z1) alongside the inner edge
    const slopeShape = new THREE.Shape();
    slopeShape.moveTo(rSpec.z0, 0);
    slopeShape.lineTo(rSpec.z1, 0);
    slopeShape.lineTo(rSpec.z1, WALL.top);
    slopeShape.closePath();
    const rampZ = new THREE.ExtrudeGeometry(slopeShape, {
      depth: rSpec.xMax - rSpec.xMin,
      bevelEnabled: false,
      steps: 1,
    });
    rampZ.rotateY(-Math.PI / 2);
    rampZ.translate(rSpec.xMax, 0, 0);
    stoneParts.push(rampZ);

    const gLand = new THREE.BoxGeometry(
      lSpec.xMax - lSpec.xMin,
      0.36,
      lSpec.zMax - lSpec.zMin,
    );
    gLand.translate(
      (lSpec.xMin + lSpec.xMax) / 2,
      WALL.top - 0.18,
      (lSpec.zMin + lSpec.zMax) / 2,
    );
    stoneParts.push(gLand);

    // Iron inner handrail along city-facing edge of the gallery
    const railX = side === 'east' ? gSpec.xMin + 0.12 : gSpec.xMax - 0.12;
    for (let pz = gSpec.zMin + 2; pz <= gSpec.zMax - 2; pz += 5.5) {
      const post = new THREE.CylinderGeometry(0.05, 0.06, 0.9, 5);
      post.translate(railX, WALL.top + 0.45, pz);
      railParts.push(post);
    }
    const gRail = new THREE.BoxGeometry(0.06, 0.06, gl - 4);
    gRail.translate(railX, WALL.top + 0.9, gz);
    railParts.push(gRail);
  }

  const timberMesh = new THREE.Mesh(mergeSafe(timberDecks), materials.wood);
  timberMesh.receiveShadow = true;
  timberMesh.castShadow = true;
  const stoneGalleryMesh = new THREE.Mesh(mergeSafe(stoneParts), stoneMat);
  stoneGalleryMesh.receiveShadow = true;
  stoneGalleryMesh.castShadow = true;
  const railMesh = new THREE.Mesh(mergeSafe(railParts), materials.iron);
  group.add(timberMesh, stoneGalleryMesh, railMesh);
}

/**
 * The old city wall was scenery; now its mass is solid from the street while
 * its upper walk remains free. Gate passages are deliberately left open.
 */
function addWallColliders(colliders) {
  const add = (x, z, hw, hd) =>
    colliders.boxes.push({ x, z, hw, hd, minY: 0, maxY: 7.0 });
  const WX = 148;
  const WZ = 120.5;
  add(-83.75, WZ, 64.25, 0.85);
  add(0, WZ, 11.5, 0.85);
  add(83.75, WZ, 64.25, 0.85);
  add(-WX, -25.25, 0.85, 82.75);
  add(WX, -25.25, 0.85, 82.75);
  add(-WX, 93, 0.85, 27.5);
  add(WX, 93, 0.85, 27.5);
}

function addRoofRailings(colliders) {
  const add = (x, z, hw, hd) =>
    colliders.boxes.push({
      x,
      z,
      hw,
      hd,
      minY: ROOFTOP.y - 0.1,
      maxY: ROOFTOP.y + 1.2,
    });
  add(ROOFTOP.x, ROOFTOP.z - ROOFTOP.hd, ROOFTOP.hw, 0.12);
  add(ROOFTOP.x, ROOFTOP.z + ROOFTOP.hd, ROOFTOP.hw, 0.12);
  add(ROOFTOP.x - ROOFTOP.hw, ROOFTOP.z, 0.12, ROOFTOP.hd);
  add(ROOFTOP.x + ROOFTOP.hw, ROOFTOP.z, 0.12, ROOFTOP.hd);
}

function addCastleApron(group, materials, stoneMat) {
  // The stair foot needs a small paved apron so the road meets it cleanly.
  const apron = new THREE.Mesh(
    new THREE.BoxGeometry(5.6, 0.22, 4.6),
    stoneMat,
  );
  apron.position.set(CASTLE_WALK.x, 0.08, CASTLE_WALK.stairBaseZ + 0.7);
  apron.receiveShadow = true;
  group.add(apron);
}

/* ------------------------------------------------------------------ */
/* Signposts, lamps, waystones                                        */
/* ------------------------------------------------------------------ */

function makeSignTexture(text, arrow, textures) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const g = canvas.getContext('2d');
  g.fillStyle = '#5f4a33';
  g.fillRect(0, 0, 512, 128);
  g.fillStyle = '#735a3f';
  g.fillRect(10, 10, 492, 108);
  g.strokeStyle = 'rgba(34,24,16,0.7)';
  g.lineWidth = 5;
  g.strokeRect(10, 10, 492, 108);
  g.fillStyle = '#f1e3c8';
  g.font = '600 44px "Cormorant Garamond", Georgia, serif';
  g.textBaseline = 'middle';
  if (arrow === 'left') {
    g.beginPath();
    g.moveTo(32, 64);
    g.lineTo(70, 42);
    g.lineTo(70, 86);
    g.closePath();
    g.fill();
    g.fillText(text, 92, 68);
  } else {
    g.fillText(text, 32, 68);
    g.beginPath();
    g.moveTo(480, 64);
    g.lineTo(442, 42);
    g.lineTo(442, 86);
    g.closePath();
    g.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

const SIGNS = [
  { x: -155, z: 58.5, yaw: 1.65, labels: [['Crestfall', 'right'], ['Whispering Woods', 'left']] },
  { x: 12, z: 128.5, yaw: 0.15, labels: [['Crestfall', 'left'], ['Sentinel Ridge', 'right']] },
  { x: 150, z: 129.5, yaw: -0.75, labels: [['Sentinel Ridge', 'left'], ['Crestfall', 'right']] },
  { x: 153, z: 63.5, yaw: 2.5, labels: [['Crestfall', 'left'], ['Sentinel Ridge', 'right']] },
  { x: 48.5, z: -82.5, yaw: 0.2, labels: [['The Great Viaduct', 'right'], ['The Citadel', 'left']] },
  { x: 48.5, z: -151.5, yaw: -0.4, labels: [['The Citadel', 'left'], ['Silverfall', 'right']] },
  { x: -53, z: -138.5, yaw: 0.1, labels: [['The Citadel', 'right']] },
  { x: 100, z: -146, yaw: 0.8, labels: [['Silverfall', 'left']] },
  { x: -196.5, z: 55.5, yaw: 1.0, labels: [['Whispering Woods', 'left'], ['The South Way', 'right']] },
  { x: 194, z: 16, yaw: -0.9, labels: [['Port Aurelia', 'left'], ["Val d'Oro", 'right']] },
  { x: -168, z: 136, yaw: 0.7, labels: [['Redrock Quarry', 'right'], ['Crestfall', 'left']] },
  { x: -199, z: -156, yaw: 0.4, labels: [['Frostcrest Abbey', 'left'], ['West Crossing', 'right']] },
];

function addSignposts(group, materials, textures) {
  for (const sign of SIGNS) {
    const g = new THREE.Group();
    g.position.set(sign.x, groundHeightAt(sign.x, sign.z), sign.z);
    g.rotation.y = sign.yaw;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 2.65, 6), materials.wood);
    post.position.y = 1.32;
    post.castShadow = true;
    g.add(post);
    sign.labels.forEach(([text, arrow], index) => {
      const boardMat = new THREE.MeshStandardMaterial({
        map: makeSignTexture(text, arrow, textures),
        roughness: 0.9,
      });
      // One readable board on each face of the post, arrow included.
      for (const facing of [0, Math.PI]) {
        const board = new THREE.Mesh(new THREE.PlaneGeometry(2.55, 0.64), boardMat);
        board.position.set(
          arrow === 'left' ? -0.6 : 0.6,
          2.05 - index * 0.62,
          facing === 0 ? 0.09 : -0.09,
        );
        board.rotation.y = facing;
        board.castShadow = true;
        g.add(board);
      }
    });
    group.add(g);
  }
}

function addRoadLamps(group, materials, textures) {
  const positions = [
    [-148, 68], [-156, 92], [-150, 120], [-115, 131], [-75, 133],
    [-35, 134], [5, 134], [55, 134], [95, 134], [135, 132],
    [158, 105], [159, 78], [156, 61],
    [28, -146], [8, -145], [-20, -144], [-42, -142],
    [65, -148], [88, -148], [103, -151],
    [150, 133], [156, 160],
    [200, 14], [244, -56], [272, -92], [316, -94],
    [256, 52], [292, 68],
    [-214, 174], [-250, 222],
    [-193, -96], [-193, -146], [-248, -214],
  ];
  const posts = [];
  const glasses = [];
  const glowPositions = [];
  for (const [x, z] of positions) {
    const y = groundHeightAt(x, z);
    const post = new THREE.CylinderGeometry(0.055, 0.08, 2.65, 5);
    post.translate(x, y + 1.32, z);
    posts.push(post);
    const arm = new THREE.BoxGeometry(0.5, 0.06, 0.06);
    arm.translate(x + 0.2, y + 2.7, z);
    posts.push(arm);
    const glass = new THREE.BoxGeometry(0.28, 0.38, 0.28);
    glass.translate(x + 0.38, y + 2.5, z);
    glasses.push(glass);
    glowPositions.push(x + 0.38, y + 2.52, z);
  }
  const postMesh = new THREE.Mesh(mergeSafe(posts), materials.iron);
  group.add(postMesh);
  const glassMesh = new THREE.Mesh(mergeSafe(glasses), materials.windowPaneLit);
  group.add(glassMesh);

  const glowGeo = new THREE.BufferGeometry();
  glowGeo.setAttribute('position', new THREE.Float32BufferAttribute(glowPositions, 3));
  const glow = new THREE.Points(
    glowGeo,
    new THREE.PointsMaterial({
      map: textures.glow,
      color: 0xffbf78,
      size: 2.8,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    }),
  );
  group.add(glow);
}

function addWaystone(group, materials, textures, x, y, z, colour = 0xf1c986) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.3, 0.8), materials.darkStone);
  base.position.y = 0.15;
  base.receiveShadow = true;
  g.add(base);
  const stone = new THREE.Mesh(new THREE.BoxGeometry(0.56, 1.45, 0.42), materials.stoneBase);
  stone.position.y = 1.02;
  stone.castShadow = true;
  g.add(stone);
  const rune = new THREE.Mesh(
    new THREE.PlaneGeometry(0.26, 0.62),
    new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.85 }),
  );
  rune.position.set(0, 1.06, 0.225);
  g.add(rune);
  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: textures.glow,
      color: colour,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  halo.position.y = 1.12;
  halo.scale.setScalar(2.4);
  g.add(halo);
  group.add(g);
}

function addWaystones(group, materials, textures) {
  addWaystone(group, materials, textures, 18, 0, 9);
  addWaystone(group, materials, textures, -52, 10.05, -166, 0xffc27a);
  addWaystone(group, materials, textures, 51, 0.35, -87, 0xf1c986);
  addWaystone(group, materials, textures, -210, 0, 44);
  addWaystone(group, materials, textures, 104, 0, -152);
  addWaystone(group, materials, textures, 154, ridgeHeightAt(154, 172), 172, 0xffd08a);
  addWaystone(group, materials, textures, 62, WALL.top, 118.9, 0xffc27a);
  addWaystone(group, materials, textures, 18.5, 0, 126.5);
  addWaystone(group, materials, textures, 12.1, 0, 19.1);
  addWaystone(group, materials, textures, 288, harborPierHeightAt(288, -99) ?? 0.72, -99, 0x8fd8ef);
  addWaystone(group, materials, textures, 294, vineyardHeightAt(294, 68), 68, 0xf1c986);
  addWaystone(group, materials, textures, -264, 0, 238, 0xffa860);
  addWaystone(group, materials, textures, -282, abbeyHeightAt(-282, -242), -242, 0xc3d5ff);

  // The Hourstone on the rooftop: three bands for the three hours.
  const g = new THREE.Group();
  g.position.set(7, 15.95, 25.9);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.15, 0.36, 8), materials.darkStone);
  base.position.y = 0.18;
  g.add(base);
  const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.5, 1.8, 6), materials.stoneBase);
  stone.position.y = 1.2;
  stone.castShadow = true;
  g.add(stone);
  const bands = [0xffc07a, 0xd38b86, 0x9ab4e2];
  bands.forEach((color, i) => {
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(0.4, 0.045, 6, 12),
      new THREE.MeshBasicMaterial({ color }),
    );
    band.rotation.x = Math.PI / 2;
    band.position.y = 0.75 + i * 0.34;
    g.add(band);
  });
  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: textures.glow,
      color: 0xffd79a,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  halo.position.y = 1.3;
  halo.scale.setScalar(3);
  g.add(halo);
  group.add(g);
}

/* ------------------------------------------------------------------ */
/* Travellers and ferry                                               */
/* ------------------------------------------------------------------ */

function makeTraveller(materials, cloak, light, sash) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.ConeGeometry(0.36, 1.4, 8, 1, true), cloak);
  body.position.y = 0.75;
  body.castShadow = true;
  g.add(body);
  const hood = new THREE.Mesh(new THREE.SphereGeometry(0.21, 7, 6), cloak);
  hood.scale.set(1, 1.08, 1.12);
  hood.position.y = 1.55;
  g.add(hood);
  const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.22, 7, 5), light);
  shoulders.scale.set(1.2, 0.6, 0.9);
  shoulders.position.y = 1.25;
  g.add(shoulders);
  const sashMesh = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.8, 0.38), sash);
  sashMesh.rotation.z = 0.28;
  sashMesh.position.set(0.05, 0.85, 0.06);
  g.add(sashMesh);

  const legs = [];
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.7, 0.16), cloak);
    leg.position.set(side * 0.13, 0.35, 0);
    g.add(leg);
    legs.push(leg);
  }
  return { group: g, legs };
}

function addTraffic(group, materials) {
  const routes = [
    { points: ROUTES[0].points, speed: 0.018, offset: 0.12 },
    { points: ROUTES[0].points, speed: 0.013, offset: 0.52, reverse: true },
    { points: ROUTES[4].points, speed: 0.022, offset: 0.25 },
    { points: ROUTES[5].points, speed: 0.028, offset: 0.15, reverse: true },
    // Boulevard & courtyard townsfolk strolling along the widened street grid
    {
      points: [
        [-77.5, 34.2], [-46.5, 34.2], [-46.5, 61.5], [-62, 54],
        [-77.5, 61.5], [-77.5, 34.2],
      ],
      speed: 0.024,
      offset: 0.08,
    },
    {
      points: [
        [46.5, 34.2], [77.5, 34.2], [77.5, 61.5], [62, 54],
        [46.5, 61.5], [46.5, 34.2],
      ],
      speed: 0.023,
      offset: 0.35,
    },
    {
      points: [
        [-46.5, 61.5], [-15.5, 61.5], [-15.5, 88.5], [-31, 81],
        [-46.5, 88.5], [-46.5, 61.5],
      ],
      speed: 0.021,
      offset: 0.62,
    },
    {
      points: [
        [46.5, -47.5], [77.5, -47.5], [77.5, -20.5], [62, -28],
        [46.5, -20.5], [46.5, -47.5],
      ],
      speed: 0.022,
      offset: 0.21,
    },
    {
      points: [
        [-108.5, -74.5], [-77.5, -74.5], [-77.5, -47.5], [-108.5, -47.5], [-108.5, -74.5],
      ],
      speed: 0.020,
      offset: 0.44,
    },
  ];
  const travellers = [];
  const colors = [
    [materials.cloak, materials.cloakLight, materials.sash],
    [materials.cloakLight, materials.cloak, materials.sash],
    [materials.cloak, materials.cloak, materials.leather ?? materials.sash],
  ];
  routes.forEach((route, index) => {
    const curve = new THREE.CatmullRomCurve3(
      route.points.map(([x, z]) => new THREE.Vector3(x, 0, z)),
      false,
      'centripetal',
      0.5,
    );
    curve.arcLengthDivisions = 400;
    const palette = colors[index % colors.length];
    const traveller = makeTraveller(materials, palette[0], palette[1], palette[2]);
    group.add(traveller.group);
    travellers.push({ ...traveller, curve, ...route, progress: route.offset });
  });

  return {
    list: travellers,
    update(t, dt) {
      for (const t of travellers) {
        const length = t.curve.getLength() || 1;
        t.progress += (t.speed * dt) / Math.max(1, length / 40);
        if (t.progress > 1) t.progress -= 1;
        if (t.progress < 0) t.progress += 1;
        const p = t.curve.getPointAt(t.progress);
        const ahead = t.curve.getPointAt(Math.min(1, t.progress + 0.004));
        t.group.position.set(p.x, groundHeightAt(p.x, p.z) + 0.02, p.z);
        t.group.rotation.y = Math.atan2(ahead.x - p.x, ahead.z - p.z);
        const phase = t.progress * Math.PI * 2 * 12;
        t.legs[0].rotation.x = Math.sin(phase) * 0.55;
        t.legs[1].rotation.x = -Math.sin(phase) * 0.55;
        t.group.position.y += Math.abs(Math.sin(phase)) * 0.03;
      }
    },
  };
}

function addCrossingFerry(group, materials, textures) {
  const woodMat = new THREE.MeshStandardMaterial({
    map: textures.wood,
    color: 0x8f7454,
    roughness: 0.82,
  });
  const planks = [];

  // Two small piers reach from the banks into the current.
  for (const side of [-1, 1]) {
    const z = side < 0 ? FERRY.south.z : FERRY.north.z;
    const pierZ = z - side * 1.8;
    for (let i = 0; i < 5; i++) {
      const plank = new THREE.BoxGeometry(3.3, 0.12, 1.05);
      plank.translate(FERRY.x, 0.18, pierZ - side * 2.1 + i * 1.05);
      planks.push(plank);
    }
    for (const x of [-1.45, 1.45]) {
      for (const dz of [-2.0, 0.2, 2.0]) {
        const post = new THREE.CylinderGeometry(0.08, 0.11, 1.25, 5);
        post.translate(FERRY.x + x, 0.58, pierZ + dz);
        planks.push(post);
      }
    }
  }
  const piers = new THREE.Mesh(mergeSafe(planks), woodMat);
  piers.castShadow = true;
  piers.receiveShadow = true;
  group.add(piers);

  const ferry = new THREE.Group();
  group.add(ferry);
  const hull = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.62, 6.4), woodMat);
  hull.position.y = 0.34;
  hull.castShadow = true;
  ferry.add(hull);
  for (const side of [-1, 1]) {
    const bow = new THREE.Mesh(new THREE.ConeGeometry(0.82, 1.5, 4), woodMat);
    bow.rotation.x = side * Math.PI / 2;
    bow.rotation.y = Math.PI / 4;
    bow.position.set(0, 0.34, side * 3.9);
    ferry.add(bow);
  }
  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(3.0, 0.08, 5.6),
    new THREE.MeshStandardMaterial({ map: textures.wood, color: 0xc4a67c, roughness: 0.86 }),
  );
  deck.position.y = 0.68;
  ferry.add(deck);
  const canopy = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 0.1, 2.8),
    new THREE.MeshStandardMaterial({ color: 0xd9c9a8, roughness: 0.9, side: THREE.DoubleSide }),
  );
  canopy.position.set(0, 2.3, 0);
  ferry.add(canopy);
  for (const x of [-0.95, 0.95]) {
    for (const z of [-1.25, 1.25]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.65, 5), materials.iron);
      post.position.set(x, 1.5, z);
      ferry.add(post);
    }
  }
  const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.3, 0.22), materials.windowPaneLit);
  lantern.position.set(0, 1.9, 3.0);
  ferry.add(lantern);
  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: textures.glow,
      color: 0xffc17a,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  glow.position.copy(lantern.position);
  glow.scale.setScalar(2.0);
  ferry.add(glow);

  let progress = 0;
  const apply = () => {
    const t = clamp(progress, 0, 1);
    const ez = t * t * (3 - 2 * t);
    const z = FERRY.south.z - 2.4 + (FERRY.north.z + 2.4 - (FERRY.south.z - 2.4)) * ez;
    ferry.position.set(FERRY.x, RIVER.waterY + 0.12, z);
    ferry.rotation.y = Math.PI / 2 + Math.sin(t * Math.PI) * 0.02;
  };
  apply();

  return {
    group: ferry,
    setProgress(k) {
      progress = k;
      apply();
    },
    update(t) {
      ferry.rotation.z = Math.sin(t * 0.9) * 0.014;
      ferry.rotation.x = Math.sin(t * 0.72 + 0.6) * 0.01;
    },
  };
}

function addInclineLift(group, materials, stoneMat) {
  const base = new THREE.Vector3(-72, 0.2, -136);
  const top = new THREE.Vector3(-66, 10.15, -156);
  const dir = top.clone().sub(base);
  const length = dir.length();
  const mid = base.clone().add(top).multiplyScalar(0.5);
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  const lateral = new THREE.Vector3(dir.z, 0, -dir.x).normalize();

  const railParts = [];
  for (const side of [-1, 1]) {
    const offset = lateral.clone().multiplyScalar(side * 0.72);
    const rail = new THREE.BoxGeometry(0.09, length, 0.09);
    const m = new THREE.Matrix4().compose(
      mid.clone().add(offset),
      quat,
      new THREE.Vector3(1, 1, 1),
    );
    rail.applyMatrix4(m);
    railParts.push(rail);
  }
  for (let i = 0; i <= 10; i++) {
    const p = base.clone().lerp(top, i / 10);
    const sleeper = new THREE.BoxGeometry(1.7, 0.08, 0.24);
    sleeper.translate(0, 0, 0);
    sleeper.applyMatrix4(new THREE.Matrix4().compose(p, quat, new THREE.Vector3(1, 1, 1)));
    railParts.push(sleeper);
  }
  const rails = new THREE.Mesh(mergeSafe(railParts), materials.iron);
  group.add(rails);

  for (const [point, label] of [[base, 'base'], [top, 'top']]) {
    const platform = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.35, 3.2), stoneMat);
    platform.position.set(point.x, point.y + 0.1, point.z);
    platform.receiveShadow = true;
    group.add(platform);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(3.7, 0.12, 3.5), materials.trim);
    roof.position.set(point.x, point.y + 3.2, point.z);
    group.add(roof);
    for (const sx of [-1.5, 1.5]) {
      for (const sz of [-1.4, 1.4]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 3.1, 5), materials.iron);
        post.position.set(point.x + sx, point.y + 1.6, point.z + sz);
        group.add(post);
      }
    }
    if (label === 'top') {
      const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.36, 0.26), materials.windowPaneLit);
      lantern.position.set(point.x, point.y + 2.8, point.z - 1.7);
      group.add(lantern);
    }
  }

  const car = new THREE.Group();
  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(1.65, 1.85, 2.1),
    new THREE.MeshStandardMaterial({ map: null, color: 0x8d3f33, roughness: 0.8 }),
  );
  cabin.position.y = 0.95;
  cabin.castShadow = true;
  car.add(cabin);
  const carRoof = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.16, 2.3), materials.trim);
  carRoof.position.y = 1.95;
  car.add(carRoof);
  for (const side of [-1, 1]) {
    const window = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.62, 1.25), materials.windowPaneLit);
    window.position.set(side * 0.84, 1.18, 0);
    car.add(window);
  }
  group.add(car);

  return {
    base,
    top,
    update(t) {
      const k = 0.5 + 0.5 * Math.sin(t * 0.18);
      const p = base.clone().lerp(top, k);
      car.position.set(p.x, p.y + 0.55, p.z);
      car.rotation.y = 0.28;
      car.rotation.z = Math.sin(t * 0.4) * 0.008;
    },
  };
}

function addWallPatrols(group, materials) {
  const guards = [];
  const phases = [0, Math.PI];
  for (let i = 0; i < 2; i++) {
    const guard = makeTraveller(materials, materials.cloak, materials.cloakLight, materials.sash);
    guard.group.position.set(60 + i * 26, WALL.top + 0.02, WALL.z - 0.25);
    guard.group.rotation.y = i === 0 ? Math.PI / 2 : -Math.PI / 2;
    const spear = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 2.7, 5), materials.wood);
    spear.position.set(0.36, 1.45, 0.05);
    guard.group.add(spear);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.24, 5), materials.iron);
    tip.position.set(0.36, 2.9, 0.05);
    guard.group.add(tip);
    group.add(guard.group);
    guards.push({ ...guard, phase: phases[i], speed: 0.11 + i * 0.015, radius: 24 + i * 6, center: 70 + i * 20 });
  }

  return {
    list: guards,
    update(t, dt) {
      for (const g of guards) {
        const x = g.center + Math.sin(t * g.speed + g.phase) * g.radius;
        const heading = Math.cos(t * g.speed + g.phase) >= 0 ? 1 : -1;
        g.group.position.x = x;
        g.group.position.y = WALL.top + 0.02;
        g.group.position.z = WALL.z - 0.25;
        g.group.rotation.y = heading > 0 ? Math.PI / 2 : -Math.PI / 2;
        const phase = t * 7 + g.phase;
        g.legs[0].rotation.x = Math.sin(phase) * 0.45;
        g.legs[1].rotation.x = -Math.sin(phase) * 0.45;
        g.group.position.y += Math.abs(Math.sin(phase)) * 0.02;
      }
    },
  };
}

function addFerry(group, materials, textures) {
  const ferry = new THREE.Group();
  group.add(ferry);

  const hull = new THREE.Mesh(
    new THREE.BoxGeometry(6.2, 0.65, 2.2),
    new THREE.MeshStandardMaterial({ map: textures.wood, color: 0x8f7454, roughness: 0.82 }),
  );
  hull.position.y = 0.38;
  hull.castShadow = true;
  ferry.add(hull);

  const bow = new THREE.Mesh(
    new THREE.ConeGeometry(1.1, 2.0, 4),
    new THREE.MeshStandardMaterial({ map: textures.wood, color: 0x8f7454, roughness: 0.82 }),
  );
  bow.rotation.z = -Math.PI / 2;
  bow.rotation.y = Math.PI / 4;
  bow.position.set(3.1, 0.38, 0);
  ferry.add(bow);

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 4.4, 5), materials.iron);
  mast.position.y = 2.6;
  ferry.add(mast);
  const canopy = new THREE.Mesh(
    new THREE.BoxGeometry(2.4, 0.12, 1.7),
    new THREE.MeshStandardMaterial({ color: 0xd9c9a8, roughness: 0.9, side: THREE.DoubleSide }),
  );
  canopy.position.set(-1.2, 2.5, 0);
  ferry.add(canopy);
  const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 0.24), materials.windowPaneLit);
  lantern.position.set(2.7, 2.0, 0);
  ferry.add(lantern);
  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: textures.glow,
      color: 0xffc17a,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  glow.position.set(2.7, 2.0, 0);
  glow.scale.set(2.2, 2.2, 1);
  ferry.add(glow);

  return {
    group: ferry,
    update(t) {
      const x = -40 + Math.sin(t * 0.035) * 52;
      const z = RIVER.centerZ(x);
      ferry.position.set(x, RIVER.waterY + 0.08, z);
      const slope = -RIVER.slope(x);
      ferry.rotation.y = Math.atan2(-slope, 1);
      ferry.rotation.z = Math.sin(t * 0.9) * 0.014;
      ferry.rotation.x = Math.sin(t * 0.7 + 1.2) * 0.01;
    },
  };
}
