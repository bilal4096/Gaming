import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALPINE_SPIRES,
  ridgedFbm2D,
  sampleFoothillHeight,
  sampleAlpineHeight,
} from './mountainTerrain.js';

test('ridgedFbm2D produces finite, varied sharp terrain ridges', () => {
  const samples: number[] = [];
  for (let i = 0; i < 40; i++) {
    const v = ridgedFbm2D(i * 0.37, i * 0.23 - 4.1, 6, 19);
    assert.ok(Number.isFinite(v), `non-finite ridge sample at ${i}`);
    assert.ok(v >= 0 && v <= 1.2, `out-of-range ridge sample ${v}`);
    samples.push(v);
  }
  const min = Math.min(...samples);
  const max = Math.max(...samples);
  assert.ok(max - min > 0.35, `expected strong ridge relief variation, got ${max - min}`);
});

test('sampleFoothillHeight creates dramatic peaks and respects valley gaps', () => {
  const gaps = [
    { angle: 0.0, width: 0.44 },
    { angle: 0.897, width: 0.58 },
    { angle: Math.PI / 2, width: 0.62 },
  ];
  const gapH = sampleFoothillHeight(455, -20, 0.6, 0.0, { base: 20, amplitude: 38, seed: 1.7, gaps });
  assert.equal(gapH, -3, 'gap corridor must remain flat below ground');

  const heights: number[] = [];
  for (let i = 0; i < 64; i++) {
    const a = Math.PI + (i / 64) * Math.PI * 0.9; // north/west behind city
    heights.push(sampleFoothillHeight(Math.cos(a) * 455, Math.sin(a) * 455 - 20, 0.62, a, {
      base: 22,
      amplitude: 48,
      seed: 1.7,
      gaps,
    }));
  }
  assert.ok(Math.max(...heights) > 45, `expected tall rocky foothills, got max ${Math.max(...heights)}`);
  assert.ok(Math.max(...heights) - Math.min(...heights) > 18, 'expected rugged elevation contrast');
});

test('sampleAlpineHeight builds towering mountain amphitheater while leaving Vanitas & Lumiere clear', () => {
  const vanitasH = sampleAlpineHeight(560, 32, Math.hypot(560, 52), Math.atan2(52, 560));
  const lumiereH = sampleAlpineHeight(-15, 495, Math.hypot(-15, 515), Math.atan2(515, -15));
  assert.ok(vanitasH <= -5, `Vanitas region must stay clear, got ${vanitasH}`);
  assert.ok(lumiereH <= -5, `Lumiere region must stay clear, got ${lumiereH}`);

  let peakNorth = -Infinity;
  for (let a = -Math.PI; a <= 0; a += 0.08) {
    const r = 1120;
    const h = sampleAlpineHeight(Math.cos(a) * r, Math.sin(a) * r - 20, r, a);
    assert.ok(Number.isFinite(h));
    if (h > peakNorth) peakNorth = h;
  }
  assert.ok(peakNorth > 190, `expected towering northern alpine peaks, got ${peakNorth}`);
  assert.ok(ALPINE_SPIRES.length >= 10, 'expected hero alpine spire array around valley');
});
