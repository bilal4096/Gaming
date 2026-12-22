import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FRONTIER_REGIONS,
  EXISTING_MAJOR_LANDMARKS,
  aabbOverlap,
} from './frontierRules.js';
import { COUNTRYSIDE_ESTATES, isOutsideWalledCity, distanceToOutskirtCluster } from './countrysideRules.js';
import { isInLinkedRiver } from './riverRules.js';
import { RAILWAY_LOOP_WAYPOINTS } from './railwayRules.js';

function minDistToRail(r: { x: number; z: number; hw: number; hd: number }) {
  let min = Infinity;
  for (let i = 0; i < RAILWAY_LOOP_WAYPOINTS.length; i++) {
    const a = RAILWAY_LOOP_WAYPOINTS[i];
    const b = RAILWAY_LOOP_WAYPOINTS[(i + 1) % RAILWAY_LOOP_WAYPOINTS.length];
    for (let s = 0; s <= 24; s++) {
      const t = s / 24;
      const rx = a[0] + (b[0] - a[0]) * t;
      const rz = a[1] + (b[1] - a[1]) * t;
      const d = Math.max(0, Math.abs(rx - r.x) - r.hw, Math.abs(rz - r.z) - r.hd);
      if (d < min) min = d;
    }
  }
  return min;
}

test('all frontier regions sit cleanly inside MAP_BOUNDS and outside walled city', () => {
  for (const r of FRONTIER_REGIONS) {
    assert.ok(r.x - r.hw >= -418 && r.x + r.hw <= 748, `${r.id} X out of bounds`);
    assert.ok(r.z - r.hd >= -378 && r.z + r.hd <= 618, `${r.id} Z out of bounds`);
    assert.equal(isOutsideWalledCity(r.x, r.z, r.hw, r.hd, 6), true, `${r.id} too close to city wall`);
    assert.ok(distanceToOutskirtCluster(r.x, r.z) >= 50, `${r.id} too close to outskirt villa cluster`);
  }
});

test('frontier regions do not overlap each other, estates, or major landmarks', () => {
  for (let i = 0; i < FRONTIER_REGIONS.length; i++) {
    const a = FRONTIER_REGIONS[i];
    for (let j = i + 1; j < FRONTIER_REGIONS.length; j++) {
      assert.equal(aabbOverlap(a, FRONTIER_REGIONS[j], 8), false, `${a.id} overlaps ${FRONTIER_REGIONS[j].id}`);
    }
    for (const e of COUNTRYSIDE_ESTATES) {
      assert.equal(aabbOverlap(a, e, 6), false, `${a.id} overlaps estate ${e.id}`);
    }
    for (const lm of EXISTING_MAJOR_LANDMARKS) {
      assert.equal(aabbOverlap(a, lm, 6), false, `${a.id} overlaps landmark ${lm.id}`);
    }
  }
});

test('frontier regions stay dry of linked rivers and clear of railway tracks', () => {
  for (const r of FRONTIER_REGIONS) {
    const railGap = minDistToRail(r);
    assert.ok(railGap >= 10, `${r.id} too close to railway (${railGap.toFixed(1)}m)`);
    for (let dx = -r.hw; dx <= r.hw; dx += 4) {
      for (let dz = -r.hd; dz <= r.hd; dz += 4) {
        assert.equal(
          isInLinkedRiver(r.x + dx, r.z + dz, 3.0),
          false,
          `${r.id} touches linked river at (${r.x + dx}, ${r.z + dz})`,
        );
      }
    }
  }
});
