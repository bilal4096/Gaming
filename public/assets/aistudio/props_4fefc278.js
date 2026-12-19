import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, pick } from './util.js';

/**
 * Life in the scene: banners, market stalls, fountain, trees, birds, dust and
 * one hooded figure on a rooftop. Returns an update(t, dt) for animated bits.
 */
export function buildProps(world, materials, textures, rng, colliders) {
  const clothMaterials = [];
  const updaters = [];
  const viewpoints = [];
  const blockCircle = (x, z, r) => colliders?.circles.push({ x, z, r });

  addBanners(world);
  addBunting(world, rng);
  addMarket(world, rng);
  addStreetClutter(world, rng);
  addFountain(world);
  addTrees(world, rng);
  addRooftopPots(world, rng);
  addViewpoint(world);
  addFigure(world);
  addPiazzaLife(world, mulberry32(14761126));
  updaters.push(addCrowd(world, rng));
  updaters.push(addBirds(world, rng));
  updaters.push(addDust(world, rng));

  function addBanners(root) {
    const spots = [
      { x: -5.5, y: 12.3, z: 19.42, nx: 0, nz: -1, tex: textures.bannerRed },
      { x: 8.4, y: 9.7, z: 19.42, nx: 0, nz: -1, tex: textures.bannerCream },
      { x: 20.0, y: 11.6, z: 17.92, nx: 0, nz: -1, tex: textures.bannerRed },
      { x: -28.92, y: 12.1, z: 8.0, nx: 1, nz: 0, tex: textures.bannerCream },
      { x: -29.92, y: 13.3, z: -15.0, nx: 1, nz: 0, tex: textures.bannerRed },
      { x: 28.92, y: 14.4, z: -11.0, nx: -1, nz: 0, tex: textures.bannerCream },
      { x: -13.4, y: 9.2, z: -28.42, nx: 0, nz: 1, tex: textures.bannerRed },
      { x: 27.0, y: 12.0, z: -27.92, nx: 0, nz: 1, tex: textures.bannerCream },
    ];

    const normal = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const zAxis = new THREE.Vector3(0, 0, 1);

    for (const spot of spots) {
      normal.set(spot.nx, 0, spot.nz);
      const group = new THREE.Group();

      const clothMat = new THREE.MeshStandardMaterial({
        map: spot.tex,
        side: THREE.DoubleSide,
        roughness: 0.96,
        alphaTest: 0.35,
      });
      windMaterial(clothMat, rng() * Math.PI * 2, 0.2);
      clothMaterials.push(clothMat);

      const cloth = new THREE.Mesh(new THREE.PlaneGeometry(1.65, 4.7, 10, 24), clothMat);
      cloth.position.set(
        spot.x + normal.x * 0.9,
        spot.y - 2.35,
        spot.z + normal.z * 0.9,
      );
      cloth.quaternion.setFromUnitVectors(zAxis, normal);
      cloth.castShadow = false;
      group.add(cloth);

      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.045, 0.045, 1.3, 6),
        materials.iron,
      );
      pole.position.set(
        spot.x + normal.x * 0.6,
        spot.y + 0.04,
        spot.z + normal.z * 0.6,
      );
      pole.quaternion.setFromUnitVectors(up, normal);
      pole.castShadow = true;
      group.add(pole);

      const finial = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), materials.iron);
      finial.position.set(
        spot.x + normal.x * 1.22,
        spot.y + 0.04,
        spot.z + normal.z * 1.22,
      );
      group.add(finial);

      root.add(group);
    }
  }

  function addBunting(root, rng) {
    const lines = [
      { a: [-29, 12.2, 13.2], b: [29, 12.8, 13.2], sag: 2.3, count: 22 },
      { a: [-29, 12.6, -21.6], b: [29, 12.0, -21.6], sag: 2.5, count: 22 },
      { a: [2.2, 13.6, 21], b: [2.2, 13.1, -26], sag: 2.1, count: 14 },
    ];
    const palette = [0xb23a2f, 0xe3d4b8, 0x427374, 0xc7a052];
    const ropes = [];
    const positions = [];
    const colors = [];
    const tmpColor = new THREE.Color();

    for (const line of lines) {
      const start = new THREE.Vector3(...line.a);
      const end = new THREE.Vector3(...line.b);
      const mid = start.clone().add(end).multiplyScalar(0.5);
      mid.y -= line.sag;
      const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
      ropes.push(new THREE.TubeGeometry(curve, 30, 0.024, 4, false));

      for (let i = 0; i < line.count; i++) {
        const t = (i + 0.5) / line.count;
        const p = curve.getPointAt(t);
        const tangent = curve.getTangentAt(t);
        const len = Math.hypot(tangent.x, tangent.z) || 1;
        const nx = -tangent.z / len;
        const nz = tangent.x / len;
        const halfW = 0.17 + rng() * 0.06;
        const drop = 0.5 + rng() * 0.22;
        const verts = [
          [p.x + nx * halfW, p.y - 0.02, p.z + nz * halfW],
          [p.x - nx * halfW, p.y - 0.02, p.z - nz * halfW],
          [p.x, p.y - drop, p.z],
        ];
        for (const v of verts) positions.push(v[0], v[1], v[2]);
        tmpColor.setHex(palette[(i + Math.floor(rng() * 2)) % palette.length]);
        for (let k = 0; k < 3; k++) colors.push(tmpColor.r, tmpColor.g, tmpColor.b);
      }
    }

    const ropeMesh = new THREE.Mesh(mergeGeometries(ropes), materials.iron);
    root.add(ropeMesh);

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    const flags = new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
        roughness: 0.95,
      }),
    );
    root.add(flags);
  }

  function addMarket(root, rng) {
    const stalls = [
      { x: 13.5, z: 7.5, rot: -0.38 },
      { x: -16.0, z: 9.5, rot: 0.52 },
      { x: 20.0, z: -18.5, rot: 2.5 },
      { x: -8.6, z: 13.4, rot: 0.12 },
      { x: 17.4, z: 1.2, rot: -1.15 },
    ];
    const awningMaps = [textures.awning, textures.awningBlue, textures.awningGreen];
    for (let s = 0; s < stalls.length; s++) {
      const stall = stalls[s];
      blockCircle(stall.x, stall.z, 2.35);
      const g = new THREE.Group();
      g.position.set(stall.x, 0, stall.z);
      g.rotation.y = stall.rot;
      root.add(g);

      for (const sx of [-1.8, 1.8]) {
        for (const sz of [-1.2, 1.2]) {
          const post = new THREE.Mesh(
            new THREE.CylinderGeometry(0.06, 0.07, 2.6, 6),
            materials.wood,
          );
          post.position.set(sx, 1.3, sz);
          post.castShadow = true;
          g.add(post);
        }
      }

      const awningMat = new THREE.MeshStandardMaterial({
        map: awningMaps[s % awningMaps.length],
        side: THREE.DoubleSide,
        roughness: 0.94,
      });
      windMaterial(awningMat, rng() * Math.PI * 2, 0.045);
      clothMaterials.push(awningMat);

      const awningGeo = new THREE.PlaneGeometry(4.3, 3.0, 12, 6);
      awningGeo.rotateX(-Math.PI / 2);
      const pos = awningGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i);
        const pz = pos.getZ(i);
        const sag = Math.sin(((px + 2.15) / 4.3) * Math.PI) * Math.sin(((pz + 1.5) / 3.0) * Math.PI);
        pos.setY(i, pos.getY(i) - sag * 0.18);
      }
      awningGeo.computeVertexNormals();
      const awning = new THREE.Mesh(awningGeo, awningMat);
      awning.position.y = 2.62;
      awning.rotation.z = -0.05;
      awning.castShadow = true;
      awning.receiveShadow = true;
      g.add(awning);

      const counter = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.14, 1.5), materials.wood);
      counter.position.set(0, 0.98, 0);
      counter.castShadow = true;
      counter.receiveShadow = true;
      g.add(counter);

      const skirt = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.9, 0.08), materials.wood);
      skirt.position.set(0, 0.5, 0.74);
      skirt.castShadow = true;
      g.add(skirt);

      const crateSpecs = [
        [-1.1, 1.2, 0.15, 0.8, 0.5, 0.6],
        [0.1, 1.22, -0.1, 0.7, 0.45, 0.55],
        [1.15, 1.18, 0.2, 0.65, 0.4, 0.5],
        [-0.7, 0.32, 1.25, 0.9, 0.6, 0.7],
        [0.9, 0.3, 1.2, 0.8, 0.5, 0.6],
      ];
      for (const [cx, cy, cz, sx, sy, sz] of crateSpecs) {
        const crate = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), materials.wood);
        crate.position.set(cx, cy, cz);
        crate.rotation.y = (rng() - 0.5) * 0.4;
        crate.castShadow = true;
        crate.receiveShadow = true;
        g.add(crate);
      }

      const fruitGeo = new THREE.IcosahedronGeometry(0.085, 0);
      const fruitMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 });
      const fruit = new THREE.InstancedMesh(fruitGeo, fruitMat, 22);
      const dummy = new THREE.Object3D();
      const fruitColors = [0xd98a2b, 0xc94f35, 0x8fa04a, 0xe0c050, 0x9c3e48];
      for (let i = 0; i < 22; i++) {
        dummy.position.set((rng() - 0.5) * 2.4, 1.2 + rng() * 0.12, (rng() - 0.5) * 0.7);
        dummy.rotation.set(rng() * 3, rng() * 3, rng() * 3);
        dummy.updateMatrix();
        fruit.setMatrixAt(i, dummy.matrix);
        fruit.setColorAt(i, new THREE.Color(pick(rng, fruitColors)));
      }
      fruit.instanceMatrix.needsUpdate = true;
      fruit.instanceColor.needsUpdate = true;
      fruit.castShadow = true;
      g.add(fruit);
    }
  }

  function addStreetClutter(root, rng) {
    const barrels = [
      [17.0, 4.1, 0.4],
      [17.9, 5.2, 1.3],
      [-19.0, 12.4, 0.8],
      [-19.8, 11.3, 2.1],
    ];
    for (const [x, z, rot] of barrels) {
      blockCircle(x, z, 0.62);
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.rotation.y = rot;
      root.add(g);

      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.38, 1.05, 14), materials.wood);
      body.position.y = 0.53;
      body.castShadow = true;
      body.receiveShadow = true;
      g.add(body);

      for (const y of [0.26, 0.81]) {
        const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.032, 6, 18), materials.iron);
        hoop.rotation.x = Math.PI / 2;
        hoop.position.y = y;
        hoop.castShadow = true;
        g.add(hoop);
      }

      const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.06, 14), materials.wood);
      lid.position.y = 1.06;
      g.add(lid);
    }

    const carts = [
      [21.0, 16.2, 2.3],
      [-23.4, -13.0, 0.7],
    ];
    for (const [x, z, rot] of carts) {
      blockCircle(x, z, 1.9);
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.rotation.y = rot;
      root.add(g);

      const bed = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.16, 1.5), materials.wood);
      bed.position.y = 0.92;
      bed.castShadow = true;
      bed.receiveShadow = true;
      g.add(bed);

      for (const side of [-1, 1]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.34, 0.09), materials.wood);
        rail.position.set(0, 1.12, side * 0.72);
        rail.castShadow = true;
        g.add(rail);
        const shaft = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.09, 0.09), materials.wood);
        shaft.position.set(2.05, 0.72, side * 0.45);
        shaft.rotation.z = -0.1;
        g.add(shaft);
      }
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.34, 1.44), materials.wood);
      back.position.set(-1.45, 1.12, 0);
      g.add(back);

      for (const side of [-1, 1]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.12, 14), materials.wood);
        wheel.rotation.x = Math.PI / 2;
        wheel.position.set(0.55, 0.62, side * 0.83);
        wheel.castShadow = true;
        g.add(wheel);
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.16, 8), materials.iron);
        hub.rotation.x = Math.PI / 2;
        hub.position.set(0.55, 0.62, side * 0.84);
        g.add(hub);
      }

      const load = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.55, 1.0), materials.wood);
      load.position.set(0.4, 1.3, 0);
      load.rotation.y = (rng() - 0.5) * 0.3;
      load.castShadow = true;
      g.add(load);
    }
  }

  function addFountain(root) {
    blockCircle(-8, -10, 5.0);
    const g = new THREE.Group();
    g.position.set(-8, 0, -10);
    root.add(g);

    const basin = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.7, 0.85, 8), materials.stone);
    basin.position.y = 0.42;
    basin.castShadow = true;
    basin.receiveShadow = true;
    g.add(basin);

    const rim = new THREE.Mesh(new THREE.CylinderGeometry(4.78, 4.78, 0.24, 8), materials.trim);
    rim.position.y = 0.9;
    rim.castShadow = true;
    rim.receiveShadow = true;
    g.add(rim);

    const water = new THREE.Mesh(new THREE.CylinderGeometry(4.3, 4.3, 0.06, 32), materials.water);
    water.position.y = 0.82;
    g.add(water);

    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.58, 2.05, 8), materials.darkStone);
    column.position.y = 1.75;
    column.castShadow = true;
    g.add(column);

    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 0.34, 0.42, 8), materials.stone);
    bowl.position.y = 2.65;
    bowl.castShadow = true;
    g.add(bowl);

    const bowlWater = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 0.05, 24), materials.water);
    bowlWater.position.y = 2.82;
    g.add(bowlWater);

    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), materials.darkStone);
    finial.position.y = 3.0;
    g.add(finial);
  }

  function addPiazzaLife(root, rng) {
    const wood = [];
    const iron = [];
    const stone = [];
    const terracotta = [];
    const foliage = [];
    const canopy = [];
    const lampGlass = [];

    const canopyMat = new THREE.MeshStandardMaterial({
      map: textures.awningBlue,
      color: 0xf1e3c9,
      roughness: 0.94,
      side: THREE.DoubleSide,
    });
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0x26170c,
      emissive: 0xffa45e,
      emissiveIntensity: 1.9,
      roughness: 0.45,
    });

    const box = (list, w, h, d, x, y, z, m) => {
      const geo = new THREE.BoxGeometry(w, h, d);
      geo.translate(x, y, z);
      if (m) geo.applyMatrix4(m);
      list.push(geo);
    };
    const cyl = (list, rTop, rBottom, h, x, y, z, seg, m) => {
      const geo = new THREE.CylinderGeometry(rTop, rBottom, h, seg);
      geo.translate(x, y, z);
      if (m) geo.applyMatrix4(m);
      list.push(geo);
    };

    const cafes = [
      { x: -21.5, z: -2.4, rot: 0.32 },
      { x: 22.6, z: -7.2, rot: -0.52 },
    ];

    for (const cafe of cafes) {
      blockCircle(cafe.x, cafe.z, 2.75);
      const cafeMatrix = new THREE.Matrix4().compose(
        new THREE.Vector3(cafe.x, 0, cafe.z),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), cafe.rot),
        new THREE.Vector3(1, 1, 1),
      );

      const tables = [
        [-1.18, 0.22],
        [1.18, -0.18],
      ];

      for (const [tx, tz] of tables) {
        cyl(wood, 0.54, 0.54, 0.07, tx, 0.75, tz, 14, cafeMatrix);
        cyl(iron, 0.06, 0.09, 0.7, tx, 0.37, tz, 8, cafeMatrix);
        cyl(iron, 0.32, 0.36, 0.05, tx, 0.025, tz, 12, cafeMatrix);

        for (const angle of [0.35, 2.9]) {
          const a = angle;
          const cx = tx + Math.cos(a) * 0.96;
          const cz = tz + Math.sin(a) * 0.96;
          const rot = Math.PI / 2 - a;
          const chairMatrix = cafeMatrix.clone().multiply(
            new THREE.Matrix4().compose(
              new THREE.Vector3(cx, 0, cz),
              new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot),
              new THREE.Vector3(1, 1, 1),
            ),
          );
          box(wood, 0.44, 0.06, 0.42, 0, 0.45, 0, chairMatrix);
          box(wood, 0.44, 0.48, 0.06, 0, 0.7, 0.18, chairMatrix);
          for (const sx of [-1, 1]) {
            for (const sz of [-1, 1]) {
              box(iron, 0.04, 0.44, 0.04, sx * 0.17, 0.22, sz * 0.16, chairMatrix);
            }
          }
        }
      }

      // One broad parasol shades the whole little table group.
      cyl(iron, 0.045, 0.055, 2.4, 0, 1.2, 0.02, 7, cafeMatrix);
      const shade = new THREE.ConeGeometry(1.95, 0.55, 9, 1, true);
      shade.translate(0, 2.56, 0.02);
      shade.applyMatrix4(cafeMatrix);
      canopy.push(shade);
      box(iron, 0.1, 0.12, 0.1, 0, 2.86, 0.02, cafeMatrix);

      for (const [sx, sz] of [[-2.25, -1.35], [2.25, 1.3]]) {
        cyl(terracotta, 0.27, 0.2, 0.42, sx, 0.21, sz, 8, cafeMatrix);
        const bush = new THREE.IcosahedronGeometry(0.36, 0);
        bush.scale(1, 1.1, 1);
        bush.translate(sx, 0.7, sz);
        bush.applyMatrix4(cafeMatrix);
        foliage.push(bush);
      }
    }

    // Stone benches facing the fountain.
    const benches = [0.85, 2.7, 4.65];
    for (const a of benches) {
      const bx = -8 + Math.cos(a) * 7.25;
      const bz = -10 + Math.sin(a) * 7.25;
      const rot = Math.PI / 2 - a;
      blockCircle(bx, bz, 1.2);
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(bx, 0, bz),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot),
        new THREE.Vector3(1, 1, 1),
      );
      box(stone, 2.2, 0.14, 0.58, 0, 0.46, 0, m);
      box(stone, 2.2, 0.48, 0.11, 0, 0.73, 0.26, m);
      for (const sx of [-1, 1]) {
        box(iron, 0.11, 0.4, 0.46, sx * 0.88, 0.2, 0, m);
      }
    }

    // Warm standing lamps at the corners of the square.
    const lamps = [
      [-26.5, 16.5],
      [26.5, 16.5],
      [-26.5, -26.0],
      [26.5, -26.0],
    ];
    for (const [x, z] of lamps) {
      blockCircle(x, z, 0.34);
      cyl(stone, 0.3, 0.36, 0.32, x, 0.16, z, 8);
      cyl(iron, 0.055, 0.085, 3.35, x, 1.85, z, 7);
      box(iron, 0.34, 0.05, 0.34, x, 3.55, z);
      box(lampGlass, 0.27, 0.38, 0.27, x, 3.77, z);
      box(iron, 0.38, 0.06, 0.38, x, 3.99, z);
      const cap = new THREE.ConeGeometry(0.26, 0.3, 4);
      cap.rotateY(Math.PI / 4);
      cap.translate(x, 4.14, z);
      iron.push(cap);
    }

    const merged = (geos, material, name, cast = false) => {
      if (!geos.length) return;
      const mesh = new THREE.Mesh(mergeGeometries(geos, false), material);
      mesh.name = name;
      mesh.castShadow = cast;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      root.add(mesh);
    };

    merged(wood, materials.wood, 'piazza-cafe-wood', true);
    merged(iron, materials.iron, 'piazza-cafe-iron', true);
    merged(stone, materials.stone, 'piazza-benches', true);
    merged(terracotta, materials.terracotta, 'piazza-planters', true);
    merged(foliage, materials.foliageLight, 'piazza-planters-foliage', true);
    merged(canopy, canopyMat, 'piazza-parasols', true);
    merged(lampGlass, lampMat, 'piazza-lamps', false);
  }

  function addTrees(root, rng) {
    const spots = [
      [-24, 14, 1.15],
      [25, 15, 1.0],
      [-25.5, -23.5, 1.25],
      [25.5, -24.5, 1.1],
      [-16.6, -51, 1.35],
      [16.6, -49.5, 1.2],
      [-33, -52, 1.5],
      [34, -49, 1.3],
      [34, -12.5, 0.9],
      [-33.5, 16.5, 0.95],
    ];
    for (const [x, z, scale] of spots) {
      blockCircle(x, z, 0.65 * scale);
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.scale.setScalar(scale);
      root.add(g);

      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.3, 2.4, 6), materials.trunk);
      trunk.position.y = 1.2;
      trunk.castShadow = true;
      g.add(trunk);

      const layers = [
        [1.25, 4.8, 3.1],
        [0.98, 3.9, 5.5],
        [0.68, 2.9, 7.8],
      ];
      for (let i = 0; i < layers.length; i++) {
        const [radius, height, y] = layers[i];
        const foliage = new THREE.Mesh(
          new THREE.ConeGeometry(radius, height, 8),
          i % 2 ? materials.foliage : materials.foliageLight,
        );
        foliage.position.y = y;
        foliage.castShadow = true;
        foliage.receiveShadow = true;
        g.add(foliage);
      }
    }
  }

  function addRooftopPots(root, rng) {
    const spots = [
      [-40.5, 9.85, 20.4],
      [-16.3, 12.85, 18.4],
      [4.9, 11.15, 19.3],
      [29.3, 13.0, 15.6],
      [30.2, 16.5, -8.2],
    ];
    for (const [x, y, z] of spots) {
      const g = new THREE.Group();
      g.position.set(x, y, z);
      root.add(g);

      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.26, 0.55, 8), materials.terracotta);
      pot.position.y = 0.27;
      pot.castShadow = true;
      g.add(pot);

      const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 0), materials.foliageLight);
      bush.position.y = 0.9;
      bush.scale.set(1, 0.8, 1);
      bush.castShadow = true;
      g.add(bush);

      for (let i = 0; i < 4; i++) {
        const lemon = new THREE.Mesh(new THREE.SphereGeometry(0.075, 6, 5), materials.gold);
        const a = rng() * Math.PI * 2;
        lemon.position.set(Math.cos(a) * 0.4, 0.78 + rng() * 0.25, Math.sin(a) * 0.4);
        g.add(lemon);
      }
    }
  }

  function addViewpoint(root) {
    // A timber ladder on the south face of the north-row palazzo, with a small
    // gold marker catching the light. Pressing E at its foot climbs to a roof
    // viewpoint over the piazza.
    const ladderX = 12.2;
    const ladderZ = 19.36;
    const parts = [];
    for (const side of [-1, 1]) {
      const rail = new THREE.BoxGeometry(0.075, 11.3, 0.075);
      rail.translate(side * 0.33, 5.65, 0);
      parts.push(rail);
    }
    for (let y = 0.35; y < 11.1; y += 0.46) {
      const rung = new THREE.BoxGeometry(0.72, 0.055, 0.055);
      rung.translate(0, y, 0);
      parts.push(rung);
    }
    const ladder = new THREE.Mesh(mergeGeometries(parts), materials.wood);
    ladder.position.set(ladderX, 0, ladderZ);
    ladder.castShadow = true;
    ladder.receiveShadow = true;
    root.add(ladder);

    // A bracketed lantern warms the shadowed north wall and makes the climb
    // readable from the piazza.
    const lantern = new THREE.Group();
    lantern.position.set(ladderX - 1.05, 2.95, ladderZ - 0.02);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, 0.72), materials.iron);
    arm.position.set(0, 0.55, 0.0);
    arm.castShadow = true;
    lantern.add(arm);
    const hook = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.32, 0.05), materials.iron);
    hook.position.set(0, 0.38, -0.32);
    lantern.add(hook);
    const cage = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 0.4, 0.3),
      new THREE.MeshStandardMaterial({
        color: 0x1a120c,
        emissive: 0xffa45e,
        emissiveIntensity: 1.05,
        roughness: 0.45,
      }),
    );
    cage.position.set(0, 0.05, -0.32);
    lantern.add(cage);
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.46, 0.045), materials.iron);
      rail.position.set(side * 0.17, 0.05, -0.32);
      lantern.add(rail);
      const sideRail = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.045, 0.045), materials.iron);
      sideRail.position.set(0, 0.05, -0.32 + side * 0.17);
      lantern.add(sideRail);
    }
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.2, 4), materials.iron);
    cap.position.set(0, 0.34, -0.32);
    cap.rotation.y = Math.PI / 4;
    lantern.add(cap);
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.06, 0.34), materials.iron);
    base.position.set(0, -0.18, -0.32);
    lantern.add(base);

    const lampLight = new THREE.PointLight(0xffb168, 3.4, 8, 2);
    lampLight.position.set(0, 0.1, -0.32);
    lantern.add(lampLight);

    const lampHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: textures.glow,
        color: 0xffbd7a,
        transparent: true,
        opacity: 0.18,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    lampHalo.scale.setScalar(1.15);
    lampHalo.position.set(0, 0.05, -0.32);
    lantern.add(lampHalo);
    root.add(lantern);

    const marker = new THREE.Group();
    marker.position.set(ladderX, 13.1, 19.22);

    const haloMat = new THREE.SpriteMaterial({
      map: textures.glow,
      color: 0xf0c987,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const halo = new THREE.Sprite(haloMat);
    halo.scale.setScalar(2.3);
    marker.add(halo);

    const diamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), materials.gold);
    marker.add(diamond);
    root.add(marker);

    updaters.push((t) => {
      marker.position.y = 13.1 + Math.sin(t * 1.15) * 0.14;
      diamond.rotation.y = t * 0.9;
      diamond.rotation.x = Math.sin(t * 0.6) * 0.22;
      haloMat.opacity = 0.3 + Math.sin(t * 1.5) * 0.1;
    });

    viewpoints.push({
      base: { x: ladderX, z: 18.72 },
      ridge: { x: 7, y: 15.95, z: 25.9 },
      lookAt: { x: 0, y: 30, z: -84 },
    });
  }

  function addFigure(root) {
    const g = new THREE.Group();
    g.position.set(-12, 13.94, -33.2);
    g.rotation.y = -0.3;
    g.scale.setScalar(1.35);
    root.add(g);

    const cloak = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.55, 10, 1, true), materials.cloak);
    cloak.position.y = 0.78;
    cloak.castShadow = true;
    g.add(cloak);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.55, 0.32), materials.cloakLight);
    torso.position.y = 1.3;
    torso.castShadow = true;
    g.add(torso);

    const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 6), materials.cloakLight);
    shoulders.scale.set(1.15, 0.7, 0.9);
    shoulders.position.y = 1.5;
    shoulders.castShadow = true;
    g.add(shoulders);

    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), materials.cloak);
    hood.scale.set(1, 1.08, 1.18);
    hood.position.set(0, 1.67, 0.02);
    hood.castShadow = true;
    g.add(hood);

    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.3, 6), materials.cloak);
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, 1.64, 0.23);
    g.add(beak);

    const face = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), materials.windowPane);
    face.scale.set(1, 1.1, 0.5);
    face.position.set(0, 1.66, 0.12);
    g.add(face);

    const sash = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.1, 0.36), materials.sash);
    sash.position.y = 1.05;
    g.add(sash);

    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.85, 0.18), materials.cloak);
      leg.position.set(side * 0.14, 0.42, 0);
      leg.castShadow = true;
      g.add(leg);
    }

    const sword = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.2, 0.05), materials.iron);
    sword.position.set(0.22, 1.1, -0.2);
    sword.rotation.z = 0.55;
    g.add(sword);

    const capeMat = new THREE.MeshStandardMaterial({
      color: 0x2b2721,
      side: THREE.DoubleSide,
      roughness: 0.95,
    });
    windMaterial(capeMat, 1.4, 0.09);
    clothMaterials.push(capeMat);

    const cape = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 1.25, 8, 16), capeMat);
    cape.position.set(0, 0.95, -0.22);
    g.add(cape);
  }

  function addCrowd(root, rng) {
    const WORKERS = 30;

    // A readable little human silhouette: coat, torso, arms, legs and a head.
    const parts = [];
    const coat = new THREE.CylinderGeometry(0.23, 0.31, 0.7, 6);
    coat.translate(0, 0.82, 0);
    parts.push(coat);
    const torso = new THREE.BoxGeometry(0.38, 0.42, 0.23);
    torso.translate(0, 1.26, 0);
    parts.push(torso);
    for (const side of [-1, 1]) {
      const arm = new THREE.BoxGeometry(0.08, 0.5, 0.1);
      arm.rotateZ(side * 0.1);
      arm.translate(side * 0.245, 1.22, 0);
      parts.push(arm);
      const leg = new THREE.CylinderGeometry(0.052, 0.05, 0.6, 5);
      leg.translate(side * 0.09, 0.3, 0);
      parts.push(leg);
    }
    // A felt cap gives each silhouette a readable head-shape at a distance.
    const brim = new THREE.CylinderGeometry(0.255, 0.255, 0.035, 8);
    brim.translate(0, 1.715, 0);
    parts.push(brim);
    const crown = new THREE.CylinderGeometry(0.13, 0.17, 0.17, 6);
    crown.translate(0, 1.795, 0);
    parts.push(crown);
    const bodyGeo = mergeGeometries(parts);
    const headGeo = new THREE.IcosahedronGeometry(0.135, 0);
    headGeo.translate(0, 1.62, 0);

    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.97 });
    const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94 });
    const bodies = new THREE.InstancedMesh(bodyGeo, bodyMat, WORKERS);
    const heads = new THREE.InstancedMesh(headGeo, headMat, WORKERS);
    bodies.castShadow = true;
    heads.castShadow = true;
    bodies.frustumCulled = false;
    heads.frustumCulled = false;
    bodies.receiveShadow = false;
    heads.receiveShadow = false;
    root.add(bodies, heads);

    const robes = [
      0x5e3f35, 0x3a4856, 0x675a3c, 0x3f4a38, 0x574249,
      0x2f2c28, 0x8a7a5d, 0x5e4232, 0x4a3c33, 0x6b5c43,
    ];
    const skins = [0xb5845f, 0x9c6e4b, 0xc28e66, 0x8a5f40, 0xb98a66];

    // Idle groups scattered around the piazza, away from the fountain and stalls.
    const idle = [
      [-14, -7], [-17, -13], [-20, -4.5], [2.5, -6], [5, -9],
      [7.5, -6.5], [12, -7], [16, -4.5], [19, -9], [6, -15],
      [-2, -17], [10, -19], [15, -1], [21, -15],
      // A few neighbours in the lanes south of the piazza and on the
      // cathedral approach, so the new districts do not feel abandoned.
      [-12.5, 62.0], [12.2, 60.9], [-9.5, 87.8], [9.8, 89.2],
      [-5.5, -44.5], [5.5, -44.2],
    ];

    const dummy = new THREE.Object3D();
    let index = 0;

    for (const [x, z] of idle) {
      const s = 0.94 + rng() * 0.1;
      dummy.position.set(x, 0, z);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      bodies.setMatrixAt(index, dummy.matrix);
      heads.setMatrixAt(index, dummy.matrix);
      bodies.setColorAt(index, new THREE.Color(pick(rng, robes)));
      heads.setColorAt(index, new THREE.Color(pick(rng, skins)));
      index++;
    }

    // A handful of walkers give the piazza a slow pulse.
    const walkers = [
      { x: -22, z: -18, ax: 1, az: 0, range: 9, speed: 0.15, phase: rng() * 6.28 },
      { x: 16, z: -17, ax: -1, az: 0, range: 7, speed: 0.12, phase: rng() * 6.28 },
      { x: 20, z: -2, ax: 0, az: -1, range: 6, speed: 0.17, phase: rng() * 6.28 },
      { x: -18, z: 0, ax: 0, az: -1, range: 6, speed: 0.13, phase: rng() * 6.28 },
      { x: 8, z: 2, ax: -1, az: 0, range: 6, speed: 0.16, phase: rng() * 6.28 },
      { x: 3, z: -22, ax: 1, az: 0, range: 8, speed: 0.11, phase: rng() * 6.28 },
      { x: -6, z: 61.5, ax: 1, az: 0, range: 6.5, speed: 0.14, phase: rng() * 6.28 },
      { x: 7, z: 88.5, ax: -1, az: 0, range: 6, speed: 0.12, phase: rng() * 6.28 },
      { x: -15.5, z: 72, ax: 0, az: 1, range: 5, speed: 0.11, phase: rng() * 6.28 },
      { x: 15.5, z: 96, ax: 0, az: -1, range: 4, speed: 0.13, phase: rng() * 6.28 },
    ];

    const walkerData = [];
    for (const w of walkers) {
      const s = 0.94 + rng() * 0.1;
      bodies.setColorAt(index, new THREE.Color(pick(rng, robes)));
      heads.setColorAt(index, new THREE.Color(pick(rng, skins)));
      walkerData.push({ ...w, index, scale: s });
      index++;
    }

    bodies.instanceColor.needsUpdate = true;
    heads.instanceColor.needsUpdate = true;

    const place = (w, t) => {
      const swing = Math.sin(t * w.speed + w.phase);
      const dir = Math.cos(t * w.speed + w.phase);
      dummy.position.set(w.x + w.ax * swing * w.range, 0, w.z + w.az * swing * w.range);
      dummy.rotation.set(0, Math.atan2(w.ax * dir, w.az * dir), 0);
      dummy.scale.setScalar(w.scale);
      dummy.updateMatrix();
      bodies.setMatrixAt(w.index, dummy.matrix);
      heads.setMatrixAt(w.index, dummy.matrix);
    };

    for (const w of walkerData) place(w, 0);
    bodies.instanceMatrix.needsUpdate = true;
    heads.instanceMatrix.needsUpdate = true;

    return (t) => {
      for (const w of walkerData) place(w, t);
      bodies.instanceMatrix.needsUpdate = true;
      heads.instanceMatrix.needsUpdate = true;
    };
  }

  function addBirds(root, rng) {
    const birds = [];
    const center = new THREE.Vector3(0, 0, -46);

    const leftGeo = new THREE.PlaneGeometry(1.35, 0.42, 1, 1);
    leftGeo.rotateX(-Math.PI / 2);
    leftGeo.translate(-0.68, 0, 0);
    const rightGeo = leftGeo.clone();
    rightGeo.scale(-1, 1, 1);

    for (let i = 0; i < 13; i++) {
      const g = new THREE.Group();
      const left = new THREE.Mesh(leftGeo, materials.bird);
      const right = new THREE.Mesh(rightGeo, materials.bird);
      g.add(left, right);

      const body = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.6, 5), materials.bird);
      body.rotation.x = Math.PI / 2;
      g.add(body);

      const bird = {
        group: g,
        left,
        right,
        radius: 16 + rng() * 26,
        height: 27 + rng() * 14,
        speed: 0.035 + rng() * 0.065,
        phase: rng() * Math.PI * 2,
        flap: 6 + rng() * 4,
      };
      birds.push(bird);
      root.add(g);
    }

    return (t) => {
      for (const bird of birds) {
        const a = bird.phase + t * bird.speed;
        const y = bird.height + Math.sin(t * 0.6 + bird.phase) * 1.4;
        bird.group.position.set(
          center.x + Math.cos(a) * bird.radius,
          y,
          center.z + Math.sin(a) * bird.radius,
        );
        bird.group.rotation.y = -a;
        bird.group.rotation.z = Math.sin(t * 0.4 + bird.phase) * 0.16;

        const flap = Math.sin(t * bird.flap + bird.phase) * 0.6;
        bird.left.rotation.z = 0.25 + flap;
        bird.right.rotation.z = -0.25 - flap;
      }
    };
  }

  function addDust(root, rng) {
    const count = 240;
    const positions = new Float32Array(count * 3);
    const data = [];
    for (let i = 0; i < count; i++) {
      const x = (rng() - 0.5) * 76;
      const y = 0.5 + rng() * 27;
      const z = -34 + rng() * 58;
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      data.push({
        speed: 0.08 + rng() * 0.22,
        sway: 0.2 + rng() * 0.7,
        phase: rng() * Math.PI * 2,
        x,
        z,
      });
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.PointsMaterial({
      map: textures.glow,
      color: 0xffe4b8,
      size: 0.14,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    root.add(points);

    return (t, dt) => {
      const pos = geometry.attributes.position;
      for (let i = 0; i < count; i++) {
        const d = data[i];
        let y = pos.getY(i) + d.speed * dt;
        if (y > 29) y = 0.4;
        pos.setY(i, y);
        pos.setX(i, d.x + Math.sin(t * 0.3 + d.phase) * d.sway);
        pos.setZ(i, d.z + Math.cos(t * 0.24 + d.phase) * d.sway * 0.7);
      }
      pos.needsUpdate = true;
    };
  }

  return {
    viewpoints,
    update(t, dt) {
      for (const material of clothMaterials) {
        const shader = material.userData.shader;
        if (shader) shader.uniforms.uTime.value = t;
      }
      for (const update of updaters) update(t, dt);
    },
  };
}

/**
 * Injects a lightweight wind displacement into any standard material.
 * The top edge (uv.y = 1) stays pinned, the hem sways.
 */
function windMaterial(material, phase, amplitude) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = { value: 0 };
    shader.uniforms.uPhase = { value: phase };
    shader.uniforms.uAmp = { value: amplitude };
    shader.vertexShader =
      'uniform float uTime;\nuniform float uPhase;\nuniform float uAmp;\n' +
      shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      float hang = 1.0 - uv.y;
      float waveA = sin(uTime * 1.6 + uPhase + uv.y * 3.4 + uv.x * 1.4);
      float waveB = sin(uTime * 2.7 + uPhase * 1.7 + uv.x * 5.0);
      transformed.z += (waveA * 0.55 + waveB * 0.18) * uAmp * hang;
      transformed.x += waveB * 0.18 * uAmp * hang;
      `,
    );
    material.userData.shader = shader;
  };
  material.customProgramCacheKey = () => 'wind-cloth';
  return material;
}
