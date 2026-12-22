import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VANITAS_REGION,
  VANITAS_AREAS,
  VANITAS_QUEST_STEPS,
  vanitasLocalHeightAt,
  vanitasRegionHeightAt,
  vanitasLocalToWorld,
  computeQuestProgress,
} from './vanitasRegionRules.js';
import { EXISTING_MAJOR_LANDMARKS, aabbOverlap } from './frontierRules.js';
import { isInLinkedRiver } from './riverRules.js';

test('Vanitas Region exceeds main city dimensions and stays clear of existing landmarks', () => {
  const width = VANITAS_REGION.hw * 2;
  const depth = VANITAS_REGION.hd * 2;
  assert.ok(width >= 296, `expected width >= 296, got ${width}`);
  assert.ok(depth >= 228, `expected depth >= 228, got ${depth}`);

  for (const lm of EXISTING_MAJOR_LANDMARKS) {
    assert.equal(
      aabbOverlap(VANITAS_REGION, lm, 8),
      false,
      `Vanitas Region overlaps landmark ${lm.id}`,
    );
  }
});

test('Vanitas Region footprint stays dry of existing river network', () => {
  for (let dx = -VANITAS_REGION.hw; dx <= VANITAS_REGION.hw; dx += 8) {
    for (let dz = -VANITAS_REGION.hd; dz <= VANITAS_REGION.hd; dz += 8) {
      assert.equal(
        isInLinkedRiver(VANITAS_REGION.x + dx, VANITAS_REGION.z + dz, 3.0),
        false,
        `Vanitas Region touches existing river at (${VANITAS_REGION.x + dx}, ${VANITAS_REGION.z + dz})`,
      );
    }
  }
});

test('Vanitas Region heightfield elevates cathedral, estate, windmill, balcony, and carves river low', () => {
  const cathY = vanitasLocalHeightAt(40, -76);
  const estateY = vanitasLocalHeightAt(-58, -58);
  const millY = vanitasLocalHeightAt(-116, -24);
  const chapelY = vanitasLocalHeightAt(98, 74);
  const balconyY = vanitasLocalHeightAt(-92, 102);
  const riverY = vanitasLocalHeightAt(8, 86);

  assert.ok(cathY >= 20, `cathedral ridge should be elevated, got ${cathY}`);
  assert.ok(estateY >= 14, `estate hill should be elevated, got ${estateY}`);
  assert.ok(millY >= 10, `windmill ridge should be elevated, got ${millY}`);
  assert.ok(chapelY >= 7, `chapel crag should be elevated, got ${chapelY}`);
  assert.ok(balconyY >= 14, `balcony overlook should be elevated, got ${balconyY}`);
  assert.ok(riverY < 2.0, `river basin should be carved low, got ${riverY}`);

  // Perimeter tapers smoothly to 0
  assert.equal(vanitasRegionHeightAt(VANITAS_REGION.x + VANITAS_REGION.hw + 2, VANITAS_REGION.z), 0);
  const wp = vanitasLocalToWorld(40, -76);
  assert.equal(Math.abs(vanitasRegionHeightAt(wp.x, wp.z) - cathY) < 0.001, true);
});

test('All 6+ landmark areas map cleanly to quest progression', () => {
  assert.ok(VANITAS_AREAS.length >= 8);
  assert.equal(VANITAS_QUEST_STEPS.length, 8);

  const empty = computeQuestProgress(new Set());
  assert.equal(empty.done, 0);
  assert.equal(empty.total, 8);
  assert.equal(empty.complete, false);
  assert.equal(empty.nextStep?.id, 'vanitas-balcony');

  const mid = computeQuestProgress(new Set(['vanitas-balcony', 'vanitas-roses', 'unknown-id']));
  assert.equal(mid.done, 2);
  assert.equal(mid.percent, 25);
  assert.equal(mid.nextStep?.id, 'vanitas-windmill');

  const full = computeQuestProgress(new Set(VANITAS_QUEST_STEPS.map((s) => s.id)));
  assert.equal(full.done, 8);
  assert.equal(full.complete, true);
  assert.equal(full.nextStep, null);
});
