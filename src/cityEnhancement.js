import * as THREE from 'three';
import { mergeSafe } from './geometry.js';

const HALF_PI = Math.PI / 2;

/**
 * Generates a Florentine pietra dura marble sunburst compass medallion texture
 * procedurally for the Grand Piazza floor (zero external fetches).
 */
function makePiazzaMosaicTexture() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);
  ctx.translate(cx, cy);

  // Outer warm travertine marble base ring
  ctx.fillStyle = '#e6d8be';
  ctx.beginPath();
  ctx.arc(0, 0, 246, 0, Math.PI * 2);
  ctx.fill();

  // Deep Tuscan serpentine outer border
  ctx.strokeStyle = '#3e5446';
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.arc(0, 0, 232, 0, Math.PI * 2);
  ctx.stroke();

  // Antique gold inner trim rings
  ctx.strokeStyle = '#c89b44';
  ctx.lineWidth = 5;
  for (const r of [218, 178, 118, 66]) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Alternating porphyry terracotta & ivory marble wedges
  const wedges = 16;
  for (let i = 0; i < wedges; i++) {
    const a0 = (i / wedges) * Math.PI * 2;
    const a1 = ((i + 1) / wedges) * Math.PI * 2;
    ctx.fillStyle = i % 2 === 0 ? '#9c523b' : '#efe3cc';
    ctx.beginPath();
    ctx.moveTo(Math.cos(a0) * 178, Math.sin(a0) * 178);
    ctx.arc(0, 0, 218, a0, a1);
    ctx.arc(0, 0, 178, a1, a0, true);
    ctx.closePath();
    ctx.fill();
  }

  // 8-point inlaid compass star in cream, serpentine & antique gold
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const len = i % 2 === 0 ? 174 : 132;
    const hw = i % 2 === 0 ? 22 : 16;
    ctx.save();
    ctx.rotate(a);
    ctx.fillStyle = '#d4a64a';
    ctx.beginPath();
    ctx.moveTo(len, 0);
    ctx.lineTo(0, -hw);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = i % 2 === 0 ? '#3e5446' : '#8c4430';
    ctx.beginPath();
    ctx.moveTo(len, 0);
    ctx.lineTo(0, hw);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Center rosette medallion
  ctx.fillStyle = '#c89b44';
  ctx.beginPath();
  ctx.arc(0, 0, 32, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#efe3cc';
  ctx.beginPath();
  ctx.arc(0, 0, 20, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#9c523b';
  ctx.beginPath();
  ctx.arc(0, 0, 10, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Enhances Crestfall's walled city core with:
 * - Florentine pietra dura marble sunburst medallion in the Grand Piazza
 * - Open-air Royal Herald's Pavilion / Bandstand with crimson-gold cupola
 * - Animated crystalline water jets, ripples & corner rose urns on the Piazza fountain
 * - Catenary overhead warm silk festival lantern garlands across the Piazza
 * - South Gate Avenue processional streetlamp standards & crimson/gold guild banners
 * - High Chapel ceremonial stone urn braziers flanking the forecourt
 * (Minimal draw calls via mergeSafe; zero extra PointLights.)
 */
export function buildCityEnhancement(world, materials, textures, colliders) {
  const root = new THREE.Group();
  root.name = 'city-enhancement';
  world.add(root);

  const dynamic = {
    waterRipples: [],
    lanternStrings: [],
    braziers: [],
    bannerCloths: [],
    doves: [],
    eagle: null,
    motes: null,
    moteBase: null,
    mistSprites: [],
  };

  const marbleMat = new THREE.MeshStandardMaterial({
    map: textures.plaster,
    normalMap: textures.plasterNormal,
    normalScale: new THREE.Vector2(0.18, 0.18),
    color: 0xeee5d5,
    roughness: 0.48,
    metalness: 0.06,
    envMapIntensity: 1.2,
  });

  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xd9ae52,
    roughness: 0.28,
    metalness: 0.82,
    envMapIntensity: 1.5,
  });

  const crimsonMat = new THREE.MeshStandardMaterial({
    color: 0x9b272a,
    roughness: 0.78,
    side: THREE.DoubleSide,
  });

  const ironMat = materials.iron ?? new THREE.MeshStandardMaterial({ color: 0x262422, roughness: 0.55, metalness: 0.75 });

  const lanternGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffd27a,
    emissive: 0xff8c24,
    emissiveIntensity: 2.35,
    roughness: 0.3,
  });

  const flameOuterMat = new THREE.MeshStandardMaterial({
    color: 0xff8a2b,
    emissive: 0xff5a12,
    emissiveIntensity: 2.4,
    roughness: 0.4,
    transparent: true,
    opacity: 0.92,
  });

  const flameCoreMat = new THREE.MeshStandardMaterial({
    color: 0xffe488,
    emissive: 0xffcc48,
    emissiveIntensity: 2.9,
    roughness: 0.25,
  });

  const waterJetMat = new THREE.MeshBasicMaterial({
    color: 0xcff6ff,
    transparent: true,
    opacity: 0.62,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const petalRedMat = new THREE.MeshStandardMaterial({ color: 0xc83e3b, roughness: 0.88 });
  const petalGoldMat = new THREE.MeshStandardMaterial({ color: 0xe3b349, roughness: 0.88 });
  const leafMat = materials.foliage ?? new THREE.MeshStandardMaterial({ color: 0x3b5c34, roughness: 0.9 });

  const m = {
    marble: marbleMat,
    gold: goldMat,
    crimson: crimsonMat,
    iron: ironMat,
    lanternGlow: lanternGlowMat,
    flameOuter: flameOuterMat,
    flameCore: flameCoreMat,
    waterJet: waterJetMat,
    petalRed: petalRedMat,
    petalGold: petalGoldMat,
    leaf: leafMat,
    stone: materials.stone ?? materials.stoneBase ?? marbleMat,
    wood: materials.wood ?? ironMat,
  };

  addPiazzaMosaic(root);
  addRoyalPiazzaPavilion(root, m, colliders);
  addFountainEnhancement(root, m, dynamic);
  addFestivalLanternGarlands(root, m, dynamic);
  addSouthAvenueStandards(root, m, colliders, dynamic);
  addHighChapelForecourtBraziers(root, m, colliders, dynamic);
  addCafePatronsAndTableware(root, m);
  addPiazzaDoves(root, dynamic);
  addChapelGoldenEagle(root, dynamic);
  addPiazzaGoldenMotes(root, dynamic);
  addFountainMist(root, dynamic);

  return {
    root,
    update(t) {
      // Gentle expanding crystalline ripples on the Piazza fountain basin
      for (let i = 0; i < dynamic.waterRipples.length; i++) {
        const ring = dynamic.waterRipples[i];
        const phase = (t * 0.45 + i * 0.33) % 1;
        const s = 0.65 + phase * 1.45;
        ring.scale.set(s, s, 1);
        ring.material.opacity = (1 - phase) * 0.62;
      }
      // Subtle breeze sway on overhead festival lantern garlands & banners
      for (let i = 0; i < dynamic.lanternStrings.length; i++) {
        const sg = dynamic.lanternStrings[i];
        sg.rotation.x = Math.sin(t * 0.9 + i * 1.7) * 0.015;
      }
      for (let i = 0; i < dynamic.bannerCloths.length; i++) {
        const b = dynamic.bannerCloths[i];
        b.rotation.z = Math.sin(t * 1.9 + i * 0.85) * 0.08;
      }
      // Flickering High Chapel ceremonial braziers
      for (let i = 0; i < dynamic.braziers.length; i++) {
        const br = dynamic.braziers[i];
        const f = 0.9 + Math.sin(t * 6.8 + i * 1.9) * 0.16;
        const w = 0.95 + Math.cos(t * 5.2 + i * 1.1) * 0.08;
        br.outer.scale.set(w, f, w);
        br.core.scale.set(1, 0.92 + Math.sin(t * 8.4 + i * 2.1) * 0.18, 1);
        br.outer.material.emissiveIntensity = 2.2 + Math.sin(t * 7.2 + i * 1.3) * 0.45;
      }
      // Circling Piazza doves with flapping wings
      for (let i = 0; i < dynamic.doves.length; i++) {
        const d = dynamic.doves[i];
        if (d.perched) {
          d.group.rotation.y = d.baseYaw + Math.sin(t * 0.9 + d.phase) * 0.35;
          d.group.position.y = d.baseY + Math.abs(Math.sin(t * 2.4 + d.phase)) * 0.025;
          continue;
        }
        const a = t * d.speed + d.phase;
        const x = d.cx + Math.cos(a) * d.rx;
        const z = d.cz + Math.sin(a) * d.rz;
        const y = d.cy + Math.sin(a * 2.1 + d.phase) * 0.95;
        d.group.position.set(x, y, z);
        const dx = -Math.sin(a) * d.rx;
        const dz = Math.cos(a) * d.rz;
        d.group.rotation.y = Math.atan2(dx, dz);
        const flap = Math.sin(t * 11.5 + d.phase * 3.0) * 0.58;
        d.wingL.rotation.z = flap;
        d.wingR.rotation.z = -flap;
      }
      // Golden eagle soaring lazily above the High Chapel spire & Piazza
      if (dynamic.eagle) {
        const e = dynamic.eagle;
        const a = t * 0.19;
        const ex = Math.cos(a) * 28.0;
        const ez = -52.0 + Math.sin(a) * 34.0;
        const ey = 32.5 + Math.sin(a * 2.0) * 2.6;
        e.group.position.set(ex, ey, ez);
        const dx = -Math.sin(a) * 28.0;
        const dz = Math.cos(a) * 34.0;
        e.group.rotation.y = Math.atan2(dx, dz);
        e.group.rotation.z = 0.22; // banking into the thermal
        const glide = Math.sin(t * 1.4) * 0.09;
        e.wingL.rotation.z = glide + 0.08;
        e.wingR.rotation.z = -glide - 0.08;
      }
      // Drifting golden dust motes & evening fireflies
      if (dynamic.motes && dynamic.moteBase) {
        const pos = dynamic.motes.geometry.attributes.position;
        const base = dynamic.moteBase;
        for (let i = 0; i < pos.count; i++) {
          const i3 = i * 3;
          pos.setXYZ(
            i,
            base[i3] + Math.sin(t * 0.45 + i * 1.37) * 0.9,
            base[i3 + 1] + Math.sin(t * 0.62 + i * 0.91) * 0.65,
            base[i3 + 2] + Math.cos(t * 0.39 + i * 1.73) * 0.9,
          );
        }
        pos.needsUpdate = true;
      }
      // Gently rising crystalline mist above the Piazza fountain
      for (let i = 0; i < dynamic.mistSprites.length; i++) {
        const sp = dynamic.mistSprites[i];
        const phase = (t * 0.32 + i * 0.25) % 1;
        sp.position.y = 1.15 + phase * 1.85;
        const sc = 1.6 + phase * 1.8;
        sp.scale.set(sc, sc * 0.72, 1);
        sp.material.opacity = Math.sin(phase * Math.PI) * 0.16;
      }
    },
  };
}

/* ------------------------------------------------------------------ */
/* 1. Pietra Dura Marble Sunburst Medallion (east of piazza-way)      */
/* ------------------------------------------------------------------ */

function addPiazzaMosaic(root) {
  const tex = makePiazzaMosaicTexture();
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.42,
    metalness: 0.08,
    envMapIntensity: 1.15,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(5.2, 48), mat);
  disc.rotation.x = -HALF_PI;
  disc.position.set(7.2, 0.04, -5.8);
  disc.receiveShadow = true;
  root.add(disc);
}

/* ------------------------------------------------------------------ */
/* 2. Open-Air Royal Herald's Pavilion (7.2, -18.2)                   */
/* ------------------------------------------------------------------ */

function addRoyalPiazzaPavilion(root, m, colliders) {
  const px = 7.2;
  const pz = -18.2;
  const g = new THREE.Group();
  g.name = 'piazza-royal-pavilion';
  g.position.set(px, 0, pz);
  root.add(g);

  // Two-stepped octagonal marble dais
  const dais1 = new THREE.Mesh(new THREE.CylinderGeometry(3.85, 4.05, 0.24, 8), m.stone);
  dais1.rotation.y = Math.PI / 8;
  dais1.position.y = 0.12;
  dais1.receiveShadow = true;
  g.add(dais1);

  const dais2 = new THREE.Mesh(new THREE.CylinderGeometry(3.35, 3.45, 0.22, 8), m.marble);
  dais2.rotation.y = Math.PI / 8;
  dais2.position.y = 0.35;
  dais2.receiveShadow = true;
  g.add(dais2);

  // 8 slender marble Corinthian columns with gold base & capital rings
  const marbleParts = [];
  const goldParts = [];
  const colR = 2.95;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const cx = Math.cos(a) * colR;
    const cz = Math.sin(a) * colR;
    const shaft = new THREE.CylinderGeometry(0.14, 0.17, 3.5, 10);
    shaft.translate(cx, 2.21, cz);
    marbleParts.push(shaft);

    const baseRing = new THREE.CylinderGeometry(0.24, 0.26, 0.2, 8);
    baseRing.translate(cx, 0.56, cz);
    goldParts.push(baseRing);

    const cap = new THREE.CylinderGeometry(0.26, 0.18, 0.22, 8);
    cap.translate(cx, 4.02, cz);
    goldParts.push(cap);
  }

  // Entablature cornice ring
  const cornice = new THREE.TorusGeometry(colR, 0.22, 8, 8);
  cornice.rotateX(HALF_PI);
  cornice.rotateY(Math.PI / 8);
  cornice.translate(0, 4.28, 0);
  marbleParts.push(cornice);

  const goldTrim = new THREE.TorusGeometry(colR + 0.18, 0.08, 6, 8);
  goldTrim.rotateX(HALF_PI);
  goldTrim.rotateY(Math.PI / 8);
  goldTrim.translate(0, 4.46, 0);
  goldParts.push(goldTrim);

  // Ribbed golden straps & spire finial atop the crimson cupola
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const rib = new THREE.TorusGeometry(3.08, 0.06, 6, 16, HALF_PI * 1.02);
    rib.scale(1, 0.92, 1);
    rib.rotateY(a);
    rib.translate(0, 4.38, 0);
    goldParts.push(rib);
  }
  const needle = new THREE.CylinderGeometry(0.06, 0.26, 1.3, 8);
  needle.translate(0, 7.65, 0);
  goldParts.push(needle);
  const orb = new THREE.SphereGeometry(0.22, 10, 8);
  orb.translate(0, 8.38, 0);
  goldParts.push(orb);

  // Central ornamental golden herald lectern
  const lecStand = new THREE.CylinderGeometry(0.12, 0.24, 1.15, 8);
  lecStand.translate(0, 1.04, 0);
  goldParts.push(lecStand);
  const lecBook = new THREE.BoxGeometry(0.75, 0.09, 0.55);
  lecBook.rotateX(0.3);
  lecBook.translate(0, 1.65, 0);
  marbleParts.push(lecBook);

  const mMesh = new THREE.Mesh(mergeSafe(marbleParts, false), m.marble);
  mMesh.castShadow = true;
  mMesh.receiveShadow = true;
  g.add(mMesh);

  const gMesh = new THREE.Mesh(mergeSafe(goldParts, false), m.gold);
  gMesh.castShadow = true;
  g.add(gMesh);

  // Graceful royal-crimson domed canopy
  const domeGeo = new THREE.SphereGeometry(3.05, 16, 10, 0, Math.PI * 2, 0, HALF_PI * 1.02);
  domeGeo.scale(1, 0.92, 1);
  const dome = new THREE.Mesh(domeGeo, m.crimson);
  dome.position.y = 4.38;
  dome.castShadow = true;
  g.add(dome);

  // Warm hanging center lantern inside the cupola (zero extra PointLights)
  const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.4, 6), m.iron);
  chain.position.y = 6.2;
  g.add(chain);
  const innerLamp = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), m.lanternGlow);
  innerLamp.position.y = 5.4;
  g.add(innerLamp);

  colliders.circles.push({ x: px, z: pz, r: 0.7, minY: 0, maxY: 2.5 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    colliders.circles.push({
      x: px + Math.cos(a) * colR,
      z: pz + Math.sin(a) * colR,
      r: 0.25,
      minY: 0,
      maxY: 4.5,
    });
  }
}

/* ------------------------------------------------------------------ */
/* 3. Piazza Fountain Water Jets, Ripples & Corner Rose Urns          */
/* ------------------------------------------------------------------ */

function addFountainEnhancement(root, m, dynamic) {
  const fx = -8;
  const fz = -10;
  const g = new THREE.Group();
  g.name = 'fountain-enhancement';
  g.position.set(fx, 0, fz);
  root.add(g);

  // 4 gracefully arcing crystalline water jets springing from upper bowl to lower basin
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(ca * 0.95, 2.92, sa * 0.95),
      new THREE.Vector3(ca * 2.25, 3.65, sa * 2.25),
      new THREE.Vector3(ca * 3.1, 0.88, sa * 3.1),
    );
    const jetGeo = new THREE.TubeGeometry(curve, 14, 0.055, 6, false);
    g.add(new THREE.Mesh(jetGeo, m.waterJet));
  }

  // Center crown spray plume
  const plume = new THREE.Mesh(new THREE.ConeGeometry(0.18, 1.35, 8), m.waterJet);
  plume.position.y = 4.18;
  g.add(plume);

  // 3 gently expanding concentric water ripple rings on the lower basin surface
  for (let i = 0; i < 3; i++) {
    const rMat = new THREE.MeshBasicMaterial({
      color: 0xe6fbff,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.74, 1.9, 32), rMat);
    ring.rotation.x = -HALF_PI;
    ring.position.y = 0.9;
    g.add(ring);
    dynamic.waterRipples.push(ring);
  }

  // 4 sculpted marble urn planters brimming with blooms, placed in the gaps between benches [0.85, 2.7, 4.65]
  const urnAngles = [0.0, 1.77, 3.67, 5.52];
  const urns = [];
  const greens = [];
  const reds = [];
  const golds = [];
  for (let i = 0; i < urnAngles.length; i++) {
    const a = urnAngles[i];
    const ux = Math.cos(a) * 5.75;
    const uz = Math.sin(a) * 5.75;

    const base = new THREE.CylinderGeometry(0.38, 0.46, 0.56, 8);
    base.translate(ux, 0.28, uz);
    urns.push(base);
    const bowl = new THREE.CylinderGeometry(0.56, 0.32, 0.42, 10);
    bowl.translate(ux, 0.76, uz);
    urns.push(bowl);

    const tuft = new THREE.IcosahedronGeometry(0.46, 1);
    tuft.scale(1.15, 0.72, 1.15);
    tuft.translate(ux, 1.05, uz);
    greens.push(tuft);

    for (let b = 0; b < 4; b++) {
      const ba = (b / 4) * Math.PI * 2 + i;
      const fl = new THREE.SphereGeometry(0.14, 6, 5);
      fl.translate(ux + Math.cos(ba) * 0.28, 1.24 + (b % 2) * 0.08, uz + Math.sin(ba) * 0.28);
      if ((i + b) % 2 === 0) reds.push(fl);
      else golds.push(fl);
    }
  }
  const urnMesh = new THREE.Mesh(mergeSafe(urns, false), m.marble);
  urnMesh.castShadow = true;
  urnMesh.receiveShadow = true;
  g.add(urnMesh);
  g.add(new THREE.Mesh(mergeSafe(greens, false), m.leaf));
  g.add(new THREE.Mesh(mergeSafe(reds, false), m.petalRed));
  g.add(new THREE.Mesh(mergeSafe(golds, false), m.petalGold));
}

/* ------------------------------------------------------------------ */
/* 4. Overhead Warm Silk Festival Lantern Garlands across the Piazza  */
/* ------------------------------------------------------------------ */

function addFestivalLanternGarlands(root, m, dynamic) {
  const spans = [
    { x0: -28.6, x1: 28.6, z: -6.2, yEnd: 11.4, sag: 2.2, count: 9 },
    { x0: -28.6, x1: 28.6, z: 3.2, yEnd: 11.2, sag: 2.1, count: 9 },
  ];

  for (const sp of spans) {
    const sg = new THREE.Group();
    sg.position.set(0, sp.yEnd, sp.z);

    const mid = (sp.x0 + sp.x1) * 0.5;
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(sp.x0, 0, 0),
      new THREE.Vector3(mid, -sp.sag * 1.45, 0),
      new THREE.Vector3(sp.x1, 0, 0),
    );
    const wire = new THREE.Mesh(new THREE.TubeGeometry(curve, 22, 0.035, 6, false), m.iron);
    sg.add(wire);

    const globes = [];
    const caps = [];
    const tassels = [];
    for (let i = 1; i <= sp.count; i++) {
      const t = i / (sp.count + 1);
      const pt = curve.getPoint(t);
      const globe = new THREE.SphereGeometry(0.28, 8, 6);
      globe.scale(1, 1.28, 1);
      globe.translate(pt.x, pt.y - 0.36, pt.z);
      globes.push(globe);
      const cap = new THREE.CylinderGeometry(0.15, 0.19, 0.13, 6);
      cap.translate(pt.x, pt.y - 0.02, pt.z);
      caps.push(cap);
      const tassel = new THREE.ConeGeometry(0.11, 0.2, 6);
      tassel.rotateX(Math.PI);
      tassel.translate(pt.x, pt.y - 0.78, pt.z);
      tassels.push(tassel);
    }
    sg.add(new THREE.Mesh(mergeSafe(globes, false), m.lanternGlow));
    sg.add(new THREE.Mesh(mergeSafe(caps, false), m.gold));
    sg.add(new THREE.Mesh(mergeSafe(tassels, false), m.iron));
    root.add(sg);
    dynamic.lanternStrings.push(sg);
  }
}

/* ------------------------------------------------------------------ */
/* 5. South Gate Avenue Processional Lantern Standards & Banners      */
/* ------------------------------------------------------------------ */

function addSouthAvenueStandards(root, m, colliders, dynamic) {
  const zList = [42, 54, 69, 81, 96, 108];
  const ironParts = [];
  const goldParts = [];
  const glowParts = [];

  for (let zi = 0; zi < zList.length; zi++) {
    const z = zList[zi];
    for (const side of [-1, 1]) {
      const x = 15.5 + side * 4.1;
      const base = new THREE.CylinderGeometry(0.22, 0.32, 0.55, 8);
      base.translate(x, 0.275, z);
      ironParts.push(base);

      const post = new THREE.CylinderGeometry(0.075, 0.11, 4.9, 8);
      post.translate(x, 2.75, z);
      ironParts.push(post);

      const arm = new THREE.BoxGeometry(0.75, 0.08, 0.08);
      arm.translate(x - side * 0.35, 4.65, z);
      ironParts.push(arm);

      const lamp = new THREE.OctahedronGeometry(0.23, 0);
      lamp.scale(0.82, 1.32, 0.82);
      lamp.translate(x - side * 0.65, 4.3, z);
      glowParts.push(lamp);

      const hood = new THREE.ConeGeometry(0.32, 0.22, 6);
      hood.translate(x - side * 0.65, 4.62, z);
      ironParts.push(hood);

      const finial = new THREE.SphereGeometry(0.11, 8, 6);
      finial.translate(x, 5.3, z);
      goldParts.push(finial);

      // Vertical crimson/gold guild pennant hanging cleanly inward from the pole
      const clothPivot = new THREE.Group();
      clothPivot.position.set(x - side * 0.42, 3.85, z);
      const cloth = new THREE.Mesh(
        new THREE.BoxGeometry(0.55, 1.55, 0.04),
        (zi + (side > 0 ? 1 : 0)) % 2 === 0 ? m.crimson : m.gold,
      );
      cloth.position.y = -0.82;
      clothPivot.add(cloth);
      root.add(clothPivot);
      dynamic.bannerCloths.push(clothPivot);

      colliders.circles.push({ x, z, r: 0.35, minY: 0, maxY: 5.5 });
    }
  }

  const iMesh = new THREE.Mesh(mergeSafe(ironParts, false), m.iron);
  iMesh.castShadow = true;
  root.add(iMesh);
  root.add(new THREE.Mesh(mergeSafe(goldParts, false), m.gold));
  root.add(new THREE.Mesh(mergeSafe(glowParts, false), m.lanternGlow));
}

/* ------------------------------------------------------------------ */
/* 6. High Chapel Forecourt Ceremonial Stone Urn Braziers             */
/* ------------------------------------------------------------------ */

function addHighChapelForecourtBraziers(root, m, colliders, dynamic) {
  const stoneParts = [];
  const ironParts = [];

  // Placed strictly south of the High Chapel front marble step (z = -64.5, -57.5, -50.5)
  for (const z of [-64.5, -57.5, -50.5]) {
    for (const side of [-1, 1]) {
      const x = side * 9.6;
      const plinth = new THREE.BoxGeometry(1.15, 0.9, 1.15);
      plinth.translate(x, 0.45, z);
      stoneParts.push(plinth);
      const ped = new THREE.CylinderGeometry(0.32, 0.42, 1.6, 8);
      ped.translate(x, 1.7, z);
      stoneParts.push(ped);
      const bowl = new THREE.CylinderGeometry(0.64, 0.3, 0.46, 10);
      bowl.translate(x, 2.7, z);
      ironParts.push(bowl);
      const rim = new THREE.TorusGeometry(0.62, 0.055, 6, 12);
      rim.rotateX(HALF_PI);
      rim.translate(x, 2.92, z);
      ironParts.push(rim);

      const emberBed = new THREE.CylinderGeometry(0.5, 0.44, 0.14, 8);
      emberBed.translate(x, 2.88, z);
      const emberMesh = new THREE.Mesh(emberBed, m.flameOuter);
      root.add(emberMesh);

      const outerMat = m.flameOuter.clone();
      const outer = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.18, 9), outerMat);
      outer.position.set(x, 3.45, z);
      root.add(outer);

      const core = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.72, 7), m.flameCore);
      core.position.set(x, 3.28, z);
      root.add(core);

      dynamic.braziers.push({ outer, core });

      colliders.circles.push({ x, z, r: 0.65, minY: 0, maxY: 3.5 });
    }
  }

  const sMesh = new THREE.Mesh(mergeSafe(stoneParts, false), m.stone);
  sMesh.castShadow = true;
  sMesh.receiveShadow = true;
  root.add(sMesh);
  root.add(new THREE.Mesh(mergeSafe(ironParts, false), m.iron));
}

/* ------------------------------------------------------------------ */
/* 7. Seated Café Patrons & Tableware (matching src/props.js coords)  */
/* ------------------------------------------------------------------ */

function addCafePatronsAndTableware(root, m) {
  const cafes = [
    { x: -21.5, z: -2.4, rot: 0.32, seated: [true, true, false, true] },
    { x: 22.6, z: -7.2, rot: -0.52, seated: [true, false, true, true] },
  ];
  const tables = [
    [-1.18, 0.22],
    [1.18, -0.18],
  ];
  const chairAngles = [0.35, 2.9];

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xe3b896, roughness: 0.85 });
  const terracottaMat = new THREE.MeshStandardMaterial({ color: 0xb25438, roughness: 0.72 });
  const tealCloakMat = new THREE.MeshStandardMaterial({ color: 0x2f5a5c, roughness: 0.86 });
  const ochreCloakMat = new THREE.MeshStandardMaterial({ color: 0xb87d2e, roughness: 0.86 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x3b281c, roughness: 0.9 });
  const ceramicMat = new THREE.MeshStandardMaterial({ color: 0xf2e9d8, roughness: 0.45 });

  const cloakMats = [m.crimson, tealCloakMat, ochreCloakMat];
  let idx = 0;

  for (const cafe of cafes) {
    const cg = new THREE.Group();
    cg.name = 'piazza-cafe-life';
    cg.position.set(cafe.x, 0, cafe.z);
    cg.rotation.y = cafe.rot;
    root.add(cg);

    for (let ti = 0; ti < tables.length; ti++) {
      const [tx, tz] = tables[ti];
      // Wine carafe & ceramic mugs on tabletop (table surface top = 0.7825)
      const carafe = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.085, 0.24, 8), terracottaMat);
      carafe.position.set(tx - 0.08, 0.903, tz + 0.04);
      carafe.castShadow = true;
      cg.add(carafe);

      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.036, 0.08, 8), terracottaMat);
      neck.position.set(tx - 0.08, 1.05, tz + 0.04);
      cg.add(neck);

      for (const [mx, mz] of [[0.14, -0.09], [0.06, 0.16]]) {
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.038, 0.09, 8), ceramicMat);
        cup.position.set(tx + mx, 0.828, tz + mz);
        cg.add(cup);
      }

      for (let ci = 0; ci < chairAngles.length; ci++) {
        const slot = ti * 2 + ci;
        if (!cafe.seated[slot]) continue;

        const a = chairAngles[ci];
        const cx = tx + Math.cos(a) * 0.96;
        const cz = tz + Math.sin(a) * 0.96;
        const rot = Math.PI / 2 - a;

        const p = new THREE.Group();
        p.position.set(cx, 0.48, cz);
        p.rotation.y = rot;
        const cloak = cloakMats[idx % cloakMats.length];
        idx++;

        // Seated skirt/legs resting forward toward the table
        const lap = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.34), cloak);
        lap.position.set(0, 0.08, -0.06);
        lap.castShadow = true;
        p.add(lap);

        const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.075, 0.38, 7), hairMat);
        shin.position.set(0, -0.18, -0.2);
        p.add(shin);

        // Torso & shoulders
        const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.48, 8), cloak);
        torso.position.set(0, 0.36, 0.02);
        torso.castShadow = true;
        p.add(torso);

        // Head & Renaissance cap/hair
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.125, 8, 8), skinMat);
        head.position.set(0, 0.72, 0.0);
        head.castShadow = true;
        p.add(head);

        const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.13, 0.09, 8), idx % 2 === 0 ? hairMat : m.gold);
        hat.position.set(0, 0.81, 0.0);
        p.add(hat);

        cg.add(p);
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* 8. Animated Flock of White Piazza Doves                            */
/* ------------------------------------------------------------------ */

function addPiazzaDoves(root, dynamic) {
  const doveMat = new THREE.MeshStandardMaterial({ color: 0xf6f1e7, roughness: 0.72 });
  const wingMat = new THREE.MeshStandardMaterial({ color: 0xe6dfd2, roughness: 0.78, side: THREE.DoubleSide });
  const beakMat = new THREE.MeshStandardMaterial({ color: 0xd98a38, roughness: 0.6 });

  const makeDove = (scale = 1) => {
    const group = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.14, 7, 6), doveMat);
    body.scale.set(0.85, 0.78, 1.55);
    group.add(body);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 5), doveMat);
    head.position.set(0, 0.08, 0.19);
    group.add(head);

    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.08, 5), beakMat);
    beak.rotation.x = HALF_PI;
    beak.position.set(0, 0.075, 0.27);
    group.add(beak);

    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.22, 5), wingMat);
    tail.rotation.x = -HALF_PI;
    tail.position.set(0, 0.02, -0.24);
    group.add(tail);

    const wingGeo = new THREE.BoxGeometry(0.36, 0.02, 0.19);
    const wingL = new THREE.Mesh(wingGeo, wingMat);
    wingL.geometry = wingGeo.clone().translate(-0.18, 0, 0);
    wingL.position.set(-0.06, 0.04, 0.02);
    group.add(wingL);

    const wingR = new THREE.Mesh(wingGeo.clone().translate(0.18, 0, 0), wingMat);
    wingR.position.set(0.06, 0.04, 0.02);
    group.add(wingR);

    group.scale.setScalar(scale);
    return { group, wingL, wingR };
  };

  // 9 doves wheeling gracefully above the Fountain, Medallion & Royal Herald's Pavilion
  for (let i = 0; i < 9; i++) {
    const dove = makeDove(0.95 + (i % 3) * 0.12);
    const phase = (i / 9) * Math.PI * 2;
    const isEast = i % 2 === 0;
    root.add(dove.group);
    dynamic.doves.push({
      ...dove,
      perched: false,
      cx: isEast ? 6.5 : -6.5,
      cz: isEast ? -14.5 : -8.5,
      rx: 6.2 + (i % 3) * 2.1,
      rz: 5.5 + ((i + 1) % 3) * 1.9,
      cy: 8.4 + (i % 4) * 1.35,
      speed: 0.48 + (i % 3) * 0.08,
      phase,
    });
  }

  // 3 doves perched calmly along the Piazza fountain rim (radius ~4.62, y ~0.92)
  const perchAngles = [0.45, 2.25, 5.15];
  for (let i = 0; i < perchAngles.length; i++) {
    const a = perchAngles[i];
    const dove = makeDove(0.92);
    dove.wingL.rotation.z = 0.65;
    dove.wingR.rotation.z = -0.65;
    const x = -8 + Math.cos(a) * 4.58;
    const z = -10 + Math.sin(a) * 4.58;
    const baseY = 0.96;
    const baseYaw = Math.PI - a;
    dove.group.position.set(x, baseY, z);
    dove.group.rotation.y = baseYaw;
    root.add(dove.group);
    dynamic.doves.push({
      ...dove,
      perched: true,
      baseY,
      baseYaw,
      phase: i * 1.9,
    });
  }
}

/* ------------------------------------------------------------------ */
/* 9. Golden Eagle Soaring over the High Chapel Spire & Piazza        */
/* ------------------------------------------------------------------ */

function addChapelGoldenEagle(root, dynamic) {
  const featherMat = new THREE.MeshStandardMaterial({ color: 0x5c3c22, roughness: 0.8 });
  const tipMat = new THREE.MeshStandardMaterial({ color: 0xd9c298, roughness: 0.78 });
  const beakMat = new THREE.MeshStandardMaterial({ color: 0xe3a83a, roughness: 0.55 });

  const group = new THREE.Group();
  group.name = 'chapel-golden-eagle';

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 7), featherMat);
  body.scale.set(0.85, 0.7, 1.9);
  group.add(body);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 7, 6), tipMat);
  head.position.set(0, 0.14, 0.78);
  group.add(head);

  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.28, 5), beakMat);
  beak.rotation.x = HALF_PI;
  beak.position.set(0, 0.12, 1.05);
  group.add(beak);

  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.05, 0.82), tipMat);
  tail.position.set(0, 0.02, -0.95);
  group.add(tail);

  const wingL = new THREE.Group();
  const wLInner = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.06, 0.72), featherMat);
  wLInner.position.set(-0.78, 0, -0.05);
  wingL.add(wLInner);
  const wLOuter = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.045, 0.48), tipMat);
  wLOuter.position.set(-1.95, 0.06, -0.18);
  wLOuter.rotation.z = -0.18;
  wingL.add(wLOuter);
  wingL.position.set(-0.22, 0.1, 0.05);
  group.add(wingL);

  const wingR = new THREE.Group();
  const wRInner = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.06, 0.72), featherMat);
  wRInner.position.set(0.78, 0, -0.05);
  wingR.add(wRInner);
  const wROuter = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.045, 0.48), tipMat);
  wROuter.position.set(1.95, 0.06, -0.18);
  wROuter.rotation.z = 0.18;
  wingR.add(wROuter);
  wingR.position.set(0.22, 0.1, 0.05);
  group.add(wingR);

  group.scale.setScalar(1.05);
  root.add(group);
  dynamic.eagle = { group, wingL, wingR };
}

/* ------------------------------------------------------------------ */
/* 10. Soft Radial Glow Texture + Piazza Golden Motes & Fountain Mist */
/* ------------------------------------------------------------------ */

function makeSoftGlowTexture(r, g, b, alpha = 1) {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  grad.addColorStop(0, `rgba(${r},${g},${b},${alpha})`);
  grad.addColorStop(0.45, `rgba(${r},${g},${b},${alpha * 0.45})`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function addPiazzaGoldenMotes(root, dynamic) {
  const count = 96;
  const base = new Float32Array(count * 3);
  const curr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    // Deterministic pseudo-random spread across Piazza & Chapel forecourt
    const h1 = Math.sin(i * 127.1 + 311.7) * 43758.5453;
    const h2 = Math.sin(i * 269.5 + 183.3) * 43758.5453;
    const h3 = Math.sin(i * 419.2 + 73.1) * 43758.5453;
    const f1 = h1 - Math.floor(h1);
    const f2 = h2 - Math.floor(h2);
    const f3 = h3 - Math.floor(h3);

    let x;
    let z;
    if (i < 72) {
      x = -24 + f1 * 48;
      z = -24 + f2 * 38;
    } else {
      x = -12 + f1 * 24;
      z = -68 + f2 * 22;
    }
    const y = 1.1 + f3 * 9.5;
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
    map: makeSoftGlowTexture(255, 224, 148, 0.95),
    size: 0.55,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const pts = new THREE.Points(geo, mat);
  pts.name = 'piazza-golden-motes';
  root.add(pts);
  dynamic.motes = pts;
  dynamic.moteBase = base;
}

function addFountainMist(root, dynamic) {
  const mistTex = makeSoftGlowTexture(220, 245, 255, 0.55);
  for (let i = 0; i < 4; i++) {
    const mat = new THREE.SpriteMaterial({
      map: mistTex,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const sp = new THREE.Sprite(mat);
    const a = (i / 4) * Math.PI * 2;
    sp.position.set(-8 + Math.cos(a) * 0.75, 1.8, -10 + Math.sin(a) * 0.75);
    sp.scale.set(2.2, 1.6, 1);
    root.add(sp);
    dynamic.mistSprites.push(sp);
  }
}
