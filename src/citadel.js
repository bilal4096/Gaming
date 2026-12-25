import * as THREE from 'three';
import { applyTriplanarUVs, mergeSafe } from './geometry.js';
import { mulberry32 } from './util.js';
import { CITADEL, buildCitadelColliders } from './citadelRules.js';

const UP = new THREE.Vector3(0, 1, 0);

function pushBox(list, w, h, d, x, y, z, rotY = 0) {
  const geo = new THREE.BoxGeometry(w, h, d);
  if (rotY) geo.rotateY(rotY);
  geo.translate(x, y, z);
  list.push(geo);
}

function pushCyl(list, rt, rb, h, x, y, z, segs = 10, rotZ = 0) {
  const geo = new THREE.CylinderGeometry(rt, rb, h, segs);
  if (rotZ) geo.rotateZ(rotZ);
  geo.translate(x, y, z);
  list.push(geo);
}

function paintGeo(geo, hex) {
  const c = new THREE.Color(hex);
  const count = geo.attributes.position.count;
  const cols = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    cols[i * 3] = c.r;
    cols[i * 3 + 1] = c.g;
    cols[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
}

function makeValleyMapTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const g = canvas.getContext('2d');
  const rng = mulberry32(9941);

  // Aged parchment base
  g.fillStyle = '#d7c196';
  g.fillRect(0, 0, 512, 320);
  for (let i = 0; i < 2400; i++) {
    g.fillStyle = `rgba(92,66,38,${0.02 + rng() * 0.04})`;
    g.fillRect(rng() * 512, rng() * 320, 1 + rng() * 2, 1 + rng() * 2);
  }

  // Border frame
  g.strokeStyle = '#6c492c';
  g.lineWidth = 6;
  g.strokeRect(12, 12, 488, 296);
  g.lineWidth = 1.5;
  g.strokeRect(20, 20, 472, 280);

  // Arno river ribbon across northern valley
  g.strokeStyle = '#486c6d';
  g.lineWidth = 14;
  g.beginPath();
  g.moveTo(20, 108);
  g.bezierCurveTo(150, 96, 290, 122, 492, 102);
  g.stroke();

  // Viaduct & West Timber Bridge
  g.strokeStyle = '#4e3c2c';
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(290, 88);
  g.lineTo(290, 130);
  g.moveTo(158, 86);
  g.lineTo(158, 124);
  g.stroke();

  // City walls & Piazza center
  g.strokeStyle = '#7b3329';
  g.lineWidth = 3;
  g.strokeRect(156, 146, 200, 120);
  g.fillStyle = '#c49f62';
  g.fillRect(236, 188, 40, 28);

  // Citadel bastion mark (upper left)
  g.fillStyle = '#8b2f26';
  g.fillRect(140, 48, 34, 24);
  g.strokeStyle = '#4b2a1e';
  g.lineWidth = 2;
  g.strokeRect(140, 48, 34, 24);

  // Contour ridges & sentinel hills
  g.strokeStyle = 'rgba(72,56,36,0.45)';
  g.lineWidth = 1.2;
  for (let i = 0; i < 6; i++) {
    g.beginPath();
    g.arc(415, 250, 16 + i * 9, Math.PI, Math.PI * 1.9);
    g.stroke();
  }

  // Compass rose
  g.save();
  g.translate(442, 62);
  g.strokeStyle = '#523824';
  g.lineWidth = 1.4;
  g.beginPath();
  g.arc(0, 0, 22, 0, Math.PI * 2);
  g.stroke();
  for (let i = 0; i < 4; i++) {
    g.rotate(Math.PI / 2);
    g.beginPath();
    g.moveTo(0, -19);
    g.lineTo(4, 0);
    g.lineTo(0, 19);
    g.lineTo(-4, 0);
    g.closePath();
    g.stroke();
  }
  g.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Builds the hollow Keep Great Hall shell + upper keep tower,
 * replacing the old solid keep block inside addCastle.
 */
export function buildKeepAndCitadelExpansion(
  group,
  materials,
  local,
  textures,
  colliders,
  rng,
) {
  const stone = [];
  const trim = [];
  const dark = [];
  const lit = [];
  const wood = [];
  const iron = [];
  const gold = [];
  const cloth = [];

  const k = CITADEL.keep;
  const kx = k.localX;
  const kz = k.localZ;
  const halfW = k.w / 2;
  const halfD = k.d / 2;
  const t = k.wall;
  const ch = k.ceilingH;
  const halfDoor = k.doorWidth / 2;
  const doorSpring = k.doorHeight - halfDoor;

  // Low grounded Keep water-table plinth (0.65m + trim cap, clean around doorway surround)
  const pH = 0.64;
  const pLeftMin = kx - halfW - 0.24;
  const pLeftMax = kx - halfDoor - 0.25;
  const pLeftW = pLeftMax - pLeftMin;
  const pRightMin = kx + halfDoor + 0.25;
  const pRightMax = kx + halfW + 0.24;
  const pRightW = pRightMax - pRightMin;
  pushBox(stone, pLeftW, pH, 0.28, (pLeftMin + pLeftMax) / 2, pH / 2, kz + halfD + 0.12);
  pushBox(trim, pLeftW + 0.04, 0.1, 0.32, (pLeftMin + pLeftMax) / 2, pH + 0.04, kz + halfD + 0.12);
  pushBox(stone, pRightW, pH, 0.28, (pRightMin + pRightMax) / 2, pH / 2, kz + halfD + 0.12);
  pushBox(trim, pRightW + 0.04, 0.1, 0.32, (pRightMin + pRightMax) / 2, pH + 0.04, kz + halfD + 0.12);
  pushBox(stone, k.w + 0.48, pH, 0.28, kx, pH / 2, kz - halfD - 0.12);
  pushBox(trim, k.w + 0.52, 0.1, 0.32, kx, pH + 0.04, kz - halfD - 0.12);
  pushBox(stone, 0.28, pH, k.d + 0.48, kx - halfW - 0.12, pH / 2, kz);
  pushBox(trim, 0.32, 0.1, k.d + 0.52, kx - halfW - 0.12, pH + 0.04, kz);
  pushBox(stone, 0.28, pH, k.d + 0.48, kx + halfW + 0.12, pH / 2, kz);
  pushBox(trim, 0.32, 0.1, k.d + 0.52, kx + halfW + 0.12, pH + 0.04, kz);

  // Ground floor hollow Keep walls: extruded south wall with arched doorway
  const southShape = new THREE.Shape();
  southShape.moveTo(-halfW, 0);
  southShape.lineTo(halfW, 0);
  southShape.lineTo(halfW, ch);
  southShape.lineTo(-halfW, ch);
  southShape.closePath();

  const hole = new THREE.Path();
  hole.moveTo(-halfDoor, 0);
  hole.lineTo(-halfDoor, doorSpring);
  hole.absarc(0, doorSpring, halfDoor, Math.PI, 0, true);
  hole.lineTo(halfDoor, 0);
  hole.closePath();
  southShape.holes.push(hole);

  const southWallGeo = new THREE.ExtrudeGeometry(southShape, {
    depth: t,
    bevelEnabled: false,
    curveSegments: 14,
  });
  southWallGeo.translate(kx, 0, kz + halfD - t);
  stone.push(southWallGeo);

  // North, West, East ground floor Keep walls
  pushBox(stone, k.w, ch, t, kx, ch / 2, kz - halfD + t / 2);
  pushBox(stone, t, ch, k.d - t * 2, kx - halfW + t / 2, ch / 2, kz);
  pushBox(stone, t, ch, k.d - t * 2, kx + halfW - t / 2, ch / 2, kz);

  // Upper solid Keep tower above Great Hall ceiling (6.2 .. 18.0)
  pushBox(stone, k.w, 18 - ch, k.d, kx, ch + (18 - ch) / 2, kz);

  // Keep stringcourses, corner buttresses & rooftop merlons (preserved silhouette)
  pushBox(trim, 12.45, 0.24, 10.45, kx, 9.2, kz);
  pushBox(trim, 12.6, 0.3, 10.6, kx, 17.85, kz);
  for (const bx of [-11.8, -0.2]) {
    for (const bz of [-7.8, 1.8]) {
      pushBox(stone, 0.85, 16.8, 0.85, bx, 8.4, bz);
    }
  }
  for (let x = -12 + 0.85; x <= -0.35; x += 1.8) {
    pushBox(stone, 0.82, 0.9, 0.55, x, 18.45, 2.06);
    pushBox(stone, 0.82, 0.9, 0.55, x, 18.45, -8.06);
  }
  for (let z = -8 + 0.85; z <= 1.65; z += 1.8) {
    pushBox(stone, 0.55, 0.9, 0.82, -12.06, 18.45, z);
    pushBox(stone, 0.55, 0.9, 0.82, 0.06, 18.45, z);
  }

  // Keep upper facade windows
  for (const y of [7.4, 11.1, 14.8]) {
    for (const wx of [-9, -6, -3]) {
      const isLit = wx === -6 && rng() < 0.55;
      pushBox(isLit ? lit : dark, 0.72, 1.18, 0.22, wx, y, 2.06);
      pushBox(trim, 0.94, 0.14, 0.28, wx, y - 0.64, 2.08);
      pushBox(trim, 0.92, 0.14, 0.24, wx, y + 0.64, 2.06);
    }
    pushBox(dark, 0.22, 1.18, 0.72, 0.06, y, -4.8);
  }

  // Carved stone portal surround + open oak double doors + stone threshold
  pushBox(trim, 0.26, doorSpring + 0.12, 0.36, kx - halfDoor - 0.12, (doorSpring + 0.12) / 2, kz + halfD + 0.06);
  pushBox(trim, 0.26, doorSpring + 0.12, 0.36, kx + halfDoor + 0.12, (doorSpring + 0.12) / 2, kz + halfD + 0.06);
  const archRing = new THREE.TorusGeometry(halfDoor + 0.12, 0.14, 8, 22, Math.PI);
  archRing.translate(kx, doorSpring, kz + halfD + 0.06);
  trim.push(archRing);
  pushBox(trim, 0.36, 0.42, 0.44, kx, k.doorHeight + 0.12, kz + halfD + 0.08);
  pushBox(trim, k.doorWidth + 0.6, 0.08, 1.4, kx, 0.04, kz + halfD - 0.15);

  // Open double doors swung inward so the player sees straight into the warm Great Hall
  for (const side of [-1, 1]) {
    const leaf = new THREE.BoxGeometry(1.18, 3.1, 0.12);
    leaf.translate(side * 0.59, 1.55, 0);
    leaf.rotateY(side * -Math.PI * 0.42);
    leaf.translate(kx + side * (halfDoor - 0.08), 0.08, kz + halfD - t - 0.06);
    wood.push(leaf);
  }

  // Keep Great Hall interior furnishings (floor y = 0.08 local)
  const fy = 0.08;
  // Stone flagstone floor + timber ceiling beams
  pushBox(trim, k.w - t * 1.6, 0.06, k.d - t * 1.6, kx, fy - 0.03, kz);
  pushBox(wood, k.w - t * 1.8, 0.14, k.d - t * 1.8, kx, ch - 0.06, kz);
  for (let bz = -6.8; bz <= 1.0; bz += 1.95) {
    pushBox(wood, k.w - t * 1.8, 0.28, 0.32, kx, ch - 0.22, bz);
  }

  // Crimson Royal Carpet Runner from doorway to throne dais
  const runner = new THREE.BoxGeometry(2.6, 0.024, 6.8);
  runner.translate(kx, fy + 0.014, kz - 0.2);
  paintGeo(runner, 0x7b2421);
  cloth.push(runner);

  // Heraldic wall banners along North, West & East inner walls
  for (const bx of [-8.8, -3.2]) {
    const tap = new THREE.BoxGeometry(1.35, 3.3, 0.08);
    tap.translate(bx, 3.2, kz - halfD + t + 0.08);
    paintGeo(tap, 0x862823);
    cloth.push(tap);
    pushBox(gold, 1.55, 0.1, 0.12, bx, 4.9, kz - halfD + t + 0.08);
  }
  for (const bz of [-5.2, -0.4]) {
    const tapE = new THREE.BoxGeometry(0.08, 2.8, 1.25);
    tapE.translate(kx + halfW - t - 0.08, 3.1, bz);
    paintGeo(tapE, 0x6f2320);
    cloth.push(tapE);
  }

  // Stone Hearth & glowing fire on the West wall (kx - halfW + t = -11.25)
  const hx = -10.82;
  const hz = -2.8;
  pushBox(stone, 0.9, 0.24, 2.9, hx, fy + 0.12, hz);
  pushBox(stone, 0.8, 2.2, 0.55, hx, fy + 1.1, hz - 1.12);
  pushBox(stone, 0.8, 2.2, 0.55, hx, fy + 1.1, hz + 1.12);
  pushBox(trim, 0.96, 0.32, 2.95, hx, fy + 2.32, hz);
  pushBox(stone, 0.72, 3.6, 1.85, hx, fy + 4.2, hz);
  pushBox(wood, 0.24, 0.22, 1.15, hx + 0.04, fy + 0.34, hz);

  const hearthGlowMat = new THREE.MeshBasicMaterial({ color: 0xffa64d });
  const hearthFlame = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.92, 7), hearthGlowMat);
  hearthFlame.position.set(hx + 0.05, fy + 0.75, hz);
  group.add(hearthFlame);

  const hearthHalo = new THREE.Sprite(materials.glowSprite);
  hearthHalo.position.set(hx + 0.25, fy + 0.95, hz);
  hearthHalo.scale.setScalar(3.2);
  group.add(hearthHalo);

  // Warden's Dais & Carved Throne against the North wall
  const tx = -6.0;
  const tz = -6.55;
  pushBox(trim, 2.8, 0.24, 1.6, tx, fy + 0.12, tz);
  pushBox(wood, 0.95, 0.52, 0.78, tx, fy + 0.5, tz - 0.12);
  pushBox(wood, 0.95, 1.75, 0.16, tx, fy + 1.45, tz - 0.45);
  pushBox(gold, 0.26, 0.26, 0.18, tx, fy + 2.38, tz - 0.45);
  const cushion = new THREE.BoxGeometry(0.84, 0.1, 0.66);
  cushion.translate(tx, fy + 0.78, tz - 0.1);
  paintGeo(cushion, 0x8f2924);
  cloth.push(cushion);

  // Valley Tactical War Table in the center of the Keep Hall (-6.0, -2.8)
  const wtx = -6.0;
  const wtz = -2.8;
  pushBox(wood, 2.95, 0.14, 1.65, wtx, fy + 0.92, wtz);
  for (const dx of [-1.2, 1.2]) {
    for (const dz of [-0.62, 0.62]) {
      pushBox(wood, 0.16, 0.88, 0.16, wtx + dx, fy + 0.44, wtz + dz);
    }
  }
  // Miniature forts & brass candlesticks atop the War Table
  pushBox(trim, 0.24, 0.18, 0.22, wtx - 0.65, fy + 1.09, wtz - 0.28);
  pushBox(gold, 0.16, 0.22, 0.16, wtx + 0.42, fy + 1.11, wtz + 0.18);
  pushCyl(gold, 0.06, 0.1, 0.24, wtx - 1.12, fy + 1.11, wtz + 0.52, 8);
  pushCyl(gold, 0.06, 0.1, 0.24, wtx + 1.12, fy + 1.11, wtz - 0.52, 8);

  const warMapMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2.55, 1.32),
    new THREE.MeshStandardMaterial({ map: makeValleyMapTexture(), roughness: 0.88 }),
  );
  warMapMesh.rotation.x = -Math.PI / 2;
  warMapMesh.position.set(wtx, fy + 0.995, wtz);
  warMapMesh.receiveShadow = true;
  group.add(warMapMesh);

  // Weapon & Shield Rack along East Keep wall
  const rx = -1.15;
  const rz = -2.8;
  pushBox(wood, 0.35, 1.65, 1.9, rx, fy + 0.82, rz);
  for (const dz of [-0.55, 0.0, 0.55]) {
    pushCyl(iron, 0.022, 0.022, 2.05, rx - 0.14, fy + 1.05, rz + dz, 6);
    pushBox(gold, 0.08, 0.46, 0.38, rx - 0.2, fy + 1.25, rz + dz);
  }

  // Keep Iron Ring Chandelier + warm PointLight
  const chY = 4.65;
  pushCyl(iron, 0.02, 0.02, ch - chY, wtx, (ch + chY) / 2, wtz, 6);
  const ring = new THREE.TorusGeometry(1.15, 0.045, 6, 24);
  ring.rotateX(Math.PI / 2);
  ring.translate(wtx, chY, wtz);
  iron.push(ring);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const cx = wtx + Math.cos(a) * 1.15;
    const cz = wtz + Math.sin(a) * 1.15;
    pushBox(gold, 0.12, 0.06, 0.12, cx, chY + 0.05, cz);
    pushBox(lit, 0.06, 0.22, 0.06, cx, chY + 0.2, cz);
  }

  let hallLight = null;
  if (!materials.isSoftwareGl) {
    hallLight = new THREE.PointLight(0xffb469, 26, 16, 1.6);
    hallLight.position.set(wtx, chY - 0.15, wtz);
    group.add(hallLight);
  }

  const hallHalo = new THREE.Sprite(materials.glowSprite);
  hallHalo.position.set(wtx, chY, wtz);
  hallHalo.scale.setScalar(2.6);
  group.add(hallHalo);

  // Exterior entrance torch sconces flanking Keep Doorway
  for (const sx of [kx - 1.65, kx + 1.65]) {
    pushBox(iron, 0.14, 0.42, 0.18, sx, 2.45, kz + halfD + 0.14);
    pushBox(lit, 0.12, 0.18, 0.12, sx, 2.7, kz + halfD + 0.18);
  }

  /* ---------------------------------------------------------------- */
  /* Courtyard Stairs, Walkable Curtain Battlements & East Bastion    */
  /* ---------------------------------------------------------------- */

  const rampartY = CITADEL.rampartY - CITADEL.top; // 6.65
  const bastionY = CITADEL.bastionY - CITADEL.top; // 12.65
  const courtyardY = CITADEL.courtyardY - CITADEL.top; // 0.05

  const addWalkDeck = (lxMin, lxMax, lzMin, lzMax, yTop) => {
    const w = lxMax - lxMin;
    const d = lzMax - lzMin;
    const cx = (lxMin + lxMax) / 2;
    const cz = (lzMin + lzMax) / 2;
    pushBox(wood, w, 0.24, d, cx, yTop - 0.12, cz);
    // Stone corbel brackets along underside
    const corbelCount = Math.max(1, Math.floor(Math.max(w, d) / 3.0));
    for (let i = 0; i < corbelCount; i++) {
      const tPos = (i + 0.5) / corbelCount;
      const bx = w >= d ? lxMin + w * tPos : cx;
      const bz = d > w ? lzMin + d * tPos : cz;
      pushBox(trim, Math.min(w, 0.45), 0.48, Math.min(d, 0.45), bx, yTop - 0.44, bz);
    }
  };

  const addTimberRailX = (lxMin, lxMax, lz, yBase) => {
    const w = lxMax - lxMin;
    const cx = (lxMin + lxMax) / 2;
    pushBox(wood, w, 0.08, 0.1, cx, yBase + 0.92, lz);
    pushBox(wood, w, 0.06, 0.08, cx, yBase + 0.48, lz);
    for (let x = lxMin + 0.2; x <= lxMax - 0.15; x += 1.65) {
      pushBox(wood, 0.1, 0.95, 0.1, x, yBase + 0.47, lz);
    }
  };

  const addTimberRailZ = (lx, lzMin, lzMax, yBase) => {
    const d = lzMax - lzMin;
    const cz = (lzMin + lzMax) / 2;
    pushBox(wood, 0.1, 0.08, d, lx, yBase + 0.92, cz);
    pushBox(wood, 0.08, 0.06, d, lx, yBase + 0.48, cz);
    for (let z = lzMin + 0.2; z <= lzMax - 0.15; z += 1.65) {
      pushBox(wood, 0.1, 0.95, 0.1, lx, yBase + 0.47, z);
    }
  };

  // East & West Courtyard Stairs (20 crisp stone treads + inner timber rail)
  const addCourtyardStair = (lxMin, lxMax, lzStart, lzEnd, railLx) => {
    const steps = 20;
    const w = lxMax - lxMin;
    const cx = (lxMin + lxMax) / 2;
    const dz = (lzEnd - lzStart) / steps;
    const dy = (rampartY - courtyardY) / steps;
    for (let i = 0; i < steps; i++) {
      const top = courtyardY + (i + 1) * dy;
      const zMid = lzStart + (i + 0.5) * dz;
      pushBox(stone, w, top, Math.abs(dz) + 0.08, cx, top / 2, zMid);
      pushBox(trim, w + 0.06, 0.06, Math.abs(dz) + 0.1, cx, top - 0.03, zMid);
    }
    // Sloped handrail posts along courtyard edge
    for (let i = 0; i <= 5; i++) {
      const tPos = i / 5;
      const py = courtyardY + (rampartY - courtyardY) * tPos;
      const pz = lzStart + (lzEnd - lzStart) * tPos;
      pushBox(wood, 0.1, 0.95, 0.1, railLx, py + 0.47, pz);
    }
  };

  const es = CITADEL.eastStair;
  addCourtyardStair(es.lxMin, es.lxMax, es.lzStart, es.lzEnd, es.lxMin + 0.08);
  addWalkDeck(es.lxMin, es.landingLxMax, es.landingLzMin, es.landingLzMax, rampartY);

  const ws = CITADEL.westStair;
  addCourtyardStair(ws.lxMin, ws.lxMax, ws.lzStart, ws.lzEnd, ws.lxMax - 0.08);
  addWalkDeck(ws.landingLxMin, ws.lxMax, ws.landingLzMin, ws.landingLzMax, rampartY);

  // Perimeter Curtain Rampart Decks & Corner Bypass Galleries
  const decks = [
    CITADEL.eastWalk,
    CITADEL.westWalk,
    CITADEL.neCornerWalk,
    CITADEL.seCornerWalk,
    CITADEL.swCornerWalk,
    CITADEL.westTurretBridge,
    CITADEL.northWalk,
    CITADEL.southEastWalk,
    CITADEL.southWestWalk,
    CITADEL.gateSkywalk,
  ];
  for (const d of decks) {
    addWalkDeck(d.lxMin, d.lxMax, d.lzMin, d.lzMax, rampartY);
  }

  // Courtyard-side safety balustrades along ramparts
  addTimberRailZ(CITADEL.eastWalk.lxMin + 0.08, -6.5, 1.5, rampartY);
  addTimberRailZ(CITADEL.westWalk.lxMax - 0.08, -0.5, 6.8, rampartY);
  addTimberRailX(CITADEL.northWalk.lxMin + 0.5, CITADEL.northWalk.lxMax - 0.5, CITADEL.northWalk.lzMax - 0.08, rampartY);
  addTimberRailX(CITADEL.gateSkywalk.lxMin + 0.2, CITADEL.gateSkywalk.lxMax - 0.2, CITADEL.gateSkywalk.lzMin + 0.08, rampartY);

  // Upper Bastion Stair climbing east across the courtyard side of Gatehouse Skywalk
  const bs = CITADEL.bastionStair;
  const bSteps = 18;
  const bdx = (bs.lxEnd - bs.lxStart) / bSteps;
  const bdy = (bastionY - rampartY) / bSteps;
  const bDepth = bs.lzMax - bs.lzMin;
  const bCz = (bs.lzMin + bs.lzMax) / 2;
  for (let i = 0; i < bSteps; i++) {
    const stepTop = rampartY + (i + 1) * bdy;
    const stepH = stepTop - rampartY + 0.24;
    const xMid = bs.lxStart + (i + 0.5) * bdx;
    pushBox(stone, Math.abs(bdx) + 0.08, stepH, bDepth, xMid, stepTop - stepH / 2, bCz);
    pushBox(trim, Math.abs(bdx) + 0.1, 0.06, bDepth + 0.06, xMid, stepTop - 0.03, bCz);
  }
  addWalkDeck(bs.lxEnd, bs.landingLxMax, bs.lzMin, bs.landingLzMax, bastionY);
  // Bastion Crown stone deck inlay
  const eb = CITADEL.eastBastion;
  pushBox(trim, eb.lxMax - eb.lxMin, 0.14, eb.lzMax - eb.lzMin, (eb.lxMin + eb.lxMax) / 2, bastionY - 0.05, (eb.lzMin + eb.lzMax) / 2);

  /* ---------------------------------------------------------------- */
  /* East Gatehouse Bastion Signal Beacon & Royal Brass Spyglass      */
  /* ---------------------------------------------------------------- */

  // Signal Beacon Brazier at (5.6, bastionY, 11.4)
  const bx = 5.6;
  const bz = 11.4;
  pushBox(trim, 1.35, 0.28, 1.35, bx, bastionY + 0.14, bz);
  for (const dx of [-0.46, 0.46]) {
    for (const dz of [-0.46, 0.46]) {
      pushBox(iron, 0.08, 0.72, 0.08, bx + dx, bastionY + 0.6, bz + dz);
    }
  }
  pushCyl(iron, 0.62, 0.44, 0.36, bx, bastionY + 1.0, bz, 10);
  pushBox(wood, 0.54, 0.18, 0.26, bx, bastionY + 1.18, bz, 0.4);
  pushBox(wood, 0.54, 0.18, 0.26, bx, bastionY + 1.24, bz, -0.5);

  const beaconGroup = new THREE.Group();
  beaconGroup.position.set(bx, bastionY + 1.3, bz);
  group.add(beaconGroup);

  const outerFlameMat = new THREE.MeshBasicMaterial({ color: 0xff7f2a });
  const innerFlameMat = new THREE.MeshBasicMaterial({ color: 0xffe08a });
  const outerFlame = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.95, 8), outerFlameMat);
  outerFlame.position.y = 0.42;
  beaconGroup.add(outerFlame);
  const innerFlame = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.65, 7), innerFlameMat);
  innerFlame.position.y = 0.32;
  beaconGroup.add(innerFlame);
  for (const side of [-1, 1]) {
    const tongue = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.52, 6), outerFlameMat);
    tongue.position.set(side * 0.16, 0.24, side * 0.08);
    tongue.rotation.z = side * -0.22;
    beaconGroup.add(tongue);
  }

  let beaconLight = null;
  if (!materials.isSoftwareGl) {
    beaconLight = new THREE.PointLight(0xff9438, 28, 38, 1.5);
    beaconLight.position.set(bx, bastionY + 2.2, bz);
    group.add(beaconLight);
  }

  const beaconGlow = new THREE.Sprite(materials.glowSprite);
  beaconGlow.position.set(bx, bastionY + 1.9, bz);
  beaconGlow.scale.setScalar(3.8);
  group.add(beaconGlow);

  // Royal Brass Spyglass on East Bastion looking south across Crestfall Valley
  const sx = 3.95;
  const sz = 12.15;
  pushBox(trim, 0.64, 0.18, 0.64, sx, bastionY + 0.09, sz);
  pushCyl(iron, 0.055, 0.09, 1.18, sx, bastionY + 0.72, sz, 8);
  const scope = new THREE.Group();
  scope.position.set(sx, bastionY + 1.38, sz);
  scope.rotation.y = 0.34;
  scope.rotation.x = -0.11;
  const tube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.068, 0.092, 0.92, 12),
    materials.gold,
  );
  tube.rotation.x = Math.PI / 2;
  scope.add(tube);
  group.add(scope);

  /* ---------------------------------------------------------------- */
  /* Finalize Merged Citadel Expansion Meshes                         */
  /* ---------------------------------------------------------------- */

  const addMerged = (list, mat, cast = true, receive = true, triplanarScale = 0) => {
    if (!list.length) return;
    const geo = mergeSafe(list, false);
    if (!geo) return;
    if (triplanarScale > 0) applyTriplanarUVs(geo, triplanarScale);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    group.add(mesh);
  };

  addMerged(stone, local.castleStone, true, true, 0.14);
  addMerged(trim, materials.trim, true, true);
  addMerged(dark, local.castleDark, false, true);
  addMerged(lit, materials.windowPaneLit, false, false);
  addMerged(wood, materials.doorPanel, true, true);
  addMerged(iron, materials.iron, true, true);
  addMerged(gold, materials.gold, true, true);

  if (cloth.length) {
    const clothGeo = mergeSafe(cloth, false);
    if (clothGeo) {
      const clothMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.92,
        vertexColors: true,
      });
      const mesh = new THREE.Mesh(clothGeo, clothMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }

  /* ---------------------------------------------------------------- */
  /* 17th Collectible Relic on North Rampart Overlook                 */
  /* ---------------------------------------------------------------- */

  const relicX = CITADEL.x;
  const relicY = CITADEL.rampartY;
  const relicZ = CITADEL.z - 9.9;
  const relicGroup = new THREE.Group();
  relicGroup.position.set(relicX, relicY, relicZ);
  const rBase = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.48, 0.9, 8), materials.trim);
  rBase.position.y = 0.45;
  rBase.castShadow = true;
  rBase.receiveShadow = true;
  relicGroup.add(rBase);

  const rOrb = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.3, 0),
    new THREE.MeshStandardMaterial({
      color: 0xffd27a,
      emissive: 0xffaa3b,
      emissiveIntensity: 1.6,
      metalness: 0.75,
      roughness: 0.2,
    }),
  );
  rOrb.position.y = 1.3;
  relicGroup.add(rOrb);

  const rHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: textures.glow,
      color: 0xffd27a,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  rHalo.position.y = 1.3;
  rHalo.scale.setScalar(2.15);
  relicGroup.add(rHalo);

  group.parent.add(relicGroup);
  colliders.circles.push({ x: relicX, z: relicZ, r: 0.55, minY: relicY, maxY: relicY + 2.0 });

  const relics = [
    {
      id: 'relic-sovereign-signet',
      name: "Sovereign's Signet",
      x: relicX,
      y: relicY,
      z: relicZ,
      group: relicGroup,
      orb: rOrb,
      halo: rHalo,
    },
  ];

  /* ---------------------------------------------------------------- */
  /* Citadel Garrison Sentries                                        */
  /* ---------------------------------------------------------------- */

  const sentries = [];
  const createSentry = (lx, ly, lz, rotY, hasHalberd = true) => {
    const sg = new THREE.Group();
    sg.position.set(lx, ly, lz);
    sg.rotation.y = rotY;
    const legs = [];
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.68, 0.15), materials.iron);
      leg.geometry.translate(0, -0.34, 0);
      leg.position.set(side * 0.12, 0.7, 0);
      sg.add(leg);
      legs.push(leg);
    }
    const tunic = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.0, 8), local.cloth);
    tunic.position.y = 0.96;
    tunic.castShadow = true;
    sg.add(tunic);
    const breastplate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.44, 0.3), materials.iron);
    breastplate.position.y = 1.24;
    sg.add(breastplate);
    const helm = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), materials.iron);
    helm.position.y = 1.62;
    sg.add(helm);
    const crest = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.28), local.cloth);
    crest.position.set(0, 1.8, -0.02);
    sg.add(crest);
    if (hasHalberd) {
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.032, 2.55, 6), materials.wood);
      shaft.position.set(0.36, 1.38, 0.08);
      sg.add(shaft);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.34, 0.2), materials.iron);
      blade.position.set(0.36, 2.55, 0.12);
      sg.add(blade);
    }
    group.add(sg);
    return { group: sg, legs };
  };

  // Two gatehouse guards flanking inner arch
  sentries.push({ ...createSentry(-3.25, courtyardY, 7.2, 0.2), patrol: false, phase: 0 });
  sentries.push({ ...createSentry(3.25, courtyardY, 7.2, -0.2), patrol: false, phase: 1.5 });
  // Keep Great Hall steward standing beside the dais facing the War Table
  sentries.push({ ...createSentry(-4.1, fy, -5.6, Math.PI * 0.16, false), patrol: false, phase: 2.8 });
  // North Rampart Captain patrolling behind the Keep
  const captain = createSentry(0, rampartY, -9.8, Math.PI / 2, true);
  sentries.push({ ...captain, patrol: true, phase: 0.4 });

  /* ---------------------------------------------------------------- */
  /* Colliders & Activities                                           */
  /* ---------------------------------------------------------------- */

  const citadelColliders = buildCitadelColliders();
  for (const box of citadelColliders.boxes) colliders.boxes.push(box);
  for (const circ of citadelColliders.circles) colliders.circles.push(circ);

  const activities = [
    {
      id: 'citadel-wartable',
      x: CITADEL.x + wtx,
      y: CITADEL.keepFloorY,
      z: CITADEL.z + wtz,
      radius: 4.0,
      text: 'Inspect the Valley War Table',
      type: 'wartable',
    },
    {
      id: 'citadel-beacon',
      x: CITADEL.x + bx,
      y: CITADEL.bastionY,
      z: CITADEL.z + bz,
      radius: 3.8,
      text: 'Ignite the Citadel Signal Beacon',
      type: 'citadel-beacon',
    },
    {
      id: 'citadel-spyglass',
      x: CITADEL.x + sx,
      y: CITADEL.bastionY,
      z: CITADEL.z + sz,
      radius: 3.4,
      text: 'Survey Crestfall Valley through the spyglass',
      type: 'spyglass',
      lookAt: [0, 8, -20],
    },
  ];

  let beaconBoost = 0;

  return {
    activities,
    relics,
    triggerBeacon() {
      beaconBoost = 1.0;
    },
    update(t, dt = 0.016) {
      beaconBoost = Math.max(0, beaconBoost - dt * 0.32);

      // Flame animation on Beacon & Keep Hearth
      const flicker = 1 + Math.sin(t * 7.2) * 0.08 + Math.cos(t * 11.5) * 0.05;
      const bScale = (1 + beaconBoost * 0.42) * flicker;
      beaconGroup.scale.set(1 + beaconBoost * 0.2, bScale, 1 + beaconBoost * 0.2);
      if (beaconLight) {
        beaconLight.intensity = (28 + beaconBoost * 42) * (0.94 + Math.sin(t * 6.5) * 0.06);
      }
      beaconGlow.scale.setScalar((3.8 + beaconBoost * 3.4) * flicker);

      hearthFlame.scale.set(1, 0.94 + Math.sin(t * 6.8) * 0.12, 1);
      hearthHalo.scale.setScalar(3.1 + Math.sin(t * 5.9) * 0.28);

      // Relic bob
      rOrb.rotation.y = t * 1.1;
      rOrb.position.y = 1.3 + Math.sin(t * 2.1) * 0.1;
      rHalo.position.y = rOrb.position.y;

      // Sentries idle breath & captain rampart patrol
      for (const s of sentries) {
        if (s.patrol) {
          const span = 8.2;
          const speed = 0.18;
          const x = Math.sin(t * speed + s.phase) * span;
          const dir = Math.cos(t * speed + s.phase) >= 0 ? 1 : -1;
          s.group.position.x = x;
          s.group.position.y = rampartY + Math.abs(Math.sin(t * 6)) * 0.02;
          s.group.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
          s.legs[0].rotation.x = Math.sin(t * 6) * 0.42;
          s.legs[1].rotation.x = -Math.sin(t * 6) * 0.42;
        } else {
          s.group.rotation.z = Math.sin(t * 1.1 + s.phase) * 0.015;
        }
      }
    },
  };
}
