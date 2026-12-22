import * as THREE from 'three';
import { mergeSafe, makeGableRoof, buildOrganicCypressParts } from './geometry.js';
import { mulberry32 } from './util.js';
import {
  VANITAS_REGION,
  VANITAS_RIVER_POINTS,
  vanitasLocalHeightAt,
  vanitasLocalToWorld,
  minDistToPolyline,
  smoothstep,
} from './vanitasRegionRules.js';

const HALF_PI = Math.PI / 2;

/* ------------------------------------------------------------------ */
/* Procedural Textures (Zero external fetches)                        */
/* ------------------------------------------------------------------ */

function makeTownhouseFacadeTexture(wallHex, trimHex, cols = 3, rows = 3, seed = 1) {
  const w = 256;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  ctx.fillStyle = wallHex;
  ctx.fillRect(0, 0, w, h);

  // Subtle vertical weathering
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(220,228,255,0.12)');
  g.addColorStop(0.7, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(24,28,48,0.3)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Stone course lines
  ctx.strokeStyle = 'rgba(70,74,104,0.22)';
  ctx.lineWidth = 1.2;
  for (let y = 16; y < h; y += 22) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  const rowH = h / rows;
  const colW = w / cols;
  for (let r = 0; r <= rows; r++) {
    ctx.fillStyle = trimHex;
    ctx.fillRect(0, Math.round(r * rowH) - 4, w, 7);
  }

  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const cx = col * colW + colW * 0.5;
      const winW = colW * 0.42;
      const winH = rowH * 0.58;
      const wx = cx - winW * 0.5;
      const wy = r * rowH + (rowH - winH) * 0.56;

      ctx.fillStyle = trimHex;
      ctx.fillRect(wx - 4, wy - 4, winW + 8, winH + 8);

      const lit = (col * 5 + r * 3 + seed * 7) % 3 !== 0;
      const wg = ctx.createLinearGradient(wx, wy, wx, wy + winH);
      if (lit) {
        wg.addColorStop(0, '#fff0b8');
        wg.addColorStop(0.55, '#f4b054');
        wg.addColorStop(1, '#a85a1c');
      } else {
        wg.addColorStop(0, '#3a5488');
        wg.addColorStop(1, '#1a2440');
      }
      ctx.fillStyle = wg;
      ctx.beginPath();
      ctx.arc(cx, wy + winW * 0.36, winW * 0.5, Math.PI, 0, false);
      ctx.lineTo(wx + winW, wy + winH);
      ctx.lineTo(wx, wy + winH);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#d4cce0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx, wy);
      ctx.lineTo(cx, wy + winH);
      ctx.moveTo(wx, wy + winH * 0.56);
      ctx.lineTo(wx + winW, wy + winH * 0.56);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  return tex;
}

function makeFullMoonTexture() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);
  const g = ctx.createRadialGradient(cx, cy, 40, cx, cy, 248);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.7, 'rgba(222,238,255,1)');
  g.addColorStop(0.92, 'rgba(176,210,255,0.92)');
  g.addColorStop(1, 'rgba(130,175,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, 248, 0, Math.PI * 2);
  ctx.fill();

  // Soft watercolor lunar maria clipped cleanly to disc
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, 224, 0, Math.PI * 2);
  ctx.clip();
  const maria = [
    [195, 195, 72, 0.2],
    [300, 175, 58, 0.16],
    [225, 310, 82, 0.18],
    [330, 290, 64, 0.15],
    [155, 290, 48, 0.14],
    [275, 235, 52, 0.12],
  ];
  for (const [mx, my, mr, ma] of maria) {
    const mg = ctx.createRadialGradient(mx, my, 4, mx, my, mr);
    mg.addColorStop(0, `rgba(110,148,210,${ma})`);
    mg.addColorStop(0.65, `rgba(128,162,218,${ma * 0.5})`);
    mg.addColorStop(1, 'rgba(140,175,225,0)');
    ctx.fillStyle = mg;
    ctx.fillRect(0, 0, size, size);
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeGlowSpriteTexture(innerRgba, midRgba, outerRgba) {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
  g.addColorStop(0, innerRgba);
  g.addColorStop(0.35, midRgba);
  g.addColorStop(1, outerRgba);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeRiverTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, size);
  g.addColorStop(0, '#18346e');
  g.addColorStop(0.5, '#2b5ea8');
  g.addColorStop(1, '#142a58');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 220; i++) {
    const x = (Math.sin(i * 19.31) * 0.5 + 0.5) * size;
    const y = (Math.sin(i * 63.71) * 0.5 + 0.5) * size;
    const len = 12 + (i % 7) * 6;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(205,232,255,0.44)' : 'rgba(62,126,210,0.28)';
    ctx.lineWidth = i % 4 === 0 ? 2.2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(x - len * 0.5, y);
    ctx.quadraticCurveTo(x, y + (i % 2 === 0 ? 2.5 : -2.5), x + len * 0.5, y);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeWaterfallTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  // Soft vertical & horizontal edge feathering so falls never look like hard rectangles
  const hg = ctx.createLinearGradient(0, 0, size, 0);
  hg.addColorStop(0, 'rgba(140,200,255,0)');
  hg.addColorStop(0.16, 'rgba(175,220,255,0.78)');
  hg.addColorStop(0.5, 'rgba(215,240,255,0.92)');
  hg.addColorStop(0.84, 'rgba(175,220,255,0.78)');
  hg.addColorStop(1, 'rgba(140,200,255,0)');
  ctx.fillStyle = hg;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 48; i++) {
    const x = size * (0.1 + ((i * 37) % 80) / 100);
    const w = 1.6 + (i % 4) * 1.4;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.52)' : 'rgba(72,136,225,0.34)';
    ctx.fillRect(x, 0, w, size);
  }

  // White foaming crest near top & plunge spray near bottom
  const vg = ctx.createLinearGradient(0, 0, 0, size);
  vg.addColorStop(0, 'rgba(235,248,255,0.9)');
  vg.addColorStop(0.18, 'rgba(235,248,255,0)');
  vg.addColorStop(0.76, 'rgba(235,248,255,0)');
  vg.addColorStop(1, 'rgba(235,248,255,0.92)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeRosePetalTexture() {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const g = ctx.createRadialGradient(32, 30, 4, 32, 32, 24);
  g.addColorStop(0, '#ff8aa8');
  g.addColorStop(0.55, '#dc2056');
  g.addColorStop(1, 'rgba(140,12,48,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(32, 32, 16, 22, 0.32, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeRoseWindowTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const cx = 128;
  const cy = 128;

  ctx.fillStyle = '#121830';
  ctx.beginPath();
  ctx.arc(cx, cy, 124, 0, Math.PI * 2);
  ctx.fill();

  const colors = ['#74c8ff', '#ffd57a', '#6498ff', '#e49aff', '#9be2ff'];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);
    ctx.fillStyle = colors[i % colors.length];
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(18, -108);
    ctx.arc(0, -108, 18, 0, Math.PI, true);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#1c2038';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.restore();
  }
  const cg = ctx.createRadialGradient(cx, cy, 6, cx, cy, 42);
  cg.addColorStop(0, '#fff5d0');
  cg.addColorStop(0.55, '#86d2ff');
  cg.addColorStop(1, '#243c7a');
  ctx.fillStyle = cg;
  ctx.beginPath();
  ctx.arc(cx, cy, 42, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#d8dce8';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(cx, cy, 118, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeUnderDeckBridgeGeo(length, height, archCount, width) {
  const shape = new THREE.Shape();
  const halfL = length * 0.5;
  shape.moveTo(-halfL, 0);
  const seg = length / archCount;
  for (let i = 0; i < archCount; i++) {
    const x0 = -halfL + i * seg;
    const xm = x0 + seg * 0.5;
    const pier = seg * 0.14;
    const archR = seg * 0.36;
    shape.lineTo(x0 + pier, 0);
    shape.absellipse(xm, 0, archR, Math.min(height * 0.68, archR * 0.85), Math.PI, 0, true, 0);
    shape.lineTo(x0 + seg, 0);
  }
  shape.lineTo(halfL, height);
  shape.lineTo(-halfL, height);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false, curveSegments: 16 });
  geo.translate(0, 0, -width * 0.5);
  return geo;
}

/* ------------------------------------------------------------------ */
/* Main Builder                                                       */
/* ------------------------------------------------------------------ */

export function buildVanitasRegion(world, materials, textures, colliders, activities, relics) {
  const rng = mulberry32(0x7a917a5);
  const root = new THREE.Group();
  root.name = 'vanitas-region';
  root.position.set(VANITAS_REGION.x, 0, VANITAS_REGION.z);
  world.add(root);

  const registerBoxCollider = (lx, lz, hw, hd, minY = 0, maxY = 40) => {
    const wp = vanitasLocalToWorld(lx, lz);
    colliders.boxes.push({ x: wp.x, z: wp.z, hw, hd, minY, maxY });
  };

  const registerCircleCollider = (lx, lz, r, minY = 0, maxY = 40) => {
    const wp = vanitasLocalToWorld(lx, lz);
    colliders.circles.push({ x: wp.x, z: wp.z, r, minY, maxY });
  };

  // Shared PBR materials matching Crestfall visual cohesion + Vanitas night-and-roses palette
  const limestoneMat = new THREE.MeshStandardMaterial({
    map: textures.ashlar,
    normalMap: textures.plasterNormal,
    normalScale: new THREE.Vector2(0.75, 0.75),
    color: 0xeee8f8,
    emissive: new THREE.Color(0x1f2848),
    emissiveIntensity: 0.34,
    roughness: 0.76,
    metalness: 0.05,
  });

  const paleStoneMat = new THREE.MeshStandardMaterial({
    normalMap: textures.plasterNormal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    color: 0xf2ecf8,
    emissive: new THREE.Color(0x202948),
    emissiveIntensity: 0.32,
    roughness: 0.7,
    metalness: 0.04,
  });

  const indigoSlateMat = new THREE.MeshStandardMaterial({
    map: textures.slate,
    color: 0x4866b0,
    emissive: new THREE.Color(0x142254),
    emissiveIntensity: 0.42,
    roughness: 0.56,
    metalness: 0.16,
  });

  const deepSlateMat = new THREE.MeshStandardMaterial({
    map: textures.slate,
    color: 0x354d92,
    emissive: new THREE.Color(0x101c46),
    emissiveIntensity: 0.38,
    roughness: 0.54,
    metalness: 0.18,
  });

  const bridgeStoneMat = new THREE.MeshStandardMaterial({
    map: textures.ashlar,
    normalMap: textures.plasterNormal,
    color: 0xd0c6de,
    emissive: new THREE.Color(0x141b36),
    emissiveIntensity: 0.24,
    roughness: 0.82,
  });

  const facadeMats = [
    new THREE.MeshStandardMaterial({
      map: makeTownhouseFacadeTexture('#dfd6e6', '#bfb4d2', 3, 3, 1),
      normalMap: textures.plasterNormal,
      color: 0xffffff,
      roughness: 0.78,
      emissive: new THREE.Color(0x3a240e),
      emissiveIntensity: 0.25,
    }),
    new THREE.MeshStandardMaterial({
      map: makeTownhouseFacadeTexture('#cfc6dc', '#e5dce8', 4, 3, 2),
      normalMap: textures.plasterNormal,
      color: 0xffffff,
      roughness: 0.8,
      emissive: new THREE.Color(0x34200c),
      emissiveIntensity: 0.24,
    }),
    new THREE.MeshStandardMaterial({
      map: makeTownhouseFacadeTexture('#e6dce4', '#b8afc8', 3, 2, 3),
      normalMap: textures.plasterNormal,
      color: 0xffffff,
      roughness: 0.82,
      emissive: new THREE.Color(0x3c2610),
      emissiveIntensity: 0.22,
    }),
  ];

  const warmGlowMat = new THREE.MeshBasicMaterial({ color: 0xffd278 });
  const warmAmberWindowMat = new THREE.MeshStandardMaterial({
    color: 0xffd682,
    emissive: new THREE.Color(0xffa43c),
    emissiveIntensity: 1.5,
    roughness: 0.3,
  });
  const roseWindowTex = makeRoseWindowTexture();
  const roseWindowMat = new THREE.MeshBasicMaterial({ map: roseWindowTex });
  const ironMat = materials.iron;
  const lanternHaloTex = makeGlowSpriteTexture('rgba(255,232,168,0.95)', 'rgba(255,168,72,0.42)', 'rgba(255,120,24,0)');
  const blueWispTex = makeGlowSpriteTexture('rgba(210,240,255,1)', 'rgba(110,185,255,0.45)', 'rgba(60,120,240,0)');
  const mistTex = makeGlowSpriteTexture('rgba(210,224,255,0.46)', 'rgba(130,165,235,0.22)', 'rgba(90,130,220,0)');

  const dynamic = {
    windmillRotor: null,
    windmillBoost: 0,
    waterwheel: null,
    riverTex: null,
    fallTex: null,
    moonGroup: null,
    moonHalo: null,
    petalPts: null,
    petalBase: null,
    wispPts: null,
    wispBase: null,
    walkers: [],
    chapelCandles: [],
    chapelLit: false,
    carillonPulse: 0,
    mistSprites: [],
  };

  /* -------------------- 1. Sculpted Valley Terrain -------------------- */
  buildTerrain(root, textures);

  /* -------------------- 2. River, Waterfalls & Bridges ---------------- */
  buildRiverAndWaterfalls(root, bridgeStoneMat, blueWispTex, mistTex, dynamic);

  /* -------------------- 3. Vanitas Cathedral (NE Ridge) --------------- */
  buildVanitasCathedral(root, limestoneMat, paleStoneMat, indigoSlateMat, deepSlateMat, warmAmberWindowMat, roseWindowMat, registerBoxCollider);

  /* -------------------- 4. Noé's Estate (NW Hilltop) ------------------ */
  buildNoesEstate(root, paleStoneMat, indigoSlateMat, warmAmberWindowMat, bridgeStoneMat, registerBoxCollider);

  /* -------------------- 5. The Royal District (Tiered Townhouses) ----- */
  buildRoyalDistrict(root, facadeMats, indigoSlateMat, deepSlateMat, paleStoneMat, bridgeStoneMat, rng);

  /* -------------------- 6. Rose Fields & Rotating Windmill ------------ */
  buildRoseFieldsAndWindmill(root, paleStoneMat, indigoSlateMat, materials.wood, warmAmberWindowMat, dynamic, rng, registerCircleCollider);

  /* -------------------- 7. Countryside Village & Waterwheel Mill ------ */
  buildCountrysideVillage(root, facadeMats, indigoSlateMat, paleStoneMat, materials.wood, bridgeStoneMat, ironMat, warmGlowMat, lanternHaloTex, dynamic, rng, registerBoxCollider);

  /* -------------------- 8. Forgotten Chapel (SE Cliffside) ------------ */
  buildForgottenChapel(root, paleStoneMat, deepSlateMat, warmAmberWindowMat, roseWindowMat, bridgeStoneMat, lanternHaloTex, dynamic, registerBoxCollider);

  /* -------------------- 9. Foreground Rose Balcony Overlook ----------- */
  buildBalconyOverlook(root, paleStoneMat, limestoneMat, ironMat, warmGlowMat, lanternHaloTex, rng, registerBoxCollider);

  /* -------------------- 10. Giant Luminous Full Moon ------------------ */
  buildGiantMoon(root, dynamic);

  /* -------------------- 11. Cypress/Willow Groves & Ambience ---------- */
  buildTreesAndAmbience(root, materials, blueWispTex, mistTex, dynamic, rng);

  /* -------------------- 12. Activities & Collectible Relics ----------- */
  const regionActivities = [
    {
      id: 'vanitas-balcony',
      type: 'vanitas-balcony',
      lx: -92,
      lz: 102,
      radius: 9,
      text: 'Gather a Crimson Rose Blessing at the Balcony Overlook',
    },
    {
      id: 'vanitas-roses',
      type: 'vanitas-roses',
      lx: -94,
      lz: 18,
      radius: 12,
      text: 'Harvest Luminous Twilight Roses',
    },
    {
      id: 'vanitas-windmill',
      type: 'vanitas-windmill',
      lx: -116,
      lz: -24,
      radius: 10,
      text: 'Inspect the Ridge Windmill Sails',
    },
    {
      id: 'vanitas-estate',
      type: 'vanitas-estate',
      lx: -58,
      lz: -42,
      radius: 10,
      text: "Ring the Courtyard Chime at Noé's Estate",
    },
    {
      id: 'vanitas-village',
      type: 'vanitas-village',
      lx: -12,
      lz: 56,
      radius: 11,
      text: 'Inspect the Countryside Waterwheel Mill',
    },
    {
      id: 'vanitas-royal',
      type: 'vanitas-royal',
      lx: 38,
      lz: -4,
      radius: 12,
      text: 'Browse the Midnight Stalls of the Royal District',
    },
    {
      id: 'vanitas-cathedral',
      type: 'vanitas-cathedral',
      lx: 40,
      lz: -54,
      radius: 13,
      text: 'Sound the Great Moonlit Carillon of Vanitas Cathedral',
    },
    {
      id: 'vanitas-chapel',
      type: 'vanitas-chapel',
      lx: 98,
      lz: 66,
      radius: 10,
      text: 'Light the Vigil Candles at Forgotten Chapel',
    },
  ];
  for (const act of regionActivities) {
    const wp = vanitasLocalToWorld(act.lx, act.lz);
    activities.push({
      id: act.id,
      type: act.type,
      x: wp.x,
      z: wp.z,
      radius: act.radius,
      text: act.text,
    });
  }

  // Collectible night-rose relics placed across the 6 iconic zones
  const relicSpecs = [
    { id: 'relic-vr-balcony', name: 'Crimson Rose of the Balcony', lx: -84, lz: 98 },
    { id: 'relic-vr-roses', name: 'Twilight Rose Bouquet', lx: -96, lz: 12 },
    { id: 'relic-vr-estate', name: "Noé's Silver Bookmark", lx: -58, lz: -44 },
    { id: 'relic-vr-village', name: "Millwright's Brass Compass", lx: -18, lz: 66 },
    { id: 'relic-vr-cathedral', name: 'Cathedral Blue-Moon Seal', lx: 40, lz: -50 },
    { id: 'relic-vr-chapel', name: 'Forgotten Chapel Vigil Key', lx: 94, lz: 68 },
  ];
  if (Array.isArray(relics)) {
    for (const rs of relicSpecs) {
      const y = vanitasLocalHeightAt(rs.lx, rs.lz);
      const wp = vanitasLocalToWorld(rs.lx, rs.lz);
      const pedestal = new THREE.Group();
      pedestal.position.set(rs.lx, y, rs.lz);
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.56, 1.0, 8), paleStoneMat);
      plinth.position.y = 0.5;
      pedestal.add(plinth);
      const orb = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.32, 0),
        new THREE.MeshBasicMaterial({ color: 0xff5a8a }),
      );
      orb.position.y = 1.48;
      pedestal.add(orb);
      const halo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: blueWispTex,
          color: 0xff78aa,
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      halo.position.y = 1.48;
      halo.scale.set(2.1, 2.1, 1);
      pedestal.add(halo);
      root.add(pedestal);
      relics.push({
        id: rs.id,
        name: rs.name,
        x: wp.x,
        y: y + 1.0,
        z: wp.z,
        mesh: orb,
      });
    }
  }

  return {
    root,
    triggerWindmill() {
      dynamic.windmillBoost = 4.0;
    },
    triggerChapelCandles() {
      dynamic.chapelLit = true;
      for (const c of dynamic.chapelCandles) {
        c.visible = true;
      }
    },
    triggerCarillon() {
      dynamic.carillonPulse = 3.0;
    },
    update(t, atmosphere) {
      const night = atmosphere?.palette?.night ?? 0.5;
      if (dynamic.riverTex) {
        dynamic.riverTex.offset.x = -t * 0.08;
        dynamic.riverTex.offset.y = Math.sin(t * 0.35) * 0.025;
      }
      if (dynamic.fallTex) {
        dynamic.fallTex.offset.y = t * 0.48;
      }
      if (dynamic.windmillRotor) {
        if (dynamic.windmillBoost > 0) dynamic.windmillBoost = Math.max(0, dynamic.windmillBoost - 0.016);
        dynamic.windmillRotor.rotation.z = -t * (0.42 + dynamic.windmillBoost * 0.35);
      }
      if (dynamic.waterwheel) {
        dynamic.waterwheel.rotation.x = t * 0.95;
      }
      if (dynamic.moonGroup) {
        const vis = smoothstep(0.02, 0.35, night) * 0.85 + 0.32;
        if (dynamic.moonHalo) {
          dynamic.moonHalo.material.opacity = vis * 0.65;
        }
      }
      if (dynamic.carillonPulse > 0) {
        dynamic.carillonPulse = Math.max(0, dynamic.carillonPulse - 0.016);
      }

      // Drifting crimson rose petals
      if (dynamic.petalPts && dynamic.petalBase) {
        const pos = dynamic.petalPts.geometry.attributes.position;
        const base = dynamic.petalBase;
        for (let i = 0; i < pos.count; i++) {
          const i3 = i * 3;
          const phase = i * 0.73;
          pos.setXYZ(
            i,
            base[i3] + Math.sin(t * 0.45 + phase) * 4.5 + ((t * 1.4 + i * 2.1) % 34) - 17,
            base[i3 + 1] + Math.sin(t * 0.8 + phase) * 1.8 - ((t * 0.55 + i * 0.9) % 10),
            base[i3 + 2] + Math.cos(t * 0.38 + phase) * 3.2,
          );
        }
        pos.needsUpdate = true;
      }

      // Floating moonlit river wisps
      if (dynamic.wispPts && dynamic.wispBase) {
        const pos = dynamic.wispPts.geometry.attributes.position;
        const base = dynamic.wispBase;
        for (let i = 0; i < pos.count; i++) {
          const i3 = i * 3;
          pos.setXYZ(
            i,
            base[i3] + Math.sin(t * 0.5 + i * 1.3) * 1.6,
            base[i3 + 1] + Math.sin(t * 0.9 + i * 0.8) * 1.1,
            base[i3 + 2] + Math.cos(t * 0.42 + i * 1.1) * 1.6,
          );
        }
        pos.needsUpdate = true;
      }

      // Gentle mist bank breathing
      for (let i = 0; i < dynamic.mistSprites.length; i++) {
        const ms = dynamic.mistSprites[i];
        ms.sp.position.x = ms.bx + Math.sin(t * 0.1 + ms.phase) * 4.2;
        ms.sp.material.opacity = ms.baseOp * (0.72 + night * 0.58);
      }

      // Strolling villagers along bridge & village lane
      for (let i = 0; i < dynamic.walkers.length; i++) {
        const w = dynamic.walkers[i];
        const u = (Math.sin(t * w.speed + w.phase) * 0.5 + 0.5);
        const x = w.ax + (w.bx - w.ax) * u;
        const z = w.az + (w.bz - w.az) * u;
        w.group.position.set(x, w.y + Math.abs(Math.sin(t * 4.2 + w.phase)) * 0.08, z);
        w.group.rotation.y = Math.cos(t * w.speed + w.phase) >= 0 ? w.fwdAngle : w.fwdAngle + Math.PI;
      }
    },
  };
}

/* ------------------------------------------------------------------ */
/* Section Builders                                                   */
/* ------------------------------------------------------------------ */

function buildTerrain(root, textures) {
  const w = VANITAS_REGION.hw * 2 + 12;
  const d = VANITAS_REGION.hd * 2 + 12;
  const geo = new THREE.PlaneGeometry(w, d, 92, 78);
  geo.rotateX(-HALF_PI);

  const pos = geo.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  const valleyGrass = new THREE.Color(0x28434a);
  const highlandMoss = new THREE.Color(0x3a5464);
  const cliffStone = new THREE.Color(0x52577a);
  const roseTint = new THREE.Color(0x7c3468);
  const riverBed = new THREE.Color(0x162b52);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const lx = pos.getX(i);
    const lz = pos.getZ(i);
    const h = vanitasLocalHeightAt(lx, lz);
    pos.setY(i, h - 0.04);

    const t = Math.min(1, h / 22.0);
    tmp.copy(valleyGrass).lerp(highlandMoss, Math.min(1, t * 1.1));
    if (h > 9.5) tmp.lerp(cliffStone, smoothstep(9.5, 20.5, h) * 0.72);

    // Rose Fields lush magenta/purple meadow tint
    const dRose = Math.hypot((lx + 94) / 42, (lz - 16) / 34);
    if (dRose < 1.0) {
      tmp.lerp(roseTint, (1 - dRose) * 0.58);
    }

    // Riverbank sapphire bed tint
    const rd = minDistToPolyline(lx, lz, VANITAS_RIVER_POINTS);
    if (rd < 12) {
      tmp.lerp(riverBed, 1 - smoothstep(4, 12, rd));
    }

    cols[i * 3] = tmp.r;
    cols[i * 3 + 1] = tmp.g;
    cols[i * 3 + 2] = tmp.b;
  }
  geo.computeVertexNormals();
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));

  const mat = new THREE.MeshStandardMaterial({
    map: textures.grass,
    normalMap: textures.grassNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    vertexColors: true,
    roughness: 0.92,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  root.add(mesh);
}

function buildRiverAndWaterfalls(root, bridgeStoneMat, blueWispTex, mistTex, dynamic) {
  const riverTex = makeRiverTexture();
  riverTex.repeat.set(6, 1.4);
  dynamic.riverTex = riverTex;

  const curve = new THREE.CatmullRomCurve3(
    VANITAS_RIVER_POINTS.map(([x, z]) => new THREE.Vector3(x, 0.35, z)),
  );
  const segs = 72;
  const pts = curve.getPoints(segs);
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= segs; i++) {
    const p = pts[i];
    const tan = curve.getTangent(i / segs);
    const nx = -tan.z;
    const nz = tan.x;
    const halfW = i > segs * 0.55 && i < segs * 0.82 ? 15.5 : 11.5;
    positions.push(p.x - nx * halfW, 0.36, p.z - nz * halfW);
    positions.push(p.x + nx * halfW, 0.36, p.z + nz * halfW);
    uvs.push(i / 12, 0, i / 12, 1);
    if (i < segs) {
      const k = i * 2;
      indices.push(k, k + 1, k + 3, k, k + 3, k + 2);
    }
  }
  const rGeo = new THREE.BufferGeometry();
  rGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  rGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  rGeo.setIndex(indices);
  rGeo.computeVertexNormals();

  const riverMat = new THREE.MeshStandardMaterial({
    map: riverTex,
    color: 0x6ea6ff,
    roughness: 0.14,
    metalness: 0.38,
    emissive: new THREE.Color(0x163878),
    emissiveIntensity: 0.45,
  });
  const river = new THREE.Mesh(rGeo, riverMat);
  river.receiveShadow = true;
  root.add(river);

  // Tiered animated waterfalls anchored into rocky cliff ledges
  const fallTex = makeWaterfallTexture();
  fallTex.repeat.set(1.0, 1.4);
  dynamic.fallTex = fallTex;
  const fallMat = new THREE.MeshBasicMaterial({
    map: fallTex,
    color: 0xd0ebff,
    transparent: true,
    opacity: 0.84,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const addRockyCascade = (cx, cy, cz, w, h, rotY) => {
    const fg = new THREE.Group();
    fg.position.set(cx, cy, cz);
    fg.rotation.y = rotY;

    // Backing rock cliff slab + flanking mossy boulders so water never floats free
    const backRock = new THREE.Mesh(new THREE.BoxGeometry(w + 5.5, h + 1.4, 4.4), bridgeStoneMat);
    backRock.position.set(0, -0.2, -2.6);
    fg.add(backRock);

    for (const sx of [-w * 0.56, w * 0.56]) {
      const boulder = new THREE.Mesh(new THREE.DodecahedronGeometry(3.2, 1), bridgeStoneMat);
      boulder.scale.set(1.1, h * 0.24, 1.2);
      boulder.position.set(sx, -0.4, -0.8);
      fg.add(boulder);
    }

    // Upper stone spillway lip
    const lip = new THREE.Mesh(new THREE.BoxGeometry(w + 2.8, 0.9, 3.2), bridgeStoneMat);
    lip.position.set(0, h * 0.48, -1.2);
    fg.add(lip);

    // Translucent feathered cascading water sheet
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(w, h), fallMat);
    sheet.position.set(0, 0, 0.35);
    sheet.rotation.x = -0.18;
    fg.add(sheet);

    root.add(fg);
  };

  // Waterfall 1: upper left terrace feeding the river beside Rose Fields
  addRockyCascade(-78, 3.2, 38, 12.5, 6.2, 0.36);

  // Waterfall 2: central cascade right beside Forgotten Chapel
  addRockyCascade(54, 2.5, 70, 15.0, 5.4, -0.32);

  // Plunge mist sprites at waterfall bases
  for (const [mx, my, mz, s] of [
    [-78, 2.2, 44, 22],
    [54, 2.0, 76, 26],
    [8, 1.8, 86, 24],
    [98, 2.2, 92, 22],
  ]) {
    const mat = new THREE.SpriteMaterial({
      map: mistTex,
      color: 0xc6dcff,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.position.set(mx, my, mz);
    sp.scale.set(s * 1.4, s * 0.65, 1);
    root.add(sp);
    dynamic.mistSprites.push({ sp, bx: mx, baseOp: 0.45, phase: mx * 0.1 });
  }

  // Soft moonlit reflection strip on water
  const glint = new THREE.Mesh(
    new THREE.PlaneGeometry(42, 10),
    new THREE.MeshBasicMaterial({
      map: blueWispTex,
      color: 0xbfe0ff,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  glint.rotation.x = -HALF_PI;
  glint.position.set(16, 0.42, 85);
  root.add(glint);

  // Bridge 1: Grand 4-arch stone bridge spanning the central river basin (Countryside ↔ Chapel/Balcony)
  const addStoneBridge = (bx, bz, rotY, len, width, deckH, arches) => {
    const bg = new THREE.Group();
    bg.position.set(bx, 0, bz);
    bg.rotation.y = rotY;
    const spandrel = new THREE.Mesh(makeUnderDeckBridgeGeo(len, deckH, arches, width), bridgeStoneMat);
    spandrel.castShadow = true;
    spandrel.receiveShadow = true;
    bg.add(spandrel);
    // Molded parapets
    for (const sz of [-width * 0.48, width * 0.48]) {
      const para = new THREE.Mesh(new THREE.BoxGeometry(len + 0.6, 0.95, 0.52), bridgeStoneMat);
      para.position.set(0, deckH + 0.46, sz);
      bg.add(para);
    }
    root.add(bg);
  };

  addStoneBridge(10, 86, -0.18, 48, 7.2, 5.2, 4);
  addStoneBridge(64, 52, 0.42, 42, 6.2, 5.8, 3);
}

function buildVanitasCathedral(root, limestoneMat, paleStoneMat, indigoSlateMat, deepSlateMat, amberWinMat, roseWinMat, registerBoxCollider) {
  const cx = 40;
  const cz = -76;
  const baseY = vanitasLocalHeightAt(cx, cz);

  const cath = new THREE.Group();
  cath.position.set(cx, baseY - 0.6, cz);

  const stoneParts = [];
  const slateParts = [];
  const winParts = [];

  const pushBox = (arr, w, h, d, x, y, z) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    arr.push(g);
  };
  const pushCone = (arr, r, h, x, y, z, segs = 8) => {
    const g = new THREE.ConeGeometry(r, h, segs);
    g.translate(x, y, z);
    arr.push(g);
  };
  const pushCyl = (arr, rt, rb, h, x, y, z, segs = 8) => {
    const g = new THREE.CylinderGeometry(rt, rb, h, segs);
    g.translate(x, y, z);
    arr.push(g);
  };

  // Massive stepped terrace foundation gripping the cliff
  pushBox(stoneParts, 78, 12, 46, 0, -2, 0);
  pushBox(stoneParts, 66, 8, 38, 0, 4, 2);

  // Main Nave & Transepts
  pushBox(stoneParts, 54, 24, 20, 0, 18, 0);
  pushBox(stoneParts, 20, 26, 34, 0, 19, 2);
  // Steep cathedral roofs
  const naveRoof = makeGableRoof(56, 22, 11);
  naveRoof.rotateY(HALF_PI);
  naveRoof.translate(0, 30, 0);
  slateParts.push(naveRoof);
  const trRoof = makeGableRoof(22, 36, 12);
  trRoof.translate(0, 32, 2);
  slateParts.push(trRoof);

  // Soaring central crossing spire (70m above ridge!)
  pushBox(stoneParts, 11, 18, 11, 0, 39, 0);
  pushCyl(stoneParts, 3.8, 5.2, 14, 0, 52, 0, 8);
  pushCone(slateParts, 4.4, 24, 0, 68, 0, 8);

  // Twin tall Gothic belfry towers framing the south facade
  for (const sx of [-18, 18]) {
    pushBox(stoneParts, 9.5, 40, 9.5, sx, 26, 14);
    pushBox(stoneParts, 7.6, 10, 7.6, sx, 49, 14);
    pushCone(slateParts, 4.6, 18, sx, 61, 14, 8);
    // Corner pinnacles on each tower
    for (const dx of [-3.6, 3.6]) {
      for (const dz of [-3.6, 3.6]) {
        pushCyl(stoneParts, 0.55, 0.72, 6.5, sx + dx, 48, 14 + dz, 6);
        pushCone(slateParts, 0.7, 4.2, sx + dx, 53.2, 14 + dz, 6);
      }
    }
    // Glowing golden lancet belfry windows
    pushBox(winParts, 2.2, 7.2, 0.4, sx, 35, 18.8);
    pushBox(winParts, 2.2, 5.8, 0.4, sx, 22, 18.8);
    pushBox(winParts, 2.0, 5.4, 0.4, sx, 48.5, 17.9);
  }

  // Side cathedral pinnacle spires & flying buttresses
  for (const sx of [-28, -11, 11, 28]) {
    pushBox(stoneParts, 3.4, 20, 12, sx, 16, 11);
    pushCyl(stoneParts, 0.9, 1.35, 12, sx, 32, 11, 6);
    pushCone(slateParts, 1.4, 11, sx, 43, 11, 6);
  }
  for (let i = -3; i <= 3; i++) {
    const bx = i * 7.2;
    if (Math.abs(bx) < 6) continue;
    pushBox(stoneParts, 1.4, 18, 2.8, bx, 14, 12.2);
    pushBox(stoneParts, 1.4, 18, 2.8, bx, 14, -12.2);
    pushBox(winParts, 2.4, 9.5, 0.4, bx, 20, 10.1);
  }

  // Grand south portal wings & slender flanking spires
  for (const sx of [-36, 36]) {
    pushBox(stoneParts, 14, 16, 14, sx, 14, 8);
    pushCone(slateParts, 7.4, 14, sx, 29, 8, 8);
    pushBox(winParts, 2.4, 6.2, 0.4, sx, 15, 15.1);
  }

  const stoneMesh = new THREE.Mesh(mergeSafe(stoneParts), limestoneMat);
  stoneMesh.castShadow = true;
  stoneMesh.receiveShadow = true;
  cath.add(stoneMesh);

  const slateMesh = new THREE.Mesh(mergeSafe(slateParts), indigoSlateMat);
  slateMesh.castShadow = true;
  cath.add(slateMesh);

  const winMesh = new THREE.Mesh(mergeSafe(winParts), amberWinMat);
  cath.add(winMesh);

  // Luminous sapphire & gold Gothic Rose Window on south transept facade
  const rose = new THREE.Mesh(new THREE.CircleGeometry(5.6, 28), roseWinMat);
  rose.position.set(0, 26.5, 19.22);
  cath.add(rose);
  const roseFrame = new THREE.Mesh(new THREE.TorusGeometry(5.8, 0.48, 8, 28), paleStoneMat);
  roseFrame.position.set(0, 26.5, 19.15);
  cath.add(roseFrame);

  // Glowing golden grand portal arch beneath the rose window
  const portal = new THREE.Mesh(new THREE.BoxGeometry(5.2, 9.4, 0.45), amberWinMat);
  portal.position.set(0, 12.6, 19.1);
  cath.add(portal);

  // Dark slate cross finial capping main spire
  const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.42, 4.6, 0.42), deepSlateMat);
  crossV.position.set(0, 81.2, 0);
  cath.add(crossV);
  const crossH = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.4, 0.4), deepSlateMat);
  crossH.position.set(0, 81.6, 0);
  cath.add(crossH);

  root.add(cath);
  registerBoxCollider(cx, cz, 32, 18, baseY, baseY + 60);
}

function buildNoesEstate(root, paleStoneMat, indigoSlateMat, amberWinMat, bridgeStoneMat, registerBoxCollider) {
  const ex = -58;
  const ez = -58;
  const ey = vanitasLocalHeightAt(ex, ez);

  const est = new THREE.Group();
  est.position.set(ex, ey - 0.5, ez);
  est.rotation.y = 0.28;

  const stone = [];
  const slate = [];
  const wins = [];

  const b = (arr, w, h, d, x, y, z) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    arr.push(g);
  };
  const c = (arr, r, h, x, y, z, segs = 8) => {
    const g = new THREE.ConeGeometry(r, h, segs);
    g.translate(x, y, z);
    arr.push(g);
  };
  const cy = (arr, rt, rb, h, x, y, z, segs = 10) => {
    const g = new THREE.CylinderGeometry(rt, rb, h, segs);
    g.translate(x, y, z);
    arr.push(g);
  };

  // Retaining plinth & main château hall
  b(stone, 36, 6, 22, 0, 1, 0);
  b(stone, 28, 12, 14, 0, 10, 0);
  const roof = makeGableRoof(16, 30, 7.5);
  roof.rotateY(HALF_PI);
  roof.translate(0, 16, 0);
  slate.push(roof);

  // Tall central keep spire
  b(stone, 9, 18, 9, 0, 16, -1);
  c(slate, 6.0, 12.5, 0, 31, -1, 8);

  // 4 corner Gothic turrets with steep slate spires
  for (const [tx, tz, th] of [
    [-15, 7, 16], [15, 7, 17], [-15, -7, 14], [15, -7, 14],
  ]) {
    cy(stone, 3.0, 3.4, th, tx, 4 + th * 0.5, tz, 10);
    c(slate, 3.6, 10.5, tx, 4 + th + 5.2, tz, 10);
    b(wins, 1.3, 3.2, 0.35, tx, 4 + th * 0.72, tz + 3.1);
  }

  // Front facade amber windows
  for (const wx of [-9, -4.5, 0, 4.5, 9]) {
    b(wins, 1.6, 3.4, 0.35, wx, 11.2, 7.1);
    b(wins, 1.5, 2.8, 0.35, wx, 6.8, 7.1);
  }

  // Curved entry garden wall
  b(stone, 42, 3.2, 1.4, 0, 2.6, 14);

  const sm = new THREE.Mesh(mergeSafe(stone), paleStoneMat);
  sm.castShadow = true;
  sm.receiveShadow = true;
  est.add(sm);
  est.add(new THREE.Mesh(mergeSafe(slate), indigoSlateMat));
  est.add(new THREE.Mesh(mergeSafe(wins), amberWinMat));

  // Retaining stone buttress plinth under estate edge
  const crag = new THREE.Mesh(new THREE.CylinderGeometry(20, 27, 7, 12), bridgeStoneMat);
  crag.position.set(ex, ey - 3.6, ez);
  crag.receiveShadow = true;
  root.add(crag);

  root.add(est);
  registerBoxCollider(ex, ez, 18, 12, ey, ey + 28);
}

function buildRoyalDistrict(root, facadeMats, indigoSlateMat, deepSlateMat, paleStoneMat, bridgeStoneMat, rng) {
  const roofBuckets = [[], []];
  const facadeBuckets = [[], [], []];
  const trimParts = [];
  const wallParts = [];

  // Tiered rows of townhouses climbing organically toward Vanitas Cathedral & spanning west toward Noé's Estate
  const placements = [];
  for (let row = 0; row < 5; row++) {
    const lz = -46 + row * 19;
    const count = row === 0 ? 9 : row === 4 ? 11 : 10;
    const xStart = row === 0 ? -24 : row === 4 ? -48 : -38;
    const xEnd = row === 0 ? 116 : row === 4 ? 122 : 118;
    for (let i = 0; i < count; i++) {
      const u = count > 1 ? i / (count - 1) : 0.5;
      const lx = xStart + (xEnd - xStart) * u + (rng() - 0.5) * 4.5;
      const pz = lz + (rng() - 0.5) * 3.8;
      // Leave breathing room around Cathedral approach stair, river corridor, and Estate
      if (Math.hypot(lx - 40, pz + 76) < 28) continue;
      if (Math.hypot(lx + 58, pz + 58) < 25) continue;
      if (minDistToPolyline(lx, pz, VANITAS_RIVER_POINTS) < 16) continue;
      const w = 9.5 + rng() * 5.5;
      const d = 8.2 + rng() * 3.5;
      const h = 8.5 + (4 - row) * 1.15 + rng() * 4.2;
      const rotY = (rng() - 0.5) * 0.28;
      placements.push({ lx, lz: pz, w, d, h, rotY, fi: i % 3, ri: (i + row) % 2 });
    }
  }

  for (const p of placements) {
    const y = vanitasLocalHeightAt(p.lx, p.lz);
    const body = new THREE.BoxGeometry(p.w, p.h, p.d);
    body.rotateY(p.rotY);
    body.translate(p.lx, y + p.h * 0.5 - 0.8, p.lz);
    facadeBuckets[p.fi].push(body);

    // Tall steep Gothic-slate gable roof
    const roof = makeGableRoof(p.d + 0.9, p.w + 0.9, 4.4 + p.h * 0.14);
    roof.rotateY(HALF_PI + p.rotY);
    roof.translate(p.lx, y + p.h - 0.8, p.lz);
    roofBuckets[p.ri].push(roof);

    // Cornice ledge + stone chimney
    const cornice = new THREE.BoxGeometry(p.w + 0.55, 0.38, p.d + 0.55);
    cornice.rotateY(p.rotY);
    cornice.translate(p.lx, y + p.h - 0.9, p.lz);
    trimParts.push(cornice);

    const chim = new THREE.BoxGeometry(0.8, 3.2, 0.8);
    chim.translate(p.lx + (rng() - 0.5) * p.w * 0.45, y + p.h + 2.8, p.lz);
    wallParts.push(chim);
  }

  for (let i = 0; i < facadeBuckets.length; i++) {
    if (!facadeBuckets[i].length) continue;
    const m = new THREE.Mesh(mergeSafe(facadeBuckets[i]), facadeMats[i]);
    m.castShadow = true;
    m.receiveShadow = true;
    root.add(m);
  }
  if (roofBuckets[0].length) {
    const r0 = new THREE.Mesh(mergeSafe(roofBuckets[0]), indigoSlateMat);
    r0.castShadow = true;
    root.add(r0);
  }
  if (roofBuckets[1].length) {
    const r1 = new THREE.Mesh(mergeSafe(roofBuckets[1]), deepSlateMat);
    r1.castShadow = true;
    root.add(r1);
  }
  if (trimParts.length) root.add(new THREE.Mesh(mergeSafe(trimParts), paleStoneMat));
  if (wallParts.length) root.add(new THREE.Mesh(mergeSafe(wallParts), bridgeStoneMat));
}

function buildRoseFieldsAndWindmill(root, paleStoneMat, indigoSlateMat, woodMat, amberWinMat, dynamic, rng, registerCircleCollider) {
  // Instanced blooming purple, lavender, magenta & crimson rose bushes sweeping the west hillside
  const count = 460;
  const bushGeo = new THREE.IcosahedronGeometry(1.15, 1);
  const bushMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78 });
  const bushInst = new THREE.InstancedMesh(bushGeo, bushMat, count);
  const palette = [
    new THREE.Color(0xc848a4),
    new THREE.Color(0x9a3cb8),
    new THREE.Color(0xe65888),
    new THREE.Color(0x7c349c),
    new THREE.Color(0xba2858),
    new THREE.Color(0xd876d4),
  ];
  const dummy = new THREE.Object3D();

  for (let i = 0; i < count; i++) {
    const angle = rng() * Math.PI * 2;
    const rad = Math.sqrt(rng());
    const lx = -96 + Math.cos(angle) * rad * 44;
    const lz = 16 + Math.sin(angle) * rad * 34;
    const y = vanitasLocalHeightAt(lx, lz);
    const sx = 1.25 + rng() * 1.1;
    const sy = 0.52 + rng() * 0.45;
    const sz = 1.25 + rng() * 1.1;
    dummy.position.set(lx, y + sy * 0.35, lz);
    dummy.scale.set(sx, sy, sz);
    dummy.rotation.set(0, rng() * Math.PI, 0);
    dummy.updateMatrix();
    bushInst.setMatrixAt(i, dummy.matrix);
    bushInst.setColorAt(i, palette[i % palette.length]);
  }
  bushInst.instanceMatrix.needsUpdate = true;
  if (bushInst.instanceColor) bushInst.instanceColor.needsUpdate = true;
  bushInst.computeBoundingSphere();
  root.add(bushInst);

  // Tall Gothic-toned rotating Stone Windmill on the ridge above the Rose Fields
  const wx = -116;
  const wz = -24;
  const wy = vanitasLocalHeightAt(wx, wz);
  const mill = new THREE.Group();
  mill.position.set(wx, wy - 0.5, wz);

  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 5.2, 2.2, 12), paleStoneMat);
  plinth.position.y = 1.1;
  mill.add(plinth);
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(3.0, 4.3, 14.5, 14), paleStoneMat);
  tower.position.y = 8.8;
  tower.castShadow = true;
  mill.add(tower);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(3.8, 4.8, 14), indigoSlateMat);
  cap.position.y = 18.2;
  mill.add(cap);
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.6, 0.4), amberWinMat);
  door.position.set(0, 2.3, 4.3);
  mill.add(door);

  const rotorPivot = new THREE.Group();
  rotorPivot.position.set(0, 14.8, 0);
  rotorPivot.rotation.y = 0.52;
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 4.6, 8), woodMat);
  axle.rotation.x = HALF_PI;
  axle.position.z = 2.0;
  rotorPivot.add(axle);

  const rotor = new THREE.Group();
  rotor.position.z = 4.1;
  const sailMat = new THREE.MeshStandardMaterial({ color: 0xe6e0f0, roughness: 0.85, side: THREE.DoubleSide });
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group();
    arm.rotation.z = (i / 4) * Math.PI * 2;
    const spar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 11.4, 0.24), woodMat);
    spar.position.y = 5.7;
    arm.add(spar);
    const sail = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 9.2), sailMat);
    sail.position.set(0.95, 6.2, 0.04);
    arm.add(sail);
    rotor.add(arm);
  }
  rotorPivot.add(rotor);
  mill.add(rotorPivot);
  dynamic.windmillRotor = rotor;

  root.add(mill);
  registerCircleCollider(wx, wz, 5.2, wy, wy + 22);
}

function buildCountrysideVillage(root, facadeMats, indigoSlateMat, paleStoneMat, woodMat, bridgeStoneMat, ironMat, warmGlowMat, haloTex, dynamic, rng, registerBoxCollider) {
  const cottages = [
    [-42, 46, 9.5, 7.2, 6.4, 0.22],
    [-26, 44, 8.8, 6.8, 5.8, -0.15],
    [-32, 62, 8.4, 6.5, 5.4, 0.34],
    [14, 48, 9.2, 7.0, 6.2, -0.25],
    [28, 42, 10.2, 7.4, 6.8, 0.1],
    [40, 38, 8.6, 6.6, 5.8, -0.18],
  ];
  for (let i = 0; i < cottages.length; i++) {
    const [lx, lz, w, d, h, rotY] = cottages[i];
    const y = vanitasLocalHeightAt(lx, lz);
    const g = new THREE.Group();
    g.position.set(lx, y - 0.2, lz);
    g.rotation.y = rotY;
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), facadeMats[i % facadeMats.length]);
    body.position.y = h * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);
    const roof = new THREE.Mesh(makeGableRoof(d + 0.9, w + 0.9, 3.8), indigoSlateMat);
    roof.rotation.y = HALF_PI;
    roof.position.y = h;
    roof.castShadow = true;
    g.add(roof);
    const chim = new THREE.Mesh(new THREE.BoxGeometry(0.75, 2.8, 0.75), bridgeStoneMat);
    chim.position.set(w * 0.28, h + 2.4, 0);
    g.add(chim);
    root.add(g);
    registerBoxCollider(lx, lz, w * 0.5, d * 0.5, y, y + h);
  }

  // Timber Waterwheel Mill right beside the central river bend (-12, 62)
  const mx = -12;
  const mz = 62;
  const my = vanitasLocalHeightAt(mx, mz);
  const mill = new THREE.Group();
  mill.position.set(mx, my - 0.2, mz);
  const body = new THREE.Mesh(new THREE.BoxGeometry(9.6, 6.8, 7.8), facadeMats[1]);
  body.position.y = 3.4;
  body.castShadow = true;
  mill.add(body);
  const roof = new THREE.Mesh(makeGableRoof(8.6, 10.6, 3.8), indigoSlateMat);
  roof.rotation.y = HALF_PI;
  roof.position.y = 6.8;
  mill.add(roof);

  // Rotating wooden paddle wheel facing river (+Z)
  const wheel = new THREE.Group();
  wheel.position.set(0, 2.8, 4.35);
  wheel.rotation.y = HALF_PI;
  const wp = [];
  for (const oz of [-0.55, 0.55]) {
    const rim = new THREE.TorusGeometry(2.6, 0.16, 8, 24);
    rim.translate(0, 0, oz);
    wp.push(rim);
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const p = new THREE.BoxGeometry(0.14, 0.7, 1.35);
    p.rotateZ(a);
    p.translate(Math.cos(a) * 2.6, Math.sin(a) * 2.6, 0);
    wp.push(p);
    const sp = new THREE.BoxGeometry(0.14, 5.2, 0.14);
    sp.rotateZ(a);
    wp.push(sp);
  }
  const wheelMesh = new THREE.Mesh(mergeSafe(wp), woodMat);
  wheel.add(wheelMesh);
  mill.add(wheel);
  dynamic.waterwheel = wheelMesh;
  root.add(mill);
  registerBoxCollider(mx, mz, 5.2, 4.2, my, my + 8);

  // Warm iron village lamps with additive glow sprites (zero extra PointLights!)
  const lampSpots = [
    [-22, 54], [2, 54], [24, 52], [-10, 79], [28, 78], [58, 46], [88, 66],
  ];
  for (const [lx, lz] of lampSpots) {
    const ly = vanitasLocalHeightAt(lx, lz);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 4.2, 6), ironMat);
    pole.position.set(lx, ly + 2.1, lz);
    root.add(pole);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.58, 0.45), warmGlowMat);
    head.position.set(lx, ly + 4.35, lz);
    root.add(head);
    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: haloTex,
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    halo.position.set(lx, ly + 4.35, lz);
    halo.scale.set(4.6, 4.6, 1);
    root.add(halo);
  }

  // Strolling villagers crossing the bridge & village square
  const cloakColors = [0x1c2440, 0x3b6ea5, 0x8d2b4e, 0xd8c8a8, 0x2f3b5c];
  const paths = [
    { ax: -14, az: 84, bx: 30, bz: 81, y: 5.25, speed: 0.24, phase: 0.0 },
    { ax: 28, az: 82, bx: -8, bz: 86, y: 5.25, speed: 0.19, phase: 1.7 },
    { ax: -26, az: 52, bx: 18, bz: 50, y: 1.2, speed: 0.22, phase: 2.9 },
    { ax: 48, az: 44, bx: 74, bz: 58, y: 5.85, speed: 0.21, phase: 4.1 },
  ];
  for (let i = 0; i < paths.length; i++) {
    const p = paths[i];
    const walker = new THREE.Group();
    const cloak = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.46, 1.45, 8),
      new THREE.MeshStandardMaterial({ color: cloakColors[i % cloakColors.length], roughness: 0.85 }),
    );
    cloak.position.y = 0.72;
    walker.add(cloak);
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0xedd6c2, roughness: 0.7 }),
    );
    head.position.y = 1.62;
    walker.add(head);
    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 6), warmGlowMat);
    lantern.position.set(0.32, 1.05, 0.22);
    walker.add(lantern);
    root.add(walker);
    dynamic.walkers.push({
      ...p,
      group: walker,
      fwdAngle: Math.atan2(p.bx - p.ax, p.bz - p.az),
    });
  }
}

function buildForgottenChapel(root, paleStoneMat, deepSlateMat, amberWinMat, roseWinMat, bridgeStoneMat, haloTex, dynamic, registerBoxCollider) {
  const cx = 98;
  const cz = 74;
  const cy = vanitasLocalHeightAt(cx, cz);

  const ch = new THREE.Group();
  ch.position.set(cx, cy - 0.5, cz);
  ch.rotation.y = -0.35;

  const crag = new THREE.Mesh(new THREE.CylinderGeometry(11.5, 16, 5.2, 10), bridgeStoneMat);
  crag.position.set(0, -1.6, 0);
  ch.add(crag);

  const nave = new THREE.Mesh(new THREE.BoxGeometry(10.5, 9.6, 16.5), paleStoneMat);
  nave.position.y = 4.8;
  nave.castShadow = true;
  ch.add(nave);

  const roof = new THREE.Mesh(makeGableRoof(11.6, 17.8, 6.2), deepSlateMat);
  roof.position.y = 9.6;
  ch.add(roof);

  // Slender Gothic chapel spire & cross
  const belfry = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.5, 5.5, 6), paleStoneMat);
  belfry.position.set(0, 15.8, 2);
  ch.add(belfry);
  const spire = new THREE.Mesh(new THREE.ConeGeometry(1.5, 8.8, 6), deepSlateMat);
  spire.position.set(0, 22.8, 2);
  ch.add(spire);
  const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.2, 0.18), paleStoneMat);
  crossV.position.set(0, 28.0, 2);
  ch.add(crossV);
  const crossH = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.18, 0.18), paleStoneMat);
  crossH.position.set(0, 28.3, 2);
  ch.add(crossH);

  // Glowing lancet windows & rose window
  for (const sx of [-5.32, 5.32]) {
    for (const wz of [-4.5, 0, 4.5]) {
      const lw = new THREE.Mesh(new THREE.BoxGeometry(0.24, 4.6, 1.35), amberWinMat);
      lw.position.set(sx, 5.2, wz);
      ch.add(lw);
    }
  }
  const rose = new THREE.Mesh(new THREE.CircleGeometry(2.1, 20), roseWinMat);
  rose.position.set(0, 7.6, 8.32);
  ch.add(rose);
  const door = new THREE.Mesh(new THREE.BoxGeometry(2.4, 4.2, 0.35), amberWinMat);
  door.position.set(0, 2.4, 8.3);
  ch.add(door);

  // Vigil candles flanking the entry (brighten up once interacted with!)
  for (const dx of [-2.4, -1.6, 1.6, 2.4]) {
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: haloTex,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    sp.position.set(dx, 1.2, 9.6);
    sp.scale.set(2.8, 2.8, 1);
    sp.visible = false;
    ch.add(sp);
    dynamic.chapelCandles.push(sp);
  }

  root.add(ch);
  registerBoxCollider(cx, cz, 6.2, 9.0, cy, cy + 28);
}

function buildBalconyOverlook(root, paleStoneMat, limestoneMat, ironMat, warmGlowMat, haloTex, rng, registerBoxCollider) {
  const bx = -92;
  const bz = 102;
  const by = vanitasLocalHeightAt(bx, bz);

  const b = new THREE.Group();
  b.position.set(bx, by, bz);
  b.rotation.y = 0.56; // Faces straight toward Vanitas Cathedral & Giant Full Moon!

  // Elevated stone terrace slab
  const deck = new THREE.Mesh(new THREE.BoxGeometry(28, 1.8, 12), limestoneMat);
  deck.position.y = -0.9;
  deck.receiveShadow = true;
  b.add(deck);

  // Carved stone balustrade facing the valley (-Z local)
  const balParts = [];
  const rail = new THREE.BoxGeometry(27.2, 0.34, 0.72);
  rail.translate(0, 1.62, -5.4);
  balParts.push(rail);
  const curb = new THREE.BoxGeometry(27.6, 0.42, 0.78);
  curb.translate(0, 0.21, -5.4);
  balParts.push(curb);
  for (let x = -12.6; x <= 12.6; x += 1.4) {
    const post = new THREE.CylinderGeometry(0.14, 0.18, 1.12, 8);
    post.translate(x, 0.94, -5.4);
    balParts.push(post);
  }
  // Corner pedestals & west colonnade pillar
  for (const px of [-13.4, -3.2, 13.4]) {
    const ped = new THREE.BoxGeometry(1.3, 1.95, 1.3);
    ped.translate(px, 0.96, -5.4);
    balParts.push(ped);
  }
  const pillar = new THREE.CylinderGeometry(0.68, 0.82, 8.8, 12);
  pillar.translate(-13.4, 4.4, -5.4);
  balParts.push(pillar);
  b.add(new THREE.Mesh(mergeSafe(balParts), paleStoneMat));

  // Warm ornate lantern mounted on the foreground pedestal
  const lampPost = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 1.45, 8), ironMat);
  lampPost.position.set(-3.2, 2.55, -5.4);
  b.add(lampPost);
  const lampGlass = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.76, 0.56), warmGlowMat);
  lampGlass.position.set(-3.2, 3.48, -5.4);
  b.add(lampGlass);
  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: haloTex,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  halo.position.set(-3.2, 3.48, -5.4);
  halo.scale.set(6.8, 6.8, 1);
  b.add(halo);

  // Lush crimson climbing roses draping the balustrade & pillar
  const vineGeo = new THREE.IcosahedronGeometry(0.75, 1);
  const vineMat = new THREE.MeshStandardMaterial({ color: 0x1a4834, roughness: 0.85 });
  const vineParts = [];
  const roseParts = [];
  const roseMat = new THREE.MeshStandardMaterial({
    color: 0xd81848,
    emissive: new THREE.Color(0x4a0818),
    emissiveIntensity: 0.45,
    roughness: 0.55,
  });
  for (let i = 0; i < 24; i++) {
    const rx = -13.4 + (i / 23) * 18;
    const ry = i < 8 ? 0.6 + i * 0.95 : 0.7 + rng() * 1.1;
    const rz = -5.1 + (rng() - 0.5) * 0.9;
    const vg = vineGeo.clone();
    vg.scale(0.9 + rng() * 0.4, 0.7 + rng() * 0.3, 0.75);
    vg.translate(rx, ry, rz);
    vineParts.push(vg);

    const rg = new THREE.SphereGeometry(0.28 + rng() * 0.14, 7, 6);
    rg.translate(rx + (rng() - 0.5) * 0.45, ry + 0.32, rz + 0.25);
    roseParts.push(rg);
  }
  b.add(new THREE.Mesh(mergeSafe(vineParts), vineMat));
  b.add(new THREE.Mesh(mergeSafe(roseParts), roseMat));

  root.add(b);
  registerBoxCollider(bx, bz, 12, 5, by - 4, by + 2);
}

function buildGiantMoon(root, dynamic) {
  const moonTex = makeFullMoonTexture();
  const haloTex = makeGlowSpriteTexture('rgba(215,235,255,0.48)', 'rgba(110,165,255,0.16)', 'rgba(50,100,220,0)');

  const group = new THREE.Group();
  group.position.set(-16, 156, -305);

  const disc = new THREE.Mesh(
    new THREE.PlaneGeometry(92, 92),
    new THREE.MeshBasicMaterial({
      map: moonTex,
      color: 0xf4f9ff,
      transparent: true,
      depthWrite: false,
      fog: false,
    }),
  );
  group.add(disc);

  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: haloTex,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    }),
  );
  halo.scale.set(165, 165, 1);
  group.add(halo);

  dynamic.moonGroup = group;
  dynamic.moonHalo = halo;
  root.add(group);
}

function buildTreesAndAmbience(root, materials, blueWispTex, mistTex, dynamic, rng) {
  // Lush moonlit cypress & woodland clusters framing the valley edges & riverbanks
  const leaves = [];
  const trunks = [];
  const treeSpots = [];
  for (let i = 0; i < 42; i++) {
    const lx = -132 + rng() * 264;
    const lz = -104 + rng() * 212;
    if (Math.hypot(lx - 40, lz + 76) < 34) continue;
    if (Math.hypot(lx + 58, lz + 58) < 26) continue;
    if (Math.hypot(lx + 94, lz - 16) < 30) continue;
    if (Math.hypot(lx - 98, lz - 74) < 16) continue;
    if (Math.hypot(lx + 92, lz - 102) < 20) continue;
    if (minDistToPolyline(lx, lz, VANITAS_RIVER_POINTS) < 14) continue;
    if (lx > -26 && lx < 118 && lz > -48 && lz < 34) continue;
    treeSpots.push([lx, lz]);
  }
  for (let i = 0; i < treeSpots.length; i++) {
    const [tx, tz] = treeSpots[i];
    const ty = vanitasLocalHeightAt(tx, tz);
    const lLocal = [];
    const tLocal = [];
    buildOrganicCypressParts(lLocal, tLocal, tx, tz, 0.85 + rng() * 0.65, i * 1.9);
    for (const g of lLocal) { g.translate(0, ty, 0); leaves.push(g); }
    for (const g of tLocal) { g.translate(0, ty, 0); trunks.push(g); }
  }
  if (leaves.length) root.add(new THREE.Mesh(mergeSafe(leaves), materials.foliage));
  if (trunks.length) root.add(new THREE.Mesh(mergeSafe(trunks), materials.trunk));

  // Drifting crimson rose petals with soft rounded petal texture (no square blocks!)
  const petalTex = makeRosePetalTexture();
  const petalCount = 135;
  const pBase = new Float32Array(petalCount * 3);
  const pCurr = new Float32Array(petalCount * 3);
  for (let i = 0; i < petalCount; i++) {
    const px = -112 + rng() * 98;
    const pz = -18 + rng() * 92; // Kept cleanly beyond foreground camera lens
    const py = vanitasLocalHeightAt(px, pz) + 3 + rng() * 14;
    pBase[i * 3] = px; pBase[i * 3 + 1] = py; pBase[i * 3 + 2] = pz;
    pCurr[i * 3] = px; pCurr[i * 3 + 1] = py; pCurr[i * 3 + 2] = pz;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pCurr, 3));
  const petalPts = new THREE.Points(
    pGeo,
    new THREE.PointsMaterial({
      map: petalTex,
      color: 0xff5a82,
      size: 1.55,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      sizeAttenuation: true,
    }),
  );
  dynamic.petalPts = petalPts;
  dynamic.petalBase = pBase;
  root.add(petalPts);

  // Floating blue-silver moonlit wisps across the river & royal hillside
  const wispCount = 85;
  const wBase = new Float32Array(wispCount * 3);
  const wCurr = new Float32Array(wispCount * 3);
  for (let i = 0; i < wispCount; i++) {
    const wx = -110 + rng() * 230;
    const wz = -70 + rng() * 165;
    const wy = vanitasLocalHeightAt(wx, wz) + 2 + rng() * 24;
    wBase[i * 3] = wx; wBase[i * 3 + 1] = wy; wBase[i * 3 + 2] = wz;
    wCurr[i * 3] = wx; wCurr[i * 3 + 1] = wy; wCurr[i * 3 + 2] = wz;
  }
  const wGeo = new THREE.BufferGeometry();
  wGeo.setAttribute('position', new THREE.BufferAttribute(wCurr, 3));
  const wispPts = new THREE.Points(
    wGeo,
    new THREE.PointsMaterial({
      map: blueWispTex,
      color: 0xaad8ff,
      size: 1.9,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    }),
  );
  dynamic.wispPts = wispPts;
  dynamic.wispBase = wBase;
  root.add(wispPts);

  // Valley mist banks wreathing the ridge & Cathedral base
  for (const [mx, my, mz, sx, sy, op] of [
    [-58, 12, -46, 56, 20, 0.34],
    [38, 16, -56, 84, 24, 0.32],
    [82, 8, -10, 68, 20, 0.28],
    [-40, 6, 36, 62, 18, 0.30],
    [104, 10, 74, 48, 16, 0.34],
  ]) {
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: mistTex,
        color: 0x9cb8f0,
        transparent: true,
        opacity: op,
        depthWrite: false,
      }),
    );
    sp.position.set(mx, my, mz);
    sp.scale.set(sx, sy, 1);
    root.add(sp);
    dynamic.mistSprites.push({ sp, bx: mx, baseOp: op, phase: mx * 0.08 });
  }
}
