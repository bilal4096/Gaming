/**
 * Pure architectural placement & geometry layout helpers for Crestfall's
 * palazzi, district townhouses, rooftop belvedere terrace, and outskirt villas.
 * Kept free of Three.js/DOM dependencies so it can be unit-tested directly.
 */

export function computeRoofFeatureLayout({
  w,
  d,
  roofH,
  isGable,
  overhangW = 0.92,
  overhangD = 0.92,
  ridgeThickness = 0.52,
  gableRidgePad = 0.16,
  hipRidgePad = 0.3,
  finialOutset = 0.45,
}) {
  const ridgeAlongX = w >= d;
  const rw = w + overhangW;
  const rd = d + overhangD;
  const longDim = Math.max(w, d);
  const shortDim = Math.min(w, d);
  const longRoofDim = Math.max(rw, rd);

  const ridgeLength = isGable
    ? Math.max(0.8, longRoofDim - gableRidgePad)
    : Math.max(0.6, longDim - shortDim + hipRidgePad);

  const ridgeBox = ridgeAlongX
    ? { sx: ridgeLength, sz: ridgeThickness }
    : { sx: ridgeThickness, sz: ridgeLength };

  let finialOffsets;
  if (isGable) {
    const endDist = longDim / 2 + finialOutset;
    finialOffsets = ridgeAlongX
      ? [
          { x: -endDist, z: 0 },
          { x: endDist, z: 0 },
        ]
      : [
          { x: 0, z: -endDist },
          { x: 0, z: endDist },
        ];
  } else {
    const hipHalf = (longDim - shortDim) / 2;
    if (hipHalf < 0.35) {
      finialOffsets = [{ x: 0, z: 0 }];
    } else {
      finialOffsets = ridgeAlongX
        ? [
            { x: -hipHalf, z: 0 },
            { x: hipHalf, z: 0 },
          ]
        : [
            { x: 0, z: -hipHalf },
            { x: 0, z: hipHalf },
          ];
    }
  }

  return {
    ridgeAlongX,
    ridgeBox,
    ridgeLength,
    finialOffsets,
    frontSlopeAvailable: ridgeAlongX,
    ridgeYOffset: roofH,
  };
}

export function computeRoofSurfaceY({ w, d, roofH, isGable, cx, cz }) {
  const hw = Math.max(0.5, w / 2);
  const hd = Math.max(0.5, d / 2);
  const ridgeAlongX = w >= d;

  if (isGable) {
    const t = ridgeAlongX ? 1 - Math.abs(cz) / hd : 1 - Math.abs(cx) / hw;
    return roofH * Math.max(0, Math.min(1, t));
  }

  // Hip roof slope tapers from ridge endpoints toward both edges.
  const hipHalf = Math.abs(w - d) / 2;
  if (ridgeAlongX) {
    const tZ = 1 - Math.abs(cz) / hd;
    const tX =
      Math.abs(cx) <= hipHalf
        ? 1
        : 1 - (Math.abs(cx) - hipHalf) / Math.max(0.5, hw - hipHalf);
    return roofH * Math.max(0, Math.min(1, Math.min(tZ, tX)));
  }

  const tX = 1 - Math.abs(cx) / hw;
  const tZ =
    Math.abs(cz) <= hipHalf
      ? 1
      : 1 - (Math.abs(cz) - hipHalf) / Math.max(0.5, hd - hipHalf);
  return roofH * Math.max(0, Math.min(1, Math.min(tX, tZ)));
}

export function computeJettiedGroundFaceDepth(depth, jettied) {
  // Ground box has depth = (depth - 0.36) and center z = -0.18,
  // so its front face sits at z = depth / 2 - 0.36 = (depth - 0.72) / 2.
  return jettied ? depth - 0.72 : depth;
}

export function filterUpperWindowColumns(columns, bayWindowX, minClearance = 1.35) {
  if (bayWindowX === null || bayWindowX === undefined) return [...columns];
  return columns.filter((x) => Math.abs(x - bayWindowX) >= minClearance);
}

export function computeOutskirtVillaSlots(widths, jitters = [], minGap = 2.2) {
  if (!widths || widths.length === 0) return [];
  const positions = [0];
  for (let i = 1; i < widths.length; i++) {
    const prevHalf = widths[i - 1] / 2;
    const curHalf = widths[i] / 2;
    const extra = Math.max(0, jitters[i] ?? 0);
    positions.push(positions[i - 1] + prevHalf + curHalf + minGap + extra);
  }
  const totalSpanStart = positions[0] - widths[0] / 2;
  const totalSpanEnd = positions[positions.length - 1] + widths[widths.length - 1] / 2;
  const centerShift = (totalSpanStart + totalSpanEnd) / 2;
  return positions.map((p) => p - centerShift);
}

/**
 * Places vertical half-timber posts along outer house corners and strictly
 * between window columns so beams never cut across glazing or window trim.
 */
export function computeTimberPostXs(width, windowColumns = [], minWindowClearance = 0.72) {
  const edge = Math.max(0.4, width / 2 - 0.24);
  const posts = [-edge];
  for (let i = 0; i < windowColumns.length - 1; i++) {
    const mid = (windowColumns[i] + windowColumns[i + 1]) / 2;
    if (Math.abs(mid) >= edge - 0.35) continue;
    const clear = windowColumns.every((wx) => Math.abs(mid - wx) >= minWindowClearance);
    if (clear) posts.push(mid);
  }
  posts.push(edge);
  return posts;
}

/**
 * Detects any pair of axis-aligned buildings whose footprints overlap or come
 * closer than minGap meters.
 */
export function findPalazzoOverlaps(palazzi, minGap = 0) {
  const overlaps = [];
  for (let i = 0; i < palazzi.length; i++) {
    const a = palazzi[i];
    for (let j = i + 1; j < palazzi.length; j++) {
      const b = palazzi[j];
      const dx = Math.abs(a.x - b.x);
      const dz = Math.abs(a.z - b.z);
      const reqX = (a.w + b.w) / 2 + minGap;
      const reqZ = (a.d + b.d) / 2 + minGap;
      if (dx < reqX && dz < reqZ) {
        overlaps.push({ a, b, overlapX: reqX - dx, overlapZ: reqZ - dz });
      }
    }
  }
  return overlaps;
}

