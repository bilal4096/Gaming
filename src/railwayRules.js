/**
 * Pure domain rules, spline waypoints, river-bridge elevation profile,
 * and station placement geometry for the Arno Valley Railway.
 * Kept free of Three.js/DOM dependencies so 3D geometry, 2D survey map,
 * walkable platforms, and node:test unit tests share one source of truth.
 */

export const RIVER_GEO = {
  waterY: 0.045,
  halfWidth: 12,
  centerZ(x) {
    return -118 + 6 * Math.sin((x - 20) * 0.012);
  },
};

export function isInArnoRiver(x, z, margin = 0.7) {
  return Math.abs(z - RIVER_GEO.centerZ(x)) < RIVER_GEO.halfWidth + margin;
}

/**
 * Two dedicated railway river bridges (West Trestle at x ~ -212, East Viaduct at x ~ 216).
 */
export const RAILWAY_BRIDGES = [
  {
    id: 'west-railway-trestle',
    name: 'West Arno Timber Trestle',
    x: -212,
    zCenter: RIVER_GEO.centerZ(-212),
    halfSpan: 22,
    rampLen: 14,
    deckY: 3.6,
    style: 'trestle',
  },
  {
    id: 'east-railway-viaduct',
    name: 'East Arno Iron & Stone Viaduct',
    x: 216,
    zCenter: RIVER_GEO.centerZ(216),
    halfSpan: 22,
    rampLen: 14,
    deckY: 3.8,
    style: 'viaduct',
  },
];

/**
 * Closed Catmull-Rom control points [x, z] forming the Arno Valley Loop
 * completely outside the walled city and passing straight over both river bridges.
 */
export const RAILWAY_LOOP_WAYPOINTS = [
  [15.5, 156],   // 0: South Gate Depot
  [-92, 166],    // 1: South-West bend
  [-214, 178],   // 2: Redrock Quarry Siding
  [-254, 72],    // 3: Whispering Woods outer edge
  [-234, -48],   // 4: West meadow
  [-212, -96],   // 5: West Trestle south approach
  [-212, -144],  // 6: West Trestle north landing
  [-116, -154],  // 7: Citadel River Halt
  [0, -160],     // 8: River Road straight north of Great Viaduct
  [174, -150],   // 9: East past Silverfall
  [216, -142],   // 10: East Viaduct north landing
  [216, -88],    // 11: East Viaduct south approach
  [285, -62],    // 12: Port Aurelia Dockside
  [272, 2],      // 13: East shore curve
  [232, 48],     // 14: Val d'Oro Vineyard Halt
  [208, 124],    // 15: East of Sentinel Ridge
  [112, 152],    // 16: South-East return
];

/**
 * Five architectural railway stations positioned cleanly outside city walls and river,
 * tangent-aligned to the loop track with walkable platforms and entry ramps.
 */
export const RAILWAY_STATIONS = [
  {
    id: 'station-south-gate',
    code: 'I',
    name: 'South Gate Depot',
    subtitle: 'Grand timber-and-stone terminus outside South Gate',
    x: 15.5,
    z: 156,
    // Track runs roughly West (-X) here; North side (-Z) faces South Gate Road
    tangentX: -1,
    tangentZ: 0,
    platformSide: -1, // -1 puts platform on North side (-Z) when heading West? Wait: computePlatformOffset handles normal cleanly!
    platformNormalX: 0,
    platformNormalZ: -1, // Toward South Gate (z = 135)
    propsKind: 'chronograph-depot',
    boardProgress: 0.0,
  },
  {
    id: 'station-quarry',
    code: 'II',
    name: 'Redrock Quarry Siding',
    subtitle: 'Timber freight yard, water tower & stone chute',
    x: -214,
    z: 178,
    tangentX: -0.78,
    tangentZ: -0.62,
    platformNormalX: -0.62,
    platformNormalZ: 0.78,
    propsKind: 'water-tower',
    boardProgress: 0.145,
  },
  {
    id: 'station-citadel',
    code: 'III',
    name: 'Citadel River Halt',
    subtitle: 'Northern bank crossing beneath the Citadel crag',
    x: -116,
    z: -154,
    tangentX: 1,
    tangentZ: -0.06,
    platformNormalX: -0.06,
    platformNormalZ: -1,
    propsKind: 'garrison-halt',
    boardProgress: 0.44,
  },
  {
    id: 'station-harbor',
    code: 'IV',
    name: 'Port Aurelia Dockside',
    subtitle: 'Harbor apron halt beside the lighthouse & galleon',
    x: 285,
    z: -62,
    tangentX: 0.45,
    tangentZ: 0.89,
    platformNormalX: 0.89,
    platformNormalZ: -0.45,
    propsKind: 'harbor-cargo',
    boardProgress: 0.71,
  },
  {
    id: 'station-vineyard',
    code: 'V',
    name: "Val d'Oro Vineyard Halt",
    subtitle: 'Sunlit wine-cask halt below the Tuscan windmill hill',
    x: 232,
    z: 48,
    tangentX: -0.42,
    tangentZ: 0.91,
    platformNormalX: -0.91,
    platformNormalZ: -0.42,
    propsKind: 'vineyard-casks',
    boardProgress: 0.815,
  },
];

export const STATION_PLATFORM = {
  offsetFromTrack: 3.1,
  length: 12.0,
  width: 4.2,
  deckY: 0.72,
  rampLength: 2.8,
};

function smoothstep(t) {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

/**
 * Track center Y elevation (top of crushed-stone ballast bed) at (x, z).
 * Rises smoothly across both West & East Arno River bridges so trains cross dry above water.
 */
export function computeTrackBaseY(x, z) {
  let y = 0.24;
  for (const b of RAILWAY_BRIDGES) {
    if (Math.abs(x - b.x) < 18) {
      const dz = Math.abs(z - b.zCenter);
      if (dz <= b.halfSpan) {
        y = Math.max(y, b.deckY);
      } else if (dz < b.halfSpan + b.rampLen) {
        const u = 1 - (dz - b.halfSpan) / b.rampLen;
        y = Math.max(y, 0.24 + (b.deckY - 0.24) * smoothstep(u));
      }
    }
  }
  return y;
}

/**
 * Computes exact platform center, yaw angle, boarding trigger point, and alight point.
 */
export function computeStationLayout(station) {
  const nx = station.platformNormalX;
  const nz = station.platformNormalZ;
  const nLen = Math.hypot(nx, nz) || 1;
  const outX = nx / nLen;
  const outZ = nz / nLen;

  // Gram-Schmidt orthogonalize tangent along track relative to outward normal
  const dot = station.tangentX * outX + station.tangentZ * outZ;
  const ox = station.tangentX - dot * outX;
  const oz = station.tangentZ - dot * outZ;
  const tLen = Math.hypot(ox, oz) || 1;
  const dirX = ox / tLen;
  const dirZ = oz / tLen;

  const cx = station.x + outX * STATION_PLATFORM.offsetFromTrack;
  const cz = station.z + outZ * STATION_PLATFORM.offsetFromTrack;
  const yaw = Math.atan2(dirX, dirZ);

  return {
    cx,
    cz,
    dirX,
    dirZ,
    outX,
    outZ,
    yaw,
    deckY: STATION_PLATFORM.deckY,
    boardX: cx - outX * 0.7,
    boardZ: cz - outZ * 0.7,
    alightX: cx,
    alightZ: cz,
  };
}

/**
 * Walkable platform & entry-ramp height query for roads.js walkSurfaceAt.
 */
export function railwayStationSurfaceAt(x, z) {
  const halfL = STATION_PLATFORM.length / 2;
  const halfW = STATION_PLATFORM.width / 2;
  const rampLen = STATION_PLATFORM.rampLength;

  for (const st of RAILWAY_STATIONS) {
    const layout = computeStationLayout(st);
    const dx = x - layout.cx;
    const dz = z - layout.cz;

    // Local coordinates: u along platform length (dir), v perpendicular outward (out)
    const u = dx * layout.dirX + dz * layout.dirZ;
    const v = dx * layout.outX + dz * layout.outZ;

    if (Math.abs(u) <= halfL && Math.abs(v) <= halfW) {
      return STATION_PLATFORM.deckY;
    }

    // Back-side entry steps / ramp on the outward edge (+v)
    if (Math.abs(u) <= 1.8 && v > halfW && v <= halfW + rampLen) {
      const t = 1 - (v - halfW) / rampLen;
      return STATION_PLATFORM.deckY * (t < 0 ? 0 : t > 1 ? 1 : t);
    }

    // Side end-ramps at +/- halfL
    if (Math.abs(v) <= halfW && Math.abs(u) > halfL && Math.abs(u) <= halfL + rampLen) {
      const t = 1 - (Math.abs(u) - halfL) / rampLen;
      return STATION_PLATFORM.deckY * (t < 0 ? 0 : t > 1 ? 1 : t);
    }
  }
  return null;
}

/**
 * Checks whether an (x, z) point lies inside the walled city core.
 */
export function isInsideCityWalls(x, z) {
  return Math.abs(x) <= 148 && z >= -106 && z <= 125;
}

/**
 * Passenger seat local anchors inside Car 2 (Crestfall Excursion Coach, +Z forward).
 */
export const TRAIN_SEATS = [
  {
    id: 'salon-left',
    label: 'Left Window',
    shortLabel: 'L Window',
    localX: 0.36,
    localY: 1.76,
    localZ: 0.62,
    defaultYawOffset: 0.32,
  },
  {
    id: 'salon-right',
    label: 'Right Window',
    shortLabel: 'R Window',
    localX: -0.36,
    localY: 1.76,
    localZ: 0.62,
    defaultYawOffset: -0.32,
  },
  {
    id: 'veranda',
    label: 'Rear Veranda',
    shortLabel: 'Veranda',
    localX: 0,
    localY: 1.88,
    localZ: -2.02,
    defaultYawOffset: 0.25,
  },
];

/**
 * Eight narrated scenic highlights sequenced around the Arno Valley Railway loop.
 */
export const TRAIN_TOUR_STOPS = [
  {
    id: 'tour-south-gate',
    roman: 'I',
    title: 'South Gate Depot & Canal',
    subtitle: 'Departure past the fortified South Gate, bell towers & valley pier',
    atProgress: 0.0,
    lookAt: [15.5, 6.5, 118],
  },
  {
    id: 'tour-redrock-quarry',
    roman: 'II',
    title: 'Redrock Quarry & Millstream',
    subtitle: 'Sandstone cliffs, timber sawmill & arched bridge over the linked river',
    atProgress: 0.115,
    lookAt: [-250, 4.5, 224],
  },
  {
    id: 'tour-whispering-woods',
    roman: 'III',
    title: 'Whispering Woods & West Canal',
    subtitle: 'Sunlit canopy glades flanked by the flowing West Valley waterway',
    atProgress: 0.225,
    lookAt: [-198, 5.5, 64],
  },
  {
    id: 'tour-west-trestle',
    roman: 'IV',
    title: 'West Arno Timber Trestle',
    subtitle: 'Elevated timber crossing above the River Arno & Frostcrest glacier stream',
    atProgress: 0.33,
    lookAt: [-220, 3.0, -118],
  },
  {
    id: 'tour-citadel-viaduct',
    roman: 'V',
    title: 'The Citadel & Great Viaduct',
    subtitle: 'Crown keep atop the limestone crag beside the three-arch stone bridge',
    atProgress: 0.425,
    lookAt: [-48, 13.5, -172],
  },
  {
    id: 'tour-silverfall',
    roman: 'VI',
    title: 'Silverfall & Highland Gorge',
    subtitle: 'Whitewater cataract plunging beside the northern stone embankment',
    atProgress: 0.56,
    lookAt: [118, 12.0, -162],
  },
  {
    id: 'tour-port-aurelia',
    roman: 'VII',
    title: 'Port Aurelia Harbor & Viaduct',
    subtitle: 'Tall-masted galleon, coastal lighthouse & East Arno Iron Viaduct',
    atProgress: 0.68,
    lookAt: [294, 7.5, -114],
  },
  {
    id: 'tour-val-doro',
    roman: 'VIII',
    title: "Val d'Oro & Sentinel Ridge",
    subtitle: 'Turning vineyard windmill crest above sunlit olive groves on the home run',
    atProgress: 0.805,
    lookAt: [298, 14.0, 68],
  },
];

export function getTrainTourStopAtProgress(progress) {
  const u = ((progress % 1) + 1) % 1;
  let active = TRAIN_TOUR_STOPS[0];
  let index = 0;
  for (let i = 0; i < TRAIN_TOUR_STOPS.length; i++) {
    if (u >= TRAIN_TOUR_STOPS[i].atProgress) {
      active = TRAIN_TOUR_STOPS[i];
      index = i;
    }
  }
  return { stop: active, index, total: TRAIN_TOUR_STOPS.length };
}

/**
 * Computes world-space { yaw, pitch } in YXZ convention looking smoothly from camera to target.
 */
export function computeTrainScenicAim(from, target) {
  const dx = target[0] - from.x;
  const dy = target[1] - from.y;
  const dz = target[2] - from.z;
  const horiz = Math.hypot(dx, dz) || 1e-4;
  return {
    yaw: Math.atan2(-dx, -dz),
    pitch: Math.max(-0.55, Math.min(0.65, Math.atan2(dy, horiz))),
  };
}

