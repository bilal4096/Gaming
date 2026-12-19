import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Safely merges BufferGeometries even when mixing indexed primitives (Box,
 * Cylinder, Cone, Sphere) with non-indexed geometries (Extrude, Icosahedron,
 * custom roofs) or mixed optional attributes (uv, color, normal).
 */
export function mergeSafe(geometries, useGroups = false) {
  const list = (geometries || []).filter(
    (g) => g && g.attributes && g.attributes.position && g.attributes.position.count > 0,
  );
  if (list.length === 0) return null;

  const hasIndexed = list.some((g) => g.index !== null);
  const hasNonIndexed = list.some((g) => g.index === null);
  const normalized =
    hasIndexed && hasNonIndexed
      ? list.map((g) => (g.index !== null ? g.toNonIndexed() : g))
      : list;

  const attrMeta = new Map();
  for (const g of normalized) {
    for (const [name, attr] of Object.entries(g.attributes)) {
      if (!attrMeta.has(name)) {
        attrMeta.set(name, { itemSize: attr.itemSize });
      }
    }
  }

  for (const g of normalized) {
    const count = g.attributes.position.count;
    if (attrMeta.has('normal') && !g.attributes.normal) {
      g.computeVertexNormals();
    }
    if (attrMeta.has('uv') && !g.attributes.uv) {
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
    }
    if (attrMeta.has('color') && !g.attributes.color) {
      const itemSize = attrMeta.get('color').itemSize || 3;
      const cols = new Float32Array(count * itemSize);
      cols.fill(1);
      g.setAttribute('color', new THREE.Float32BufferAttribute(cols, itemSize));
    }
  }

  for (const name of attrMeta.keys()) {
    if (name === 'position' || name === 'normal' || name === 'uv' || name === 'color') continue;
    const allHave = normalized.every((g) => !!g.attributes[name]);
    if (!allHave) {
      for (const g of normalized) {
        if (g.attributes[name]) g.deleteAttribute(name);
      }
    }
  }

  return mergeGeometries(normalized, useGroups);
}

/**
 * Steep gable roof: a ridge along the longer footprint axis with triangular
 * gable ends and consistent tile UVs.
 */
export function makeGableRoof(w, d, h) {
  if (w < d) {
    return makeGableRoof(d, w, h).rotateY(Math.PI / 2);
  }
  const hw = w / 2;
  const hd = d / 2;
  const A = [-hw, 0, -hd];
  const B = [hw, 0, -hd];
  const C = [hw, 0, hd];
  const D = [-hw, 0, hd];
  const E = [-hw, h, 0];
  const F = [hw, h, 0];

  const tris = [
    A, F, B, A, E, F,
    D, F, E, D, C, F,
    A, D, E,
    B, F, C,
  ];

  const positions = [];
  const uvs = [];
  for (const [x, y, z] of tris) {
    positions.push(x, y, z);
    uvs.push((x + z) * 0.34, (y - z) * 0.34);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return geometry;
}

export function makeHipRoof(w, d, h) {
  if (w < d) {
    return makeHipRoof(d, w, h).rotateY(Math.PI / 2);
  }
  const hw = w / 2;
  const hd = d / 2;
  const rx = (w - d) / 2;
  const A = [-hw, 0, -hd];
  const B = [hw, 0, -hd];
  const C = [hw, 0, hd];
  const D = [-hw, 0, hd];
  const E = [-rx, h, 0];
  const F = [rx, h, 0];

  const tris = [
    A, E, F, A, F, B,
    C, F, E, C, E, D,
    A, D, E,
    C, B, F,
  ];

  const positions = [];
  const uvs = [];
  for (const [x, y, z] of tris) {
    positions.push(x, y, z);
    uvs.push((x + z) * 0.42, (y - z) * 0.42);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Assigns triplanar-projected UVs based on vertex positions and normals so
 * procedural rock/stone PBR normal maps stay distortion-free on sculpted meshes.
 */
export function applyTriplanarUVs(geometry, scale = 0.25) {
  const pos = geometry.attributes.position;
  const norm = geometry.attributes.normal;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const nz = Math.abs(norm.getZ(i));
    if (ny >= nx && ny >= nz) {
      uvs[i * 2] = x * scale;
      uvs[i * 2 + 1] = z * scale;
    } else if (nx >= nz) {
      uvs[i * 2] = z * scale;
      uvs[i * 2 + 1] = y * scale;
    } else {
      uvs[i * 2] = x * scale;
      uvs[i * 2 + 1] = y * scale;
    }
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geometry;
}

/**
 * Sculpted granite/limestone rock boulder or outcrop with sedimentary strata,
 * angular fracture planes, smooth normals, triplanar UVs, and slope-based moss.
 */
export function makeSculptedRock(radius, detail = 2, seed = 1.0, options = {}) {
  const {
    scaleX = 1.0,
    scaleY = 0.76,
    scaleZ = 1.0,
    flattenBottom = true,
    mossTop = true,
    uvScale = 0.28,
    baseHex = 0x797264,
    highHex = 0x9b9280,
    mossHex = 0x56693d,
  } = options;

  const geo = new THREE.IcosahedronGeometry(radius, detail);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const dir = v.clone().normalize();

    // Multi-frequency angular strata & fracture planes
    const n1 = Math.sin(dir.x * 3.1 + seed) * Math.cos(dir.z * 2.9 - seed * 0.7);
    const n2 = Math.sin((dir.x + dir.y) * 5.7 + seed * 1.9) * Math.sin((dir.z - dir.y) * 5.3 + seed);
    const strata = Math.sin(dir.y * 9.0 + seed * 2.3) * 0.055;
    const ridge = 1.0 - Math.abs(n1) * 0.24 + n2 * 0.14 + strata;

    v.multiplyScalar(Math.max(0.55, ridge));
    v.x *= scaleX;
    v.y *= scaleY;
    v.z *= scaleZ;

    if (flattenBottom && v.y < -radius * scaleY * 0.42) {
      v.y = -radius * scaleY * 0.42 + (v.y + radius * scaleY * 0.42) * 0.22;
    }
    pos.setXYZ(i, v.x, v.y, v.z);
  }

  geo.computeVertexNormals();
  applyTriplanarUVs(geo, uvScale);

  const norm = geo.attributes.normal;
  const colors = new Float32Array(pos.count * 3);
  const baseC = new THREE.Color(baseHex);
  const highC = new THREE.Color(highHex);
  const mossC = new THREE.Color(mossHex);
  const c = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const ny = norm.getY(i);
    const hT = THREE.MathUtils.clamp((y / (radius * scaleY) + 0.6) * 0.75, 0, 1);
    c.copy(baseC).lerp(highC, hT);
    if (mossTop && ny > 0.48) {
      const m = THREE.MathUtils.smoothstep(ny, 0.48, 0.85) * 0.62;
      c.lerp(mossC, m);
    }
    const crevice = 0.84 + 0.2 * THREE.MathUtils.clamp(ny * 0.5 + 0.5, 0, 1);
    c.multiplyScalar(crevice);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/**
 * Multi-cluster organic Tuscan cypress foliage & fluted trunk parts instead of
 * low-poly stacked cones.
 */
export function buildOrganicCypressParts(foliageList, trunkList, x, z, scale = 1, seed = 0) {
  const trunkH = 2.2 * scale;
  const trunk = new THREE.CylinderGeometry(0.11 * scale, 0.21 * scale, trunkH, 8);
  trunk.translate(x, trunkH * 0.5, z);
  trunkList.push(trunk);

  const tiers = [
    { y: 2.8 * scale, rx: 0.92 * scale, ry: 1.75 * scale, ox: 0.08 * scale, oz: -0.04 * scale },
    { y: 4.55 * scale, rx: 0.84 * scale, ry: 2.15 * scale, ox: -0.06 * scale, oz: 0.07 * scale },
    { y: 6.45 * scale, rx: 0.64 * scale, ry: 1.95 * scale, ox: 0.05 * scale, oz: 0.05 * scale },
    { y: 8.15 * scale, rx: 0.36 * scale, ry: 1.35 * scale, ox: -0.03 * scale, oz: -0.03 * scale },
  ];

  for (let t = 0; t < tiers.length; t++) {
    const tier = tiers[t];
    const tuft = new THREE.IcosahedronGeometry(1.0, 2);
    const p = tuft.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const a = Math.atan2(v.z, v.x);
      const pinch = v.y > 0 ? 1 - v.y * 0.38 : 1 + v.y * 0.14;
      const bough = 1 + 0.16 * Math.sin(a * 5 + seed + t * 1.7) + 0.09 * Math.cos(v.y * 4.5 - seed);
      v.x *= tier.rx * pinch * bough;
      v.y *= tier.ry;
      v.z *= tier.rx * pinch * bough;
      p.setXYZ(i, v.x, v.y, v.z);
    }
    tuft.computeVertexNormals();
    tuft.translate(x + tier.ox, tier.y, z + tier.oz);
    foliageList.push(tuft);
  }
}
