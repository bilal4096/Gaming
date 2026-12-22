import * as THREE from 'three';
import {
  mergeSafe,
  makeHipRoof,
  makeGableRoof,
  makeSculptedRock,
  applyTriplanarUVs,
  buildOrganicCypressParts,
} from './geometry.js';
import { mulberry32, clamp } from './util.js';
import { RIVER } from './scenery.js';
import { buildRailway } from './railway.js';
import { computeRoofSurfaceY } from './houseRules.js';
import { buildCountrysideEnhancement } from './countrysideEnhancement.js';
import { buildFrontierEnhancement } from './frontierEnhancement.js';
import { buildSaloumSanctum } from './saloumSanctum.js';
import { buildVanitasPavilion } from './vanitasPavilion.js';
import { buildVanitasRegion } from './vanitasRegion.js';
import { vanitasRegionHeightAt } from './vanitasRegionRules.js';
import { buildLumiereCanal } from './lumiereCanal.js';
import { buildFantasyAtmosphere } from './fantasyAtmosphere.js';

/**
 * Crestfall outer frontier expansion:
 * 1. Port Aurelia (East River Harbor, Galleon, Crane, Warehouses & Lighthouse)
 * 2. Val d'Oro (Tuscan Vineyards, Olive Grove, Farmhouse & Rotating Windmill)
 * 3. Redrock Quarry & Timber Sawmill (Sandstone Cliffs, Creek & Waterwheel)
 * 4. Frostcrest Pass & Ruined Abbey (Alpine Plateau, Gothic Arches & West Bridge)
 */

export const WEST_BRIDGE = {
  x: -196,
  z: RIVER.centerZ(-196),
  length: 34,
  width: 5.4,
  endY: 0.35,
  midY: 2.9,
  rampLength: 4.2,
};

export const HARBOR_PIER = {
  minX: 274,
  maxX: 304,
  minZ: -116,
  maxZ: -98,
  deckY: 0.72,
  rampZ: -93.5,
};

export const VINEYARD_HILL = {
  x: 304,
  z: 68,
  radius: 66,
  flatRadius: 12,
  height: 9.5,
};

export const ABBEY_PLATEAU = {
  x: -282,
  z: -256,
  radius: 66,
  plateauRadius: 24,
  height: 14.5,
};

export function westBridgeHeightAt(x, z) {
  const halfW = WEST_BRIDGE.width / 2 - 0.3;
  const halfL = WEST_BRIDGE.length / 2;
  if (Math.abs(x - WEST_BRIDGE.x) > halfW) return null;
  const dz = z - WEST_BRIDGE.z;
  if (Math.abs(dz) <= halfL) {
    return (
      WEST_BRIDGE.endY +
      (WEST_BRIDGE.midY - WEST_BRIDGE.endY) * Math.cos((dz / WEST_BRIDGE.length) * Math.PI)
    );
  }
  if (Math.abs(dz) <= halfL + WEST_BRIDGE.rampLength) {
    const t = (Math.abs(dz) - halfL) / WEST_BRIDGE.rampLength;
    return WEST_BRIDGE.endY * (1 - t);
  }
  return null;
}

export function harborPierHeightAt(x, z) {
  if (x < HARBOR_PIER.minX || x > HARBOR_PIER.maxX) return null;
  if (z >= HARBOR_PIER.minZ && z <= HARBOR_PIER.maxZ) return HARBOR_PIER.deckY;
  if (z > HARBOR_PIER.maxZ && z <= HARBOR_PIER.rampZ) {
    const t = 1 - (z - HARBOR_PIER.maxZ) / (HARBOR_PIER.rampZ - HARBOR_PIER.maxZ);
    return HARBOR_PIER.deckY * clamp(t, 0, 1);
  }
  return null;
}

export function vineyardHeightAt(x, z) {
  const d = Math.hypot(x - VINEYARD_HILL.x, z - VINEYARD_HILL.z);
  if (d >= VINEYARD_HILL.radius) return 0;
  if (d <= VINEYARD_HILL.flatRadius) return VINEYARD_HILL.height;
  const t = 1 - (d - VINEYARD_HILL.flatRadius) / (VINEYARD_HILL.radius - VINEYARD_HILL.flatRadius);
  return VINEYARD_HILL.height * t * t * (3 - 2 * t);
}

export function abbeyHeightAt(x, z) {
  const d = Math.hypot(x - ABBEY_PLATEAU.x, z - ABBEY_PLATEAU.z);
  if (d >= ABBEY_PLATEAU.radius) return 0;
  if (d <= ABBEY_PLATEAU.plateauRadius) return ABBEY_PLATEAU.height;
  const t = 1 - (d - ABBEY_PLATEAU.plateauRadius) / (ABBEY_PLATEAU.radius - ABBEY_PLATEAU.plateauRadius);
  return ABBEY_PLATEAU.height * t * t * (3 - 2 * t);
}

export function expansionHeightAt(x, z) {
  let y = Math.max(vineyardHeightAt(x, z), abbeyHeightAt(x, z), vanitasRegionHeightAt(x, z));
  const pier = harborPierHeightAt(x, z);
  if (pier !== null && pier > y) y = pier;
  const bridge = westBridgeHeightAt(x, z);
  if (bridge !== null && bridge > y) y = bridge;
  return y;
}

export function buildExpansion(world, materials, textures, colliders) {
  const rng = mulberry32(0xe49a1);
  const root = new THREE.Group();
  root.name = 'world-expansion';
  world.add(root);

  const relics = [];
  const activities = [];

  const dynamic = {
    windmillRotor: null,
    waterwheel: null,
    galleon: null,
    beaconHead: null,
    beaconLight: null,
    campfireLight: null,
    brazierLights: [],
  };

  addPortAurelia(root, materials, textures, colliders, rng, dynamic, relics);
  addValDOroVineyards(root, materials, textures, colliders, rng, dynamic, relics, activities);
  addRedrockQuarryAndSawmill(root, materials, textures, colliders, rng, dynamic, relics, activities);
  addWestTimberBridge(root, materials);
  addFrostcrestAbbey(root, materials, textures, colliders, rng, dynamic, relics);
  const railway = buildRailway(root, materials, textures, colliders, relics, activities);
  const countryside = buildCountrysideEnhancement(root, materials, textures, colliders, activities);
  const frontier = buildFrontierEnhancement(root, materials, textures, colliders, activities);
  const sanctum = buildSaloumSanctum(root, materials, textures, colliders, activities);
  const vanitas = buildVanitasPavilion(root, materials, textures, colliders, activities);
  const vanitasRegion = buildVanitasRegion(root, materials, textures, colliders, activities, relics);
  const lumiere = buildLumiereCanal(root, materials, textures, colliders, activities);
  const fantasyAtmosphere = buildFantasyAtmosphere(root);

  return {
    root,
    relics,
    activities,
    railway,
    vanitasRegion,
    update(t, dt, atmosphere) {
      const night = atmosphere?.palette?.night ?? 0;
      railway.update(t, dt);
      countryside.update(t, atmosphere);
      frontier.update(t);
      sanctum.update(t);
      vanitas.update(t);
      vanitasRegion.update(t, atmosphere);
      lumiere.update(t, atmosphere);
      fantasyAtmosphere.update(t, atmosphere);
      if (dynamic.windmillRotor) {
        dynamic.windmillRotor.rotation.z = -t * 0.44;
      }
      if (dynamic.waterwheel) {
        dynamic.waterwheel.rotation.x = t * 1.1;
      }
      if (dynamic.galleon) {
        dynamic.galleon.position.y = RIVER.waterY + 0.08 + Math.sin(t * 1.15) * 0.09;
        dynamic.galleon.rotation.z = Math.sin(t * 0.85) * 0.025;
        dynamic.galleon.rotation.x = Math.cos(t * 0.68) * 0.014;
      }
      if (dynamic.beaconHead) {
        dynamic.beaconHead.rotation.y = t * 0.68;
      }
      if (dynamic.beaconLight) {
        dynamic.beaconLight.intensity = 6 + night * 18;
      }
      if (dynamic.campfireLight) {
        dynamic.campfireLight.intensity = 4.6 + Math.sin(t * 9.5) * 0.85 + Math.cos(t * 15.3) * 0.45;
      }
      for (let i = 0; i < dynamic.brazierLights.length; i++) {
        dynamic.brazierLights[i].intensity =
          (3.8 + night * 3.5) + Math.sin(t * 7.8 + i * 2.1) * 0.65;
      }
    },
  };
}

/* ------------------------------------------------------------------ */
/* 1. Port Aurelia — East River Harbor & Dockyard                     */
/* ------------------------------------------------------------------ */

function addPortAurelia(world, materials, textures, colliders, rng, dynamic, relics) {
  const group = new THREE.Group();
  group.name = 'port-aurelia';
  world.add(group);
  spawnExpansionRelicPedestal(group, materials, textures, relics, colliders, {
    id: 'relic-port-aurelia',
    name: 'Aurelian Navigational Astrolabe',
    x: 324,
    y: 0.45,
    z: -96,
  });

  const bankZ = RIVER.centerZ(289) + RIVER.halfWidth; // ~ -106.7

  // Stone harbor seawall & cobbled dock plaza
  const harborPlaza = new THREE.Mesh(
    new THREE.BoxGeometry(96, 0.36, 28),
    materials.ashlar,
  );
  harborPlaza.position.set(291, 0.04, bankZ + 14.5);
  harborPlaza.receiveShadow = true;
  group.add(harborPlaza);

  const seawall = new THREE.Mesh(
    new THREE.BoxGeometry(96, 1.35, 1.8),
    materials.stoneBase,
  );
  seawall.position.set(291, 0.18, bankZ + 0.4);
  seawall.castShadow = true;
  seawall.receiveShadow = true;
  group.add(seawall);

  // Heavy oak timber pier jutting into the river (matches HARBOR_PIER)
  const pierParts = [];
  const pilingParts = [];
  const pW = HARBOR_PIER.maxX - HARBOR_PIER.minX;
  const pD = HARBOR_PIER.maxZ - HARBOR_PIER.minZ;
  const pMidX = (HARBOR_PIER.minX + HARBOR_PIER.maxX) / 2;

  for (let i = 0; i < 24; i++) {
    const z = HARBOR_PIER.minZ + 0.4 + (i / 23) * (pD - 0.8);
    const plank = new THREE.BoxGeometry(pW, 0.14, 0.66);
    plank.translate(pMidX, HARBOR_PIER.deckY - 0.07, z);
    pierParts.push(plank);
  }
  // Stringer beams
  for (let x = HARBOR_PIER.minX + 1.5; x <= HARBOR_PIER.maxX - 1.5; x += 5.4) {
    const beam = new THREE.BoxGeometry(0.32, 0.3, pD + 0.4);
    beam.translate(x, HARBOR_PIER.deckY - 0.24, (HARBOR_PIER.minZ + HARBOR_PIER.maxZ) / 2);
    pierParts.push(beam);
    for (let z = HARBOR_PIER.minZ + 1; z <= HARBOR_PIER.maxZ - 1; z += 4.2) {
      const pile = new THREE.CylinderGeometry(0.22, 0.25, 2.2, 8);
      pile.translate(x, -0.35, z);
      pilingParts.push(pile);
    }
  }
  // Approach wooden ramp
  const rampLen = HARBOR_PIER.rampZ - HARBOR_PIER.maxZ;
  const rampGeo = new THREE.BoxGeometry(pW, 0.16, Math.hypot(rampLen, HARBOR_PIER.deckY));
  rampGeo.rotateX(Math.atan2(HARBOR_PIER.deckY, rampLen));
  rampGeo.translate(pMidX, HARBOR_PIER.deckY * 0.5 - 0.06, (HARBOR_PIER.maxZ + HARBOR_PIER.rampZ) / 2);
  pierParts.push(rampGeo);

  const pierMesh = new THREE.Mesh(mergeSafe(pierParts), materials.wood);
  pierMesh.castShadow = true;
  pierMesh.receiveShadow = true;
  group.add(pierMesh);

  const pilingMesh = new THREE.Mesh(mergeSafe(pilingParts), materials.trunk);
  pilingMesh.castShadow = true;
  group.add(pilingMesh);

  // Iron mooring bollards along pier edge
  const bollardParts = [];
  for (let x = HARBOR_PIER.minX + 2.5; x <= HARBOR_PIER.maxX - 2.5; x += 6.2) {
    const b = new THREE.CylinderGeometry(0.18, 0.22, 0.56, 8);
    b.translate(x, HARBOR_PIER.deckY + 0.28, HARBOR_PIER.minZ + 0.65);
    bollardParts.push(b);
  }
  const bollards = new THREE.Mesh(mergeSafe(bollardParts), materials.iron);
  bollards.castShadow = true;
  group.add(bollards);

  // Dockside cargo crates & lathed oak barrels
  const crateParts = [];
  const barrelProfile = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.26, 0),
    new THREE.Vector2(0.32, 0.22),
    new THREE.Vector2(0.34, 0.44),
    new THREE.Vector2(0.31, 0.68),
    new THREE.Vector2(0.25, 0.86),
    new THREE.Vector2(0, 0.86),
  ];
  const barrelProto = new THREE.LatheGeometry(barrelProfile, 12);
  const crateSpots = [
    [282, HARBOR_PIER.deckY, -104, 1.15],
    [283.3, HARBOR_PIER.deckY, -103.8, 0.9],
    [282.5, HARBOR_PIER.deckY + 1.05, -104.1, 0.78],
    [297, HARBOR_PIER.deckY, -106, 1.2],
    [298.4, HARBOR_PIER.deckY, -105.5, 0.95],
    [265, 0.22, -91, 1.1],
    [306, 0.22, -92, 1.15],
  ];
  for (const [cx, cy, cz, s] of crateSpots) {
    const box = new THREE.BoxGeometry(s, s * 0.9, s);
    box.rotateY(rng() * 0.6);
    box.translate(cx, cy + s * 0.45, cz);
    crateParts.push(box);
  }
  for (const [bx, by, bz] of [
    [285, HARBOR_PIER.deckY, -102],
    [285.8, HARBOR_PIER.deckY, -101.6],
    [295.5, HARBOR_PIER.deckY, -103],
    [267.5, 0.22, -90],
  ]) {
    const br = barrelProto.clone();
    br.translate(bx, by, bz);
    crateParts.push(br);
  }
  const cargoMesh = new THREE.Mesh(mergeSafe(crateParts), materials.doorPanel);
  cargoMesh.castShadow = true;
  cargoMesh.receiveShadow = true;
  group.add(cargoMesh);

  // Timber Harbor Crane on the pier
  const crane = new THREE.Group();
  crane.position.set(277.5, HARBOR_PIER.deckY, -110.5);
  const cBase = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.35, 2.4), materials.darkStone);
  cBase.position.y = 0.175;
  crane.add(cBase);
  const mast = new THREE.Mesh(new THREE.BoxGeometry(0.42, 6.2, 0.42), materials.wood);
  mast.position.y = 3.2;
  mast.castShadow = true;
  crane.add(mast);
  const boom = new THREE.Mesh(new THREE.BoxGeometry(0.32, 5.6, 0.32), materials.wood);
  boom.position.set(1.6, 4.9, -1.2);
  boom.rotation.set(-0.42, 0, -0.58);
  boom.castShadow = true;
  crane.add(boom);
  const pulley = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.05, 8, 16), materials.iron);
  pulley.position.set(3.15, 6.4, -2.35);
  crane.add(pulley);
  const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 3.2, 6), materials.iron);
  cable.position.set(3.15, 4.7, -2.35);
  crane.add(cable);
  const hangingCrate = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.0, 1.1), materials.doorPanel);
  hangingCrate.position.set(3.15, 2.9, -2.35);
  hangingCrate.castShadow = true;
  crane.add(hangingCrate);
  group.add(crane);
  colliders.circles.push({ x: 277.5, z: -110.5, r: 1.4, minY: 0, maxY: 8 });

  // Moored Merchant Galleon floating beside the pier
  const galleon = buildMerchantGalleon(materials, textures);
  galleon.position.set(290, RIVER.waterY + 0.08, -122);
  galleon.rotation.y = -0.06;
  group.add(galleon);
  dynamic.galleon = galleon;

  // Two Harbor Buildings: Timber Warehouse & Dockside Tavern
  addHarborBuilding(group, materials, colliders, {
    x: 258,
    z: -83,
    w: 16,
    d: 11,
    h: 7.4,
    plaster: materials.plasters[2],
    roofMat: materials.roofMats[0],
    tavern: false,
  });
  addHarborBuilding(group, materials, colliders, {
    x: 311,
    z: -83,
    w: 15,
    d: 10.5,
    h: 7.8,
    plaster: materials.plasters[4],
    roofMat: materials.roofMats[1],
    tavern: true,
  });

  // Harbor Stone Lighthouse on eastern breakwater point
  const lhX = 332;
  const lhZ = -102;
  const lh = new THREE.Group();
  lh.position.set(lhX, 0.1, lhZ);
  const lhBase = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 5.1, 2.8, 8), materials.stoneBase);
  lhBase.position.y = 1.4;
  lhBase.castShadow = true;
  lhBase.receiveShadow = true;
  lh.add(lhBase);

  const lhTower = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 3.2, 13.5, 16), materials.plasters[0]);
  lhTower.position.y = 9.4;
  lhTower.castShadow = true;
  lhTower.receiveShadow = true;
  lh.add(lhTower);

  const lhTrim = new THREE.Mesh(new THREE.CylinderGeometry(2.9, 2.4, 0.6, 16), materials.trim);
  lhTrim.position.y = 16.2;
  lh.add(lhTrim);

  const lhGallery = new THREE.Mesh(new THREE.TorusGeometry(2.75, 0.08, 6, 20), materials.iron);
  lhGallery.rotation.x = Math.PI / 2;
  lhGallery.position.y = 17.0;
  lh.add(lhGallery);

  const lhGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(1.75, 1.75, 2.3, 12),
    materials.windowPaneLit,
  );
  lhGlass.position.y = 17.5;
  lh.add(lhGlass);

  const lhDome = new THREE.Mesh(new THREE.ConeGeometry(2.2, 2.2, 12), materials.iron);
  lhDome.position.y = 19.65;
  lhDome.castShadow = true;
  lh.add(lhDome);

  // Rotating fresnel beam cones
  const beaconHead = new THREE.Group();
  beaconHead.position.y = 17.6;
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffd58f,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  for (const dir of [-1, 1]) {
    const beam = new THREE.Mesh(new THREE.ConeGeometry(4.5, 32, 16, 1, true), beamMat);
    beam.rotation.z = dir * (Math.PI / 2);
    beam.position.x = dir * 16;
    beaconHead.add(beam);
  }
  lh.add(beaconHead);
  dynamic.beaconHead = beaconHead;

  const beaconLight = new THREE.PointLight(0xffcf87, 10, 48, 1.7);
  beaconLight.position.set(lhX, 18.0, lhZ);
  group.add(beaconLight);
  dynamic.beaconLight = beaconLight;

  group.add(lh);
  colliders.circles.push({ x: lhX, z: lhZ, r: 4.8, minY: 0, maxY: 20 });
}

function buildMerchantGalleon(materials, textures) {
  const ship = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({
    map: textures.wood,
    normalMap: textures.woodNormal,
    normalScale: new THREE.Vector2(1.0, 1.0),
    color: 0x6e4a2d,
    roughness: 0.86,
  });
  const sailMat = new THREE.MeshStandardMaterial({
    normalMap: textures.fabricNormal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    color: 0xf1e5cb,
    roughness: 0.88,
    side: THREE.DoubleSide,
  });

  // Sculpted ship hull profile extruded symmetrically
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-10.5, 0.6);
  hullShape.quadraticCurveTo(-5, -0.3, 0, -0.35);
  hullShape.quadraticCurveTo(6.5, -0.2, 11.2, 1.4);
  hullShape.lineTo(13.2, 2.35);
  hullShape.lineTo(8.8, 2.35);
  hullShape.lineTo(5.5, 1.9);
  hullShape.lineTo(-5.8, 1.9);
  hullShape.lineTo(-9.8, 3.15);
  hullShape.lineTo(-11.2, 2.9);
  hullShape.closePath();

  const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 4.6,
    bevelEnabled: true,
    bevelThickness: 0.45,
    bevelSize: 0.45,
    bevelSegments: 2,
  });
  hullGeo.translate(0, 0, -2.3);
  const hull = new THREE.Mesh(hullGeo, hullMat);
  hull.castShadow = true;
  hull.receiveShadow = true;
  ship.add(hull);

  // Main deck & stern cabin
  const deck = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.24, 4.3), materials.wood);
  deck.position.set(-0.2, 1.95, 0);
  ship.add(deck);

  const sternCabin = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.45, 4.0), hullMat);
  sternCabin.position.set(-8.1, 2.55, 0);
  sternCabin.castShadow = true;
  ship.add(sternCabin);

  // Bowsprit
  const bowsprit = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.18, 6.2, 8), materials.trunk);
  bowsprit.rotation.z = -1.24;
  bowsprit.position.set(13.2, 2.9, 0);
  ship.add(bowsprit);

  // Two masts with yardarms & billowing curved canvas sails
  const masts = [
    { x: 1.5, h: 12.8, sailW: 5.4, sailH: 4.8 },
    { x: -5.4, h: 10.6, sailW: 4.4, sailH: 3.9 },
  ];
  for (const m of masts) {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, m.h, 10), materials.trunk);
    mast.position.set(m.x, 1.95 + m.h / 2, 0);
    mast.castShadow = true;
    ship.add(mast);

    for (const sy of [m.h * 0.46, m.h * 0.78]) {
      const yard = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, m.sailW + 0.8, 8), materials.trunk);
      yard.rotation.x = Math.PI / 2;
      yard.position.set(m.x, 1.95 + sy, 0);
      ship.add(yard);
    }

    const sailGeo = new THREE.PlaneGeometry(m.sailW, m.sailH, 10, 8);
    const sp = sailGeo.attributes.position;
    for (let i = 0; i < sp.count; i++) {
      const u = sp.getX(i) / (m.sailW * 0.5);
      const v = sp.getY(i) / (m.sailH * 0.5);
      const bulge = (1 - u * u * 0.65) * (1 - v * v * 0.55) * 0.95;
      sp.setZ(i, bulge);
    }
    sailGeo.computeVertexNormals();
    sailGeo.rotateY(Math.PI / 2);
    const sail = new THREE.Mesh(sailGeo, sailMat);
    sail.position.set(m.x + 0.15, 1.95 + m.h * 0.61, 0);
    sail.castShadow = true;
    ship.add(sail);
  }

  // Warm stern lantern
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.48, 6), materials.windowPaneLit);
  lantern.position.set(-10.5, 3.6, 0);
  ship.add(lantern);
  const sLight = new THREE.PointLight(0xffb466, 4.5, 14, 2);
  sLight.position.set(-10.7, 3.6, 0);
  ship.add(sLight);

  return ship;
}

function addHarborBuilding(group, materials, colliders, spec) {
  const { x, z, w, d, h, plaster, roofMat, tavern } = spec;
  const b = new THREE.Group();
  b.position.set(x, 0.2, z);
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), plaster);
  body.position.y = h / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  b.add(body);

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 1.1, d + 0.3), materials.stoneBase);
  plinth.position.y = 0.55;
  b.add(plinth);

  const cornice = new THREE.Mesh(new THREE.BoxGeometry(w + 0.42, 0.26, d + 0.42), materials.trim);
  cornice.position.y = h - 0.13;
  b.add(cornice);

  const roofH = 2.6;
  const roof = new THREE.Mesh(makeHipRoof(w + 1.4, d + 1.4, roofH), roofMat);
  roof.position.y = h;
  roof.castShadow = true;
  b.add(roof);

  // Stone chimney clearing the harbor building hip roof
  const hChimX = w * 0.24;
  const hRoofLocalY = computeRoofSurfaceY({ w: w + 1.4, d: d + 1.4, roofH, isGable: false, cx: hChimX, cz: 0 });
  const hCapY = h + hRoofLocalY + 0.85;
  const hShaftH = Math.max(1.1, hCapY - (h - 0.1));
  const hChim = new THREE.Mesh(new THREE.BoxGeometry(0.62, hShaftH, 0.62), materials.stoneBase);
  hChim.position.set(hChimX, h - 0.1 + hShaftH / 2, 0);
  hChim.castShadow = true;
  b.add(hChim);
  const hCap = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.16, 0.84), materials.trim);
  hCap.position.set(hChimX, hCapY, 0);
  b.add(hCap);

  // Double-leaf recessed entrance with transom window, pilasters, cornice & brass hardware
  const stepBot = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.12, 0.88), materials.stoneBase);
  stepBot.position.set(0, 0.06, -d / 2 - 0.42);
  b.add(stepBot);
  const stepTop = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.12, 0.62), materials.stoneBase);
  stepTop.position.set(0, 0.18, -d / 2 - 0.29);
  b.add(stepTop);

  for (const sx of [-0.58, 0.58]) {
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(1.12, 2.38, 0.16), materials.doorPanel);
    leaf.position.set(sx, 1.43, -d / 2 - 0.13);
    b.add(leaf);
    for (const [py, ph] of [[0.72, 0.52], [1.46, 0.68], [2.18, 0.46]]) {
      const rp = new THREE.Mesh(new THREE.BoxGeometry(0.84, ph, 0.05), materials.doorPanel);
      rp.position.set(sx, py, -d / 2 - 0.215);
      b.add(rp);
    }
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.26, 0.08), materials.brass ?? materials.gold);
    handle.position.set(sx * 0.28, 1.32, -d / 2 - 0.24);
    b.add(handle);
    const kick = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.18, 0.03), materials.brass ?? materials.gold);
    kick.position.set(sx, 0.34, -d / 2 - 0.22);
    b.add(kick);
  }
  const astragal = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.38, 0.08), materials.mullion ?? materials.iron);
  astragal.position.set(0, 1.43, -d / 2 - 0.21);
  b.add(astragal);

  // Transom bar & warm glass clerestory
  const transomBar = new THREE.Mesh(new THREE.BoxGeometry(2.54, 0.12, 0.28), materials.trim);
  transomBar.position.set(0, 2.66, -d / 2 - 0.16);
  b.add(transomBar);
  const transomGlass = new THREE.Mesh(
    new THREE.BoxGeometry(2.28, 0.34, 0.08),
    tavern ? materials.windowPaneLit : materials.windowPane,
  );
  transomGlass.position.set(0, 2.89, -d / 2 - 0.11);
  b.add(transomGlass);
  for (const tx of [-0.56, 0, 0.56]) {
    const tBar = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.36, 0.1), materials.mullion ?? materials.iron);
    tBar.position.set(tx, 2.89, -d / 2 - 0.15);
    b.add(tBar);
  }

  for (const sx of [-1.28, 1.28]) {
    const plinthB = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.34), materials.trim);
    plinthB.position.set(sx, 0.41, -d / 2 - 0.16);
    b.add(plinthB);
    const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.52, 0.28), materials.trim);
    jamb.position.set(sx, 1.80, -d / 2 - 0.16);
    b.add(jamb);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.36), materials.trim);
    cap.position.set(sx, 3.08, -d / 2 - 0.18);
    b.add(cap);
  }
  const doorLintel = new THREE.Mesh(new THREE.BoxGeometry(2.96, 0.2, 0.36), materials.trim);
  doorLintel.position.set(0, 3.20, -d / 2 - 0.18);
  b.add(doorLintel);
  const doorKey = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.28, 0.4), materials.trim);
  doorKey.position.set(0, 3.16, -d / 2 - 0.2);
  b.add(doorKey);

  // Crafted harbor windows with dark-bronze muntins, sill corbels, keystones & louvered shutters
  const winMat = tavern ? materials.windowPaneLit : materials.windowPane;
  const mulMat = materials.mullion ?? materials.iron;
  const makeHarborWin = (wx, wy, wz, rotY) => {
    const wg = new THREE.Group();
    wg.position.set(wx, wy, wz);
    wg.rotation.y = rotY;
    const pane = new THREE.Mesh(new THREE.BoxGeometry(1.12, 1.48, 0.06), winMat);
    wg.add(pane);
    const vm = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.48, 0.09), mulMat);
    vm.position.z = 0.025;
    wg.add(vm);
    for (const my of [0.22, -0.26]) {
      const hm = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.045, 0.09), mulMat);
      hm.position.set(0, my, 0.025);
      wg.add(hm);
    }
    for (const sx of [-0.64, 0.64]) {
      const jb = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.72, 0.18), materials.trim);
      jb.position.set(sx, 0, 0.04);
      wg.add(jb);
    }
    const sill = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.11, 0.26), materials.trim);
    sill.position.set(0, -0.80, 0.07);
    wg.add(sill);
    for (const sx of [-0.46, 0.46]) {
      const corb = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 0.2), materials.trim);
      corb.position.set(sx, -0.92, 0.04);
      wg.add(corb);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.12, 0.26), materials.trim);
    lintel.position.set(0, 0.82, 0.07);
    wg.add(lintel);
    const key = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 0.29), materials.trim);
    key.position.set(0, 0.78, 0.085);
    wg.add(key);
    // Louvered shutter leaves
    for (const side of [-1, 1]) {
      const sg = new THREE.Group();
      sg.position.set(side * 0.92, 0, 0.09);
      sg.rotation.y = side * 0.18;
      const frameS = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.48, 0.04), materials.shutter);
      sg.add(frameS);
      for (let i = -2; i <= 2; i++) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.07, 0.03), materials.wood);
        slat.position.set(0, i * 0.24, 0.018);
        slat.rotation.x = 0.42;
        sg.add(slat);
      }
      wg.add(sg);
    }
    b.add(wg);
  };
  for (const wx of [-w * 0.3, w * 0.3]) {
    makeHarborWin(wx, h * 0.62, -d / 2 - 0.05, Math.PI);
    makeHarborWin(wx, h * 0.62, d / 2 + 0.05, 0);
  }
  for (const xDir of [-1, 1]) {
    makeHarborWin(xDir * (w / 2 + 0.05), h * 0.62, 0, xDir > 0 ? Math.PI / 2 : -Math.PI / 2);
  }

  if (tavern) {
    // Sloped downward toward the quay (-Z) with iron wall brackets
    const awning = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 0.14, 2.8), materials.awning);
    awning.position.set(0, 3.25, -d / 2 - 1.32);
    awning.rotation.x = -0.22;
    awning.castShadow = true;
    b.add(awning);

    for (const bx of [-w * 0.28, w * 0.28]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 2.2), materials.iron);
      arm.position.set(bx, 3.05, -d / 2 - 1.05);
      arm.rotation.x = -0.18;
      b.add(arm);
    }

    const tLight = new THREE.PointLight(0xffb466, 5.2, 18, 2);
    tLight.position.set(0, 2.85, -d / 2 - 1.6);
    b.add(tLight);
  }

  group.add(b);
  colliders.boxes.push({ x, z, hw: w / 2 + 0.3, hd: d / 2 + 0.3, minY: 0, maxY: h + 3 });
}

/* ------------------------------------------------------------------ */
/* 2. Val d'Oro — Tuscan Vineyards & Rotating Windmill                */
/* ------------------------------------------------------------------ */

function addValDOroVineyards(world, materials, textures, colliders, rng, dynamic, relics, activities) {
  const group = new THREE.Group();
  group.name = 'val-d-oro';
  world.add(group);
  spawnExpansionRelicPedestal(group, materials, textures, relics, colliders, {
    id: 'relic-vineyard',
    name: 'Tuscan Grape-Press Mallet',
    x: 304,
    y: 9.5,
    z: 78,
  });
  activities.push({
    id: 'windmill-activity',
    x: 304,
    z: 68,
    radius: 4.2,
    text: 'Inspect the Tuscan Windmill & Grinding Stones',
    type: 'windmill',
  });

  // Smooth sculpted vineyard hill matching vineyardHeightAt(x, z)
  const hillSize = VINEYARD_HILL.radius * 2.08;
  const hillGeo = new THREE.PlaneGeometry(hillSize, hillSize, 48, 48);
  hillGeo.rotateX(-Math.PI / 2);
  const pos = hillGeo.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  const baseGrass = new THREE.Color(0x6f7f47);
  const warmTop = new THREE.Color(0x9a9659);
  const stoneSoil = new THREE.Color(0x887654);
  const c = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const wx = VINEYARD_HILL.x + pos.getX(i);
    const wz = VINEYARD_HILL.z + pos.getZ(i);
    const y = vineyardHeightAt(wx, wz);
    pos.setY(i, y - 0.03);
    const ht = clamp(y / VINEYARD_HILL.height, 0, 1);
    c.copy(baseGrass).lerp(warmTop, ht);
    if (ht > 0.72) c.lerp(stoneSoil, (ht - 0.72) / 0.28 * 0.4);
    cols[i * 3] = c.r;
    cols[i * 3 + 1] = c.g;
    cols[i * 3 + 2] = c.b;
  }
  hillGeo.computeVertexNormals();
  hillGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));

  const hillMat = new THREE.MeshStandardMaterial({
    map: textures.grass,
    normalMap: textures.grassNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    vertexColors: true,
    roughness: 0.94,
  });
  const hillMesh = new THREE.Mesh(hillGeo, hillMat);
  hillMesh.position.set(VINEYARD_HILL.x, 0, VINEYARD_HILL.z);
  hillMesh.receiveShadow = true;
  group.add(hillMesh);

  // Rotating Stone Tower Windmill at the crest
  const wmX = VINEYARD_HILL.x;
  const wmZ = VINEYARD_HILL.z;
  const wmY = vineyardHeightAt(wmX, wmZ);
  const mill = new THREE.Group();
  mill.position.set(wmX, wmY - 0.1, wmZ);

  const millPlinth = new THREE.Mesh(new THREE.CylinderGeometry(4.0, 4.5, 1.6, 16), materials.stoneBase);
  millPlinth.position.y = 0.8;
  millPlinth.castShadow = true;
  millPlinth.receiveShadow = true;
  mill.add(millPlinth);

  const millBody = new THREE.Mesh(new THREE.CylinderGeometry(2.9, 3.85, 9.2, 16), materials.plasters[1]);
  millBody.position.y = 5.4;
  millBody.castShadow = true;
  millBody.receiveShadow = true;
  mill.add(millBody);

  const millCap = new THREE.Mesh(new THREE.ConeGeometry(3.35, 3.1, 16), materials.roofMats[1]);
  millCap.position.y = 11.4;
  millCap.castShadow = true;
  mill.add(millCap);

  const millDoor = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.3, 0.35), materials.doorPanel);
  millDoor.position.set(0, 1.35, 3.85);
  mill.add(millDoor);

  // Rotating 4-sail rotor hub facing west toward Crestfall
  const rotorPivot = new THREE.Group();
  rotorPivot.position.set(0, 9.4, 0);
  rotorPivot.rotation.y = -Math.PI * 0.42;

  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 4.4, 10), materials.wood);
  axle.rotation.x = Math.PI / 2;
  axle.position.z = 2.0;
  rotorPivot.add(axle);

  const rotorSpin = new THREE.Group();
  rotorSpin.position.z = 3.85;
  const sailClothMat = new THREE.MeshStandardMaterial({
    normalMap: textures.fabricNormal,
    color: 0xefe3c8,
    roughness: 0.88,
    side: THREE.DoubleSide,
  });

  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group();
    arm.rotation.z = (i / 4) * Math.PI * 2;
    const spar = new THREE.Mesh(new THREE.BoxGeometry(0.18, 6.8, 0.18), materials.wood);
    spar.position.y = 3.4;
    spar.castShadow = true;
    arm.add(spar);

    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 5.4), sailClothMat);
    cloth.position.set(0.62, 3.85, 0.03);
    cloth.castShadow = true;
    arm.add(cloth);

    for (let r = 1.4; r <= 6.2; r += 0.95) {
      const rung = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.08, 0.08), materials.wood);
      rung.position.set(0.6, r, 0.05);
      arm.add(rung);
    }
    rotorSpin.add(arm);
  }
  rotorPivot.add(rotorSpin);
  mill.add(rotorPivot);
  dynamic.windmillRotor = rotorSpin;
  group.add(mill);
  colliders.circles.push({ x: wmX, z: wmZ, r: 4.3, minY: wmY, maxY: wmY + 12 });

  // Terraced Grapevine Trellis Rows along the western & southern flanks
  const postParts = [];
  const leafParts = [];
  const grapeParts = [];
  const rows = [
    { x0: 254, x1: 294, z: 34 },
    { x0: 254, x1: 294, z: 40 },
    { x0: 254, x1: 294, z: 46 },
    { x0: 254, x1: 286, z: 52 },
    { x0: 262, x1: 318, z: 92 },
    { x0: 262, x1: 318, z: 98 },
    { x0: 266, x1: 322, z: 104 },
  ];

  for (const row of rows) {
    for (let x = row.x0; x <= row.x1; x += 4.2) {
      const y = vineyardHeightAt(x, row.z);
      const post = new THREE.CylinderGeometry(0.06, 0.08, 1.55, 6);
      post.translate(x, y + 0.72, row.z);
      postParts.push(post);

      if (x + 4.2 <= row.x1) {
        const yNext = vineyardHeightAt(x + 4.2, row.z);
        const midY = (y + yNext) * 0.5;
        const foliage = new THREE.IcosahedronGeometry(0.72, 1);
        foliage.scale(2.8, 0.85, 0.95);
        foliage.translate(x + 2.1, midY + 1.15, row.z);
        leafParts.push(foliage);

        for (const gx of [x + 1.1, x + 2.4, x + 3.4]) {
          const gy = vineyardHeightAt(gx, row.z);
          const grape = new THREE.SphereGeometry(0.14, 6, 5);
          grape.scale(0.85, 1.35, 0.85);
          grape.translate(gx, gy + 0.76, row.z + (rng() - 0.5) * 0.4);
          grapeParts.push(grape);
        }
      }
    }
  }

  const postsMesh = new THREE.Mesh(mergeSafe(postParts), materials.trunk);
  postsMesh.castShadow = true;
  group.add(postsMesh);

  const vineLeaves = new THREE.Mesh(mergeSafe(leafParts), materials.foliageLight);
  vineLeaves.castShadow = true;
  vineLeaves.receiveShadow = true;
  group.add(vineLeaves);

  const grapeMat = new THREE.MeshStandardMaterial({ color: 0x4b2447, roughness: 0.45 });
  const grapes = new THREE.Mesh(mergeSafe(grapeParts), grapeMat);
  group.add(grapes);

  // Tuscan Press Barn & Farmhouse near the vineyard road
  const vhX = 276;
  const vhZ = 78;
  const vhY = vineyardHeightAt(vhX, vhZ);
  const vw = 11.5;
  const vh = 5.4;
  const vd = 8.2;
  const villa = new THREE.Group();
  villa.position.set(vhX, vhY - 0.2, vhZ);
  villa.rotation.y = -0.35;
  const vBody = new THREE.Mesh(new THREE.BoxGeometry(vw, vh, vd), materials.plasters[3]);
  vBody.position.y = vh / 2;
  vBody.castShadow = true;
  vBody.receiveShadow = true;
  villa.add(vBody);

  const vPlinth = new THREE.Mesh(new THREE.BoxGeometry(vw + 0.24, 0.85, vd + 0.24), materials.stoneBase);
  vPlinth.position.y = 0.425;
  vPlinth.receiveShadow = true;
  villa.add(vPlinth);
  const vCornice = new THREE.Mesh(new THREE.BoxGeometry(vw + 0.34, 0.22, vd + 0.34), materials.trim);
  vCornice.position.y = vh - 0.11;
  villa.add(vCornice);

  const vRoofH = 2.3;
  const vRoof = new THREE.Mesh(makeHipRoof(12.8, 9.5, vRoofH), materials.roofMats[0]);
  vRoof.position.y = vh;
  vRoof.castShadow = true;
  villa.add(vRoof);

  // Chimney clearing hip roof peak
  const vChimX = 2.4;
  const vRoofLocalY = computeRoofSurfaceY({ w: 12.8, d: 9.5, roofH: vRoofH, isGable: false, cx: vChimX, cz: 0 });
  const vCapY = vh + vRoofLocalY + 0.82;
  const vShaftH = Math.max(1.1, vCapY - (vh - 0.1));
  const vChim = new THREE.Mesh(new THREE.BoxGeometry(0.56, vShaftH, 0.56), materials.stoneBase);
  vChim.position.set(vChimX, vh - 0.1 + vShaftH / 2, 0);
  vChim.castShadow = true;
  villa.add(vChim);
  const vCap = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.14, 0.76), materials.trim);
  vCap.position.set(vChimX, vCapY, 0);
  villa.add(vCap);

  // Framed double-leaf Tuscan entrance with transom, pilasters, keystone & brass handles
  const vStepBot = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.1, 0.78), materials.stoneBase);
  vStepBot.position.set(0, 0.05, -vd / 2 - 0.36);
  villa.add(vStepBot);
  const vStepTop = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.1, 0.56), materials.stoneBase);
  vStepTop.position.set(0, 0.15, -vd / 2 - 0.24);
  villa.add(vStepTop);
  for (const sx of [-0.42, 0.42]) {
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.8, 2.08, 0.14), materials.doorPanel);
    leaf.position.set(sx, 1.24, -vd / 2 - 0.11);
    villa.add(leaf);
    for (const [py, ph] of [[0.62, 0.42], [1.26, 0.58], [1.9, 0.4]]) {
      const rp = new THREE.Mesh(new THREE.BoxGeometry(0.58, ph, 0.045), materials.doorPanel);
      rp.position.set(sx, py, -vd / 2 - 0.185);
      villa.add(rp);
    }
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.2, 0.06), materials.brass ?? materials.gold);
    handle.position.set(sx * 0.32, 1.15, -vd / 2 - 0.21);
    villa.add(handle);
  }
  const vAstragal = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.08, 0.06), materials.mullion ?? materials.iron);
  vAstragal.position.set(0, 1.24, -vd / 2 - 0.18);
  villa.add(vAstragal);
  const vTransomBar = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.1, 0.24), materials.trim);
  vTransomBar.position.set(0, 2.32, -vd / 2 - 0.14);
  villa.add(vTransomBar);
  const vTransom = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.26, 0.06), materials.windowPaneLit);
  vTransom.position.set(0, 2.50, -vd / 2 - 0.10);
  villa.add(vTransom);
  for (const sx of [-0.92, 0.92]) {
    const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.48, 0.24), materials.trim);
    jamb.position.set(sx, 1.42, -vd / 2 - 0.14);
    villa.add(jamb);
  }
  const vLintel = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.18, 0.3), materials.trim);
  vLintel.position.set(0, 2.70, -vd / 2 - 0.16);
  villa.add(vLintel);
  const vKey = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.34), materials.trim);
  vKey.position.set(0, 2.66, -vd / 2 - 0.18);
  villa.add(vKey);

  // Ground and upper framed mullioned windows with louvered shutters & sill corbels
  const vMulMat = materials.mullion ?? materials.iron;
  const addVillaWindow = (wx, wy, wz, rotY, lit = false) => {
    const wg = new THREE.Group();
    wg.position.set(wx, wy, wz);
    wg.rotation.y = rotY;
    const pane = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 1.24, 0.06),
      lit ? materials.windowPaneLit : materials.windowPane,
    );
    wg.add(pane);
    const vm = new THREE.Mesh(new THREE.BoxGeometry(0.045, 1.24, 0.085), vMulMat);
    vm.position.z = 0.024;
    wg.add(vm);
    const hm = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.04, 0.085), vMulMat);
    hm.position.set(0, 0.18, 0.024);
    wg.add(hm);
    for (const sx of [-0.54, 0.54]) {
      const jb = new THREE.Mesh(new THREE.BoxGeometry(0.13, 1.46, 0.16), materials.trim);
      jb.position.set(sx, 0, 0.035);
      wg.add(jb);
    }
    const sill = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.1, 0.22), materials.trim);
    sill.position.set(0, -0.68, 0.06);
    wg.add(sill);
    const hdr = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.12, 0.22), materials.trim);
    hdr.position.set(0, 0.70, 0.06);
    wg.add(hdr);
    const key = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.25), materials.trim);
    key.position.set(0, 0.68, 0.075);
    wg.add(key);
    for (const side of [-1, 1]) {
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.36, 1.26, 0.04), materials.shutter);
      leaf.position.set(side * 0.78, 0, 0.08);
      leaf.rotation.y = side * 0.18;
      wg.add(leaf);
    }
    villa.add(wg);
  };
  for (const wx of [-3.5, 3.5]) {
    addVillaWindow(wx, 1.7, -vd / 2 - 0.05, Math.PI, true);
    addVillaWindow(wx, 3.85, -vd / 2 - 0.05, Math.PI, wx > 0);
  }
  addVillaWindow(0, 3.85, -vd / 2 - 0.05, Math.PI, false);
  for (const wx of [-3.2, 0, 3.2]) {
    addVillaWindow(wx, 3.85, vd / 2 + 0.05, 0, wx === 0);
    if (wx !== 0) addVillaWindow(wx, 1.7, vd / 2 + 0.05, 0, false);
  }
  for (const xDir of [-1, 1]) {
    for (const wz of [-1.8, 1.8]) {
      addVillaWindow(xDir * (vw / 2 + 0.05), 3.7, wz, xDir > 0 ? Math.PI / 2 : -Math.PI / 2, wz < 0);
    }
  }

  group.add(villa);
  colliders.boxes.push({ x: vhX, z: vhZ, hw: 6.2, hd: 4.6, minY: vhY - 1, maxY: vhY + 8 });

  // Cypresses & olive grove bordering Val d'Oro
  const cyLeaves = [];
  const cyTrunks = [];
  const grove = [
    [252, 62], [250, 74], [258, 86], [336, 48], [342, 64],
    [340, 84], [328, 108], [288, 114], [292, 24], [318, 28],
  ];
  for (let i = 0; i < grove.length; i++) {
    const [tx, tz] = grove[i];
    const ty = vineyardHeightAt(tx, tz);
    const localL = [];
    const localT = [];
    buildOrganicCypressParts(localL, localT, tx, tz, 0.88 + rng() * 0.35, i * 2.1);
    for (const g of localL) { g.translate(0, ty, 0); cyLeaves.push(g); }
    for (const g of localT) { g.translate(0, ty, 0); cyTrunks.push(g); }
    colliders.circles.push({ x: tx, z: tz, r: 0.9, minY: ty, maxY: ty + 9 });
  }
  group.add(new THREE.Mesh(mergeSafe(cyLeaves), materials.foliage));
  group.add(new THREE.Mesh(mergeSafe(cyTrunks), materials.trunk));
}

/* ------------------------------------------------------------------ */
/* 3. Redrock Quarry & Timber Sawmill                                 */
/* ------------------------------------------------------------------ */

function addRedrockQuarryAndSawmill(world, materials, textures, colliders, rng, dynamic, relics, activities) {
  const group = new THREE.Group();
  group.name = 'redrock-quarry';
  world.add(group);
  spawnExpansionRelicPedestal(group, materials, textures, relics, colliders, {
    id: 'relic-quarry',
    name: "Sawmill Foreman's Ledger",
    x: -250,
    y: 0.45,
    z: 230,
  });
  activities.push({
    id: 'sawmill-activity',
    x: -254,
    z: 221,
    radius: 7.2,
    text: 'Inspect the Waterwheel & Timber Sawmill',
    type: 'sawmill',
  });

  // Stratified stepped redrock canyon cliffs around (-305, 260)
  const rockMat = new THREE.MeshStandardMaterial({
    map: textures.rock,
    normalMap: textures.rockNormal,
    normalScale: new THREE.Vector2(1.4, 1.4),
    roughnessMap: textures.rockRough,
    vertexColors: true,
    roughness: 0.94,
  });

  const cliffSpecs = [
    [-306, 268, 14, 1.45, 0.92, 1.15],
    [-286, 282, 12.5, 1.35, 0.85, 1.1],
    [-324, 244, 13, 1.2, 0.95, 1.3],
    [-264, 288, 10.5, 1.4, 0.72, 1.0],
    [-328, 214, 9.5, 1.1, 0.78, 1.2],
  ];
  const rockParts = [];
  for (let i = 0; i < cliffSpecs.length; i++) {
    const [rx, rz, r, sx, sy, sz] = cliffSpecs[i];
    const crag = makeSculptedRock(r, 2, i * 2.9 + 0.7, {
      scaleX: sx,
      scaleY: sy,
      scaleZ: sz,
      mossTop: false,
      baseHex: 0x8e4c30,
      highHex: 0xc57f51,
      uvScale: 0.16,
    });
    crag.translate(rx, r * sy * 0.35, rz);
    rockParts.push(crag);
    colliders.circles.push({ x: rx, z: rz, r: r * Math.max(sx, sz) * 0.68, minY: 0, maxY: 22 });
  }
  const cliffsMesh = new THREE.Mesh(mergeSafe(rockParts), rockMat);
  cliffsMesh.castShadow = true;
  cliffsMesh.receiveShadow = true;
  group.add(cliffsMesh);

  // Cut stone quarry blocks & wooden derrick crane
  const blockParts = [];
  for (const [bx, bz, s] of [
    [-284, 250, 2.2], [-281, 249.5, 2.1], [-282.5, 252, 2.0],
    [-276, 256, 2.4], [-279, 259, 1.9],
  ]) {
    const blk = new THREE.BoxGeometry(s, s * 0.65, s * 0.85);
    blk.rotateY(rng() * 0.3);
    blk.translate(bx, s * 0.325, bz);
    blockParts.push(blk);
    colliders.boxes.push({ x: bx, z: bz, hw: s * 0.52, hd: s * 0.52, minY: 0, maxY: 3 });
  }
  const stoneBlocks = new THREE.Mesh(mergeSafe(blockParts), materials.terracotta);
  stoneBlocks.castShadow = true;
  stoneBlocks.receiveShadow = true;
  group.add(stoneBlocks);

  // Ashlar stone millrace embankment framing the waterwheel along the linked quarry river
  const sluiceWall = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.72, 1.1), materials.stoneBase);
  sluiceWall.position.set(-254, 0.22, 219.9);
  sluiceWall.castShadow = true;
  sluiceWall.receiveShadow = true;
  group.add(sluiceWall);

  // Timber Sawmill Shed + Rotating Overshot Waterwheel at (-254, 224)
  const smX = -254;
  const smZ = 224;
  const sawmill = new THREE.Group();
  sawmill.position.set(smX, 0, smZ);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.45, 7.6), materials.wood);
  deck.position.y = 0.225;
  deck.receiveShadow = true;
  sawmill.add(deck);

  for (const px of [-4.6, 0, 4.6]) {
    for (const pz of [-3.3, 3.3]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.36, 4.4, 0.36), materials.trunk);
      post.position.set(px, 2.4, pz);
      post.castShadow = true;
      sawmill.add(post);
    }
  }
  const roof = new THREE.Mesh(makeGableRoof(11.6, 8.6, 2.6), materials.roofMats[1]);
  roof.position.y = 4.6;
  roof.castShadow = true;
  sawmill.add(roof);

  // Rotating wooden waterwheel on creek side (-z)
  const wheel = new THREE.Group();
  wheel.position.set(0, 2.2, -4.15);
  wheel.rotation.y = Math.PI / 2;
  const wParts = [];
  for (const oz of [-0.45, 0.45]) {
    const rim = new THREE.TorusGeometry(1.9, 0.14, 8, 22);
    rim.translate(0, 0, oz);
    wParts.push(rim);
  }
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const paddle = new THREE.BoxGeometry(0.12, 0.55, 1.05);
    paddle.rotateZ(a);
    paddle.translate(Math.cos(a) * 1.9, Math.sin(a) * 1.9, 0);
    wParts.push(paddle);
    const spoke = new THREE.BoxGeometry(0.12, 3.8, 0.12);
    spoke.rotateZ(a);
    wParts.push(spoke);
  }
  const wheelMesh = new THREE.Mesh(mergeSafe(wParts), materials.doorPanel);
  wheelMesh.castShadow = true;
  wheel.add(wheelMesh);
  sawmill.add(wheel);
  dynamic.waterwheel = wheelMesh;

  group.add(sawmill);
  colliders.boxes.push({ x: smX, z: smZ, hw: 5.5, hd: 4.1, minY: 0, maxY: 7 });

  // Stacked timber logs & frontier campfire camp
  const logParts = [];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 4 - row; col++) {
      const log = new THREE.CylinderGeometry(0.24, 0.25, 5.2, 8);
      log.rotateZ(Math.PI / 2);
      log.translate(-264, 0.26 + row * 0.42, 232 + col * 0.52 + row * 0.26);
      logParts.push(log);
    }
  }
  group.add(new THREE.Mesh(mergeSafe(logParts), materials.trunk));

  // Frontier campfire + canvas A-frame tent
  const cfX = -268;
  const cfZ = 242;
  const fireLight = new THREE.PointLight(0xff8e42, 5.0, 20, 2);
  fireLight.position.set(cfX, 1.0, cfZ);
  group.add(fireLight);
  dynamic.campfireLight = fireLight;

  const ember = new THREE.Mesh(
    new THREE.SphereGeometry(0.36, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xff9a44 }),
  );
  ember.position.set(cfX, 0.25, cfZ);
  group.add(ember);

  const tent = new THREE.Mesh(makeGableRoof(3.4, 4.2, 2.2), materials.awning);
  tent.position.set(cfX - 4.5, 0.02, cfZ + 2.5);
  tent.rotation.y = 0.55;
  tent.castShadow = true;
  group.add(tent);
}

/* ------------------------------------------------------------------ */
/* 4. West Timber Bridge & Frostcrest Pass Ruined Abbey               */
/* ------------------------------------------------------------------ */

function addWestTimberBridge(world, materials) {
  const group = new THREE.Group();
  group.position.set(WEST_BRIDGE.x, 0, WEST_BRIDGE.z);
  world.add(group);

  const L = WEST_BRIDGE.length;
  const W = WEST_BRIDGE.width;
  const deckY = (dz) =>
    WEST_BRIDGE.endY + (WEST_BRIDGE.midY - WEST_BRIDGE.endY) * Math.cos((dz / L) * Math.PI);

  const timberParts = [];
  const stoneParts = [];
  const segs = 22;

  for (let i = 0; i < segs; i++) {
    const z0 = -L / 2 + (i / segs) * L;
    const z1 = -L / 2 + ((i + 1) / segs) * L;
    const y0 = deckY(z0);
    const y1 = deckY(z1);
    const mz = (z0 + z1) / 2;
    const my = (y0 + y1) / 2;
    const len = Math.hypot(z1 - z0, y1 - y0);
    const pitch = Math.atan2(y1 - y0, z1 - z0);

    const plank = new THREE.BoxGeometry(W, 0.24, len + 0.06);
    plank.rotateX(-pitch);
    plank.translate(0, my - 0.1, mz);
    timberParts.push(plank);

    for (const side of [-1, 1]) {
      const rail = new THREE.BoxGeometry(0.18, 0.14, len + 0.08);
      rail.rotateX(-pitch);
      rail.translate(side * (W / 2 - 0.18), my + 0.92, mz);
      timberParts.push(rail);

      if (i % 2 === 0) {
        const post = new THREE.BoxGeometry(0.18, 1.05, 0.18);
        post.translate(side * (W / 2 - 0.18), my + 0.45, mz);
        timberParts.push(post);
      }
    }
  }

  for (const endSide of [-1, 1]) {
    const abutment = new THREE.BoxGeometry(W + 0.8, 1.6, 3.2);
    abutment.translate(0, 0.1, endSide * (L / 2 + 0.5));
    stoneParts.push(abutment);

    const ramp = new THREE.BoxGeometry(W - 0.2, 0.18, WEST_BRIDGE.rampLength + 0.5);
    ramp.rotateX(endSide * Math.atan2(WEST_BRIDGE.endY, WEST_BRIDGE.rampLength));
    ramp.translate(0, WEST_BRIDGE.endY * 0.5 - 0.04, endSide * (L / 2 + WEST_BRIDGE.rampLength / 2));
    timberParts.push(ramp);
  }

  const bridgeWood = new THREE.Mesh(mergeSafe(timberParts), materials.wood);
  bridgeWood.castShadow = true;
  bridgeWood.receiveShadow = true;
  group.add(bridgeWood);

  const abutments = new THREE.Mesh(mergeSafe(stoneParts), materials.stoneBase);
  abutments.castShadow = true;
  abutments.receiveShadow = true;
  group.add(abutments);
}

function addFrostcrestAbbey(world, materials, textures, colliders, rng, dynamic, relics) {
  const group = new THREE.Group();
  group.name = 'frostcrest-abbey';
  world.add(group);
  spawnExpansionRelicPedestal(group, materials, textures, relics, colliders, {
    id: 'relic-abbey',
    name: 'Abbey Silver Censer',
    x: -282,
    y: 14.5,
    z: -244,
  });

  // Alpine plateau terrain disk matching abbeyHeightAt(x, z)
  const size = ABBEY_PLATEAU.radius * 2.1;
  const platGeo = new THREE.PlaneGeometry(size, size, 52, 52);
  platGeo.rotateX(-Math.PI / 2);
  const pos = platGeo.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  const meadow = new THREE.Color(0x4b5c3c);
  const granite = new THREE.Color(0x757066);
  const frost = new THREE.Color(0xc9ccca);
  const c = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const wx = ABBEY_PLATEAU.x + pos.getX(i);
    const wz = ABBEY_PLATEAU.z + pos.getZ(i);
    const y = abbeyHeightAt(wx, wz);
    pos.setY(i, y - 0.04);
    const t = clamp(y / ABBEY_PLATEAU.height, 0, 1);
    c.copy(meadow).lerp(granite, clamp(t * 1.2, 0, 1));
    if (t > 0.78) c.lerp(frost, (t - 0.78) / 0.22 * 0.36);
    cols[i * 3] = c.r;
    cols[i * 3 + 1] = c.g;
    cols[i * 3 + 2] = c.b;
  }
  platGeo.computeVertexNormals();
  platGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));

  const platMat = new THREE.MeshStandardMaterial({
    map: textures.grass,
    normalMap: textures.grassNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    vertexColors: true,
    roughness: 0.94,
  });
  const platMesh = new THREE.Mesh(platGeo, platMat);
  platMesh.position.set(ABBEY_PLATEAU.x, 0, ABBEY_PLATEAU.z);
  platMesh.receiveShadow = true;
  group.add(platMesh);

  // Ruined Gothic Abbey atop the summit
  const ax = ABBEY_PLATEAU.x;
  const az = ABBEY_PLATEAU.z;
  const ay = ABBEY_PLATEAU.height;

  const abbey = new THREE.Group();
  abbey.position.set(ax, ay - 0.08, az);
  const stoneParts = [];

  // Stepped nave stone paving
  const naveFloor = new THREE.BoxGeometry(22, 0.36, 30);
  naveFloor.translate(0, 0.18, 0);
  stoneParts.push(naveFloor);

  // Six standing Gothic pointed arch bays along nave flanks
  const archShape = new THREE.Shape();
  archShape.moveTo(-2.4, 0);
  archShape.lineTo(-2.4, 5.2);
  archShape.lineTo(-1.3, 7.6);
  archShape.lineTo(1.3, 7.6);
  archShape.lineTo(2.4, 5.2);
  archShape.lineTo(2.4, 0);
  archShape.lineTo(1.45, 0);
  archShape.lineTo(1.45, 4.9);
  archShape.quadraticCurveTo(0.8, 6.4, 0, 6.8);
  archShape.quadraticCurveTo(-0.8, 6.4, -1.45, 4.9);
  archShape.lineTo(-1.45, 0);
  archShape.closePath();

  const archProto = new THREE.ExtrudeGeometry(archShape, { depth: 0.9, bevelEnabled: false });
  archProto.translate(0, 0, -0.45);
  archProto.rotateY(Math.PI / 2);

  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const zOff = -8 + i * 7.6;
      const arch = archProto.clone();
      arch.translate(side * 8.2, 0.3, zOff);
      stoneParts.push(arch);
    }
    colliders.boxes.push({
      x: ax + side * 8.2,
      z: az,
      hw: 0.85,
      hd: 12,
      minY: ay - 1,
      maxY: ay + 10,
    });
  }

  // North Sanctuary Gable Wall with Rose Window Ring
  const backLeft = new THREE.BoxGeometry(5.6, 10.5, 1.3);
  backLeft.translate(-6.2, 5.25, -13.5);
  const backRight = new THREE.BoxGeometry(5.6, 10.5, 1.3);
  backRight.translate(6.2, 5.25, -13.5);
  const backLintel = new THREE.BoxGeometry(7.2, 4.2, 1.3);
  backLintel.translate(0, 2.1, -13.5);
  const roseRing = new THREE.TorusGeometry(2.8, 0.45, 8, 20);
  roseRing.translate(0, 7.4, -13.5);
  stoneParts.push(backLeft, backRight, backLintel, roseRing);
  colliders.boxes.push({ x: ax, z: az - 13.5, hw: 9.5, hd: 1.0, minY: ay - 1, maxY: ay + 12 });

  // Carved stone altar + twin flickering braziers
  const altar = new THREE.BoxGeometry(3.8, 1.25, 1.8);
  altar.translate(0, 0.82, -10.2);
  stoneParts.push(altar);

  const abbeyMesh = new THREE.Mesh(mergeSafe(stoneParts), materials.castleStone);
  abbeyMesh.castShadow = true;
  abbeyMesh.receiveShadow = true;
  abbey.add(abbeyMesh);

  for (const bx of [-3.4, 3.4]) {
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.24, 0.65, 8), materials.iron);
    bowl.position.set(bx, 1.15, -10.2);
    abbey.add(bowl);

    const flame = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xffa64d }),
    );
    flame.position.set(bx, 1.55, -10.2);
    abbey.add(flame);

    const bLight = new THREE.PointLight(0xffa454, 4.5, 18, 2);
    bLight.position.set(ax + bx, ay + 2.0, az - 10.2);
    group.add(bLight);
    dynamic.brazierLights.push(bLight);
  }

  group.add(abbey);

  // Alpine pines framing Frostcrest Pass
  const pLeaves = [];
  const pTrunks = [];
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const dist = 28 + rng() * 24;
    const tx = ax + Math.cos(a) * dist;
    const tz = az + Math.sin(a) * dist;
    const ty = abbeyHeightAt(tx, tz);
    const localL = [];
    const localT = [];
    buildOrganicCypressParts(localL, localT, tx, tz, 1.05 + rng() * 0.45, i * 1.7);
    for (const g of localL) { g.translate(0, ty, 0); pLeaves.push(g); }
    for (const g of localT) { g.translate(0, ty, 0); pTrunks.push(g); }
  }
  group.add(new THREE.Mesh(mergeSafe(pLeaves), materials.foliage));
  group.add(new THREE.Mesh(mergeSafe(pTrunks), materials.trunk));
}

function spawnExpansionRelicPedestal(world, materials, textures, relics, colliders, spec) {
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
