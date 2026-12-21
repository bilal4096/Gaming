import * as THREE from 'three';
import {
  mergeSafe,
  makeGableRoof,
  makeHipRoof,
  buildOrganicCypressParts,
} from './geometry.js';
import { mulberry32 } from './util.js';
import { isInLinkedRiver } from './riverRules.js';
import { RAILWAY_LOOP_WAYPOINTS } from './railwayRules.js';
import {
  COUNTRYSIDE_ESTATES,
  isOutsideWalledCity,
  distanceToOutskirtCluster,
} from './countrysideRules.js';

const HALF_PI = Math.PI / 2;

/**
 * Populates the previously open green spaces surrounding Crestfall's city walls
 * with 8 curated Renaissance countryside estates, terraced groves, farms,
 * stables, belvederes, stone walls, and wildflower meadows.
 */
export function buildCountrysideEnhancement(world, materials, textures, colliders, activities = []) {
  const rng = mulberry32(0xc4e57fa1);
  const root = new THREE.Group();
  root.name = 'countryside-enhancement';
  world.add(root);

  const dynamic = {
    waterDiscs: [],
    lights: [],
  };

  const gravelMat = new THREE.MeshStandardMaterial({
    map: textures.plaster,
    normalMap: textures.plasterNormal ?? textures.dirtNormal,
    normalScale: new THREE.Vector2(0.14, 0.14),
    color: 0xe2d6be,
    roughness: 0.94,
    metalness: 0.02,
  });

  const paddockDirtMat = new THREE.MeshStandardMaterial({
    map: textures.dirt,
    normalMap: textures.dirtNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    color: 0xb99d78,
    roughness: 0.97,
  });

  const copperMat = new THREE.MeshStandardMaterial({
    color: 0x4b7c70,
    roughness: 0.44,
    metalness: 0.42,
    envMapIntensity: 1.25,
  });

  const terracottaRoofMat = new THREE.MeshStandardMaterial({
    map: textures.roof ?? null,
    color: 0xa6583b,
    roughness: 0.88,
    metalness: 0.02,
  });

  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xb7d9d4,
    roughness: 0.14,
    metalness: 0.12,
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
    side: THREE.DoubleSide,
    envMapIntensity: 1.15,
  });

  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x2a7682,
    roughness: 0.08,
    metalness: 0.28,
    envMapIntensity: 1.5,
  });

  const hedgeMat = new THREE.MeshStandardMaterial({
    color: 0x35572c,
    roughness: 0.9,
  });

  const oliveLeafMat = new THREE.MeshStandardMaterial({
    color: 0x627c53,
    roughness: 0.88,
  });

  const wheatMat = new THREE.MeshStandardMaterial({
    color: 0xc99c42,
    normalMap: textures.grassNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.92,
  });

  const wheatRowMat = new THREE.MeshStandardMaterial({
    color: 0xddb457,
    roughness: 0.94,
  });

  const hayMat = new THREE.MeshStandardMaterial({
    color: 0xcba655,
    roughness: 0.95,
  });

  const lemonMat = new THREE.MeshStandardMaterial({
    color: 0xf4cc36,
    roughness: 0.38,
  });

  const rosePinkMat = new THREE.MeshStandardMaterial({
    color: 0xc95a6e,
    roughness: 0.65,
  });

  const roseCreamMat = new THREE.MeshStandardMaterial({
    color: 0xe6d3d6,
    roughness: 0.68,
  });

  const lampGlowMat = new THREE.MeshStandardMaterial({
    color: 0x2a1a0d,
    emissive: 0xffa652,
    emissiveIntensity: 2.3,
    roughness: 0.3,
  });

  const mats = {
    ...materials,
    gravel: gravelMat,
    paddockDirt: paddockDirtMat,
    copper: copperMat,
    terracottaRoof: terracottaRoofMat,
    glass: glassMat,
    water: waterMat,
    hedge: hedgeMat,
    oliveLeaf: oliveLeafMat,
    wheat: wheatMat,
    wheatRow: wheatRowMat,
    hay: hayMat,
    lemon: lemonMat,
    rosePink: rosePinkMat,
    roseCream: roseCreamMat,
    lampGlow: lampGlowMat,
    brassMat: materials.brass ?? materials.gold,
    mullionMat: materials.mullion ?? materials.iron,
  };

  addMediciOrangerie(root, mats, colliders, dynamic, activities, rng);
  addRoyalStables(root, mats, colliders, dynamic, activities, rng);
  addGoldenWheatFarm(root, mats, colliders, dynamic, activities, rng);
  addRoseBelvederePavilion(root, mats, colliders, dynamic, activities, rng);
  addSouthGateOrchard(root, mats, colliders, dynamic, -56, 136, rng);
  addSouthGateOrchard(root, mats, colliders, dynamic, 56, 136, rng);
  addAlpineBelvedere(root, mats, colliders, dynamic, activities, rng);
  addPilgrimsCloister(root, mats, colliders, dynamic, activities, rng);
  addOuterWildflowerAndStoneWalls(root, mats, rng);

  return {
    root,
    update(t, atmosphere) {
      const night = atmosphere?.palette?.night ?? 0;
      for (const wd of dynamic.waterDiscs) {
        wd.position.y = wd.userData.baseY + Math.sin(t * 2.1 + wd.userData.phase) * 0.015;
      }
      for (const l of dynamic.lights) {
        const flicker = Math.sin(t * 8.3 + l.phase) * 0.08;
        l.light.intensity = l.base * (0.45 + night * 1.15) + flicker;
      }
    },
  };
}

/* ------------------------------------------------------------------ */
/* 1. Medici Orangerie & Botanical Gardens (East: 206, -12)           */
/* ------------------------------------------------------------------ */

function addMediciOrangerie(root, m, colliders, dynamic, activities, rng) {
  const cx = 206;
  const cz = -12;
  const g = new THREE.Group();
  g.name = 'medici-orangerie';
  g.position.set(cx, 0, cz);
  root.add(g);

  // Symmetrical gravel terrace & low stone retaining border
  addBoxMesh(g, m.gravel, 40, 0.06, 40, 0, 0.03);
  addBoxMesh(g, m.trim, 40.6, 0.22, 0.45, 0, 0.11, -20);
  addBoxMesh(g, m.trim, 40.6, 0.22, 0.45, 0, 0.11, 20);
  addBoxMesh(g, m.trim, 0.45, 0.22, 40.6, 20, 0.11, 0);
  // West entrance opening toward Crestfall
  for (const sz of [-12, 12]) {
    addBoxMesh(g, m.trim, 0.45, 0.22, 16, -20, 0.11, sz);
  }
  for (const sz of [-4.1, 4.1]) {
    addBoxMesh(g, m.stoneBase, 1.15, 2.5, 1.15, -20, 1.25, sz);
    addBoxMesh(g, m.trim, 1.4, 0.24, 1.4, -20, 2.58, sz);
    addSphereMesh(g, m.terracotta, 0.44, -20, 3.04, sz);
    colliders.circles.push({ x: cx - 20, z: cz + sz, r: 0.8 });
  }

  // Grand Renaissance Glass & Limestone Orangerie Pavilion along East edge
  const px = 9.5;
  const pw = 13.5;
  const pd = 26.0;
  const ph = 6.2;
  addBoxMesh(g, m.stoneBase, pw + 1.4, 0.36, pd + 1.4, px, 0.18, 0, true);
  addBoxMesh(g, m.trim, pw + 1.6, 0.1, pd + 1.6, px, 0.40, 0);
  // West double steps leading down to the reflection pool
  addBoxMesh(g, m.stoneBase, 1.1, 0.18, 8.2, px - pw / 2 - 0.85, 0.09, 0);

  // Rear masonry wall & side wings
  addBoxMesh(g, m.plasters[0], 1.1, ph, pd, px + pw / 2 - 0.55, 0.44 + ph / 2, 0, true);
  addBoxMesh(g, m.stoneBase, 1.4, 1.2, pd + 0.3, px + pw / 2 - 0.55, 1.04, 0);
  for (const sz of [-1, 1]) {
    addBoxMesh(g, m.plasters[0], pw, ph, 1.0, px, 0.44 + ph / 2, sz * (pd / 2 - 0.5), true);
    addBoxMesh(g, m.stoneBase, pw + 0.2, 1.2, 1.25, px, 1.04, sz * (pd / 2 - 0.5));
    // Tall mullioned conservatory windows on north & south end gables
    addDetailedWindow(g, m, px, 3.6, sz * (pd / 2 + 0.04), sz > 0 ? 0 : Math.PI, true, false);
    addDetailedWindow(g, m, px - 3.6, 3.6, sz * (pd / 2 + 0.04), sz > 0 ? 0 : Math.PI, false, true);
    addDetailedWindow(g, m, px + 3.6, 3.6, sz * (pd / 2 + 0.04), sz > 0 ? 0 : Math.PI, false, true);
  }

  // Arched dark-bronze conservatory glass front (5 tall bays) with stone pilasters
  const frontX = px - pw / 2 + 0.35;
  for (let i = 0; i <= 5; i++) {
    const bz = -pd / 2 + 1.0 + i * ((pd - 2.0) / 5);
    addBoxMesh(g, m.trim, 0.62, ph, 0.62, frontX, 0.44 + ph / 2, bz, true);
    addBoxMesh(g, m.trim, 0.78, 0.28, 0.78, frontX, 0.58, bz);
    addBoxMesh(g, m.trim, 0.82, 0.22, 0.82, frontX, 0.44 + ph - 0.12, bz);
  }
  for (let i = 0; i < 5; i++) {
    const bz = -pd / 2 + 1.0 + (i + 0.5) * ((pd - 2.0) / 5);
    if (i === 2) {
      addDetailedPortal(g, m, 2.6, 3.2, frontX - 0.3, -HALF_PI, bz);
      // Warm mullioned clerestory transom above main entrance
      addBoxMesh(g, m.glass, 0.1, 2.1, 3.8, frontX + 0.02, 5.05, bz);
      for (const mz of [-0.95, 0, 0.95]) {
        addBoxMesh(g, m.mullionMat, 0.14, 2.15, 0.07, frontX, 5.05, bz + mz);
      }
      addBoxMesh(g, m.mullionMat, 0.14, 0.07, 3.85, frontX, 5.05, bz);
      continue;
    }
    addBoxMesh(g, m.stoneBase, 0.55, 0.9, 4.1, frontX, 0.89, bz);
    addBoxMesh(g, m.trim, 0.66, 0.12, 4.2, frontX, 1.38, bz);
    addBoxMesh(g, m.glass, 0.08, 4.9, 3.9, frontX, 3.88, bz);
    for (const mz of [-1.0, 0, 1.0]) {
      addBoxMesh(g, m.mullionMat, 0.13, 4.95, 0.065, frontX, 3.88, bz + mz);
    }
    for (const my of [2.8, 4.2, 5.5]) {
      addBoxMesh(g, m.mullionMat, 0.13, 0.065, 3.95, frontX, my, bz);
    }
  }

  // Moulded entablature, dentils, copper hip roof & central glass cupola lantern
  addBoxMesh(g, m.trim, pw + 0.9, 0.44, pd + 0.9, px, 0.44 + ph + 0.22, 0, true);
  const roof = new THREE.Mesh(makeHipRoof(pw + 1.5, pd + 1.5, 2.5), m.copper);
  roof.position.set(px, 0.44 + ph + 0.44, 0);
  roof.castShadow = true;
  roof.receiveShadow = true;
  g.add(roof);
  addBoxMesh(g, m.trim, 4.8, 1.6, 7.6, px, 0.44 + ph + 2.8, 0, true);
  addBoxMesh(g, m.glass, 4.5, 1.3, 7.3, px, 0.44 + ph + 2.8, 0);
  const cupRoof = new THREE.Mesh(makeHipRoof(5.4, 8.2, 1.45), m.copper);
  cupRoof.position.set(px, 0.44 + ph + 3.6, 0);
  g.add(cupRoof);
  addSphereMesh(g, m.brassMat, 0.22, px, 0.44 + ph + 5.18, 0);

  colliders.boxes.push({ x: cx + px, z: cz, hw: pw / 2 + 0.4, hd: pd / 2 + 0.4, minY: 0, maxY: 11 });

  // Sunken Octagonal Marble Reflection Pool & Bronze Fountain
  const poolX = -6.5;
  const basinFloor = new THREE.Mesh(new THREE.CylinderGeometry(4.65, 4.9, 0.56, 8), m.stoneBase);
  basinFloor.position.set(poolX, 0.28, 0);
  basinFloor.receiveShadow = true;
  basinFloor.castShadow = true;
  g.add(basinFloor);
  // Open octagonal marble coping rim built from 8 kerb segments so water sits visibly inside
  const rimR = 4.35;
  const segLen = 2 * rimR * Math.tan(Math.PI / 8) + 0.55;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const kerb = new THREE.Mesh(new THREE.BoxGeometry(segLen, 0.32, 0.58), m.trim);
    kerb.position.set(poolX + Math.sin(a) * rimR, 0.68, Math.cos(a) * rimR);
    kerb.rotation.y = a;
    kerb.receiveShadow = true;
    g.add(kerb);
  }
  const waterDisc = new THREE.Mesh(new THREE.CircleGeometry(4.25, 8), m.water);
  waterDisc.rotation.x = -HALF_PI;
  waterDisc.rotation.z = Math.PI / 8;
  waterDisc.position.set(poolX, 0.68, 0);
  waterDisc.userData = { baseY: 0.68, phase: 0.4 };
  g.add(waterDisc);
  dynamic.waterDiscs.push(waterDisc);

  const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.64, 1.85, 12), m.trim);
  ped.position.set(poolX, 1.42, 0);
  ped.castShadow = true;
  g.add(ped);
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 0.4, 0.38, 16), m.trim);
  bowl.position.set(poolX, 2.34, 0);
  bowl.castShadow = true;
  g.add(bowl);
  const bowlWater = new THREE.Mesh(new THREE.CircleGeometry(1.18, 16), m.water);
  bowlWater.rotation.x = -HALF_PI;
  bowlWater.position.set(poolX, 2.54, 0);
  g.add(bowlWater);
  const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.22, 0.85, 10), m.brassMat);
  spout.position.set(poolX, 2.84, 0);
  g.add(spout);
  colliders.circles.push({ x: cx + poolX, z: cz, r: 4.8, minY: 0, maxY: 2.5 });

  // 4 symmetrical lemon-tree boxwood parterre beds with raised travertine curbs
  const treeParts = { trunk: [], leaves: [], lemons: [], cypress: [] };
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const bx = poolX + sx * 6.8;
      const bz = sz * 11.2;
      // Low travertine planter curb + pale gravel bed
      addBoxMesh(g, m.trim, 7.8, 0.24, 7.8, bx, 0.12, bz, false);
      addBoxMesh(g, m.gravel, 7.2, 0.08, 7.2, bx, 0.26, bz);
      // Clipped perimeter boxwood border strips around gravel interior
      for (const hSide of [-1, 1]) {
        addBoxMesh(g, m.hedge, 6.8, 0.42, 0.56, bx, 0.46, bz + hSide * 3.12, false);
        addBoxMesh(g, m.hedge, 0.56, 0.42, 5.7, bx + hSide * 3.12, 0.46, bz, false);
      }
      // Central terracotta urn + sculpted Tuscan lemon tree clearly perched on bed
      const urn = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.42, 0.88, 12), m.terracotta);
      urn.position.set(bx, 0.72, bz);
      g.add(urn);
      const urnRim = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.72, 0.12, 12), m.terracotta);
      urnRim.position.set(bx, 1.14, bz);
      g.add(urnRim);
      addOliveOrCitrusTree(treeParts, bx, bz, 0.96, 1.05, true, rng, 1.12);
      // 4 corner sculpted miniature citrus shrubs in small stone planters
      for (const ox of [-2.15, 2.15]) {
        for (const oz of [-2.15, 2.15]) {
          addBoxMesh(g, m.terracotta, 0.64, 0.36, 0.64, bx + ox, 0.46, bz + oz);
          addOliveOrCitrusTree(treeParts, bx + ox, bz + oz, 0.52, 0.38, true, rng, 0.62);
        }
      }
      colliders.circles.push({ x: cx + bx, z: cz + bz, r: 0.9 });
    }
  }

  // Framing cypress windbreak along East & North-South corners
  for (let i = 0; i < 6; i++) {
    const zOff = -16 + i * 6.4;
    buildOrganicCypressParts(treeParts.cypress, treeParts.trunk, 18.2, zOff, 0.92 + rng() * 0.2, i * 1.4);
  }
  flushTreeParts(g, m, treeParts, m.oliveLeaf);

  // Garden benches & warm brass-capped lamps
  for (const [bx, bz, rot] of [
    [poolX, -6.4, 0], [poolX, 6.4, Math.PI],
    [-16.4, -5.8, HALF_PI], [-16.4, 5.8, HALF_PI],
  ]) {
    addOrnateBench(g, m, bx, bz, rot);
  }
  for (const [lx, lz] of [[-18.2, -5.2], [-18.2, 5.2], [-1.0, -5.8], [-1.0, 5.8]]) {
    addGardenLamp(g, m, lx, lz, dynamic);
  }
  const oLight = new THREE.PointLight(0xffcb84, 2.0, 22, 1.6);
  oLight.position.set(frontX + 2.0, 4.2, 0);
  g.add(oLight);
  dynamic.lights.push({ light: oLight, base: 2.0, phase: 0.2 });

  activities.push({
    id: 'medici-orangerie',
    x: cx + poolX,
    z: cz,
    radius: 6.0,
    text: 'Stroll the Medici Orangerie & citrus pool',
    type: 'orangerie',
  });
}

/* ------------------------------------------------------------------ */
/* 2. Royal Equestrian Stables & Paddock (West: -192, -24)            */
/* ------------------------------------------------------------------ */

function addRoyalStables(root, m, colliders, dynamic, activities, rng) {
  const cx = -192;
  const cz = -24;
  const g = new THREE.Group();
  g.name = 'royal-stables';
  g.position.set(cx, 0, cz);
  root.add(g);

  // Packed earth equestrian paddock pad with clean gravel walk apron
  addBoxMesh(g, m.paddockDirt, 34, 0.05, 40, 0, 0.025);
  addBoxMesh(g, m.gravel, 24, 0.07, 11.2, 0, 0.035, -13.0);

  // Grand Tuscan Stables Hall along North side of the paddock
  const sw = 19.5;
  const sd = 8.4;
  const sh = 6.0;
  const sz = -13.0;
  addBoxMesh(g, m.plasters[2], sw, sh, sd, 0, sh / 2, sz, true);
  addBoxMesh(g, m.stoneBase, sw + 0.3, 1.15, sd + 0.3, 0, 0.575, sz, true);
  addBoxMesh(g, m.trim, sw + 0.42, 0.14, sd + 0.42, 0, 1.18, sz);
  addBoxMesh(g, m.trim, sw + 0.48, 0.22, sd + 0.48, 0, sh - 0.11, sz);

  const sRoof = new THREE.Mesh(makeGableRoof(sw + 1.3, sd + 1.4, 2.75), m.terracottaRoof);
  sRoof.position.set(0, sh, sz);
  sRoof.castShadow = true;
  sRoof.receiveShadow = true;
  g.add(sRoof);

  // Central wooden clock/belfry cupola on ridge
  addBoxMesh(g, m.trim, 2.6, 1.6, 2.6, 0, sh + 2.9, sz, true);
  const cRoof = new THREE.Mesh(makeHipRoof(3.2, 3.2, 1.4), m.copper);
  cRoof.position.set(0, sh + 3.7, sz);
  g.add(cRoof);
  addSphereMesh(g, m.brassMat, 0.16, 0, sh + 5.18, sz);

  // Double-leaf carriage barn doors, hayloft dormer & mullioned louvered windows
  addDetailedPortal(g, m, 3.2, 3.1, sz + sd / 2 + 0.04, 0, 0);
  addBoxMesh(g, m.plasters[2], 2.8, 2.2, 1.9, 0, sh + 0.9, sz + sd / 2 - 0.65);
  const dRoof = new THREE.Mesh(makeGableRoof(3.3, 2.4, 0.95), m.terracottaRoof);
  dRoof.position.set(0, sh + 2.0, sz + sd / 2 - 0.65);
  g.add(dRoof);
  addDetailedWindow(g, m, 0, sh + 0.95, sz + sd / 2 + 0.34, 0, true, true);

  for (const wx of [-6.0, -3.4, 3.4, 6.0]) {
    addDetailedWindow(g, m, wx, 2.35, sz + sd / 2 + 0.04, 0, Math.abs(wx) > 4, true);
    addDetailedWindow(g, m, wx, 4.7, sz + sd / 2 + 0.04, 0, false, true);
    addDetailedWindow(g, m, wx, 2.5, sz - sd / 2 - 0.04, Math.PI, false, true);
  }
  colliders.boxes.push({ x: cx, z: cz + sz, hw: sw / 2 + 0.4, hd: sd / 2 + 0.4, minY: 0, maxY: 11 });

  // Split-rail fenced equestrian paddock with corner stone piers
  const pw = 26;
  const pd = 20;
  const pz = 5.5;
  for (const sx of [-1, 1]) {
    for (const spz of [-1, 1]) {
      addBoxMesh(g, m.stoneBase, 0.72, 1.55, 0.72, sx * pw / 2, 0.78, pz + spz * pd / 2, false);
      addBoxMesh(g, m.trim, 0.88, 0.16, 0.88, sx * pw / 2, 1.62, pz + spz * pd / 2);
    }
    for (let zOff = -pd / 2 + 3.3; zOff < pd / 2 - 1.0; zOff += 3.3) {
      addBoxMesh(g, m.wood, 0.16, 1.32, 0.16, sx * pw / 2, 0.66, pz + zOff);
    }
    for (const ry of [0.55, 1.08]) {
      addBoxMesh(g, m.wood, 0.1, 0.12, pd, sx * pw / 2, ry, pz);
    }
  }
  for (const spz of [-1, 1]) {
    for (let xOff = -pw / 2 + 3.25; xOff < pw / 2 - 1.0; xOff += 3.25) {
      if (spz === 1 && Math.abs(xOff) < 2.2) continue;
      addBoxMesh(g, m.wood, 0.16, 1.32, 0.16, xOff, 0.66, pz + spz * pd / 2);
    }
    for (const ry of [0.55, 1.08]) {
      if (spz === 1) {
        addBoxMesh(g, m.wood, pw / 2 - 2.1, 0.12, 0.1, -(pw / 4 + 1.05), ry, pz + spz * pd / 2);
        addBoxMesh(g, m.wood, pw / 2 - 2.1, 0.12, 0.1, pw / 4 + 1.05, ry, pz + spz * pd / 2);
      } else {
        addBoxMesh(g, m.wood, pw, 0.12, 0.1, 0, ry, pz + spz * pd / 2);
      }
    }
  }

  // Timber drinking trough, jump hurdle, stacked hay bales & 2 grazing horses
  addBoxMesh(g, m.wood, 2.8, 0.72, 1.1, -8.5, 0.36, pz - 6.8, false);
  addBoxMesh(g, m.water, 2.48, 0.08, 0.78, -8.5, 0.68, pz - 6.8);

  // Training jump hurdle
  for (const hx of [-2.2, 2.2]) {
    addBoxMesh(g, m.trim, 0.22, 1.45, 0.22, hx, 0.72, pz + 1.6);
  }
  addBoxMesh(g, m.trim, 4.6, 0.14, 0.14, 0, 0.62, pz + 1.6);
  addBoxMesh(g, m.terracotta, 4.6, 0.14, 0.14, 0, 1.02, pz + 1.6);

  // Hay bales with twine binding bands
  for (const [bx, bz, ry] of [[8.8, pz - 6.6, 0.2], [9.8, pz - 6.0, -0.35], [9.2, pz - 6.3, 0.9]]) {
    const baleGroup = new THREE.Group();
    const by = bz === pz - 6.3 ? 1.45 : 0.68;
    baleGroup.position.set(bx, by, bz);
    baleGroup.rotation.y = ry;
    const bale = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 1.15, 12), m.hay);
    bale.rotation.z = HALF_PI;
    bale.castShadow = true;
    baleGroup.add(bale);
    for (const tx of [-0.32, 0.32]) {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.695, 0.695, 0.06, 12), m.trunk);
      band.rotation.z = HALF_PI;
      band.position.x = tx;
      baleGroup.add(band);
    }
    g.add(baleGroup);
  }

  addGrazingHorse(g, -4.5, pz - 1.5, 0.65, 0x6e4226);
  addGrazingHorse(g, 5.2, pz + 3.2, -1.85, 0x3b2c22);
  addGrazingHorse(g, -7.2, pz + 4.8, 2.2, 0xb88b5a);

  // Cypress framing along outer paddock flanks so facade stays open
  const treeParts = { trunk: [], leaves: [], lemons: [], cypress: [] };
  for (const [tx, tz] of [[15.8, -15.5], [15.8, -8.5], [-15.8, -15.5], [-15.8, -8.5]]) {
    buildOrganicCypressParts(treeParts.cypress, treeParts.trunk, tx, tz, 0.88 + rng() * 0.22, tx * 0.3 + tz);
  }
  flushTreeParts(g, m, treeParts, m.oliveLeaf);

  addGardenLamp(g, m, 3.0, sz + sd / 2 + 1.6, dynamic);
  addGardenLamp(g, m, -3.0, sz + sd / 2 + 1.6, dynamic);
  addGardenLamp(g, m, 2.6, pz + pd / 2 + 1.1, dynamic);

  activities.push({
    id: 'royal-stables',
    x: cx,
    z: cz + pz - 6.0,
    radius: 6.0,
    text: 'Visit the Royal Equestrian Stables',
    type: 'stables',
  });
}

/* ------------------------------------------------------------------ */
/* 3. Golden Tuscan Wheat Farm & Granary (SW: -126, 191)              */
/* ------------------------------------------------------------------ */

function addGoldenWheatFarm(root, m, colliders, dynamic, activities, rng) {
  const cx = -126;
  const cz = 191;
  const g = new THREE.Group();
  g.name = 'golden-wheat-farm';
  g.position.set(cx, 0, cz);
  root.add(g);

  // Golden terraced grain field strips with varied height & hue
  for (const fx of [-10.5, 11.2]) {
    addBoxMesh(g, m.wheat, 15.8, 0.14, 15.2, fx, 0.07, 0.5, false, true);
    for (let r = -6.0; r <= 6.0; r += 1.2) {
      const hVar = 0.34 + ((Math.abs(r * 13 + fx) % 3) * 0.08);
      addBoxMesh(g, r % 2.4 === 0 ? m.wheatRow : m.hay, 14.8, hVar, 0.52, fx, 0.14 + hVar * 0.5, 0.5 + r);
    }
    // Split-rail farm fence along south & outer sides
    for (const fz of [-7.5, 8.5]) {
      addBoxMesh(g, m.wood, 16.4, 0.1, 0.1, fx, 0.92, fz);
      addBoxMesh(g, m.wood, 16.4, 0.1, 0.1, fx, 0.48, fz);
      for (let px = -7.8; px <= 7.8; px += 3.9) {
        addBoxMesh(g, m.wood, 0.16, 1.18, 0.16, fx + px, 0.59, fz);
      }
    }
  }

  // Stone Granary Barn & Cylindrical Tuscan Grain Silo
  addBoxMesh(g, m.gravel, 9.6, 0.06, 14.0, 0, 0.03);
  addBoxMesh(g, m.plasters[1], 7.4, 5.2, 6.2, 0, 2.6, -2.5, true);
  addBoxMesh(g, m.stoneBase, 7.68, 1.05, 6.48, 0, 0.525, -2.5);
  addBoxMesh(g, m.trim, 7.82, 0.16, 6.62, 0, 5.15, -2.5);
  const bRoof = new THREE.Mesh(makeGableRoof(8.4, 7.4, 2.4), m.terracottaRoof);
  bRoof.position.set(0, 5.2, -2.5);
  bRoof.castShadow = true;
  bRoof.receiveShadow = true;
  g.add(bRoof);
  addDetailedPortal(g, m, 2.2, 2.6, 0.64, 0, 0);
  addDetailedWindow(g, m, -2.4, 3.1, 0.64, 0, true, true);
  addDetailedWindow(g, m, 2.4, 3.1, 0.64, 0, false, true);
  // Side barn windows so east/west walls look richly detailed
  addDetailedWindow(g, m, -3.74, 3.1, -2.5, -HALF_PI, false, true);
  addDetailedWindow(g, m, 3.74, 3.1, -2.5, HALF_PI, true, true);

  // Cylindrical grain silo
  const silo = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.15, 8.2, 16), m.stoneBase);
  silo.position.set(0.4, 4.1, -7.8);
  silo.castShadow = true;
  silo.receiveShadow = true;
  g.add(silo);
  const sTrim = new THREE.Mesh(new THREE.CylinderGeometry(2.22, 2.22, 0.24, 16), m.trim);
  sTrim.position.set(0.4, 8.2, -7.8);
  g.add(sTrim);
  const sCap = new THREE.Mesh(new THREE.ConeGeometry(2.48, 2.3, 16), m.terracottaRoof);
  sCap.position.set(0.4, 9.4, -7.8);
  sCap.castShadow = true;
  g.add(sCap);

  // Rounded golden haystacks with base skirts & timber scarecrow in the wheat
  for (const [hx, hz, s] of [[-5.6, 4.6, 0.95], [-7.1, 5.9, 0.72], [6.0, 4.2, 0.88]]) {
    const hsBase = new THREE.Mesh(new THREE.CylinderGeometry(0.95 * s, 1.08 * s, 0.85 * s, 12), m.hay);
    hsBase.position.set(hx, 0.425 * s, hz);
    hsBase.castShadow = true;
    g.add(hsBase);
    const hsCap = new THREE.Mesh(new THREE.SphereGeometry(0.96 * s, 12, 8, 0, Math.PI * 2, 0, HALF_PI), m.wheatRow);
    hsCap.scale.y = 0.95;
    hsCap.position.set(hx, 0.82 * s, hz);
    hsCap.castShadow = true;
    g.add(hsCap);
    const hsBand = new THREE.Mesh(new THREE.CylinderGeometry(0.98 * s, 0.98 * s, 0.08, 12), m.trunk);
    hsBand.position.set(hx, 0.76 * s, hz);
    g.add(hsBand);
  }
  addBoxMesh(g, m.wood, 0.14, 2.2, 0.14, 11.2, 1.1, 0.5);
  addBoxMesh(g, m.wood, 1.6, 0.12, 0.12, 11.2, 1.65, 0.5);
  addSphereMesh(g, m.hay, 0.26, 11.2, 2.18, 0.5);

  // Warm farmyard lanterns flanking the barn entrance (clear of the doorway)
  addGardenLamp(g, m, -3.6, 2.2, dynamic);
  addGardenLamp(g, m, 3.6, 2.2, dynamic);
  const treeParts = { trunk: [], leaves: [], lemons: [], cypress: [] };
  for (const tx of [-19.2, 19.8]) {
    buildOrganicCypressParts(treeParts.cypress, treeParts.trunk, tx, -6.5 + rng() * 3.0, 0.88, tx * 0.2);
  }
  flushTreeParts(g, m, treeParts, m.oliveLeaf);

  colliders.boxes.push({ x: cx, z: cz - 2.5, hw: 4.0, hd: 3.4, minY: 0, maxY: 8 });
  colliders.circles.push({ x: cx + 0.4, z: cz - 7.8, r: 2.3, minY: 0, maxY: 11 });

  activities.push({
    id: 'golden-wheat-farm',
    x: cx,
    z: cz + 3.2,
    radius: 5.5,
    text: 'Inspect the Golden Wheat Granary',
    type: 'farm',
  });
}

/* ------------------------------------------------------------------ */
/* 4. Rose Belvedere Pavilion (SE: 80, 178)                           */
/* ------------------------------------------------------------------ */

function addRoseBelvederePavilion(root, m, colliders, dynamic, activities, rng) {
  const cx = 80;
  const cz = 178;
  const g = new THREE.Group();
  g.name = 'rose-belvedere-pavilion';
  g.position.set(cx, 0, cz);
  root.add(g);

  // Manicured travertine terrace with perimeter kerb and blooming rose hedge planters
  addBoxMesh(g, m.gravel, 36, 0.05, 22, 0, 0.025);
  for (const sz of [-11.0, 11.0]) {
    addBoxMesh(g, m.trim, 36.6, 0.18, 0.42, 0, 0.09, sz);
  }
  for (const sx of [-18.0, 18.0]) {
    addBoxMesh(g, m.trim, 0.42, 0.18, 22.4, sx, 0.09, 0);
  }
  const roseGeoParts = [];
  const roseCreamParts = [];
  for (const sx of [-1, 1]) {
    for (const pz of [-6.8, 6.8]) {
      // Travertine planter kerb framing clipped dark-green hedge
      addBoxMesh(g, m.trim, 9.6, 0.26, 3.6, sx * 12.2, 0.13, pz, false);
      addBoxMesh(g, m.hedge, 8.9, 0.58, 2.9, sx * 12.2, 0.46, pz, false);
      // Lush rose blossom clusters perched visibly along hedge top
      for (let i = -3; i <= 3; i++) {
        const rx = sx * 12.2 + i * 1.18 + (rng() - 0.5) * 0.22;
        const rz = pz + (rng() - 0.5) * 1.25;
        const bl = new THREE.IcosahedronGeometry(0.24 + rng() * 0.08, 0);
        bl.translate(rx, 0.84 + rng() * 0.08, rz);
        if ((i + (sx > 0 ? 1 : 0)) % 2 === 0) roseGeoParts.push(bl);
        else roseCreamParts.push(bl);
      }
    }
    addOrnateBench(g, m, sx * 11.4, 0, sx > 0 ? -HALF_PI : HALF_PI);
  }
  if (roseGeoParts.length) g.add(new THREE.Mesh(mergeSafe(roseGeoParts, false), m.rosePink));
  if (roseCreamParts.length) g.add(new THREE.Mesh(mergeSafe(roseCreamParts, false), m.roseCream));

  // Classical 8-column circular marble belvedere rotunda with copper dome
  const plinthBot = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 5.95, 0.24, 24), m.stoneBase);
  plinthBot.position.y = 0.12;
  plinthBot.receiveShadow = true;
  g.add(plinthBot);
  const plinthTop = new THREE.Mesh(new THREE.CylinderGeometry(5.05, 5.2, 0.24, 24), m.trim);
  plinthTop.position.y = 0.36;
  plinthTop.receiveShadow = true;
  g.add(plinthTop);

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const colX = Math.cos(a) * 4.25;
    const colZ = Math.sin(a) * 4.25;
    addBoxMesh(g, m.trim, 0.66, 0.32, 0.66, colX, 0.64, colZ);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.27, 4.1, 12), m.trim);
    shaft.position.set(colX, 2.85, colZ);
    shaft.castShadow = true;
    g.add(shaft);
    addBoxMesh(g, m.trim, 0.72, 0.24, 0.72, colX, 5.02, colZ);
  }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(4.25, 0.32, 10, 32), m.trim);
  ring.rotation.x = HALF_PI;
  ring.position.y = 5.32;
  g.add(ring);

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(4.45, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.5),
    m.copper,
  );
  dome.position.y = 5.42;
  dome.castShadow = true;
  g.add(dome);
  addSphereMesh(g, m.brassMat, 0.26, 0, 10.05, 0);

  // Brass sundial pedestal in center of pavilion
  const dialPed = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.52, 1.1, 10), m.trim);
  dialPed.position.y = 1.02;
  g.add(dialPed);
  const dialDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.08, 16), m.brassMat);
  dialDisc.position.y = 1.60;
  g.add(dialDisc);

  // Cypress framing & garden lamps
  const treeParts = { trunk: [], leaves: [], lemons: [], cypress: [] };
  for (const [tx, tz] of [[-16.2, -8.2], [-16.2, 8.2], [16.2, -8.2], [16.2, 8.2]]) {
    buildOrganicCypressParts(treeParts.cypress, treeParts.trunk, tx, tz, 0.85 + rng() * 0.2, tx + tz);
  }
  for (const [ox, oz] of [[-12.2, -6.8], [-12.2, 6.8], [12.2, -6.8], [12.2, 6.8]]) {
    addOliveOrCitrusTree(treeParts, ox, oz, 0.72, 0.65, true, rng, 0.72);
  }
  flushTreeParts(g, m, treeParts, m.oliveLeaf);

  for (const [lx, lz] of [[-6.5, -5.8], [6.5, -5.8], [-6.5, 5.8], [6.5, 5.8]]) {
    addGardenLamp(g, m, lx, lz, dynamic);
  }
  const bLight = new THREE.PointLight(0xffcb82, 2.8, 22, 1.5);
  bLight.position.set(0, 3.8, 0);
  g.add(bLight);
  dynamic.lights.push({ light: bLight, base: 2.8, phase: 1.5 });
  colliders.circles.push({ x: cx, z: cz, r: 0.9, minY: 0, maxY: 2.0 });

  activities.push({
    id: 'rose-belvedere',
    x: cx,
    z: cz + 3.2,
    radius: 5.5,
    text: 'Pause beneath the Rose Belvedere dome',
    type: 'belvedere',
  });
}

/* ------------------------------------------------------------------ */
/* 5. Dual South Gate Terraced Olive & Lemon Orchards                 */
/* ------------------------------------------------------------------ */

function addSouthGateOrchard(root, m, colliders, dynamic, cx, cz, rng) {
  const g = new THREE.Group();
  g.name = `south-orchard-${cx < 0 ? 'west' : 'east'}`;
  g.position.set(cx, 0, cz);
  root.add(g);

  // Low dry-stone garden terrace enclosure
  addBoxMesh(g, m.gravel, 28, 0.05, 14, 0, 0.025);
  addBoxMesh(g, m.stoneBase, 28.4, 0.62, 0.45, 0, 0.31, -7.2);
  addBoxMesh(g, m.stoneBase, 28.4, 0.62, 0.45, 0, 0.31, 7.2);
  addBoxMesh(g, m.stoneBase, 0.45, 0.62, 14.8, -14.2, 0.31, 0);
  addBoxMesh(g, m.stoneBase, 0.45, 0.62, 14.8, 14.2, 0.31, 0);
  addBoxMesh(g, m.trim, 28.6, 0.1, 0.58, 0, 0.66, -7.2);
  addBoxMesh(g, m.trim, 28.6, 0.1, 0.58, 0, 0.66, 7.2);

  // Neat grid of 10 Mediterranean olive & lemon trees
  const treeParts = { trunk: [], leaves: [], lemons: [], cypress: [] };
  for (let r = -1; r <= 1; r += 2) {
    for (let c = -2; c <= 2; c++) {
      const tx = c * 5.2 + (rng() - 0.5) * 0.4;
      const tz = r * 3.4 + (rng() - 0.5) * 0.3;
      const citrus = (c + r) % 2 === 0;
      addOliveOrCitrusTree(treeParts, tx, tz, 0.82 + rng() * 0.25, 0.9 + rng() * 0.25, citrus, rng);
      colliders.circles.push({ x: cx + tx, z: cz + tz, r: 0.45 });
    }
  }
  flushTreeParts(g, m, treeParts, m.oliveLeaf);

  // Terracotta amphorae & stone bench + garden lamp
  for (const [ax, az] of [[-12.2, -5.2], [-11.5, -5.4], [12.0, 5.2]]) {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.2, 0.62, 9), m.terracotta);
    pot.position.set(ax, 0.31, az);
    g.add(pot);
  }
  addOrnateBench(g, m, 0, 0, 0);
  addGardenLamp(g, m, cx < 0 ? 12.6 : -12.6, 0, dynamic);
}

/* ------------------------------------------------------------------ */
/* 6. Alpine Belvedere Terrace (NE: 62, -226)                         */
/* ------------------------------------------------------------------ */

function addAlpineBelvedere(root, m, colliders, dynamic, activities, rng) {
  const cx = 62;
  const cz = -226;
  const g = new THREE.Group();
  g.name = 'alpine-belvedere';
  g.position.set(cx, 0, cz);
  root.add(g);

  // Elevated travertine overlook terrace facing south toward Great Viaduct
  addBoxMesh(g, m.stoneBase, 26, 0.9, 14, 0, 0.45, 0, true);
  addBoxMesh(g, m.trim, 26.6, 0.16, 14.6, 0, 0.96, 0);
  // Broad north entry steps
  addBoxMesh(g, m.stoneBase, 6.2, 0.45, 2.2, 0, 0.225, -8.1);
  // South balustrade overlooking the Arno
  addBoxMesh(g, m.trim, 25.4, 0.95, 0.36, 0, 1.48, 6.6);
  for (const sx of [-1, 1]) {
    addBoxMesh(g, m.trim, 0.36, 0.95, 13.2, sx * 12.6, 1.48, 0);
  }

  // Classical 6-column timber-pergola colonnade
  for (let i = 0; i < 6; i++) {
    const px = -10.0 + i * 4.0;
    addBoxMesh(g, m.trim, 0.56, 0.32, 0.56, px, 1.18, -3.5);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 3.6, 10), m.trim);
    col.position.set(px, 3.12, -3.5);
    col.castShadow = true;
    g.add(col);
    addBoxMesh(g, m.trim, 0.62, 0.2, 0.62, px, 5.02, -3.5);
  }
  addBoxMesh(g, m.wood, 22.8, 0.22, 4.6, 0, 5.24, -3.5);
  for (let rx = -10.8; rx <= 10.8; rx += 1.8) {
    addBoxMesh(g, m.wood, 0.14, 0.16, 5.4, rx, 5.44, -3.5);
  }

  // Brass astrolabe compass table & twin lookout benches
  const tablePed = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.52, 1.0, 10), m.trim);
  tablePed.position.set(0, 1.52, 3.0);
  g.add(tablePed);
  const tableTop = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.1, 16), m.brassMat);
  tableTop.position.set(0, 2.04, 3.0);
  g.add(tableTop);
  addOrnateBench(g, m, -6.4, 2.4, 0, 1.04);
  addOrnateBench(g, m, 6.4, 2.4, 0, 1.04);
  addGardenLamp(g, m, -11.4, 5.6, dynamic, 1.04);
  addGardenLamp(g, m, 11.4, 5.6, dynamic, 1.04);

  const treeParts = { trunk: [], leaves: [], lemons: [], cypress: [] };
  for (let i = 0; i < 6; i++) {
    buildOrganicCypressParts(treeParts.cypress, treeParts.trunk, -15 + i * 6, -9.8, 0.92 + rng() * 0.25, i * 1.5);
  }
  flushTreeParts(g, m, treeParts, m.oliveLeaf);
  colliders.boxes.push({ x: cx, z: cz, hw: 13.4, hd: 7.4, minY: 0, maxY: 5 });

  activities.push({
    id: 'alpine-belvedere',
    x: cx,
    z: cz + 3.0,
    radius: 5.5,
    text: 'Survey the Citadel from North Terrace',
    type: 'belvedere',
  });
}

/* ------------------------------------------------------------------ */
/* 7. Pilgrims' Cloister Shrine (NW: -164, -220)                      */
/* ------------------------------------------------------------------ */

function addPilgrimsCloister(root, m, colliders, dynamic, activities, rng) {
  const cx = -164;
  const cz = -220;
  const g = new THREE.Group();
  g.name = 'pilgrims-cloister';
  g.position.set(cx, 0, cz);
  root.add(g);

  addBoxMesh(g, m.gravel, 26, 0.05, 22, 0, 0.025);
  // Low stone cloister courtyard wall with open front entry
  for (const sx of [-1, 1]) {
    addBoxMesh(g, m.stoneBase, 0.55, 0.95, 22, sx * 12.8, 0.48, 0);
    addBoxMesh(g, m.trim, 0.68, 0.14, 22.2, sx * 12.8, 1.0, 0);
  }
  addBoxMesh(g, m.stoneBase, 26.2, 0.95, 0.55, 0, 0.48, -11);

  // Small Tuscan stone Wayside Chapel with bell-gable
  addBoxMesh(g, m.plasters[3], 7.4, 5.4, 8.6, 0, 2.7, -4.2, true);
  addBoxMesh(g, m.stoneBase, 7.66, 1.0, 8.86, 0, 0.5, -4.2);
  addBoxMesh(g, m.trim, 7.82, 0.18, 9.0, 0, 5.38, -4.2);
  const cRoof = new THREE.Mesh(makeGableRoof(8.4, 9.6, 2.5), m.roofMats[1]);
  cRoof.position.set(0, 5.42, -4.2);
  cRoof.castShadow = true;
  g.add(cRoof);
  // Bell-cote finial
  addBoxMesh(g, m.trim, 1.4, 1.5, 0.45, 0, 6.2, 0.2);
  const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.34, 0.52, 10), m.brassMat);
  bell.position.set(0, 6.25, 0.2);
  g.add(bell);
  addDetailedPortal(g, m, 2.0, 2.6, 0.12, 0, 0);
  addDetailedWindow(g, m, -4.2, 2.8, -4.2, -HALF_PI, true, false);
  addDetailedWindow(g, m, 4.2, 2.8, -4.2, HALF_PI, true, false);

  // Tranquil reflection well & cypress garden
  const well = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.3, 0.72, 10), m.stoneBase);
  well.position.set(0, 0.36, 4.8);
  g.add(well);
  const wTop = new THREE.Mesh(new THREE.CircleGeometry(0.95, 16), m.water);
  wTop.rotation.x = -HALF_PI;
  wTop.position.set(0, 0.73, 4.8);
  g.add(wTop);
  addOrnateBench(g, m, -6.2, 4.8, HALF_PI);
  addOrnateBench(g, m, 6.2, 4.8, -HALF_PI);
  addGardenLamp(g, m, -3.2, 1.8, dynamic);
  addGardenLamp(g, m, 3.2, 1.8, dynamic);

  const treeParts = { trunk: [], leaves: [], lemons: [], cypress: [] };
  for (const [tx, tz] of [[-9.6, -7.2], [9.6, -7.2], [-9.6, 7.6], [9.6, 7.6], [-4.8, -9.2], [4.8, -9.2]]) {
    buildOrganicCypressParts(treeParts.cypress, treeParts.trunk, tx, tz, 0.9 + rng() * 0.2, tx * 0.3);
  }
  flushTreeParts(g, m, treeParts, m.oliveLeaf);
  colliders.boxes.push({ x: cx, z: cz - 4.2, hw: 4.0, hd: 4.5, minY: 0, maxY: 8 });
  colliders.circles.push({ x: cx, z: cz + 4.8, r: 1.3 });

  activities.push({
    id: 'pilgrims-cloister',
    x: cx,
    z: cz + 2.8,
    radius: 5.0,
    text: 'Rest at the Pilgrims Cloister shrine',
    type: 'cloister',
  });
}

/* ------------------------------------------------------------------ */
/* 8. Outer Dry-Stone Field Walls & Wildflower Meadow Tufts           */
/* ------------------------------------------------------------------ */

function addOuterWildflowerAndStoneWalls(root, m, rng) {
  const flowerColors = [0xf0d669, 0xe87d5f, 0xeee8d6, 0xb886c9, 0xd8a84a];
  const flowerGeos = [];
  const wallGeos = [];

  const railPts = [];
  for (let i = 0; i < RAILWAY_LOOP_WAYPOINTS.length; i++) {
    const a = RAILWAY_LOOP_WAYPOINTS[i];
    const b = RAILWAY_LOOP_WAYPOINTS[(i + 1) % RAILWAY_LOOP_WAYPOINTS.length];
    for (let s = 0; s < 16; s++) {
      const t = s / 16;
      railPts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  const nearRail = (x, z, minD) => {
    for (const [rx, rz] of railPts) {
      if ((rx - x) * (rx - x) + (rz - z) * (rz - z) < minD * minD) return true;
    }
    return false;
  };
  const nearEstate = (x, z, pad) => {
    for (const e of COUNTRYSIDE_ESTATES) {
      if (Math.abs(x - e.x) < e.hw + pad && Math.abs(z - e.z) < e.hd + pad) return true;
    }
    return false;
  };

  // Scatter colorful meadow wildflower clusters across empty outer green lawns
  for (let i = 0; i < 240; i++) {
    const fx = (rng() - 0.5) * 620;
    const fz = (rng() - 0.5) * 520;
    if (!isOutsideWalledCity(fx, fz, 2, 2, 5)) continue;
    if (isInLinkedRiver(fx, fz, 4.5)) continue;
    if (nearRail(fx, fz, 6.5)) continue;
    if (nearEstate(fx, fz, 2.0)) continue;
    if (distanceToOutskirtCluster(fx, fz) < 16) continue;
    const col = new THREE.Color(flowerColors[i % flowerColors.length]);
    for (let b = 0; b < 3; b++) {
      const tuft = new THREE.IcosahedronGeometry(0.18 + rng() * 0.14, 0);
      tuft.scale(1.2, 0.75, 1.2);
      tuft.translate(fx + (rng() - 0.5) * 1.4, 0.14, fz + (rng() - 0.5) * 1.4);
      const count = tuft.attributes.position.count;
      const arr = new Float32Array(count * 3);
      for (let k = 0; k < count; k++) {
        arr[k * 3] = col.r;
        arr[k * 3 + 1] = col.g;
        arr[k * 3 + 2] = col.b;
      }
      tuft.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      flowerGeos.push(tuft);
    }
  }

  // Low picturesque Tuscan dry-stone field wall segments defining country lanes
  const wallSegs = [
    [-168, 128, 18, 0.08],
    [-186, 152, 16, -0.22],
    [134, 134, 14, -0.05],
    [186, 48, 14, HALF_PI + 0.1],
    [194, -52, 16, HALF_PI - 0.14],
    [-186, -68, 14, HALF_PI + 0.16],
    [-68, -228, 18, 0.04],
    [16, -214, 16, -0.06],
  ];
  for (const [wx, wz, len, rot] of wallSegs) {
    if (isInLinkedRiver(wx, wz, 5) || nearRail(wx, wz, 7)) continue;
    const wg = new THREE.BoxGeometry(len, 0.72, 0.54);
    wg.rotateY(rot);
    wg.translate(wx, 0.36, wz);
    wallGeos.push(wg);
  }

  if (flowerGeos.length) {
    const fm = mergeSafe(flowerGeos, false);
    if (fm) {
      const mesh = new THREE.Mesh(
        fm,
        new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }),
      );
      root.add(mesh);
    }
  }
  if (wallGeos.length) {
    const wm = mergeSafe(wallGeos, false);
    if (wm) {
      const mesh = new THREE.Mesh(wm, m.stoneBase);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      root.add(mesh);
    }
  }
}

/* ------------------------------------------------------------------ */
/* Reusable architectural & organic helpers                           */
/* ------------------------------------------------------------------ */

function addBoxMesh(parent, mat, w, h, d, x, y, z = 0, cast = false, receive = true) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  parent.add(mesh);
  return mesh;
}

function addSphereMesh(parent, mat, r, x, y, z) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), mat);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function addDetailedPortal(parent, m, width, height, facePos, rotY = 0, along = 0) {
  const pg = new THREE.Group();
  if (Math.abs(rotY) > 0.5) {
    pg.position.set(facePos, 0, along);
  } else {
    pg.position.set(along, 0, facePos);
  }
  pg.rotation.y = rotY;
  // Two-step stoop
  addBoxMesh(pg, m.stoneBase, width + 0.9, 0.12, 0.78, 0, 0.06, 0.36);
  addBoxMesh(pg, m.stoneBase, width + 0.65, 0.12, 0.52, 0, 0.18, 0.22);
  // Double-leaf raised-panel walnut door
  const leafW = (width - 0.14) / 2;
  for (const side of [-1, 1]) {
    addBoxMesh(pg, m.doorPanel, leafW, height - 0.48, 0.12, side * (leafW / 2 + 0.02), 0.24 + (height - 0.48) / 2, 0.06);
    addBoxMesh(pg, m.brassMat, 0.04, 0.22, 0.06, side * 0.14, 1.24, 0.14);
    addBoxMesh(pg, m.brassMat, leafW - 0.12, 0.14, 0.02, side * (leafW / 2 + 0.02), 0.34, 0.13);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.014, 6, 12), m.brassMat);
    ring.position.set(side * (leafW * 0.52), 1.56, 0.145);
    pg.add(ring);
  }
  addBoxMesh(pg, m.mullionMat, 0.05, height - 0.48, 0.08, 0, 0.24 + (height - 0.48) / 2, 0.11);
  // Transom light & bar
  addBoxMesh(pg, m.trim, width + 0.14, 0.1, 0.24, 0, height - 0.22, 0.08);
  addBoxMesh(pg, m.windowPaneLit, width - 0.12, 0.32, 0.06, 0, height, 0.06);
  // Pilasters, cornice & keystone
  for (const side of [-1, 1]) {
    addBoxMesh(pg, m.trim, 0.22, height + 0.18, 0.24, side * (width / 2 + 0.08), (height + 0.18) / 2 + 0.12, 0.08);
  }
  addBoxMesh(pg, m.trim, width + 0.62, 0.18, 0.34, 0, height + 0.26, 0.10);
  addBoxMesh(pg, m.trim, 0.28, 0.26, 0.38, 0, height + 0.22, 0.12);
  parent.add(pg);
}

function addDetailedWindow(parent, m, x, y, z, rotY, lit, withShutters) {
  const wg = new THREE.Group();
  wg.position.set(x, y, z);
  wg.rotation.y = rotY;
  addBoxMesh(wg, lit ? m.windowPaneLit : m.windowPane, 1.0, 1.38, 0.05, 0, 0, 0);
  addBoxMesh(wg, m.mullionMat, 0.045, 1.38, 0.08, 0, 0, 0.024);
  for (const my of [0.22, -0.24]) {
    addBoxMesh(wg, m.mullionMat, 1.02, 0.04, 0.08, 0, my, 0.024);
  }
  for (const sx of [-0.56, 0.56]) {
    addBoxMesh(wg, m.trim, 0.13, 1.62, 0.16, sx, 0, 0.035);
  }
  addBoxMesh(wg, m.trim, 1.34, 0.1, 0.24, 0, -0.76, 0.06);
  addBoxMesh(wg, m.trim, 1.34, 0.12, 0.24, 0, 0.78, 0.06);
  addBoxMesh(wg, m.trim, 0.2, 0.2, 0.27, 0, 0.75, 0.075);
  if (withShutters) {
    for (const side of [-1, 1]) {
      const sh = new THREE.Mesh(new THREE.BoxGeometry(0.38, 1.4, 0.04), m.shutter);
      sh.position.set(side * 0.82, 0, 0.08);
      sh.rotation.y = side * 0.2;
      wg.add(sh);
    }
  }
  parent.add(wg);
}

function addGardenLamp(parent, m, x, z, dynamic, baseY = 0) {
  const lg = new THREE.Group();
  lg.position.set(x, baseY, z);
  addBoxMesh(lg, m.stoneBase, 0.44, 0.22, 0.44, 0, 0.11, 0);
  addBoxMesh(lg, m.trim, 0.36, 0.08, 0.36, 0, 0.26, 0);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.095, 2.75, 8), m.iron);
  post.position.y = 1.66;
  lg.add(post);
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.11, 0.38, 6), m.lampGlow);
  glass.position.y = 3.22;
  lg.add(glass);
  const hood = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.24, 6), m.iron);
  hood.position.y = 3.52;
  lg.add(hood);
  addSphereMesh(lg, m.brassMat, 0.045, 0, 3.68, 0);
  parent.add(lg);
  if (dynamic && dynamic.lights.length < 12) {
    const pt = new THREE.PointLight(0xffb466, 1.2, 13, 1.8);
    pt.position.set(x, baseY + 3.22, z);
    parent.add(pt);
    dynamic.lights.push({ light: pt, base: 1.8, phase: x * 0.1 });
  }
}

function addOrnateBench(parent, m, x, z, rotY = 0, baseY = 0) {
  const bg = new THREE.Group();
  bg.position.set(x, baseY, z);
  bg.rotation.y = rotY;
  for (const sz of [-0.15, 0, 0.15]) {
    addBoxMesh(bg, m.wood, 1.68, 0.055, 0.12, 0, 0.45, sz);
  }
  addBoxMesh(bg, m.wood, 1.68, 0.12, 0.05, 0, 0.72, -0.2);
  addBoxMesh(bg, m.wood, 1.68, 0.12, 0.05, 0, 0.90, -0.22);
  for (const sx of [-0.72, 0.72]) {
    addBoxMesh(bg, m.iron, 0.06, 0.45, 0.45, sx, 0.225, 0);
    addBoxMesh(bg, m.iron, 0.06, 0.5, 0.06, sx, 0.68, -0.21);
    addSphereMesh(bg, m.brassMat, 0.032, sx, 0.62, 0.18);
  }
  parent.add(bg);
}

function addOliveOrCitrusTree(parts, x, z, s, trunkH, withLemons, rng, baseY = 0) {
  const tr = new THREE.CylinderGeometry(0.11 * s, 0.18 * s, trunkH, 7);
  tr.translate(x, baseY + trunkH * 0.5, z);
  parts.trunk.push(tr);
  const lobes = [
    [0, trunkH + 0.55 * s, 0, 0.88 * s, 0.82],
    [0.45 * s, trunkH + 0.35 * s, 0.32 * s, 0.62 * s, 0.78],
    [-0.44 * s, trunkH + 0.4 * s, -0.28 * s, 0.58 * s, 0.82],
  ];
  for (const [lx, ly, lz, lr, sy] of lobes) {
    const cg = new THREE.IcosahedronGeometry(lr, 1);
    cg.scale(1.06, sy, 1.06);
    cg.translate(x + lx, baseY + ly, z + lz);
    parts.leaves.push(cg);
  }
  if (withLemons) {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + rng() * 0.4;
      const lm = new THREE.SphereGeometry(0.095 * s, 6, 5);
      lm.translate(x + Math.cos(a) * 0.72 * s, baseY + trunkH + 0.44 * s + (rng() - 0.5) * 0.24, z + Math.sin(a) * 0.72 * s);
      parts.lemons.push(lm);
    }
  }
}

function flushTreeParts(parent, m, parts, leafMat) {
  if (parts.trunk.length) {
    const t = new THREE.Mesh(mergeSafe(parts.trunk, false), m.trunk);
    t.castShadow = true;
    parent.add(t);
  }
  if (parts.leaves.length) {
    const l = new THREE.Mesh(mergeSafe(parts.leaves, false), leafMat);
    l.castShadow = true;
    l.receiveShadow = true;
    parent.add(l);
  }
  if (parts.cypress.length) {
    const c = new THREE.Mesh(mergeSafe(parts.cypress, false), m.foliage);
    c.castShadow = true;
    c.receiveShadow = true;
    parent.add(c);
  }
  if (parts.lemons.length) {
    parent.add(new THREE.Mesh(mergeSafe(parts.lemons, false), m.lemon));
  }
}

function addGrazingHorse(parent, x, z, rotY, coatHex) {
  const hg = new THREE.Group();
  hg.position.set(x, 0, z);
  hg.rotation.y = rotY;
  const coatMat = new THREE.MeshStandardMaterial({ color: coatHex, roughness: 0.78 });
  const maneMat = new THREE.MeshStandardMaterial({ color: 0x1d1612, roughness: 0.9 });
  addBoxMesh(hg, coatMat, 0.76, 0.72, 1.72, 0, 1.24, 0, true);
  // Neck & sculpted head
  const neck = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.92, 0.46), coatMat);
  neck.position.set(0, 1.66, 0.82);
  neck.rotation.x = 0.56;
  hg.add(neck);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.34, 0.68), coatMat);
  head.position.set(0, 1.94, 1.24);
  head.rotation.x = 0.45;
  hg.add(head);
  // Mane & flowing tail
  const mane = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.72, 0.16), maneMat);
  mane.position.set(0, 1.82, 0.68);
  mane.rotation.x = 0.56;
  hg.add(mane);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.78, 0.18), maneMat);
  tail.position.set(0, 1.05, -0.92);
  tail.rotation.x = 0.25;
  hg.add(tail);
  for (const sx of [-0.26, 0.26]) {
    for (const sz of [-0.66, 0.66]) {
      addBoxMesh(hg, coatMat, 0.16, 0.92, 0.16, sx, 0.46, sz, true);
    }
  }
  parent.add(hg);
}
