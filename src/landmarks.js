import * as THREE from 'three';
import { applyTriplanarUVs, makeGableRoof } from './geometry.js';

function createRoseWindowMaterial() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;
  const R = size * 0.48;

  ctx.fillStyle = '#0d1324';
  ctx.fillRect(0, 0, size, size);

  // Outer deep sapphire halo
  const bg = ctx.createRadialGradient(cx, cy, R * 0.08, cx, cy, R);
  bg.addColorStop(0.0, '#ffd47a');
  bg.addColorStop(0.18, '#e8932c');
  bg.addColorStop(0.36, '#9c233a');
  bg.addColorStop(0.62, '#1f4f9c');
  bg.addColorStop(0.86, '#14336d');
  bg.addColorStop(1.0, '#091020');
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fill();

  const petals = 12;
  // Outer gothic stained-glass petals
  for (let i = 0; i < petals; i++) {
    const a = (i / petals) * Math.PI * 2;
    const isWarm = i % 2 === 0;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);
    const pg = ctx.createLinearGradient(0, -R * 0.42, 0, -R * 0.92);
    if (isWarm) {
      pg.addColorStop(0, '#ffcb6b');
      pg.addColorStop(0.45, '#d95338');
      pg.addColorStop(1, '#7d192b');
    } else {
      pg.addColorStop(0, '#85d4ff');
      pg.addColorStop(0.5, '#2b6fd4');
      pg.addColorStop(1, '#12316b');
    }
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.moveTo(0, -R * 0.36);
    ctx.quadraticCurveTo(R * 0.17, -R * 0.62, 0, -R * 0.92);
    ctx.quadraticCurveTo(-R * 0.17, -R * 0.62, 0, -R * 0.36);
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#181410';
    ctx.stroke();

    // Jewel roundel in outer trefoil pocket
    const ra = a + Math.PI / petals;
    ctx.rotate(Math.PI / petals);
    ctx.fillStyle = i % 3 === 0 ? '#5ad1a8' : '#ffd266';
    ctx.beginPath();
    ctx.arc(0, -R * 0.78, R * 0.068, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#181410';
    ctx.stroke();
    ctx.restore();
    void ra;
  }

  // Middle gold & ruby lancet ring
  for (let i = 0; i < petals; i++) {
    const a = (i / petals) * Math.PI * 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);
    ctx.fillStyle = i % 2 === 0 ? '#f7b955' : '#4396e6';
    ctx.beginPath();
    ctx.arc(0, -R * 0.34, R * 0.075, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#181410';
    ctx.stroke();
    ctx.restore();
  }

  // Concentric dark lead rings
  for (const frac of [0.96, 0.56, 0.24]) {
    ctx.beginPath();
    ctx.arc(cx, cy, R * frac, 0, Math.PI * 2);
    ctx.lineWidth = frac > 0.9 ? 10 : 7;
    ctx.strokeStyle = '#181410';
    ctx.stroke();
  }

  // Central golden sunburst medallion
  const core = ctx.createRadialGradient(cx, cy, 4, cx, cy, R * 0.22);
  core.addColorStop(0, '#fff4cf');
  core.addColorStop(0.55, '#f4ae3b');
  core.addColorStop(1, '#9e471a');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.21, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  return new THREE.MeshStandardMaterial({
    map: tex,
    emissiveMap: tex,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.72,
    roughness: 0.22,
    metalness: 0.12,
    envMapIntensity: 0.9,
  });
}

/**
 * Architectural hero landmarks: the High Chapel with Gothic rose tracery,
 * recessed lancet mullions, flying buttress mouldings, and spires;
 * the Bell Spire with Roman-numeral clock dial, corner pinnacles, and louvers;
 * and the octagonal Chapter House with colonnade lantern cupola.
 */
export function buildLandmarks(world, materials, colliders) {
  addHighChapel(world, materials, colliders);
  addBellSpire(world, materials, colliders);
  addChapterHouse(world, materials, colliders);
}

function shadow(mesh, cast = true, receive = true) {
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  return mesh;
}

function pointedPanel(width, height) {
  const shape = new THREE.Shape();
  const r = width / 2;
  const straight = Math.max(0.02, height - r * 1.35);
  shape.moveTo(-r, 0);
  shape.lineTo(-r, straight);
  shape.quadraticCurveTo(-r * 0.78, straight + r * 0.95, 0, straight + r * 1.35);
  shape.quadraticCurveTo(r * 0.78, straight + r * 0.95, r, straight);
  shape.lineTo(r, 0);
  shape.closePath();
  return new THREE.ShapeGeometry(shape, 20);
}

function addHighChapel(world, materials, colliders) {
  const g = new THREE.Group();
  g.position.set(0, 0, -84);
  world.add(g);

  if (colliders) colliders.boxes.push({ x: 0, z: -83.5, hw: 18.6, hd: 11.9 });

  const stone = materials.ashlar;
  const trim = materials.trim;
  const slate = materials.roofMats[1];
  const gold = materials.gold;
  const dark = materials.windowPane;
  const roseMat = createRoseWindowMaterial();
  const warmGlass = new THREE.MeshStandardMaterial({
    color: 0x6b4520,
    emissive: 0xffb35c,
    emissiveIntensity: 0.65,
    roughness: 0.2,
    metalness: 0.08,
    envMapIntensity: 0.8,
  });
  const voidDark = new THREE.MeshBasicMaterial({ color: 0x090807 });

  const plinth = shadow(new THREE.Mesh(new THREE.BoxGeometry(35.6, 1.55, 19.6), materials.stoneBase));
  plinth.position.y = 0.775;
  g.add(plinth);

  const plinthCap = shadow(new THREE.Mesh(new THREE.BoxGeometry(36.0, 0.22, 20.0), trim), false, true);
  plinthCap.position.y = 1.62;
  g.add(plinthCap);

  const bodyGeo = new THREE.BoxGeometry(32, 20, 18);
  applyTriplanarUVs(bodyGeo, 0.16);
  const body = shadow(new THREE.Mesh(bodyGeo, stone));
  body.position.y = 11.1;
  g.add(body);

  const belt = shadow(new THREE.Mesh(new THREE.BoxGeometry(32.5, 0.38, 18.5), trim), false, true);
  belt.position.y = 11.8;
  g.add(belt);

  const eavesCornice = shadow(new THREE.Mesh(new THREE.BoxGeometry(32.8, 0.42, 18.8), trim), false, true);
  eavesCornice.position.y = 21.0;
  g.add(eavesCornice);

  const naveRoof = shadow(new THREE.Mesh(makeGableRoof(33.8, 19.8, 7.1), slate));
  naveRoof.position.y = 21.15;
  g.add(naveRoof);
  const ridge = shadow(new THREE.Mesh(new THREE.BoxGeometry(34, 0.20, 0.44), gold), false, false);
  ridge.position.y = 28.32;
  g.add(ridge);
  // Gilded Gothic ridge cresting finials along the nave spine
  for (let rx = -14; rx <= 14; rx += 3.5) {
    const crest = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.95, 6), gold);
    crest.position.set(rx, 28.88, 0);
    g.add(crest);
  }

  // Carved pediment gable facing the square with world-scaled ashlar, raking cornice & blind arcade
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-16, 0);
  gableShape.lineTo(16, 0);
  gableShape.lineTo(0, 8.2);
  gableShape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 0.9, bevelEnabled: false });
  applyTriplanarUVs(gableGeo, 0.16);
  const gable = new THREE.Mesh(gableGeo, stone);
  gable.position.set(0, 20.9, 8.65);
  gable.castShadow = true;
  gable.receiveShadow = true;
  g.add(gable);

  // Raking cornice trims along gable slopes + apex finial cross
  const slopeLen = Math.hypot(16, 8.2) + 0.5;
  const slopeAngle = Math.atan2(8.2, 16);
  for (const side of [-1, 1]) {
    const rake = shadow(new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.52, 1.35), trim), false, true);
    rake.position.set(side * 8.0, 25.05, 9.15);
    rake.rotation.z = -side * slopeAngle;
    g.add(rake);
  }
  const gableCrossV = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.2, 0.22), gold);
  gableCrossV.position.set(0, 30.2, 9.1);
  g.add(gableCrossV);
  const gableCrossH = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.2, 0.2), gold);
  gableCrossH.position.set(0, 30.65, 9.1);
  g.add(gableCrossH);

  // Blind Gothic gallery arcade spanning the west gable base
  for (const gx of [-6.8, -3.4, 0, 3.4, 6.8]) {
    const niche = new THREE.Mesh(pointedPanel(1.55, 2.8), voidDark);
    niche.position.set(gx, 21.1, 9.57);
    g.add(niche);
    const frame = new THREE.Mesh(pointedPanel(1.92, 3.15), trim);
    frame.position.set(gx, 20.95, 9.55);
    g.add(frame);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 2.3, 8), trim);
    col.position.set(gx, 22.15, 9.63);
    g.add(col);
  }
  // Glowing stained-glass gable oculus medallion
  const oculusRim = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.16, 8, 28), trim);
  oculusRim.position.set(0, 25.9, 9.58);
  g.add(oculusRim);
  const oculusGlass = new THREE.Mesh(new THREE.CircleGeometry(1.04, 28), roseMat);
  oculusGlass.position.set(0, 25.9, 9.56);
  g.add(oculusGlass);

  // Stepped buttress piers, weatherings, pinnacles & gold crocket tips
  for (const side of [-1, 1]) {
    for (const z of [-5.4, 0, 5.4]) {
      const basePier = shadow(new THREE.Mesh(new THREE.BoxGeometry(1.55, 8.2, 1.55), materials.stoneBase));
      basePier.position.set(side * 16.65, 4.1, z);
      g.add(basePier);

      const pier = shadow(new THREE.Mesh(new THREE.BoxGeometry(1.22, 15.6, 1.32), stone));
      pier.position.set(side * 16.55, 8.2, z);
      g.add(pier);

      const collar = shadow(new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.24, 1.52), trim), false, true);
      collar.position.set(side * 16.55, 15.9, z);
      g.add(collar);

      const crown = shadow(new THREE.Mesh(new THREE.ConeGeometry(0.95, 3.2, 8), slate));
      crown.position.set(side * 16.55, 17.6, z);
      g.add(crown);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), gold);
      tip.position.set(side * 16.55, 19.3, z);
      g.add(tip);

      // Sculpted stone flying buttress springing from outer pier up to nave eaves
      const flyer = shadow(new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.72, 0.65), trim));
      flyer.position.set(side * 15.6, 18.2, z);
      flyer.rotation.z = side * 0.58;
      g.add(flyer);
    }
  }

  // Three recessed pointed portals with colonnette jambs & carved oak doors
  for (const [px, w, h] of [[0, 4.2, 7.2], [-8.6, 2.5, 4.9], [8.6, 2.5, 4.9]]) {
    const surround = new THREE.Mesh(pointedPanel(w + 1.25, h + 1.25), materials.domeRib);
    surround.position.set(px, 1.62, 9.07);
    g.add(surround);

    for (const sSide of [-1, 1]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, h * 0.68, 10), trim);
      col.position.set(px + sSide * (w * 0.54), 1.68 + h * 0.34, 9.16);
      g.add(col);
    }

    const doorway = new THREE.Mesh(pointedPanel(w, h), voidDark);
    doorway.position.set(px, 1.72, 9.12);
    g.add(doorway);
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, h * 0.5, 0.14), materials.doorPanel);
    leaf.position.set(px, 3.1, 9.18);
    g.add(leaf);
  }

  // Deep sculpted rose window with inner ring tracery & radial stone mullions
  const roseFrame = new THREE.Mesh(new THREE.TorusGeometry(3.45, 0.36, 10, 48), trim);
  roseFrame.position.set(0, 15.2, 9.56);
  g.add(roseFrame);
  const innerRing = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.14, 8, 32), trim);
  innerRing.position.set(0, 15.2, 9.58);
  g.add(innerRing);
  const roseGlass = new THREE.Mesh(new THREE.CircleGeometry(3.25, 44), roseMat);
  roseGlass.position.set(0, 15.2, 9.54);
  g.add(roseGlass);
  for (let i = 0; i < 12; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.13, 6.25, 0.12), trim);
    spoke.position.set(0, 15.2, 9.58);
    spoke.rotation.z = (i / 12) * Math.PI;
    g.add(spoke);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.14, 18), gold);
  hub.rotation.x = Math.PI / 2;
  hub.position.set(0, 15.2, 9.6);
  g.add(hub);

  // Mullioned nave lancet windows
  for (const side of [-1, 1]) {
    for (const z of [-5.2, 0, 5.2]) {
      const hood = new THREE.Mesh(pointedPanel(2.05, 5.6), trim);
      hood.position.set(side * 16.05, 9.72, z);
      hood.rotation.y = side * Math.PI / 2;
      g.add(hood);

      const lancet = new THREE.Mesh(pointedPanel(1.55, 4.95), z === 0 ? warmGlass : dark);
      lancet.position.set(side * 16.09, 10.0, z);
      lancet.rotation.y = side * Math.PI / 2;
      lancet.renderOrder = 1;
      g.add(lancet);

      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.1, 4.4, 0.12), trim);
      mullion.position.set(side * 16.12, 12.2, z);
      g.add(mullion);
    }
  }

  // Twin front towers with corner buttresses, louver slats & smooth gothic spires
  for (const side of [-1, 1]) {
    const tx = side * 14.2;
    const tz = 7.7;
    const towerGeo = new THREE.BoxGeometry(5.8, 29, 5.8);
    applyTriplanarUVs(towerGeo, 0.16);
    const tower = shadow(new THREE.Mesh(towerGeo, stone));
    tower.position.set(tx, 14.8, tz);
    g.add(tower);

    for (const y of [10.2, 19.4, 29.1]) {
      const band = shadow(new THREE.Mesh(new THREE.BoxGeometry(6.25, 0.34, 6.25), trim), false, true);
      band.position.set(tx, y, tz);
      g.add(band);
    }

    const opening = new THREE.Mesh(pointedPanel(2.35, 5.2), warmGlass);
    opening.position.set(tx, 21.2, 10.63);
    g.add(opening);

    const belfryMullion = new THREE.Mesh(new THREE.BoxGeometry(0.14, 4.6, 0.16), trim);
    belfryMullion.position.set(tx, 23.4, 10.66);
    g.add(belfryMullion);

    // 4 small corner pinnacles framing each spire base
    for (const px of [-2.45, 2.45]) {
      for (const pz of [-2.45, 2.45]) {
        const pin = shadow(new THREE.Mesh(new THREE.ConeGeometry(0.45, 2.6, 6), trim));
        pin.position.set(tx + px, 30.6, tz + pz);
        g.add(pin);
      }
    }

    const spire = shadow(new THREE.Mesh(new THREE.ConeGeometry(4.25, 12.8, 12), slate));
    spire.position.set(tx, 35.65, tz);
    g.add(spire);
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 10), gold);
    orb.position.set(tx, 42.3, tz);
    g.add(orb);
    const spike = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.06, 2.0, 6), gold);
    spike.position.set(tx, 43.35, tz);
    g.add(spike);
  }

  // Crossing flèche lantern & tall spire
  const flecheBase = shadow(new THREE.Mesh(new THREE.CylinderGeometry(1.85, 2.1, 3.2, 8), trim));
  flecheBase.position.set(0, 29.4, -0.8);
  g.add(flecheBase);
  const flèche = shadow(new THREE.Mesh(new THREE.ConeGeometry(2.15, 15.8, 12), slate));
  flèche.position.set(0, 36.6, -0.8);
  g.add(flèche);
  const flècheTip = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), gold);
  flècheTip.position.set(0, 44.7, -0.8);
  g.add(flècheTip);

  const cloth = new THREE.MeshStandardMaterial({
    color: 0x7a2a23,
    roughness: 0.92,
    side: THREE.DoubleSide,
  });
  for (const side of [-1, 1]) {
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 4.2, 6, 10), cloth);
    banner.position.set(side * 11.2, 6.7, 9.25);
    g.add(banner);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 5.0, 8), materials.iron);
    pole.position.set(side * 11.2, 7.9, 9.22);
    g.add(pole);
  }

  for (let i = 0; i < 4; i++) {
    const step = shadow(
      new THREE.Mesh(new THREE.BoxGeometry(30 - i * 0.6, 0.22, 1.4 + i * 0.7), materials.stone),
      false,
      true,
    );
    step.position.set(0, 0.11 + i * 0.22, 11 + i * 0.7);
    g.add(step);
  }
}

function addBellSpire(world, materials, colliders) {
  const g = new THREE.Group();
  g.position.set(-26, 0, -70);
  world.add(g);

  if (colliders) colliders.boxes.push({ x: -26, z: -70, hw: 4, hd: 4 });

  const stone = materials.ashlar;
  const trim = materials.trim;
  const slate = materials.roofMats[1];

  const base = shadow(new THREE.Mesh(new THREE.BoxGeometry(8.5, 1.3, 8.5), materials.stoneBase));
  base.position.y = 0.65;
  g.add(base);

  const spireTowerGeo = new THREE.BoxGeometry(7.0, 41, 7.0);
  applyTriplanarUVs(spireTowerGeo, 0.16);
  const tower = shadow(new THREE.Mesh(spireTowerGeo, stone));
  tower.position.y = 21.7;
  g.add(tower);

  // Corner pilasters along bell tower shaft
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pilaster = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.55, 40.5, 0.55), trim), false, true);
      pilaster.position.set(sx * 3.35, 21.7, sz * 3.35);
      g.add(pilaster);
    }
  }

  for (const y of [10.5, 21.5, 32.5]) {
    const course = shadow(new THREE.Mesh(new THREE.BoxGeometry(7.75, 0.44, 7.75), trim), false, true);
    course.position.y = y;
    g.add(course);
  }

  // Painted Roman-numeral clock dial on south face with sculpted gold bezel & hands
  const dial = new THREE.Mesh(new THREE.CircleGeometry(2.08, 36), materials.clockDial);
  dial.position.set(0, 30.0, 3.56);
  g.add(dial);
  const dialRing = new THREE.Mesh(new THREE.TorusGeometry(2.14, 0.18, 10, 36), materials.gold);
  dialRing.position.set(0, 30.0, 3.6);
  g.add(dialRing);
  const hand1 = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.44, 0.06), materials.iron);
  hand1.position.set(0.32, 30.56, 3.64);
  hand1.rotation.z = -0.55;
  g.add(hand1);
  const hand2 = new THREE.Mesh(new THREE.BoxGeometry(0.10, 1.04, 0.06), materials.iron);
  hand2.position.set(-0.26, 29.75, 3.64);
  hand2.rotation.z = 1.25;
  g.add(hand2);

  // Belfry arched openings with center colonnette mullions
  for (const [dx, dz, ry] of [
    [0, 3.56, 0],
    [0, -3.56, Math.PI],
    [3.56, 0, Math.PI / 2],
    [-3.56, 0, -Math.PI / 2],
  ]) {
    for (const off of [-1.22, 1.22]) {
      const arch = new THREE.Mesh(pointedPanel(1.55, 3.2), new THREE.MeshStandardMaterial({
        color: 0x5d3e1e,
        emissive: 0xffa852,
        emissiveIntensity: 0.42,
        roughness: 0.25,
      }));
      if (Math.abs(dz) > 0) arch.position.set(off, 35.0, dz);
      else arch.position.set(dx, 35.0, off);
      arch.rotation.y = ry;
      g.add(arch);

      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.75, 0.12), trim);
      if (Math.abs(dz) > 0) mullion.position.set(off, 36.35, dz * 1.01);
      else mullion.position.set(dx * 1.01, 36.35, off);
      mullion.rotation.y = ry;
      g.add(mullion);
    }
  }

  const cornice = shadow(new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.68, 8.2), trim));
  cornice.position.y = 42.4;
  g.add(cornice);

  for (const sx of [-3.3, 3.3]) {
    for (const sz of [-3.3, 3.3]) {
      const pinnacle = shadow(new THREE.Mesh(new THREE.ConeGeometry(0.42, 2.8, 6), trim));
      pinnacle.position.set(sx, 44.1, sz);
      g.add(pinnacle);
    }
  }

  const spire = shadow(new THREE.Mesh(new THREE.ConeGeometry(4.65, 14.8, 12), slate));
  spire.position.y = 50.0;
  g.add(spire);
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), materials.gold);
  orb.position.y = 57.65;
  g.add(orb);
  const vane = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.05, 0.05), materials.gold);
  vane.position.y = 58.2;
  g.add(vane);

  const door = new THREE.Mesh(pointedPanel(1.8, 3.1), materials.doorPanel);
  door.position.set(0, 1.1, 3.53);
  g.add(door);
}

function addChapterHouse(world, materials, colliders) {
  const g = new THREE.Group();
  g.position.set(24, 0, -60);
  world.add(g);

  if (colliders) colliders.circles.push({ x: 24, z: -60, r: 8.3 });

  const stone = materials.ashlar;
  const trim = materials.trim;
  const slate = materials.roofMats[1];

  const basePlinth = shadow(new THREE.Mesh(new THREE.CylinderGeometry(8.35, 8.6, 1.1, 8), materials.stoneBase));
  basePlinth.position.y = 0.55;
  g.add(basePlinth);

  const body = shadow(new THREE.Mesh(new THREE.CylinderGeometry(7.7, 8.1, 12, 8), stone));
  body.position.y = 6.2;
  g.add(body);

  const belt = shadow(new THREE.Mesh(new THREE.CylinderGeometry(8.18, 8.18, 0.44, 8), trim), false, true);
  belt.position.y = 9.3;
  g.add(belt);

  const cornice = shadow(new THREE.Mesh(new THREE.CylinderGeometry(8.62, 8.62, 0.58, 8), trim));
  cornice.position.y = 12.1;
  g.add(cornice);

  const roof = shadow(new THREE.Mesh(new THREE.ConeGeometry(8.95, 8.5, 8), slate));
  roof.position.y = 16.6;
  g.add(roof);

  // Eight stepped buttress piers + mullioned Gothic lancet tracery
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const x = Math.cos(a) * 8.05;
    const z = Math.sin(a) * 8.05;
    const yaw = -a + Math.PI / 2;

    const pier = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.94, 11.1, 0.82), stone));
    pier.position.set(x, 6.0, z);
    pier.rotation.y = yaw;
    g.add(pier);

    const pin = shadow(new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.65, 6), trim));
    pin.position.set(x, 12.4, z);
    g.add(pin);

    if (i % 2 === 0) {
      const lancet = new THREE.Mesh(pointedPanel(1.72, 4.85), i === 0 ? materials.windowPaneLit : materials.windowPane);
      lancet.position.set(Math.cos(a) * 8.28, 4.9, Math.sin(a) * 8.28);
      lancet.rotation.y = yaw;
      g.add(lancet);

      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 4.2, 0.12), trim);
      bar.position.set(Math.cos(a) * 8.32, 7.0, Math.sin(a) * 8.32);
      bar.rotation.y = yaw;
      g.add(bar);
    }
  }

  // Lantern cupola with 8 slender colonnettes
  const lanternDrum = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.18, 2.05, 8), materials.windowPaneLit);
  lanternDrum.position.y = 21.25;
  g.add(lanternDrum);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 2.2, 8), trim);
    col.position.set(Math.cos(a) * 1.24, 21.25, Math.sin(a) * 1.24);
    g.add(col);
  }
  const cap = shadow(new THREE.Mesh(new THREE.ConeGeometry(1.62, 2.8, 8), slate));
  cap.position.y = 23.65;
  g.add(cap);
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), materials.gold);
  orb.position.y = 25.3;
  g.add(orb);

  for (let i = 0; i < 4; i++) {
    const step = shadow(
      new THREE.Mesh(new THREE.BoxGeometry(7.5 - i * 0.4, 0.2, 1.1 + i * 0.55), materials.stone),
      false,
      true,
    );
    step.position.set(0, 0.1 + i * 0.2, 8.7 + i * 0.55);
    g.add(step);
  }
}
