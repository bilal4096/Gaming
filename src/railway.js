import * as THREE from 'three';
import { mergeSafe, makeGableRoof, makeHipRoof } from './geometry.js';
import { mulberry32, clamp } from './util.js';
import {
  RIVER_GEO,
  RAILWAY_BRIDGES,
  RAILWAY_LOOP_WAYPOINTS,
  RAILWAY_STATIONS,
  STATION_PLATFORM,
  TRAIN_SEATS,
  TRAIN_TOUR_STOPS,
  computeTrackBaseY,
  computeStationLayout,
  getTrainTourStopAtProgress,
} from './railwayRules.js';

export { RAILWAY_STATIONS, RAILWAY_BRIDGES, RAILWAY_LOOP_WAYPOINTS, TRAIN_SEATS, TRAIN_TOUR_STOPS, computeStationLayout };

/**
 * Arno Valley Railway:
 * Continuous narrow-gauge railway loop around Crestfall with crushed-stone ballast,
 * instanced timber sleepers, dual iron rails, two dedicated River Arno railway bridges
 * (West Timber Trestle & East Stone-and-Iron Viaduct), five composite architectural
 * stations with walkable stepped platforms and signature landmarks, and an articulated
 * 3-car Crestfall Express steam train (+Z forward) the player can board and ride.
 */
export function buildRailway(world, materials, textures, colliders, relics, activities) {
  const rng = mulberry32(0x1889);
  const root = new THREE.Group();
  root.name = 'arnovalley-railway';
  world.add(root);

  const isSoftwareGl = !!materials.isSoftwareGl;

  // Two-pass spline so bridge spans & ramps achieve exact elevation without undersampling dips
  const xzWaypoints = RAILWAY_LOOP_WAYPOINTS.map(([x, z]) => new THREE.Vector3(x, 0, z));
  const xzCurve = new THREE.CatmullRomCurve3(xzWaypoints, true, 'centripetal', 0.25);
  xzCurve.arcLengthDivisions = 1200;

  const elevatedSamples = [];
  const elevCount = 260;
  for (let i = 0; i < elevCount; i++) {
    const p = xzCurve.getPointAt(i / elevCount);
    elevatedSamples.push(new THREE.Vector3(p.x, computeTrackBaseY(p.x, p.z), p.z));
  }
  const curve = new THREE.CatmullRomCurve3(elevatedSamples, true, 'centripetal', 0.18);
  curve.arcLengthDivisions = 1600;
  const totalTrackLen = curve.getLength();

  // Palette-matched materials for track, trim, coachwork & signs
  const ballastMat = new THREE.MeshStandardMaterial({
    map: textures.rock,
    normalMap: textures.rockNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    color: 0x7b7162,
    roughness: 0.96,
  });
  const sleeperMat = new THREE.MeshStandardMaterial({
    map: textures.wood,
    normalMap: textures.woodNormal,
    color: 0x4f3926,
    roughness: 0.92,
  });
  const railMat = new THREE.MeshStandardMaterial({
    color: 0x3b3d42,
    metalness: 0.86,
    roughness: 0.34,
    envMapIntensity: 1.4,
  });
  const burgundyMat = new THREE.MeshStandardMaterial({
    map: textures.wood,
    normalMap: textures.woodNormal,
    color: 0x6b201b,
    roughness: 0.62,
    metalness: 0.08,
  });
  const forestCoachMat = new THREE.MeshStandardMaterial({
    map: textures.wood,
    normalMap: textures.woodNormal,
    color: 0x264430,
    roughness: 0.58,
    metalness: 0.08,
  });
  const smokeboxMat = new THREE.MeshStandardMaterial({
    color: 0x1d1e20,
    metalness: 0.78,
    roughness: 0.48,
  });
  const timberBeamMat = new THREE.MeshStandardMaterial({
    map: textures.wood,
    normalMap: textures.woodNormal,
    color: 0x6f5135,
    roughness: 0.88,
  });

  buildBallastAndRails(root, curve, ballastMat, sleeperMat, railMat);
  buildRailwayBridges(root, materials, timberBeamMat);
  buildRoadLevelCrossings(root, curve, timberBeamMat, materials);

  const animatedClocks = [];
  const animatedSemaphores = [];
  const stationMetaList = [];
  let chronographParts = null;

  for (const st of RAILWAY_STATIONS) {
    const built = buildStationArchitecture(root, st, materials, textures, timberBeamMat, burgundyMat, colliders, relics, activities, isSoftwareGl);
    stationMetaList.push(built.meta);
    if (built.clockHands) animatedClocks.push(built.clockHands);
    if (built.semaphoreArm) animatedSemaphores.push({ pos: new THREE.Vector3(st.x, 0, st.z), arm: built.semaphoreArm });
    if (built.chronograph) chronographParts = built.chronograph;
  }

  // Articulated 3-Car Crestfall Express (+Z forward in local space)
  const train = buildCrestfallExpress(root, materials, textures, timberBeamMat, burgundyMat, forestCoachMat, smokeboxMat, isSoftwareGl);

  let trainProgress = 0.015;
  let speedMultiplier = 1.0;
  let boardPauseTimer = 0;

  // Scratch vectors & matrices — zero per-frame allocations in update()
  const _posLoco = new THREE.Vector3();
  const _tanLoco = new THREE.Vector3();
  const _posCoach = new THREE.Vector3();
  const _tanCoach = new THREE.Vector3();
  const _posFlat = new THREE.Vector3();
  const _tanFlat = new THREE.Vector3();
  const _lookTarget = new THREE.Vector3();
  const _deckWorld = new THREE.Vector3();
  const _seatBaseWorld = new THREE.Vector3();
  const _worldQuat = new THREE.Quaternion();
  const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

  const COACH_ARC_OFFSET = 6.0 / totalTrackLen;
  const FLAT_ARC_OFFSET = 11.4 / totalTrackLen;
  const BASE_SPEED_MPS = 15.5; // ~1 full circuit every ~110s

  const applyTrainPose = (u) => {
    const uLoco = ((u % 1) + 1) % 1;
    const uCoach = ((uLoco - COACH_ARC_OFFSET) % 1 + 1) % 1;
    const uFlat = ((uLoco - FLAT_ARC_OFFSET) % 1 + 1) % 1;

    curve.getPointAt(uLoco, _posLoco);
    curve.getTangentAt(uLoco, _tanLoco).normalize();
    train.locoGroup.position.copy(_posLoco);
    _lookTarget.copy(_posLoco).add(_tanLoco);
    train.locoGroup.lookAt(_lookTarget);

    curve.getPointAt(uCoach, _posCoach);
    curve.getTangentAt(uCoach, _tanCoach).normalize();
    train.coachGroup.position.copy(_posCoach);
    _lookTarget.copy(_posCoach).add(_tanCoach);
    train.coachGroup.lookAt(_lookTarget);

    curve.getPointAt(uFlat, _posFlat);
    curve.getTangentAt(uFlat, _tanFlat).normalize();
    train.flatGroup.position.copy(_posFlat);
    _lookTarget.copy(_posFlat).add(_tanFlat);
    train.flatGroup.lookAt(_lookTarget);
  };

  applyTrainPose(trainProgress);

  return {
    curve,
    stations: stationMetaList,
    locoGroup: train.locoGroup,
    coachGroup: train.coachGroup,
    flatGroup: train.flatGroup,

    setSpeedMultiplier(mult) {
      speedMultiplier = clamp(mult ?? 1, 0, 3);
    },

    getProgress() {
      return trainProgress;
    },

    setProgress(u, pauseSec = 0.25) {
      trainProgress = ((u % 1) + 1) % 1;
      boardPauseTimer = Math.max(0, pauseSec);
      applyTrainPose(trainProgress);
      return trainProgress;
    },

    jumpToTourStop(index) {
      const total = TRAIN_TOUR_STOPS.length;
      const wrapped = ((index % total) + total) % total;
      const stop = TRAIN_TOUR_STOPS[wrapped];
      trainProgress = (stop.atProgress + 0.002) % 1;
      boardPauseTimer = 0.25;
      applyTrainPose(trainProgress);
      return { stop, index: wrapped, total, progress: trainProgress };
    },

    getTourStatus() {
      const info = getTrainTourStopAtProgress(trainProgress);
      return { ...info, progress: trainProgress };
    },

    boardAtStation(stationId) {
      const idx = RAILWAY_STATIONS.findIndex((s) => s.id === stationId);
      const station = idx >= 0 ? RAILWAY_STATIONS[idx] : RAILWAY_STATIONS[0];
      // Find closest spline parameter u to this station so the train always snaps cleanly beside its platform
      let bestU = station.boardProgress ?? 0;
      let bestDistSq = Infinity;
      const samples = 360;
      for (let i = 0; i < samples; i++) {
        const u = i / samples;
        curve.getPointAt(u, _posLoco);
        const dSq = (_posLoco.x - station.x) ** 2 + (_posLoco.z - station.z) ** 2;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestU = u;
        }
      }
      // Position the coach's observation deck aligned right next to the platform center
      trainProgress = ((bestU + COACH_ARC_OFFSET * 0.92) % 1 + 1) % 1;
      boardPauseTimer = 0.65;
      applyTrainPose(trainProgress);
      return station;
    },

    getObservationDeckPose(seatId = 'salon-left') {
      const seat = TRAIN_SEATS.find((s) => s.id === seatId) || TRAIN_SEATS[0];
      train.coachGroup.updateMatrixWorld(true);
      _deckWorld.set(seat.localX, seat.localY, seat.localZ).applyMatrix4(train.coachGroup.matrixWorld);
      const baseLocalY = seat.id === 'veranda' ? 0.78 : 0.6;
      _seatBaseWorld.set(seat.localX, baseLocalY, seat.localZ).applyMatrix4(train.coachGroup.matrixWorld);
      train.coachGroup.getWorldQuaternion(_worldQuat);
      _euler.setFromQuaternion(_worldQuat, 'YXZ');
      return {
        x: _deckWorld.x,
        y: _deckWorld.y,
        z: _deckWorld.z,
        seatY: _seatBaseWorld.y,
        yaw: _euler.y,
        pitch: _euler.x,
        seat,
        progress: trainProgress,
        locoX: train.locoGroup.position.x,
        locoZ: train.locoGroup.position.z,
      };
    },

    getNearestStation(x, z, maxDist = 20) {
      let best = null;
      let bestD = maxDist;
      for (const meta of stationMetaList) {
        const d = Math.hypot(x - meta.station.x, z - meta.station.z);
        if (d < bestD) {
          best = meta;
          bestD = d;
        }
      }
      return best;
    },

    getTracksideAlightPose() {
      // Safe trackside shoulder perpendicular to coach heading
      curve.getPointAt(((trainProgress - COACH_ARC_OFFSET) % 1 + 1) % 1, _posCoach);
      curve.getTangentAt(((trainProgress - COACH_ARC_OFFSET) % 1 + 1) % 1, _tanCoach).normalize();
      const near = this.getNearestStation(_posCoach.x, _posCoach.z, 19);
      if (near) {
        return {
          station: near.station,
          x: near.layout.alightX,
          y: near.layout.deckY,
          z: near.layout.alightZ,
          yaw: near.layout.yaw,
        };
      }
      const nx = -_tanCoach.z;
      const nz = _tanCoach.x;
      return {
        station: null,
        x: _posCoach.x + nx * 2.8,
        y: _posCoach.y,
        z: _posCoach.z + nz * 2.8,
        yaw: Math.atan2(_tanCoach.x, _tanCoach.z),
      };
    },

    getMapPos() {
      const ang = Math.atan2(_tanLoco.x, _tanLoco.z);
      return {
        x: train.locoGroup.position.x,
        z: train.locoGroup.position.z,
        angle: ang,
      };
    },

    update(t, dt = 0.016) {
      const safeDt = Math.min(dt, 0.08);
      if (boardPauseTimer > 0) {
        boardPauseTimer = Math.max(0, boardPauseTimer - safeDt);
      } else {
        const du = (BASE_SPEED_MPS * speedMultiplier * safeDt) / totalTrackLen;
        trainProgress = (trainProgress + du) % 1;
      }

      applyTrainPose(trainProgress);

      // Rotate spoked drive wheels & oscillate coupling rods proportionally to travel speed
      const wheelRot = (trainProgress * totalTrackLen) / 0.48;
      for (const w of train.wheels) w.rotation.x = wheelRot;
      const rodPhase = wheelRot;
      for (const r of train.rods) {
        r.position.y = r.userData.baseY + Math.sin(rodPhase) * 0.14;
        r.position.z = r.userData.baseZ + Math.cos(rodPhase) * 0.14;
      }

      // Billowing smokestack steam puffs
      const stackTopY = 2.98;
      for (let i = 0; i < train.steamPuffs.length; i++) {
        const puff = train.steamPuffs[i];
        const phase = ((t * 0.72 + i * 0.1) % 1);
        puff.position.set(
          Math.sin(t * 2.1 + i) * 0.14 * phase,
          stackTopY + phase * 2.3,
          2.02 - phase * 2.4,
        );
        const s = 0.65 + phase * 1.9;
        puff.scale.setScalar(s);
        puff.material.opacity = Math.max(0, 0.44 * (1 - phase) * (1 - phase * 0.35));
      }

      // Animate station clocks & semaphore clearance blades
      const clockMin = t * 0.25;
      const clockHr = clockMin / 12;
      for (const ch of animatedClocks) {
        ch.minute.rotation.z = -clockMin;
        ch.hour.rotation.z = -clockHr;
      }
      for (const sem of animatedSemaphores) {
        const dist = _posLoco.distanceTo(sem.pos);
        const clear = dist < 44 ? 1 : 0;
        const targetAngle = clear ? -0.68 : 0.08;
        sem.arm.rotation.z += (targetAngle - sem.arm.rotation.z) * Math.min(1, safeDt * 4.5);
      }

      // Chronograph relic float
      if (chronographParts) {
        chronographParts.watch.rotation.y = t * 1.35;
        chronographParts.watch.position.y = 1.24 + Math.sin(t * 2.4) * 0.07;
        chronographParts.halo.position.y = chronographParts.watch.position.y;
      }
    },
  };
}

/* ------------------------------------------------------------------ */
/* Ballast bed, instanced sleepers & continuous dual iron rails       */
/* ------------------------------------------------------------------ */

function buildBallastAndRails(root, curve, ballastMat, sleeperMat, railMat) {
  const segs = 680;
  const pts = [];
  const tangents = [];
  const normals = [];

  for (let i = 0; i <= segs; i++) {
    const u = (i % segs) / segs;
    const p = curve.getPointAt(u);
    const t = curve.getTangentAt(u).normalize();
    const n = new THREE.Vector3(-t.z, 0, t.x).normalize();
    pts.push(p);
    tangents.push(t);
    normals.push(n);
  }

  // Trapezoidal crushed-stone ballast bed ribbon
  const bPos = [];
  const bUv = [];
  const bIdx = [];
  const topHW = 1.05;
  const botHW = 1.56;
  const ringVerts = 4; // 0: L-bot, 1: L-top, 2: R-top, 3: R-bot

  let distAcc = 0;
  for (let i = 0; i <= segs; i++) {
    const p = pts[i];
    const n = normals[i];
    if (i > 0) distAcc += p.distanceTo(pts[i - 1]);

    const yTop = p.y;
    const yBot = Math.max(-0.08, p.y - 0.26);

    const lbX = p.x - n.x * botHW;
    const lbZ = p.z - n.z * botHW;
    const ltX = p.x - n.x * topHW;
    const ltZ = p.z - n.z * topHW;
    const rtX = p.x + n.x * topHW;
    const rtZ = p.z + n.z * topHW;
    const rbX = p.x + n.x * botHW;
    const rbZ = p.z + n.z * botHW;

    bPos.push(
      lbX, yBot, lbZ,
      ltX, yTop, ltZ,
      rtX, yTop, rtZ,
      rbX, yBot, rbZ,
    );
    bUv.push(
      0, distAcc * 0.25,
      0.3, distAcc * 0.25,
      0.7, distAcc * 0.25,
      1, distAcc * 0.25,
    );

    if (i < segs) {
      const a = i * ringVerts;
      const b = (i + 1) * ringVerts;
      // Left sloped face (0-1)
      bIdx.push(a + 0, b + 0, b + 1, a + 0, b + 1, a + 1);
      // Top crown face (1-2)
      bIdx.push(a + 1, b + 1, b + 2, a + 1, b + 2, a + 2);
      // Right sloped face (2-3)
      bIdx.push(a + 2, b + 2, b + 3, a + 2, b + 3, a + 3);
    }
  }

  const ballastGeo = new THREE.BufferGeometry();
  ballastGeo.setAttribute('position', new THREE.Float32BufferAttribute(bPos, 3));
  ballastGeo.setAttribute('uv', new THREE.Float32BufferAttribute(bUv, 2));
  ballastGeo.setIndex(bIdx);
  ballastGeo.computeVertexNormals();
  const ballastMesh = new THREE.Mesh(ballastGeo, ballastMat);
  ballastMesh.receiveShadow = true;
  root.add(ballastMesh);

  // Instanced timber sleepers evenly spaced around loop
  const sleeperCount = 860;
  const sleeperGeo = new THREE.BoxGeometry(1.74, 0.1, 0.24);
  const sleeperInst = new THREE.InstancedMesh(sleeperGeo, sleeperMat, sleeperCount);
  const dummy = new THREE.Object3D();
  const upVec = new THREE.Vector3(0, 1, 0);
  const pS = new THREE.Vector3();
  const tS = new THREE.Vector3();
  const lookS = new THREE.Vector3();

  for (let i = 0; i < sleeperCount; i++) {
    const u = i / sleeperCount;
    curve.getPointAt(u, pS);
    curve.getTangentAt(u, tS).normalize();
    dummy.position.set(pS.x, pS.y + 0.045, pS.z);
    lookS.copy(dummy.position).add(tS);
    dummy.up.copy(upVec);
    dummy.lookAt(lookS);
    dummy.updateMatrix();
    sleeperInst.setMatrixAt(i, dummy.matrix);
  }
  sleeperInst.instanceMatrix.needsUpdate = true;
  sleeperInst.castShadow = false;
  sleeperInst.receiveShadow = true;
  sleeperInst.frustumCulled = false;
  root.add(sleeperInst);

  // Continuous dual steel/iron rails (-0.64 and +0.64 from centerline)
  for (const side of [-0.64, 0.64]) {
    const rPos = [];
    const rIdx = [];
    const hw = 0.052;
    const baseYOff = 0.09;
    const topYOff = 0.21;

    for (let i = 0; i <= segs; i++) {
      const p = pts[i];
      const n = normals[i];
      const cx = p.x + n.x * side;
      const cz = p.z + n.z * side;
      const lx = cx - n.x * hw;
      const lz = cz - n.z * hw;
      const rx = cx + n.x * hw;
      const rz = cz + n.z * hw;

      rPos.push(
        lx, p.y + baseYOff, lz,
        lx, p.y + topYOff, lz,
        rx, p.y + topYOff, rz,
        rx, p.y + baseYOff, rz,
      );

      if (i < segs) {
        const a = i * 4;
        const b = (i + 1) * 4;
        rIdx.push(a + 0, b + 0, b + 1, a + 0, b + 1, a + 1);
        rIdx.push(a + 1, b + 1, b + 2, a + 1, b + 2, a + 2);
        rIdx.push(a + 2, b + 2, b + 3, a + 2, b + 3, a + 3);
      }
    }

    const railGeo = new THREE.BufferGeometry();
    railGeo.setAttribute('position', new THREE.Float32BufferAttribute(rPos, 3));
    railGeo.setIndex(rIdx);
    railGeo.computeVertexNormals();
    const railMesh = new THREE.Mesh(railGeo, railMat);
    railMesh.castShadow = true;
    railMesh.receiveShadow = true;
    root.add(railMesh);
  }
}

/* ------------------------------------------------------------------ */
/* Two Dedicated River Arno Railway Bridges                           */
/* ------------------------------------------------------------------ */

function buildRailwayBridges(root, materials, timberBeamMat) {
  for (const bridge of RAILWAY_BRIDGES) {
    const bg = new THREE.Group();
    bg.name = bridge.id;
    bg.position.set(bridge.x, 0, bridge.zCenter);
    root.add(bg);

    const spanLen = bridge.halfSpan * 2 + 12;
    const deckY = bridge.deckY - 0.16;

    if (bridge.style === 'trestle') {
      const timberParts = [];
      const stoneParts = [];

      // Heavy oak planked bridge deck & stringers
      const deck = new THREE.BoxGeometry(3.5, 0.24, spanLen);
      deck.translate(0, deckY, 0);
      timberParts.push(deck);

      for (const sx of [-0.72, 0.72]) {
        const stringer = new THREE.BoxGeometry(0.32, 0.42, spanLen);
        stringer.translate(sx, deckY - 0.32, 0);
        timberParts.push(stringer);
      }

      // River & bank trestle bents every 6m with battered outer legs and X-braces
      for (let z = -bridge.halfSpan; z <= bridge.halfSpan; z += 5.5) {
        const bentH = deckY + 1.85;
        const cap = new THREE.BoxGeometry(4.2, 0.32, 0.36);
        cap.translate(0, deckY - 0.65, z);
        timberParts.push(cap);

        for (const sx of [-1.45, -0.55, 0.55, 1.45]) {
          const leg = new THREE.BoxGeometry(0.28, bentH, 0.28);
          if (Math.abs(sx) > 1.0) leg.rotateZ(Math.sign(sx) * -0.14);
          leg.translate(sx * 1.12, deckY - 0.65 - bentH * 0.5, z);
          timberParts.push(leg);
        }

        // Cross X-bracing beams
        for (const sign of [-1, 1]) {
          const brace = new THREE.BoxGeometry(3.6, 0.16, 0.14);
          brace.rotateZ(sign * 0.68);
          brace.translate(0, deckY - 2.1, z + 0.14);
          timberParts.push(brace);
        }

        // Walkway handrail posts
        for (const side of [-1.62, 1.62]) {
          const post = new THREE.BoxGeometry(0.14, 0.96, 0.14);
          post.translate(side, deckY + 0.52, z);
          timberParts.push(post);
        }
      }
      for (const side of [-1.62, 1.62]) {
        const rail = new THREE.BoxGeometry(0.12, 0.12, spanLen);
        rail.translate(side, deckY + 0.96, 0);
        timberParts.push(rail);
      }

      // Riverbank stone abutments & ramp wingwalls
      for (const endZ of [-bridge.halfSpan - 5, bridge.halfSpan + 5]) {
        const abut = new THREE.BoxGeometry(4.8, deckY + 1.4, 5.2);
        abut.translate(0, (deckY - 1.2) * 0.5, endZ);
        stoneParts.push(abut);
      }

      const timberMesh = new THREE.Mesh(mergeSafe(timberParts), timberBeamMat);
      timberMesh.castShadow = true;
      timberMesh.receiveShadow = true;
      bg.add(timberMesh);

      const stoneMesh = new THREE.Mesh(mergeSafe(stoneParts), materials.stoneBase);
      stoneMesh.castShadow = true;
      stoneMesh.receiveShadow = true;
      bg.add(stoneMesh);
    } else {
      // East Arno Stone & Iron Lattice Viaduct
      const stoneParts = [];
      const ironParts = [];

      const deck = new THREE.BoxGeometry(4.0, 0.34, spanLen);
      deck.translate(0, deckY - 0.04, 0);
      stoneParts.push(deck);

      // Cut-stone piers standing in the Arno current with pointed cutwaters
      const pierCount = 5;
      for (let i = 0; i < pierCount; i++) {
        const pz = -bridge.halfSpan + (i / (pierCount - 1)) * (bridge.halfSpan * 2);
        const pierH = deckY + 1.7;
        const shaft = new THREE.BoxGeometry(3.8, pierH, 1.85);
        shaft.translate(0, deckY - 0.2 - pierH * 0.5, pz);
        stoneParts.push(shaft);

        const cap = new THREE.BoxGeometry(4.3, 0.36, 2.25);
        cap.translate(0, deckY - 0.34, pz);
        stoneParts.push(cap);

        const cutwater = new THREE.CylinderGeometry(0.95, 1.05, pierH * 0.62, 6);
        cutwater.translate(-2.05, deckY - pierH * 0.68, pz);
        stoneParts.push(cutwater);
      }

      // Approach embankment wing abutments
      for (const endZ of [-bridge.halfSpan - 5.5, bridge.halfSpan + 5.5]) {
        const abut = new THREE.BoxGeometry(5.0, deckY + 1.5, 6.0);
        abut.translate(0, (deckY - 1.2) * 0.5, endZ);
        stoneParts.push(abut);
      }

      // Flanking wrought-iron Warren lattice trusses along both deck edges
      for (const side of [-1.85, 1.85]) {
        const topChord = new THREE.BoxGeometry(0.18, 0.22, spanLen);
        topChord.translate(side, deckY + 1.85, 0);
        ironParts.push(topChord);

        const botChord = new THREE.BoxGeometry(0.22, 0.24, spanLen);
        botChord.translate(side, deckY + 0.14, 0);
        ironParts.push(botChord);

        const bays = 16;
        const bayLen = spanLen / bays;
        for (let b = 0; b <= bays; b++) {
          const bz = -spanLen * 0.5 + b * bayLen;
          const vPost = new THREE.BoxGeometry(0.14, 1.85, 0.14);
          vPost.translate(side, deckY + 0.98, bz);
          ironParts.push(vPost);

          if (b < bays) {
            const diagLen = Math.hypot(bayLen, 1.72);
            const angle = Math.atan2(1.72, bayLen) * (b % 2 === 0 ? 1 : -1);
            const diag = new THREE.BoxGeometry(0.09, 0.11, diagLen);
            diag.rotateX(angle);
            diag.translate(side, deckY + 0.98, bz + bayLen * 0.5);
            ironParts.push(diag);
          }
        }
      }

      // Overhead iron portal arch frames at bridge entry ends
      for (const endZ of [-spanLen * 0.5 + 1.2, spanLen * 0.5 - 1.2]) {
        const arch = new THREE.BoxGeometry(3.88, 0.28, 0.26);
        arch.translate(0, deckY + 3.2, endZ);
        const colL = new THREE.BoxGeometry(0.22, 1.4, 0.24);
        colL.translate(-1.85, deckY + 2.55, endZ);
        const colR = colL.clone();
        colR.translate(3.7, 0, 0);
        ironParts.push(arch, colL, colR);
      }

      const stoneMesh = new THREE.Mesh(mergeSafe(stoneParts), materials.viaductStone);
      stoneMesh.castShadow = true;
      stoneMesh.receiveShadow = true;
      bg.add(stoneMesh);

      const ironMesh = new THREE.Mesh(mergeSafe(ironParts), materials.iron);
      ironMesh.castShadow = true;
      ironMesh.receiveShadow = true;
      bg.add(ironMesh);
    }
  }
}

/* ------------------------------------------------------------------ */
/* Level Crossings where roads cross tracks                          */
/* ------------------------------------------------------------------ */

function buildRoadLevelCrossings(root, curve, timberBeamMat, materials) {
  const crossingSpots = [
    [208, 124],   // Val d'Oro lane / East valley road
    [-214, 178],  // Redrock Quarry Trail crossing
    [274, -42],   // Port Aurelia road approach
  ];
  const timberParts = [];
  const ironParts = [];
  const p = new THREE.Vector3();
  const t = new THREE.Vector3();

  for (const [cx, cz] of crossingSpots) {
    let bestU = 0;
    let bestD = Infinity;
    for (let i = 0; i < 240; i++) {
      const u = i / 240;
      curve.getPointAt(u, p);
      const d = Math.hypot(p.x - cx, p.z - cz);
      if (d < bestD) {
        bestD = d;
        bestU = u;
      }
    }
    if (bestD > 18) continue;
    curve.getPointAt(bestU, p);
    curve.getTangentAt(bestU, t).normalize();
    const yaw = Math.atan2(t.x, t.z);

    const apron = new THREE.BoxGeometry(2.8, 0.14, 4.4);
    apron.rotateY(yaw);
    apron.translate(p.x, p.y + 0.08, p.z);
    timberParts.push(apron);

    const nx = -t.z;
    const nz = t.x;
    for (const s of [-2.0, 2.0]) {
      const post = new THREE.CylinderGeometry(0.08, 0.1, 1.45, 6);
      post.translate(p.x + nx * s, p.y + 0.7, p.z + nz * s);
      ironParts.push(post);
    }
  }

  if (timberParts.length) {
    const m = new THREE.Mesh(mergeSafe(timberParts), timberBeamMat);
    m.receiveShadow = true;
    root.add(m);
  }
  if (ironParts.length) {
    const m = new THREE.Mesh(mergeSafe(ironParts), materials.iron);
    m.castShadow = true;
    root.add(m);
  }
}

/* ------------------------------------------------------------------ */
/* Five Composite Architectural Railway Stations                      */
/* ------------------------------------------------------------------ */

function createStationSignTexture(stationName, code) {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');

  // Deep Tuscan walnut enamel sign board with brass-gold double trim
  ctx.fillStyle = '#201812';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#d3aa59';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);
  ctx.strokeStyle = 'rgba(211, 170, 89, 0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(22, 22, canvas.width - 44, canvas.height - 44);

  // Subtle station numeral medallion
  ctx.fillStyle = '#b98f41';
  ctx.font = '700 22px "Cormorant Garamond", Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`ARNO VALLEY RAILWAY · STATION ${code}`, canvas.width * 0.5, 50);

  // Main painted station name in ivory serif lettering
  ctx.fillStyle = '#f8ebd1';
  ctx.font = '700 50px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(stationName.toUpperCase(), canvas.width * 0.5, 118);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function buildStationArchitecture(
  root,
  st,
  materials,
  textures,
  timberBeamMat,
  burgundyMat,
  colliders,
  relics,
  activities,
  isSoftwareGl,
) {
  const layout = computeStationLayout(st);
  const sg = new THREE.Group();
  sg.name = st.id;

  // Orthonormal frame: local +X = outward away from track, +Y = up, +Z = tangent along track
  const xAxis = new THREE.Vector3(layout.outX, 0, layout.outZ).normalize();
  const yAxis = new THREE.Vector3(0, 1, 0);
  const zAxis = new THREE.Vector3().crossVectors(xAxis, yAxis).normalize();
  const basisMat = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
  sg.position.set(layout.cx, 0, layout.cz);
  sg.quaternion.setFromRotationMatrix(basisMat);
  sg.updateMatrixWorld(true);
  root.add(sg);

  const localToWorld = (lx, lz) => {
    const v = new THREE.Vector3(lx, 0, lz).applyMatrix4(sg.matrixWorld);
    return { x: v.x, z: v.z };
  };

  const L = STATION_PLATFORM.length; // 12.0
  const W = STATION_PLATFORM.width;  // 4.2
  const deckY = STATION_PLATFORM.deckY; // 0.72
  const rampL = STATION_PLATFORM.rampLength; // 2.8

  // 1. Stepped Travertine Stone Platform & Coping Strip
  const platGroup = new THREE.Group();
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(W - 0.14, deckY - 0.12, L - 0.14), materials.stoneBase);
  plinth.position.set(0, (deckY - 0.12) * 0.5, 0);
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  platGroup.add(plinth);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(W + 0.08, 0.14, L + 0.08), materials.ashlar);
  deck.position.set(0, deckY - 0.07, 0);
  deck.castShadow = true;
  deck.receiveShadow = true;
  platGroup.add(deck);

  // Brass-ochre safety coping line along trackside (-X) edge
  const safetyLine = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.02, L - 0.3),
    materials.gold,
  );
  safetyLine.position.set(-W * 0.5 + 0.18, deckY + 0.008, 0);
  platGroup.add(safetyLine);

  // Outward entry ramp (+X center, z in [-1.8, +1.8]) + flanking low cheek walls
  const rearDiag = Math.hypot(rampL, deckY);
  const rearSlope = new THREE.Mesh(new THREE.BoxGeometry(rearDiag + 0.12, 0.18, 3.6), materials.ashlar);
  rearSlope.rotation.z = -Math.atan2(deckY, rampL);
  rearSlope.position.set(W * 0.5 + rampL * 0.5, deckY * 0.5 - 0.07, 0);
  rearSlope.receiveShadow = true;
  platGroup.add(rearSlope);

  const rearFill = new THREE.Mesh(new THREE.BoxGeometry(rampL * 0.65, deckY * 0.48, 3.45), materials.stoneBase);
  rearFill.position.set(W * 0.5 + rampL * 0.32, deckY * 0.24, 0);
  platGroup.add(rearFill);

  for (const cz of [-1.92, 1.92]) {
    const cheek = new THREE.Mesh(new THREE.BoxGeometry(rampL + 0.2, 0.42, 0.28), materials.trim);
    cheek.position.set(W * 0.5 + rampL * 0.5, deckY * 0.5 + 0.14, cz);
    cheek.castShadow = true;
    platGroup.add(cheek);

    const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.78, 8), materials.trim);
    bollard.position.set(W * 0.5 + rampL, 0.39, cz);
    bollard.castShadow = true;
    platGroup.add(bollard);
  }

  // Two end ramps along Z (-L/2 - rampL and +L/2 + rampL)
  for (const dir of [-1, 1]) {
    const endSlope = new THREE.Mesh(new THREE.BoxGeometry(W - 0.2, 0.16, rearDiag + 0.12), materials.ashlar);
    endSlope.rotation.x = dir * Math.atan2(deckY, rampL);
    endSlope.position.set(0, deckY * 0.5 - 0.06, dir * (L * 0.5 + rampL * 0.5));
    endSlope.receiveShadow = true;
    platGroup.add(endSlope);

    const endFill = new THREE.Mesh(new THREE.BoxGeometry(W - 0.35, deckY * 0.45, rampL * 0.6), materials.stoneBase);
    endFill.position.set(0, deckY * 0.22, dir * (L * 0.5 + rampL * 0.3));
    platGroup.add(endFill);
  }
  sg.add(platGroup);

  // 2. Ticket Pavilion & Clock Gable beside the back entry steps (+X side, z in [-5.6, -2.0])
  const pavGroup = new THREE.Group();
  pavGroup.position.set(W * 0.5 + 1.45, deckY, -3.9);
  const pw = 2.7;
  const pd = 3.5;
  const ph = 3.35;

  const pavFoundation = new THREE.Mesh(new THREE.BoxGeometry(pw + 0.2, deckY + 0.15, pd + 0.2), materials.stoneBase);
  pavFoundation.position.y = -(deckY * 0.5) + 0.02;
  pavFoundation.receiveShadow = true;
  pavGroup.add(pavFoundation);

  const pavWall = new THREE.Mesh(new THREE.BoxGeometry(pw, ph, pd), materials.plasters[4]);
  pavWall.position.y = ph * 0.5;
  pavWall.castShadow = true;
  pavWall.receiveShadow = true;
  pavGroup.add(pavWall);

  // Timber corner posts & cornice fascia
  for (const sx of [-pw * 0.48, pw * 0.48]) {
    for (const sz of [-pd * 0.48, pd * 0.48]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, ph + 0.08, 0.18), timberBeamMat);
      post.position.set(sx, ph * 0.5, sz);
      pavGroup.add(post);
    }
  }
  const pavCornice = new THREE.Mesh(new THREE.BoxGeometry(pw + 0.35, 0.22, pd + 0.35), timberBeamMat);
  pavCornice.position.y = ph;
  pavGroup.add(pavCornice);

  // Terracotta gable roof (makeGableRoof auto-orients ridge along longer Z axis when w < d)
  const pavRoof = new THREE.Mesh(makeGableRoof(pw + 0.85, pd + 0.85, 1.65), materials.roofMats[0]);
  pavRoof.position.y = ph + 0.11;
  pavRoof.castShadow = true;
  pavGroup.add(pavRoof);

  // Ticket booth window & counter facing the platform (-X)
  const counterSill = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.12, 1.6), timberBeamMat);
  counterSill.position.set(-pw * 0.5 - 0.18, 1.05, 0);
  pavGroup.add(counterSill);

  const ticketFrame = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.55, 1.52), materials.trim);
  ticketFrame.position.set(-pw * 0.5 - 0.02, 1.85, 0);
  pavGroup.add(ticketFrame);

  const ticketGlow = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.35, 1.3), materials.windowPaneLit);
  ticketGlow.position.set(-pw * 0.5 - 0.03, 1.85, 0);
  pavGroup.add(ticketGlow);

  // Road-facing timber door (+X)
  const roadDoor = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.25, 1.15), materials.doorPanel);
  roadDoor.position.set(pw * 0.5 + 0.03, 1.12, 0);
  pavGroup.add(roadDoor);

  // Animated Station Clock Dormer seated into the platform-facing roof slope (-X)
  const clockDormer = new THREE.Mesh(new THREE.BoxGeometry(0.56, 1.08, 1.06), materials.plasters[4]);
  clockDormer.position.set(-pw * 0.5 + 0.12, ph + 0.56, 0);
  clockDormer.castShadow = true;
  pavGroup.add(clockDormer);

  const clockCap = new THREE.Mesh(makeHipRoof(0.68, 1.18, 0.34), materials.roofMats[1]);
  clockCap.position.set(-pw * 0.5 + 0.12, ph + 1.1, 0);
  pavGroup.add(clockCap);

  const clockFrame = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.56, 16), materials.iron);
  clockFrame.rotation.z = Math.PI / 2;
  clockFrame.position.set(-pw * 0.5 + 0.08, ph + 0.62, 0);
  pavGroup.add(clockFrame);

  const clockFace = new THREE.Mesh(new THREE.CircleGeometry(0.35, 16), materials.clockDial);
  clockFace.rotation.y = -Math.PI / 2;
  clockFace.position.set(-pw * 0.5 - 0.21, ph + 0.62, 0);
  pavGroup.add(clockFace);

  const clockFaceBack = new THREE.Mesh(new THREE.CircleGeometry(0.35, 16), materials.clockDial);
  clockFaceBack.rotation.y = Math.PI / 2;
  clockFaceBack.position.set(-pw * 0.5 + 0.37, ph + 0.62, 0);
  pavGroup.add(clockFaceBack);

  const clockPivot = new THREE.Group();
  clockPivot.position.set(-pw * 0.5 - 0.22, ph + 0.62, 0);
  clockPivot.rotation.y = -Math.PI / 2;
  const minHand = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.26, 0.02), materials.iron);
  minHand.geometry.translate(0, 0.11, 0);
  const hrHand = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.18, 0.02), materials.gold);
  hrHand.geometry.translate(0, 0.075, 0.005);
  clockPivot.add(minHand, hrHand);
  pavGroup.add(clockPivot);

  sg.add(pavGroup);

  // Register collider ONLY on enclosed Ticket Pavilion footprint (never on platform or entry ramp!)
  const pavWorld = localToWorld(W * 0.5 + 1.45, -3.9);
  colliders.circles.push({
    x: pavWorld.x,
    z: pavWorld.z,
    r: 1.95,
    minY: 0,
    maxY: deckY + ph + 2,
  });

  // 3. Overhanging Trackside Canopy Shelter & Painted Nameboards
  const canopy = new THREE.Group();
  canopy.position.set(0.3, deckY, 0);

  const canopyColsZ = [-4.6, -1.55, 1.55, 4.6];
  for (const cz of canopyColsZ) {
    const colBase = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.32, 8), materials.stoneBase);
    colBase.position.set(1.45, 0.16, cz);
    canopy.add(colBase);

    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 3.1, 8), materials.iron);
    col.position.set(1.45, 1.7, cz);
    col.castShadow = true;
    canopy.add(col);

    // Cantilever iron bracket extending over platform (-X)
    const arm = new THREE.Mesh(new THREE.BoxGeometry(2.75, 0.12, 0.12), materials.iron);
    arm.position.set(0.15, 3.2, cz);
    arm.castShadow = true;
    canopy.add(arm);

    const brace = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.08, 0.08), materials.iron);
    brace.rotation.z = 0.68;
    brace.position.set(1.05, 2.8, cz);
    canopy.add(brace);
  }

  // Pitched canopy roof tilted slightly away from the track
  const canopyRoof = new THREE.Mesh(new THREE.BoxGeometry(3.45, 0.14, 10.6), materials.roofMats[1]);
  canopyRoof.position.set(0.18, 3.38, 0);
  canopyRoof.rotation.z = -0.13;
  canopyRoof.castShadow = true;
  canopyRoof.receiveShadow = true;
  canopy.add(canopyRoof);

  // Scalloped burgundy valance fascia along track edge (-X)
  const fasciaTrack = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.28, 10.6), burgundyMat);
  fasciaTrack.position.set(-1.52, 3.45, 0);
  canopy.add(fasciaTrack);

  // Dual Station Sign Nameboards (trackside -X facing rails, roadside +X facing arrival path)
  const signTex = createStationSignTexture(st.name, st.code);
  const signMat = new THREE.MeshStandardMaterial({
    map: signTex,
    roughness: 0.42,
    metalness: 0.08,
  });

  const trackSignFrame = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.88, 3.55), timberBeamMat);
  trackSignFrame.position.set(-1.55, 2.98, 0);
  canopy.add(trackSignFrame);
  const trackSignFace = new THREE.Mesh(new THREE.PlaneGeometry(3.38, 0.74), signMat);
  trackSignFace.rotation.y = -Math.PI / 2;
  trackSignFace.position.set(-1.62, 2.98, 0);
  canopy.add(trackSignFace);

  const roadSignFrame = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.88, 3.55), timberBeamMat);
  roadSignFrame.position.set(1.88, 3.16, 2.8);
  canopy.add(roadSignFrame);
  const roadSignFace = new THREE.Mesh(new THREE.PlaneGeometry(3.38, 0.74), signMat);
  roadSignFace.rotation.y = Math.PI / 2;
  roadSignFace.position.set(1.95, 3.16, 2.8);
  canopy.add(roadSignFace);

  // Hanging Amber Globe Lanterns beneath canopy
  for (const lz of [-3.1, 0, 3.1]) {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.42, 6), materials.iron);
    stem.position.set(-0.6, 3.06, lz);
    canopy.add(stem);

    const globe = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), materials.windowPaneLit);
    globe.position.set(-0.6, 2.78, lz);
    canopy.add(globe);
  }
  if (!isSoftwareGl) {
    const stLight = new THREE.PointLight(0xffb563, 4.4, 18, 1.8);
    stLight.position.set(-0.4, 2.5, 0);
    canopy.add(stLight);
  }

  sg.add(canopy);

  // 4. Platform Oak Benches, Luggage Trunks & Wrought-Iron Semaphore Signal
  for (const bz of [0.8, 3.4]) {
    const bench = new THREE.Group();
    bench.position.set(1.25, deckY, bz);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, 1.85), timberBeamMat);
    seat.position.y = 0.45;
    seat.castShadow = true;
    bench.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.48, 1.85), timberBeamMat);
    back.position.set(0.24, 0.72, 0);
    bench.add(back);
    for (const lz of [-0.75, 0.75]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.44, 0.08), materials.iron);
      leg.position.set(0, 0.22, lz);
      bench.add(leg);
    }
    sg.add(bench);
  }

  // Steamer trunks stacked near the ticket pavilion
  const trunk1 = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.46, 0.92), burgundyMat);
  trunk1.position.set(1.42, deckY + 0.23, -2.55);
  trunk1.castShadow = true;
  sg.add(trunk1);
  const trunk2 = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.36, 0.72), materials.doorPanel);
  trunk2.position.set(1.42, deckY + 0.64, -2.58);
  trunk2.rotation.y = 0.22;
  trunk2.castShadow = true;
  sg.add(trunk2);

  // Railway Semaphore Signal Mast at departing platform corner
  const semGroup = new THREE.Group();
  semGroup.position.set(-1.72, deckY, 5.45);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 4.9, 8), materials.iron);
  mast.position.y = 2.45;
  mast.castShadow = true;
  semGroup.add(mast);

  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), materials.gold);
  finial.position.y = 4.98;
  semGroup.add(finial);

  const semArmPivot = new THREE.Group();
  semArmPivot.position.set(0, 4.45, 0.12);
  const blade = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.22, 0.05), burgundyMat);
  blade.geometry.translate(-0.55, 0, 0);
  const tipStripe = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.23, 0.06), materials.trim);
  tipStripe.position.set(-0.92, 0, 0);
  const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), materials.windowPaneLit);
  lantern.position.set(0.18, 0, 0.04);
  semArmPivot.add(blade, tipStripe, lantern);
  semGroup.add(semArmPivot);
  sg.add(semGroup);

  // 5. Station-Specific Signature Landmark Prop & Activity Registration
  let chronograph = null;
  if (st.propsKind === 'chronograph-depot') {
    // 18th Relic: Conductor's Brass Chronograph pedestal cleanly visible on South Gate Depot platform end
    const relX = 1.1;
    const relZ = 4.95;
    const relWorld = localToWorld(relX, relZ);

    const relGroup = new THREE.Group();
    relGroup.position.set(relX, deckY, relZ);
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.46, 0.84, 8), materials.trim);
    ped.position.y = 0.42;
    ped.castShadow = true;
    relGroup.add(ped);

    const watch = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.12, 16), materials.gold);
    watch.rotation.x = Math.PI / 2;
    watch.position.y = 1.24;
    relGroup.add(watch);

    const crown = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.03, 6, 12), materials.gold);
    crown.position.y = 1.56;
    relGroup.add(crown);

    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: textures.glow,
        color: 0xffd27a,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    halo.position.y = 1.24;
    halo.scale.setScalar(2.1);
    relGroup.add(halo);
    sg.add(relGroup);

    colliders.circles.push({ x: relWorld.x, z: relWorld.z, r: 0.52, minY: deckY, maxY: deckY + 2.0 });
    relics.push({
      id: 'relic-conductor-chronograph',
      name: "Conductor's Brass Chronograph",
      x: relWorld.x,
      y: deckY,
      z: relWorld.z,
      group: relGroup,
      orb: watch,
      halo,
    });
    chronograph = { watch, halo };
  } else if (st.propsKind === 'water-tower') {
    // Steam Locomotive Water Tower on timber stilts
    const wt = new THREE.Group();
    wt.position.set(W * 0.5 + 1.55, 0, 3.6);
    for (const sx of [-1.0, 1.0]) {
      for (const sz of [-1.0, 1.0]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.8, 0.24), timberBeamMat);
        leg.position.set(sx, 1.9, sz);
        leg.castShadow = true;
        wt.add(leg);
      }
    }
    const tankBase = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.24, 2.6), timberBeamMat);
    tankBase.position.y = 3.85;
    wt.add(tankBase);

    const vat = new THREE.Mesh(new THREE.CylinderGeometry(1.38, 1.42, 2.25, 14), timberBeamMat);
    vat.position.y = 5.05;
    vat.castShadow = true;
    wt.add(vat);

    for (const hy of [4.3, 5.0, 5.75]) {
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.045, 6, 18), materials.iron);
      hoop.rotation.x = Math.PI / 2;
      hoop.position.y = hy;
      wt.add(hoop);
    }

    const capCone = new THREE.Mesh(new THREE.ConeGeometry(1.68, 1.15, 14), materials.roofMats[1]);
    capCone.position.y = 6.72;
    capCone.castShadow = true;
    wt.add(capCone);

    const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 2.4, 8), materials.iron);
    spout.rotation.z = 1.18;
    spout.position.set(-2.1, 4.15, 0);
    wt.add(spout);
    sg.add(wt);

    const wtW = localToWorld(W * 0.5 + 1.55, 3.6);
    colliders.circles.push({ x: wtW.x, z: wtW.z, r: 1.65, minY: 0, maxY: 7.5 });
  } else if (st.propsKind === 'harbor-cargo') {
    const crates = new THREE.Group();
    crates.position.set(W * 0.5 + 1.3, 0, 3.6);
    for (const [cx, cy, cz, s] of [[0, 0.45, 0, 0.9], [1.0, 0.4, 0.1, 0.8], [0.45, 1.25, 0, 0.72]]) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), materials.doorPanel);
      c.position.set(cx, cy, cz);
      c.castShadow = true;
      crates.add(c);
    }
    sg.add(crates);
  } else if (st.propsKind === 'vineyard-casks') {
    const rack = new THREE.Group();
    rack.position.set(W * 0.5 + 1.25, 0, 3.6);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.45, 2.4), timberBeamMat);
    frame.position.y = 0.22;
    rack.add(frame);
    for (const bz of [-0.65, 0.65]) {
      const cask = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 1.05, 12), materials.doorPanel);
      cask.rotation.z = Math.PI / 2;
      cask.position.set(0, 0.72, bz);
      cask.castShadow = true;
      rack.add(cask);
    }
    sg.add(rack);
  } else {
    // Citadel River Halt: stone lantern cairn post facing river road
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 1.8, 8), materials.castleStone);
    pillar.position.set(W * 0.5 + 1.15, 0.9, 3.4);
    pillar.castShadow = true;
    sg.add(pillar);
    const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), materials.windowPaneLit);
    bowl.position.set(W * 0.5 + 1.15, 1.95, 3.4);
    sg.add(bowl);
  }

  // Register interactive Boarding Prompt along platform edge
  activities.push({
    id: st.id,
    x: layout.boardX,
    y: deckY,
    z: layout.boardZ,
    radius: 5.0,
    text: `Board Crestfall Express at ${st.name}`,
    type: 'railway-station',
    stationId: st.id,
    stationName: st.name,
  });

  return {
    meta: { station: st, layout },
    clockHands: { minute: minHand, hour: hrHand },
    semaphoreArm: semArmPivot,
    chronograph,
  };
}

/* ------------------------------------------------------------------ */
/* Articulated 3-Car Crestfall Express Steam Train (+Z forward)       */
/* ------------------------------------------------------------------ */

function buildCrestfallExpress(root, materials, textures, timberBeamMat, burgundyMat, forestCoachMat, smokeboxMat, isSoftwareGl) {
  const wheels = [];
  const rods = [];
  const steamPuffs = [];

  /* Car 1: 4-4-0 Narrow-Gauge Steam Locomotive (+Z forward) */
  const locoGroup = new THREE.Group();
  locoGroup.name = 'crestfall-locomotive';
  root.add(locoGroup);

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.34, 4.9), smokeboxMat);
  chassis.position.set(0, 0.76, 0.25);
  chassis.castShadow = true;
  locoGroup.add(chassis);

  // Sloped iron cowcatcher / pilot at front (+Z = 2.75..3.25)
  const pilot = new THREE.Mesh(new THREE.ConeGeometry(0.84, 0.95, 4), smokeboxMat);
  pilot.rotation.x = Math.PI / 2;
  pilot.rotation.z = Math.PI / 4;
  pilot.scale.set(1.0, 0.65, 1.0);
  pilot.position.set(0, 0.55, 2.88);
  pilot.castShadow = true;
  locoGroup.add(pilot);

  // Cylindrical boiler oriented along +Z
  const boiler = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.64, 2.75, 16), smokeboxMat);
  boiler.rotation.x = Math.PI / 2;
  boiler.position.set(0, 1.5, 1.25);
  boiler.castShadow = true;
  locoGroup.add(boiler);

  // Three polished brass boiler bands
  for (const bz of [0.35, 1.15, 1.95]) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.645, 0.645, 0.08, 16), materials.gold);
    band.rotation.x = Math.PI / 2;
    band.position.set(0, 1.5, bz);
    locoGroup.add(band);
  }

  // Steam dome & brass bell
  const dome = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.45, 12), materials.gold);
  dome.position.set(0, 2.18, 0.95);
  locoGroup.add(dome);
  const bell = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.22, 10), materials.gold);
  bell.position.set(0, 2.22, 1.48);
  locoGroup.add(bell);

  // Flared smokestack at front (+Z = 2.02)
  const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.17, 0.95, 12), smokeboxMat);
  stack.position.set(0, 2.38, 2.02);
  stack.castShadow = true;
  locoGroup.add(stack);
  const stackRim = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.22, 0.14, 12), materials.gold);
  stackRim.position.set(0, 2.86, 2.02);
  locoGroup.add(stackRim);

  // Front brass headlamp box + warm additive halo (+ optional point light on hardware WebGL)
  const lampBody = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.38, 0.32), materials.gold);
  lampBody.position.set(0, 2.08, 2.52);
  locoGroup.add(lampBody);
  const lampLens = new THREE.Mesh(new THREE.CircleGeometry(0.14, 12), materials.windowPaneLit);
  lampLens.position.set(0, 2.08, 2.69);
  locoGroup.add(lampLens);

  const headGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: textures.glow,
      color: 0xffd788,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  headGlow.position.set(0, 2.08, 2.85);
  headGlow.scale.set(1.9, 1.9, 1);
  locoGroup.add(headGlow);

  if (!isSoftwareGl) {
    const headlamp = new THREE.PointLight(0xffdca0, 4.8, 22, 1.7);
    headlamp.position.set(0, 2.1, 3.15);
    locoGroup.add(headlamp);
  }

  // Engineer cab at rear (-Z = -0.25 .. -1.9)
  const cabWall = new THREE.Mesh(new THREE.BoxGeometry(1.78, 1.78, 1.68), burgundyMat);
  cabWall.position.set(0, 1.78, -1.05);
  cabWall.castShadow = true;
  locoGroup.add(cabWall);

  const cabRoof = new THREE.Mesh(makeGableRoof(1.98, 2.05, 0.44), smokeboxMat);
  cabRoof.position.set(0, 2.66, -1.05);
  cabRoof.castShadow = true;
  locoGroup.add(cabRoof);

  for (const sx of [-0.9, 0.9]) {
    const cabWin = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.62, 0.72), materials.windowPaneLit);
    cabWin.position.set(sx, 2.04, -1.05);
    locoGroup.add(cabWin);
  }

  // Drive Wheels & Pilot Wheels (spinning on X axis) + Brass Connecting Rods
  const addWheelPair = (z, r) => {
    for (const sx of [-0.66, 0.66]) {
      const wg = new THREE.Group();
      wg.position.set(sx, r + 0.14, z);
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.1, 14), smokeboxMat);
      tire.rotation.z = Math.PI / 2;
      wg.add(tire);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.34, r * 0.34, 0.13, 10), materials.gold);
      hub.rotation.z = Math.PI / 2;
      wg.add(hub);
      locoGroup.add(wg);
      wheels.push(wg);
    }
  };
  addWheelPair(-1.15, 0.48);
  addWheelPair(-0.1, 0.48);
  addWheelPair(1.15, 0.34);
  addWheelPair(1.95, 0.34);

  for (const sx of [-0.74, 0.74]) {
    const rod = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 1.6), materials.gold);
    rod.position.set(sx, 0.62, -0.58);
    rod.userData = { baseY: 0.62, baseZ: -0.58 };
    locoGroup.add(rod);
    rods.push(rod);
  }

  // Volumetric stack smoke puffs
  for (let i = 0; i < 10; i++) {
    const puff = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.28 + (i % 3) * 0.06, 1),
      new THREE.MeshStandardMaterial({
        color: 0xeae5dc,
        transparent: true,
        opacity: 0.38,
        roughness: 1,
        depthWrite: false,
      }),
    );
    puff.position.set(0, 3.0, 2.02);
    locoGroup.add(puff);
    steamPuffs.push(puff);
  }

  /* Car 2: Open-Air Scenic Excursion Passenger Coach (+Z forward, open veranda at -Z rear) */
  const coachGroup = new THREE.Group();
  coachGroup.name = 'crestfall-observation-coach';
  root.add(coachGroup);

  const coachFrame = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.24, 5.5), smokeboxMat);
  coachFrame.position.set(0, 0.64, 0);
  coachFrame.castShadow = true;
  coachGroup.add(coachFrame);

  // Continuous timber planked floor across panoramic salon & rear veranda (top at y = 0.80)
  const deckWood = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.06, 5.18), materials.doorPanel);
  deckWood.position.set(0, 0.77, -0.08);
  deckWood.receiveShadow = true;
  coachGroup.add(deckWood);

  // Plush crimson velvet upholstery & smooth warm plaster soffit for coach interior
  const velvetMat = new THREE.MeshStandardMaterial({
    color: 0x76211d,
    roughness: 0.88,
    metalness: 0.04,
  });
  const soffitMat = new THREE.MeshStandardMaterial({
    color: 0xdccfb4,
    roughness: 0.9,
    metalness: 0.02,
  });

  // Crimson-burgundy runner carpet down the center aisle of the salon
  const aisleCarpet = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.014, 3.5), velvetMat);
  aisleCarpet.position.set(0, 0.807, 0.6);
  coachGroup.add(aisleCarpet);

  // Lower wainscoted salon sidewalls (y = 0.80..1.24) keeping upper views open 360 degrees
  for (const sx of [-0.85, 0.85]) {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.44, 3.7), forestCoachMat);
    skirt.position.set(sx, 1.02, 0.6);
    skirt.castShadow = true;
    coachGroup.add(skirt);

    const trimBand = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 3.74), materials.gold);
    trimBand.position.set(sx, 1.26, 0.6);
    coachGroup.add(trimBand);

    const headerBeam = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, 3.74), materials.gold);
    headerBeam.position.set(sx, 2.44, 0.6);
    coachGroup.add(headerBeam);
  }

  // Front half-height wainscoted bulkhead + brass rail (panoramic view forward over locomotive)
  const frontBulkhead = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.44, 0.1), forestCoachMat);
  frontBulkhead.position.set(0, 1.02, 2.42);
  frontBulkhead.castShadow = true;
  coachGroup.add(frontBulkhead);
  const frontRail = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.05, 0.06), materials.gold);
  frontRail.position.set(0, 1.27, 2.42);
  coachGroup.add(frontRail);

  // Slender bay-window timber pillars framing uninterrupted views from salon seats (z = 0.62 sits centered in [-0.02, +1.22])
  for (const pz of [-1.2, -0.02, 1.22, 2.4]) {
    for (const sx of [-0.85, 0.85]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.075, 1.2, 0.085), timberBeamMat);
      pillar.position.set(sx, 1.86, pz);
      pillar.castShadow = true;
      coachGroup.add(pillar);
    }
  }

  // Warm brass wall-sconce globes on interior window pillars
  for (const lz of [-0.02, 1.22]) {
    for (const sx of [-0.77, 0.77]) {
      const sconce = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), materials.windowPaneLit);
      sconce.position.set(sx, 2.12, lz);
      coachGroup.add(sconce);
    }
  }

  // Tufted crimson-burgundy velvet passenger benches along Left & Right windows (+Z facing)
  for (const sz of [-0.62, 0.56, 1.7]) {
    for (const side of [-1, 1]) {
      const bx = side * 0.45;
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.2, 0.44), timberBeamMat);
      plinth.position.set(bx, 0.9, sz);
      coachGroup.add(plinth);
      const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.1, 0.46), velvetMat);
      cushion.position.set(bx, 1.04, sz + 0.02);
      cushion.castShadow = true;
      coachGroup.add(cushion);
      // Backrest sits rearward (-Z relative to seat) so passenger faces forward (+Z) with unobstructed lateral/forward views
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.46, 0.09), velvetMat);
      back.position.set(bx, 1.28, sz - 0.21);
      back.castShadow = true;
      coachGroup.add(back);
      const crest = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.045, 0.1), materials.gold);
      crest.position.set(bx, 1.52, sz - 0.21);
      coachGroup.add(crest);
    }
  }

  // Clerestory monitor roof covering salon + clean warm interior ceiling soffit
  const coachRoof = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.14, 3.92), materials.trim);
  coachRoof.position.set(0, 2.54, 0.62);
  coachRoof.castShadow = true;
  coachGroup.add(coachRoof);
  const coachCeiling = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.03, 3.74), soffitMat);
  coachCeiling.position.set(0, 2.46, 0.6);
  coachGroup.add(coachCeiling);
  const monitor = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.26, 3.15), smokeboxMat);
  monitor.position.set(0, 2.74, 0.62);
  coachGroup.add(monitor);

  // Ornate wrought-iron veranda railings & corner brass lantern finials (no low overhead slab)
  const rearRail = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.08, 0.08), materials.iron);
  rearRail.position.set(0, 1.54, -2.64);
  coachGroup.add(rearRail);
  for (const rx of [-0.82, -0.4, 0, 0.4, 0.82]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.82, 0.06), materials.iron);
    post.position.set(rx, 1.13, -2.64);
    coachGroup.add(post);
  }
  for (const sx of [-0.82, 0.82]) {
    const lanternPost = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 1.18, 6), materials.gold);
    lanternPost.position.set(sx, 1.32, -2.56);
    coachGroup.add(lanternPost);
    const finialLamp = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), materials.windowPaneLit);
    finialLamp.position.set(sx, 1.96, -2.56);
    coachGroup.add(finialLamp);
    const sideRail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 1.4), materials.iron);
    sideRail.position.set(sx, 1.54, -1.95);
    coachGroup.add(sideRail);
  }

  for (const bz of [-1.85, 1.85]) {
    for (const sx of [-0.66, 0.66]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.1, 12), smokeboxMat);
      w.rotation.z = Math.PI / 2;
      w.position.set(sx, 0.44, bz);
      coachGroup.add(w);
      wheels.push(w);
    }
  }

  /* Car 3: Arno Valley Cargo Flatcar carrying Quarry Stone & Val d'Oro Casks */
  const flatGroup = new THREE.Group();
  flatGroup.name = 'crestfall-freight-flatcar';
  root.add(flatGroup);

  const flatBed = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.22, 4.4), materials.doorPanel);
  flatBed.position.set(0, 0.72, 0);
  flatBed.castShadow = true;
  flatGroup.add(flatBed);

  for (const bz of [-1.45, 1.45]) {
    for (const sx of [-0.66, 0.66]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.1, 12), smokeboxMat);
      w.rotation.z = Math.PI / 2;
      w.position.set(sx, 0.42, bz);
      flatGroup.add(w);
      wheels.push(w);
    }
  }

  // Cut sandstone blocks & strapped oak wine barrels on the flatcar
  const stoneBlock = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.76, 1.25), materials.terracotta);
  stoneBlock.position.set(0, 1.2, 1.05);
  stoneBlock.castShadow = true;
  flatGroup.add(stoneBlock);

  for (const [bx, bz] of [[-0.4, -0.7], [0.4, -0.7], [0, -1.45]]) {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.78, 10), burgundyMat);
    barrel.position.set(bx, 1.22, bz);
    barrel.castShadow = true;
    flatGroup.add(barrel);
  }

  return { locoGroup, coachGroup, flatGroup, wheels, rods, steamPuffs };
}
