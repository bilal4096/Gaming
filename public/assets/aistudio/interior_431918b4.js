import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from './util.js';

/**
 * The enterable ground-floor hall of the palazzo on the south side of the
 * piazza. The street walls are rebuilt as a hollow shell so the open doorway
 * leads straight into a furnished, lantern-lit room; the orbit camera still
 * only ever sees the outside.
 */
export const ROOM = {
  wall: 0.55,
  ceiling: 6.2,
  doorWidth: 2.35,
  doorTop: 3.0,
};

const Y_AXIS = new THREE.Vector3(0, 1, 0);

function matrixAt(x, y, z, rotY = 0) {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromAxisAngle(Y_AXIS, rotY),
    new THREE.Vector3(1, 1, 1),
  );
}

function box(w, h, d, x, y, z, rotY = 0) {
  const geometry = new THREE.BoxGeometry(w, h, d);
  geometry.applyMatrix4(matrixAt(x, y, z, rotY));
  return geometry;
}

function cylinder(radiusTop, radiusBottom, height, x, y, z, segments = 10, rotZ = 0) {
  const geometry = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments);
  if (rotZ) geometry.rotateZ(rotZ);
  geometry.translate(x, y, z);
  return geometry;
}

function merge(parts, material, parent, options = {}) {
  if (!parts.length) return null;
  const geometry = mergeGeometries(parts, false);
  if (!geometry) return null;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = Boolean(options.cast);
  mesh.receiveShadow = options.receive !== false;
  parent.add(mesh);
  return mesh;
}

function canvasTexture(w, h, paint, repeat = null) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d');
  paint(g, w, h);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  if (repeat) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeat[0], repeat[1]);
  } else {
    texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  }
  return texture;
}

/* ------------------------------------------------------------------ */
/* Exterior shell                                                      */
/* ------------------------------------------------------------------ */

/**
 * Replaces the solid body/plinth/belt of one palazzo with a hollow masonry
 * shell, an arched doorway and its stone surround. Called from addPalazzo.
 */
export function addPalazzoShell(group, spec, materials, plaster) {
  const { w, d, h } = spec;
  const t = ROOM.wall;
  const doorX = spec.doorOffset;
  const radius = ROOM.doorWidth / 2;
  const spring = ROOM.doorTop - radius;

  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, 0);
  shape.lineTo(w / 2, 0);
  shape.lineTo(w / 2, h);
  shape.lineTo(-w / 2, h);
  shape.closePath();

  const hole = new THREE.Path();
  hole.moveTo(doorX - radius, 0);
  hole.lineTo(doorX - radius, spring);
  hole.absarc(doorX, spring, radius, Math.PI, 0, true);
  hole.lineTo(doorX + radius, 0);
  hole.closePath();
  shape.holes.push(hole);

  const uvGenerator = {
    generateTopUV(geometry, vertices, a, b, c) {
      return [a, b, c].map((i) => new THREE.Vector2(
        (vertices[i * 3] + w / 2) / w,
        vertices[i * 3 + 1] / h,
      ));
    },
    generateSideWallUV(geometry, vertices, a, b, c, e) {
      return [a, b, c, e].map((i) => new THREE.Vector2(
        (vertices[i * 3] + w / 2) / w,
        vertices[i * 3 + 1] / h,
      ));
    },
  };

  const frontGeometry = new THREE.ExtrudeGeometry(shape, {
    depth: t,
    bevelEnabled: false,
    curveSegments: 14,
    uvGenerator,
  });
  frontGeometry.translate(0, 0, -d / 2);
  const front = new THREE.Mesh(frontGeometry, plaster);
  front.castShadow = true;
  front.receiveShadow = true;
  group.add(front);

  const back = new THREE.Mesh(new THREE.BoxGeometry(w, h, t), plaster);
  back.position.set(0, h / 2, d / 2 - t / 2);
  back.castShadow = true;
  back.receiveShadow = true;
  group.add(back);

  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(t, h, d - t * 2), plaster);
    wall.position.set(side * (w / 2 - t / 2), h / 2, 0);
    wall.castShadow = true;
    wall.receiveShadow = true;
    group.add(wall);
  }

  // Stone doorway surround, deeply punched into the plaster.
  const stone = [];
  stone.push(box(0.19, spring + 0.08, 0.24, doorX - radius - 0.1, (spring + 0.08) / 2, -d / 2 - 0.01));
  stone.push(box(0.19, spring + 0.08, 0.24, doorX + radius + 0.1, (spring + 0.08) / 2, -d / 2 - 0.01));
  const arch = new THREE.TorusGeometry(radius + 0.1, 0.095, 7, 22, Math.PI);
  arch.translate(doorX, spring, -d / 2 - 0.01);
  stone.push(arch);
  stone.push(box(0.24, 0.34, 0.3, doorX, ROOM.doorTop + 0.06, -d / 2 - 0.03));
  merge(stone, materials.trim, group, { cast: true });

  // A stepped base, interrupted by the portal.
  const plinth = [];
  const leftLength = doorX - radius + w / 2;
  const rightLength = w / 2 - (doorX + radius);
  plinth.push(box(leftLength, 1.16, 0.24, -w / 2 + leftLength / 2, 0.58, -d / 2 - 0.02));
  plinth.push(box(rightLength, 1.16, 0.24, w / 2 - rightLength / 2, 0.58, -d / 2 - 0.02));
  plinth.push(box(w + 0.24, 1.16, 0.24, 0, 0.58, d / 2 + 0.02));
  for (const side of [-1, 1]) {
    plinth.push(box(0.24, 1.16, d + 0.2, side * (w / 2 + 0.02), 0.58, 0));
  }
  merge(plinth, materials.stoneBase, group, { cast: true });

  // The belt course was a solid slab in a normal palazzo; here it is a ring of
  // shallow strips so it does not slice through the room.
  const belt = [];
  belt.push(box(w + 0.24, 0.18, 0.28, 0, 3.12, -d / 2 - 0.02));
  belt.push(box(w + 0.24, 0.18, 0.28, 0, 3.12, d / 2 + 0.02));
  for (const side of [-1, 1]) {
    belt.push(box(0.28, 0.18, d + 0.2, side * (w / 2 + 0.02), 3.12, 0));
  }
  merge(belt, materials.trim, group, { cast: true });

  const threshold = new THREE.Mesh(
    new THREE.BoxGeometry(ROOM.doorWidth + 0.3, 0.1, 1.0),
    materials.stoneBase,
  );
  threshold.position.set(doorX, 0.05, -d / 2 + 0.12);
  threshold.receiveShadow = true;
  group.add(threshold);
}

/* ------------------------------------------------------------------ */
/* Interior                                                            */
/* ------------------------------------------------------------------ */

export function addPalazzoRoom(group, spec, materials, textures) {
  const { w, d } = spec;
  const t = ROOM.wall;
  const innerW = w - t * 2;
  const innerD = d - t * 2;
  const frontZ = -d / 2;
  const backZ = d / 2;
  const rearFace = backZ - t;
  const leftFace = -w / 2 + t;
  const rightFace = w / 2 - t;
  const doorX = spec.doorOffset;
  const radius = ROOM.doorWidth / 2;
  const spring = ROOM.doorTop - radius;

  const root = new THREE.Group();
  root.name = 'interior';
  group.add(root);

  const rng = mulberry32(0x1476a11e);
  const floorTex = makeFloorTexture();

  const mat = {
    wall: new THREE.MeshStandardMaterial({
      map: textures.plaster,
      color: 0xe7d1b2,
      roughness: 0.96,
    }),
    ceiling: new THREE.MeshStandardMaterial({
      map: textures.plaster,
      color: 0xd8c19f,
      roughness: 0.97,
    }),
    floor: new THREE.MeshStandardMaterial({
      map: floorTex,
      color: 0xe9dcc4,
      roughness: 0.58,
      metalness: 0.03,
    }),
    wood: new THREE.MeshStandardMaterial({ color: 0x5b3d29, roughness: 0.78 }),
    woodLight: new THREE.MeshStandardMaterial({ color: 0x7a5437, roughness: 0.74 }),
    woodPolished: new THREE.MeshStandardMaterial({ color: 0x7b5133, roughness: 0.4 }),
    stone: new THREE.MeshStandardMaterial({ color: 0xcbb797, roughness: 0.9 }),
    stoneDark: materials.darkStone,
    gold: materials.gold,
    iron: materials.iron,
    leather: new THREE.MeshStandardMaterial({ color: 0x6f342b, roughness: 0.8 }),
    velvet: new THREE.MeshStandardMaterial({
      color: 0x6a2522,
      roughness: 0.95,
      side: THREE.DoubleSide,
    }),
    linen: new THREE.MeshStandardMaterial({ color: 0xddcdb0, roughness: 0.92 }),
    candle: new THREE.MeshStandardMaterial({ color: 0xe9ddc3, roughness: 0.55 }),
    flame: new THREE.MeshBasicMaterial({ color: 0xffcf8a }),
    fire: new THREE.MeshBasicMaterial({ color: 0xff9848 }),
    ceramic: new THREE.MeshStandardMaterial({ color: 0x6c7a68, roughness: 0.32 }),
    fruit: new THREE.MeshStandardMaterial({ color: 0xc47836, roughness: 0.62 }),
  };
  mat.foliage = materials.foliage;

  addFloorAndCeiling(root, mat, textures, innerW, innerD, doorX, frontZ);
  addWainscot(root, mat, innerW, innerD, doorX, radius, frontZ, rearFace);
  addWindows(root, mat, textures, innerW);
  addDoors(root, mat, textures, doorX, radius, spring, frontZ, t);
  const fire = addFireplace(root, mat, leftFace);
  addTable(root, mat, rng);
  addSideboard(root, mat);
  addConsole(root, mat, textures);
  addPaintings(root, mat, textures, leftFace, rightFace, frontZ, rearFace);
  addArchive(root, mat, textures, rng, innerW, rearFace);
  const chandelier = addChandelier(root, mat, textures);
  const lights = { ...fire, ...chandelier };
  addSconces(root, mat);
  addLightSpill(root, textures, doorX, frontZ, mat);
  const dust = addDust(root, textures, rng);

  return {
    root,
    update(t) {
      const flicker =
        0.86 +
        0.1 * Math.sin(t * 7.1) +
        0.04 * Math.sin(t * 17.7 + 1.3) +
        0.025 * Math.sin(t * 31.3 + 0.4);
      lights.fire.intensity = lights.fireBase * flicker;
      lights.chandelier.intensity = 36 + 2.2 * Math.sin(t * 0.9) + 1.1 * Math.sin(t * 2.3 + 1.7);
      lights.candleMat.color.setRGB(
        0.85 + flicker * 0.25,
        0.65 + flicker * 0.2,
        0.4 + flicker * 0.14,
      );

      const positions = dust.geometry.attributes.position;
      for (let i = 0; i < dust.userData.base.length; i += 3) {
        const phase = dust.userData.phase[i / 3];
        positions.array[i] = dust.userData.base[i] + Math.sin(t * 0.19 + phase) * 0.16;
        positions.array[i + 1] = dust.userData.base[i + 1] + Math.sin(t * 0.11 + phase * 1.7) * 0.22;
        positions.array[i + 2] = dust.userData.base[i + 2] + Math.cos(t * 0.14 + phase) * 0.14;
      }
      positions.needsUpdate = true;
    },
  };
}

function addFloorAndCeiling(root, mat, textures, innerW, innerD, doorX, frontZ) {
  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(innerW + 0.16, 0.08, innerD + 0.16),
    mat.floor,
  );
  floor.position.y = 0.04;
  floor.receiveShadow = true;
  root.add(floor);

  const border = [];
  border.push(box(innerW, 0.012, 0.22, 0, 0.086, innerD / 2 - 0.11));
  border.push(box(innerW, 0.012, 0.22, 0, 0.086, -innerD / 2 + 0.11));
  border.push(box(0.22, 0.012, innerD, -innerW / 2 + 0.11, 0.086, 0));
  border.push(box(0.22, 0.012, innerD, innerW / 2 - 0.11, 0.086, 0));
  merge(border, mat.stoneDark, root, { receive: true });

  const ceil = new THREE.Mesh(
    new THREE.BoxGeometry(innerW + 0.2, 0.16, innerD + 0.2),
    mat.ceiling,
  );
  ceil.position.y = ROOM.ceiling + 0.08;
  ceil.receiveShadow = true;
  root.add(ceil);

  const beams = [];
  for (let z = -4.8; z <= 4.81; z += 1.6) {
    beams.push(box(innerW + 0.2, 0.26, 0.2, 0, ROOM.ceiling - 0.13, z));
  }
  for (const x of [-3.55, 0, 3.55]) {
    beams.push(box(0.18, 0.2, innerD + 0.2, x, ROOM.ceiling - 0.1, 0));
  }
  merge(beams, mat.wood, root, { receive: true });

  const cornice = [];
  cornice.push(box(innerW, 0.26, 0.16, 0, 5.82, innerD / 2 - 0.08));
  cornice.push(box(innerW, 0.26, 0.16, 0, 5.82, -innerD / 2 + 0.08));
  cornice.push(box(0.16, 0.26, innerD, -innerW / 2 + 0.08, 5.82, 0));
  cornice.push(box(0.16, 0.26, innerD, innerW / 2 - 0.08, 5.82, 0));
  merge(cornice, mat.stone, root, { receive: true });

  // Runner from the open door toward the great table.
  const runner = new THREE.Mesh(
    new THREE.PlaneGeometry(1.8, 3.7),
    new THREE.MeshStandardMaterial({
      map: makeRunnerTexture(),
      roughness: 0.97,
    }),
  );
  runner.rotation.x = -Math.PI / 2;
  runner.position.set(doorX, 0.094, frontZ + 2.5);
  runner.receiveShadow = true;
  root.add(runner);

  const rug = new THREE.Mesh(
    new THREE.PlaneGeometry(5.6, 3.7),
    new THREE.MeshStandardMaterial({ map: makeRugTexture(), roughness: 0.98 }),
  );
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(-0.6, 0.094, 0.65);
  rug.receiveShadow = true;
  root.add(rug);

  // A darker wood skirting makes the marble floor sit inside the room.
  const skirting = [];
  const skirtZ = innerD / 2 - 0.045;
  const frontSkirtZ = -innerD / 2 + 0.045;
  const leftSkirtWidth = doorX - 1.175 - 0.1 + innerW / 2;
  const rightSkirtWidth = innerW / 2 - (doorX + 1.175 + 0.1);
  skirting.push(box(innerW, 0.18, 0.09, 0, 0.13, skirtZ));
  skirting.push(box(leftSkirtWidth, 0.18, 0.09, -innerW / 2 + leftSkirtWidth / 2, 0.13, frontSkirtZ));
  skirting.push(box(rightSkirtWidth, 0.18, 0.09, innerW / 2 - rightSkirtWidth / 2, 0.13, frontSkirtZ));
  skirting.push(box(0.09, 0.18, innerD, -innerW / 2 + 0.03, 0.13, 0));
  skirting.push(box(0.09, 0.18, innerD, innerW / 2 - 0.03, 0.13, 0));
  merge(skirting, mat.wood, root, { receive: true });

  // Interior glimpsed through the arch from the street.
  const entryGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.1, 3.4),
    new THREE.MeshBasicMaterial({
      map: textures.glow,
      color: 0xffbd78,
      transparent: true,
      opacity: 0.13,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  entryGlow.rotation.x = -Math.PI / 2;
  entryGlow.position.set(doorX, 0.1, frontZ + 2.3);
  root.add(entryGlow);
}

function addWainscot(root, mat, innerW, innerD, doorX, radius, frontZ, rearFace) {
  const parts = [];
  const height = 1.05;
  const y = 0.68;
  const inset = 0.045;

  parts.push(box(innerW, height, 0.06, 0, y, rearFace - inset));
  for (const side of [-1, 1]) {
    parts.push(box(0.06, height, innerD, side * (innerW / 2 - inset), y, 0));
  }
  const leftWidth = doorX - radius - 0.18 + innerW / 2;
  const rightWidth = innerW / 2 - (doorX + radius + 0.18);
  parts.push(box(leftWidth, height, 0.06, -innerW / 2 + leftWidth / 2, y, frontZ + ROOM.wall + inset));
  parts.push(box(rightWidth, height, 0.06, innerW / 2 - rightWidth / 2, y, frontZ + ROOM.wall + inset));

  // Raised panel rails: one horizontal cap plus evenly spaced stiles.
  const railY = 1.24;
  parts.push(box(innerW, 0.09, 0.1, 0, railY, rearFace - 0.011));
  for (const side of [-1, 1]) {
    parts.push(box(0.1, 0.09, innerD, side * (innerW / 2 - 0.011), railY, 0));
  }
  for (let x = -innerW / 2 + 1.1; x < innerW / 2 - 0.4; x += 1.35) {
    parts.push(box(0.055, height, 0.075, x, y, rearFace - 0.02));
  }
  for (let z = -innerD / 2 + 1.2; z < innerD / 2 - 0.4; z += 1.35) {
    for (const side of [-1, 1]) {
      parts.push(box(0.075, height, 0.055, side * (innerW / 2 - 0.02), y, z));
    }
  }
  merge(parts, mat.woodLight, root, { receive: true });
}

function addWindows(root, mat, textures, innerW) {
  const windowTex = makeWindowTexture();
  const glassMat = new THREE.MeshBasicMaterial({ map: windowTex, side: THREE.DoubleSide });
  const centers = [-3.2, 0, 3.2];
  const half = 0.9;
  const bottom = 1.35;
  const height = 3.4;
  const curveSegments = 18;
  const glassParts = [];
  const frameParts = [];
  const mullionParts = [];
  const curtainParts = [];
  const rodParts = [];

  for (const cx of centers) {
    const shape = archedWindowShape(half * 0.94, height - 0.08);
    const pane = new THREE.ShapeGeometry(shape, curveSegments);
    normalizeShapeUVs(pane, half * 1.88, height);
    pane.applyMatrix4(matrixAt(cx, bottom + 0.03, 0, 0));
    pane.translate(0, 0, 5.93);
    glassParts.push(pane);

    frameParts.push(box(0.14, height - half, 0.14, cx - half - 0.02, bottom + (height - half) / 2, 5.9));
    frameParts.push(box(0.14, height - half, 0.14, cx + half + 0.02, bottom + (height - half) / 2, 5.9));
    const arch = new THREE.TorusGeometry(half + 0.02, 0.07, 7, 22, Math.PI);
    arch.translate(cx, bottom + height - half, 5.9);
    frameParts.push(arch);
    frameParts.push(box(half * 2 + 0.35, 0.12, 0.3, cx, bottom - 0.04, 5.84));

    mullionParts.push(box(0.045, height - 0.35, 0.07, cx, bottom + (height - 0.3) / 2, 5.86));
    for (const y of [bottom + 0.85, bottom + 1.65, bottom + 2.45]) {
      mullionParts.push(box(half * 1.8, 0.045, 0.07, cx, y, 5.86));
    }
    const springY = bottom + height - half;
    for (const angle of [Math.PI * 0.32, Math.PI * 0.5, Math.PI * 0.68]) {
      const len = half * 0.92;
      const spoke = box(0.04, len, 0.07, 0, len / 2, 0);
      spoke.rotateZ(angle - Math.PI / 2);
      spoke.translate(cx, springY, 5.86);
      mullionParts.push(spoke);
    }

    for (const side of [-1, 1]) {
      const panel = new THREE.PlaneGeometry(0.58, 4.0, 8, 1);
      const position = panel.attributes.position;
      for (let i = 0; i < position.count; i++) {
        const x = position.getX(i);
        position.setZ(i, Math.sin((x + 0.29) * 17) * 0.055);
      }
      panel.computeVertexNormals();
      panel.rotateY(Math.PI);
      panel.translate(cx + side * (half + 0.38), 3.02, 5.82);
      curtainParts.push(panel);
    }

    rodParts.push(cylinder(0.035, 0.035, half * 2 + 1.15, cx, 5.08, 5.8, 8, Math.PI / 2));
    for (const side of [-1, 1]) {
      rodParts.push(new THREE.SphereGeometry(0.075, 8, 6).translate(
        cx + side * (half + 0.62),
        5.08,
        5.8,
      ));
    }
  }

  merge(glassParts, glassMat, root, { receive: false });
  merge(frameParts, mat.stone, root, { receive: true });
  merge(mullionParts, mat.iron, root, { receive: true });
  merge(curtainParts, mat.velvet, root, { receive: true });
  merge(rodParts, mat.gold, root, { cast: true });
}

function archedWindowShape(halfWidth, totalHeight) {
  const spring = totalHeight - halfWidth;
  const shape = new THREE.Shape();
  shape.moveTo(-halfWidth, 0);
  shape.lineTo(halfWidth, 0);
  shape.lineTo(halfWidth, spring);
  shape.absarc(0, spring, halfWidth, 0, Math.PI, false);
  shape.lineTo(-halfWidth, 0);
  shape.closePath();
  return shape;
}

function normalizeShapeUVs(geometry, width, height) {
  const position = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < position.count; i++) {
    uv.setXY(
      i,
      (position.getX(i) + width / 2) / width,
      position.getY(i) / height,
    );
  }
  uv.needsUpdate = true;
}

function addDoors(root, mat, textures, doorX, radius, spring, frontZ, wall) {
  const woodTex = textures.wood.clone();
  woodTex.needsUpdate = true;
  woodTex.repeat.set(1, 1);
  const doorMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    color: 0xc7a076,
    roughness: 0.62,
  });

  const leftParts = [];
  const rightParts = [];
  for (const side of [-1, 1]) {
    const target = side < 0 ? leftParts : rightParts;
    const dir = side < 0 ? 1 : -1;
    const leafW = radius - 0.02;
    target.push(box(leafW, 2.86, 0.08, dir * leafW / 2, 1.43, 0));
    for (const zSide of [-1, 1]) {
      target.push(box(leafW * 0.74, 0.62, 0.025, dir * leafW / 2, 0.66, zSide * 0.052));
      target.push(box(leafW * 0.66, 0.52, 0.025, dir * leafW / 2, 1.55, zSide * 0.052));
      target.push(box(leafW * 0.56, 0.44, 0.025, dir * leafW / 2, 2.3, zSide * 0.052));
    }
    // Swing both leaves outward until they rest against the facade, leaving
    // the arched reveal clear from inside and framing the entrance from the
    // piazza.
    const angle = side < 0 ? 2.94 : -2.94;
    const hingeX = doorX + side * radius;
    const hingeZ = frontZ + wall / 2;
    for (const part of target) {
      part.applyMatrix4(matrixAt(hingeX, 0, hingeZ, angle));
    }
  }
  merge([...leftParts, ...rightParts], doorMat, root, { cast: true });

  const ironParts = [];
  for (const side of [-1, 1]) {
    const dir = side < 0 ? 1 : -1;
    const leafW = radius - 0.02;
    const hingeX = doorX + side * radius;
    const hingeZ = frontZ + wall / 2;
    const angle = side < 0 ? 2.94 : -2.94;
    for (const y of [0.48, 2.36]) {
      const strap = box(leafW * 0.8, 0.08, 0.035, dir * leafW * 0.44, y, 0);
      strap.applyMatrix4(matrixAt(hingeX, 0, hingeZ, angle));
      ironParts.push(strap);
    }
    const ring = new THREE.TorusGeometry(0.085, 0.018, 5, 12);
    ring.translate(dir * leafW * 0.84, 1.35, 0.07);
    ring.applyMatrix4(matrixAt(hingeX, 0, hingeZ, angle));
    ironParts.push(ring);
  }
  merge(ironParts, mat.iron, root, { receive: true });

  // Interior timber casing.
  const casing = [];
  casing.push(box(0.13, spring, 0.12, doorX - radius - 0.07, spring / 2, frontZ + wall + 0.01));
  casing.push(box(0.13, spring, 0.12, doorX + radius + 0.07, spring / 2, frontZ + wall + 0.01));
  const casingArch = new THREE.TorusGeometry(radius + 0.07, 0.065, 6, 20, Math.PI);
  casingArch.translate(doorX, spring, frontZ + wall + 0.01);
  casing.push(casingArch);
  merge(casing, mat.woodLight, root, { receive: true });
}

function addFireplace(root, mat, leftFace) {
  const stoneParts = [];
  const x = leftFace + 0.16;
  stoneParts.push(box(0.9, 0.16, 2.8, x, 0.08, 0.6));
  stoneParts.push(box(0.5, 1.8, 0.34, x, 1.0, -0.42));
  stoneParts.push(box(0.5, 1.8, 0.34, x, 1.0, 1.62));
  stoneParts.push(box(0.58, 0.38, 2.55, x, 1.95, 0.6));
  stoneParts.push(box(0.8, 0.14, 3.0, x - 0.08, 2.2, 0.6));
  stoneParts.push(box(0.2, 2.0, 3.1, leftFace + 0.02, 3.35, 0.6));
  merge(stoneParts, mat.stone, root, { cast: true });

  const firebox = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 1.55, 1.92),
    mat.stoneDark,
  );
  firebox.position.set(leftFace + 0.14, 0.9, 0.6);
  firebox.receiveShadow = true;
  root.add(firebox);

  const logs = [];
  for (let i = 0; i < 3; i++) {
    logs.push(cylinder(0.075, 0.085, 0.78, leftFace + 0.3, 0.32 + i * 0.08, 0.3 + i * 0.28, 6, Math.PI / 2));
  }
  merge(logs, mat.wood, root, { receive: true });

  const flames = [];
  for (let i = 0; i < 5; i++) {
    const flame = new THREE.ConeGeometry(0.09 + rngFlame(i) * 0.04, 0.36 + rngFlame(i + 3) * 0.4, 7);
    flame.translate(leftFace + 0.44, 0.48 + rngFlame(i + 7) * 0.18, 0.2 + i * 0.19);
    flames.push(flame);
  }
  const fireMesh = merge(flames, mat.fire, root, { receive: false });

  const embers = [];
  for (let i = 0; i < 10; i++) {
    const ember = new THREE.IcosahedronGeometry(0.035 + rngFlame(i + 11) * 0.03, 0);
    ember.translate(leftFace + 0.32, 0.25, 0.12 + i * 0.1);
    embers.push(ember);
  }
  merge(embers, mat.fire, root, { receive: false });

  const fire = new THREE.PointLight(0xff7133, 6.4, 8.5, 2);
  fire.position.set(leftFace + 0.6, 0.9, 0.6);
  root.add(fire);
  return { fire, fireMesh, fireBase: 6.4 };
}

function rngFlame(seed) {
  return Math.abs(Math.sin(seed * 12.9898) * 43758.5453) % 1;
}

function addTable(root, mat, rng) {
  const cx = -0.6;
  const cz = 0.65;
  const woodParts = [];
  const topY = 0.82;
  woodParts.push(box(4.6, 0.12, 1.8, cx, topY, cz));
  woodParts.push(box(4.2, 0.16, 1.45, cx, topY - 0.15, cz));
  for (const dx of [-2.0, 2.0]) {
    for (const dz of [-0.62, 0.62]) {
      woodParts.push(box(0.17, 0.74, 0.17, cx + dx, 0.39, cz + dz));
    }
  }
  merge(woodParts, mat.woodPolished, root, { cast: true });

  // Runner and settings.
  const runner = new THREE.Mesh(
    new THREE.BoxGeometry(3.4, 0.012, 0.52),
    mat.velvet,
  );
  runner.position.set(cx, topY + 0.068, cz);
  runner.receiveShadow = true;
  root.add(runner);

  const ceramic = [];
  const gold = [];
  const candles = [];
  const flames = [];
  for (const x of [-2.4, -0.6, 1.2]) {
    for (const z of [0.2, 1.1]) {
      ceramic.push(cylinder(0.16, 0.16, 0.025, x, topY + 0.075, z, 16));
      gold.push(cylinder(0.045, 0.05, 0.13, x + 0.26, topY + 0.11, z, 8));
    }
  }
  for (const x of [-1.55, 0.35]) {
    gold.push(cylinder(0.14, 0.16, 0.05, x, topY + 0.1, cz, 10));
    gold.push(cylinder(0.025, 0.03, 0.38, x, topY + 0.3, cz, 6));
    candles.push(cylinder(0.032, 0.034, 0.32, x, topY + 0.65, cz, 7));
    flames.push(new THREE.ConeGeometry(0.028, 0.11, 6).translate(x, topY + 0.86, cz));
  }
  // A low bowl of fruit in the middle.
  const bowl = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.05, 0),
      new THREE.Vector2(0.3, 0.02),
      new THREE.Vector2(0.34, 0.11),
      new THREE.Vector2(0.3, 0.14),
      new THREE.Vector2(0.12, 0.09),
    ],
    18,
  );
  bowl.translate(cx, topY + 0.07, cz);
  gold.push(bowl);
  const fruitParts = [];
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2;
    const fruit = new THREE.SphereGeometry(0.105, 8, 6);
    fruit.translate(cx + Math.cos(angle) * 0.15, topY + 0.18, cz + Math.sin(angle) * 0.15);
    fruitParts.push(fruit);
  }

  merge(ceramic, mat.linen, root, { receive: true });
  merge(gold, mat.gold, root, { cast: true });
  merge(candles, mat.candle, root, { receive: true });
  merge(flames, mat.flame, root, { receive: false });
  merge(fruitParts, mat.fruit, root, { receive: true });

  const chairWood = [];
  const chairSeat = [];
  const chairPositions = [];
  for (const x of [-2.4, -0.6, 1.2]) {
    chairPositions.push({ x, z: -0.32, rotY: 0 });
    chairPositions.push({ x, z: 1.62, rotY: Math.PI });
  }
  for (const pos of chairPositions) {
    const bottom = 0.06;
    const seatY = 0.5;
    const localWood = [];
    const localSeat = [];
    localWood.push(box(0.48, 0.09, 0.48, 0, seatY, 0));
    for (const dx of [-0.18, 0.18]) {
      for (const dz of [-0.18, 0.18]) {
        localWood.push(box(0.055, 0.46, 0.055, dx, 0.27, dz));
      }
    }
    localWood.push(box(0.05, 1.02, 0.05, -0.19, 0.95, -0.2));
    localWood.push(box(0.05, 1.02, 0.05, 0.19, 0.95, -0.2));
    localWood.push(box(0.48, 0.08, 0.05, 0, 0.95, -0.2));
    localSeat.push(box(0.46, 0.09, 0.46, 0, seatY + 0.075, 0.01));
    localSeat.push(box(0.4, 0.52, 0.06, 0, 1.05, -0.2));
    const matrix = matrixAt(pos.x, bottom, pos.z, pos.rotY);
    for (const part of localWood) {
      part.applyMatrix4(matrix);
      chairWood.push(part);
    }
    for (const part of localSeat) {
      part.applyMatrix4(matrix);
      chairSeat.push(part);
    }
  }
  merge(chairWood, mat.wood, root, { cast: true });
  merge(chairSeat, mat.leather, root, { receive: true });

  addArmchair(root, mat, -3.62, -0.55, -Math.PI / 2);
  addArmchair(root, mat, -3.62, 1.85, -Math.PI / 2);

  // A little side table between the pair.
  const side = [];
  side.push(cylinder(0.34, 0.38, 0.06, -3.85, 0.62, 0.62, 16));
  side.push(cylinder(0.045, 0.06, 0.6, -3.85, 0.31, 0.62, 8));
  side.push(cylinder(0.26, 0.3, 0.05, -3.85, 0.035, 0.62, 12));
  merge(side, mat.woodPolished, root, { cast: true });
}

function addArmchair(root, mat, x, z, rotY) {
  const wood = [];
  const fabric = [];
  const m = matrixAt(x, 0, z, rotY);
  const parts = [];
  parts.push(box(0.72, 0.14, 0.72, 0, 0.42, 0));
  for (const dx of [-0.28, 0.28]) {
    for (const dz of [-0.28, 0.28]) {
      parts.push(box(0.08, 0.38, 0.08, dx, 0.19, dz));
    }
  }
  parts.push(box(0.72, 0.9, 0.1, 0, 0.88, -0.32));
  parts.push(box(0.1, 0.42, 0.68, -0.34, 0.66, 0.02));
  parts.push(box(0.1, 0.42, 0.68, 0.34, 0.66, 0.02));
  for (const part of parts) {
    part.applyMatrix4(m);
    wood.push(part);
  }
  const cushions = [];
  cushions.push(box(0.58, 0.12, 0.62, 0, 0.53, 0.02));
  cushions.push(box(0.58, 0.62, 0.1, 0, 1.05, -0.25));
  cushions.push(box(0.08, 0.3, 0.55, -0.34, 0.78, 0.03));
  cushions.push(box(0.08, 0.3, 0.55, 0.34, 0.78, 0.03));
  for (const part of cushions) {
    part.applyMatrix4(m);
    fabric.push(part);
  }
  merge(wood, mat.wood, root, { cast: true });
  merge(fabric, mat.leather, root, { receive: true });
}

function addSideboard(root, mat) {
  const x = 5.08;
  const z = 1.8;
  const body = [];
  body.push(box(0.5, 0.95, 2.7, x, 0.55, z));
  body.push(box(0.6, 0.08, 2.9, x - 0.03, 1.06, z));
  for (const side of [-1, 1]) {
    body.push(box(0.06, 0.86, 0.06, x - 0.27, 0.5, z + side * 1.2));
  }
  merge(body, mat.woodLight, root, { cast: true });

  const details = [];
  for (const dz of [-0.68, 0.68]) {
    details.push(box(0.025, 0.72, 1.14, x - 0.265, 0.56, z + dz));
  }
  const handles = [];
  for (const dz of [-0.68, 0.68]) {
    handles.push(new THREE.SphereGeometry(0.04, 6, 5).translate(x - 0.29, 0.62, z + dz - 0.22));
    handles.push(new THREE.SphereGeometry(0.04, 6, 5).translate(x - 0.29, 0.62, z + dz + 0.22));
  }
  merge(handles, mat.gold, root, { receive: true });

  const topObjects = [];
  topObjects.push(cylinder(0.13, 0.16, 0.15, x - 0.02, 1.19, z - 0.62, 14));
  topObjects.push(cylinder(0.05, 0.06, 0.34, x - 0.05, 1.38, z + 0.52, 8));
  topObjects.push(cylinder(0.05, 0.06, 0.34, x - 0.05, 1.38, z + 0.78, 8));
  merge(topObjects, mat.gold, root, { cast: true });

  const candles = [];
  const flames = [];
  for (const dz of [0.52, 0.78]) {
    candles.push(cylinder(0.035, 0.038, 0.28, x - 0.05, 1.69, z + dz, 7));
    flames.push(new THREE.ConeGeometry(0.03, 0.12, 6).translate(x - 0.05, 1.89, z + dz));
  }
  merge(candles, mat.candle, root, { receive: true });
  merge(flames, mat.flame, root, { receive: false });
}

function addConsole(root, mat, textures) {
  const x = -0.6;
  const z = -5.62;
  const parts = [];
  parts.push(box(1.8, 0.1, 0.44, x, 0.9, z));
  for (const dx of [-0.74, 0.74]) {
    for (const dz of [-0.13, 0.13]) {
      parts.push(box(0.07, 0.85, 0.07, x + dx, 0.46, z + dz));
    }
  }
  parts.push(box(1.55, 0.08, 0.2, x, 0.28, z));
  merge(parts, mat.woodPolished, root, { cast: true });

  const vase = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.06, 0),
      new THREE.Vector2(0.2, 0.02),
      new THREE.Vector2(0.24, 0.22),
      new THREE.Vector2(0.16, 0.4),
      new THREE.Vector2(0.1, 0.46),
      new THREE.Vector2(0.12, 0.51),
    ],
    16,
  );
  vase.translate(x, 0.95, z);
  merge([vase], mat.ceramic, root, { cast: true });

  const branches = [];
  const leaves = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const tilt = 0.1 + (i % 3) * 0.08;
    const branch = cylinder(0.012, 0.018, 0.85, x + Math.cos(a) * 0.14, 1.35, z + Math.sin(a) * 0.09, 5, tilt * (i % 2 ? 1 : -1));
    branches.push(branch);
    const leaf = new THREE.IcosahedronGeometry(0.16, 0);
    leaf.scale(0.9, 0.55, 1.4);
    leaf.translate(x + Math.cos(a) * 0.42, 1.6 + (i % 3) * 0.18, z + Math.sin(a) * 0.35);
    leaves.push(leaf);
  }
  merge(branches, mat.wood, root, { receive: true });
  merge(leaves, mat.foliage, root, { receive: true });

  // Two small ceramic jars tie the console to the room's green-grey accents.
  const jars = [];
  jars.push(cylinder(0.09, 0.12, 0.3, x - 0.6, 1.1, z, 10));
  jars.push(cylinder(0.07, 0.1, 0.22, x + 0.62, 1.06, z, 10));
  merge(jars, mat.ceramic, root, { cast: true });

  // A little gilded drawing on the inner wall beside the door, below the
  // painting line. The frame keeps it from reading as a bare panel in the
  // low interior light.
  const sketchW = 0.52;
  const sketchH = 0.66;
  const border = 0.045;
  const frameParts = [
    box(sketchW + border * 2, border, 0.05, 0, sketchH / 2 + border / 2, 0),
    box(sketchW + border * 2, border, 0.05, 0, -sketchH / 2 - border / 2, 0),
    box(border, sketchH, 0.05, -sketchW / 2 - border / 2, 0, 0),
    box(border, sketchH, 0.05, sketchW / 2 + border / 2, 0, 0),
  ];
  const sketch = new THREE.Group();
  sketch.position.set(0.9, 2.08, -5.95);
  const sketchFrame = new THREE.Mesh(mergeGeometries(frameParts, false), mat.gold);
  sketchFrame.castShadow = true;
  sketch.add(sketchFrame);
  const drawing = new THREE.Mesh(
    new THREE.PlaneGeometry(sketchW, sketchH),
    new THREE.MeshStandardMaterial({ map: makeSketchTexture(), color: 0xd8c8a8, roughness: 0.92 }),
  );
  drawing.position.z = 0.028;
  sketch.add(drawing);
  root.add(sketch);
}

function addPaintings(root, mat, textures, leftFace, rightFace, frontZ, rearFace) {
  addPainting(root, mat, makeLandscapeTexture(3, '#d9a35f'), 1.85, 1.3, leftFace + 0.16, 3.3, 0.6, Math.PI / 2);
  addPainting(root, mat, makeLandscapeTexture(8, '#b9a476'), 2.0, 1.45, rightFace - 0.02, 3.15, 1.8, -Math.PI / 2);
  addPainting(root, mat, makeLandscapeTexture(13, '#c28d5d'), 1.7, 1.15, -0.6, 2.65, -5.94, 0);
  addPainting(root, mat, makeLandscapeTexture(21, '#8e9a83'), 1.5, 1.1, -3.3, 2.75, -5.94, 0);
}

function addPainting(root, mat, texture, width, height, x, y, z, rotY) {
  const frame = [];
  const depth = 0.07;
  const thickness = 0.09;
  frame.push(box(width + thickness * 2, thickness, depth, 0, height / 2 + thickness / 2, 0));
  frame.push(box(width + thickness * 2, thickness, depth, 0, -height / 2 - thickness / 2, 0));
  frame.push(box(thickness, height, depth, -width / 2 - thickness / 2, 0, 0));
  frame.push(box(thickness, height, depth, width / 2 + thickness / 2, 0, 0));
  const group = new THREE.Group();
  group.position.set(x, y, z);
  group.rotation.y = rotY;
  const frameMesh = new THREE.Mesh(mergeGeometries(frame, false), mat.gold);
  frameMesh.castShadow = true;
  frameMesh.receiveShadow = true;
  group.add(frameMesh);

  const canvas = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshStandardMaterial({ map: texture, roughness: 0.9 }),
  );
  canvas.position.z = 0.042;
  group.add(canvas);
  root.add(group);
}

/**
 * The room doubles as the chapter archive: five oak bays of books and scrolls
 * along the rear wall, a rolling ladder, a globe and a chart spread across the
 * reading table. It gives the interior a destination worth walking into.
 */
function addArchive(root, mat, textures, rng, innerW, rearFace) {
  const bays = 5;
  const bayW = 1.86;
  const gap = 0.08;
  const totalW = bays * bayW + (bays - 1) * gap;
  const x0 = -totalW / 2;
  const zBack = rearFace - 0.08;
  const zUpright = rearFace - 0.32;
  const shelfYs = [0.92, 1.64, 2.36, 3.08, 3.8, 4.52, 5.18];

  const wood = [];
  wood.push(box(totalW + 0.26, 5.35, 0.16, 0, 2.75, zBack));
  wood.push(box(totalW + 0.40, 0.22, 0.66, 0, 5.42, zUpright));
  wood.push(box(totalW + 0.16, 0.18, 0.55, 0, 0.20, zUpright));

  for (let b = 0; b <= bays; b++) {
    const x = x0 + b * (bayW + gap) - gap / 2;
    wood.push(box(0.16, 5.4, 0.58, x, 2.78, zUpright));
    if (b < bays) {
      for (const y of shelfYs) {
        wood.push(box(bayW, 0.085, 0.54, x0 + b * (bayW + gap) + bayW / 2, y, zUpright));
      }
      // A little crown and foot on each bay.
      wood.push(box(bayW + 0.1, 0.12, 0.62, x0 + b * (bayW + gap) + bayW / 2, 5.31, zUpright));
    }
  }
  // Two carved rails running above and below the shelves.
  wood.push(box(totalW, 0.09, 0.08, 0, 5.02, zUpright + 0.31));
  wood.push(box(totalW, 0.09, 0.08, 0, 1.25, zUpright + 0.31));
  merge(wood, mat.woodPolished, root, { cast: true });

  // Books: an instanced shelf-filling crowd with leather, linen and gilt spines.
  const palette = [
    0x6c2d26, 0x3c4a3d, 0x72512f, 0x283747, 0x8b3a2c,
    0x5b5a41, 0x8c703b, 0x462e3d, 0x30493c, 0xc2a25d,
  ];
  const bookGeo = new THREE.BoxGeometry(1, 1, 1);
  const dummy = new THREE.Object3D();
  const matrices = [];
  const colors = [];
  for (let b = 0; b < bays; b++) {
    const bayX = x0 + b * (bayW + gap);
    for (let row = 0; row < shelfYs.length - 1; row++) {
      let cursor = bayX + 0.12;
      const limit = bayX + bayW - 0.1;
      while (cursor < limit - 0.08) {
        const w = 0.09 + rng() * 0.11;
        const h = 0.34 + rng() * 0.22;
        const d = 0.30 + rng() * 0.1;
        dummy.position.set(cursor + w / 2, shelfYs[row] + 0.045 + h / 2, zUpright - 0.02);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(w, h, d);
        dummy.updateMatrix();
        matrices.push(dummy.matrix.clone());
        colors.push(palette[Math.floor(rng() * palette.length)]);
        cursor += w + 0.012 + (rng() < 0.16 ? 0.04 : 0);
      }
    }
    // A stack of horizontal folios on one shelf in each bay.
    const stackX = bayX + bayW * (0.35 + rng() * 0.4);
    const stackY = shelfYs[0] + 0.07;
    for (let s = 0; s < 3; s++) {
      dummy.position.set(stackX, stackY + s * 0.09, zUpright - 0.04);
      dummy.scale.set(0.6 - s * 0.06, 0.06, 0.4);
      dummy.updateMatrix();
      matrices.push(dummy.matrix.clone());
      colors.push(palette[(b + s * 3) % palette.length]);
    }
  }
  const bookMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 });
  const books = new THREE.InstancedMesh(bookGeo, bookMat, matrices.length);
  for (let i = 0; i < matrices.length; i++) {
    books.setMatrixAt(i, matrices[i]);
    books.setColorAt(i, new THREE.Color(colors[i]));
  }
  books.instanceMatrix.needsUpdate = true;
  books.instanceColor.needsUpdate = true;
  books.castShadow = true;
  books.frustumCulled = false;
  root.add(books);

  // Rolling ladder on the right-hand bays.
  const ladder = new THREE.Group();
  ladder.position.set(x0 + totalW - 1.25, 0, rearFace - 0.86);
  ladder.rotation.x = 0.13;
  const rails = [];
  for (const side of [-1, 1]) {
    rails.push(box(0.075, 5.0, 0.075, side * 0.28, 2.5, 0));
  }
  for (let y = 0.3; y < 4.95; y += 0.38) {
    rails.push(box(0.62, 0.055, 0.06, 0, y, 0));
  }
  const railsMesh = new THREE.Mesh(mergeGeometries(rails), mat.woodLight);
  railsMesh.castShadow = true;
  ladder.add(railsMesh);
  root.add(ladder);

  // A small spherical globe on a turned stand.
  const globe = new THREE.Group();
  globe.position.set(-innerW / 2 + 0.75, 0, rearFace - 1.65);
  const standParts = [];
  standParts.push(cylinder(0.32, 0.38, 0.07, 0, 0.035, 0, 14));
  standParts.push(cylinder(0.055, 0.075, 1.0, 0, 0.54, 0, 8));
  standParts.push(new THREE.TorusGeometry(0.46, 0.028, 5, 28).translate(0, 1.25, 0));
  const stand = new THREE.Mesh(mergeGeometries(standParts), mat.gold);
  stand.castShadow = true;
  globe.add(stand);
  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(0.42, 18, 14),
    new THREE.MeshStandardMaterial({ color: 0x5b7a72, roughness: 0.58, metalness: 0.08 }),
  );
  sphere.position.y = 1.25;
  sphere.castShadow = true;
  globe.add(sphere);
  const meridian = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.022, 5, 28), mat.gold);
  meridian.position.y = 1.25;
  meridian.rotation.y = 0.5;
  globe.add(meridian);
  root.add(globe);

  // The chart on the reading table, with a few stacked books and a candle.
  const map = new THREE.Mesh(
    new THREE.PlaneGeometry(2.9, 1.45),
    new THREE.MeshStandardMaterial({ map: makeMapTexture(), roughness: 0.96 }),
  );
  map.rotation.x = -Math.PI / 2;
  map.position.set(-0.6, 0.902, 0.65);
  map.receiveShadow = true;
  root.add(map);

  const study = [];
  for (let i = 0; i < 4; i++) {
    study.push(box(0.34 + rng() * 0.12, 0.06, 0.24, 1.25 + rng() * 0.2, 0.9 + i * 0.06, 0.2 + rng() * 0.15));
  }
  for (let i = 0; i < 3; i++) {
    study.push(cylinder(0.055, 0.055, 0.34, 2.2, 1.0, 1.1 + i * 0.03, 8));
  }
  merge(study, mat.leather, root, { cast: true });

  const shelfGlow = new THREE.PointLight(0xffbd78, 5.4, 9, 2);
  shelfGlow.position.set(0, 3.8, rearFace - 1.1);
  root.add(shelfGlow);
}

function makeMapTexture() {
  return canvasTexture(512, 256, (g, w, h) => {
    const rng = mulberry32(4417);
    g.fillStyle = '#d8c49c';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = `rgba(${(100 + rng() * 60) | 0},${(80 + rng() * 45) | 0},${(45 + rng() * 35) | 0},${0.02 + rng() * 0.05})`;
      g.fillRect(rng() * w, rng() * h, 1 + rng() * 2, 1 + rng() * 2);
    }
    g.strokeStyle = 'rgba(78,55,34,0.6)';
    g.lineWidth = 1.2;
    // A coastline with a bay and an island.
    g.beginPath();
    g.moveTo(16, 190);
    g.bezierCurveTo(90, 170, 120, 120, 190, 118);
    g.bezierCurveTo(260, 116, 280, 190, 360, 178);
    g.bezierCurveTo(420, 168, 450, 120, 500, 126);
    g.stroke();
    g.beginPath();
    g.arc(330, 86, 20, 0, Math.PI * 2);
    g.stroke();
    // Mountains, forests and a ring of roads.
    for (let i = 0; i < 20; i++) {
      const x = 30 + rng() * (w - 60);
      const y = 150 + rng() * 80;
      g.beginPath();
      g.moveTo(x - 8, y + 7);
      g.lineTo(x, y - 6);
      g.lineTo(x + 9, y + 7);
      g.stroke();
    }
    for (let i = 0; i < 26; i++) {
      const x = 40 + rng() * (w - 80);
      const y = 40 + rng() * 100;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + 5, y + 12);
      g.stroke();
    }
    g.strokeStyle = 'rgba(122,52,38,0.55)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(80, 220);
    g.bezierCurveTo(180, 170, 270, 200, 420, 140);
    g.stroke();
    // Compass rose.
    g.save();
    g.translate(w - 58, 54);
    g.strokeStyle = 'rgba(78,55,34,0.75)';
    g.lineWidth = 1.4;
    g.beginPath();
    g.arc(0, 0, 22, 0, Math.PI * 2);
    g.stroke();
    for (let i = 0; i < 4; i++) {
      g.rotate(Math.PI / 2);
      g.beginPath();
      g.moveTo(0, -20);
      g.lineTo(5, 0);
      g.lineTo(0, 20);
      g.lineTo(-5, 0);
      g.closePath();
      g.stroke();
    }
    g.restore();
    // Folds and wear.
    g.strokeStyle = 'rgba(90,66,42,0.16)';
    for (let i = 0; i < 8; i++) {
      const x = (i / 7) * w;
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x + 3, h);
      g.stroke();
    }
    const edge = g.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, w * 0.62);
    edge.addColorStop(0, 'rgba(40,26,14,0)');
    edge.addColorStop(1, 'rgba(40,26,14,0.22)');
    g.fillStyle = edge;
    g.fillRect(0, 0, w, h);
  });
}


function addChandelier(root, mat, textures) {
  const cx = -0.6;
  const cz = 0.65;
  const y = 3.75;
  const iron = [];
  iron.push(cylinder(0.018, 0.018, ROOM.ceiling - y + 0.05, cx, (ROOM.ceiling + y) / 2, cz, 6));
  iron.push(new THREE.TorusGeometry(0.92, 0.035, 5, 28).rotateX(Math.PI / 2).translate(cx, y, cz));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const x = cx + Math.cos(a) * 0.92;
    const z = cz + Math.sin(a) * 0.92;
    iron.push(cylinder(0.014, 0.014, 0.42, x, y + 0.24, z, 5));
    iron.push(box(0.3, 0.025, 0.025, cx + Math.cos(a) * 0.46, y + 0.03, cz + Math.sin(a) * 0.46, -a));
    for (const dx of [-0.06, 0.06]) {
      iron.push(cylinder(0.008, 0.008, 0.5, x + dx, y + 0.45, z, 4));
    }
  }
  merge(iron, mat.iron, root, { cast: true });

  const gold = [];
  const candles = [];
  const flames = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const x = cx + Math.cos(a) * 0.92;
    const z = cz + Math.sin(a) * 0.92;
    gold.push(cylinder(0.07, 0.09, 0.04, x, y + 0.2, z, 8));
    candles.push(cylinder(0.033, 0.036, 0.34, x, y + 0.38, z, 7));
    flames.push(new THREE.ConeGeometry(0.032, 0.13, 6).translate(x, y + 0.61, z));
  }
  merge(gold, mat.gold, root, { cast: true });
  merge(candles, mat.candle, root, { receive: true });
  const candleMat = new THREE.MeshBasicMaterial({ color: 0xffd08a });
  merge(flames, candleMat, root, { receive: false });

  const light = new THREE.PointLight(0xffb066, 32, 18, 2);
  light.position.set(cx, y + 0.15, cz);
  root.add(light);

  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: textures.glow,
      color: 0xffb978,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  halo.scale.setScalar(2.9);
  halo.position.set(cx, y + 0.12, cz);
  root.add(halo);

  return { candleMat, chandelier: light };
}

function addSconces(root, mat) {
  const brackets = [];
  const candles = [];
  const flames = [];
  for (const [x, z, rotY] of [
    [5.42, -3.25, -Math.PI / 2],
    [-5.42, 3.45, Math.PI / 2],
  ]) {
    const m = matrixAt(x, 0, z, rotY);
    const arm = box(0.06, 0.06, 0.5, 0, 3.5, 0.25);
    arm.applyMatrix4(m);
    brackets.push(arm);
    const plate = box(0.12, 0.6, 0.06, 0, 3.25, 0);
    plate.applyMatrix4(m);
    brackets.push(plate);
    for (const dz of [0.18, 0.42]) {
      const cup = cylinder(0.09, 0.11, 0.06, 0, 3.58, dz, 10);
      cup.applyMatrix4(m);
      brackets.push(cup);
      const candle = cylinder(0.03, 0.032, 0.26, 0, 3.74, dz, 6);
      candle.applyMatrix4(m);
      candles.push(candle);
      const flame = new THREE.ConeGeometry(0.028, 0.1, 6);
      flame.translate(0, 3.91, dz);
      flame.applyMatrix4(m);
      flames.push(flame);
    }
  }
  merge(brackets, mat.iron, root, { cast: true });
  merge(candles, mat.candle, root, { receive: true });
  merge(flames, mat.flame, root, { receive: false });
}

function addLightSpill(root, textures, doorX, frontZ, mat) {
  const spill = new THREE.Mesh(
    new THREE.PlaneGeometry(4.0, 6.0),
    new THREE.MeshBasicMaterial({
      map: makeSpillTexture(),
      color: 0xffb477,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  spill.rotation.x = -Math.PI / 2;
  spill.position.set(doorX, 0.035, frontZ - 0.8);
  root.add(spill);
}

function addDust(root, textures, rng) {
  const count = 62;
  const positions = new Float32Array(count * 3);
  const base = new Float32Array(count * 3);
  const phase = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const x = -5 + rng() * 10;
    const y = 0.5 + rng() * 5.2;
    const z = -5 + rng() * 10;
    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;
    base[i * 3] = x;
    base[i * 3 + 1] = y;
    base[i * 3 + 2] = z;
    phase[i] = rng() * Math.PI * 2;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    map: textures.glow,
    color: 0xffd8a5,
    size: 0.052,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const points = new THREE.Points(geometry, material);
  points.userData.base = base;
  points.userData.phase = phase;
  root.add(points);
  return points;
}

/* ------------------------------------------------------------------ */
/* Collision                                                           */
/* ------------------------------------------------------------------ */

export function addInteriorColliders(colliders, spec) {
  const { x, z, w, d } = spec;
  const t = ROOM.wall;
  const doorX = spec.doorOffset;
  const radius = ROOM.doorWidth / 2;

  // The hall occupies the ground floor only. Capping every blocker at the
  // ceiling lets the Hourstone terrace above share the same footprint.
  const low = { minY: 0, maxY: ROOM.ceiling + 0.01 };
  const leftWidth = doorX - radius + w / 2;
  const rightWidth = w / 2 - (doorX + radius);
  colliders.boxes.push({
    x: x - w / 2 + leftWidth / 2,
    z: z - d / 2 + t / 2,
    hw: leftWidth / 2,
    hd: t / 2,
    ...low,
  });
  colliders.boxes.push({
    x: x + w / 2 - rightWidth / 2,
    z: z - d / 2 + t / 2,
    hw: rightWidth / 2,
    hd: t / 2,
    ...low,
  });
  colliders.boxes.push({ x, z: z + d / 2 - t / 2, hw: w / 2, hd: t / 2, ...low });
  colliders.boxes.push({ x: x - w / 2 + t / 2, z, hw: t / 2, hd: d / 2, ...low });
  colliders.boxes.push({ x: x + w / 2 - t / 2, z, hw: t / 2, hd: d / 2, ...low });

  // Furniture: coarse blockers keep the player out of solid props without
  // turning the hall into a maze.
  colliders.boxes.push({ x: x - 0.6, z: z + 0.65, hw: 2.35, hd: 0.95, ...low });
  colliders.boxes.push({ x: x - 0.6, z: z + 2.27, hw: 2.35, hd: 0.42, ...low });
  colliders.boxes.push({ x: x + 5.08, z: z + 1.8, hw: 0.36, hd: 1.5, ...low });
  colliders.boxes.push({ x: x - 5.05, z: z + 0.6, hw: 0.52, hd: 1.5, ...low });
  colliders.boxes.push({ x: x - 0.6, z: z - 5.62, hw: 0.95, hd: 0.32, ...low });
  colliders.boxes.push({ x, z: z + d / 2 - t - 0.32, hw: 4.95, hd: 0.34, ...low });
  colliders.circles.push({ x: x - 3.62, z: z - 0.55, r: 0.46, ...low });
  colliders.circles.push({ x: x - 3.62, z: z + 1.85, r: 0.46, ...low });
  colliders.circles.push({ x: x - 3.85, z: z + 0.62, r: 0.3, ...low });
}

/* ------------------------------------------------------------------ */
/* Procedural textiles and canvases                                    */
/* ------------------------------------------------------------------ */

function makeFloorTexture() {
  return canvasTexture(512, 512, (g, w, h) => {
    const rng = mulberry32(8821);
    g.fillStyle = '#8e816d';
    g.fillRect(0, 0, w, h);
    const rowH = 128;
    for (let row = 0; row < 4; row++) {
      const offset = row % 2 ? -84 : 0;
      for (let x = offset; x < w; x += 168) {
        const tone = 190 + rng() * 22;
        g.fillStyle = `rgb(${(tone + 8) | 0},${(tone) | 0},${(tone - 18) | 0})`;
        g.fillRect(x + 3, row * rowH + 3, 162, rowH - 6);
        g.fillStyle = 'rgba(255,248,232,0.16)';
        g.fillRect(x + 3, row * rowH + 3, 162, 3);
        g.fillStyle = 'rgba(75,58,42,0.13)';
        g.fillRect(x + 3, row * rowH + rowH - 6, 162, 3);
      }
    }
    for (let i = 0; i < 18; i++) {
      g.strokeStyle = `rgba(98,82,64,${0.07 + rng() * 0.08})`;
      g.lineWidth = 0.7 + rng() * 1.1;
      g.beginPath();
      let x = rng() * w;
      let y = rng() * h;
      g.moveTo(x, y);
      for (let s = 0; s < 4; s++) {
        x += (rng() - 0.5) * 120;
        y += (rng() - 0.5) * 62;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    for (let i = 0; i < 2400; i++) {
      g.fillStyle = `rgba(${(80 + rng() * 60) | 0},${(65 + rng() * 45) | 0},${(45 + rng() * 35) | 0},${0.015 + rng() * 0.035})`;
      g.fillRect(rng() * w, rng() * h, 1 + rng() * 2, 1 + rng() * 2);
    }
    const light = g.createLinearGradient(0, 0, w, h);
    light.addColorStop(0, 'rgba(255,238,206,0.08)');
    light.addColorStop(1, 'rgba(80,56,36,0.08)');
    g.fillStyle = light;
    g.fillRect(0, 0, w, h);
  }, [2, 2]);
}

function makeRugTexture() {
  return canvasTexture(512, 384, (g, w, h) => {
    const rng = mulberry32(7719);
    g.fillStyle = '#5c211d';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#742b24';
    g.fillRect(16, 16, w - 32, h - 32);
    g.strokeStyle = '#c2a065';
    g.lineWidth = 8;
    g.strokeRect(30, 30, w - 60, h - 60);
    g.strokeStyle = '#8f5338';
    g.lineWidth = 3;
    g.strokeRect(44, 44, w - 88, h - 88);
    g.strokeStyle = '#c2a065';
    g.lineWidth = 2;
    for (let i = 0; i < 16; i++) {
      const x = 44 + (i / 15) * (w - 88);
      g.beginPath();
      g.moveTo(x, 22);
      g.lineTo(x - 8, 34);
      g.lineTo(x + 8, 34);
      g.closePath();
      g.stroke();
    }
    g.save();
    g.translate(w / 2, h / 2);
    g.strokeStyle = '#e0c88f';
    g.lineWidth = 3;
    for (let i = 0; i < 8; i++) {
      g.rotate(Math.PI / 4);
      g.beginPath();
      g.ellipse(0, -58, 22, 8, 0, 0, Math.PI * 2);
      g.stroke();
    }
    g.beginPath();
    g.arc(0, 0, 46, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.arc(0, 0, 16, 0, Math.PI * 2);
    g.fillStyle = '#c2a065';
    g.fill();
    g.restore();
    for (let i = 0; i < 2200; i++) {
      g.fillStyle = `rgba(${(70 + rng() * 50) | 0},${(25 + rng() * 25) | 0},${(18 + rng() * 22) | 0},${0.02 + rng() * 0.05})`;
      g.fillRect(rng() * w, rng() * h, 1 + rng() * 2, 1 + rng() * 2);
    }
    const wear = g.createLinearGradient(0, 0, w, h);
    wear.addColorStop(0, 'rgba(250,225,180,0.06)');
    wear.addColorStop(0.55, 'rgba(255,230,190,0)');
    wear.addColorStop(1, 'rgba(30,10,8,0.14)');
    g.fillStyle = wear;
    g.fillRect(0, 0, w, h);
  });
}

function makeRunnerTexture() {
  return canvasTexture(256, 512, (g, w, h) => {
    const rng = mulberry32(3911);
    g.fillStyle = '#5c1d1a';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#c6a66c';
    g.lineWidth = 8;
    g.strokeRect(14, 14, w - 28, h - 28);
    g.strokeStyle = '#7c2b24';
    g.lineWidth = 22;
    g.strokeRect(28, 28, w - 56, h - 56);
    g.strokeStyle = '#d2b77d';
    g.lineWidth = 2;
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      g.beginPath();
      g.ellipse(w / 2 + Math.cos(a) * 50, h / 2 + Math.sin(a) * 120, 16, 7, a, 0, Math.PI * 2);
      g.stroke();
    }
    g.beginPath();
    g.arc(w / 2, h / 2, 42, 0, Math.PI * 2);
    g.stroke();
    for (let i = 0; i < 1200; i++) {
      g.fillStyle = `rgba(35,12,10,${0.02 + rng() * 0.04})`;
      g.fillRect(rng() * w, rng() * h, 1, 1 + rng() * 2);
    }
  });
}

function makeWindowTexture() {
  return canvasTexture(256, 384, (g, w, h) => {
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#fff1c8');
    sky.addColorStop(0.32, '#f5cf93');
    sky.addColorStop(0.64, '#d99a63');
    sky.addColorStop(1, '#8c553b');
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    g.globalAlpha = 0.3;
    for (let i = 0; i < 7; i++) {
      const y = 40 + i * 34;
      g.fillStyle = i % 2 ? '#fff4d2' : '#e5a977';
      g.beginPath();
      g.ellipse(40 + (i * 57) % w, y, 60 + (i % 3) * 30, 10 + (i % 2) * 5, 0.08, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 0.5;
    g.fillStyle = '#6d5d43';
    g.beginPath();
    g.moveTo(0, h * 0.8);
    for (let x = 0; x <= w; x += 16) {
      g.lineTo(x, h * 0.8 - Math.sin(x * 0.025) * 18 - Math.sin(x * 0.07) * 6);
    }
    g.lineTo(w, h);
    g.lineTo(0, h);
    g.closePath();
    g.fill();
    g.globalAlpha = 1;
  });
}

function makeSpillTexture() {
  return canvasTexture(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const grad = g.createRadialGradient(w / 2, h / 2, 3, w / 2, h / 2, w * 0.48);
    grad.addColorStop(0, 'rgba(255,204,138,0.82)');
    grad.addColorStop(0.3, 'rgba(255,190,118,0.4)');
    grad.addColorStop(0.68, 'rgba(255,175,96,0.1)');
    grad.addColorStop(1, 'rgba(255,170,90,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
  });
}

function makeLandscapeTexture(seed, skyTop) {
  return canvasTexture(320, 240, (g, w, h) => {
    const rng = mulberry32(seed * 977 + 13);
    const sky = g.createLinearGradient(0, 0, 0, h * 0.7);
    sky.addColorStop(0, skyTop);
    sky.addColorStop(0.55, '#b98b5c');
    sky.addColorStop(1, '#4d4a3c');
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);

    const sun = g.createRadialGradient(w * 0.28, h * 0.25, 4, w * 0.28, h * 0.25, 80);
    sun.addColorStop(0, 'rgba(255,235,180,0.75)');
    sun.addColorStop(1, 'rgba(255,220,160,0)');
    g.fillStyle = sun;
    g.fillRect(0, 0, w, h);

    // Layered hills.
    for (let layer = 0; layer < 3; layer++) {
      g.fillStyle = ['#5d5b47', '#45493b', '#303b32'][layer];
      g.beginPath();
      g.moveTo(0, h * (0.58 + layer * 0.1));
      for (let x = 0; x <= w; x += 14) {
        g.lineTo(x, h * (0.58 + layer * 0.1) - Math.sin(x * 0.022 + layer) * (18 - layer * 4));
      }
      g.lineTo(w, h);
      g.lineTo(0, h);
      g.closePath();
      g.fill();
    }

    // Cypresses and a distant villa.
    for (let i = 0; i < 7; i++) {
      const x = 20 + rng() * (w - 40);
      const base = h * (0.72 + rng() * 0.16);
      g.fillStyle = '#29332a';
      g.beginPath();
      g.ellipse(x, base - 18, 5 + rng() * 3, 24 + rng() * 12, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = '#8c7657';
    g.fillRect(w * 0.62, h * 0.58, w * 0.17, h * 0.12);
    g.fillStyle = '#5e3d2c';
    g.beginPath();
    g.moveTo(w * 0.6, h * 0.58);
    g.lineTo(w * 0.705, h * 0.51);
    g.lineTo(w * 0.81, h * 0.58);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(255,222,160,0.5)';
    for (let i = 0; i < 4; i++) g.fillRect(w * 0.65 + i * 12, h * 0.615, 4, 6);

    // Varnish, craquelure and a heavy frame shadow.
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(${(60 + rng() * 60) | 0},${(40 + rng() * 50) | 0},${(20 + rng() * 40) | 0},${0.015 + rng() * 0.04})`;
      g.fillRect(rng() * w, rng() * h, 1 + rng() * 3, 1 + rng() * 3);
    }
    g.strokeStyle = 'rgba(38,24,14,0.25)';
    g.lineWidth = 0.7;
    for (let i = 0; i < 24; i++) {
      let x = rng() * w;
      let y = rng() * h;
      g.beginPath();
      g.moveTo(x, y);
      for (let s = 0; s < 3; s++) {
        x += (rng() - 0.5) * 26;
        y += (rng() - 0.5) * 26;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    const vignette = g.createRadialGradient(w / 2, h / 2, h * 0.2, w / 2, h / 2, h * 0.75);
    vignette.addColorStop(0, 'rgba(20,12,8,0)');
    vignette.addColorStop(1, 'rgba(20,12,8,0.45)');
    g.fillStyle = vignette;
    g.fillRect(0, 0, w, h);
  });
}

function makeSketchTexture() {
  return canvasTexture(192, 240, (g, w, h) => {
    g.fillStyle = '#d9c8a7';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(65,48,33,0.55)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(28, 186);
    g.bezierCurveTo(42, 120, 76, 96, 96, 92);
    g.bezierCurveTo(116, 96, 150, 120, 164, 186);
    g.stroke();
    g.beginPath();
    g.moveTo(54, 186);
    g.lineTo(54, 132);
    g.lineTo(96, 110);
    g.lineTo(138, 132);
    g.lineTo(138, 186);
    g.stroke();
    g.strokeRect(82, 152, 28, 34);
    g.beginPath();
    g.arc(96, 70, 16, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = 'rgba(65,48,33,0.28)';
    for (let i = 0; i < 22; i++) {
      g.beginPath();
      g.moveTo(20, 40 + i * 8);
      g.lineTo(172, 36 + i * 8);
      g.stroke();
    }
  });
}
