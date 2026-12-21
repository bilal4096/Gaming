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
import { isClearOfAllOccupied } from './frontierRules.js';

const HALF_PI = Math.PI / 2;

/**
 * Populates the remaining wide-open regions across the full 860×780m Crestfall
 * survey map with 6 Renaissance frontier districts plus an instanced whole-map
 * woodland, boulder, and wildflower belt (minimal draw calls, zero extra PointLights).
 */
export function buildFrontierEnhancement(world, materials, textures, colliders, activities = []) {
  const rng = mulberry32(0xf70e1129);
  const root = new THREE.Group();
  root.name = 'frontier-enhancement';
  world.add(root);

  const dynamic = {
    armillaryOuter: null,
    armillaryInner: null,
    banners: [],
    beaconFlame: null,
    beaconOuter: null,
  };

  const gravelMat = new THREE.MeshStandardMaterial({
    map: textures.dirt,
    normalMap: textures.dirtNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    color: 0xcab895,
    roughness: 0.96,
  });

  const soilMat = new THREE.MeshStandardMaterial({
    map: textures.dirt,
    normalMap: textures.dirtNormal,
    normalScale: new THREE.Vector2(0.65, 0.65),
    color: 0x766146,
    roughness: 0.98,
  });

  const travertineMat = new THREE.MeshStandardMaterial({
    map: textures.plaster,
    normalMap: textures.plasterNormal,
    normalScale: new THREE.Vector2(0.28, 0.28),
    color: 0xd8cab0,
    roughness: 0.90,
  });

  const arenaSandMat = new THREE.MeshStandardMaterial({
    map: textures.dirt,
    normalMap: textures.dirtNormal,
    normalScale: new THREE.Vector2(0.35, 0.35),
    color: 0xcfae7c,
    roughness: 0.96,
  });

  const roofA = materials.roofMats?.[0] ?? new THREE.MeshStandardMaterial({ color: 0xb05a39, roughness: 0.85 });
  const roofB = materials.roofMats?.[1] ?? roofA;

  const lavenderMat = new THREE.MeshStandardMaterial({
    color: 0x8265b2,
    roughness: 0.93,
  });

  const lavenderDarkMat = new THREE.MeshStandardMaterial({
    color: 0x624991,
    roughness: 0.95,
  });

  const lavLeafMat = new THREE.MeshStandardMaterial({
    color: 0x4f6342,
    roughness: 0.94,
  });

  const crimsonBannerMat = new THREE.MeshStandardMaterial({
    color: 0x9b272a,
    roughness: 0.80,
    side: THREE.DoubleSide,
  });

  const goldBannerMat = new THREE.MeshStandardMaterial({
    color: 0xd9ab48,
    roughness: 0.45,
    metalness: 0.35,
    side: THREE.DoubleSide,
  });

  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x2c7a86,
    roughness: 0.08,
    metalness: 0.28,
    envMapIntensity: 1.5,
  });

  const sheepWoolMat = new THREE.MeshStandardMaterial({
    color: 0xeae1cf,
    roughness: 0.96,
  });

  const hayMat = new THREE.MeshStandardMaterial({
    color: 0xcfa955,
    roughness: 0.95,
  });

  const flameCoreMat = new THREE.MeshStandardMaterial({
    color: 0xfff0b0,
    emissive: 0xffb347,
    emissiveIntensity: 3.0,
    roughness: 0.3,
  });

  const flameOuterMat = new THREE.MeshStandardMaterial({
    color: 0xd94e1f,
    emissive: 0xff5a1f,
    emissiveIntensity: 1.8,
    roughness: 0.5,
    transparent: true,
    opacity: 0.82,
  });

  const pineLeafMat = new THREE.MeshStandardMaterial({
    color: 0x446836,
    roughness: 0.88,
  });

  const instLeafMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.90,
  });

  const masonryMat = materials.ashlar ?? materials.stoneBase;

  const m = {
    ...materials,
    gravel: gravelMat,
    soil: soilMat,
    travertine: travertineMat,
    arenaSand: arenaSandMat,
    terracottaRoof: roofA,
    terracottaRoofAlt: roofB,
    masonry: masonryMat,
    lavender: lavenderMat,
    lavenderDark: lavenderDarkMat,
    lavLeaf: lavLeafMat,
    crimson: crimsonBannerMat,
    goldCloth: goldBannerMat,
    water: waterMat,
    wool: sheepWoolMat,
    hay: hayMat,
    flameCore: flameCoreMat,
    flameOuter: flameOuterMat,
    pineLeaf: pineLeafMat,
    instLeaf: instLeafMat,
    brassMat: materials.brass ?? materials.gold,
    mullionMat: materials.mullion ?? materials.iron,
  };

  addSanLorenzoArena(root, m, colliders, dynamic, activities);
  addBelvedereManor(root, m, colliders, dynamic, activities, rng);
  addHighlandBastion(root, m, colliders, dynamic, activities, rng);
  addLavenderFarm(root, m, colliders, dynamic, activities, rng);
  addSolsticeObservatory(root, m, colliders, dynamic, activities, rng);
  addShepherdsHamlet(root, m, colliders, dynamic, activities, rng);
  addWholeMapInstancedWoodland(root, m, rng);

  return {
    root,
    update(t) {
      if (dynamic.armillaryOuter) dynamic.armillaryOuter.rotation.y = t * 0.28;
      if (dynamic.armillaryInner) {
        dynamic.armillaryInner.rotation.x = t * 0.42;
        dynamic.armillaryInner.rotation.z = t * 0.18;
      }
      for (let i = 0; i < dynamic.banners.length; i++) {
        const b = dynamic.banners[i];
        b.rotation.y = b.userData.baseRot + Math.sin(t * 2.2 + i * 1.1) * 0.12;
      }
      if (dynamic.beaconFlame) {
        const pulse = 1 + Math.sin(t * 7.8) * 0.11;
        dynamic.beaconFlame.scale.set(1, pulse, 1);
        dynamic.beaconFlame.material.emissiveIntensity = 2.6 + Math.sin(t * 6.5) * 0.5;
      }
      if (dynamic.beaconOuter) {
        const pulse2 = 1 + Math.cos(t * 6.3) * 0.14;
        dynamic.beaconOuter.scale.set(pulse2, 1 + Math.sin(t * 9.2) * 0.16, pulse2);
      }
    },
  };
}

/* ------------------------------------------------------------------ */
/* 1. San Lorenzo Tournament Arena (South-Central: 16, 302)           */
/* ------------------------------------------------------------------ */

function addSanLorenzoArena(root, m, colliders, dynamic, activities) {
  const cx = 16;
  const cz = 302;
  const g = new THREE.Group();
  g.name = 'san-lorenzo-arena';
  g.position.set(cx, 0, cz);
  root.add(g);

  // Outer stone apron + oval sandy jousting floor
  const apron = new THREE.Mesh(new THREE.CylinderGeometry(24.6, 25.0, 0.12, 36), m.gravel);
  apron.scale.set(1.25, 1, 0.90);
  apron.position.y = 0.06;
  apron.receiveShadow = true;
  g.add(apron);

  const sand = new THREE.Mesh(new THREE.CylinderGeometry(19.4, 19.4, 0.18, 36), m.arenaSand);
  sand.scale.set(1.24, 1, 0.90);
  sand.position.y = 0.09;
  sand.receiveShadow = true;
  g.add(sand);

  // Continuous elliptical tiered seating + connected perimeter arcade wall (open W/E gates)
  const stoneParts = [];
  const trimParts = [];
  const segs = 36;
  const rx = 25.0;
  const rz = 18.2;

  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const am = (a0 + a1) * 0.5;
    if (Math.abs(Math.sin(am)) < 0.22) continue;

    const x0 = Math.cos(a0) * rx;
    const z0 = Math.sin(a0) * rz;
    const x1 = Math.cos(a1) * rx;
    const z1 = Math.sin(a1) * rz;
    const mx = (x0 + x1) * 0.5;
    const mz = (z0 + z1) * 0.5;
    const segLen = Math.hypot(x1 - x0, z1 - z0) + 0.16;
    const angle = Math.atan2(x1 - x0, z1 - z0) - HALF_PI;

    // Lower seating tier
    const tier1 = new THREE.BoxGeometry(segLen * 0.94, 0.95, 1.55);
    tier1.rotateY(angle);
    tier1.translate(mx * 0.90, 0.52, mz * 0.90);
    stoneParts.push(tier1);

    // Upper seating tier
    const tier2 = new THREE.BoxGeometry(segLen * 0.98, 1.75, 1.65);
    tier2.rotateY(angle);
    tier2.translate(mx * 0.97, 0.92, mz * 0.97);
    stoneParts.push(tier2);

    // Continuous outer parapet wall & cornice cap connecting piers seamlessly
    const outerWall = new THREE.BoxGeometry(segLen, 3.05, 0.65);
    outerWall.rotateY(angle);
    outerWall.translate(mx * 1.03, 1.58, mz * 1.03);
    stoneParts.push(outerWall);

    const railCap = new THREE.BoxGeometry(segLen + 0.08, 0.26, 0.92);
    railCap.rotateY(angle);
    railCap.translate(mx * 1.03, 3.22, mz * 1.03);
    trimParts.push(railCap);

    // Continuous top gallery beam every segment for clean unified silhouette
    if (i % 2 === 0) {
      const pier = new THREE.BoxGeometry(0.78, 4.35, 0.88);
      pier.rotateY(angle);
      pier.translate(x0 * 1.03, 2.22, z0 * 1.03);
      trimParts.push(pier);
      const finial = new THREE.BoxGeometry(0.96, 0.22, 1.04);
      finial.rotateY(angle);
      finial.translate(x0 * 1.03, 4.46, z0 * 1.03);
      trimParts.push(finial);
    }
  }
  addMerged(g, stoneParts, m.masonry, true);
  addMerged(g, trimParts, m.trim, true);

  // North Royal Viewing Pavilion with crimson awning & flag masts
  addBox(g, m.masonry, 11.8, 2.6, 5.4, 0, 1.3, -18.5, true);
  addBox(g, m.trim, 12.2, 0.22, 5.8, 0, 2.68, -18.5);
  for (const sx of [-4.8, -1.6, 1.6, 4.8]) {
    addBox(g, m.trim, 0.42, 3.5, 0.42, sx, 4.45, -16.4);
  }
  const canopy = new THREE.Mesh(makeHipRoof(12.6, 6.4, 2.1), m.crimson);
  canopy.position.set(0, 6.2, -18.2);
  canopy.castShadow = true;
  g.add(canopy);
  addSphere(g, m.brassMat, 0.24, 0, 8.4, -18.2);

  // Central wooden jousting tilt barrier with crimson/gold heraldic shields & end posts
  addBox(g, m.wood, 22.0, 1.15, 0.26, 0, 0.65, 0, true);
  addBox(g, m.trim, 22.4, 0.14, 0.42, 0, 1.28, 0);
  for (const px of [-11.0, 0, 11.0]) {
    addBox(g, m.wood, 0.36, 1.65, 0.36, px, 0.85, 0);
    addSphere(g, m.brassMat, 0.16, px, 1.78, 0);
  }
  for (const bx of [-7.5, -2.5, 2.5, 7.5]) {
    addBox(g, bx % 5 === 0 ? m.crimson : m.goldCloth, 1.3, 0.85, 0.34, bx, 0.72, 0);
  }

  // Tall fluttering tournament pennants flanking the Royal Pavilion and gates
  for (const [fx, fz, col] of [
    [-12, -16, m.crimson], [12, -16, m.goldCloth],
    [-25.5, -4.6, m.crimson], [-25.5, 4.6, m.crimson],
    [25.5, -4.6, m.goldCloth], [25.5, 4.6, m.goldCloth],
  ]) {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.13, 8.6, 8), m.wood);
    mast.position.set(fx, 4.3, fz);
    g.add(mast);
    addSphere(g, m.brassMat, 0.16, fx, 8.75, fz);
    const flag = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.9, 0.06), col);
    flag.position.set(fx + 1.3, 7.8, fz);
    flag.userData = { baseRot: 0 };
    g.add(flag);
    dynamic.banners.push(flag);
  }

  colliders.boxes.push({ x: cx, z: cz - 18.5, hw: 6, hd: 3, minY: 0, maxY: 8 });
  activities.push({
    id: 'san-lorenzo-arena',
    x: cx,
    z: cz + 6,
    radius: 7,
    text: 'Enter the San Lorenzo Tournament Arena',
    type: 'arena',
  });
}

/* ------------------------------------------------------------------ */
/* 2. Belvedere Vineyard Manor (Far North: -32, -324)                 */
/* ------------------------------------------------------------------ */

function addBelvedereManor(root, m, colliders, dynamic, activities, rng) {
  const cx = -32;
  const cz = -324;
  const g = new THREE.Group();
  g.name = 'belvedere-manor';
  g.position.set(cx, 0, cz);
  root.add(g);

  // Warm gravel estate terrace with hollow travertine perimeter kerb & axial walkways
  addBox(g, m.gravel, 46, 0.42, 30, 0, 0.21, 0);
  for (const [kx, kz, kw, kd] of [
    [0, -15.2, 46.8, 0.55], [0, 15.2, 46.8, 0.55],
    [-23.15, 0, 0.55, 30.0], [23.15, 0, 0.55, 30.0],
  ]) {
    addBox(g, m.trim, kw, 0.52, kd, kx, 0.26, kz);
  }
  addBox(g, m.travertine, 4.8, 0.08, 20, 0, 0.44, 4.2);
  addBox(g, m.travertine, 32, 0.08, 3.6, 0, 0.44, 1.0);

  // Noble Tuscan Renaissance Villa Manor along north edge
  const vw = 18.5;
  const vd = 10.2;
  const vh = 8.4;
  const vz = -6.5;
  addBox(g, m.plasters[1], vw, vh, vd, 0, 0.48 + vh / 2, vz, true);
  addBox(g, m.masonry, vw + 0.34, 1.35, vd + 0.34, 0, 1.12, vz);
  addBox(g, m.trim, vw + 0.48, 0.2, vd + 0.48, 0, 0.48 + vh * 0.52, vz);
  addBox(g, m.trim, vw + 0.58, 0.28, vd + 0.58, 0, 0.48 + vh - 0.1, vz);

  // Corner stone quoins
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBox(g, m.trim, 0.55, vh, 0.55, sx * (vw / 2 + 0.02), 0.48 + vh / 2, vz + sz * (vd / 2 + 0.02));
    }
  }

  const roof = new THREE.Mesh(makeHipRoof(vw + 1.9, vd + 1.9, 3.3), m.terracottaRoof);
  roof.position.set(0, 0.48 + vh, vz);
  roof.castShadow = true;
  roof.receiveShadow = true;
  g.add(roof);

  // Central roof cupola & twin stone chimneys
  addBox(g, m.trim, 3.2, 2.0, 3.2, 0, 0.48 + vh + 3.4, vz, true);
  const cupRoof = new THREE.Mesh(makeHipRoof(3.8, 3.8, 1.5), m.terracottaRoof);
  cupRoof.position.set(0, 0.48 + vh + 4.4, vz);
  g.add(cupRoof);
  addSphere(g, m.brassMat, 0.18, 0, 0.48 + vh + 6.0, vz);
  for (const chx of [-6.2, 6.2]) {
    addBox(g, m.masonry, 0.72, 3.0, 0.72, chx, 0.48 + vh + 2.4, vz - 1.2);
    addBox(g, m.trim, 0.94, 0.16, 0.94, chx, 0.48 + vh + 3.95, vz - 1.2);
  }

  // Front ground loggia colonnade + double portal + shuttered windows
  for (let i = -3; i <= 3; i++) {
    const px = i * 2.6;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.23, 3.5, 10), m.trim);
    col.position.set(px, 2.27, vz + vd / 2 + 1.9);
    g.add(col);
  }
  addBox(g, m.trim, 16.8, 0.34, 2.4, 0, 4.14, vz + vd / 2 + 1.0);
  addBox(g, m.wood, 16.4, 0.18, 2.2, 0, 3.94, vz + vd / 2 + 1.0);

  addPortal(g, m, 2.6, 3.0, 0.48, vz + vd / 2 + 0.08, 0);
  for (const wx of [-6.2, -3.1, 3.1, 6.2]) {
    addWindow(g, m, wx, 6.3, vz + vd / 2 + 0.08, 0, Math.abs(wx) > 4);
    addWindow(g, m, wx, 6.3, vz - vd / 2 - 0.08, Math.PI, false);
  }

  // Sculpted organic lavender parterre beds inside stone kerbs (no flat purple slabs!)
  const lavLeafParts = [];
  const lavLightParts = [];
  const lavDarkParts = [];
  for (const sx of [-1, 1]) {
    const bx = sx * 12.0;
    const bz = 6.4;
    // Hollow stone planter kerb
    for (const [ox, oz, w, d] of [
      [0, -2.35, 9.2, 0.35], [0, 2.35, 9.2, 0.35],
      [-4.42, 0, 0.35, 4.4], [4.42, 0, 0.35, 4.4],
    ]) {
      addBox(g, m.trim, w, 0.42, d, bx + ox, 0.62, bz + oz);
    }
    addBox(g, m.soil, 8.5, 0.24, 4.4, bx, 0.52, bz);
    for (let r = -1; r <= 1; r++) {
      for (let lx = -3.6; lx <= 3.6; lx += 0.9) {
        const px = bx + lx;
        const pz = bz + r * 1.25;
        const base = new THREE.SphereGeometry(0.42, 7, 5);
        base.scale(1.15, 0.55, 0.92);
        base.translate(px, 0.72, pz);
        lavLeafParts.push(base);

        const bloom = new THREE.SphereGeometry(0.36 + rng() * 0.08, 7, 5);
        bloom.scale(1.18, 0.68, 0.88);
        bloom.translate(px + (rng() - 0.5) * 0.12, 0.96 + rng() * 0.08, pz + (rng() - 0.5) * 0.1);
        if ((r + Math.round(lx * 2)) % 2 === 0) lavLightParts.push(bloom);
        else lavDarkParts.push(bloom);
      }
    }
  }
  addMerged(g, lavLeafParts, m.lavLeaf, false);
  addMerged(g, lavLightParts, m.lavender, false);
  addMerged(g, lavDarkParts, m.lavenderDark, false);

  // Hollow marble reflection pool
  for (const [bx, bz, bw, bd] of [
    [0, 3.8, 8.6, 0.5], [0, 9.0, 8.6, 0.5], [-4.05, 6.4, 0.5, 5.2], [4.05, 6.4, 0.5, 5.2],
  ]) {
    addBox(g, m.trim, bw, 0.42, bd, bx, 0.64, bz);
  }
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 4.7), m.water);
  pool.rotation.x = -HALF_PI;
  pool.position.set(0, 0.72, 6.4);
  g.add(pool);

  // Cypress avenue framing the overlook
  const cyL = [];
  const cyT = [];
  for (let i = 0; i < 4; i++) {
    buildOrganicCypressParts(cyL, cyT, -19.5, -10 + i * 7.2, 0.9 + rng() * 0.2, i * 1.4);
    buildOrganicCypressParts(cyL, cyT, 19.5, -10 + i * 7.2, 0.9 + rng() * 0.2, i * 1.9 + 3);
  }
  addMerged(g, cyL, m.foliage, true);
  addMerged(g, cyT, m.trunk, false);

  colliders.boxes.push({ x: cx, z: cz + vz, hw: vw / 2 + 0.4, hd: vd / 2 + 0.4, minY: 0, maxY: 13 });
  activities.push({
    id: 'belvedere-manor',
    x: cx,
    z: cz + 11,
    radius: 6,
    text: 'Overlook the Citadel from Belvedere Manor',
    type: 'manor',
  });
}

/* ------------------------------------------------------------------ */
/* 3. Highland Bastion Watchtower (NE: 312, -268)                     */
/* ------------------------------------------------------------------ */

function addHighlandBastion(root, m, colliders, dynamic, activities, rng) {
  const cx = 312;
  const cz = -268;
  const g = new THREE.Group();
  g.name = 'highland-bastion';
  g.position.set(cx, 0, cz);
  root.add(g);

  // Fortified gravel courtyard pad + battlemented curtain walls
  addBox(g, m.gravel, 32, 0.14, 26, 0, 0.07, 0);
  addBox(g, m.masonry, 32.6, 3.6, 1.3, 0, 1.8, -12.8, true);
  for (const sx of [-1, 1]) {
    addBox(g, m.masonry, 1.3, 3.6, 26.2, sx * 15.8, 1.8, 0, true);
    addBox(g, m.masonry, 12.6, 3.6, 1.3, sx * 9.8, 1.8, 12.8, true);
  }
  // Crenellations merged
  const merlons = [];
  for (let x = -15; x <= 15; x += 3.0) {
    const ml = new THREE.BoxGeometry(1.4, 0.9, 1.45);
    ml.translate(x, 4.05, -12.8);
    merlons.push(ml);
    if (Math.abs(x) > 4.2) {
      const ms = new THREE.BoxGeometry(1.4, 0.9, 1.45);
      ms.translate(x, 4.05, 12.8);
      merlons.push(ms);
    }
  }
  addMerged(g, merlons, m.trim, false);

  // Commanding Florentine stone keep watchtower with corner buttresses, machicolations & crenellations
  const tx = -4.5;
  const tz = -4.2;
  addBox(g, m.masonry, 9.6, 16.5, 9.6, tx, 8.25, tz, true);
  // Corner stone buttress pilasters + horizontal string courses
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBox(g, m.trim, 0.95, 16.8, 0.95, tx + sx * 4.55, 8.4, tz + sz * 4.55);
    }
  }
  addBox(g, m.trim, 10.3, 0.34, 10.3, tx, 5.4, tz);
  addBox(g, m.trim, 10.3, 0.34, 10.3, tx, 11.2, tz);
  addBox(g, m.trim, 11.0, 0.65, 11.0, tx, 16.45, tz);
  addBox(g, m.masonry, 10.6, 1.35, 10.6, tx, 17.4, tz);

  // Watchtower crown crenellations
  const tMerlons = [];
  for (const d of [-4.6, -1.6, 1.6, 4.6]) {
    for (const s of [-4.65, 4.65]) {
      const m1 = new THREE.BoxGeometry(1.25, 0.9, 0.95);
      m1.translate(tx + d, 18.5, tz + s);
      tMerlons.push(m1);
      if (Math.abs(d) < 4.5) {
        const m2 = new THREE.BoxGeometry(0.95, 0.9, 1.25);
        m2.translate(tx + s, 18.5, tz + d);
        tMerlons.push(m2);
      }
    }
  }
  addMerged(g, tMerlons, m.trim, true);

  // Iron tripod fire brazier with layered animated beacon flame
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.5, 0.16), m.iron);
    leg.position.set(tx + Math.cos(a) * 0.72, 18.8, tz + Math.sin(a) * 0.72);
    leg.rotation.z = Math.cos(a) * 0.25;
    leg.rotation.x = -Math.sin(a) * 0.25;
    g.add(leg);
  }
  const brazier = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 0.62, 0.72, 12), m.iron);
  brazier.position.set(tx, 19.35, tz);
  g.add(brazier);
  const flameOuter = new THREE.Mesh(new THREE.ConeGeometry(0.86, 2.25, 10), m.flameOuter);
  flameOuter.position.set(tx, 20.45, tz);
  g.add(flameOuter);
  const flameCore = new THREE.Mesh(new THREE.ConeGeometry(0.48, 1.45, 8), m.flameCore);
  flameCore.position.set(tx, 20.2, tz);
  g.add(flameCore);
  dynamic.beaconFlame = flameCore;
  dynamic.beaconOuter = flameOuter;

  // Keep arched entrance & lit embrasure windows
  addPortal(g, m, 2.1, 2.8, 0.14, tz + 4.86, tx);
  addWindow(g, m, tx, 13.5, tz + 4.86, 0, true);
  addWindow(g, m, tx, 8.2, tz + 4.86, 0, true);
  addWindow(g, m, tx + 4.86, 13.5, tz, HALF_PI, true);
  addWindow(g, m, tx - 4.86, 13.5, tz, -HALF_PI, true);

  // Fluttering crimson garrison banner
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 5.4, 8), m.wood);
  pole.position.set(tx + 3.9, 20.6, tz + 3.9);
  g.add(pole);
  const flag = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.1, 0.06), m.crimson);
  flag.position.set(tx + 5.3, 22.4, tz + 3.9);
  flag.userData = { baseRot: 0 };
  g.add(flag);
  dynamic.banners.push(flag);

  // Garrison supply shed with weathered Tuscan terracotta roof
  addBox(g, m.plasters[2], 10.2, 4.6, 6.2, 7.6, 2.3, -4.2, true);
  const sRoof = new THREE.Mesh(makeGableRoof(11.0, 7.2, 2.0), m.terracottaRoof);
  sRoof.position.set(7.6, 4.6, -4.2);
  sRoof.castShadow = true;
  g.add(sRoof);
  addPortal(g, m, 2.0, 2.4, 0.14, -1.04, 7.6);

  const cyL = [];
  const cyT = [];
  for (const [tx2, tz2] of [[-12.5, 8.2], [12.5, 8.2]]) {
    buildOrganicCypressParts(cyL, cyT, tx2, tz2, 0.85 + rng() * 0.2, tx2);
  }
  addMerged(g, cyL, m.foliage, true);
  addMerged(g, cyT, m.trunk, false);

  colliders.boxes.push({ x: cx - 4.5, z: cz - 4.2, hw: 5.1, hd: 5.1, minY: 0, maxY: 19 });
  activities.push({
    id: 'highland-bastion',
    x: cx,
    z: cz + 4,
    radius: 6,
    text: 'Survey Port Aurelia from Highland Bastion',
    type: 'bastion',
  });
}

/* ------------------------------------------------------------------ */
/* 4. San Michele Lavender & Apiaries Farm (Far West: -362, 36)       */
/* ------------------------------------------------------------------ */

function addLavenderFarm(root, m, colliders, dynamic, activities, rng) {
  const cx = -362;
  const cz = 36;
  const g = new THREE.Group();
  g.name = 'lavender-farm';
  g.position.set(cx, 0, cz);
  root.add(g);

  // Tilled warm Tuscan earth field (no stark white marble slab!) + small stone cottage apron
  addBox(g, m.soil, 42, 0.08, 42, 0, 0.04, 6.5);
  addBox(g, m.gravel, 26, 0.1, 14, 0, 0.05, -18.5);
  addBox(g, m.travertine, 4.0, 0.12, 36, 0, 0.06, 2.0);

  // Cozy Tuscan stone beekeeper cottage along north edge
  addBox(g, m.plasters[3], 11.4, 5.2, 8.2, 0, 2.6, -18.5, true);
  addBox(g, m.masonry, 11.7, 1.05, 8.5, 0, 0.525, -18.5);
  const cRoof = new THREE.Mesh(makeGableRoof(12.6, 9.4, 2.5), m.terracottaRoof);
  cRoof.position.set(0, 5.2, -18.5);
  cRoof.castShadow = true;
  g.add(cRoof);
  addBox(g, m.masonry, 0.65, 2.4, 0.65, 3.2, 7.2, -19.2);
  addPortal(g, m, 2.1, 2.4, 0.08, -14.32, 0);
  addWindow(g, m, -3.5, 3.0, -14.32, 0, true);
  addWindow(g, m, 3.5, 3.0, -14.32, 0, true);

  // 8 continuous lush billowing Tuscan lavender field rows over olive-green foliage bases
  const lavLeaf = [];
  const lavLight = [];
  const lavDark = [];
  for (let r = 0; r < 8; r++) {
    const lz = -8.0 + r * 4.4;
    for (let lx = -17.5; lx <= 17.5; lx += 1.05) {
      if (Math.abs(lx) < 2.4) continue;
      const base = new THREE.SphereGeometry(0.66, 7, 5);
      base.scale(1.18, 0.52, 0.96);
      base.translate(lx, 0.24, lz);
      lavLeaf.push(base);

      const bloom = new THREE.SphereGeometry(0.58 + rng() * 0.14, 7, 5);
      bloom.scale(1.22, 0.68, 0.92);
      bloom.translate(lx + (rng() - 0.5) * 0.18, 0.56 + rng() * 0.12, lz + (rng() - 0.5) * 0.14);
      if ((r + Math.round(lx)) % 2 === 0) lavLight.push(bloom);
      else lavDark.push(bloom);
    }
  }
  addMerged(g, lavLeaf, m.lavLeaf, false);
  addMerged(g, lavLight, m.lavender, false);
  addMerged(g, lavDark, m.lavenderDark, false);

  // 10 painted wooden beehive boxes neatly arranged along the north border
  const hives = [];
  for (let i = 0; i < 10; i++) {
    const hx = -14.5 + i * 3.2;
    if (Math.abs(hx) < 2.8) continue;
    const h = new THREE.BoxGeometry(0.86, 1.05, 0.78);
    h.translate(hx, 0.58, -11.4);
    hives.push(h);
  }
  addMerged(g, hives, m.goldCloth, false);

  // Sturdy split-rail cedar perimeter fencing with posts
  const fence = [];
  for (const fx of [-20.8, 20.8]) {
    for (const fy of [0.46, 0.92]) {
      const rail = new THREE.BoxGeometry(0.16, 0.14, 42);
      rail.translate(fx, fy, 6.5);
      fence.push(rail);
    }
    for (let fz = -14.5; fz <= 27.5; fz += 4.2) {
      const post = new THREE.BoxGeometry(0.24, 1.25, 0.24);
      post.translate(fx, 0.625, fz);
      fence.push(post);
    }
  }
  addMerged(g, fence, m.wood, false);

  colliders.boxes.push({ x: cx, z: cz - 18.5, hw: 6.0, hd: 4.5, minY: 0, maxY: 8 });
  activities.push({
    id: 'lavender-farm',
    x: cx,
    z: cz - 10,
    radius: 6,
    text: 'Walk the San Michele lavender fields',
    type: 'farm',
  });
}

/* ------------------------------------------------------------------ */
/* 5. Solstice Armillary Observatory Plaza (SE: 304, 274)             */
/* ------------------------------------------------------------------ */

function addSolsticeObservatory(root, m, colliders, dynamic, activities, rng) {
  const cx = 304;
  const cz = 274;
  const g = new THREE.Group();
  g.name = 'solstice-observatory';
  g.position.set(cx, 0, cz);
  root.add(g);

  // Stepped circular travertine sun-plaza with inlaid brass meridian cross
  const base1 = new THREE.Mesh(new THREE.CylinderGeometry(18.5, 19.2, 0.36, 36), m.masonry);
  base1.position.y = 0.18;
  base1.receiveShadow = true;
  g.add(base1);
  const base2 = new THREE.Mesh(new THREE.CylinderGeometry(15.6, 16.0, 0.24, 36), m.travertine);
  base2.position.y = 0.48;
  base2.receiveShadow = true;
  g.add(base2);
  addBox(g, m.brassMat, 28, 0.04, 0.28, 0, 0.62, 0);
  addBox(g, m.brassMat, 0.28, 0.04, 28, 0, 0.62, 0);

  // Monumental rotating brass armillary sphere on fluted marble pedestal
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.65, 3.2, 16), m.trim);
  ped.position.y = 2.2;
  ped.castShadow = true;
  g.add(ped);

  const outerPivot = new THREE.Group();
  outerPivot.position.y = 7.1;
  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.16, 10, 36), m.brassMat);
  outerPivot.add(ring1);
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.14, 10, 36), m.brassMat);
  ring2.rotation.y = HALF_PI;
  outerPivot.add(ring2);
  const innerPivot = new THREE.Group();
  const ring3 = new THREE.Mesh(new THREE.TorusGeometry(2.35, 0.12, 8, 32), m.goldCloth);
  ring3.rotation.x = 0.65;
  innerPivot.add(ring3);
  const sunCore = new THREE.Mesh(new THREE.SphereGeometry(0.68, 14, 12), m.brassMat);
  innerPivot.add(sunCore);
  outerPivot.add(innerPivot);
  g.add(outerPivot);
  dynamic.armillaryOuter = outerPivot;
  dynamic.armillaryInner = innerPivot;

  // 4 corner stone obelisks with gleaming brass pyramid finials
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const ox = sx * 11.4;
      const oz = sz * 11.4;
      addBox(g, m.masonry, 1.35, 1.4, 1.35, ox, 1.15, oz);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.56, 5.2, 4), m.trim);
      shaft.rotation.y = Math.PI / 4;
      shaft.position.set(ox, 4.45, oz);
      shaft.castShadow = true;
      g.add(shaft);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.9, 4), m.brassMat);
      tip.rotation.y = Math.PI / 4;
      tip.position.set(ox, 7.5, oz);
      g.add(tip);
    }
  }

  // Surrounding multi-cluster organic Mediterranean umbrella pines
  const tr = [];
  const lf = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    const px = Math.cos(a) * 23;
    const pz = Math.sin(a) * 20;
    const h = 6.2 + rng() * 1.4;
    const t = new THREE.CylinderGeometry(0.24, 0.42, h, 7);
    t.translate(px, h * 0.5, pz);
    tr.push(t);
    for (const [ox, oy, oz, rad] of [
      [0, h + 0.4, 0, 2.5],
      [-1.55, h + 0.05, 0.7, 1.85],
      [1.5, h + 0.1, -0.6, 1.9],
      [0.3, h + 0.2, 1.4, 1.7],
    ]) {
      const c = new THREE.IcosahedronGeometry(rad, 1);
      c.scale(1.18, 0.56, 1.15);
      c.translate(px + ox, oy, pz + oz);
      lf.push(c);
    }
  }
  addMerged(g, tr, m.trunk, false);
  addMerged(g, lf, m.pineLeaf, true);

  colliders.circles.push({ x: cx, z: cz, r: 2.0, minY: 0, maxY: 8 });
  activities.push({
    id: 'solstice-observatory',
    x: cx,
    z: cz + 6,
    radius: 6.5,
    text: 'Observe the rotating brass armillary sphere',
    type: 'observatory',
  });
}

/* ------------------------------------------------------------------ */
/* 6. Valverde Shepherd's Hamlet (SW: -158, 312)                      */
/* ------------------------------------------------------------------ */

function addShepherdsHamlet(root, m, colliders, dynamic, activities, rng) {
  const cx = -158;
  const cz = 312;
  const g = new THREE.Group();
  g.name = 'shepherds-hamlet';
  g.position.set(cx, 0, cz);
  root.add(g);

  // Compact gravel apron under cottage & barn only — sheepfold rests directly on grass!
  addBox(g, m.gravel, 30, 0.08, 12.5, -0.4, 0.04, -7.2);

  // Shepherd stone cottage + smaller hay barn with weathered terracotta roofs
  addBox(g, m.plasters[0], 9.8, 4.9, 7.2, -9.5, 2.45, -7.2, true);
  addBox(g, m.masonry, 10.1, 1.0, 7.5, -9.5, 0.5, -7.2);
  const hRoof = new THREE.Mesh(makeGableRoof(10.8, 8.2, 2.3), m.terracottaRoof);
  hRoof.position.set(-9.5, 4.9, -7.2);
  hRoof.castShadow = true;
  g.add(hRoof);
  addBox(g, m.masonry, 0.6, 2.2, 0.6, -6.5, 6.8, -7.8);
  addPortal(g, m, 1.9, 2.2, 0.06, -3.52, -9.5);
  addWindow(g, m, -12.6, 2.8, -3.52, 0, true);

  addBox(g, m.plasters[2], 8.6, 4.5, 6.6, 8.8, 2.25, -7.5, true);
  const bRoof = new THREE.Mesh(makeGableRoof(9.4, 7.6, 2.1), m.terracottaRoof);
  bRoof.position.set(8.8, 4.5, -7.5);
  bRoof.castShadow = true;
  g.add(bRoof);
  addPortal(g, m, 2.2, 2.4, 0.06, -4.12, 8.8);

  // Sturdy split-rail sheepfold pen on natural meadow grass with posts
  const rails = [];
  for (const [fx, fz, fw, fd] of [
    [0, 1.0, 22, 0.16], [0, 11.4, 22, 0.16], [-11, 6.2, 0.16, 10.4], [11, 6.2, 0.16, 10.4],
  ]) {
    for (const fy of [0.46, 0.92]) {
      const rail = new THREE.BoxGeometry(fw, 0.14, fd);
      rail.translate(fx, fy, fz);
      rails.push(rail);
    }
  }
  for (let px = -11; px <= 11; px += 3.66) {
    for (const pz of [1.0, 11.4]) {
      const post = new THREE.BoxGeometry(0.24, 1.24, 0.24);
      post.translate(px, 0.62, pz);
      rails.push(post);
    }
  }
  for (const px of [-11, 11]) {
    const midPost = new THREE.BoxGeometry(0.24, 1.24, 0.24);
    midPost.translate(px, 0.62, 6.2);
    rails.push(midPost);
  }
  addMerged(g, rails, m.wood, false);

  // 6 sculpted wool sheep standing solidly on 4 dark legs
  const sheepBody = [];
  const sheepDark = [];
  for (const [sx, sz, rot] of [
    [-6.2, 4.2, 0.4], [-2.4, 6.8, -1.2], [1.8, 3.6, 2.1],
    [5.8, 7.4, -0.5], [-4.8, 8.8, 1.5], [4.2, 5.2, 0.8],
  ]) {
    const b = new THREE.IcosahedronGeometry(0.56, 1);
    b.scale(1.12, 0.88, 1.42);
    b.rotateY(rot);
    b.translate(sx, 0.72, sz);
    sheepBody.push(b);

    const hd = new THREE.BoxGeometry(0.32, 0.34, 0.44);
    hd.rotateY(rot);
    hd.translate(sx + Math.sin(rot) * 0.78, 0.88, sz + Math.cos(rot) * 0.78);
    sheepDark.push(hd);

    for (const [lx, lz] of [[-0.24, -0.4], [0.24, -0.4], [-0.24, 0.4], [0.24, 0.4]]) {
      const rx = lx * Math.cos(rot) + lz * Math.sin(rot);
      const rz = -lx * Math.sin(rot) + lz * Math.cos(rot);
      const leg = new THREE.BoxGeometry(0.12, 0.56, 0.12);
      leg.translate(sx + rx, 0.28, sz + rz);
      sheepDark.push(leg);
    }
  }
  addMerged(g, sheepBody, m.wool, true);
  addMerged(g, sheepDark, m.iron, false);

  // Rounded haystacks
  const hayG = [];
  for (const [hx, hz, s] of [[15.5, 4.2, 0.95], [16.8, 6.8, 0.78]]) {
    const hb = new THREE.CylinderGeometry(0.95 * s, 1.08 * s, 0.9 * s, 10);
    hb.translate(hx, 0.45 * s, hz);
    hayG.push(hb);
    const hc = new THREE.SphereGeometry(0.96 * s, 10, 7, 0, Math.PI * 2, 0, HALF_PI);
    hc.translate(hx, 0.88 * s, hz);
    hayG.push(hc);
  }
  addMerged(g, hayG, m.hay, true);

  // Framing cypresses
  const cyL = [];
  const cyT = [];
  for (const [tx, tz] of [[-17.2, -9.8], [17.2, -9.8]]) {
    buildOrganicCypressParts(cyL, cyT, tx, tz, 0.9 + rng() * 0.2, tx);
  }
  addMerged(g, cyL, m.foliage, true);
  addMerged(g, cyT, m.trunk, false);

  colliders.boxes.push({ x: cx - 9.5, z: cz - 7.2, hw: 5.2, hd: 3.9, minY: 0, maxY: 8 });
  colliders.boxes.push({ x: cx + 8.8, z: cz - 7.5, hw: 4.5, hd: 3.5, minY: 0, maxY: 7 });
  activities.push({
    id: 'shepherds-hamlet',
    x: cx,
    z: cz + 2,
    radius: 6,
    text: 'Visit the Valverde Shepherds Hamlet',
    type: 'hamlet',
  });
}

/* ------------------------------------------------------------------ */
/* 7. Whole-Map Instanced Woodland, Boulders & Wildflower Belt        */
/* ------------------------------------------------------------------ */

function addWholeMapInstancedWoodland(root, m, rng) {
  const railPts = [];
  for (let i = 0; i < RAILWAY_LOOP_WAYPOINTS.length; i++) {
    const a = RAILWAY_LOOP_WAYPOINTS[i];
    const b = RAILWAY_LOOP_WAYPOINTS[(i + 1) % RAILWAY_LOOP_WAYPOINTS.length];
    for (let s = 0; s < 16; s++) {
      const t = s / 16;
      railPts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  const nearRail = (x, z, d) => railPts.some(([rx, rz]) => (rx - x) ** 2 + (rz - z) ** 2 < d * d);

  const cypressSpots = [];
  const pineSpots = [];
  const rockSpots = [];
  const flowerSpots = [];

  for (let attempt = 0; attempt < 2200; attempt++) {
    const x = (rng() - 0.5) * 810;
    const z = (rng() - 0.5) * 730;
    if (!isClearOfAllOccupied(x, z, 3.5, 3.5, 6)) continue;
    if (isInLinkedRiver(x, z, 6.5)) continue;
    if (nearRail(x, z, 9.0)) continue;
    const roll = rng();
    if (roll < 0.34 && cypressSpots.length < 180) {
      cypressSpots.push([x, z, 0.8 + rng() * 0.55, rng() * Math.PI * 2]);
    } else if (roll < 0.56 && pineSpots.length < 110) {
      pineSpots.push([x, z, 0.78 + rng() * 0.45, rng() * Math.PI * 2]);
    } else if (roll < 0.70 && rockSpots.length < 75) {
      rockSpots.push([x, z, 0.8 + rng() * 1.15, rng() * Math.PI * 2]);
    } else if (flowerSpots.length < 200) {
      flowerSpots.push([x, z, 0.85 + rng() * 0.7, rng()]);
    }
    if (cypressSpots.length >= 180 && pineSpots.length >= 110 && rockSpots.length >= 75 && flowerSpots.length >= 200) break;
  }

  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  // Instanced Organic Italian Cypresses (2 draw calls total, sculpted flame crowns)
  if (cypressSpots.length) {
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.28, 3.0, 6);
    trunkGeo.translate(0, 1.5, 0);
    const cyPuffs = [];
    for (const [py, rx, ry, ox, oz] of [
      [3.1, 1.05, 1.3, 0, 0],
      [4.5, 1.15, 1.5, 0.08, -0.05],
      [6.0, 0.96, 1.45, -0.06, 0.06],
      [7.4, 0.70, 1.25, 0.05, 0.04],
      [8.6, 0.42, 0.95, 0, 0],
    ]) {
      const puff = new THREE.IcosahedronGeometry(1.0, 1);
      puff.scale(rx, ry, rx * 0.94);
      puff.translate(ox, py, oz);
      cyPuffs.push(puff);
    }
    const leafGeo = mergeSafe(cyPuffs, false);
    const tInst = new THREE.InstancedMesh(trunkGeo, m.trunk, cypressSpots.length);
    const lInst = new THREE.InstancedMesh(leafGeo, m.instLeaf, cypressSpots.length);
    lInst.receiveShadow = true;
    const cyPalette = [0x2e4a2a, 0x35532f, 0x2a4326, 0x3d5c32];
    cypressSpots.forEach(([x, z, s, r], i) => {
      dummy.position.set(x, 0, z);
      dummy.rotation.set(0, r, 0);
      dummy.scale.set(s, s * (0.94 + (i % 3) * 0.08), s);
      dummy.updateMatrix();
      tInst.setMatrixAt(i, dummy.matrix);
      lInst.setMatrixAt(i, dummy.matrix);
      col.setHex(cyPalette[i % cyPalette.length]);
      lInst.setColorAt(i, col);
    });
    tInst.instanceMatrix.needsUpdate = true;
    lInst.instanceMatrix.needsUpdate = true;
    if (lInst.instanceColor) lInst.instanceColor.needsUpdate = true;
    root.add(tInst, lInst);
  }

  // Instanced Multi-Cluster Mediterranean Umbrella Pines (2 draw calls total)
  if (pineSpots.length) {
    const pTrunk = new THREE.CylinderGeometry(0.22, 0.38, 4.9, 7);
    pTrunk.translate(0, 2.45, 0);
    const crownParts = [];
    for (const [ox, oy, oz, rad] of [
      [0, 5.4, 0, 2.15],
      [-1.35, 5.05, 0.65, 1.6],
      [1.3, 5.1, -0.55, 1.65],
      [0.25, 5.2, 1.25, 1.5],
    ]) {
      const lobe = new THREE.IcosahedronGeometry(rad, 1);
      lobe.scale(1.18, 0.58, 1.12);
      lobe.translate(ox, oy, oz);
      crownParts.push(lobe);
    }
    const pCrown = mergeSafe(crownParts, false);
    const ptInst = new THREE.InstancedMesh(pTrunk, m.trunk, pineSpots.length);
    const pcInst = new THREE.InstancedMesh(pCrown, m.instLeaf, pineSpots.length);
    pcInst.receiveShadow = true;
    const pinePalette = [0x3d5e31, 0x486b37, 0x38572c, 0x52733e];
    pineSpots.forEach(([x, z, s, r], i) => {
      dummy.position.set(x, 0, z);
      dummy.rotation.set(0, r, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      ptInst.setMatrixAt(i, dummy.matrix);
      pcInst.setMatrixAt(i, dummy.matrix);
      col.setHex(pinePalette[i % pinePalette.length]);
      pcInst.setColorAt(i, col);
    });
    ptInst.instanceMatrix.needsUpdate = true;
    pcInst.instanceMatrix.needsUpdate = true;
    if (pcInst.instanceColor) pcInst.instanceColor.needsUpdate = true;
    root.add(ptInst, pcInst);
  }

  // Instanced Meadow Boulders (1 draw call)
  if (rockSpots.length) {
    const rGeo = new THREE.DodecahedronGeometry(1.15, 0);
    rGeo.scale(1.25, 0.65, 1.0);
    const rInst = new THREE.InstancedMesh(rGeo, m.rock, rockSpots.length);
    rInst.receiveShadow = true;
    rockSpots.forEach(([x, z, s, r], i) => {
      dummy.position.set(x, 0.32 * s, z);
      dummy.rotation.set(0, r, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      rInst.setMatrixAt(i, dummy.matrix);
    });
    rInst.instanceMatrix.needsUpdate = true;
    root.add(rInst);
  }

  // Instanced Wildflower / Lavender / Poppy Tufts (1 draw call)
  if (flowerSpots.length) {
    const fGeo = new THREE.IcosahedronGeometry(0.45, 0);
    fGeo.scale(1.7, 0.45, 1.7);
    const fMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 });
    const fInst = new THREE.InstancedMesh(fGeo, fMat, flowerSpots.length);
    const palette = [0xe8c958, 0x8a6ab8, 0xd86f54, 0xede5d2, 0xdba549];
    flowerSpots.forEach(([x, z, s, v], i) => {
      dummy.position.set(x, 0.14, z);
      dummy.rotation.set(0, v * Math.PI * 2, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      fInst.setMatrixAt(i, dummy.matrix);
      col.setHex(palette[i % palette.length]);
      fInst.setColorAt(i, col);
    });
    fInst.instanceMatrix.needsUpdate = true;
    if (fInst.instanceColor) fInst.instanceColor.needsUpdate = true;
    root.add(fInst);
  }
}

/* ------------------------------------------------------------------ */
/* Helpers                                                            */
/* ------------------------------------------------------------------ */

function addBox(parent, mat, w, h, d, x, y, z, cast = false) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addSphere(parent, mat, r, x, y, z) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), mat);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function addMerged(parent, list, mat, cast = false) {
  if (!list.length) return;
  const g = mergeSafe(list, false);
  if (!g) return;
  const mesh = new THREE.Mesh(g, mat);
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  parent.add(mesh);
}

function addPortal(parent, m, w, h, baseY, z, x) {
  const g = new THREE.Group();
  g.position.set(x, baseY, z);
  addBox(g, m.masonry, w + 0.7, 0.16, 0.7, 0, 0.08, 0.3);
  addBox(g, m.doorPanel, w - 0.12, h - 0.2, 0.14, 0, h / 2, 0.04);
  addBox(g, m.mullionMat, 0.05, h - 0.2, 0.18, 0, h / 2, 0.06);
  for (const s of [-1, 1]) {
    addBox(g, m.trim, 0.2, h + 0.14, 0.24, s * (w / 2 + 0.08), (h + 0.14) / 2, 0.06);
  }
  addBox(g, m.trim, w + 0.56, 0.2, 0.32, 0, h + 0.18, 0.08);
  parent.add(g);
}

function addWindow(parent, m, x, y, z, rotY, lit) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  addBox(g, lit ? m.windowPaneLit : m.windowPane, 0.96, 1.32, 0.05, 0, 0, 0);
  addBox(g, m.mullionMat, 0.05, 1.32, 0.08, 0, 0, 0.02);
  addBox(g, m.mullionMat, 0.96, 0.04, 0.08, 0, 0.18, 0.02);
  addBox(g, m.trim, 1.24, 0.1, 0.22, 0, -0.7, 0.04);
  addBox(g, m.trim, 1.24, 0.12, 0.22, 0, 0.72, 0.04);
  for (const s of [-1, 1]) {
    addBox(g, m.shutter, 0.36, 1.34, 0.04, s * 0.74, 0, 0.06);
  }
  parent.add(g);
}
