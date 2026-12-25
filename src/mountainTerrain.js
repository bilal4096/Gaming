/**
 * Pure deterministic ridged-multifractal terrain noise and heightfield helpers
 * for Crestfall's displaced foothills and surrounding alpine mountain range.
 * Zero Three.js dependency so pure math can be unit-tested via node:test.
 */

export function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Deterministic fast 2D hash in [0, 1). */
export function hash2(ix, iz, seed = 0) {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed | 0, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/** Smooth 2D value noise in [0, 1]. */
export function valueNoise2D(x, z, seed = 0) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

/** Standard multi-octave FBM in [0, 1]. */
export function fbm2D(x, z, octaves = 4, seed = 0, lacunarity = 2.04, gain = 0.5) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2D(x * freq, z * freq, seed + i * 31) * amp;
    norm += amp;
    freq *= lacunarity;
    amp *= gain;
  }
  return norm > 0 ? sum / norm : 0;
}

/**
 * Musgrave-style ridged multifractal FBM with domain warping.
 * Produces sharp alpine arêtes, knife-edge spines, saddles, and gullies
 * rather than rounded sinusoidal hills. Returns values roughly in [0, 1].
 */
export function ridgedFbm2D(x, z, octaves = 6, seed = 11, lacunarity = 2.12, gain = 0.52) {
  // Subtle domain warp twists ridgelines organically like real fault geology.
  const wx = fbm2D(x * 0.65 + 17.3, z * 0.65 - 9.1, 2, seed + 101) - 0.5;
  const wz = fbm2D(x * 0.65 - 23.7, z * 0.65 + 13.4, 2, seed + 211) - 0.5;
  let px = x + wx * 0.72;
  let pz = z + wz * 0.72;

  let sum = 0;
  let freq = 1.0;
  let amp = 0.56;
  let weight = 1.0;
  let norm = 0;

  for (let i = 0; i < octaves; i++) {
    const n = valueNoise2D(px * freq, pz * freq, seed + i * 47);
    let signal = 1.0 - Math.abs(n * 2.0 - 1.0);
    // Sharpen ridge crests while keeping wide concave valleys/cirques.
    signal = signal * signal * (0.65 + 0.35 * signal);
    signal *= weight;
    weight = clamp(signal * 1.85, 0.16, 1.0);

    sum += signal * amp;
    norm += amp;
    // Slight per-octave rotation breaks axis-aligned noise artifacts.
    const rx = px * 0.866 - pz * 0.5;
    const rz = px * 0.5 + pz * 0.866;
    px = rx;
    pz = rz;
    freq *= lacunarity;
    amp *= gain;
  }
  return norm > 0 ? clamp(sum / norm, 0, 1.15) : 0;
}

/**
 * Signed angular distance between two angles in radians ([-PI, PI]).
 */
export function angleDelta(a, b) {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}

/**
 * Computes a smooth gap clearance factor in [0, 1] (0 = fully open gap, 1 = full terrain).
 */
export function computeAngularMask(angle, gaps = []) {
  let mask = 1;
  for (const g of gaps) {
    const d = Math.abs(angleDelta(angle, g.angle));
    const feather = g.feather ?? 0.16;
    const local = smoothstep(Math.max(0, g.width - feather * 0.35), g.width + feather, d);
    if (local < mask) mask = local;
  }
  return mask;
}

/**
 * Evaluates a displaced foothill / sub-alpine ridge cross-section.
 * Replaces the old 2-vertex flat sine-wave hill rings with genuine 3D
 * rocky shoulders, saddles, and sloped ridges.
 *
 * @param {number} x World X
 * @param {number} z World Z
 * @param {number} u Radial progress from inner foot (0) to outer backslope (1)
 * @param {number} angle Polar angle around the valley center
 * @param {object} spec Ring configuration
 */
export function sampleFoothillHeight(x, z, u, angle, spec) {
  const {
    base,
    amplitude,
    seed = 1,
    gaps = [],
    ridgeScale = 0.0042,
    crestPos = 0.62,
  } = spec;

  const mask = computeAngularMask(angle, gaps);
  if (mask <= 0.0001) return -3;

  // Asymmetric ridge cross-section: steeper dramatic inner cliff/slope facing the city,
  // slightly gentler forested outer backslope.
  const rise = smoothstep(0.0, crestPos, u);
  const fall = 1.0 - smoothstep(crestPos, 1.0, u) * 0.42;
  const profile = rise * fall;

  const ridged = ridgedFbm2D(x * ridgeScale, z * ridgeScale, 5, Math.round(seed * 17));
  const macro = fbm2D(x * ridgeScale * 0.42 + 4.1, z * ridgeScale * 0.42 - 7.3, 3, Math.round(seed * 29));
  const detail = ridgedFbm2D(x * ridgeScale * 2.8, z * ridgeScale * 2.8, 3, Math.round(seed * 53));

  // Subtle erosion gullies running down the radial slope toward the valley.
  const gully = valueNoise2D(Math.cos(angle) * 14 + u * 2.2, Math.sin(angle) * 14 + u * 2.2, Math.round(seed * 71));
  const carved = 1.0 - Math.pow(Math.abs(gully * 2 - 1), 1.25) * 0.24 * smoothstep(0.14, 0.82, u);

  // Crisp rocky ridge crests rising clearly above forested saddles.
  const heightRaw = (base * (0.28 + 0.72 * macro) + amplitude * (0.22 + Math.pow(ridged, 1.22) * 1.52 + detail * 0.24)) * carved;
  const h = -3 + (heightRaw + 3) * profile * mask;
  return h;
}

/**
 * Evaluates a continuous world-space alpine mountain amphitheater around Crestfall.
 * Keeps major valley corridors, Lumière (south), and Vanitas Region (east) cleanly open.
 *
 * @param {number} x World X
 * @param {number} z World Z
 * @param {number} r Distance from valley origin (0, -20)
 * @param {number} angle Polar angle around (0, -20)
 * @param {number} innerR Inner radius where foothills begin rising
 * @param {number} outerR Outer radius at the back of the range
 */
export function sampleAlpineHeight(x, z, r, angle, innerR = 720, outerR = 1780) {
  const u = clamp((r - innerR) / (outerR - innerR), 0, 1);

  // Envelope: rises steeply out of the valley mist to dramatic peaks near u=0.50,
  // tapering smoothly down at the far rim so atmospheric haze melts seamlessly.
  const rise = smoothstep(0.0, 0.50, u);
  const backSlope = 1.0 - smoothstep(0.72, 1.0, u) * 0.36;
  const envelope = Math.pow(rise, 0.94) * backSlope;

  // Keep slight gentle passes in the far south-east & east behind Vanitas / Lumière,
  // yet still frame them with dramatic distant alpine silhouettes further back.
  const vanitasPass =
    1.0 -
    smoothstep(185, 0, Math.hypot(x - 560, z - 32)) * 1.0;
  const lumierePass =
    1.0 -
    smoothstep(235, 0, Math.hypot(x + 15, z - 495)) * 1.0;
  const corridorFactor = clamp(Math.min(vanitasPass, lumierePass), 0, 1);

  // Band-limited multi-scale geological mountain synthesis (cleanly sampled by 288x32 ring):
  // 1) Broad tectonic massif clustering (forms real connected ranges with alpine passes).
  const massif = fbm2D(x * 0.00105 + 3.2, z * 0.00105 - 5.7, 3, 7);
  // 2) Primary sharp ridged multifractal spines (Dolomites / Alps silhouettes).
  const primaryRidge = ridgedFbm2D(x * 0.00155, z * 0.00155, 5, 19);
  // 3) Secondary rock buttresses & shoulder ribs (kept below Nyquist to avoid faceted spikes).
  const secondaryRidge = ridgedFbm2D(x * 0.0030 + 11.4, z * 0.0030 - 8.2, 3, 43);
  // 4) Gentle slope ribbing for sunlit/shadow breaks.
  const fineRibs = fbm2D(x * 0.0052 - 4.7, z * 0.0052 + 9.3, 2, 79);

  // North & NW vista behind Crestfall Citadel and High Chapel rises grandest (~220–295m).
  const northBias = 0.78 + 0.32 * smoothstep(-0.25, -1.0, Math.sin(angle));

  const ridgeShape =
    (0.16 + Math.pow(massif, 1.12) * 0.30) +
    Math.pow(primaryRidge, 1.14) * 0.88 +
    secondaryRidge * 0.22 +
    fineRibs * 0.08;

  const peakHeight = ridgeShape * 285 * northBias;
  const h = -6 + peakHeight * envelope * corridorFactor;
  return h;
}

/**
 * Generates deterministic high-altitude horn peak overrides along the horizon backdrop
 * so Crestfall's signature vista (looking North/NW over the High Chapel & Citadel)
 * has iconic Dolomite/Alpine silhouettes framed comfortably below the upper viewport edge.
 */
export const ALPINE_SPIRES = [
  { x: -860, z: -920, height: 245, radius: 460, seed: 11, stretchAngle: 0.4, stretchRatio: 1.48 },
  { x: -390, z: -1120, height: 295, radius: 520, seed: 23, stretchAngle: -0.25, stretchRatio: 1.56 },
  { x: 165, z: -1090, height: 270, radius: 490, seed: 37, stretchAngle: 0.18, stretchRatio: 1.52 },
  { x: 660, z: -930, height: 235, radius: 450, seed: 51, stretchAngle: -0.5, stretchRatio: 1.44 },
  { x: 1110, z: -430, height: 225, radius: 440, seed: 67, stretchAngle: 1.2, stretchRatio: 1.42 },
  { x: 1180, z: 230, height: 205, radius: 420, seed: 79, stretchAngle: 1.5, stretchRatio: 1.42 },
  { x: 870, z: 880, height: 195, radius: 430, seed: 91, stretchAngle: 0.9, stretchRatio: 1.42 },
  { x: 250, z: 1140, height: 190, radius: 440, seed: 103, stretchAngle: 0.1, stretchRatio: 1.46 },
  { x: -460, z: 1060, height: 215, radius: 450, seed: 119, stretchAngle: -0.3, stretchRatio: 1.44 },
  { x: -950, z: 680, height: 225, radius: 440, seed: 131, stretchAngle: -0.9, stretchRatio: 1.40 },
  { x: -1140, z: 110, height: 240, radius: 460, seed: 147, stretchAngle: 1.4, stretchRatio: 1.44 },
  { x: -1080, z: -470, height: 255, radius: 470, seed: 163, stretchAngle: 0.8, stretchRatio: 1.46 },
];
