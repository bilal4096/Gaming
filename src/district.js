import * as THREE from 'three';
import { mergeSafe, makeHipRoof, makeGableRoof, buildOrganicCypressParts } from './geometry.js';
import { mulberry32, pick, clamp } from './util.js';
import { CITY_COURTYARDS } from './cityRules.js';
import {
  buildCityCourtyardAddition,
  addCitySkyBridgesAndGarlands,
  addQuadrantProps,
} from './cityLandmarks.js';
import {
  computeRoofFeatureLayout,
  computeRoofSurfaceY,
  computeJettiedGroundFaceDepth,
  filterUpperWindowColumns,
  computeOutskirtVillaSlots,
  computeTimberPostXs,
} from './houseRules.js';

/**
 * The dense city around the piazza. The hero palazzi in city.js frame the
 * square; this module fills the rest of the valley with attached Tuscan
 * townhouses, narrow streets, shopfronts, roof terraces, lamps and outlying
 * villas. Everything is merged by material so the extra neighbourhoods cost
 * only a handful of draw calls.
 */

const X_CENTERS = [-124, -93, -62, -31, 0, 31, 62, 93, 124];
const Z_CENTERS = [-88, -61, -34, -7, 20, 48, 75, 102];
const BLOCK_W = 21.8;
const BLOCK_D = 17.6;
const UP = new THREE.Vector3(0, 1, 0);
const ONE = new THREE.Vector3(1, 1, 1);
const HALF_PI = Math.PI / 2;

const SHUTTER_COLORS = [0x596047, 0x6e5138, 0x4b594e, 0x7b6349, 0x545b45];
const CLOTH_COLORS = [0xe6dcc6, 0xd9c9a8, 0xa9573f, 0x6d7a69, 0xc7b38d, 0x8f3831];

// Nine open public squares & landmarks carved directly into city blocks so
// Crestfall breathes with gathering places, trees, activities and relics.
const COURTYARDS = new Map(CITY_COURTYARDS.map((c) => [c.key, c.kind]));

export function buildDistricts(world, materials, textures, colliders) {
  const rng = mulberry32(14760926);
  const b = createBatches(materials, textures);
  const blocks = [];
  const activities = [];
  const relics = [];
  const animated = {
    forgeLights: [],
    brazierLights: [],
    relicMeshes: [],
    armillaries: [],
    bellPivot: null,
    bellSwing: 0,
  };

  for (const z of Z_CENTERS) {
    const south = z >= 48;
    for (const x of X_CENTERS) {
      // The piazza and its hero palazzi already occupy the central block.
      if (!south && Math.abs(x) < 49) continue;

      const courtyardKind = COURTYARDS.get(`${x},${z}`) || null;
      if (courtyardKind) {
        const court = { x, z, w: BLOCK_W + 1.2, d: BLOCK_D + 1.2, kind: courtyardKind };
        blocks.push(court);
        buildCourtyard(world, court, b, materials, textures, colliders, activities, relics, animated, rng);
        continue;
      }

      const w = BLOCK_W - rng() * 1.1;
      const d = BLOCK_D - rng() * 1.1;
      const block = {
        x,
        z,
        w,
        d,
        detail: detailFor(x, z),
        baseHeight: 8.3 + rng() * 4.5,
      };
      blocks.push(block);
      addBlock(block, b, materials, colliders, rng);
      addCurbs(b, block);
      addSidewalkProps(b, block, colliders, rng);
      addQuadrantProps(b, block, colliders, rng, { addBox, paint });
      colliders.boxes.push({ x, z, hw: w / 2 + 0.1, hd: d / 2 + 0.1 });
    }
  }

  addCityWall(b, rng);
  addTowers(b, rng);
  addStreets(b);
  addStreetLamps(b, colliders);
  addCitySkyBridgesAndGarlands(b, rng, { addBox, paint });
  addPiazzaActivities(world, b, activities, colliders, animated);
  addFrontierRelics(world, materials, textures, relics, animated, colliders);
  addOutskirts(b, materials, rng);
  addCountryside(b, rng);

  finalize(world, b);
  return {
    blocks,
    activities,
    relics,
    triggerForge() {
      for (const fl of animated.forgeLights) fl.boost = 1.0;
    },
    triggerBrazier() {
      for (const bl of animated.brazierLights) bl.boost = 1.0;
    },
    triggerBell() {
      animated.bellSwing = 1.0;
    },
    triggerArmillary() {
      for (const arm of animated.armillaries) arm.boost = 1.0;
    },
    update(t, dt) {
      for (const fl of animated.forgeLights) {
        fl.boost = Math.max(0, fl.boost - dt * 0.45);
        const flicker = Math.sin(t * 17.3) * 0.12 + Math.sin(t * 29.1) * 0.08;
        fl.light.intensity = 2.6 + fl.boost * 5.2 + flicker;
      }
      for (const bl of animated.brazierLights) {
        bl.boost = Math.max(0, bl.boost - dt * 0.4);
        const flicker = Math.sin(t * 14.7) * 0.15 + Math.cos(t * 23.4) * 0.09;
        bl.light.intensity = 2.2 + bl.boost * 4.8 + flicker;
      }
      if (animated.bellPivot) {
        if (animated.bellSwing > 0.001) {
          animated.bellSwing = Math.max(0, animated.bellSwing - dt * 0.32);
          animated.bellPivot.rotation.z = Math.sin(t * 7.5) * 0.34 * animated.bellSwing;
        } else {
          animated.bellPivot.rotation.z *= Math.exp(-dt * 4);
        }
      }
      for (const arm of animated.armillaries) {
        arm.boost = Math.max(0, arm.boost - dt * 0.38);
        const rate = 0.28 + arm.boost * 1.9;
        arm.outerRing.rotation.y += dt * rate * 0.7;
        arm.midRing.rotation.z += dt * rate * 1.05;
        arm.innerRing.rotation.x += dt * rate * 1.45;
      }
      for (const rm of animated.relicMeshes) {
        if (!rm.visible) continue;
        rm.rotation.y = t * 1.25 + rm.userData.phase;
        rm.position.y = rm.userData.baseY + Math.sin(t * 2.2 + rm.userData.phase) * 0.11;
      }
    },
  };
}

/* ------------------------------------------------------------------ */
/* Block and house generation                                          */
/* ------------------------------------------------------------------ */

function detailFor(x, z) {
  const ax = Math.abs(x);
  if (z >= 48) {
    if (ax <= 62 && z <= 75) return 2;
    if (ax <= 93) return 2;
    return 1;
  }
  if (ax <= 62 && z >= -61) return 2;
  if (ax <= 93) return 1;
  return 1;
}

function addBlock(block, b, materials, colliders, rng) {
  const { x, z, w, d, detail } = block;
  const alley = 3.2;
  const rowDepth = (d - alley) / 2;

  // Two rows of houses separated by a wider cobbled light-well / footpath,
  // with occasional cross-block breezeways and varied individual house setbacks.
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
  const minW = 4.6;
  const maxW = 7.6;
  const widths = partition(width, minW, maxW, rng);
  const gapIndex = widths.length >= 3 && rng() < 0.42 ? Math.floor(widths.length / 2) : -1;

  let cursor = cx - width / 2;
  for (let i = 0; i < widths.length; i++) {
    const houseWidth = widths[i];
    const centerX = cursor + houseWidth / 2;
    cursor += houseWidth;

    // Carve an open arched breezeway gap in the middle of selected blocks
    if (i === gapIndex) {
      addArchwayPassage(b, centerX, facadeZ - outward * (depth / 2), outward, houseWidth, depth);
      continue;
    }

    const setback = (rng() - 0.5) * 0.72;
    const houseDepth = Math.max(5.2, depth - Math.abs(setback) * 0.55);
    const position = new THREE.Vector3(
      centerX,
      0,
      facadeZ - outward * (houseDepth / 2 + Math.max(0, setback)),
    );
    const quaternion = new THREE.Quaternion().setFromAxisAngle(
      UP,
      outward > 0 ? 0 : Math.PI,
    );
    const matrix = new THREE.Matrix4().compose(position, quaternion, ONE);

    const side = i === 0
      ? (outward > 0 ? -1 : 1)
      : i === widths.length - 1
        ? (outward > 0 ? 1 : -1)
        : 0;

    addHouse({
      width: houseWidth,
      depth: houseDepth,
      detail,
      height: clamp(
        baseHeight + (rng() - 0.5) * 3.0 + (rng() < 0.14 ? 2.5 : 0),
        7.2,
        15.8,
      ),
      matrix,
      endSide: side,
      rng,
      b,
      materials,
    });
  }
}

function addArchwayPassage(b, x, z, outward, w, d) {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, 0, z),
    new THREE.Quaternion().setFromAxisAngle(UP, outward > 0 ? 0 : Math.PI),
    ONE,
  );
  // Stone-arched overhead bridge connecting neighboring houses above a shaded passage
  addBox(b.stone, 0.75, 3.6, d, -w / 2 + 0.38, 1.8, 0, m);
  addBox(b.stone, 0.75, 3.6, d, w / 2 - 0.38, 1.8, 0, m);
  addBox(b.trim, w, 1.4, d * 0.92, 0, 4.3, 0, m);
  addBox(b.terracotta, w + 0.4, 0.25, d + 0.3, 0, 5.1, 0, m);
  addBox(b.iron, 0.05, 0.32, 0.05, 0, 3.45, d / 2 - 0.3, m);
  const lamp = new THREE.CylinderGeometry(0.14, 0.11, 0.3, 6);
  lamp.translate(0, 3.18, d / 2 - 0.3);
  lamp.applyMatrix4(m);
  b.lampGlass.push(lamp);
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
  const timbered = detail >= 1 && rng() < 0.52;
  const jettied = timbered && height > 8.6 && rng() < 0.34;
  const groundDepth = jettied ? depth - 0.36 : depth;
  const groundOffsetZ = jettied ? -0.18 : 0;

  // Body (two-tier when jettied so upper storeys overhang the lane on timber corbels)
  if (jettied) {
    addBox(b.bodies[plasterIndex], width, 3.12, groundDepth, 0, 1.56, groundOffsetZ, matrix);
    addBox(b.bodies[plasterIndex], width, height - 3.12, depth, 0, 3.12 + (height - 3.12) / 2, 0, matrix);
    addBox(b.stone, width + 0.16, 0.95, groundDepth + 0.16, 0, 0.475, groundOffsetZ, matrix);
    addBox(b.trim, width + 0.24, 0.09, groundDepth + 0.24, 0, 0.99, groundOffsetZ, matrix);
    addBox(b.wood, width + 0.12, 0.18, depth + 0.08, 0, 3.12, 0, matrix);
    const corbelCount = Math.max(3, Math.round(width / 1.5));
    for (let i = 0; i <= corbelCount; i++) {
      const cx = -width / 2 + 0.35 + (i / corbelCount) * (width - 0.7);
      addBox(b.wood, 0.16, 0.38, 0.38, cx, 2.88, depth / 2 - 0.19, matrix);
    }
  } else {
    addBox(b.bodies[plasterIndex], width, height, depth, 0, height / 2, 0, matrix);
    addBox(b.stone, width + 0.16, 0.95, depth + 0.16, 0, 0.475, 0, matrix);
    addBox(b.trim, width + 0.24, 0.09, depth + 0.24, 0, 0.99, 0, matrix);
    if (height > 7.4) {
      addBox(b.trim, width + 0.2, 0.14, depth + 0.2, 0, 3.06, 0, matrix);
    }
  }
  // Subtle upper-storey stone stringcourses break tall facades into classical tiers
  for (const bandY of [5.95, 8.85, 11.75]) {
    if (height > bandY + 1.15) {
      addBox(b.trim, width + 0.14, 0.085, depth + 0.14, 0, bandY, 0, matrix);
    }
  }
  addBox(b.trim, width + 0.36, 0.22, depth + 0.36, 0, height - 0.11, 0, matrix);
  addBox(b.trim, width + 0.24, 0.12, depth + 0.24, 0, height - 0.28, 0, matrix);

  // Carved wooden/stone eave brackets along the top cornice
  if (detail >= 1) {
    const eaveCount = Math.max(3, Math.round(width / 1.55));
    for (let i = 0; i <= eaveCount; i++) {
      const ex = -width / 2 + 0.36 + (i / eaveCount) * (width - 0.72);
      addBox(timbered ? b.wood : b.trim, 0.13, 0.24, 0.22, ex, height - 0.32, depth / 2 + 0.09, matrix);
    }
  }

  // Alternating stone quoins on exposed block corners
  if (endSide !== 0 && detail >= 1) {
    addQuoins(b, matrix, width, height, depth, endSide);
  }

  const terrace = detail >= 1 && rng() < 0.11;
  let roofInfo = null;
  if (terrace) {
    addRoofTerrace({ width, depth, height, matrix, detail, rng, b, materials });
  } else {
    const steep = rng() < 0.65;
    const roofH = steep ? 2.2 + rng() * 1.55 : 1.3 + rng() * 1.05;
    const overhang = steep ? 0.92 : 0.68;
    const roof = steep
      ? makeGableRoof(width + overhang, depth + overhang, roofH)
      : makeHipRoof(width + overhang, depth + overhang, roofH);
    roof.translate(0, height + 0.13, 0);
    roof.applyMatrix4(matrix);
    b.roofs[roofIndex].push(roof);

    roofInfo = { w: width + overhang, d: depth + overhang, roofH, isGable: steep };
    const layout = computeRoofFeatureLayout({
      w: width,
      d: depth,
      roofH,
      isGable: steep,
      overhangW: overhang,
      overhangD: overhang,
      ridgeThickness: 0.52,
      gableRidgePad: 0.16,
      hipRidgePad: 0.3,
      finialOutset: 0.1,
    });

    addBox(
      b.terracotta,
      layout.ridgeBox.sx,
      0.15,
      layout.ridgeBox.sz,
      0,
      height + 0.13 + roofH,
      0,
      matrix,
    );

    if (steep) {
      for (const fPos of layout.finialOffsets) {
        addBox(b.iron, 0.045, 0.55, 0.045, fPos.x, height + roofH + 0.3, fPos.z, matrix);
        const vane = new THREE.BoxGeometry(0.34, 0.03, 0.03);
        vane.rotateY(Math.PI / 4);
        vane.translate(fPos.x, height + roofH + 0.55, fPos.z);
        vane.applyMatrix4(matrix);
        b.iron.push(vane);
      }

      // Dormer windows jutting out of pitched roof slopes only (never flat gable ends)
      if (detail >= 1 && layout.frontSlopeAvailable && width >= 5.2 && rng() < 0.42) {
        const dormers = width >= 7.8 && rng() < 0.5 ? [-width * 0.24, width * 0.24] : [0];
        for (const dx of dormers) {
          addDormer(b, matrix, plasterIndex, roofIndex, dx, height + 0.13, depth, roofH, rng);
        }
      } else if (detail >= 1 && !layout.frontSlopeAvailable && endSide !== 0 && depth >= 6.0 && rng() < 0.38) {
        const slopeMatrix = sideMatrix(matrix, 0, 0, 0, endSide);
        addDormer(b, slopeMatrix, plasterIndex, roofIndex, 0, height + 0.13, width, roofH, rng);
      }
    }
  }

  const cols = Math.max(1, Math.round((width - 1.2) / 2.15));
  const span = Math.min(width - 1.9, (cols - 1) * 2.05);
  const columns = [];
  for (let c = 0; c < cols; c++) {
    columns.push(cols === 1 ? 0 : -span / 2 + (c / (cols - 1)) * span);
  }

  // Dark timber framing on the finer houses; a strong storybook cue.
  if (timbered) {
    addTimberFrame(b, matrix, width, height, depth, rng, columns);
  }

  // Chimneys with stepped caps and terracotta flue pots clear the roof slope cleanly.
  const chimneys = rng() < 0.78 ? (rng() < 0.32 ? 2 : 1) : 0;
  for (let i = 0; i < chimneys; i++) {
    const cx = (rng() - 0.5) * width * 0.52;
    const cz = terrace ? -depth * 0.36 : (rng() - 0.5) * depth * 0.3;
    const localRoofY = roofInfo ? computeRoofSurfaceY({ ...roofInfo, cx, cz }) : 0.4;
    const capY = height + 0.13 + localRoofY + 0.92;
    const baseY = height + 0.05;
    const shaftH = Math.max(1.2, capY - baseY);
    addBox(b.stone, 0.54, shaftH, 0.54, cx, baseY + shaftH / 2, cz, matrix);
    addBox(b.trim, 0.76, 0.14, 0.76, cx, capY, cz, matrix);
    for (const px of [-0.13, 0.13]) {
      const pot = new THREE.CylinderGeometry(0.085, 0.11, 0.38, 7);
      pot.translate(cx + px, capY + 0.24, cz);
      pot.applyMatrix4(matrix);
      b.terracotta.push(pot);
    }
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
          lit: rng() < 0.24,
          shutters: detail >= 2 && rng() < 0.35,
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
          lit: rng() < 0.14,
          shutters: detail >= 2 && rng() < 0.55,
          balcony: false,
          flowers: detail >= 2 && rng() < 0.08,
          simple: detail === 0,
          rng,
        });
      }
    }
  }

  // Ground-floor entrance, shop window, awning, and hanging wooden signboard.
  const groundFaceZ = computeJettiedGroundFaceDepth(depth, jettied);
  const shop = width > 5.4 && rng() < 0.42;
  const doorX = shop ? -width * 0.23 : 0;
  addDoor(b, matrix, doorX, groundFaceZ, rng);

  if (shop) {
    addShopWindow(b, matrix, width * 0.22, groundFaceZ, rng);
    if (detail >= 1 && rng() < 0.78) {
      addAwning(
        b,
        matrix,
        width * 0.2,
        2.55 + rng() * 0.22,
        2.2,
        groundFaceZ,
      );
    }
    if (detail >= 1 && rng() < 0.55) {
      addShopSign(b, matrix, width * 0.04, jettied ? 3.55 : 2.95, jettied ? depth : groundFaceZ, rng);
    }
  } else if (width > 6.1 && rng() < 0.65) {
    addGroundWindow(b, matrix, width * 0.26, groundFaceZ, rng);
  }

  // Decide projecting second-storey bay / oriel window first so first-floor
  // windows never collide behind or beside it.
  const hasBay = detail >= 1 && width >= 5.0 && height >= 7.8 && rng() < 0.35;
  let bayX = null;
  if (hasBay) {
    if (cols >= 3) {
      bayX = pick(rng, columns);
    } else if (cols === 2 && width >= 6.4) {
      bayX = rng() < 0.5 ? columns[0] : columns[1];
    } else {
      bayX = 0;
    }
  }

  const rows = [];
  for (let y = 4.15; y <= height - 2.05; y += 2.9) rows.push(y);

  for (let rowIdx = 0; rowIdx < rows.length; rowIdx++) {
    const y = rows[rowIdx];
    const rowCols = rowIdx === 0 ? filterUpperWindowColumns(columns, bayX, 1.45) : columns;
    for (const x of rowCols) {
      const lit = rng() < 0.15;
      const shutters = detail >= 1 && rng() < 0.66;
      const balcony = detail >= 2 && rng() < 0.18;
      const flowers = detail >= 2 && rng() < 0.13;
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
  const laundryChance = detail >= 2 ? 0.22 : detail === 1 ? 0.08 : 0;
  if (height > 8 && rng() < laundryChance) {
    addLaundry(b, matrix, width, 5.55 + rng() * 1.8, depth, rng);
  }

  // A little bracket lantern mounted on the upper storey above the entry.
  if (detail >= 1 && rng() < 0.28) {
    addWallLantern(b, matrix, width, depth, rng);
  }

  // Potted greenery by some doors keeps the lanes lived-in at eye level.
  if (detail >= 2 && rng() < 0.28) {
    const side = rng() < 0.5 ? -1 : 1;
    const px = side * (width * 0.5 - 0.55);
    const pz = groundFaceZ / 2 + 0.3;
    const pot = new THREE.CylinderGeometry(0.24, 0.16, 0.36, 10);
    pot.translate(px, 0.2, pz);
    pot.applyMatrix4(matrix);
    b.terracotta.push(pot);
    const bush = new THREE.IcosahedronGeometry(0.29, 1);
    bush.scale(1, 1.22, 1);
    bush.translate(px, 0.58, pz);
    bush.applyMatrix4(matrix);
    b.foliage.push(bush);
  }

  if (bayX !== null) {
    addBayWindow(b, matrix, plasterIndex, roofIndex, bayX, depth, rng);
  }

  // Ground-floor stone entry stoop & portico pillars on select non-jettied residences
  if (!shop && !jettied && width >= 5.2 && rng() < 0.36) {
    addPorchPortico(b, matrix, doorX, groundFaceZ);
  }
}

function addBayWindow(b, matrix, plasterIndex, roofIndex, bx, depth, rng) {
  const bw = 1.68;
  const bh = 2.35;
  const bd = 0.72;
  const y = 4.35;
  const z = depth / 2 + bd / 2;
  addBox(b.bodies[plasterIndex], bw, bh, bd, bx, y, z, matrix);
  addBox(b.trim, bw + 0.18, 0.12, bd + 0.18, bx, y - bh / 2 - 0.05, z, matrix);
  addBox(b.trim, bw + 0.22, 0.14, bd + 0.22, bx, y + bh / 2 - 0.04, z, matrix);
  for (const sx of [-0.58, 0.58]) {
    addBox(b.wood, 0.18, 0.22, 0.58, bx + sx, y - bh / 2 - 0.22, z - 0.06, matrix);
    addBox(b.wood, 0.14, 0.24, 0.38, bx + sx, y - bh / 2 - 0.42, z - 0.18, matrix);
  }
  const cap = makeHipRoof(bw + 0.38, bd + 0.38, 0.62);
  cap.translate(bx, y + bh / 2 + 0.03, z);
  cap.applyMatrix4(matrix);
  b.roofs[roofIndex].push(cap);
  const finial = new THREE.SphereGeometry(0.065, 7, 5);
  finial.translate(bx, y + bh / 2 + 0.68, z);
  finial.applyMatrix4(matrix);
  b.brass.push(finial);

  const paneList = rng() < 0.25 ? b.litPanes : b.panes;
  // Front bay window with slim dark-bronze sash and muntins
  addBox(paneList, 1.08, 1.32, 0.05, bx, y + 0.04, depth / 2 + bd + 0.015, matrix);
  addBox(b.trim, 1.24, 0.08, 0.14, bx, y - 0.66, depth / 2 + bd + 0.04, matrix);
  addBox(b.trim, 1.22, 0.09, 0.13, bx, y + 0.74, depth / 2 + bd + 0.035, matrix);
  addBox(b.mullion, 0.045, 1.34, 0.075, bx, y + 0.04, depth / 2 + bd + 0.038, matrix);
  addBox(b.mullion, 1.1, 0.04, 0.07, bx, y + 0.22, depth / 2 + bd + 0.036, matrix);
  addBox(b.mullion, 1.1, 0.04, 0.07, bx, y - 0.24, depth / 2 + bd + 0.036, matrix);
  // Wraparound side bay panes
  for (const sx of [-1, 1]) {
    addBox(paneList, 0.045, 1.22, 0.44, bx + sx * (bw / 2 + 0.012), y + 0.04, z + 0.04, matrix);
    addBox(b.mullion, 0.06, 1.24, 0.035, bx + sx * (bw / 2 + 0.024), y + 0.04, z + 0.04, matrix);
    addBox(b.mullion, 0.06, 0.035, 0.46, bx + sx * (bw / 2 + 0.024), y + 0.22, z + 0.04, matrix);
  }
}

function addPorchPortico(b, matrix, doorX, groundFaceZ) {
  const z = groundFaceZ / 2;
  // Two-step travertine landing stoop
  addBox(b.stone, 2.52, 0.11, 1.18, doorX, 0.055, z + 0.56, matrix);
  addBox(b.stone, 2.26, 0.11, 0.92, doorX, 0.165, z + 0.42, matrix);
  for (const sx of [-0.94, 0.94]) {
    // Column plinth base
    addBox(b.trim, 0.32, 0.24, 0.32, doorX + sx, 0.34, z + 0.78, matrix);
    // Fluted-style stone column shaft
    const col = new THREE.CylinderGeometry(0.11, 0.128, 2.38, 10);
    col.translate(doorX + sx, 1.65, z + 0.78);
    col.applyMatrix4(matrix);
    b.trim.push(col);
    // Neck collar & square abacus capital
    addBox(b.trim, 0.28, 0.06, 0.28, doorX + sx, 2.84, z + 0.78, matrix);
    addBox(b.trim, 0.35, 0.11, 0.35, doorX + sx, 2.92, z + 0.78, matrix);
  }
  // Moulded entablature with dentil strip & terracotta cap
  addBox(b.trim, 2.28, 0.2, 1.04, doorX, 3.06, z + 0.48, matrix);
  for (let i = -3; i <= 3; i++) {
    addBox(b.trim, 0.08, 0.07, 0.08, doorX + i * 0.28, 2.94, z + 0.96, matrix);
  }
  addBox(b.trim, 2.46, 0.1, 1.16, doorX, 3.20, z + 0.48, matrix);
  addBox(b.terracotta, 2.52, 0.12, 1.2, doorX, 3.30, z + 0.48, matrix);
}

function addQuoins(b, matrix, width, height, depth, endSide) {
  const xEdge = endSide * (width / 2 - 0.12);
  for (let y = 1.15; y < height - 0.55; y += 0.66) {
    const wide = Math.round(y * 1.6) % 2 === 0;
    const qw = wide ? 0.46 : 0.28;
    const qd = wide ? 0.28 : 0.46;
    for (const sz of [-1, 1]) {
      addBox(b.trim, qw, 0.30, qd, xEdge, y, sz * (depth / 2 - qd / 2 + 0.06), matrix);
    }
  }
}

function addDormer(b, matrix, plasterIndex, roofIndex, dx, baseRoofY, depth, roofH, rng) {
  const dw = 1.24;
  const dh = 1.18;
  const dd = 1.38;
  const z = depth * 0.28;
  const y = baseRoofY + roofH * 0.34;
  addBox(b.bodies[plasterIndex], dw, dh, dd, dx, y + dh * 0.4, z, matrix);
  const cap = makeGableRoof(dw + 0.38, dd + 0.34, 0.58);
  cap.translate(dx, y + dh * 0.9, z + 0.06);
  cap.applyMatrix4(matrix);
  b.roofs[roofIndex].push(cap);
  const finial = new THREE.SphereGeometry(0.055, 6, 5);
  finial.translate(dx, y + dh * 0.9 + 0.62, z + dd / 2 + 0.14);
  finial.applyMatrix4(matrix);
  b.brass.push(finial);
  const paneList = rng() < 0.24 ? b.litPanes : b.panes;
  addBox(paneList, 0.58, 0.74, 0.05, dx, y + dh * 0.42, z + dd / 2 + 0.015, matrix);
  addBox(b.mullion, 0.035, 0.76, 0.07, dx, y + dh * 0.42, z + dd / 2 + 0.035, matrix);
  addBox(b.mullion, 0.6, 0.035, 0.07, dx, y + dh * 0.42, z + dd / 2 + 0.035, matrix);
  addBox(b.trim, 0.78, 0.08, 0.16, dx, y + dh * 0.04, z + dd / 2 + 0.05, matrix);
  addBox(b.trim, 0.09, 0.82, 0.1, dx - 0.33, y + dh * 0.42, z + dd / 2 + 0.04, matrix);
  addBox(b.trim, 0.09, 0.82, 0.1, dx + 0.33, y + dh * 0.42, z + dd / 2 + 0.04, matrix);
  addBox(b.trim, 0.8, 0.09, 0.12, dx, y + dh * 0.81, z + dd / 2 + 0.05, matrix);
}

function addShopSign(b, matrix, x, y, depth, rng) {
  const z = depth / 2;
  addBox(b.iron, 0.05, 0.05, 0.85, x, y, z + 0.42, matrix);
  addBox(b.iron, 0.04, 0.38, 0.04, x, y - 0.16, z + 0.76, matrix);
  const board = new THREE.BoxGeometry(0.08, 0.42, 0.58);
  board.rotateZ((rng() - 0.5) * 0.08);
  board.translate(x, y - 0.36, z + 0.54);
  board.applyMatrix4(matrix);
  b.wood.push(board);
}

function addRoofTerrace({ width, depth, height, matrix, detail, rng, b }) {
  const parapetY = height + 0.44;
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
    const pot = new THREE.CylinderGeometry(0.26, 0.18, 0.38, 10);
    pot.translate(sx * width * 0.35, height + 0.33, depth * 0.2);
    pot.applyMatrix4(matrix);
    b.terracotta.push(pot);
    const bush = new THREE.IcosahedronGeometry(0.35, 1);
    bush.scale(1, 1.15, 1);
    bush.translate(sx * width * 0.35, height + 0.76, depth * 0.2);
    bush.applyMatrix4(matrix);
    b.foliage.push(bush);
  }
}

function addTimberFrame(b, matrix, width, height, depth, rng, windowColumns = []) {
  const face = depth / 2 + 0.085;
  const beam = 0.1;
  const topRailY = height - 0.72;

  for (const y of [3.18, topRailY]) {
    addBox(b.wood, width - 0.34, beam, 0.07, 0, y, face, matrix);
  }

  const postH = Math.max(0.6, topRailY - 3.18);
  const postY = 3.18 + postH / 2;
  for (const x of computeTimberPostXs(width, windowColumns)) {
    addBox(b.wood, beam, postH, 0.07, x, postY, face, matrix);
  }

  // Compact corner knee braces tucked under the eave beam clear of windows.
  for (const side of [-1, 1]) {
    const diag = new THREE.BoxGeometry(0.76, 0.08, 0.07);
    diag.rotateZ(side * 0.72);
    diag.translate(
      side * (width / 2 - 0.48),
      topRailY - 0.28,
      face,
    );
    diag.applyMatrix4(matrix);
    b.wood.push(diag);
  }

  if (rng() < 0.5) {
    // A carved corner bracket at the eave.
    for (const side of [-1, 1]) {
      addBox(b.wood, 0.14, 0.44, 0.16, side * (width / 2 - 0.28), height - 0.56, face + 0.02, matrix);
    }
  }
}

function addDoor(b, matrix, x, depth, rng) {
  const m = houseMatrix(matrix, x, 0, depth / 2 + 0.055);
  // Two-step travertine entrance stoop
  addBox(b.stone, 1.84, 0.1, 0.62, 0, 0.05, 0.28, m);
  addBox(b.stone, 1.62, 0.1, 0.42, 0, 0.15, 0.18, m);

  // Double-leaf recessed walnut door panels with central astragal
  for (const sx of [-0.305, 0.305]) {
    addBox(b.doorPanels, 0.59, 2.18, 0.06, sx, 1.29, 0.005, m);
    // 3 tiers of raised bevel panels per leaf
    for (const [py, ph] of [[0.56, 0.46], [1.26, 0.64], [1.96, 0.44]]) {
      addBox(b.doorPanels, 0.42, ph, 0.032, sx, py, 0.046, m);
    }
    // Wrought-iron strap hinges on outer edges
    for (const hy of [0.58, 1.92]) {
      addBox(b.iron, 0.28, 0.04, 0.025, sx > 0 ? 0.44 : -0.44, hy, 0.062, m);
    }
    // Satin-brass kickplate
    addBox(b.brass, 0.52, 0.14, 0.018, sx, 0.27, 0.052, m);
  }
  addBox(b.mullion, 0.04, 2.18, 0.042, 0, 1.29, 0.054, m);

  // Brass handles & ring knockers
  for (const sx of [-0.11, 0.11]) {
    addBox(b.brass, 0.032, 0.18, 0.05, sx, 1.18, 0.075, m);
    const knocker = new THREE.TorusGeometry(0.055, 0.012, 6, 12);
    knocker.translate(sx * 2.55, 1.54, 0.078);
    knocker.applyMatrix4(m);
    b.brass.push(knocker);
  }

  // Transom bar & warm illuminated transom light
  addBox(b.trim, 1.32, 0.09, 0.19, 0, 2.41, 0.045, m);
  addBox(rng() < 0.58 ? b.litPanes : b.panes, 1.18, 0.29, 0.045, 0, 2.60, 0.01, m);
  for (const tx of [-0.28, 0, 0.28]) {
    addBox(b.mullion, 0.028, 0.30, 0.062, tx, 2.60, 0.036, m);
  }

  // Moulded stone pilasters with plinths, capitals, entablature cornice & keystone
  for (const sx of [-0.69, 0.69]) {
    addBox(b.trim, 0.22, 0.28, 0.24, sx, 0.34, 0.05, m);
    addBox(b.trim, 0.16, 2.28, 0.2, sx, 1.58, 0.045, m);
    addBox(b.trim, 0.24, 0.12, 0.26, sx, 2.74, 0.06, m);
  }
  addBox(b.trim, 1.66, 0.13, 0.27, 0, 2.86, 0.06, m);
  addBox(b.trim, 0.22, 0.22, 0.3, 0, 2.82, 0.08, m);
}

function addShopWindow(b, matrix, x, depth, rng) {
  const m = houseMatrix(matrix, x, 0, depth / 2 + 0.06);
  // Stone knee-wall plinth & sill lip
  addBox(b.stone, 1.88, 0.54, 0.2, 0, 0.27, 0.04, m);
  addBox(b.trim, 1.94, 0.1, 0.34, 0, 0.58, 0.09, m);

  // Recessed glazed showcase with transom clerestory
  addBox(rng() < 0.42 ? b.litPanes : b.panes, 1.52, 1.72, 0.045, 0, 1.50, 0.012, m);
  // Slim dark-bronze muntin frame (center mullion + transom bar + clerestory dividers)
  addBox(b.mullion, 0.045, 1.72, 0.072, 0, 1.50, 0.036, m);
  addBox(b.mullion, 1.54, 0.055, 0.078, 0, 1.92, 0.038, m);
  addBox(b.mullion, 1.54, 0.035, 0.065, 0, 1.18, 0.035, m);
  for (const tx of [-0.42, 0.42]) {
    addBox(b.mullion, 0.03, 0.42, 0.065, tx, 2.14, 0.035, m);
  }

  // Flanking pilaster jambs with bases and capitals
  for (const sx of [-0.84, 0.84]) {
    addBox(b.trim, 0.18, 0.22, 0.22, sx, 0.72, 0.055, m);
    addBox(b.trim, 0.14, 1.58, 0.19, sx, 1.56, 0.045, m);
    addBox(b.trim, 0.22, 0.1, 0.25, sx, 2.38, 0.065, m);
  }
  // Moulded storefront fascia & projecting cornice with dentils
  addBox(b.trim, 1.9, 0.16, 0.24, 0, 2.48, 0.055, m);
  for (let i = -2; i <= 2; i++) {
    addBox(b.trim, 0.08, 0.07, 0.08, i * 0.34, 2.41, 0.17, m);
  }
  addBox(b.trim, 2.02, 0.09, 0.3, 0, 2.60, 0.075, m);

  if (rng() < 0.55) {
    addBox(b.wood, 1.72, 0.09, 0.48, 0, 0.52, 0.38, m);
    for (const sx of [-0.66, 0.66]) {
      addBox(b.iron, 0.05, 0.28, 0.34, sx, 0.36, 0.24, m);
    }
  }
}

function addGroundWindow(b, matrix, x, depth, rng) {
  const m = houseMatrix(matrix, x, 0, depth / 2 + 0.055);
  addBox(rng() < 0.35 ? b.litPanes : b.panes, 0.86, 1.24, 0.045, 0, 1.62, 0.012, m);
  // Slim dark inner sash & cross muntin
  addBox(b.mullion, 0.04, 1.24, 0.068, 0, 1.62, 0.035, m);
  addBox(b.mullion, 0.88, 0.04, 0.068, 0, 1.74, 0.035, m);
  // Moulded stone surround, sill console brackets, hood & keystone
  addBox(b.trim, 0.12, 1.46, 0.17, -0.49, 1.62, 0.04, m);
  addBox(b.trim, 0.12, 1.46, 0.17, 0.49, 1.62, 0.04, m);
  addBox(b.trim, 1.18, 0.12, 0.25, 0, 2.34, 0.06, m);
  addBox(b.trim, 0.18, 0.2, 0.28, 0, 2.29, 0.075, m);
  addBox(b.stone, 1.16, 0.1, 0.3, 0, 0.96, 0.07, m);
  for (const sx of [-0.38, 0.38]) {
    addBox(b.trim, 0.1, 0.18, 0.2, sx, 0.83, 0.05, m);
  }
  // Ornate wrought-iron security grille with lock rails & brass finials
  for (const barX of [-0.24, 0, 0.24]) {
    addBox(b.iron, 0.03, 1.28, 0.03, barX, 1.62, 0.095, m);
    const tip = new THREE.SphereGeometry(0.026, 6, 4);
    tip.translate(barX, 2.26, 0.095);
    tip.applyMatrix4(m);
    b.brass.push(tip);
  }
  for (const ry of [1.26, 1.98]) {
    addBox(b.iron, 0.88, 0.028, 0.028, 0, ry, 0.095, m);
  }
}

function addWindowGeo(b, matrix, opts) {
  const { lit, shutters, balcony, flowers, simple, rng } = opts;
  addBox(lit ? b.litPanes : b.panes, 0.94, 1.42, 0.045, 0, 0, 0.012, matrix);
  // Slim dark-bronze double-casement muntin cross even at lower LOD
  addBox(b.mullion, 0.042, 1.42, 0.07, 0, 0, 0.036, matrix);
  addBox(b.mullion, 0.95, 0.04, 0.07, 0, 0.22, 0.036, matrix);
  if (simple) {
    addBox(b.trim, 0.1, 1.64, 0.15, -0.53, 0, 0.035, matrix);
    addBox(b.trim, 0.1, 1.64, 0.15, 0.53, 0, 0.035, matrix);
    addBox(b.trim, 1.28, 0.13, 0.22, 0, 0.80, 0.05, matrix);
    addBox(b.trim, 1.32, 0.1, 0.28, 0, -0.80, 0.075, matrix);
    return;
  }
  // 6-over-6 casement sash bars + inner perimeter frame
  addBox(b.mullion, 0.95, 0.034, 0.068, 0, -0.24, 0.035, matrix);
  addBox(b.mullion, 0.98, 0.048, 0.072, 0, 0.70, 0.036, matrix);
  addBox(b.mullion, 0.98, 0.048, 0.072, 0, -0.70, 0.036, matrix);

  // Moulded stone surround, drip hood cornice, keystone & sill corbels
  addBox(b.trim, 0.125, 1.68, 0.175, -0.54, 0, 0.042, matrix);
  addBox(b.trim, 0.125, 1.68, 0.175, 0.54, 0, 0.042, matrix);
  addBox(b.trim, 1.30, 0.13, 0.23, 0, 0.79, 0.055, matrix);
  addBox(b.trim, 1.44, 0.085, 0.29, 0, 0.88, 0.08, matrix);
  addBox(b.trim, 0.18, 0.21, 0.27, 0, 0.77, 0.082, matrix);
  addBox(b.trim, 1.38, 0.1, 0.30, 0, -0.80, 0.085, matrix);
  for (const sx of [-0.42, 0.42]) {
    addBox(b.trim, 0.11, 0.18, 0.21, sx, -0.92, 0.055, matrix);
  }

  // Real louvered shutters built from stiles, rails, and angled horizontal slats
  if (shutters) {
    const color = pick(rng, SHUTTER_COLORS);
    for (const side of [-1, 1]) {
      const shM = new THREE.Matrix4().compose(
        new THREE.Vector3(side * 0.82, 0, 0.095),
        new THREE.Quaternion().setFromAxisAngle(UP, side * 0.22),
        ONE,
      );
      const sm = matrix.clone().multiply(shM);
      const addS = (w, h, d, lx, ly, lz, rx = 0) => {
        const g = new THREE.BoxGeometry(w, h, d);
        if (rx) g.rotateX(rx);
        g.translate(lx, ly, lz);
        paint(g, color);
        g.applyMatrix4(sm);
        b.shutters.push(g);
      };
      // Outer & inner vertical stiles
      addS(0.055, 1.46, 0.045, -0.17, 0, 0);
      addS(0.055, 1.46, 0.045, 0.17, 0, 0);
      // Top, mid, and bottom rails
      addS(0.39, 0.08, 0.046, 0, 0.69, 0);
      addS(0.39, 0.075, 0.046, 0, 0.02, 0);
      addS(0.39, 0.09, 0.046, 0, -0.685, 0);
      // 6 angled horizontal louver slats (3 upper + 3 lower)
      for (const ly of [0.51, 0.35, 0.19, -0.16, -0.33, -0.50]) {
        addS(0.29, 0.068, 0.022, 0, ly, 0.008, 0.48);
      }
    }
  }

  if (balcony) {
    // Stepped stone balcony deck & sculpted twin corbels
    addBox(b.trim, 1.92, 0.11, 0.62, 0, -0.94, 0.32, matrix);
    addBox(b.trim, 1.98, 0.06, 0.66, 0, -0.88, 0.33, matrix);
    for (const sx of [-0.72, 0.72]) {
      addBox(b.trim, 0.15, 0.18, 0.48, sx, -1.07, 0.24, matrix);
      addBox(b.trim, 0.12, 0.18, 0.32, sx, -1.21, 0.16, matrix);
    }
    // Wrought-iron top, frieze, and bottom rails
    addBox(b.iron, 1.92, 0.055, 0.055, 0, -0.04, 0.58, matrix);
    addBox(b.iron, 1.92, 0.032, 0.032, 0, -0.22, 0.58, matrix);
    addBox(b.iron, 1.92, 0.038, 0.038, 0, -0.81, 0.58, matrix);
    // 9 slender pickets + decorative frieze rings
    for (let i = 0; i < 9; i++) {
      const px = -0.88 + i * 0.22;
      addBox(b.iron, 0.028, 0.80, 0.028, px, -0.43, 0.58, matrix);
      if (i < 8) {
        const ring = new THREE.TorusGeometry(0.068, 0.013, 6, 12);
        ring.translate(px + 0.11, -0.13, 0.58);
        ring.applyMatrix4(matrix);
        b.iron.push(ring);
      }
    }
    for (const side of [-1, 1]) {
      addBox(b.iron, 0.038, 0.05, 0.54, side * 0.94, -0.04, 0.32, matrix);
      addBox(b.iron, 0.03, 0.032, 0.54, side * 0.94, -0.22, 0.32, matrix);
      addBox(b.iron, 0.03, 0.036, 0.54, side * 0.94, -0.81, 0.32, matrix);
      addBox(b.iron, 0.03, 0.80, 0.03, side * 0.94, -0.43, 0.32, matrix);
      // Brass corner ball finials
      const ball = new THREE.SphereGeometry(0.048, 7, 5);
      ball.translate(side * 0.94, 0.025, 0.58);
      ball.applyMatrix4(matrix);
      b.brass.push(ball);
    }
  }

  if (flowers) {
    addBox(b.terracotta, 0.92, 0.22, 0.26, 0, -0.71, 0.19, matrix);
    addBox(b.terracotta, 0.98, 0.05, 0.30, 0, -0.59, 0.19, matrix);
    for (const fx of [-0.28, 0, 0.28]) {
      const bush = new THREE.IcosahedronGeometry(0.15, 1);
      bush.scale(1.1, 0.95, 0.95);
      bush.translate(fx, -0.49, 0.20);
      bush.applyMatrix4(matrix);
      b.foliage.push(bush);
    }
  }
}

function addAwning(b, matrix, x, y, width, depth) {
  const canopy = new THREE.PlaneGeometry(width, 1.65, 4, 2);
  canopy.rotateX(-HALF_PI + 0.14);
  canopy.translate(x, y, depth / 2 + 0.81);
  canopy.applyMatrix4(matrix);
  b.awnings.push(canopy);

  // Hanging valance trim along front awning edge
  const valance = new THREE.PlaneGeometry(width, 0.22, 4, 1);
  valance.translate(x, y - 0.22, depth / 2 + 1.61);
  valance.applyMatrix4(matrix);
  b.awnings.push(valance);

  for (const side of [-1, 1]) {
    addBox(
      b.iron,
      0.035,
      0.035,
      1.35,
      x + side * width * 0.45,
      y - 0.04,
      depth / 2 + 0.68,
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
  const z0 = depth / 2;
  // Backplate + horizontal bracket + diagonal scroll brace
  addBox(b.iron, 0.14, 0.38, 0.04, x, 3.30, z0 + 0.02, matrix);
  addBox(b.iron, 0.05, 0.05, 0.44, x, 3.40, z0 + 0.22, matrix);
  const brace = new THREE.BoxGeometry(0.036, 0.036, 0.42);
  brace.rotateX(-0.68);
  brace.translate(x, 3.24, z0 + 0.20);
  brace.applyMatrix4(matrix);
  b.iron.push(brace);
  addBox(b.iron, 0.045, 0.16, 0.045, x, 3.30, z0 + 0.41, matrix);
  // Hexagonal iron lantern cage, hood, warm glass & brass finial
  const glass = new THREE.CylinderGeometry(0.135, 0.105, 0.34, 6);
  glass.translate(x, 3.00, z0 + 0.41);
  glass.applyMatrix4(matrix);
  b.lampGlass.push(glass);
  const cap = new THREE.CylinderGeometry(0.175, 0.175, 0.038, 6);
  cap.translate(x, 3.18, z0 + 0.41);
  cap.applyMatrix4(matrix);
  b.iron.push(cap);
  const baseRim = new THREE.CylinderGeometry(0.125, 0.115, 0.038, 6);
  baseRim.translate(x, 2.82, z0 + 0.41);
  baseRim.applyMatrix4(matrix);
  b.iron.push(baseRim);
  const hood = new THREE.ConeGeometry(0.24, 0.20, 6);
  hood.translate(x, 3.28, z0 + 0.41);
  hood.applyMatrix4(matrix);
  b.iron.push(hood);
  const finial = new THREE.SphereGeometry(0.035, 6, 5);
  finial.translate(x, 2.77, z0 + 0.41);
  finial.applyMatrix4(matrix);
  b.brass.push(finial);
}

/* ------------------------------------------------------------------ */
/* Ground plane and street furniture                                   */
/* ------------------------------------------------------------------ */

function addCurbs(b, block) {
  const { x, z, w, d } = block;
  const h = 0.12;
  const t = 1.25;
  addBox(b.stone, w + 2.55, h, t, x, h / 2, z + d / 2 + t / 2, null);
  addBox(b.stone, w + 2.55, h, t, x, h / 2, z - d / 2 - t / 2, null);
  addBox(b.stone, t, h, d + 2.55, x + w / 2 + t / 2, h / 2, z, null);
  addBox(b.stone, t, h, d + 2.55, x - w / 2 - t / 2, h / 2, z, null);
  // Subtle travertine coping lip around the sidewalk perimeter
  addBox(b.trim, w + 2.62, 0.04, 0.18, x, h + 0.02, z + d / 2 + t - 0.08, null);
  addBox(b.trim, w + 2.62, 0.04, 0.18, x, h + 0.02, z - d / 2 - t + 0.08, null);
  addBox(b.trim, 0.18, 0.04, d + 2.62, x + w / 2 + t - 0.08, h + 0.02, z, null);
  addBox(b.trim, 0.18, 0.04, d + 2.62, x - w / 2 - t + 0.08, h + 0.02, z, null);
  // Classic cast-iron corner bollards with brass dome caps
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const bx = x + sx * (w / 2 + t - 0.34);
      const bz = z + sz * (d / 2 + t - 0.34);
      const bollard = new THREE.CylinderGeometry(0.08, 0.11, 0.72, 8);
      bollard.translate(bx, h + 0.36, bz);
      b.iron.push(bollard);
      const cap = new THREE.SphereGeometry(0.088, 7, 5);
      cap.translate(bx, h + 0.74, bz);
      b.brass.push(cap);
    }
  }
}

function addSidewalkProps(b, block, colliders, rng) {
  const { x, z, w, d } = block;
  // Street trees, benches, barrels, and covered handcarts on the widened sidewalks
  const edgeZ = z + (rng() < 0.5 ? 1 : -1) * (d / 2 + 0.72);
  if (rng() < 0.68) {
    const bx = x + (rng() - 0.5) * w * 0.48;
    addStreetBench(b, bx, edgeZ, 0);
    colliders.circles.push({ x: bx, z: edgeZ, r: 0.65 });
  }
  if (rng() < 0.64) {
    const side = rng() < 0.5 ? -1 : 1;
    const tx = x + side * (w / 2 + 1.45);
    const tz = z + (rng() - 0.5) * d * 0.4;
    // Raised stone planter border + dark cast-iron grate
    addBox(b.stone, 1.24, 0.24, 1.24, tx, 0.12, tz, null);
    addBox(b.trim, 1.32, 0.06, 1.32, tx, 0.26, tz, null);
    addBox(b.iron, 0.96, 0.03, 0.96, tx, 0.28, tz, null);
    const trunk = new THREE.CylinderGeometry(0.11, 0.17, 2.3, 8);
    trunk.translate(tx, 1.28, tz);
    b.trunk.push(trunk);
    // Multi-lobe organic Mediterranean canopy instead of a single blob
    const lobes = [
      [0, 3.02, 0, 0.92, 0.96],
      [0.52, 2.74, 0.36, 0.64, 0.85],
      [-0.50, 2.80, -0.32, 0.62, 0.88],
      [0.14, 3.38, -0.28, 0.56, 0.82],
    ];
    for (const [lx, ly, lz, lr, sy] of lobes) {
      const crown = new THREE.IcosahedronGeometry(lr, 1);
      crown.scale(1.06, sy, 1.06);
      crown.translate(tx + lx, ly, tz + lz);
      b.foliage.push(crown);
    }
    colliders.circles.push({ x: tx, z: tz, r: 0.58 });
  }
  if (rng() < 0.32) {
    const cx = x + (rng() - 0.5) * w * 0.35;
    const cz = z + (rng() < 0.5 ? 1 : -1) * (d / 2 + 1.65);
    addStreetCart(b, cx, cz);
    colliders.circles.push({ x: cx, z: cz, r: 0.95 });
  }
}

function addStreetBench(b, x, z, rotY = 0) {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, 0, z),
    new THREE.Quaternion().setFromAxisAngle(UP, rotY),
    ONE,
  );
  // 3 slatted seat boards + 2 slatted backrest rails
  for (const sz of [-0.17, 0, 0.17]) {
    addBox(b.wood, 1.68, 0.055, 0.13, 0, 0.46, sz, m);
  }
  for (const [by, bz] of [[0.69, -0.20], [0.89, -0.23]]) {
    addBox(b.wood, 1.68, 0.12, 0.05, 0, by, bz, m);
  }
  // Sculpted wrought-iron side frames + armrests + brass rivets
  for (const sx of [-0.72, 0.72]) {
    addBox(b.iron, 0.065, 0.46, 0.075, sx, 0.23, 0.20, m);
    addBox(b.iron, 0.065, 0.92, 0.075, sx, 0.46, -0.22, m);
    addBox(b.iron, 0.07, 0.05, 0.48, sx, 0.44, -0.01, m);
    addBox(b.iron, 0.06, 0.045, 0.44, sx, 0.63, -0.01, m);
    addBox(b.iron, 0.055, 0.18, 0.055, sx, 0.54, 0.18, m);
    const rivet = new THREE.SphereGeometry(0.03, 6, 4);
    rivet.translate(sx, 0.635, 0.20);
    rivet.applyMatrix4(m);
    b.brass.push(rivet);
  }
}

function addStreetCart(b, x, z) {
  addBox(b.wood, 1.9, 0.18, 1.05, x, 0.64, z, null);
  addBox(b.wood, 1.85, 0.42, 0.08, x, 0.92, z - 0.48, null);
  addBox(b.wood, 1.85, 0.42, 0.08, x, 0.92, z + 0.48, null);
  for (const sz of [-0.56, 0.56]) {
    const wheel = new THREE.CylinderGeometry(0.42, 0.42, 0.1, 10);
    wheel.rotateX(HALF_PI);
    wheel.translate(x, 0.42, z + sz);
    b.wood.push(wheel);
  }
  addBox(b.terracotta, 0.55, 0.42, 0.45, x - 0.35, 0.95, z, null);
  addBox(b.cloth, 0.48, 0.38, 0.52, x + 0.32, 0.93, z, null);
}

function addStreets(b) {
  // Widened boulevards & cross-streets matching the 21.8 x 17.6 block grid
  const horizontal = [
    [34.2, -150, 150, 8.6],
    [61.5, -150, 150, 9.4],
    [88.5, -150, 150, 9.4],
    [6.5, -150, -45, 9.4],
    [6.5, 45, 150, 9.4],
    [-20.5, -150, -45, 9.4],
    [-20.5, 45, 150, 9.4],
    [-47.5, -150, -45, 9.4],
    [-47.5, 45, 150, 9.4],
    [-74.5, -150, -45, 9.4],
    [-74.5, 45, 150, 9.4],
  ];
  for (const [z, x0, x1, width] of horizontal) {
    addStreetRect(b, (x0 + x1) / 2, z, x1 - x0, width, 0.018);
  }

  const vertical = [
    [-108.5, -99, 115, 9.2],
    [108.5, -99, 115, 9.2],
    [-77.5, -99, 115, 9.2],
    [77.5, -99, 115, 9.2],
    [-46.5, -99, 115, 7.2],
    [46.5, -99, 115, 7.2],
    [-15.5, 34, 115, 9.2],
    [15.5, 34, 115, 9.2],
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
  // widened avenues stay warmly illuminated at dusk and night.
  const spots = [
    [-49.6, -44.6], [49.6, -44.6],
    [-49.6, 3.6], [49.6, 3.6],
    [-49.6, 33.0], [49.6, 33.0],
    [-11.8, 59.6], [11.8, 63.4],
    [-11.8, 86.2], [11.8, 90.8],
    [-81.0, 9.4], [81.0, 9.4],
    [-62.0, 40.2], [62.0, 40.2],
    [-31.0, 66.2], [62.0, -24.2],
    [-93.0, -79.2], [93.0, 40.2],
  ];

  for (const [x, z] of spots) {
    // Stepped granite pedestal & cap plinth
    addBox(b.stone, 0.54, 0.22, 0.54, x, 0.11, z, null);
    addBox(b.trim, 0.46, 0.1, 0.46, x, 0.27, z, null);
    // Fluted cast-iron flared base + tapered shaft + twin moulded collar rings
    const collar = new THREE.CylinderGeometry(0.115, 0.195, 0.58, 10);
    collar.translate(x, 0.60, z);
    b.iron.push(collar);
    const post = new THREE.CylinderGeometry(0.052, 0.095, 3.05, 10);
    post.translate(x, 2.38, z);
    b.iron.push(post);
    for (const ry of [0.92, 1.92, 3.68]) {
      const ring = new THREE.TorusGeometry(0.088, 0.022, 6, 12);
      ring.rotateX(HALF_PI);
      ring.translate(x, ry, z);
      b.iron.push(ring);
    }
    // Ornate bracket arm + diagonal scroll brace
    addBox(b.iron, 0.68, 0.055, 0.055, x + 0.30, 3.82, z, null);
    const brace = new THREE.BoxGeometry(0.48, 0.04, 0.04);
    brace.rotateZ(0.66);
    brace.translate(x + 0.20, 3.62, z);
    b.iron.push(brace);
    // Hanging hexagonal lantern cage + dome hood + warm glass + brass finials
    addBox(b.iron, 0.045, 0.22, 0.045, x + 0.58, 3.70, z, null);
    const cap = new THREE.CylinderGeometry(0.20, 0.20, 0.04, 6);
    cap.translate(x + 0.58, 3.55, z);
    b.iron.push(cap);
    const glass = new THREE.CylinderGeometry(0.155, 0.115, 0.38, 6);
    glass.translate(x + 0.58, 3.34, z);
    b.lampGlass.push(glass);
    const baseRim = new THREE.CylinderGeometry(0.13, 0.115, 0.04, 6);
    baseRim.translate(x + 0.58, 3.14, z);
    b.iron.push(baseRim);
    const hood = new THREE.ConeGeometry(0.28, 0.24, 6);
    hood.translate(x + 0.58, 3.66, z);
    b.iron.push(hood);
    const topFinial = new THREE.SphereGeometry(0.042, 6, 5);
    topFinial.translate(x + 0.58, 3.81, z);
    b.brass.push(topFinial);
    const botFinial = new THREE.SphereGeometry(0.036, 6, 5);
    botFinial.translate(x + 0.58, 3.09, z);
    b.brass.push(botFinial);
    colliders.circles.push({ x, z, r: 0.34 });
  }
}

/* ------------------------------------------------------------------ */
/* Neighborhood courtyards, activities & collectible relics           */
/* ------------------------------------------------------------------ */

function buildCourtyard(world, court, b, materials, textures, colliders, activities, relics, animated, rng) {
  const { x, z, w, d, kind } = court;
  addStreetRect(b, x, z, w + 1.4, d + 1.4, 0.028);
  // Low carved stone border corners framing the square while leaving wide open entries
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBox(b.stone, 4.2, 0.65, 0.55, x + sx * (w / 2 - 2.1), 0.32, z + sz * (d / 2), null);
      addBox(b.stone, 0.55, 0.65, 3.6, x + sx * (w / 2), 0.32, z + sz * (d / 2 - 1.8), null);
      addBox(b.trim, 0.72, 1.05, 0.72, x + sx * (w / 2), 0.52, z + sz * (d / 2), null);
      colliders.boxes.push({ x: x + sx * (w / 2 - 2.1), z: z + sz * (d / 2), hw: 2.1, hd: 0.35, minY: 0, maxY: 1 });
      colliders.boxes.push({ x: x + sx * (w / 2), z: z + sz * (d / 2 - 1.8), hw: 0.35, hd: 1.8, minY: 0, maxY: 1 });
    }
  }

  if (kind === 'cypress_court') {
    // Central Wishing Well + Fountain basin
    const rim = new THREE.CylinderGeometry(1.65, 1.8, 0.92, 16);
    rim.translate(x, 0.46, z);
    b.stone.push(rim);
    const cap = new THREE.CylinderGeometry(1.78, 1.78, 0.14, 16);
    cap.translate(x, 0.94, z);
    b.trim.push(cap);
    for (const sx of [-1.25, 1.25]) {
      addBox(b.wood, 0.16, 2.1, 0.16, x + sx, 1.9, z, null);
    }
    const wellRoof = makeGableRoof(3.1, 1.4, 0.85);
    wellRoof.translate(x, 2.95, z);
    b.roofs[0].push(wellRoof);
    colliders.circles.push({ x, z, r: 1.9 });

    for (const sx of [-1, 1]) {
      addStreetBench(b, x + sx * 4.8, z, sx > 0 ? -HALF_PI : HALF_PI);
      colliders.circles.push({ x: x + sx * 4.8, z, r: 0.8 });
      buildOrganicCypressParts(b.cypress, b.trunk, x + sx * 7.2, z + sx * 4.5, 0.72, sx + 1.4);
      colliders.circles.push({ x: x + sx * 7.2, z: z + sx * 4.5, r: 0.65 });
    }
    activities.push({
      id: 'wishing-well',
      x,
      z,
      radius: 4.0,
      text: 'Toss a coin into the Wishing Well',
      type: 'well',
    });
    spawnRelicPedestal(world, materials, textures, relics, animated, colliders, {
      id: 'relic-astrolabe',
      name: "The Mason's Astrolabe",
      x: x - 6.6,
      z: z + 5.2,
    });
  } else if (kind === 'blacksmith_yard') {
    // Covered timber smithy shelter + stone forge chimney + anvil
    for (const sx of [-2.75, 2.75]) {
      for (const sz of [-5.3, -2.0]) {
        addBox(b.wood, 0.22, 3.25, 0.22, x + sx, 1.625, z + sz, null);
      }
      addBox(b.wood, 0.2, 0.22, 3.6, x + sx, 3.25, z - 3.65, null);
    }
    addBox(b.wood, 5.7, 0.22, 0.2, x, 3.25, z - 5.3, null);
    addBox(b.wood, 5.7, 0.22, 0.2, x, 3.25, z - 2.0, null);
    const smithyRoof = makeGableRoof(6.2, 4.1, 1.45);
    smithyRoof.translate(x, 3.35, z - 3.65);
    b.roofs[0].push(smithyRoof);

    addBox(b.stone, 4.6, 3.2, 2.8, x, 1.6, z - 4.4, null);
    addBox(b.stone, 1.8, 6.2, 1.8, x, 3.1, z - 4.8, null);
    addBox(b.trim, 2.1, 0.2, 2.1, x, 6.2, z - 4.8, null);
    addBox(b.iron, 1.4, 0.85, 0.9, x, 0.95, z - 3.0, null);
    const emberMat = new THREE.MeshStandardMaterial({
      color: 0x3a1204,
      emissive: 0xff6518,
      emissiveIntensity: 3.2,
      roughness: 0.4,
    });
    const embers = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.25, 0.65), emberMat);
    embers.position.set(x, 1.42, z - 2.98);
    world.add(embers);
    const forgeLight = new THREE.PointLight(0xff7728, 2.6, 18, 1.6);
    forgeLight.position.set(x, 2.1, z - 2.4);
    world.add(forgeLight);
    animated.forgeLights.push({ light: forgeLight, boost: 0 });

    // Anvil on oak stump + weapon rack + ore barrels
    const stump = new THREE.CylinderGeometry(0.45, 0.52, 0.78, 8);
    stump.translate(x + 1.8, 0.39, z - 0.6);
    b.trunk.push(stump);
    addBox(b.iron, 0.72, 0.32, 0.32, x + 1.8, 0.94, z - 0.6, null);
    addBox(b.iron, 0.35, 0.2, 0.2, x + 2.25, 0.98, z - 0.6, null);
    addStreetCart(b, x - 4.5, z + 2.2);
    colliders.boxes.push({ x, z: z - 4.4, hw: 2.5, hd: 1.8, minY: 0, maxY: 6 });
    colliders.circles.push({ x: x + 1.8, z: z - 0.6, r: 0.75 });
    colliders.circles.push({ x: x - 4.5, z: z + 2.2, r: 1.1 });

    activities.push({
      id: 'blacksmith-forge',
      x: x + 1.4,
      z: z - 1.2,
      radius: 4.2,
      text: 'Strike the anvil & stoke the forge',
      type: 'forge',
    });
    spawnRelicPedestal(world, materials, textures, relics, animated, colliders, {
      id: 'relic-horseshoe',
      name: 'Ember-Forged Horseshoe',
      x: x + 5.8,
      z: z + 4.8,
    });
  } else if (kind === 'tavern_square') {
    // Open tavern terrace with pergola, outdoor café tables, barrels & lantern posts
    const px = x;
    const pz = z - 4.5;
    addBox(b.bodies[2], 12.6, 7.6, 5.2, px, 3.8, pz, null);
    const tRoof = makeGableRoof(13.4, 6.0, 2.2);
    tRoof.translate(px, 7.6, pz);
    b.roofs[0].push(tRoof);
    addDoor(b, new THREE.Matrix4().makeTranslation(px, 0, pz), 0, 5.2, rng);
    for (const wx of [-3.4, 3.4]) {
      addWindowGeo(b, new THREE.Matrix4().makeTranslation(px + wx, 1.85, pz + 2.65), {
        lit: true,
        shutters: true,
        balcony: false,
        flowers: true,
        simple: false,
        rng,
      });
      addWindowGeo(b, new THREE.Matrix4().makeTranslation(px + wx, 5.15, pz + 2.65), {
        lit: true,
        shutters: true,
        balcony: false,
        flowers: false,
        simple: false,
        rng,
      });
    }
    addWindowGeo(b, new THREE.Matrix4().makeTranslation(px, 5.15, pz + 2.65), {
      lit: false,
      shutters: true,
      balcony: true,
      flowers: false,
      simple: false,
      rng,
    });
    addShopSign(b, new THREE.Matrix4().makeTranslation(px, 0, pz), 1.4, 3.1, 5.2, rng);
    colliders.boxes.push({ x: px, z: pz, hw: 6.4, hd: 2.7, minY: 0, maxY: 10 });

    for (const tx of [-4.2, 0, 4.2]) {
      const cyl = new THREE.CylinderGeometry(0.68, 0.68, 0.08, 10);
      cyl.translate(x + tx, 0.78, z + 2.4);
      b.wood.push(cyl);
      const leg = new THREE.CylinderGeometry(0.1, 0.18, 0.76, 6);
      leg.translate(x + tx, 0.38, z + 2.4);
      b.wood.push(leg);
      addBox(b.lampGlass, 0.16, 0.24, 0.16, x + tx, 0.94, z + 2.4, null);
      colliders.circles.push({ x: x + tx, z: z + 2.4, r: 0.85 });
    }
    addStreetBench(b, x - 3.6, z + 5.0, 0);
    addStreetBench(b, x + 3.6, z + 5.0, 0);
    colliders.circles.push({ x: x - 3.6, z: z + 5.0, r: 0.7 });
    colliders.circles.push({ x: x + 3.6, z: z + 5.0, r: 0.7 });

    activities.push({
      id: 'tavern-bench',
      x,
      z: z + 3.6,
      radius: 4.5,
      text: 'Rest at the Golden Stag terrace',
      type: 'tavern',
    });
    spawnRelicPedestal(world, materials, textures, relics, animated, colliders, {
      id: 'relic-lute',
      name: "The Tavernkeeper's Lute",
      x: x - 6.8,
      z: z - 0.5,
    });
  } else if (kind === 'bell_plaza') {
    // 19m Civic Guild Belltower + interactive bronze bell & benches
    const tx = x;
    const tz = z - 3.5;
    addBox(b.stone, 4.4, 15.2, 4.4, tx, 7.6, tz, null);
    addBox(b.trim, 4.8, 0.3, 4.8, tx, 15.2, tz, null);
    for (const sx of [-1.7, 1.7]) {
      for (const sz of [-1.7, 1.7]) {
        addBox(b.stone, 0.65, 3.2, 0.65, tx + sx, 16.9, tz + sz, null);
      }
    }
    const bRoof = makeHipRoof(5.0, 5.0, 2.2);
    bRoof.translate(tx, 18.5, tz);
    b.roofs[0].push(bRoof);
    colliders.boxes.push({ x: tx, z: tz, hw: 2.35, hd: 2.35, minY: 0, maxY: 20 });

    const bellPivot = new THREE.Group();
    bellPivot.position.set(tx, 17.6, tz);
    const bellGeo = new THREE.CylinderGeometry(0.32, 0.64, 0.95, 12);
    const bellMesh = new THREE.Mesh(bellGeo, materials.brass ?? materials.gold);
    bellMesh.position.y = -0.55;
    bellPivot.add(bellMesh);
    world.add(bellPivot);
    animated.bellPivot = bellPivot;

    addStreetBench(b, x - 4.8, z + 3.4, 0.3);
    addStreetBench(b, x + 4.8, z + 3.4, -0.3);
    colliders.circles.push({ x: x - 4.8, z: z + 3.4, r: 0.7 });
    colliders.circles.push({ x: x + 4.8, z: z + 3.4, r: 0.7 });

    activities.push({
      id: 'guild-bell',
      x: tx,
      z: tz + 3.2,
      radius: 4.0,
      text: 'Pull the Guild Bell rope',
      type: 'bell',
    });
    spawnRelicPedestal(world, materials, textures, relics, animated, colliders, {
      id: 'relic-seal',
      name: "The Guildmaster's Seal",
      x: x + 6.4,
      z: z - 4.2,
    });
  } else if (kind === 'river_promenade') {
    // Open promenade overlooking the Arno & Citadel with pergola and brass spyglass
    addBox(b.stone, w, 1.05, 0.45, x, 0.52, z - d / 2 + 0.3, null);
    for (let px = -6; px <= 6; px += 4) {
      addBox(b.wood, 0.2, 2.9, 0.2, x + px, 1.45, z + 1.5, null);
      addBox(b.wood, 0.2, 2.9, 0.2, x + px, 1.45, z + 4.5, null);
    }
    addBox(b.wood, 13.0, 0.16, 3.6, x, 2.95, z + 3.0, null);
    // Brass spyglass on oak tripod at the northern balustrade
    const tripod = new THREE.CylinderGeometry(0.08, 0.32, 1.35, 6);
    tripod.translate(x, 0.68, z - d / 2 + 1.2);
    b.wood.push(tripod);
    const tube = new THREE.CylinderGeometry(0.07, 0.05, 0.68, 8);
    tube.rotateX(HALF_PI - 0.12);
    tube.rotateY(-0.35);
    tube.translate(x, 1.42, z - d / 2 + 1.2);
    b.iron.push(tube);
    colliders.circles.push({ x, z: z - d / 2 + 1.2, r: 0.6 });

    activities.push({
      id: 'river-spyglass',
      x,
      z: z - d / 2 + 2.0,
      radius: 3.8,
      text: 'Peer through the brass spyglass',
      type: 'spyglass',
      lookAt: [-52, 22, -172],
    });
    spawnRelicPedestal(world, materials, textures, relics, animated, colliders, {
      id: 'relic-spyglass',
      name: "River Mariner's Lens",
      x: x - 6.2,
      z: z + 3.2,
    });
  } else {
    buildCityCourtyardAddition(
      world,
      court,
      b,
      materials,
      textures,
      colliders,
      activities,
      relics,
      animated,
      rng,
      { addBox, addStreetBench, spawnRelicPedestal, paint },
    );
  }
}

function addPiazzaActivities(world, b, activities, colliders, animated) {
  // Physical carved timber Proclamation Noticeboard in the Piazza southwest corner
  const nbX = -21.5;
  const nbZ = 10.5;
  for (const sx of [-0.95, 0.95]) {
    addBox(b.stone, 0.34, 0.45, 0.34, nbX + sx, 0.22, nbZ, null);
    addBox(b.wood, 0.16, 2.35, 0.16, nbX + sx, 1.35, nbZ, null);
  }
  addBox(b.wood, 1.85, 1.25, 0.12, nbX, 1.72, nbZ, null);
  const boardRoof = makeGableRoof(2.35, 0.72, 0.42);
  boardRoof.translate(nbX, 2.52, nbZ);
  b.roofs[0].push(boardRoof);
  // Pinned parchment sheets on both sides of the noticeboard
  for (const sz of [-0.07, 0.07]) {
    for (const [px, py, pw, ph, col] of [
      [-0.48, 1.86, 0.44, 0.56, 0xe8dcc2],
      [0.06, 1.76, 0.52, 0.64, 0xdfd0ad],
      [0.56, 1.92, 0.38, 0.44, 0xeadfc7],
    ]) {
      const sheet = new THREE.BoxGeometry(pw, ph, 0.02);
      sheet.translate(nbX + px, py, nbZ + sz);
      paint(sheet, col);
      b.cloth.push(sheet);
    }
  }
  colliders.circles.push({ x: nbX, z: nbZ, r: 0.95, minY: 0, maxY: 3 });

  // Ornate wrought-iron South Gate Watchfire Brazier beside the East Gate arch
  const brX = 11.2;
  const brZ = 115.5;
  const plinth = new THREE.CylinderGeometry(0.55, 0.72, 0.45, 8);
  plinth.translate(brX, 0.22, brZ);
  b.stone.push(plinth);
  const stem = new THREE.CylinderGeometry(0.18, 0.28, 0.55, 8);
  stem.translate(brX, 0.7, brZ);
  b.iron.push(stem);
  const bowl = new THREE.CylinderGeometry(0.75, 0.35, 0.42, 8);
  bowl.translate(brX, 1.15, brZ);
  b.iron.push(bowl);
  const coalMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.62, 0.42, 0.18, 8),
    new THREE.MeshStandardMaterial({
      color: 0x3b1206,
      emissive: 0xff6218,
      emissiveIntensity: 3.1,
      roughness: 0.45,
    }),
  );
  coalMesh.position.set(brX, 1.32, brZ);
  world.add(coalMesh);
  const brazierLight = new THREE.PointLight(0xff7d2c, 2.2, 16, 1.6);
  brazierLight.position.set(brX, 1.85, brZ);
  world.add(brazierLight);
  animated.brazierLights.push({ light: brazierLight, boost: 0 });
  colliders.circles.push({ x: brX, z: brZ, r: 0.85, minY: 0, maxY: 2.2 });

  activities.push(
    {
      id: 'piazza-noticeboard',
      x: nbX,
      z: nbZ,
      radius: 4.0,
      text: 'Read the Crestfall Proclamation Board',
      type: 'noticeboard',
    },
    {
      id: 'piazza-spice-stall',
      x: 13.5,
      z: 7.5,
      radius: 4.5,
      text: 'Inspect the Saffron & Wine Stall',
      type: 'market',
    },
    {
      id: 'south-gate-brazier',
      x: brX,
      z: brZ,
      radius: 4.0,
      text: 'Stoke the South Gate watchfire',
      type: 'brazier',
    },
  );
}

function spawnRelicPedestal(world, materials, textures, relics, animated, colliders, spec) {
  const g = new THREE.Group();
  const sy = spec.y ?? 0;
  g.position.set(spec.x, sy, spec.z);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.48, 0.9, 8), materials.trim);
  base.position.y = 0.45;
  base.castShadow = true;
  base.receiveShadow = true;
  g.add(base);

  const orb = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.28, 0),
    new THREE.MeshStandardMaterial({
      color: 0xffd27a,
      emissive: 0xffaa3b,
      emissiveIntensity: 1.5,
      metalness: 0.75,
      roughness: 0.2,
    }),
  );
  orb.position.y = 1.28;
  orb.userData = { baseY: 1.28, phase: relics.length * 1.1 };
  g.add(orb);

  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: textures.glow,
      color: 0xffd27a,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  halo.position.y = 1.28;
  halo.scale.setScalar(2.1);
  g.add(halo);

  world.add(g);
  if (colliders) {
    colliders.circles.push({ x: spec.x, z: spec.z, r: 0.55, minY: sy, maxY: sy + 1.8 });
  }
  animated.relicMeshes.push(orb);
  relics.push({
    id: spec.id,
    name: spec.name,
    x: spec.x,
    y: sy,
    z: spec.z,
    group: g,
    orb,
    halo,
  });
}

function addFrontierRelics(world, materials, textures, relics, animated, colliders) {
  spawnRelicPedestal(world, materials, textures, relics, animated, colliders, {
    id: 'relic-viaduct',
    name: 'Viaduct Keystone',
    x: 52,
    z: -102,
  });
  spawnRelicPedestal(world, materials, textures, relics, animated, colliders, {
    id: 'relic-aurelia',
    name: 'Aurelian Compass',
    x: 290,
    y: 0.35,
    z: -122,
  });
  spawnRelicPedestal(world, materials, textures, relics, animated, colliders, {
    id: 'relic-frostcrest',
    name: 'Frostcrest Chalice',
    x: -282,
    y: 14.5,
    z: -264,
  });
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
    const specs = [];
    const jitters = [];
    for (let i = 0; i < count; i++) {
      specs.push({
        w: 6.4 + rng() * 4.2,
        d: 5.2 + rng() * 3.2,
        h: 3.7 + rng() * 3.0,
        z: (rng() - 0.5) * 5.4,
        rotY: (rng() - 0.5) * 0.3,
      });
      jitters.push(rng() * 1.4);
    }
    const slots = computeOutskirtVillaSlots(specs.map((s) => s.w), jitters, 2.2);
    for (let i = 0; i < count; i++) {
      const { w, d, h, z, rotY } = specs[i];
      const x = slots[i];
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(x, 0, z),
        new THREE.Quaternion().setFromAxisAngle(UP, rotY),
        ONE,
      );
      const world = group.clone().multiply(m);
      const plasterIndex = Math.floor(rng() * materials.plasters.length);
      addBox(b.bodies[plasterIndex], w, h, d, 0, h / 2, 0, world);
      addBox(b.stone, w + 0.14, 0.72, d + 0.14, 0, 0.36, 0, world);
      addBox(b.trim, w + 0.24, 0.2, d + 0.24, 0, h - 0.1, 0, world);
      const vRoofH = 1.65 + rng() * 0.85;
      const roof = makeHipRoof(w + 1.0, d + 1.0, vRoofH);
      roof.translate(0, h, 0);
      roof.applyMatrix4(world);
      b.roofs[Math.floor(rng() * b.roofs.length)].push(roof);
      const chimneyX = (rng() - 0.5) * w * 0.5;
      const localRoofY = computeRoofSurfaceY({
        w: w + 1.0,
        d: d + 1.0,
        roofH: vRoofH,
        isGable: false,
        cx: chimneyX,
        cz: 0,
      });
      const capY = h + localRoofY + 0.88;
      const baseY = h - 0.05;
      const shaftH = Math.max(1.2, capY - baseY);
      addBox(b.stone, 0.46, shaftH, 0.46, chimneyX, baseY + shaftH / 2, 0, world);
      addBox(b.trim, 0.66, 0.11, 0.66, chimneyX, capY, 0, world);
      const pot = new THREE.CylinderGeometry(0.09, 0.11, 0.34, 7);
      pot.translate(chimneyX, capY + 0.19, 0);
      pot.applyMatrix4(world);
      b.terracotta.push(pot);

      addDoor(b, world, 0, d, rng);
      for (const wx of [-w * 0.31, w * 0.31]) {
        const wy = Math.max(2.32, h * 0.62);
        addWindowGeo(b, houseMatrix(world, wx, wy, d / 2 + 0.04), {
          lit: rng() < 0.28,
          shutters: w >= 7.2,
          balcony: false,
          flowers: false,
          simple: h < 4.5,
          rng,
        });
      }

      const cypressX = x + (rng() < 0.5 ? -1 : 1) * (w / 2 + 2.2);
      const cypressZ = z + (rng() - 0.5) * 3;
      const cFoliage = [];
      const cTrunks = [];
      buildOrganicCypressParts(cFoliage, cTrunks, cypressX, cypressZ, 0.65 + rng() * 0.2, i * 1.9);
      for (const cg of cFoliage) {
        cg.applyMatrix4(group);
        b.cypress.push(cg);
      }
      for (const tg of cTrunks) {
        tg.applyMatrix4(group);
        b.trunk.push(tg);
      }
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
  for (const [x, z, h] of towers) addBastion(b, x, z, h);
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
  addBox(b.trim, w + 0.18, 0.14, w + 0.18, x, h * 0.58, z, null);
  addBox(b.trim, w + 0.34, 0.22, w + 0.34, x, h + 0.1, z, null);
  // Moulded machicolation corbels beneath cornice
  for (const off of [-1.45, -0.48, 0.48, 1.45]) {
    addBox(b.trim, 0.24, 0.36, w + 0.28, x + off, h - 0.18, z, null);
    addBox(b.trim, w + 0.28, 0.36, 0.24, x, h - 0.18, z + off, null);
  }
  // Narrow recessed arrow-slit windows
  for (const sy of [h * 0.72, h * 0.42]) {
    for (const dir of [-1, 1]) {
      addBox(b.mullion, 0.14, 0.85, 0.08, x, sy, z + dir * (w / 2 + 0.02), null);
      addBox(b.mullion, 0.08, 0.85, 0.14, x + dir * (w / 2 + 0.02), sy, z, null);
    }
  }
  const roof = makeHipRoof(w + 0.8, w + 0.8, 1.4);
  roof.translate(x, h + 0.2, z);
  b.roofs[Math.floor(rng() * b.roofs.length)].push(roof);
}

function addBastion(b, x, z, h) {
  const w = 6.0;
  addBox(b.stone, w, h, w, x, h / 2, z, null);
  addBox(b.trim, w + 0.2, 0.15, w + 0.2, x, h * 0.6, z, null);
  addBox(b.trim, w + 0.38, 0.24, w + 0.38, x, h + 0.11, z, null);
  for (const off of [-2.2, -0.75, 0.75, 2.2]) {
    addBox(b.trim, 0.26, 0.42, w + 0.3, x + off, h - 0.22, z, null);
    addBox(b.trim, w + 0.3, 0.42, 0.26, x, h - 0.22, z + off, null);
  }
  for (const dir of [-1, 1]) {
    addBox(b.mullion, 0.16, 1.05, 0.08, x, h * 0.76, z + dir * (w / 2 + 0.02), null);
    addBox(b.mullion, 0.08, 1.05, 0.16, x + dir * (w / 2 + 0.02), h * 0.76, z, null);
  }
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
  let cSeed = 0;
  const inSouthDepotCorridor = (x, z) => x >= -32 && x <= 32 && z >= 145 && z <= 167;
  const cypress = (x, z, s) => {
    if (inSouthDepotCorridor(x, z)) return;
    buildOrganicCypressParts(b.cypress, b.trunk, x, z, s * 0.65, cSeed++ * 1.7);
  };

  const pine = (x, z, s) => {
    if (inSouthDepotCorridor(x, z)) return;
    const trunk = new THREE.CylinderGeometry(0.24 * s, 0.44 * s, 5.5 * s, 8);
    trunk.translate(x, 2.75 * s, z);
    b.trunk.push(trunk);
    const lobes = [
      [0, 5.1 * s, 0, 2.4 * s, 0.52],
      [1.7 * s, 4.7 * s, 0.5 * s, 1.48 * s, 0.52],
      [-1.45 * s, 4.55 * s, -0.8 * s, 1.25 * s, 0.52],
      [0.3 * s, 5.6 * s, -1.1 * s, 1.35 * s, 0.48],
    ];
    for (const [lx, ly, lz, lr, sy] of lobes) {
      const canopy = new THREE.IcosahedronGeometry(lr, 2);
      const cp = canopy.attributes.position;
      for (let i = 0; i < cp.count; i++) {
        const vx = cp.getX(i);
        const vy = cp.getY(i);
        const vz = cp.getZ(i);
        const f = 1 + 0.16 * Math.sin(vx * 2.1 + lx) * Math.cos(vz * 2.1 + lz);
        cp.setXYZ(i, vx * f * 1.18, vy * sy * f, vz * f * 1.18);
      }
      canopy.computeVertexNormals();
      canopy.translate(x + lx, ly, z + lz);
      b.foliage.push(canopy);
    }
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
  const streetNorm = textures.pavingNormal.clone();
  streetNorm.repeat.set(1, 1);
  streetNorm.needsUpdate = true;
  const streetRough = textures.pavingRough.clone();
  streetRough.repeat.set(1, 1);
  streetRough.needsUpdate = true;

  const gravelTex = textures.dirt.clone();
  gravelTex.repeat.set(1, 1);
  gravelTex.needsUpdate = true;
  const gravelNorm = textures.dirtNormal.clone();
  gravelNorm.repeat.set(1, 1);
  gravelNorm.needsUpdate = true;
  const gravelRough = textures.dirtRough.clone();
  gravelRough.repeat.set(1, 1);
  gravelRough.needsUpdate = true;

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
    mullion: [],
    brass: [],
    iron: [],
    wood: [],
    trunk: [],
    awnings: [],
    cloth: [],
    lampGlass: [],
    foliage: [],
    cypress: [],
    streets: [],
    gravel: [],
    streetMaterial: new THREE.MeshStandardMaterial({
      map: streetTex,
      normalMap: streetNorm,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: streetRough,
      color: 0xc2b49b,
      roughness: 1.0,
    }),
    gravelMaterial: new THREE.MeshStandardMaterial({
      map: gravelTex,
      normalMap: gravelNorm,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: gravelRough,
      color: 0xd0b58e,
      roughness: 1.0,
    }),
    shutterMaterial: new THREE.MeshStandardMaterial({
      normalMap: textures.woodNormal,
      normalScale: new THREE.Vector2(0.5, 0.5),
      color: 0xffffff,
      roughness: 0.86,
      vertexColors: true,
    }),
    clothMaterial: new THREE.MeshStandardMaterial({
      normalMap: textures.fabricNormal,
      normalScale: new THREE.Vector2(0.6, 0.6),
      color: 0xffffff,
      roughness: 0.94,
      side: THREE.DoubleSide,
      vertexColors: true,
    }),
    lampMaterial: new THREE.MeshStandardMaterial({
      color: 0x24160c,
      emissive: 0xff9a52,
      emissiveIntensity: 2.2,
      roughness: 0.35,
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
  addMerged(world, b.mullion, m.mullion, 'district-mullion', true);
  addMerged(world, b.brass, m.brass, 'district-brass', true);
  addMerged(world, b.iron, m.iron, 'district-iron', true);
  addMerged(world, b.wood, m.wood, 'district-wood', true);
  addMerged(world, b.trunk, m.trunk, 'district-trunks', true, true);
  addMerged(world, b.awnings, m.awning, 'district-awnings', true);
  addMerged(world, b.cloth, b.clothMaterial, 'district-cloth', true);
  addMerged(world, b.lampGlass, b.lampMaterial, 'district-lamp-glass');
  addMerged(world, b.foliage, m.foliageLight, 'district-foliage', true, true);
  addMerged(world, b.cypress, m.foliage, 'district-cypress', true, true);
  addMerged(world, b.streets, b.streetMaterial, 'district-streets', true);
  addMerged(world, b.gravel, b.gravelMaterial, 'district-gravel-roads', true);
}

function addMerged(world, geometries, material, name, receive = false, cast = false) {
  if (!geometries || geometries.length === 0) return null;
  const merged = mergeSafe(geometries, false);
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
