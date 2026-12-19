import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeHipRoof } from './geometry.js';
import { clamp } from './util.js';

/**
 * The landscape beyond the piazza: the Arno, a three-arch stone bridge, a
 * crag-top castle and a ring of snow-dusted mountains. Everything is still
 * procedural; the water is a small custom shader so it can catch the low sun
 * without needing an environment probe.
 */
export const RIVER = {
  waterY: 0.045,
  halfWidth: 12,
  bridgeX: 46,
  bridgeLength: 64,
  bridgeWidth: 10,
  centerZ(x) {
    return -118 + 6 * Math.sin((x - 20) * 0.012);
  },
  slope(x) {
    return 6 * 0.012 * Math.cos((x - 20) * 0.012);
  },
};

/** Shared viaduct dimensions so the road and walk systems meet its deck. */
export const BRIDGE = {
  x: RIVER.bridgeX,
  z: RIVER.centerZ(RIVER.bridgeX),
  length: RIVER.bridgeLength,
  width: RIVER.bridgeWidth,
  endY: 0.35,
  midY: 5.8,
  rampLength: 3.4,
};

const CASTLE = {
  x: -56,
  z: -176,
  top: 10,
};

const UP = new THREE.Vector3(0, 1, 0);

export function buildScenery(world, materials, textures, rng, atmosphere, scene, colliders) {
  const waterUniforms = {
    uTime: { value: 0 },
    uSunDirection: { value: new THREE.Vector3(0, 0.2, -1) },
    uSunColor: { value: new THREE.Color(0xffc98c) },
    uDeep: { value: new THREE.Color(0x12383f) },
    uShallow: { value: new THREE.Color(0x4d6b63) },
    uSky: { value: new THREE.Color(0x99a6a0) },
    uFogColor: { value: new THREE.Color(0xdcb488) },
    uFogDensity: { value: 0.0013 },
    uNight: { value: 0 },
  };

  const local = createLocalMaterials(textures, waterUniforms, materials);
  const dynamic = { flags: [] };
  const root = new THREE.Group();
  root.name = 'scenery';
  world.add(root);

  addRiver(root, local);
  addQuays(root, materials);
  addBridge(root, materials, local, colliders);
  addCastle(root, materials, local, dynamic, colliders, rng);
  addRiverside(root, materials, local, rng);
  addMountains(root, local, rng);

  return {
    root,
    update(t) {
      waterUniforms.uTime.value = t;
      waterUniforms.uSunDirection.value.copy(atmosphere.sunDirection);
      waterUniforms.uSunColor.value.copy(atmosphere.sunLight.color).multiplyScalar(1.25);
      waterUniforms.uFogColor.value.copy(scene.fog.color);
      waterUniforms.uFogDensity.value = scene.fog.density;
      const palette = atmosphere.palette;
      const night = palette.night ?? 0;
      waterUniforms.uNight.value = night;
      waterUniforms.uSky.value
        .setHex(palette.horizon)
        .lerp(new THREE.Color(palette.mid), 0.36)
        .lerp(new THREE.Color(palette.zenith), night * 0.5);
      // MeshBasic mountains need a baked mood tint: golden-white at noon,
      // rose at dusk and deep blue under moonlight.
      local.mountain.color.setRGB(
        1 - night * 0.58,
        1 - night * 0.5,
        1 - night * 0.3,
      );

      for (const flag of dynamic.flags) {
        flag.group.rotation.y = flag.base + Math.sin(t * 1.55 + flag.phase) * 0.11;
      }
    },
  };
}

/* ------------------------------------------------------------------ */
/* Materials                                                           */
/* ------------------------------------------------------------------ */

function createLocalMaterials(textures, waterUniforms, materials) {
  const pathTex = textures.plaza.clone();
  pathTex.needsUpdate = true;
  pathTex.repeat.set(1.4, 9);

  const deckTex = textures.plaster.clone();
  deckTex.needsUpdate = true;
  deckTex.repeat.set(2, 4);

  return {
    water: new THREE.ShaderMaterial({
      uniforms: waterUniforms,
      vertexShader: waterVertexShader,
      fragmentShader: waterFragmentShader,
      side: THREE.DoubleSide,
    }),
    bridgeStone: materials.viaductStone,
    bridgeDeck: new THREE.MeshStandardMaterial({
      map: deckTex,
      color: 0xcbbba0,
      roughness: 0.94,
    }),
    bridgeDark: new THREE.MeshStandardMaterial({ color: 0x6e6658, roughness: 0.96 }),
    castleStone: materials.castleStone,
    castleDark: new THREE.MeshStandardMaterial({ color: 0x463f35, roughness: 0.93 }),
    path: new THREE.MeshStandardMaterial({
      map: pathTex,
      color: 0x9c8b6d,
      roughness: 1,
    }),
    cloth: new THREE.MeshStandardMaterial({
      color: 0x772b24,
      roughness: 0.9,
      side: THREE.DoubleSide,
    }),
    vertexRock: new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 1,
      metalness: 0,
      flatShading: true,
    }),
    mountain: new THREE.MeshBasicMaterial({
      vertexColors: true,
      fog: true,
    }),
    bridgeShadow: new THREE.MeshBasicMaterial({
      map: textures.glow,
      color: 0x0c1819,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    }),
  };
}

/* ------------------------------------------------------------------ */
/* River                                                               */
/* ------------------------------------------------------------------ */

const waterVertexShader = /* glsl */ `
  varying vec3 vWorld;
  varying vec2 vUv;

  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vUv = uv;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const waterFragmentShader = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform vec3 uSunDirection;
  uniform vec3 uSunColor;
  uniform vec3 uDeep;
  uniform vec3 uShallow;
  uniform vec3 uSky;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uNight;

  varying vec3 vWorld;
  varying vec2 vUv;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.53);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float wave(vec2 p, float t) {
    return sin(dot(p, vec2(0.35, 0.9)) + t * 0.85) * 0.5
      + sin(dot(p, vec2(0.12, -0.45)) + t * 0.53) * 0.35
      + sin(dot(p, vec2(0.8, 0.2)) + t * 1.25) * 0.15;
  }

  void main() {
    vec2 p = vWorld.xz;
    float t = uTime;

    float e = 0.65;
    float h0 = wave(p, t);
    float hx = wave(p + vec2(e, 0.0), t);
    float hz = wave(p + vec2(0.0, e), t);
    vec2 slope = vec2(hx - h0, hz - h0) / e;

    float n1 = noise(p * 0.55 + vec2(t * 0.11, 0.0));
    float n2 = noise(p * 1.7 - vec2(t * 0.17, t * 0.03));
    float n3 = noise(p * 3.9 + vec2(t * 0.23, -t * 0.11));
    slope += vec2(n2 - n1 * 0.5, n1 - n2 * 0.5) * 0.2;
    slope += vec2(n3 - n2 * 0.5, n2 - n3 * 0.5) * 0.08;

    vec3 N = normalize(vec3(-slope.x * 0.24, 1.0, -slope.y * 0.24));
    vec3 V = normalize(cameraPosition - vWorld);

    float fresnel = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);
    float depthMix = 0.42 + 0.26 * noise(p * 0.065 + vec2(t * 0.012, 0.0));
    vec3 color = mix(mix(uDeep, uShallow, depthMix), uSky, fresnel * 0.64);

    vec3 L = normalize(uSunDirection);
    vec3 H = normalize(L + V);
    float ndh = max(dot(N, H), 0.0);
    float spec = pow(ndh, 240.0);
    float sheen = pow(ndh, 18.0);
    color += uSunColor * (spec * 2.6 + sheen * 0.07);

    float streak = smoothstep(0.62, 0.95, noise(vec2(p.x * 0.16 - t * 0.22, p.y * 1.4)));
    color += uSunColor * streak * 0.018;

    float edge = (1.0 - smoothstep(0.0, 0.055, vUv.y)) + (1.0 - smoothstep(0.0, 0.055, 1.0 - vUv.y));
    color = mix(color, vec3(0.34, 0.33, 0.26), clamp(edge, 0.0, 1.0) * 0.3);
    color = mix(color, color * vec3(0.44, 0.56, 0.78), uNight * 0.5);
    color += vec3(0.12, 0.2, 0.34) * fresnel * uNight * 0.22;

    float dist = distance(cameraPosition, vWorld);
    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
    color = mix(color, uFogColor, clamp(fogFactor, 0.0, 1.0));

    gl_FragColor = vec4(color, 1.0);
  }
`;

function addRiver(world, local) {
  const points = [];
  const segments = 180;
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const x = -300 + t * 600;
    points.push({ x, z: RIVER.centerZ(x) });
  }

  const geometry = buildRibbon(points, RIVER.halfWidth, RIVER.waterY, 42);
  const river = new THREE.Mesh(geometry, local.water);
  river.frustumCulled = false;
  river.renderOrder = 1;
  world.add(river);
}

function buildRibbon(points, halfWidth, y, uvLength) {
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i < points.length; i++) {
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    const tx = next.x - prev.x;
    const tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    const nx = -tz / len;
    const nz = tx / len;
    const p = points[i];
    const t = i / (points.length - 1);

    positions.push(
      p.x + nx * halfWidth, y, p.z + nz * halfWidth,
      p.x - nx * halfWidth, y, p.z - nz * halfWidth,
    );
    uvs.push(t * uvLength, 0, t * uvLength, 1);

    if (i < points.length - 1) {
      const k = i * 2;
      indices.push(k, k + 2, k + 3, k, k + 3, k + 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function addQuays(world, materials) {
  const wallParts = [];
  const capParts = [];
  const segments = 110;

  for (const side of [-1, 1]) {
    for (let i = 0; i < segments; i++) {
      const t0 = i / segments;
      const t1 = (i + 1) / segments;
      const x0 = -280 + t0 * 560;
      const x1 = -280 + t1 * 560;
      const z0 = RIVER.centerZ(x0) + side * RIVER.halfWidth;
      const z1 = RIVER.centerZ(x1) + side * RIVER.halfWidth;
      const dx = x1 - x0;
      const dz = z1 - z0;
      const len = Math.hypot(dx, dz);
      const angle = -Math.atan2(dz, dx);
      const mx = (x0 + x1) / 2;
      const mz = (z0 + z1) / 2;

      const wall = new THREE.BoxGeometry(len + 0.34, 0.8, 1.4);
      wall.applyMatrix4(
        new THREE.Matrix4().compose(
          new THREE.Vector3(mx, 0.15, mz),
          new THREE.Quaternion().setFromAxisAngle(UP, angle),
          new THREE.Vector3(1, 1, 1),
        ),
      );
      wallParts.push(wall);

      const cap = new THREE.BoxGeometry(len + 0.42, 0.12, 1.8);
      cap.applyMatrix4(
        new THREE.Matrix4().compose(
          new THREE.Vector3(mx, 0.61, mz),
          new THREE.Quaternion().setFromAxisAngle(UP, angle),
          new THREE.Vector3(1, 1, 1),
        ),
      );
      capParts.push(cap);
    }
  }

  const wall = new THREE.Mesh(mergeGeometries(wallParts), materials.stoneBase);
  wall.receiveShadow = true;
  world.add(wall);

  const cap = new THREE.Mesh(mergeGeometries(capParts), materials.trim);
  cap.receiveShadow = true;
  world.add(cap);
}

/* ------------------------------------------------------------------ */
/* Bridge                                                              */
/* ------------------------------------------------------------------ */

function addBridge(world, materials, local, colliders) {
  const group = new THREE.Group();
  group.position.set(RIVER.bridgeX, 0, RIVER.centerZ(RIVER.bridgeX));
  group.rotation.y = -Math.PI / 2;
  world.add(group);

  const L = RIVER.bridgeLength;
  const W = RIVER.bridgeWidth;
  const endY = BRIDGE.endY;
  const midY = BRIDGE.midY;
  const deckY = (x) => endY + (midY - endY) * Math.cos((x / L) * Math.PI);
  const bottom = -1.6;

  const shape = new THREE.Shape();
  shape.moveTo(-L / 2, bottom);
  shape.lineTo(L / 2, bottom);
  shape.lineTo(L / 2, deckY(L / 2));
  const steps = 36;
  for (let i = 1; i <= steps; i++) {
    const x = L / 2 - (i / steps) * L;
    shape.lineTo(x, deckY(x));
  }
  shape.closePath();

  const arches = [
    { cx: -19.5, span: 12, rise: 2.25 },
    { cx: 0, span: 14, rise: 3.35 },
    { cx: 19.5, span: 12, rise: 2.25 },
  ];

  for (const arch of arches) {
    const left = arch.cx - arch.span / 2;
    const right = arch.cx + arch.span / 2;
    const hole = new THREE.Path();
    hole.moveTo(left, bottom + 0.12);
    hole.lineTo(left, 0.02);
    hole.quadraticCurveTo(arch.cx, 0.02 + arch.rise * 2, right, 0.02);
    hole.lineTo(right, bottom + 0.12);
    hole.closePath();
    shape.holes.push(hole);
  }

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: W,
    bevelEnabled: false,
    curveSegments: 16,
    steps: 1,
  });
  geometry.translate(0, 0, -W / 2);

  const bridge = new THREE.Mesh(geometry, local.bridgeStone);
  bridge.receiveShadow = true;
  group.add(bridge);

  const deckSegments = 36;
  const deckPositions = [];
  const deckUvs = [];
  const deckIndices = [];
  for (let i = 0; i <= deckSegments; i++) {
    const t = i / deckSegments;
    const x = -L / 2 + t * L;
    const y = deckY(x) + 0.008;
    const z = W / 2 - 0.31;
    deckPositions.push(x, y, z, x, y, -z);
    deckUvs.push(t * 10, 0, t * 10, 1);
    if (i < deckSegments) {
      const k = i * 2;
      deckIndices.push(k, k + 2, k + 3, k, k + 3, k + 1);
    }
  }
  const deckGeo = new THREE.BufferGeometry();
  deckGeo.setAttribute('position', new THREE.Float32BufferAttribute(deckPositions, 3));
  deckGeo.setAttribute('uv', new THREE.Float32BufferAttribute(deckUvs, 2));
  deckGeo.setIndex(deckIndices);
  deckGeo.computeVertexNormals();
  const deck = new THREE.Mesh(deckGeo, local.bridgeDeck);
  deck.receiveShadow = true;
  group.add(deck);

  const parapetParts = [];
  const copingParts = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i < deckSegments; i++) {
      const xa = -L / 2 + (i / deckSegments) * L;
      const xb = -L / 2 + ((i + 1) / deckSegments) * L;
      const ya = deckY(xa);
      const yb = deckY(xb);
      const dx = xb - xa;
      const dy = yb - ya;
      const len = Math.hypot(dx, dy);
      const midX = (xa + xb) / 2;
      const midY = (ya + yb) / 2;
      const tilt = Math.atan2(dy, dx);
      const z = side * (W / 2 - 0.28);

      const rail = new THREE.BoxGeometry(len + 0.08, 0.94, 0.38);
      rail.applyMatrix4(
        new THREE.Matrix4().compose(
          new THREE.Vector3(midX, midY + 0.42, z),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, tilt)),
          new THREE.Vector3(1, 1, 1),
        ),
      );
      parapetParts.push(rail);

      const cap = new THREE.BoxGeometry(len + 0.1, 0.13, 0.58);
      cap.applyMatrix4(
        new THREE.Matrix4().compose(
          new THREE.Vector3(midX, midY + 0.95, z),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, tilt)),
          new THREE.Vector3(1, 1, 1),
        ),
      );
      copingParts.push(cap);
    }

    const endZ = side * (W / 2 - 0.28);
    const endPost = new THREE.BoxGeometry(0.88, 1.5, 0.88);
    endPost.applyMatrix4(
      new THREE.Matrix4().compose(
        new THREE.Vector3(L / 2 - 0.25, deckY(L / 2) + 0.7, endZ),
        new THREE.Quaternion(),
        new THREE.Vector3(1, 1, 1),
      ),
    );
    parapetParts.push(endPost);

    const endPost2 = new THREE.BoxGeometry(0.88, 1.5, 0.88);
    endPost2.applyMatrix4(
      new THREE.Matrix4().compose(
        new THREE.Vector3(-L / 2 + 0.25, deckY(-L / 2) + 0.7, endZ),
        new THREE.Quaternion(),
        new THREE.Vector3(1, 1, 1),
      ),
    );
    parapetParts.push(endPost2);
  }

  const parapets = new THREE.Mesh(mergeGeometries(parapetParts), local.bridgeStone);
  parapets.receiveShadow = true;
  group.add(parapets);

  const copings = new THREE.Mesh(mergeGeometries(copingParts), local.bridgeDeck);
  copings.receiveShadow = true;
  group.add(copings);

  // Keystones on both faces of each arch.
  const keystones = [];
  for (const arch of arches) {
    for (const side of [-1, 1]) {
      const key = new THREE.BoxGeometry(0.66, 0.92, 0.26);
      key.applyMatrix4(
        new THREE.Matrix4().compose(
          new THREE.Vector3(arch.cx, 0.02 + arch.rise - 0.18, side * (W / 2 + 0.06)),
          new THREE.Quaternion(),
          new THREE.Vector3(1, 1, 1),
        ),
      );
      keystones.push(key);
    }
  }
  const keys = new THREE.Mesh(mergeGeometries(keystones), materials.trim);
  group.add(keys);

  // Soft dark patch under the bridge so the water reads as shaded.
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(L * 0.94, W + 5.5),
    local.bridgeShadow,
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = RIVER.waterY + 0.012;
  group.add(shadow);

  // A handful of lanterns along the parapets.
  const lampPositions = [
    [-15.5, 1],
    [-5.5, -1],
    [5.5, 1],
    [15.5, -1],
  ];
  const lampParts = [];
  const lampGlows = [];
  for (let i = 0; i < lampPositions.length; i++) {
    const [x, side] = lampPositions[i];
    const y = deckY(x);
    const z = side * (W / 2 - 0.28);
    addBridgeLamp(group, materials, x, y, z, lampParts, lampGlows);
    if (i === 1 || i === 2) {
      const light = new THREE.PointLight(0xffb066, 5.5, 15, 2);
      light.position.set(x, y + 2.1, z);
      group.add(light);
    }
  }
  const lampPosts = new THREE.Mesh(mergeGeometries(lampParts), materials.iron);
  group.add(lampPosts);
  const lampGlass = new THREE.Mesh(mergeGeometries(lampGlows), materials.windowPaneLit);
  group.add(lampGlass);

  // Stone aprons ease the deck down to the banks at both ends.
  const rampLength = BRIDGE.rampLength;
  for (const side of [-1, 1]) {
    const shape = new THREE.Shape();
    const inner = side * (L / 2);
    const outer = side * (L / 2 + rampLength);
    shape.moveTo(inner, 0.01);
    shape.lineTo(outer, 0.01);
    shape.lineTo(inner, endY);
    shape.closePath();
    const ramp = new THREE.ExtrudeGeometry(shape, {
      depth: W - 0.7,
      bevelEnabled: false,
      steps: 1,
    });
    ramp.translate(0, 0, -(W - 0.7) / 2);
    const apron = new THREE.Mesh(ramp, local.bridgeStone);
    apron.receiveShadow = true;
    group.add(apron);
  }

  // Side bollards mark the ends without closing the deck to travellers.
  const localEntry = L / 2 - 1.7;
  const entryY = deckY(localEntry);
  const entryParts = [];
  for (const side of [-1, 1]) {
    const post = new THREE.CylinderGeometry(0.17, 0.23, 1.15, 6);
    post.translate(localEntry, entryY + 0.55, side * (W / 2 - 0.5));
    entryParts.push(post);
  }
  const entry = new THREE.Mesh(mergeGeometries(entryParts), materials.iron);
  group.add(entry);
}

function addBridgeLamp(group, materials, x, y, z, parts, glows) {
  const post = new THREE.CylinderGeometry(0.055, 0.085, 1.85, 6);
  post.translate(x, y + 1.15, z);
  parts.push(post);

  const cap = new THREE.BoxGeometry(0.44, 0.08, 0.44);
  cap.translate(x, y + 2.38, z);
  parts.push(cap);

  const glow = new THREE.BoxGeometry(0.26, 0.36, 0.26);
  glow.translate(x, y + 2.17, z);
  glows.push(glow);

  const sprite = new THREE.Sprite(materials.glowSprite);
  sprite.position.set(x, y + 2.2, z);
  sprite.scale.set(2.4, 2.4, 1);
  group.add(sprite);
}

/* ------------------------------------------------------------------ */
/* Castle                                                              */
/* ------------------------------------------------------------------ */

function addCastle(world, materials, local, dynamic, colliders, rng) {
  addCrag(world, local, rng);

  const group = new THREE.Group();
  group.position.set(CASTLE.x, CASTLE.top, CASTLE.z);
  world.add(group);

  const stone = [];
  const trim = [];
  const dark = [];
  const lit = [];
  const roof = [];
  const wood = [];

  // Stone apron on the summit.
  const apron = new THREE.CylinderGeometry(21, 21.6, 0.7, 11);
  apron.translate(0, -0.32, 0);
  stone.push(apron);

  // Curtain walls.
  pushBox(stone, 8.9, 6.6, 1.4, -11.55, 3.3, 11);
  pushBox(stone, 8.9, 6.6, 1.4, 11.55, 3.3, 11);
  pushBox(stone, 5.8, 1.15, 1.4, 0, 5.95, 11);
  pushBox(stone, 32, 6.6, 1.4, 0, 3.3, -11);
  pushBox(stone, 1.4, 6.6, 22, -16, 3.3, 0);
  pushBox(stone, 1.4, 6.6, 22, 16, 3.3, 0);

  merlonsAlongX(stone, -16, -7.2, 11.05, 6.6);
  merlonsAlongX(stone, 7.2, 16, 11.05, 6.6);
  merlonsAlongX(stone, -2.9, 2.9, 11.05, 6.6);
  merlonsAlongX(stone, -16, 16, -11.05, 6.6);
  merlonsAlongZ(stone, -11, 11, -16.05, 6.6);
  merlonsAlongZ(stone, -11, 11, 16.05, 6.6);

  // Gatehouse towers.
  for (const x of [-5, 5]) {
    pushBox(stone, 4.2, 12.6, 4.7, x, 6.3, 11);
    merlonsAlongX(stone, x - 2, x + 2, 13.35, 12.6, 0.5);
    merlonsAlongZ(stone, 8.8, 13.2, x + 2.15, 12.6, 0.5);
    merlonsAlongZ(stone, 8.8, 13.2, x - 2.15, 12.6, 0.5);
  }

  // Recessed gate arch, with a raised portcullis so travellers can enter the
  // courtyard. The old timber leaves are gone; the passage is open.
  const gateArch = archPanel(5.2, 5.35);
  gateArch.translate(0, 0, 11.72);
  dark.push(gateArch);
  const portcullis = [];
  for (let x = -2.1; x <= 2.1; x += 0.42) {
    pushBox(portcullis, 0.075, 1.45, 0.12, x, 4.6, 11.78);
  }
  pushBox(portcullis, 4.5, 0.1, 0.16, 0, 4.05, 11.78);
  pushBox(portcullis, 4.5, 0.1, 0.16, 0, 5.25, 11.78);

  // Corner towers.
  const cornerTowers = [
    [-16, 11, true],
    [16, 11, true],
    [-16, -11, false],
    [16, -11, false],
  ];
  for (const [x, z, crenellated] of cornerTowers) {
    const tower = new THREE.CylinderGeometry(3.25, 3.6, 10.4, 10);
    tower.translate(x, 5.2, z);
    stone.push(tower);

    if (crenellated) {
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        pushBox(
          stone,
          0.82,
          0.9,
          0.58,
          x + Math.cos(a) * 2.92,
          10.85,
          z + Math.sin(a) * 2.92,
          -a,
        );
      }
    } else {
      const cap = makeHipRoof(8.3, 8.3, 2.9);
      cap.translate(x, 10.4, z);
      roof.push(cap);
    }

    for (let i = 0; i < 3; i++) {
      const a = -0.6 + i * 0.6;
      pushBox(
        dark,
        0.22,
        1.15,
        0.2,
        x + Math.sin(a) * 3.2,
        6.2 + i * 1.6,
        z + Math.cos(a) * 3.2,
        -a,
      );
    }
  }

  // Keep.
  pushBox(stone, 13, 1.8, 11, -6, 0.9, -3);
  pushBox(stone, 12, 18, 10, -6, 9, -3);
  merlonsAlongX(stone, -12, 0, 2.06, 18);
  merlonsAlongX(stone, -12, 0, -8.06, 18);
  merlonsAlongZ(stone, -8, 2, -12.06, 18);
  merlonsAlongZ(stone, -8, 2, 0.06, 18);

  for (const y of [7.4, 11.1, 14.8]) {
    pushBox(dark, 0.72, 1.18, 0.22, -9, y, 2.06);
    pushBox(rng() < 0.45 ? lit : dark, 0.72, 1.18, 0.22, -6, y, 2.06);
    pushBox(dark, 0.72, 1.18, 0.22, -3, y, 2.06);
    pushBox(dark, 0.22, 1.18, 0.72, 0.06, y, -4.8);
  }
  pushBox(wood, 2.0, 3.3, 0.22, -6, 1.65, 2.06);

  // Watchtower.
  pushBox(stone, 7.6, 1.5, 7.6, 8.5, 0.75, -5);
  pushBox(stone, 7, 25, 7, 8.5, 12.5, -5);
  const towerRoof = makeHipRoof(8.5, 8.5, 3.6);
  towerRoof.translate(8.5, 26.2, -5);
  roof.push(towerRoof);
  for (const y of [8, 13, 18, 23]) {
    pushBox(dark, 0.64, 1.05, 0.2, 8.5, y, -1.46);
    pushBox(rng() < 0.4 ? lit : dark, 0.64, 1.05, 0.2, 10.0, y, -1.46);
  }
  pushBox(wood, 1.7, 3.0, 0.2, 8.5, 1.5, -1.46);

  // A small stair tower and a rear turret break up the skyline.
  pushBox(stone, 4.6, 14.5, 4.6, -16.2, 6.8, -8.5);
  const stairCap = makeHipRoof(5.3, 5.3, 2.0);
  stairCap.translate(-16.2, 14.5, -8.5);
  roof.push(stairCap);

  // Gate banners.
  for (const x of [-5, 5]) {
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 3.2), local.cloth);
    banner.position.set(x, 9.0, 13.36);
    group.add(banner);
  }

  const castleStone = new THREE.Mesh(mergeGeometries(stone), local.castleStone);
  castleStone.receiveShadow = true;
  group.add(castleStone);

  if (trim.length) {
    const trims = new THREE.Mesh(mergeGeometries(trim), materials.trim);
    group.add(trims);
  }
  if (dark.length) {
    const darks = new THREE.Mesh(mergeGeometries(dark), local.castleDark);
    group.add(darks);
  }
  if (lit.length) {
    const lights = new THREE.Mesh(mergeGeometries(lit), materials.windowPaneLit);
    group.add(lights);
  }
  if (wood.length) {
    const woods = new THREE.Mesh(mergeGeometries(wood), materials.doorPanel);
    group.add(woods);
  }
  if (roof.length) {
    const roofs = new THREE.Mesh(mergeGeometries(roof), materials.roofMats[0]);
    group.add(roofs);
  }
  if (portcullis.length) {
    const bars = new THREE.Mesh(mergeGeometries(portcullis), materials.iron);
    group.add(bars);
  }

  // Torches flanking the gate.
  for (const x of [-3.6, 3.6]) {
    const sprite = new THREE.Sprite(materials.glowSprite);
    sprite.position.set(x, 4.8, 13.4);
    sprite.scale.set(2.6, 2.6, 1);
    group.add(sprite);
  }

  // Flags.
  addFlag(group, materials, local, dynamic, -6, 18.1, -3, 0.2);
  addFlag(group, materials, local, dynamic, 8.5, 29.8, -5, 1.7);

  // Stair down the south face to the river path.
  const stairCount = 22;
  const zStart = 22;
  const zEnd = 35;
  const dz = (zEnd - zStart) / stairCount;
  const drop = CASTLE.top / stairCount;
  for (let i = 0; i < stairCount; i++) {
    const top = -i * drop;
    const height = top + CASTLE.top;
    const stair = new THREE.BoxGeometry(4.7, height, dz + 0.14);
    stair.applyMatrix4(
      new THREE.Matrix4().compose(
        new THREE.Vector3(0, -CASTLE.top + height / 2, zStart + (i + 0.5) * dz),
        new THREE.Quaternion(),
        new THREE.Vector3(1, 1, 1),
      ),
    );
    stone.push(stair);
  }

  // Re-merge the stairs into the main stone mesh (the first merge is already
  // uploaded; keep the stair mesh separate and cheap).
  const stairs = new THREE.Mesh(mergeGeometries(stone.slice(-stairCount)), local.castleStone);
  stairs.receiveShadow = true;
  group.add(stairs);

  // Plateau path from gate to stairhead.
  const plateau = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.16, 9.5), local.path);
  plateau.position.set(0, 0.06, 17.2);
  group.add(plateau);

  // Individually block the curtain walls and towers instead of the whole
  // footprint: the gate passage, courtyard and stair now form a real place.
  const wall = (x, z, hw, hd) =>
    colliders.boxes.push({
      x,
      z,
      hw,
      hd,
      minY: CASTLE.top - 0.2,
      maxY: CASTLE.top + 30,
    });
  wall(CASTLE.x - 9.45, CASTLE.z + 11, 6.55, 0.9);
  wall(CASTLE.x + 9.45, CASTLE.z + 11, 6.55, 0.9);
  wall(CASTLE.x - 16, CASTLE.z, 0.9, 11);
  wall(CASTLE.x + 16, CASTLE.z, 0.9, 11);
  wall(CASTLE.x, CASTLE.z - 11, 16, 0.9);
  wall(CASTLE.x - 6, CASTLE.z - 3, 6.2, 5.2);
  wall(CASTLE.x + 8.5, CASTLE.z - 5, 3.7, 3.7);
}

function addFlag(group, materials, local, dynamic, x, y, z, phase) {
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 4.7, 6), materials.iron);
  pole.position.set(x, y + 2.35, z);
  group.add(pole);

  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), materials.gold);
  finial.position.set(x, y + 4.72, z);
  group.add(finial);

  const flagGroup = new THREE.Group();
  flagGroup.position.set(x, y + 4.55, z);
  flagGroup.rotation.y = 0.35;
  group.add(flagGroup);

  const clothGeo = new THREE.PlaneGeometry(2.55, 1.35, 8, 2);
  clothGeo.translate(1.28, -0.67, 0);
  const cloth = new THREE.Mesh(clothGeo, local.cloth);
  flagGroup.add(cloth);

  dynamic.flags.push({ group: flagGroup, base: 0.35, phase });
}

function addCrag(world, local, rng) {
  let geometry = new THREE.CylinderGeometry(22, 36, CASTLE.top, 11, 4, false);
  geometry.translate(0, CASTLE.top / 2, 0);

  const pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = clamp(y / CASTLE.top, 0, 1);
    const angle = Math.atan2(z, x);
    const radius = Math.hypot(x, z);
    if (radius < 0.01) continue;

    const bump =
      1 +
      (0.16 * Math.sin(angle * 3 + 1.7) + 0.08 * Math.sin(angle * 7 + 4.1)) *
        (1 - 0.35 * t);
    const newY = y + Math.sin(angle * 4 + 2.2) * 0.45 * (1 - t);
    pos.setXYZ(i, x * bump, newY, z * bump);
  }

  geometry = geometry.toNonIndexed();
  const count = geometry.attributes.position.count;
  const colors = new Float32Array(count * 3);
  const low = new THREE.Color(0x565747);
  const mid = new THREE.Color(0x7c745f);
  const high = new THREE.Color(0x978970);

  for (let i = 0; i < count; i += 3) {
    const cy =
      (geometry.attributes.position.getY(i) +
        geometry.attributes.position.getY(i + 1) +
        geometry.attributes.position.getY(i + 2)) /
      3;
    const t = clamp(cy / CASTLE.top, 0, 1);
    const color =
      t < 0.55
        ? low.clone().lerp(mid, t / 0.55)
        : mid.clone().lerp(high, (t - 0.55) / 0.45);
    color.multiplyScalar(0.9 + rng() * 0.2);
    for (let k = 0; k < 3; k++) {
      colors[(i + k) * 3] = color.r;
      colors[(i + k) * 3 + 1] = color.g;
      colors[(i + k) * 3 + 2] = color.b;
    }
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();

  const crag = new THREE.Mesh(geometry, local.vertexRock);
  crag.position.set(CASTLE.x, 0, CASTLE.z);
  world.add(crag);

  // Grass and moss soften the flat crown around the castle apron.
  const mossPatches = [];
  for (let i = 0; i < 16; i++) {
    const angle = rng() * Math.PI * 2;
    const r = 12 + rng() * 11;
    const patch = new THREE.IcosahedronGeometry(1.6 + rng() * 2.6, 0);
    patch.scale(1.4, 0.16, 1.05);
    patch.rotateY(rng() * Math.PI);
    patch.translate(
      CASTLE.x + Math.cos(angle) * r,
      CASTLE.top + 0.04,
      CASTLE.z + Math.sin(angle) * r,
    );
    mossPatches.push(patch);
  }
  const moss = new THREE.Mesh(
    mergeGeometries(mossPatches),
    new THREE.MeshStandardMaterial({ color: 0x5f7546, roughness: 1, flatShading: true }),
  );
  moss.receiveShadow = true;
  world.add(moss);

  const outcrops = [];
  for (let i = 0; i < 8; i++) {
    const angle = rng() * Math.PI * 2;
    const r = 13 + rng() * 9;
    const stone = new THREE.DodecahedronGeometry(0.8 + rng() * 1.4, 0);
    stone.scale(1.3, 0.7 + rng() * 0.5, 1.1);
    stone.translate(
      CASTLE.x + Math.cos(angle) * r,
      CASTLE.top + 0.3,
      CASTLE.z + Math.sin(angle) * r,
    );
    outcrops.push(stone);
  }
  const outcropMesh = new THREE.Mesh(mergeGeometries(outcrops), local.castleStone);
  outcropMesh.castShadow = true;
  outcropMesh.receiveShadow = true;
  world.add(outcropMesh);

  // A few broken boulders at the foot of the crag.
  const boulders = [];
  for (let i = 0; i < 7; i++) {
    const angle = rng() * Math.PI * 2;
    const r = 26 + rng() * 12;
    const boulder = new THREE.DodecahedronGeometry(1.6 + rng() * 2.4, 0);
    boulder.scale(1, 0.6 + rng() * 0.4, 1);
    boulder.translate(
      CASTLE.x + Math.cos(angle) * r,
      -0.2,
      CASTLE.z + Math.sin(angle) * r,
    );
    boulders.push(boulder);
  }
  const rocks = new THREE.Mesh(mergeGeometries(boulders), local.castleStone);
  rocks.receiveShadow = true;
  world.add(rocks);
}

/* ------------------------------------------------------------------ */
/* Riverbank detail                                                    */
/* ------------------------------------------------------------------ */

function addRiverside(world, materials, local, rng) {
  // Dirt road from the bridge to the castle stair.
  const pathPoints = [
    new THREE.Vector3(
      RIVER.bridgeX,
      0,
      RIVER.centerZ(RIVER.bridgeX) - RIVER.bridgeLength / 2 - 0.8,
    ),
    new THREE.Vector3(28, 0, -143),
    new THREE.Vector3(8, 0, -145),
    new THREE.Vector3(-16, 0, -144),
    new THREE.Vector3(-38, 0, -141),
    new THREE.Vector3(-56, 0, -141),
  ];
  const pathCurve = new THREE.CatmullRomCurve3(pathPoints, false, 'centripetal', 0.5);
  const pathSamples = [];
  for (let i = 0; i <= 70; i++) {
    const p = pathCurve.getPointAt(i / 70);
    pathSamples.push({ x: p.x, z: p.z });
  }
  const pathGeo = buildRibbon(pathSamples, 2.2, 0.025, 13);
  const path = new THREE.Mesh(pathGeo, local.path);
  path.receiveShadow = true;
  world.add(path);

  // Three small farmhouses on the far bank.
  const houseSpecs = [
    [4, -151, 7.2, 5.4, 4.4],
    [19, -147, 6.0, 5.0, 3.8],
    [32, -153, 7.8, 5.8, 4.8],
  ];
  const roofParts = [];
  const doorParts = [];
  const litWindowParts = [];
  const darkWindowParts = [];
  for (let i = 0; i < houseSpecs.length; i++) {
    const [x, z, w, d, h] = houseSpecs[i];
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      materials.plasters[i % materials.plasters.length],
    );
    body.position.set(x, h / 2, z);
    body.castShadow = false;
    world.add(body);

    const roof = makeHipRoof(w + 1, d + 1, 1.9);
    roof.translate(x, h, z);
    roofParts.push(roof);

    const door = new THREE.BoxGeometry(1.1, 2.1, 0.16);
    door.translate(x, 1.05, z + d / 2 + 0.08);
    doorParts.push(door);

    for (const offset of [-w * 0.28, w * 0.28]) {
      const window = new THREE.BoxGeometry(0.8, 1.15, 0.14);
      window.translate(x + offset, h * 0.62, z + d / 2 + 0.08);
      (i + offset > 0 ? litWindowParts : darkWindowParts).push(window);
    }
  }

  const houseRoofs = new THREE.Mesh(mergeGeometries(roofParts), materials.roofMats[0]);
  world.add(houseRoofs);
  const houseDoors = new THREE.Mesh(mergeGeometries(doorParts), materials.doorPanel);
  world.add(houseDoors);
  if (litWindowParts.length) {
    const litWindows = new THREE.Mesh(
      mergeGeometries(litWindowParts),
      materials.windowPaneLit,
    );
    world.add(litWindows);
  }
  if (darkWindowParts.length) {
    const darkWindows = new THREE.Mesh(
      mergeGeometries(darkWindowParts),
      materials.windowPane,
    );
    world.add(darkWindows);
  }

  // Cypresses along the road, the north bank and the south quay.
  const foliage = [];
  const trunks = [];
  const southXs = [-66, -49, -32, -15, 2, 18, 62, 78];
  for (const x of southXs) {
    addCypress(foliage, trunks, x, RIVER.centerZ(x) + RIVER.halfWidth + 4.2, 0.9 + rng() * 0.35);
  }

  for (let i = 0; i < 11; i++) {
    const t = 0.08 + (i / 10) * 0.86;
    const p = pathCurve.getPointAt(t);
    const tangent = pathCurve.getTangentAt(t);
    const nx = -tangent.z;
    const nz = tangent.x;
    const side = i % 2 === 0 ? 1 : -1;
    const offset = 4.1 + rng() * 2.1;
    addCypress(
      foliage,
      trunks,
      p.x + nx * offset * side,
      p.z + nz * offset * side,
      0.85 + rng() * 0.3,
    );
  }

  for (let i = 0; i < 4; i++) {
    addCypress(
      foliage,
      trunks,
      -14 + i * 14,
      RIVER.centerZ(-14 + i * 14) - RIVER.halfWidth - 4.5,
      0.8 + rng() * 0.25,
    );
  }

  const leaves = new THREE.Mesh(mergeGeometries(foliage), materials.foliage);
  world.add(leaves);
  const wood = new THREE.Mesh(mergeGeometries(trunks), materials.trunk);
  world.add(wood);

  // A line of lamps along the south quay.
  const lampX = [-58, -34, -8, 20, 68];
  const lampParts = [];
  const lanternParts = [];
  for (const x of lampX) {
    const z = RIVER.centerZ(x) + RIVER.halfWidth + 2.6;
    const post = new THREE.CylinderGeometry(0.06, 0.09, 2.7, 6);
    post.translate(x, 1.35, z);
    lampParts.push(post);

    const arm = new THREE.BoxGeometry(0.5, 0.08, 0.08);
    arm.translate(x + 0.18, 2.68, z);
    lampParts.push(arm);

    const cage = new THREE.BoxGeometry(0.34, 0.46, 0.34);
    cage.translate(x + 0.4, 2.46, z);
    lampParts.push(cage);

    const lantern = new THREE.BoxGeometry(0.23, 0.32, 0.23);
    lantern.translate(x + 0.4, 2.46, z);
    lanternParts.push(lantern);
  }
  const posts = new THREE.Mesh(mergeGeometries(lampParts), materials.iron);
  world.add(posts);
  const lanterns = new THREE.Mesh(mergeGeometries(lanternParts), materials.windowPaneLit);
  world.add(lanterns);

  // Low scrub along the water.
  const scrub = [];
  for (let i = 0; i < 28; i++) {
    const x = -100 + rng() * 200;
    const z = RIVER.centerZ(x) - RIVER.halfWidth - 1.4 - rng() * 1.5;
    const bush = new THREE.IcosahedronGeometry(0.5 + rng() * 0.7, 0);
    bush.scale(1.3, 0.7, 1.1);
    bush.translate(x, 0.45, z);
    scrub.push(bush);
  }
  const bushes = new THREE.Mesh(mergeGeometries(scrub), materials.foliageLight);
  world.add(bushes);
}

function addCypress(foliage, trunks, x, z, scale) {
  const trunk = new THREE.CylinderGeometry(0.13 * scale, 0.2 * scale, 2.2 * scale, 5);
  trunk.translate(x, 1.1 * scale, z);
  trunks.push(trunk);

  const lower = new THREE.ConeGeometry(1.05 * scale, 6.8 * scale, 7);
  lower.translate(x, 4.6 * scale, z);
  foliage.push(lower);

  const upper = new THREE.ConeGeometry(0.7 * scale, 3.4 * scale, 7);
  upper.translate(x, 7.4 * scale, z);
  foliage.push(upper);
}

/* ------------------------------------------------------------------ */
/* Mountains                                                           */
/* ------------------------------------------------------------------ */

function addMountains(world, local, rng) {
  const peaks = [
    [-560, -590, 190, 210],
    [-270, -700, 225, 225],
    [90, -690, 205, 210],
    [420, -590, 175, 190],
    [650, -290, 160, 180],
    [690, 90, 145, 185],
    [500, 470, 135, 195],
    [140, 640, 125, 200],
    [-280, 620, 145, 195],
    [-590, 420, 155, 185],
    [-720, 80, 170, 190],
    [-700, -300, 185, 195],
  ];

  const parts = [];
  for (let i = 0; i < peaks.length; i++) {
    const [x, z, height, radius] = peaks[i];
    const seed = i * 2.37 + 0.8;

    const main = makeMountainGeometry(radius, height, seed, rng);
    main.applyMatrix4(
      new THREE.Matrix4().compose(
        new THREE.Vector3(x, -4, z),
        new THREE.Quaternion(),
        new THREE.Vector3(1, 1, 1),
      ),
    );
    parts.push(main);

    const shoulder = makeMountainGeometry(radius * 0.72, height * 0.58, seed + 4.1, rng);
    const side = i % 2 === 0 ? 1 : -1;
    shoulder.applyMatrix4(
      new THREE.Matrix4().compose(
        new THREE.Vector3(x + side * radius * 0.52, -4, z + radius * 0.22),
        new THREE.Quaternion(),
        new THREE.Vector3(1, 1, 1),
      ),
    );
    parts.push(shoulder);

    const spur = makeMountainGeometry(radius * 0.46, height * 0.4, seed + 8.4, rng);
    spur.applyMatrix4(
      new THREE.Matrix4().compose(
        new THREE.Vector3(x - side * radius * 0.55, -4, z - radius * 0.12),
        new THREE.Quaternion(),
        new THREE.Vector3(1, 1, 1),
      ),
    );
    parts.push(spur);
  }

  const mesh = new THREE.Mesh(mergeGeometries(parts), local.mountain);
  mesh.frustumCulled = false;
  world.add(mesh);
}

function makeMountainGeometry(radius, height, seed, rng) {
  let geometry = new THREE.ConeGeometry(radius, height, 11, 5, true);
  geometry.translate(0, height / 2, 0);

  const pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = clamp(y / height, 0, 1);
    const angle = Math.atan2(z, x);
    const radiusAt = Math.hypot(x, z);
    if (radiusAt < 0.01) continue;

    const bump =
      1 +
      (0.26 * Math.sin(angle * 3 + seed) + 0.15 * Math.sin(angle * 7 + seed * 2.3)) *
        (1 - 0.35 * t);
    const ridge = 1 + 0.08 * Math.sin(angle * 5 + seed * 1.7);
    pos.setXYZ(i, x * bump, y * ridge, z * bump);
  }

  geometry = geometry.toNonIndexed();
  const count = geometry.attributes.position.count;
  const colors = new Float32Array(count * 3);
  const rockLow = new THREE.Color(0x3d4038);
  const rockMid = new THREE.Color(0x585a4c);
  const rockHigh = new THREE.Color(0x736f5e);
  const snow = new THREE.Color(0xf4ecda);
  const sunDir = new THREE.Vector3(0.25, 0.45, 0.45).normalize();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const n = new THREE.Vector3();

  for (let i = 0; i < count; i += 3) {
    const y =
      (geometry.attributes.position.getY(i) +
        geometry.attributes.position.getY(i + 1) +
        geometry.attributes.position.getY(i + 2)) /
      3;
    const t = clamp(y / height, 0, 1);
    const color =
      t < 0.55
        ? rockLow.clone().lerp(rockMid, t / 0.55)
        : rockMid.clone().lerp(rockHigh, (t - 0.55) / 0.45);

    const snowLine = 0.5 + Math.sin(seed * 3.1 + i * 0.017) * 0.07;
    if (t > snowLine) {
      const mix = clamp((t - snowLine) / 0.14, 0, 1) * (0.86 + rng() * 0.14);
      color.lerp(snow, mix);
    }

    a.fromBufferAttribute(geometry.attributes.position, i);
    b.fromBufferAttribute(geometry.attributes.position, i + 1);
    c.fromBufferAttribute(geometry.attributes.position, i + 2);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    n.crossVectors(ab, ac).normalize();
    if (n.y < 0) n.negate();

    // MeshBasicMaterial is not lit, so bake a faceted sun/shade term into
    // the vertex colors. This keeps the snow crisp through the haze.
    const light = 0.74 + 0.38 * Math.max(0, n.dot(sunDir));
    color.multiplyScalar(light * (0.94 + rng() * 0.12));

    for (let k = 0; k < 3; k++) {
      colors[(i + k) * 3] = color.r;
      colors[(i + k) * 3 + 1] = color.g;
      colors[(i + k) * 3 + 2] = color.b;
    }
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function pushBox(list, w, h, d, x, y, z, rotY = 0) {
  const geometry = new THREE.BoxGeometry(w, h, d);
  if (rotY) geometry.rotateY(rotY);
  geometry.translate(x, y, z);
  list.push(geometry);
}

function merlonsAlongX(list, x0, x1, z, y, depth = 0.55) {
  for (let x = x0 + 0.85; x <= x1 - 0.35; x += 1.8) {
    pushBox(list, 0.82, 0.9, depth, x, y + 0.45, z);
  }
}

function merlonsAlongZ(list, z0, z1, x, y, depth = 0.55) {
  for (let z = z0 + 0.85; z <= z1 - 0.35; z += 1.8) {
    pushBox(list, depth, 0.9, 0.82, x, y + 0.45, z);
  }
}

function archPanel(width, height) {
  const shape = new THREE.Shape();
  const r = width / 2;
  const straight = Math.max(0.02, height - r);
  shape.moveTo(-r, 0);
  shape.lineTo(-r, straight);
  shape.absarc(0, straight, r, Math.PI, 0, true);
  shape.lineTo(r, 0);
  shape.closePath();
  return new THREE.ShapeGeometry(shape, 16);
}
