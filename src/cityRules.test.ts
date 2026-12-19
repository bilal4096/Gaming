import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CITY_WALL,
  CITY_COURTYARDS,
  CITY_SKY_BRIDGES,
  computeWallRampartHeight,
  validateCourtyards,
  validateSkyBridges,
  hasGarlandSupport,
  summarizeDiscovery,
} from './cityRules';

test('computeWallRampartHeight covers south-east and south-west ramps and wall-tops', () => {
  assert.equal(computeWallRampartHeight(45, 116.5), 0);
  const midSe = computeWallRampartHeight(53.5, 116.5);
  assert.ok(midSe !== null && Math.abs(midSe - CITY_WALL.top * 0.5) < 1e-6);
  assert.equal(computeWallRampartHeight(62, 116.5), CITY_WALL.top);
  assert.equal(computeWallRampartHeight(90, 120.5), CITY_WALL.top);

  assert.equal(computeWallRampartHeight(-45, 116.5), 0);
  const midSw = computeWallRampartHeight(-53.5, 116.5);
  assert.ok(midSw !== null && Math.abs(midSw - CITY_WALL.top * 0.5) < 1e-6);
  assert.equal(computeWallRampartHeight(-62, 116.5), CITY_WALL.top);
  assert.equal(computeWallRampartHeight(-95, 120.5), CITY_WALL.top);

  assert.equal(computeWallRampartHeight(15.5, 120.5), null);
  assert.equal(computeWallRampartHeight(-15.5, 120.5), null);
});

test('computeWallRampartHeight covers east and west inner rampart galleries and ramps', () => {
  assert.equal(computeWallRampartHeight(140.5, 70), 0);
  const midEast = computeWallRampartHeight(140.5, 78.5);
  assert.ok(midEast !== null && Math.abs(midEast - CITY_WALL.top * 0.5) < 1e-6);
  assert.equal(computeWallRampartHeight(140.5, 89), CITY_WALL.top);
  assert.equal(computeWallRampartHeight(143.8, 10), CITY_WALL.top);
  assert.equal(computeWallRampartHeight(143.8, 119.5), CITY_WALL.top);

  assert.equal(computeWallRampartHeight(-140.5, 70), 0);
  assert.equal(computeWallRampartHeight(-140.5, 89), CITY_WALL.top);
  assert.equal(computeWallRampartHeight(-143.8, -40), CITY_WALL.top);
  assert.equal(computeWallRampartHeight(-143.8, 119.5), CITY_WALL.top);

  assert.equal(computeWallRampartHeight(135, 10), null);
  assert.equal(computeWallRampartHeight(-135, 10), null);
});

test('CITY_COURTYARDS contains all 9 unique courtyards outside piazza reserve', () => {
  const result = validateCourtyards(CITY_COURTYARDS);
  assert.equal(result.ok, true);
  assert.equal(result.count, 9);
});

test('CITY_SKY_BRIDGES attach to built townhouse rows on both sides', () => {
  const res = validateSkyBridges(CITY_SKY_BRIDGES, CITY_COURTYARDS);
  assert.equal(res.ok, true);
  assert.equal(res.count, 6);
});

test('hasGarlandSupport rejects courtyards and cross-street intersections', () => {
  // Between (-93, 20) and (-93, 48) -> built on both sides
  assert.equal(hasGarlandSupport(-92, 'x', 34.2, CITY_COURTYARDS), true);
  // Across blacksmith yard (62, 48) -> open courtyard on south side
  assert.equal(hasGarlandSupport(62, 'x', 34.2, CITY_COURTYARDS), false);
  // Cross-street gap at x = -15.5
  assert.equal(hasGarlandSupport(-15.5, 'x', 61.5, CITY_COURTYARDS), false);
  // N-S avenue at x = -15.5 next to tavern_square (-31, 75) -> rejected
  assert.equal(hasGarlandSupport(72, 'z', -15.5, CITY_COURTYARDS), false);
  // N-S avenue at x = 15.5 between (0, 48) and (31, 48) on north row -> supported
  assert.equal(hasGarlandSupport(43, 'z', 15.5, CITY_COURTYARDS), true);
});

test('summarizeDiscovery clamps counts and detects completion', () => {
  const s1 = summarizeDiscovery(new Set(['a', 'b']), 20);
  assert.equal(s1.count, 2);
  assert.equal(s1.total, 20);
  assert.equal(s1.completed, false);

  const s2 = summarizeDiscovery(new Set(['a', 'b', 'c', 'd']), 4);
  assert.equal(s2.completed, true);
  assert.equal(s2.ratio, 1);
});

