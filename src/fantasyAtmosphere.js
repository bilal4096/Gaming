import * as THREE from 'three';
import { RIVER } from './scenery.js';
import { abbeyHeightAt, vineyardHeightAt } from './expansion.js';

/**
 * Generates a soft billowing cloud puff texture procedurally (no external fetches).
 */
function makeMistCloudTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const puffs = [
    [128, 128, 92, 0.36],
    [88, 118, 68, 0.28],
    [168, 132, 74, 0.3],
    [118, 94, 62, 0.22],
    [142, 160, 66, 0.24],
    [72, 146, 54, 0.18],
    [186, 108, 52, 0.18],
  ];
  for (const [x, y, r, a] of puffs) {
    const g = ctx.createRadialGradient(x, y, r * 0.08, x, y, r);
    g.addColorStop(0, `rgba(255,255,255,${a})`);
    g.addColorStop(0.55, `rgba(255,255,255,${a * 0.45})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a luminous soft radial mote texture for fireflies & spirit wisps.
 */
function makeWispTexture() {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1.0)');
  g.addColorStop(0.28, 'rgba(255,255,255,0.72)');
  g.addColorStop(0.65, 'rgba(255,255,255,0.18)');
  g.addColorStop(1, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function hash01(seed) {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * Whole-valley Fantasy Mist & Enchanted Ambience system:
 * - Two vast drifting GLSL ground-mist layers swirling across rivers, woods & mountains
 *   while leaving the walled city center crisp & legible.
 * - Soft volumetric mist banks wreathing the River Arno, Silverfall, Frostcrest Abbey,
 *   Saloum Sanctum, Whispering Woods, and the Citadel valley flanks.
 * - Rising warm golden fireflies & cool cyan-silver spirit wisps across the frontier.
 * - Subtle sweeping twilight/night aurora veil high behind the northern peaks.
 * (Zero extra PointLights; ultra-low GPU overhead.)
 */
export function buildFantasyAtmosphere(world) {
  const root = new THREE.Group();
  root.name = 'fantasy-atmosphere';
  world.add(root);

  const cloudTex = makeMistCloudTexture();
  const wispTex = makeWispTexture();

  // Palette anchors blended smoothly per mood
  const colGoldMist = new THREE.Color(0xf0dfc4);
  const colDuskMist = new THREE.Color(0xc5a8cb);
  const colNightMist = new THREE.Color(0x6b8eb8);
  const colArcaneMist = new THREE.Color(0x7fb4e8);
  const workColor = new THREE.Color();

  // 1. Two vast swirling GLSL valley mist sheets
  const mistUniforms = {
    uTime: { value: 0 },
    uColor: { value: colGoldMist.clone() },
    uOpacity: { value: 0.34 },
  };

  const makeMistSheet = (y, scaleOp, speed, freq) => {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: mistUniforms.uTime,
        uColor: mistUniforms.uColor,
        uOpacity: mistUniforms.uOpacity,
        uLayerOp: { value: scaleOp },
        uSpeed: { value: speed },
        uFreq: { value: freq },
      },
      vertexShader: /* glsl */ `
        varying vec2 vWorldXZ;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldXZ = wp.xz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uColor;
        uniform float uOpacity;
        uniform float uLayerOp;
        uniform float uSpeed;
        uniform float uFreq;
        varying vec2 vWorldXZ;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash(i);
          float b = hash(i + vec2(1.0, 0.0));
          float c = hash(i + vec2(0.0, 1.0));
          float d = hash(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        float fbm(vec2 p) {
          float v = 0.0;
          float amp = 0.5;
          for (int i = 0; i < 3; i++) {
            v += amp * noise(p);
            p = p * 2.03 + vec2(17.1, 9.7);
            amp *= 0.5;
          }
          return v;
        }

        void main() {
          float dist = length(vWorldXZ);
          // Keep the walled city core crisp & readable; drift tendrils gently along outer walls & valley
          float cityClear = smoothstep(68.0, 155.0, dist);
          float outerFade = 1.0 - smoothstep(760.0, 960.0, dist);
          // Subtle river basin boost running near z ≈ -110.. -140
          float riverBand = exp(-pow((vWorldXZ.y + 122.0) / 62.0, 2.0)) * 0.65;
          vec2 uv = vWorldXZ * uFreq + vec2(uTime * uSpeed, -uTime * uSpeed * 0.55);
          float n1 = fbm(uv);
          float n2 = fbm(uv * 1.45 - vec2(uTime * uSpeed * 0.7, uTime * uSpeed * 0.35));
          float wisp = smoothstep(0.28, 0.76, n1 * 0.62 + n2 * 0.38);

          float alpha = wisp * (cityClear * 0.88 + riverBand * 0.6) * outerFade * uOpacity * uLayerOp;
          if (alpha < 0.008) discard;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(1680, 1480), mat);
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(160, y, 40);
    plane.renderOrder = 3;
    return plane;
  };

  root.add(makeMistSheet(2.6, 0.92, 0.012, 0.011));
  root.add(makeMistSheet(7.4, 0.56, 0.008, 0.008));

  // 2. Soft drifting cloud sprites wreathing rivers, waterfall, abbey, sanctum & woods
  const mistBanks = [];
  const addBank = (x, y, z, scaleX, scaleY, tint, baseOp, phase, driftR = 5.5) => {
    const mat = new THREE.SpriteMaterial({
      map: cloudTex,
      color: tint.clone(),
      transparent: true,
      opacity: baseOp,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.position.set(x, y, z);
    sp.scale.set(scaleX, scaleY, 1);
    sp.renderOrder = 4;
    root.add(sp);
    mistBanks.push({ sp, bx: x, by: y, bz: z, baseOp, phase, driftR, tint: tint.clone() });
  };

  // River Arno valley ribbon (east to west)
  for (let i = 0; i < 16; i++) {
    const x = -340 + i * 46;
    const z = RIVER.centerZ(x) + (hash01(i * 3.1) - 0.5) * 18;
    const y = RIVER.waterY + 2.6 + hash01(i * 5.7) * 3.2;
    const sc = 48 + hash01(i * 7.3) * 32;
    addBank(x, y, z, sc * 1.45, sc * 0.42, colGoldMist, 0.36, i * 0.9, 7.5);
  }

  // Silverfall mystical spray & plunge mist
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    const sx = -18 + Math.cos(ang) * (10 + (i % 2) * 8);
    const sz = -218 + Math.sin(ang) * 10;
    addBank(sx, 5.5 + (i % 3) * 3.4, sz, 42 + i * 5, 22 + (i % 2) * 8, colNightMist, 0.34, i * 1.3, 4.5);
  }

  // Frostcrest Ruined Abbey plateau mist (moody Gothic shroud)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const ax = -282 + Math.cos(a) * (22 + (i % 2) * 18);
    const az = -256 + Math.sin(a) * (22 + (i % 2) * 18);
    const ay = abbeyHeightAt(ax, az) + 3.2 + (i % 3) * 2.1;
    addBank(ax, ay, az, 54 + (i % 3) * 12, 21 + (i % 2) * 6, colDuskMist, 0.38, i * 1.7, 6.0);
  }

  // Saloum Sanctum ethereal cobalt-silver arcane mist ring
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const sx = 140 + Math.cos(a) * 24;
    const sz = -312 + Math.sin(a) * 24;
    addBank(sx, 3.2 + (i % 2) * 2.8, sz, 40 + (i % 3) * 10, 17 + (i % 2) * 5, colArcaneMist, 0.44, i * 2.1, 4.2);
  }
  addBank(140, 2.4, -312, 56, 18, colArcaneMist, 0.32, 0.5, 2.4);

  // Vanitas Clockwork Pavilion gothic cobalt-indigo mist ring
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const vx = -155 + Math.cos(a) * 23;
    const vz = -310 + Math.sin(a) * 23;
    addBank(vx, 3.0 + (i % 2) * 2.4, vz, 38 + (i % 3) * 8, 16 + (i % 2) * 5, colArcaneMist, 0.42, i * 1.9, 3.8);
  }

  // Lumière grand capital mist: sunlit horizon spire, swirling Clocktower Palace & Mont-Lumière crag
  addBank(-118, 12.0, 488, 96, 36, colGoldMist, 0.36, 0.7, 5.2);
  addBank(112, 8.5, 548, 76, 28, colArcaneMist, 0.36, 1.8, 4.4);
  addBank(-66, 9.0, 554, 72, 26, colGoldMist, 0.32, 2.9, 5.6);
  addBank(110, 6.5, 438, 68, 24, colGoldMist, 0.28, 4.1, 6.2);

  // Vanitas Region moonlit valley mist banks
  addBank(492, 10.0, -32, 82, 26, colArcaneMist, 0.30, 0.9, 5.2);
  addBank(602, 14.0, -56, 92, 30, colNightMist, 0.32, 2.1, 4.8);
  addBank(648, 8.0, 96, 68, 24, colArcaneMist, 0.28, 3.4, 5.0);

  // Whispering Woods & outer frontier drifting fog bands
  const outerSpots = [
    [-210, 4.5, 42], [-255, 5.5, 88], [-195, 5.0, 145], [-290, 6.0, 195],
    [-165, 4.8, -195], [160, 4.5, 190], [230, 5.0, 145], [275, vineyardHeightAt(275, 68) + 4.0, 68],
    [220, 5.2, -235], [52, 4.8, -285], [-68, 4.8, -285], [320, 5.0, -45],
  ];
  for (let i = 0; i < outerSpots.length; i++) {
    const [ox, oy, oz] = outerSpots[i];
    addBank(ox, oy, oz, 68 + (i % 3) * 18, 24 + (i % 2) * 7, colGoldMist, 0.3, i * 1.4, 8.5);
  }

  // 3. Enchanted rising fireflies (warm gold) & spirit wisps (silver-cyan) across the valley
  const makeWispCloud = (name, count, colorHex, size, specsFn) => {
    const base = new Float32Array(count * 3);
    const curr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const [x, y, z] = specsFn(i);
      base[i * 3] = x;
      base[i * 3 + 1] = y;
      base[i * 3 + 2] = z;
      curr[i * 3] = x;
      curr[i * 3 + 1] = y;
      curr[i * 3 + 2] = z;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(curr, 3));
    const mat = new THREE.PointsMaterial({
      map: wispTex,
      color: colorHex,
      size,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    const pts = new THREE.Points(geo, mat);
    pts.name = name;
    root.add(pts);
    return { pts, base, mat };
  };

  // Golden fireflies over woods, meadows, Val d'Oro & outer estates
  const fireflies = makeWispCloud('valley-fireflies', 140, 0xffd578, 1.35, (i) => {
    const ang = hash01(i * 1.73) * Math.PI * 2;
    const rad = 115 + hash01(i * 3.19) * 230;
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    const y = 1.4 + hash01(i * 5.41) * 14.5 + vineyardHeightAt(x, z) + abbeyHeightAt(x, z);
    return [x, y, z];
  });

  // Cool silver-cyan arcane wisps around River Arno, Frostcrest Abbey & Saloum Sanctum
  const spiritWisps = makeWispCloud('valley-spirit-wisps', 110, 0x8be4ff, 1.65, (i) => {
    if (i < 42) {
      // Saloum Sanctum swirling mana motes
      const a = hash01(i * 2.13) * Math.PI * 2;
      const r = 8 + hash01(i * 4.31) * 34;
      return [140 + Math.cos(a) * r, 2.2 + hash01(i * 6.07) * 28, -312 + Math.sin(a) * r];
    }
    if (i < 74) {
      // Frostcrest Abbey drifting spirits
      const a = hash01(i * 2.71) * Math.PI * 2;
      const r = 8 + hash01(i * 5.17) * 38;
      const x = -282 + Math.cos(a) * r;
      const z = -256 + Math.sin(a) * r;
      return [x, abbeyHeightAt(x, z) + 2.0 + hash01(i * 7.11) * 16, z];
    }
    // River Arno floating spirit wisps
    const x = -280 + hash01(i * 3.37) * 580;
    const z = RIVER.centerZ(x) + (hash01(i * 8.13) - 0.5) * 26;
    return [x, RIVER.waterY + 1.2 + hash01(i * 9.07) * 9.5, z];
  });

  // 4. Sweeping fantasy twilight/night Aurora sky veil high above the northern valley
  const auroraUniforms = {
    uTime: { value: 0 },
    uStrength: { value: 0 },
  };
  const auroraGeo = new THREE.PlaneGeometry(760, 128, 36, 4);
  const aPos = auroraGeo.attributes.position;
  for (let i = 0; i < aPos.count; i++) {
    const x = aPos.getX(i);
    aPos.setZ(i, Math.sin(x * 0.0085) * 42 + Math.cos(x * 0.019) * 18);
  }
  auroraGeo.computeVertexNormals();
  const auroraMat = new THREE.ShaderMaterial({
    uniforms: auroraUniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uStrength;
      varying vec2 vUv;
      void main() {
        if (uStrength < 0.01) discard;
        float wave = sin(vUv.x * 16.0 + uTime * 0.25) * 0.5 + 0.5;
        float ribbon = sin(vUv.x * 29.0 - uTime * 0.18) * 0.5 + 0.5;
        float vert = smoothstep(0.0, 0.35, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
        float horiz = smoothstep(0.0, 0.18, vUv.x) * (1.0 - smoothstep(0.82, 1.0, vUv.x));
        vec3 c1 = vec3(0.24, 0.85, 0.72);
        vec3 c2 = vec3(0.46, 0.42, 0.95);
        vec3 col = mix(c1, c2, vUv.y * 0.75 + wave * 0.25);
        float a = vert * horiz * (0.35 + 0.65 * ribbon * wave) * uStrength;
        gl_FragColor = vec4(col, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const aurora = new THREE.Mesh(auroraGeo, auroraMat);
  aurora.name = 'fantasy-aurora';
  aurora.position.set(0, 118, -370);
  root.add(aurora);

  return {
    root,
    update(t, atmosphere) {
      const night = atmosphere?.palette?.night ?? 0;
      const twilight = Math.max(0, 1 - Math.abs(night - 0.5) * 2.2);
      const golden = Math.max(0, 1 - night * 1.8);

      mistUniforms.uTime.value = t;
      workColor.copy(colGoldMist)
        .lerp(colDuskMist, twilight * 0.78)
        .lerp(colNightMist, Math.min(1, night * 1.05));
      mistUniforms.uColor.value.copy(workColor);
      mistUniforms.uOpacity.value = 0.34 + twilight * 0.24 + night * 0.28;

      for (let i = 0; i < mistBanks.length; i++) {
        const b = mistBanks[i];
        b.sp.position.x = b.bx + Math.sin(t * 0.08 + b.phase) * b.driftR;
        b.sp.position.z = b.bz + Math.cos(t * 0.065 + b.phase * 1.3) * (b.driftR * 0.65);
        b.sp.position.y = b.by + Math.sin(t * 0.18 + b.phase) * 0.65;
        b.sp.material.opacity = b.baseOp * (0.9 + twilight * 0.42 + night * 0.52);
        b.sp.material.color.copy(b.tint).lerp(workColor, 0.62);
      }

      const animatePoints = (cloud, speed, ampY) => {
        const pos = cloud.pts.geometry.attributes.position;
        const base = cloud.base;
        for (let i = 0; i < pos.count; i++) {
          const i3 = i * 3;
          pos.setXYZ(
            i,
            base[i3] + Math.sin(t * speed + i * 1.13) * 2.4,
            base[i3 + 1] + Math.sin(t * (speed * 1.25) + i * 0.79) * ampY,
            base[i3 + 2] + Math.cos(t * (speed * 0.9) + i * 1.61) * 2.4,
          );
        }
        pos.needsUpdate = true;
      };
      animatePoints(fireflies, 0.38, 1.4);
      animatePoints(spiritWisps, 0.46, 2.0);
      fireflies.mat.opacity = 0.3 + (1 - golden) * 0.7;
      spiritWisps.mat.opacity = 0.38 + night * 0.62 + twilight * 0.42;

      auroraUniforms.uTime.value = t;
      auroraUniforms.uStrength.value = Math.max(0, (night - 0.12) * 0.55 + twilight * 0.34);
    },
  };
}
