import * as THREE from 'three';
import { mergeSafe, buildOrganicCypressParts } from './geometry.js';

const HALF_PI = Math.PI / 2;

export const VANITAS_CENTER = { x: -155, z: -310 };

/**
 * Generates an ornate midnight-indigo & gilded-brass Gothic clockface dial
 * texture procedurally for the Vanitas Pavilion floor (zero external fetches).
 */
function makeVanitasClockDialTexture() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;

  ctx.fillStyle = '#111829';
  ctx.fillRect(0, 0, size, size);

  const bgGrad = ctx.createRadialGradient(cx, cy, 12, cx, cy, 250);
  bgGrad.addColorStop(0, '#1c325e');
  bgGrad.addColorStop(0.58, '#131d36');
  bgGrad.addColorStop(1, '#0b0f1c');
  ctx.fillStyle = bgGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, 248, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(cx, cy);

  // Outer brass chapter rings
  ctx.strokeStyle = '#d4ad55';
  ctx.lineWidth = 5;
  for (const r of [240, 212, 166, 114, 52]) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Sapphire lunar arc glow
  ctx.strokeStyle = '#5bb8ff';
  ctx.lineWidth = 3;
  for (const r of [196, 140]) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 12 Roman numerals around the brass chapter ring
  const numerals = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  ctx.fillStyle = '#ebd08a';
  ctx.font = 'bold 20px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 - HALF_PI;
    ctx.save();
    ctx.translate(Math.cos(a) * 184, Math.sin(a) * 184);
    ctx.rotate(a + HALF_PI);
    ctx.fillText(numerals[i], 0, 0);
    ctx.restore();
  }

  // 60 fine minute tick marks
  ctx.strokeStyle = '#c89e48';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    const r0 = i % 5 === 0 ? 214 : 224;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
    ctx.lineTo(Math.cos(a) * 238, Math.sin(a) * 238);
    ctx.stroke();
  }

  // Intricate 6-point clockwork star
  ctx.strokeStyle = '#6ec6ff';
  ctx.lineWidth = 2.4;
  for (let s = 0; s < 2; s++) {
    ctx.beginPath();
    for (let i = 0; i <= 3; i++) {
      const a = (i / 3) * Math.PI * 2 + (s * Math.PI) / 3 - HALF_PI;
      const px = Math.cos(a) * 112;
      const py = Math.sin(a) * 112;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  // Center crescent moon emblem
  ctx.fillStyle = '#8ad8ff';
  ctx.beginPath();
  ctx.arc(0, 0, 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#131d36';
  ctx.beginPath();
  ctx.arc(10, -4, 24, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates an illuminated sapphire-blue page texture for the hovering Book of Vanitas.
 */
function makeGrimoirePageTexture() {
  const w = 256;
  const h = 320;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#122242';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = '#7ad4ff';
  ctx.lineWidth = 4;
  ctx.strokeRect(12, 12, w - 24, h - 24);

  ctx.strokeStyle = '#e0be6b';
  ctx.lineWidth = 2;
  ctx.strokeRect(20, 20, w - 40, h - 40);

  // Miniature blue moon seal in the middle
  ctx.strokeStyle = '#9fe3ff';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(w / 2, h / 2 - 20, 42, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(w / 2, h / 2 - 20, 26, 0, Math.PI * 2);
  ctx.stroke();

  // Stylized glowing script lines
  ctx.fillStyle = '#8fd9ff';
  for (let i = 0; i < 6; i++) {
    ctx.fillRect(38, 224 + i * 11, w - 76 - (i % 3) * 18, 3);
  }
  ctx.fillRect(38, 42, w - 96, 3);
  ctx.fillRect(38, 54, w - 120, 3);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a delicate glowing sapphire swallowtail butterfly wing texture.
 */
function makeButterflyWingTexture() {
  const w = 128;
  const h = 160;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  // Drawn for the RIGHT wing (hinge at x=4, y=72) — left wing mirrors with scale.x = -1
  const grad = ctx.createRadialGradient(22, 68, 6, 56, 72, 92);
  grad.addColorStop(0, 'rgba(220, 248, 255, 0.98)');
  grad.addColorStop(0.38, 'rgba(92, 198, 255, 0.92)');
  grad.addColorStop(0.78, 'rgba(30, 112, 235, 0.72)');
  grad.addColorStop(1, 'rgba(18, 68, 185, 0.0)');

  ctx.fillStyle = grad;
  // Upper forewing
  ctx.beginPath();
  ctx.moveTo(4, 70);
  ctx.bezierCurveTo(18, 18, 86, 4, 118, 24);
  ctx.bezierCurveTo(124, 48, 92, 82, 18, 78);
  ctx.closePath();
  ctx.fill();

  // Lower hindwing with graceful swallowtail tip
  ctx.beginPath();
  ctx.moveTo(6, 76);
  ctx.bezierCurveTo(56, 74, 96, 98, 86, 128);
  ctx.bezierCurveTo(78, 146, 62, 148, 56, 134);
  ctx.bezierCurveTo(42, 122, 20, 112, 6, 86);
  ctx.closePath();
  ctx.fill();

  // Delicate luminous veins
  ctx.strokeStyle = 'rgba(210, 245, 255, 0.75)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(6, 70);
  ctx.quadraticCurveTo(54, 42, 108, 28);
  ctx.moveTo(6, 72);
  ctx.quadraticCurveTo(48, 62, 88, 54);
  ctx.moveTo(8, 78);
  ctx.quadraticCurveTo(46, 96, 72, 122);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates an atmospheric cratered Crimson Blood-Moon texture with feathered rim.
 */
function makeCrimsonMoonTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.44;

  ctx.clearRect(0, 0, size, size);

  // Soft outer crimson aura
  const aura = ctx.createRadialGradient(cx, cy, r * 0.72, cx, cy, size * 0.5);
  aura.addColorStop(0, 'rgba(255, 62, 88, 0.55)');
  aura.addColorStop(0.55, 'rgba(180, 24, 46, 0.18)');
  aura.addColorStop(1, 'rgba(120, 8, 24, 0)');
  ctx.fillStyle = aura;
  ctx.fillRect(0, 0, size, size);

  // Lunar disc clipped to sphere radius
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();

  const body = ctx.createRadialGradient(cx - r * 0.24, cy - r * 0.24, r * 0.08, cx, cy, r * 1.04);
  body.addColorStop(0, '#ff8e96');
  body.addColorStop(0.36, '#d9283e');
  body.addColorStop(0.76, '#870e20');
  body.addColorStop(1, '#3b0410');
  ctx.fillStyle = body;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

  // Soft feathered lunar maria shading across the limb (no hard blob clusters)
  const maria = [
    [-0.36, -0.24, 0.42],
    [0.34, -0.10, 0.46],
    [0.14, 0.36, 0.44],
    [-0.42, 0.28, 0.36],
    [-0.06, -0.46, 0.32],
    [0.44, 0.30, 0.30],
  ];
  for (const [mx, my, rad] of maria) {
    const px = cx + mx * r;
    const py = cy + my * r;
    const mg = ctx.createRadialGradient(px, py, 0, px, py, rad * r);
    mg.addColorStop(0, 'rgba(60, 4, 14, 0.34)');
    mg.addColorStop(0.6, 'rgba(72, 6, 18, 0.14)');
    mg.addColorStop(1, 'rgba(72, 6, 18, 0)');
    ctx.fillStyle = mg;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  }

  // Faint bright limb rim highlight
  const rim = ctx.createRadialGradient(cx, cy, r * 0.78, cx, cy, r);
  rim.addColorStop(0, 'rgba(255, 160, 170, 0)');
  rim.addColorStop(1, 'rgba(255, 120, 132, 0.38)');
  ctx.fillStyle = rim;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a soft radial glow sprite texture for the Crimson Moon corona.
 */
function makeMoonHaloTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const cx = size / 2;
  const grad = ctx.createRadialGradient(cx, cx, size * 0.14, cx, cx, size * 0.5);
  grad.addColorStop(0, 'rgba(255, 78, 102, 0.42)');
  grad.addColorStop(0.45, 'rgba(190, 26, 52, 0.16)');
  grad.addColorStop(1, 'rgba(110, 8, 22, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds a precision-machined single-piece ExtrudeGeometry clockwork gear with
 * seamless involute teeth, arched spoke cutouts, and a solid central hub.
 */
function buildClockworkGear(outerR, innerR, thickness, teeth, mat, spokes = 6) {
  const toothH = (outerR - innerR) * 0.48;
  const tipR = outerR + toothH;
  const rootR = outerR;
  const step = (Math.PI * 2) / teeth;

  const shape = new THREE.Shape();
  for (let i = 0; i < teeth; i++) {
    const a0 = i * step;
    const a1 = a0 + step * 0.18;
    const a2 = a0 + step * 0.32;
    const a3 = a0 + step * 0.52;
    const a4 = a0 + step * 0.66;
    const pts = [
      [Math.cos(a0) * rootR, Math.sin(a0) * rootR],
      [Math.cos(a1) * rootR, Math.sin(a1) * rootR],
      [Math.cos(a2) * tipR, Math.sin(a2) * tipR],
      [Math.cos(a3) * tipR, Math.sin(a3) * tipR],
      [Math.cos(a4) * rootR, Math.sin(a4) * rootR],
    ];
    if (i === 0) shape.moveTo(pts[0][0], pts[0][1]);
    else shape.lineTo(pts[0][0], pts[0][1]);
    for (let k = 1; k < pts.length; k++) shape.lineTo(pts[k][0], pts[k][1]);
  }
  shape.closePath();

  if (spokes <= 0) {
    // Open astrolabe gear ring so hovering centerpiece passes cleanly inside
    const openHole = new THREE.Path();
    openHole.absarc(0, 0, innerR, 0, Math.PI * 2, true);
    shape.holes.push(openHole);
  } else {
    // Arched spoke windows between solid hub and solid rim
    const hubR = Math.max(0.45, innerR * 0.24);
    const spokeHalfAngle = Math.min(0.11, 0.28 / Math.max(1, innerR * 0.45));
    const segStep = (Math.PI * 2) / spokes;
    for (let s = 0; s < spokes; s++) {
      const aStart = s * segStep + spokeHalfAngle;
      const aEnd = (s + 1) * segStep - spokeHalfAngle;
      if (aEnd <= aStart + 0.06) continue;
      const hole = new THREE.Path();
      hole.absarc(0, 0, innerR, aStart, aEnd, false);
      hole.absarc(0, 0, hubR, aEnd, aStart, true);
      hole.closePath();
      shape.holes.push(hole);
    }

    // Crisp center axle cutout
    const axle = new THREE.Path();
    axle.absarc(0, 0, hubR * 0.42, 0, Math.PI * 2, true);
    shape.holes.push(axle);
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.14,
    bevelSize: Math.min(0.05, thickness * 0.16),
    bevelSegments: 2,
    curveSegments: 10,
  });
  geo.translate(0, 0, -thickness * 0.5);

  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Builds the Vanitas Clockwork Pavilion at (-155, -310) inspired by Vanitas no Carte:
 * - Midnight-slate Gothic octagonal terrace with illuminated clockface dial floor
 * - 6 soaring Gothic buttressed piers with pointed arches, open brass lantern cupola & spire
 * - Hovering open Book of Vanitas with glowing sapphire pages & counter-rotating clockwork gears
 * - Distant suspended Crimson Moon crest behind the northern arch
 * - 16 animated glowing sapphire butterflies orbiting the grimoire & pavilion
 * (Zero extra PointLights.)
 */
export function buildVanitasPavilion(world, materials, textures, colliders, activities) {
  const vx = VANITAS_CENTER.x;
  const vz = VANITAS_CENTER.z;

  const group = new THREE.Group();
  group.name = 'vanitas-pavilion';
  group.position.set(vx, 0, vz);
  world.add(group);

  activities.push({
    id: 'vanitas-grimoire',
    x: vx,
    z: vz + 5.2,
    radius: 6.5,
    text: 'Open the Clockwork Book of Vanitas',
    type: 'vanitas',
  });

  // Materials
  const slateMat = new THREE.MeshStandardMaterial({
    map: textures.plaster,
    normalMap: textures.plasterNormal,
    normalScale: new THREE.Vector2(0.35, 0.35),
    color: 0x262f45,
    roughness: 0.76,
    metalness: 0.14,
  });

  const trimStoneMat = new THREE.MeshStandardMaterial({
    color: 0x9aa6bc,
    roughness: 0.68,
    metalness: 0.08,
  });

  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xdcb358,
    emissive: 0x5c3e12,
    emissiveIntensity: 0.42,
    roughness: 0.32,
    metalness: 0.84,
    envMapIntensity: 1.35,
  });

  const ironMat = materials.iron ?? new THREE.MeshStandardMaterial({
    color: 0x191d28,
    roughness: 0.48,
    metalness: 0.82,
  });

  const blueGlowMat = new THREE.MeshStandardMaterial({
    color: 0x8be2ff,
    emissive: 0x2698ff,
    emissiveIntensity: 2.2,
    roughness: 0.25,
  });

  const pageTex = makeGrimoirePageTexture();
  const pageMat = new THREE.MeshStandardMaterial({
    map: pageTex,
    emissiveMap: pageTex,
    emissive: 0x3ea8ff,
    emissiveIntensity: 1.35,
    roughness: 0.45,
    side: THREE.DoubleSide,
  });

  const leatherMat = new THREE.MeshStandardMaterial({
    color: 0x14223d,
    roughness: 0.7,
    metalness: 0.22,
  });

  const crimsonMoonMat = new THREE.MeshBasicMaterial({
    map: makeCrimsonMoonTexture(),
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const butterflyWingMat = new THREE.MeshBasicMaterial({
    map: makeButterflyWingTexture(),
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // 1. Stepped octagonal midnight-slate terrace with south marble entrance stairs
  const baseOuter = new THREE.Mesh(new THREE.CylinderGeometry(18.6, 19.6, 0.34, 8), slateMat);
  baseOuter.rotation.y = Math.PI / 8;
  baseOuter.position.y = 0.17;
  baseOuter.receiveShadow = true;
  group.add(baseOuter);

  const baseInner = new THREE.Mesh(new THREE.CylinderGeometry(14.8, 15.6, 0.32, 8), slateMat);
  baseInner.rotation.y = Math.PI / 8;
  baseInner.position.y = 0.48;
  baseInner.receiveShadow = true;
  group.add(baseInner);

  // Illuminated clockface dial inlaid on the upper terrace floor (matte slate stops glare washout)
  const dialTex = makeVanitasClockDialTexture();
  const dialMat = new THREE.MeshStandardMaterial({
    map: dialTex,
    emissiveMap: dialTex,
    emissive: 0x2f74c9,
    emissiveIntensity: 0.62,
    roughness: 0.82,
    metalness: 0.08,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const dialDisc = new THREE.Mesh(new THREE.CircleGeometry(13.2, 48), dialMat);
  dialDisc.rotation.x = -HALF_PI;
  dialDisc.position.y = 0.655;
  dialDisc.receiveShadow = true;
  group.add(dialDisc);

  // South entrance marble stairs centered on the south octagon face with low cheek walls
  for (let s = 0; s < 3; s++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.22, 1.05), trimStoneMat);
    step.position.set(0, 0.11 + s * 0.21, 18.0 - s * 0.85);
    step.receiveShadow = true;
    group.add(step);
  }
  for (const sx of [-3.9, 3.9]) {
    const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.72, 2.75), slateMat);
    cheek.position.set(sx, 0.36, 17.15);
    cheek.receiveShadow = true;
    group.add(cheek);
  }

  // 2. Six soaring Gothic piers positioned symmetrically leaving the South portal completely wide open
  const slateParts = [];
  const ironParts = [];
  const brassParts = [];
  const pierR = 11.4;
  // Six angles avoiding south (+Z, PI/2) so portal between angles is dead-center south
  const pierAngles = [
    Math.PI * 0.72,
    Math.PI * 1.05,
    Math.PI * 1.38,
    Math.PI * 1.62,
    Math.PI * 1.95,
    Math.PI * 2.28,
  ];

  for (let i = 0; i < pierAngles.length; i++) {
    const a = pierAngles[i];
    const px = Math.cos(a) * pierR;
    const pz = Math.sin(a) * pierR;

    const plinth = new THREE.BoxGeometry(1.6, 1.2, 1.6);
    plinth.rotateY(-a);
    plinth.translate(px, 1.24, pz);
    slateParts.push(plinth);

    const shaft = new THREE.CylinderGeometry(0.46, 0.62, 11.4, 8);
    shaft.translate(px, 7.54, pz);
    slateParts.push(shaft);

    const collar = new THREE.TorusGeometry(0.68, 0.09, 6, 12);
    collar.rotateX(HALF_PI);
    collar.translate(px, 12.8, pz);
    brassParts.push(collar);

    const pinnacle = new THREE.ConeGeometry(0.55, 2.8, 6);
    pinnacle.translate(px, 14.6, pz);
    ironParts.push(pinnacle);

    const finial = new THREE.SphereGeometry(0.18, 8, 6);
    finial.translate(px, 16.05, pz);
    brassParts.push(finial);

    // Flying curved Gothic arch rib sweeping up to the brass crown ring
    const midX = Math.cos(a) * (pierR * 0.52);
    const midZ = Math.sin(a) * (pierR * 0.52);
    const topX = Math.cos(a) * 3.1;
    const topZ = Math.sin(a) * 3.1;
    const archCurve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(px, 12.6, pz),
      new THREE.Vector3(midX, 17.8, midZ),
      new THREE.Vector3(topX, 16.2, topZ),
    );
    const rib = new THREE.TubeGeometry(archCurve, 14, 0.24, 6, false);
    ironParts.push(rib);

    colliders.circles.push({ x: vx + px, z: vz + pz, r: 0.9, minY: 0, maxY: 14 });
  }

  // Open brass crown ring, Gothic cupola ribs & spire needle
  const crownRing = new THREE.TorusGeometry(3.2, 0.32, 8, 24);
  crownRing.rotateX(HALF_PI);
  crownRing.translate(0, 16.1, 0);
  brassParts.push(crownRing);

  const spireBase = new THREE.CylinderGeometry(0.75, 2.9, 3.2, 8);
  spireBase.translate(0, 17.8, 0);
  ironParts.push(spireBase);

  for (let r = 0; r < 8; r++) {
    const ra = (r / 8) * Math.PI * 2 + Math.PI / 8;
    const ribCurve = new THREE.LineCurve3(
      new THREE.Vector3(Math.cos(ra) * 2.95, 16.2, Math.sin(ra) * 2.95),
      new THREE.Vector3(Math.cos(ra) * 0.78, 19.35, Math.sin(ra) * 0.78),
    );
    brassParts.push(new THREE.TubeGeometry(ribCurve, 4, 0.08, 6, false));
  }

  const spireCollar = new THREE.TorusGeometry(0.8, 0.12, 6, 16);
  spireCollar.rotateX(HALF_PI);
  spireCollar.translate(0, 19.35, 0);
  brassParts.push(spireCollar);

  const spireNeedle = new THREE.ConeGeometry(0.45, 4.4, 8);
  spireNeedle.translate(0, 21.4, 0);
  brassParts.push(spireNeedle);

  // Symmetric Gothic cobalt lantern standards flanking the south portal & outer octagon corners
  const lampGlowParts = [];
  const lampPositions = [
    [-5.2, 14.9], [5.2, 14.9],
    [-14.2, 5.4], [14.2, 5.4],
    [-13.8, -8.2], [13.8, -8.2],
  ];
  for (const [lx, lz] of lampPositions) {
    const post = new THREE.CylinderGeometry(0.11, 0.17, 4.2, 8);
    post.translate(lx, 2.45, lz);
    ironParts.push(post);
    const cap = new THREE.ConeGeometry(0.4, 0.42, 6);
    cap.translate(lx, 5.02, lz);
    ironParts.push(cap);
    const lamp = new THREE.OctahedronGeometry(0.28, 0);
    lamp.scale(0.85, 1.4, 0.85);
    lamp.translate(lx, 4.55, lz);
    lampGlowParts.push(lamp);
    const baseOrb = new THREE.SphereGeometry(0.12, 6, 5);
    baseOrb.translate(lx, 5.26, lz);
    brassParts.push(baseOrb);
    colliders.circles.push({ x: vx + lx, z: vz + lz, r: 0.45, minY: 0, maxY: 5.5 });
  }

  // Ornate central lectern pedestal supporting the floating Book of Vanitas
  const pedBase = new THREE.CylinderGeometry(1.4, 1.9, 0.85, 8);
  pedBase.translate(0, 1.07, 0);
  slateParts.push(pedBase);
  const pedShaft = new THREE.CylinderGeometry(0.55, 0.85, 1.4, 8);
  pedShaft.translate(0, 2.0, 0);
  slateParts.push(pedShaft);
  const pedRing = new THREE.TorusGeometry(0.95, 0.08, 6, 16);
  pedRing.rotateX(HALF_PI);
  pedRing.translate(0, 2.55, 0);
  brassParts.push(pedRing);

  const slateMesh = new THREE.Mesh(mergeSafe(slateParts, false), slateMat);
  slateMesh.castShadow = true;
  slateMesh.receiveShadow = true;
  group.add(slateMesh);

  const ironMesh = new THREE.Mesh(mergeSafe(ironParts, false), ironMat);
  ironMesh.castShadow = true;
  group.add(ironMesh);

  const brassMesh = new THREE.Mesh(mergeSafe(brassParts, false), brassMat);
  brassMesh.castShadow = true;
  group.add(brassMesh);

  group.add(new THREE.Mesh(mergeSafe(lampGlowParts, false), blueGlowMat));
  colliders.circles.push({ x: vx, z: vz, r: 1.95, minY: 0, maxY: 3.0 });

  // 3. Hovering Open Book of Vanitas & Sapphire Crescent Seal (scaled for heroic legibility)
  const bookPivot = new THREE.Group();
  bookPivot.name = 'book-of-vanitas';
  bookPivot.position.set(0, 3.85, 0);
  group.add(bookPivot);

  const spine = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 2.05), leatherMat);
  bookPivot.add(spine);
  const coverL = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.1, 2.1), leatherMat);
  coverL.position.set(-0.84, 0.24, 0);
  coverL.rotation.z = -0.34;
  bookPivot.add(coverL);
  const coverR = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.1, 2.1), leatherMat);
  coverR.position.set(0.84, 0.24, 0);
  coverR.rotation.z = 0.34;
  bookPivot.add(coverR);

  const pageL = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 1.9), pageMat);
  pageL.rotation.x = -HALF_PI;
  pageL.position.set(0, 0.06, 0);
  coverL.add(pageL);
  const pageR = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 1.9), pageMat);
  pageR.rotation.x = -HALF_PI;
  pageR.position.set(0, 0.06, 0);
  coverR.add(pageR);

  // Floating glowing sapphire prism hovering above the open pages
  const bookCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.48, 0), blueGlowMat);
  bookCrystal.scale.set(0.72, 1.5, 0.72);
  bookCrystal.position.y = 1.68;
  bookPivot.add(bookCrystal);

  // 4. Three counter-rotating precision-extruded gilded brass clockwork gears
  // Great north rose-window gear framed cleanly behind the Gothic piers
  const gearBack = buildClockworkGear(6.6, 5.2, 0.32, 18, brassMat, 6);
  gearBack.position.set(0, 10.6, -10.8);
  group.add(gearBack);

  const gearBackAxle = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 1.2, 12), ironMat);
  gearBackAxle.rotation.x = HALF_PI;
  gearBackAxle.position.set(0, 10.6, -10.8);
  group.add(gearBackAxle);

  // Near-horizontal open astrolabe gear halo orbiting cleanly around the Book of Vanitas
  const gearHalo = buildClockworkGear(3.85, 3.22, 0.16, 16, brassMat, 0);
  gearHalo.position.set(0, 3.85, 0);
  gearHalo.rotation.x = HALF_PI - 0.24;
  group.add(gearHalo);

  // Subtle counter-tilted brass ring encircling the crystal
  const crystalRing = new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.045, 6, 32), brassMat);
  crystalRing.position.set(0, 5.55, 0);
  crystalRing.rotation.x = HALF_PI + 0.48;
  group.add(crystalRing);

  const gearCrown = buildClockworkGear(5.2, 4.35, 0.22, 16, brassMat, 0);
  gearCrown.position.set(0, 15.85, 0);
  gearCrown.rotation.x = HALF_PI;
  group.add(gearCrown);

  // 5. Atmospheric Crimson Blood-Moon with lunar maria, soft corona & delicate double astrolabe ring
  const moonGroup = new THREE.Group();
  moonGroup.position.set(0, 23.8, -19.5);
  const moonCorona = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: makeMoonHaloTexture(),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  moonCorona.scale.set(17.5, 17.5, 1);
  moonGroup.add(moonCorona);

  const moonDisc = new THREE.Mesh(new THREE.PlaneGeometry(11.6, 11.6), crimsonMoonMat);
  moonGroup.add(moonDisc);

  const moonRingOuter = new THREE.Mesh(new THREE.TorusGeometry(5.55, 0.065, 8, 48), brassMat);
  moonGroup.add(moonRingOuter);
  const moonRingInner = new THREE.Mesh(new THREE.TorusGeometry(5.95, 0.035, 6, 48), brassMat);
  moonGroup.add(moonRingInner);
  group.add(moonGroup);

  // 6. Sixteen delicate glowing sapphire swallowtail butterflies orbiting the grimoire & Gothic arches
  const butterflies = [];
  const makeButterfly = () => {
    const bg = new THREE.Group();
    const wGeoR = new THREE.PlaneGeometry(0.46, 0.56);
    wGeoR.translate(0.23, 0, 0);
    const wR = new THREE.Mesh(wGeoR, butterflyWingMat);
    wR.rotation.x = -0.35;
    bg.add(wR);
    const wGeoL = new THREE.PlaneGeometry(0.46, 0.56);
    wGeoL.scale(-1, 1, 1);
    wGeoL.translate(-0.23, 0, 0);
    const wL = new THREE.Mesh(wGeoL, butterflyWingMat);
    wL.rotation.x = -0.35;
    bg.add(wL);
    return { bg, wL, wR };
  };

  for (let i = 0; i < 16; i++) {
    const bf = makeButterfly();
    group.add(bf.bg);
    butterflies.push({
      ...bf,
      r: 3.4 + (i % 4) * 2.5,
      yBase: 2.9 + (i % 5) * 1.9,
      speed: 0.42 + (i % 4) * 0.11,
      phase: (i / 16) * Math.PI * 2,
    });
  }

  // 7. Flanking organic cypresses anchoring the Gothic terrace into the valley
  const cyLeaves = [];
  const cyTrunks = [];
  const trees = [
    [-21.5, -14.5, 1.05], [-23.0, -2.5, 0.92],
    [21.5, -14.5, 1.08], [23.0, -2.5, 0.95],
  ];
  for (let i = 0; i < trees.length; i++) {
    const [tx, tz, sc] = trees[i];
    buildOrganicCypressParts(cyLeaves, cyTrunks, tx, tz, sc, i * 2.3);
    colliders.circles.push({ x: vx + tx, z: vz + tz, r: 0.85, minY: 0, maxY: 11 });
  }
  group.add(new THREE.Mesh(mergeSafe(cyLeaves, false), materials.foliage));
  group.add(new THREE.Mesh(mergeSafe(cyTrunks, false), materials.trunk));

  return {
    root: group,
    update(t) {
      bookPivot.position.y = 3.85 + Math.sin(t * 1.35) * 0.22;
      bookPivot.rotation.y = Math.sin(t * 0.45) * 0.28;
      bookCrystal.rotation.y = t * 1.25;
      bookCrystal.position.y = 1.68 + Math.sin(t * 2.2) * 0.12;

      gearBack.rotation.z = t * 0.18;
      gearHalo.rotation.z = -t * 0.34;
      crystalRing.rotation.z = t * 0.55;
      gearCrown.rotation.z = t * 0.22;

      moonGroup.rotation.y = Math.sin(t * 0.12) * 0.06;

      for (let i = 0; i < butterflies.length; i++) {
        const bf = butterflies[i];
        const a = t * bf.speed + bf.phase;
        bf.bg.position.set(
          Math.cos(a) * bf.r,
          bf.yBase + Math.sin(a * 2.3 + bf.phase) * 0.85,
          Math.sin(a) * bf.r,
        );
        bf.bg.rotation.y = -a;
        const flap = Math.sin(t * 9.5 + bf.phase * 3.0) * 0.72;
        bf.wL.rotation.y = flap;
        bf.wR.rotation.y = -flap;
      }
    },
  };
}
