import * as THREE from 'three';

/**
 * Photorealistic PBR material library with paired tangent-space normal maps,
 * linear roughness maps, clearcoat glazing, and world-space macro shaders to
 * break up large-scale UV repetition and ground architecture in ambient grime.
 */
export function createMaterials(textures) {
  const plasterTints = [
    0xead9be, // warm travertine cream
    0xe0c49a, // sun-baked Tuscan ochre
    0xd3ab82, // aged sienna wash
    0xf0e2cc, // weathered limewash
    0xcf8e6e, // burnt terracotta stucco
    0xbda17a, // raw sandstone buff
    0xaab393, // muted olive-sage plaster
    0xcfa59b, // faded dusty rose
  ];
  const roofTints = [0xffffff, 0xe8cbb4, 0xbfd0c2];

  const plasters = plasterTints.map((color) => {
    const mat = new THREE.MeshStandardMaterial({
      map: textures.plaster,
      normalMap: textures.plasterNormal,
      normalScale: new THREE.Vector2(1.22, 1.22),
      roughnessMap: textures.plasterRough,
      roughness: 1.0,
      metalness: 0.0,
      color,
    });
    applyMasonryWeathering(mat, { dampHeight: 2.1, dampDarken: 0.34, macroAmp: 0.14, scale: 0.14, streakAmp: 0.09, mossAmp: 0.16, roofMode: false });
    return mat;
  });

  const roofMats = roofTints.map((color, index) => {
    const isSlate = index === 1;
    const mat = new THREE.MeshStandardMaterial({
      map: isSlate ? textures.slate : textures.roof,
      normalMap: isSlate ? textures.slateNormal : textures.roofNormal,
      normalScale: new THREE.Vector2(isSlate ? 0.62 : 1.35, isSlate ? 0.62 : 1.35),
      roughnessMap: isSlate ? null : textures.roofRough,
      roughness: isSlate ? 0.88 : 1.0,
      metalness: 0.0,
      envMapIntensity: isSlate ? 0.30 : 0.48,
      color: isSlate ? 0x626b7c : color,
    });
    applyMasonryWeathering(mat, { dampHeight: 0.0, dampDarken: 0.0, macroAmp: 0.16, scale: 0.17, streakAmp: 0.04, mossAmp: 0.0, roofMode: !isSlate });
    return mat;
  });

  const stoneBase = new THREE.MeshStandardMaterial({
    map: textures.ashlar,
    normalMap: textures.ashlarNormal,
    normalScale: new THREE.Vector2(1.32, 1.32),
    roughnessMap: textures.ashlarRough,
    color: 0x9d8d75,
    roughness: 1.0,
  });
  applyMasonryWeathering(stoneBase, { dampHeight: 2.2, dampDarken: 0.34, macroAmp: 0.12, scale: 0.12, streakAmp: 0.08, mossAmp: 0.34, roofMode: false });

  const ashlar = new THREE.MeshStandardMaterial({
    map: textures.ashlar,
    normalMap: textures.ashlarNormal,
    normalScale: new THREE.Vector2(1.42, 1.42),
    roughnessMap: textures.ashlarRough,
    color: 0xd2c4aa,
    roughness: 1.0,
    envMapIntensity: 0.58,
  });
  applyMasonryWeathering(ashlar, { dampHeight: 1.9, dampDarken: 0.28, macroAmp: 0.12, scale: 0.11, streakAmp: 0.08, mossAmp: 0.24, roofMode: false });

  const castleStone = new THREE.MeshStandardMaterial({
    map: textures.ashlar,
    normalMap: textures.ashlarNormal,
    normalScale: new THREE.Vector2(1.52, 1.52),
    roughnessMap: textures.ashlarRough,
    color: 0xc2b296,
    roughness: 1.0,
    envMapIntensity: 0.52,
  });
  applyMasonryWeathering(castleStone, { dampHeight: 2.6, dampDarken: 0.30, macroAmp: 0.14, scale: 0.09, streakAmp: 0.12, mossAmp: 0.38, roofMode: false });

  const viaductStone = new THREE.MeshStandardMaterial({
    map: textures.ashlar,
    normalMap: textures.ashlarNormal,
    normalScale: new THREE.Vector2(1.36, 1.36),
    roughnessMap: textures.ashlarRough,
    color: 0xd4c7ad,
    roughness: 1.0,
  });
  applyMasonryWeathering(viaductStone, { dampHeight: 2.8, dampDarken: 0.34, macroAmp: 0.11, scale: 0.1, streakAmp: 0.10, mossAmp: 0.38, roofMode: false });

  const rock = new THREE.MeshStandardMaterial({
    map: textures.rock,
    normalMap: textures.rockNormal,
    normalScale: new THREE.Vector2(1.3, 1.3),
    roughnessMap: textures.rockRough,
    color: 0xc8c0ae,
    roughness: 1.0,
    metalness: 0.02,
  });

  const windowPane = new THREE.MeshPhysicalMaterial({
    color: 0x0b1620,
    roughness: 0.04,
    metalness: 0.16,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    reflectivity: 1.0,
    envMapIntensity: 2.35,
  });
  applyInteriorGlazingHint(windowPane);

  const windowPaneLit = new THREE.MeshPhysicalMaterial({
    color: 0x452b16,
    emissive: 0xffab58,
    emissiveIntensity: 1.35,
    roughness: 0.14,
    metalness: 0.06,
    clearcoat: 0.9,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.25,
  });
  applyLitGlazingShader(windowPaneLit);

  const foliage = new THREE.MeshStandardMaterial({
    color: 0x36522e,
    roughness: 0.86,
    metalness: 0.0,
    flatShading: false,
  });
  applyFoliageTranslucency(foliage, 0.16);

  const foliageLight = new THREE.MeshStandardMaterial({
    color: 0x5c773e,
    roughness: 0.84,
    metalness: 0.0,
    flatShading: false,
  });
  applyFoliageTranslucency(foliageLight, 0.2);

  const earth = new THREE.MeshStandardMaterial({
    map: textures.grass,
    normalMap: textures.grassNormal,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughnessMap: textures.grassRough,
    color: 0xd9d6ae,
    roughness: 1.0,
  });
  applyTerrainMacroShader(earth);

  return {
    plasters,
    roofMats,
    stoneBase,
    ashlar,
    castleStone,
    viaductStone,
    rock,
    trim: new THREE.MeshStandardMaterial({
      normalMap: textures.plasterNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: textures.plasterRough,
      color: 0xe2d4bc,
      roughness: 0.84,
    }),
    balcony: new THREE.MeshStandardMaterial({
      normalMap: textures.ashlarNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      color: 0xc2b49b,
      roughness: 0.84,
    }),
    mullion: new THREE.MeshStandardMaterial({
      normalMap: textures.woodNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      color: 0x2c241d,
      roughness: 0.46,
      metalness: 0.12,
    }),
    brass: new THREE.MeshStandardMaterial({
      color: 0xd0a852,
      roughness: 0.22,
      metalness: 0.94,
      envMapIntensity: 1.6,
    }),
    windowPane,
    windowPaneLit,
    shutter: new THREE.MeshStandardMaterial({
      normalMap: textures.woodNormal,
      normalScale: new THREE.Vector2(0.6, 0.6),
      color: 0xffffff,
      roughness: 0.72,
    }),
    doorFrame: new THREE.MeshStandardMaterial({
      normalMap: textures.ashlarNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      color: 0xd0c1a6,
      roughness: 0.78,
    }),
    doorPanel: new THREE.MeshPhysicalMaterial({
      map: textures.wood,
      normalMap: textures.woodNormal,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: textures.woodRough,
      color: 0xffffff,
      roughness: 0.82,
      clearcoat: 0.22,
      clearcoatRoughness: 0.42,
    }),
    marble: new THREE.MeshPhysicalMaterial({
      map: textures.marble,
      normalMap: textures.marbleNormal,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: textures.marbleRough,
      color: 0xffffff,
      roughness: 1.0,
      clearcoat: 0.35,
      clearcoatRoughness: 0.25,
      envMapIntensity: 1.15,
    }),
    domeTerracotta: new THREE.MeshStandardMaterial({
      map: textures.roof,
      normalMap: textures.roofNormal,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughnessMap: textures.roofRough,
      color: 0xbe6849,
      roughness: 1.0,
    }),
    domeRib: new THREE.MeshPhysicalMaterial({
      normalMap: textures.marbleNormal,
      normalScale: new THREE.Vector2(0.35, 0.35),
      color: 0xe3d7be,
      roughness: 0.42,
      clearcoat: 0.25,
      clearcoatRoughness: 0.3,
    }),
    gold: new THREE.MeshStandardMaterial({
      color: 0xc99f4e,
      roughness: 0.24,
      metalness: 0.92,
      envMapIntensity: 1.45,
    }),
    stone: new THREE.MeshStandardMaterial({
      normalMap: textures.rockNormal,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap: textures.rockRough,
      color: 0xaa9c86,
      roughness: 0.94,
    }),
    darkStone: new THREE.MeshStandardMaterial({
      normalMap: textures.rockNormal,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: textures.rockRough,
      color: 0x7a6f5e,
      roughness: 0.95,
    }),
    terracotta: new THREE.MeshStandardMaterial({
      normalMap: textures.plasterNormal,
      normalScale: new THREE.Vector2(0.6, 0.6),
      color: 0xa95f43,
      roughness: 0.88,
    }),
    iron: new THREE.MeshStandardMaterial({
      normalMap: textures.rockNormal,
      normalScale: new THREE.Vector2(0.35, 0.35),
      color: 0x262523,
      roughness: 0.44,
      metalness: 0.82,
      envMapIntensity: 1.25,
    }),
    wood: new THREE.MeshStandardMaterial({
      map: textures.wood,
      normalMap: textures.woodNormal,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughnessMap: textures.woodRough,
      roughness: 1.0,
    }),
    awning: new THREE.MeshStandardMaterial({
      map: textures.awning,
      normalMap: textures.fabricNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: textures.fabricRough,
      side: THREE.DoubleSide,
      roughness: 1.0,
    }),
    foliage,
    foliageLight,
    trunk: new THREE.MeshStandardMaterial({
      map: textures.bark,
      normalMap: textures.barkNormal,
      normalScale: new THREE.Vector2(1.3, 1.3),
      roughnessMap: textures.barkRough,
      color: 0xd0c2ae,
      roughness: 1.0,
    }),
    clockDial: new THREE.MeshStandardMaterial({
      map: textures.clockDial,
      roughness: 0.55,
      metalness: 0.08,
    }),
    water: new THREE.MeshPhysicalMaterial({
      color: 0x2a696d,
      normalMap: textures.rockNormal,
      normalScale: new THREE.Vector2(0.18, 0.18),
      roughness: 0.05,
      metalness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      reflectivity: 1.0,
      envMapIntensity: 2.0,
      transparent: true,
      opacity: 0.9,
    }),
    bird: new THREE.MeshBasicMaterial({ color: 0x2b2925 }),
    cloak: new THREE.MeshStandardMaterial({
      normalMap: textures.fabricNormal,
      normalScale: new THREE.Vector2(0.65, 0.65),
      color: 0x28251f,
      roughness: 0.90,
      side: THREE.DoubleSide,
    }),
    cloakLight: new THREE.MeshStandardMaterial({
      normalMap: textures.fabricNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      color: 0x3b3429,
      roughness: 0.88,
    }),
    sash: new THREE.MeshStandardMaterial({
      normalMap: textures.fabricNormal,
      normalScale: new THREE.Vector2(0.5, 0.5),
      color: 0x7c2d26,
      roughness: 0.84,
    }),
    earth,
    hillsNear: (() => {
      const m = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        normalMap: textures.rockNormal,
        normalScale: new THREE.Vector2(0.85, 0.85),
        vertexColors: true,
        roughness: 0.94,
        metalness: 0.0,
        envMapIntensity: 0.35,
        side: THREE.DoubleSide,
        fog: true,
      });
      applyMountainStrataShader(m, 0.045, 0.14);
      return m;
    })(),
    hillsFar: (() => {
      const m = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        normalMap: textures.rockNormal,
        normalScale: new THREE.Vector2(0.7, 0.7),
        vertexColors: true,
        roughness: 0.95,
        metalness: 0.0,
        envMapIntensity: 0.3,
        side: THREE.DoubleSide,
        fog: true,
      });
      applyMountainStrataShader(m, 0.032, 0.11);
      return m;
    })(),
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

function injectWorldPos(shader) {
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      '#include <common>\nvarying vec3 vMacroWorldPos;',
    )
    .replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      #ifdef USE_INSTANCING
        vMacroWorldPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
      #else
        vMacroWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
      #endif`,
    );
}

function applyMasonryWeathering(mat, { dampHeight, dampDarken, macroAmp, scale, streakAmp = 0, mossAmp = 0, roofMode = false }) {
  mat.customProgramCacheKey = () => `masonry-v2-${dampHeight}-${dampDarken}-${macroAmp}-${scale}-${streakAmp}-${mossAmp}-${roofMode ? 1 : 0}`;
  mat.onBeforeCompile = (shader) => {
    injectWorldPos(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vMacroWorldPos;
        float macroNoise2(vec3 p) {
          float a = sin(p.x * 1.13 + p.z * 0.71) * cos(p.y * 0.93 - p.x * 0.47);
          float b = sin(p.z * 2.31 - p.y * 1.41) * cos(p.x * 1.87 + p.z * 0.63);
          return a * 0.6 + b * 0.4;
        }`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float mVar = macroNoise2(vMacroWorldPos * ${scale.toFixed(3)});
        float mFine = macroNoise2(vMacroWorldPos * ${(scale * 3.1).toFixed(3)} + vec3(4.2, 1.7, 9.3));
        diffuseColor.rgb *= (1.0 + mVar * ${macroAmp.toFixed(3)} + mFine * ${(macroAmp * 0.35).toFixed(3)});
        ${
          streakAmp > 0
            ? `float sWave = sin(vMacroWorldPos.x * 1.9 + vMacroWorldPos.z * 1.35) * cos(vMacroWorldPos.x * 3.4 - vMacroWorldPos.z * 2.2);
               float streak = smoothstep(0.32, 0.92, sWave) * smoothstep(1.2, 6.5, max(0.0, vMacroWorldPos.y));
               diffuseColor.rgb *= mix(1.0, ${(1.0 - streakAmp).toFixed(3)}, streak * (0.6 + 0.4 * mVar));`
            : ''
        }
        ${
          roofMode
            ? `float bleach = smoothstep(0.15, 0.85, mVar * 0.5 + 0.5);
               vec3 sunBleach = diffuseColor.rgb * vec3(1.16, 1.03, 0.88);
               vec3 agedTile = diffuseColor.rgb * vec3(0.84, 0.76, 0.68);
               diffuseColor.rgb = mix(agedTile, sunBleach, bleach);
               float lichen = smoothstep(0.55, 0.92, mFine) * (1.0 - bleach * 0.5);
               diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.38, 0.24), lichen * 0.16);`
            : ''
        }
        ${
          dampHeight > 0
            ? `float damp = 1.0 - smoothstep(0.0, ${dampHeight.toFixed(2)}, max(0.0, vMacroWorldPos.y));
               diffuseColor.rgb *= mix(1.0, ${(1.0 - dampDarken).toFixed(2)}, damp * (0.72 + 0.28 * mVar));
               ${
                 mossAmp > 0
                   ? `float mossMask = damp * smoothstep(-0.1, 0.72, mVar + mFine * 0.55);
                      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.68, 0.84, 0.52), mossMask * ${mossAmp.toFixed(2)});`
                   : ''
               }`
            : ''
        }`,
      );
  };
}

function applyTerrainMacroShader(mat) {
  mat.customProgramCacheKey = () => 'terrain-macro-v1';
  mat.onBeforeCompile = (shader) => {
    injectWorldPos(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vMacroWorldPos;
        float tWave(vec2 p) {
          return sin(p.x * 0.045 + cos(p.y * 0.032) * 1.8) * cos(p.y * 0.041 + sin(p.x * 0.027) * 1.6);
        }`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float w1 = tWave(vMacroWorldPos.xz);
        float w2 = tWave(vMacroWorldPos.xz * 2.7 + vec2(17.3, 9.1));
        float macro = clamp(0.5 + 0.35 * w1 + 0.15 * w2, 0.0, 1.0);
        // Blend dry warm Tuscan golden grass with deep olive meadow
        vec3 dryGold = diffuseColor.rgb * vec3(1.16, 1.04, 0.78);
        vec3 lushMoss = diffuseColor.rgb * vec3(0.76, 0.90, 0.68);
        diffuseColor.rgb = mix(lushMoss, dryGold, macro);
        // Forest floor hummus darkening inside Whispering Woods
        float woods = smoothstep(-135.0, -185.0, vMacroWorldPos.x) * (1.0 - smoothstep(20.0, 95.0, abs(vMacroWorldPos.z - 52.0)));
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.68, 0.66, 0.56), woods * 0.65);
        // Damp rich soil bank near River Arno
        float riverDist = abs(vMacroWorldPos.z + 124.0 + sin(vMacroWorldPos.x * 0.024) * 14.0);
        float bankWet = 1.0 - smoothstep(14.0, 28.0, riverDist);
        diffuseColor.rgb *= mix(1.0, 0.76, bankWet * 0.55);`,
      );
  };
}

function applyFoliageTranslucency(mat, strength = 0.16) {
  mat.customProgramCacheKey = () => `foliage-sss-${strength}`;
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vFoliageWorldNormal;\nvarying vec3 vFoliageWorldPos;',
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        #ifdef USE_INSTANCING
          vFoliageWorldNormal = normalize(mat3(modelMatrix * instanceMatrix) * objectNormal);
          vFoliageWorldPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        #else
          vFoliageWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
          vFoliageWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        #endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vFoliageWorldNormal;\nvarying vec3 vFoliageWorldPos;',
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float leafPatch = sin(vFoliageWorldPos.x * 1.4 + vFoliageWorldPos.z * 1.1) * cos(vFoliageWorldPos.y * 1.6);
        diffuseColor.rgb *= (0.94 + 0.12 * leafPatch);`,
      )
      .replace(
        '#include <opaque_fragment>',
        `float crownSky = clamp(vFoliageWorldNormal.y * 0.5 + 0.5, 0.0, 1.0);
        outgoingLight += diffuseColor.rgb * vec3(0.22, 0.28, 0.09) * crownSky * ${strength.toFixed(2)};
        #include <opaque_fragment>`,
      );
  };
}

function applyInteriorGlazingHint(mat) {
  mat.customProgramCacheKey = () => 'window-glazing-v2';
  mat.onBeforeCompile = (shader) => {
    injectWorldPos(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vMacroWorldPos;',
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float seed = fract(sin(dot(floor(vMacroWorldPos.xz * 0.65), vec2(12.9898, 78.233)) + floor(vMacroWorldPos.y * 0.45) * 41.7) * 43758.5453);
        float vertical = fract((vMacroWorldPos.y - 0.15) * 0.55);
        float horiz = fract((vMacroWorldPos.x + vMacroWorldPos.z) * 0.85);
        // Subtle sheer linen curtain edge and deep room ceiling vignette
        float sideDrape = smoothstep(0.0, 0.24, horiz) * smoothstep(1.0, 0.76, horiz);
        float topShade = smoothstep(0.95, 0.25, vertical);
        float coolTint = mix(0.85, 1.25, seed);
        vec3 roomTone = mix(vec3(0.04, 0.045, 0.055), vec3(0.095, 0.075, 0.055), step(0.58, seed));
        float linen = (1.0 - sideDrape) * (0.35 + 0.65 * seed);
        diffuseColor.rgb = mix(diffuseColor.rgb * coolTint, roomTone * (0.65 + 0.35 * topShade), 0.55);
        diffuseColor.rgb += vec3(0.09, 0.085, 0.075) * linen * 0.45;`,
      );
  };
}

function applyLitGlazingShader(mat) {
  mat.customProgramCacheKey = () => 'window-lit-glazing-v1';
  mat.onBeforeCompile = (shader) => {
    injectWorldPos(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vMacroWorldPos;',
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float roomSeed = fract(sin(dot(floor(vMacroWorldPos.xz * 0.55), vec2(19.17, 63.41)) + floor(vMacroWorldPos.y * 0.4) * 29.3) * 43758.5453);
        float wy = fract(vMacroWorldPos.y * 0.52);
        float wx = fract((vMacroWorldPos.x + vMacroWorldPos.z) * 0.78);
        // Warm chandelier glow highest near top-center, falling off behind sheer side curtains
        float centerGlow = exp(-pow((wx - 0.5) * 2.1, 2.0) * 1.45);
        float heightFall = mix(0.55, 1.22, smoothstep(0.05, 0.82, wy));
        float curtainEdge = 0.74 + 0.26 * smoothstep(0.0, 0.22, wx) * smoothstep(1.0, 0.78, wx);
        float tempVar = mix(0.75, 1.18, roomSeed);
        vec3 warmAmber = vec3(1.05, 0.64, 0.28);
        vec3 honeyGold = vec3(1.12, 0.82, 0.46);
        vec3 roomHue = mix(warmAmber, honeyGold, smoothstep(0.25, 0.85, roomSeed));
        float brightness = (0.58 + 0.48 * roomSeed) * heightFall * (0.68 + 0.42 * centerGlow) * curtainEdge;
        totalEmissiveRadiance = roomHue * brightness * 1.45 * tempVar;`,
      );
  };
}

function applyMountainStrataShader(mat, freq = 0.04, strength = 0.14) {
  mat.customProgramCacheKey = () => `mountain-strata-${freq}-${strength}`;
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRidgeWorldPos;\nvarying vec3 vRidgeWorldNormal;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vRidgeWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vRidgeWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRidgeWorldPos;\nvarying vec3 vRidgeWorldNormal;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float rStrata = sin(vRidgeWorldPos.y * ${freq.toFixed(3)} * 3.8 + sin(vRidgeWorldPos.x * 0.015 + vRidgeWorldPos.z * 0.012) * 3.2);
        float rSlope = 1.0 - smoothstep(0.45, 0.85, abs(vRidgeWorldNormal.y));
        diffuseColor.rgb *= (1.0 + rStrata * ${strength.toFixed(3)} * (0.35 + 0.65 * rSlope));
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.86, 0.93, 1.04), rSlope * 0.22);`,
      );
  };
}

