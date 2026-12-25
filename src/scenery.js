import * as THREE from 'three';
import {
  mergeSafe,
  makeHipRoof,
  makeSculptedRock,
  applyTriplanarUVs,
  buildOrganicCypressParts,
} from './geometry.js';
import { clamp, mulberry32 } from './util.js';
import { buildKeepAndCitadelExpansion } from './citadel.js';
import { MAIN_RIVER, SAMPLED_CHANNELS, QUARRY_BRIDGE } from './riverRules.js';
import {
  ALPINE_SPIRES,
  fbm2D,
  ridgedFbm2D,
  sampleAlpineHeight,
} from './mountainTerrain.js';

/**
 * Photorealistic Arno river valley, three-arch cutwater stone viaduct,
 * stratified limestone crag & citadel, Tuscan cypresses, and sunlit alpine massif.
 */
export const RIVER = MAIN_RIVER;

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
    uDeep: { value: new THREE.Color(0x0f3239) },
    uShallow: { value: new THREE.Color(0x47685e) },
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
  addLinkedRivers(root, materials, local);
  addQuays(root, materials);
  addBridge(root, materials, local, colliders);
  addQuarryBridge(root, materials);
  addSouthValleyLanding(root, materials, colliders);
  const citadel = addCastle(root, materials, local, textures, dynamic, colliders, rng);
  addRiverside(root, materials, local, rng);
  addMountains(root, local, rng);

  return {
    root,
    activities: citadel.activities,
    relics: citadel.relics,
    triggerBeacon: citadel.triggerBeacon,
    update(t, dt = 0.016) {
      waterUniforms.uTime.value = t;
      waterUniforms.uSunDirection.value.copy(atmosphere.sunDirection);
      waterUniforms.uSunColor.value.copy(atmosphere.sunLight.color).multiplyScalar(1.32);
      waterUniforms.uFogColor.value.copy(scene.fog.color);
      waterUniforms.uFogDensity.value = scene.fog.density;
      const palette = atmosphere.palette;
      const night = palette.night ?? 0;
      waterUniforms.uNight.value = night;
      waterUniforms.uSky.value
        .setHex(palette.horizon)
        .lerp(new THREE.Color(palette.mid), 0.36)
        .lerp(new THREE.Color(palette.zenith), night * 0.5);

      for (const flag of dynamic.flags) {
        flag.group.rotation.y = flag.base + Math.sin(t * 1.55 + flag.phase) * 0.11;
      }
      citadel.update(t, dt);
    },
  };
}

/* ------------------------------------------------------------------ */
/* Materials                                                           */
/* ------------------------------------------------------------------ */

function createLocalMaterials(textures, waterUniforms, materials) {
  const pathTex = textures.dirt.clone();
  pathTex.needsUpdate = true;
  pathTex.repeat.set(1.4, 9);
  const pathNorm = textures.dirtNormal.clone();
  pathNorm.needsUpdate = true;
  pathNorm.repeat.set(1.4, 9);
  const pathRough = textures.dirtRough.clone();
  pathRough.needsUpdate = true;
  pathRough.repeat.set(1.4, 9);

  const deckTex = textures.paving.clone();
  deckTex.needsUpdate = true;
  deckTex.repeat.set(6, 2);
  const deckNorm = textures.pavingNormal.clone();
  deckNorm.needsUpdate = true;
  deckNorm.repeat.set(6, 2);
  const deckRough = textures.pavingRough.clone();
  deckRough.needsUpdate = true;
  deckRough.repeat.set(6, 2);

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
      normalMap: deckNorm,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: deckRough,
      color: 0xd4c7ae,
      roughness: 1.0,
    }),
    bridgeDark: new THREE.MeshStandardMaterial({
      normalMap: textures.rockNormal,
      normalScale: new THREE.Vector2(0.7, 0.7),
      color: 0x675f52,
      roughness: 0.94,
    }),
    castleStone: materials.castleStone,
    castleDark: new THREE.MeshStandardMaterial({
      color: 0x2f2a23,
      roughness: 0.95,
    }),
    path: new THREE.MeshStandardMaterial({
      map: pathTex,
      normalMap: pathNorm,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: pathRough,
      color: 0xb6a283,
      roughness: 1.0,
    }),
    cloth: new THREE.MeshStandardMaterial({
      normalMap: textures.fabricNormal,
      normalScale: new THREE.Vector2(0.75, 0.75),
      color: 0x772b24,
      roughness: 0.9,
      side: THREE.DoubleSide,
    }),
    vertexRock: new THREE.MeshStandardMaterial({
      map: textures.rock,
      normalMap: textures.rockNormal,
      normalScale: new THREE.Vector2(1.35, 1.35),
      roughnessMap: textures.rockRough,
      vertexColors: true,
      roughness: 1.0,
      metalness: 0.02,
      flatShading: false,
    }),
    mountain: (() => {
      const mat = new THREE.MeshStandardMaterial({
        normalMap: textures.rockNormal,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughness: 0.96,
        metalness: 0.0,
        envMapIntensity: 0.28,
        vertexColors: true,
        side: THREE.DoubleSide,
        fog: true,
      });
      mat.customProgramCacheKey = () => 'alpine-mountain-strata-v2';
      mat.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vMtnWorldPos;\nvarying vec3 vMtnWorldNormal;')
          .replace(
            '#include <project_vertex>',
            `#include <project_vertex>
            vMtnWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
            vMtnWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
          );
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
            varying vec3 vMtnWorldPos;
            varying vec3 vMtnWorldNormal;
            float mtnHash(vec2 p) {
              p = fract(p * vec2(123.34, 456.21));
              p += dot(p, p + 45.32);
              return fract(p.x * p.y);
            }
            float mtnNoise(vec2 p) {
              vec2 i = floor(p);
              vec2 f = fract(p);
              f = f * f * (3.0 - 2.0 * f);
              float a = mtnHash(i);
              float b = mtnHash(i + vec2(1.0, 0.0));
              float c = mtnHash(i + vec2(0.0, 1.0));
              float d = mtnHash(i + vec2(1.0, 1.0));
              return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
            }
            float mtnFbm(vec2 p) {
              float s = 0.0;
              float a = 0.5;
              mat2 rot = mat2(0.86, -0.51, 0.51, 0.86);
              for (int i = 0; i < 4; i++) {
                s += a * mtnNoise(p);
                p = rot * p * 2.08;
                a *= 0.5;
              }
              return s;
            }`,
          )
          .replace(
            '#include <map_fragment>',
            `#include <map_fragment>
            // World-space procedural rock strata, fracture micro-relief, and slope-aware snowpack.
            vec3 mN = normalize(vMtnWorldNormal);
            float mUp = clamp(abs(mN.y), 0.0, 1.0);
            float cliffMask = 1.0 - smoothstep(0.46, 0.82, mUp);
            float rockDetail = mtnFbm(vMtnWorldPos.xz * 0.014 + vec2(vMtnWorldPos.y * 0.008));
            float microGrain = mtnNoise(vMtnWorldPos.xz * 0.055 + vMtnWorldPos.y * 0.032);
            float faultWarp = mtnFbm(vMtnWorldPos.xz * 0.0045) * 26.0;
            float strata = sin((vMtnWorldPos.y + faultWarp) * 0.16);
            float strataFine = sin((vMtnWorldPos.y - faultWarp * 0.4) * 0.48);
            float bandShade = 0.88 + 0.08 * strata + 0.05 * strataFine + (rockDetail - 0.5) * 0.22 + (microGrain - 0.5) * 0.08;

            vec3 baseRock = mix(diffuseColor.rgb, vec3(0.24, 0.30, 0.38), cliffMask * 0.42);
            vec3 sunlitRock = baseRock * bandShade;
            // Subtle cool slate darkening in deep shadow ribs and lower rock faces
            float ribDarken = smoothstep(0.22, 0.72, rockDetail);
            sunlitRock = mix(sunlitRock * vec3(0.76, 0.82, 0.92), sunlitRock * vec3(1.06, 1.03, 0.98), ribDarken);

            // Per-pixel organic snow accumulation broken up by rock ribs and slope steepness
            float altNorm = clamp(vMtnWorldPos.y / 285.0, 0.0, 1.15);
            float snowDrift = (rockDetail - 0.5) * 0.24 + (microGrain - 0.5) * 0.08;
            float snowHeight = smoothstep(0.44 + snowDrift, 0.76 + snowDrift, altNorm);
            float snowSlope = smoothstep(0.38, 0.76, mUp);
            float snowMask = snowHeight * (0.14 + 0.86 * snowSlope);
            vec3 snowCol = vec3(0.84, 0.87, 0.91) * (0.94 + 0.08 * microGrain);
            diffuseColor.rgb = mix(sunlitRock, snowCol, clamp(snowMask, 0.0, 0.92));

            // Gentle valley mist settling thicker in low basins than high sunlit peaks
            float valleyMist = (1.0 - smoothstep(10.0, 165.0, vMtnWorldPos.y)) * 0.14;
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.56, 0.58, 0.60), valleyMist);`,
          );
      };
      return mat;
    })(),
    bridgeShadow: new THREE.MeshBasicMaterial({
      map: textures.glow,
      color: 0x091314,
      transparent: true,
      opacity: 0.44,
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
    return sin(dot(p, vec2(0.38, 0.92)) + t * 0.95) * 0.45
      + sin(dot(p, vec2(0.14, -0.52)) + t * 0.62) * 0.32
      + sin(dot(p, vec2(0.86, 0.24)) + t * 1.38) * 0.16
      + sin(dot(p, vec2(-0.72, 0.64)) + t * 1.85) * 0.09;
  }

  void main() {
    vec2 p = vWorld.xz;
    float t = uTime;

    float e = 0.42;
    float h0 = wave(p, t);
    float hx = wave(p + vec2(e, 0.0), t);
    float hz = wave(p + vec2(0.0, e), t);
    vec2 slope = vec2(hx - h0, hz - h0) / e;

    float n1 = noise(p * 0.65 + vec2(t * 0.14, 0.0));
    float n2 = noise(p * 1.95 - vec2(t * 0.22, t * 0.04));
    float n3 = noise(p * 4.8 + vec2(t * 0.28, -t * 0.15));
    float n4 = noise(p * 9.2 - vec2(t * 0.35, t * 0.19));
    slope += vec2(n2 - n1 * 0.5, n1 - n2 * 0.5) * 0.22;
    slope += vec2(n3 - n2 * 0.5, n2 - n3 * 0.5) * 0.11;
    slope += vec2(n4 - n3 * 0.5, n3 - n4 * 0.5) * 0.055;

    vec3 N = normalize(vec3(-slope.x * 0.22, 1.0, -slope.y * 0.22));
    vec3 V = normalize(cameraPosition - vWorld);

    // Physical water Schlick Fresnel (F0 = 0.02)
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = 0.02 + 0.98 * pow(1.0 - ndv, 4.2);

    float bankMask = clamp(
      (1.0 - smoothstep(0.0, 0.14, vUv.y)) + (1.0 - smoothstep(0.0, 0.14, 1.0 - vUv.y)),
      0.0,
      1.0
    );
    float depthNoise = 0.35 + 0.30 * noise(p * 0.08 + vec2(t * 0.015, 0.0));
    vec3 waterBody = mix(uDeep, uShallow, clamp(depthNoise + bankMask * 0.42, 0.0, 1.0));

    // Subtle river silt caustics in shallows
    float caustic = pow(noise(p * 1.4 + vec2(t * 0.24, -t * 0.12)), 2.5);
    waterBody += vec3(0.08, 0.12, 0.09) * caustic * bankMask * (1.0 - uNight * 0.7);

    vec3 skyRefl = mix(uSky, uSunColor * 0.85, pow(max(0.0, dot(reflect(-V, N), normalize(uSunDirection))), 4.0) * 0.32);
    vec3 color = mix(waterBody, skyRefl, clamp(fresnel * 0.88, 0.0, 0.92));

    vec3 L = normalize(uSunDirection);
    vec3 H = normalize(L + V);
    float ndh = max(dot(N, H), 0.0);
    float spark = pow(ndh, 380.0);
    float sheen = pow(ndh, 24.0);
    color += uSunColor * (spark * 3.4 + sheen * 0.09);

    // Gentle foam shimmer along stone quays
    float quayFoam = smoothstep(0.055, 0.0, min(vUv.y, 1.0 - vUv.y)) * (0.45 + 0.55 * n3);
    color = mix(color, vec3(0.68, 0.72, 0.66) * (1.0 - uNight * 0.65), quayFoam * 0.22);

    color = mix(color, color * vec3(0.42, 0.54, 0.76), uNight * 0.52);
    color += vec3(0.12, 0.20, 0.34) * fresnel * uNight * 0.26;

    float dist = distance(cameraPosition, vWorld);
    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
    color = mix(color, uFogColor, clamp(fogFactor, 0.0, 1.0));

    gl_FragColor = vec4(color, 1.0);
  }
`;

function addRiver(world, local) {
  const points = [];
  const segments = 260;
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const x = -540 + t * 1080;
    points.push({ x, z: RIVER.centerZ(x) });
  }

  const geometry = buildRibbon(points, RIVER.halfWidth, RIVER.waterY, 74);
  const river = new THREE.Mesh(geometry, local.water);
  river.frustumCulled = false;
  river.renderOrder = 1;
  world.add(river);
}

function addLinkedRivers(world, materials, local) {
  const bankMat = new THREE.MeshStandardMaterial({
    color: 0x4e4332,
    roughness: 0.96,
  });
  const boulderParts = [];
  const riverRng = mulberry32(0x71ea9);

  for (const channel of SAMPLED_CHANNELS) {
    // Earthen-stone riverbed bank framing each linked river channel
    const bedGeo = buildRibbon(
      channel.samples,
      channel.halfWidth + 1.05,
      0.014,
      Math.max(24, Math.round(channel.samples.length * 0.28)),
    );
    const bedMesh = new THREE.Mesh(bedGeo, bankMat);
    bedMesh.receiveShadow = true;
    world.add(bedMesh);

    const waterGeo = buildRibbon(
      channel.samples,
      channel.halfWidth,
      channel.waterY,
      Math.max(24, Math.round(channel.samples.length * 0.25)),
    );
    const waterMesh = new THREE.Mesh(waterGeo, local.water);
    waterMesh.frustumCulled = false;
    waterMesh.renderOrder = 0;
    world.add(waterMesh);

    // Sculpted mossy bank boulders tucked outside water edge & clear of crossings
    const step = channel.id === 'arno-valley-circuit' ? 14 : 10;
    for (let i = 4; i < channel.samples.length - 4; i += step) {
      const p = channel.samples[i];
      const next = channel.samples[Math.min(channel.samples.length - 1, i + 1)];
      const prev = channel.samples[Math.max(0, i - 1)];
      const tx = next.x - prev.x;
      const tz = next.z - prev.z;
      const len = Math.hypot(tx, tz) || 1;
      const nx = -tz / len;
      const nz = tx / len;

      // Keep crossings, Sawmill deck, and South Valley Landing completely unobstructed
      if (Math.hypot(p.x - QUARRY_BRIDGE.x, p.z - QUARRY_BRIDGE.z) < 16) continue;
      if (Math.hypot(p.x + 254, p.z - 216) < 14) continue;
      if (Math.hypot(p.x - 15.5, p.z - 196) < 15) continue;

      const side = (i / step) % 2 === 0 ? 1 : -1;
      const off = channel.halfWidth + 0.65 + riverRng() * 0.7;
      const rock = makeSculptedRock(0.45 + riverRng() * 0.5, 1, i * 1.7, {
        scaleX: 1.3,
        scaleY: 0.56,
        scaleZ: 1.1,
        mossTop: true,
      });
      rock.rotateY(riverRng() * Math.PI);
      rock.translate(p.x + nx * off * side, 0.05, p.z + nz * off * side);
      boulderParts.push(rock);
    }
  }

  if (boulderParts.length) {
    const boulders = new THREE.Mesh(mergeSafe(boulderParts), local.vertexRock);
    boulders.castShadow = true;
    boulders.receiveShadow = true;
    world.add(boulders);
  }
}

function addQuarryBridge(world, materials) {
  const group = new THREE.Group();
  group.position.set(QUARRY_BRIDGE.x, 0, QUARRY_BRIDGE.z);
  world.add(group);

  const L = QUARRY_BRIDGE.length;
  const W = QUARRY_BRIDGE.width;
  const deckY = (dz) =>
    QUARRY_BRIDGE.endY +
    (QUARRY_BRIDGE.midY - QUARRY_BRIDGE.endY) * Math.cos((dz / L) * Math.PI);

  const timberParts = [];
  const stoneParts = [];
  const segs = 18;

  for (let i = 0; i < segs; i++) {
    const z0 = -L / 2 + (i / segs) * L;
    const z1 = -L / 2 + ((i + 1) / segs) * L;
    const y0 = deckY(z0);
    const y1 = deckY(z1);
    const mz = (z0 + z1) / 2;
    const my = (y0 + y1) / 2;
    const len = Math.hypot(z1 - z0, y1 - y0);
    const pitch = Math.atan2(y1 - y0, z1 - z0);

    const plank = new THREE.BoxGeometry(W, 0.22, len + 0.06);
    plank.rotateX(-pitch);
    plank.translate(0, my - 0.1, mz);
    timberParts.push(plank);

    for (const side of [-1, 1]) {
      const rail = new THREE.BoxGeometry(0.16, 0.14, len + 0.08);
      rail.rotateX(-pitch);
      rail.translate(side * (W / 2 - 0.16), my + 0.88, mz);
      timberParts.push(rail);

      if (i % 2 === 0) {
        const post = new THREE.BoxGeometry(0.16, 0.98, 0.16);
        post.translate(side * (W / 2 - 0.16), my + 0.42, mz);
        timberParts.push(post);
      }
    }
  }

  for (const endSide of [-1, 1]) {
    const abutment = new THREE.BoxGeometry(W + 0.7, 1.35, 2.6);
    abutment.translate(0, 0.08, endSide * (L / 2 + 0.4));
    stoneParts.push(abutment);

    const ramp = new THREE.BoxGeometry(W - 0.2, 0.18, QUARRY_BRIDGE.rampLength + 0.5);
    ramp.rotateX(endSide * Math.atan2(QUARRY_BRIDGE.endY, QUARRY_BRIDGE.rampLength));
    ramp.translate(
      0,
      QUARRY_BRIDGE.endY * 0.5 - 0.04,
      endSide * (L / 2 + QUARRY_BRIDGE.rampLength / 2),
    );
    timberParts.push(ramp);
  }

  const timber = new THREE.Mesh(mergeSafe(timberParts), materials.wood);
  timber.castShadow = true;
  timber.receiveShadow = true;
  group.add(timber);

  const stone = new THREE.Mesh(mergeSafe(stoneParts), materials.stoneBase);
  stone.castShadow = true;
  stone.receiveShadow = true;
  group.add(stone);
}

function addSouthValleyLanding(world, materials, colliders) {
  // Scenic riverside stone pier & moored lantern rowboat straight south of South Gate Depot
  const px = 15.5;
  const pz = 191.2;
  const g = new THREE.Group();
  g.position.set(px, 0, pz);

  const quayStone = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.5, 3.2), materials.ashlar);
  quayStone.position.set(0, 0.25, 0);
  quayStone.castShadow = true;
  quayStone.receiveShadow = true;
  g.add(quayStone);

  for (const bx of [-3.1, 3.1]) {
    const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.72, 8), materials.wood);
    bollard.position.set(bx, 0.75, 1.2);
    bollard.castShadow = true;
    g.add(bollard);
    colliders.circles.push({ x: px + bx, z: pz + 1.2, r: 0.35, minY: 0, maxY: 1.4 });
  }

  const lanternPost = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 2.4, 8), materials.iron);
  lanternPost.position.set(-3.1, 1.5, -0.6);
  lanternPost.castShadow = true;
  g.add(lanternPost);

  const lanternGlobe = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 8, 6),
    materials.windowPaneLit,
  );
  lanternGlobe.position.set(-3.1, 2.75, -0.6);
  g.add(lanternGlobe);

  // Small moored skiff floating gently on South Valley River
  const skiff = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.42, 1.15), materials.doorPanel);
  skiff.position.set(1.2, 0.24, 3.4);
  skiff.rotation.y = 0.24;
  skiff.castShadow = true;
  g.add(skiff);

  world.add(g);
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
  const segments = 96;

  for (const side of [-1, 1]) {
    for (let i = 0; i < segments; i++) {
      const t0 = i / segments;
      const t1 = (i + 1) / segments;
      const x0 = -212 + t0 * 462;
      const x1 = -212 + t1 * 462;
      const z0 = RIVER.centerZ(x0) + side * RIVER.halfWidth;
      const z1 = RIVER.centerZ(x1) + side * RIVER.halfWidth;
      const dx = x1 - x0;
      const dz = z1 - z0;
      const len = Math.hypot(dx, dz);
      const angle = -Math.atan2(dz, dx);
      const mx = (x0 + x1) / 2;
      const mz = (z0 + z1) / 2;

      const wall = new THREE.BoxGeometry(len + 0.34, 0.86, 1.45);
      wall.applyMatrix4(
        new THREE.Matrix4().compose(
          new THREE.Vector3(mx, 0.14, mz),
          new THREE.Quaternion().setFromAxisAngle(UP, angle),
          new THREE.Vector3(1, 1, 1),
        ),
      );
      wallParts.push(wall);

      const cap = new THREE.BoxGeometry(len + 0.44, 0.14, 1.88);
      cap.applyMatrix4(
        new THREE.Matrix4().compose(
          new THREE.Vector3(mx, 0.62, mz),
          new THREE.Quaternion().setFromAxisAngle(UP, angle),
          new THREE.Vector3(1, 1, 1),
        ),
      );
      capParts.push(cap);
    }
  }

  const wall = new THREE.Mesh(mergeSafe(wallParts), materials.ashlar);
  wall.receiveShadow = true;
  wall.castShadow = true;
  world.add(wall);

  const cap = new THREE.Mesh(mergeSafe(capParts), materials.trim);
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
  const steps = 40;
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
    curveSegments: 22,
    steps: 1,
  });
  geometry.translate(0, 0, -W / 2);

  const bridge = new THREE.Mesh(geometry, local.bridgeStone);
  bridge.castShadow = true;
  bridge.receiveShadow = true;
  group.add(bridge);

  const deckSegments = 40;
  const deckPositions = [];
  const deckUvs = [];
  const deckIndices = [];
  for (let i = 0; i <= deckSegments; i++) {
    const t = i / deckSegments;
    const x = -L / 2 + t * L;
    const y = deckY(x) + 0.01;
    const z = W / 2 - 0.31;
    deckPositions.push(x, y, z, x, y, -z);
    deckUvs.push(t * 14, 0, t * 14, 1);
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

  // Parapets, molded stringcourse corbels, and stone coping
  const parapetParts = [];
  const copingParts = [];
  const corbelParts = [];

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

      const cap = new THREE.BoxGeometry(len + 0.1, 0.15, 0.62);
      cap.applyMatrix4(
        new THREE.Matrix4().compose(
          new THREE.Vector3(midX, midY + 0.95, z),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, tilt)),
          new THREE.Vector3(1, 1, 1),
        ),
      );
      copingParts.push(cap);

      // Continuous projecting cornice belt just below parapet base
      const belt = new THREE.BoxGeometry(len + 0.1, 0.2, 0.24);
      belt.applyMatrix4(
        new THREE.Matrix4().compose(
          new THREE.Vector3(midX, midY - 0.12, side * (W / 2 + 0.08)),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, tilt)),
          new THREE.Vector3(1, 1, 1),
        ),
      );
      corbelParts.push(belt);

      if (i % 2 === 0) {
        const dentil = new THREE.BoxGeometry(0.32, 0.28, 0.24);
        dentil.translate(midX, midY - 0.34, side * (W / 2 + 0.07));
        corbelParts.push(dentil);
      }
    }

    const endZ = side * (W / 2 - 0.28);
    for (const endX of [L / 2 - 0.28, -L / 2 + 0.28]) {
      const endYPos = deckY(endX);
      const post = new THREE.BoxGeometry(0.94, 1.56, 0.94);
      post.translate(endX, endYPos + 0.72, endZ);
      parapetParts.push(post);

      const postCap = new THREE.BoxGeometry(1.12, 0.18, 1.12);
      postCap.translate(endX, endYPos + 1.55, endZ);
      copingParts.push(postCap);

      const finial = new THREE.SphereGeometry(0.24, 10, 8);
      finial.translate(endX, endYPos + 1.78, endZ);
      copingParts.push(finial);
    }
  }

  // Pointed triangular cutwater piers (starlings) between the arches
  const pierXs = [-10.2, 10.2];
  const cutwaterShape = new THREE.Shape();
  cutwaterShape.moveTo(-2.1, 0);
  cutwaterShape.lineTo(0, 2.35);
  cutwaterShape.lineTo(2.1, 0);
  cutwaterShape.closePath();

  for (const px of pierXs) {
    for (const side of [-1, 1]) {
      const cw = new THREE.ExtrudeGeometry(cutwaterShape, { depth: 3.1, bevelEnabled: false });
      cw.rotateX(-Math.PI / 2);
      if (side < 0) cw.rotateY(Math.PI);
      cw.translate(px, -0.9, side * (W / 2 - 0.02));
      parapetParts.push(cw);

      const cwCap = new THREE.ConeGeometry(2.25, 0.95, 4);
      cwCap.rotateY(Math.PI / 4);
      cwCap.scale(1.0, 1.0, 0.65);
      cwCap.translate(px, 2.55, side * (W / 2 + 0.95));
      copingParts.push(cwCap);

      // Buttress pilaster rising from cutwater cap to parapet cornice
      const pilaster = new THREE.BoxGeometry(1.3, deckY(px) - 2.3, 0.44);
      pilaster.translate(px, 2.3 + (deckY(px) - 2.3) / 2, side * (W / 2 + 0.18));
      parapetParts.push(pilaster);
    }
  }

  // Carved stone voussoir rings framing each arch + projecting keystones
  const keystones = [];
  for (const arch of arches) {
    const r = arch.span / 2;
    const count = 13;
    for (const side of [-1, 1]) {
      for (let i = 0; i <= count; i++) {
        const t = i / count;
        const a = Math.PI * (1 - t);
        const vx = arch.cx + Math.cos(a) * (r + 0.28);
        const vy = 0.08 + Math.sin(a) * (arch.rise + 0.28);
        const isKey = i === Math.floor(count / 2);
        const voussoir = new THREE.BoxGeometry(
          isKey ? 0.68 : 0.44,
          isKey ? 0.96 : 0.64,
          isKey ? 0.34 : 0.24,
        );
        voussoir.rotateZ(a - Math.PI / 2);
        voussoir.translate(vx, vy, side * (W / 2 + (isKey ? 0.09 : 0.04)));
        (isKey ? keystones : corbelParts).push(voussoir);
      }
    }
  }

  const parapets = new THREE.Mesh(mergeSafe(parapetParts), local.bridgeStone);
  parapets.castShadow = true;
  parapets.receiveShadow = true;
  group.add(parapets);

  const copings = new THREE.Mesh(mergeSafe(copingParts), materials.trim);
  copings.castShadow = true;
  copings.receiveShadow = true;
  group.add(copings);

  const corbels = new THREE.Mesh(mergeSafe(corbelParts), materials.trim);
  corbels.receiveShadow = true;
  group.add(corbels);

  const keys = new THREE.Mesh(mergeSafe(keystones), materials.trim);
  keys.castShadow = true;
  group.add(keys);

  // Soft shadow stain under arches on water
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(L * 0.94, W + 5.5),
    local.bridgeShadow,
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = RIVER.waterY + 0.012;
  group.add(shadow);

  // Ornate wrought-iron parapet lanterns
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
      const light = new THREE.PointLight(0xffb066, 6.2, 16, 2);
      light.position.set(x, y + 2.2, z);
      group.add(light);
    }
  }
  const lampPosts = new THREE.Mesh(mergeSafe(lampParts), materials.iron);
  lampPosts.castShadow = true;
  group.add(lampPosts);
  const lampGlass = new THREE.Mesh(mergeSafe(lampGlows), materials.windowPaneLit);
  group.add(lampGlass);

  // Stone aprons at banks
  const rampLength = BRIDGE.rampLength;
  for (const side of [-1, 1]) {
    const rShape = new THREE.Shape();
    const inner = side * (L / 2);
    const outer = side * (L / 2 + rampLength);
    rShape.moveTo(inner, 0.01);
    rShape.lineTo(outer, 0.01);
    rShape.lineTo(inner, endY);
    rShape.closePath();
    const ramp = new THREE.ExtrudeGeometry(rShape, {
      depth: W - 0.7,
      bevelEnabled: false,
      steps: 1,
    });
    ramp.translate(0, 0, -(W - 0.7) / 2);
    const apron = new THREE.Mesh(ramp, local.bridgeDeck);
    apron.receiveShadow = true;
    group.add(apron);
  }

  // Turned cast-iron bollards at bridge approaches
  const localEntry = L / 2 - 1.7;
  const entryY = deckY(localEntry);
  const entryParts = [];
  for (const side of [-1, 1]) {
    const bz = side * (W / 2 - 0.5);
    const base = new THREE.CylinderGeometry(0.24, 0.28, 0.26, 12);
    base.translate(localEntry, entryY + 0.13, bz);
    const shaft = new THREE.CylinderGeometry(0.15, 0.20, 0.9, 12);
    shaft.translate(localEntry, entryY + 0.70, bz);
    const head = new THREE.SphereGeometry(0.20, 12, 8);
    head.translate(localEntry, entryY + 1.18, bz);
    entryParts.push(base, shaft, head);
  }
  const entry = new THREE.Mesh(mergeSafe(entryParts), materials.iron);
  entry.castShadow = true;
  group.add(entry);
}

function addBridgeLamp(group, materials, x, y, z, parts, glows) {
  const plinth = new THREE.CylinderGeometry(0.14, 0.18, 0.34, 8);
  plinth.translate(x, y + 1.12, z);
  const post = new THREE.CylinderGeometry(0.055, 0.09, 1.85, 8);
  post.translate(x, y + 1.95, z);
  const collar = new THREE.CylinderGeometry(0.16, 0.08, 0.12, 8);
  collar.translate(x, y + 2.86, z);
  const hood = new THREE.ConeGeometry(0.32, 0.24, 6);
  hood.translate(x, y + 3.42, z);
  const finial = new THREE.SphereGeometry(0.06, 8, 6);
  finial.translate(x, y + 3.56, z);
  parts.push(plinth, post, collar, hood, finial);

  const glow = new THREE.CylinderGeometry(0.16, 0.12, 0.38, 6);
  glow.translate(x, y + 3.10, z);
  glows.push(glow);

  const sprite = new THREE.Sprite(materials.glowSprite);
  sprite.position.set(x, y + 3.12, z);
  sprite.scale.set(2.4, 2.4, 1);
  group.add(sprite);
}

/* ------------------------------------------------------------------ */
/* Castle                                                              */
/* ------------------------------------------------------------------ */

function addCastle(world, materials, local, textures, dynamic, colliders, rng) {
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
  const portcullis = [];

  // Chamfered stone apron on summit
  const apron = new THREE.CylinderGeometry(21, 21.8, 0.72, 24);
  apron.translate(0, -0.32, 0);
  stone.push(apron);

  // Curtain walls + projecting stringcourse plinths
  pushBox(stone, 8.9, 6.6, 1.4, -11.55, 3.3, 11);
  pushBox(stone, 8.9, 6.6, 1.4, 11.55, 3.3, 11);
  pushBox(stone, 5.8, 1.15, 1.4, 0, 5.95, 11);
  pushBox(stone, 32, 6.6, 1.4, 0, 3.3, -11);
  pushBox(stone, 1.4, 6.6, 22, -16, 3.3, 0);
  pushBox(stone, 1.4, 6.6, 22, 16, 3.3, 0);

  // Curtain wall molded ledges
  pushBox(trim, 8.9, 0.22, 1.66, -11.55, 6.45, 11);
  pushBox(trim, 8.9, 0.22, 1.66, 11.55, 6.45, 11);
  pushBox(trim, 32, 0.22, 1.66, 0, 6.45, -11);
  pushBox(trim, 1.66, 0.22, 22, -16, 6.45, 0);
  pushBox(trim, 1.66, 0.22, 22, 16, 6.45, 0);

  merlonsAlongX(stone, -16, -7.2, 11.05, 6.6);
  merlonsAlongX(stone, 7.2, 16, 11.05, 6.6);
  merlonsAlongX(stone, -2.9, 2.9, 11.05, 6.6);
  merlonsAlongX(stone, -16, 16, -11.05, 6.6);
  merlonsAlongZ(stone, -11, 11, -16.05, 6.6);
  merlonsAlongZ(stone, -11, 11, 16.05, 6.6);

  // Gatehouse towers with plinths, machicolation corbels & stringcourses
  for (const x of [-5, 5]) {
    pushBox(stone, 4.7, 1.8, 5.2, x, 0.9, 11);
    pushBox(stone, 4.2, 12.6, 4.7, x, 6.3, 11);
    pushBox(trim, 4.5, 0.24, 5.0, x, 6.5, 11);
    pushBox(trim, 4.65, 0.28, 5.15, x, 12.48, 11);
    for (let cx = -1.6; cx <= 1.6; cx += 0.8) {
      pushBox(trim, 0.32, 0.45, 0.42, x + cx, 12.18, 13.42);
    }
    merlonsAlongX(stone, x - 2, x + 2, 13.35, 12.6, 0.5);
    merlonsAlongZ(stone, 8.8, 13.2, x + 2.15, 12.6, 0.5);
    merlonsAlongZ(stone, 8.8, 13.2, x - 2.15, 12.6, 0.5);

    for (const y of [4.8, 8.8]) {
      pushBox(dark, 0.28, 1.1, 0.2, x, y, 13.36);
      pushBox(trim, 0.5, 0.12, 0.26, x, y - 0.58, 13.38);
    }
  }

  // Carved stone gate archivolt & portcullis spears
  const gateArch = archPanel(5.2, 5.35);
  gateArch.translate(0, 0, 11.72);
  dark.push(gateArch);
  for (let x = -2.1; x <= 2.1; x += 0.42) {
    pushBox(portcullis, 0.075, 1.55, 0.12, x, 4.6, 11.78);
  }
  pushBox(portcullis, 4.5, 0.1, 0.16, 0, 4.05, 11.78);
  pushBox(portcullis, 4.5, 0.1, 0.16, 0, 5.25, 11.78);

  // Smooth 18-segment corner towers with battered stone plinths & corbel rings
  const cornerTowers = [
    [-16, 11, true],
    [16, 11, true],
    [-16, -11, false],
    [16, -11, false],
  ];
  for (const [x, z, crenellated] of cornerTowers) {
    const plinth = new THREE.CylinderGeometry(3.65, 4.15, 2.2, 18);
    plinth.translate(x, 1.1, z);
    stone.push(plinth);

    const tower = new THREE.CylinderGeometry(3.25, 3.6, 10.4, 18);
    tower.translate(x, 5.2, z);
    stone.push(tower);

    const collar = new THREE.CylinderGeometry(3.52, 3.45, 0.34, 18);
    collar.translate(x, 10.28, z);
    trim.push(collar);

    if (crenellated) {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        pushBox(
          stone,
          0.78,
          0.92,
          0.56,
          x + Math.cos(a) * 2.95,
          10.86,
          z + Math.sin(a) * 2.95,
          -a,
        );
        pushBox(
          trim,
          0.34,
          0.42,
          0.34,
          x + Math.cos(a) * 3.32,
          10.0,
          z + Math.sin(a) * 3.32,
          -a,
        );
      }
    } else {
      const cap = new THREE.ConeGeometry(4.1, 3.8, 18);
      cap.translate(x, 12.25, z);
      roof.push(cap);
    }

    for (let i = 0; i < 3; i++) {
      const a = -0.6 + i * 0.6;
      pushBox(
        dark,
        0.22,
        1.18,
        0.22,
        x + Math.sin(a) * 3.24,
        6.2 + i * 1.6,
        z + Math.cos(a) * 3.24,
        -a,
      );
    }
  }

  // Keep Great Hall, rampart galleries, Bastion beacon, relic & sentries
  const citadel = buildKeepAndCitadelExpansion(
    group,
    materials,
    local,
    textures,
    colliders,
    rng,
  );

  // Watchtower with timber hoarding gallery & slate roof
  pushBox(stone, 7.8, 1.8, 7.8, 8.5, 0.9, -5);
  pushBox(stone, 7, 25, 7, 8.5, 12.5, -5);
  pushBox(trim, 7.35, 0.22, 7.35, 8.5, 13.5, -5);
  pushBox(trim, 7.5, 0.26, 7.5, 8.5, 24.8, -5);
  pushBox(wood, 7.8, 1.5, 7.8, 8.5, 25.55, -5);
  const towerRoof = makeHipRoof(8.9, 8.9, 3.9);
  towerRoof.translate(8.5, 26.25, -5);
  roof.push(towerRoof);
  for (const y of [8, 13, 18, 23]) {
    pushBox(dark, 0.64, 1.05, 0.2, 8.5, y, -1.46);
    pushBox(rng() < 0.4 ? lit : dark, 0.64, 1.05, 0.2, 10.0, y, -1.46);
  }
  pushBox(wood, 1.7, 3.0, 0.2, 8.5, 1.5, -1.46);

  // Stair turret
  pushBox(stone, 4.6, 14.5, 4.6, -16.2, 6.8, -8.5);
  pushBox(trim, 4.9, 0.22, 4.9, -16.2, 14.4, -8.5);
  const stairCap = makeHipRoof(5.5, 5.5, 2.3);
  stairCap.translate(-16.2, 14.5, -8.5);
  roof.push(stairCap);

  for (const x of [-5, 5]) {
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 3.2), local.cloth);
    banner.position.set(x, 9.0, 13.38);
    group.add(banner);
  }

  const castleStoneGeo = mergeSafe(stone);
  applyTriplanarUVs(castleStoneGeo, 0.14);
  const castleStone = new THREE.Mesh(castleStoneGeo, local.castleStone);
  castleStone.castShadow = true;
  castleStone.receiveShadow = true;
  group.add(castleStone);

  if (trim.length) {
    const trims = new THREE.Mesh(mergeSafe(trim), materials.trim);
    trims.castShadow = true;
    trims.receiveShadow = true;
    group.add(trims);
  }
  if (dark.length) {
    const darks = new THREE.Mesh(mergeSafe(dark), local.castleDark);
    group.add(darks);
  }
  if (lit.length) {
    const lights = new THREE.Mesh(mergeSafe(lit), materials.windowPaneLit);
    group.add(lights);
  }
  if (wood.length) {
    const woods = new THREE.Mesh(mergeSafe(wood), materials.doorPanel);
    woods.castShadow = true;
    woods.receiveShadow = true;
    group.add(woods);
  }
  if (roof.length) {
    const roofs = new THREE.Mesh(mergeSafe(roof), materials.roofMats[0]);
    roofs.castShadow = true;
    roofs.receiveShadow = true;
    group.add(roofs);
  }
  if (portcullis.length) {
    const bars = new THREE.Mesh(mergeSafe(portcullis), materials.iron);
    bars.castShadow = true;
    group.add(bars);
  }

  for (const x of [-3.6, 3.6]) {
    const sprite = new THREE.Sprite(materials.glowSprite);
    sprite.position.set(x, 4.8, 13.4);
    sprite.scale.set(1.75, 1.75, 1);
    group.add(sprite);
  }

  addFlag(group, materials, local, dynamic, -6, 18.1, -3, 0.2);
  addFlag(group, materials, local, dynamic, 8.5, 30.1, -5, 1.7);

  // Stair down the south face to the river path
  const stairParts = [];
  const stairCount = 22;
  const zStart = 22;
  const zEnd = 35;
  const dz = (zEnd - zStart) / stairCount;
  const drop = CASTLE.top / stairCount;
  for (let i = 0; i < stairCount; i++) {
    const top = -i * drop;
    const height = top + CASTLE.top;
    const stair = new THREE.BoxGeometry(4.7, height, dz + 0.14);
    stair.translate(0, -CASTLE.top + height / 2, zStart + (i + 0.5) * dz);
    stairParts.push(stair);
  }
  const stairGeo = mergeSafe(stairParts);
  applyTriplanarUVs(stairGeo, 0.14);
  const stairs = new THREE.Mesh(stairGeo, local.castleStone);
  stairs.castShadow = true;
  stairs.receiveShadow = true;
  group.add(stairs);

  const plateau = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.16, 9.5), local.path);
  plateau.position.set(0, 0.06, 17.2);
  plateau.receiveShadow = true;
  group.add(plateau);

  return citadel;
}

function addFlag(group, materials, local, dynamic, x, y, z, phase) {
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 4.7, 8), materials.iron);
  pole.position.set(x, y + 2.35, z);
  group.add(pole);

  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), materials.gold);
  finial.position.set(x, y + 4.72, z);
  group.add(finial);

  const flagGroup = new THREE.Group();
  flagGroup.position.set(x, y + 4.55, z);
  flagGroup.rotation.y = 0.35;
  group.add(flagGroup);

  const clothGeo = new THREE.PlaneGeometry(2.55, 1.35, 10, 3);
  clothGeo.translate(1.28, -0.67, 0);
  const cloth = new THREE.Mesh(clothGeo, local.cloth);
  flagGroup.add(cloth);

  dynamic.flags.push({ group: flagGroup, base: 0.35, phase });
}

function addCrag(world, local, rng) {
  // High-resolution stratified sunlit Tuscan limestone cliff crag
  const geometry = new THREE.CylinderGeometry(22.4, 41.5, CASTLE.top, 48, 16, false);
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

    // Stepped limestone strata shelves + jagged vertical cliff buttresses
    const shelf = Math.sin(t * Math.PI * 6.0 + Math.sin(angle * 3) * 0.85) * 0.055 * (1 - 0.35 * t);
    const rib =
      (0.16 * Math.sin(angle * 3 + 1.7) +
        0.11 * Math.sin(angle * 7 + 4.1) +
        0.06 * Math.cos(angle * 13 + 0.9)) *
      (1 - 0.28 * t);
    // Natural base flare into valley terrain so crag never looks dropped onto a flat disc
    const baseFlare = Math.pow(1 - t, 3.0) * 0.18;
    const bump = 1 + rib + shelf + baseFlare;
    const newY = y + Math.sin(angle * 5 + 2.2) * 0.42 * (1 - t);
    pos.setXYZ(i, x * bump, newY, z * bump);
  }

  geometry.computeVertexNormals();
  applyTriplanarUVs(geometry, 0.12);

  const norm = geometry.attributes.normal;
  const colors = new Float32Array(pos.count * 3);
  const low = new THREE.Color(0x6d6755);
  const mid = new THREE.Color(0x9a8d73);
  const high = new THREE.Color(0xbfae90);
  const mossColor = new THREE.Color(0x627c44);
  const c = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const ny = norm.getY(i);
    const t = clamp(y / CASTLE.top, 0, 1);
    c.copy(low).lerp(t < 0.5 ? mid : high, t < 0.5 ? t / 0.5 : (t - 0.5) / 0.5);
    if (ny > 0.46) {
      c.lerp(mossColor, clamp((ny - 0.46) / 0.36, 0, 1) * 0.62);
    }
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const crag = new THREE.Mesh(geometry, local.vertexRock);
  crag.position.set(CASTLE.x, 0, CASTLE.z);
  crag.castShadow = true;
  crag.receiveShadow = true;
  world.add(crag);

  // Sculpted mossy apron outcrops on the crag crown
  const outcrops = [];
  for (let i = 0; i < 14; i++) {
    const angle = rng() * Math.PI * 2;
    const r = 12.5 + rng() * 9.5;
    const stone = makeSculptedRock(1.0 + rng() * 1.55, 2, i * 2.1 + 1.3, {
      scaleX: 1.4,
      scaleY: 0.55 + rng() * 0.45,
      scaleZ: 1.2,
      mossTop: true,
      baseHex: 0x8d8470,
      highHex: 0xb2a58c,
      mossHex: 0x627c44,
    });
    stone.rotateY(rng() * Math.PI);
    stone.translate(
      CASTLE.x + Math.cos(angle) * r,
      CASTLE.top + 0.12,
      CASTLE.z + Math.sin(angle) * r,
    );
    outcrops.push(stone);
  }
  const outcropMesh = new THREE.Mesh(mergeSafe(outcrops), local.vertexRock);
  outcropMesh.castShadow = true;
  outcropMesh.receiveShadow = true;
  world.add(outcropMesh);

  // Low terraced limestone ledges & talus boulders blending the cliff base naturally (kept clear of the south gate & stair)
  const boulders = [];
  for (let i = 0; i < 16; i++) {
    const angle = (i / 16) * Math.PI * 2 + (rng() - 0.5) * 0.22;
    // Keep the south approach (+Z, angle ~ Math.PI/2) unobstructed so the gatehouse & stair stay dramatic
    const distFromSouth = Math.abs(Math.atan2(Math.sin(angle - Math.PI / 2), Math.cos(angle - Math.PI / 2)));
    if (distFromSouth < 0.52) continue;
    const r = 28 + rng() * 11;
    const boulder = makeSculptedRock(2.4 + rng() * 2.1, 3, i * 3.7 + 0.4, {
      scaleX: 1.55,
      scaleY: 0.42 + rng() * 0.24,
      scaleZ: 1.25,
      mossTop: true,
      baseHex: 0x8e8571,
      highHex: 0xb6a88f,
      mossHex: 0x627c44,
    });
    boulder.rotateY(angle + rng() * 0.5);
    boulder.translate(
      CASTLE.x + Math.cos(angle) * r,
      -0.25 + rng() * 0.5,
      CASTLE.z + Math.sin(angle) * r,
    );
    boulders.push(boulder);
  }
  const rocks = new THREE.Mesh(mergeSafe(boulders), local.vertexRock);
  rocks.castShadow = true;
  rocks.receiveShadow = true;
  world.add(rocks);
}

/* ------------------------------------------------------------------ */
/* Riverbank detail                                                    */
/* ------------------------------------------------------------------ */

function addRiverside(world, materials, local, rng) {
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

  // Far-bank stone farmhouses with plinths, shutters & sills
  const houseSpecs = [
    [4, -151, 7.2, 5.4, 4.4],
    [19, -147, 6.0, 5.0, 3.8],
    [32, -153, 7.8, 5.8, 4.8],
  ];
  const roofParts = [];
  const trimParts = [];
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
    body.castShadow = true;
    body.receiveShadow = true;
    world.add(body);

    pushBox(trimParts, w + 0.3, 0.24, d + 0.3, x, h + 0.06, z);
    pushBox(trimParts, w + 0.2, 0.9, d + 0.2, x, 0.45, z);

    const roof = makeHipRoof(w + 1.1, d + 1.1, 2.0);
    roof.translate(x, h + 0.16, z);
    roofParts.push(roof);

    const door = new THREE.BoxGeometry(1.1, 2.1, 0.16);
    door.translate(x, 1.05, z + d / 2 + 0.08);
    doorParts.push(door);

    for (const offset of [-w * 0.28, w * 0.28]) {
      const win = new THREE.BoxGeometry(0.8, 1.15, 0.14);
      win.translate(x + offset, h * 0.62, z + d / 2 + 0.08);
      (i + offset > 0 ? litWindowParts : darkWindowParts).push(win);
      pushBox(trimParts, 1.02, 0.12, 0.22, x + offset, h * 0.62 - 0.62, z + d / 2 + 0.12);
    }
  }

  const houseRoofs = new THREE.Mesh(mergeSafe(roofParts), materials.roofMats[0]);
  houseRoofs.castShadow = true;
  world.add(houseRoofs);
  world.add(new THREE.Mesh(mergeSafe(trimParts), materials.trim));
  world.add(new THREE.Mesh(mergeSafe(doorParts), materials.doorPanel));
  if (litWindowParts.length) {
    world.add(new THREE.Mesh(mergeSafe(litWindowParts), materials.windowPaneLit));
  }
  if (darkWindowParts.length) {
    world.add(new THREE.Mesh(mergeSafe(darkWindowParts), materials.windowPane));
  }

  // Sculpted Tuscan cypresses along road and quays
  const foliage = [];
  const trunks = [];
  const southXs = [-66, -49, -32, -15, 2, 18, 62, 78];
  for (let i = 0; i < southXs.length; i++) {
    const x = southXs[i];
    buildOrganicCypressParts(
      foliage,
      trunks,
      x,
      RIVER.centerZ(x) + RIVER.halfWidth + 4.2,
      0.9 + rng() * 0.35,
      i * 1.9,
    );
  }

  for (let i = 0; i < 11; i++) {
    const t = 0.08 + (i / 10) * 0.86;
    const p = pathCurve.getPointAt(t);
    const tangent = pathCurve.getTangentAt(t);
    const nx = -tangent.z;
    const nz = tangent.x;
    const side = i % 2 === 0 ? 1 : -1;
    const offset = 4.1 + rng() * 2.1;
    buildOrganicCypressParts(
      foliage,
      trunks,
      p.x + nx * offset * side,
      p.z + nz * offset * side,
      0.85 + rng() * 0.3,
      i * 2.7,
    );
  }

  for (let i = 0; i < 4; i++) {
    buildOrganicCypressParts(
      foliage,
      trunks,
      -14 + i * 14,
      RIVER.centerZ(-14 + i * 14) - RIVER.halfWidth - 4.5,
      0.8 + rng() * 0.25,
      i * 3.1,
    );
  }

  const leaves = new THREE.Mesh(mergeSafe(foliage), materials.foliage);
  leaves.castShadow = true;
  leaves.receiveShadow = true;
  world.add(leaves);
  const wood = new THREE.Mesh(mergeSafe(trunks), materials.trunk);
  wood.castShadow = true;
  world.add(wood);

  // Quay lanterns
  const lampX = [-58, -34, -8, 20, 68];
  const lampParts = [];
  const lanternParts = [];
  for (const x of lampX) {
    const z = RIVER.centerZ(x) + RIVER.halfWidth + 2.6;
    const post = new THREE.CylinderGeometry(0.06, 0.095, 2.75, 8);
    post.translate(x, 1.375, z);
    lampParts.push(post);

    const arm = new THREE.BoxGeometry(0.54, 0.07, 0.07);
    arm.translate(x + 0.22, 2.70, z);
    lampParts.push(arm);

    const hood = new THREE.ConeGeometry(0.28, 0.22, 6);
    hood.translate(x + 0.44, 2.68, z);
    lampParts.push(hood);

    const lantern = new THREE.CylinderGeometry(0.14, 0.11, 0.34, 6);
    lantern.translate(x + 0.44, 2.43, z);
    lanternParts.push(lantern);
  }
  const posts = new THREE.Mesh(mergeSafe(lampParts), materials.iron);
  posts.castShadow = true;
  world.add(posts);
  world.add(new THREE.Mesh(mergeSafe(lanternParts), materials.windowPaneLit));

  // Smooth sculpted riverbank shrubs
  const scrub = [];
  for (let i = 0; i < 32; i++) {
    const x = -100 + rng() * 200;
    const z = RIVER.centerZ(x) - RIVER.halfWidth - 1.3 - rng() * 1.6;
    const bush = new THREE.IcosahedronGeometry(0.55 + rng() * 0.65, 2);
    const bp = bush.attributes.position;
    for (let k = 0; k < bp.count; k++) {
      const vx = bp.getX(k);
      const vy = bp.getY(k);
      const vz = bp.getZ(k);
      const f = 1 + 0.22 * Math.sin(vx * 3.5 + i) * Math.cos(vz * 3.5 - i);
      bp.setXYZ(k, vx * f * 1.25, vy * f * 0.72, vz * f * 1.1);
    }
    bush.computeVertexNormals();
    bush.translate(x, 0.42, z);
    scrub.push(bush);
  }
  const bushes = new THREE.Mesh(mergeSafe(scrub), materials.foliageLight);
  bushes.castShadow = true;
  bushes.receiveShadow = true;
  world.add(bushes);
}

/* ------------------------------------------------------------------ */
/* Alpine Mountains                                                    */
/* ------------------------------------------------------------------ */

function addMountains(world, local) {
  const parts = [];

  // 1) High-resolution continuous displaced alpine amphitheater surrounding the valley.
  parts.push(makeAlpineRangeRing(720, 1780, 288, 32));

  // 2) Sculpted Dolomite/Alpine spire massifs fused smoothly into the ridge crest.
  for (const spire of ALPINE_SPIRES) {
    const peak = makeDisplacedPeak(spire);
    peak.translate(spire.x, -8, spire.z);
    parts.push(peak);
  }

  const mesh = new THREE.Mesh(mergeSafe(parts), local.mountain);
  mesh.frustumCulled = false;
  mesh.receiveShadow = false;
  world.add(mesh);
}

/**
 * Generates a continuous annular terrain mesh displaced by band-limited ridged multifractal
 * heightfield math with clean planar UVs (avoiding axis-switching seams across triangles).
 */
function makeAlpineRangeRing(innerR, outerR, angSegs, radSegs) {
  const cols = radSegs + 1;
  const vertCount = (angSegs + 1) * cols;
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices = [];

  for (let i = 0; i <= angSegs; i++) {
    const a = (i / angSegs) * Math.PI * 2;
    const cosA = Math.cos(a);
    const sinA = Math.sin(a);
    for (let j = 0; j < cols; j++) {
      const u = j / radSegs;
      const r = innerR + (outerR - innerR) * u;
      const x = cosA * r;
      const z = sinA * r - 20;
      const y = sampleAlpineHeight(x, z, r, a, innerR, outerR);
      const vIdx = i * cols + j;
      positions[vIdx * 3] = x;
      positions[vIdx * 3 + 1] = y;
      positions[vIdx * 3 + 2] = z;
      uvs[vIdx * 2] = x * 0.015;
      uvs[vIdx * 2 + 1] = z * 0.015;
    }
  }

  for (let i = 0; i < angSegs; i++) {
    for (let j = 0; j < radSegs; j++) {
      const a = i * cols + j;
      const b = a + 1;
      const c = (i + 1) * cols + j;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  paintAlpineVertexColors(geometry, 275);
  return geometry;
}

/**
 * Generates an elongated, smooth high-resolution alpine massif peak displaced with
 * band-limited ridged multifractal spines so ridges stay crisp with zero faceted triangles.
 */
function makeDisplacedPeak({ height, radius, seed, stretchAngle = 0, stretchRatio = 1.48 }) {
  const segs = 72;
  const geometry = new THREE.PlaneGeometry(radius * 2.18, radius * 2.18, segs, segs);
  geometry.rotateX(-Math.PI / 2);

  const cosS = Math.cos(stretchAngle);
  const sinS = Math.sin(stretchAngle);
  const pos = geometry.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    const ox = pos.getX(i);
    const oz = pos.getZ(i);

    // Rotate into ridge-axis space to form real knife-edge ridges instead of round cones.
    const rx = (ox * cosS - oz * sinS) / stretchRatio;
    const rz = ox * sinS + oz * cosS;
    const dNorm = Math.hypot(rx, rz) / radius;

    if (dNorm >= 1.0) {
      pos.setY(i, -10);
      continue;
    }

    // Concave alpine falloff flaring gracefully into broad talus skirts.
    const cone = Math.pow(1.0 - dNorm, 1.38);
    // Frequencies strictly below Nyquist for segs=72 so triangles stay silky smooth.
    const rMain = ridgedFbm2D(ox * 0.0024 + seed, oz * 0.0024 - seed * 0.6, 5, seed);
    const rSub = ridgedFbm2D(ox * 0.0044 - seed * 1.1, oz * 0.0044 + seed * 0.8, 3, seed + 17);
    const massif = fbm2D(ox * 0.0019, oz * 0.0019, 3, seed + 41);

    // Subtle lateral crest skew avoids symmetric pyramid cones.
    const crestSkew = 1.0 - Math.min(1, Math.abs(rx / (radius * 0.28))) * 0.12;
    const ridgeBoost = 0.56 + Math.pow(rMain, 1.08) * 0.48 + rSub * 0.14 + massif * 0.14;
    const edgeFade = THREE.MathUtils.smoothstep(1.0 - dNorm, 0.0, 0.30);
    const y = -10 + (height * cone * ridgeBoost * crestSkew + 10) * edgeFade;
    pos.setY(i, y);
  }

  geometry.computeVertexNormals();
  // Clean planar world-scaled UVs for rockNormal without triplanar triangle-boundary seams.
  const uvs = geometry.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    uvs.setXY(i, pos.getX(i) * 0.014, pos.getZ(i) * 0.014);
  }
  uvs.needsUpdate = true;
  paintAlpineVertexColors(geometry, height);
  return geometry;
}

/**
 * Shared base geological altitude + slope vertex painter for Crestfall's alpine range.
 * Per-pixel snowpack, rock strata, and micro-relief are refined in local.mountain's fragment shader.
 */
function paintAlpineVertexColors(geometry, refHeight) {
  const pos = geometry.attributes.position;
  const norm = geometry.attributes.normal;
  const count = pos.count;
  const colors = new Float32Array(count * 3);

  const forest = new THREE.Color(0x283c2b);
  const rockLow = new THREE.Color(0x364454);
  const rockMid = new THREE.Color(0x526072);
  const rockHigh = new THREE.Color(0x758292);
  const scree = new THREE.Color(0x706c64);
  const c = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const y = pos.getY(i);
    const ny = Math.abs(norm.getY(i));
    const t = clamp(y / Math.max(1, refHeight), 0, 1.15);
    const steep = 1 - THREE.MathUtils.smoothstep(ny, 0.42, 0.84);

    if (t < 0.28) {
      c.copy(forest).lerp(rockLow, clamp(t / 0.28 + steep * 0.55, 0, 1));
    } else if (t < 0.62) {
      c.copy(rockLow).lerp(rockMid, (t - 0.28) / 0.34);
    } else {
      c.copy(rockMid).lerp(rockHigh, clamp((t - 0.62) / 0.42, 0, 1));
    }

    // Sheer rock walls stay dramatic cool blue-slate granite, gentler benches catch scree.
    if (steep > 0.32 && t > 0.14) {
      c.lerp(rockLow, (steep - 0.32) * 0.64);
    } else if (t > 0.30 && t < 0.62) {
      c.lerp(scree, 0.20);
    }

    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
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
  return new THREE.ShapeGeometry(shape, 20);
}
