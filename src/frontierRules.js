import { COUNTRYSIDE_ESTATES, isOutsideWalledCity, distanceToOutskirtCluster } from './countrysideRules.js';

/**
 * Six outer frontier districts filling the remaining open quadrants across
 * the full 860×780m Crestfall survey map (`x ∈ [-430, 430]`, `z ∈ [-390, 390]`).
 */
export const FRONTIER_REGIONS = [
  { id: 'san-lorenzo-arena', name: 'TOURNAMENT ARENA', x: 16, z: 302, hw: 34, hd: 26 },
  { id: 'belvedere-manor', name: 'BELVEDERE MANOR', x: -32, z: -324, hw: 32, hd: 24 },
  { id: 'northeast-garrison', name: 'HIGHLAND BASTION', x: 312, z: -268, hw: 28, hd: 26 },
  { id: 'lavender-farm', name: 'LAVENDER FIELDS', x: -362, z: 36, hw: 26, hd: 34 },
  { id: 'solstice-observatory', name: 'ARMILLARY PLAZA', x: 304, z: 274, hw: 30, hd: 26 },
  { id: 'shepherds-hamlet', name: 'SHEPHERDS HAMLET', x: -158, z: 312, hw: 28, hd: 22 },
  { id: 'saloum-sanctum', name: 'SALOUM SANCTUM', x: 140, z: -312, hw: 28, hd: 28 },
  { id: 'vanitas-pavilion', name: 'VANITAS PAVILION', x: -155, z: -310, hw: 24, hd: 24 },
  { id: 'lumiere-canal', name: 'LUMIÈRE', x: 16, z: 488, hw: 148, hd: 114 },
  { id: 'vanitas-region', name: 'VANITAS REGION', x: 560, z: 32, hw: 152, hd: 128 },
];

export const EXISTING_MAJOR_LANDMARKS = [
  { id: 'citadel', x: -56, z: -199, hw: 55, hd: 45 },
  { id: 'silverfall', x: 122, z: -182, hw: 40, hd: 40 },
  { id: 'whispering-woods', x: -206, z: 78, hw: 52, hd: 48 },
  { id: 'sentinel-ridge', x: 158, z: 198, hw: 48, hd: 46 },
  { id: 'port-aurelia', x: 292, z: -90, hw: 55, hd: 45 },
  { id: 'val-d-oro', x: 304, z: 68, hw: 62, hd: 62 },
  { id: 'redrock-quarry', x: -288, z: 248, hw: 62, hd: 62 },
  { id: 'frostcrest-abbey', x: -282, z: -256, hw: 60, hd: 60 },
];

export function aabbOverlap(a, b, pad = 2) {
  return (
    Math.abs(a.x - b.x) < a.hw + b.hw + pad &&
    Math.abs(a.z - b.z) < a.hd + b.hd + pad
  );
}

export function isClearOfAllOccupied(x, z, hw, hd, pad = 4) {
  if (!isOutsideWalledCity(x, z, hw, hd, pad)) return false;
  if (distanceToOutskirtCluster(x, z) < Math.max(hw, hd) + 18) return false;
  const box = { x, z, hw, hd };
  for (const e of COUNTRYSIDE_ESTATES) {
    if (aabbOverlap(box, e, pad)) return false;
  }
  for (const lm of EXISTING_MAJOR_LANDMARKS) {
    if (aabbOverlap(box, lm, pad)) return false;
  }
  for (const f of FRONTIER_REGIONS) {
    if (aabbOverlap(box, f, pad)) return false;
  }
  return true;
}
