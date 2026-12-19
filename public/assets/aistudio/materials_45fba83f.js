import * as THREE from 'three';

/**
 * Shared material palette. Everything is PBR so the single directional
 * sun + hemisphere fill can model the whole city consistently.
 */
export function createMaterials(textures) {
  const plasterTints = [
    0xf2e7d3,
    0xe7d3b3,
    0xdcc0a0,
    0xf4e9d8,
    0xd9a98b,
    0xc9b18c,
    0xb9c1a4,
    0xd8b8b0,
  ];
  const roofTints = [0xffffff, 0xecd2bd, 0xc6d1c8];

  return {
    plasters: plasterTints.map(
      (color) =>
        new THREE.MeshStandardMaterial({
          map: textures.plaster,
          color,
          roughness: 0.94,
          metalness: 0,
        }),
    ),
    roofMats: roofTints.map(
      (color, index) =>
        new THREE.MeshStandardMaterial({
          map: index === 1 ? textures.slate : textures.roof,
          color,
          roughness: 0.93,
          metalness: 0,
        }),
    ),
    stoneBase: new THREE.MeshStandardMaterial({ color: 0xa2947d, roughness: 0.96 }),
    ashlar: new THREE.MeshStandardMaterial({
      map: textures.ashlar,
      color: 0xd8cdb6,
      roughness: 0.95,
    }),
    castleStone: new THREE.MeshStandardMaterial({
      map: textures.ashlar,
      color: 0xbdb097,
      roughness: 0.96,
    }),
    viaductStone: new THREE.MeshStandardMaterial({
      map: textures.ashlar,
      color: 0xd3c6ac,
      roughness: 0.95,
    }),
    trim: new THREE.MeshStandardMaterial({ color: 0xd9cab0, roughness: 0.86 }),
    balcony: new THREE.MeshStandardMaterial({ color: 0xbcae96, roughness: 0.88 }),
    windowPane: new THREE.MeshStandardMaterial({
      color: 0x101619,
      roughness: 0.22,
      metalness: 0.55,
    }),
    windowPaneLit: new THREE.MeshStandardMaterial({
      color: 0x2a2118,
      emissive: 0xffb264,
      emissiveIntensity: 1.5,
      roughness: 0.4,
    }),
    shutter: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }),
    doorFrame: new THREE.MeshStandardMaterial({ color: 0xc8b89c, roughness: 0.86 }),
    doorPanel: new THREE.MeshStandardMaterial({ map: textures.wood, roughness: 0.8 }),
    marble: new THREE.MeshStandardMaterial({
      map: textures.marble,
      color: 0xffffff,
      roughness: 0.7,
    }),
    domeTerracotta: new THREE.MeshStandardMaterial({ color: 0x9e5238, roughness: 0.88 }),
    domeRib: new THREE.MeshStandardMaterial({ color: 0xdfd3ba, roughness: 0.72 }),
    gold: new THREE.MeshStandardMaterial({
      color: 0xb38c46,
      roughness: 0.32,
      metalness: 0.8,
    }),
    stone: new THREE.MeshStandardMaterial({ color: 0xaa9c86, roughness: 0.92 }),
    darkStone: new THREE.MeshStandardMaterial({ color: 0x7e7362, roughness: 0.94 }),
    terracotta: new THREE.MeshStandardMaterial({ color: 0xa95f43, roughness: 0.92 }),
    iron: new THREE.MeshStandardMaterial({
      color: 0x2c2a26,
      roughness: 0.55,
      metalness: 0.45,
    }),
    wood: new THREE.MeshStandardMaterial({ map: textures.wood, roughness: 0.82 }),
    awning: new THREE.MeshStandardMaterial({
      map: textures.awning,
      side: THREE.DoubleSide,
      roughness: 0.95,
    }),
    foliage: new THREE.MeshStandardMaterial({
      color: 0x35502f,
      roughness: 1,
      flatShading: true,
    }),
    foliageLight: new THREE.MeshStandardMaterial({
      color: 0x5d7440,
      roughness: 1,
      flatShading: true,
    }),
    trunk: new THREE.MeshStandardMaterial({ color: 0x5a4532, roughness: 1 }),
    water: new THREE.MeshPhysicalMaterial({
      color: 0x2f6d71,
      roughness: 0.08,
      metalness: 0.12,
      clearcoat: 1,
      clearcoatRoughness: 0.12,
      transparent: true,
      opacity: 0.92,
    }),
    bird: new THREE.MeshBasicMaterial({ color: 0x2b2925 }),
    cloak: new THREE.MeshStandardMaterial({ color: 0x28251f, roughness: 0.92, side: THREE.DoubleSide }),
    cloakLight: new THREE.MeshStandardMaterial({ color: 0x3a342a, roughness: 0.9 }),
    sash: new THREE.MeshStandardMaterial({ color: 0x7c2d26, roughness: 0.85 }),
    earth: new THREE.MeshStandardMaterial({
      map: textures.grass,
      color: 0xd9d6ae,
      roughness: 1,
    }),
    hillsNear: new THREE.MeshBasicMaterial({
      color: 0xffffff,
      vertexColors: true,
      side: THREE.DoubleSide,
      fog: true,
    }),
    hillsFar: new THREE.MeshBasicMaterial({
      color: 0xffffff,
      vertexColors: true,
      side: THREE.DoubleSide,
      fog: true,
    }),
    glowSprite: new THREE.SpriteMaterial({
      map: textures.glow,
      color: 0xffe2b0,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  };
}
