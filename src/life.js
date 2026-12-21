import * as THREE from 'three';
import { mulberry32 } from './util.js';

/**
 * Small living details for Crestfall: drifting petals by day, fireflies at
 * dusk, chimney smoke, circling birds and an optional rain shower. Everything
 * is procedural and cheap (points plus a few line meshes), so the city still
 * fits in a single draw-call budget.
 */
export function createLife(scene, textures) {
  const rng = mulberry32(0x11f3);
  const root = new THREE.Group();
  root.name = 'living-crestfall';
  scene.add(root);

  /* ---------------- petals ---------------- */
  const PETALS = 420;
  const petalBase = new Float32Array(PETALS * 3);
  const petalPositions = new Float32Array(PETALS * 3);
  for (let i = 0; i < PETALS; i++) {
    const a = rng() * Math.PI * 2;
    const r = 18 + rng() * 150;
    petalBase[i * 3] = Math.cos(a) * r;
    petalBase[i * 3 + 1] = 2 + rng() * 22;
    petalBase[i * 3 + 2] = Math.sin(a) * r - 10;
    petalPositions[i * 3] = petalBase[i * 3];
    petalPositions[i * 3 + 1] = petalBase[i * 3 + 1];
    petalPositions[i * 3 + 2] = petalBase[i * 3 + 2];
  }
  const petalGeo = new THREE.BufferGeometry();
  petalGeo.setAttribute('position', new THREE.BufferAttribute(petalPositions, 3));
  const petalMat = new THREE.PointsMaterial({
    map: textures.glow,
    color: 0xf4d9a2,
    size: 0.3,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const petals = new THREE.Points(petalGeo, petalMat);
  petals.frustumCulled = false;
  root.add(petals);

  /* ---------------- fireflies ---------------- */
  const FLIES = 240;
  const flyBase = new Float32Array(FLIES * 3);
  const flyPositions = new Float32Array(FLIES * 3);
  const flyPhase = new Float32Array(FLIES * 2);
  for (let i = 0; i < FLIES; i++) {
    const zone = i % 3;
    let cx = 0;
    let cz = 0;
    let spread = 70;
    if (zone === 1) {
      cx = -207;
      cz = 48;
      spread = 28;
    } else if (zone === 2) {
      cx = 150;
      cz = 165;
      spread = 30;
    }
    const a = rng() * Math.PI * 2;
    const r = 4 + rng() * spread;
    flyBase[i * 3] = cx + Math.cos(a) * r;
    flyBase[i * 3 + 1] = 0.7 + rng() * 2.8;
    flyBase[i * 3 + 2] = cz + Math.sin(a) * r;
    flyPositions[i * 3] = flyBase[i * 3];
    flyPositions[i * 3 + 1] = flyBase[i * 3 + 1];
    flyPositions[i * 3 + 2] = flyBase[i * 3 + 2];
    flyPhase[i * 2] = rng() * Math.PI * 2;
    flyPhase[i * 2 + 1] = 0.35 + rng() * 0.8;
  }
  const flyGeo = new THREE.BufferGeometry();
  flyGeo.setAttribute('position', new THREE.BufferAttribute(flyPositions, 3));
  const flyMat = new THREE.PointsMaterial({
    map: textures.glow,
    color: 0xd9f5a2,
    size: 0.52,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const flies = new THREE.Points(flyGeo, flyMat);
  flies.frustumCulled = false;
  root.add(flies);

  /* ---------------- rain ---------------- */
  const DROPS = 900;
  const rainPositions = new Float32Array(DROPS * 6);
  const rainSeed = new Float32Array(DROPS * 4);
  for (let i = 0; i < DROPS; i++) {
    const x = (rng() - 0.5) * 90;
    const z = (rng() - 0.5) * 90;
    const y = rng() * 34;
    const speed = 18 + rng() * 16;
    rainSeed[i * 4] = x;
    rainSeed[i * 4 + 1] = y;
    rainSeed[i * 4 + 2] = z;
    rainSeed[i * 4 + 3] = speed;
    rainPositions[i * 6] = x;
    rainPositions[i * 6 + 1] = y;
    rainPositions[i * 6 + 2] = z;
    rainPositions[i * 6 + 3] = x + 0.06;
    rainPositions[i * 6 + 4] = y - 0.75;
    rainPositions[i * 6 + 5] = z;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
  const rainMat = new THREE.LineBasicMaterial({
    color: 0xaec5d6,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const rain = new THREE.LineSegments(rainGeo, rainMat);
  rain.frustumCulled = false;
  rain.visible = false;
  root.add(rain);

  /* ---------------- chimney smoke ---------------- */
  const chimneys = [
    [-31, 11, 20], [62, 6.4, 43.2], [-31, 9.8, 70.5], [124, 12, 48], [-93, 13, -34],
    [31, 11, -7], [-124, 12, 48], [0, 13, 102], [124, 11, -61],
    [-62, 12, 75], [93, 11, 20], [31, 13, -88], [-31, 12, -61],
  ];
  const SMOKE = chimneys.length * 16;
  const smokePositions = new Float32Array(SMOKE * 3);
  const smokeMeta = [];
  let si = 0;
  for (const [cx, cy, cz] of chimneys) {
    for (let i = 0; i < 16; i++) {
      smokePositions[si * 3] = cx + (rng() - 0.5) * 0.5;
      smokePositions[si * 3 + 1] = cy + rng() * 9;
      smokePositions[si * 3 + 2] = cz + (rng() - 0.5) * 0.5;
      smokeMeta.push({
        baseX: cx,
        baseY: cy,
        baseZ: cz,
        phase: rng() * 9,
        speed: 0.22 + rng() * 0.28,
        drift: 0.3 + rng() * 0.6,
      });
      si++;
    }
  }
  const smokeGeo = new THREE.BufferGeometry();
  smokeGeo.setAttribute('position', new THREE.BufferAttribute(smokePositions, 3));
  const smokeMat = new THREE.PointsMaterial({
    map: textures.glow,
    color: 0xcfc8bb,
    size: 3.2,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const smoke = new THREE.Points(smokeGeo, smokeMat);
  smoke.frustumCulled = false;
  root.add(smoke);

  /* ---------------- birds ---------------- */
  const birdGroup = new THREE.Group();
  const birdGeo = new THREE.BufferGeometry();
  birdGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        -0.32, 0.06, 0, 0, 0, 0,
        0, 0, 0, 0.32, 0.06, 0,
      ],
      3,
    ),
  );
  const birds = [];
  for (let i = 0; i < 14; i++) {
    const bird = new THREE.LineSegments(birdGeo, new THREE.LineBasicMaterial({ color: 0x2b2925, transparent: true, opacity: 0.8 }));
    bird.userData = {
      radius: 34 + rng() * 70,
      height: 18 + rng() * 24,
      speed: 0.035 + rng() * 0.05,
      phase: rng() * Math.PI * 2,
      cx: (rng() - 0.5) * 80,
      cz: -20 + (rng() - 0.5) * 90,
    };
    birdGroup.add(bird);
    birds.push(bird);
  }
  root.add(birdGroup);

  /* ---------------- forge & watchfire sparks ---------------- */
  const FORGE_SPARKS = 36;
  const WATCH_SPARKS = 24;
  const TOTAL_SPARKS = FORGE_SPARKS + WATCH_SPARKS;
  const sparkPositions = new Float32Array(TOTAL_SPARKS * 3);
  const sparkMeta = [];
  for (let i = 0; i < TOTAL_SPARKS; i++) {
    const isForge = i < FORGE_SPARKS;
    const ox = isForge ? 62 : 11.2;
    const oy = isForge ? 1.48 : 1.38;
    const oz = isForge ? 45.0 : 115.5;
    sparkPositions[i * 3] = ox + (rng() - 0.5) * 0.45;
    sparkPositions[i * 3 + 1] = oy + rng() * 2.2;
    sparkPositions[i * 3 + 2] = oz + (rng() - 0.5) * 0.45;
    sparkMeta.push({
      isForge,
      ox,
      oy,
      oz,
      phase: rng() * Math.PI * 2,
      speed: 0.7 + rng() * 0.9,
      drift: 0.14 + rng() * 0.25,
    });
  }
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPositions, 3));
  const sparkMat = new THREE.PointsMaterial({
    map: textures.glow,
    color: 0xffa442,
    size: 0.26,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  sparks.frustumCulled = false;
  root.add(sparks);

  /* ---------------- sunlit golden dust motes ---------------- */
  const MOTES = 220;
  const motePositions = new Float32Array(MOTES * 3);
  const moteSeed = new Float32Array(MOTES * 4);
  for (let i = 0; i < MOTES; i++) {
    const ox = (rng() - 0.5) * 260;
    const oy = 1.6 + rng() * 24;
    const oz = (rng() - 0.5) * 220 - 12;
    motePositions[i * 3] = ox;
    motePositions[i * 3 + 1] = oy;
    motePositions[i * 3 + 2] = oz;
    moteSeed[i * 4] = ox;
    moteSeed[i * 4 + 1] = oy;
    moteSeed[i * 4 + 2] = oz;
    moteSeed[i * 4 + 3] = rng() * Math.PI * 2;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  const moteMat = new THREE.PointsMaterial({
    map: textures.glow,
    color: 0xffe4aa,
    size: 0.42,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  motes.frustumCulled = false;
  root.add(motes);

  let rainEnabled = false;
  let forgeBoost = 0;
  let watchfireBoost = 0;

  return {
    root,
    triggerForgeSparks() {
      forgeBoost = 1.0;
    },
    triggerWatchfireSparks() {
      watchfireBoost = 1.0;
    },
    setRain(on) {
      rainEnabled = !!on;
      rain.visible = rainEnabled;
    },
    get rain() {
      return rainEnabled;
    },
    update(t, dt, { mood = 'golden', player = null } = {}) {
      forgeBoost = Math.max(0, forgeBoost - dt * 0.42);
      watchfireBoost = Math.max(0, watchfireBoost - dt * 0.42);
      const night = mood === 'night' ? 1 : mood === 'twilight' ? 0.4 : 0;
      petalMat.opacity = rainEnabled ? 0.06 : mood === 'golden' ? 0.55 : mood === 'twilight' ? 0.26 : 0.04;
      flyMat.opacity = rainEnabled ? 0.02 : night > 0.95 ? 0.95 : night > 0.2 ? 0.3 : 0;
      smokeMat.opacity = mood === 'night' ? 0.1 : 0.16;
      moteMat.opacity = rainEnabled ? 0.0 : mood === 'golden' ? 0.34 : mood === 'twilight' ? 0.18 : 0.0;
      motes.visible = !rainEnabled && mood !== 'night';
      birdGroup.visible = !rainEnabled && mood !== 'night';

      const petalAttr = petals.geometry.getAttribute('position');
      for (let i = 0; i < PETALS; i++) {
        const k = i * 3;
        const fall = 0.25 + (i % 7) * 0.045;
        petalBase[k + 1] -= dt * fall;
        if (petalBase[k + 1] < 0.2) petalBase[k + 1] = 18 + (i % 13) * 0.7;
        petalPositions[k] = petalBase[k] + Math.sin(t * 0.35 + i) * 0.55;
        petalPositions[k + 1] = petalBase[k + 1];
        petalPositions[k + 2] = petalBase[k + 2] + Math.cos(t * 0.28 + i * 1.7) * 0.55;
      }
      petalAttr.needsUpdate = true;

      const flyAttr = flies.geometry.getAttribute('position');
      for (let i = 0; i < FLIES; i++) {
        const k = i * 3;
        const ph = flyPhase[i * 2];
        const sp = flyPhase[i * 2 + 1];
        flyPositions[k] = flyBase[k] + Math.sin(t * sp + ph) * 1.5;
        flyPositions[k + 1] = flyBase[k + 1] + Math.sin(t * sp * 1.7 + ph * 2) * 0.7;
        flyPositions[k + 2] = flyBase[k + 2] + Math.cos(t * sp * 0.8 + ph) * 1.5;
      }
      flyAttr.needsUpdate = true;

      if (rainEnabled) {
        const rainAttr = rain.geometry.getAttribute('position');
        for (let i = 0; i < DROPS; i++) {
          const k = i * 4;
          rainSeed[k + 1] -= dt * rainSeed[k + 3];
          if (rainSeed[k + 1] < 0.2) rainSeed[k + 1] = 26 + (i % 9) * 0.8;
          const y = rainSeed[k + 1];
          const x = rainSeed[k];
          const z = rainSeed[k + 2];
          rainPositions[i * 6] = x;
          rainPositions[i * 6 + 1] = y;
          rainPositions[i * 6 + 2] = z;
          rainPositions[i * 6 + 3] = x + 0.05;
          rainPositions[i * 6 + 4] = y - 0.75;
          rainPositions[i * 6 + 5] = z;
        }
        rainAttr.needsUpdate = true;
        rain.position.set(player?.x ?? 0, 0, player?.z ?? 0);
      }

      const smokeAttr = smoke.geometry.getAttribute('position');
      for (let i = 0; i < SMOKE; i++) {
        const m = smokeMeta[i];
        const k = i * 3;
        let y = smokePositions[k + 1] + dt * m.speed;
        if (y > m.baseY + 10) y = m.baseY + 0.2;
        smokePositions[k] = m.baseX + Math.sin(t * 0.22 + m.phase) * m.drift + (y - m.baseY) * 0.22;
        smokePositions[k + 1] = y;
        smokePositions[k + 2] = m.baseZ + Math.cos(t * 0.18 + m.phase) * m.drift;
      }
      smokeAttr.needsUpdate = true;

      const sparkAttr = sparks.geometry.getAttribute('position');
      sparkMat.size = 0.24 + Math.max(forgeBoost, watchfireBoost) * 0.14;
      for (let i = 0; i < TOTAL_SPARKS; i++) {
        const m = sparkMeta[i];
        const k = i * 3;
        const boost = m.isForge ? forgeBoost : watchfireBoost;
        const speedMul = 1 + boost * 2.4;
        const maxH = m.oy + 2.4 + boost * 3.0;
        let y = sparkPositions[k + 1] + dt * m.speed * speedMul;
        if (y > maxH) {
          y = m.oy;
          sparkPositions[k] = m.ox + Math.sin(t * 3.1 + m.phase) * (0.35 + boost * 0.4);
          sparkPositions[k + 2] = m.oz + Math.cos(t * 2.7 + m.phase) * (0.35 + boost * 0.4);
        } else {
          sparkPositions[k] += Math.sin(t * 4.5 + m.phase) * dt * m.drift * (1 + boost);
          sparkPositions[k + 2] += Math.cos(t * 4.1 + m.phase) * dt * m.drift * (1 + boost);
        }
        sparkPositions[k + 1] = y;
      }
      sparkAttr.needsUpdate = true;

      for (const bird of birds) {
        const u = bird.userData;
        const a = t * u.speed + u.phase;
        bird.position.set(
          u.cx + Math.cos(a) * u.radius,
          u.height + Math.sin(a * 2.2) * 2.1,
          u.cz + Math.sin(a) * u.radius,
        );
        bird.rotation.y = -a + Math.PI / 2;
        bird.scale.y = 1 + Math.sin(t * 7 + u.phase) * 0.25;
      }

      if (motes.visible) {
        const moteAttr = motes.geometry.getAttribute('position');
        for (let i = 0; i < MOTES; i++) {
          const k = i * 3;
          const s = i * 4;
          const ph = moteSeed[s + 3];
          motePositions[k] = moteSeed[s] + Math.sin(t * 0.19 + ph) * 2.4;
          motePositions[k + 1] = moteSeed[s + 1] + Math.cos(t * 0.27 + ph * 1.4) * 1.1;
          motePositions[k + 2] = moteSeed[s + 2] + Math.cos(t * 0.16 + ph * 0.9) * 2.4;
        }
        moteAttr.needsUpdate = true;
      }
    },
  };
}
