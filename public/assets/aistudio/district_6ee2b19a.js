import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeHipRoof, makeGableRoof } from './geometry.js';
import { mulberry32, pick, clamp } from './util.js';

/**
 * The dense city around the piazza. The hero palazzi in city.js frame the
 * square; this module fills the rest of the valley with attached Tuscan
 * townhouses, narrow streets, shopfronts, roof terraces, lamps and outlying
 * villas. Everything is merged by material so the extra neighbourhoods cost
 * only a handful of draw calls.
 */

const X_CENTERS = [-124, -93, -62, -31, 0, 31, 62, 93, 124];
const Z_CENTERS = [-88, -61, -34, -7, 20, 48, 75, 102];
const BLOCK_W = 26;
const BLOCK_D = 22;
const UP = new THREE.Vector3(0, 1, 0);
const ONE = new THREE.Vector3(1, 1, 1);
const HALF_PI = Math.PI / 2;

const SHUTTER_COLORS = [0x596047, 0x6e5138, 0x4b594e, 0x7b6349, 0x545b45];
const CLOTH_COLORS = [0xe6dcc6, 0xd9c9a8, 0xa9573f, 0x6d7a69, 0xc7b38d, 0x8f3831];

export function buildDistricts(world, materials, textures, colliders) {
  const rng = mulberry32(14760926);
  const b = createBatches(materials, textures);
  const blocks = [];

  for (const z of Z_CENTERS) {
    const south = z >= 48;
    for (const x of X_CENTERS) {
      // The piazza and its hero palazzi already occupy the central block.
      if (!south && Math.abs(x) < 49) continue;

      const w = BLOCK_W - rng() * 1.4;
      const d = BLOCK_D - rng() * 1.4;
      const block = {
        x,
        z,
        w,
        d,
        detail: detailFor(x, z),
        baseHeight: 8.1 + rng() * 4.3,
      };
      blocks.push(block);
      addBlock(block, b, materials, rng);
      addCurbs(b, block);
      colliders.boxes.push({ x, z, hw: w / 2 + 0.1, hd: d / 2 + 0.1 });
    }
  }

  addCityWall(b, rng);
  addTowers(b, rng);
  addStreets(b);
  addStreetLamps(b, colliders);
  addOutskirts(b, materials, rng);
  addCountryside(b, rng);

  finalize(world, b);
  return { blocks };
}

/* ------------------------------------------------------------------ */
/* Block and house generation                                          */
/* ------------------------------------------------------------------ */

function detailFor(x, z) {
  const ax = Math.abs(x);
  if (z >= 48) {
    if (ax <= 31 && z <= 75) return 2;
    if (ax <= 62 && z <= 75) return 1;
    return 0;
  }
  if (ax === 62) return z >= -34 ? 2 : 1;
  if (ax === 93) return 1;
  return 0;
}

function addBlock(block, b, materials, rng) {
  const { x, z, w, d, detail } = block;
  const alley = detail === 0 ? 3.8 : 2.3;
  const rowDepth = (d - alley) / 2;

  // The block is two rows of houses, back to back. The outer faces are the
  // street facades; the narrow seam between them is a hidden light well.
  for (const outward of [-1, 1]) {
    const facadeZ = z + outward * (d / 2);
    addRow({
      cx: x,
      facadeZ,
      outward,
      width: w,
      depth: rowDepth,
      detail,
      baseHeight: block.baseHeight,
      rng,
      b,
      materials,
    });
  }
}

function addRow({ cx, facadeZ, outward, width, depth, detail, baseHeight, rng, b, materials }) {
  const minW = detail === 0 ? 7.0 : 4.6;
  const maxW = detail === 0 ? 11.5 : 8.1;
  const widths = partition(width, minW, maxW, rng);

  let cursor = cx - width / 2;
  for (let i = 0; i < widths.length; i++) {
    const houseWidth = widths[i];
    const centerX = cursor + houseWidth / 2;
    cursor += houseWidth;

    const position = new THREE.Vector3(
      centerX,
      0,
      facadeZ - outward * (depth / 2),
    );
    const quaternion = new THREE.Quaternion().setFromAxisAngle(
      UP,
      outward > 0 ? 0 : Math.PI,
    );
    const matrix = new THREE.Matrix4().compose(position, quaternion, ONE);

    // Local +X is west-to-east for the south row and east-to-west for the
    // north row, so the outward end wall flips with the row.
    const side = i === 0
      ? (outward > 0 ? -1 : 1)
      : i === widths.length - 1
        ? (outward > 0 ? 1 : -1)
        : 0;

    addHouse({
      width: houseWidth,
      depth,
      detail,
      height: clamp(
        baseHeight + (rng() - 0.5) * 2.3 + (rng() < 0.08 ? 2.0 : 0),
        6.8,
        15.2,
      ),
      matrix,
      endSide: side,
      rng,
      b,
      materials,
    });
  }
}

function partition(length, min, max, rng) {
  const widths = [];
  let left = length;
  while (left > 0.01) {
    if (left <= max) {
      widths.push(left);
      break;
    }
    let w = min + rng() * (max - min);
    if (left - w < min) w = left - min;
    widths.push(w);
    left -= w;
  }
  return widths;
}

function addHouse({ width, depth, detail, height, matrix, endSide, rng, b, materials }) {
  const plasterIndex = Math.floor(rng() * materials.plasters.length);
  const roofIndex = Math.floor(rng() * materials.roofMats.length);
  const bodyMat = materials.plasters[plasterIndex];
  const roofMat = materials.roofMats[roofIndex];

  // Body and base course.
  addBox(b.bodies[plasterIndex], width, height, depth, 0, height / 2, 0, matrix);
  addBox(b.stone, width + 0.16, 0.9, depth + 0.16, 0, 0.45, 0, matrix);
  if (height > 7.4) {
    addBox(b.trim, width + 0.18, 0.14, depth + 0.18, 0, 3.04, 0, matrix);
  }
  addBox(b.trim, width + 0.3, 0.26, depth + 0.3, 0, height - 0.13, 0, matrix);

  const terrace = detail >= 1 && rng() < 0.085;
  if (terrace) {
    addRoofTerrace({ width, depth, height, matrix, detail, rng, b, materials });
  } else {
    const steep = rng() < 0.62;
    const roofH = steep ? 2.1 + rng() * 1.5 : 1.25 + rng() * 1.05;
    const roof = steep
      ? makeGableRoof(width + 0.86, depth + 0.86, roofH)
      : makeHipRoof(width + 0.62, depth + 0.62, roofH);
    roof.translate(0, height + 0.13, 0);
    roof.applyMatrix4(matrix);
    b.roofs[roofIndex].push(roof);

    const ridgeLength = steep
      ? Math.max(0.8, width + 0.7)
      : Math.max(0.6, Math.abs(width - depth) + 0.25);
    addBox(
      b.terracotta,
      ridgeLength,
      0.14,
      0.5,
      0,
      height + 0.13 + roofH,
      0,
      matrix,
    );

    if (steep) {
      // A tiny weather vane / finial at the ridge ends gives the roofline the
      // fairy-tale silhouette of the reference paintings.
      for (const sx of [-1, 1]) {
        addBox(b.iron, 0.045, 0.55, 0.045, sx * (width / 2 + 0.1), height + roofH + 0.3, 0, matrix);
        const vane = new THREE.BoxGeometry(0.34, 0.03, 0.03);
        vane.rotateY(Math.PI / 4);
        vane.translate(sx * (width / 2 + 0.1), height + roofH + 0.55, 0);
        vane.applyMatrix4(matrix);
        b.iron.push(vane);
      }
    }
  }

  // Dark timber framing on the finer houses; a strong storybook cue.
  if (detail >= 1 && rng() < 0.42) {
    addTimberFrame(b, matrix, width, height, depth, rng);
  }

  // Chimneys break the roofline; they are especially readable from the tour.
  const chimneys = rng() < 0.72 ? (rng() < 0.28 ? 2 : 1) : 0;
  for (let i = 0; i < chimneys; i++) {
    const cx = (rng() - 0.5) * width * 0.52;
    const cz = (rng() - 0.5) * depth * 0.32;
    addBox(b.stone, 0.5, 2.0, 0.5, cx, height + 0.72, cz, matrix);
    addBox(b.trim, 0.72, 0.13, 0.72, cx, height + 1.75, cz, matrix);
  }

  // End walls face the cross streets. Give them openings at each level so the
  // narrow lanes never read as blank slabs, especially from the air.
  if (endSide !== 0) {
    const sideRows = [];
    for (let y = 4.15; y <= height - 1.85; y += 2.9) sideRows.push(y);
    if (detail >= 1) {
      addWindowGeo(
        b,
        sideMatrix(matrix, endSide * (width / 2 + 0.045), 1.75, 0, endSide),
        {
          lit: rng() < 0.25,
          shutters: detail >= 2 && rng() < 0.3,
          balcony: false,
          flowers: false,
          rng,
        },
      );
    }
    for (const y of sideRows) {
      for (const z of [-depth * 0.24, depth * 0.24]) {
        const side = sideMatrix(
          matrix,
          endSide * (width / 2 + 0.045),
          y,
          z,
          endSide,
        );
        addWindowGeo(b, side, {
          lit: rng() < 0.05,
          shutters: detail >= 2 && rng() < 0.5,
          balcony: false,
          flowers: detail >= 2 && rng() < 0.04,
          simple: detail === 0,
          rng,
        });
      }
    }
  }

  // Ground-floor entrance, shop window and awning.
  const shop = width > 5.5 && rng() < 0.34;
  const doorX = shop ? -width * 0.23 : 0;
  addDoor(b, matrix, doorX, depth, rng);

  if (shop) {
    addShopWindow(b, matrix, width * 0.22, depth, rng);
    if (detail >= 1 && rng() < 0.72) {
      addAwning(
        b,
        matrix,
        width * 0.2,
        2.55 + rng() * 0.22,
        2.2,
        depth,
      );
    }
  } else if (width > 6.1 && rng() < 0.6) {
    addGroundWindow(b, matrix, width * 0.26, depth, rng);
  }

  // Upper-storey windows, with occasional shutters, balconies and flowers.
  const cols = Math.max(1, Math.round((width - 1.2) / 2.15));
  const span = Math.min(width - 1.9, (cols - 1) * 2.05);
  const columns = [];
  for (let c = 0; c < cols; c++) {
    columns.push(cols === 1 ? 0 : -span / 2 + (c / (cols - 1)) * span);
  }

  const rows = [];
  for (let y = 4.15; y <= height - 1.85; y += 2.9) rows.push(y);

  for (const y of rows) {
    for (const x of columns) {
      const lit = rng() < 0.055;
      const shutters = detail >= 2 && rng() < 0.58;
      const balcony = detail >= 2 && rng() < 0.11;
      const flowers = detail >= 2 && rng() < 0.055;
      addWindowGeo(b, houseMatrix(matrix, x, y, depth / 2 + 0.05), {
        lit,
        shutters,
        balcony,
        flowers,
        simple: detail === 0,
        rng,
      });
    }
  }

  // Laundry strung below a window line is a cheap, very Florentine detail.
  const laundryChance = detail >= 2 ? 0.2 : detail === 1 ? 0.06 : 0;
  if (height > 8 && rng() < laundryChance) {
    addLaundry(b, matrix, width, 5.55 + rng() * 1.8, depth, rng);
  }

  // A little bracket lantern by some doors warms the new streets.
  if (detail >= 2 && rng() < 0.2) {
    addWallLantern(b, matrix, width, depth, rng);
  }

  // Potted greenery by some doors keeps the lanes lived-in at eye level.
  if (detail >= 2 && rng() < 0.22) {
    const side = rng() < 0.5 ? -1 : 1;
    const px = side * (width * 0.5 - 0.55);
    const pz = depth / 2 + 0.3;
    const pot = new THREE.CylinderGeometry(0.23, 0.17, 0.36, 7);
    pot.translate(px, 0.2, pz);
    pot.applyMatrix4(matrix);
    b.terracotta.push(pot);
    const bush = new THREE.IcosahedronGeometry(0.28, 0);
    bush.scale(1, 1.2, 1);
    bush.translate(px, 0.58, pz);
    bush.applyMatrix4(matrix);
    b.foliage.push(bush);
  }
}

function addRoofTerrace({ width, depth, height, matrix, detail, rng, b, materials }) {
  const parapetY = height + 0.35;
  addBox(b.stone, width + 0.3, 0.72, 0.24, 0, parapetY, depth / 2 + 0.03, matrix);
  addBox(b.stone, width + 0.3, 0.72, 0.24, 0, parapetY, -depth / 2 - 0.03, matrix);
  addBox(b.stone, 0.24, 0.72, depth - 0.2, width / 2 + 0.03, parapetY, 0, matrix);
  addBox(b.stone, 0.24, 0.72, depth - 0.2, -width / 2 - 0.03, parapetY, 0, matrix);
  addBox(b.stone, width + 0.36, 0.1, depth + 0.36, 0, height + 0.05, 0, matrix);

  if (detail < 2) return;

  // Timber pergola and potted lemons on the terrace.
  const inset = Math.min(1.5, width * 0.25);
  const px = width / 2 - inset;
  const pz = depth / 2 - inset;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBox(b.wood, 0.11, 2.0, 0.11, sx * px, height + 1.0, sz * pz, matrix);
    }
  }
  addBox(b.wood, px * 2 + 0.3, 0.12, 0.12, 0, height + 2.02, -pz, matrix);
  addBox(b.wood, px * 2 + 0.3, 0.12, 0.12, 0, height + 2.02, pz, matrix);
  for (const x of [-px, -px / 3, px / 3, px]) {
    addBox(b.wood, 0.08, 0.08, pz * 2, x, height + 2.1, 0, matrix);
  }

  for (const sx of [-0.45, 0.35]) {
    const pot = new THREE.CylinderGeometry(0.25, 0.19, 0.38, 7);
    pot.translate(sx * width * 0.35, height + 0.33, depth * 0.2);
    pot.applyMatrix4(matrix);
    b.terracotta.push(pot);
    const bush = new THREE.IcosahedronGeometry(0.34, 0);
    bush.scale(1, 1.15, 1);
    bush.translate(sx * width * 0.35, height + 0.76, depth * 0.2);
    bush.applyMatrix4(matrix);
    b.foliage.push(bush);
  }
}

function addTimberFrame(b, matrix, width, height, depth, rng) {
  const face = depth / 2 + 0.085;
  const beam = 0.1;

  for (const y of [3.18, height - 1.02]) {
    addBox(b.wood, width - 0.34, beam, 0.07, 0, y, face, matrix);
  }

  const bays = Math.max(2, Math.round((width - 0.8) / 2.5));
  for (let i = 0; i <= bays; i++) {
    const x = -width / 2 + 0.42 + (i / bays) * (width - 0.84);
    addBox(b.wood, beam, height - 3.3, 0.07, x, (height + 3.15) / 2 - 0.1, face, matrix);
  }

  // A pair of diagonal braces under the eaves at each end.
  for (const side of [-1, 1]) {
    const diag = new THREE.BoxGeometry(1.65, 0.09, 0.07);
    diag.rotateZ(side * 0.62);
    diag.translate(
      side * (width / 2 - 1.15),
      height - 1.75,
      face,
    );
    diag.applyMatrix4(matrix);
    b.wood.push(diag);
  }

  if (rng() < 0.5) {
    // A carved corner bracket at the eave.
    for (const side of [-1, 1]) {
      addBox(b.wood, 0.14, 0.5, 0.16, side * (width / 2 - 0.28), height - 0.72, face + 0.02, matrix);
    }
  }
}


function addDoor(b, matrix, x, depth, rng) {
  const m = houseMatrix(matrix, x, 0, depth / 2 + 0.055);
  addBox(b.stone, 1.56, 0.12, 0.48, 0, 0.06, 0.16, m);
  addBox(b.doorPanels, 1.2, 2.35, 0.08, 0, 1.2, 0.015, m);
  addBox(b.trim, 0.14, 2.62, 0.2, -0.69, 1.31, 0.04, m);
  addBox(b.trim, 0.14, 2.62, 0.2, 0.69, 1.31, 0.04, m);
  addBox(b.trim, 1.54, 0.17, 0.24, 0, 2.63, 0.04, m);
  if (rng() < 0.42) {
    addBox(b.iron, 0.04, 0.29, 0.05, 0.43, 1.15, 0.08, m);
  }
}

function addShopWindow(b, matrix, x, depth, rng) {
  const m = houseMatrix(matrix, x, 0, depth / 2 + 0.06);
  addBox(rng() < 0.34 ? b.litPanes : b.panes, 1.5, 1.65, 0.06, 0, 1.5, 0.015, m);
  addBox(b.trim, 0.055, 1.56, 0.08, 0, 1.5, 0.055, m);
  addBox(b.trim, 1.42, 0.055, 0.08, 0, 1.66, 0.055, m);
  addBox(b.trim, 0.13, 1.9, 0.18, -0.82, 1.48, 0.04, m);
  addBox(b.trim, 0.13, 1.9, 0.18, 0.82, 1.48, 0.04, m);
  addBox(b.trim, 1.78, 0.15, 0.24, 0, 2.43, 0.05, m);
  addBox(b.stone, 1.8, 0.12, 0.35, 0, 0.55, 0.08, m);
  if (rng() < 0.55) {
    addBox(b.wood, 1.7, 0.12, 0.5, 0, 0.48, 0.38, m);
  }
}

function addGroundWindow(b, matrix, x, depth, rng) {
  const m = houseMatrix(matrix, x, 0, depth / 2 + 0.055);
  addBox(rng() < 0.35 ? b.litPanes : b.panes, 0.82, 1.22, 0.06, 0, 1.62, 0.015, m);
  addBox(b.trim, 0.11, 1.44, 0.17, -0.48, 1.62, 0.04, m);
  addBox(b.trim, 0.11, 1.44, 0.17, 0.48, 1.62, 0.04, m);
  addBox(b.trim, 1.06, 0.13, 0.2, 0, 2.31, 0.04, m);
  addBox(b.stone, 1.08, 0.1, 0.3, 0, 0.98, 0.06, m);
  for (const barX of [-0.24, 0, 0.24]) {
    addBox(b.iron, 0.035, 1.24, 0.035, barX, 1.62, 0.09, m);
  }
}

function addWindowGeo(b, matrix, opts) {
  const { lit, shutters, balcony, flowers, simple, rng } = opts;
  addBox(lit ? b.litPanes : b.panes, 0.94, 1.42, 0.06, 0, 0, 0.015, matrix);
  if (simple) {
    addBox(b.trim, 1.18, 0.12, 0.18, 0, 0.79, 0.04, matrix);
    addBox(b.trim, 1.28, 0.09, 0.27, 0, -0.82, 0.07, matrix);
    return;
  }
  addBox(b.trim, 0.12, 1.7, 0.16, -0.55, 0, 0.04, matrix);
  addBox(b.trim, 0.12, 1.7, 0.16, 0.55, 0, 0.04, matrix);
  addBox(b.trim, 1.22, 0.14, 0.2, 0, 0.79, 0.04, matrix);
  addBox(b.trim, 1.32, 0.09, 0.28, 0, -0.82, 0.07, matrix);

  if (shutters) {
    const color = pick(rng, SHUTTER_COLORS);
    for (const side of [-1, 1]) {
      const leaf = new THREE.BoxGeometry(0.46, 1.48, 0.05);
      leaf.rotateY(side * 0.5);
      leaf.translate(side * 0.92, 0, 0.16);
      paint(leaf, color);
      leaf.applyMatrix4(matrix);
      b.shutters.push(leaf);
    }
  }

  if (balcony) {
    addBox(b.trim, 1.8, 0.1, 0.55, 0, -0.92, 0.3, matrix);
    addBox(b.iron, 1.82, 0.06, 0.06, 0, -0.06, 0.55, matrix);
    for (let i = 0; i < 6; i++) {
      addBox(
        b.iron,
        0.04,
        0.85,
        0.04,
        -0.78 + i * 0.312,
        -0.47,
        0.55,
        matrix,
      );
    }
    for (const side of [-1, 1]) {
      addBox(b.iron, 0.04, 0.06, 0.5, side * 0.89, -0.06, 0.32, matrix);
    }
  }

  if (flowers) {
    addBox(b.terracotta, 0.85, 0.24, 0.26, 0, -0.74, 0.18, matrix);
    for (const x of [-0.25, 0, 0.25]) {
      const bush = new THREE.IcosahedronGeometry(0.14, 0);
      bush.translate(x, -0.58, 0.18);
      bush.applyMatrix4(matrix);
      b.foliage.push(bush);
    }
  }
}

function addAwning(b, matrix, x, y, width, depth) {
  const canopy = new THREE.PlaneGeometry(width, 1.6, 1, 1);
  canopy.rotateX(-HALF_PI);
  canopy.rotateX(-0.12);
  canopy.translate(x, y, depth / 2 + 0.82);
  canopy.applyMatrix4(matrix);
  b.awnings.push(canopy);

  for (const side of [-1, 1]) {
    addBox(
      b.iron,
      0.035,
      0.035,
      1.15,
      x + side * width * 0.45,
      y + 0.02,
      depth / 2 + 0.62,
      matrix,
    );
  }
}

function addLaundry(b, matrix, width, y, depth, rng) {
  const length = width * 0.65;
  addBox(b.iron, length, 0.025, 0.025, 0, y, depth / 2 + 0.44, matrix);

  const count = 3 + Math.floor(rng() * 3);
  for (let i = 0; i < count; i++) {
    const cloth = new THREE.PlaneGeometry(0.38 + rng() * 0.18, 0.5 + rng() * 0.28);
    cloth.rotateZ((rng() - 0.5) * 0.14);
    cloth.translate(
      -length / 2 + (i + 1) * (length / (count + 1)),
      y - 0.34,
      depth / 2 + 0.44,
    );
    paint(cloth, pick(rng, CLOTH_COLORS));
    cloth.applyMatrix4(matrix);
    b.cloth.push(cloth);
  }
}

function addWallLantern(b, matrix, width, depth, rng) {
  const side = rng() < 0.5 ? -1 : 1;
  const x = side * Math.min(width / 2 - 0.45, width * 0.35);
  addBox(b.iron, 0.06, 0.06, 0.42, x, 3.35, depth / 2 + 0.22, matrix);
  addBox(b.iron, 0.055, 0.32, 0.055, x, 3.18, depth / 2 + 0.4, matrix);
  addBox(b.lampGlass, 0.25, 0.34, 0.25, x, 2.98, depth / 2 + 0.4, matrix);
  addBox(b.iron, 0.34, 0.05, 0.34, x, 3.18, depth / 2 + 0.4, matrix);
  addBox(b.iron, 0.05, 0.12, 0.05, x, 2.79, depth / 2 + 0.4, matrix);
}

/* ------------------------------------------------------------------ */
/* Ground plane and street furniture                                   */
/* ------------------------------------------------------------------ */

function addCurbs(b, block) {
  const { x, z, w, d } = block;
  const h = 0.11;
  const t = 0.62;
  addBox(b.stone, w + 1.35, h, t, x, h / 2, z + d / 2 + t / 2, null);
  addBox(b.stone, w + 1.35, h, t, x, h / 2, z - d / 2 - t / 2, null);
  addBox(b.stone, t, h, d + 1.35, x + w / 2 + t / 2, h / 2, z, null);
  addBox(b.stone, t, h, d + 1.35, x - w / 2 - t / 2, h / 2, z, null);
}

function addStreets(b) {
  const horizontal = [
    [34.75, -150, 150, 4.5],
    [61.5, -150, 150, 5],
    [88.5, -150, 150, 5],
    [6.5, -150, -46.5, 5],
    [6.5, 46.5, 150, 5],
    [-20.5, -150, -46.5, 5],
    [-20.5, 46.5, 150, 5],
    [-47.5, -150, -46.5, 5],
    [-47.5, 46.5, 150, 5],
    [-74.5, -150, -46.5, 5],
    [-74.5, 46.5, 150, 5],
  ];
  for (const [z, x0, x1, width] of horizontal) {
    addStreetRect(b, (x0 + x1) / 2, z, x1 - x0, width, 0.018);
  }

  const vertical = [
    [-108.5, -99, 113, 5],
    [108.5, -99, 113, 5],
    [-77.5, -99, 113, 5],
    [77.5, -99, 113, 5],
    [-46.5, -99, 113, 4.1],
    [46.5, -99, 113, 4.1],
    [-15.5, 36, 113, 5],
    [15.5, 36, 113, 5],
  ];
  for (const [x, z0, z1, width] of vertical) {
    addStreetRect(b, x, (z0 + z1) / 2, width, z1 - z0, 0.024);
  }
}

function addStreetRect(b, x, z, w, d, y) {
  const geo = new THREE.PlaneGeometry(w, d);
  geo.rotateX(-HALF_PI);
  geo.translate(x, y, z);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, pos.getX(i) / 3.8, pos.getZ(i) / 3.8);
  }
  b.streets.push(geo);
}

function addStreetLamps(b, colliders) {
  // Lamps stand at the edge of the carriageway, against a block corner, so the
  // narrow lanes stay passable. The original set sat in the middle of each
  // intersection and read like bollards.
  const spots = [
    [-48.4, -44.6], [48.4, -44.6],
    [-48.4, 3.6], [48.4, 3.6],
    [-48.4, 33.0], [48.4, 33.0],
    [-13.0, 59.6], [13.0, 63.4],
    [-13.0, 86.2], [13.0, 90.8],
    [-79.8, 9.4], [79.8, 9.4],
  ];

  for (const [x, z] of spots) {
    addBox(b.stone, 0.42, 0.28, 0.42, x, 0.14, z, null);
    const post = new THREE.CylinderGeometry(0.055, 0.085, 3.4, 6);
    post.translate(x, 1.86, z);
    b.iron.push(post);

    addBox(b.iron, 0.62, 0.055, 0.055, x + 0.27, 3.53, z, null);
    addBox(b.iron, 0.055, 0.32, 0.055, x + 0.55, 3.36, z, null);
    addBox(b.lampGlass, 0.27, 0.36, 0.27, x + 0.55, 3.15, z, null);
    addBox(b.iron, 0.36, 0.045, 0.36, x + 0.55, 3.37, z, null);
    addBox(b.iron, 0.045, 0.12, 0.045, x + 0.55, 2.94, z, null);
    colliders.circles.push({ x, z, r: 0.34 });
  }
}

/* ------------------------------------------------------------------ */
/* Outlying villas                                                     */
/* ------------------------------------------------------------------ */

function addOutskirts(b, materials, rng) {
  const clusters = [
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

  for (const [cx, cz, count, rot] of clusters) {
    const group = new THREE.Matrix4().compose(
      new THREE.Vector3(cx, 0, cz),
      new THREE.Quaternion().setFromAxisAngle(UP, rot),
      ONE,
    );
    for (let i = 0; i < count; i++) {
      const w = 6.4 + rng() * 4.2;
      const d = 5.2 + rng() * 3.2;
      const h = 3.7 + rng() * 3.0;
      const x = (i - (count - 1) / 2) * 9.4 + (rng() - 0.5) * 1.8;
      const z = (rng() - 0.5) * 5.4;
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(x, 0, z),
        new THREE.Quaternion().setFromAxisAngle(UP, (rng() - 0.5) * 0.3),
        ONE,
      );
      const world = group.clone().multiply(m);
      const plasterIndex = Math.floor(rng() * materials.plasters.length);
      addBox(b.bodies[plasterIndex], w, h, d, 0, h / 2, 0, world);
      const roof = makeHipRoof(w + 1.0, d + 1.0, 1.6 + rng() * 0.8);
      roof.translate(0, h, 0);
      roof.applyMatrix4(world);
      b.roofs[Math.floor(rng() * b.roofs.length)].push(roof);
      const chimneyX = (rng() - 0.5) * w * 0.5;
      addBox(b.stone, 0.44, 1.5, 0.44, chimneyX, h + 0.6, 0, world);
      addBox(b.trim, 0.64, 0.1, 0.64, chimneyX, h + 1.36, 0, world);

      addBox(b.doorPanels, 1.05, 1.95, 0.08, 0, 0.98, d / 2 + 0.03, world);
      for (const wx of [-w * 0.28, w * 0.28]) {
        addBox(
          rng() < 0.2 ? b.litPanes : b.panes,
          0.7,
          0.95,
          0.06,
          wx,
          h * 0.62,
          d / 2 + 0.03,
          world,
        );
      }

      const cypressX = x + (rng() < 0.5 ? -1 : 1) * (w / 2 + 2.2);
      const cypressZ = z + (rng() - 0.5) * 3;
      const cone = new THREE.ConeGeometry(0.62 + rng() * 0.2, 4.4 + rng() * 1.8, 7);
      cone.translate(cypressX, 2.2, cypressZ);
      cone.applyMatrix4(group);
      b.cypress.push(cone);
      const trunk = new THREE.CylinderGeometry(0.08, 0.12, 1.0, 5);
      trunk.translate(cypressX, 0.5, cypressZ);
      trunk.applyMatrix4(group);
      b.iron.push(trunk);
    }
  }
}

/* ------------------------------------------------------------------ */
/* City wall                                                           */
/* ------------------------------------------------------------------ */

function addCityWall(b, rng) {
  const WX = 148;
  const WZ = 120.5;
  const H = 7.0;
  const T = 1.7;

  // The south wall has two gates where the cypress avenues leave town. The
  // side walls have a single gate on the main cross street.
  addWallX(b, -WX, -19.5, WZ, H, T);
  addWallX(b, -11.5, 11.5, WZ, H, T);
  addWallX(b, 19.5, WX, WZ, H, T);

  for (const x of [-WX, WX]) {
    addWallZ(b, x, -108, 57.5, H, T);
    addWallZ(b, x, 65.5, WZ, H, T);
  }

  addGateX(b, -15.5, WZ, H, rng);
  addGateX(b, 15.5, WZ, H, rng);
  addGateZ(b, -WX, 61.5, H, rng);
  addGateZ(b, WX, 61.5, H, rng);

  // Corner bastions and a few intermediate towers articulate the long wall.
  const towers = [
    [-WX, WZ, 12.2], [WX, WZ, 12.2],
    [-WX, -108, 10.8], [WX, -108, 10.8],
    [-WX, 20, 10.6], [WX, 20, 10.6],
    [-WX, 90, 10.4], [WX, 90, 10.4],
  ];
  for (const [x, z, h] of towers) addBastion(b, x, z, h, rng);
}

function addWallX(b, x0, x1, z, h, t) {
  const len = x1 - x0;
  if (len <= 0.2) return;
  const cx = (x0 + x1) / 2;
  addBox(b.stone, len, h, t, cx, h / 2, z, null);
  addBox(b.trim, len + 0.12, 0.18, t + 0.22, cx, h + 0.09, z, null);
  for (let x = x0 + 1.5; x <= x1 - 1.5; x += 3.2) {
    addBox(b.stone, 0.9, 0.82, t * 0.38, x, h + 0.5, z + t * 0.28, null);
  }
}

function addWallZ(b, x, z0, z1, h, t) {
  const len = z1 - z0;
  if (len <= 0.2) return;
  const cz = (z0 + z1) / 2;
  addBox(b.stone, t, h, len, x, h / 2, cz, null);
  addBox(b.trim, t + 0.22, 0.18, len + 0.12, x, h + 0.09, cz, null);
  for (let z = z0 + 1.5; z <= z1 - 1.5; z += 3.2) {
    addBox(b.stone, t * 0.64, 0.82, 0.9, x, h + 0.5, z, null);
  }
}

function addGateX(b, gx, z, H, rng) {
  const h = H + 4.2;
  for (const side of [-1, 1]) addGateTower(b, gx + side * 6, z, h, rng);
  addBox(b.stone, 8.5, 1.7, 1.8, gx, H + 0.85, z, null);
  addBox(b.trim, 8.8, 0.16, 2.0, gx, H + 1.78, z, null);
  for (let x = gx - 3.0; x <= gx + 3.0; x += 1.7) {
    addBox(b.stone, 0.8, 0.78, 0.9, x, H + 2.25, z, null);
  }
  for (const side of [-1, 1]) addGateLantern(b, gx + side * 2.2, H, z);
}

function addGateZ(b, x, gz, H, rng) {
  const h = H + 4.2;
  for (const side of [-1, 1]) addGateTower(b, x, gz + side * 6, h, rng);
  addBox(b.stone, 1.8, 1.7, 8.5, x, H + 0.85, gz, null);
  addBox(b.trim, 2.0, 0.16, 8.8, x, H + 1.78, gz, null);
  for (let z = gz - 3.0; z <= gz + 3.0; z += 1.7) {
    addBox(b.stone, 0.9, 0.78, 0.8, x, H + 2.25, z, null);
  }
  for (const side of [-1, 1]) addGateLantern(b, x, H, gz + side * 2.2);
}

function addGateLantern(b, x, H, z) {
  addBox(b.iron, 0.045, 0.42, 0.045, x, H - 0.21, z, null);
  addBox(b.iron, 0.42, 0.05, 0.42, x, H - 0.45, z, null);
  addBox(b.lampGlass, 0.32, 0.38, 0.32, x, H - 0.65, z, null);
  addBox(b.iron, 0.38, 0.05, 0.38, x, H - 0.85, z, null);
}

function addGateTower(b, x, z, h, rng) {
  const w = 4.0;
  addBox(b.stone, w, h, w, x, h / 2, z, null);
  addBox(b.trim, w + 0.3, 0.2, w + 0.3, x, h + 0.1, z, null);
  const roof = makeHipRoof(w + 0.8, w + 0.8, 1.4);
  roof.translate(x, h + 0.2, z);
  b.roofs[Math.floor(rng() * b.roofs.length)].push(roof);
}

function addBastion(b, x, z, h) {
  const w = 6.0;
  addBox(b.stone, w, h, w, x, h / 2, z, null);
  addBox(b.trim, w + 0.34, 0.22, w + 0.34, x, h + 0.11, z, null);
  for (const side of [-1, 1]) {
    for (const t of [-1.65, 0, 1.65]) {
      addBox(b.stone, 0.9, 0.82, 0.55, x + t, h + 0.52, z + side * 2.85, null);
      addBox(b.stone, 0.55, 0.82, 0.9, x + side * 2.85, h + 0.52, z + t, null);
    }
  }
}

/* ------------------------------------------------------------------ */
/* Neighbourhood towers                                                */
/* ------------------------------------------------------------------ */

function addTowers(b, rng) {
  // Slender medieval towers rise out of three distant blocks, breaking up the
  // otherwise even roofline without competing with the duomo and campanile.
  const towers = [
    { x: -62, z: 75, height: 21.2, clock: true },
    { x: 93, z: 20, height: 18.6, clock: false },
    { x: -124, z: -34, height: 19.4, clock: false },
  ];
  for (const tower of towers) addTower(b, tower, rng);
}

function addTower(b, { x, z, height, clock }, rng) {
  const w = 4.6;
  const d = 4.6;

  addBox(b.stone, w, height, d, x, height / 2, z, null);
  addBox(b.stone, w + 0.8, 1.4, d + 0.8, x, 0.7, z, null);
  addBox(b.trim, w + 0.32, 0.2, d + 0.32, x, height - 0.15, z, null);
  addBox(b.trim, w + 0.18, 0.14, d + 0.18, x, height * 0.55, z, null);

  const faces = [
    [0, d / 2 + 0.035, 0],
    [0, -d / 2 - 0.035, Math.PI],
    [w / 2 + 0.035, 0, HALF_PI],
    [-w / 2 - 0.035, 0, -HALF_PI],
  ];

  for (const [dx, dz, rot] of faces) {
    const q = new THREE.Quaternion().setFromAxisAngle(UP, rot);
    for (const y of [5.2, height * 0.5, height - 3.2]) {
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(x + dx, y, z + dz),
        q,
        ONE,
      );
      addBox(b.panes, 0.5, 1.2, 0.06, 0, 0, 0.015, m);
      addBox(b.trim, 0.68, 0.1, 0.16, 0, -0.66, 0.04, m);
    }

    // A tall belfry opening under the eaves.
    const belfry = new THREE.Matrix4().compose(
      new THREE.Vector3(x + dx, height - 2.4, z + dz),
      q,
      ONE,
    );
    addBox(b.panes, 1.04, 1.8, 0.06, 0, 0, 0.02, belfry);
    addBox(b.trim, 0.16, 2.2, 0.18, -0.72, 0, 0.05, belfry);
    addBox(b.trim, 0.16, 2.2, 0.18, 0.72, 0, 0.05, belfry);
    addBox(b.trim, 1.62, 0.16, 0.22, 0, 1.03, 0.05, belfry);
    addBox(b.trim, 1.44, 0.12, 0.2, 0, -0.95, 0.05, belfry);
  }

  if (clock) {
    const disc = new THREE.CylinderGeometry(0.72, 0.72, 0.08, 20);
    disc.rotateX(HALF_PI);
    disc.translate(x, height - 5.6, z + d / 2 + 0.11);
    b.trim.push(disc);
    addBox(b.iron, 0.06, 0.5, 0.04, x, height - 5.35, z + d / 2 + 0.17, null);
    addBox(b.iron, 0.34, 0.06, 0.04, x + 0.14, height - 5.6, z + d / 2 + 0.17, null);
  }

  const roof = makeHipRoof(w + 1.1, d + 1.1, 1.8);
  roof.translate(x, height, z);
  b.roofs[Math.floor(rng() * b.roofs.length)].push(roof);

  const finial = new THREE.SphereGeometry(0.18, 8, 6);
  finial.translate(x, height + 1.94, z);
  b.trim.push(finial);

  addBox(b.trim, w + 0.9, 0.09, d + 0.9, x, height + 0.06, z, null);
}

/* ------------------------------------------------------------------ */
/* Countryside edges                                                   */
/* ------------------------------------------------------------------ */

function addCountryside(b, rng) {
  const cypress = (x, z, s) => {
    const cone = new THREE.ConeGeometry(0.56 * s, 4.4 * s, 7);
    cone.translate(x, 2.2 * s, z);
    b.cypress.push(cone);
    const trunk = new THREE.CylinderGeometry(0.07 * s, 0.1 * s, 0.7 * s, 5);
    trunk.translate(x, 0.35 * s, z);
    b.wood.push(trunk);
  };

  const pine = (x, z, s) => {
    const trunk = new THREE.CylinderGeometry(0.24 * s, 0.42 * s, 5.4 * s, 6);
    trunk.translate(x, 2.7 * s, z);
    b.wood.push(trunk);
    const canopy = new THREE.IcosahedronGeometry(2.4 * s, 0);
    canopy.scale(1.3, 0.5, 1.3);
    canopy.translate(x, 5.05 * s, z);
    b.foliage.push(canopy);
    const cluster = new THREE.IcosahedronGeometry(1.45 * s, 0);
    cluster.scale(1.1, 0.52, 1.1);
    cluster.translate(x + 1.7 * s, 4.7 * s, z + 0.5 * s);
    b.foliage.push(cluster);
    const cluster2 = new THREE.IcosahedronGeometry(1.2 * s, 0);
    cluster2.scale(1.05, 0.5, 1.05);
    cluster2.translate(x - 1.4 * s, 4.55 * s, z - 0.8 * s);
    b.foliage.push(cluster2);
  };

  const dirtRoad = (x, z, w, d) => {
    const geo = new THREE.PlaneGeometry(w, d);
    geo.rotateX(-HALF_PI);
    geo.translate(x, 0.012, z);
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, pos.getX(i) / 3.8, pos.getZ(i) / 3.8);
    }
    b.gravel.push(geo);
  };

  // The gate roads continue into the fields so the walls read as real exits
  // from the city rather than a fence at the edge of the paving.
  for (const x of [-15.5, 15.5]) dirtRoad(x, 160, 5.2, 79);
  dirtRoad(178, 61.5, 60, 5.2);
  dirtRoad(-178, 61.5, 60, 5.2);

  // Two cypress avenues leave the city to the south.
  for (const avenueX of [-15.5, 15.5]) {
    for (let z = 124; z <= 202; z += 9.5) {
      for (const side of [-1, 1]) {
        if (rng() < 0.14) continue;
        cypress(
          avenueX + side * (4.5 + rng() * 1.1),
          z + (rng() - 0.5) * 2.2,
          0.82 + rng() * 0.5,
        );
      }
    }
  }

  // A loose tree belt around the other three sides hides the edge of the
  // paving and makes the city sit in its valley.
  for (let x = -142; x <= 142; x += 9) {
    if (Math.abs(x) < 28) continue;
    cypress(x + (rng() - 0.5) * 3.4, 126 + rng() * 9, 0.8 + rng() * 0.5);
  }
  for (let z = -92; z <= 110; z += 10.5) {
    cypress(154 + rng() * 9, z + (rng() - 0.5) * 2.4, 0.8 + rng() * 0.5);
    cypress(-154 - rng() * 9, z + (rng() - 0.5) * 2.4, 0.8 + rng() * 0.5);
  }

  const pines = [
    [-139, 124, 1.1], [-100, 137, 0.9], [-42, 128, 1.0],
    [58, 134, 1.15], [113, 126, 0.95], [158, 100, 1.05],
    [-158, 62, 1.0], [-158, 20, 0.95], [153, 52, 1.0],
    [159, -12, 0.9], [-152, -60, 1.05], [151, -72, 0.95],
    [-72, 140, 0.95], [24, 142, 1.05],
  ];
  for (const [x, z, s] of pines) pine(x, z, s);
}

/* ------------------------------------------------------------------ */
/* Batches                                                             */
/* ------------------------------------------------------------------ */

function createBatches(materials, textures) {
  const streetTex = textures.paving.clone();
  streetTex.repeat.set(1, 1);
  streetTex.needsUpdate = true;

  const gravelTex = textures.paving.clone();
  gravelTex.repeat.set(1, 1);
  gravelTex.needsUpdate = true;

  return {
    bodies: materials.plasters.map(() => []),
    roofs: materials.roofMats.map(() => []),
    trim: [],
    stone: [],
    terracotta: [],
    panes: [],
    litPanes: [],
    shutters: [],
    doorPanels: [],
    iron: [],
    wood: [],
    awnings: [],
    cloth: [],
    lampGlass: [],
    foliage: [],
    cypress: [],
    streets: [],
    gravel: [],
    streetMaterial: new THREE.MeshStandardMaterial({
      map: streetTex,
      color: 0xb8aa91,
      roughness: 0.97,
    }),
    gravelMaterial: new THREE.MeshStandardMaterial({
      map: gravelTex,
      color: 0xcdb18a,
      roughness: 1,
    }),
    shutterMaterial: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.9,
      vertexColors: true,
    }),
    clothMaterial: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.96,
      side: THREE.DoubleSide,
      vertexColors: true,
    }),
    lampMaterial: new THREE.MeshStandardMaterial({
      color: 0x24160c,
      emissive: 0xff9a52,
      emissiveIntensity: 2.1,
      roughness: 0.45,
    }),
    materials,
  };
}

function finalize(world, b) {
  for (let i = 0; i < b.bodies.length; i++) {
    addMerged(world, b.bodies[i], b.materials.plasters[i], `district-bodies-${i}`, true, true);
  }
  for (let i = 0; i < b.roofs.length; i++) {
    addMerged(world, b.roofs[i], b.materials.roofMats[i], `district-roofs-${i}`, true, true);
  }

  const m = b.materials;
  addMerged(world, b.trim, m.trim, 'district-trim', true);
  addMerged(world, b.stone, m.stoneBase, 'district-stone', true, true);
  addMerged(world, b.terracotta, m.terracotta, 'district-terracotta', true);
  addMerged(world, b.panes, m.windowPane, 'district-panes');
  addMerged(world, b.litPanes, m.windowPaneLit, 'district-lit-panes');
  addMerged(world, b.shutters, b.shutterMaterial, 'district-shutters', true);
  addMerged(world, b.doorPanels, m.doorPanel, 'district-doors', true);
  addMerged(world, b.iron, m.iron, 'district-iron', true);
  addMerged(world, b.wood, m.wood, 'district-wood', true);
  addMerged(world, b.awnings, m.awning, 'district-awnings', true);
  addMerged(world, b.cloth, b.clothMaterial, 'district-cloth', true);
  addMerged(world, b.lampGlass, b.lampMaterial, 'district-lamp-glass');
  addMerged(world, b.foliage, m.foliageLight, 'district-foliage', true);
  addMerged(world, b.cypress, m.foliage, 'district-cypress', true);
  addMerged(world, b.streets, b.streetMaterial, 'district-streets', true);
  addMerged(world, b.gravel, b.gravelMaterial, 'district-gravel-roads', true);
}

function addMerged(world, geometries, material, name, receive = false, cast = false) {
  if (!geometries || geometries.length === 0) return null;
  const merged = mergeGeometries(geometries, false);
  if (!merged) {
    console.warn(`[district] could not merge ${name}`);
    return null;
  }
  merged.computeBoundingSphere();
  const mesh = new THREE.Mesh(merged, material);
  mesh.name = name;
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  mesh.frustumCulled = false;
  world.add(mesh);
  return mesh;
}

/* ------------------------------------------------------------------ */
/* Geometry helpers                                                    */
/* ------------------------------------------------------------------ */

function addBox(list, w, h, d, x, y, z, matrix) {
  const geo = new THREE.BoxGeometry(w, h, d);
  geo.translate(x, y, z);
  if (matrix) geo.applyMatrix4(matrix);
  list.push(geo);
}

function houseMatrix(parent, x, y, z) {
  const local = new THREE.Matrix4().makeTranslation(x, y, z);
  return parent.clone().multiply(local);
}

function sideMatrix(parent, x, y, z, side) {
  const local = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromAxisAngle(UP, side > 0 ? HALF_PI : -HALF_PI),
    ONE,
  );
  return parent.clone().multiply(local);
}

function paint(geo, color) {
  const c = new THREE.Color(color);
  const count = geo.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}
