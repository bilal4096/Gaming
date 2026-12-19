import * as THREE from 'three';

/**
 * Hipped roof prism. The ridge follows the longer footprint axis; UVs are
 * projected so the tile texture reads at a consistent scale.
 */
/**
 * Steep gable roof: a ridge along the longer footprint axis with triangular
 * gable ends. This is the fairy-tale silhouette that reads so strongly in the
 * Crestfall reference art.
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
    A, B, F, A, F, E,
    D, E, F, D, F, C,
    A, E, D,
    B, C, F,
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
