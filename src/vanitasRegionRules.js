/**
 * Pure domain rules and spatial layout for the Vanitas Region
 * ("The Land of Night and Roses") — an expansive full-scale territory
 * inspired by moonlit Gothic architecture, terraced rose valleys,
 * cascading rivers, and Belle Époque hillside districts.
 *
 * Zero Three.js / DOM dependencies so height queries, bounds tests,
 * quest progression, 3D building, and the 2D survey map share one source of truth.
 */

export const VANITAS_REGION = {
  id: 'vanitas-region',
  name: 'VANITAS REGION',
  subtitle: 'The Land of Night and Roses',
  x: 560,
  z: 32,
  hw: 152,
  hd: 128,
};

export const VANITAS_AREAS = [
  {
    id: 'vanitas-balcony',
    label: 'Rose Balcony Overlook',
    lx: -92,
    lz: 102,
    radius: 18,
    elevation: 16.5,
  },
  {
    id: 'vanitas-roses',
    label: 'Rose Fields',
    lx: -94,
    lz: 16,
    radius: 44,
    elevation: 6.2,
  },
  {
    id: 'vanitas-windmill',
    label: 'Ridge Windmill',
    lx: -116,
    lz: -24,
    radius: 14,
    elevation: 12.2,
  },
  {
    id: 'vanitas-estate',
    label: "Noé's Estate",
    lx: -58,
    lz: -58,
    radius: 30,
    elevation: 15.8,
  },
  {
    id: 'vanitas-cathedral',
    label: 'Vanitas Cathedral',
    lx: 40,
    lz: -76,
    radius: 42,
    elevation: 22.0,
  },
  {
    id: 'vanitas-royal',
    label: 'The Royal District',
    lx: 42,
    lz: -14,
    radius: 62,
    elevation: 7.5,
  },
  {
    id: 'vanitas-village',
    label: 'The Countryside Village',
    lx: -16,
    lz: 58,
    radius: 34,
    elevation: 2.2,
  },
  {
    id: 'vanitas-chapel',
    label: 'Forgotten Chapel',
    lx: 98,
    lz: 74,
    radius: 22,
    elevation: 8.8,
  },
];

export const VANITAS_QUEST_STEPS = [
  { id: 'vanitas-balcony', area: 'Rose Balcony Overlook', prompt: 'Gather a blessing from the crimson roses' },
  { id: 'vanitas-roses', area: 'Rose Fields', prompt: 'Harvest luminous twilight roses' },
  { id: 'vanitas-windmill', area: 'Ridge Windmill', prompt: 'Inspect the ridge windmill sails' },
  { id: 'vanitas-estate', area: "Noé's Estate", prompt: 'Ring the courtyard chime at the estate' },
  { id: 'vanitas-village', area: 'The Countryside Village', prompt: 'Inspect the riverside waterwheel mill' },
  { id: 'vanitas-royal', area: 'The Royal District', prompt: 'Explore the lamplit Royal District stalls' },
  { id: 'vanitas-cathedral', area: 'Vanitas Cathedral', prompt: 'Sound the Great Moonlit Carillon' },
  { id: 'vanitas-chapel', area: 'Forgotten Chapel', prompt: 'Light the vigil candles by the falls' },
];

export const VANITAS_RIVER_POINTS = [
  [-136, 46],
  [-86, 52],
  [-40, 74],
  [8, 86],
  [48, 72],
  [92, 92],
  [138, 108],
];

export function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Local-to-world helper for the Vanitas Region.
 */
export function vanitasLocalToWorld(lx, lz) {
  return { x: VANITAS_REGION.x + lx, z: VANITAS_REGION.z + lz };
}

/**
 * Sculpted heightfield for the Vanitas Region valley in local coordinates.
 * Rises gracefully toward Noé's Estate (NW), the Cathedral ridge (N/NE),
 * the Windmill/Rose terraces (W), the Balcony Overlook (SW), and the
 * Forgotten Chapel crag (SE), while carving the central river basin low.
 */
export function vanitasLocalHeightAt(lx, lz) {
  // Subtle undulating outer falloff so the region merges cleanly into the flat valley floor
  const edgeX = 1 - smoothstep(VANITAS_REGION.hw - 26, VANITAS_REGION.hw, Math.abs(lx));
  const edgeZ = 1 - smoothstep(VANITAS_REGION.hd - 24, VANITAS_REGION.hd, Math.abs(lz));
  const mask = edgeX * edgeZ;

  // 1. Cathedral ridge plateau (north-east, soaring skyline)
  const dCath = Math.hypot((lx - 40) / 1.35, lz + 76);
  const cathHill = (1 - smoothstep(22, 62, dCath)) * 22.0;

  // 2. Royal District terraced hillside sloping gently down from Cathedral toward river
  const dRoyal = Math.hypot((lx - 42) / 1.45, (lz + 14) / 0.92);
  const royalSlope = (1 - smoothstep(14, 62, dRoyal)) * 9.5;
  const northBias = smoothstep(32, -88, lz) * 3.8 * (1 - smoothstep(95, 145, Math.abs(lx)));

  // 3. Noé's Estate hilltop château (north-west)
  const dEstate = Math.hypot((lx + 58) / 1.15, lz + 58);
  const estateHill = (1 - smoothstep(16, 46, dEstate)) * 15.8;

  // 4. Windmill ridge & Rose Field terraces (west)
  const dMill = Math.hypot(lx + 116, lz + 24);
  const millHill = (1 - smoothstep(9, 34, dMill)) * 12.2;
  const dRose = Math.hypot((lx + 92) / 1.25, (lz - 14) / 0.95);
  const roseHill = (1 - smoothstep(12, 46, dRose)) * 6.4;

  // 5. Forgotten Chapel rocky crag (south-east overlooking lower waterfall)
  const dChapel = Math.hypot(lx - 98, lz - 74);
  const chapelHill = (1 - smoothstep(10, 28, dChapel)) * 8.8;

  // 6. Foreground Rose Balcony Overlook mound (south-west hero viewpoint)
  const dBalc = Math.hypot((lx + 92) / 1.15, lz - 102);
  const balcHill = (1 - smoothstep(12, 34, dBalc)) * 16.5;

  // Softly blend peaks without harsh creases
  let h = Math.max(cathHill, estateHill, millHill, roseHill, chapelHill, balcHill, royalSlope + northBias * 0.45);
  h = Math.max(h, (royalSlope + northBias * 0.55) * 0.95);

  // Carve the central river corridor down near y = 0.0
  const riverDist = minDistToPolyline(lx, lz, VANITAS_RIVER_POINTS);
  if (riverDist < 20) {
    const carve = smoothstep(7, 20, riverDist);
    // Keep the balcony hill intact above the valley edge
    const protectBalc = 1 - smoothstep(20, 34, dBalc);
    h = Math.max(h * carve, balcHill * protectBalc);
  }

  return h * mask;
}

export function vanitasRegionHeightAt(wx, wz) {
  const lx = wx - VANITAS_REGION.x;
  const lz = wz - VANITAS_REGION.z;
  if (Math.abs(lx) > VANITAS_REGION.hw || Math.abs(lz) > VANITAS_REGION.hd) return 0;
  return vanitasLocalHeightAt(lx, lz);
}

export function minDistToPolyline(px, pz, pts) {
  let minD = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const vx = bx - ax;
    const vz = bz - az;
    const lenSq = vx * vx + vz * vz;
    let t = lenSq > 0 ? ((px - ax) * vx + (pz - az) * vz) / lenSq : 0;
    t = Math.max(0, Math.min(1, t));
    const dx = px - (ax + t * vx);
    const dz = pz - (az + t * vz);
    const d = Math.hypot(dx, dz);
    if (d < minD) minD = d;
  }
  return minD;
}

export function computeQuestProgress(completedIds) {
  const valid = new Set(VANITAS_QUEST_STEPS.map((s) => s.id));
  const done = [...completedIds].filter((id) => valid.has(id));
  const total = VANITAS_QUEST_STEPS.length;
  const nextStep = VANITAS_QUEST_STEPS.find((s) => !completedIds.has(s.id)) ?? null;
  return {
    done: done.length,
    total,
    percent: total > 0 ? Math.round((done.length / total) * 100) : 0,
    complete: done.length >= total,
    nextStep,
  };
}
