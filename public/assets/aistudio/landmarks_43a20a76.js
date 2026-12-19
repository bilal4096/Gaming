import * as THREE from 'three';
import { makeGableRoof } from './geometry.js';

/**
 * The silhouette anchors of Crestfall: a steep-gabled high chapel with twin
 * spires and a slender crossing flèche, a clock spire, and a round chapter
 * house. All three are built from ashlar, slate and gold rather than the
 * polychrome marble of the old city, so the skyline reads as storybook fantasy.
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
  return new THREE.ShapeGeometry(shape, 16);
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
  const voidDark = new THREE.MeshBasicMaterial({ color: 0x0a0908 });

  const plinth = shadow(new THREE.Mesh(new THREE.BoxGeometry(35.4, 1.5, 19.4), materials.stoneBase));
  plinth.position.y = 0.75;
  g.add(plinth);

  const body = shadow(new THREE.Mesh(new THREE.BoxGeometry(32, 20, 18), stone));
  body.position.y = 11.1;
  g.add(body);

  // A belt course separates the heavy base from the lantern-lit upper storey.
  const belt = shadow(new THREE.Mesh(new THREE.BoxGeometry(32.4, 0.36, 18.4), trim), false, true);
  belt.position.y = 11.8;
  g.add(belt);

  // Steep nave roof, with a bright gold ridge line.
  const naveRoof = shadow(new THREE.Mesh(makeGableRoof(33.8, 19.8, 7.1), slate));
  naveRoof.position.y = 21.1;
  g.add(naveRoof);
  const ridge = shadow(new THREE.Mesh(new THREE.BoxGeometry(34, 0.16, 0.42), gold), false, false);
  ridge.position.y = 28.28;
  g.add(ridge);

  // Gable front facing the square.
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-16, 0);
  gableShape.lineTo(16, 0);
  gableShape.lineTo(0, 8.2);
  gableShape.closePath();
  const gable = new THREE.Mesh(
    new THREE.ExtrudeGeometry(gableShape, { depth: 0.8, bevelEnabled: false }),
    stone,
  );
  gable.position.set(0, 20.9, 8.7);
  gable.castShadow = true;
  gable.receiveShadow = true;
  g.add(gable);

  // Buttress piers and their little pinnacles articulate both flanks.
  for (const side of [-1, 1]) {
    for (const z of [-5.4, 0, 5.4]) {
      const pier = shadow(new THREE.Mesh(new THREE.BoxGeometry(1.25, 15.4, 1.35), stone));
      pier.position.set(side * 16.55, 8.1, z);
      g.add(pier);
      const crown = shadow(new THREE.Mesh(new THREE.ConeGeometry(1.0, 3.0, 6), slate));
      crown.position.set(side * 16.55, 17.3, z);
      g.add(crown);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), gold);
      tip.position.set(side * 16.55, 18.9, z);
      g.add(tip);
    }
  }

  // Three pointed portals with deep shadowed tympana.
  for (const [px, w, h] of [[0, 4.2, 7.2], [-8.6, 2.5, 4.9], [8.6, 2.5, 4.9]]) {
    const surround = new THREE.Mesh(pointedPanel(w + 1.1, h + 1.15), materials.domeRib);
    surround.position.set(px, 1.62, 9.07);
    g.add(surround);
    const doorway = new THREE.Mesh(pointedPanel(w, h), voidDark);
    doorway.position.set(px, 1.72, 9.12);
    g.add(doorway);
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, h * 0.5, 0.12), materials.doorPanel);
    leaf.position.set(px, 3.1, 9.17);
    g.add(leaf);
  }

  // Great rose window.
  const roseFrame = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.34, 8, 44), trim);
  roseFrame.position.set(0, 15.2, 9.56);
  g.add(roseFrame);
  const roseGlass = new THREE.Mesh(new THREE.CircleGeometry(3.2, 40), dark);
  roseGlass.position.set(0, 15.2, 9.55);
  g.add(roseGlass);
  for (let i = 0; i < 12; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.14, 6.2, 0.1), trim);
    spoke.position.set(0, 15.2, 9.58);
    spoke.rotation.z = (i / 12) * Math.PI;
    g.add(spoke);
  }
  const hub = new THREE.Mesh(new THREE.CircleGeometry(0.58, 18), gold);
  hub.position.set(0, 15.2, 9.6);
  g.add(hub);

  // Lantern-lit lancets all along the nave.
  for (const side of [-1, 1]) {
    for (const z of [-5.2, 0, 5.2]) {
      const lancet = new THREE.Mesh(pointedPanel(1.55, 4.9), z === 0 ? materials.windowPaneLit : dark);
      lancet.position.set(side * 16.08, 10.0, z);
      lancet.rotation.y = side * Math.PI / 2;
      g.add(lancet);
      const hood = new THREE.Mesh(pointedPanel(2.0, 5.5), trim);
      hood.position.set(side * 16.05, 9.72, z);
      hood.rotation.y = side * Math.PI / 2;
      g.add(hood);
      lancet.renderOrder = 1;
    }
  }

  // Twin front towers with steep slate spires.
  for (const side of [-1, 1]) {
    const tower = shadow(new THREE.Mesh(new THREE.BoxGeometry(5.8, 29, 5.8), stone));
    tower.position.set(side * 14.2, 14.8, 7.7);
    g.add(tower);

    for (const y of [10.2, 19.4]) {
      const band = shadow(new THREE.Mesh(new THREE.BoxGeometry(6.15, 0.32, 6.15), trim), false, true);
      band.position.set(side * 14.2, y, 7.7);
      g.add(band);
    }

    const opening = new THREE.Mesh(pointedPanel(2.3, 5.2), dark);
    opening.position.set(side * 14.2, 21.2, 10.63);
    g.add(opening);

    const spire = shadow(new THREE.Mesh(new THREE.ConeGeometry(4.25, 12.5, 8), slate));
    spire.position.set(side * 14.2, 35.55, 7.7);
    g.add(spire);
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 8), gold);
    orb.position.set(side * 14.2, 42.1, 7.7);
    g.add(orb);
    const spike = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.06, 1.9, 5), gold);
    spike.position.set(side * 14.2, 43.15, 7.7);
    g.add(spike);
  }

  // Crossing flèche: the tallest spark on the skyline.
  const flèche = shadow(new THREE.Mesh(new THREE.ConeGeometry(2.15, 15.5, 8), slate));
  flèche.position.set(0, 35.6, -0.8);
  g.add(flèche);
  const flècheTip = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), gold);
  flècheTip.position.set(0, 43.6, -0.8);
  g.add(flècheTip);

  // Banners flank the portal.
  const cloth = new THREE.MeshStandardMaterial({
    color: 0x7a2a23,
    roughness: 0.94,
    side: THREE.DoubleSide,
  });
  for (const side of [-1, 1]) {
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 4.2, 4, 8), cloth);
    banner.position.set(side * 11.2, 6.7, 9.25);
    g.add(banner);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 5.0, 6), materials.iron);
    pole.position.set(side * 11.2, 7.9, 9.22);
    g.add(pole);
  }

  // Broad processional steps.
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

  const base = shadow(new THREE.Mesh(new THREE.BoxGeometry(8.4, 1.2, 8.4), materials.stoneBase));
  base.position.y = 0.6;
  g.add(base);

  const tower = shadow(new THREE.Mesh(new THREE.BoxGeometry(7.0, 41, 7.0), stone));
  tower.position.y = 21.7;
  g.add(tower);

  for (const y of [10.5, 21.5, 32.5]) {
    const course = shadow(new THREE.Mesh(new THREE.BoxGeometry(7.7, 0.42, 7.7), trim), false, true);
    course.position.y = y;
    g.add(course);
  }

  // Clock face, gilt hands on a pale dial.
  const dial = new THREE.Mesh(new THREE.CircleGeometry(2.05, 32), materials.domeRib);
  dial.position.set(0, 30.0, 3.56);
  g.add(dial);
  const dialRing = new THREE.Mesh(new THREE.TorusGeometry(2.12, 0.16, 8, 32), materials.gold);
  dialRing.position.set(0, 30.0, 3.6);
  g.add(dialRing);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const mark = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.28, 0.05), materials.iron);
    mark.position.set(Math.cos(a) * 1.72, 30.0 + Math.sin(a) * 1.72, 3.62);
    mark.rotation.z = a;
    g.add(mark);
  }
  const hand1 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.42, 0.06), materials.iron);
  hand1.position.set(0.3, 30.55, 3.64);
  hand1.rotation.z = -0.55;
  g.add(hand1);
  const hand2 = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.02, 0.06), materials.iron);
  hand2.position.set(-0.25, 29.75, 3.64);
  hand2.rotation.z = 1.25;
  g.add(hand2);

  // Belfry openings under the eaves.
  for (const [dx, dz, ry] of [
    [0, 3.56, 0],
    [0, -3.56, Math.PI],
    [3.56, 0, Math.PI / 2],
    [-3.56, 0, -Math.PI / 2],
  ]) {
    for (const off of [-1.2, 1.2]) {
      const arch = new THREE.Mesh(pointedPanel(1.55, 3.2), materials.windowPane);
      if (Math.abs(dz) > 0) arch.position.set(off, 35.0, dz);
      else arch.position.set(dx, 35.0, off);
      arch.rotation.y = ry;
      g.add(arch);
    }
  }

  const cornice = shadow(new THREE.Mesh(new THREE.BoxGeometry(8.0, 0.65, 8.0), trim));
  cornice.position.y = 42.4;
  g.add(cornice);

  const spire = shadow(new THREE.Mesh(new THREE.ConeGeometry(4.6, 14.5, 8), slate));
  spire.position.y = 49.8;
  g.add(spire);
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), materials.gold);
  orb.position.y = 57.35;
  g.add(orb);
  const vane = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.04, 0.04), materials.gold);
  vane.position.y = 57.9;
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

  const body = shadow(new THREE.Mesh(new THREE.CylinderGeometry(7.7, 8.1, 12, 8), stone));
  body.position.y = 6.2;
  g.add(body);

  const belt = shadow(new THREE.Mesh(new THREE.CylinderGeometry(8.15, 8.15, 0.42, 8), trim), false, true);
  belt.position.y = 9.3;
  g.add(belt);

  const cornice = shadow(new THREE.Mesh(new THREE.CylinderGeometry(8.55, 8.55, 0.55, 8), trim));
  cornice.position.y = 12.1;
  g.add(cornice);

  const roof = shadow(new THREE.Mesh(new THREE.ConeGeometry(8.9, 8.4, 8), slate));
  roof.position.y = 16.55;
  g.add(roof);

  // Eight shallow buttresses and alternating lancet windows.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const x = Math.cos(a) * 8.05;
    const z = Math.sin(a) * 8.05;
    const yaw = -a + Math.PI / 2;

    const pier = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.9, 10.8, 0.75), stone));
    pier.position.set(x, 5.9, z);
    pier.rotation.y = yaw;
    g.add(pier);

    if (i % 2 === 0) {
      const lancet = new THREE.Mesh(pointedPanel(1.7, 4.8), i === 0 ? materials.windowPaneLit : materials.windowPane);
      lancet.position.set(Math.cos(a) * 8.28, 4.9, Math.sin(a) * 8.28);
      lancet.rotation.y = yaw;
      g.add(lancet);
    }
  }

  // A small lantern crown on the cone.
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 2.0, 8), trim);
  lantern.position.y = 21.2;
  g.add(lantern);
  const cap = shadow(new THREE.Mesh(new THREE.ConeGeometry(1.55, 2.7, 8), slate));
  cap.position.y = 23.5;
  g.add(cap);
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), materials.gold);
  orb.position.y = 25.1;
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
