import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COUNTRYSIDE_ESTATES,
  isOutsideWalledCity,
  estatesOverlap,
  distanceToOutskirtCluster,
} from './countrysideRules.js';
import { isInLinkedRiver } from './riverRules.js';
import { RAILWAY_LOOP_WAYPOINTS } from './railwayRules.js';

function minDistanceToRail(estate: { x: number; z: number; hw: number; hd: number }) {
  let min = Infinity;
  for (let i = 0; i < RAILWAY_LOOP_WAYPOINTS.length; i++) {
    const a = RAILWAY_LOOP_WAYPOINTS[i];
    const b = RAILWAY_LOOP_WAYPOINTS[(i + 1) % RAILWAY_LOOP_WAYPOINTS.length];
    for (let s = 0; s <= 24; s++) {
      const t = s / 24;
      const rx = a[0] + (b[0] - a[0]) * t;
      const rz = a[1] + (b[1] - a[1]) * t;
      const d = Math.max(0, Math.abs(rx - estate.x) - estate.hw, Math.abs(rz - estate.z) - estate.hd);
      if (d < min) min = d;
    }
  }
  return min;
}

test('all countryside estates lie cleanly outside Crestfall city walls', () => {
  for (const e of COUNTRYSIDE_ESTATES) {
    assert.equal(
      isOutsideWalledCity(e.x, e.z, e.hw, e.hd, 2),
      true,
      `${e.id} overlaps or crowds the walled city`,
    );
  }
});

test('countryside estates do not overlap each other or existing outskirt villas', () => {
  for (let i = 0; i < COUNTRYSIDE_ESTATES.length; i++) {
    const a = COUNTRYSIDE_ESTATES[i];
    assert.ok(
      distanceToOutskirtCluster(a.x, a.z) >= 34,
      `${a.id} is too close to an existing outskirt villa cluster`,
    );
    for (let j = i + 1; j < COUNTRYSIDE_ESTATES.length; j++) {
      const b = COUNTRYSIDE_ESTATES[j];
      assert.equal(estatesOverlap(a, b, 2), false, `${a.id} overlaps ${b.id}`);
    }
  }
});

test('countryside estates stay dry of linked rivers and clear of railway tracks', () => {
  for (const e of COUNTRYSIDE_ESTATES) {
    const railGap = minDistanceToRail(e);
    assert.ok(railGap >= 6, `${e.id} too close to railway (${railGap.toFixed(1)}m)`);
    for (let dx = -e.hw; dx <= e.hw; dx += 4) {
      for (let dz = -e.hd; dz <= e.hd; dz += 4) {
        assert.equal(
          isInLinkedRiver(e.x + dx, e.z + dz, 3.0),
          false,
          `${e.id} touches a linked river channel at (${e.x + dx}, ${e.z + dz})`,
        );
      }
    }
  }
});
