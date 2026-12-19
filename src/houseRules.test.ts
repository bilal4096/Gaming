import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeRoofFeatureLayout,
  computeRoofSurfaceY,
  computeJettiedGroundFaceDepth,
  filterUpperWindowColumns,
  computeOutskirtVillaSlots,
  computeTimberPostXs,
  findPalazzoOverlaps,
} from './houseRules';
import { PIAZZA_PALAZZI } from './cityRules';
import { makeGableRoof, makeHipRoof } from './geometry.js';

test('gable roof ridge, finials, and dormer availability align with Z when w < d', () => {
  const layout = computeRoofFeatureLayout({
    w: 5.0,
    d: 7.2,
    roofH: 2.8,
    isGable: true,
    overhangW: 0.92,
    overhangD: 0.92,
    ridgeThickness: 0.52,
    gableRidgePad: 0.16,
    finialOutset: 0.1,
  });

  assert.equal(layout.ridgeAlongX, false);
  assert.equal(layout.frontSlopeAvailable, false);
  assert.equal(layout.ridgeBox.sx, 0.52);
  assert.ok(layout.ridgeBox.sz > 7.5 && layout.ridgeBox.sz < 8.1);
  assert.deepEqual(layout.finialOffsets, [
    { x: 0, z: -3.7 },
    { x: 0, z: 3.7 },
  ]);
});

test('hip roof finials stay on ridge endpoints and collapse to center when square', () => {
  const wide = computeRoofFeatureLayout({
    w: 16,
    d: 13,
    roofH: 3.5,
    isGable: false,
  });
  assert.equal(wide.ridgeAlongX, true);
  assert.deepEqual(wide.finialOffsets, [
    { x: -1.5, z: 0 },
    { x: 1.5, z: 0 },
  ]);

  const square = computeRoofFeatureLayout({
    w: 14,
    d: 14,
    roofH: 3.5,
    isGable: false,
  });
  assert.deepEqual(square.finialOffsets, [{ x: 0, z: 0 }]);
});

test('chimney roof surface height reaches peak near center on both orientations', () => {
  const yCenterX = computeRoofSurfaceY({ w: 8, d: 7.2, roofH: 3.6, isGable: true, cx: 0, cz: 0 });
  assert.equal(yCenterX, 3.6);

  const yEdgeZ = computeRoofSurfaceY({ w: 5.2, d: 8.0, roofH: 3.4, isGable: true, cx: 1.3, cz: 1.0 });
  assert.ok(Math.abs(yEdgeZ - 1.7) < 0.001);
});

test('jettied ground face depth matches recessed ground plaster front plane', () => {
  const depth = 7.2;
  const frontPlaneZ = -0.18 + (depth - 0.36) / 2;
  const faceDepth = computeJettiedGroundFaceDepth(depth, true);
  assert.ok(Math.abs(faceDepth / 2 - frontPlaneZ) < 1e-6);
  assert.equal(computeJettiedGroundFaceDepth(depth, false), depth);
});

test('bay window suppresses overlapping lowest-storey window column', () => {
  const cols = [-2.05, 0, 2.05];
  assert.deepEqual(filterUpperWindowColumns(cols, 0), [-2.05, 2.05]);
  assert.deepEqual(filterUpperWindowColumns(cols, -2.05), [0, 2.05]);
  assert.deepEqual(filterUpperWindowColumns(cols, null), cols);
});

test('outskirt villa slots guarantee clear gap between variable-width neighbors', () => {
  const widths = [10.4, 9.8, 10.5];
  const slots = computeOutskirtVillaSlots(widths, [0.2, 0.5, 0.1], 2.2);
  for (let i = 1; i < slots.length; i++) {
    const gap = slots[i] - slots[i - 1] - (widths[i - 1] / 2 + widths[i] / 2);
    assert.ok(gap >= 2.2 - 1e-6, `Expected gap >= 2.2, got ${gap}`);
  }
});

test('makeGableRoof and makeHipRoof triangles have outward-pointing normals in both orientations', () => {
  for (const geo of [
    makeGableRoof(10, 6, 3),
    makeGableRoof(6, 10, 3),
    makeHipRoof(10, 6, 3),
    makeHipRoof(6, 10, 3),
  ]) {
    const pos = geo.attributes.position;
    const norm = geo.attributes.normal;
    // Reference point inside the roof volume: (0, 0.5, 0)
    for (let i = 0; i < pos.count; i += 3) {
      const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
      const cy = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3 - 0.5;
      const cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
      const nx = norm.getX(i);
      const ny = norm.getY(i);
      const nz = norm.getZ(i);
      const dot = cx * nx + cy * ny + cz * nz;
      assert.ok(dot > 0, `Expected outward normal, got dot=${dot} at (${cx}, ${cy}, ${cz}) normal (${nx}, ${ny}, ${nz})`);
    }
  }
});

test('timber frame uprights never cross window panes or frames', () => {
  const cols = [-2.05, 0, 2.05];
  const posts = computeTimberPostXs(7.4, cols);
  assert.ok(posts.length >= 4);
  for (const px of posts) {
    for (const wx of cols) {
      assert.ok(Math.abs(px - wx) >= 0.72, `Post at ${px} too close to window at ${wx}`);
    }
  }
});

test('PIAZZA_PALAZZI have zero collisions and at least 1.3m corner clearance', () => {
  const overlaps = findPalazzoOverlaps(PIAZZA_PALAZZI, 1.3);
  assert.deepEqual(overlaps, []);
});

