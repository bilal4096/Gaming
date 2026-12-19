import * as THREE from 'three';
import { makeHipRoof, makeGableRoof, buildOrganicCypressParts } from './geometry.js';
import { pick } from './util.js';
import { CITY_SKY_BRIDGES, hasGarlandSupport } from './cityRules.js';

const UP = new THREE.Vector3(0, 1, 0);
const ONE = new THREE.Vector3(1, 1, 1);
const HALF_PI = Math.PI / 2;

/**
 * Builds Crestfall's four additional signature city-region courtyards:
 * - Guild Arcade (0, 75)
 * - Botanical Cloister & Apothecary Conservatory (-93, -7)
 * - Astronomer's Court & Brass Armillary Observatory (93, -61)
 * - Civic Amphitheater (93, 75)
 */
export function buildCityCourtyardAddition(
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
  helpers,
) {
  const { addBox, addStreetBench, spawnRelicPedestal, paint } = helpers;
  const { x, z, kind } = court;

  if (kind === 'guild_arcade') {
    addBox(b.trim, 19.6, 0.08, 15.2, x, 0.04, z, null);

    const pierXs = [-8.4, -4.2, 4.2, 8.4];
    const pierZs = [-6.2, 6.2];
    for (const px of pierXs) {
      for (const pz of pierZs) {
        addBox(b.stone, 0.95, 4.4, 0.95, x + px, 2.2, z + pz, null);
        addBox(b.trim, 1.18, 0.28, 1.18, x + px, 4.48, z + pz, null);
        addBox(b.trim, 1.15, 0.24, 1.15, x + px, 0.12, z + pz, null);
        colliders.circles.push({ x: x + px, z: z + pz, r: 0.65 });
      }
    }
    for (const px of [-8.4, 8.4]) {
      addBox(b.stone, 0.95, 4.4, 0.95, x + px, 2.2, z, null);
      addBox(b.trim, 1.18, 0.28, 1.18, x + px, 4.48, z, null);
      colliders.circles.push({ x: x + px, z, r: 0.65 });
    }

    addBox(b.trim, 17.8, 0.65, 1.05, x, 4.92, z - 6.2, null);
    addBox(b.trim, 17.8, 0.65, 1.05, x, 4.92, z + 6.2, null);
    addBox(b.trim, 1.05, 0.65, 13.4, x - 8.4, 4.92, z, null);
    addBox(b.trim, 1.05, 0.65, 13.4, x + 8.4, 4.92, z, null);

    const arcadeRoof = makeHipRoof(19.2, 14.8, 2.8);
    arcadeRoof.translate(x, 5.25, z);
    b.roofs[0].push(arcadeRoof);

    addBox(b.trim, 3.8, 1.4, 3.8, x, 7.6, z, null);
    const cupolaRoof = makeHipRoof(4.3, 4.3, 1.5);
    cupolaRoof.translate(x, 8.3, z);
    b.roofs[1].push(cupolaRoof);
    addBox(b.iron, 0.08, 0.9, 0.08, x, 10.1, z, null);

    const stallColors = [0xb23a2f, 0x3b6763, 0xc7a052, 0x7a483a];
    const stalls = [
      [-4.8, -2.9, stallColors[0]],
      [4.8, -2.9, stallColors[1]],
      [-4.8, 2.9, stallColors[2]],
      [4.8, 2.9, stallColors[3]],
    ];
    for (const [sx, sz, clothCol] of stalls) {
      addBox(b.wood, 3.1, 0.95, 1.4, x + sx, 0.52, z + sz, null);
      for (const px of [-1.4, 1.4]) {
        addBox(b.wood, 0.12, 2.35, 0.12, x + sx + px, 1.25, z + sz - 0.58, null);
      }
      const canopy = new THREE.PlaneGeometry(3.3, 1.9);
      canopy.rotateX(-HALF_PI + 0.18);
      canopy.translate(x + sx, 2.35, z + sz);
      paint(canopy, clothCol);
      b.cloth.push(canopy);
      const jar = new THREE.CylinderGeometry(0.18, 0.14, 0.42, 8);
      jar.translate(x + sx - 0.7, 1.2, z + sz);
      b.terracotta.push(jar);
      const crate = new THREE.BoxGeometry(0.55, 0.36, 0.45);
      crate.translate(x + sx + 0.55, 1.18, z + sz);
      paint(crate, clothCol);
      b.cloth.push(crate);
      colliders.boxes.push({ x: x + sx, z: z + sz, hw: 1.65, hd: 0.85, minY: 0, maxY: 2.5 });
    }

    for (const lx of [-4.2, 4.2]) {
      addBox(b.iron, 0.04, 0.95, 0.04, x + lx, 4.1, z, null);
      const globe = new THREE.CylinderGeometry(0.2, 0.16, 0.42, 6);
      globe.translate(x + lx, 3.55, z);
      b.lampGlass.push(globe);
    }
    const arcadeLight = new THREE.PointLight(0xffb56b, 2.4, 19, 1.6);
    arcadeLight.position.set(x, 3.8, z);
    world.add(arcadeLight);
    animated.brazierLights.push({ light: arcadeLight, boost: 0 });

    activities.push({
      id: 'guild-arcade-stalls',
      x,
      z,
      radius: 4.5,
      text: 'Browse the Guild Arcade cloth & spice stalls',
      type: 'arcade',
    });
    spawnRelicPedestal(world, materials, textures, relics, animated, colliders, {
      id: 'relic-guild-ledger',
      name: 'Crestfall Guild Ledger',
      x: x - 6.8,
      z,
    });
    return;
  }

  if (kind === 'botanical_cloister') {
    addBox(b.trim, 19.6, 0.08, 15.8, x, 0.04, z, null);

    const r = 4.1;
    const sides = 8;
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2 + Math.PI / 8;
      const nx = Math.cos(a);
      const nz = Math.sin(a);
      const mx = x + nx * r;
      const mz = z + nz * r;
      if (nz > 0.85) continue;

      const segW = 3.25;
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(mx, 0, mz),
        new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(nx, nz)),
        ONE,
      );
      addBox(b.stone, segW, 1.05, 0.42, 0, 0.56, 0, m);
      addBox(b.trim, segW + 0.12, 0.16, 0.54, 0, 1.12, 0, m);
      for (const px of [-segW * 0.42, 0, segW * 0.42]) {
        addBox(b.iron, 0.11, 3.1, 0.11, px, 2.7, 0, m);
      }
      addBox(b.iron, segW + 0.1, 0.16, 0.22, 0, 4.25, 0, m);
      colliders.circles.push({ x: mx, z: mz, r: 1.45 });
    }

    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xdaf0ea,
      roughness: 0.14,
      metalness: 0.05,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      side: THREE.DoubleSide,
      envMapIntensity: 1.4,
    });
    const domeGeo = new THREE.SphereGeometry(4.25, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.48);
    const domeMesh = new THREE.Mesh(domeGeo, glassMat);
    domeMesh.position.set(x, 4.25, z);
    domeMesh.renderOrder = 2;
    world.add(domeMesh);

    const wallGlassGeo = new THREE.CylinderGeometry(4.02, 4.02, 3.0, 8, 1, true, Math.PI * 0.22, Math.PI * 1.56);
    const wallGlass = new THREE.Mesh(wallGlassGeo, glassMat);
    wallGlass.position.set(x, 2.7, z);
    wallGlass.rotation.y = Math.PI;
    wallGlass.renderOrder = 2;
    world.add(wallGlass);

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const rib = new THREE.TorusGeometry(4.28, 0.06, 6, 16, Math.PI * 0.48);
      rib.rotateY(a);
      rib.translate(x, 4.25, z);
      b.iron.push(rib);
    }
    const cupola = new THREE.CylinderGeometry(0.65, 0.82, 0.85, 8);
    cupola.translate(x, 8.65, z);
    b.iron.push(cupola);
    const spire = new THREE.ConeGeometry(0.75, 0.9, 8);
    spire.translate(x, 9.5, z);
    b.iron.push(spire);

    const basin = new THREE.CylinderGeometry(1.15, 1.3, 0.85, 8);
    basin.translate(x, 0.45, z);
    b.stone.push(basin);
    const basinLip = new THREE.CylinderGeometry(1.26, 1.26, 0.14, 8);
    basinLip.translate(x, 0.92, z);
    b.trim.push(basinLip);
    const waterDisc = new THREE.Mesh(
      new THREE.CircleGeometry(1.02, 16),
      new THREE.MeshStandardMaterial({ color: 0x3b6d6c, roughness: 0.12, metalness: 0.2 }),
    );
    waterDisc.rotation.x = -HALF_PI;
    waterDisc.position.set(x, 0.91, z);
    world.add(waterDisc);
    colliders.circles.push({ x, z, r: 1.3 });

    const gardenLight = new THREE.PointLight(0xffcb82, 2.1, 16, 1.6);
    gardenLight.position.set(x, 3.8, z);
    world.add(gardenLight);
    animated.brazierLights.push({ light: gardenLight, boost: 0 });

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const bx = x + sx * 7.2;
        const bz = z + sz * 5.2;
        addBox(b.stone, 3.2, 0.56, 2.2, bx, 0.28, bz, null);
        addBox(b.trim, 3.36, 0.12, 2.36, bx, 0.58, bz, null);
        for (const ox of [-0.85, 0, 0.85]) {
          const herb = new THREE.IcosahedronGeometry(0.46, 1);
          herb.scale(1.1, 0.95, 1.1);
          herb.translate(bx + ox, 0.82, bz);
          b.foliage.push(herb);
        }
        colliders.boxes.push({ x: bx, z: bz, hw: 1.75, hd: 1.25, minY: 0, maxY: 1.5 });
      }
      buildOrganicCypressParts(b.cypress, b.trunk, x + sx * 8.2, z, 0.78, sx + 3.1);
      colliders.circles.push({ x: x + sx * 8.2, z, r: 0.65 });
    }

    activities.push({
      id: 'botanical-basin',
      x,
      z: z + 2.3,
      radius: 4.2,
      text: 'Inspect the Apothecary Conservatory & herb basin',
      type: 'conservatory',
    });
    spawnRelicPedestal(world, materials, textures, relics, animated, colliders, {
      id: 'relic-alembic',
      name: "Alchemist's Glass Alembic",
      x: x + 6.8,
      z,
    });
    return;
  }

  if (kind === 'astronomers_court') {
    addBox(b.trim, 19.6, 0.08, 15.8, x, 0.04, z, null);
    const dialBase = new THREE.CylinderGeometry(4.4, 4.6, 0.12, 24);
    dialBase.translate(x - 2.2, 0.12, z + 2.2);
    b.stone.push(dialBase);
    const dialRing = new THREE.TorusGeometry(3.8, 0.1, 8, 32);
    dialRing.rotateX(HALF_PI);
    dialRing.translate(x - 2.2, 0.19, z + 2.2);
    b.trim.push(dialRing);

    const ox = x + 3.2;
    const oz = z - 3.6;
    const tower = new THREE.CylinderGeometry(3.3, 3.6, 7.6, 16);
    tower.translate(ox, 3.8, oz);
    b.stone.push(tower);
    const cornice = new THREE.CylinderGeometry(3.65, 3.55, 0.36, 16);
    cornice.translate(ox, 7.7, oz);
    b.trim.push(cornice);
    const rotundaDoor = new THREE.BoxGeometry(1.5, 2.5, 0.2);
    rotundaDoor.translate(ox, 1.3, oz + 3.45);
    b.doorPanels.push(rotundaDoor);
    const rotundaWindow = new THREE.BoxGeometry(1.0, 1.6, 0.2);
    rotundaWindow.translate(ox, 5.2, oz + 3.3);
    b.litPanes.push(rotundaWindow);
    colliders.circles.push({ x: ox, z: oz, r: 3.7 });

    const copperMat = new THREE.MeshStandardMaterial({
      color: 0x4e7c71,
      roughness: 0.46,
      metalness: 0.42,
      envMapIntensity: 1.2,
    });
    const obsDome = new THREE.Mesh(
      new THREE.SphereGeometry(3.45, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
      copperMat,
    );
    obsDome.position.set(ox, 7.85, oz);
    obsDome.castShadow = true;
    obsDome.receiveShadow = true;
    world.add(obsDome);

    const brassMat = materials.gold;
    const scopeGroup = new THREE.Group();
    scopeGroup.position.set(ox, 9.2, oz);
    scopeGroup.rotation.y = -0.7;
    scopeGroup.rotation.x = -0.45;
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 4.4, 12), brassMat);
    tube.rotation.x = HALF_PI;
    tube.position.z = 2.6;
    scopeGroup.add(tube);
    const lensRing = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.05, 8, 16), materials.iron);
    lensRing.position.z = 4.8;
    scopeGroup.add(lensRing);
    world.add(scopeGroup);

    const ax = x - 2.2;
    const az = z + 2.2;
    const plinth = new THREE.CylinderGeometry(0.85, 1.05, 1.35, 12);
    plinth.translate(ax, 0.8, az);
    b.stone.push(plinth);
    const plinthCap = new THREE.CylinderGeometry(1.05, 0.95, 0.16, 12);
    plinthCap.translate(ax, 1.52, az);
    b.trim.push(plinthCap);
    colliders.circles.push({ x: ax, z: az, r: 1.2 });

    const armillary = new THREE.Group();
    armillary.position.set(ax, 3.05, az);
    const outerRing = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.065, 10, 32), brassMat);
    const midRing = new THREE.Mesh(new THREE.TorusGeometry(0.96, 0.055, 10, 28), brassMat);
    midRing.rotation.x = Math.PI / 3;
    const innerRing = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.045, 10, 24), materials.iron);
    innerRing.rotation.y = Math.PI / 4;
    const sunOrb = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 14, 12),
      new THREE.MeshStandardMaterial({
        color: 0xffd275,
        emissive: 0xffa638,
        emissiveIntensity: 1.4,
        roughness: 0.2,
        metalness: 0.8,
      }),
    );
    const axisSpear = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.9, 8), materials.iron);
    axisSpear.rotation.z = 0.42;
    armillary.add(outerRing, midRing, innerRing, sunOrb, axisSpear);
    world.add(armillary);

    animated.armillaries = animated.armillaries || [];
    animated.armillaries.push({ group: armillary, outerRing, midRing, innerRing, boost: 0 });

    const obsLight = new THREE.PointLight(0xffbe73, 2.0, 16, 1.6);
    obsLight.position.set(ax, 3.3, az);
    world.add(obsLight);
    animated.brazierLights.push({ light: obsLight, boost: 0 });

    addStreetBench(b, x - 6.8, z - 3.6, 0.4);
    colliders.circles.push({ x: x - 6.8, z: z - 3.6, r: 0.7 });

    activities.push({
      id: 'astronomers-armillary',
      x: ax,
      z: az + 1.6,
      radius: 4.4,
      text: 'Align the brass armillary & study the sky',
      type: 'observatory',
    });
    spawnRelicPedestal(world, materials, textures, relics, animated, colliders, {
      id: 'relic-celestial-chart',
      name: 'Celestial Astrolabe Chart',
      x: x + 6.8,
      z: z + 4.4,
    });
    return;
  }

  if (kind === 'amphitheater') {
    addBox(b.trim, 19.6, 0.08, 15.8, x, 0.04, z, null);

    const sx = x;
    const sz = z - 5.2;
    addBox(b.stone, 13.4, 0.85, 4.2, sx, 0.425, sz, null);
    addBox(b.wood, 12.8, 0.1, 3.8, sx, 0.89, sz, null);
    colliders.boxes.push({ x: sx, z: sz, hw: 6.8, hd: 2.2, minY: 0, maxY: 6.5 });

    for (const side of [-1, 1]) {
      addBox(b.trim, 1.4, 0.42, 1.6, sx + side * 7.4, 0.21, sz + 0.6, null);
    }

    addBox(b.stone, 12.2, 4.6, 0.85, sx, 3.15, sz - 1.75, null);
    for (const cx of [-5.2, -1.9, 1.9, 5.2]) {
      const col = new THREE.CylinderGeometry(0.28, 0.34, 4.6, 12);
      col.translate(sx + cx, 3.2, sz - 1.15);
      b.trim.push(col);
      addBox(b.trim, 0.84, 0.24, 0.84, sx + cx, 5.55, sz - 1.15, null);
    }
    addBox(b.trim, 12.6, 0.48, 1.5, sx, 5.9, sz - 1.4, null);
    const stageRoof = makeGableRoof(12.8, 1.9, 1.8);
    stageRoof.translate(sx, 6.14, sz - 1.4);
    b.roofs[0].push(stageRoof);

    for (const dx of [-3.55, 0, 3.55]) {
      const drape = new THREE.BoxGeometry(1.9, 3.6, 0.14);
      drape.translate(sx + dx, 2.8, sz - 1.25);
      paint(drape, 0x8d2b26);
      b.cloth.push(drape);
    }

    for (const fx of [-4.5, -1.5, 1.5, 4.5]) {
      addBox(b.iron, 0.34, 0.18, 0.28, sx + fx, 0.99, sz + 1.82, null);
      const glow = new THREE.BoxGeometry(0.24, 0.14, 0.16);
      glow.translate(sx + fx, 1.04, sz + 1.78);
      b.lampGlass.push(glow);
    }
    const stageLight = new THREE.PointLight(0xffa95a, 2.5, 18, 1.6);
    stageLight.position.set(sx, 2.6, sz + 1.2);
    world.add(stageLight);
    animated.brazierLights.push({ light: stageLight, boost: 0 });

    const tiers = [
      { r: 5.8, h: 0.48, depth: 1.08 },
      { r: 6.9, h: 0.96, depth: 1.08 },
      { r: 8.0, h: 1.44, depth: 1.14 },
    ];
    const startAngle = Math.PI * 0.06;
    const endAngle = Math.PI * 0.94;
    const makeArcRing = (rInner, rOuter, height, yBottom) => {
      const shape = new THREE.Shape();
      shape.absarc(0, 0, rOuter, startAngle, endAngle, false);
      shape.absarc(0, 0, rInner, endAngle, startAngle, true);
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: height,
        bevelEnabled: false,
        curveSegments: 32,
      });
      geo.rotateX(Math.PI / 2);
      geo.translate(x, yBottom + height, z - 1.5);
      return geo;
    };

    for (const tier of tiers) {
      const rIn = tier.r - tier.depth / 2;
      const rOut = tier.r + tier.depth / 2;
      b.stone.push(makeArcRing(rIn, rOut, tier.h, 0));
      b.trim.push(makeArcRing(rIn - 0.04, rOut + 0.05, 0.09, tier.h));
      if (tier.r > 7.5) {
        const colliderSteps = 9;
        for (let i = 0; i < colliderSteps; i++) {
          const a = startAngle + (i / (colliderSteps - 1)) * (endAngle - startAngle);
          colliders.circles.push({
            x: x + Math.cos(a) * tier.r,
            z: z - 1.5 + Math.sin(a) * tier.r,
            r: 0.9,
          });
        }
      }
    }

    activities.push({
      id: 'amphitheater-stage',
      x,
      z: z - 1.8,
      radius: 4.5,
      text: 'Step before the stage & recite a sonnet',
      type: 'amphitheater',
    });
    spawnRelicPedestal(world, materials, textures, relics, animated, colliders, {
      id: 'relic-poet-mask',
      name: "Laurel Poet's Mask",
      x: x - 7.6,
      z: z - 4.4,
    });
  }
}

/**
 * Adds elevated Florentine covered sky-bridges (passaggi) spanning narrow streets
 * and suspended boulevard lantern canopies so the entire city glows at dusk/night.
 */
export function addCitySkyBridgesAndGarlands(b, rng, helpers) {
  const { addBox, paint } = helpers;

  for (const br of CITY_SKY_BRIDGES) {
    const span = 11.6;
    const bw = 2.6;
    const bh = 2.55;
    const y = 5.5;

    // Stepped stone springer piers & carved corbels on both faces
    for (const sx of [-1, 1]) {
      addBox(b.stone, 1.35, 1.3, bw + 0.24, br.x + sx * (span / 2 - 0.8), y - 0.72, br.z, null);
      addBox(b.trim, 1.48, 0.16, bw + 0.36, br.x + sx * (span / 2 - 0.8), y - 0.08, br.z, null);
      for (const sz of [-1, 1]) {
        addBox(b.trim, 0.65, 0.34, 0.28, br.x + sx * (span / 2 - 1.55), y - 0.30, br.z + sz * (bw / 2 - 0.12), null);
        addBox(b.trim, 0.42, 0.32, 0.24, br.x + sx * (span / 2 - 1.85), y - 0.60, br.z + sz * (bw / 2 - 0.12), null);
      }
    }

    // Smooth extruded Renaissance segmental stone arch soffit rib with keystone
    const archSpanHalf = span * 0.43;
    const archRise = 0.88;
    const archThick = 0.32;
    const archShape = new THREE.Shape();
    archShape.moveTo(-archSpanHalf, -0.96);
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      const ax = -archSpanHalf + t * archSpanHalf * 2;
      const ay = -0.96 + Math.sin(t * Math.PI) * archRise;
      archShape.lineTo(ax, ay + archThick);
    }
    for (let i = 20; i >= 0; i--) {
      const t = i / 20;
      const ax = -archSpanHalf + t * archSpanHalf * 2;
      const ay = -0.96 + Math.sin(t * Math.PI) * archRise;
      archShape.lineTo(ax, ay);
    }
    archShape.closePath();
    for (const sz of [-1, 1]) {
      const rib = new THREE.ExtrudeGeometry(archShape, {
        depth: 0.34,
        bevelEnabled: false,
      });
      rib.translate(br.x, y, br.z + sz * (bw / 2 - 0.02) - 0.17);
      b.trim.push(rib);
      addBox(b.trim, 0.46, 0.56, 0.44, br.x, y + 0.08, br.z + sz * (bw / 2 + 0.02), null);
    }

    // Deck, moulded stringcourse, plastered gallery body, cornice & pitched roof
    addBox(b.trim, span + 0.16, 0.24, bw + 0.36, br.x, y + 0.02, br.z, null);
    addBox(b.bodies[Math.floor(rng() * b.bodies.length)], span, bh, bw, br.x, y + bh / 2 + 0.14, br.z, null);
    addBox(b.trim, span + 0.24, 0.14, bw + 0.32, br.x, y + bh + 0.16, br.z, null);
    for (let dx = -4.2; dx <= 4.2; dx += 1.4) {
      for (const sz of [-1, 1]) {
        addBox(b.trim, 0.14, 0.16, 0.16, br.x + dx, y + bh + 0.04, br.z + sz * (bw / 2 + 0.08), null);
      }
    }
    const roof = makeGableRoof(span + 0.6, bw + 0.72, 1.02);
    roof.translate(br.x, y + bh + 0.24, br.z);
    b.roofs[1].push(roof);
    addBox(b.terracotta, span + 0.52, 0.14, 0.24, br.x, y + bh + 1.28, br.z, null);

    // Framed mullioned Renaissance gallery windows with sills, hoods & keystones
    for (const wx of [-3.3, -1.1, 1.1, 3.3]) {
      for (const sz of [-1, 1]) {
        const wz = br.z + sz * (bw / 2 + 0.02);
        const wOut = sz * 0.03;
        addBox(rng() < 0.48 ? b.litPanes : b.panes, 0.82, 1.22, 0.045, br.x + wx, y + 1.42, wz, null);
        // Dark-bronze cross muntins
        addBox(b.mullion, 0.04, 1.22, 0.065, br.x + wx, y + 1.42, wz + wOut * 0.55, null);
        addBox(b.mullion, 0.84, 0.04, 0.065, br.x + wx, y + 1.62, wz + wOut * 0.55, null);
        // Moulded stone surround, sill lip, hood cornice & keystone
        addBox(b.trim, 0.11, 1.40, 0.14, br.x + wx - 0.46, y + 1.42, wz + wOut * 0.65, null);
        addBox(b.trim, 0.11, 1.40, 0.14, br.x + wx + 0.46, y + 1.42, wz + wOut * 0.65, null);
        addBox(b.trim, 1.12, 0.10, 0.22, br.x + wx, y + 0.75, wz + wOut * 1.1, null);
        addBox(b.trim, 1.14, 0.11, 0.20, br.x + wx, y + 2.11, wz + wOut * 1.1, null);
        addBox(b.trim, 0.18, 0.18, 0.24, br.x + wx, y + 2.09, wz + wOut * 1.35, null);
      }
    }

    // Hanging hexagonal wrought-iron lantern cage with brass finial under arch crown
    addBox(b.iron, 0.045, 0.52, 0.045, br.x, y - 0.36, br.z, null);
    const lCap = new THREE.CylinderGeometry(0.22, 0.22, 0.04, 6);
    lCap.translate(br.x, y - 0.58, br.z);
    b.iron.push(lCap);
    const lantern = new THREE.CylinderGeometry(0.16, 0.125, 0.38, 6);
    lantern.translate(br.x, y - 0.78, br.z);
    b.lampGlass.push(lantern);
    const lHood = new THREE.ConeGeometry(0.28, 0.22, 6);
    lHood.translate(br.x, y - 0.48, br.z);
    b.iron.push(lHood);
    const lBase = new THREE.CylinderGeometry(0.135, 0.12, 0.04, 6);
    lBase.translate(br.x, y - 0.98, br.z);
    b.iron.push(lBase);
    const lFinial = new THREE.SphereGeometry(0.042, 6, 5);
    lFinial.translate(br.x, y - 1.03, br.z);
    b.brass.push(lFinial);
  }

  const avenues = [
    { x0: -98, x1: 98, z: 34.2, axis: 'x', step: 14 },
    { x0: -98, x1: 98, z: 61.5, axis: 'x', step: 14 },
    { x0: -98, x1: 98, z: 88.5, axis: 'x', step: 16 },
    { z0: 41, z1: 109, x: -15.5, axis: 'z', step: 8 },
    { z0: 41, z1: 109, x: 15.5, axis: 'z', step: 8 },
  ];

  const flagPalette = [0xb23a2f, 0xe3d4b8, 0xc7a052, 0x427374];
  for (const av of avenues) {
    if (av.axis === 'x') {
      for (let gx = av.x0; gx <= av.x1; gx += av.step) {
        if (!hasGarlandSupport(gx, 'x', av.z)) continue;
        addBox(b.iron, 0.04, 0.04, 11.4, gx, 6.95, av.z, null);
        for (const offset of [-2.4, 2.4]) {
          const drop = new THREE.CylinderGeometry(0.15, 0.12, 0.34, 6);
          drop.translate(gx, 6.66, av.z + offset);
          b.lampGlass.push(drop);
        }
        const pennant = new THREE.PlaneGeometry(0.32, 0.48);
        pennant.translate(gx, 6.68, av.z);
        paint(pennant, pick(rng, flagPalette));
        b.cloth.push(pennant);
      }
    } else {
      for (let gz = av.z0; gz <= av.z1; gz += av.step) {
        if (!hasGarlandSupport(gz, 'z', av.x)) continue;
        addBox(b.iron, 10.8, 0.04, 0.04, av.x, 7.1, gz, null);
        for (const offset of [-2.2, 2.2]) {
          const drop = new THREE.CylinderGeometry(0.15, 0.12, 0.34, 6);
          drop.translate(av.x + offset, 6.8, gz);
          b.lampGlass.push(drop);
        }
      }
    }
  }
}

/**
 * Adds district-specific street props to regular townhouse blocks so the
 * Artisan (west), Merchant (east), and Scholar (north) quarters read distinctly.
 */
export function addQuadrantProps(b, block, colliders, rng, helpers) {
  const { addBox, paint } = helpers;
  const { x, z, w, d } = block;

  if (x <= -62 && rng() < 0.48) {
    const px = x + (rng() - 0.5) * w * 0.4;
    const pz = z + (rng() < 0.5 ? 1 : -1) * (d / 2 + 1.55);
    for (const sx of [-0.65, 0.65]) {
      addBox(b.wood, 0.08, 1.55, 0.08, px + sx, 0.78, pz, null);
    }
    addBox(b.wood, 1.45, 0.08, 0.08, px, 1.52, pz, null);
    const bolt = new THREE.PlaneGeometry(1.05, 0.92);
    bolt.translate(px, 1.05, pz);
    paint(bolt, pick(rng, [0xa9573f, 0x3b6763, 0xc7a052, 0x6f4354]));
    b.cloth.push(bolt);
    colliders.circles.push({ x: px, z: pz, r: 0.75 });
  }

  if (x >= 62 && rng() < 0.52) {
    const cx = x + (rng() - 0.5) * w * 0.42;
    const cz = z + (rng() < 0.5 ? 1 : -1) * (d / 2 + 1.45);
    for (const ox of [-0.34, 0.34]) {
      const cask = new THREE.CylinderGeometry(0.28, 0.28, 0.72, 10);
      cask.translate(cx + ox, 0.36, cz);
      b.wood.push(cask);
    }
    const topCask = new THREE.CylinderGeometry(0.26, 0.26, 0.7, 10);
    topCask.rotateZ(HALF_PI);
    topCask.translate(cx, 0.92, cz);
    b.wood.push(topCask);
    colliders.circles.push({ x: cx, z: cz, r: 0.8 });
  }

  if (z <= -34 && rng() < 0.42) {
    const fx = x + (rng() < 0.5 ? -1 : 1) * (w / 2 + 1.45);
    const fz = z + (rng() - 0.5) * d * 0.3;
    const pot = new THREE.CylinderGeometry(0.42, 0.34, 0.65, 8);
    pot.translate(fx, 0.32, fz);
    b.stone.push(pot);
    const bush = new THREE.IcosahedronGeometry(0.45, 1);
    bush.scale(1, 1.35, 1);
    bush.translate(fx, 0.98, fz);
    b.cypress.push(bush);
    colliders.circles.push({ x: fx, z: fz, r: 0.6 });
  }
}
