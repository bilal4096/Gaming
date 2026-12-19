import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAIN_RIVER,
  WATER_CHANNELS,
  SAMPLED_CHANNELS,
  QUARRY_BRIDGE,
  quarryBridgeHeightAt,
  isOnQuarryBridgeParapet,
  isInLinkedRiver,
} from './riverRules.js';
import { RAILWAY_STATIONS, RAILWAY_LOOP_WAYPOINTS } from './railwayRules.js';

test('all linked channels fuse smoothly into Main River Arno at confluence ends', () => {
  const circuit = SAMPLED_CHANNELS.find((c) => c.id === 'arno-valley-circuit');
  assert.ok(circuit, 'arno-valley-circuit present');
  const first = circuit.samples[0];
  const last = circuit.samples[circuit.samples.length - 1];
  assert.ok(
    Math.abs(first.z - MAIN_RIVER.centerZ(first.x)) < 3,
    `west confluence z=${first.z} joins River Arno z=${MAIN_RIVER.centerZ(first.x)}`,
  );
  assert.ok(
    Math.abs(last.z - MAIN_RIVER.centerZ(last.x)) < 3,
    `east confluence z=${last.z} joins River Arno z=${MAIN_RIVER.centerZ(last.x)}`,
  );

  const frost = SAMPLED_CHANNELS.find((c) => c.id === 'frostcrest-gorge-stream');
  assert.ok(frost, 'frostcrest-gorge-stream present');
  const frostEnd = frost.samples[frost.samples.length - 1];
  assert.ok(
    Math.abs(frostEnd.z - MAIN_RIVER.centerZ(frostEnd.x)) < 4,
    'Frostcrest Glacier Stream flows into River Arno',
  );

  const highland = SAMPLED_CHANNELS.find((c) => c.id === 'east-highland-river');
  assert.ok(highland, 'east-highland-river present');
  const highEnd = highland.samples[highland.samples.length - 1];
  assert.ok(
    Math.abs(highEnd.z - MAIN_RIVER.centerZ(highEnd.x)) < 4,
    'Silverfall-Aurelia Stream flows into River Arno beside Harbor',
  );
});

test('linked rivers reach West Valley, Redrock Quarry, South Gate Valley, Sentinel Ridge, Val dOro, Port Aurelia, Frostcrest, and East Highlands', () => {
  const sampleWaterPoints = [
    ['Main River Arno center', 46, MAIN_RIVER.centerZ(46)],
    ['West Valley canal', -292, -16],
    ['Whispering Woods outer channel', -294, 58],
    ['Sawmill Waterwheel intake', -254, 214.4],
    ['Quarry Bridge river channel', QUARRY_BRIDGE.x, QUARRY_BRIDGE.z],
    ['South Gate Valley river', 15.5, 198],
    ['South of Sentinel Ridge', 158, 240],
    ['East of Val dOro', 380, 68],
    ['East of Port Aurelia Lighthouse', 360, -76],
    ['Frostcrest Gorge Stream', -354, -254],
    ['Silverfall Highland Cataract', 216, -214],
  ];
  for (const [label, x, z] of sampleWaterPoints) {
    assert.equal(isInLinkedRiver(x, z), true, `${label} (${x}, ${z}) must be water`);
  }
});

test('city core, railway stations, and major landmarks stay clear of linked river channels', () => {
  const dryLandmarks = [
    ['Grand Piazza', 0, 0],
    ['High Chapel', 0, -84],
    ['Sentinel Ridge peak', 158, 174],
    ['Val dOro Windmill', 304, 68],
    ['Val dOro Farmhouse', 276, 78],
    ['Frostcrest Ruined Abbey', -282, -256],
    ['Port Aurelia Lighthouse', 332, -102],
    ['Port Aurelia Warehouses', 258, -83],
    ['Sawmill Floor', -254, 224],
    ['Quarry Ledger Pedestal', -250, 230],
    ['Quarry Campfire', -268, 242],
  ];
  for (const [label, x, z] of dryLandmarks) {
    assert.equal(isInLinkedRiver(x, z), false, `${label} (${x}, ${z}) must remain dry`);
  }

  for (const st of RAILWAY_STATIONS) {
    assert.equal(isInLinkedRiver(st.x, st.z, 3.0), false, `Station ${st.name} must remain clear of water`);
  }
  for (const [wx, wz] of RAILWAY_LOOP_WAYPOINTS) {
    assert.equal(isInLinkedRiver(wx, wz, 2.5), false, `Railway waypoint (${wx}, ${wz}) must remain clear of water`);
  }
});

test('Quarry Timber Bridge spans high above water with walkable deck and parapets', () => {
  const midY = quarryBridgeHeightAt(QUARRY_BRIDGE.x, QUARRY_BRIDGE.z);
  assert.ok(midY !== null && midY > 2.2, `bridge deck midY=${midY} clears river surface`);
  assert.equal(quarryBridgeHeightAt(QUARRY_BRIDGE.x, QUARRY_BRIDGE.z + 25), null);
  assert.equal(isOnQuarryBridgeParapet(QUARRY_BRIDGE.x + QUARRY_BRIDGE.width / 2, QUARRY_BRIDGE.z), true);
  assert.equal(isOnQuarryBridgeParapet(QUARRY_BRIDGE.x, QUARRY_BRIDGE.z), false);
});

test('every water channel exposes non-empty smooth sample geometry', () => {
  assert.equal(WATER_CHANNELS.length, 3);
  for (const ch of SAMPLED_CHANNELS) {
    assert.ok(ch.samples.length > 40, `${ch.id} should have smooth sample density`);
  }
});
