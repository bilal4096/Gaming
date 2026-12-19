/**
 * Pure domain rules and spatial registries for Crestfall's city region:
 * walkable rampart height calculations, courtyard registries, and progress
 * validation helpers. Kept free of Three.js/DOM dependencies so it can be
 * verified directly with fast Node unit tests.
 */

export const CITY_WALL = {
  z: 120.5,
  eastX: 148,
  westX: -148,
  top: 7.05,
  // South-east wall walk
  walkMinX: 23.5,
  walkMaxX: 146,
  ramp: { x0: 45, x1: 62, z0: 114.8, z1: 118.6 },
  landing: { x0: 61.8, x1: 65.6, z0: 114.8, z1: 121.5 },
  // South-west wall walk
  westWalkMinX: -146,
  westWalkMaxX: -23.5,
  westRamp: { x0: -62, x1: -45, z0: 114.8, z1: 118.6 },
  westLanding: { x0: -65.6, x1: -61.8, z0: 114.8, z1: 121.5 },
  // Inner cantilevered rampart galleries along the East & West walls
  eastGallery: { xMin: 142.6, xMax: 145.0, zMin: -102, zMax: 119.5 },
  eastGalleryRamp: { xMin: 138.6, xMax: 142.6, z0: 70, z1: 87 },
  eastGalleryLanding: { xMin: 138.6, xMax: 145.0, zMin: 87, zMax: 91.2 },
  eastBridgeJoin: { xMin: 142.6, xMax: 146.5, zMin: 117.6, zMax: 121.45 },

  westGallery: { xMin: -145.0, xMax: -142.6, zMin: -102, zMax: 119.5 },
  westGalleryRamp: { xMin: -142.6, xMax: -138.6, z0: 70, z1: 87 },
  westGalleryLanding: { xMin: -145.0, xMax: -138.6, zMin: 87, zMax: 91.2 },
  westBridgeJoin: { xMin: -146.5, xMax: -142.6, zMin: 117.6, zMax: 121.45 },
};

export const CITY_COURTYARDS = [
  { key: '-62,48', x: -62, z: 48, kind: 'cypress_court', name: 'Cypress Court' },
  { key: '62,48', x: 62, z: 48, kind: 'blacksmith_yard', name: 'Blacksmith Yard' },
  { key: '-31,75', x: -31, z: 75, kind: 'tavern_square', name: 'Tavern Square' },
  { key: '62,-34', x: 62, z: -34, kind: 'bell_plaza', name: 'Bell Plaza' },
  { key: '-93,-88', x: -93, z: -88, kind: 'river_promenade', name: 'River Walk' },
  { key: '0,75', x: 0, z: 75, kind: 'guild_arcade', name: 'Guild Arcade' },
  { key: '-93,-7', x: -93, z: -7, kind: 'botanical_cloister', name: 'Botanical Cloister' },
  { key: '93,-61', x: 93, z: -61, kind: 'astronomers_court', name: "Astronomer's Court" },
  { key: '93,75', x: 93, z: 75, kind: 'amphitheater', name: 'Civic Amphitheater' },
];

/**
 * Pure height query for Crestfall's walkable city walls, inner galleries, and
 * street-level access ramps. Returns null when (x, z) is not on a rampart.
 */
export function computeWallRampartHeight(x, z, wall = CITY_WALL) {
  const r = wall.ramp;
  if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) {
    return wall.top * ((x - r.x0) / (r.x1 - r.x0));
  }
  const l = wall.landing;
  if (x >= l.x0 && x <= l.x1 && z >= l.z0 && z <= l.z1) return wall.top;

  const wr = wall.westRamp;
  if (x >= wr.x0 && x <= wr.x1 && z >= wr.z0 && z <= wr.z1) {
    return wall.top * ((wr.x1 - x) / (wr.x1 - wr.x0));
  }
  const wl = wall.westLanding;
  if (x >= wl.x0 && x <= wl.x1 && z >= wl.z0 && z <= wl.z1) return wall.top;

  if (z >= wall.z - 0.95 && z <= wall.z + 0.95) {
    if (x >= wall.walkMinX && x <= wall.walkMaxX) return wall.top;
    if (x >= wall.westWalkMinX && x <= wall.westWalkMaxX) return wall.top;
  }

  const er = wall.eastGalleryRamp;
  if (x >= er.xMin && x <= er.xMax && z >= er.z0 && z <= er.z1) {
    return wall.top * ((z - er.z0) / (er.z1 - er.z0));
  }
  const el = wall.eastGalleryLanding;
  if (x >= el.xMin && x <= el.xMax && z >= el.zMin && z <= el.zMax) return wall.top;
  const eg = wall.eastGallery;
  if (x >= eg.xMin && x <= eg.xMax && z >= eg.zMin && z <= eg.zMax) return wall.top;
  const ej = wall.eastBridgeJoin;
  if (x >= ej.xMin && x <= ej.xMax && z >= ej.zMin && z <= ej.zMax) return wall.top;

  const wgr = wall.westGalleryRamp;
  if (x >= wgr.xMin && x <= wgr.xMax && z >= wgr.z0 && z <= wgr.z1) {
    return wall.top * ((z - wgr.z0) / (wgr.z1 - wgr.z0));
  }
  const wgl = wall.westGalleryLanding;
  if (x >= wgl.xMin && x <= wgl.xMax && z >= wgl.zMin && z <= wgl.zMax) return wall.top;
  const wg = wall.westGallery;
  if (x >= wg.xMin && x <= wg.xMax && z >= wg.zMin && z <= wg.zMax) return wall.top;
  const wj = wall.westBridgeJoin;
  if (x >= wj.xMin && x <= wj.xMax && z >= wj.zMin && z <= wj.zMax) return wall.top;

  return null;
}

/**
 * Checks that courtyard block centers stay strictly outside the central
 * Piazza & High Chapel reserve (!south && |x| < 49) and remain unique.
 */
export function validateCourtyards(courtyards = CITY_COURTYARDS) {
  const seenKeys = new Set();
  const seenKinds = new Set();
  for (const c of courtyards) {
    if (seenKeys.has(c.key)) {
      return { ok: false, reason: `Duplicate courtyard key ${c.key}` };
    }
    if (seenKinds.has(c.kind)) {
      return { ok: false, reason: `Duplicate courtyard kind ${c.kind}` };
    }
    const south = c.z >= 48;
    if (!south && Math.abs(c.x) < 49) {
      return { ok: false, reason: `Courtyard ${c.kind} overlaps central piazza reserve` };
    }
    seenKeys.add(c.key);
    seenKinds.add(c.kind);
  }
  return { ok: true, count: courtyards.length };
}

export const DISTRICT_X_CENTERS = [-124, -93, -62, -31, 0, 31, 62, 93, 124];
export const DISTRICT_Z_CENTERS = [-88, -61, -34, -7, 20, 48, 75, 102];

export const PIAZZA_PALAZZI = [
  { x: -38, z: 26, w: 16, d: 13, h: 9.5, front: 'nz' },
  { x: -21, z: 25, w: 14, d: 14, h: 12.5, front: 'nz' },
  { x: -7, z: 26, w: 11, d: 13, h: 14.2, front: 'nz' },
  { x: 7, z: 26, w: 12, d: 13, h: 10.8, front: 'nz', interior: true, doorOffset: 3.24, flatRoof: true },
  { x: 21, z: 25, w: 13, d: 14, h: 13.4, front: 'nz' },
  { x: 38, z: 26, w: 16, d: 13, h: 9.2, front: 'nz' },
  { x: -36, z: 6, w: 14, d: 16, h: 13.8, front: 'px' },
  { x: -37, z: -13, w: 14, d: 14, h: 15.2, front: 'px' },
  { x: -37.5, z: -27, w: 13, d: 10.5, h: 11.4, front: 'px' },
  { x: 36, z: 8, w: 14, d: 18, h: 12.6, front: 'nx' },
  { x: 36, z: -13, w: 14, d: 14, h: 16.2, front: 'nx' },
  { x: 37.5, z: -27, w: 13, d: 10.5, h: 11.8, front: 'nx' },
  { x: -24.5, z: -35, w: 10, d: 14, h: 13.0, front: 'pz' },
  { x: -12, z: -35, w: 12, d: 13, h: 10.5, front: 'pz' },
  { x: 12, z: -35, w: 12, d: 13, h: 11.0, front: 'pz' },
  { x: 24.5, z: -35, w: 10, d: 14, h: 13.6, front: 'pz' },
];

export function isBuiltDistrictBlock(x, z, courtyards = CITY_COURTYARDS) {
  if (!DISTRICT_X_CENTERS.includes(x) || !DISTRICT_Z_CENTERS.includes(z)) return false;
  const south = z >= 48;
  if (!south && Math.abs(x) < 49) return false;
  const key = `${x},${z}`;
  return !courtyards.some((c) => c.key === key);
}

// Covered sky-bridges anchored on matching townhouse rows (never over the 3.2m
// interior block alleys or facing open courtyards).
export const CITY_SKY_BRIDGES = [
  { x: -108.5, blockZ: 48, rowOffset: -4.8, z: 43.2 },
  { x: 15.5, blockZ: 48, rowOffset: 4.8, z: 52.8 },
  { x: -77.5, blockZ: 75, rowOffset: -4.8, z: 70.2 },
  { x: 46.5, blockZ: 75, rowOffset: 4.8, z: 79.8 },
  { x: -77.5, blockZ: -61, rowOffset: 4.8, z: -56.2 },
  { x: 77.5, blockZ: 20, rowOffset: -4.8, z: 15.2 },
];

export function validateSkyBridges(bridges = CITY_SKY_BRIDGES, courtyards = CITY_COURTYARDS) {
  for (const br of bridges) {
    const leftBuilt = isBuiltDistrictBlock(br.x - 15.5, br.blockZ, courtyards);
    const rightBuilt = isBuiltDistrictBlock(br.x + 15.5, br.blockZ, courtyards);
    if (!leftBuilt || !rightBuilt) {
      return { ok: false, reason: `Bridge at (${br.x}, ${br.z}) lacks built blocks on both sides` };
    }
    const offset = Math.abs(br.z - br.blockZ);
    if (offset < 3.6 || offset > 6.4) {
      return { ok: false, reason: `Bridge at (${br.x}, ${br.z}) falls outside house row footprint` };
    }
  }
  return { ok: true, count: bridges.length };
}

export function hasGarlandSupport(pos, axis, avenueCoord, courtyards = CITY_COURTYARDS) {
  if (axis === 'x') {
    let xc = null;
    for (const candidate of DISTRICT_X_CENTERS) {
      if (Math.abs(pos - candidate) <= 8.5) {
        xc = candidate;
        break;
      }
    }
    if (xc === null) return false;
    let zNorth = null;
    let zSouth = null;
    for (const zc of DISTRICT_Z_CENTERS) {
      if (zc < avenueCoord) zNorth = zc;
      else if (zc > avenueCoord && zSouth === null) zSouth = zc;
    }
    if (zNorth === null || zSouth === null) return false;
    return (
      isBuiltDistrictBlock(xc, zNorth, courtyards) &&
      isBuiltDistrictBlock(xc, zSouth, courtyards)
    );
  }

  // N-S avenue wire (spans across x = ±15.5 between x-15.5 and x+15.5)
  let zc = null;
  for (const candidate of DISTRICT_Z_CENTERS) {
    const dz = Math.abs(pos - candidate);
    if (dz >= 2.0 && dz <= 7.8) {
      zc = candidate;
      break;
    }
  }
  if (zc === null) return false;
  return (
    isBuiltDistrictBlock(avenueCoord - 15.5, zc, courtyards) &&
    isBuiltDistrictBlock(avenueCoord + 15.5, zc, courtyards)
  );
}

/**
 * Computes consistent progress display labels for stamps and relics.
 */
export function summarizeDiscovery(collectedSet, totalCount) {
  const safeTotal = Math.max(1, totalCount);
  const count = Math.min(safeTotal, collectedSet ? collectedSet.size : 0);
  return {
    count,
    total: safeTotal,
    completed: count >= safeTotal,
    ratio: count / safeTotal,
  };
}

