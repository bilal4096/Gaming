import * as THREE from 'three';
import { mergeSafe, buildOrganicCypressParts } from './geometry.js';

const HALF_PI = Math.PI / 2;

export const SALOUM_SANCTUM_POS = { x: 140, z: -312 };

/**
 * Generates crisp geometric arcane spell-circle CanvasTextures procedurally
 * (hexagrams, octagrams, ticks, concentric arcs, and rune marks) with zero
 * external asset fetches.
 */
function makeSpellCircleTexture({ primary, secondary, rings = 3, sides = 8, innerStar = 6 }) {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);
  ctx.translate(cx, cy);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Soft outer aura
  const aura = ctx.createRadialGradient(0, 0, size * 0.14, 0, 0, size * 0.5);
  aura.addColorStop(0, 'rgba(255,255,255,0)');
  aura.addColorStop(0.68, `${primary}22`);
  aura.addColorStop(0.92, `${primary}14`);
  aura.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.49, 0, Math.PI * 2);
  ctx.fill();

  const drawPolygon = (r, n, rot, color, width) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const a = rot + (i / n) * Math.PI * 2;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  };

  // Concentric calibrated rings
  const ringRadii = rings === 3 ? [238, 208, 170, 118, 72] : [236, 198, 146, 90];
  ringRadii.forEach((r, idx) => {
    ctx.strokeStyle = idx % 2 === 0 ? primary : secondary;
    ctx.lineWidth = idx === 0 ? 4.5 : idx === 1 ? 2.5 : 3.2;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
  });

  // Fine radial degree ticks & rune glyphs between outer rings
  const glyphs = ['ᛟ', 'ᚨ', 'ᚱ', 'ᚲ', 'ᚷ', 'ᛃ', 'ᛈ', 'ᛉ', 'ᛊ', 'ᛏ', 'ᛒ', 'ᛖ', 'ᛗ', 'ᛚ', 'ᛞ', 'ᚹ'];
  const tickCount = 64;
  for (let i = 0; i < tickCount; i++) {
    const a = (i / tickCount) * Math.PI * 2;
    const major = i % 4 === 0;
    const r0 = major ? 208 : 219;
    const r1 = 238;
    ctx.strokeStyle = major ? primary : secondary;
    ctx.lineWidth = major ? 2.6 : 1.3;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
    ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    ctx.stroke();

    if (major) {
      ctx.save();
      ctx.rotate(a + HALF_PI);
      ctx.fillStyle = primary;
      ctx.font = 'bold 20px Georgia, serif';
      ctx.fillText(glyphs[(i / 4) % glyphs.length], 0, -189);
      ctx.restore();
    }
  }

  // Dual overlapping sacred polygons (octagram / hexagram)
  drawPolygon(168, sides, 0, primary, 3.2);
  drawPolygon(168, sides, Math.PI / sides, secondary, 2.8);
  drawPolygon(116, innerStar, 0, secondary, 2.6);
  drawPolygon(116, innerStar, Math.PI / innerStar, primary, 2.6);

  // Cardinal node circles with glowing centers
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    const nx = Math.cos(a) * 168;
    const ny = Math.sin(a) * 168;
    ctx.fillStyle = '#0e1726';
    ctx.beginPath();
    ctx.arc(nx, ny, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = primary;
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(nx, ny, 4.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Inner compass star rays
  ctx.strokeStyle = primary;
  ctx.lineWidth = 2.2;
  for (let i = 0; i < innerStar * 2; i++) {
    const a = (i / (innerStar * 2)) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 24, Math.sin(a) * 24);
    ctx.lineTo(Math.cos(a) * 72, Math.sin(a) * 72);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Builds the Saloum Arcane Sanctum — a 7th-Prince–inspired white-marble and
 * royal-cobalt magic sanctuary with layered floating geometric spell circles,
 * dual-cast crystal pylons, a glowing grimoire lectern, and a levitating
 * mana prism above the dome (zero extra PointLights).
 */
export function buildSaloumSanctum(world, materials, textures, colliders, activities = []) {
  const { x: cx, z: cz } = SALOUM_SANCTUM_POS;
  const g = new THREE.Group();
  g.name = 'saloum-sanctum';
  g.position.set(cx, 0, cz);
  world.add(g);

  const marbleMat = new THREE.MeshStandardMaterial({
    map: textures.plaster,
    normalMap: textures.plasterNormal,
    normalScale: new THREE.Vector2(0.18, 0.18),
    color: 0xf1ede4,
    roughness: 0.42,
    metalness: 0.08,
    envMapIntensity: 1.25,
  });

  const slateMat = new THREE.MeshStandardMaterial({
    color: 0x22304a,
    roughness: 0.65,
    metalness: 0.18,
  });

  const royalBlueMat = new THREE.MeshStandardMaterial({
    color: 0x1e4a8f,
    roughness: 0.34,
    metalness: 0.42,
    envMapIntensity: 1.4,
  });

  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xe6be63,
    roughness: 0.24,
    metalness: 0.88,
    envMapIntensity: 1.65,
  });

  const cyanGlowMat = new THREE.MeshStandardMaterial({
    color: 0xc2f6ff,
    emissive: 0x38d6ff,
    emissiveIntensity: 2.35,
    roughness: 0.18,
    metalness: 0.1,
  });

  const violetGlowMat = new THREE.MeshStandardMaterial({
    color: 0xf0ccff,
    emissive: 0xb85cff,
    emissiveIntensity: 2.15,
    roughness: 0.2,
    metalness: 0.1,
  });

  const goldGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfff2c2,
    emissive: 0xffc44d,
    emissiveIntensity: 2.2,
    roughness: 0.2,
    metalness: 0.2,
  });

  const bookCoverMat = new THREE.MeshStandardMaterial({
    color: 0x7d1c34,
    roughness: 0.52,
    metalness: 0.28,
  });

  // Procedural spell-circle textures (gold/cyan ground, cyan/violet waist, dual-cast crown)
  const groundRuneTex = makeSpellCircleTexture({ primary: '#ffd26a', secondary: '#55dcff', rings: 3, sides: 8, innerStar: 6 });
  const cyanRuneTex = makeSpellCircleTexture({ primary: '#56e2ff', secondary: '#b978ff', rings: 3, sides: 6, innerStar: 6 });
  const violetRuneTex = makeSpellCircleTexture({ primary: '#d47cff', secondary: '#ffd56a', rings: 2, sides: 8, innerStar: 4 });

  const makeRuneMaterial = (map, opacity = 0.92) =>
    new THREE.MeshBasicMaterial({
      map,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

  // 1. Stepped octagonal marble & royal-slate sanctuary plaza
  const step1 = new THREE.Mesh(new THREE.CylinderGeometry(23.5, 24.4, 0.36, 8), slateMat);
  step1.rotation.y = Math.PI / 8;
  step1.position.y = 0.18;
  step1.receiveShadow = true;
  g.add(step1);

  const step2 = new THREE.Mesh(new THREE.CylinderGeometry(20.0, 20.6, 0.28, 8), marbleMat);
  step2.rotation.y = Math.PI / 8;
  step2.position.y = 0.5;
  step2.receiveShadow = true;
  g.add(step2);

  // Inlaid golden octagon edge & cross lines
  const rim = new THREE.Mesh(new THREE.TorusGeometry(19.6, 0.14, 6, 8), goldMat);
  rim.rotation.x = HALF_PI;
  rim.rotation.z = Math.PI / 8;
  rim.position.y = 0.65;
  g.add(rim);

  for (const ang of [0, HALF_PI]) {
    const line = new THREE.Mesh(new THREE.BoxGeometry(36.5, 0.05, 0.26), goldMat);
    line.rotation.y = ang;
    line.position.y = 0.65;
    g.add(line);
  }

  // Grand south entry steps leading onto the marble terrace
  for (let i = 0; i < 3; i++) {
    const sw = 8.4 + i * 1.1;
    const stair = new THREE.Mesh(new THREE.BoxGeometry(sw, 0.22, 1.4), marbleMat);
    stair.position.set(0, 0.54 - i * 0.18, 19.6 + i * 1.1);
    stair.receiveShadow = true;
    g.add(stair);
  }

  // 2. Monumental White-Marble & Royal-Cobalt Saloum Arcane Spire
  const spirePartsMarble = [];
  const spirePartsGold = [];
  const spirePartsBlue = [];

  // Octagonal plinth & lower rotunda body
  const baseGeo = new THREE.CylinderGeometry(6.8, 7.6, 2.2, 8);
  baseGeo.rotateY(Math.PI / 8);
  baseGeo.translate(0, 1.72, 0);
  spirePartsMarble.push(baseGeo);

  const bodyGeo = new THREE.CylinderGeometry(5.6, 6.2, 9.6, 8);
  bodyGeo.rotateY(Math.PI / 8);
  bodyGeo.translate(0, 7.6, 0);
  spirePartsMarble.push(bodyGeo);

  // Cornice collar rings in gold (open lower collar at south doorway)
  for (const [ry, rad] of [[2.88, 7.0], [7.2, 6.05], [12.45, 6.15], [16.5, 4.7]]) {
    const isDoorRing = ry < 4;
    const collar = new THREE.TorusGeometry(rad, 0.2, 8, 24, isDoorRing ? Math.PI * 1.64 : Math.PI * 2);
    collar.rotateX(HALF_PI);
    if (isDoorRing) collar.rotateY(-HALF_PI - Math.PI * 0.18);
    collar.translate(0, ry, 0);
    spirePartsGold.push(collar);
  }

  // Upper fluted lantern arcade drum
  const drumGeo = new THREE.CylinderGeometry(4.1, 4.4, 4.2, 8);
  drumGeo.rotateY(Math.PI / 8);
  drumGeo.translate(0, 14.5, 0);
  spirePartsMarble.push(drumGeo);

  // 4 dramatic diagonal wing buttresses with gold caps framing the cardinal facades
  for (let i = 0; i < 4; i++) {
    const a = i * HALF_PI + Math.PI / 4;
    const buttress = new THREE.BoxGeometry(1.45, 9.0, 2.75);
    buttress.rotateY(a);
    buttress.translate(Math.sin(a) * 6.45, 5.1, Math.cos(a) * 6.45);
    spirePartsMarble.push(buttress);

    const bCap = new THREE.BoxGeometry(1.72, 0.35, 3.0);
    bCap.rotateY(a);
    bCap.translate(Math.sin(a) * 6.45, 9.75, Math.cos(a) * 6.45);
    spirePartsGold.push(bCap);

    // Narrow vertical blue-accent rib on outer buttress face
    const rib = new THREE.BoxGeometry(0.42, 8.2, 0.22);
    rib.rotateY(a);
    rib.translate(Math.sin(a) * 7.82, 5.1, Math.cos(a) * 7.82);
    spirePartsBlue.push(rib);
  }

  // Iconic ribbed royal-cobalt dome & slender golden finial spire
  const domeGeo = new THREE.SphereGeometry(4.3, 16, 12, 0, Math.PI * 2, 0, HALF_PI * 1.05);
  domeGeo.scale(1, 1.38, 1);
  domeGeo.translate(0, 16.55, 0);
  spirePartsBlue.push(domeGeo);

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const ribArc = new THREE.TorusGeometry(4.36, 0.11, 6, 18, HALF_PI * 1.04);
    ribArc.scale(1, 1.38, 1);
    ribArc.rotateY(a);
    ribArc.translate(0, 16.55, 0);
    spirePartsGold.push(ribArc);
  }

  const spireNeedle = new THREE.CylinderGeometry(0.12, 0.55, 2.2, 8);
  spireNeedle.translate(0, 22.8, 0);
  spirePartsGold.push(spireNeedle);

  const marbleMesh = new THREE.Mesh(mergeSafe(spirePartsMarble, false), marbleMat);
  marbleMesh.castShadow = true;
  marbleMesh.receiveShadow = true;
  g.add(marbleMesh);

  const blueMesh = new THREE.Mesh(mergeSafe(spirePartsBlue, false), royalBlueMat);
  blueMesh.castShadow = true;
  blueMesh.receiveShadow = true;
  g.add(blueMesh);

  const goldMesh = new THREE.Mesh(mergeSafe(spirePartsGold, false), goldMat);
  goldMesh.castShadow = true;
  g.add(goldMesh);

  // Glowing cerulean arcane windows aligned squarely on flat octagonal faces
  const apothem = Math.cos(Math.PI / 8);
  const winGlowParts = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const isCardinal = i % 2 === 0;
    if (isCardinal && i !== 0) {
      const rLow = 5.95 * apothem + 0.14;
      const wLow = new THREE.BoxGeometry(1.35, 3.4, 0.18);
      wLow.rotateY(a);
      wLow.translate(Math.sin(a) * rLow, 5.1, Math.cos(a) * rLow);
      winGlowParts.push(wLow);
    }
    if (isCardinal) {
      const rMid = 5.75 * apothem + 0.14;
      const wMid = new THREE.BoxGeometry(1.15, 2.5, 0.18);
      wMid.rotateY(a);
      wMid.translate(Math.sin(a) * rMid, 9.75, Math.cos(a) * rMid);
      winGlowParts.push(wMid);
    }
    const rTop = 4.25 * apothem + 0.12;
    const wTop = new THREE.BoxGeometry(0.88, 2.35, 0.16);
    wTop.rotateY(a);
    wTop.translate(Math.sin(a) * rTop, 14.5, Math.cos(a) * rTop);
    winGlowParts.push(wTop);
  }
  g.add(new THREE.Mesh(mergeSafe(winGlowParts, false), cyanGlowMat));

  // Grand unobstructed south entrance portal with glowing rune seal
  const portal = new THREE.Group();
  portal.position.set(0, 0.64, 6.25);
  const pFrame = new THREE.Mesh(new THREE.BoxGeometry(4.4, 5.3, 0.9), goldMat);
  pFrame.position.y = 2.65;
  portal.add(pFrame);
  const pDoor = new THREE.Mesh(new THREE.BoxGeometry(3.2, 4.45, 0.98), slateMat);
  pDoor.position.y = 2.22;
  portal.add(pDoor);
  const pSeal = new THREE.Mesh(new THREE.CircleGeometry(1.05, 24), makeRuneMaterial(groundRuneTex, 0.96));
  pSeal.position.set(0, 2.55, 0.54);
  portal.add(pSeal);
  g.add(portal);

  // 3. Levitating Apex Mana Crystal Prism (slowly spinning + bobbing above the dome)
  const apexPivot = new THREE.Group();
  apexPivot.position.set(0, 25.4, 0);
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(1.45, 0), cyanGlowMat);
  crystal.scale.set(0.78, 1.55, 0.78);
  apexPivot.add(crystal);
  const haloRing = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.08, 8, 32), goldMat);
  haloRing.rotation.x = 0.55;
  apexPivot.add(haloRing);
  g.add(apexPivot);

  // 4. Floating Concentric Geometric Spell Circles (7th Prince signature!)
  const groundCircle = new THREE.Mesh(
    new THREE.PlaneGeometry(33.5, 33.5),
    makeRuneMaterial(groundRuneTex, 0.82),
  );
  groundCircle.rotation.x = -HALF_PI;
  groundCircle.position.y = 0.74;
  g.add(groundCircle);

  const midCircle = new THREE.Mesh(
    new THREE.PlaneGeometry(26.5, 26.5),
    makeRuneMaterial(cyanRuneTex, 0.85),
  );
  midCircle.rotation.x = -HALF_PI;
  midCircle.position.y = 11.4;
  g.add(midCircle);

  // Dual-cast tilted interlocking rune circles orbiting the apex crystal!
  const crownCircleA = new THREE.Mesh(
    new THREE.PlaneGeometry(14.5, 14.5),
    makeRuneMaterial(violetRuneTex, 0.9),
  );
  crownCircleA.position.set(0, 25.4, 0);
  crownCircleA.rotation.set(0.55, 0.25, 0);
  g.add(crownCircleA);

  const crownCircleB = new THREE.Mesh(
    new THREE.PlaneGeometry(11.8, 11.8),
    makeRuneMaterial(cyanRuneTex, 0.88),
  );
  crownCircleB.position.set(0, 25.4, 0);
  crownCircleB.rotation.set(-0.62, -0.4, 0);
  g.add(crownCircleB);

  // 5. Four Corner Arcane Conduit Pylons with Dual-Cast Hovering Crystals
  const pylonCrystals = [];
  for (let i = 0; i < 4; i++) {
    const a = i * HALF_PI + Math.PI / 4;
    const px = Math.cos(a) * 14.0;
    const pz = Math.sin(a) * 14.0;

    const pBase = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.25, 1.2, 6), slateMat);
    pBase.position.set(px, 1.24, pz);
    pBase.castShadow = true;
    g.add(pBase);

    const pShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.72, 6.2, 6), marbleMat);
    pShaft.position.set(px, 4.94, pz);
    pShaft.castShadow = true;
    g.add(pShaft);

    const pCollar = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.1, 6, 12), goldMat);
    pCollar.rotation.x = HALF_PI;
    pCollar.position.set(px, 8.1, pz);
    g.add(pCollar);

    const pCrystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.75, 0),
      i % 2 === 0 ? cyanGlowMat : violetGlowMat,
    );
    pCrystal.scale.set(0.72, 1.45, 0.72);
    pCrystal.position.set(px, 9.5, pz);
    g.add(pCrystal);
    pylonCrystals.push(pCrystal);
  }

  // 6. Six Courtyard Mana-Flame Braziers lining the octagonal edge
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) / 6) * Math.PI * 2;
    const bx = Math.sin(a) * 18.0;
    const bz = Math.cos(a) * 18.0;
    // Keep front entry stair clear
    if (bz > 15 && Math.abs(bx) < 6) continue;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 3.2, 8), marbleMat);
    col.position.set(bx, 2.24, bz);
    g.add(col);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.24, 0.38, 8), goldMat);
    bowl.position.set(bx, 3.9, bz);
    g.add(bowl);
    const flame = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), i % 2 === 0 ? goldGlowMat : cyanGlowMat);
    flame.scale.set(0.85, 1.4, 0.85);
    flame.position.set(bx, 4.35, bz);
    g.add(flame);
  }

  // 7. Grim's Floating Grimoire Lectern right before the south entrance
  const lectern = new THREE.Group();
  lectern.position.set(0, 0.64, 13.8);
  const lStand = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.56, 1.35, 8), marbleMat);
  lStand.position.y = 0.675;
  lectern.add(lStand);
  const lTop = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.14, 0.95), goldMat);
  lTop.position.y = 1.4;
  lTop.rotation.x = 0.32;
  lectern.add(lTop);
  const lHalo = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.1), makeRuneMaterial(cyanRuneTex, 0.85));
  lHalo.rotation.x = -HALF_PI;
  lHalo.position.y = 1.62;
  lectern.add(lHalo);

  const grimoire = new THREE.Group();
  grimoire.position.set(0, 1.95, 0);
  grimoire.rotation.x = 0.24;
  const covL = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.08, 0.92), bookCoverMat);
  covL.position.set(-0.34, 0, 0);
  covL.rotation.z = 0.18;
  grimoire.add(covL);
  const covR = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.08, 0.92), bookCoverMat);
  covR.position.set(0.34, 0, 0);
  covR.rotation.z = -0.18;
  grimoire.add(covR);
  const pages = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.06, 0.8), goldGlowMat);
  pages.position.set(0, 0.08, 0);
  grimoire.add(pages);
  lectern.add(grimoire);
  g.add(lectern);

  // 8. Orbiting Arcane Mana Motes spiraling around the sanctum
  const motes = [];
  for (let i = 0; i < 6; i++) {
    const mote = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.28, 0),
      i % 3 === 0 ? goldGlowMat : i % 3 === 1 ? cyanGlowMat : violetGlowMat,
    );
    g.add(mote);
    motes.push({
      mesh: mote,
      angle: (i / 6) * Math.PI * 2,
      radius: 9.2 + (i % 2) * 2.4,
      baseY: 6.5 + (i % 3) * 4.5,
      speed: 0.42 + (i % 3) * 0.12,
    });
  }

  // 9. Framing Italian cypresses behind the north/east/west perimeter
  const cyL = [];
  const cyT = [];
  for (const [tx, tz, s] of [
    [-22.5, -12, 1.05], [-21.0, -18, 0.92], [-15, -22.5, 1.1],
    [15, -22.5, 1.1], [21.0, -18, 0.95], [22.5, -12, 1.0],
  ]) {
    buildOrganicCypressParts(cyL, cyT, tx, tz, s, tx * 0.3);
  }
  const cyLeafMesh = new THREE.Mesh(mergeSafe(cyL, false), materials.foliage);
  cyLeafMesh.castShadow = true;
  cyLeafMesh.receiveShadow = true;
  g.add(cyLeafMesh);
  g.add(new THREE.Mesh(mergeSafe(cyT, false), materials.trunk));

  // Colliders & interactive activity prompt
  colliders.circles.push({ x: cx, z: cz, r: 7.4, minY: 0, maxY: 26 });
  for (let i = 0; i < 4; i++) {
    const a = i * HALF_PI + Math.PI / 4;
    colliders.circles.push({
      x: cx + Math.cos(a) * 14.0,
      z: cz + Math.sin(a) * 14.0,
      r: 1.3,
      minY: 0,
      maxY: 10,
    });
  }
  activities.push({
    id: 'saloum-sanctum',
    x: cx,
    z: cz + 14.5,
    radius: 6.5,
    text: 'Examine the Saloum Grimoire & Arcane Circles',
    type: 'sanctum',
  });

  return {
    root: g,
    update(t) {
      groundCircle.rotation.z = t * 0.09;
      midCircle.rotation.z = -t * 0.16;
      crownCircleA.rotation.z = t * 0.38;
      crownCircleB.rotation.z = -t * 0.45;
      apexPivot.rotation.y = t * 0.42;
      apexPivot.position.y = 25.4 + Math.sin(t * 1.45) * 0.55;
      grimoire.position.y = 1.98 + Math.sin(t * 2.1) * 0.12;
      grimoire.rotation.y = Math.sin(t * 0.7) * 0.18;

      for (let i = 0; i < pylonCrystals.length; i++) {
        const pc = pylonCrystals[i];
        pc.rotation.y = t * (0.65 + (i % 2) * 0.25);
        pc.position.y = 9.5 + Math.sin(t * 1.8 + i * 1.57) * 0.3;
      }

      for (let i = 0; i < motes.length; i++) {
        const mt = motes[i];
        const a = mt.angle + t * mt.speed;
        mt.mesh.position.set(
          Math.cos(a) * mt.radius,
          mt.baseY + Math.sin(t * 1.6 + i * 1.2) * 1.35,
          Math.sin(a) * mt.radius,
        );
        mt.mesh.rotation.y = t * 1.8 + i;
      }
    },
  };
}
