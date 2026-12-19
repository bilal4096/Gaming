import * as THREE from 'three';
import { mergeSafe, makeSculptedRock } from './geometry.js';
import { mulberry32 } from './util.js';

/**
 * The places beyond the streets: the Whispering Woods outside the west gate,
 * the Silverfall retreat in its own rocky hollow, and the sentries on the
 * south gate. These are scenic destinations for the Places camera presets,
 * and every one of them is procedural.
 */
export function buildWonders(world, materials, textures, colliders, rng) {
  const group = new THREE.Group();
  group.name = 'wonders';
  world.add(group);

  const state = {
    mists: [],
    lights: [],
    fireflies: null,
    water: null,
    brooks: [],
    ribbons: [],
    mushroomMat: null,
    wind: { time: { value: 0 }, strength: { value: 1 } },
    leaves: null,
    butterflies: [],
    moths: [],
    mothMat: null,
    reflections: [],
    owl: null,
    deer: null,
    brookFireflies: null,
    lanternPoints: [],
    rain: 0,
    pathMat: null,
    puddles: null,
    drips: null,
    brookMists: [],
    brookWaterMeshes: [],
  };

  addWhisperingWoods(group, materials, textures, colliders, mulberry32(0x5eed1), state);
  addSilverfall(group, materials, textures, colliders, mulberry32(0xfa11), state);
  addWallGuard(group, materials, textures, mulberry32(0x9a7d), state);

  return {
    root: group,
    update(t, dt, atmosphere, weather = 'clear') {
      const night = atmosphere?.palette?.night ?? 0;
      const rainTarget = weather === 'rain' ? 1 : 0;
      state.rain += (rainTarget - state.rain) * Math.min(1, dt * 3.4);
      const rain = state.rain;
      if (state.water) {
        state.water.uniforms.uTime.value = t;
        state.water.uniforms.uNight.value = night;
      }
      for (const brook of state.brooks) {
        brook.uTime.value = t;
        brook.uNight.value = night;
        brook.uRain.value = rain;
      }
      for (const water of state.brookWaterMeshes) {
        water.position.y = water.userData.baseY + rain * 0.032;
      }

      // A slow gust cycle drives the canopy, undergrowth and falling leaves.
      state.wind.time.value = t;
      state.wind.strength.value =
        Math.max(
          0.24,
          0.62 + 0.34 * Math.sin(t * 0.19 + 0.7) + 0.16 * Math.sin(t * 0.47 + 2.1),
        ) *
        (1 + rain * 0.16);

      const falling = state.leaves;
      if (falling) {
        const { mesh, items, dummy } = falling;
        const windX = 0.16 * state.wind.strength.value;
        const windZ = 0.08 * state.wind.strength.value;
        for (let i = 0; i < items.length; i++) {
          const leaf = items[i];
          leaf.y -= leaf.fall * dt;
          leaf.x += (Math.sin(t * 0.8 + leaf.phase) * 0.24 + windX) * dt;
          leaf.z += (Math.cos(t * 0.66 + leaf.phase * 1.4) * 0.2 + windZ) * dt;
          if (leaf.y < 0.1) falling.respawn(leaf);
          dummy.position.set(leaf.x, leaf.y, leaf.z);
          dummy.rotation.set(
            leaf.rx + Math.sin(t * leaf.spin + leaf.phase) * 0.9,
            leaf.ry + t * leaf.spin * 0.55,
            leaf.rz + Math.cos(t * leaf.spin * 0.8 + leaf.phase) * 0.7,
          );
          dummy.scale.setScalar(leaf.scale);
          dummy.updateMatrix();
          mesh.setMatrixAt(i, dummy.matrix);
        }
        mesh.instanceMatrix.needsUpdate = true;
      }

      for (const butterfly of state.butterflies) {
        butterfly.angle += dt * butterfly.speed;
        const radius = butterfly.radius + Math.sin(t * 0.6 + butterfly.phase) * 0.22;
        butterfly.group.position.set(
          butterfly.cx + Math.cos(butterfly.angle) * radius,
          butterfly.cy + Math.sin(t * 1.7 + butterfly.phase) * 0.26,
          butterfly.cz + Math.sin(butterfly.angle) * radius,
        );
        butterfly.group.rotation.y = -butterfly.angle;
        const flap = Math.sin(t * 11 + butterfly.phase) * 0.85;
        butterfly.wingL.rotation.z = 0.42 + flap * 0.55;
        butterfly.wingR.rotation.z = -0.42 - flap * 0.55;
        butterfly.group.visible = night < 0.55 && rain < 0.55;
      }

      if (state.mothMat) {
        state.mothMat.opacity = (0.03 + night * 0.6) * (1 - rain * 0.7);
        for (const moth of state.moths) {
          const a = t * moth.speed + moth.phase;
          moth.sprite.position.set(
            moth.cx + Math.cos(a) * moth.radius + Math.sin(t * 2.7 + moth.phase) * 0.12,
            moth.cy + Math.sin(t * 1.9 + moth.phase * 1.7) * 0.16,
            moth.cz + Math.sin(a * 1.3) * moth.radius,
          );
        }
      }

      const owl = state.owl;
      if (owl) {
        owl.head.rotation.y = Math.sin(t * 0.31 + 1.4) * 0.5 + Math.sin(t * 0.11) * 0.18;
        owl.head.rotation.x = Math.sin(t * 0.63) * 0.05;
        owl.body.scale.y = 1 + Math.sin(t * 1.4) * 0.012;
        const blinkPhase = (t * 0.37) % 1;
        const eyesOpen = blinkPhase > 0.965 ? 0.05 : 1;
        owl.eyesMat.emissiveIntensity = (0.3 + night * 2.1) * eyesOpen;
      }

      const deer = state.deer;
      if (deer) {
        deer.group.visible = night < 0.68 && rain < 0.6;
        deer.head.rotation.y = Math.sin(t * 0.21 + 0.9) * 0.3 + Math.sin(t * 0.07) * 0.14;
        deer.head.rotation.x = Math.sin(t * 0.37 + 1.4) * 0.05;
        deer.tail.rotation.z = Math.sin(t * 2.1) * 0.16;
      }

      for (const reflection of state.reflections) {
        reflection.material.opacity =
          reflection.base *
          (1 + rain * 0.8) *
          (0.7 +
            0.24 * Math.sin(t * 6.3 + reflection.phase) +
            0.06 * Math.sin(t * 17.1 + reflection.phase * 1.7));
      }

      const brookFlies = state.brookFireflies;
      if (brookFlies) {
        brookFlies.material.opacity = (0.04 + night * 0.85) * (1 - rain * 0.9);
        const pos = brookFlies.points.geometry.attributes.position;
        const base = brookFlies.base;
        for (let i = 0; i < base.length; i += 3) {
          const p = i / 3;
          const phase = brookFlies.phase[p];
          pos.setXYZ(
            p,
            base[i] + Math.sin(t * 0.33 + phase) * 0.55,
            base[i + 1] + Math.sin(t * 0.57 + phase * 1.3) * 0.3,
            base[i + 2] + Math.cos(t * 0.27 + phase) * 0.55,
          );
        }
        pos.needsUpdate = true;
      }

      // The trail darkens and takes on a wet sheen; puddles fill between the ruts.
      const wetPath = state.pathMat;
      if (wetPath) {
        wetPath.material.color.copy(wetPath.baseColor).lerp(WET_PATH_COLOR, rain * 0.65);
        wetPath.material.roughness = wetPath.baseRoughness - rain * 0.62;
        wetPath.material.metalness = rain * 0.22;
        wetPath.material.envMapIntensity = 1 + rain * 0.9;
      }
      const puddles = state.puddles;
      if (puddles) {
        puddles.material.opacity = rain * 0.78;
        for (const puddle of puddles.items) {
          const phase = (t * puddle.speed + puddle.phase) % 1;
          puddle.ripple.material.opacity = rain * 0.34 * (1 - phase) * (1 - phase);
          const size = puddle.size * (0.18 + phase * 0.82);
          puddle.ripple.scale.set(size, size, size);
        }
      }
      const drips = state.drips;
      if (drips) {
        drips.material.opacity = rain * 0.38;
        drips.mesh.visible = rain > 0.02;
        if (drips.mesh.visible) {
          const attr = drips.mesh.geometry.attributes.position;
          for (let i = 0; i < drips.items.length; i++) {
            const drip = drips.items[i];
            drip.y -= drip.speed * dt;
            if (drip.y < 0.14) drip.y = drip.top;
            attr.setY(i * 2, drip.y);
            attr.setY(i * 2 + 1, drip.y - 0.22);
          }
          attr.needsUpdate = true;
        }
      }

      for (const mist of state.mists) {
        const rainBoost = 1 + rain * 1.45;
        mist.material.opacity = Math.min(
          0.46,
          (mist.base + Math.sin(t * mist.speed + mist.phase) * mist.amp) * rainBoost,
        );
        mist.sprite.scale.x =
          mist.baseScale * (1 + rain * 0.12) * (0.9 + Math.sin(t * 0.6 + mist.phase) * 0.1);
        mist.sprite.scale.y =
          mist.baseScale *
          (mist.flat ?? 0.55) *
          (1 + rain * 0.12) *
          (1 + Math.cos(t * 0.5 + mist.phase) * 0.09);
      }
      for (const wisp of state.brookMists) {
        wisp.material.opacity =
          rain * wisp.base * (0.85 + 0.15 * Math.sin(t * wisp.speed + wisp.phase));
        wisp.sprite.scale.x =
          wisp.baseScale * (1 + rain * 0.25) * (0.94 + 0.06 * Math.sin(t * 0.4 + wisp.phase));
        wisp.sprite.position.y = wisp.y + Math.sin(t * 0.3 + wisp.phase) * 0.06;
      }
      for (const light of state.lights) {
        const flicker =
          0.82 + 0.14 * Math.sin(t * 7.3 + light.phase) + 0.05 * Math.sin(t * 19.1 + light.phase * 2.3);
        light.light.intensity = light.base * flicker;
        if (light.halo) light.halo.material.opacity = light.haloBase * flicker;
      }
      for (const ribbon of state.ribbons) {
        ribbon.group.rotation.z = Math.sin(t * ribbon.speed + ribbon.phase) * 0.13;
        ribbon.group.rotation.x = Math.cos(t * ribbon.speed * 0.78 + ribbon.phase) * 0.08;
      }
      if (state.mushroomMat) {
        state.mushroomMat.emissiveIntensity =
          0.18 + night * 1.75 + Math.sin(t * 1.6) * 0.06 * night;
      }
      const fireflies = state.fireflies;
      if (fireflies) {
        fireflies.material.opacity = (0.18 + night * 0.72) * (1 - rain * 0.9);
        const pos = fireflies.geometry.attributes.position;
        for (let i = 0; i < fireflies.userData.base.length; i += 3) {
          const p = i / 3;
          const phase = fireflies.userData.phase[p];
          const base = fireflies.userData.base;
          pos.setXYZ(
            p,
            base[i] + Math.sin(t * 0.21 + phase) * 1.1,
            base[i + 1] + Math.sin(t * 0.37 + phase * 1.7) * 0.7,
            base[i + 2] + Math.cos(t * 0.17 + phase) * 1.1,
          );
        }
        pos.needsUpdate = true;
      }
    },
  };
}

/* ------------------------------------------------------------------ */
/* Whispering Woods                                                    */
/* ------------------------------------------------------------------ */

const FOREST = {
  path: [
    [-150, 61.5],
    [-166, 65.0],
    [-183, 59.0],
    [-196, 50.0],
    [-202, 54.0],
    [-211, 55.0],
    [-219, 42.0],
  ],
  clearing: { x: -207, z: 48, r: 11.5 },
};

// A narrow brook crosses the trail on the eastern approach. The bridge is the
// landmark; the water is shallow enough to read as a forest stream, not a river.
const BROOK = {
  t: 0.35,
  halfWidth: 1.15,
};

const WET_PATH_COLOR = new THREE.Color(0x4a4740);

function addWhisperingWoods(root, materials, textures, colliders, rng, state) {
  const pathPoints = FOREST.path.map(([x, z]) => new THREE.Vector3(x, 0, z));
  const pathCurve = new THREE.CatmullRomCurve3(pathPoints, false, 'centripetal', 0.5);
  const brook = createBrookLayout(pathCurve);

  const pathMat = new THREE.MeshStandardMaterial({
    map: textures.plaza,
    normalMap: textures.plazaNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: textures.plazaRough,
    color: 0x8d7a5f,
    roughness: 1,
  });
  const samples = [];
  for (let i = 0; i <= 80; i++) {
    const p = pathCurve.getPointAt(i / 80);
    samples.push({ x: p.x, z: p.z });
  }
  const path = new THREE.Mesh(ribbonGeometry(samples, 2.4, 0.03, 8), pathMat);
  path.receiveShadow = true;
  path.frustumCulled = false;
  root.add(path);
  state.pathMat = {
    material: pathMat,
    baseColor: pathMat.color.clone(),
    baseRoughness: pathMat.roughness,
  };

  // Mixed woodland fills the belt: pines dominate, broadleaf oaks and
  // silver birches break the silhouette, with a few old-growth giants.
  const trees = [];
  for (let i = 0; i < 340; i++) {
    const x = -238 + rng() * 86;
    const z = 2 + rng() * 116;
    const pathDistance = distanceToPolyline(x, z, FOREST.path);
    if (pathDistance < 7.2) continue;
    if (distanceToPolyline(x, z, brook.line) < 3.5) continue;
    const dx = x - FOREST.clearing.x;
    const dz = z - FOREST.clearing.z;
    if (dx * dx + dz * dz < (FOREST.clearing.r + 3.2) ** 2) continue;
    const edge = Math.min(1, Math.min(z / 35, (116 - z) / 35, (x + 238) / 30, (-152 - x) / 30));
    if (rng() > 0.2 + edge * 0.8) continue;

    const roll = rng();
    let kind = 'pine';
    if (roll > 0.82) kind = 'birch';
    else if (roll > 0.54) kind = 'oak';
    // Birches gather along the path; oaks favour the clearing fringe.
    if (pathDistance < 16 && rng() < 0.4) kind = 'birch';
    else if (kind === 'pine' && Math.abs(dx) + Math.abs(dz) < FOREST.clearing.r + 20 && rng() < 0.3) {
      kind = 'oak';
    }
    const scale = 0.82 + rng() * 0.72;
    trees.push({
      x,
      z,
      s: scale * (rng() < 0.07 ? 1.32 : 1),
      ry: rng() * Math.PI * 2,
      tilt: (rng() - 0.5) * 0.06,
      kind,
    });
    if (trees.length >= 158) break;
  }

  // A dense rim of taller pines closes the horizon behind the clearing.
  for (let i = 0; i < 64; i++) {
    const a = 2.45 + rng() * 2.4;
    const r = 18 + rng() * 20;
    const x = FOREST.clearing.x + Math.cos(a) * r;
    const z = FOREST.clearing.z + Math.sin(a) * r;
    if (distanceToPolyline(x, z, FOREST.path) < 5.2) continue;
    const roll = rng();
    trees.push({
      x,
      z,
      s: 1.05 + rng() * 0.7,
      ry: rng() * Math.PI * 2,
      tilt: (rng() - 0.5) * 0.04,
      kind: roll > 0.9 ? 'birch' : roll > 0.76 ? 'oak' : 'pine',
    });
  }

  addPineInstances(root, materials, trees, rng, state.wind);
  addForestFloor(root, materials, rng);
  addWaystones(root, materials, state);
  addWaysideShrine(root, materials, textures, state);
  addAncientTree(root, materials, textures, state, rng);

  addForestUndergrowth(root, pathCurve, rng, brook.line, state.wind);
  addSaplings(root, materials, pathCurve, rng, brook.line, state.wind);

  // Fireflies: invisible by day, a constellation under the pines at night.
  const count = 110;
  const positions = new Float32Array(count * 3);
  const phase = new Float32Array(count);
  const base = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const x = -232 + rng() * 78;
    const z = 4 + rng() * 108;
    const y = 0.7 + rng() * 5.2;
    positions[i * 3] = base[i * 3] = x;
    positions[i * 3 + 1] = base[i * 3 + 1] = y;
    positions[i * 3 + 2] = base[i * 3 + 2] = z;
    phase[i] = rng() * Math.PI * 2;
  }
  const flyGeo = new THREE.BufferGeometry();
  flyGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const flyMat = new THREE.PointsMaterial({
    map: textures.glow,
    color: 0xd8ffa4,
    size: 0.28,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const fireflies = new THREE.Points(flyGeo, flyMat);
  fireflies.frustumCulled = false;
  fireflies.userData = { base, phase };
  root.add(fireflies);
  state.fireflies = fireflies;

  addForestDressing(root, materials, textures, pathCurve, rng, state, brook.line);
  addForestBrook(root, materials, textures, state, brook);
  addForestLanterns(root, materials, textures, pathCurve, state);

  // The living pass uses its own RNG so the approved woodland layout stays put.
  addLivingForest(root, materials, textures, pathCurve, brook, state, mulberry32(0x11f0));
  addForestWeather(root, textures, pathCurve, brook, state, mulberry32(0x9a1e));

  if (colliders) {
    colliders.circles.push({ x: FOREST.clearing.x, z: FOREST.clearing.z, r: 5.5 });
  }
}

function addForestFloor(root, materials, rng) {
  // Mossy ground patches give the forest floor some colour variation.
  const patches = [];
  for (let i = 0; i < 55; i++) {
    const geo = new THREE.CircleGeometry(1.4 + rng() * 3.4, 9);
    geo.rotateX(-Math.PI / 2);
    geo.translate(-232 + rng() * 78, 0.02, 4 + rng() * 108);
    patches.push(geo);
  }
  const moss = new THREE.Mesh(
    mergeSafe(patches),
    new THREE.MeshStandardMaterial({ color: 0x62784a, roughness: 1 }),
  );
  moss.receiveShadow = true;
  moss.frustumCulled = false;
  root.add(moss);
}

function addForestUndergrowth(root, pathCurve, rng, brookLine, wind) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.78,
    side: THREE.DoubleSide,
  });
  if (wind) {
    applyWindSway(mat, wind, {
      key: 'undergrowth',
      sway: 0.055,
      flutter: 0.03,
      speed: 1.25,
      baseY: 0.02,
      topY: 0.72,
    });
  }
  const fernGeos = [createFernGeometry(rng), createFernGeometry(rng), createFernGeometry(rng)];
  const grassGeos = [createGrassGeometry(rng), createGrassGeometry(rng), createGrassGeometry(rng)];
  const fernSets = [[], [], []];
  const grassSets = [[], [], []];
  const cx = FOREST.clearing.x;
  const cz = FOREST.clearing.z;

  const addFern = (x, z, scale = 0.72 + rng() * 0.58) => {
    const dx = x - cx;
    const dz = z - cz;
    if (dx * dx + dz * dz < 5.6 ** 2) return;
    if (distanceToPolyline(x, z, brookLine) < 2.2) return;
    const set = fernSets[Math.floor(rng() * fernSets.length)];
    set.push({ x, z, s: scale, sy: 0.8 + rng() * 0.45, ry: rng() * Math.PI * 2 });
  };
  const addGrass = (x, z, scale = 0.7 + rng() * 0.75) => {
    const dx = x - cx;
    const dz = z - cz;
    if (dx * dx + dz * dz < 5.6 ** 2) return;
    if (distanceToPolyline(x, z, brookLine) < 2.2) return;
    const set = grassSets[Math.floor(rng() * grassSets.length)];
    set.push({ x, z, s: scale, sy: 0.8 + rng() * 0.5, ry: rng() * Math.PI * 2 });
  };

  // Path verges: dense fern rosettes with grass between them.
  for (let i = 0; i < 150; i++) {
    const t = rng();
    const p = pathCurve.getPointAt(t);
    const tangent = pathCurve.getTangentAt(t);
    const side = rng() < 0.5 ? 1 : -1;
    const off = 2.55 + rng() * 3.4;
    addFern(p.x - tangent.z * off * side, p.z + tangent.x * off * side);
  }
  for (let i = 0; i < 280; i++) {
    const t = rng();
    const p = pathCurve.getPointAt(t);
    const tangent = pathCurve.getTangentAt(t);
    const side = rng() < 0.5 ? 1 : -1;
    const off = 2.45 + rng() * 3.8;
    addGrass(p.x - tangent.z * off * side, p.z + tangent.x * off * side);
  }

  // Clearing fringe: a soft skirt of ferns around the waystone ring.
  for (let i = 0; i < 56; i++) {
    const a = rng() * Math.PI * 2;
    const r = FOREST.clearing.r + 0.9 + rng() * 4.6;
    addFern(cx + Math.cos(a) * r, cz + Math.sin(a) * r, 0.8 + rng() * 0.6);
  }
  for (let i = 0; i < 34; i++) {
    const a = rng() * Math.PI * 2;
    const r = FOREST.clearing.r + 0.6 + rng() * 5.2;
    addGrass(cx + Math.cos(a) * r, cz + Math.sin(a) * r);
  }

  // Loose forest-floor scatter between the trunks.
  for (let i = 0; i < 190; i++) {
    const x = -234 + rng() * 78;
    const z = 4 + rng() * 108;
    if (distanceToPolyline(x, z, FOREST.path) < 4.6) continue;
    const dx = x - cx;
    const dz = z - cz;
    if (dx * dx + dz * dz < (FOREST.clearing.r + 1.5) ** 2) continue;
    if (rng() < 0.68) addGrass(x, z, 0.6 + rng() * 0.6);
    else addFern(x, z, 0.6 + rng() * 0.5);
  }

  const fernTints = [0x46653a, 0x527444, 0x5f8150, 0x3c5a32];
  const grassTints = [0x6c8146, 0x7e9250, 0x5e753d, 0x8a9b5b];
  for (let v = 0; v < fernGeos.length; v++) {
    addClumpMesh(root, mat, fernGeos[v], fernSets[v], fernTints, true, true);
    addClumpMesh(root, mat, grassGeos[v], grassSets[v], grassTints, false, false);
  }
}

function addSaplings(root, materials, pathCurve, rng, brookLine, wind) {
  const saplings = [];
  for (let i = 0; i < 44; i++) {
    const t = rng();
    const p = pathCurve.getPointAt(t);
    const tangent = pathCurve.getTangentAt(t);
    const side = rng() < 0.5 ? 1 : -1;
    const off = 8 + rng() * 14;
    const x = p.x - tangent.z * off * side;
    const z = p.z + tangent.x * off * side;
    if (x < -238 || x > -152 || z < 2 || z > 118) continue;
    if (distanceToPolyline(x, z, FOREST.path) < 7.4) continue;
    if (distanceToPolyline(x, z, brookLine) < 3.4) continue;
    const dx = x - FOREST.clearing.x;
    const dz = z - FOREST.clearing.z;
    if (dx * dx + dz * dz < (FOREST.clearing.r + 1.6) ** 2) continue;
    saplings.push({
      x,
      z,
      s: 0.2 + rng() * 0.15,
      ry: rng() * Math.PI * 2,
      tilt: (rng() - 0.5) * 0.08,
      kind: rng() < 0.58 ? 'birch' : 'oak',
    });
  }
  addPineInstances(root, materials, saplings, rng, wind);
}

function addForestDressing(root, materials, textures, pathCurve, rng, state, brookLine) {
  const cx = FOREST.clearing.x;
  const cz = FOREST.clearing.z;
  const signX = -196.5;
  const signZ = 55.5;
  const insideForest = (x, z) => x > -238 && x < -152 && z > 2 && z < 118;
  const fromClearing = (x, z) => Math.hypot(x - cx, z - cz);
  const nearSign = (x, z) => Math.hypot(x - signX, z - signZ) < 2.5;

  /* Trail-side stones and half-buried boulders. */
  const rockTints = [0x7d8271, 0x8d8b7b, 0x6e7663, 0x94907f, 0x67785c];
  const rocks = [];
  for (let i = 0; i < 46; i++) {
    const t = rng();
    const p = pathCurve.getPointAt(t);
    const tangent = pathCurve.getTangentAt(t);
    const side = rng() < 0.5 ? 1 : -1;
    const off = 2.0 + rng() * 1.5;
    const x = p.x - tangent.z * off * side;
    const z = p.z + tangent.x * off * side;
    if (!insideForest(x, z) || fromClearing(x, z) < 7.2 || nearSign(x, z)) continue;
    if (distanceToPolyline(x, z, brookLine) < 2.4) continue;
    rocks.push({
      x,
      z,
      sx: 0.34 + rng() * 0.55,
      sy: 0.26 + rng() * 0.35,
      sz: 0.3 + rng() * 0.5,
      ry: rng() * Math.PI * 2,
      tilt: (rng() - 0.5) * 0.2,
      tone: rockTints[Math.floor(rng() * rockTints.length)],
    });
  }
  for (let i = 0; i < 30; i++) {
    const x = -236 + rng() * 82;
    const z = 4 + rng() * 112;
    if (!insideForest(x, z)) continue;
    if (distanceToPolyline(x, z, FOREST.path) < 3.6) continue;
    if (distanceToPolyline(x, z, brookLine) < 3.1) continue;
    if (fromClearing(x, z) < 9 || nearSign(x, z)) continue;
    rocks.push({
      x,
      z,
      sx: 0.7 + rng() * 1.15,
      sy: 0.45 + rng() * 0.5,
      sz: 0.65 + rng() * 0.9,
      ry: rng() * Math.PI * 2,
      tilt: (rng() - 0.5) * 0.14,
      tone: rockTints[Math.floor(rng() * rockTints.length)],
    });
  }
  if (rocks.length) {
    const rockMat = new THREE.MeshStandardMaterial({
      map: textures.rock,
      normalMap: textures.rockNormal,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughnessMap: textures.rockRough,
      color: 0xffffff,
      roughness: 0.94,
    });
    const rockGeo = makeSculptedRock(1, 2, 3.7, { mossTop: false, uvScale: 0.36 });
    const mesh = new THREE.InstancedMesh(rockGeo, rockMat, rocks.length);
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    for (let i = 0; i < rocks.length; i++) {
      const rock = rocks[i];
      dummy.position.set(rock.x, rock.sy * 0.28, rock.z);
      dummy.rotation.set(rock.tilt, rock.ry, rock.tilt * 0.6);
      dummy.scale.set(rock.sx, rock.sy, rock.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, tint.setHex(rock.tone));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    root.add(mesh);
  }

  /* Fallen logs and stumps, softened with moss and cut ends. */
  const barkMat = new THREE.MeshStandardMaterial({
    map: textures.bark,
    normalMap: textures.barkNormal,
    normalScale: new THREE.Vector2(1.25, 1.25),
    roughnessMap: textures.barkRough,
    color: 0x9b8672,
    roughness: 1,
  });
  const cutMat = new THREE.MeshStandardMaterial({
    map: textures.wood,
    normalMap: textures.woodNormal,
    normalScale: new THREE.Vector2(0.75, 0.75),
    color: 0xc2ab87,
    roughness: 0.88,
  });
  const woodMossMat = new THREE.MeshStandardMaterial({
    normalMap: textures.grassNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    color: 0x567142,
    roughness: 0.94,
  });
  const deadParts = [];
  const cutParts = [];
  const woodMossParts = [];
  const anchors = [];
  const tooCloseToWood = (x, z, min = 3.4) =>
    anchors.some((a) => Math.hypot(a.x - x, a.z - z) < min);

  let logCount = 0;
  for (let i = 0; i < 26 && logCount < 9; i++) {
    const t = 0.06 + rng() * 0.88;
    const p = pathCurve.getPointAt(t);
    const tangent = pathCurve.getTangentAt(t);
    const side = rng() < 0.5 ? 1 : -1;
    const off = 4.0 + rng() * 6.0;
    const x = p.x - tangent.z * off * side;
    const z = p.z + tangent.x * off * side;
    if (!insideForest(x, z)) continue;
    if (fromClearing(x, z) < FOREST.clearing.r + 2.2) continue;
    if (nearSign(x, z) || tooCloseToWood(x, z, 4.2)) continue;
    if (distanceToPolyline(x, z, brookLine) < 3.8) continue;
    const angle = rng() * Math.PI * 2;
    const len = 3.0 + rng() * 2.6;
    const r = 0.19 + rng() * 0.15;
    const dirX = Math.cos(angle);
    const dirZ = Math.sin(angle);
    if (
      distanceToPolyline(x + dirX * (len / 2), z + dirZ * (len / 2), FOREST.path) < 2.6 ||
      distanceToPolyline(x - dirX * (len / 2), z - dirZ * (len / 2), FOREST.path) < 2.6
    ) {
      continue;
    }
    anchors.push({ x, z });
    logCount++;
    const baseY = r * 0.65;
    const body = new THREE.CylinderGeometry(r * 0.84, r, len, 12, 1);
    body.rotateZ(Math.PI / 2);
    body.rotateY(-angle);
    body.translate(x, baseY, z);
    deadParts.push(body);
    for (const end of [-1, 1]) {
      const disc = new THREE.CylinderGeometry(r * 0.88, r * 0.88, 0.06, 12);
      disc.rotateZ(Math.PI / 2);
      disc.rotateY(-angle);
      disc.translate(
        x + dirX * end * (len / 2 + 0.01),
        baseY,
        z + dirZ * end * (len / 2 + 0.01),
      );
      cutParts.push(disc);
    }
    const moss = new THREE.SphereGeometry(1, 10, 6);
    moss.scale(len * (0.22 + rng() * 0.12), 0.09, r * 1.25);
    moss.rotateY(-angle);
    moss.translate(x + (rng() - 0.5) * 0.5, baseY + r * 0.82, z + (rng() - 0.5) * 0.5);
    woodMossParts.push(moss);
  }

  let stumpCount = 0;
  for (let i = 0; i < 20 && stumpCount < 5; i++) {
    const t = 0.08 + rng() * 0.84;
    const p = pathCurve.getPointAt(t);
    const tangent = pathCurve.getTangentAt(t);
    const side = rng() < 0.5 ? 1 : -1;
    const off = 3.3 + rng() * 4.5;
    const x = p.x - tangent.z * off * side;
    const z = p.z + tangent.x * off * side;
    if (!insideForest(x, z)) continue;
    if (fromClearing(x, z) < FOREST.clearing.r + 1.2) continue;
    if (nearSign(x, z) || tooCloseToWood(x, z, 3.0)) continue;
    if (distanceToPolyline(x, z, brookLine) < 3.4) continue;
    anchors.push({ x, z });
    stumpCount++;
    const h = 0.55 + rng() * 0.75;
    const topR = 0.28 + rng() * 0.15;
    const body = new THREE.CylinderGeometry(topR, topR + 0.14, h, 12, 1);
    body.translate(x, h / 2 - 0.05, z);
    deadParts.push(body);
    const disc = new THREE.CylinderGeometry(topR * 1.02, topR * 1.02, 0.05, 12);
    disc.translate(x, h - 0.035, z);
    cutParts.push(disc);
    const moss = new THREE.SphereGeometry(1, 10, 6);
    moss.scale(topR * 1.7, 0.12, topR * 1.7);
    moss.translate(x + (rng() - 0.5) * 0.2, 0.12, z + (rng() - 0.5) * 0.2);
    woodMossParts.push(moss);
  }

  if (deadParts.length) {
    const deadwood = new THREE.Mesh(mergeSafe(deadParts), barkMat);
    deadwood.castShadow = true;
    deadwood.receiveShadow = true;
    root.add(deadwood);
  }
  if (cutParts.length) {
    const cuts = new THREE.Mesh(mergeSafe(cutParts), cutMat);
    cuts.castShadow = true;
    cuts.receiveShadow = true;
    root.add(cuts);
  }
  if (woodMossParts.length) {
    const moss = new THREE.Mesh(mergeSafe(woodMossParts), woodMossMat);
    moss.castShadow = true;
    moss.receiveShadow = true;
    root.add(moss);
  }

  /* Little mushroom family clusters beside the deadwood. */
  const stemParts = [];
  const capParts = [];
  const clusters = [];
  for (const anchor of anchors) {
    if (rng() < 0.42) continue;
    if (clusters.length >= 6) break;
    const baseAngle = rng() * Math.PI * 2;
    const count = 2 + Math.floor(rng() * 3);
    for (let m = 0; m < count; m++) {
      const a = baseAngle + (m / count) * Math.PI * 2 + (rng() - 0.5) * 0.6;
      const r = 0.25 + rng() * 0.55;
      const x = anchor.x + Math.cos(a) * r;
      const z = anchor.z + Math.sin(a) * r;
      if (distanceToPolyline(x, z, FOREST.path) < 2.2) continue;
      const h = 0.1 + rng() * 0.12;
      const capR = 0.055 + rng() * 0.06;
      const stem = new THREE.CylinderGeometry(capR * 0.34, capR * 0.5, h, 8);
      stem.translate(x, h / 2, z);
      stemParts.push(stem);
      const cap = new THREE.SphereGeometry(capR, 12, 8);
      cap.scale(1, 0.58, 1);
      cap.translate(x, h, z);
      capParts.push(cap);
    }
    clusters.push(anchor);
  }
  if (stemParts.length) {
    const stems = new THREE.Mesh(
      mergeSafe(stemParts),
      new THREE.MeshStandardMaterial({ color: 0xd8cdb4, roughness: 0.85 }),
    );
    stems.castShadow = true;
    root.add(stems);
    const caps = new THREE.Mesh(
      mergeSafe(capParts),
      new THREE.MeshStandardMaterial({ color: 0xc39a6a, roughness: 0.65 }),
    );
    caps.castShadow = true;
    root.add(caps);
  }

  /* Low ground haze over the trail and the clearing fringe. */
  const mistTints = [0xc9d8c0, 0xd6dfc8, 0xbfd0b8];
  for (let i = 0; i < 13; i++) {
    let x;
    let z;
    if (i < 9) {
      const t = 0.04 + rng() * 0.92;
      const p = pathCurve.getPointAt(t);
      const tangent = pathCurve.getTangentAt(t);
      const side = rng() < 0.5 ? 1 : -1;
      const off = 0.6 + rng() * 5.2;
      x = p.x - tangent.z * off * side;
      z = p.z + tangent.x * off * side;
    } else {
      const a = rng() * Math.PI * 2;
      const r = FOREST.clearing.r + 2.3 + rng() * 4.5;
      x = cx + Math.cos(a) * r;
      z = cz + Math.sin(a) * r;
    }
    const mat = new THREE.SpriteMaterial({
      map: textures.glow,
      color: mistTints[i % mistTints.length],
      transparent: true,
      opacity: 0.06,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    const scale = 5.5 + rng() * 5.5;
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(scale, scale * 0.25, 1);
    sprite.position.set(x, 0.35 + rng() * 0.55, z);
    sprite.renderOrder = 2;
    root.add(sprite);
    state.mists.push({
      sprite,
      material: mat,
      base: 0.06 + rng() * 0.04,
      amp: 0.025,
      speed: 0.3 + rng() * 0.4,
      phase: rng() * Math.PI * 2,
      baseScale: scale,
      flat: 0.24 + rng() * 0.07,
    });
  }
}

function createBrookLayout(pathCurve) {
  const cross = pathCurve.getPointAt(BROOK.t);
  const tangent = pathCurve.getTangentAt(BROOK.t);
  tangent.y = 0;
  tangent.normalize();
  const normal = new THREE.Vector3(-tangent.z, 0, tangent.x);
  const points = [];
  for (let i = -4; i <= 4; i++) {
    const p = cross.clone().addScaledVector(normal, i * 5.0);
    p.x += Math.sin(i * 1.05) * (1.2 + Math.abs(i) * 0.16);
    p.z += Math.sin(i * 0.72) * 0.9;
    points.push(p);
  }
  return {
    cross,
    tangent,
    normal,
    curve: new THREE.CatmullRomCurve3(points, false, 'centripetal', 0.5),
    line: points.map((p) => [p.x, p.z]),
    halfWidth: BROOK.halfWidth,
  };
}

function addForestBrook(root, materials, textures, state, brook) {
  const waterUniforms = {
    uTime: { value: 0 },
    uNight: { value: 0 },
    uRain: { value: 0 },
    uTint: { value: new THREE.Color(0x8ecfc5) },
  };
  const waterMat = new THREE.ShaderMaterial({
    uniforms: waterUniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform float uTime;
      uniform float uNight;
      uniform float uRain;
      uniform vec3 uTint;
      varying vec2 vUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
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

      void main() {
        float x = vUv.x;
        float y = vUv.y;
        float t = uTime;

        // Long ripples run downstream, with a finer shimmer across them.
        float flow = noise(vec2(x * 9.0 - t * (0.5 + uRain * 0.35), y * 4.0));
        float fine = noise(vec2(x * 27.0 - t * (1.35 + uRain * 0.8), y * 12.0));
        float thread = smoothstep(0.3, 0.8, flow * 0.7 + fine * 0.3);
        float ripple = 0.5 + 0.5 * sin(x * 52.0 - t * (1.8 + uRain * 1.2) + sin(y * 8.0) * 1.4);
        thread = mix(thread, thread * (0.72 + ripple * 0.28), 0.22);
        float rainRings = 0.5 + 0.5 * sin((x * 21.0 + y * 5.0) * 6.2831 - t * 5.4);
        thread = mix(thread, thread + rainRings * 0.08, uRain * 0.6);

        float edge = smoothstep(0.0, 0.16, y) * smoothstep(1.0, 0.84, y);
        float bankFoam = smoothstep(0.24, 0.015, y) + smoothstep(0.76, 0.985, y);
        bankFoam *= (0.35 + 0.35 * noise(vec2(x * 12.0 - t * 1.1, y * 7.0))) * (1.0 + uRain * 0.9);

        vec3 deep = vec3(0.032, 0.095, 0.10);
        vec3 shallow = vec3(0.12, 0.275, 0.255);
        vec3 froth = vec3(0.58, 0.72, 0.67) * (1.0 - 0.28 * uNight);
        vec3 color = mix(deep, shallow, thread * 0.62);
        color = mix(color, froth, clamp(bankFoam * 0.34 + thread * 0.06, 0.0, 1.0));
        color = mix(color, uTint, 0.1);
        color = mix(color, vec3(0.33, 0.4, 0.38), uRain * 0.16);
        color = mix(color, color * vec3(0.24, 0.34, 0.42), uNight);

        float alpha = edge * (0.66 + thread * 0.16 + bankFoam * 0.08 + uRain * 0.1);
        gl_FragColor = vec4(color, alpha);
      }
    `,
  });

  const samples = [];
  for (let i = 0; i <= 64; i++) {
    const p = brook.curve.getPointAt(i / 64);
    samples.push({ x: p.x, z: p.z });
  }

  const bed = new THREE.Mesh(
    ribbonGeometry(samples, brook.halfWidth + 0.7, 0.042, 20),
    new THREE.MeshStandardMaterial({
      normalMap: textures.rockNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: textures.rockRough,
      color: 0x3d4a38,
      roughness: 0.9,
    }),
  );
  bed.receiveShadow = true;
  root.add(bed);

  const water = new THREE.Mesh(
    ribbonGeometry(samples, brook.halfWidth, 0.058, 16),
    waterMat,
  );
  water.name = 'brook-water';
  water.renderOrder = 2;
  water.userData.baseY = water.position.y;
  state.brookWaterMeshes.push(water);
  root.add(water);

  // Wet pebbles gather along the banks, with a few breaking the surface.
  const pebbleRng = mulberry32(0xb0a7);
  const pebbleTints = [0x697363, 0x7d8474, 0x566456, 0x8b8b78, 0x64705c];
  const pebbles = [];
  for (let i = 0; i < 52 && pebbles.length < 38; i++) {
    const t = pebbleRng();
    const p = brook.curve.getPointAt(t);
    const tangent = brook.curve.getTangentAt(t);
    const side = pebbleRng() < 0.5 ? -1 : 1;
    const off = brook.halfWidth + 0.12 + pebbleRng() * 1.15;
    const x = p.x - tangent.z * off * side;
    const z = p.z + tangent.x * off * side;
    if (distanceToPolyline(x, z, FOREST.path) < 2.85) continue;
    if (Math.hypot(x - FOREST.clearing.x, z - FOREST.clearing.z) < FOREST.clearing.r) continue;
    pebbles.push({
      x,
      z,
      y: 0.035,
      sx: 0.14 + pebbleRng() * 0.32,
      sy: 0.1 + pebbleRng() * 0.24,
      sz: 0.12 + pebbleRng() * 0.3,
      ry: pebbleRng() * Math.PI * 2,
      tilt: (pebbleRng() - 0.5) * 0.25,
      tone: pebbleTints[Math.floor(pebbleRng() * pebbleTints.length)],
    });
  }
  for (let i = 0; i < 7; i++) {
    const t = 0.2 + pebbleRng() * 0.6;
    const p = brook.curve.getPointAt(t);
    const off = (pebbleRng() - 0.5) * 1.5;
    const tangent = brook.curve.getTangentAt(t);
    pebbles.push({
      x: p.x + tangent.z * off,
      z: p.z - tangent.x * off,
      y: 0.02,
      sx: 0.18 + pebbleRng() * 0.22,
      sy: 0.08 + pebbleRng() * 0.16,
      sz: 0.16 + pebbleRng() * 0.24,
      ry: pebbleRng() * Math.PI * 2,
      tilt: (pebbleRng() - 0.5) * 0.3,
      tone: pebbleTints[Math.floor(pebbleRng() * pebbleTints.length)],
    });
  }
  if (pebbles.length) {
    const pebbleMat = new THREE.MeshPhysicalMaterial({
      map: textures.rock,
      normalMap: textures.rockNormal,
      normalScale: new THREE.Vector2(0.75, 0.75),
      color: 0xffffff,
      roughness: 0.42,
      clearcoat: 0.45,
      clearcoatRoughness: 0.22,
    });
    const pebbleGeo = makeSculptedRock(1, 1, 8.2, { mossTop: false, uvScale: 0.45 });
    const mesh = new THREE.InstancedMesh(pebbleGeo, pebbleMat, pebbles.length);
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    for (let i = 0; i < pebbles.length; i++) {
      const pebble = pebbles[i];
      dummy.position.set(pebble.x, pebble.y, pebble.z);
      dummy.rotation.set(pebble.tilt, pebble.ry, pebble.tilt * 0.5);
      dummy.scale.set(pebble.sx, pebble.sy, pebble.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, tint.setHex(pebble.tone));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    root.add(mesh);
  }

  addForestBrookBridge(root, materials, textures, state, brook);
  state.brooks.push(waterUniforms);
}

function addForestBrookBridge(root, materials, textures, state, brook) {
  const g = new THREE.Group();
  g.position.set(brook.cross.x, 0, brook.cross.z);
  g.rotation.y = Math.atan2(brook.tangent.x, brook.tangent.z);
  root.add(g);

  const bridgeWood = new THREE.MeshStandardMaterial({
    map: textures.wood,
    normalMap: textures.woodNormal,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughnessMap: textures.woodRough,
    color: 0xc4a67e,
    roughness: 1.0,
  });
  const deckParts = [];
  for (let i = 0; i < 12; i++) {
    const z = -2.2 + i * 0.4;
    const y = 0.12 + Math.cos((z / 2.2) * Math.PI * 0.5) * 0.045;
    const plank = new THREE.BoxGeometry(3.6, 0.1, 0.34);
    plank.translate(0, y, z);
    deckParts.push(plank);
  }
  for (const side of [-1, 1]) {
    const beam = new THREE.BoxGeometry(0.16, 0.15, 5.2);
    beam.translate(side * 1.25, 0.055, 0);
    deckParts.push(beam);
  }
  for (const end of [-1, 1]) {
    const ramp = new THREE.BoxGeometry(3.5, 0.08, 0.8);
    ramp.rotateX(end * 0.14);
    ramp.translate(0, 0.105, end * 2.6);
    deckParts.push(ramp);
  }
  const deck = new THREE.Mesh(mergeSafe(deckParts), bridgeWood);
  deck.castShadow = true;
  deck.receiveShadow = true;
  g.add(deck);

  const rails = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const z = -2.3 + i * 1.15;
      const post = new THREE.BoxGeometry(0.1, 1.12, 0.1);
      post.translate(side * 1.7, 0.72, z);
      rails.push(post);
    }
    for (const y of [0.8, 1.26]) {
      const rail = new THREE.BoxGeometry(0.09, 0.09, 4.95);
      rail.translate(side * 1.7, y, 0);
      rails.push(rail);
    }
  }
  const railing = new THREE.Mesh(mergeSafe(rails), bridgeWood);
  railing.castShadow = true;
  railing.receiveShadow = true;
  g.add(railing);

  for (const end of [-1, 1]) {
    const p = brook.cross
      .clone()
      .addScaledVector(brook.tangent, end * 3.05)
      .addScaledVector(brook.normal, end * 2.9);
    const yaw = Math.atan2(-(brook.cross.z - p.z), brook.cross.x - p.x);
    addForestLantern(root, materials, textures, state, p.x, p.z, {
      height: 2.4,
      yaw,
      intensity: 3.2,
      range: 12,
      phase: end > 0 ? 1.4 : 4.8,
    });
  }

  // A carved sign greets walkers on the eastern approach.
  const sign = new THREE.Group();
  sign.position.set(-2.55, 0, -3.35);
  sign.rotation.y = Math.PI;
  g.add(sign);
  for (const sx of [-0.5, 0.5]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.68, 0.09), materials.wood);
    post.position.set(sx, 0.84, 0);
    post.castShadow = true;
    sign.add(post);
  }
  const signBack = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.54, 0.06), materials.wood);
  signBack.position.y = 1.44;
  signBack.castShadow = true;
  sign.add(signBack);
  const signFaceMat = new THREE.MeshStandardMaterial({
    map: makeBrookSignTexture(),
    roughness: 0.9,
  });
  const signFace = new THREE.Mesh(new THREE.PlaneGeometry(1.26, 0.47), signFaceMat);
  signFace.position.set(0, 1.44, 0.035);
  sign.add(signFace);

  // A split-log bench rests on the far bank, facing the crossing.
  const bench = new THREE.Group();
  bench.position.set(2.75, 0, 1.9);
  bench.rotation.y = 0.12;
  bench.name = 'brook-bench';
  g.add(bench);

  // A flat stone footing keeps the bench out of the wet bank.
  const benchPad = new THREE.Mesh(
    new THREE.CylinderGeometry(0.85, 0.95, 0.08, 16),
    materials.stoneBase,
  );
  benchPad.scale.z = 0.62;
  benchPad.position.y = 0.03;
  benchPad.receiveShadow = true;
  bench.add(benchPad);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.17, 1.9), bridgeWood);
  seat.position.y = 0.52;
  seat.castShadow = true;
  seat.receiveShadow = true;
  bench.add(seat);
  for (const sz of [-0.66, 0.66]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.5, 10), bridgeWood);
    leg.position.set(0, 0.25, sz);
    leg.castShadow = true;
    bench.add(leg);
    const foot = new THREE.Mesh(
      makeSculptedRock(0.2, 1, 2.3 + sz, { mossTop: false, uvScale: 0.4 }),
      materials.stone,
    );
    foot.scale.set(1.2, 0.45, 1);
    foot.position.set(0, 0.07, sz);
    foot.receiveShadow = true;
    bench.add(foot);
  }

  // Warm lantern light stretches across the water as soft additive streaks.
  for (const [sx, sz, phase] of [[2.55, 0.3, 0.7], [-2.55, -0.15, 3.2]]) {
    const reflection = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 0.46),
      new THREE.MeshBasicMaterial({
        map: textures.glow,
        color: 0xffb469,
        transparent: true,
        opacity: 0.15,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    reflection.rotation.x = -Math.PI / 2;
    reflection.position.set(sx, 0.072, sz);
    reflection.renderOrder = 3;
    g.add(reflection);
    state.reflections.push({ material: reflection.material, base: 0.15, phase });
  }
}

function addForestLanterns(root, materials, textures, pathCurve, state) {
  const spots = [
    { t: 0.18, side: 1, phase: 0.7 },
    { t: 0.46, side: -1, phase: 3.4 },
  ];
  for (const spot of spots) {
    const p = pathCurve.getPointAt(spot.t);
    const tangent = pathCurve.getTangentAt(spot.t);
    const off = 3.5;
    const x = p.x - tangent.z * off * spot.side;
    const z = p.z + tangent.x * off * spot.side;
    if (Math.hypot(x - FOREST.clearing.x, z - FOREST.clearing.z) < FOREST.clearing.r + 2.5) {
      continue;
    }
    const yaw = Math.atan2(-(p.z - z), p.x - x);
    addForestLantern(root, materials, textures, state, x, z, {
      height: 2.55,
      yaw,
      intensity: 3.4,
      range: 13,
      phase: spot.phase,
    });
  }
}

function addForestLantern(root, materials, textures, state, x, z, options = {}) {
  const {
    height = 2.5,
    yaw = 0,
    intensity = 3.4,
    range = 12,
    phase = 0,
  } = options;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = yaw;
  root.add(g);

  const post = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.13, height, 10),
    materials.wood,
  );
  post.position.y = height / 2;
  post.castShadow = true;
  post.receiveShadow = true;
  g.add(post);

  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.07, 10), materials.iron);
  cap.position.y = height + 0.02;
  g.add(cap);

  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.07, 0.07), materials.iron);
  arm.position.set(0.27, height - 0.12, 0);
  g.add(arm);

  const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.26, 6), materials.iron);
  chain.position.set(0.5, height - 0.3, 0);
  g.add(chain);

  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.14, 0.34, 6), materials.windowPaneLit);
  glass.position.set(0.5, height - 0.62, 0);
  g.add(glass);

  const frameParts = [];
  for (let k = 0; k < 6; k++) {
    const ka = (k / 6) * Math.PI * 2;
    const bar = new THREE.CylinderGeometry(0.016, 0.016, 0.4, 6);
    bar.translate(Math.cos(ka) * 0.175, 0, Math.sin(ka) * 0.175);
    frameParts.push(bar);
  }
  const sill = new THREE.CylinderGeometry(0.18, 0.14, 0.05, 6);
  sill.translate(0, -0.19, 0);
  frameParts.push(sill);
  const crown = new THREE.CylinderGeometry(0.2, 0.18, 0.05, 6);
  crown.translate(0, 0.19, 0);
  frameParts.push(crown);
  const frame = new THREE.Mesh(mergeSafe(frameParts), materials.iron);
  frame.position.set(0.5, height - 0.62, 0);
  g.add(frame);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.2, 6), materials.iron);
  roof.position.set(0.5, height - 0.39, 0);
  g.add(roof);

  const haloMat = new THREE.SpriteMaterial({
    map: textures.glow,
    color: 0xffc27d,
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.scale.set(2.4, 2.4, 1);
  halo.position.set(0.5, height - 0.6, 0);
  g.add(halo);

  const light = new THREE.PointLight(0xffb56c, intensity, range, 2);
  light.position.set(0.5, height - 0.6, 0);
  g.add(light);
  state.lights.push({ light, base: intensity, halo, haloBase: 0.26, phase });

  const world = new THREE.Vector3(0.5, height - 0.6, 0).applyAxisAngle(Y_AXIS, yaw);
  state.lanternPoints.push({ x: x + world.x, y: world.y, z: z + world.z, phase });
}

// Shared axis for lantern/moth placement without allocating per lamp.
const Y_AXIS = new THREE.Vector3(0, 1, 0);

/* ------------------------------------------------------------------ */
/* Living forest                                                       */
/* ------------------------------------------------------------------ */

function applyWindSway(material, wind, options = {}) {
  const {
    key = 'wind',
    sway = 0.06,
    flutter = 0.03,
    speed = 1.1,
    baseY = 0.1,
    topY = 6.0,
  } = options;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = wind.time;
    shader.uniforms.uWindStrength = wind.strength;
    shader.vertexShader = `uniform float uWindTime;
uniform float uWindStrength;
${shader.vertexShader}`;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      float windSeed = 0.0;
      #ifdef USE_INSTANCING
        windSeed = instanceMatrix[3].x * 0.35 + instanceMatrix[3].z * 0.51;
      #endif
      float windMask = smoothstep(${baseY.toFixed(2)}, ${topY.toFixed(2)}, position.y);
      float windSway = sin(uWindTime * ${speed.toFixed(2)} + windSeed) * ${sway.toFixed(3)};
      float windFlutter = sin(uWindTime * ${(speed * 2.6).toFixed(2)} + position.y * 3.4 + windSeed * 1.6) * ${flutter.toFixed(3)};
      transformed.x += (windSway + windFlutter) * windMask * uWindStrength;
      transformed.z += (windSway * 0.55 - windFlutter * 0.7) * windMask * uWindStrength;`,
    );
  };
  material.customProgramCacheKey = () => `forest-wind-${key}`;
  material.needsUpdate = true;
  return material;
}

function makeLeafTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 128;
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, 64, 128);

  g.beginPath();
  g.moveTo(32, 124);
  g.bezierCurveTo(8, 96, 6, 52, 32, 6);
  g.bezierCurveTo(58, 52, 56, 96, 32, 124);
  g.closePath();
  g.fillStyle = '#d8cdb2';
  g.fill();

  g.strokeStyle = 'rgba(120, 102, 72, 0.6)';
  g.lineWidth = 1.6;
  g.beginPath();
  g.moveTo(32, 122);
  g.lineTo(32, 12);
  g.stroke();
  g.lineWidth = 1;
  for (let i = 0; i < 6; i++) {
    const y = 28 + i * 14;
    g.beginPath();
    g.moveTo(32, y + 8);
    g.lineTo(18 + i * 0.6, y);
    g.moveTo(32, y + 8);
    g.lineTo(46 - i * 0.6, y);
    g.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function makeBrookSignTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const g = canvas.getContext('2d');

  g.fillStyle = '#4a3827';
  g.fillRect(0, 0, 512, 192);
  for (let i = 0; i < 90; i++) {
    const y = (i * 37) % 192;
    g.strokeStyle = `rgba(28, 20, 12, ${0.05 + (i % 5) * 0.02})`;
    g.lineWidth = 1 + (i % 3);
    g.beginPath();
    g.moveTo(0, y);
    g.bezierCurveTo(150, y + (i % 7) - 3, 340, y - (i % 5) + 2, 512, y);
    g.stroke();
  }
  g.strokeStyle = '#2f2419';
  g.lineWidth = 10;
  g.strokeRect(8, 8, 496, 176);
  g.strokeStyle = '#7c6648';
  g.lineWidth = 2;
  g.strokeRect(19, 19, 474, 154);

  g.fillStyle = '#e9dcbc';
  g.font = '600 52px "Cormorant Garamond", Georgia, serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('Whispering Brook', 256, 92);

  g.strokeStyle = '#b9a77e';
  g.lineWidth = 2.4;
  g.beginPath();
  g.moveTo(126, 138);
  g.bezierCurveTo(190, 126, 214, 148, 256, 138);
  g.bezierCurveTo(298, 128, 322, 150, 386, 138);
  g.stroke();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function addLivingForest(root, materials, textures, pathCurve, brook, state, rng) {
  const cx = FOREST.clearing.x;
  const cz = FOREST.clearing.z;

  /* Falling leaves and leaf litter. */
  const leafTexture = makeLeafTexture();
  const leafMaterial = new THREE.MeshStandardMaterial({
    map: leafTexture,
    color: 0xffffff,
    roughness: 0.95,
    side: THREE.DoubleSide,
    alphaTest: 0.42,
  });
  const leafTones = [0xc98a3e, 0xb9702f, 0xd6a64a, 0xa45a2a, 0x8f7a3a, 0xc47c4a];

  const flatLeafGeo = new THREE.PlaneGeometry(0.2, 0.3);
  flatLeafGeo.rotateX(-Math.PI / 2);
  const fallLeafGeo = new THREE.PlaneGeometry(0.2, 0.3);

  const litter = [];
  const addLitter = (x, z, y = 0.047) => {
    litter.push({
      x,
      z,
      y,
      ry: rng() * Math.PI * 2,
      s: 0.65 + rng() * 0.8,
      tone: leafTones[Math.floor(rng() * leafTones.length)],
    });
  };
  for (let i = 0; i < 130; i++) {
    const t = rng();
    const p = pathCurve.getPointAt(t);
    const tangent = pathCurve.getTangentAt(t);
    const side = rng() < 0.5 ? -1 : 1;
    const off = 0.3 + rng() * 3.1;
    addLitter(p.x - tangent.z * off * side, p.z + tangent.x * off * side, 0.048);
  }
  for (let i = 0; i < 54; i++) {
    const t = 0.28 + rng() * 0.44;
    const p = brook.curve.getPointAt(t);
    const tangent = brook.curve.getTangentAt(t);
    const side = rng() < 0.5 ? -1 : 1;
    const off = brook.halfWidth + 0.12 + rng() * 1.7;
    addLitter(p.x - tangent.z * off * side, p.z + tangent.x * off * side, 0.05);
  }
  for (let i = 0; i < 6; i++) {
    const z = -2.0 + rng() * 3.8;
    const x = (rng() - 0.5) * 2.4;
    litter.push({
      x: brook.cross.x + brook.tangent.x * z + brook.normal.x * x,
      z: brook.cross.z + brook.tangent.z * z + brook.normal.z * x,
      y: 0.12 + Math.cos((z / 2.2) * Math.PI * 0.5) * 0.045 + 0.065,
      ry: rng() * Math.PI * 2,
      s: 0.6 + rng() * 0.55,
      tone: leafTones[Math.floor(rng() * leafTones.length)],
    });
  }
  for (let i = 0; i < 34; i++) {
    const a = rng() * Math.PI * 2;
    const r = FOREST.clearing.r + 1 + rng() * 5;
    addLitter(cx + Math.cos(a) * r, cz + Math.sin(a) * r);
  }

  const litterMesh = new THREE.InstancedMesh(flatLeafGeo, leafMaterial, litter.length);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  for (let i = 0; i < litter.length; i++) {
    const leaf = litter[i];
    dummy.position.set(leaf.x, leaf.y, leaf.z);
    dummy.rotation.set(0, leaf.ry, 0);
    dummy.scale.set(leaf.s, 1, leaf.s);
    dummy.updateMatrix();
    litterMesh.setMatrixAt(i, dummy.matrix);
    litterMesh.setColorAt(i, tint.setHex(leaf.tone));
  }
  litterMesh.instanceMatrix.needsUpdate = true;
  if (litterMesh.instanceColor) litterMesh.instanceColor.needsUpdate = true;
  litterMesh.receiveShadow = true;
  litterMesh.frustumCulled = false;
  root.add(litterMesh);

  /* Leaves that detach in the wind and tumble down to the trail. */
  const fallRng = mulberry32(0x1eaf2);
  const falling = [];
  const respawn = (leaf) => {
    const t = fallRng();
    const p = pathCurve.getPointAt(t);
    const tangent = pathCurve.getTangentAt(t);
    const side = fallRng() < 0.5 ? -1 : 1;
    const off = 1.2 + fallRng() * 4.8;
    leaf.x = p.x - tangent.z * off * side;
    leaf.z = p.z + tangent.x * off * side;
    leaf.y = 5.5 + fallRng() * 5.5;
    leaf.fall = 0.42 + fallRng() * 0.4;
    leaf.phase = fallRng() * Math.PI * 2;
    leaf.spin = 0.7 + fallRng() * 1.1;
    leaf.rx = fallRng() * Math.PI;
    leaf.ry = fallRng() * Math.PI * 2;
    leaf.rz = fallRng() * Math.PI;
    leaf.scale = 0.65 + fallRng() * 0.65;
    leaf.tone = leafTones[Math.floor(fallRng() * leafTones.length)];
  };
  for (let i = 0; i < 46; i++) {
    const leaf = { tone: leafTones[i % leafTones.length] };
    respawn(leaf);
    falling.push(leaf);
  }
  const fallMesh = new THREE.InstancedMesh(fallLeafGeo, leafMaterial, falling.length);
  for (let i = 0; i < falling.length; i++) {
    const leaf = falling[i];
    fallMesh.setColorAt(i, tint.setHex(leaf.tone));
    dummy.position.set(leaf.x, leaf.y, leaf.z);
    dummy.rotation.set(leaf.rx, leaf.ry, leaf.rz);
    dummy.scale.setScalar(leaf.scale);
    dummy.updateMatrix();
    fallMesh.setMatrixAt(i, dummy.matrix);
  }
  fallMesh.instanceMatrix.needsUpdate = true;
  if (fallMesh.instanceColor) fallMesh.instanceColor.needsUpdate = true;
  fallMesh.frustumCulled = false;
  root.add(fallMesh);
  state.leaves = { mesh: fallMesh, items: falling, dummy: new THREE.Object3D(), respawn };

  /* Butterflies drift around the shrine in the warm hours. */
  const butterflyMaterials = [
    new THREE.MeshStandardMaterial({ color: 0xf2c56d, roughness: 0.9, flatShading: true }),
    new THREE.MeshStandardMaterial({ color: 0xe5955a, roughness: 0.9, flatShading: true }),
    new THREE.MeshStandardMaterial({ color: 0xcddda0, roughness: 0.9, flatShading: true }),
  ];
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x3a2c1f, roughness: 1 });
  const shrineX = cx + 12.8;
  const shrineZ = cz - 1.4;
  for (let i = 0; i < 6; i++) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.016, 0.09, 3, 6), bodyMat);
    body.rotation.x = Math.PI / 2;
    g.add(body);
    const wingMat = butterflyMaterials[i % butterflyMaterials.length];
    const wingGeo = new THREE.CircleGeometry(0.09, 6);
    wingGeo.rotateX(-Math.PI / 2);
    wingGeo.scale(1.25, 1, 0.9);
    const wingL = new THREE.Group();
    const wingR = new THREE.Group();
    const meshL = new THREE.Mesh(wingGeo, wingMat);
    const meshR = new THREE.Mesh(wingGeo, wingMat);
    meshL.position.x = 0.09;
    meshR.position.x = -0.09;
    wingL.add(meshL);
    wingR.add(meshR);
    g.add(wingL, wingR);
    root.add(g);

    state.butterflies.push({
      group: g,
      wingL,
      wingR,
      cx: shrineX + (rng() - 0.5) * 2.2,
      cy: 1.15 + rng() * 1.05,
      cz: shrineZ + (rng() - 0.5) * 2.2,
      radius: 0.65 + rng() * 1.5,
      angle: rng() * Math.PI * 2,
      speed: (0.35 + rng() * 0.45) * (rng() < 0.5 ? -1 : 1),
      phase: rng() * Math.PI * 2,
    });
  }

  /* Moths gather at the lanterns once the light fades. */
  state.mothMat = new THREE.SpriteMaterial({
    map: textures.glow,
    color: 0xdfe9bd,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  for (const point of state.lanternPoints) {
    for (let i = 0; i < 2; i++) {
      const sprite = new THREE.Sprite(state.mothMat);
      sprite.scale.set(0.26, 0.26, 0.26);
      root.add(sprite);
      state.moths.push({
        sprite,
        cx: point.x,
        cy: point.y + 0.08,
        cz: point.z,
        radius: 0.18 + rng() * 0.3,
        speed: 0.7 + rng() * 0.9,
        phase: rng() * Math.PI * 2,
      });
    }
  }

  /* The owl: a hunched silhouette on a dead branch above the brook. */
  addForestOwl(root, materials, textures, brook, state, rng);

  /* A distant deer, mostly seen at dawn through the trunks. */
  addForestDeer(root, materials, state, rng);

  /* Fireflies rise off the brook in a loose ribbon. */
  const flyCount = 26;
  const flyPositions = new Float32Array(flyCount * 3);
  const flyBase = new Float32Array(flyCount * 3);
  const flyPhase = new Float32Array(flyCount);
  for (let i = 0; i < flyCount; i++) {
    const t = 0.34 + rng() * 0.32;
    const p = brook.curve.getPointAt(t);
    const tangent = brook.curve.getTangentAt(t);
    const off = (rng() - 0.5) * (brook.halfWidth * 2 + 1.6);
    const x = p.x - tangent.z * off;
    const z = p.z + tangent.x * off;
    const y = 0.32 + rng() * 1.5;
    flyPositions[i * 3] = flyBase[i * 3] = x;
    flyPositions[i * 3 + 1] = flyBase[i * 3 + 1] = y;
    flyPositions[i * 3 + 2] = flyBase[i * 3 + 2] = z;
    flyPhase[i] = rng() * Math.PI * 2;
  }
  const brookFlyGeo = new THREE.BufferGeometry();
  brookFlyGeo.setAttribute('position', new THREE.BufferAttribute(flyPositions, 3));
  const brookFlyMat = new THREE.PointsMaterial({
    map: textures.glow,
    color: 0xd9ffa8,
    size: 0.17,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const brookFlyPoints = new THREE.Points(brookFlyGeo, brookFlyMat);
  brookFlyPoints.frustumCulled = false;
  root.add(brookFlyPoints);
  state.brookFireflies = {
    points: brookFlyPoints,
    material: brookFlyMat,
    base: flyBase,
    phase: flyPhase,
  };
}

function addForestOwl(root, materials, textures, brook, state, rng) {
  const g = new THREE.Group();
  const x = brook.cross.x + brook.tangent.x * 4.2 + brook.normal.x * 3.4;
  const z = brook.cross.z + brook.tangent.z * 4.2 + brook.normal.z * 3.4;
  g.position.set(x, 0, z);
  root.add(g);

  // A leaning dead snag with one bare branch makes the perch readable.
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.2, 3.6, 12), materials.trunk);
  trunk.position.y = 1.8;
  trunk.rotation.z = 0.04;
  trunk.castShadow = true;
  g.add(trunk);

  const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.092, 1.45, 10), materials.trunk);
  branch.rotation.z = Math.PI / 2 - 0.08;
  branch.rotation.y = -0.5;
  branch.position.set(0.5, 2.62, 0.1);
  branch.castShadow = true;
  g.add(branch);

  const owl = new THREE.Group();
  owl.position.set(0.88, 2.72, 0.36);
  g.add(owl);

  const featherMat = new THREE.MeshStandardMaterial({
    color: 0x8a7051,
    normalMap: textures.fabricNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.86,
  });
  const paleMat = new THREE.MeshStandardMaterial({
    color: 0xb69b73,
    normalMap: textures.fabricNormal,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughness: 0.84,
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x403125, roughness: 0.65 });

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 12), featherMat);
  body.scale.set(0.92, 1.15, 0.82);
  body.position.y = 0.2;
  body.castShadow = true;
  owl.add(body);

  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), paleMat);
    wing.scale.set(0.6, 1.15, 0.72);
    wing.position.set(side * 0.17, 0.2, -0.01);
    owl.add(wing);
  }

  const head = new THREE.Group();
  head.position.y = 0.4;
  owl.add(head);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10), featherMat);
  skull.scale.set(1.08, 0.95, 0.95);
  skull.castShadow = true;
  head.add(skull);

  const face = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), paleMat);
  face.scale.set(1.05, 0.72, 0.45);
  face.position.set(0, -0.01, 0.11);
  head.add(face);

  for (const side of [-1, 1]) {
    const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.14, 8), featherMat);
    tuft.position.set(side * 0.1, 0.14, -0.01);
    tuft.rotation.z = side * -0.25;
    head.add(tuft);
  }

  const eyesMat = new THREE.MeshStandardMaterial({
    color: 0xffc95e,
    emissive: 0xffaa33,
    emissiveIntensity: 0.4,
    roughness: 0.2,
  });
  const pupilMat = new THREE.MeshPhysicalMaterial({ color: 0x100b08, roughness: 0.08, clearcoat: 1.0 });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), eyesMat);
    eye.position.set(side * 0.055, 0.015, 0.21);
    head.add(eye);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 6), pupilMat);
    pupil.position.set(side * 0.055, 0.015, 0.238);
    head.add(pupil);
  }

  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.08, 8), darkMat);
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, -0.04, 0.23);
  head.add(beak);

  for (const side of [-1, 1]) {
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.12, 6), darkMat);
    foot.position.set(side * 0.07, 0.02, 0.02);
    owl.add(foot);
  }

  const target = brook.cross;
  g.rotation.y = Math.atan2(target.x - x, target.z - z);
  owl.rotation.y = 0.3;
  state.owl = { group: g, head, body, eyesMat };
}

function addForestDeer(root, materials, state, rng) {
  const g = new THREE.Group();
  g.position.set(-220, 0, 64.5);
  g.rotation.y = 2.5;
  root.add(g);

  const coat = new THREE.MeshStandardMaterial({ color: 0x7a5f43, roughness: 0.85 });
  const darkCoat = new THREE.MeshStandardMaterial({ color: 0x5a4430, roughness: 0.86 });
  const paleCoat = new THREE.MeshStandardMaterial({ color: 0xa58a63, roughness: 0.82 });

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.62, 6, 14), coat);
  body.rotation.x = Math.PI / 2;
  body.scale.set(0.86, 1.0, 1.1);
  body.position.y = 1.12;
  body.castShadow = true;
  g.add(body);

  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.038, 1.02, 8), darkCoat);
      leg.position.set(side * 0.22, 0.52, end * 0.38);
      leg.castShadow = true;
      g.add(leg);
    }
  }

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.19, 0.72, 10), coat);
  neck.position.set(0, 1.54, 0.42);
  neck.rotation.x = -0.5;
  neck.castShadow = true;
  g.add(neck);

  const head = new THREE.Group();
  head.position.set(0, 1.88, 0.62);
  g.add(head);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.155, 12, 10), paleCoat);
  skull.scale.set(0.82, 0.88, 1.38);
  skull.castShadow = true;
  head.add(skull);

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.22, 8), darkCoat);
    ear.position.set(side * 0.12, 0.16, -0.02);
    ear.rotation.z = side * 0.5;
    head.add(ear);
  }

  for (const side of [-1, 1]) {
    const antler = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.024, 0.4, 6), paleCoat);
    antler.position.set(side * 0.07, 0.34, -0.02);
    antler.rotation.z = side * 0.28;
    head.add(antler);
    const tine = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.016, 0.22, 6), paleCoat);
    tine.position.set(side * 0.12, 0.48, 0.02);
    tine.rotation.z = side * 0.6;
    head.add(tine);
  }

  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.22, 8), paleCoat);
  tail.position.set(0, 1.18, -0.55);
  tail.rotation.x = -2.2;
  g.add(tail);

  state.deer = { group: g, head, tail };
}

/* ------------------------------------------------------------------ */
/* Forest weather                                                      */
/* ------------------------------------------------------------------ */

function makePuddleGeometry(rng) {
  const geometry = new THREE.CircleGeometry(1, 15);
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const wobble = 0.82 + rng() * 0.3;
    position.setXY(i, x * wobble, y * wobble);
  }
  geometry.rotateX(-Math.PI / 2);
  geometry.computeVertexNormals();
  return geometry;
}

function addForestWeather(root, textures, pathCurve, brook, state, rng) {
  /* Standing water in the trail ruts. */
  const puddleMat = new THREE.MeshPhysicalMaterial({
    color: 0x4c6664,
    roughness: 0.05,
    metalness: 0.6,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    envMapIntensity: 2.3,
  });
  const rippleGeo = new THREE.RingGeometry(0.86, 1, 20);
  rippleGeo.rotateX(-Math.PI / 2);
  const puddles = [];

  const addPuddle = (x, z, rx, rz, yaw) => {
    const geometry = makePuddleGeometry(rng);
    const mesh = new THREE.Mesh(geometry, puddleMat);
    mesh.name = 'forest-puddle';
    mesh.position.set(x, 0.048, z);
    mesh.rotation.y = yaw;
    mesh.scale.set(rx, 1, rz);
    mesh.renderOrder = 2;
    root.add(mesh);

    const rippleMat = new THREE.MeshBasicMaterial({
      color: 0xb8d1ce,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const ripple = new THREE.Mesh(rippleGeo, rippleMat);
    ripple.name = 'forest-puddle-ripple';
    ripple.position.set(x, 0.056, z);
    ripple.renderOrder = 3;
    root.add(ripple);
    puddles.push({
      ripple,
      size: Math.max(rx, rz) * 0.92,
      phase: rng(),
      speed: 0.42 + rng() * 0.5,
    });
  };

  for (let i = 0; i < 80 && puddles.length < 14; i++) {
    const t = 0.04 + rng() * 0.9;
    if (t > 0.315 && t < 0.39) continue;
    const p = pathCurve.getPointAt(t);
    const tangent = pathCurve.getTangentAt(t);
    const off = (rng() - 0.5) * 1.7;
    const x = p.x - tangent.z * off;
    const z = p.z + tangent.x * off;
    const rx = 0.34 + rng() * 0.44;
    const rz = 0.22 + rng() * 0.26;
    addPuddle(x, z, rx, rz, Math.atan2(-tangent.z, tangent.x) + (rng() - 0.5) * 0.3);
  }

  // Two puddles sit out on the approaches, where the lanterns can catch them
  // without pooling under the bridge deck.
  for (const [t, off] of [[0.286, 0.7], [0.416, -0.72]]) {
    const p = pathCurve.getPointAt(t);
    const tangent = pathCurve.getTangentAt(t);
    addPuddle(
      p.x - tangent.z * off,
      p.z + tangent.x * off,
      0.5,
      0.3,
      Math.atan2(-tangent.z, tangent.x),
    );
  }

  state.puddles = { material: puddleMat, items: puddles };

  /* Rainwater dripping from the canopy onto the trail. */
  const dripCount = 72;
  const dripPositions = new Float32Array(dripCount * 6);
  const dripItems = [];
  for (let i = 0; i < dripCount; i++) {
    const t = rng();
    const p = pathCurve.getPointAt(t);
    const tangent = pathCurve.getTangentAt(t);
    const side = rng() < 0.5 ? -1 : 1;
    const off = (1.4 + rng() * 6.0) * side;
    const x = p.x - tangent.z * off;
    const z = p.z + tangent.x * off;
    const top = 3.4 + rng() * 5.6;
    dripPositions[i * 6] = x;
    dripPositions[i * 6 + 1] = top;
    dripPositions[i * 6 + 2] = z;
    dripPositions[i * 6 + 3] = x + 0.025;
    dripPositions[i * 6 + 4] = top - 0.22;
    dripPositions[i * 6 + 5] = z;
    dripItems.push({ y: top, top, speed: 1.8 + rng() * 2.7 });
  }
  const dripGeo = new THREE.BufferGeometry();
  dripGeo.setAttribute('position', new THREE.BufferAttribute(dripPositions, 3));
  const dripMat = new THREE.LineBasicMaterial({
    color: 0xc3d8da,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const dripMesh = new THREE.LineSegments(dripGeo, dripMat);
  dripMesh.frustumCulled = false;
  dripMesh.visible = false;
  root.add(dripMesh);
  state.drips = { mesh: dripMesh, material: dripMat, items: dripItems };

  /* A low veil of spray gathers over the swollen brook. */
  for (let i = 0; i < 4; i++) {
    const t = 0.36 + i * 0.09;
    const p = brook.curve.getPointAt(t);
    const material = new THREE.SpriteMaterial({
      map: textures.glow,
      color: 0xcfe2dd,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    const scale = 4.8 + rng() * 3.4;
    const sprite = new THREE.Sprite(material);
    sprite.scale.set(scale, scale * 0.24, 1);
    const y = 0.34 + rng() * 0.4;
    sprite.position.set(p.x + (rng() - 0.5) * 1.2, y, p.z + (rng() - 0.5) * 1.2);
    sprite.renderOrder = 2;
    root.add(sprite);
    state.brookMists.push({
      sprite,
      material,
      base: 0.12 + rng() * 0.1,
      baseScale: scale,
      y,
      speed: 0.3 + rng() * 0.4,
      phase: rng() * Math.PI * 2,
    });
  }
}

function addWaystones(root, materials, state) {
  const stoneMat = materials.rock;
  const parts = [];
  const runes = [];
  const cx = FOREST.clearing.x;
  const cz = FOREST.clearing.z;
  const angles = [3.05, 3.75, 4.45, 5.15, 5.85];
  for (let i = 0; i < angles.length; i++) {
    const a = angles[i];
    const x = cx + Math.cos(a) * 8.6;
    const z = cz + Math.sin(a) * 8.6;
    const h = 1.45 + (i % 3) * 0.42;
    const stone = makeSculptedRock(0.95, 2, 1.4 + i * 2.1, {
      scaleX: 0.56,
      scaleY: h,
      scaleZ: 0.48,
      mossTop: true,
      uvScale: 0.26,
    });
    stone.rotateY(a);
    stone.translate(x, h * 0.45, z);
    parts.push(stone);

    if (i % 2 === 0) {
      const rune = new THREE.BoxGeometry(0.08, 0.55, 0.04);
      rune.rotateY(Math.PI / 2 - a);
      rune.translate(
        x + Math.cos(a) * 0.56,
        h * 0.72,
        z + Math.sin(a) * 0.56,
      );
      runes.push(rune);
    }
  }
  const stones = new THREE.Mesh(mergeSafe(parts), stoneMat);
  stones.castShadow = true;
  stones.receiveShadow = true;
  root.add(stones);

  const runeMat = new THREE.MeshBasicMaterial({ color: 0xffb46a });
  const marks = new THREE.Mesh(mergeSafe(runes), runeMat);
  root.add(marks);
}

function addWaysideShrine(root, materials, textures, state) {
  const g = new THREE.Group();
  // The shrine keeps watch at the clearing entrance, beside the trail.
  g.position.set(FOREST.clearing.x + 12.8, 0, FOREST.clearing.z - 1.4);
  g.rotation.y = -0.8;
  root.add(g);

  const stone = materials.ashlar;
  const base = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.42, 2.0), materials.stoneBase);
  base.position.y = 0.21;
  base.receiveShadow = true;
  g.add(base);

  for (const side of [-1, 1]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 2.5, 0.32), stone);
    pillar.position.set(side * 0.82, 1.6, 0.2);
    pillar.castShadow = true;
    g.add(pillar);
  }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.34, 0.55), stone);
  lintel.position.set(0, 2.96, 0.2);
  lintel.castShadow = true;
  g.add(lintel);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.7, 1.0, 4), materials.roofMats[1]);
  roof.rotation.y = Math.PI / 4;
  roof.position.set(0, 3.6, 0.2);
  roof.castShadow = true;
  g.add(roof);

  const lanternGlass = new THREE.Mesh(
    new THREE.BoxGeometry(0.4, 0.62, 0.34),
    materials.windowPaneLit,
  );
  lanternGlass.position.set(0, 1.9, 0.2);
  g.add(lanternGlass);

  const haloMat = new THREE.SpriteMaterial({
    map: textures.glow,
    color: 0xffc47c,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.scale.set(2.6, 2.6, 1);
  halo.position.set(0, 1.95, 0.2);
  g.add(halo);

  const light = new THREE.PointLight(0xffb066, 4.5, 12, 2);
  light.position.set(0, 2.0, 0.4);
  g.add(light);
  state.lights.push({ light, base: 4.5, halo, haloBase: 0.32, phase: 1.7 });
}

/* ------------------------------------------------------------------ */
/* The Ancient Tree                                                    */
/* ------------------------------------------------------------------ */

function addAncientTree(root, materials, textures, state, rng) {
  const cx = FOREST.clearing.x;
  const cz = FOREST.clearing.z;

  const barkMat = new THREE.MeshStandardMaterial({
    map: textures.bark,
    normalMap: textures.barkNormal,
    normalScale: new THREE.Vector2(1.4, 1.4),
    roughnessMap: textures.barkRough,
    color: 0xa68e74,
    roughness: 1.0,
    emissive: 0x1a0f06,
    emissiveIntensity: 0.42,
  });
  const mossMat = new THREE.MeshStandardMaterial({
    normalMap: textures.grassNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    color: 0x5c7446,
    roughness: 0.95,
  });
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0x567742,
    roughness: 0.84,
  });
  const canopyAccentMat = new THREE.MeshStandardMaterial({
    color: 0x7b9150,
    roughness: 0.82,
  });
  const canopyGoldMat = new THREE.MeshStandardMaterial({
    color: 0x94834a,
    roughness: 0.82,
  });
  for (const canopy of [canopyMat, canopyAccentMat, canopyGoldMat]) {
    applyWindSway(canopy, state.wind, {
      key: 'ancient-canopy',
      sway: 0.075,
      flutter: 0.035,
      speed: 0.95,
      baseY: 2.2,
      topY: 10.5,
    });
  }
  const ironMat = materials.iron;

  // Smooth gnarled ancient trunk
  const sides = 18;
  const rings = [
    { y: 0, r: 2.5, ox: 0, oz: 0 },
    { y: 1.5, r: 2.05, ox: 0.06, oz: -0.08 },
    { y: 4.0, r: 1.62, ox: 0.2, oz: 0.05 },
    { y: 7.0, r: 1.24, ox: 0.04, oz: 0.28 },
    { y: 10.0, r: 0.84, ox: -0.18, oz: 0.12 },
    { y: 12.8, r: 0.5, ox: 0.06, oz: -0.06 },
  ];
  const trunkPositions = [];
  const trunkUvs = [];
  const trunkIndices = [];
  for (let ringIndex = 0; ringIndex < rings.length; ringIndex++) {
    const ring = rings[ringIndex];
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const wobble =
        1 +
        Math.sin(a * 4 + ringIndex * 1.7) * 0.075 +
        Math.sin(a * 7 - ringIndex) * 0.035;
      const r = ring.r * wobble;
      trunkPositions.push(cx + Math.cos(a) * r + ring.ox, ring.y, cz + Math.sin(a) * r + ring.oz);
      trunkUvs.push((i / sides) * 3.0, (ringIndex / (rings.length - 1)) * 4.0);
    }
  }
  for (let ringIndex = 0; ringIndex < rings.length - 1; ringIndex++) {
    for (let i = 0; i < sides; i++) {
      const a = ringIndex * sides + i;
      const b = ringIndex * sides + ((i + 1) % sides);
      const c = (ringIndex + 1) * sides + i;
      const d = (ringIndex + 1) * sides + ((i + 1) % sides);
      trunkIndices.push(a, c, b, b, c, d);
    }
  }
  const trunkGeo = new THREE.BufferGeometry();
  trunkGeo.setAttribute('position', new THREE.Float32BufferAttribute(trunkPositions, 3));
  trunkGeo.setAttribute('uv', new THREE.Float32BufferAttribute(trunkUvs, 2));
  trunkGeo.setIndex(trunkIndices);
  trunkGeo.computeVertexNormals();

  const barkParts = [trunkGeo];
  const mossParts = [];

  // Root flares leaving a court in front of the door (facing east).
  for (const angle of [0.65, 1.35, 2.05, 2.75, 3.45, 4.15, 4.85, 5.55]) {
    const len = 2.1 + rng() * 1.0;
    const root = new THREE.CylinderGeometry(0.13, 0.52, len, 10, 1);
    root.rotateZ(-Math.PI / 2);
    root.translate(len / 2 - 0.45, 0.1, 0);
    root.rotateZ((rng() - 0.5) * 0.06);
    root.rotateY(-angle);
    root.translate(cx, 0, cz);
    barkParts.push(root);

    if (rng() < 0.72) {
      const moss = new THREE.IcosahedronGeometry(0.4 + rng() * 0.26, 1);
      moss.scale(1.4, 0.3, 1.05);
      moss.rotateY(angle + rng());
      const t = 0.66 + rng() * 0.24;
      moss.translate(
        cx + Math.cos(angle) * len * t,
        0.2,
        cz + Math.sin(angle) * len * t,
      );
      mossParts.push(moss);
    }
  }

  const addBough = (bough, topRadius, baseRadius) => {
    const dirX = Math.cos(bough.angle);
    const dirZ = Math.sin(bough.angle);
    const baseX = cx + dirX * 0.9;
    const baseZ = cz + dirZ * 0.9;
    const geo = new THREE.CylinderGeometry(topRadius, baseRadius, bough.len, 10, 1);
    geo.translate(0, bough.len / 2, 0);
    geo.rotateZ(-(Math.PI / 2 - bough.up));
    geo.rotateY(-bough.angle);
    geo.translate(baseX, bough.y, baseZ);
    barkParts.push(geo);
    const reach = Math.cos(bough.up) * bough.len;
    return { angle: bough.angle, baseX, baseZ, dirX, dirZ, reach, up: bough.up, y: bough.y };
  };

  // High boughs carry the crown.
  const canopyParts = [];
  const accentParts = [];
  const goldParts = [];
  const branches = [
    { angle: 0.45, y: 8.8, len: 6.2, up: 0.55 },
    { angle: 1.75, y: 7.2, len: 5.6, up: 0.5 },
    { angle: 3.05, y: 9.4, len: 6.6, up: 0.62 },
    { angle: 4.35, y: 7.8, len: 5.4, up: 0.5 },
    { angle: 5.5, y: 10.2, len: 5.8, up: 0.7 },
    { angle: 2.35, y: 11.4, len: 4.9, up: 0.85 },
  ];
  for (const branch of branches) {
    const bough = addBough(branch, 0.11, 0.44);
    const tipX = bough.baseX + bough.dirX * bough.reach;
    const tipZ = bough.baseZ + bough.dirZ * bough.reach;
    const tipY = bough.y + Math.sin(bough.up) * branch.len;
    for (let k = 0; k < 2; k++) {
      const blob = new THREE.IcosahedronGeometry(1.9 + rng() * 1.1, 2);
      blob.scale(1.22 + rng() * 0.18, 0.7 + rng() * 0.18, 1.08 + rng() * 0.18);
      blob.rotateY(rng() * Math.PI);
      blob.translate(
        tipX + (rng() - 0.5) * 2.0,
        tipY + 0.2 + k * 0.95 + (rng() - 0.5) * 0.7,
        tipZ + (rng() - 0.5) * 2.0,
      );
      const tone = rng();
      (tone < 0.14 ? goldParts : tone < 0.44 ? accentParts : canopyParts).push(blob);
    }
  }
  for (let i = 0; i < 7; i++) {
    const a = rng() * Math.PI * 2;
    const r = rng() * 2.8;
    const blob = new THREE.IcosahedronGeometry(2.2 + rng() * 1.2, 2);
    blob.scale(1.2, 0.78, 1.1);
    blob.rotateY(rng() * Math.PI);
    blob.translate(cx + Math.cos(a) * r, 15.4 + rng() * 2.6, cz + Math.sin(a) * r);
    const tone = rng();
    (tone < 0.12 ? goldParts : tone < 0.42 ? accentParts : canopyParts).push(blob);
  }
  for (let i = 0; i < 6; i++) {
    const a = rng() * Math.PI * 2;
    const r = 2.4 + rng() * 2.6;
    const blob = new THREE.IcosahedronGeometry(1.6 + rng() * 0.9, 2);
    blob.scale(1.25 + rng() * 0.15, 0.78 + rng() * 0.12, 1.12);
    blob.rotateY(rng() * Math.PI);
    blob.translate(cx + Math.cos(a) * r, 8.4 + rng() * 2.6, cz + Math.sin(a) * r);
    const tone = rng();
    (tone < 0.1 ? goldParts : tone < 0.4 ? accentParts : canopyParts).push(blob);
  }

  // Low boughs over the door and the walk-spawn side carry the ribbons.
  const ribbonBoughs = [
    { angle: 0.12, y: 6.0, len: 4.2, up: 0.3, ribbons: 5 },
    { angle: 2.75, y: 5.6, len: 3.4, up: 0.32, ribbons: 3 },
  ];
  const ribbonColors = [0xbf6f4c, 0xd6a85f, 0xe7dcc0, 0x9d5b45, 0xc08a52];
  const ribbonMats = ribbonColors.map(
    (color) => new THREE.MeshStandardMaterial({
      color,
      normalMap: textures.fabricNormal,
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughness: 0.9,
      side: THREE.DoubleSide,
    }),
  );
  const boughAnchors = [];
  for (const boughSpec of ribbonBoughs) {
    const bough = addBough(boughSpec, 0.1, 0.4);
    boughAnchors.push(bough);
    for (let i = 0; i < boughSpec.ribbons; i++) {
      const t = 0.42 + (i / Math.max(1, boughSpec.ribbons - 1)) * 0.5;
      const x = bough.baseX + bough.dirX * bough.reach * t;
      const z = bough.baseZ + bough.dirZ * bough.reach * t;
      const y = bough.y + Math.sin(bough.up) * boughSpec.len * t;
      const pivot = new THREE.Group();
      pivot.position.set(x, y, z);
      pivot.rotation.y = Math.PI / 2 - boughSpec.angle;
      const height = 1.0 + rng() * 0.6;
      const ribbon = new THREE.Mesh(
        new THREE.PlaneGeometry(0.2 + rng() * 0.1, height, 1, 4),
        ribbonMats[i % ribbonMats.length],
      );
      ribbon.position.y = -height / 2;
      ribbon.castShadow = true;
      pivot.add(ribbon);
      root.add(pivot);
      state.ribbons.push({ group: pivot, phase: rng() * Math.PI * 2, speed: 1.1 + rng() * 0.7 });
    }
  }

  // Two lanterns hang from the ribbon boughs.
  const addHangingLantern = (bough, t, phase) => {
    const x = bough.baseX + bough.dirX * bough.reach * t;
    const z = bough.baseZ + bough.dirZ * bough.reach * t;
    const top = bough.y + Math.sin(bough.up) * (bough.reach / Math.max(0.001, Math.cos(bough.up))) * t;
    const g = new THREE.Group();
    g.position.set(x, top, z);
    root.add(g);

    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.8, 6), ironMat);
    chain.position.y = -0.4;
    g.add(chain);
    const topCap = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.18, 6), ironMat);
    topCap.position.y = -0.82;
    g.add(topCap);
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.15, 0.42, 6), materials.windowPaneLit);
    glass.position.y = -1.08;
    g.add(glass);
    const bottomCap = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.14, 0.08, 6), ironMat);
    bottomCap.position.y = -1.33;
    g.add(bottomCap);

    const haloMat = new THREE.SpriteMaterial({
      map: textures.glow,
      color: 0xffc47c,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const halo = new THREE.Sprite(haloMat);
    halo.scale.set(2.2, 2.2, 1);
    halo.position.y = -1.06;
    g.add(halo);

    const light = new THREE.PointLight(0xffb066, 6.0, 15, 2);
    light.position.y = -1.06;
    g.add(light);
    state.lights.push({ light, base: 6.0, halo, haloBase: 0.3, phase });
  };
  addHangingLantern(boughAnchors[0], 0.55, 0.9);
  addHangingLantern(boughAnchors[1], 0.7, 3.2);

  // A bark portal proud of the trunk, with a recessed dark door.
  const doorShape = new THREE.Shape();
  doorShape.moveTo(-0.8, 0.05);
  doorShape.lineTo(-0.8, 1.55);
  doorShape.quadraticCurveTo(0, 3.0, 0.8, 1.55);
  doorShape.lineTo(0.8, 0.05);
  doorShape.closePath();

  const portalShape = new THREE.Shape();
  portalShape.moveTo(-1.35, -0.25);
  portalShape.lineTo(-1.35, 2.0);
  portalShape.quadraticCurveTo(0, 4.0, 1.35, 2.0);
  portalShape.lineTo(1.35, -0.25);
  portalShape.closePath();
  portalShape.holes.push(doorShape);

  const portalGeo = new THREE.ExtrudeGeometry(portalShape, {
    depth: 0.8,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 2,
    curveSegments: 14,
  });
  portalGeo.rotateY(Math.PI / 2);
  portalGeo.translate(cx + 1.75, 0.02, cz);
  const portal = new THREE.Mesh(portalGeo, barkMat);
  portal.castShadow = true;
  portal.receiveShadow = true;
  root.add(portal);

  const doorGeo = new THREE.ExtrudeGeometry(doorShape, {
    depth: 0.06,
    bevelEnabled: false,
    curveSegments: 10,
  });
  doorGeo.rotateY(Math.PI / 2);
  doorGeo.translate(cx + 2.35, 0.02, cz);
  const door = new THREE.Mesh(
    doorGeo,
    new THREE.MeshStandardMaterial({
      color: 0x17100b,
      roughness: 0.95,
      emissive: 0xff8a38,
      emissiveIntensity: 0.08,
    }),
  );
  door.castShadow = true;
  root.add(door);

  const doorIron = new THREE.Mesh(
    mergeSafe([
      new THREE.BoxGeometry(0.05, 0.1, 1.42).translate(cx + 2.43, 0.82, cz),
      new THREE.TorusGeometry(0.09, 0.02, 5, 12)
        .rotateY(Math.PI / 2)
        .translate(cx + 2.44, 1.28, cz + 0.34),
    ]),
    ironMat,
  );
  doorIron.castShadow = true;
  root.add(doorIron);

  // Rune marks on the portal face, flanking the doorway.
  const runeParts = [];
  for (let i = 0; i < 5; i++) {
    const above = i === 4;
    const side = i % 2 === 0 ? -1 : 1;
    const y = above ? 3.4 : 1.55 + Math.floor(i / 2) * 0.6;
    const z = above ? 0 : side * (0.88 + Math.floor(i / 2) * 0.12);
    const rune = new THREE.BoxGeometry(0.06, 0.32 + (i % 2) * 0.16, 0.08);
    rune.translate(cx + 2.57, y, cz + z);
    runeParts.push(rune);
  }
  const runes = new THREE.Mesh(
    mergeSafe(runeParts),
    new THREE.MeshBasicMaterial({ color: 0xffb46a }),
  );
  root.add(runes);

  // A ring of luminous mushrooms around the roots.
  const stemParts = [];
  const capParts = [];
  for (let i = 0; i < 24; i++) {
    const a = rng() * Math.PI * 2;
    const r = 2.8 + rng() * 1.9;
    const x = cx + Math.cos(a) * r;
    const z = cz + Math.sin(a) * r;
    const h = 0.14 + rng() * 0.22;
    const stem = new THREE.CylinderGeometry(0.035, 0.06, h, 5);
    stem.translate(x, h / 2, z);
    stemParts.push(stem);
    const capRadius = 0.1 + rng() * 0.1;
    const cap = new THREE.SphereGeometry(capRadius, 7, 4);
    cap.scale(1, 0.55, 1);
    cap.translate(x, h, z);
    capParts.push(cap);
  }
  const stems = new THREE.Mesh(
    mergeSafe(stemParts),
    new THREE.MeshStandardMaterial({ color: 0xdad2bc, roughness: 0.9 }),
  );
  stems.receiveShadow = true;
  root.add(stems);
  const capsMat = new THREE.MeshStandardMaterial({
    color: 0xa9d9b6,
    roughness: 0.55,
    emissive: 0x6dffab,
    emissiveIntensity: 0.2,
  });
  state.mushroomMat = capsMat;
  const caps = new THREE.Mesh(mergeSafe(capParts), capsMat);
  root.add(caps);

  const bark = new THREE.Mesh(mergeSafe(barkParts), barkMat);
  bark.castShadow = true;
  bark.receiveShadow = true;
  root.add(bark);

  if (mossParts.length) {
    const moss = new THREE.Mesh(mergeSafe(mossParts), mossMat);
    moss.castShadow = true;
    moss.receiveShadow = true;
    root.add(moss);
  }

  const canopy = new THREE.Mesh(mergeSafe(canopyParts), canopyMat);
  canopy.castShadow = true;
  canopy.receiveShadow = true;
  root.add(canopy);

  if (accentParts.length) {
    const accent = new THREE.Mesh(mergeSafe(accentParts), canopyAccentMat);
    accent.castShadow = true;
    accent.receiveShadow = true;
    root.add(accent);
  }

  if (goldParts.length) {
    const gold = new THREE.Mesh(mergeSafe(goldParts), canopyGoldMat);
    gold.castShadow = true;
    gold.receiveShadow = true;
    root.add(gold);
  }
}

/* ------------------------------------------------------------------ */
/* Silverfall                                                          */
/* ------------------------------------------------------------------ */

const FALL = {
  x: 118,
  z: -176,
  top: 25,
  lipZ: -160.5,
  poolZ: -151,
};

function addSilverfall(root, materials, textures, colliders, rng, state) {
  const rockMat = materials.rock;
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: 0x2f6f71,
    normalMap: textures.rockNormal,
    normalScale: new THREE.Vector2(0.14, 0.14),
    roughness: 0.05,
    metalness: 0.1,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.9,
    transparent: true,
    opacity: 0.92,
  });

  // Sculpted stratified granite cliff amphitheater
  const backZ = FALL.z - 4.5;
  const rocks = [];
  const cliffMasses = [
    { x: -18, y: 6.0, z: -2.5, r: 9.2, sx: 1.35, sy: 1.0, sz: 1.0 },
    { x: -8, y: 7.5, z: -0.5, r: 9.8, sx: 1.25, sy: 1.25, sz: 1.0 },
    { x: 0, y: 9.0, z: 0.0, r: 10.8, sx: 1.3, sy: 1.45, sz: 0.96 },
    { x: 9, y: 8.0, z: -0.4, r: 9.6, sx: 1.25, sy: 1.35, sz: 1.02 },
    { x: 18, y: 6.5, z: -2.2, r: 9.0, sx: 1.3, sy: 1.05, sz: 1.0 },
    { x: -13, y: 17.0, z: -3.8, r: 8.4, sx: 1.5, sy: 1.0, sz: 0.9 },
    { x: 0, y: 20.0, z: -4.8, r: 9.6, sx: 1.5, sy: 0.95, sz: 0.9 },
    { x: 13, y: 17.5, z: -3.6, r: 8.6, sx: 1.45, sy: 1.0, sz: 0.92 },
    { x: -16, y: 10.0, z: -10.0, r: 9.0, sx: 1.5, sy: 1.1, sz: 0.9 },
    { x: 16, y: 10.5, z: -10.5, r: 9.2, sx: 1.5, sy: 1.15, sz: 0.9 },
  ];
  for (let m = 0; m < cliffMasses.length; m++) {
    const mass = cliffMasses[m];
    const rock = makeSculptedRock(mass.r, 2, 1.3 + m * 1.9, {
      scaleX: mass.sx,
      scaleY: mass.sy,
      scaleZ: mass.sz,
      flattenBottom: false,
      mossTop: true,
      uvScale: 0.14,
    });
    rock.rotateY(rng() * Math.PI);
    rock.translate(
      FALL.x + mass.x + (rng() - 0.5) * 2.5,
      mass.y,
      backZ + mass.z + (rng() - 0.5) * 1.6,
    );
    rocks.push(rock);
  }

  // Sculpted wet rock curtain directly behind the water sheet.
  const wetWall = makeSculptedRock(13.5, 2, 11.4, {
    scaleX: 0.92,
    scaleY: 1.25,
    scaleZ: 0.36,
    flattenBottom: false,
    mossTop: false,
    uvScale: 0.16,
    baseHex: 0x56544d,
    highHex: 0x767267,
  });
  wetWall.rotateY(0.2);
  wetWall.translate(FALL.x, 13.0, FALL.z + 9.5);
  rocks.push(wetWall);

  // Stratified ledge around the top of the falls + crown stones
  const lipShelf = makeSculptedRock(4.2, 2, 7.1, {
    scaleX: 1.85,
    scaleY: 0.24,
    scaleZ: 0.65,
    flattenBottom: false,
    mossTop: true,
    uvScale: 0.2,
  });
  lipShelf.rotateY(0.03);
  lipShelf.translate(FALL.x, FALL.top - 0.15, FALL.lipZ - 3.1);
  rocks.push(lipShelf);
  for (const side of [-1, 1]) {
    const crown = makeSculptedRock(2.8, 2, 9.2 + side, {
      scaleX: 1.5,
      scaleY: 0.8,
      scaleZ: 1.0,
      mossTop: true,
      uvScale: 0.22,
    });
    crown.translate(FALL.x + side * 7.1, FALL.top + 0.4, FALL.lipZ - 4.2);
    rocks.push(crown);
  }

  // Headland buttresses
  let hIdx = 0;
  for (const [ox, oy, oz, r, sx, sy, sz] of [
    [-20, 12.0, -8.4, 12.5, 1.1, 1.25, 0.5],
    [20, 11.6, -8.2, 12.5, 1.1, 1.2, 0.5],
    [0, 12.2, -12.0, 14, 1.3, 1.2, 0.35],
    [-6, FALL.top + 1.4, -9.4, 8.5, 1.5, 0.65, 0.55],
    [8, FALL.top + 1.0, -9.0, 7, 1.5, 0.6, 0.55],
  ]) {
    const headland = makeSculptedRock(r, 2, 21.3 + hIdx++ * 1.7, {
      scaleX: sx,
      scaleY: sy,
      scaleZ: sz,
      flattenBottom: false,
      mossTop: true,
      uvScale: 0.14,
    });
    headland.translate(FALL.x + ox, oy, FALL.lipZ + oz);
    rocks.push(headland);
  }

  const cliff = new THREE.Mesh(mergeSafe(rocks), rockMat);
  cliff.castShadow = true;
  cliff.receiveShadow = true;
  root.add(cliff);

  // Water ribbon, pool and the stream that continues to the river.
  const fallUniforms = {
    uTime: { value: 0 },
    uNight: { value: 0 },
    uTint: { value: new THREE.Color(0xdaf3ef) },
  };
  const fallMat = new THREE.ShaderMaterial({
    uniforms: fallUniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform float uTime;
      uniform float uNight;
      uniform vec3 uTint;
      varying vec2 vUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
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

      void main() {
        float x = vUv.x;
        float y = vUv.y;
        float t = uTime;

        // Two scales of vertical noise read as falling threads of water.
        float columns = noise(vec2(x * 16.0, y * 2.2 - t * 0.55));
        float fine = noise(vec2(x * 58.0, y * 9.0 - t * 1.7));
        float veil = columns * 0.68 + fine * 0.32;
        float thread = smoothstep(0.34, 0.8, veil);

        // A faint horizontal shimmer breaks up the streaks without aliasing.
        float ripple = 0.5 + 0.5 * sin(x * 34.0 + sin(y * 7.0 - t * 1.1) * 2.2);
        thread = mix(thread, thread * (0.72 + ripple * 0.28), 0.16);

        // Foam gathers at the lip and boils at the plunge pool.
        float baseFoam = smoothstep(0.24, 0.02, y) * (0.5 + 0.5 * noise(vec2(x * 9.0, t * 1.4)));
        float lipFoam = smoothstep(0.9, 1.0, y) * 0.38;

        vec3 deep = vec3(0.17, 0.33, 0.36);
        vec3 froth = vec3(0.9, 0.97, 0.98) * (1.0 - 0.22 * uNight);
        vec3 color = mix(deep, froth, clamp(thread * 0.82 + baseFoam * 0.55 + lipFoam, 0.0, 1.0));
        color = mix(color, uTint, 0.14);

        float edge = smoothstep(0.0, 0.14, x) * smoothstep(1.0, 0.86, x);
        float alpha = edge * (0.24 + thread * 0.52 + baseFoam * 0.3);
        gl_FragColor = vec4(color, alpha);
      }
    `,
  });
  state.water = { uniforms: fallUniforms };

  const fall = new THREE.Mesh(new THREE.PlaneGeometry(7.8, FALL.top + 0.5, 12, 18), fallMat);
  fall.position.set(FALL.x, (FALL.top + 0.5) / 2, FALL.lipZ + 0.15);
  fall.renderOrder = 2;
  root.add(fall);

  const lip = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.5, 3.2), waterMat);
  lip.position.set(FALL.x, FALL.top - 0.1, FALL.lipZ - 1.9);
  root.add(lip);

  const pool = new THREE.Mesh(new THREE.CircleGeometry(10.6, 36), waterMat);
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(FALL.x, 0.1, FALL.poolZ);
  pool.receiveShadow = true;
  root.add(pool);

  const foam = new THREE.Mesh(
    new THREE.PlaneGeometry(16, 9),
    new THREE.MeshBasicMaterial({
      map: textures.glow,
      color: 0xdff5ef,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  foam.rotation.x = -Math.PI / 2;
  foam.position.set(FALL.x, 0.13, FALL.lipZ + 1.6);
  root.add(foam);

  const streamPoints = [
    new THREE.Vector3(FALL.x, 0, FALL.poolZ + 2.4),
    new THREE.Vector3(FALL.x + 2.5, 0, -141),
    new THREE.Vector3(FALL.x + 1.2, 0, -132),
    new THREE.Vector3(FALL.x - 2.0, 0, -124),
    new THREE.Vector3(FALL.x - 1.0, 0, RIVER_Z),
  ];
  const stream = new THREE.Mesh(
    ribbonGeometry(streamPoints.map((p) => ({ x: p.x, z: p.z })), 2.5, 0.055, 10),
    waterMat,
  );
  stream.renderOrder = 1;
  root.add(stream);

  // Loose boulders in the pool and along the banks.
  const shore = [];
  for (let i = 0; i < 24; i++) {
    const a = rng() * Math.PI * 2;
    const r = 8 + rng() * 8;
    const boulder = makeSculptedRock(0.7 + rng() * 2.1, 2, 3.1 + i * 1.4, {
      scaleX: 1.2,
      scaleY: 0.6 + rng() * 0.48,
      scaleZ: 1.0,
      mossTop: true,
      uvScale: 0.25,
    });
    boulder.rotateY(rng() * Math.PI);
    boulder.translate(
      FALL.x + Math.cos(a) * r,
      0.15 + rng() * 0.4,
      FALL.poolZ + Math.sin(a) * r * 0.8,
    );
    shore.push(boulder);
  }
  const shoreMesh = new THREE.Mesh(mergeSafe(shore), rockMat);
  shoreMesh.castShadow = true;
  shoreMesh.receiveShadow = true;
  root.add(shoreMesh);

  // A weathered timber footbridge crosses the outflow.
  addFootbridge(root, materials, FALL.x + 1.4, -130.5);

  // Pines climb the shoulders of the falls and crown the crag.
  const trees = [];
  for (let i = 0; i < 42; i++) {
    const side = rng() < 0.5 ? -1 : 1;
    const x = FALL.x + side * (13 + rng() * 22);
    const z = FALL.z + 2 + (rng() - 0.5) * 44;
    if (rng() < 0.25) continue;
    trees.push({ x, z, s: 0.9 + rng() * 0.75, ry: rng() * Math.PI * 2 });
  }
  for (let i = 0; i < 13; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    trees.push({
      x: FALL.x + side * (4.5 + rng() * 12),
      y: FALL.top + 4.4 + rng() * 2.4,
      z: FALL.lipZ - 7 - rng() * 9,
      s: 0.55 + rng() * 0.5,
      ry: rng() * Math.PI * 2,
    });
  }
  addPineInstances(root, materials, trees, rng, state.wind);

  // Mist curls at the plunge pool and catches the light.
  for (let i = 0; i < 7; i++) {
    const mat = new THREE.SpriteMaterial({
      map: textures.glow,
      color: 0xdff8f4,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mist = new THREE.Sprite(mat);
    const scale = 7 + rng() * 7;
    mist.scale.set(scale, scale * 0.55, 1);
    mist.position.set(
      FALL.x + (rng() - 0.5) * 10,
      1.5 + rng() * 5.5,
      FALL.lipZ + 2.4 + rng() * 4,
    );
    root.add(mist);
    state.mists.push({
      sprite: mist,
      material: mat,
      base: 0.09 + rng() * 0.08,
      amp: 0.035,
      speed: 0.5 + rng() * 0.5,
      phase: rng() * Math.PI * 2,
      baseScale: scale,
    });
  }

  // A standing lantern marks the safe path around the pool.
  addWaterfallLantern(root, materials, textures, FALL.x - 13.5, FALL.poolZ + 5, state);

  addPoolTerrace(root, materials, textures);
  addSilverfallGrotto(root, materials, textures, colliders);

  if (colliders) {
    colliders.circles.push({ x: FALL.x, z: FALL.poolZ, r: 8.4 });
  }
}

function addPoolTerrace(root, materials, textures) {
  const rim = new THREE.Mesh(
    new THREE.RingGeometry(8.45, 11.9, 48),
    new THREE.MeshStandardMaterial({
      map: textures.paving,
      normalMap: textures.pavingNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: textures.pavingRough,
      color: 0xb7aa92,
      roughness: 0.92,
      side: THREE.DoubleSide,
    }),
  );
  rim.rotation.x = -Math.PI / 2;
  rim.position.set(FALL.x, 0.17, FALL.poolZ);
  rim.receiveShadow = true;
  root.add(rim);

  // A ring of flat coping stones gives the terrace a deliberate edge.
  const stones = [];
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const stone = new THREE.BoxGeometry(2.5, 0.16, 0.7);
    stone.rotateY(-a + Math.PI / 2);
    stone.translate(
      FALL.x + Math.cos(a) * 10.1,
      0.28,
      FALL.poolZ + Math.sin(a) * 10.1,
    );
    stones.push(stone);
  }
  const coping = new THREE.Mesh(mergeSafe(stones), materials.stoneBase);
  coping.receiveShadow = true;
  root.add(coping);
}

function addSilverfallGrotto(root, materials, textures, colliders) {
  const x = 103;
  const z = -161.2;
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  root.add(group);

  const stoneParts = [];
  const addStone = (sx, sy, sz, px, py, pz) => {
    const stone = new THREE.BoxGeometry(sx, sy, sz);
    stone.translate(px, py, pz);
    stoneParts.push(stone);
  };

  // A rocky knoll with a squared cave mouth facing the pool.
  addStone(3.0, 4.8, 2.2, -2.8, 2.4, -0.4);
  addStone(3.0, 4.8, 2.2, 2.8, 2.4, -0.4);
  addStone(8.5, 1.5, 2.2, 0, 4.7, -0.4);
  addStone(3.0, 3.8, 8.8, -2.8, 1.9, -5.2);
  addStone(3.0, 3.8, 8.8, 2.8, 1.9, -5.2);
  addStone(8.4, 1.1, 8.8, 0, 3.9, -5.2);
  addStone(3.2, 3.9, 1.0, 0, 1.95, -9.4);
  const shell = new THREE.Mesh(mergeSafe(stoneParts), materials.castleStone ?? materials.stoneBase);
  shell.castShadow = true;
  shell.receiveShadow = true;
  group.add(shell);

  // Sculpted boulders soften the squared cave into the Silverfall cliff.
  const boulders = [];
  let gbIdx = 0;
  for (const [bx, by, bz, r] of [
    [-4.2, 1.2, 1.2, 2.4],
    [4.4, 1.4, 1.1, 2.2],
    [-4.6, 3.6, -2.6, 2.6],
    [4.7, 3.5, -2.4, 2.4],
    [0, 5.4, -2.8, 3.1],
  ]) {
    const boulder = makeSculptedRock(r, 2, 4.2 + gbIdx++ * 1.9, {
      scaleX: 1.15,
      scaleY: 0.9,
      scaleZ: 1.0,
      mossTop: true,
      uvScale: 0.25,
    });
    boulder.translate(bx, by, bz + 0.4);
    boulders.push(boulder);
  }
  const rocks = new THREE.Mesh(mergeSafe(boulders), materials.rock);
  rocks.castShadow = true;
  rocks.receiveShadow = true;
  group.add(rocks);

  // The dark mouth, a flagged floor and a rune-lit back wall.
  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(3.9, 0.16, 8.6),
    new THREE.MeshStandardMaterial({
      map: textures.paving,
      normalMap: textures.pavingNormal,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughnessMap: textures.pavingRough,
      color: 0xb7aa92,
      roughness: 0.92,
    }),
  );
  floor.position.set(0, 0.08, -5.0);
  floor.receiveShadow = true;
  group.add(floor);

  const dark = new THREE.Mesh(
    new THREE.PlaneGeometry(3.4, 3.5),
    new THREE.MeshBasicMaterial({ color: 0x171310 }),
  );
  dark.position.set(0, 1.75, -9.32);
  group.add(dark);

  const crystalMat = new THREE.MeshPhysicalMaterial({
    color: 0x9fd8e6,
    emissive: 0x4fa8c8,
    emissiveIntensity: 1.45,
    roughness: 0.1,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.8,
  });
  const crystals = [];
  for (let i = 0; i < 7; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const crystal = new THREE.OctahedronGeometry(0.22 + (i % 3) * 0.08, 0);
    crystal.scale(0.7, 2.2 + (i % 2) * 0.8, 0.7);
    crystal.rotateZ(side * 0.32);
    crystal.translate(
      side * (1.0 + (i % 3) * 0.36),
      0.5 + (i % 2) * 0.55,
      -8.7 + (i % 3) * 0.4,
    );
    crystals.push(crystal);
  }
  const gems = new THREE.Mesh(mergeSafe(crystals), crystalMat);
  group.add(gems);

  const light = new THREE.PointLight(0x8fd8ef, 4.2, 12, 2);
  light.position.set(0, 1.8, -7.4);
  group.add(light);

  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: textures.glow,
      color: 0x8fd8ef,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  halo.position.set(0, 1.8, -8.2);
  halo.scale.setScalar(4.4);
  group.add(halo);

  // Rune-lit step at the threshold.
  const threshold = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 0.12, 0.5),
    new THREE.MeshBasicMaterial({ color: 0x8fd8ef, transparent: true, opacity: 0.55 }),
  );
  threshold.position.set(0, 0.2, 0.1);
  group.add(threshold);

  if (colliders) {
    const box = (px, pz, hw, hd) =>
      colliders.boxes.push({
        x: x + px,
        z: z + pz,
        hw,
        hd,
        minY: 0,
        maxY: 5.2,
      });
    box(-2.8, -0.4, 1.5, 1.1);
    box(2.8, -0.4, 1.5, 1.1);
    box(-2.8, -5.2, 1.5, 4.4);
    box(2.8, -5.2, 1.5, 4.4);
    box(0, -9.4, 4.1, 0.55);
    colliders.boxes.push({
      x,
      z: z + 0.4,
      hw: 4.6,
      hd: 1.1,
      minY: 4.1,
      maxY: 5.2,
    });
  }
}

const RIVER_Z = -118.4;

function addFootbridge(root, materials, x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  root.add(g);
  const planks = [];
  for (let i = 0; i < 13; i++) {
    const plank = new THREE.BoxGeometry(0.58, 0.12, 3.4);
    plank.translate(-3.6 + i * 0.58, 0.72 + Math.sin((i / 12) * Math.PI) * 0.2, 0);
    planks.push(plank);
  }
  const deck = new THREE.Mesh(mergeSafe(planks), materials.wood);
  deck.castShadow = true;
  deck.receiveShadow = true;
  g.add(deck);

  const rails = [];
  for (const side of [-1, 1]) {
    const rail = new THREE.BoxGeometry(7.5, 0.09, 0.09);
    rail.translate(0, 1.42, side * 1.55);
    rails.push(rail);
    for (let i = 0; i < 5; i++) {
      const post = new THREE.BoxGeometry(0.09, 0.8, 0.09);
      post.translate(-3.3 + i * 1.65, 1.05, side * 1.55);
      rails.push(post);
    }
  }
  const railMesh = new THREE.Mesh(mergeSafe(rails), materials.iron);
  g.add(railMesh);
}

function addWaterfallLantern(root, materials, textures, x, z, state) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  root.add(g);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.12, 3.3, 10), materials.iron);
  post.position.y = 1.65;
  post.castShadow = true;
  g.add(post);
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.15, 0.44, 6), materials.windowPaneLit);
  glass.position.y = 3.33;
  g.add(glass);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.22, 6), materials.iron);
  cap.position.y = 3.64;
  g.add(cap);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.15, 0.08, 6), materials.iron);
  base.position.y = 3.08;
  g.add(base);
  const haloMat = new THREE.SpriteMaterial({
    map: textures.glow,
    color: 0xffc27d,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.scale.set(3.2, 3.2, 1);
  halo.position.y = 3.35;
  g.add(halo);
  const light = new THREE.PointLight(0xffb56c, 5.2, 16, 2);
  light.position.y = 3.2;
  g.add(light);
  state.lights.push({ light, base: 5.2, halo, haloBase: 0.3, phase: 0.6 });
}

/* ------------------------------------------------------------------ */
/* Wall guard                                                          */
/* ------------------------------------------------------------------ */

function addWallGuard(root, materials, textures, rng, state) {
  const post = { x: 62, z: 120.34, y: 7.05 };
  const g = new THREE.Group();
  g.position.set(post.x, post.y, post.z);
  g.rotation.y = 0.4;
  root.add(g);

  const cloakMat = new THREE.MeshStandardMaterial({
    color: 0x382f27,
    normalMap: textures.fabricNormal,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughness: 0.92,
    side: THREE.DoubleSide,
  });
  const armorMat = new THREE.MeshStandardMaterial({
    color: 0x6c6e72,
    normalMap: textures.rockNormal,
    normalScale: new THREE.Vector2(0.22, 0.22),
    roughness: 0.36,
    metalness: 0.78,
  });
  const cloak = new THREE.Mesh(new THREE.ConeGeometry(0.46, 1.55, 16, 1, true), cloakMat);
  cloak.scale.set(1, 1, 0.8);
  cloak.position.y = 0.82;
  cloak.castShadow = true;
  g.add(cloak);

  const armor = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.21, 0.6, 14), armorMat);
  armor.scale.set(1.06, 1, 0.74);
  armor.position.y = 1.48;
  armor.castShadow = true;
  g.add(armor);

  const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.27, 14, 10), armorMat);
  shoulders.scale.set(1.22, 0.65, 0.9);
  shoulders.position.y = 1.82;
  g.add(shoulders);

  const hood = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 10), cloakMat);
  hood.scale.set(1, 1.12, 1.2);
  hood.position.set(0, 2.0, 0.02);
  g.add(hood);

  const spear = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 3.2, 8), materials.wood);
  spear.position.set(0.42, 1.65, 0.05);
  g.add(spear);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.52, 6), materials.iron);
  tip.position.set(0.42, 3.43, 0.05);
  g.add(tip);

  const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.08, 18), armorMat);
  shield.rotation.z = Math.PI / 2;
  shield.position.set(-0.42, 1.35, 0.1);
  shield.castShadow = true;
  g.add(shield);
  const shieldRim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.03, 8, 22), materials.gold);
  shieldRim.rotation.y = Math.PI / 2;
  shieldRim.position.set(-0.43, 1.35, 0.1);
  g.add(shieldRim);
  const boss = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8), materials.gold);
  boss.position.set(-0.49, 1.35, 0.1);
  g.add(boss);

  // A second sentry further along the gate walk.
  const g2 = g.clone(true);
  g2.position.set(68.0, 7.05, 120.2);
  g2.rotation.y = -0.3;
  g2.scale.setScalar(0.96);
  root.add(g2);

  // Lathed iron tripod brazier on the gate walk.
  const brazier = new THREE.Group();
  brazier.position.set(64.9, 7.0, 119.7);
  root.add(brazier);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.068, 1.15, 8), materials.iron);
    leg.position.set(Math.cos(a) * 0.34, 0.52, Math.sin(a) * 0.34);
    leg.rotation.z = Math.cos(a) * 0.22;
    leg.rotation.x = -Math.sin(a) * 0.22;
    brazier.add(leg);
  }
  const bowlProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.28, 0.02),
    new THREE.Vector2(0.48, 0.18),
    new THREE.Vector2(0.64, 0.38),
    new THREE.Vector2(0.56, 0.38),
    new THREE.Vector2(0.42, 0.2),
    new THREE.Vector2(0.0, 0.12),
  ];
  const bowl = new THREE.Mesh(new THREE.LatheGeometry(bowlProfile, 18), materials.iron);
  bowl.position.y = 0.96;
  bowl.castShadow = true;
  brazier.add(bowl);
  const coals = new THREE.Mesh(
    new THREE.SphereGeometry(0.46, 12, 8),
    new THREE.MeshBasicMaterial({ color: 0xff8a3c }),
  );
  coals.scale.set(1, 0.3, 1);
  coals.position.y = 1.24;
  brazier.add(coals);

  const haloMat = new THREE.SpriteMaterial({
    map: textures.glow,
    color: 0xffa04f,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.scale.set(4.4, 4.4, 1);
  halo.position.y = 1.6;
  brazier.add(halo);
  const light = new THREE.PointLight(0xff8a45, 9.5, 20, 2);
  light.position.y = 1.8;
  brazier.add(light);
  state.lights.push({ light, base: 9.5, halo, haloBase: 0.42, phase: 2.4 });

  // Warm pools under the twin lanterns of the south gates.
  for (const x of [-15.5, 15.5]) {
    const gateLight = new THREE.PointLight(0xffb066, 5.4, 20, 2);
    gateLight.position.set(x - 2.2, 6.4, 123.4);
    root.add(gateLight);
    state.lights.push({ light: gateLight, base: 5.4, phase: x > 0 ? 1.1 : 3.3 });
    const gateLightB = new THREE.PointLight(0xffb066, 5.4, 20, 2);
    gateLightB.position.set(x + 2.2, 6.4, 123.4);
    root.add(gateLightB);
    state.lights.push({ light: gateLightB, base: 5.4, phase: x > 0 ? 2.2 : 4.1 });
  }

  // Long banners hung down the outer wall face, flanking the gate.
  const cloth = new THREE.MeshStandardMaterial({
    color: 0x772b24,
    roughness: 0.95,
    side: THREE.DoubleSide,
  });
  for (const [x, y] of [[3.2, 4.1], [27.8, 4.1], [58.4, 4.1], [65.6, 4.1]]) {
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 5.2, 4, 10), cloth);
    banner.position.set(x, y, 121.42);
    root.add(banner);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.3, 6), materials.iron);
    rod.rotation.z = Math.PI / 2;
    rod.position.set(x, y + 2.7, 121.44);
    root.add(rod);
  }

  // A couple of extra spears leaning against the merlons.
  for (const [x, z] of [[69.4, 119.4], [55.2, 119.9]]) {
    const lean = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 2.9, 5), materials.wood);
    lean.position.set(x, 8.4, z);
    lean.rotation.z = 0.18;
    root.add(lean);
  }
}

/* ------------------------------------------------------------------ */
/* Shared forest geometry                                              */
/* ------------------------------------------------------------------ */

const FOLIAGE_UP = new THREE.Vector3(0, 1, 0);

/** Nudge blade normals skyward so thin foliage catches ambient light. */
function liftFoliageNormals(geometry, amount) {
  const normal = geometry.attributes.normal;
  const n = new THREE.Vector3();
  for (let i = 0; i < normal.count; i++) {
    n.fromBufferAttribute(normal, i).lerp(FOLIAGE_UP, amount).normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  normal.needsUpdate = true;
}

/** A radial rosette of tapered, arching fronds. */
function createFernGeometry(rng) {
  const parts = [];
  const fronds = 9 + Math.floor(rng() * 3);
  for (let f = 0; f < fronds; f++) {
    const angle = (f / fronds) * Math.PI * 2 + rng() * 0.4;
    const length = 0.58 + rng() * 0.34;
    const arc = 0.55 + rng() * 0.35;
    const stations = 4;
    const positions = [];
    const uvs = [];
    const indices = [];
    for (let s = 0; s <= stations; s++) {
      const t = s / stations;
      const z = t * length;
      const y = 0.03 + Math.sin(t * Math.PI * 0.82) * arc * length;
      const w = Math.sin(t * Math.PI) * 0.16 * length + 0.014;
      positions.push(-w, y, z, w, y, z);
      uvs.push(0, t, 1, t);
      if (s < stations) {
        const k = s * 2;
        indices.push(k, k + 1, k + 3, k, k + 3, k + 2);
      }
    }
    const blade = new THREE.BufferGeometry();
    blade.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    blade.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    blade.setIndex(indices);
    blade.computeVertexNormals();
    blade.rotateY(angle);
    parts.push(blade);
  }
  const geometry = mergeSafe(parts);
  liftFoliageNormals(geometry, 0.5);
  return geometry;
}

/** A small fan of tapered blades for ground cover. */
function createGrassGeometry(rng) {
  const parts = [];
  const blades = 6 + Math.floor(rng() * 4);
  for (let b = 0; b < blades; b++) {
    const angle = rng() * Math.PI * 2;
    const radius = rng() * 0.1;
    const length = 0.26 + rng() * 0.3;
    const lean = 0.08 + rng() * 0.22;
    const width = 0.018 + rng() * 0.018;
    const bx = Math.cos(angle) * radius;
    const bz = Math.sin(angle) * radius;
    const px = -Math.sin(angle) * width;
    const pz = Math.cos(angle) * width;
    const blade = new THREE.BufferGeometry();
    blade.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [
          bx - px, 0, bz - pz,
          bx + px, 0, bz + pz,
          bx + Math.cos(angle) * lean, length, bz + Math.sin(angle) * lean,
        ],
        3,
      ),
    );
    blade.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2));
    blade.computeVertexNormals();
    parts.push(blade);
  }
  const geometry = mergeSafe(parts);
  liftFoliageNormals(geometry, 0.62);
  return geometry;
}

function addClumpMesh(root, material, geometry, items, tints, castShadow, receiveShadow) {
  if (!items.length) return;
  const mesh = new THREE.InstancedMesh(geometry, material, items.length);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    dummy.position.set(item.x, item.y ?? 0.02, item.z);
    dummy.rotation.set(0, item.ry, 0);
    dummy.scale.set(item.s, item.sy ?? item.s, item.s);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, color.setHex(tints[i % tints.length]));
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  mesh.frustumCulled = false;
  root.add(mesh);
}

const TREE_PRESETS = {};

function makeOrganicFoliageBlob(radius, sx, sy, sz, seed, tx, ty, tz, detail = 2) {
  const geo = new THREE.IcosahedronGeometry(radius, detail);
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const a = Math.atan2(v.z, v.x);
    const lobe = 1 + 0.14 * Math.sin(a * 5 + seed) * Math.cos(v.y * 2.6 + seed * 0.7);
    v.x *= sx * lobe;
    v.y *= sy * (1 + 0.08 * Math.sin(v.x * 2.1 - seed));
    v.z *= sz * lobe;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  geo.translate(tx, ty, tz);
  return geo;
}

function makePineBoughSkirt(radius, height, y, seed) {
  const geo = new THREE.IcosahedronGeometry(1.0, 2);
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const a = Math.atan2(v.z, v.x);
    // Taper upward like natural evergreen bough whorls with scalloped branch tips
    const t = THREE.MathUtils.clamp((v.y + 1.0) * 0.5, 0, 1);
    const radialTaper = Math.pow(1.0 - t * 0.85, 0.85);
    const whorl = 1 + 0.22 * Math.sin(a * 6 + seed) + 0.1 * Math.cos(a * 3 - seed * 1.4);
    v.x *= radius * radialTaper * whorl;
    v.z *= radius * radialTaper * whorl;
    v.y = (t - 0.35) * height - 0.12 * radialTaper * Math.sin(a * 6 + seed);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  geo.translate(0, y, 0);
  return geo;
}

function treePreset(kind) {
  if (TREE_PRESETS[kind]) return TREE_PRESETS[kind];

  let preset;
  if (kind === 'oak') {
    const trunkParts = [
      new THREE.CylinderGeometry(0.24, 0.52, 4.0, 10).translate(0, 2.0, 0),
      new THREE.CylinderGeometry(0.12, 0.22, 2.2, 8).rotateZ(0.55).translate(0.65, 3.8, 0.25),
      new THREE.CylinderGeometry(0.11, 0.2, 2.0, 8).rotateZ(-0.52).translate(-0.6, 3.7, -0.2),
    ];
    preset = {
      trunk: mergeSafe(trunkParts),
      leaves: mergeSafe([
        makeOrganicFoliageBlob(2.15, 1.15, 0.82, 1.1, 1.2, 0, 5.1, 0),
        makeOrganicFoliageBlob(1.65, 1.08, 0.86, 1.04, 2.7, 1.65, 4.5, 0.5),
        makeOrganicFoliageBlob(1.55, 1.04, 0.86, 1.12, 4.1, -1.5, 4.7, -0.4),
        makeOrganicFoliageBlob(1.45, 1.1, 0.84, 1.05, 5.5, 0.2, 3.95, -1.65),
        makeOrganicFoliageBlob(1.4, 1.05, 0.9, 1.05, 6.8, -0.4, 6.15, 1.05),
      ]),
      bark: 0x6b5139,
      tints: [0x5f7d45, 0x6f8a4d, 0x537343, 0x7d9257],
    };
  } else if (kind === 'birch') {
    const trunkParts = [
      new THREE.CylinderGeometry(0.11, 0.22, 5.4, 10).translate(0, 2.7, 0),
      new THREE.CylinderGeometry(0.06, 0.11, 2.0, 8).rotateZ(0.35).translate(0.35, 4.3, 0.15),
    ];
    preset = {
      trunk: mergeSafe(trunkParts),
      leaves: mergeSafe([
        makeOrganicFoliageBlob(1.32, 1.05, 0.88, 1.02, 1.8, 0, 5.5, 0),
        makeOrganicFoliageBlob(1.08, 1.04, 0.85, 1.0, 3.1, 0.95, 4.8, 0.4),
        makeOrganicFoliageBlob(1.0, 1.0, 0.86, 1.06, 4.6, -0.85, 5.0, -0.35),
        makeOrganicFoliageBlob(0.9, 1.0, 0.92, 1.0, 6.0, 0.2, 6.3, 0.25),
      ]),
      bark: 0xd9d2c1,
      tints: [0x8aa45f, 0x9ab06a, 0x7d9856, 0xa4b874],
    };
  } else {
    preset = {
      trunk: new THREE.CylinderGeometry(0.14, 0.30, 3.2, 10).translate(0, 1.6, 0),
      leaves: mergeSafe([
        makePineBoughSkirt(2.35, 3.6, 3.6, 0.8),
        makePineBoughSkirt(1.95, 3.3, 5.4, 2.3),
        makePineBoughSkirt(1.48, 3.0, 7.1, 4.1),
        makePineBoughSkirt(0.95, 2.5, 8.7, 5.7),
      ]),
      bark: 0x5a4532,
      tints: [0x4a6b3f, 0x5a7a48, 0x3f6039, 0x6b8553],
    };
  }

  TREE_PRESETS[kind] = preset;
  return preset;
}

function addPineInstances(root, materials, trees, rng, wind) {
  if (!trees.length) return;

  // Group by species so each can share one instanced trunk and canopy pair.
  const groups = { pine: [], oak: [], birch: [] };
  for (const tree of trees) (groups[tree.kind] ?? groups.pine).push(tree);

  const foliageMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.84,
    metalness: 0.0,
    flatShading: false,
  });
  if (wind) {
    applyWindSway(foliageMat, wind, {
      key: 'canopy',
      sway: 0.085,
      flutter: 0.04,
      speed: 1.0,
      baseY: 1.3,
      topY: 7.4,
    });
  }
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  for (const [kind, list] of Object.entries(groups)) {
    if (!list.length) continue;
    const preset = treePreset(kind);
    const barkMat =
      kind === 'pine'
        ? materials.trunk
        : new THREE.MeshStandardMaterial({
            map: kind === 'birch' ? null : materials.trunk.map,
            normalMap: materials.trunk.normalMap,
            normalScale: new THREE.Vector2(kind === 'birch' ? 0.65 : 1.1, kind === 'birch' ? 0.65 : 1.1),
            color: preset.bark,
            roughness: 0.94,
          });

    const trunks = new THREE.InstancedMesh(preset.trunk, barkMat, list.length);
    const leaves = new THREE.InstancedMesh(preset.leaves, foliageMat, list.length);
    trunks.castShadow = true;
    leaves.castShadow = true;
    leaves.receiveShadow = true;

    for (let i = 0; i < list.length; i++) {
      const tree = list[i];
      const tilt = tree.tilt || 0;
      dummy.position.set(tree.x, tree.y || 0, tree.z);
      dummy.rotation.set(tilt, tree.ry, tilt * 0.6);
      dummy.scale.set(tree.s, tree.s * (0.9 + rng() * 0.35), tree.s);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      leaves.setMatrixAt(i, dummy.matrix);
      leaves.setColorAt(i, tint.setHex(preset.tints[i % preset.tints.length]));
    }

    trunks.instanceMatrix.needsUpdate = true;
    leaves.instanceMatrix.needsUpdate = true;
    leaves.instanceColor.needsUpdate = true;
    trunks.frustumCulled = false;
    leaves.frustumCulled = false;
    root.add(trunks, leaves);
  }
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function ribbonGeometry(points, halfWidth, y, uvLength) {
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

function distanceToPolyline(x, z, points) {
  let best = Infinity;
  for (let i = 0; i < points.length - 1; i++) {
    const [x0, z0] = points[i];
    const [x1, z1] = points[i + 1];
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / len2));
    const px = x0 + dx * t;
    const pz = z0 + dz * t;
    best = Math.min(best, Math.hypot(x - px, z - pz));
  }
  return best;
}
