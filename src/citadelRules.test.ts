import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CITADEL,
  computeCitadelSurfaceHeight,
  buildCitadelColliders,
} from './citadelRules';

interface BoxCollider {
  x: number;
  z: number;
  hw: number;
  hd: number;
  minY?: number;
  maxY?: number;
}

interface CircleCollider {
  x: number;
  z: number;
  r: number;
  minY?: number;
  maxY?: number;
}

function isBlocked(
  x: number,
  z: number,
  feet: number,
  { boxes, circles }: { boxes: BoxCollider[]; circles: CircleCollider[] },
) {
  const radius = 0.45;
  const low = feet + 0.06;
  const high = feet + 1.72;
  for (const b of boxes) {
    if (high < (b.minY ?? -Infinity) || low > (b.maxY ?? Infinity)) continue;
    if (
      x > b.x - b.hw - radius &&
      x < b.x + b.hw + radius &&
      z > b.z - b.hd - radius &&
      z < b.z + b.hd + radius
    ) {
      return true;
    }
  }
  for (const c of circles) {
    if (high < (c.minY ?? -Infinity) || low > (c.maxY ?? Infinity)) continue;
    const reach = c.r + radius;
    const dx = x - c.x;
    const dz = z - c.z;
    if (dx * dx + dz * dz < reach * reach) return true;
  }
  return false;
}

test('Keep Great Hall south doorway is unobstructed and leads smoothly inside', () => {
  const colliders = buildCitadelColliders();
  const doorX = CITADEL.x + CITADEL.keep.localX; // -62
  const approachZ = CITADEL.z + 4.0;
  const thresholdZ = CITADEL.z + 2.0;
  const interiorZ = CITADEL.z - 0.5;

  assert.equal(isBlocked(doorX, approachZ, CITADEL.courtyardY, colliders), false);
  assert.equal(isBlocked(doorX, thresholdZ, CITADEL.keepFloorY, colliders), false);
  assert.equal(isBlocked(doorX, interiorZ, CITADEL.keepFloorY, colliders), false);
  assert.equal(computeCitadelSurfaceHeight(doorX, interiorZ, CITADEL.courtyardY), CITADEL.keepFloorY);

  // Side masonry walls flank the doorway cleanly
  assert.equal(isBlocked(doorX - 3.2, thresholdZ, CITADEL.keepFloorY, colliders), true);
  assert.equal(isBlocked(doorX + 3.2, thresholdZ, CITADEL.keepFloorY, colliders), true);
});

test('East courtyard stair and full 360 curtain ramparts are walkable and guarded by parapets', () => {
  const colliders = buildCitadelColliders();
  const eastStairX = CITADEL.x + 13.4;

  // Step along East Stair from courtyard (-6.8) up to landing (+1.6)
  let prevFeet = CITADEL.courtyardY;
  for (let lz = -6.8; lz <= 1.8; lz += 0.6) {
    const h = computeCitadelSurfaceHeight(eastStairX, CITADEL.z + lz, prevFeet, 0.9);
    assert.ok(h !== null && h >= prevFeet - 0.05 && h <= prevFeet + 0.9);
    assert.equal(isBlocked(eastStairX, CITADEL.z + lz, h, colliders), false);
    prevFeet = h;
  }
  assert.ok(Math.abs(prevFeet - CITADEL.rampartY) < 0.05);

  // Walking along East Wall-Walk & North Wall-Walk stays unobstructed
  for (let lz = -7.0; lz <= 7.0; lz += 2.0) {
    const h = computeCitadelSurfaceHeight(CITADEL.x + 14.9, CITADEL.z + lz, CITADEL.rampartY, 0.9);
    assert.equal(h, CITADEL.rampartY);
    assert.equal(isBlocked(CITADEL.x + 14.9, CITADEL.z + lz, CITADEL.rampartY, colliders), false);
  }
  // North Walk behind Keep & Watchtower
  for (let lx = -12.0; lx <= 12.0; lx += 3.0) {
    const h = computeCitadelSurfaceHeight(CITADEL.x + lx, CITADEL.z - 9.8, CITADEL.rampartY, 0.9);
    assert.equal(h, CITADEL.rampartY);
    assert.equal(isBlocked(CITADEL.x + lx, CITADEL.z - 9.8, CITADEL.rampartY, colliders), false);
  }

  // Outer merlon parapet stops walker from stepping off east wall
  assert.equal(isBlocked(CITADEL.x + 16.0, CITADEL.z, CITADEL.rampartY, colliders), true);
});

test('Gatehouse skywalk and Bastion stair reach East Gatehouse Crown while courtyard beneath stays clear', () => {
  const colliders = buildCitadelColliders();
  const gateX = CITADEL.x;

  // Walking through the gatehouse on the courtyard beneath the skywalk stays at courtyardY
  const beneath = computeCitadelSurfaceHeight(gateX, CITADEL.z + 7.8, CITADEL.courtyardY, 0.9);
  assert.equal(beneath, CITADEL.courtyardY);
  assert.equal(isBlocked(gateX, CITADEL.z + 11.0, CITADEL.courtyardY, colliders), false);

  // Walking across the Gatehouse skywalk at rampart level
  assert.equal(
    computeCitadelSurfaceHeight(gateX, CITADEL.z + 7.8, CITADEL.rampartY, 0.9),
    CITADEL.rampartY,
  );

  // Climb Bastion stair from lx = -3.8 -> +3.2 to East Bastion Crown (22.65)
  let feet = CITADEL.rampartY;
  for (let lx = -3.8; lx <= 3.5; lx += 0.5) {
    const h = computeCitadelSurfaceHeight(CITADEL.x + lx, CITADEL.z + 6.1, feet, 0.9);
    assert.ok(h !== null && h >= feet - 0.05 && h <= feet + 0.9);
    feet = h;
  }
  assert.ok(Math.abs(feet - CITADEL.bastionY) < 0.05);

  const crownH = computeCitadelSurfaceHeight(CITADEL.x + 5.0, CITADEL.z + 11.0, CITADEL.bastionY, 0.9);
  assert.equal(crownH, CITADEL.bastionY);
  assert.equal(isBlocked(CITADEL.x + 5.0, CITADEL.z + 11.0, CITADEL.bastionY, colliders), false);
});
