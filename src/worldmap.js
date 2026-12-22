import { mulberry32, clamp } from './util.js';
import { RIVER, BRIDGE } from './scenery.js';
import { ridgeHeightAt, castleHeightAt, groundHeightAt } from './roads.js';
import { WEST_BRIDGE, vineyardHeightAt, abbeyHeightAt } from './expansion.js';
import { CITY_COURTYARDS } from './cityRules.js';
import {
  RAILWAY_LOOP_WAYPOINTS,
  RAILWAY_STATIONS,
  RAILWAY_BRIDGES,
  computeStationLayout,
} from './railwayRules.js';
import {
  SAMPLED_CHANNELS,
  QUARRY_BRIDGE,
  isInLinkedRiver,
} from './riverRules.js';
import {
  VANITAS_REGION,
  VANITAS_RIVER_POINTS,
  vanitasRegionHeightAt,
} from './vanitasRegionRules.js';

export const MAP_BOUNDS = { minX: -430, maxX: 760, minZ: -390, maxZ: 630 };

const BASE_W = 2400;
const BASE_H = 2057;

// Hero palazzi footprints from city.js so the city center matches 1:1.
const HERO_PALAZZI = [
  { x: -38, z: 26, w: 16, d: 13 },
  { x: -21, z: 25, w: 14, d: 14 },
  { x: -7, z: 26, w: 11, d: 13 },
  { x: 7, z: 26, w: 12, d: 13 },
  { x: 21, z: 25, w: 13, d: 14 },
  { x: 38, z: 26, w: 16, d: 13 },
  { x: -36, z: 6, w: 14, d: 16 },
  { x: -37, z: -13, w: 14, d: 14 },
  { x: -37, z: -31, w: 14, d: 13 },
  { x: 36, z: 8, w: 14, d: 18 },
  { x: 36, z: -13, w: 14, d: 14 },
  { x: 37, z: -31, w: 14, d: 13 },
  { x: -30, z: -35, w: 16, d: 14 },
  { x: -12, z: -35, w: 12, d: 13 },
  { x: 12, z: -35, w: 12, d: 13 },
  { x: 30, z: -35, w: 16, d: 14 },
];

const DISTRICT_X = [-124, -93, -62, -31, 0, 31, 62, 93, 124];
const DISTRICT_Z = [-88, -61, -34, -7, 20, 48, 75, 102];

const OUTSKIRT_CLUSTERS = [
  [-166, 26, 3, 0.3],
  [-153, -45, 2, -0.4],
  [160, 18, 3, 0.8],
  [151, -50, 2, 0.2],
  [-171, 96, 2, 1.1],
  [-102, 132, 2, -0.2],
  [0, 138, 3, 0.5],
  [103, 131, 2, 0.9],
  [171, 99, 2, -0.6],
];

const REGION_LABELS = [
  { text: 'CRESTFALL', x: 0, z: 4, size: 28, tracking: 0.3, style: 'title', angle: 0 },
  { text: 'THE PIAZZA', x: 0, z: -6, size: 12, tracking: 0.2, style: 'sub', angle: 0 },
  { text: 'THE CITADEL', x: -56, z: -199, size: 20, tracking: 0.22, style: 'region', angle: 0 },
  { text: 'RIVER ARNO', x: -124, z: -116, size: 15, tracking: 0.28, style: 'water', angle: 0.07 },
  { text: 'RIVER ARNO', x: 175, z: -112, size: 15, tracking: 0.28, style: 'water', angle: 0.04 },
  { text: 'WEST ARNO', x: -326, z: -16, size: 12, tracking: 0.22, style: 'water', angle: 0 },
  { text: 'SOUTH VALLEY ARNO', x: 15.5, z: 214, size: 12, tracking: 0.22, style: 'water', angle: 0 },
  { text: 'EAST ARNO', x: 382, z: 16, size: 12, tracking: 0.22, style: 'water', angle: 0 },
  { text: 'FROSTCREST STREAM', x: -358, z: -184, size: 10.5, tracking: 0.18, style: 'water', angle: 0 },
  { text: 'HIGHLAND STREAM', x: 254, z: -234, size: 10.5, tracking: 0.18, style: 'water', angle: 0 },
  { text: 'THE GREAT VIADUCT', x: 46, z: -102, size: 11, tracking: 0.16, style: 'sub', angle: 0 },
  { text: 'WEST CROSSING', x: -196, z: -100, size: 10, tracking: 0.15, style: 'sub', angle: 0 },
  { text: 'WHISPERING WOODS', x: -206, z: 78, size: 17, tracking: 0.2, style: 'region', angle: -0.06 },
  { text: 'SILVERFALL', x: 122, z: -182, size: 18, tracking: 0.22, style: 'region', angle: 0 },
  { text: 'SENTINEL RIDGE', x: 158, z: 198, size: 18, tracking: 0.22, style: 'region', angle: 0 },
  { text: 'PORT AURELIA', x: 292, z: -66, size: 20, tracking: 0.22, style: 'region', angle: 0 },
  { text: "VAL D'ORO", x: 304, z: 118, size: 19, tracking: 0.22, style: 'region', angle: 0 },
  { text: 'REDROCK QUARRY', x: -278, z: 274, size: 19, tracking: 0.2, style: 'region', angle: 0 },
  { text: 'FROSTCREST PASS', x: -282, z: -292, size: 19, tracking: 0.22, style: 'region', angle: 0 },
  { text: 'RUINED ABBEY', x: -282, z: -256, size: 11, tracking: 0.16, style: 'sub', angle: 0 },
  { text: 'SOUTH GATE', x: 15.5, z: 129, size: 11, tracking: 0.16, style: 'sub', angle: 0 },
  { text: 'HIGH CHAPEL', x: 0, z: -98, size: 11, tracking: 0.16, style: 'sub', angle: 0 },
  { text: 'FERRY', x: 88, z: -106, size: 10, tracking: 0.14, style: 'sub', angle: 0 },
  { text: 'CYPRESS COURT', x: -62, z: 48, size: 8, tracking: 0.14, style: 'sub', angle: 0 },
  { text: 'BLACKSMITH', x: 62, z: 48, size: 8, tracking: 0.14, style: 'sub', angle: 0 },
  { text: 'GOLDEN STAG', x: -31, z: 75, size: 8, tracking: 0.14, style: 'sub', angle: 0 },
  { text: 'BELL PLAZA', x: 62, z: -34, size: 8, tracking: 0.14, style: 'sub', angle: 0 },
  { text: 'RIVER WALK', x: -93, z: -88, size: 8, tracking: 0.14, style: 'sub', angle: 0 },
  { text: 'GUILD ARCADE', x: 0, z: 75, size: 8, tracking: 0.14, style: 'sub', angle: 0 },
  { text: 'BOTANICAL CLOISTER', x: -93, z: -7, size: 7.5, tracking: 0.12, style: 'sub', angle: 0 },
  { text: 'OBSERVATORY', x: 93, z: -61, size: 8, tracking: 0.14, style: 'sub', angle: 0 },
  { text: 'AMPHITHEATER', x: 93, z: 75, size: 8, tracking: 0.14, style: 'sub', angle: 0 },
  { text: 'MEDICI ORANGERIE', x: 206, z: -12, size: 8.5, tracking: 0.14, style: 'sub', angle: 0 },
  { text: 'ROYAL STABLES', x: -192, z: -24, size: 8.5, tracking: 0.14, style: 'sub', angle: 0 },
  { text: 'WHEAT FARM', x: -126, z: 191, size: 8.5, tracking: 0.14, style: 'sub', angle: 0 },
  { text: 'ROSE BELVEDERE', x: 80, z: 178, size: 8.5, tracking: 0.14, style: 'sub', angle: 0 },
  { text: 'NORTH TERRACE', x: 62, z: -226, size: 8.5, tracking: 0.14, style: 'sub', angle: 0 },
  { text: 'PILGRIMS CLOISTER', x: -164, z: -220, size: 8.5, tracking: 0.14, style: 'sub', angle: 0 },
  { text: 'TOURNAMENT ARENA', x: 16, z: 302, size: 8.5, tracking: 0.14, style: 'sub', angle: 0 },
  { text: 'BELVEDERE MANOR', x: -32, z: -324, size: 8.5, tracking: 0.14, style: 'sub', angle: 0 },
  { text: 'HIGHLAND BASTION', x: 312, z: -268, size: 8.5, tracking: 0.14, style: 'sub', angle: 0 },
  { text: 'LAVENDER FIELDS', x: -362, z: 36, size: 8.5, tracking: 0.14, style: 'sub', angle: 0 },
  { text: 'ARMILLARY PLAZA', x: 304, z: 274, size: 8.5, tracking: 0.14, style: 'sub', angle: 0 },
  { text: 'SHEPHERDS HAMLET', x: -158, z: 312, size: 8.5, tracking: 0.14, style: 'sub', angle: 0 },
  { text: 'SALOUM SANCTUM', x: 140, z: -312, size: 9, tracking: 0.15, style: 'sub', angle: 0 },
  { text: 'VANITAS PAVILION', x: -155, z: -310, size: 9, tracking: 0.15, style: 'sub', angle: 0 },
  { text: 'LUMIÈRE', x: 16, z: 488, size: 13.5, tracking: 0.22, style: 'city', angle: 0 },
  { text: 'VANITAS REGION', x: 560, z: 164, size: 16, tracking: 0.24, style: 'region', angle: 0 },
  { text: 'VANITAS CATHEDRAL', x: 600, z: -44, size: 9.5, tracking: 0.16, style: 'sub', angle: 0 },
  { text: "NOÉ'S ESTATE", x: 502, z: -26, size: 9, tracking: 0.15, style: 'sub', angle: 0 },
  { text: 'ROSE FIELDS', x: 466, z: 48, size: 9, tracking: 0.15, style: 'sub', angle: 0 },
  { text: 'ROYAL DISTRICT', x: 602, z: 18, size: 9, tracking: 0.15, style: 'sub', angle: 0 },
  { text: 'COUNTRYSIDE VILLAGE', x: 544, z: 90, size: 8.5, tracking: 0.14, style: 'sub', angle: 0 },
  { text: 'FORGOTTEN CHAPEL', x: 658, z: 106, size: 8.5, tracking: 0.14, style: 'sub', angle: 0 },
  ...RAILWAY_STATIONS.map((st) => {
    const layout = computeStationLayout(st);
    const labelSide = st.id === 'station-south-gate' ? -15.5 : 14;
    return {
      text: `${st.name.toUpperCase()}`,
      x: st.id === 'station-south-gate' ? st.x : layout.cx + layout.outX * labelSide,
      z: st.id === 'station-south-gate' ? st.z - labelSide : layout.cz + layout.outZ * labelSide,
      size: 8.5,
      tracking: 0.14,
      style: 'sub',
      angle: 0,
    };
  }),
];

export function projectToBase(x, z) {
  return {
    x: ((x - MAP_BOUNDS.minX) / (MAP_BOUNDS.maxX - MAP_BOUNDS.minX)) * BASE_W,
    y: ((z - MAP_BOUNDS.minZ) / (MAP_BOUNDS.maxZ - MAP_BOUNDS.minZ)) * BASE_H,
  };
}

export function unprojectFromBase(bx, by) {
  return {
    x: MAP_BOUNDS.minX + (bx / BASE_W) * (MAP_BOUNDS.maxX - MAP_BOUNDS.minX),
    z: MAP_BOUNDS.minZ + (by / BASE_H) * (MAP_BOUNDS.maxZ - MAP_BOUNDS.minZ),
  };
}

export function terrainElevationAt(x, z) {
  let y = Math.max(
    ridgeHeightAt(x, z),
    vineyardHeightAt(x, z),
    abbeyHeightAt(x, z),
    vanitasRegionHeightAt(x, z),
    castleHeightAt(x, z) ?? 0,
  );
  // Subtle valley rim foothills beyond r ~ 340m (with river valley notch E/W).
  const dx = x;
  const dz = z + 20;
  const r = Math.hypot(dx, dz);
  if (r > 340) {
    const a = Math.atan2(dz, dx);
    const notch = Math.exp(-Math.pow(Math.atan2(Math.sin(a + 0.35), Math.cos(a + 0.35)) / 0.38, 2));
    const rim = clamp((r - 340) / 96, 0, 1);
    const wave =
      0.65 +
      0.22 * Math.sin(a * 5 + 1.1) +
      0.14 * Math.cos(a * 9 - 0.7);
    const foothill = rim * rim * (3 - 2 * rim) * 20 * wave * (1 - notch * 0.85);
    y = Math.max(y, foothill);
  }
  // Silverfall rocky amphitheater rise.
  const sd = Math.hypot(x - 122, z + 174);
  if (sd < 44) {
    const t = 1 - sd / 44;
    y = Math.max(y, 16 * t * t * (3 - 2 * t));
  }
  // Redrock Quarry tiered canyon cliffs.
  const qd = Math.hypot(x + 308, z - 266);
  if (qd < 42) {
    const t = 1 - qd / 42;
    y = Math.max(y, 14 * t * t * (3 - 2 * t));
  }
  return y;
}

/**
 * Generates an RDR2-inspired layered parchment atlas cache once at startup.
 */
export function buildRdr2AtlasCache(routes = []) {
  const layers = {
    parchment: createLayerCanvas(),
    contours: createLayerCanvas(),
    features: createLayerCanvas(),
    roads: createLayerCanvas(),
    labels: createLayerCanvas(),
  };

  paintParchmentBase(layers.parchment.getContext('2d'));
  paintContoursAndRelief(layers.contours.getContext('2d'));
  paintFeatures(layers.features.getContext('2d'));
  paintRoads(layers.roads.getContext('2d'), routes);
  paintLabelsAndFrame(layers.labels.getContext('2d'));

  // Composite cache combinations so runtime redraws are a single blit.
  const fullComposite = createLayerCanvas();
  function rebuildComposite(opts) {
    const ctx = fullComposite.getContext('2d');
    ctx.clearRect(0, 0, BASE_W, BASE_H);
    ctx.drawImage(layers.parchment, 0, 0);
    if (opts.contours) ctx.drawImage(layers.contours, 0, 0);
    ctx.drawImage(layers.features, 0, 0);
    if (opts.roads) ctx.drawImage(layers.roads, 0, 0);
    ctx.drawImage(layers.labels, 0, 0);
    return fullComposite;
  }

  return {
    width: BASE_W,
    height: BASE_H,
    layers,
    getComposite(opts = { contours: true, roads: true }) {
      return rebuildComposite(opts);
    },
  };
}

function createLayerCanvas() {
  const c = document.createElement('canvas');
  c.width = BASE_W;
  c.height = BASE_H;
  return c;
}

function paintParchmentBase(ctx) {
  const rng = mulberry32(0x1899);

  // Warm RDR2 survey paper gradient.
  const baseGrad = ctx.createRadialGradient(
    BASE_W * 0.5,
    BASE_H * 0.48,
    BASE_W * 0.08,
    BASE_W * 0.5,
    BASE_H * 0.5,
    BASE_W * 0.72,
  );
  baseGrad.addColorStop(0, '#e3d0a8');
  baseGrad.addColorStop(0.56, '#d3ba8a');
  baseGrad.addColorStop(0.84, '#bc9d6a');
  baseGrad.addColorStop(1, '#98794b');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, BASE_W, BASE_H);

  // Aged sepia blotches / watercolor foxing.
  for (let i = 0; i < 42; i++) {
    const x = rng() * BASE_W;
    const y = rng() * BASE_H;
    const r = 80 + rng() * 240;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const dark = rng() < 0.55;
    g.addColorStop(0, dark ? 'rgba(130, 96, 54, 0.065)' : 'rgba(246, 233, 202, 0.08)');
    g.addColorStop(1, 'rgba(130, 96, 54, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle folded crease lines (classic folded frontier map).
  ctx.save();
  ctx.strokeStyle = 'rgba(92, 66, 38, 0.08)';
  ctx.lineWidth = 2;
  for (const fx of [BASE_W * 0.33, BASE_W * 0.67]) {
    ctx.beginPath();
    ctx.moveTo(fx, 0);
    ctx.lineTo(fx, BASE_H);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(0, BASE_H * 0.5);
  ctx.lineTo(BASE_W, BASE_H * 0.5);
  ctx.stroke();
  ctx.restore();

  // Paper fiber speckles.
  for (let i = 0; i < 4800; i++) {
    const x = rng() * BASE_W;
    const y = rng() * BASE_H;
    const len = 1 + rng() * 4;
    const a = rng() * Math.PI;
    ctx.strokeStyle = rng() < 0.5 ? 'rgba(94, 68, 39, 0.055)' : 'rgba(252, 241, 214, 0.07)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    ctx.stroke();
  }

  // Fine copperplate survey grid.
  ctx.strokeStyle = 'rgba(104, 77, 46, 0.11)';
  ctx.lineWidth = 1;
  for (let x = -400; x <= 400; x += 80) {
    const p = projectToBase(x, 0);
    ctx.beginPath();
    ctx.moveTo(p.x, 38);
    ctx.lineTo(p.x, BASE_H - 38);
    ctx.stroke();
  }
  for (let z = -360; z <= 360; z += 80) {
    const p = projectToBase(0, z);
    ctx.beginPath();
    ctx.moveTo(38, p.y);
    ctx.lineTo(BASE_W - 38, p.y);
    ctx.stroke();
  }

  // Warm burnt edge vignette.
  const vig = ctx.createRadialGradient(
    BASE_W * 0.5,
    BASE_H * 0.5,
    BASE_W * 0.34,
    BASE_W * 0.5,
    BASE_H * 0.5,
    BASE_W * 0.68,
  );
  vig.addColorStop(0, 'rgba(35, 22, 11, 0)');
  vig.addColorStop(1, 'rgba(38, 24, 12, 0.36)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, BASE_W, BASE_H);
}

function paintContoursAndRelief(ctx) {
  const cols = 152;
  const rows = 132;
  const grid = new Float32Array((cols + 1) * (rows + 1));

  for (let r = 0; r <= rows; r++) {
    const z = MAP_BOUNDS.minZ + (r / rows) * (MAP_BOUNDS.maxZ - MAP_BOUNDS.minZ);
    for (let c = 0; c <= cols; c++) {
      const x = MAP_BOUNDS.minX + (c / cols) * (MAP_BOUNDS.maxX - MAP_BOUNDS.minX);
      grid[r * (cols + 1) + c] = terrainElevationAt(x, z);
    }
  }

  // Subtle NW directional hillshade wash for topographic depth.
  const cellW = BASE_W / cols;
  const cellH = BASE_H / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const h0 = grid[r * (cols + 1) + c];
      const hx = grid[r * (cols + 1) + (c + 1)];
      const hz = grid[(r + 1) * (cols + 1) + c];
      const slopeX = hx - h0;
      const slopeZ = hz - h0;
      const mag = Math.hypot(slopeX, slopeZ);
      if (mag < 0.08) continue;
      // NW light vector (-0.7, -0.7).
      const shade = (-slopeX - slopeZ) * 0.5;
      if (shade > 0.04) {
        ctx.fillStyle = `rgba(252, 239, 208, ${clamp(shade * 0.075, 0, 0.16)})`;
        ctx.fillRect(c * cellW, r * cellH, cellW + 1, cellH + 1);
      } else if (shade < -0.04) {
        ctx.fillStyle = `rgba(74, 49, 24, ${clamp(-shade * 0.085, 0, 0.22)})`;
        ctx.fillRect(c * cellW, r * cellH, cellW + 1, cellH + 1);
      }
    }
  }

  // Marching-squares contour lines every 2.2m, with bold index lines every 6.6m.
  const levels = [];
  for (let lv = 1.6; lv <= 23.8; lv += 2.2) levels.push(lv);

  levels.forEach((level, idx) => {
    const major = idx % 3 === 0;
    ctx.strokeStyle = major ? 'rgba(84, 56, 30, 0.44)' : 'rgba(110, 79, 46, 0.25)';
    ctx.lineWidth = major ? 1.55 : 0.95;
    ctx.beginPath();

    for (let r = 0; r < rows; r++) {
      const y0 = r * cellH;
      const y1 = (r + 1) * cellH;
      for (let c = 0; c < cols; c++) {
        const x0 = c * cellW;
        const x1 = (c + 1) * cellW;
        const v0 = grid[r * (cols + 1) + c];
        const v1 = grid[r * (cols + 1) + c + 1];
        const v2 = grid[(r + 1) * (cols + 1) + c + 1];
        const v3 = grid[(r + 1) * (cols + 1) + c];

        let mask = 0;
        if (v0 >= level) mask |= 8;
        if (v1 >= level) mask |= 4;
        if (v2 >= level) mask |= 2;
        if (v3 >= level) mask |= 1;
        if (mask === 0 || mask === 15) continue;

        const interp = (a, b, va, vb) => {
          const d = vb - va;
          if (Math.abs(d) < 1e-5) return (a + b) * 0.5;
          return a + ((level - va) / d) * (b - a);
        };

        const top = [interp(x0, x1, v0, v1), y0];
        const right = [x1, interp(y0, y1, v1, v2)];
        const bottom = [interp(x0, x1, v3, v2), y1];
        const left = [x0, interp(y0, y1, v0, v3)];

        const segs = [];
        switch (mask) {
          case 1: case 14: segs.push([left, bottom]); break;
          case 2: case 13: segs.push([bottom, right]); break;
          case 3: case 12: segs.push([left, right]); break;
          case 4: case 11: segs.push([top, right]); break;
          case 5: segs.push([left, top], [bottom, right]); break;
          case 6: case 9: segs.push([top, bottom]); break;
          case 7: case 8: segs.push([left, top]); break;
          case 10: segs.push([left, bottom], [top, right]); break;
        }
        for (const [a, b] of segs) {
          ctx.moveTo(a[0], a[1]);
          ctx.lineTo(b[0], b[1]);
        }
      }
    }
    ctx.stroke();
  });
}

function paintFeatures(ctx) {
  const rng = mulberry32(0x4f7a);
  const scaleX = BASE_W / (MAP_BOUNDS.maxX - MAP_BOUNDS.minX);
  const scaleZ = BASE_H / (MAP_BOUNDS.maxZ - MAP_BOUNDS.minZ);

  // 1. City stone apron & Piazza highlight.
  const cityTopLeft = projectToBase(-148, -108);
  const cityBotRight = projectToBase(148, 120.5);
  ctx.fillStyle = 'rgba(232, 214, 174, 0.34)';
  ctx.fillRect(
    cityTopLeft.x,
    cityTopLeft.y,
    cityBotRight.x - cityTopLeft.x,
    cityBotRight.y - cityTopLeft.y,
  );

  const pz0 = projectToBase(-29, -28);
  const pz1 = projectToBase(29, 20);
  ctx.fillStyle = 'rgba(244, 228, 190, 0.48)';
  ctx.fillRect(pz0.x, pz0.y, pz1.x - pz0.x, pz1.y - pz0.y);
  ctx.strokeStyle = 'rgba(72, 50, 28, 0.45)';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(pz0.x, pz0.y, pz1.x - pz0.x, pz1.y - pz0.y);

  // Piazza fountain circle.
  const fnt = projectToBase(-8, -10);
  ctx.beginPath();
  ctx.arc(fnt.x, fnt.y, 5.5 * scaleX, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(116, 146, 138, 0.55)';
  ctx.fill();
  ctx.strokeStyle = '#3f2d1b';
  ctx.lineWidth = 1.3;
  ctx.stroke();

  // 2. Main River Arno, Silverfall pool & linked regional channels
  // Pass A: Unified dark sepia ink casings so river confluences join without internal ink seams.
  const riverPath = new Path2D();
  const topBank = [];
  const botBank = [];
  for (let x = MAP_BOUNDS.minX - 6; x <= MAP_BOUNDS.maxX + 6; x += 6) {
    const cz = RIVER.centerZ(x);
    topBank.push(projectToBase(x, cz - RIVER.halfWidth));
    botBank.push(projectToBase(x, cz + RIVER.halfWidth));
  }
  riverPath.moveTo(topBank[0].x, topBank[0].y);
  for (let i = 1; i < topBank.length; i++) riverPath.lineTo(topBank[i].x, topBank[i].y);
  for (let i = botBank.length - 1; i >= 0; i--) riverPath.lineTo(botBank[i].x, botBank[i].y);
  riverPath.closePath();

  const channelProjected = SAMPLED_CHANNELS.map((ch) => ({
    channel: ch,
    widthPx: Math.max(5.5, ch.halfWidth * 2 * scaleX),
    pts: ch.samples.map((s) => projectToBase(s.x, s.z)),
  }));

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Ink outer banks on linked channels
  ctx.strokeStyle = 'rgba(54, 42, 29, 0.78)';
  for (const item of channelProjected) {
    ctx.lineWidth = item.widthPx + 3.2;
    ctx.beginPath();
    item.pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.stroke();
  }

  // Ink outer banks on Main River Arno
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  topBank.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.stroke();
  ctx.beginPath();
  botBank.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.stroke();

  // Pass B: Copperplate muted teal water fill across all channels & Main River Arno
  ctx.strokeStyle = '#6f8e86';
  for (const item of channelProjected) {
    ctx.lineWidth = item.widthPx;
    ctx.beginPath();
    item.pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.stroke();
  }

  ctx.fillStyle = '#6f8e86';
  ctx.fill(riverPath);

  const sf = projectToBase(118, -156);
  ctx.beginPath();
  ctx.ellipse(sf.x, sf.y, 16 * scaleX, 11 * scaleZ, 0.15, 0, Math.PI * 2);
  ctx.fill();

  // Delicate center current gleam on linked channels
  ctx.strokeStyle = 'rgba(235, 224, 196, 0.32)';
  for (const item of channelProjected) {
    ctx.lineWidth = Math.max(1.2, item.widthPx * 0.24);
    ctx.beginPath();
    item.pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.stroke();
  }

  // Whispering Woods brook meandering west.
  ctx.strokeStyle = 'rgba(92, 124, 116, 0.72)';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  const brookPts = [[-194, 30], [-201, 40], [-207, 50], [-212, 62], [-220, 78], [-230, 96]];
  brookPts.forEach(([bx, bz], idx) => {
    const p = projectToBase(bx, bz);
    if (idx === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.stroke();

  // Copperplate inner shoreline ripples clipped to Main River Arno.
  ctx.save();
  ctx.clip(riverPath);
  ctx.strokeStyle = 'rgba(235, 224, 196, 0.4)';
  ctx.lineWidth = 1;
  for (const inset of [3, 6.5]) {
    ctx.beginPath();
    for (let x = MAP_BOUNDS.minX; x <= MAP_BOUNDS.maxX; x += 8) {
      const p = projectToBase(x, RIVER.centerZ(x) - RIVER.halfWidth + inset);
      if (x === MAP_BOUNDS.minX) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
    ctx.beginPath();
    for (let x = MAP_BOUNDS.minX; x <= MAP_BOUNDS.maxX; x += 8) {
      const p = projectToBase(x, RIVER.centerZ(x) + RIVER.halfWidth - inset);
      if (x === MAP_BOUNDS.minX) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
  }
  ctx.restore();
  ctx.restore();

  // Silverfall cascade hatch strokes.
  ctx.strokeStyle = 'rgba(244, 232, 206, 0.85)';
  ctx.lineWidth = 1.6;
  for (let i = -2; i <= 2; i++) {
    const p0 = projectToBase(118 + i * 2.4, -172);
    const p1 = projectToBase(118 + i * 2.4, -158);
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.stroke();
  }

  // 3. Woodlands (inked conifers in Whispering Woods, Sentinel Ridge, Silverfall).
  const drawInkTree = (wx, wz, s = 1) => {
    const p = projectToBase(wx, wz);
    const h = 11 * s;
    const w = 6.5 * s;
    ctx.fillStyle = 'rgba(90, 102, 66, 0.34)';
    ctx.beginPath();
    ctx.arc(p.x, p.y - h * 0.2, w * 0.75, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(56, 48, 30, 0.62)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - h);
    ctx.lineTo(p.x - w * 0.6, p.y);
    ctx.lineTo(p.x + w * 0.6, p.y);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x, p.y + 2.5 * s);
    ctx.stroke();
  };

  for (let i = 0; i < 110; i++) {
    const wx = -250 + rng() * 96;
    const wz = 18 + rng() * 130;
    if (Math.hypot(wx + 206, wz - 52) < 6) continue;
    drawInkTree(wx, wz, 0.75 + rng() * 0.55);
  }
  for (let i = 0; i < 36; i++) {
    const a = rng() * Math.PI * 2;
    const d = 20 + rng() * 28;
    drawInkTree(158 + Math.cos(a) * d, 178 + Math.sin(a) * d, 0.7 + rng() * 0.45);
  }
  for (let i = 0; i < 24; i++) {
    const a = rng() * Math.PI * 2;
    const d = 14 + rng() * 24;
    const wx = 118 + Math.cos(a) * d;
    const wz = -159 + Math.sin(a) * d;
    if (wz > RIVER.centerZ(wx) - RIVER.halfWidth - 2) continue;
    drawInkTree(wx, wz, 0.72 + rng() * 0.45);
  }

  // 4. City District Blocks & Hero Palazzi (authentic RDR2 inked footprints).
  const drawFootprint = (cx, cz, w, d, rot = 0, shade = 0.25) => {
    const p = projectToBase(cx, cz);
    const pw = w * scaleX;
    const pd = d * scaleZ;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(rot);
    ctx.fillStyle = `rgba(104, 77, 46, ${shade})`;
    ctx.fillRect(-pw / 2, -pd / 2, pw, pd);
    ctx.strokeStyle = 'rgba(54, 37, 21, 0.72)';
    ctx.lineWidth = 1.25;
    ctx.strokeRect(-pw / 2, -pd / 2, pw, pd);
    ctx.restore();
  };

  const mapCourtyards = new Map(CITY_COURTYARDS.map((c) => [c.key, c.kind]));
  for (const z of DISTRICT_Z) {
    const south = z >= 48;
    for (const x of DISTRICT_X) {
      if (!south && Math.abs(x) < 49) continue;
      const courtKind = mapCourtyards.get(`${x},${z}`);
      if (courtKind) {
        const p = projectToBase(x, z);
        const pw = 22.8 * scaleX;
        const pd = 18.6 * scaleZ;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.fillStyle = 'rgba(205, 181, 134, 0.25)';
        ctx.fillRect(-pw / 2, -pd / 2, pw, pd);
        ctx.strokeStyle = 'rgba(110, 78, 42, 0.55)';
        ctx.lineWidth = 1.1;
        ctx.strokeRect(-pw / 2, -pd / 2, pw, pd);

        if (courtKind === 'guild_arcade') {
          ctx.fillStyle = 'rgba(92, 65, 38, 0.34)';
          ctx.fillRect(-9.2 * scaleX, -6.8 * scaleZ, 18.4 * scaleX, 13.6 * scaleZ);
          ctx.strokeStyle = '#362413';
          ctx.strokeRect(-9.2 * scaleX, -6.8 * scaleZ, 18.4 * scaleX, 13.6 * scaleZ);
          ctx.strokeRect(-2.0 * scaleX, -2.0 * scaleZ, 4.0 * scaleX, 4.0 * scaleZ);
        } else if (courtKind === 'botanical_cloister') {
          ctx.beginPath();
          ctx.arc(0, 0, 4.2 * scaleX, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(116, 146, 138, 0.42)';
          ctx.fill();
          ctx.strokeStyle = '#362413';
          ctx.stroke();
        } else if (courtKind === 'astronomers_court') {
          ctx.beginPath();
          ctx.arc(3.2 * scaleX, -3.6 * scaleZ, 3.5 * scaleX, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(84, 118, 108, 0.5)';
          ctx.fill();
          ctx.strokeStyle = '#362413';
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(-2.2 * scaleX, 2.2 * scaleZ, 2.2 * scaleX, 0, Math.PI * 2);
          ctx.stroke();
        } else if (courtKind === 'amphitheater') {
          ctx.fillStyle = 'rgba(92, 65, 38, 0.44)';
          ctx.fillRect(-6.5 * scaleX, -6.8 * scaleZ, 13.0 * scaleX, 3.6 * scaleZ);
          ctx.strokeStyle = '#362413';
          ctx.strokeRect(-6.5 * scaleX, -6.8 * scaleZ, 13.0 * scaleX, 3.6 * scaleZ);
          for (const tr of [5.8, 7.6]) {
            ctx.beginPath();
            ctx.arc(0, -1.5 * scaleZ, tr * scaleX, Math.PI * 0.1, Math.PI * 0.9);
            ctx.stroke();
          }
        }
        ctx.restore();
        continue;
      }
      // Widened street layout matching district.js (21.8 x 17.6 with 3.2m alley seam)
      const blockW = 21.4;
      const rowD = 7.1;
      drawFootprint(x, z - 5.2, blockW, rowD, 0, 0.24);
      drawFootprint(x, z + 5.2, blockW, rowD, 0, 0.24);
    }
  }

  for (const pal of HERO_PALAZZI) {
    drawFootprint(pal.x, pal.z, pal.w, pal.d, 0, 0.34);
  }

  for (const [cx, cz, count, rot] of OUTSKIRT_CLUSTERS) {
    for (let i = 0; i < count; i++) {
      const ox = (i - (count - 1) / 2) * 9.4;
      const wx = cx + Math.cos(rot) * ox;
      const wz = cz - Math.sin(rot) * ox;
      drawFootprint(wx, wz, 7.6, 6.2, -rot, 0.28);
    }
  }

  // 5. Major Landmarks (High Chapel, Bell Spire, Chapter House, Citadel, Viaduct).
  // High Chapel (0, -84)
  drawFootprint(0, -84, 32, 18, 0, 0.42);
  drawFootprint(0, -84, 14, 24, 0, 0.36);

  // Chapter House (24, -60) octagonal plan.
  const ch = projectToBase(24, -60);
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const vx = ch.x + Math.cos(a) * 8.2 * scaleX;
    const vy = ch.y + Math.sin(a) * 8.2 * scaleZ;
    if (i === 0) ctx.moveTo(vx, vy);
    else ctx.lineTo(vx, vy);
  }
  ctx.closePath();
  ctx.fillStyle = 'rgba(92, 65, 38, 0.42)';
  ctx.fill();
  ctx.strokeStyle = '#362413';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Bell Spire (-22, -55 approx)
  drawFootprint(-20, -56, 7.5, 7.5, 0, 0.44);

  // The Citadel (-56, -176) keep & bastions.
  drawFootprint(-56, -176, 26, 22, 0, 0.44);
  drawFootprint(-56, -176, 14, 30, 0, 0.38);
  for (const [dx, dz] of [[-13, -11], [13, -11], [-13, 11], [13, 11]]) {
    const tp = projectToBase(-56 + dx, -176 + dz);
    ctx.beginPath();
    ctx.arc(tp.x, tp.y, 3.6 * scaleX, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(72, 50, 28, 0.56)';
    ctx.fill();
    ctx.strokeStyle = '#332211';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  // Citadel stair approach.
  const st0 = projectToBase(-56, -154);
  const st1 = projectToBase(-56, -141);
  ctx.strokeStyle = 'rgba(62, 42, 23, 0.72)';
  ctx.lineWidth = 4.6;
  ctx.beginPath();
  ctx.moveTo(st0.x, st0.y);
  ctx.lineTo(st1.x, st1.y);
  ctx.stroke();

  // City Wall & Bastions.
  const WZ = 120.5;
  const WX = 148;
  ctx.strokeStyle = '#392716';
  ctx.lineWidth = 3.2;
  const wallSegments = [
    [[-WX, WZ], [-19.5, WZ]],
    [[-11.5, WZ], [11.5, WZ]],
    [[19.5, WZ], [WX, WZ]],
    [[-WX, -108], [-WX, 57.5]],
    [[-WX, 65.5], [-WX, WZ]],
    [[WX, -108], [WX, 57.5]],
    [[WX, 65.5], [WX, WZ]],
  ];
  for (const [[x0, z0], [x1, z1]] of wallSegments) {
    const p0 = projectToBase(x0, z0);
    const p1 = projectToBase(x1, z1);
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.stroke();
  }
  for (const [bx, bz] of [
    [-WX, WZ], [WX, WZ], [-WX, -108], [WX, -108],
    [-WX, 20], [WX, 20], [-WX, 90], [WX, 90],
  ]) {
    drawFootprint(bx, bz, 4.8, 4.8, 0, 0.58);
  }
  // Inner wooden wall-walk galleries & corner access ramps
  ctx.save();
  ctx.strokeStyle = 'rgba(110, 72, 34, 0.72)';
  ctx.lineWidth = 1.8;
  for (const gx of [-143.8, 143.8]) {
    const g0 = projectToBase(gx, -102);
    const g1 = projectToBase(gx, 119.5);
    ctx.beginPath();
    ctx.moveTo(g0.x, g0.y);
    ctx.lineTo(g1.x, g1.y);
    ctx.stroke();
  }
  ctx.restore();

  // Incline lift rail track (-72,-136 -> -66,-156).
  const il0 = projectToBase(-72, -136);
  const il1 = projectToBase(-66, -156);
  ctx.save();
  ctx.strokeStyle = '#3b2817';
  ctx.lineWidth = 2;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(il0.x, il0.y);
  ctx.lineTo(il1.x, il1.y);
  ctx.stroke();
  ctx.restore();

  // River ferry piers & crossing dash at x=88.
  const fs = projectToBase(88, RIVER.centerZ(88) + RIVER.halfWidth + 2);
  const fn = projectToBase(88, RIVER.centerZ(88) - RIVER.halfWidth - 2);
  ctx.save();
  ctx.strokeStyle = '#402c19';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([3, 4]);
  ctx.beginPath();
  ctx.moveTo(fs.x, fs.y);
  ctx.lineTo(fn.x, fn.y);
  ctx.stroke();
  ctx.restore();

  // Sentinel Ridge summit beacon cross mark.
  const sr = projectToBase(158, 174);
  ctx.strokeStyle = '#3b2817';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(sr.x, sr.y, 5, 0, Math.PI * 2);
  ctx.stroke();

  // 6. Expanded Frontier Regions (Port Aurelia, Val d'Oro, Redrock Quarry, Frostcrest Abbey).
  // Port Aurelia quay, pier, galleon, warehouses & lighthouse
  drawFootprint(291, -93, 94, 24, 0, 0.2);
  drawFootprint(289, -107, 30, 18, 0, 0.34);
  drawFootprint(258, -83, 16, 11, 0, 0.38);
  drawFootprint(311, -83, 15, 10.5, 0, 0.38);
  drawFootprint(290, -122, 20, 5.5, -0.06, 0.48); // Galleon hull
  const lhp = projectToBase(332, -102);
  ctx.beginPath();
  ctx.arc(lhp.x, lhp.y, 4.8 * scaleX, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(72, 50, 28, 0.54)';
  ctx.fill();
  ctx.strokeStyle = '#332211';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Val d'Oro vineyard trellises, farmhouse & windmill
  ctx.strokeStyle = 'rgba(76, 86, 48, 0.58)';
  ctx.lineWidth = 1.5;
  for (const [x0, x1, rz] of [
    [254, 294, 34], [254, 294, 40], [254, 294, 46], [254, 286, 52],
    [262, 318, 92], [262, 318, 98], [266, 322, 104],
  ]) {
    const p0 = projectToBase(x0, rz);
    const p1 = projectToBase(x1, rz);
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.stroke();
  }
  drawFootprint(276, 78, 11.5, 8.2, -0.35, 0.36);
  const wmp = projectToBase(304, 68);
  ctx.beginPath();
  ctx.arc(wmp.x, wmp.y, 4.4 * scaleX, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(92, 65, 38, 0.5)';
  ctx.fill();
  ctx.strokeStyle = '#362413';
  ctx.stroke();

  // South Valley Riverside Pier stone landing south of South Gate Depot
  drawFootprint(15.5, 191.2, 7.2, 3.2, 0, 0.36);

  // Redrock Quarry sawmill & woods (skipping water channels)
  drawFootprint(-254, 224, 10.5, 7.6, 0, 0.4);
  for (let i = 0; i < 18; i++) {
    const a = rng() * Math.PI * 2;
    const d = 14 + rng() * 34;
    const tx = -268 + Math.cos(a) * d;
    const tz = 236 + Math.sin(a) * d;
    if (isInLinkedRiver(tx, tz, 4.5)) continue;
    drawInkTree(tx, tz, 0.7 + rng() * 0.4);
  }

  // Frostcrest Ruined Abbey & alpine pines
  drawFootprint(-282, -256, 20, 28, 0, 0.36);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const d = 28 + rng() * 22;
    const tx = -282 + Math.cos(a) * d;
    const tz = -256 + Math.sin(a) * d;
    if (isInLinkedRiver(tx, tz, 4.5)) continue;
    drawInkTree(tx, tz, 0.8 + rng() * 0.45);
  }

  // Outer Frontier Districts (Tournament Arena, Belvedere Manor, Highland Bastion, Lavender Fields, Armillary Plaza, Shepherds Hamlet)
  const arenaP = projectToBase(16, 302);
  ctx.beginPath();
  ctx.ellipse(arenaP.x, arenaP.y, 26 * scaleX, 18 * scaleZ, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(196, 170, 122, 0.34)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(54, 37, 21, 0.68)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  drawFootprint(-32, -324, 18, 12, 0, 0.38); // Belvedere Manor villa
  drawFootprint(312, -268, 22, 20, 0, 0.32); // Highland Bastion courtyard
  drawFootprint(-362, 18, 10, 8, 0, 0.36);   // Lavender farm cottage
  const armP = projectToBase(304, 274);
  ctx.beginPath();
  ctx.arc(armP.x, armP.y, 16 * scaleX, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(220, 198, 152, 0.36)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(54, 37, 21, 0.68)';
  ctx.stroke();
  drawFootprint(-158, 305, 10, 7, 0, 0.34);  // Shepherds Hamlet cottage
  drawFootprint(-144, 305, 8.5, 6.5, 0, 0.3); // Hay barn

  // Saloum Arcane Sanctum octagonal marble plaza & inner rune ring
  const salP = projectToBase(140, -312);
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const vx = salP.x + Math.cos(a) * 20 * scaleX;
    const vy = salP.y + Math.sin(a) * 20 * scaleZ;
    if (i === 0) ctx.moveTo(vx, vy);
    else ctx.lineTo(vx, vy);
  }
  ctx.closePath();
  ctx.fillStyle = 'rgba(72, 112, 156, 0.28)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(42, 62, 92, 0.78)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(salP.x, salP.y, 11 * scaleX, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(176, 134, 48, 0.8)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Vanitas Clockwork Pavilion octagonal slate plaza & brass gear ring
  const vanP = projectToBase(-155, -310);
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const vx = vanP.x + Math.cos(a) * 19 * scaleX;
    const vy = vanP.y + Math.sin(a) * 19 * scaleZ;
    if (i === 0) ctx.moveTo(vx, vy);
    else ctx.lineTo(vx, vy);
  }
  ctx.closePath();
  ctx.fillStyle = 'rgba(38, 52, 92, 0.34)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(202, 162, 74, 0.82)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(vanP.x, vanP.y, 11 * scaleX, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(90, 178, 255, 0.82)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Lumière Grand Capital (296×228m — matching Crestfall main city footprint!)
  const lumTL = projectToBase(16 - 148, 488 - 114);
  const lumBR = projectToBase(16 + 148, 488 + 114);
  ctx.fillStyle = 'rgba(226, 208, 178, 0.44)';
  ctx.fillRect(lumTL.x, lumTL.y, lumBR.x - lumTL.x, lumBR.y - lumTL.y);
  ctx.strokeStyle = 'rgba(56, 68, 102, 0.78)';
  ctx.lineWidth = 1.8;
  ctx.strokeRect(lumTL.x, lumTL.y, lumBR.x - lumTL.x, lumBR.y - lumTL.y);
  // Emerald Grand Canal sweeping east-west across the entire city
  const canTL = projectToBase(16 - 139, 488 - 13);
  const canBR = projectToBase(16 + 139, 488 + 13);
  ctx.fillStyle = 'rgba(72, 132, 114, 0.78)';
  ctx.fillRect(canTL.x, canTL.y, canBR.x - canTL.x, canBR.y - canTL.y);
  // 3 Canal bridges
  for (const bx of [-56, 0, 75]) {
    const bm = projectToBase(16 + bx, 488);
    ctx.fillStyle = 'rgba(236, 224, 200, 0.92)';
    ctx.fillRect(bm.x - 4 * scaleX, canTL.y - 1, 8 * scaleX, canBR.y - canTL.y + 2);
  }
  // Place Royale square & fountain
  const prTL = projectToBase(16 - 41, 488 - 82);
  const prBR = projectToBase(16 + 37, 488 - 26);
  ctx.fillStyle = 'rgba(244, 232, 204, 0.56)';
  ctx.fillRect(prTL.x, prTL.y, prBR.x - prTL.x, prBR.y - prTL.y);
  // Grand Galerie, Mont-Lumière, Cathedral & Clocktower markers
  const galTL = projectToBase(16 - 36, 488 + 47);
  const galBR = projectToBase(16 + 40, 488 + 65);
  ctx.fillStyle = 'rgba(176, 208, 236, 0.56)';
  ctx.fillRect(galTL.x, galTL.y, galBR.x - galTL.x, galBR.y - galTL.y);
  const mt = projectToBase(16 - 82, 488 + 66);
  ctx.beginPath();
  ctx.arc(mt.x, mt.y, 24 * scaleX, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(116, 126, 152, 0.45)';
  ctx.fill();
  const ct = projectToBase(16 + 94, 488 - 48);
  ctx.fillStyle = 'rgba(62, 72, 98, 0.55)';
  ctx.fillRect(ct.x - 10 * scaleX, ct.y - 22 * scaleZ, 20 * scaleX, 44 * scaleZ);
  const clk = projectToBase(16 + 96, 488 + 58);
  ctx.fillStyle = 'rgba(48, 56, 78, 0.65)';
  ctx.fillRect(clk.x - 24 * scaleX, clk.y - 8 * scaleZ, 48 * scaleX, 16 * scaleZ);

  // Vanitas Region — The Land of Night and Roses (304×256m eastern territory)
  const vrTL = projectToBase(VANITAS_REGION.x - VANITAS_REGION.hw, VANITAS_REGION.z - VANITAS_REGION.hd);
  const vrBR = projectToBase(VANITAS_REGION.x + VANITAS_REGION.hw, VANITAS_REGION.z + VANITAS_REGION.hd);
  ctx.fillStyle = 'rgba(116, 128, 178, 0.28)';
  ctx.fillRect(vrTL.x, vrTL.y, vrBR.x - vrTL.x, vrBR.y - vrTL.y);
  ctx.strokeStyle = 'rgba(182, 152, 86, 0.85)';
  ctx.lineWidth = 2.0;
  ctx.strokeRect(vrTL.x, vrTL.y, vrBR.x - vrTL.x, vrBR.y - vrTL.y);

  // Rose Fields magenta-violet meadow wash
  const rfP = projectToBase(VANITAS_REGION.x - 94, VANITAS_REGION.z + 16);
  ctx.beginPath();
  ctx.ellipse(rfP.x, rfP.y, 44 * scaleX, 34 * scaleZ, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(176, 78, 148, 0.42)';
  ctx.fill();

  // Moonlit winding sapphire river
  ctx.save();
  ctx.strokeStyle = 'rgba(54, 98, 184, 0.78)';
  ctx.lineWidth = Math.max(8, 22 * scaleX);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  VANITAS_RIVER_POINTS.forEach(([lx, lz], i) => {
    const p = projectToBase(VANITAS_REGION.x + lx, VANITAS_REGION.z + lz);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.stroke();
  ctx.restore();

  // Landmarks: Cathedral, Noé's Estate, Royal District, Chapel
  drawFootprint(VANITAS_REGION.x + 40, VANITAS_REGION.z - 76, 68, 34, 0, 0.62);
  drawFootprint(VANITAS_REGION.x - 58, VANITAS_REGION.z - 58, 36, 22, 0.28, 0.55);
  drawFootprint(VANITAS_REGION.x + 42, VANITAS_REGION.z - 12, 98, 48, 0, 0.34);
  drawFootprint(VANITAS_REGION.x + 98, VANITAS_REGION.z + 74, 14, 18, -0.35, 0.58);
  drawFootprint(VANITAS_REGION.x - 92, VANITAS_REGION.z + 102, 26, 12, 0.56, 0.48);
}

function paintRoads(ctx, routes) {
  const scaleX = BASE_W / (MAP_BOUNDS.maxX - MAP_BOUNDS.minX);

  for (const route of routes) {
    if (!route.points || route.points.length < 2) continue;
    const pts = route.points.map(([x, z]) => projectToBase(x, z));

    if (route.surface === 'trail') {
      ctx.save();
      ctx.strokeStyle = 'rgba(84, 56, 30, 0.72)';
      ctx.lineWidth = 2.1;
      ctx.setLineDash([7, 5]);
      ctx.lineCap = 'round';
      ctx.beginPath();
      pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
      ctx.restore();
    } else {
      const roadW = Math.max(4.5, (route.width || 3.8) * scaleX * 1.15);
      // Outer dark sepia casing.
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(71, 47, 25, 0.85)';
      ctx.lineWidth = roadW + 2.4;
      ctx.beginPath();
      pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();

      // Cream-tan inner roadbed.
      ctx.strokeStyle = route.surface === 'stone' ? '#ead9b3' : '#dcc393';
      ctx.lineWidth = roadW;
      ctx.beginPath();
      pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
      ctx.restore();
    }
  }

  // The Great Viaduct span across the River Arno.
  const b0 = projectToBase(BRIDGE.x, BRIDGE.z - BRIDGE.length / 2 - 2);
  const b1 = projectToBase(BRIDGE.x, BRIDGE.z + BRIDGE.length / 2 + 2);
  const bw = BRIDGE.width * scaleX * 0.95;
  ctx.save();
  ctx.lineCap = 'butt';
  ctx.strokeStyle = '#332211';
  ctx.lineWidth = bw + 4;
  ctx.beginPath();
  ctx.moveTo(b0.x, b0.y);
  ctx.lineTo(b1.x, b1.y);
  ctx.stroke();
  ctx.strokeStyle = '#efe0be';
  ctx.lineWidth = bw;
  ctx.beginPath();
  ctx.moveTo(b0.x, b0.y);
  ctx.lineTo(b1.x, b1.y);
  ctx.stroke();

  // West Timber Bridge span across the River Arno.
  const wb0 = projectToBase(WEST_BRIDGE.x, WEST_BRIDGE.z - WEST_BRIDGE.length / 2 - 2);
  const wb1 = projectToBase(WEST_BRIDGE.x, WEST_BRIDGE.z + WEST_BRIDGE.length / 2 + 2);
  const wbw = Math.max(4, WEST_BRIDGE.width * scaleX * 0.95);
  ctx.strokeStyle = '#332211';
  ctx.lineWidth = wbw + 3;
  ctx.beginPath();
  ctx.moveTo(wb0.x, wb0.y);
  ctx.lineTo(wb1.x, wb1.y);
  ctx.stroke();
  ctx.strokeStyle = '#d6ba88';
  ctx.lineWidth = wbw;
  ctx.beginPath();
  ctx.moveTo(wb0.x, wb0.y);
  ctx.lineTo(wb1.x, wb1.y);
  ctx.stroke();

  // Quarry Timber Bridge span across Redrock Valley River.
  const qb0 = projectToBase(QUARRY_BRIDGE.x, QUARRY_BRIDGE.z - QUARRY_BRIDGE.length / 2 - 1.5);
  const qb1 = projectToBase(QUARRY_BRIDGE.x, QUARRY_BRIDGE.z + QUARRY_BRIDGE.length / 2 + 1.5);
  const qbw = Math.max(3.6, QUARRY_BRIDGE.width * scaleX * 0.95);
  ctx.strokeStyle = '#332211';
  ctx.lineWidth = qbw + 2.6;
  ctx.beginPath();
  ctx.moveTo(qb0.x, qb0.y);
  ctx.lineTo(qb1.x, qb1.y);
  ctx.stroke();
  ctx.strokeStyle = '#d6ba88';
  ctx.lineWidth = qbw;
  ctx.beginPath();
  ctx.moveTo(qb0.x, qb0.y);
  ctx.lineTo(qb1.x, qb1.y);
  ctx.stroke();
  ctx.restore();

  // Arno Valley Railway Bridges (West Timber Trestle & East Stone-Iron Viaduct)
  for (const bridge of RAILWAY_BRIDGES) {
    const p0 = projectToBase(bridge.x, bridge.zCenter - bridge.halfSpan - 4);
    const p1 = projectToBase(bridge.x, bridge.zCenter + bridge.halfSpan + 4);
    ctx.save();
    ctx.strokeStyle = bridge.style === 'viaduct' ? '#332211' : '#4a2e16';
    ctx.lineWidth = 8.5;
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.stroke();
    ctx.strokeStyle = bridge.style === 'viaduct' ? '#d8c9a8' : '#b88c56';
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.stroke();
    ctx.restore();
  }

  // Smooth Catmull-Rom 2D sampling of the Arno Valley Railway Loop + cross-tie hatches + Depot squares
  const n = RAILWAY_LOOP_WAYPOINTS.length;
  const smoothRailPts = [];
  const subs = 14;
  for (let i = 0; i < n; i++) {
    const p0 = RAILWAY_LOOP_WAYPOINTS[(i - 1 + n) % n];
    const p1 = RAILWAY_LOOP_WAYPOINTS[i];
    const p2 = RAILWAY_LOOP_WAYPOINTS[(i + 1) % n];
    const p3 = RAILWAY_LOOP_WAYPOINTS[(i + 2) % n];
    for (let s = 0; s < subs; s++) {
      const t = s / subs;
      const t2 = t * t;
      const t3 = t2 * t;
      const wx =
        0.5 *
        (2 * p1[0] +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const wz =
        0.5 *
        (2 * p1[1] +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      smoothRailPts.push(projectToBase(wx, wz));
    }
  }

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // Ballast casing
  ctx.strokeStyle = 'rgba(42, 29, 18, 0.85)';
  ctx.lineWidth = 4.6;
  ctx.beginPath();
  smoothRailPts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  ctx.stroke();

  // Cross-tie railway hatch (authentic RDR2/USGS rail line symbol)
  ctx.strokeStyle = '#efe0c0';
  ctx.lineWidth = 2.0;
  ctx.setLineDash([4, 6]);
  ctx.beginPath();
  smoothRailPts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  ctx.stroke();

  ctx.strokeStyle = '#9a2a1d';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([]);
  ctx.beginPath();
  smoothRailPts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  ctx.stroke();

  // Five Station Depot Medallions (black-iron square framed in antique brass)
  for (const st of RAILWAY_STATIONS) {
    const layout = computeStationLayout(st);
    const sp = projectToBase(layout.cx, layout.cz);
    ctx.save();
    ctx.translate(sp.x, sp.y);
    ctx.rotate(Math.atan2(layout.dirX, layout.dirZ));
    ctx.fillStyle = '#231810';
    ctx.strokeStyle = '#d9b15f';
    ctx.lineWidth = 2.2;
    ctx.fillRect(-7, -10, 14, 20);
    ctx.strokeRect(-7, -10, 14, 20);
    ctx.fillStyle = '#f5e6c8';
    ctx.fillRect(-3, -6, 6, 12);
    ctx.restore();
  }
  ctx.restore();
}

function paintLabelsAndFrame(ctx) {
  // Region typography with warm parchment halo so text stays legible over contours.
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (const lbl of REGION_LABELS) {
    const p = projectToBase(lbl.x, lbl.z);
    ctx.save();
    ctx.translate(p.x, p.y);
    if (lbl.angle) ctx.rotate(lbl.angle);

    const weight = lbl.style === 'title' ? '700' : lbl.style === 'region' ? '600' : '500';
    const italic = lbl.style === 'water' ? 'italic ' : '';
    ctx.font = `${italic}${weight} ${lbl.size}px "Cormorant Garamond", Georgia, serif`;

    const chars = [...lbl.text];
    const step = lbl.size * lbl.tracking;
    const widths = chars.map((ch) => ctx.measureText(ch).width + step);
    const totalW = widths.reduce((a, b) => a + b, -step);
    let cursor = -totalW / 2;

    for (let i = 0; i < chars.length; i++) {
      const cx = cursor + widths[i] * 0.4;
      ctx.lineWidth = lbl.style === 'title' ? 5 : 3.5;
      ctx.strokeStyle = 'rgba(227, 206, 165, 0.88)';
      ctx.strokeText(chars[i], cx, 0);
      ctx.fillStyle =
        lbl.style === 'water'
          ? 'rgba(40, 56, 54, 0.9)'
          : lbl.style === 'sub'
            ? 'rgba(56, 39, 22, 0.82)'
            : 'rgba(40, 27, 14, 0.94)';
      ctx.fillText(chars[i], cx, 0);
      cursor += widths[i];
    }
    ctx.restore();
  }

  // Ornate Compass Rose in bottom-left margin.
  drawCompassRose(ctx, 138, BASE_H - 138, 66);

  // Double-ruled antique map border with degree ticks.
  ctx.strokeStyle = 'rgba(54, 38, 22, 0.72)';
  ctx.lineWidth = 3;
  ctx.strokeRect(24, 24, BASE_W - 48, BASE_H - 48);
  ctx.strokeStyle = 'rgba(54, 38, 22, 0.45)';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(34, 34, BASE_W - 68, BASE_H - 68);
  for (let x = 34; x <= BASE_W - 34; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 24);
    ctx.lineTo(x, 34);
    ctx.moveTo(x, BASE_H - 24);
    ctx.lineTo(x, BASE_H - 34);
    ctx.stroke();
  }
  for (let y = 34; y <= BASE_H - 34; y += 64) {
    ctx.beginPath();
    ctx.moveTo(24, y);
    ctx.lineTo(34, y);
    ctx.moveTo(BASE_W - 24, y);
    ctx.lineTo(BASE_W - 34, y);
    ctx.stroke();
  }
}

function drawCompassRose(ctx, cx, cy, r) {
  ctx.save();
  ctx.translate(cx, cy);

  // Outer rings.
  ctx.strokeStyle = 'rgba(52, 36, 20, 0.7)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.84, 0, Math.PI * 2);
  ctx.stroke();

  // 8-point star.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
    const len = i % 2 === 0 ? r * 0.82 : r * 0.56;
    const side = r * 0.14;
    ctx.save();
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(len, 0);
    ctx.lineTo(0, -side);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fillStyle = 'rgba(46, 31, 17, 0.88)';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(len, 0);
    ctx.lineTo(0, side);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fillStyle = 'rgba(232, 212, 170, 0.82)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(46, 31, 17, 0.75)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  ctx.fillStyle = 'rgba(44, 29, 16, 0.92)';
  ctx.font = '700 18px "Cormorant Garamond", Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('N', 0, -r - 14);
  ctx.font = '600 13px "Cormorant Garamond", Georgia, serif';
  ctx.fillText('S', 0, r + 14);
  ctx.fillText('W', -r - 15, 0);
  ctx.fillText('E', r + 15, 0);
  ctx.restore();
}

/**
 * Draw RDR2-style crimson waypoint pin + hand-drawn dashed route trail.
 */
function drawCrimsonWaypoint(ctx, playerBase, waypointBase, scale = 1) {
  if (playerBase) {
    ctx.save();
    ctx.strokeStyle = 'rgba(178, 34, 28, 0.88)';
    ctx.lineWidth = 2.6 / Math.max(0.6, Math.sqrt(scale));
    ctx.setLineDash([8 / Math.max(0.6, Math.sqrt(scale)), 6 / Math.max(0.6, Math.sqrt(scale))]);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(playerBase.x, playerBase.y);
    ctx.lineTo(waypointBase.x, waypointBase.y);
    ctx.stroke();
    ctx.restore();
  }

  const inv = 1 / Math.max(0.7, Math.sqrt(scale));
  ctx.save();
  ctx.translate(waypointBase.x, waypointBase.y);
  ctx.scale(inv, inv);

  // Outer crimson halo & ink ring.
  ctx.fillStyle = 'rgba(176, 31, 24, 0.22)';
  ctx.beginPath();
  ctx.arc(0, 0, 14, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#a81e18';
  ctx.strokeStyle = '#24140d';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Crisp ivory X inside crimson medallion.
  ctx.strokeStyle = '#f8ecd4';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-3.2, -3.2);
  ctx.lineTo(3.2, 3.2);
  ctx.moveTo(3.2, -3.2);
  ctx.lineTo(-3.2, 3.2);
  ctx.stroke();
  ctx.restore();
}

/**
 * Draw RDR2-style player arrow (cream fill, bold obsidian outline, subtle heading cone).
 */
function drawPlayerArrow(ctx, px, py, yaw, scale = 1, radiusScale = 1) {
  const angle = Math.atan2(-Math.cos(yaw), -Math.sin(yaw));
  const inv = radiusScale / Math.max(0.7, Math.sqrt(scale));
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(angle);
  ctx.scale(inv, inv);

  // Subtle field-of-view cone.
  const cone = ctx.createRadialGradient(0, 0, 2, 0, 0, 34);
  cone.addColorStop(0, 'rgba(255, 244, 218, 0.34)');
  cone.addColorStop(1, 'rgba(255, 244, 218, 0)');
  ctx.fillStyle = cone;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, 34, -0.46, 0.46);
  ctx.closePath();
  ctx.fill();

  // Arrowhead silhouette.
  ctx.beginPath();
  ctx.moveTo(10.5, 0);
  ctx.lineTo(-7.5, 6.8);
  ctx.lineTo(-3.8, 0);
  ctx.lineTo(-7.5, -6.8);
  ctx.closePath();
  ctx.fillStyle = '#f7ebd1';
  ctx.fill();
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = '#1b120a';
  ctx.stroke();
  ctx.restore();
}

function drawTrainMarker(ctx, bx, by, worldAngle, zoom = 1, radiusScale = 1) {
  const inv = radiusScale / Math.max(0.7, Math.sqrt(zoom));
  const canvasAngle = Math.atan2(Math.cos(worldAngle), Math.sin(worldAngle));
  ctx.save();
  ctx.translate(bx, by);
  ctx.rotate(canvasAngle);
  ctx.scale(inv, inv);

  // Subtle amber headlamp beam
  const cone = ctx.createRadialGradient(8, 0, 1, 8, 0, 22);
  cone.addColorStop(0, 'rgba(255, 220, 128, 0.55)');
  cone.addColorStop(1, 'rgba(255, 220, 128, 0)');
  ctx.fillStyle = cone;
  ctx.beginPath();
  ctx.arc(10, 0, 22, -0.45, 0.45);
  ctx.lineTo(6, 0);
  ctx.closePath();
  ctx.fill();

  // Coach + Locomotive silhouette in crimson & gold
  ctx.fillStyle = '#1b140e';
  ctx.strokeStyle = '#e7be6a';
  ctx.lineWidth = 1.8;
  ctx.fillRect(-13, -4.5, 10, 9);
  ctx.strokeRect(-13, -4.5, 10, 9);

  ctx.fillStyle = '#9a241b';
  ctx.strokeStyle = '#f8e6be';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(10, 0);
  ctx.lineTo(5, 5);
  ctx.lineTo(-2, 5);
  ctx.lineTo(-2, -5);
  ctx.lineTo(5, -5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Brass boiler funnel dot
  ctx.fillStyle = '#f8d278';
  ctx.beginPath();
  ctx.arc(4, 0, 2.0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Renders the circular RDR2-style Walk Minimap centered on the player.
 */
export function renderRdr2Minimap({
  canvas,
  cache,
  playerX,
  playerZ,
  playerYaw,
  waypoint,
  places,
  stamped,
  ferryPos,
  trainPos,
}) {
  if (!canvas || !cache) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  const cx = w / 2;
  const cy = h / 2;
  const r = Math.min(w, h) / 2 - 4;
  ctx.clearRect(0, 0, w, h);

  const composite = cache.getComposite({ contours: true, roads: true });
  const playerBase = projectToBase(playerX, playerZ);
  // Show ~155m radius around the player on the radar.
  const metersShown = 160;
  const pxPerMeter = w / (metersShown * 2);
  const basePerMeter = BASE_W / (MAP_BOUNDS.maxX - MAP_BOUNDS.minX);
  const zoom = pxPerMeter / basePerMeter;

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();

  // Parchment fallback fill around world edges.
  ctx.fillStyle = '#b99c6b';
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(zoom, zoom);
  ctx.translate(-playerBase.x, -playerBase.y);
  ctx.drawImage(composite, 0, 0);

  // Place blips on minimap.
  const seen = new Set();
  for (const place of places) {
    const spot = place.walk;
    if (!spot) continue;
    const key = `${Math.round(spot.x / 4)}:${Math.round(spot.z / 4)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const pb = projectToBase(spot.x, spot.z);
    const isStamped = stamped.has(place.id);
    ctx.beginPath();
    ctx.arc(pb.x, pb.y, 8, 0, Math.PI * 2);
    ctx.fillStyle = isStamped ? '#c9973e' : '#f4e4c1';
    ctx.fill();
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = '#24170c';
    ctx.stroke();
  }

  // Ferry blip if moving.
  if (ferryPos) {
    const fb = projectToBase(ferryPos.x, ferryPos.z);
    ctx.fillStyle = '#24170c';
    ctx.fillRect(fb.x - 5, fb.y - 5, 10, 10);
  }

  // Live Crestfall Express steam train blip
  if (trainPos) {
    const tb = projectToBase(trainPos.x, trainPos.z);
    drawTrainMarker(ctx, tb.x, tb.y, trainPos.angle ?? 0, zoom * 0.85, 0.9);
  }

  if (waypoint) {
    const wb = projectToBase(waypoint.x, waypoint.z);
    drawCrimsonWaypoint(ctx, playerBase, wb, zoom * 0.72);
  }
  ctx.restore();

  // Inner antique vignette around radar rim.
  const rimShadow = ctx.createRadialGradient(cx, cy, r * 0.68, cx, cy, r);
  rimShadow.addColorStop(0, 'rgba(20, 13, 7, 0)');
  rimShadow.addColorStop(1, 'rgba(20, 13, 7, 0.56)');
  ctx.fillStyle = rimShadow;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  // Player arrow in the center.
  drawPlayerArrow(ctx, cx, cy, playerYaw, 1, 1.05);
  ctx.restore();

  // Outer brass-and-iron radar ring + N tick + rim waypoint chevron.
  ctx.strokeStyle = 'rgba(201, 168, 106, 0.82)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(28, 19, 11, 0.9)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, r + 2, 0, Math.PI * 2);
  ctx.stroke();

  // North pip on top rim.
  ctx.fillStyle = '#1b120a';
  ctx.beginPath();
  ctx.arc(cx, cy - r, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#c9a86a';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = '#f2dfba';
  ctx.font = '700 10px "Cormorant Garamond", Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('N', cx, cy - r + 0.5);

  // If waypoint is off-radar, show a crimson RDR2 edge needle.
  if (waypoint) {
    const wb = projectToBase(waypoint.x, waypoint.z);
    const dx = (wb.x - playerBase.x) * zoom;
    const dy = (wb.y - playerBase.y) * zoom;
    const distPx = Math.hypot(dx, dy);
    if (distPx > r - 8) {
      const a = Math.atan2(dy, dx);
      const bx = cx + Math.cos(a) * (r - 2);
      const by = cy + Math.sin(a) * (r - 2);
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(6, 0);
      ctx.lineTo(-5, 4.5);
      ctx.lineTo(-5, -4.5);
      ctx.closePath();
      ctx.fillStyle = '#b9241d';
      ctx.fill();
      ctx.strokeStyle = '#1c0d09';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
    }
  }
}

/**
 * Full-screen interactive RDR2 World Map controller (pan, zoom, markers, hover, clicks).
 */
export function createFullWorldMapController({
  canvas,
  cache,
  places,
  stamped,
  getActorState,
  getWaypoint,
  getFerryPos,
  getTrainPos,
  onDropWaypoint,
  onSelectPlace,
  onHoverCoords,
}) {
  const view = {
    panX: BASE_W * 0.5,
    panY: BASE_H * 0.5,
    zoom: 1,
    minZoom: 0.65,
    maxZoom: 6.0,
    showPlaces: true,
    showRoads: true,
    showContours: true,
    selectedPlaceId: null,
    hoverPlaceId: null,
  };

  let dragging = false;
  let movedDistance = 0;
  let lastX = 0;
  let lastY = 0;

  function fitToCanvas() {
    if (!canvas) return;
    const fitZoom = Math.min(canvas.width / BASE_W, canvas.height / BASE_H) * 0.94;
    view.minZoom = Math.max(0.35, fitZoom * 0.85);
    view.zoom = fitZoom;
    view.panX = BASE_W * 0.5;
    view.panY = BASE_H * 0.5;
  }

  function resize(w, h) {
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.max(320, Math.round(w * dpr));
    const targetH = Math.max(260, Math.round(h * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      const hadSize = canvas.width > 0 && canvas.height > 0;
      canvas.width = targetW;
      canvas.height = targetH;
      if (!hadSize || view.zoom === 1) fitToCanvas();
    }
  }

  function screenToBase(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const dprX = canvas.width / Math.max(1, rect.width);
    const dprY = canvas.height / Math.max(1, rect.height);
    const cx = (clientX - rect.left) * dprX;
    const cy = (clientY - rect.top) * dprY;
    const bx = view.panX + (cx - canvas.width * 0.5) / view.zoom;
    const by = view.panY + (cy - canvas.height * 0.5) / view.zoom;
    return { bx, by, cx, cy };
  }

  function clampPan() {
    view.panX = clamp(view.panX, 0, BASE_W);
    view.panY = clamp(view.panY, 0, BASE_H);
  }

  function distinctPlaces() {
    const seen = new Set();
    const out = [];
    for (const p of places) {
      const spot = p.walk;
      if (!spot) continue;
      // Keep arrival/twilight/night grouped or keep unique coords, prefer arrival for rooftop.
      const key = `${Math.round(spot.x / 3)}:${Math.round(spot.z / 3)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(p);
    }
    return out;
  }

  function hitTestPlace(bx, by) {
    const hitRadiusBase = 20 / Math.max(0.5, view.zoom);
    let best = null;
    let bestD = Infinity;
    for (const p of distinctPlaces()) {
      const pb = projectToBase(p.walk.x, p.walk.z);
      const d = Math.hypot(bx - pb.x, by - pb.y);
      if (d <= hitRadiusBase && d < bestD) {
        best = p;
        bestD = d;
      }
    }
    return best;
  }

  function focusWorld(wx, wz, targetZoom = null) {
    const pb = projectToBase(wx, wz);
    view.panX = pb.x;
    view.panY = pb.y;
    if (targetZoom) {
      view.zoom = clamp(targetZoom, view.minZoom, view.maxZoom);
    }
    clampPan();
  }

  function render() {
    if (!canvas || !cache) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Rich dark leather desk surface outside the parchment map sheet.
    const desk = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.1, w * 0.5, h * 0.5, w * 0.8);
    desk.addColorStop(0, '#231a12');
    desk.addColorStop(1, '#120d09');
    ctx.fillStyle = desk;
    ctx.fillRect(0, 0, w, h);

    const composite = cache.getComposite({
      contours: view.showContours,
      roads: view.showRoads,
    });

    ctx.save();
    ctx.translate(w * 0.5, h * 0.5);
    ctx.scale(view.zoom, view.zoom);
    ctx.translate(-view.panX, -view.panY);

    // Drop shadow beneath parchment sheet.
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 10;
    ctx.fillStyle = '#c8aa76';
    ctx.fillRect(0, 0, BASE_W, BASE_H);
    ctx.restore();

    ctx.drawImage(composite, 0, 0);

    // Live ferry boat icon.
    const ferry = getFerryPos?.();
    if (ferry) {
      const fb = projectToBase(ferry.x, ferry.z);
      ctx.save();
      ctx.translate(fb.x, fb.y);
      ctx.fillStyle = '#4f351e';
      ctx.strokeStyle = '#f5e4be';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(9, 0);
      ctx.lineTo(-7, 5);
      ctx.lineTo(-7, -5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Live Crestfall Express steam train icon.
    const train = getTrainPos?.();
    if (train) {
      const tb = projectToBase(train.x, train.z);
      drawTrainMarker(ctx, tb.x, tb.y, train.angle ?? 0, view.zoom, 1.3);
    }

    // Place medallions.
    if (view.showPlaces) {
      const inv = 1 / Math.max(0.65, Math.sqrt(view.zoom));
      for (const p of distinctPlaces()) {
        const pb = projectToBase(p.walk.x, p.walk.z);
        const isStamped = stamped.has(p.id);
        const isSelected = view.selectedPlaceId === p.id;
        const isHover = view.hoverPlaceId === p.id;

        ctx.save();
        ctx.translate(pb.x, pb.y);
        ctx.scale(inv, inv);

        if (isSelected || isHover) {
          ctx.beginPath();
          ctx.arc(0, 0, 17, 0, Math.PI * 2);
          ctx.fillStyle = isSelected ? 'rgba(182, 42, 32, 0.24)' : 'rgba(201, 168, 106, 0.32)';
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(0, 0, isSelected ? 12 : 10, 0, Math.PI * 2);
        ctx.fillStyle = isStamped ? '#1f160e' : '#f2e0bc';
        ctx.fill();
        ctx.lineWidth = isSelected ? 2.4 : 1.8;
        ctx.strokeStyle = isSelected ? '#b52720' : isStamped ? '#d7b065' : '#2a1c10';
        ctx.stroke();

        ctx.fillStyle = isStamped ? '#f2dbb0' : '#26180c';
        ctx.font = '700 9px "Cormorant Garamond", Georgia, serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(p.numeral, 0, 0.5);

        if (view.zoom > 1.05 || isSelected || isHover) {
          ctx.font = '600 11px "Cormorant Garamond", Georgia, serif';
          ctx.lineWidth = 3;
          ctx.strokeStyle = 'rgba(232, 212, 172, 0.92)';
          ctx.strokeText(p.name, 0, 19);
          ctx.fillStyle = '#24160a';
          ctx.fillText(p.name, 0, 19);
        }
        ctx.restore();
      }
    }

    const actor = getActorState?.();
    const actorBase = actor ? projectToBase(actor.x, actor.z) : null;
    const wp = getWaypoint?.();
    if (wp) {
      const wb = projectToBase(wp.x, wp.z);
      drawCrimsonWaypoint(ctx, actorBase, wb, view.zoom);
    }

    if (actorBase) {
      drawPlayerArrow(ctx, actorBase.x, actorBase.y, actor.yaw, view.zoom, 1.35);
    }

    ctx.restore();
  }

  if (canvas) {
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      dragging = true;
      movedDistance = 0;
      lastX = e.clientX;
      lastY = e.clientY;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failure.
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      const rect = canvas.getBoundingClientRect();
      const dprX = canvas.width / Math.max(1, rect.width);
      const dprY = canvas.height / Math.max(1, rect.height);
      if (dragging) {
        const dx = (e.clientX - lastX) * dprX;
        const dy = (e.clientY - lastY) * dprY;
        movedDistance += Math.hypot(e.clientX - lastX, e.clientY - lastY);
        lastX = e.clientX;
        lastY = e.clientY;
        view.panX -= dx / view.zoom;
        view.panY -= dy / view.zoom;
        clampPan();
        return;
      }

      const { bx, by } = screenToBase(e.clientX, e.clientY);
      const hit = view.showPlaces ? hitTestPlace(bx, by) : null;
      view.hoverPlaceId = hit ? hit.id : null;
      canvas.style.cursor = hit ? 'pointer' : 'crosshair';
      const worldPt = unprojectFromBase(bx, by);
      const elev = terrainElevationAt(worldPt.x, worldPt.z);
      onHoverCoords?.({
        x: worldPt.x,
        z: worldPt.z,
        elev,
        place: hit,
      });
    });

    canvas.addEventListener('pointerup', (e) => {
      if (!dragging) return;
      dragging = false;
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore.
      }
      if (movedDistance < 6) {
        const { bx, by } = screenToBase(e.clientX, e.clientY);
        if (bx >= 0 && bx <= BASE_W && by >= 0 && by <= BASE_H) {
          const hit = view.showPlaces ? hitTestPlace(bx, by) : null;
          if (hit) {
            view.selectedPlaceId = hit.id;
            onSelectPlace?.(hit);
          } else {
            const worldPt = unprojectFromBase(bx, by);
            onDropWaypoint?.(
              clamp(worldPt.x, MAP_BOUNDS.minX + 12, MAP_BOUNDS.maxX - 12),
              clamp(worldPt.z, MAP_BOUNDS.minZ + 12, MAP_BOUNDS.maxZ - 12),
            );
          }
        }
      }
    });

    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const { bx, by, cx, cy } = screenToBase(e.clientX, e.clientY);
        const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
        const nextZoom = clamp(view.zoom * factor, view.minZoom, view.maxZoom);
        view.zoom = nextZoom;
        view.panX = bx - (cx - canvas.width * 0.5) / view.zoom;
        view.panY = by - (cy - canvas.height * 0.5) / view.zoom;
        clampPan();
      },
      { passive: false },
    );
  }

  return {
    view,
    resize,
    fitToCanvas,
    focusWorld,
    render,
    setLayer(name, val) {
      if (name === 'places') view.showPlaces = !!val;
      if (name === 'roads') view.showRoads = !!val;
      if (name === 'contours') view.showContours = !!val;
    },
    zoomBy(factor) {
      view.zoom = clamp(view.zoom * factor, view.minZoom, view.maxZoom);
      clampPan();
    },
    selectPlace(id) {
      view.selectedPlaceId = id;
    },
  };
}
