import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RAILWAY_STATIONS,
  RAILWAY_BRIDGES,
  RAILWAY_LOOP_WAYPOINTS,
  STATION_PLATFORM,
  TRAIN_SEATS,
  TRAIN_TOUR_STOPS,
  computeTrackBaseY,
  computeStationLayout,
  railwayStationSurfaceAt,
  isInArnoRiver,
  isInsideCityWalls,
  getTrainTourStopAtProgress,
  computeTrainScenicAim,
} from './railwayRules';

test('all 5 railway stations sit outside the walled city and on dry ground', () => {
  assert.equal(RAILWAY_STATIONS.length, 5);
  for (const st of RAILWAY_STATIONS) {
    assert.equal(isInsideCityWalls(st.x, st.z), false, `${st.name} must be outside city walls`);
    assert.equal(isInArnoRiver(st.x, st.z, 2.0), false, `${st.name} must be outside River Arno`);
    const layout = computeStationLayout(st);
    assert.equal(isInsideCityWalls(layout.cx, layout.cz), false, `${st.name} platform outside city walls`);
    assert.equal(isInArnoRiver(layout.cx, layout.cz, 1.5), false, `${st.name} platform on dry ground`);
  }
});

test('track elevation clears the River Arno across both railway bridges', () => {
  for (const bridge of RAILWAY_BRIDGES) {
    const bridgeY = computeTrackBaseY(bridge.x, bridge.zCenter);
    assert.ok(bridgeY >= 3.4, `${bridge.name} mid-span clearance (${bridgeY}) must stay dry above water`);
  }
  for (let i = 0; i < RAILWAY_LOOP_WAYPOINTS.length; i++) {
    const [x1, z1] = RAILWAY_LOOP_WAYPOINTS[i];
    const [x2, z2] = RAILWAY_LOOP_WAYPOINTS[(i + 1) % RAILWAY_LOOP_WAYPOINTS.length];
    for (let s = 0; s <= 16; s++) {
      const t = s / 16;
      const x = x1 + (x2 - x1) * t;
      const z = z1 + (z2 - z1) * t;
      assert.equal(isInsideCityWalls(x, z), false, `Track segment (${x.toFixed(1)}, ${z.toFixed(1)}) enters city`);
      if (isInArnoRiver(x, z, 0.2)) {
        const y = computeTrackBaseY(x, z);
        assert.ok(y >= 3.0, `River crossing at (${x.toFixed(1)}, ${z.toFixed(1)}) has insufficient height ${y}`);
      }
    }
  }
});

test('railway station platform surfaces and ramps are walkable from ground to deck height', () => {
  for (const st of RAILWAY_STATIONS) {
    const layout = computeStationLayout(st);
    const onDeck = railwayStationSurfaceAt(layout.cx, layout.cz);
    assert.equal(onDeck, STATION_PLATFORM.deckY, `${st.name} deck height matches STATION_PLATFORM.deckY`);

    const onRampMid = railwayStationSurfaceAt(
      layout.cx + layout.outX * (STATION_PLATFORM.width / 2 + STATION_PLATFORM.rampLength * 0.5),
      layout.cz + layout.outZ * (STATION_PLATFORM.width / 2 + STATION_PLATFORM.rampLength * 0.5),
    );
    assert.ok(onRampMid !== null && onRampMid > 0.2 && onRampMid < STATION_PLATFORM.deckY);
  }
});

test('South Gate Depot provides a distinct walkable map landmark south of the South Gate', () => {
  const southDepot = RAILWAY_STATIONS.find((s) => s.id === 'station-south-gate');
  assert.ok(southDepot);
  const layout = computeStationLayout(southDepot);
  assert.ok(Math.abs(layout.cx - 15.5) < 0.01);
  assert.ok(Math.abs(layout.cz - 152.9) < 0.01);
  assert.equal(railwayStationSurfaceAt(layout.cx, layout.cz), STATION_PLATFORM.deckY);
  // Distinct from The South Gate map spot (15.5, 126)
  assert.ok(Math.hypot(layout.cx - 15.5, layout.cz - 126) > 25);
});

test('scenic train tour covers 8 chronological valley chapters and passenger seats with clear headroom', () => {
  assert.equal(TRAIN_TOUR_STOPS.length, 8);
  assert.equal(TRAIN_SEATS.length, 3);
  for (let i = 1; i < TRAIN_TOUR_STOPS.length; i++) {
    assert.ok(
      TRAIN_TOUR_STOPS[i].atProgress > TRAIN_TOUR_STOPS[i - 1].atProgress,
      `Chapter ${i} progress must strictly increase`,
    );
  }
  for (const seat of TRAIN_SEATS) {
    assert.ok(seat.localY >= 1.6 && seat.localY <= 2.1, `${seat.label} keeps eye line cleanly below 2.46m roof`);
  }
  assert.equal(getTrainTourStopAtProgress(0.02).index, 0);
  assert.equal(getTrainTourStopAtProgress(0.45).stop.id, 'tour-citadel-viaduct');
  assert.equal(getTrainTourStopAtProgress(1.82).stop.id, 'tour-val-doro');

  const aim = computeTrainScenicAim({ x: 0, y: 2, z: 0 }, [0, 12, -100]);
  assert.ok(Math.abs(aim.yaw) < 0.01);
  assert.ok(aim.pitch > 0.05 && aim.pitch < 0.25);
});

