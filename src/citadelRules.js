/**
 * Pure domain rules and spatial definitions for Crestfall's Citadel region:
 * courtyard plateau, enterable Keep Great Hall, walkable curtain battlements,
 * courtyard stairways, and the East Gatehouse Bastion overlook. Kept free of
 * Three.js/DOM dependencies so geometry, collision, and tests stay aligned.
 */

export const CITADEL = {
  x: -56,
  z: -176,
  top: 10,
  courtyardY: 10.05,
  keepFloorY: 10.08,
  rampartY: 16.65,
  bastionY: 22.65,
  plateauRadius: 22.6,
  cragRadius: 36.5,
  stairHalfWidth: 2.35,
  stairBaseZ: -141,
  stairTopZ: -154,
  approach: { halfWidth: 2.9, z0: -154, z1: -136 },
  keep: {
    localX: -6,
    localZ: -3,
    w: 12,
    d: 10,
    wall: 0.75,
    ceilingH: 6.2,
    doorWidth: 2.6,
    doorHeight: 3.6,
  },
  // Stairs from courtyard (y = 10.05) up to curtain wall-walk (y = 16.65)
  eastStair: {
    lxMin: 12.6,
    lxMax: 14.15,
    lzStart: -6.8,
    lzEnd: 1.6,
    landingLzMin: 1.6,
    landingLzMax: 3.6,
    landingLxMax: 15.75,
  },
  westStair: {
    lxMin: -14.15,
    lxMax: -12.6,
    lzStart: 7.4,
    lzEnd: -0.6,
    landingLzMin: -2.6,
    landingLzMax: -0.6,
    landingLxMin: -15.75,
  },
  // Elevated curtain wall-walks (y = 16.65), cleanly bypassing cylindrical corner towers
  eastWalk: { lxMin: 14.15, lxMax: 15.75, lzMin: -7.4, lzMax: 7.4 },
  westWalk: { lxMin: -15.75, lxMax: -14.15, lzMin: -5.8, lzMax: 7.4 },
  neCornerWalk: { lxMin: 12.15, lxMax: 14.6, lzMin: -10.5, lzMax: -6.8 },
  seCornerWalk: { lxMin: 11.8, lxMax: 14.6, lzMin: 6.8, lzMax: 10.6 },
  swCornerWalk: { lxMin: -14.6, lxMax: -11.8, lzMin: 6.8, lzMax: 10.6 },
  westTurretBridge: { lxMin: -13.85, lxMax: -12.15, lzMin: -10.5, lzMax: -5.4 },
  northWalk: { lxMin: -13.6, lxMax: 12.8, lzMin: -10.9, lzMax: -8.9 },
  southEastWalk: { lxMin: 7.1, lxMax: 12.6, lzMin: 8.6, lzMax: 10.9 },
  southWestWalk: { lxMin: -12.6, lxMax: -7.1, lzMin: 8.6, lzMax: 10.9 },
  gateSkywalk: { lxMin: -7.6, lxMax: 7.6, lzMin: 6.95, lzMax: 8.8 },
  // Upper stair from Gatehouse Skywalk (y = 16.65) to East Gatehouse Bastion (y = 22.65)
  bastionStair: {
    lxStart: -3.8,
    lxEnd: 3.2,
    lzMin: 5.3,
    lzMax: 6.95,
    landingLxMax: 6.85,
    landingLzMax: 8.85,
  },
  eastBastion: { lxMin: 3.05, lxMax: 6.95, lzMin: 8.8, lzMax: 13.15 },
};

function clamp01(t) {
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

function inBox2D(lx, lz, minX, maxX, minZ, maxZ) {
  return lx >= minX && lx <= maxX && lz >= minZ && lz <= maxZ;
}

/**
 * Computes the highest reachable walkable surface height at (x, z) within
 * the Citadel plateau, stairs, Keep Great Hall, ramparts, and East Bastion.
 * Returns null if (x, z) is outside the Citadel walkable structure.
 */
export function computeCitadelSurfaceHeight(x, z, feet = 220, stepUp = 0.9) {
  const ceiling = feet + stepUp + 0.02;
  const lx = x - CITADEL.x;
  const lz = z - CITADEL.z;

  let best = null;
  const consider = (h) => {
    if (h !== null && h <= ceiling && (best === null || h > best)) {
      best = h;
    }
  };

  // Approach stair up the south crag (0 -> 10)
  if (
    Math.abs(lx) <= CITADEL.stairHalfWidth &&
    z >= CITADEL.stairTopZ &&
    z <= CITADEL.stairBaseZ
  ) {
    const t = clamp01(
      (CITADEL.stairBaseZ - z) / (CITADEL.stairBaseZ - CITADEL.stairTopZ),
    );
    consider(CITADEL.top * t);
  }

  // Main courtyard summit plateau
  if (Math.hypot(lx, lz) <= CITADEL.plateauRadius) {
    consider(CITADEL.courtyardY);
  }

  // Keep Great Hall interior stone floor (slightly above courtyard apron)
  const k = CITADEL.keep;
  if (
    inBox2D(
      lx,
      lz,
      k.localX - k.w / 2 + 0.45,
      k.localX + k.w / 2 - 0.45,
      k.localZ - k.d / 2 + 0.45,
      k.localZ + k.d / 2 + 0.35,
    )
  ) {
    consider(CITADEL.keepFloorY);
  }

  // East courtyard rampart stair (southward climb: -6.8 -> +1.6)
  const es = CITADEL.eastStair;
  if (inBox2D(lx, lz, es.lxMin, es.lxMax, es.lzStart, es.lzEnd)) {
    const t = clamp01((lz - es.lzStart) / (es.lzEnd - es.lzStart));
    consider(CITADEL.courtyardY + (CITADEL.rampartY - CITADEL.courtyardY) * t);
  }
  if (inBox2D(lx, lz, es.lxMin, es.landingLxMax, es.landingLzMin, es.landingLzMax)) {
    consider(CITADEL.rampartY);
  }

  // West courtyard rampart stair (northward climb: +7.4 -> -0.6)
  const ws = CITADEL.westStair;
  if (inBox2D(lx, lz, ws.lxMin, ws.lxMax, ws.lzEnd, ws.lzStart)) {
    const t = clamp01((ws.lzStart - lz) / (ws.lzStart - ws.lzEnd));
    consider(CITADEL.courtyardY + (CITADEL.rampartY - CITADEL.courtyardY) * t);
  }
  if (inBox2D(lx, lz, ws.landingLxMin, ws.lxMax, ws.landingLzMin, ws.landingLzMax)) {
    consider(CITADEL.rampartY);
  }

  // Elevated curtain wall-walks & corner bypasses (y = 16.65)
  const decks = [
    CITADEL.eastWalk,
    CITADEL.westWalk,
    CITADEL.neCornerWalk,
    CITADEL.seCornerWalk,
    CITADEL.swCornerWalk,
    CITADEL.westTurretBridge,
    CITADEL.northWalk,
    CITADEL.southEastWalk,
    CITADEL.southWestWalk,
    CITADEL.gateSkywalk,
  ];
  for (const d of decks) {
    if (inBox2D(lx, lz, d.lxMin, d.lxMax, d.lzMin, d.lzMax)) {
      consider(CITADEL.rampartY);
    }
  }

  // Upper Bastion stair (-3.8 -> +3.2 along courtyard side of gatehouse skywalk)
  const bs = CITADEL.bastionStair;
  if (inBox2D(lx, lz, bs.lxStart, bs.lxEnd, bs.lzMin, bs.lzMax)) {
    const t = clamp01((lx - bs.lxStart) / (bs.lxEnd - bs.lxStart));
    consider(CITADEL.rampartY + (CITADEL.bastionY - CITADEL.rampartY) * t);
  }
  if (inBox2D(lx, lz, bs.lxEnd, bs.landingLxMax, bs.lzMin, bs.landingLzMax)) {
    consider(CITADEL.bastionY);
  }

  const eb = CITADEL.eastBastion;
  if (inBox2D(lx, lz, eb.lxMin, eb.lxMax, eb.lzMin, eb.lzMax)) {
    consider(CITADEL.bastionY);
  }

  return best;
}

/**
 * Pure collider generator for the Citadel masonry, Keep Great Hall walls,
 * upper Keep shaft, Watchtower, corner towers, and rampart outer parapets.
 */
export function buildCitadelColliders() {
  const boxes = [];
  const circles = [];
  const addLocalBox = (lx, lz, hw, hd, minY, maxY) => {
    boxes.push({
      x: CITADEL.x + lx,
      z: CITADEL.z + lz,
      hw,
      hd,
      minY,
      maxY,
    });
  };
  const addLocalCircle = (lx, lz, r, minY, maxY) => {
    circles.push({
      x: CITADEL.x + lx,
      z: CITADEL.z + lz,
      r,
      minY,
      maxY,
    });
  };

  // Lower curtain walls (end below rampart deck so player walks smoothly on top)
  addLocalBox(-11.55, 11, 4.45, 0.72, 9.8, 16.3);
  addLocalBox(11.55, 11, 4.45, 0.72, 9.8, 16.3);
  addLocalBox(-16, 0, 0.72, 11, 9.8, 16.3);
  addLocalBox(16, 0, 0.72, 11, 9.8, 16.3);
  addLocalBox(0, -11, 16, 0.72, 9.8, 16.3);

  // Outer merlon parapets at rampart height (keep walker safely on battlements)
  addLocalBox(-11.55, 11.2, 4.5, 0.3, 16.4, 19.2);
  addLocalBox(11.55, 11.2, 4.5, 0.3, 16.4, 19.2);
  addLocalBox(-16.15, 0, 0.3, 11.2, 16.4, 19.2);
  addLocalBox(16.15, 0, 0.3, 11.2, 16.4, 19.2);
  addLocalBox(0, -11.35, 16.2, 0.3, 16.4, 19.2);

  // Gatehouse towers
  // West tower is solid full height; East tower shaft ends below East Bastion deck
  addLocalBox(-5, 11, 2.15, 2.35, 9.8, 25.0);
  addLocalBox(5, 11, 2.15, 2.35, 9.8, 22.3);

  // East Gatehouse Bastion crown outer parapets (leave north side open for stair)
  addLocalBox(5, 13.35, 2.3, 0.3, 22.4, 24.5);
  addLocalBox(7.15, 11, 0.3, 2.35, 22.4, 24.5);
  addLocalBox(2.85, 11, 0.3, 2.35, 22.4, 24.5);

  // Stair Turret at (-16.2, -8.5)
  addLocalBox(-16.2, -8.5, 2.3, 2.3, 9.8, 25.0);

  // Watchtower at (8.5, -5)
  addLocalBox(8.5, -5, 3.65, 3.65, 9.8, 38.0);

  // Keep Great Hall (-6, -3) ground floor hollow walls (open south doorway at lx = -6)
  const k = CITADEL.keep;
  const wallT = k.wall;
  const halfW = k.w / 2;
  const halfD = k.d / 2;
  const halfDoor = k.doorWidth / 2;
  const wingW = halfW - halfDoor;
  const groundMinY = 9.8;
  const groundMaxY = 16.2;

  addLocalBox(k.localX - halfW + wingW / 2, k.localZ + halfD - wallT / 2, wingW / 2, wallT / 2, groundMinY, groundMaxY);
  addLocalBox(k.localX + halfW - wingW / 2, k.localZ + halfD - wallT / 2, wingW / 2, wallT / 2, groundMinY, groundMaxY);
  addLocalBox(k.localX, k.localZ - halfD + wallT / 2, halfW, wallT / 2, groundMinY, groundMaxY);
  addLocalBox(k.localX - halfW + wallT / 2, k.localZ, wallT / 2, halfD, groundMinY, groundMaxY);
  addLocalBox(k.localX + halfW - wallT / 2, k.localZ, wallT / 2, halfD, groundMinY, groundMaxY);

  // Upper Keep shaft above ceiling (16.2 -> 29)
  addLocalBox(k.localX, k.localZ, halfW + 0.15, halfD + 0.15, 16.2, 29.0);

  // Interior War Table, Hearth & Dais colliders inside Keep Hall
  addLocalBox(-6.0, -2.8, 1.55, 0.9, 9.8, 12.2);
  addLocalBox(-10.8, -2.8, 0.55, 1.45, 9.8, 15.0);
  addLocalBox(-6.0, -6.55, 1.35, 0.75, 9.8, 12.4);

  // Cylindrical corner towers (match 3D radius 3.35 so inner corner galleries stay clear)
  addLocalCircle(-16, 11, 3.3, 9.8, 22.0);
  addLocalCircle(16, 11, 3.3, 9.8, 22.0);
  addLocalCircle(-16, -11, 3.3, 9.8, 25.0);
  addLocalCircle(16, -11, 3.3, 9.8, 25.0);

  return { boxes, circles };
}

export const CITADEL_DISPATCHES = [
  'Garrison Dispatch · Viaduct arches hold steady; port cargo caravans clear before dusk.',
  'Watchtower Log · Beacon fuel crates stacked atop the East Gatehouse Crown.',
  'Steward Scroll · Seventeen frontier and guild relics are cataloged across Crestfall.',
];
