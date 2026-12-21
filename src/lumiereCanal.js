import * as THREE from 'three';
import { mergeSafe, buildOrganicCypressParts } from './geometry.js';

const HALF_PI = Math.PI / 2;

// Identical footprint to Crestfall Citadel main walled city (296m × 228m)
export const LUMIERE_CENTER = { x: 16, z: 488 };
export const LUMIERE_HALF_W = 148;
export const LUMIERE_HALF_D = 114;
export const LUMIERE_QUAY_Y = 1.65;
export const LUMIERE_WATER_Y = 0.28;

/* ------------------------------------------------------------------ */
/* Procedural Textures (Zero external fetches, paired with city PBR)  */
/* ------------------------------------------------------------------ */

function makeHaussmannWindowOverlay(baseHex, trimHex, shutterHex, cols = 4, rows = 4, seed = 1) {
  const w = 512;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);

  // Subtle ashlar stone joints & vertical dampness wash matching Crestfall masonry
  const vGrad = ctx.createLinearGradient(0, 0, 0, h);
  vGrad.addColorStop(0, 'rgba(255,248,236,0.14)');
  vGrad.addColorStop(0.72, 'rgba(0,0,0,0)');
  vGrad.addColorStop(1, 'rgba(48,38,28,0.28)');
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(92,76,60,0.16)';
  ctx.lineWidth = 1.4;
  for (let y = 16; y < h; y += 26) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  const rowH = h / rows;
  for (let r = 0; r <= rows; r++) {
    const cy = Math.round(r * rowH);
    ctx.fillStyle = trimHex;
    ctx.fillRect(0, cy - 6, w, 12);
    ctx.fillStyle = 'rgba(54,42,30,0.3)';
    ctx.fillRect(0, cy + 5, w, 3);
  }

  const colW = w / cols;
  for (let r = 0; r < rows; r++) {
    const isGround = r === rows - 1;
    const isPiano = r === rows - 2;
    for (let col = 0; col < cols; col++) {
      const cx = col * colW + colW * 0.5;
      const winW = colW * (isGround ? 0.56 : 0.44);
      const winH = rowH * (isGround ? 0.7 : isPiano ? 0.65 : 0.56);
      const wy = r * rowH + (rowH - winH) * 0.54;
      const wx = cx - winW * 0.5;

      ctx.fillStyle = trimHex;
      ctx.fillRect(wx - 6, wy - 7, winW + 12, winH + 12);

      if (isGround) {
        ctx.fillStyle = '#252c3a';
        ctx.beginPath();
        ctx.arc(cx, wy + winW * 0.44, winW * 0.5, Math.PI, 0, false);
        ctx.lineTo(wx + winW, wy + winH);
        ctx.lineTo(wx, wy + winH);
        ctx.closePath();
        ctx.fill();
        if ((col + seed) % 2 === 0) {
          ctx.fillStyle = 'rgba(255, 206, 128, 0.34)';
          ctx.fillRect(wx + 6, wy + winH * 0.34, winW - 12, winH * 0.62);
        }
      } else {
        ctx.fillStyle = shutterHex;
        ctx.fillRect(wx - winW * 0.24, wy + 2, winW * 0.2, winH - 4);
        ctx.fillRect(wx + winW + winW * 0.04, wy + 2, winW * 0.2, winH - 4);

        const lit = (col * 3 + r * 5 + seed * 7) % 11 === 0;
        const gGrad = ctx.createLinearGradient(wx, wy, wx + winW, wy + winH);
        if (lit) {
          gGrad.addColorStop(0, '#ffe4a8');
          gGrad.addColorStop(0.65, '#f0a64c');
          gGrad.addColorStop(1, '#8a5220');
        } else {
          gGrad.addColorStop(0, '#5a7ea2');
          gGrad.addColorStop(0.55, '#2f4562');
          gGrad.addColorStop(1, '#1c2838');
        }
        ctx.fillStyle = gGrad;
        ctx.fillRect(wx, wy, winW, winH);

        ctx.strokeStyle = '#efe8db';
        ctx.lineWidth = 3;
        ctx.strokeRect(wx + 2, wy + 2, winW - 4, winH - 4);
        ctx.beginPath();
        ctx.moveTo(cx, wy);
        ctx.lineTo(cx, wy + winH);
        ctx.moveTo(wx, wy + winH * 0.38);
        ctx.lineTo(wx + winW, wy + winH * 0.38);
        ctx.moveTo(wx, wy + winH * 0.68);
        ctx.lineTo(wx + winW, wy + winH * 0.68);
        ctx.stroke();

        ctx.strokeStyle = '#222630';
        ctx.lineWidth = 2.4;
        const by = wy + winH - 18;
        ctx.strokeRect(wx - 4, by, winW + 8, 18);
        for (let b = 0; b <= 4; b++) {
          const bx = wx - 4 + ((winW + 8) * b) / 4;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(bx, by + 18);
          ctx.stroke();
        }
      }
    }
  }

  ctx.fillStyle = trimHex;
  ctx.fillRect(0, 0, w, 16);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  return tex;
}

function makeCanalWaterTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, size);
  g.addColorStop(0, '#346458');
  g.addColorStop(0.5, '#4c8672');
  g.addColorStop(1, '#31594e');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 200; i++) {
    const x = (Math.sin(i * 12.9898) * 0.5 + 0.5) * size;
    const y = (Math.sin(i * 78.233) * 0.5 + 0.5) * size;
    const len = 10 + (i % 6) * 6;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(220,248,236,0.34)' : 'rgba(24,52,44,0.28)';
    ctx.lineWidth = i % 4 === 0 ? 2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(x - len * 0.5, y);
    ctx.quadraticCurveTo(x, y + (i % 2 === 0 ? 2.5 : -2.5), x + len * 0.5, y);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 2);
  return tex;
}

function makeClockFaceTexture() {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  const cx = s / 2;
  ctx.clearRect(0, 0, s, s);
  const g = ctx.createRadialGradient(cx, cx, 8, cx, cx, cx * 0.92);
  g.addColorStop(0, '#fff7d8');
  g.addColorStop(0.72, '#ffd988');
  g.addColorStop(1, '#c89438');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cx, cx * 0.92, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#242938';
  ctx.lineWidth = 8;
  ctx.stroke();
  ctx.strokeStyle = '#242938';
  ctx.lineWidth = 5;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 86, cx + Math.sin(a) * 86);
    ctx.lineTo(cx + Math.cos(a) * 106, cx + Math.sin(a) * 106);
    ctx.stroke();
  }
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(cx, cx);
  ctx.lineTo(cx + 38, cx - 52);
  ctx.moveTo(cx, cx);
  ctx.lineTo(cx - 56, cx - 26);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeRoseWindowTexture() {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  const cx = s / 2;
  ctx.clearRect(0, 0, s, s);
  const g = ctx.createRadialGradient(cx, cx, 6, cx, cx, 118);
  g.addColorStop(0, '#fff4cf');
  g.addColorStop(0.45, '#5da8ff');
  g.addColorStop(0.78, '#c94c76');
  g.addColorStop(1, '#26304c');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cx, 116, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#d4c9b2';
  ctx.lineWidth = 8;
  ctx.stroke();
  ctx.lineWidth = 4;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cx);
    ctx.lineTo(cx + Math.cos(a) * 116, cx + Math.sin(a) * 116);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCheckeredMarbleTexture() {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#eadac0' : '#a88a68';
      ctx.fillRect(x * 32, y * 32, 32, 32);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 2);
  return tex;
}

function makeSunHazeTexture() {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  const cx = s / 2;
  const g = ctx.createRadialGradient(cx, cx, s * 0.04, cx, cx, s * 0.5);
  g.addColorStop(0, 'rgba(255,248,228,0.72)');
  g.addColorStop(0.36, 'rgba(255,222,172,0.34)');
  g.addColorStop(0.7, 'rgba(202,226,255,0.12)');
  g.addColorStop(1, 'rgba(202,226,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ------------------------------------------------------------------ */
/* Reusable Architectural Builders                                    */
/* ------------------------------------------------------------------ */

function addMansardRoof(slateParts, trimParts, chimneyParts, x, y, z, w, d, roofH, dx = 2, dz = 2) {
  const rBase = Math.hypot(w, d) * 0.5;
  const skirt = new THREE.CylinderGeometry(rBase * 0.74, rBase, roofH, 4);
  skirt.rotateY(Math.PI / 4);
  const sx = w / (rBase * Math.SQRT2);
  const sz = d / (rBase * Math.SQRT2);
  skirt.scale(sx, 1, sz);
  skirt.translate(x, y + roofH * 0.5, z);
  slateParts.push(skirt);

  const cap = new THREE.BoxGeometry(w * 0.74 + 0.2, 0.34, d * 0.74 + 0.2);
  cap.translate(x, y + roofH + 0.08, z);
  slateParts.push(cap);

  for (let i = 0; i < dx; i++) {
    const px = x - (w * 0.62) * 0.5 + (dx > 1 ? (i / (dx - 1)) * (w * 0.62) : w * 0.31);
    for (const s of [-1, 1]) {
      const dm = new THREE.BoxGeometry(1.15, 1.45, 0.9);
      dm.translate(px, y + roofH * 0.42, z + s * (d * 0.42));
      trimParts.push(dm);
      const capD = new THREE.BoxGeometry(1.36, 0.28, 1.1);
      capD.translate(px, y + roofH * 0.42 + 0.82, z + s * (d * 0.42));
      slateParts.push(capD);
    }
  }
  for (let i = 0; i < dz; i++) {
    const pz = z - (d * 0.62) * 0.5 + (dz > 1 ? (i / (dz - 1)) * (d * 0.62) : d * 0.31);
    for (const s of [-1, 1]) {
      const dm = new THREE.BoxGeometry(0.9, 1.45, 1.15);
      dm.translate(x + s * (w * 0.42), y + roofH * 0.42, pz);
      trimParts.push(dm);
      const capD = new THREE.BoxGeometry(1.1, 0.28, 1.36);
      capD.translate(x + s * (w * 0.42), y + roofH * 0.42 + 0.82, pz);
      slateParts.push(capD);
    }
  }

  for (const cxOff of [-w * 0.28, w * 0.28]) {
    const ch = new THREE.BoxGeometry(0.95, 2.3, 0.72);
    ch.translate(x + cxOff, y + roofH + 1.0, z);
    chimneyParts.push(ch);
  }
}

function addBoulevardTree(leavesParts, trunkParts, x, y, z, scale = 1, seed = 0) {
  const th = (3.4 + (seed % 3) * 0.4) * scale;
  const trunk = new THREE.CylinderGeometry(0.24 * scale, 0.36 * scale, th, 7);
  trunk.translate(x, y + th * 0.5, z);
  trunkParts.push(trunk);

  const offsets = [
    [0, 1.15, 0, 2.35, 1.95, 2.35],
    [1.35, 0.35, 0.9, 1.65, 1.5, 1.65],
    [-1.25, 0.45, -0.85, 1.7, 1.55, 1.7],
    [0.3, 0.2, -1.35, 1.5, 1.35, 1.5],
    [-0.95, 0.25, 1.1, 1.55, 1.4, 1.55],
  ];
  for (let i = 0; i < offsets.length; i++) {
    const [ox, oy, oz, sx, sy, sz] = offsets[i];
    const puff = new THREE.IcosahedronGeometry(1.0, 0);
    puff.scale(sx * scale, sy * scale, sz * scale);
    puff.rotateY(seed + i * 1.3);
    puff.rotateX(i * 0.25);
    puff.translate(x + ox * scale, y + th + oy * scale, z + oz * scale);
    leavesParts.push(puff);
  }
}

/**
 * Builds the true under-deck ExtrudeGeometry multi-arch stone bridge cleanly spanning
 * z ∈ [-13.5, +13.5] across the 26m-wide Grand Canal.
 */
function addStoneArchBridge(wallParts, quayParts, trimParts, ironParts, lampGlowParts, brX, qy, brW = 11.2, arches = 2) {
  const brTopY = qy + 0.92;
  const shape = new THREE.Shape();
  shape.moveTo(-13.5, 0.05);
  shape.lineTo(13.5, 0.05);
  shape.lineTo(13.5, brTopY);
  shape.lineTo(-13.5, brTopY);
  shape.closePath();

  const spanW = 24.4 / arches;
  const archR = spanW * 0.4;
  for (let a = 0; a < arches; a++) {
    const ac = -12.2 + (a + 0.5) * spanW;
    const hole = new THREE.Path();
    hole.moveTo(ac - archR, 0.05);
    for (let i = 0; i <= 16; i++) {
      const ang = Math.PI - (i / 16) * Math.PI;
      hole.lineTo(ac + Math.cos(ang) * archR, 0.24 + Math.sin(ang) * 1.82);
    }
    hole.lineTo(ac + archR, 0.05);
    hole.closePath();
    shape.holes.push(hole);
  }

  const geo = new THREE.ExtrudeGeometry(shape, { depth: brW, bevelEnabled: false });
  geo.translate(0, 0, -brW * 0.5);
  geo.rotateY(HALF_PI);
  geo.translate(brX, 0, 0);
  wallParts.push(geo);

  // Cutwater noses between arches
  for (let p = 1; p < arches; p++) {
    const pz = -12.2 + p * spanW;
    for (const side of [-1, 1]) {
      const nose = new THREE.CylinderGeometry(1.05, 1.25, qy + 0.72, 6);
      nose.translate(brX + side * (brW * 0.5 + 0.45), (qy + 0.72) * 0.5, pz);
      trimParts.push(nose);
    }
  }

  const road = new THREE.BoxGeometry(brW + 0.4, 0.24, 27.4);
  road.translate(brX, brTopY + 0.12, 0);
  quayParts.push(road);

  for (const side of [-1, 1]) {
    const rail = new THREE.BoxGeometry(0.66, 0.96, 27.2);
    rail.translate(brX + side * (brW * 0.5 - 0.15), brTopY + 0.62, 0);
    trimParts.push(rail);
    const cap = new THREE.BoxGeometry(0.92, 0.22, 27.4);
    cap.translate(brX + side * (brW * 0.5 - 0.15), brTopY + 1.16, 0);
    trimParts.push(cap);
    for (const lz of [-8.0, 0, 8.0]) {
      const post = new THREE.CylinderGeometry(0.11, 0.17, 3.8, 7);
      post.translate(brX + side * (brW * 0.5 - 0.18), brTopY + 2.9, lz);
      ironParts.push(post);
      const globe = new THREE.SphereGeometry(0.28, 8, 6);
      globe.translate(brX + side * (brW * 0.5 - 0.18), brTopY + 4.95, lz);
      lampGlowParts.push(globe);
    }
  }
}

/* ------------------------------------------------------------------ */
/* Main Builder — Full Main-City-Scale Country of Lumière (296×228m)  */
/* ------------------------------------------------------------------ */

export function buildLumiereCanal(world, materials, textures, colliders, activities) {
  const cx = LUMIERE_CENTER.x;
  const cz = LUMIERE_CENTER.z;
  const qy = LUMIERE_QUAY_Y;

  const group = new THREE.Group();
  group.name = 'lumiere-canal';
  group.position.set(cx, 0, cz);
  world.add(group);

  activities.push(
    {
      id: 'lumiere-bouquinistes',
      x: cx + 22,
      z: cz - 16,
      radius: 7.5,
      text: 'Browse the Parisian Bouquinistes along the Grand Canal',
      type: 'lumiere',
    },
    {
      id: 'lumiere-fountain',
      x: cx - 2,
      z: cz - 52,
      radius: 8.5,
      text: 'Admire the Baroque Fountain of Place Royale',
      type: 'lumiere-fountain',
    },
    {
      id: 'lumiere-galerie',
      x: cx + 2,
      z: cz + 56,
      radius: 9.0,
      text: 'Step beneath the sunlit skylight vault of the Grand Galerie',
      type: 'lumiere-galerie',
    },
  );

  // Materials — paired directly with Crestfall's main-city PBR normal/roughness/weathering pipeline!
  const cityPavingMat = new THREE.MeshStandardMaterial({
    map: textures.paving,
    normalMap: textures.pavingNormal,
    normalScale: new THREE.Vector2(1.32, 1.32),
    roughnessMap: textures.pavingRough,
    color: 0xe6dbc6,
    roughness: 0.9,
    envMapIntensity: 1.25,
  });

  const plazaFlagstoneMat = new THREE.MeshStandardMaterial({
    map: textures.plaza,
    normalMap: textures.plazaNormal,
    normalScale: new THREE.Vector2(1.38, 1.38),
    roughnessMap: textures.plazaRough,
    color: 0xece0cb,
    roughness: 0.86,
    envMapIntensity: 1.3,
  });

  const ashlarMat = materials.ashlar;
  const trimStoneMat = new THREE.MeshStandardMaterial({
    map: textures.ashlar,
    normalMap: textures.ashlarNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    color: 0xece1ce,
    roughness: 0.72,
    metalness: 0.04,
  });

  const slateBlueRoofMat = new THREE.MeshStandardMaterial({
    map: textures.slate,
    normalMap: textures.slateNormal,
    normalScale: new THREE.Vector2(1.28, 1.28),
    roughnessMap: textures.slateRough,
    color: 0x455888,
    roughness: 0.88,
    metalness: 0.14,
  });

  const darkGothicSlateMat = new THREE.MeshStandardMaterial({
    map: textures.slate,
    normalMap: textures.slateNormal,
    normalScale: new THREE.Vector2(1.35, 1.35),
    color: 0x2c3448,
    roughness: 0.74,
    metalness: 0.22,
  });

  const zincGreyRoofMat = new THREE.MeshStandardMaterial({
    map: textures.slate,
    normalMap: textures.slateNormal,
    normalScale: new THREE.Vector2(1.0, 1.0),
    color: 0x627086,
    roughness: 0.56,
    metalness: 0.34,
  });

  const terraRoofMat = materials.roofMats[0];
  const chimneyMat = materials.plasters[2];
  const ironMat = materials.iron;
  const rockMat = materials.rock;
  const trunkMat = materials.trunk;

  const bouquinisteGreenMat = new THREE.MeshStandardMaterial({
    color: 0x2a5c48,
    roughness: 0.62,
    metalness: 0.16,
  });

  const lampGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfff5d8,
    emissive: 0xffc668,
    emissiveIntensity: 1.65,
    roughness: 0.25,
  });

  const amberGlassMat = materials.windowPaneLit;

  const skylightGlassMat = new THREE.MeshStandardMaterial({
    color: 0xe6f2ff,
    emissive: 0xaad4ff,
    emissiveIntensity: 0.75,
    transparent: true,
    opacity: 0.72,
    roughness: 0.18,
    metalness: 0.25,
    side: THREE.DoubleSide,
  });

  const lushGreenLeafMat = new THREE.MeshStandardMaterial({
    color: 0x2f5e32,
    roughness: 0.88,
    flatShading: true,
  });

  const autumnGoldLeafMat = new THREE.MeshStandardMaterial({
    color: 0xc88432,
    roughness: 0.88,
    flatShading: true,
  });

  const autumnCrimsonLeafMat = new THREE.MeshStandardMaterial({
    color: 0xb64b2e,
    roughness: 0.88,
    flatShading: true,
  });

  const woodBoatMat = new THREE.MeshStandardMaterial({
    color: 0x6c4830,
    roughness: 0.82,
  });

  // Normal-mapped Haussmann cream-sandstone facade materials (paired with Crestfall plasterNormal!)
  const facadeMats = [
    new THREE.MeshStandardMaterial({ map: makeHaussmannWindowOverlay('#e8d5bc', '#f2e8d8', '#425270', 4, 4, 1), normalMap: textures.plasterNormal, normalScale: new THREE.Vector2(0.55, 0.55), roughness: 0.8 }),
    new THREE.MeshStandardMaterial({ map: makeHaussmannWindowOverlay('#e0c4a6', '#efe4d4', '#4e5b70', 5, 4, 2), normalMap: textures.plasterNormal, normalScale: new THREE.Vector2(0.55, 0.55), roughness: 0.8 }),
    new THREE.MeshStandardMaterial({ map: makeHaussmannWindowOverlay('#dfd2c2', '#f0e8dc', '#3b4d68', 4, 4, 3), normalMap: textures.plasterNormal, normalScale: new THREE.Vector2(0.55, 0.55), roughness: 0.8 }),
    new THREE.MeshStandardMaterial({ map: makeHaussmannWindowOverlay('#d8b8a2', '#f0e5d6', '#564c64', 3, 4, 4), normalMap: textures.plasterNormal, normalScale: new THREE.Vector2(0.55, 0.55), roughness: 0.8 }),
  ];

  // Merged geometry buckets (zero draw-call explosion across the entire 296×228m capital!)
  const quayParts = [];
  const wallParts = [];
  const trimParts = [];
  const slateParts = [];
  const darkSlateParts = [];
  const zincParts = [];
  const terraParts = [];
  const chimneyParts = [];
  const greenParts = [];
  const ironParts = [];
  const lampGlowParts = [];
  const amberGlassParts = [];
  const leafGreenParts = [];
  const leafGoldParts = [];
  const leafRedParts = [];
  const trunkParts = [];

  /* ---- 1. FULL 296×228m PAVED CITY FOUNDATION & 278×26m GRAND CANAL ---- */
  // North terrace: x[-148..148], z[-114..-13]
  const nTerrace = new THREE.BoxGeometry(296, qy, 101);
  nTerrace.translate(0, qy * 0.5, -63.5);
  quayParts.push(nTerrace);

  // South terrace: x[-148..148], z[+13..+114]
  const sTerrace = new THREE.BoxGeometry(296, qy, 101);
  sTerrace.translate(0, qy * 0.5, 63.5);
  quayParts.push(sTerrace);

  // West & east end caps enclosing the canal basin
  for (const sx of [-143.5, 143.5]) {
    const cap = new THREE.BoxGeometry(9, qy, 26);
    cap.translate(sx, qy * 0.5, 0);
    quayParts.push(cap);
  }

  // Flagstone ceremonial plaza carpet at Place Royale (matching Crestfall Piazza)
  const royalePlaza = new THREE.Mesh(new THREE.PlaneGeometry(78, 56), plazaFlagstoneMat);
  royalePlaza.rotation.x = -HALF_PI;
  royalePlaza.position.set(-2, qy + 0.025, -54);
  royalePlaza.receiveShadow = true;
  group.add(royalePlaza);

  // Checkered marble floor inside the walkable Grand Galerie
  const galerieFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(74, 15.6),
    new THREE.MeshStandardMaterial({ map: makeCheckeredMarbleTexture(), roughness: 0.28, metalness: 0.12 }),
  );
  galerieFloor.rotation.x = -HALF_PI;
  galerieFloor.position.set(2, qy + 0.03, 56);
  galerieFloor.receiveShadow = true;
  group.add(galerieFloor);

  // Shimmering emerald-teal Grand Canal water (278×26m)
  const canalWaterTex = makeCanalWaterTexture();
  const canalWaterMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(278, 26.4),
    new THREE.MeshStandardMaterial({
      map: canalWaterTex,
      color: 0x6ea892,
      roughness: 0.22,
      metalness: 0.36,
      envMapIntensity: 1.45,
    }),
  );
  canalWaterMesh.rotation.x = -HALF_PI;
  canalWaterMesh.position.y = LUMIERE_WATER_Y;
  canalWaterMesh.receiveShadow = true;
  group.add(canalWaterMesh);

  const bed = new THREE.Mesh(new THREE.PlaneGeometry(278, 26.4), new THREE.MeshBasicMaterial({ color: 0x1c362e }));
  bed.rotation.x = -HALF_PI;
  bed.position.y = 0.08;
  group.add(bed);

  // Ashlar embankment retaining walls & low parapet balustrades along both canal edges
  for (const side of [-1, 1]) {
    const face = new THREE.BoxGeometry(278, qy + 0.14, 1.0);
    face.translate(0, (qy + 0.14) * 0.5, side * 13.15);
    wallParts.push(face);
    const coping = new THREE.BoxGeometry(278.4, 0.26, 1.45);
    coping.translate(0, qy + 0.13, side * 13.22);
    trimParts.push(coping);

    for (const [x0, x1] of [[-137, -58.5], [-53.5, -6.5], [6.5, 69], [81, 137]]) {
      const len = x1 - x0;
      const para = new THREE.BoxGeometry(len, 0.72, 0.48);
      para.translate((x0 + x1) * 0.5, qy + 0.48, side * 13.15);
      trimParts.push(para);
    }
  }

  // Soft outer perimeter stone seawall/plinth lip grounding the city cleanly in the valley
  for (const side of [-1, 1]) {
    const edgeZ = new THREE.BoxGeometry(297, 0.65, 1.2);
    edgeZ.translate(0, qy * 0.5, side * 114);
    wallParts.push(edgeZ);
  }
  for (const sx of [-148, 148]) {
    const edgeX = new THREE.BoxGeometry(1.2, 0.65, 229);
    edgeX.translate(sx, qy * 0.5, 0);
    wallParts.push(edgeX);
  }

  // Gentle south/north boulevard approach ramps so walking seamlessly crosses onto the quays
  for (const [rx, rz, rot] of [[0, -116, 0], [0, 116, Math.PI]]) {
    const ramp = new THREE.BoxGeometry(18, 0.4, 6);
    ramp.rotateX(rot === 0 ? 0.24 : -0.24);
    ramp.translate(rx, qy * 0.5, rz);
    quayParts.push(ramp);
  }

  /* ---- 2. THREE CANAL BRIDGES (2 Multi-Arch Stone + 1 Ring-Rail Footbridge) ---- */
  addStoneArchBridge(wallParts, quayParts, trimParts, ironParts, lampGlowParts, 0, qy, 12.2, 2);
  addStoneArchBridge(wallParts, quayParts, trimParts, ironParts, lampGlowParts, 75, qy, 10.6, 3);

  // Delicate wrought-iron footbridge with interlocking ring balustrades (image_75b82735.png)
  const fbX = -56;
  const fbDeck = new THREE.BoxGeometry(4.6, 0.34, 27.6);
  fbDeck.translate(fbX, qy + 0.92, 0);
  quayParts.push(fbDeck);
  for (const side of [-1, 1]) {
    const railTop = new THREE.BoxGeometry(0.14, 0.14, 26.8);
    railTop.translate(fbX + side * 2.15, qy + 2.02, 0);
    ironParts.push(railTop);
    for (let z = -12; z <= 12; z += 1.6) {
      const ring = new THREE.TorusGeometry(0.46, 0.055, 6, 12);
      ring.rotateY(HALF_PI);
      ring.translate(fbX + side * 2.15, qy + 1.54, z);
      ironParts.push(ring);
    }
  }

  /* ---- 3. BUILDING HELPER (uses exact Crestfall PBR materials + colliders) ---- */
  const addHaussmannBlock = (bx, bz, bw, bh, bd, matIdx, roofType = 'mansard', dx = 3, dz = 2) => {
    const body = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), facadeMats[matIdx % facadeMats.length]);
    body.position.set(bx, qy + bh * 0.5, bz);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);
    colliders.boxes.push({
      x: cx + bx,
      z: cz + bz,
      hw: bw * 0.5 + 0.3,
      hd: bd * 0.5 + 0.3,
      minY: 0,
      maxY: qy + bh + 4,
    });
    if (roofType === 'mansard') {
      addMansardRoof(slateParts, trimParts, chimneyParts, bx, qy + bh, bz, bw + 0.5, bd + 0.5, 4.0, dx, dz);
    } else if (roofType === 'zinc') {
      addMansardRoof(zincParts, trimParts, chimneyParts, bx, qy + bh, bz, bw + 0.5, bd + 0.5, 3.4, dx, dz);
    } else {
      const rB = Math.hypot(bw + 0.5, bd + 0.5) * 0.5;
      const hip = new THREE.ConeGeometry(rB, 3.8, 4);
      hip.rotateY(Math.PI / 4);
      hip.scale((bw + 0.5) / (rB * Math.SQRT2), 1, (bd + 0.5) / (rB * Math.SQRT2));
      hip.translate(bx, qy + bh + 1.9, bz);
      terraParts.push(hip);
    }
  };

  /* ---- 4. PLACE ROYALE & 3-TIER BAROQUE FOUNTAIN (image_d296f4de.png) ---- */
  const fX = -2;
  const fZ = -54;
  // Sweeping neoclassical colonnaded wings framing Place Royale
  const addColonnadeWing = (wx, wz, len, rotY) => {
    const cg = new THREE.Group();
    cg.position.set(wx, qy, wz);
    cg.rotation.y = rotY;
    const back = new THREE.Mesh(new THREE.BoxGeometry(len, 12.2, 6.5), materials.plasters[0]);
    back.position.set(0, 6.1, -3.25);
    back.castShadow = true;
    back.receiveShadow = true;
    cg.add(back);
    const colParts = [];
    const pedParts = [];
    const cnt = Math.max(4, Math.floor(len / 4.2));
    for (let i = 0; i <= cnt; i++) {
      const px = -len * 0.5 + 1.5 + (i / cnt) * (len - 3.0);
      const col = new THREE.CylinderGeometry(0.42, 0.52, 8.6, 8);
      col.translate(px, 4.3, 1.4);
      colParts.push(col);
    }
    const entab = new THREE.BoxGeometry(len + 0.8, 2.8, 3.2);
    entab.translate(0, 10.2, 0.8);
    pedParts.push(entab);
    // Classical flat triangular pediment centered cleanly atop the colonnade
    const pedShape = new THREE.Shape();
    pedShape.moveTo(-10.5, 0);
    pedShape.lineTo(10.5, 0);
    pedShape.lineTo(0, 3.2);
    pedShape.closePath();
    const ped = new THREE.ExtrudeGeometry(pedShape, { depth: 2.8, bevelEnabled: false });
    ped.translate(0, 11.6, -0.2);
    pedParts.push(ped);
    const colsMesh = new THREE.Mesh(mergeSafe(colParts, false), trimStoneMat);
    colsMesh.castShadow = true;
    cg.add(colsMesh);
    cg.add(new THREE.Mesh(mergeSafe(pedParts, false), trimStoneMat));
    group.add(cg);
  };
  addColonnadeWing(-2, -85, 76, 0);
  addColonnadeWing(-44, -54, 54, HALF_PI);
  addColonnadeWing(40, -54, 54, -HALF_PI);

  // Monumental 3-tier sculpted Baroque Fountain in the heart of Place Royale
  const fBasin = new THREE.CylinderGeometry(9.2, 9.6, 1.1, 12);
  fBasin.translate(fX, qy + 0.55, fZ);
  trimParts.push(fBasin);
  const fWater = new THREE.Mesh(
    new THREE.CircleGeometry(8.5, 24),
    new THREE.MeshStandardMaterial({ color: 0x5ca6a8, roughness: 0.14, metalness: 0.45 }),
  );
  fWater.rotation.x = -HALF_PI;
  fWater.position.set(fX, qy + 1.12, fZ);
  group.add(fWater);

  const fStem1 = new THREE.CylinderGeometry(1.4, 2.2, 3.4, 10);
  fStem1.translate(fX, qy + 2.4, fZ);
  trimParts.push(fStem1);
  const fBowl1 = new THREE.CylinderGeometry(5.2, 1.8, 1.1, 12);
  fBowl1.translate(fX, qy + 4.3, fZ);
  trimParts.push(fBowl1);
  const fStem2 = new THREE.CylinderGeometry(0.95, 1.3, 2.8, 10);
  fStem2.translate(fX, qy + 6.0, fZ);
  trimParts.push(fStem2);
  const fBowl2 = new THREE.CylinderGeometry(3.2, 1.1, 0.85, 12);
  fBowl2.translate(fX, qy + 7.5, fZ);
  trimParts.push(fBowl2);
  const fFinial = new THREE.SphereGeometry(0.75, 10, 8);
  fFinial.translate(fX, qy + 8.6, fZ);
  trimParts.push(fFinial);

  // 4 plinth bollards around the fountain
  for (const [ox, oz] of [[-11, -11], [11, -11], [-11, 11], [11, 11]]) {
    const bp = new THREE.BoxGeometry(1.8, 2.4, 1.8);
    bp.translate(fX + ox, qy + 1.2, fZ + oz);
    wallParts.push(bp);
    const orb = new THREE.SphereGeometry(0.65, 8, 6);
    orb.translate(fX + ox, qy + 2.9, fZ + oz);
    trimParts.push(orb);
  }

  // Animated arcing fountain spray jets
  const jetMat = new THREE.MeshBasicMaterial({
    color: 0xdff6ff,
    transparent: true,
    opacity: 0.68,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const jets = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(fX + Math.cos(a) * 1.4, qy + 4.8, fZ + Math.sin(a) * 1.4),
      new THREE.Vector3(fX + Math.cos(a) * 4.5, qy + 7.8, fZ + Math.sin(a) * 4.5),
      new THREE.Vector3(fX + Math.cos(a) * 7.4, qy + 1.2, fZ + Math.sin(a) * 7.4),
    );
    const jMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.14, 5, false), jetMat);
    group.add(jMesh);
    jets.push(jMesh);
  }

  /* ---- 5. CATHÉDRALE NOTRE-LUMIÈRE (image_75b82735.png) — North-East Quay ---- */
  const cathX = 94;
  const cathZ = -48;
  // Main Gothic nave & choir
  const cNave = new THREE.BoxGeometry(18, 21, 46);
  cNave.translate(cathX, qy + 10.5, cathZ);
  wallParts.push(cNave);
  const cRoof = new THREE.ConeGeometry(16, 10, 4);
  cRoof.rotateY(Math.PI / 4);
  cRoof.scale(0.84, 1.0, 2.04);
  cRoof.translate(cathX, qy + 26, cathZ);
  darkSlateParts.push(cRoof);
  // Twin square west bell towers flanking the canal-side facade
  for (const txOff of [-7.5, 7.5]) {
    const tBody = new THREE.BoxGeometry(7.2, 34, 7.6);
    tBody.translate(cathX + txOff, qy + 17, cathZ + 22);
    wallParts.push(tBody);
    const tCap = new THREE.BoxGeometry(7.8, 1.2, 8.2);
    tCap.translate(cathX + txOff, qy + 34.6, cathZ + 22);
    trimParts.push(tCap);
  }
  // Soaring Gothic needle *flèche* spire (54m tall!)
  const fleche = new THREE.ConeGeometry(2.1, 24, 8);
  fleche.translate(cathX, qy + 39, cathZ - 4);
  darkSlateParts.push(fleche);
  // Sweeping flying buttresses along both east & west nave walls
  for (let bz = -16; bz <= 12; bz += 7) {
    for (const side of [-1, 1]) {
      const pier = new THREE.BoxGeometry(2.4, 14, 1.8);
      pier.translate(cathX + side * 14.5, qy + 7, cathZ + bz);
      trimParts.push(pier);
      const flyer = new THREE.TubeGeometry(new THREE.LineCurve3(
        new THREE.Vector3(cathX + side * 14.0, qy + 13.5, cathZ + bz),
        new THREE.Vector3(cathX + side * 8.8, qy + 19.2, cathZ + bz),
      ), 3, 0.52, 6, false);
      trimParts.push(flyer);
    }
  }
  // Illuminated stained-glass West Rose Window seated flush on the nave facade with stone surround collar
  const roseCollar = new THREE.TorusGeometry(4.35, 0.42, 8, 28);
  roseCollar.translate(cathX, qy + 17.5, cathZ + 23.08);
  trimParts.push(roseCollar);
  const roseWin = new THREE.Mesh(
    new THREE.CircleGeometry(4.1, 24),
    new THREE.MeshBasicMaterial({ map: makeRoseWindowTexture(), transparent: true }),
  );
  roseWin.position.set(cathX, qy + 17.5, cathZ + 23.16);
  group.add(roseWin);
  colliders.boxes.push({ x: cx + cathX, z: cz + cathZ, hw: 14, hd: 26, minY: 0, maxY: 36 });

  /* ---- 6. CHÂTEAU MONT-LUMIÈRE (image_fe067a47.png) — South-West Tiered Hill Citadel ---- */
  const montX = -82;
  const montZ = 66;
  const crag = new THREE.Mesh(new THREE.CylinderGeometry(24, 38, 15.5, 16), rockMat);
  crag.position.set(montX, qy + 7.2, montZ);
  crag.receiveShadow = true;
  crag.castShadow = true;
  group.add(crag);
  // Stepped rings of cream-stone & blue-slate fairytale townhouses spiraling up the mount
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const bx = montX + Math.cos(a) * 20;
    const bz = montZ + Math.sin(a) * 18;
    const h = 7.5 + (i % 3) * 2.2;
    const body = new THREE.BoxGeometry(8.5, h, 8.2);
    body.rotateY(-a);
    body.translate(bx, qy + 10.5 + h * 0.5, bz);
    trimParts.push(body);
    const roof = new THREE.ConeGeometry(6.6, 5.2, 4);
    roof.rotateY(-a + Math.PI / 4);
    roof.translate(bx, qy + 10.5 + h + 2.6, bz);
    slateParts.push(roof);
  }
  // Upper abbey citadel & soaring needle spire turrets
  const keepBase = new THREE.BoxGeometry(16, 18, 16);
  keepBase.translate(montX, qy + 23, montZ);
  trimParts.push(keepBase);
  for (const [ox, oz, th, rr] of [
    [0, 0, 26, 3.8], [-9, -8, 16, 2.8], [9, -8, 18, 2.9], [-9, 8, 14, 2.6], [9, 8, 17, 2.8],
  ]) {
    const tur = new THREE.CylinderGeometry(rr * 0.85, rr, th, 10);
    tur.translate(montX + ox, qy + 22 + th * 0.5, montZ + oz);
    trimParts.push(tur);
    const cone = new THREE.ConeGeometry(rr * 1.15, rr * 4.2, 10);
    cone.translate(montX + ox, qy + 22 + th + rr * 2.1, montZ + oz);
    slateParts.push(cone);
  }
  colliders.circles.push({ x: cx + montX, z: cz + montZ, r: 26, minY: 0, maxY: 50 });

  /* ---- 7. GOTHIC CLOCKTOWER PALACE & GRAND STAIRCASE (image_dd5c82c8.png) — South-East ---- */
  const clkX = 96;
  const clkZ = 58;
  // Side Gothic wing halls framing the soaring central clocktower
  for (const sx of [-18, 18]) {
    const wing = new THREE.BoxGeometry(20, 18, 16);
    wing.translate(clkX + sx, qy + 9, clkZ);
    darkSlateParts.push(wing);
    const wRoof = new THREE.ConeGeometry(14, 7.5, 4);
    wRoof.rotateY(Math.PI / 4);
    wRoof.scale(1.15, 1.0, 0.9);
    wRoof.translate(clkX + sx, qy + 21.5, clkZ);
    darkSlateParts.push(wRoof);
    // Warm golden glowing lancet Gothic windows
    for (const wx of [-6, 0, 6]) {
      const wg = new THREE.BoxGeometry(2.8, 9.5, 0.5);
      wg.translate(clkX + sx + wx, qy + 8.5, clkZ - 8.1);
      amberGlassParts.push(wg);
    }
  }
  // Soaring Gothic Clocktower (56m tall!)
  const clkBody = new THREE.BoxGeometry(11.5, 36, 11.5);
  clkBody.translate(clkX, qy + 18, clkZ);
  darkSlateParts.push(clkBody);
  const clkSpire = new THREE.ConeGeometry(6.8, 22, 8);
  clkSpire.translate(clkX, qy + 47, clkZ);
  darkSlateParts.push(clkSpire);
  // Twin flanking needle pinnacles
  for (const px of [-6.8, 6.8]) {
    const pt = new THREE.CylinderGeometry(1.4, 1.9, 26, 8);
    pt.translate(clkX + px, qy + 23, clkZ - 5.2);
    darkSlateParts.push(pt);
    const pc = new THREE.ConeGeometry(1.9, 10, 8);
    pc.translate(clkX + px, qy + 41, clkZ - 5.2);
    darkSlateParts.push(pc);
  }
  // Illuminated glowing golden clock faces facing north (canal) & west
  const clkTex = makeClockFaceTexture();
  const clkFaceMat = new THREE.MeshBasicMaterial({ map: clkTex, transparent: true });
  const clkNorth = new THREE.Mesh(new THREE.CircleGeometry(3.8, 24), clkFaceMat);
  clkNorth.position.set(clkX, qy + 29, clkZ - 5.95);
  clkNorth.rotation.y = Math.PI;
  group.add(clkNorth);
  const clkWest = new THREE.Mesh(new THREE.CircleGeometry(3.8, 24), clkFaceMat);
  clkWest.position.set(clkX - 5.95, qy + 29, clkZ);
  clkWest.rotation.y = -HALF_PI;
  group.add(clkWest);
  // Warm arched ground portal & semicircular stepped grand staircase
  const portalGlow = new THREE.BoxGeometry(5.6, 8.2, 0.6);
  portalGlow.translate(clkX, qy + 4.1, clkZ - 5.85);
  amberGlassParts.push(portalGlow);
  for (let s = 0; s < 5; s++) {
    const st = new THREE.Mesh(new THREE.CylinderGeometry(8.5 + s * 1.4, 9.0 + s * 1.4, 0.45, 16, 1, false, Math.PI, Math.PI), ashlarMat);
    st.position.set(clkX, qy + (5 - s) * 0.45, clkZ - 6.0);
    st.receiveShadow = true;
    group.add(st);
  }
  colliders.boxes.push({ x: cx + clkX, z: cz + clkZ, hw: 28, hd: 10, minY: 0, maxY: 48 });

  /* ---- 8. GRAND GALERIE GLASS-VAULTED ART HALL (image_f60daf0a.png) — South-Central ---- */
  const galX = 2;
  const galZ = 56;
  const galLen = 76;
  for (const sz of [-8.8, 8.8]) {
    const gw = new THREE.Mesh(new THREE.BoxGeometry(galLen, 11.5, 1.8), materials.plasters[0]);
    gw.position.set(galX, qy + 5.75, galZ + sz);
    gw.castShadow = true;
    gw.receiveShadow = true;
    group.add(gw);
    // Warm gilded wall sconces & framed mural hints along the gallery
    for (let x = -30; x <= 30; x += 12) {
      const col = new THREE.CylinderGeometry(0.45, 0.55, 10.5, 8);
      col.translate(galX + x, qy + 5.25, galZ + sz * 0.85);
      trimParts.push(col);
      const sconce = new THREE.SphereGeometry(0.32, 8, 6);
      sconce.translate(galX + x + 5, qy + 4.8, galZ + sz * 0.85);
      lampGlowParts.push(sconce);
    }
  }
  // Vaulted glass skylight ridge spanning the entire hall length
  const vault = new THREE.Mesh(
    new THREE.CylinderGeometry(9.0, 9.0, galLen, 16, 1, true, 0, Math.PI),
    skylightGlassMat,
  );
  vault.rotation.z = HALF_PI;
  vault.position.set(galX, qy + 11.4, galZ);
  group.add(vault);
  // Vaulted dark coffered brass-ribbed end arches & glowing end clerestory glass tympanums
  for (const ex of [-galLen * 0.5, 0, galLen * 0.5]) {
    const arch = new THREE.TorusGeometry(9.1, 0.62, 6, 20, Math.PI);
    arch.rotateY(HALF_PI);
    arch.translate(galX + ex, qy + 11.4, galZ);
    trimParts.push(arch);
    if (ex !== 0) {
      const tymp = new THREE.Mesh(new THREE.CircleGeometry(8.8, 20, 0, Math.PI), skylightGlassMat);
      tymp.rotation.y = ex < 0 ? -HALF_PI : HALF_PI;
      tymp.position.set(galX + ex, qy + 11.4, galZ);
      group.add(tymp);
      const beam = new THREE.BoxGeometry(0.9, 1.0, 18.2);
      beam.translate(galX + ex, qy + 11.4, galZ);
      trimParts.push(beam);
    }
  }

  /* ---- 9. DENSE HAUSSMANN WATERFRONT & AVENUE NEIGHBORHOODS (Full 296×228m!) ---- */
  const blocks = [
    // North-west boulevard facing the Grand Canal (x: -132..-56)
    [-124, -36, 18, 12.2, 16, 0, 'mansard', 3, 2],
    [-102, -36, 18, 11.4, 16, 1, 'zinc', 3, 2],
    [-80, -36, 18, 13.0, 16, 2, 'mansard', 3, 2],
    [-124, -68, 22, 11.6, 18, 3, 'terra', 4, 2],
    [-98, -68, 22, 12.4, 18, 0, 'mansard', 3, 2],
    [-72, -68, 20, 11.2, 18, 2, 'zinc', 3, 2],
    [-112, -96, 24, 10.6, 16, 1, 'mansard', 3, 2],
    [-80, -96, 24, 11.4, 16, 3, 'terra', 3, 2],

    // North-east boulevard between Place Royale & Cathédrale
    [54, -36, 16, 12.6, 16, 0, 'mansard', 3, 2],
    [126, -36, 18, 11.8, 16, 1, 'zinc', 3, 2],
    [126, -68, 18, 12.2, 18, 2, 'mansard', 3, 2],
    [56, -86, 20, 11.4, 16, 0, 'mansard', 3, 2],
    [126, -96, 20, 10.8, 16, 3, 'terra', 3, 2],

    // South bank hero Palais de Lumière row (east of Pont Royal)
    [22, 28, 18, 12.8, 15, 0, 'mansard', 3, 2],
    [42, 28, 16, 14.0, 15, 0, 'mansard', 3, 2],
    [60, 28, 14, 12.2, 15, 2, 'zinc', 2, 2],
    [94, 28, 18, 11.6, 15, 1, 'mansard', 3, 2],
    [118, 28, 18, 12.8, 15, 3, 'terra', 3, 2],
    [134, 62, 14, 11.4, 18, 2, 'mansard', 2, 2],
    [46, 94, 22, 11.2, 16, 0, 'mansard', 4, 2],
    [76, 94, 22, 10.8, 16, 1, 'terra', 3, 2],
    [108, 94, 22, 12.0, 16, 2, 'zinc', 3, 2],

    // South bank west of Pont Royal framing Mont-Lumière
    [-18, 28, 16, 12.0, 15, 2, 'mansard', 3, 2],
    [-38, 28, 16, 11.2, 15, 1, 'zinc', 3, 2],
    [-76, 28, 18, 12.4, 15, 0, 'mansard', 3, 2],
    [-100, 28, 18, 10.8, 15, 3, 'terra', 3, 2],
    [-124, 28, 18, 12.6, 15, 2, 'mansard', 3, 2],
    [-128, 66, 18, 11.8, 20, 1, 'mansard', 3, 2],
    [-128, 94, 22, 11.2, 16, 0, 'terra', 3, 2],
    [-16, 94, 22, 11.8, 16, 2, 'mansard', 3, 2],
    [14, 94, 22, 11.4, 16, 1, 'zinc', 3, 2],
  ];
  for (const b of blocks) addHaussmannBlock(...b);

  /* ---- 10. BOUQUINISTE BOOKSTALLS, BOATHOUSE & RIVERSIDE TREES ---- */
  for (let bx = -126; bx <= 126; bx += 10) {
    if (Math.abs(bx) < 10 || Math.abs(bx - 75) < 9 || Math.abs(bx + 56) < 6) continue;
    const box = new THREE.BoxGeometry(2.8, 1.05, 0.95);
    box.translate(bx, qy + 1.05, -14.0);
    greenParts.push(box);
    const lid = new THREE.BoxGeometry(2.85, 0.08, 0.95);
    lid.rotateX(-0.92);
    lid.translate(bx, qy + 1.78, -13.75);
    greenParts.push(lid);
  }

  // Riverside boathouse moored beside the cathedral (image_75b82735.png)
  const bh = new THREE.Mesh(new THREE.BoxGeometry(11.5, 3.2, 5.2), woodBoatMat);
  bh.position.set(108, LUMIERE_WATER_Y + 1.4, -9.2);
  group.add(bh);
  const bhRoof = new THREE.ConeGeometry(7.2, 2.2, 4);
  bhRoof.rotateY(Math.PI / 4);
  bhRoof.scale(1.25, 1.0, 0.56);
  bhRoof.translate(108, LUMIERE_WATER_Y + 4.1, -9.2);
  darkSlateParts.push(bhRoof);

  // Lush emerald & autumn-gold/crimson riverside avenue trees (image_75b82735.png)
  for (let tx = -132; tx <= 132; tx += 14) {
    if (Math.abs(tx) < 10 || Math.abs(tx - 75) < 9 || Math.abs(tx + 56) < 5) continue;
    const nearCath = tx > 58 && tx < 124;
    const targetN = nearCath ? (tx % 28 === 0 ? leafRedParts : leafGoldParts) : leafGreenParts;
    addBoulevardTree(targetN, trunkParts, tx, qy, -19.2, 1.0 + (Math.abs(tx) % 3) * 0.12, tx * 0.31);
    addBoulevardTree(leafGreenParts, trunkParts, tx, qy, 19.2, 0.96 + (Math.abs(tx) % 3) * 0.12, tx * 0.47 + 2);
  }

  // Place Royale perimeter street trees & framing cypresses
  for (const [px, pz] of [[-32, -32], [28, -32], [-32, -76], [28, -76]]) {
    addBoulevardTree(leafGreenParts, trunkParts, px, qy, pz, 1.05, px + pz);
  }
  const cySpots = [
    [-142, -104], [142, -104], [-142, 104], [142, 104],
    [-46, 108], [46, 108], [-46, -108], [46, -108],
  ];
  for (let i = 0; i < cySpots.length; i++) {
    buildOrganicCypressParts(leafGreenParts, trunkParts, cySpots[i][0], cySpots[i][1], 1.15, i * 2.1);
  }

  // Vintage Parisian iron streetlamps lining the canal embankments & Place Royale
  for (let lx = -124; lx <= 124; lx += 22) {
    if (Math.abs(lx) < 10 || Math.abs(lx - 75) < 9) continue;
    for (const side of [-1, 1]) {
      const post = new THREE.CylinderGeometry(0.11, 0.18, 4.2, 7);
      post.translate(lx, qy + 2.1, side * 14.8);
      ironParts.push(post);
      const globe = new THREE.SphereGeometry(0.28, 8, 6);
      globe.translate(lx, qy + 4.4, side * 14.8);
      lampGlowParts.push(globe);
    }
  }

  /* ---- 11. 58m LATTICE IRON SPIRE (*La Flèche de Lumière*) — West Horizon ---- */
  const spX = -132;
  const spZ = -2;
  for (const [ox, oz] of [[-3.6, -3.6], [3.6, -3.6], [-3.6, 3.6], [3.6, 3.6]]) {
    ironParts.push(new THREE.TubeGeometry(new THREE.LineCurve3(
      new THREE.Vector3(spX + ox, qy, spZ + oz),
      new THREE.Vector3(spX + ox * 0.15, qy + 42, spZ + oz * 0.15),
    ), 6, 0.42, 6, false));
  }
  for (let tier = 0; tier < 5; tier++) {
    const h = qy + 7.5 + tier * 7.8;
    const rad = 3.0 - tier * 0.52;
    const ring = new THREE.BoxGeometry(rad * 2, 0.5, rad * 2);
    ring.translate(spX, h, spZ);
    ironParts.push(ring);
    if (tier < 4) {
      const nextH = qy + 7.5 + (tier + 1) * 7.8;
      const nextRad = 3.0 - (tier + 1) * 0.52;
      for (const s of [-1, 1]) {
        ironParts.push(new THREE.TubeGeometry(new THREE.LineCurve3(
          new THREE.Vector3(spX + s * rad, h, spZ - rad),
          new THREE.Vector3(spX + s * nextRad, nextH, spZ + nextRad),
        ), 2, 0.16, 5, false));
        ironParts.push(new THREE.TubeGeometry(new THREE.LineCurve3(
          new THREE.Vector3(spX + s * rad, h, spZ + rad),
          new THREE.Vector3(spX + s * nextRad, nextH, spZ - nextRad),
        ), 2, 0.16, 5, false));
      }
    }
  }
  const spNeedle = new THREE.ConeGeometry(0.75, 16, 6);
  spNeedle.translate(spX, qy + 50, spZ);
  ironParts.push(spNeedle);

  /* ---- 12. MERGE STATIC BUCKETS (high detail, ultra-low draw calls!) ---- */
  const quayMesh = new THREE.Mesh(mergeSafe(quayParts, false), cityPavingMat);
  quayMesh.receiveShadow = true;
  group.add(quayMesh);
  const wallMesh = new THREE.Mesh(mergeSafe(wallParts, false), ashlarMat);
  wallMesh.castShadow = true;
  wallMesh.receiveShadow = true;
  group.add(wallMesh);
  const trimMesh = new THREE.Mesh(mergeSafe(trimParts, false), trimStoneMat);
  trimMesh.castShadow = true;
  trimMesh.receiveShadow = true;
  group.add(trimMesh);
  const slateMesh = new THREE.Mesh(mergeSafe(slateParts, false), slateBlueRoofMat);
  slateMesh.castShadow = true;
  group.add(slateMesh);
  const darkSlateMesh = new THREE.Mesh(mergeSafe(darkSlateParts, false), darkGothicSlateMat);
  darkSlateMesh.castShadow = true;
  group.add(darkSlateMesh);
  const zincMesh = new THREE.Mesh(mergeSafe(zincParts, false), zincGreyRoofMat);
  zincMesh.castShadow = true;
  group.add(zincMesh);
  const terraMesh = new THREE.Mesh(mergeSafe(terraParts, false), terraRoofMat);
  terraMesh.castShadow = true;
  group.add(terraMesh);
  group.add(new THREE.Mesh(mergeSafe(chimneyParts, false), chimneyMat));
  group.add(new THREE.Mesh(mergeSafe(greenParts, false), bouquinisteGreenMat));
  group.add(new THREE.Mesh(mergeSafe(ironParts, false), ironMat));
  group.add(new THREE.Mesh(mergeSafe(lampGlowParts, false), lampGlowMat));
  group.add(new THREE.Mesh(mergeSafe(amberGlassParts, false), amberGlassMat));

  const lgMesh = new THREE.Mesh(mergeSafe(leafGreenParts, false), lushGreenLeafMat);
  lgMesh.castShadow = true;
  lgMesh.receiveShadow = true;
  group.add(lgMesh);
  if (leafGoldParts.length) group.add(new THREE.Mesh(mergeSafe(leafGoldParts, false), autumnGoldLeafMat));
  if (leafRedParts.length) group.add(new THREE.Mesh(mergeSafe(leafRedParts, false), autumnCrimsonLeafMat));
  group.add(new THREE.Mesh(mergeSafe(trunkParts, false), trunkMat));

  /* ---- 13. ANIMATED MOORED BOATS, HORIZON HAZE & DRIFTING PETALS ---- */
  const boats = [];
  for (const [bx, bz, yaw] of [[-28, -7.8, 0.08], [34, 7.6, -0.05], [-92, 6.2, 0.06], [116, 6.8, -0.07]]) {
    const bg = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.72, 2.1), woodBoatMat);
    hull.position.y = 0.28;
    bg.add(hull);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.92, 1.58), bouquinisteGreenMat);
    cabin.position.set(-0.4, 0.95, 0);
    bg.add(cabin);
    bg.position.set(bx, LUMIERE_WATER_Y, bz);
    bg.rotation.y = yaw;
    group.add(bg);
    boats.push(bg);
  }

  const sunHaze = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: makeSunHazeTexture(),
      transparent: true,
      opacity: 0.6,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  sunHaze.position.set(-124, 24, -4);
  sunHaze.scale.set(92, 58, 1);
  group.add(sunHaze);

  const petalPalette = [0xff6f86, 0x66b8ff, 0xfff0c8, 0xffb347, 0xb88cff, 0xffffff];
  const petalInst = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.46, 0.28),
    new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: 0.92 }),
    96,
  );
  const petalData = [];
  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();
  for (let i = 0; i < 96; i++) {
    tmpColor.setHex(petalPalette[i % petalPalette.length]);
    petalInst.setColorAt(i, tmpColor);
    petalData.push({
      x0: -120 + (i * 23.7) % 240,
      y0: 5 + (i * 7.3) % 28,
      z0: -60 + (i * 17.9) % 120,
      sp: 0.5 + (i % 5) * 0.14,
      ph: i * 1.13,
    });
  }
  petalInst.instanceColor.needsUpdate = true;
  group.add(petalInst);

  return {
    root: group,
    update(t, atmosphere) {
      const night = atmosphere?.palette?.night ?? 0;
      canalWaterTex.offset.x = (t * 0.016) % 1;
      canalWaterTex.offset.y = Math.sin(t * 0.22) * 0.025;
      sunHaze.material.opacity = Math.max(0.08, 0.6 * (1 - night * 0.85));
      jetMat.opacity = 0.56 + Math.sin(t * 3.1) * 0.1;

      for (let i = 0; i < boats.length; i++) {
        boats[i].position.y = LUMIERE_WATER_Y + Math.sin(t * 1.2 + i * 2.1) * 0.08;
        boats[i].rotation.z = Math.sin(t * 0.85 + i * 1.7) * 0.024;
      }

      for (let i = 0; i < petalData.length; i++) {
        const p = petalData[i];
        dummy.position.set(
          p.x0 + Math.sin(t * p.sp + p.ph) * 5.2,
          p.y0 + Math.sin(t * p.sp * 1.5 + p.ph) * 2.0,
          p.z0 + Math.cos(t * p.sp * 0.8 + p.ph) * 3.2,
        );
        dummy.rotation.set(t * 1.4 + p.ph, t * 2.1 + p.ph, t * 0.9);
        dummy.scale.setScalar(0.9 + Math.sin(t + p.ph) * 0.2);
        dummy.updateMatrix();
        petalInst.setMatrixAt(i, dummy.matrix);
      }
      petalInst.instanceMatrix.needsUpdate = true;
    },
  };
}
