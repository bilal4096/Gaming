import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, pick } from './util.js';
import { makeHipRoof, makeGableRoof } from './geometry.js';
import { buildLandmarks } from './landmarks.js';
import { buildProps } from './props.js';
import { buildScenery } from './scenery.js';
import { buildDistricts } from './district.js';
import { buildWonders } from './wonders.js';
import { buildRoads } from './roads.js';
import { createLife } from './life.js';
import {
  addPalazzoShell,
  addPalazzoRoom,
  addInteriorColliders,
} from './interior.js';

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
    windowPanes: [],
    litPanes: [],
    shutters: [],
    shutterColors: [],
    balconies: [],
    doorFrames: [],
    doorPanels: [],
    chimneys: [],
  };

  // Hero palazzi ringing the piazza. front = direction of the main doorway.
  const palazzi = [
    { x: -38, z: 26, w: 16, d: 13, h: 9.5, front: 'nz' },
    { x: -21, z: 25, w: 14, d: 14, h: 12.5, front: 'nz' },
    { x: -7, z: 26, w: 11, d: 13, h: 14.2, front: 'nz' },
    { x: 7, z: 26, w: 12, d: 13, h: 10.8, front: 'nz', interior: true, doorOffset: 3.24 },
    { x: 21, z: 25, w: 13, d: 14, h: 13.4, front: 'nz' },
    { x: 38, z: 26, w: 16, d: 13, h: 9.2, front: 'nz' },
    { x: -36, z: 6, w: 14, d: 16, h: 13.8, front: 'px' },
    { x: -37, z: -13, w: 14, d: 14, h: 15.2, front: 'px' },
    { x: -37, z: -31, w: 14, d: 13, h: 11.4, front: 'px' },
    { x: 36, z: 8, w: 14, d: 18, h: 12.6, front: 'nx' },
    { x: 36, z: -13, w: 14, d: 14, h: 16.2, front: 'nx' },
    { x: 37, z: -31, w: 14, d: 13, h: 11.8, front: 'nx' },
    { x: -30, z: -35, w: 16, d: 14, h: 13.0, front: 'pz' },
    { x: -12, z: -35, w: 12, d: 13, h: 10.5, front: 'pz' },
    { x: 12, z: -35, w: 12, d: 13, h: 11.0, front: 'pz' },
    { x: 30, z: -35, w: 16, d: 14, h: 13.6, front: 'pz' },
  ];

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
  buildDistricts(world, materials, textures, colliders);
  buildLandmarks(world, materials, colliders);
  const props = buildProps(world, materials, textures, rng, colliders);
  const wonders = buildWonders(world, materials, textures, colliders, rng);
  const roads = buildRoads(world, materials, textures, colliders, atmosphere);
  const life = createLife(world, textures);

  createInstances(world, materials, collector);

  return {
    world,
    update(t, dt, weather = 'clear') {
      props.update(t, dt);
      scenery.update(t, dt);
      wonders.update(t, dt, atmosphere, weather);
      roads.update(t, dt, weather);
      for (const room of interiors) room.update(t, dt);
    },
    colliders,
    viewpoints: props.viewpoints,
    roads,
    life,
  };
}

/* ------------------------------------------------------------------ */
/* Ground and horizon                                                  */
/* ------------------------------------------------------------------ */

function addGround(world, materials, textures) {
  const earth = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), materials.earth);
  earth.rotation.x = -Math.PI / 2;
  earth.position.y = -0.07;
  earth.receiveShadow = true;
  world.add(earth);

  const cityStone = new THREE.MeshStandardMaterial({
    map: textures.paving,
    color: 0xe4d9c4,
    roughness: 0.95,
  });
  const city = new THREE.Mesh(new THREE.PlaneGeometry(300, 280), cityStone);
  city.rotation.x = -Math.PI / 2;
  city.position.set(0, 0, -18);
  city.receiveShadow = true;
  world.add(city);

  const plazaMat = new THREE.MeshStandardMaterial({
    map: textures.plaza,
    color: 0xeadfcb,
    roughness: 0.93,
  });
  const plaza = new THREE.Mesh(new THREE.PlaneGeometry(58, 48), plazaMat);
  plaza.rotation.x = -Math.PI / 2;
  plaza.position.set(0, 0.012, -4);
  plaza.receiveShadow = true;
  world.add(plaza);

  // A low stone lip defines the piazza.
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
}

function addHills(world, materials) {
  addHillRing(world, 238, 14, 18, materials.hillsNear, 1.7, 0x3e5a36, 0x7e8d58, {
    gapAngle: 0.897,
    gapWidth: 0.62,
  });
  addHillRing(world, 330, 26, 26, materials.hillsFar, 4.3, 0x4c6448, 0x96a275);
  addHillRing(world, 455, 36, 38, materials.hillsFar, 7.6, 0x63776c, 0xa9b090);
}

function addHillRing(world, radius, base, amplitude, material, seed, bottomHex, topHex, options = {}) {
  const segments = 160;
  const positions = [];
  const colors = [];
  const indices = [];
  const heights = [];
  const bottom = new THREE.Color(bottomHex);
  const top = new THREE.Color(topHex);
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const inGap =
      options.gapAngle !== undefined &&
      Math.abs(Math.atan2(Math.sin(a - options.gapAngle), Math.cos(a - options.gapAngle))) <
        options.gapWidth;
    const h =
      base +
      amplitude *
        (0.42 +
          0.24 * Math.sin(a * 3 + seed) +
          0.18 * Math.sin(a * 7 + seed * 2.3) +
          0.12 * Math.sin(a * 13 + seed * 4.1));
    heights.push(inGap ? -2 : Math.max(4, h));
  }
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const x = Math.cos(a) * radius;
    const z = Math.sin(a) * radius - 20;
    positions.push(x, -2, z, x, heights[i], z);
    colors.push(bottom.r, bottom.g, bottom.b, top.r, top.g, top.b);
    if (i < segments) {
      const k = i * 2;
      indices.push(k, k + 1, k + 3, k, k + 3, k + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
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

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.22, 1.5, d + 0.22), materials.stoneBase);
    plinth.position.y = 0.75;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    group.add(plinth);

    const belt = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.18, d + 0.3), materials.trim);
    belt.position.y = 3.12;
    belt.receiveShadow = true;
    group.add(belt);
  }

  const cornice = new THREE.Mesh(new THREE.BoxGeometry(w + 0.55, 0.4, d + 0.55), materials.trim);
  cornice.position.y = h + 0.12;
  cornice.castShadow = true;
  cornice.receiveShadow = true;
  group.add(cornice);

  const roofH = 2.0 + Math.min(2.0, Math.min(w, d) * 0.12);
  const isGable = rng() < 0.58;
  const steepH = roofH * 1.18;
  const roofGeo = isGable
    ? makeGableRoof(w + 1.25, d + 1.25, steepH)
    : makeHipRoof(w + 1.2, d + 1.2, roofH);
  const roof = new THREE.Mesh(roofGeo, pick(rng, materials.roofMats));
  roof.position.y = h + 0.32;
  roof.castShadow = true;
  roof.receiveShadow = true;
  group.add(roof);

  // Decorative ridge finials and a pair of chimney pots dress the skyline.
  for (const side of [-1, 1]) {
    const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.9, 5), materials.iron);
    finial.position.set(
      side * (isGable ? w / 2 + 0.45 : w / 2 + 0.2),
      h + 0.32 + (isGable ? steepH : roofH) + (isGable ? 0.15 : 0.45),
      0,
    );
    group.add(finial);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 5), materials.gold);
    ball.position.copy(finial.position);
    ball.position.y += 0.5;
    group.add(ball);
  }

  const ridgeY = h + 0.32 + (isGable ? steepH : roofH) + 0.04;
  const ridgeLength = Math.max(0.8, Math.abs(w - d) + 0.5);
  const ridge = new THREE.Mesh(
    new THREE.BoxGeometry(isGable ? w + 1.2 : (w >= d ? ridgeLength : 0.55), 0.16, isGable ? 0.6 : (w >= d ? 0.55 : ridgeLength)),
    materials.terracotta,
  );
  ridge.position.set(0, ridgeY, 0);
  ridge.castShadow = true;
  group.add(ridge);

  // Chimneys, baked into one instanced mesh later.
  const chimneys = rng() < 0.8 ? 1 + (rng() < 0.35 ? 1 : 0) : 0;
  for (let i = 0; i < chimneys; i++) {
    const cx = (rng() - 0.5) * Math.max(2, w * 0.5);
    const cz = (rng() - 0.5) * Math.max(1, d * 0.2);
    const local = new THREE.Matrix4().compose(
      new THREE.Vector3(cx, h + 0.9, cz),
      new THREE.Quaternion(),
      new THREE.Vector3(1, 1, 1),
    );
    collector.chimneys.push(local.premultiply(groupMatrix).clone());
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
  for (let y = 4.0; y <= h - 2.0; y += 3.1) rows.push(y);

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

      if (rng() < 0.055) collector.litPanes.push(matrix);
      else collector.windowPanes.push(matrix);
      collector.windowFrames.push(matrix);

      if (rng() < 0.4) {
        collector.shutters.push(matrix);
        collector.shutterColors.push(
          pick(rng, [0x596047, 0x6e5138, 0x4b594e, 0x7b6349, 0x545b45]),
        );
      }

      if (isFront && r > 0 && rng() < 0.22) {
        collector.balconies.push(matrix);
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
      pz = d / 2 + 0.02;
    } else if (front === 'nz') {
      px = along;
      pz = -d / 2 - 0.02;
    } else if (front === 'px') {
      px = w / 2 + 0.02;
      pz = along;
    } else {
      px = -w / 2 - 0.02;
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
  }
}

/* Reusable roof geometry now lives in geometry.js. */

/* ------------------------------------------------------------------ */
/* Window / door / chimney instancing                                  */
/* ------------------------------------------------------------------ */

function makeWindowFrame() {
  const parts = [];
  for (const side of [-1, 1]) {
    const jamb = new THREE.BoxGeometry(0.16, 1.64, 0.17);
    jamb.translate(side * 0.59, 0, 0.03);
    parts.push(jamb);
  }
  const lintel = new THREE.BoxGeometry(1.36, 0.18, 0.19);
  lintel.translate(0, 0.9, 0.03);
  const sill = new THREE.BoxGeometry(1.44, 0.13, 0.34);
  sill.translate(0, -0.86, 0.08);
  parts.push(lintel, sill);
  return mergeGeometries(parts);
}

function makeShutters() {
  const parts = [];
  for (const side of [-1, 1]) {
    const leaf = new THREE.BoxGeometry(0.52, 1.6, 0.06);
    leaf.rotateY(-side * 0.55);
    leaf.translate(side * 1.0, 0, 0.18);
    parts.push(leaf);
  }
  return mergeGeometries(parts);
}

function makeBalcony() {
  const parts = [];
  const slab = new THREE.BoxGeometry(2.05, 0.14, 0.82);
  slab.translate(0, -0.92, 0.42);
  parts.push(slab);
  const rail = new THREE.BoxGeometry(2.05, 0.07, 0.07);
  rail.translate(0, -0.06, 0.8);
  parts.push(rail);
  for (let i = 0; i < 6; i++) {
    const bar = new THREE.BoxGeometry(0.055, 0.82, 0.055);
    bar.translate(-0.86 + i * 0.344, -0.49, 0.8);
    parts.push(bar);
  }
  for (const side of [-1, 1]) {
    const sideRail = new THREE.BoxGeometry(0.06, 0.07, 0.74);
    sideRail.translate(side * 1.0, -0.06, 0.45);
    parts.push(sideRail);
  }
  return mergeGeometries(parts);
}

function makeDoorFrame() {
  const parts = [];
  for (const side of [-1, 1]) {
    const jamb = new THREE.BoxGeometry(0.22, 2.92, 0.28);
    jamb.translate(side * 0.98, 1.46, 0.02);
    parts.push(jamb);
  }
  const lintel = new THREE.BoxGeometry(2.18, 0.3, 0.34);
  lintel.translate(0, 2.92, 0.02);
  parts.push(lintel);
  const step = new THREE.BoxGeometry(2.24, 0.14, 0.56);
  step.translate(0, 0.07, 0.16);
  parts.push(step);
  return mergeGeometries(parts);
}

function makeChimney() {
  const body = new THREE.BoxGeometry(0.68, 2.7, 0.68);
  body.translate(0, 1.35, 0);
  const cap = new THREE.BoxGeometry(0.94, 0.16, 0.94);
  cap.translate(0, 2.72, 0);
  const crown = new THREE.BoxGeometry(0.5, 0.28, 0.5);
  crown.translate(0, 2.86, 0);
  return mergeGeometries([body, cap, crown]);
}

function createInstances(world, materials, collector) {
  const frameGeo = makeWindowFrame();
  const paneGeo = new THREE.BoxGeometry(1.04, 1.52, 0.06);
  const doorFrameGeo = makeDoorFrame();
  const doorPanelGeo = new THREE.BoxGeometry(1.64, 2.74, 0.09);
  doorPanelGeo.translate(0, 1.43, 0.06);

  addInstanced(world, frameGeo, materials.trim, collector.windowFrames, { receive: true });
  addInstanced(world, paneGeo, materials.windowPane, collector.windowPanes, {});
  addInstanced(world, paneGeo, materials.windowPaneLit, collector.litPanes, {});
  addInstanced(world, makeShutters(), materials.shutter, collector.shutters, {
    colors: collector.shutterColors,
  });
  addInstanced(world, makeBalcony(), materials.balcony, collector.balconies, {
    cast: true,
    receive: true,
  });
  addInstanced(world, doorFrameGeo, materials.doorFrame, collector.doorFrames, { receive: true });
  addInstanced(world, doorPanelGeo, materials.doorPanel, collector.doorPanels, {});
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
