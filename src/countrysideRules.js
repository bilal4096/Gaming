/**
 * Pure domain layout definitions and clearance validators for the enhanced
 * outer countryside estates surrounding Crestfall's walled city.
 *
 * Kept free of Three.js/DOM dependencies so 3D geometry, the 2D survey map,
 * and node:test suites share the exact same coordinates.
 */

export const COUNTRYSIDE_ESTATES = [
  {
    id: 'medici-orangerie',
    name: 'Medici Orangerie',
    subtitle: 'Glass conservatory, reflection pool & citrus parterres',
    x: 206,
    z: -12,
    hw: 22,
    hd: 22,
  },
  {
    id: 'royal-stables',
    name: 'Royal Stables',
    subtitle: 'Tuscan stables hall, paddock ring & cypress lane',
    x: -192,
    z: -24,
    hw: 18,
    hd: 22,
  },
  {
    id: 'golden-wheat-farm',
    name: 'Golden Wheat Farm',
    subtitle: 'Terraced grain fields, granary barn & stone silo',
    x: -126,
    z: 191,
    hw: 22,
    hd: 11,
  },
  {
    id: 'valley-belvedere-pavilion',
    name: 'Rose Belvedere',
    subtitle: 'Neoclassical marble pavilion overlooking the South Valley Arno',
    x: 80,
    z: 178,
    hw: 20,
    hd: 12,
  },
  {
    id: 'south-west-orchard',
    name: 'West Gate Orchard',
    subtitle: 'Dry-stone terraced olive & lemon grove',
    x: -56,
    z: 136,
    hw: 16,
    hd: 9,
  },
  {
    id: 'south-east-orchard',
    name: 'East Gate Orchard',
    subtitle: 'Dry-stone terraced olive & lemon grove',
    x: 56,
    z: 136,
    hw: 16,
    hd: 9,
  },
  {
    id: 'alpine-belvedere',
    name: 'North Terrace',
    subtitle: 'Stone lookout colonnade facing the Citadel & Viaduct',
    x: 62,
    z: -226,
    hw: 20,
    hd: 16,
  },
  {
    id: 'pilgrims-cloister',
    name: 'Pilgrims Cloister',
    subtitle: 'Tranquil cypress shrine garden on the Frostcrest road',
    x: -164,
    z: -220,
    hw: 20,
    hd: 16,
  },
];

export const OUTSKIRT_VILLA_CLUSTERS = [
  [-166, 26], [-153, -45], [160, 18], [151, -50],
  [-171, 96], [-102, 132], [0, 138], [103, 131], [171, 99],
];

export function isOutsideWalledCity(x, z, hw = 0, hd = 0, margin = 3) {
  return (
    Math.abs(x) >= 148 + hw + margin ||
    z <= -108 - hd - margin ||
    z >= 120.5 + hd + margin
  );
}

export function estatesOverlap(a, b, padding = 2) {
  return (
    Math.abs(a.x - b.x) < a.hw + b.hw + padding &&
    Math.abs(a.z - b.z) < a.hd + b.hd + padding
  );
}

export function distanceToOutskirtCluster(x, z) {
  let min = Infinity;
  for (const [cx, cz] of OUTSKIRT_VILLA_CLUSTERS) {
    const d = Math.hypot(x - cx, z - cz);
    if (d < min) min = d;
  }
  return min;
}
