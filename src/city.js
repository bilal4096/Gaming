import * as THREE from 'three';
import { mulberry32, pick } from './util.js';
import { mergeSafe, makeHipRoof, makeGableRoof } from './geometry.js';
import { sampleFoothillHeight } from './mountainTerrain.js';
import { buildLandmarks } from './landmarks.js';
import { buildProps } from './props.js';
import { buildScenery } from './scenery.js';
import { buildDistricts } from './district.js';
import { buildWonders } from './wonders.js';
import { buildExpansion } from './expansion.js';
import { buildRoads } from './roads.js';
import { createLife } from './life.js';
import {
  addPalazzoShell,
  addPalazzoRoom,
  addInteriorColliders,
} from './interior.js';
import { computeRoofFeatureLayout, computeRoofSurfaceY } from './houseRules.js';
import { PIAZZA_PALAZZI } from './cityRules.js';
import { buildCityEnhancement } from './cityEnhancement.js';

/**
 * Assembles the whole city: piazza, palazzi, windows, far skyline, hills,
 * then hands off landmark and prop construction.
 */
export function buildWorld(scene, materials, textures, atmosphere) {
  const rng = mulberry32(14761476);
  const world = new THREE.Group();
  scene.add(world);

  addGround(world, materials, textures);
  addHills(world, materials);

  // Axis-aligned blockers for the on-foot camera. Buildings are boxes; round
  // props (fountain, trees, stalls) are circles.
  const colliders = { boxes: [], circles: [] };
  const interiors = [];
  const scenery = buildScenery(world, materials, textures, rng, atmosphere, scene, colliders);

  const collector = {
    windowFrames: [],
    windowSashes: [],
    windowPediments: [],
    windowPanes: [],
    litPanes: [],
    shutters: [],
    shutterColors: [],
    balconies: [],
    balconyIron: [],
    balconyBrass: [],
    doorFrames: [],
    doorPanels: [],
    doorGlass: [],
    doorIron: [],
    doorBrass: [],
    sconceGlass: [],
    chimneys: [],
  };

  // Hero palazzi ringing the piazza. front = direction of the main doorway.
  const palazzi = PIAZZA_PALAZZI;

  for (const spec of palazzi) {
    const room = addPalazzo(world, spec, materials, textures, collector, rng);
    if (spec.interior) {
      addInteriorColliders(colliders, spec);
    } else {
      colliders.boxes.push({ x: spec.x, z: spec.z, hw: spec.w / 2, hd: spec.d / 2 });
    }
    if (room) interiors.push(room);
  }

  // The neighbourhoods around the piazza share the same palette and sun as the
  // hero palazzi; they use their own RNG so the square itself stays identical.
  const districts = buildDistricts(world, materials, textures, colliders);
  buildLandmarks(world, materials, colliders);
  const props = buildProps(world, materials, textures, rng, colliders);
  const cityEnhance = buildCityEnhancement(world, materials, textures, colliders);
  const wonders = buildWonders(world, materials, textures, colliders, rng);
  const expansion = buildExpansion(world, materials, textures, colliders);
  const roads = buildRoads(world, materials, textures, colliders, atmosphere);
  const life = createLife(world, textures);

  createInstances(world, materials, collector);

  return {
    world,
    update(t, dt, weather = 'clear') {
      props.update(t, dt);
      cityEnhance.update(t);
      scenery.update(t, dt);
      districts.update(t, dt);
      wonders.update(t, dt, atmosphere, weather);
      expansion.update(t, dt, atmosphere, weather);
      roads.update(t, dt, weather);
      for (const room of interiors) room.update(t, dt);
    },
    colliders,
    viewpoints: props.viewpoints,
    districts,
    scenery,
    activities: [
      ...districts.activities,
      ...(expansion.activities || []),
      ...(scenery.activities || []),
    ],
    relics: [
      ...districts.relics,
      ...(expansion.relics || []),
      ...(scenery.relics || []),
    ],
    roads,
    life,
    railway: expansion.railway,
    vanitasRegion: expansion.vanitasRegion,
  };
}

/* ------------------------------------------------------------------ */
/* Ground and horizon                                                  */
/* ------------------------------------------------------------------ */

function addGround(world, materials, textures) {
  const earth = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2400), materials.earth);
  earth.rotation.x = -Math.PI / 2;
  earth.position.set(160, -0.07, 40);
  earth.receiveShadow = true;
  world.add(earth);

  const cityStone = new THREE.MeshStandardMaterial({
    map: textures.paving,
    normalMap: textures.pavingNormal,
    normalScale: new THREE.Vector2(0.72, 0.72),
    color: 0xc9b9a0,
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.28,
  });
  const city = new THREE.Mesh(new THREE.PlaneGeometry(300, 280), cityStone);
  city.rotation.x = -Math.PI / 2;
  city.position.set(0, 0, -18);
  city.receiveShadow = true;
  world.add(city);

  const plazaMat = new THREE.MeshStandardMaterial({
    map: textures.plaza,
    normalMap: textures.plazaNormal,
    normalScale: new THREE.Vector2(0.82, 0.82),
    color: 0xd0c1a8,
    roughness: 0.95,
    metalness: 0.0,
    envMapIntensity: 0.34,
  });
  const plaza = new THREE.Mesh(new THREE.PlaneGeometry(58, 48), plazaMat);
  plaza.rotation.x = -Math.PI / 2;
  plaza.position.set(0, 0.012, -4);
  plaza.receiveShadow = true;
  world.add(plaza);

  const lipMat = materials.darkStone;
  const lipH = 0.09;
  const lips = [
    [0, 20.05, 58.6, 0.5],
    [0, -28.05, 58.6, 0.5],
    [-29.05, -4, 0.5, 48.4],
    [29.05, -4, 0.5, 48.4],
  ];
  for (const [x, z, sx, sz] of lips) {
    const lip = new THREE.Mesh(new THREE.BoxGeometry(sx, lipH, sz), lipMat);
    lip.position.set(x, lipH / 2, z);
    lip.receiveShadow = true;
    world.add(lip);
  }

  const ring = new THREE.Mesh(new THREE.RingGeometry(5.1, 6.15, 64), materials.darkStone);
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(-8, 0.025, -10);
  ring.receiveShadow = true;
  world.add(ring);

  // Renaissance inlaid weathered travertine paving bands framing the Piazza bays
  const inlayMat = new THREE.MeshStandardMaterial({
    normalMap: textures.ashlarNormal,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughnessMap: textures.ashlarRough,
    color: 0xbcae95,
    roughness: 0.96,
    envMapIntensity: 0.36,
  });
  const inlayParts = [];
  for (const ix of [-20, -8, 4, 16]) {
    const bandZ = new THREE.BoxGeometry(0.28, 0.014, 47.4);
    bandZ.translate(ix, 0.016, -4);
    inlayParts.push(bandZ);
  }
  for (const iz of [-20, -10, 0, 10]) {
    const bandX = new THREE.BoxGeometry(57.4, 0.014, 0.28);
    bandX.translate(0, 0.016, iz);
    inlayParts.push(bandX);
  }
  const inlayOuter = new THREE.RingGeometry(6.8, 7.12, 64);
  inlayOuter.rotateX(-Math.PI / 2);
  inlayOuter.translate(-8, 0.022, -10);
  inlayParts.push(inlayOuter);
  const inlayMesh = new THREE.Mesh(mergeSafe(inlayParts), inlayMat);
  inlayMesh.receiveShadow = true;
  world.add(inlayMesh);
}

function addHills(world, materials) {
  // High-resolution displaced rocky ridges & sub-alpine foothills leading into the alpine massif.
  addHillRing(world, 465, 22, 48, materials.hillsNear, 1.7, 0x263d26, 0x5d6262, {
    radialWidth: 165,
    radialSteps: 14,
    segments: 240,
    ridgeScale: 0.0052,
    crestPos: 0.58,
    snowLine: 999,
    gaps: [
      { angle: 0.0, width: 0.44, feather: 0.14 },
      { angle: 0.897, width: 0.58, feather: 0.16 },
      { angle: Math.PI / 2, width: 0.62, feather: 0.16 },
    ],
  });
  addHillRing(world, 645, 44, 82, materials.hillsFar, 4.3, 0x2a4030, 0x586370, {
    radialWidth: 230,
    radialSteps: 14,
    segments: 256,
    ridgeScale: 0.0038,
    crestPos: 0.56,
    snowLine: 118,
    gaps: [
      { angle: 0.0, width: 0.36, feather: 0.15 },
      { angle: Math.PI / 2, width: 0.46, feather: 0.16 },
    ],
  });
  addHillRing(world, 880, 68, 128, materials.hillsFar, 7.6, 0x314350, 0x627080, {
    radialWidth: 320,
    radialSteps: 16,
    segments: 272,
    ridgeScale: 0.0029,
    crestPos: 0.54,
    snowLine: 142,
    gaps: [
      { angle: 0.0, width: 0.24, feather: 0.18 },
      { angle: Math.PI / 2, width: 0.28, feather: 0.18 },
    ],
  });
}

function addHillRing(world, radius, base, amplitude, material, seed, bottomHex, topHex, options = {}) {
  const segments = options.segments ?? 240;
  const radialSteps = options.radialSteps ?? 14;
  const radialWidth = options.radialWidth ?? radius * 0.28;
  const innerR = radius - radialWidth * 0.52;
  const outerR = radius + radialWidth * 0.48;
  const ridgeScale = options.ridgeScale ?? 0.0042;
  const crestPos = options.crestPos ?? 0.56;
  const snowLine = options.snowLine ?? 999;
  const gaps = options.gaps ?? (options.gapAngle !== undefined ? [{ angle: options.gapAngle, width: options.gapWidth }] : []);

  const ringCols = radialSteps + 1;
  const positions = new Float32Array((segments + 1) * ringCols * 3);
  const uvs = new Float32Array((segments + 1) * ringCols * 2);
  const indices = [];

  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const cosA = Math.cos(a);
    const sinA = Math.sin(a);
    for (let j = 0; j < ringCols; j++) {
      const u = j / radialSteps;
      const r = innerR + (outerR - innerR) * u;
      const x = cosA * r;
      const z = sinA * r - 20;
      const y = sampleFoothillHeight(x, z, u, a, {
        base,
        amplitude,
        seed,
        gaps,
        ridgeScale,
        crestPos,
      });
      const vIdx = i * ringCols + j;
      positions[vIdx * 3] = x;
      positions[vIdx * 3 + 1] = y;
      positions[vIdx * 3 + 2] = z;
      uvs[vIdx * 2] = x * 0.022;
      uvs[vIdx * 2 + 1] = z * 0.022;
    }
  }

  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < radialSteps; j++) {
      const a = i * ringCols + j;
      const b = a + 1;
      const c = (i + 1) * ringCols + j;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  // Slope- & elevation-aware vertex coloring: deep forest base, dark slate-granite cliff ribs, subtle snow crests.
  const norm = geometry.attributes.normal;
  const colors = new Float32Array((segments + 1) * ringCols * 3);
  const bottom = new THREE.Color(bottomHex);
  const rock = new THREE.Color(topHex);
  const cliff = new THREE.Color(0x3a4654);
  const scree = new THREE.Color(0x747066);
  const snow = new THREE.Color(0xe0e4e9);
  const col = new THREE.Color();

  const maxH = base + amplitude * 1.45;
  for (let v = 0; v < norm.count; v++) {
    const y = positions[v * 3 + 1];
    const ny = Math.abs(norm.getY(v));
    const hT = THREE.MathUtils.clamp((y + 2) / Math.max(1, maxH), 0, 1);
    const steep = 1 - THREE.MathUtils.smoothstep(ny, 0.44, 0.90);

    col.copy(bottom).lerp(rock, THREE.MathUtils.clamp(hT * 0.85 + steep * 0.72, 0, 1));
    if (steep > 0.20) {
      col.lerp(cliff, (steep - 0.20) * 0.80);
    } else if (hT > 0.56) {
      col.lerp(scree, (hT - 0.56) * 0.48);
    }
    if (y > snowLine) {
      const sMix = THREE.MathUtils.clamp((y - snowLine) / 48, 0, 1);
      const hold = THREE.MathUtils.smoothstep(ny, 0.36, 0.78);
      col.lerp(snow, sMix * (0.20 + 0.80 * hold));
    }
    colors[v * 3] = col.r;
    colors[v * 3 + 1] = col.g;
    colors[v * 3 + 2] = col.b;
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.receiveShadow = false;
  world.add(mesh);
}

/* ------------------------------------------------------------------ */
/* Palazzi                                                             */
/* ------------------------------------------------------------------ */

const FACE_ROTATION = {
  pz: 0,
  nz: Math.PI,
  px: Math.PI / 2,
  nx: -Math.PI / 2,
};

function addPalazzo(world, spec, materials, textures, collector, rng) {
  const { x, z, w, d, h, front } = spec;
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.updateMatrix();
  const groupMatrix = group.matrix.clone();
  world.add(group);

  const plaster = pick(rng, materials.plasters);
  if (spec.interior) {
    addPalazzoShell(group, spec, materials, plaster);
  } else {
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), plaster);
    body.position.y = h / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.24, 1.5, d + 0.24), materials.stoneBase);
    plinth.position.y = 0.75;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    group.add(plinth);

    const plinthCap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.36, 0.16, d + 0.36), materials.trim);
    plinthCap.position.y = 1.54;
    plinthCap.receiveShadow = true;
    group.add(plinthCap);

    const belt = new THREE.Mesh(new THREE.BoxGeometry(w + 0.38, 0.22, d + 0.38), materials.trim);
    belt.position.y = 3.16;
    belt.receiveShadow = true;
    group.add(belt);

    const beltShadow = new THREE.Mesh(new THREE.BoxGeometry(w + 0.26, 0.12, d + 0.26), materials.stoneBase);
    beltShadow.position.y = 3.01;
    beltShadow.receiveShadow = true;
    group.add(beltShadow);

    // Subtle upper-floor stone stringcourses articulating every storey
    for (let sy = 6.2; sy < h - 1.4; sy += 3.1) {
      const course = new THREE.Mesh(new THREE.BoxGeometry(w + 0.24, 0.14, d + 0.24), materials.trim);
      course.position.y = sy;
      course.receiveShadow = true;
      group.add(course);
    }

    // Carved stone corner pilasters articulating palazzo edges
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const pilaster = new THREE.Mesh(new THREE.BoxGeometry(0.44, h - 0.1, 0.44), materials.trim);
        pilaster.position.set(sx * (w / 2 - 0.1), h / 2, sz * (d / 2 - 0.1));
        pilaster.castShadow = true;
        pilaster.receiveShadow = true;
        group.add(pilaster);
      }
    }
  }

  const cornice = new THREE.Mesh(new THREE.BoxGeometry(w + 0.62, 0.36, d + 0.62), materials.trim);
  cornice.position.y = h + 0.14;
  cornice.castShadow = true;
  cornice.receiveShadow = true;
  group.add(cornice);

  const fascia = new THREE.Mesh(new THREE.BoxGeometry(w + 0.42, 0.24, d + 0.42), materials.stoneBase);
  fascia.position.y = h - 0.14;
  fascia.receiveShadow = true;
  group.add(fascia);

  // Carved stone cornice modillions (corbel brackets) under the overhang
  const bracketParts = [];
  const bxCount = Math.max(3, Math.round(w / 1.9));
  for (let i = 0; i <= bxCount; i++) {
    const bx = -w / 2 + 0.55 + (i / bxCount) * (w - 1.1);
    for (const sz of [-1, 1]) {
      const bGeo = new THREE.BoxGeometry(0.18, 0.26, 0.24);
      bGeo.translate(bx, h - 0.28, sz * (d / 2 + 0.12));
      bracketParts.push(bGeo);
    }
  }
  const bzCount = Math.max(3, Math.round(d / 1.9));
  for (let i = 0; i <= bzCount; i++) {
    const bz = -d / 2 + 0.55 + (i / bzCount) * (d - 1.1);
    for (const sx of [-1, 1]) {
      const bGeo = new THREE.BoxGeometry(0.24, 0.26, 0.18);
      bGeo.translate(sx * (w / 2 + 0.12), h - 0.28, bz);
      bracketParts.push(bGeo);
    }
  }
  if (!spec.interior) {
    // Alternating carved limestone quoins along all four corners
    for (let y = 1.75; y < h - 0.6; y += 0.72) {
      const longX = Math.round(y * 1.4) % 2 === 0;
      const qW = longX ? 0.68 : 0.44;
      const qD = longX ? 0.44 : 0.68;
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const quoin = new THREE.BoxGeometry(qW, 0.34, qD);
          quoin.translate(sx * (w / 2 - qW / 2 + 0.08), y, sz * (d / 2 - qD / 2 + 0.08));
          bracketParts.push(quoin);
        }
      }
    }
  }
  const modillionsGeo = mergeSafe(bracketParts);
  if (modillionsGeo) {
    const modillions = new THREE.Mesh(modillionsGeo, materials.trim);
    modillions.castShadow = true;
    modillions.receiveShadow = true;
    group.add(modillions);
  }

  const roofH = 2.0 + Math.min(2.0, Math.min(w, d) * 0.12);
  let isGable = false;
  let activeRoofH = 0;

  if (spec.flatRoof) {
    // Flat terrace deck over the main cornice + solid belvedere attic storey
    // supporting the Hourstone rooftop lookout (ROOFTOP at y = 15.99).
    const lowerRoofSlab = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.24, 0.22, d + 0.24),
      materials.stoneBase,
    );
    lowerRoofSlab.position.y = h + 0.23;
    lowerRoofSlab.castShadow = true;
    lowerRoofSlab.receiveShadow = true;
    group.add(lowerRoofSlab);

    const belvedereTop = 15.77;
    const belvedereBottom = h + 0.33;
    const belvedereH = belvedereTop - belvedereBottom;
    const belvedereZ = -0.1; // world z = 25.9, aligned with ROOFTOP
    const belvedereW = 12.0;
    const belvedereD = 7.2;

    const belvedereBody = new THREE.Mesh(
      new THREE.BoxGeometry(belvedereW, belvedereH, belvedereD),
      plaster,
    );
    belvedereBody.position.set(0, belvedereBottom + belvedereH / 2, belvedereZ);
    belvedereBody.castShadow = true;
    belvedereBody.receiveShadow = true;
    group.add(belvedereBody);

    const belvedereBase = new THREE.Mesh(
      new THREE.BoxGeometry(belvedereW + 0.22, 0.45, belvedereD + 0.22),
      materials.stoneBase,
    );
    belvedereBase.position.set(0, belvedereBottom + 0.22, belvedereZ);
    belvedereBase.receiveShadow = true;
    group.add(belvedereBase);

    const belvedereCornice = new THREE.Mesh(
      new THREE.BoxGeometry(belvedereW + 0.46, 0.3, belvedereD + 0.46),
      materials.trim,
    );
    belvedereCornice.position.set(0, belvedereTop - 0.15, belvedereZ);
    belvedereCornice.castShadow = true;
    belvedereCornice.receiveShadow = true;
    group.add(belvedereCornice);

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const pilaster = new THREE.Mesh(
          new THREE.BoxGeometry(0.38, belvedereH, 0.38),
          materials.trim,
        );
        pilaster.position.set(
          sx * (belvedereW / 2 - 0.12),
          belvedereBottom + belvedereH / 2,
          belvedereZ + sz * (belvedereD / 2 - 0.12),
        );
        group.add(pilaster);
      }
    }

    // Small clerestory windows on north & south faces of the belvedere attic
    for (const wx of [-3.4, 0, 3.4]) {
      for (const zDir of [-1, 1]) {
        const winLocal = new THREE.Matrix4().compose(
          new THREE.Vector3(wx, belvedereBottom + belvedereH * 0.54, belvedereZ + zDir * (belvedereD / 2 + 0.02)),
          new THREE.Quaternion().setFromAxisAngle(
            new THREE.Vector3(0, 1, 0),
            zDir < 0 ? Math.PI : 0,
          ),
          new THREE.Vector3(1, 1, 1),
        );
        const winMatrix = winLocal.premultiply(groupMatrix).clone();
        collector.litPanes.push(winMatrix);
        collector.windowFrames.push(winMatrix);
      }
    }

    // Keep RNG stream aligned for subsequent palazzi while placing a single
    // rear chimney clear of the Hourstone terrace.
    rng();
    rng();
    const chimneys = rng() < 0.8 ? 1 : 0;
    if (chimneys > 0) {
      const local = new THREE.Matrix4().compose(
        new THREE.Vector3(-4.2, h + 0.25, d / 2 - 0.9),
        new THREE.Quaternion(),
        new THREE.Vector3(1, 1, 1),
      );
      collector.chimneys.push(local.premultiply(groupMatrix).clone());
    }
  } else {
    isGable = rng() < 0.58;
    activeRoofH = isGable ? roofH * 1.18 : roofH;
    const overhang = isGable ? 1.25 : 1.2;
    const roofGeo = isGable
      ? makeGableRoof(w + overhang, d + overhang, activeRoofH)
      : makeHipRoof(w + overhang, d + overhang, activeRoofH);
    const roof = new THREE.Mesh(roofGeo, pick(rng, materials.roofMats));
    roof.position.y = h + 0.32;
    roof.castShadow = true;
    roof.receiveShadow = true;
    group.add(roof);

    const layout = computeRoofFeatureLayout({
      w,
      d,
      roofH: activeRoofH,
      isGable,
      overhangW: overhang,
      overhangD: overhang,
      ridgeThickness: isGable ? 0.6 : 0.55,
      gableRidgePad: 0.05,
      hipRidgePad: 0.5,
      finialOutset: 0.45,
    });

    const ridgeY = h + 0.32 + activeRoofH + 0.04;
    // Decorative ridge finials positioned cleanly along the true ridge axis.
    for (const fPos of layout.finialOffsets) {
      const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.9, 5), materials.iron);
      finial.position.set(
        fPos.x,
        ridgeY + (isGable ? 0.11 : 0.41),
        fPos.z,
      );
      group.add(finial);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 5), materials.gold);
      ball.position.copy(finial.position);
      ball.position.y += 0.5;
      group.add(ball);
    }

    const ridge = new THREE.Mesh(
      new THREE.BoxGeometry(layout.ridgeBox.sx, 0.16, layout.ridgeBox.sz),
      materials.terracotta,
    );
    ridge.position.set(0, ridgeY, 0);
    ridge.castShadow = true;
    group.add(ridge);

    // Chimneys, baked into one instanced mesh later, elevated to clear the roof slope.
    const chimneys = rng() < 0.8 ? 1 + (rng() < 0.35 ? 1 : 0) : 0;
    for (let i = 0; i < chimneys; i++) {
      const cx = (rng() - 0.5) * Math.max(2, w * 0.5);
      const cz = (rng() - 0.5) * Math.max(1, d * 0.25);
      const localRoofY = computeRoofSurfaceY({
        w: w + overhang,
        d: d + overhang,
        roofH: activeRoofH,
        isGable,
        cx,
        cz,
      });
      const chimneyBaseY = Math.max(h + 0.32, h + 0.32 + localRoofY - 1.72);
      const local = new THREE.Matrix4().compose(
        new THREE.Vector3(cx, chimneyBaseY, cz),
        new THREE.Quaternion(),
        new THREE.Vector3(1, 1, 1),
      );
      collector.chimneys.push(local.premultiply(groupMatrix).clone());
    }
  }

  // Facade windows.
  for (const face of ['pz', 'nz', 'px', 'nx']) {
    addFacadeWindows(face, spec, front, groupMatrix, materials, collector, rng);
  }

  addDoors(front, spec, groupMatrix, collector, rng);
  return spec.interior ? addPalazzoRoom(group, spec, materials, textures) : null;
}

function addFacadeWindows(face, spec, front, groupMatrix, materials, collector, rng) {
  const { w, d, h } = spec;
  const isZ = face === 'pz' || face === 'nz';
  const faceWidth = isZ ? w : d;
  if (faceWidth < 3.6) return;

  const cols = Math.max(1, Math.round((faceWidth - 2.4) / 2.5));
  const span = Math.min(faceWidth - 2.6, Math.max(0, (cols - 1) * 2.5));
  const rows = [];
  for (let y = 4.35; y <= h - 1.95; y += 3.1) rows.push(y);

  const rotY = FACE_ROTATION[face];
  const quat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
  const isFront = face === front;

  for (let r = 0; r < rows.length; r++) {
    for (let c = 0; c < cols; c++) {
      if (rng() < 0.06) continue;

      const t = cols === 1 ? 0.5 : c / (cols - 1);
      const along = (t - 0.5) * span;
      const y = rows[r];
      let px = 0;
      let pz = 0;
      if (face === 'pz') {
        px = along;
        pz = d / 2 + 0.02;
      } else if (face === 'nz') {
        px = along;
        pz = -d / 2 - 0.02;
      } else if (face === 'px') {
        px = w / 2 + 0.02;
        pz = along;
      } else {
        px = -w / 2 - 0.02;
        pz = along;
      }

      const local = new THREE.Matrix4().compose(
        new THREE.Vector3(px, y, pz),
        quat,
        new THREE.Vector3(1, 1, 1),
      );
      const matrix = local.premultiply(groupMatrix).clone();

      if (rng() < 0.16) collector.litPanes.push(matrix);
      else collector.windowPanes.push(matrix);
      collector.windowFrames.push(matrix);
      collector.windowSashes.push(matrix);
      if (r === 0 || (isFront && r % 2 === 0)) {
        collector.windowPediments.push(matrix);
      }

      if (rng() < 0.56) {
        collector.shutters.push(matrix);
        collector.shutterColors.push(
          pick(rng, [0x4c5840, 0x5c422c, 0x3b4d44, 0x67523a, 0x3e4637, 0x69342c]),
        );
      }

      if (isFront && r > 0 && rng() < 0.34) {
        collector.balconies.push(matrix);
        collector.balconyIron.push(matrix);
        collector.balconyBrass.push(matrix);
      }
    }
  }
}

function addDoors(front, spec, groupMatrix, collector, rng) {
  const { w, d } = spec;
  const isZ = front === 'pz' || front === 'nz';
  const faceWidth = isZ ? w : d;
  const offsets =
    faceWidth >= 9 ? [-faceWidth * 0.27, faceWidth * 0.27] : [faceWidth * 0.18 * (rng() < 0.5 ? -1 : 1)];
  const rotY = FACE_ROTATION[front];
  const quat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY);

  for (const along of offsets) {
    if (spec.interior && Math.abs(along - spec.doorOffset) < 0.001) continue;
    let px = 0;
    let pz = 0;
    if (front === 'pz') {
      px = along;
      pz = d / 2 + 0.14;
    } else if (front === 'nz') {
      px = along;
      pz = -d / 2 - 0.14;
    } else if (front === 'px') {
      px = w / 2 + 0.14;
      pz = along;
    } else {
      px = -w / 2 - 0.14;
      pz = along;
    }
    const local = new THREE.Matrix4().compose(
      new THREE.Vector3(px, 0.02, pz),
      quat,
      new THREE.Vector3(1, 1, 1),
    );
    const matrix = local.premultiply(groupMatrix).clone();
    collector.doorFrames.push(matrix);
    collector.doorPanels.push(matrix);
    collector.doorGlass.push(matrix);
    collector.doorIron.push(matrix);
    collector.doorBrass.push(matrix);
    collector.sconceGlass.push(matrix);
  }
}

/* Reusable roof geometry now lives in geometry.js. */

/* ------------------------------------------------------------------ */
/* Window / door / chimney instancing                                  */
/* ------------------------------------------------------------------ */

function makeWindowFrame() {
  const parts = [];
  // Moulded outer stone jambs with inner reveal step
  for (const side of [-1, 1]) {
    const jamb = new THREE.BoxGeometry(0.16, 1.68, 0.20);
    jamb.translate(side * 0.60, 0, 0.035);
    const bead = new THREE.BoxGeometry(0.06, 1.56, 0.24);
    bead.translate(side * 0.65, 0, 0.045);
    // Carved stone sill console brackets beneath every window
    const consoleTop = new THREE.BoxGeometry(0.16, 0.20, 0.28);
    consoleTop.translate(side * 0.56, -1.01, 0.11);
    const consoleFoot = new THREE.BoxGeometry(0.12, 0.16, 0.18);
    consoleFoot.translate(side * 0.56, -1.16, 0.06);
    parts.push(jamb, bead, consoleTop, consoleFoot);
  }
  const lintel = new THREE.BoxGeometry(1.44, 0.18, 0.23);
  lintel.translate(0, 0.90, 0.05);
  const keystone = new THREE.BoxGeometry(0.20, 0.26, 0.28);
  keystone.translate(0, 0.92, 0.075);
  const hood = new THREE.BoxGeometry(1.62, 0.10, 0.34);
  hood.translate(0, 1.03, 0.10);
  const sill = new THREE.BoxGeometry(1.56, 0.12, 0.38);
  sill.translate(0, -0.86, 0.11);
  const sillLip = new THREE.BoxGeometry(1.64, 0.06, 0.42);
  sillLip.translate(0, -0.79, 0.12);
  parts.push(lintel, keystone, hood, sill, sillLip);
  return mergeSafe(parts);
}

function makeWindowPediment() {
  // Classical triangular Renaissance pediment crown for piano nobile windows
  const shape = new THREE.Shape();
  shape.moveTo(-0.88, 0);
  shape.lineTo(0.88, 0);
  shape.lineTo(0, 0.44);
  shape.closePath();
  const tymp = new THREE.ExtrudeGeometry(shape, { depth: 0.24, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.025, bevelSegments: 2 });
  tymp.translate(0, 1.08, -0.02);
  const rakingParts = [tymp];
  for (const side of [-1, 1]) {
    const raking = new THREE.BoxGeometry(1.02, 0.075, 0.34);
    raking.rotateZ(-side * 0.46);
    raking.translate(side * 0.45, 1.32, 0.12);
    rakingParts.push(raking);
  }
  return mergeSafe(rakingParts);
}

function makeWindowSashes() {
  // Slim dark-bronze/painted-walnut double-casement 6-over-6 muntin sash
  const parts = [];
  for (const side of [-1, 1]) {
    const outerV = new THREE.BoxGeometry(0.048, 1.54, 0.07);
    outerV.translate(side * 0.50, 0, 0.048);
    parts.push(outerV);
  }
  for (const ry of [-0.74, 0.74]) {
    const outerH = new THREE.BoxGeometry(1.04, 0.048, 0.07);
    outerH.translate(0, ry, 0.048);
    parts.push(outerH);
  }
  // Center meeting stile (slightly proud) + transom bar
  const centerV = new THREE.BoxGeometry(0.056, 1.52, 0.082);
  centerV.translate(0, 0, 0.054);
  const transomH = new THREE.BoxGeometry(1.02, 0.05, 0.08);
  transomH.translate(0, 0.28, 0.052);
  parts.push(centerV, transomH);
  // Fine inner glazing muntins
  for (const my of [-0.24, 0.52]) {
    const bar = new THREE.BoxGeometry(1.0, 0.026, 0.068);
    bar.translate(0, my, 0.046);
    parts.push(bar);
  }
  for (const mx of [-0.25, 0.25]) {
    const bar = new THREE.BoxGeometry(0.026, 1.48, 0.068);
    bar.translate(mx, 0, 0.046);
    parts.push(bar);
  }
  return mergeSafe(parts);
}

function makeShutters() {
  // Real louvered shutters: outer stiles, top/mid/bottom rails, and angled slats
  const parts = [];
  for (const side of [-1, 1]) {
    const leafParts = [];
    // Vertical stiles
    for (const sx of [-0.22, 0.22]) {
      const stile = new THREE.BoxGeometry(0.075, 1.62, 0.055);
      stile.translate(sx, 0, 0);
      leafParts.push(stile);
    }
    // Top, middle, bottom rails
    for (const [ry, rh] of [[-0.75, 0.12], [0.02, 0.09], [0.75, 0.12]]) {
      const rail = new THREE.BoxGeometry(0.51, rh, 0.058);
      rail.translate(0, ry, 0);
      leafParts.push(rail);
    }
    // Recessed angled horizontal louvers (10 slats per shutter leaf)
    for (let i = 0; i < 10; i++) {
      const ly = i < 5 ? -0.60 + i * 0.12 : 0.16 + (i - 5) * 0.112;
      const slat = new THREE.BoxGeometry(0.37, 0.045, 0.036);
      slat.rotateX(0.38);
      slat.translate(0, ly, 0.004);
      leafParts.push(slat);
    }
    const mergedLeaf = mergeSafe(leafParts);
    mergedLeaf.rotateY(-side * 0.42);
    mergedLeaf.translate(side * 0.96, 0, 0.18);
    parts.push(mergedLeaf);
  }
  return mergeSafe(parts);
}

function makeBalconyStone() {
  const parts = [];
  const slab = new THREE.BoxGeometry(2.14, 0.16, 0.88);
  slab.translate(0, -0.94, 0.45);
  const edge = new THREE.BoxGeometry(2.26, 0.08, 0.94);
  edge.translate(0, -0.86, 0.47);
  parts.push(slab, edge);
  for (const sx of [-0.76, 0, 0.76]) {
    const bracketTop = new THREE.BoxGeometry(0.18, 0.22, 0.68);
    bracketTop.translate(sx, -1.11, 0.34);
    const bracketMid = new THREE.BoxGeometry(0.15, 0.20, 0.44);
    bracketMid.translate(sx, -1.28, 0.22);
    const bracketBot = new THREE.BoxGeometry(0.12, 0.14, 0.24);
    bracketBot.translate(sx, -1.42, 0.12);
    parts.push(bracketTop, bracketMid, bracketBot);
  }
  return mergeSafe(parts);
}

function makeBalconyIron() {
  const parts = [];
  const topRail = new THREE.BoxGeometry(2.16, 0.06, 0.065);
  topRail.translate(0, -0.02, 0.85);
  const midRail = new THREE.BoxGeometry(2.14, 0.036, 0.04);
  midRail.translate(0, -0.18, 0.85);
  const botRail = new THREE.BoxGeometry(2.14, 0.042, 0.045);
  botRail.translate(0, -0.80, 0.85);
  parts.push(topRail, midRail, botRail);
  // Decorative wrought-iron pickets & alternating rings in top frieze
  for (let i = 0; i < 11; i++) {
    const bx = -0.98 + i * 0.196;
    const isPost = i === 0 || i === 10 || i === 5;
    const bar = new THREE.BoxGeometry(isPost ? 0.052 : 0.03, isPost ? 0.86 : 0.78, isPost ? 0.052 : 0.03);
    bar.translate(bx, -0.42, 0.85);
    parts.push(bar);
    if (i < 10) {
      const ring = new THREE.TorusGeometry(0.065, 0.015, 6, 12);
      ring.translate(bx + 0.098, -0.10, 0.85);
      parts.push(ring);
    }
  }
  for (const side of [-1, 1]) {
    const sideTop = new THREE.BoxGeometry(0.055, 0.055, 0.82);
    sideTop.translate(side * 1.04, -0.02, 0.45);
    const sideBot = new THREE.BoxGeometry(0.04, 0.04, 0.82);
    sideBot.translate(side * 1.04, -0.80, 0.45);
    parts.push(sideTop, sideBot);
    for (const sz of [0.24, 0.52]) {
      const sBar = new THREE.BoxGeometry(0.028, 0.78, 0.028);
      sBar.translate(side * 1.04, -0.42, sz);
      parts.push(sBar);
    }
  }
  return mergeSafe(parts);
}

function makeBalconyBrass() {
  const parts = [];
  for (const side of [-1, 1]) {
    const finial = new THREE.SphereGeometry(0.068, 10, 8);
    finial.translate(side * 1.04, 0.075, 0.85);
    const collar = new THREE.CylinderGeometry(0.048, 0.062, 0.04, 8);
    collar.translate(side * 1.04, 0.01, 0.85);
    parts.push(finial, collar);
  }
  const midFinial = new THREE.SphereGeometry(0.055, 10, 8);
  midFinial.translate(0, 0.065, 0.85);
  parts.push(midFinial);
  return mergeSafe(parts);
}

function makeDoorFrame() {
  const parts = [];
  // Two-step travertine entrance stoop
  const stepBot = new THREE.BoxGeometry(2.74, 0.12, 0.90);
  stepBot.translate(0, 0.06, 0.34);
  const stepTop = new THREE.BoxGeometry(2.42, 0.12, 0.62);
  stepTop.translate(0, 0.18, 0.20);
  // Solid stone back-reveal collar covering plinthCap & belt projections cleanly behind the portal
  const backWall = new THREE.BoxGeometry(2.16, 3.04, 0.16);
  backWall.translate(0, 1.56, -0.04);
  parts.push(stepBot, stepTop, backWall);

  // Fluted portal pilasters with base plinths, necks, and capitals
  for (const side of [-1, 1]) {
    const plinth = new THREE.BoxGeometry(0.38, 0.42, 0.38);
    plinth.translate(side * 1.00, 0.40, 0.08);
    const jamb = new THREE.BoxGeometry(0.28, 2.38, 0.30);
    jamb.translate(side * 0.99, 1.72, 0.06);
    const flute = new THREE.BoxGeometry(0.10, 2.12, 0.34);
    flute.translate(side * 0.99, 1.70, 0.08);
    const neck = new THREE.BoxGeometry(0.34, 0.08, 0.36);
    neck.translate(side * 0.99, 2.86, 0.08);
    const cap = new THREE.BoxGeometry(0.42, 0.14, 0.42);
    cap.translate(side * 0.99, 2.97, 0.10);
    parts.push(plinth, jamb, flute, neck, cap);
  }
  // Transom lintel bar separating double doors from glazed fanlight
  const transomBar = new THREE.BoxGeometry(1.82, 0.12, 0.26);
  transomBar.translate(0, 2.38, 0.08);
  // Entablature frieze, keystone, cornice aligned harmoniously at belt height (y ~ 3.16)
  const frieze = new THREE.BoxGeometry(2.42, 0.24, 0.36);
  frieze.translate(0, 3.14, 0.09);
  const keystone = new THREE.BoxGeometry(0.24, 0.32, 0.42);
  keystone.translate(0, 3.16, 0.12);
  const cornice = new THREE.BoxGeometry(2.68, 0.12, 0.48);
  cornice.translate(0, 3.30, 0.14);
  parts.push(transomBar, frieze, keystone, cornice);

  // Refined low classical pediment crown staying cleanly clear of upper window sills
  const pedShape = new THREE.Shape();
  pedShape.moveTo(-1.30, 0);
  pedShape.lineTo(1.30, 0);
  pedShape.lineTo(0, 0.42);
  pedShape.closePath();
  const pediment = new THREE.ExtrudeGeometry(pedShape, {
    depth: 0.34,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.025,
    bevelSegments: 2,
  });
  pediment.translate(0, 3.36, -0.02);
  parts.push(pediment);

  for (const side of [-1, 1]) {
    const rake = new THREE.BoxGeometry(1.42, 0.085, 0.46);
    rake.rotateZ(-side * 0.315);
    rake.translate(side * 0.65, 3.59, 0.15);
    parts.push(rake);
  }
  return mergeSafe(parts);
}

function makeDoorPanel() {
  // Double-leaf recessed raised-panel Italian walnut door proud of the plinthCap
  const parts = [];
  const core = new THREE.BoxGeometry(1.74, 2.12, 0.08);
  core.translate(0, 1.28, 0.09);
  parts.push(core);
  // Central astragal moulding strip between both leaves
  const astragal = new THREE.BoxGeometry(0.075, 2.12, 0.12);
  astragal.translate(0, 1.28, 0.115);
  parts.push(astragal);
  // 3 tiers of raised bevel panels per leaf
  for (const side of [-1, 1]) {
    const lx = side * 0.43;
    for (const [py, ph] of [[0.64, 0.48], [1.26, 0.56], [1.90, 0.42]]) {
      const outer = new THREE.BoxGeometry(0.62, ph, 0.10);
      outer.translate(lx, py, 0.115);
      const inner = new THREE.BoxGeometry(0.46, ph - 0.12, 0.12);
      inner.translate(lx, py, 0.128);
      parts.push(outer, inner);
    }
  }
  return mergeSafe(parts);
}

function makeDoorGlass() {
  // Warm illuminated transom window strictly between transom bar (2.44) and frieze (3.02)
  const pane = new THREE.BoxGeometry(1.70, 0.56, 0.06);
  pane.translate(0, 2.73, 0.09);
  return pane;
}

function makeDoorIron() {
  const parts = [];
  // Radiating fanlight grille bars neatly contained inside transom opening
  const midV = new THREE.BoxGeometry(0.036, 0.54, 0.08);
  midV.translate(0, 2.73, 0.12);
  parts.push(midV);
  for (const ang of [-0.55, 0.55, -1.02, 1.02]) {
    const spoke = new THREE.BoxGeometry(0.028, 0.42, 0.075);
    spoke.translate(0, 0.21, 0);
    spoke.rotateZ(ang);
    spoke.translate(0, 2.46, 0.12);
    parts.push(spoke);
  }
  const arch = new THREE.TorusGeometry(0.36, 0.022, 6, 16, Math.PI);
  arch.translate(0, 2.47, 0.122);
  parts.push(arch);
  // Wrought-iron strap hinges on outer edges of both leaves
  for (const side of [-1, 1]) {
    for (const hy of [0.62, 1.28, 1.94]) {
      const strap = new THREE.BoxGeometry(0.30, 0.052, 0.035);
      strap.translate(side * 0.70, hy, 0.17);
      parts.push(strap);
    }
  }
  // Flanking wrought-iron coach lantern brackets & frames
  for (const side of [-1, 1]) {
    const sx = side * 1.48;
    const plate = new THREE.BoxGeometry(0.10, 0.34, 0.06);
    plate.translate(sx, 2.38, -0.06);
    const arm = new THREE.BoxGeometry(0.05, 0.05, 0.38);
    arm.translate(sx, 2.48, 0.12);
    const cap = new THREE.ConeGeometry(0.18, 0.18, 6);
    cap.translate(sx, 2.50, 0.26);
    const base = new THREE.CylinderGeometry(0.11, 0.06, 0.08, 6);
    base.translate(sx, 2.12, 0.26);
    parts.push(plate, arm, cap, base);
  }
  return mergeSafe(parts);
}

function makeDoorBrass() {
  const parts = [];
  for (const side of [-1, 1]) {
    // Solid brass lion-ring knockers & pull handles
    const backplate = new THREE.CylinderGeometry(0.068, 0.068, 0.03, 12);
    backplate.rotateX(Math.PI / 2);
    backplate.translate(side * 0.42, 1.38, 0.195);
    const ring = new THREE.TorusGeometry(0.064, 0.016, 8, 14);
    ring.translate(side * 0.42, 1.32, 0.21);
    const handle = new THREE.CylinderGeometry(0.02, 0.02, 0.24, 8);
    handle.translate(side * 0.13, 1.12, 0.21);
    const kick = new THREE.BoxGeometry(0.68, 0.14, 0.028);
    kick.translate(side * 0.43, 0.32, 0.17);
    // Decorative brass clavos studs along top rail
    for (const stx of [0.22, 0.43, 0.64]) {
      const stud = new THREE.SphereGeometry(0.02, 6, 5);
      stud.translate(side * stx, 2.22, 0.175);
      parts.push(stud);
    }
    // Lantern finial tips
    const lTip = new THREE.SphereGeometry(0.035, 6, 5);
    lTip.translate(side * 1.48, 2.62, 0.26);
    parts.push(backplate, ring, handle, kick, lTip);
  }
  return mergeSafe(parts);
}

function makeSconceGlass() {
  const parts = [];
  for (const side of [-1, 1]) {
    const core = new THREE.CylinderGeometry(0.11, 0.085, 0.28, 6);
    core.translate(side * 1.48, 2.30, 0.26);
    parts.push(core);
  }
  return mergeSafe(parts);
}

function makeChimney() {
  const body = new THREE.BoxGeometry(0.72, 2.75, 0.72);
  body.translate(0, 1.38, 0);
  const collar = new THREE.BoxGeometry(0.86, 0.12, 0.86);
  collar.translate(0, 2.56, 0);
  const cap = new THREE.BoxGeometry(1.04, 0.16, 1.04);
  cap.translate(0, 2.76, 0);
  const potA = new THREE.CylinderGeometry(0.11, 0.14, 0.48, 8);
  potA.translate(-0.18, 3.06, 0);
  const potB = new THREE.CylinderGeometry(0.11, 0.14, 0.48, 8);
  potB.translate(0.18, 3.06, 0);
  return mergeSafe([body, collar, cap, potA, potB]);
}

function createInstances(world, materials, collector) {
  const frameGeo = makeWindowFrame();
  const sashGeo = makeWindowSashes();
  const pedGeo = makeWindowPediment();
  const paneGeo = new THREE.BoxGeometry(1.04, 1.52, 0.06);
  const doorFrameGeo = makeDoorFrame();
  const doorPanelGeo = makeDoorPanel();
  const doorGlassGeo = makeDoorGlass();
  const doorIronGeo = makeDoorIron();
  const doorBrassGeo = makeDoorBrass();
  const sconceGlassGeo = makeSconceGlass();

  addInstanced(world, frameGeo, materials.trim, collector.windowFrames, { receive: true, cast: true });
  addInstanced(world, sashGeo, materials.mullion, collector.windowSashes, { receive: true });
  addInstanced(world, pedGeo, materials.trim, collector.windowPediments, { receive: true, cast: true });
  addInstanced(world, paneGeo, materials.windowPane, collector.windowPanes, {});
  addInstanced(world, paneGeo, materials.windowPaneLit, collector.litPanes, {});
  addInstanced(world, makeShutters(), materials.shutter, collector.shutters, {
    colors: collector.shutterColors,
    receive: true,
    cast: true,
  });
  addInstanced(world, makeBalconyStone(), materials.balcony, collector.balconies, {
    cast: true,
    receive: true,
  });
  addInstanced(world, makeBalconyIron(), materials.iron, collector.balconyIron, {
    cast: true,
  });
  addInstanced(world, makeBalconyBrass(), materials.brass, collector.balconyBrass, {});
  addInstanced(world, doorFrameGeo, materials.doorFrame, collector.doorFrames, { receive: true, cast: true });
  addInstanced(world, doorPanelGeo, materials.doorPanel, collector.doorPanels, { receive: true });
  addInstanced(world, doorGlassGeo, materials.windowPaneLit, collector.doorGlass, {});
  addInstanced(world, doorIronGeo, materials.iron, collector.doorIron, {});
  addInstanced(world, doorBrassGeo, materials.brass, collector.doorBrass, {});
  addInstanced(world, sconceGlassGeo, materials.windowPaneLit, collector.sconceGlass, {});
  addInstanced(world, makeChimney(), materials.stoneBase, collector.chimneys, { cast: true });
}

function addInstanced(world, geometry, material, matrices, options = {}) {
  if (!matrices || matrices.length === 0) return null;
  const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
  for (let i = 0; i < matrices.length; i++) mesh.setMatrixAt(i, matrices[i]);
  mesh.instanceMatrix.needsUpdate = true;
  if (options.colors) {
    for (let i = 0; i < options.colors.length; i++) {
      mesh.setColorAt(i, new THREE.Color(options.colors[i]));
    }
    mesh.instanceColor.needsUpdate = true;
  }
  mesh.castShadow = !!options.cast;
  mesh.receiveShadow = !!options.receive;
  mesh.frustumCulled = false;
  world.add(mesh);
  return mesh;
}
