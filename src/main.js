import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

import { createTextures } from './textures.js';
import { createMaterials } from './materials.js';
import { createAtmosphere } from './sky.js';
import { buildWorld } from './city.js';
import { CinematicShader, LightShaftShader } from './postfx.js';
import { createSkyEnvironment, TemporalAAPass } from './cinematic.js';
import { clamp } from './util.js';
import { createAudio } from './audio.js';
import { CITADEL_DISPATCHES } from './citadelRules.js';
import { STATION_PLATFORM, TRAIN_SEATS, TRAIN_TOUR_STOPS, computeTrainScenicAim } from './railwayRules.js';
import {
  buildRdr2AtlasCache,
  renderRdr2Minimap,
  createFullWorldMapController,
  terrainElevationAt,
  MAP_BOUNDS,
} from './worldmap.js';
import {
  VANITAS_REGION,
  vanitasLocalHeightAt,
  computeQuestProgress,
} from './vanitasRegionRules.js';

const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
const gl = renderer.getContext();
const dbgInfo = gl.getExtension('WEBGL_debug_renderer_info');
const gpuRenderer = dbgInfo ? String(gl.getParameter(dbgInfo.UNMASKED_RENDERER_WEBGL) || '') : '';
const isSoftwareGl =
  /SwiftShader|llvmpipe|Software Rasterizer|Subzero/i.test(gpuRenderer) ||
  /SwiftShader|llvmpipe/i.test(String(gl.getParameter(gl.RENDERER) || ''));

const DEFAULT_DPR_CAP = 1.5;
renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, DEFAULT_DPR_CAP));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.58;
renderer.shadowMap.enabled = !isSoftwareGl;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xdcb488, 0.0013);

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.5, 8000);
camera.position.set(92, 50, 62);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(-12, 16, -50);
controls.enableDamping = true;
controls.dampingFactor = 0.05;
controls.enablePan = false;
controls.minDistance = 12;
controls.maxDistance = 560;
controls.maxPolarAngle = Math.PI * 0.7;
controls.autoRotate = false;
controls.autoRotateSpeed = 0.22;
controls.update();

const textures = createTextures(renderer);
const materials = createMaterials(textures);
materials.isSoftwareGl = isSoftwareGl;
const atmosphere = createAtmosphere(scene);
atmosphere.setSun(12, 25);
const world = buildWorld(scene, materials, textures, atmosphere);

const state = {
  cinematic: false,
  ueLook: false,
  eagle: false,
  tween: null,
  eagleMix: 0,
  mood: 'golden',
  weather: 'clear',
  sunElevation: 12,
  sunAzimuth: 25,
  baseExposure: 0.7,
  focusDistance: 34,
  frames: 0,
  frameMs: 16.7,
};

const composer = new EffectComposer(renderer);
const ANISO_SCALE = 0.6;
const UE_DPR_CAP = 1.4;
function renderPixelRatio() {
  if (isSoftwareGl) return 0.75;
  return Math.min(window.devicePixelRatio || 1, state?.ueLook === false ? DEFAULT_DPR_CAP : UE_DPR_CAP);
}
composer.setPixelRatio(renderPixelRatio());
composer.setSize(window.innerWidth, window.innerHeight);
composer.renderTarget1.samples = isSoftwareGl ? 0 : 2;
composer.renderTarget2.samples = isSoftwareGl ? 0 : 2;

const renderPass = new RenderPass(scene, camera);
composer.addPass(renderPass);

// Ground-truth ambient occlusion. Rendering the AO buffer at 60% resolution
// keeps the contact shadows while leaving headroom for the rest of the stack.
const gtao = new GTAOPass(scene, camera, window.innerWidth, window.innerHeight);
gtao.output = GTAOPass.OUTPUT.Default;
gtao.blendIntensity = 0.86;
gtao.updateGtaoMaterial({
  radius: 2.1,
  distanceExponent: 1.35,
  thickness: 1.35,
  scale: 1.25,
  samples: 16,
  distanceFallOff: 1.25,
  screenSpaceRadius: false,
});
gtao.updatePdMaterial({
  lumaPhi: 10,
  depthPhi: 2,
  normalPhi: 3,
  radius: 6,
  rings: 2,
  samples: 12,
});

// Camera-facing sprites have no useful depth or normals for the AO prepass.
// Keep them out of it so lantern halos and ground mist cannot punch dark
// rectangles into the ambient-occlusion buffer.
const gtaoOverrideVisibility = gtao.overrideVisibility.bind(gtao);
gtao.overrideVisibility = function () {
  gtaoOverrideVisibility();
  this.scene.traverse((object) => {
    if (object.isSprite) object.visible = false;
  });
};

composer.addPass(gtao);

// Crepuscular rays add the low sun's volume. Bloom runs immediately after,
// so the shafts inherit the same halation as the sun disc itself.
const lightShafts = new ShaderPass(LightShaftShader);
lightShafts.uniforms.tDepth.value = gtao.depthTexture;
composer.addPass(lightShafts);

const bokeh = new BokehPass(scene, camera, {
  focus: 34,
  aperture: 0.0001,
  maxblur: 0.008,
});
bokeh.enabled = false;
composer.addPass(bokeh);

const bloom = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.45,
  0.75,
  0.82,
);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// Static-camera temporal accumulation (photo mode): sub-pixel jitter plus an
// exponential history buffer, converging on a calm, high-quality image.
const taa = new TemporalAAPass();
taa.enabled = false;
composer.addPass(taa);

const smaa = new SMAAPass(window.innerWidth, window.innerHeight);
composer.addPass(smaa);

const grade = new ShaderPass(CinematicShader);
grade.renderToScreen = true;
composer.addPass(grade);

const environment = createSkyEnvironment(renderer, scene);

/**
 * Keep the expensive buffers in step with the viewport. AO gets its own
 * reduced-resolution targets; everything else follows the composer scale.
 */
function sizeCinematicPasses() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const ratio = renderPixelRatio();
  renderer.setPixelRatio(ratio);
  renderer.setSize(width, height);
  composer.setPixelRatio(ratio);
  composer.setSize(width, height);
  bloom.setSize(
    Math.max(1, Math.round(width * ratio * 0.5)),
    Math.max(1, Math.round(height * ratio * 0.5)),
  );
  if (gtao.enabled) {
    gtao.setSize(
      Math.max(1, Math.round(width * ratio * ANISO_SCALE)),
      Math.max(1, Math.round(height * ratio * ANISO_SCALE)),
    );
  }
  grade.uniforms.uResolution.value.set(width * ratio, height * ratio);
}
if (isSoftwareGl || !state.ueLook) {
  gtao.enabled = false;
  lightShafts.enabled = false;
  smaa.enabled = false;
  bokeh.enabled = false;
  taa.enabled = false;
}
sizeCinematicPasses();

function applyShadowQuality() {
  const shadow = atmosphere.sunLight.shadow;
  const maxSize = renderer.capabilities?.maxTextureSize || 2048;
  const size = !isSoftwareGl && state.ueLook ? Math.min(3072, maxSize) : 2048;
  if (shadow.mapSize.x !== size) {
    shadow.mapSize.set(size, size);
    if (shadow.map) {
      shadow.map.dispose();
      shadow.map = null;
    }
  }
  renderer.shadowMap.needsUpdate = true;
}
applyShadowQuality();

// Fixed-size PointLight pool: keeps exact GPU shader light count constant (no recompiles)
// while evaluating only the nearest active lights around the camera each frame.
const MAX_ACTIVE_POINT_LIGHTS = isSoftwareGl ? 6 : 8;
const pooledSourceLights = [];
scene.traverse((obj) => {
  if (obj.isPointLight) {
    obj.userData._poolOrigVisible = obj.visible;
    obj.visible = false;
    pooledSourceLights.push(obj);
  }
});
const activePointLightPool = [];
for (let i = 0; i < MAX_ACTIVE_POINT_LIGHTS; i++) {
  const pl = new THREE.PointLight(0xffb466, 0, 1, 2);
  pl.position.set(0, -9999, 0);
  pl.castShadow = false;
  scene.add(pl);
  activePointLightPool.push(pl);
}
const _lightWorldPos = new THREE.Vector3();
const _lastShadowSunPos = atmosphere.sunLight.position.clone();
const _lightCandidates = [];
let _lightPoolTimer = 0;
let _shadowRefreshTimer = 0;

function isHierarchyVisible(obj) {
  let cur = obj.parent;
  while (cur) {
    if (!cur.visible) return false;
    cur = cur.parent;
  }
  return true;
}

function updatePointLightPool() {
  const cx = camera.position.x;
  const cy = camera.position.y;
  const cz = camera.position.z;
  _lightCandidates.length = 0;
  for (let i = 0; i < pooledSourceLights.length; i++) {
    const src = pooledSourceLights[i];
    if (src.userData._poolOrigVisible === false || src.intensity <= 0.02) continue;
    if (!isHierarchyVisible(src)) continue;
    src.getWorldPosition(_lightWorldPos);
    const dx = _lightWorldPos.x - cx;
    const dy = _lightWorldPos.y - cy;
    const dz = _lightWorldPos.z - cz;
    const distSq = dx * dx + dy * dy + dz * dz;
    const range = src.distance > 0 ? src.distance : 30;
    const effective = distSq / Math.max(1, range * range * (0.5 + src.intensity * 0.1));
    _lightCandidates.push({ src, x: _lightWorldPos.x, y: _lightWorldPos.y, z: _lightWorldPos.z, score: effective });
  }
  _lightCandidates.sort((a, b) => a.score - b.score);
  for (let i = 0; i < activePointLightPool.length; i++) {
    const dst = activePointLightPool[i];
    const item = _lightCandidates[i];
    if (item) {
      dst.position.set(item.x, item.y, item.z);
      dst.color.copy(item.src.color);
      dst.intensity = item.src.intensity;
      dst.distance = item.src.distance;
      dst.decay = item.src.decay;
    } else {
      dst.intensity = 0;
      dst.position.set(0, -9999, 0);
    }
  }
}
updatePointLightPool();

/**
 * The twelve storybook places of Crestfall. Each destination carries its own
 * camera framing and its own time of day, so the Places gallery is also a
 * mood board: golden arrivals, violet dusk on the walls and blue moonlight
 * over the spires.
 */
const PLACES = [
  {
    id: 'arrival',
    key: '1',
    numeral: 'I',
    name: 'Golden Hour',
    sub: 'Rooftops of the lower borough',
    mood: 'golden',
    sun: [12, 205],
    cinematic: true,
    position: [92, 50, 62],
    target: [-12, 16, -50],
  },
  {
    id: 'citadel',
    key: '2',
    numeral: 'II',
    name: 'The Citadel',
    sub: 'A crown of stone above the river',
    mood: 'golden',
    sun: [15, 120],
    cinematic: true,
    position: [6, 24, -126],
    target: [-52, 18, -172],
  },
  {
    id: 'market',
    key: '3',
    numeral: 'III',
    name: 'Market Day',
    sub: 'Bunting and awnings in the square',
    mood: 'golden',
    sun: [18, 150],
    cinematic: false,
    position: [26, 6.2, 6],
    target: [-12, 4.8, -6],
  },
  {
    id: 'viaduct',
    key: '4',
    numeral: 'IV',
    name: 'The Great Viaduct',
    sub: 'Three arches over the green river',
    mood: 'golden',
    sun: [10, 244],
    cinematic: true,
    position: [86, 10.5, -92],
    target: [46, 5.4, -120],
  },
  {
    id: 'woods',
    key: '5',
    numeral: 'V',
    name: 'Whispering Woods',
    sub: 'The path beyond the west gate',
    mood: 'golden',
    sun: [15, 225],
    cinematic: false,
    position: [-189, 2.9, 56],
    target: [-208, 3.8, 47],
  },
  {
    id: 'silverfall',
    key: '6',
    numeral: 'VI',
    name: 'Silverfall',
    sub: 'The waterfall retreat at dusk',
    mood: 'golden',
    sun: [14, 215],
    cinematic: true,
    position: [101, 8.5, -126],
    target: [118, 12, -159],
  },
  {
    id: 'peaks',
    key: '7',
    numeral: 'VII',
    name: 'High Peaks',
    sub: 'The valley from the sentinel ridge',
    mood: 'golden',
    sun: [20, 210],
    cinematic: true,
    position: [204, 52, 214],
    target: [136, 14, 148],
  },
  {
    id: 'archive',
    key: '8',
    numeral: 'VIII',
    name: 'The Archive',
    sub: 'Charts and candles in the old hall',
    mood: 'golden',
    sun: [16, 150],
    cinematic: false,
    interior: true,
    position: [3.6, 2.75, 23.6],
    target: [8.4, 2.6, 30.5],
  },
  {
    id: 'guard',
    key: '9',
    numeral: 'IX',
    name: 'The Wall Guard',
    sub: 'Spears and braziers at twilight',
    mood: 'twilight',
    sun: [4.5, 245],
    cinematic: false,
    position: [57, 10.5, 128],
    target: [62.5, 8.2, 120.3],
  },
  {
    id: 'gate',
    key: '0',
    numeral: 'X',
    name: 'The South Gate',
    sub: 'Lanterns burning on the old wall',
    mood: 'twilight',
    sun: [3.5, 245],
    cinematic: false,
    position: [15.5, 6.8, 137],
    target: [15.5, 6.6, 120.5],
  },
  {
    id: 'twilight',
    numeral: 'XI',
    name: 'Twilight',
    sub: 'Violet hours over the high chapel',
    mood: 'twilight',
    sun: [3.5, 245],
    cinematic: true,
    position: [-58, 27, 86],
    target: [4, 16, -34],
  },
  {
    id: 'night',
    numeral: 'XII',
    name: 'Nightfall',
    sub: 'Moonrise over the sleeping city',
    mood: 'night',
    sun: [26, 215],
    cinematic: true,
    position: [82, 40, 72],
    target: [-8, 18, -42],
  },
  {
    id: 'harbor',
    numeral: 'XIII',
    name: 'Port Aurelia',
    sub: 'Galleon & beacon on the eastern river',
    mood: 'golden',
    sun: [14, 212],
    cinematic: true,
    position: [326, 17, -70],
    target: [290, 4.5, -112],
  },
  {
    id: 'vineyard',
    numeral: 'XIV',
    name: "Val d'Oro",
    sub: 'Windmill crest and sunlit grapevines',
    mood: 'golden',
    sun: [17, 196],
    cinematic: true,
    position: [262, 24, 42],
    target: [304, 12, 68],
  },
  {
    id: 'quarry',
    numeral: 'XV',
    name: 'Redrock Quarry',
    sub: 'Sandstone cliffs and timber watermill',
    mood: 'golden',
    sun: [15, 232],
    cinematic: false,
    position: [-234, 16, 200],
    target: [-274, 4.5, 240],
  },
  {
    id: 'abbey',
    numeral: 'XVI',
    name: 'Frostcrest Abbey',
    sub: 'Ruined Gothic arches above the pass',
    mood: 'twilight',
    sun: [4.5, 245],
    cinematic: true,
    position: [-246, 28, -214],
    target: [-282, 17, -256],
  },
  {
    id: 'arcade',
    numeral: 'XVII',
    name: 'Guild Arcade',
    sub: 'Colonnaded market pavilion & lanterns',
    mood: 'golden',
    sun: [15, 185],
    cinematic: false,
    position: [14.5, 9.2, 60.5],
    target: [-1.5, 3.8, 75],
  },
  {
    id: 'cloister',
    numeral: 'XVIII',
    name: 'Botanical Cloister',
    sub: 'Octagonal glasshouse & herb gardens',
    mood: 'golden',
    sun: [16, 210],
    cinematic: false,
    position: [-77.5, 11.5, 7.5],
    target: [-93, 4.2, -7],
  },
  {
    id: 'observatory',
    numeral: 'XIX',
    name: "Astronomer's Court",
    sub: 'Verdigris dome & brass armillary',
    mood: 'twilight',
    sun: [4.5, 240],
    cinematic: true,
    position: [77.5, 12.2, -47.0],
    target: [93, 4.8, -61],
  },
  {
    id: 'amphitheater',
    numeral: 'XX',
    name: 'Civic Amphitheater',
    sub: 'Stone tiers & draped theater stage',
    mood: 'twilight',
    sun: [5.0, 235],
    cinematic: true,
    position: [77.5, 13.8, 86.5],
    target: [93, 3.2, 71.5],
  },
  {
    id: 'railway',
    numeral: 'XXI',
    name: 'Railway Station',
    sub: 'South Gate Depot & the Arno Valley Express',
    mood: 'golden',
    sun: [13, 210],
    cinematic: false,
    position: [-2, 8.6, 174],
    target: [15.5, 2.6, 154],
  },
  {
    id: 'orangerie',
    numeral: 'XXII',
    name: 'Medici Orangerie',
    sub: 'Glass conservatory, reflection pool & citrus parterres',
    mood: 'golden',
    sun: [15, 200],
    cinematic: true,
    position: [236, 16, 14],
    target: [206, 4.5, -12],
  },
  {
    id: 'stables',
    numeral: 'XXIII',
    name: 'Royal Stables',
    sub: 'Tuscan stables hall, paddock ring & cypress lane',
    mood: 'golden',
    sun: [16, 208],
    cinematic: false,
    position: [-162, 16, -2],
    target: [-192, 4, -24],
  },
  {
    id: 'wheatfarm',
    numeral: 'XXIV',
    name: 'Golden Wheat Farm',
    sub: 'Terraced grain fields, granary barn & stone silo',
    mood: 'golden',
    sun: [14, 198],
    cinematic: true,
    position: [-98, 16, 168],
    target: [-126, 4, 191],
  },
  {
    id: 'belvedere',
    numeral: 'XXV',
    name: 'Rose Belvedere',
    sub: 'Marble pavilion overlooking the South Valley Arno',
    mood: 'golden',
    sun: [15, 212],
    cinematic: true,
    position: [108, 15, 158],
    target: [80, 4, 178],
  },
  {
    id: 'northterrace',
    numeral: 'XXVI',
    name: 'North Terrace',
    sub: 'Stone lookout colonnade facing the Citadel & Viaduct',
    mood: 'twilight',
    sun: [5, 240],
    cinematic: true,
    position: [88, 16, -200],
    target: [62, 4, -226],
  },
  {
    id: 'pilgrims',
    numeral: 'XXVII',
    name: 'Pilgrims Cloister',
    sub: 'Cypress shrine garden along the Frostcrest road',
    mood: 'twilight',
    sun: [5.5, 236],
    cinematic: false,
    position: [-138, 15, -198],
    target: [-164, 4, -220],
  },
  {
    id: 'arena',
    numeral: 'XXVIII',
    name: 'Tournament Arena',
    sub: 'Elliptical jousting lists & royal crimson pavilion',
    mood: 'golden',
    sun: [15, 204],
    cinematic: true,
    position: [52, 24, 336],
    target: [16, 3, 302],
  },
  {
    id: 'manor',
    numeral: 'XXIX',
    name: 'Belvedere Manor',
    sub: 'Hilltop Tuscan villa, lavender parterres & basin',
    mood: 'golden',
    sun: [16, 195],
    cinematic: true,
    position: [-4, 18, -288],
    target: [-32, 4, -324],
  },
  {
    id: 'bastion',
    numeral: 'XXX',
    name: 'Highland Bastion',
    sub: 'Crenellated watchtower & blazing coastal beacon',
    mood: 'twilight',
    sun: [5.5, 242],
    cinematic: true,
    position: [278, 22, -234],
    target: [312, 6, -268],
  },
  {
    id: 'lavender',
    numeral: 'XXXI',
    name: 'Lavender Fields',
    sub: 'San Michele apiary, cottage & fragrant purple rows',
    mood: 'golden',
    sun: [16, 214],
    cinematic: false,
    position: [-330, 18, 66],
    target: [-362, 3, 32],
  },
  {
    id: 'armillary',
    numeral: 'XXXII',
    name: 'Armillary Plaza',
    sub: 'Rotating brass celestial sphere & solstice obelisks',
    mood: 'twilight',
    sun: [5, 238],
    cinematic: true,
    position: [276, 18, 304],
    target: [304, 4, 274],
  },
  {
    id: 'hamlet',
    numeral: 'XXXIII',
    name: 'Shepherds Hamlet',
    sub: 'Valverde stone cottage, hay barn & grazing flock',
    mood: 'golden',
    sun: [15, 220],
    cinematic: false,
    position: [-128, 16, 336],
    target: [-158, 3, 312],
  },
  {
    id: 'saloum',
    numeral: 'XXXIV',
    name: 'Saloum Sanctum',
    sub: 'Floating arcane spell circles & dual-cast crystal spire',
    mood: 'twilight',
    sun: [5.5, 238],
    cinematic: true,
    position: [174, 24, -270],
    target: [140, 12, -312],
  },
  {
    id: 'vanitas',
    numeral: 'XXXV',
    name: 'Vanitas Pavilion',
    sub: 'Clockwork Gothic arches, blue grimoire & crimson moon',
    mood: 'night',
    sun: [22, 224],
    cinematic: true,
    position: [-122, 19, -264],
    target: [-155, 11, -310],
  },
  {
    id: 'lumiere',
    numeral: 'XXXVI',
    name: 'Lumière',
    sub: 'Full sister capital: Grand Canal, Cathedral, Mont-Lumière & Clocktower',
    mood: 'golden',
    sun: [18, 248],
    cinematic: true,
    position: [142, 34, 514],
    target: [-28, 12, 488],
  },
  {
    id: 'vanitas-region',
    numeral: 'XXXVII',
    name: 'Vanitas Region',
    sub: 'The Land of Night and Roses — Balcony Overlook & Full Moon',
    mood: 'night',
    sun: [18, 200],
    cinematic: true,
    position: [VANITAS_REGION.x - 108, 29, VANITAS_REGION.z + 124],
    target: [VANITAS_REGION.x + 6, 17, VANITAS_REGION.z - 36],
  },
  {
    id: 'vanitas-cathedral',
    numeral: 'XXXVIII',
    name: 'Vanitas Cathedral',
    sub: 'Soaring Gothic spires, rose window & moonlit carillon',
    mood: 'night',
    sun: [20, 210],
    cinematic: true,
    position: [VANITAS_REGION.x + 42, 56, VANITAS_REGION.z - 6],
    target: [VANITAS_REGION.x + 40, 44, VANITAS_REGION.z - 76],
  },
  {
    id: 'vanitas-royal',
    numeral: 'XXXIX',
    name: 'The Royal District',
    sub: 'Tiered cobalt-slate townhouses & glowing amber avenues',
    mood: 'night',
    sun: [20, 215],
    cinematic: true,
    position: [VANITAS_REGION.x + 12, 28, VANITAS_REGION.z + 44],
    target: [VANITAS_REGION.x + 46, 14, VANITAS_REGION.z - 16],
  },
  {
    id: 'vanitas-estate',
    numeral: 'XL',
    name: "Noé's Estate",
    sub: 'Hilltop Gothic château overlooking the twilight rose valley',
    mood: 'night',
    sun: [20, 205],
    cinematic: true,
    position: [VANITAS_REGION.x - 98, 36, VANITAS_REGION.z - 10],
    target: [VANITAS_REGION.x - 58, 24, VANITAS_REGION.z - 58],
  },
  {
    id: 'vanitas-roses',
    numeral: 'XLI',
    name: 'Rose Fields',
    sub: 'Blooming purple & crimson terraces beneath the rotating windmill',
    mood: 'twilight',
    sun: [14, 210],
    cinematic: true,
    position: [VANITAS_REGION.x - 62, 22, VANITAS_REGION.z + 56],
    target: [VANITAS_REGION.x - 108, 12, VANITAS_REGION.z - 8],
  },
  {
    id: 'vanitas-village',
    numeral: 'XLII',
    name: 'Countryside Village',
    sub: 'Riverside waterwheel mill, stone bridges & strolling lanterns',
    mood: 'night',
    sun: [18, 200],
    cinematic: true,
    position: [VANITAS_REGION.x - 36, 16, VANITAS_REGION.z + 104],
    target: [VANITAS_REGION.x + 6, 6, VANITAS_REGION.z + 68],
  },
  {
    id: 'vanitas-chapel',
    numeral: 'XLIII',
    name: 'Forgotten Chapel',
    sub: 'Cliffside Gothic sanctuary above the cascading waterfalls',
    mood: 'night',
    sun: [20, 210],
    cinematic: true,
    position: [VANITAS_REGION.x + 68, 22, VANITAS_REGION.z + 114],
    target: [VANITAS_REGION.x + 98, 16, VANITAS_REGION.z + 74],
  },
];

/**
 * Golden Hour, Twilight and Nightfall are one physical rooftop above the
 * piazza: the same camera, the same ladder and the same Hourstone. Only the
 * painted hour changes.
 */
const ROOFTOP_CAMERA = {
  position: [10.8, 19.4, 33.6],
  target: [-2, 8, -52],
};
for (const id of ['arrival', 'twilight', 'night']) {
  const place = PLACES.find((p) => p.id === id);
  if (place) {
    place.position = [...ROOFTOP_CAMERA.position];
    place.target = [...ROOFTOP_CAMERA.target];
  }
}

const roadsApi = world.roads;
const bridgeLevel = roadsApi?.heightAt?.(46, -118) ?? 5.8;
const castleLevel = roadsApi?.heightAt?.(-56, -168) ?? 10.05;
const wallLevel = roadsApi?.heightAt?.(57, 120.2) ?? 7.05;
const roofLevel = roadsApi?.rooftop?.y ?? 15.99;
const ridgeLevel = roadsApi?.walkSurfaceAt?.(152, 170, 24, 2) ?? 21.7;
const vineyardLevel = roadsApi?.heightAt?.(288, 68) ?? 8.9;
const abbeyLevel = roadsApi?.heightAt?.(-282, -242) ?? 14.5;

/** Feet-level spawn for every place, so flying there and pressing F stays there. */
const WALK_SPAWNS = {
  arrival: { x: 10.5, z: 27.6, y: roofLevel, lookX: -4, lookZ: -60 },
  citadel: { x: -56, z: -168, y: castleLevel, lookX: -61, lookZ: -176 },
  market: { x: 9.5, z: 16, y: 0, lookX: 0, lookZ: -4 },
  viaduct: { x: 46, z: -118, y: bridgeLevel, lookX: 46, lookZ: -150 },
  woods: { x: -189, z: 56, y: 0, lookX: -207, lookZ: 48 },
  silverfall: { x: 108, z: -145, y: 0, lookX: 120, lookZ: -160 },
  peaks: { x: 152, z: 170, y: ridgeLevel, lookX: -20, lookZ: -40 },
  archive: { x: 10.24, z: 22.4, y: 0, lookX: 10.24, lookZ: 30 },
  guard: { x: 57, z: 120.2, y: wallLevel, lookX: 20, lookZ: 20 },
  gate: { x: 15.5, z: 126, y: 0, lookX: 15.5, lookZ: 95 },
  twilight: { x: 10.5, z: 27.6, y: roofLevel, lookX: -4, lookZ: -60 },
  night: { x: 10.5, z: 27.6, y: roofLevel, lookX: -4, lookZ: -60 },
  harbor: { x: 288, z: -96, y: 0.35, lookX: 290, lookZ: -120 },
  vineyard: { x: 288, z: 68, y: vineyardLevel, lookX: 304, lookZ: 68 },
  quarry: { x: -264, z: 234, y: 0, lookX: -288, lookZ: 256 },
  abbey: { x: -282, z: -242, y: abbeyLevel, lookX: -282, lookZ: -266 },
  arcade: { x: 0, z: 66.5, y: 0, lookX: 0, lookZ: 75 },
  cloister: { x: -93, z: 2.2, y: 0, lookX: -93, lookZ: -7 },
  observatory: { x: 86.2, z: -53.2, y: 0, lookX: 93, lookZ: -61 },
  amphitheater: { x: 93, z: 75.2, y: 0, lookX: 93, lookZ: 69.8 },
  railway: { x: 15.5, z: 152.9, y: STATION_PLATFORM.deckY, lookX: 11.5, lookZ: 157.5 },
  orangerie: { x: 206, z: 8, y: 0, lookX: 206, lookZ: -12 },
  stables: { x: -192, z: -2, y: 0, lookX: -192, lookZ: -24 },
  wheatfarm: { x: -126, z: 176, y: 0, lookX: -126, lookZ: 191 },
  belvedere: { x: 80, z: 164, y: 0, lookX: 80, lookZ: 178 },
  northterrace: { x: 62, z: -208, y: 0, lookX: 62, lookZ: -226 },
  pilgrims: { x: -164, z: -202, y: 0, lookX: -164, lookZ: -220 },
  arena: { x: 16, z: 308, y: 0, lookX: 16, lookZ: 286 },
  manor: { x: -32, z: -311, y: 0.48, lookX: -32, lookZ: -329 },
  bastion: { x: 312, z: -252, y: 0.14, lookX: 308, lookZ: -272 },
  lavender: { x: -362, z: 54, y: 0.12, lookX: -362, lookZ: 24 },
  armillary: { x: 304, z: 283, y: 0.6, lookX: 304, lookZ: 274 },
  hamlet: { x: -158, z: 326, y: 0, lookX: -158, lookZ: 308 },
  saloum: { x: 140, z: -292, y: 0.64, lookX: 140, lookZ: -312 },
  vanitas: { x: -155, z: -290, y: 0.66, lookX: -155, lookZ: -310 },
  lumiere: { x: 14, z: 436, y: 1.66, lookX: 14, lookZ: 488 },
  'vanitas-region': {
    x: VANITAS_REGION.x - 92,
    z: VANITAS_REGION.z + 102,
    y: vanitasLocalHeightAt(-92, 102) + 0.1,
    lookX: VANITAS_REGION.x + 36,
    lookZ: VANITAS_REGION.z - 68,
  },
  'vanitas-cathedral': {
    x: VANITAS_REGION.x + 40,
    z: VANITAS_REGION.z - 48,
    y: vanitasLocalHeightAt(40, -48) + 0.1,
    lookX: VANITAS_REGION.x + 40,
    lookZ: VANITAS_REGION.z - 76,
  },
  'vanitas-royal': {
    x: VANITAS_REGION.x + 38,
    z: VANITAS_REGION.z + 2,
    y: vanitasLocalHeightAt(38, 2) + 0.1,
    lookX: VANITAS_REGION.x + 42,
    lookZ: VANITAS_REGION.z - 32,
  },
  'vanitas-estate': {
    x: VANITAS_REGION.x - 58,
    z: VANITAS_REGION.z - 38,
    y: vanitasLocalHeightAt(-58, -38) + 0.1,
    lookX: VANITAS_REGION.x - 58,
    lookZ: VANITAS_REGION.z - 58,
  },
  'vanitas-roses': {
    x: VANITAS_REGION.x - 94,
    z: VANITAS_REGION.z + 26,
    y: vanitasLocalHeightAt(-94, 26) + 0.1,
    lookX: VANITAS_REGION.x - 110,
    lookZ: VANITAS_REGION.z - 12,
  },
  'vanitas-village': {
    x: VANITAS_REGION.x - 10,
    z: VANITAS_REGION.z + 52,
    y: vanitasLocalHeightAt(-10, 52) + 0.1,
    lookX: VANITAS_REGION.x + 10,
    lookZ: VANITAS_REGION.z + 80,
  },
  'vanitas-chapel': {
    x: VANITAS_REGION.x + 92,
    z: VANITAS_REGION.z + 64,
    y: vanitasLocalHeightAt(92, 64) + 0.1,
    lookX: VANITAS_REGION.x + 98,
    lookZ: VANITAS_REGION.z + 74,
  },
};
for (const place of PLACES) place.walk = WALK_SPAWNS[place.id] ?? null;

const presets = {};
for (const place of PLACES) {
  presets[place.id] = {
    ...place,
    position: new THREE.Vector3(...place.position),
    target: new THREE.Vector3(...place.target),
  };
}
const placeByKey = new Map(PLACES.filter((place) => place.key).map((place) => [place.key, place.id]));

/**
 * Colour, fog and exposure per time of day. The sky shader owns the painted
 * gradient; these values keep the haze, hills, bloom and exposure in step.
 */
const MOODS = {
  golden: {
    haze: 1.52,
    bloom: 0.46,
    bloomThreshold: 0.84,
    shaft: 0.14,
    exposure: 0.72,
    fogHigh: 0xf0e0c4,
    fogLow: 0xdcb080,
    sunElevation: 12,
    sunAzimuth: 25,
    hillsNear: 0xffffff,
    hillsFar: 0xffffff,
  },
  twilight: {
    haze: 1.95,
    bloom: 0.68,
    bloomThreshold: 0.7,
    shaft: 0.11,
    exposure: 0.92,
    fogHigh: 0x8b7ea8,
    fogLow: 0xc98996,
    sunElevation: 4,
    sunAzimuth: 248,
    hillsNear: 0xd8babc,
    hillsFar: 0xb3a7bb,
  },
  night: {
    haze: 2.35,
    bloom: 0.84,
    bloomThreshold: 0.58,
    shaft: 0.08,
    exposure: 1.1,
    fogHigh: 0x0e1d3a,
    fogLow: 0x1e385c,
    sunElevation: 26,
    sunAzimuth: 215,
    hillsNear: 0x5b7192,
    hillsFar: 0x47597a,
  },
};

/* ---------------- Memory sequence ---------------- */

const TOUR_DURATION = 84;

// A continuous collision-free grand tour sweeping across all twenty places
// of Crestfall and the expanded frontier, from Golden Hour through Twilight
// to moonlit Nightfall.
const tourWaypoints = [
  { cam: [92, 50, 62], tgt: [-12, 16, -50] },        // 0: Golden Hour
  { cam: [44, 34, 16], tgt: [-6, 10, -24] },         // 1
  { cam: [16, 20, -14], tgt: [-10, 5.5, -6] },       // 2
  { cam: [11.5, 7.2, -10], tgt: [-8, 4.5, -2] },     // 3: Market Day
  { cam: [10.2, 4.0, 6.0], tgt: [9.0, 2.8, 22.0] },   // 4
  { cam: [10.2, 2.7, 15.8], tgt: [8.4, 2.5, 30.2] },  // 5: The Archive portal
  { cam: [12.0, 14.0, 38.0], tgt: [0, 5.0, 68] },    // 6
  { cam: [14.5, 9.2, 60.5], tgt: [-1.5, 3.8, 75] },  // 7: Guild Arcade
  { cam: [-48, 24, 36], tgt: [-82, 8, 10] },         // 8
  { cam: [-77.5, 11.5, 7.5], tgt: [-93, 4.2, -7] },  // 9: Botanical Cloister
  { cam: [-158, 25, 48], tgt: [-196, 6, 48] },       // 10
  { cam: [-189, 5.2, 58], tgt: [-208, 4.0, 47] },    // 11: Whispering Woods
  { cam: [-204, 24, 128], tgt: [-252, 8, 206] },     // 12
  { cam: [-234, 17, 198], tgt: [-274, 4.5, 240] },   // 13: Redrock Quarry
  { cam: [-40, 38, 238], tgt: [24, 14, 130] },       // 14
  { cam: [204, 52, 214], tgt: [136, 14, 148] },      // 15: High Peaks
  { cam: [238, 34, 126], tgt: [296, 12, 74] },       // 16
  { cam: [262, 24, 42], tgt: [304, 12, 68] },        // 17: Val d'Oro
  { cam: [334, 24, -18], tgt: [296, 8, -98] },       // 18
  { cam: [326, 20, -68], tgt: [290, 5.0, -112] },    // 19: Port Aurelia
  { cam: [280, 24, -112], tgt: [220, 8, -118] },     // 20
  { cam: [204, 26, -118], tgt: [124, 11, -148] },    // 21
  { cam: [101, 10.5, -126], tgt: [118, 12, -159] },  // 22: Silverfall
  { cam: [84, 14.5, -108], tgt: [46, 5.4, -120] },   // 23: The Great Viaduct
  { cam: [77.5, 13.5, -47.0], tgt: [93, 4.8, -61] }, // 24: Astronomer's Court
  { cam: [14, 24, -122], tgt: [-44, 18, -168] },     // 25
  { cam: [6, 25, -126], tgt: [-52, 18, -172] },      // 26: The Citadel
  { cam: [-42, 34, -142], tgt: [-76, 18, -180] },    // 27
  { cam: [-148, 36, -196], tgt: [-252, 18, -246] },  // 28
  { cam: [-246, 29, -214], tgt: [-282, 17, -256] },  // 29: Frostcrest Abbey
  { cam: [-186, 28, -56], tgt: [-120, 8, 24] },      // 30
  { cam: [-68, 22, 152], tgt: [15.5, 7, 120.5] },    // 31
  { cam: [-2, 8.6, 174], tgt: [15.5, 2.6, 154] },    // 32: Railway Station
  { cam: [15.5, 9.2, 142], tgt: [15.5, 6.6, 120.5] }, // 33: The South Gate
  { cam: [57, 11.5, 131], tgt: [62.5, 8.2, 120.3] }, // 34: The Wall Guard
  { cam: [77.5, 13.8, 86.5], tgt: [93, 3.2, 71.5] }, // 35: Civic Amphitheater
  { cam: [-8, 25, 136], tgt: [2, 14, 20] },          // 36
  { cam: [-58, 28, 86], tgt: [4, 16, -34] },         // 37: Twilight
  { cam: [20, 42, 88], tgt: [-4, 18, -36] },         // 38: Nightfall ascent
  { cam: [82, 44, 72], tgt: [-8, 18, -42] },         // 39: Nightfall finale
];

const tourCameraPoints = tourWaypoints.map((w) => new THREE.Vector3(...w.cam));
const tourTargetPoints = tourWaypoints.map((w) => new THREE.Vector3(...w.tgt));

const tourCameraCurve = new THREE.CatmullRomCurve3(tourCameraPoints, false, 'centripetal', 0.5);
const tourTargetCurve = new THREE.CatmullRomCurve3(tourTargetPoints, false, 'centripetal', 0.5);
tourCameraCurve.arcLengthDivisions = 1200;
tourTargetCurve.arcLengthDivisions = 1200;

function findCurveU(curve, pt) {
  let bestU = 0;
  let bestD = Infinity;
  const steps = 1600;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const d = curve.getPointAt(u).distanceToSquared(pt);
    if (d < bestD) {
      bestD = d;
      bestU = u;
    }
  }
  return bestU;
}

const TOUR_STOP_SPECS = [
  { at: 0.0, pt: 0, id: 'arrival', index: 'I' },
  { at: 0.055, pt: 3, id: 'market', index: 'II' },
  { at: 0.105, pt: 5, id: 'archive', index: 'III' },
  { at: 0.155, pt: 7, id: 'arcade', index: 'IV' },
  { at: 0.21, pt: 9, id: 'cloister', index: 'V' },
  { at: 0.265, pt: 11, id: 'woods', index: 'VI' },
  { at: 0.315, pt: 13, id: 'quarry', index: 'VII' },
  { at: 0.37, pt: 15, id: 'peaks', index: 'VIII' },
  { at: 0.42, pt: 17, id: 'vineyard', index: 'IX' },
  { at: 0.47, pt: 19, id: 'harbor', index: 'X' },
  { at: 0.525, pt: 22, id: 'silverfall', index: 'XI' },
  { at: 0.575, pt: 23, id: 'viaduct', index: 'XII' },
  { at: 0.625, pt: 24, id: 'observatory', index: 'XIII' },
  { at: 0.675, pt: 26, id: 'citadel', index: 'XIV' },
  { at: 0.72, pt: 29, id: 'abbey', index: 'XV' },
  { at: 0.765, pt: 32, id: 'railway', index: 'XVI' },
  { at: 0.805, pt: 33, id: 'gate', index: 'XVII' },
  { at: 0.845, pt: 34, id: 'guard', index: 'XVIII' },
  { at: 0.885, pt: 35, id: 'amphitheater', index: 'XIX' },
  { at: 0.925, pt: 37, id: 'twilight', index: 'XX' },
  { at: 0.96, pt: 38, id: 'night', index: 'XXI' },
];

const placeById = new Map(PLACES.map((p) => [p.id, p]));
const tourChapters = TOUR_STOP_SPECS.map((stop, idx) => {
  const place = placeById.get(stop.id);
  return {
    at: stop.at,
    u: findCurveU(tourCameraCurve, tourCameraPoints[stop.pt]),
    index: stop.index,
    num: idx + 1,
    id: stop.id,
    label: place?.name ?? stop.id,
    sub: place?.sub ?? '',
    mood: place?.mood ?? 'golden',
    sun: place?.sun ?? null,
  };
});

// Fritsch-Carlson monotone cubic spline mapping normalized tour time k -> spline u
// so every landmark receives balanced screen time regardless of valley distance.
const tourTimeKnots = [
  ...tourChapters.map((c) => ({ k: c.at, u: c.u })),
  { k: 1, u: 1 },
];
const tourTimeTangents = (() => {
  const n = tourTimeKnots.length;
  const d = [];
  for (let i = 0; i < n - 1; i++) {
    const dk = tourTimeKnots[i + 1].k - tourTimeKnots[i].k;
    d.push((tourTimeKnots[i + 1].u - tourTimeKnots[i].u) / Math.max(1e-5, dk));
  }
  const m = new Array(n).fill(0);
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) {
    m[i] = d[i - 1] <= 0 || d[i] <= 0 ? 0 : (d[i - 1] + d[i]) * 0.5;
  }
  for (let i = 0; i < n - 1; i++) {
    if (d[i] <= 0) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const a = m[i] / d[i];
    const b = m[i + 1] / d[i];
    const s = Math.hypot(a, b);
    if (s > 3) {
      const t = 3 / s;
      m[i] = t * a * d[i];
      m[i + 1] = t * b * d[i];
    }
  }
  return m;
})();

function tourCurveU(k) {
  const t = clamp(k, 0, 1);
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const n = tourTimeKnots.length;
  let i = 0;
  while (i < n - 2 && t >= tourTimeKnots[i + 1].k) i++;
  const k0 = tourTimeKnots[i].k;
  const k1 = tourTimeKnots[i + 1].k;
  const h = Math.max(1e-5, k1 - k0);
  const s = clamp((t - k0) / h, 0, 1);
  const s2 = s * s;
  const s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1;
  const h10 = s3 - 2 * s2 + s;
  const h01 = -2 * s3 + 3 * s2;
  const h11 = s3 - s2;
  return clamp(
    h00 * tourTimeKnots[i].u +
      h10 * h * tourTimeTangents[i] +
      h01 * tourTimeKnots[i + 1].u +
      h11 * h * tourTimeTangents[i + 1],
    0,
    1,
  );
}

const tourState = {
  active: false,
  paused: false,
  elapsed: 0,
  duration: TOUR_DURATION,
  stage: null,
  hudWasHidden: false,
};

/* ---------------- On foot ---------------- */

const viewpointSpec = world.viewpoints?.[0] ?? null;

const WALK = {
  eye: 1.7,
  height: 1.7,
  radius: 0.55,
  spawn: new THREE.Vector3(9.5, 1.7, 16),
  speed: 4.4,
  runSpeed: 7.4,
  jumpSpeed: 6.3,
  gravity: 17,
  stepUp: 0.9,
  bounds: { minX: -405, maxX: 405, minZ: -365, maxZ: 365 },
};

const WALK_VIEW = viewpointSpec
  ? {
      base: new THREE.Vector3(viewpointSpec.base.x, WALK.eye, viewpointSpec.base.z),
      ridge: new THREE.Vector3(8.4, roofLevel + WALK.eye, 27.2),
      lookAt: new THREE.Vector3(
        viewpointSpec.lookAt.x,
        viewpointSpec.lookAt.y,
        viewpointSpec.lookAt.z,
      ),
    }
  : null;

const walkState = {
  active: false,
  pointerLocked: false,
  dragging: false,
  activePointer: null,
  lastPointerX: 0,
  lastPointerY: 0,
  yaw: 0,
  pitch: 0.03,
  position: WALK.spawn.clone(),
  velocity: new THREE.Vector2(),
  verticalVelocity: 0,
  grounded: true,
  coyote: 0,
  jumpQueued: false,
  landDip: 0,
  keys: new Set(),
  touch: { forward: false, back: false, left: false, right: false },
  bobPhase: 0,
  fov: 58,
  viewpoint: 'ground',
  transition: null,
  prompt: '',
  interaction: null,
  currentPlace: null,
  lastPlace: null,
  thirdPerson: false,
  photoMode: false,
  photoReturnThird: false,
  spyglass: false,
  ride: null,
  frozen: false,
  onRoof: false,
  stepDistance: 0,
  lastSurface: 'stone',
  saved: null,
};

/* ---------------- UI ---------------- */

const sunInput = document.getElementById('sun');
const hazeInput = document.getElementById('haze');
const bloomInput = document.getElementById('bloom');
const grainInput = document.getElementById('grain');
const sunValue = document.getElementById('sun-val');
const hazeValue = document.getElementById('haze-val');
const bloomValue = document.getElementById('bloom-val');
const grainValue = document.getElementById('grain-val');
const eagleButton = document.getElementById('eagle-toggle');
const cinematicButton = document.getElementById('cinematic-toggle');
const ueButton = document.getElementById('ue-toggle');
const panel = document.getElementById('settings');
const panelToggle = document.getElementById('panel-toggle');
const shotButtons = [...document.querySelectorAll('[data-shot]')];
const tourOverlay = document.getElementById('tour');
const tourButton = document.getElementById('tour-launch');
const tourSkipButton = document.getElementById('tour-skip');
const tourPrevButton = document.getElementById('tour-prev');
const tourPauseButton = document.getElementById('tour-pause');
const tourNextButton = document.getElementById('tour-next');
const tourChapterIndex = document.getElementById('tour-chapter-index');
const tourChapterLabel = document.getElementById('tour-chapter-label');
const tourChapterSub = document.getElementById('tour-chapter-sub');
const tourChapterCount = document.getElementById('tour-chapter-count');
const tourProgressBar = document.getElementById('tour-progress-bar');
const walkButton = document.getElementById('walk-launch');
const walkExitButton = document.getElementById('walk-exit');
const walkHud = document.getElementById('walk-hud');
const walkPrompt = document.getElementById('walk-prompt');
const walkPromptText = document.getElementById('walk-prompt-text');
const walkPadButtons = [...document.querySelectorAll('[data-walk]')];
const trainTourButton = document.getElementById('train-tour-launch');
const trainTourHud = document.getElementById('train-tour-hud');
const trainSeatBadge = document.getElementById('train-seat-label');
const trainStopCount = document.getElementById('train-stop-count');
const trainStopRoman = document.getElementById('train-stop-roman');
const trainStopTitle = document.getElementById('train-stop-title');
const trainStopSub = document.getElementById('train-stop-sub');
const trainPrevButton = document.getElementById('train-prev');
const trainPauseButton = document.getElementById('train-pause');
const trainNextButton = document.getElementById('train-next');
const trainSeatButton = document.getElementById('train-seat');
const trainAutoLookButton = document.getElementById('train-autolook');
const trainSpeedButton = document.getElementById('train-speed');
const trainPhotoButton = document.getElementById('train-photo');
const trainExitButton = document.getElementById('train-exit');
const trainProgressBar = document.getElementById('train-progress-bar');
const moodButtons = [...document.querySelectorAll('[data-mood]')];
const placesButton = document.getElementById('places-launch');
const placesOverlay = document.getElementById('places');
const placesCloseButton = document.getElementById('places-close');
const placesGrid = document.getElementById('places-grid');
const placesModeButtons = [...document.querySelectorAll('[data-places-mode]')];
const placesStampCount = document.getElementById('places-stamp-count');
const walkPlaceLabel = document.querySelector('.walk-place');
const walkStampCount = document.getElementById('walk-stamp-count');
const walkRelicCount = document.getElementById('walk-relic-count');
const walkToast = document.getElementById('walk-toast');
const walkJumpButton = document.getElementById('walk-jump');
const walkViewButton = document.getElementById('walk-view');
const mapCanvas = document.getElementById('walk-map');
const compassCanvas = document.getElementById('walk-compass');
const travelVeil = document.getElementById('travel-veil');
const soundButton = document.getElementById('sound-toggle');
const cycleButton = document.getElementById('cycle-toggle');
const weatherButton = document.getElementById('weather-toggle');
const photoUI = document.getElementById('photo-ui');
const photoShot = document.getElementById('photo-shot');
const photoExit = document.getElementById('photo-exit');
const photoZoom = document.getElementById('photo-zoom');
const photoZoomValue = document.getElementById('photo-zoom-val');
const photoFlash = document.getElementById('photo-flash');
const mapLaunchButton = document.getElementById('map-launch');
const walkMapExpandButton = document.getElementById('walk-map-expand');
const worldMapOverlay = document.getElementById('world-map');
const worldMapStage = document.getElementById('world-map-stage');
const worldMapCanvas = document.getElementById('world-map-canvas');
const worldMapCoords = document.getElementById('world-map-coords');
const worldMapCloseButton = document.getElementById('world-map-close');
const worldMapZoomIn = document.getElementById('world-map-zoom-in');
const worldMapZoomOut = document.getElementById('world-map-zoom-out');
const worldMapReset = document.getElementById('world-map-reset');
const worldMapLayerButtons = [...document.querySelectorAll('[data-map-layer]')];
const worldMapDetailKicker = document.getElementById('world-map-detail-kicker');
const worldMapDetailTitle = document.getElementById('world-map-detail-title');
const worldMapDetailSub = document.getElementById('world-map-detail-sub');
const worldMapDetailMeta = document.getElementById('world-map-detail-meta');
const worldMapFlyButton = document.getElementById('world-map-fly');
const worldMapWalkButton = document.getElementById('world-map-walk');
const worldMapTravelButton = document.getElementById('world-map-travel');
const worldMapClearWpButton = document.getElementById('world-map-clear-wp');
const worldMapStamps = document.getElementById('world-map-stamps');
const worldMapIndex = document.getElementById('world-map-index');
const worldMapItems = [];
let worldMapOpen = false;
let selectedMapPlaceId = null;
const placeCards = [];
let placesMode = 'fly';

const STAMP_KEY = 'crestfall.wayfarer.v1';

function loadStamps() {
  try {
    const raw = window.localStorage.getItem(STAMP_KEY);
    const ids = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

const stamped = loadStamps();

function saveStamps() {
  try {
    window.localStorage.setItem(STAMP_KEY, JSON.stringify([...stamped]));
  } catch {
    // Private mode or a blocked storage API still lets stamps live for the session.
  }
  updateStampDisplays();
}

function setPlacesMode(mode) {
  placesMode = mode === 'walk' ? 'walk' : 'fly';
  for (const button of placesModeButtons) {
    const active = button.dataset.placesMode === placesMode;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  }
  if (placesOverlay) placesOverlay.dataset.mode = placesMode;
}

function updateStampDisplays() {
  if (walkStampCount) {
    walkStampCount.textContent = `${stamped.size} / ${PLACES.length}`;
  }
  if (placesStampCount) {
    placesStampCount.textContent = `${stamped.size} / ${PLACES.length} wayfarer stamps`;
  }
  if (worldMapStamps) {
    worldMapStamps.textContent = `${stamped.size} / ${PLACES.length}`;
  }
  for (const card of placeCards) {
    const has = stamped.has(card.dataset.place);
    card.dataset.stamped = String(has);
    const badge = card.querySelector('.place-stamp');
    if (badge) badge.textContent = has ? 'Stamped' : '';
  }
  for (const item of worldMapItems) {
    const has = stamped.has(item.dataset.place);
    const badge = item.querySelector('.world-map-item-stamp');
    if (badge) badge.textContent = has ? 'Stamped' : '';
  }
  syncWorldMapDetail?.();
}

const RELIC_KEY = 'crestfall.relics.v1';

function loadRelics() {
  try {
    const raw = window.localStorage.getItem(RELIC_KEY);
    const ids = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

const collectedRelics = loadRelics();

function syncRelicMeshes() {
  const relics = world.relics ?? [];
  for (const r of relics) {
    const claimed = collectedRelics.has(r.id);
    if (r.orb) r.orb.visible = !claimed;
    if (r.mesh) r.mesh.visible = !claimed;
    if (r.halo) r.halo.visible = !claimed;
  }
  if (walkRelicCount) {
    const total = relics.length || 24;
    walkRelicCount.textContent = `${collectedRelics.size} / ${total} relics`;
  }
}

function saveRelics() {
  try {
    window.localStorage.setItem(RELIC_KEY, JSON.stringify([...collectedRelics]));
  } catch {
    // Private mode or blocked storage still keeps relics for the session.
  }
  syncRelicMeshes();
}

syncRelicMeshes();

const VANITAS_QUEST_KEY = 'crestfall.vanitasQuest.v1';
const vanitasQuestBtn = document.getElementById('vanitas-quest');
const vqCountEl = document.getElementById('vq-count');
const vqTitleEl = document.getElementById('vq-title');
const vqSubEl = document.getElementById('vq-sub');

function loadVanitasQuest() {
  try {
    const raw = window.localStorage.getItem(VANITAS_QUEST_KEY);
    const ids = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

const vanitasQuestDone = loadVanitasQuest();

function syncVanitasQuestHud() {
  const prog = computeQuestProgress(vanitasQuestDone);
  if (vqCountEl) vqCountEl.textContent = `${prog.done} / ${prog.total}`;
  if (vqTitleEl) {
    vqTitleEl.textContent = prog.complete ? 'Vanitas Region Mastered' : (prog.nextStep?.area ?? 'Explore the Vanitas Region');
  }
  if (vqSubEl) {
    vqSubEl.textContent = prog.complete
      ? 'All 8 moonlit landmarks discovered'
      : (prog.nextStep?.prompt ?? 'The Land of Night and Roses');
  }
}

function completeVanitasQuestStep(id) {
  if (!id || vanitasQuestDone.has(id)) return false;
  vanitasQuestDone.add(id);
  try {
    window.localStorage.setItem(VANITAS_QUEST_KEY, JSON.stringify([...vanitasQuestDone]));
  } catch {
    // Session-only fallback.
  }
  syncVanitasQuestHud();
  return true;
}

if (vanitasQuestBtn) {
  vanitasQuestBtn.addEventListener('click', () => {
    const prog = computeQuestProgress(vanitasQuestDone);
    const targetId = prog.nextStep
      ? (prog.nextStep.id === 'vanitas-balcony' ? 'vanitas-region' : prog.nextStep.id === 'vanitas-windmill' ? 'vanitas-roses' : prog.nextStep.id)
      : 'vanitas-region';
    if (presets[targetId]) {
      flyTo(targetId);
      showToast(
        prog.complete
          ? 'Vanitas Region — Returning to the Balcony Overlook'
          : `Main Quest · ${prog.nextStep.prompt}`,
        3600,
      );
    }
  });
}
syncVanitasQuestHud();

function buildPlacesGallery() {
  if (!placesGrid) return;
  for (const place of PLACES) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'place-card';
    card.dataset.place = place.id;
    card.dataset.mood = place.mood;
    card.dataset.stamped = String(stamped.has(place.id));
    card.innerHTML = `
      <span class="place-numeral">${place.numeral}</span>
      <span class="place-name">${place.name}</span>
      <span class="place-sub">${place.sub}</span>
      <span class="place-mood">${place.mood === 'golden' ? 'Golden hour' : place.mood === 'twilight' ? 'Twilight' : 'Night'}</span>
      <span class="place-stamp">${stamped.has(place.id) ? 'Stamped' : ''}</span>
    `;
    card.addEventListener('click', () => {
      closePlaces();
      if (placesMode === 'walk') walkToPlace(place.id);
      else flyTo(place.id);
    });
    placesGrid.append(card);
    placeCards.push(card);
  }
  updateStampDisplays();
}

function openPlaces() {
  if (!placesOverlay || tourState.active) return;
  if (walkState.photoMode) return;
  closeWorldMap();
  window.clearTimeout(idleTimer);
  controls.autoRotate = false;
  if (walkState.active) {
    walkState.keys.clear();
    walkState.velocity.set(0, 0);
    if (document.pointerLockElement === renderer.domElement) document.exitPointerLock();
  }
  setPlacesMode(walkState.active ? 'walk' : placesMode);
  document.body.classList.add('places-open');
  placesOverlay.setAttribute('aria-hidden', 'false');
  placesButton?.classList.add('is-active');
  updateStampDisplays();
}

function closePlaces() {
  if (!placesOverlay) return;
  if (!document.body.classList.contains('places-open')) return;
  document.body.classList.remove('places-open');
  placesOverlay.setAttribute('aria-hidden', 'true');
  placesButton?.classList.remove('is-active');
  if (state.cinematic && !state.tween && !tourState.active && !walkState.active) {
    scheduleResume(1200);
  }
}

function updateSun() {
  const elevation = parseFloat(sunInput.value);
  state.sunElevation = elevation;
  atmosphere.setSun(elevation, state.sunAzimuth);
  const mood = MOODS[state.mood] || MOODS.golden;
  const warm = 1 - clamp((elevation - 3) / 26, 0, 1);
  scene.fog.color.setHex(mood.fogHigh).lerp(new THREE.Color(mood.fogLow), warm * 0.78);
  sunValue.textContent = `${elevation.toFixed(1)}°`;
}

function applyMood(name, sun = null) {
  const mood = MOODS[name];
  if (!mood) return;
  state.mood = name;
  state.baseExposure = mood.exposure;
  atmosphere.setMood(name);
  document.body.dataset.mood = name;
  renderer.toneMappingExposure = mood.exposure;
  materials.hillsNear.color.setHex(mood.hillsNear);
  materials.hillsFar.color.setHex(mood.hillsFar);

  hazeInput.value = String(mood.haze);
  scene.fog.density = mood.haze / 1000;
  hazeValue.textContent = (mood.haze / 1000).toFixed(4);

  bloomInput.value = String(mood.bloom);
  bloom.strength = mood.bloom;
  bloom.threshold = mood.bloomThreshold;
  bloomValue.textContent = mood.bloom.toFixed(2);

  const target = sun || [mood.sunElevation, mood.sunAzimuth];
  state.sunAzimuth = target[1];
  sunInput.value = String(clamp(target[0], 3, 28));
  updateSun();
  environment.update(atmosphere.palette, atmosphere.sunDirection);

  moodButtons.forEach((button) => {
    const active = button.dataset.mood === name;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  });

  stampMoodPlace(name);
}

function setControlLimits(interior = false) {
  controls.minDistance = interior ? 4 : 12;
  controls.maxDistance = interior ? 9.5 : 560;
  controls.minPolarAngle = interior ? Math.PI * 0.38 : 0;
  controls.maxPolarAngle = interior ? Math.PI * 0.55 : Math.PI * 0.7;
}

function updateHaze() {
  const density = parseFloat(hazeInput.value);
  scene.fog.density = density / 1000;
  hazeValue.textContent = density.toFixed(4);
}

function updateBloom() {
  bloom.strength = parseFloat(bloomInput.value);
  bloomValue.textContent = bloom.strength.toFixed(2);
}

function updateGrain() {
  grade.uniforms.uGrain.value = parseFloat(grainInput.value);
  grainValue.textContent = parseFloat(grainInput.value).toFixed(3);
}

function setEagle(value) {
  state.eagle = value;
  eagleButton.classList.toggle('is-on', value);
  eagleButton.setAttribute('aria-pressed', String(value));
}

function setCinematic(value) {
  state.cinematic = value;
  cinematicButton.classList.toggle('is-on', value);
  cinematicButton.setAttribute('aria-pressed', String(value));
  controls.autoRotate = value && !state.tween && !tourState.active && !walkState.active;
}

/**
 * Toggle the heavyweight "UE look" stack. The palette and IBL stay put; this
 * switches GTAO, light shafts, DOF, TAA, SMAA and the supersampled buffer.
 */
function setUELook(value) {
  state.ueLook = !!value;
  ueButton?.classList.toggle('is-on', state.ueLook);
  ueButton?.setAttribute('aria-pressed', String(state.ueLook));
  gtao.enabled = !isSoftwareGl && state.ueLook;
  lightShafts.enabled = !isSoftwareGl && state.ueLook;
  // DOF is photo-mode only; updateDepthOfField decides per frame.
  bokeh.enabled = false;
  smaa.enabled = !isSoftwareGl && state.ueLook;
  if (!state.ueLook || isSoftwareGl) taa.enabled = false;
  applyShadowQuality();
  sizeCinematicPasses();
}
if (!state.ueLook || isSoftwareGl) {
  ueButton?.classList.remove('is-on');
  ueButton?.setAttribute('aria-pressed', 'false');
}
if (!state.cinematic) {
  cinematicButton?.classList.remove('is-on');
  cinematicButton?.setAttribute('aria-pressed', 'false');
}

function setActiveShot(name) {
  shotButtons.forEach((button) => button.classList.toggle('is-active', button.dataset.shot === name));
  for (const card of placeCards) card.classList.toggle('is-active', card.dataset.place === name);
}

sunInput.addEventListener('input', updateSun);
hazeInput.addEventListener('input', updateHaze);
bloomInput.addEventListener('input', updateBloom);
grainInput.addEventListener('input', updateGrain);
eagleButton.addEventListener('click', () => setEagle(!state.eagle));
cinematicButton.addEventListener('click', () => setCinematic(!state.cinematic));
ueButton?.addEventListener('click', () => setUELook(!state.ueLook));
moodButtons.forEach((button) => {
  button.addEventListener('click', () => applyMood(button.dataset.mood));
});
placesButton?.addEventListener('click', openPlaces);
placesCloseButton?.addEventListener('click', closePlaces);
placesOverlay?.addEventListener('click', (event) => {
  if (event.target === placesOverlay || event.target.classList.contains('places-veil')) {
    closePlaces();
  }
});

panelToggle.addEventListener('click', () => {
  const collapsed = panel.classList.toggle('collapsed');
  panelToggle.setAttribute('aria-expanded', String(!collapsed));
});
if (window.innerWidth < 760) panel.classList.add('collapsed');

shotButtons.forEach((button) => {
  button.addEventListener('click', () => flyTo(button.dataset.shot));
});
tourButton.addEventListener('click', startTour);
tourSkipButton.addEventListener('click', () => endTour(false));
tourPrevButton?.addEventListener('click', () => jumpTourChapter(-1));
tourPauseButton?.addEventListener('click', () => toggleTourPause());
tourNextButton?.addEventListener('click', () => jumpTourChapter(1));

let idleTimer = 0;
function scheduleResume(delay = 8000) {
  window.clearTimeout(idleTimer);
  if (!state.cinematic) return;
  idleTimer = window.setTimeout(() => {
    if (state.cinematic && !state.tween && !tourState.active && !walkState.active) {
      controls.autoRotate = true;
    }
  }, delay);
}

controls.addEventListener('start', () => {
  controls.autoRotate = false;
  window.clearTimeout(idleTimer);
});
controls.addEventListener('end', () => scheduleResume());

function flyTo(name) {
  const preset = presets[name];
  if (!preset || tourState.active || walkState.active) return;
  closePlaces();
  walkState.lastPlace = name;
  applyMood(preset.mood, preset.sun);
  setControlLimits(!!preset.interior);
  controls.autoRotate = false;
  controls.enabled = false;
  state.tween = {
    elapsed: 0,
    duration: 2.4,
    fromPosition: camera.position.clone(),
    toPosition: preset.position.clone(),
    fromTarget: controls.target.clone(),
    toTarget: preset.target.clone(),
  };
  setActiveShot(name);
}

/* ---------------- Tour playback ---------------- */

function applyTour(k) {
  const u = tourCurveU(k);
  const position = tourCameraCurve.getPointAt(u);
  const target = tourTargetCurve.getPointAt(u);
  camera.position.copy(position);
  controls.target.copy(target);
  camera.lookAt(target);
}

function updateTourStage(k) {
  let stage = tourChapters[0];
  for (const chapter of tourChapters) {
    if (k >= chapter.at) stage = chapter;
  }
  if (stage === tourState.stage) return;
  tourState.stage = stage;
  if (stage.mood && stage.mood !== state.mood) {
    applyMood(stage.mood, stage.sun);
  }
  tourChapterIndex.textContent = stage.index;
  tourChapterLabel.textContent = stage.label;
  if (tourChapterSub) tourChapterSub.textContent = stage.sub || '';
  if (tourChapterCount) tourChapterCount.textContent = `${stage.num} / ${tourChapters.length}`;
  if (tourChapterLabel.animate) {
    tourChapterLabel.animate(
      [
        { opacity: 0, transform: 'translateY(3px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 420, easing: 'ease-out' },
    );
  }
}

function toggleTourPause(paused = !tourState.paused) {
  if (!tourState.active) return;
  tourState.paused = !!paused;
  if (tourPauseButton) {
    tourPauseButton.textContent = tourState.paused ? 'Resume' : 'Pause';
    tourPauseButton.setAttribute('aria-pressed', String(tourState.paused));
  }
}

function jumpTourChapter(delta) {
  if (!tourState.active) return;
  const currentIdx = tourState.stage ? Math.max(0, tourChapters.indexOf(tourState.stage)) : 0;
  const nextIdx = clamp(currentIdx + delta, 0, tourChapters.length - 1);
  const nextChapter = tourChapters[nextIdx];
  tourState.elapsed = nextChapter.at * tourState.duration;
  const k = tourState.elapsed / tourState.duration;
  applyTour(k);
  updateTourStage(k);
  tourProgressBar.style.width = `${(k * 100).toFixed(2)}%`;
}

function startTour() {
  if (tourState.active || walkState.active || !document.body.classList.contains('is-ready')) return;

  closePlaces();
  closeWorldMap();
  state.tween = null;
  window.clearTimeout(idleTimer);
  controls.enabled = false;
  controls.autoRotate = false;
  setControlLimits(false);
  applyMood('golden', [12, 205]);

  tourState.active = true;
  tourState.paused = false;
  tourState.elapsed = 0;
  tourState.stage = null;
  tourState.hudWasHidden = document.body.classList.contains('hud-hidden');
  if (tourPauseButton) {
    tourPauseButton.textContent = 'Pause';
    tourPauseButton.setAttribute('aria-pressed', 'false');
  }

  document.body.classList.remove('hud-hidden');
  document.body.classList.add('tour-active');
  tourOverlay.setAttribute('aria-hidden', 'false');
  tourButton.classList.add('is-active');
  setActiveShot(null);
  tourProgressBar.style.width = '0%';
  updateTourStage(0);

  // Cut straight to the opening frame while the black veil is still up.
  applyTour(0);
}

function endTour(completed = false) {
  if (!tourState.active) return;
  tourState.active = false;
  tourState.paused = false;

  document.body.classList.remove('tour-active');
  tourOverlay.setAttribute('aria-hidden', 'true');
  tourButton.classList.remove('is-active');
  tourSkipButton.blur();
  tourProgressBar.style.width = '0%';

  controls.enabled = true;
  controls.update();
  controls.autoRotate = completed && state.cinematic;

  if (tourState.hudWasHidden) document.body.classList.add('hud-hidden');
  if (completed) {
    setActiveShot('night');
  } else {
    setActiveShot(null);
    scheduleResume(2500);
  }
}

function updateTour(rawDt) {
  if (!tourState.active) return;
  if (!tourState.paused) tourState.elapsed += rawDt;

  const k = Math.min(1, tourState.elapsed / tourState.duration);
  applyTour(k);
  updateTourStage(k);
  tourProgressBar.style.width = `${(k * 100).toFixed(2)}%`;

  if (k >= 1) endTour(true);
}

/* ---------------- On-foot playback ---------------- */

function isCoarsePointer() {
  return window.matchMedia('(hover: none), (pointer: coarse)').matches;
}

function lookAngles(from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  return {
    yaw: Math.atan2(-dx, -dz),
    pitch: Math.atan2(dy, Math.hypot(dx, dz)),
  };
}

function lerpAngle(from, to, t) {
  const tau = Math.PI * 2;
  const delta = ((to - from + Math.PI) % tau + tau) % tau - Math.PI;
  return from + delta * t;
}

function wrapAngle(a) {
  const tau = Math.PI * 2;
  return ((a + Math.PI) % tau + tau) % tau - Math.PI;
}

const audio = createAudio();
const moodOrder = ['golden', 'twilight', 'night'];
const moodPlace = { golden: 'arrival', twilight: 'twilight', night: 'night' };
const walkAvatar = createWalkAvatar();
scene.add(walkAvatar);
walkAvatar.visible = false;

let waypoint = null;
let toastTimer = 0;
let travelTimer = 0;
let placeScanTimer = 0;
let mapTimer = 0;
let compassTimer = 0;
let cycleClock = 0;
let cycleEnabled = false;
let weather = 'clear';
let captureRequest = false;
let photoFlashTimer = 0;

const MOOD_NAMES = { golden: 'Golden Hour', twilight: 'Twilight', night: 'Nightfall' };

function nearViewpointBase() {
  if (!WALK_VIEW) return false;
  const dx = walkState.position.x - WALK_VIEW.base.x;
  const dz = walkState.position.z - WALK_VIEW.base.z;
  return dx * dx + dz * dz < 2.35 * 2.35;
}

function onRoof() {
  const r = roadsApi?.rooftop;
  if (!r) return false;
  return (
    Math.abs(walkState.position.x - r.x) <= r.hw + 0.8 &&
    Math.abs(walkState.position.z - r.z) <= r.hd + 0.8 &&
    walkState.position.y - WALK.eye >= r.y - 0.9
  );
}

function isRoofSpot(x, z, feet) {
  const r = roadsApi?.rooftop;
  if (!r) return false;
  return (
    Math.abs(x - r.x) <= r.hw + 0.8 &&
    Math.abs(z - r.z) <= r.hd + 0.8 &&
    feet >= r.y - 0.9
  );
}

function colliderRange(item) {
  return {
    min: item.minY ?? -Infinity,
    max: item.maxY ?? Infinity,
  };
}

function walkBlocked(x, z, feet = walkState.position.y - WALK.eye) {
  const radius = WALK.radius;
  const bodyLow = feet + 0.06;
  const bodyHigh = feet + WALK.height;
  const { boxes, circles } = world.colliders;
  for (const box of boxes) {
    const range = colliderRange(box);
    if (bodyHigh < range.min || bodyLow > range.max) continue;
    if (
      x > box.x - box.hw - radius &&
      x < box.x + box.hw + radius &&
      z > box.z - box.hd - radius &&
      z < box.z + box.hd + radius
    ) {
      return true;
    }
  }
  for (const circle of circles) {
    const range = colliderRange(circle);
    if (bodyHigh < range.min || bodyLow > range.max) continue;
    const dx = x - circle.x;
    const dz = z - circle.z;
    const reach = circle.r + radius;
    if (dx * dx + dz * dz < reach * reach) return true;
  }
  if (roadsApi?.blockedAt?.(x, z)) return true;
  return false;
}

function walkSurfaceAt(x, z, feet, stepUp = WALK.stepUp) {
  if (roadsApi?.walkSurfaceAt) return roadsApi.walkSurfaceAt(x, z, feet, stepUp);
  return 0;
}

function createWalkAvatar() {
  const group = new THREE.Group();
  group.name = 'wayfarer';
  const cloakMat = new THREE.MeshStandardMaterial({ color: 0x64513a, roughness: 0.92 });
  const lightMat = new THREE.MeshStandardMaterial({ color: 0x8d7657, roughness: 0.88 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xc0a46f, roughness: 0.7 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xd9b48b, roughness: 0.95 });

  const torso = new THREE.Mesh(new THREE.ConeGeometry(0.36, 1.05, 8), cloakMat);
  torso.position.y = 1.0;
  torso.castShadow = true;
  group.add(torso);
  const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), lightMat);
  shoulders.scale.set(1.28, 0.62, 0.9);
  shoulders.position.y = 1.38;
  shoulders.castShadow = true;
  group.add(shoulders);
  const hood = new THREE.Mesh(new THREE.SphereGeometry(0.19, 8, 6), cloakMat);
  hood.scale.set(1, 1.05, 1.12);
  hood.position.y = 1.58;
  hood.castShadow = true;
  group.add(hood);
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.115, 8, 6), skinMat);
  face.scale.set(1, 1.04, 0.6);
  face.position.set(0, 1.56, 0.12);
  group.add(face);
  const sash = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.09, 0.34), trimMat);
  sash.position.y = 1.03;
  group.add(sash);

  const legs = [];
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.72, 0.17), cloakMat);
    leg.geometry.translate(0, -0.36, 0);
    leg.position.set(side * 0.13, 0.74, 0);
    leg.castShadow = true;
    group.add(leg);
    legs.push(leg);
  }
  const arms = [];
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.62, 0.14), lightMat);
    arm.geometry.translate(0, -0.31, 0);
    arm.position.set(side * 0.31, 1.32, 0);
    arm.castShadow = true;
    group.add(arm);
    arms.push(arm);
  }
  group.userData = { legs, arms };
  return group;
}

function applyWalkCamera(bob = 0) {
  const w = walkState;
  if (w.thirdPerson && !w.transition && !w.photoMode) {
    const isTrain = w.ride?.type === 'train';
    const headY = w.position.y + (isTrain ? 0.14 : 0.25) + bob * 0.4;
    const dist = isTrain ? 4.8 : 4.4;
    const cp = Math.cos(w.pitch);
    const fx = -Math.sin(w.yaw) * cp;
    const fy = Math.sin(w.pitch);
    const fz = -Math.cos(w.yaw) * cp;
    let cx = w.position.x - fx * dist;
    let cy = headY - fy * dist + 1.1;
    let cz = w.position.z - fz * dist;
    const floor = isTrain ? w.position.y - 1.1 : walkSurfaceAt(cx, cz, headY - WALK.eye, 200);
    if (cy < floor + 0.55) cy = floor + 0.55;
    camera.position.set(cx, cy, cz);
    camera.lookAt(w.position.x, headY, w.position.z);
    return;
  }
  camera.position.set(
    walkState.position.x,
    walkState.position.y + bob,
    walkState.position.z,
  );
  camera.rotation.set(walkState.pitch, walkState.yaw, 0, 'YXZ');
}

function updateWalkFov(dt, running) {
  const target = walkState.photoMode
    ? Number(photoZoom?.value ?? 45)
    : walkState.spyglass
      ? 22
      : 58 + (running ? 6 : 0) + (walkState.thirdPerson ? 3 : 0);
  walkState.fov += (target - walkState.fov) * Math.min(1, dt * 5.5);
  if (Math.abs(camera.fov - walkState.fov) > 0.02) {
    camera.fov = walkState.fov;
    camera.updateProjectionMatrix();
  }
}

function showToast(text, duration = 2600) {
  if (!walkToast) return;
  walkToast.textContent = text;
  walkToast.classList.add('is-visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    walkToast.classList.remove('is-visible');
  }, duration);
}

function stampPlace(id) {
  if (!id || stamped.has(id)) return;
  const place = PLACES.find((p) => p.id === id);
  if (!place) return;
  stamped.add(id);
  saveStamps();
  audio.chime();
  showToast(`Wayfarer stamp · ${place.name}`, 3200);
}

function stampMoodPlace(name = state.mood) {
  if (!walkState.active || !onRoof()) return;
  stampPlace(moodPlace[name] ?? 'arrival');
}

function setWalkPlaceLabel(name) {
  if (!walkPlaceLabel) return;
  walkPlaceLabel.textContent = name ? `Crestfall · ${name}` : 'Crestfall · The Green Valley';
}

function updatePlaceScan(dt) {
  placeScanTimer -= dt;
  if (placeScanTimer > 0) return;
  placeScanTimer = 0.22;
  if (!walkState.active || walkState.transition || walkState.ride) return;

  const feet = walkState.position.y - WALK.eye;
  let best = null;
  let bestDistance = Infinity;
  for (const place of PLACES) {
    const spot = place.walk;
    if (!spot) continue;
    const d = Math.hypot(walkState.position.x - spot.x, walkState.position.z - spot.z);
    if (d > 23 || Math.abs(feet - spot.y) > 8) continue;
    if (d < bestDistance) {
      best = place;
      bestDistance = d;
    }
  }
  if (best && best.id !== walkState.currentPlace) {
    walkState.currentPlace = best.id;
    setWalkPlaceLabel(best.name);
    stampPlace(best.id);
  } else if (!best && walkState.currentPlace !== null) {
    walkState.currentPlace = null;
    setWalkPlaceLabel(null);
  }
}

function rotateWalk(dx, dy, sensitivity = 0.0022) {
  walkState.yaw -= dx * sensitivity;
  walkState.pitch = clamp(walkState.pitch - dy * sensitivity, -1.15, 1.15);
  if (walkState.yaw > Math.PI) walkState.yaw -= Math.PI * 2;
  else if (walkState.yaw < -Math.PI) walkState.yaw += Math.PI * 2;
  if (walkState.ride?.type === 'train' && (Math.abs(dx) > 0.2 || Math.abs(dy) > 0.2)) {
    walkState.ride.manualLookUntil = clock.elapsedTime + 5.0;
  }
}

/* ---------------- Rooftop ladder ---------------- */

function startViewpointTransition(type) {
  if (!walkState.active || !WALK_VIEW || walkState.transition) return;
  if (type === 'up' && (onRoof() || !nearViewpointBase())) return;
  if (type === 'down' && !onRoof()) return;

  const ridge = WALK_VIEW.ridge.clone();
  const base = WALK_VIEW.base.clone();
  const ladderMid = new THREE.Vector3(base.x, 6.6, base.z + 0.3);
  const wallTop = new THREE.Vector3(base.x, 11.9, base.z + 0.5);
  const eave = new THREE.Vector3(base.x - 0.9, 13.5, base.z + 2.7);
  const points =
    type === 'up'
      ? [walkState.position.clone(), base.clone(), ladderMid, wallTop, eave, ridge]
      : [walkState.position.clone(), eave, wallTop, ladderMid, base.clone()];

  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal', 0.5);
  curve.arcLengthDivisions = 500;

  const vista = lookAngles(ridge, WALK_VIEW.lookAt);
  const target = type === 'up' ? vista : { yaw: 0.18, pitch: 0.01 };

  walkState.transition = {
    type,
    curve,
    elapsed: 0,
    duration: type === 'up' ? 2.9 : 2.3,
    fromYaw: walkState.yaw,
    fromPitch: walkState.pitch,
    toYaw: target.yaw,
    toPitch: target.pitch,
  };
  walkState.velocity.set(0, 0);
  walkState.verticalVelocity = 0;
  walkState.grounded = true;
  walkState.keys.clear();
  walkState.thirdPerson = false;
  walkViewButton?.classList.remove('is-active');
  walkViewButton?.setAttribute('aria-pressed', 'false');
  walkAvatar.visible = false;
  updateWalkInteraction();
}

function toggleWalkViewpoint() {
  if (!walkState.active || walkState.transition || walkState.ride) return;
  if (onRoof()) startViewpointTransition('down');
  else startViewpointTransition('up');
}

/* ---------------- Rides ---------------- */

const ferrySouthAnchor = roadsApi?.ferry?.south
  ? { x: roadsApi.ferry.south.x, z: roadsApi.ferry.south.z + 4.6 }
  : null;
const ferryNorthAnchor = roadsApi?.ferry?.north
  ? { x: roadsApi.ferry.north.x, z: roadsApi.ferry.north.z - 4.6 }
  : null;
const inclineBase = roadsApi?.incline?.base ?? new THREE.Vector3(-72, 0.2, -136);
const inclineTop = roadsApi?.incline?.top ?? new THREE.Vector3(-66, 10.15, -156);

function ferryDeckY() {
  return 0.12 + 0.045 + 0.76 + WALK.eye;
}

function startFerryRide(fromSouth) {
  if (!walkState.active || walkState.ride || !roadsApi?.ferry) return;
  walkState.ride = { type: 'ferry', fromSouth, t: 0, duration: 15.5 };
  walkState.velocity.set(0, 0);
  walkState.verticalVelocity = 0;
  walkState.grounded = true;
  walkState.transition = null;
  walkState.keys.clear();
  audio.bell();
  showToast(fromSouth ? 'Crossing the green river · north bank' : 'Crossing the green river · south bank');
  updateWalkInteraction();
}

function startInclineRide(direction) {
  if (!walkState.active || walkState.ride) return;
  const up = direction === 'up';
  walkState.ride = { type: 'incline', up, t: 0, duration: 6.4 };
  walkState.velocity.set(0, 0);
  walkState.verticalVelocity = 0;
  walkState.grounded = true;
  walkState.transition = null;
  walkState.keys.clear();
  audio.bell();
  showToast(up ? 'The castle lift climbs the crag' : 'The castle lift descends to the river road');
  updateWalkInteraction();
}

function syncTrainTourHud() {
  const ride = walkState.ride;
  if (ride?.type !== 'train' || !world.railway) return;
  const seat = TRAIN_SEATS[ride.seatIndex] ?? TRAIN_SEATS[0];
  const status = world.railway.getTourStatus?.() ?? {
    stop: TRAIN_TOUR_STOPS[0],
    index: 0,
    total: TRAIN_TOUR_STOPS.length,
    progress: 0,
  };
  if (trainSeatBadge) trainSeatBadge.textContent = seat.label;
  if (trainSeatButton) trainSeatButton.textContent = `Seat: ${seat.shortLabel}`;
  if (trainStopRoman) trainStopRoman.textContent = status.stop.roman;
  if (trainStopTitle) trainStopTitle.textContent = status.stop.title;
  if (trainStopSub) trainStopSub.textContent = status.stop.subtitle;
  if (trainStopCount) trainStopCount.textContent = `${status.index + 1} / ${status.total}`;
  if (trainProgressBar) trainProgressBar.style.width = `${(status.progress * 100).toFixed(2)}%`;
  if (trainPauseButton) {
    trainPauseButton.textContent = ride.paused ? 'Resume' : 'Pause';
    trainPauseButton.classList.toggle('is-active', !!ride.paused);
    trainPauseButton.setAttribute('aria-pressed', String(!!ride.paused));
  }
  if (trainAutoLookButton) {
    trainAutoLookButton.classList.toggle('is-active', !!ride.autoLook);
    trainAutoLookButton.setAttribute('aria-pressed', String(!!ride.autoLook));
  }
  if (trainSpeedButton) {
    const fast = ride.speed > 1.25;
    trainSpeedButton.textContent = fast ? '2× Speed' : '1× Speed';
    trainSpeedButton.classList.toggle('is-active', fast);
    trainSpeedButton.setAttribute('aria-pressed', String(fast));
  }
  if (trainExitButton) {
    trainExitButton.innerHTML = ride.returnToWalk ? 'Alight <kbd>E</kbd>' : 'Exit <kbd>Esc</kbd>';
  }
}

function setTrainSeat(indexOrDelta, isRelative = false) {
  const ride = walkState.ride;
  if (ride?.type !== 'train' || !world.railway) return;
  const n = TRAIN_SEATS.length;
  const target = isRelative ? ride.seatIndex + indexOrDelta : indexOrDelta;
  ride.seatIndex = ((target % n) + n) % n;
  const seat = TRAIN_SEATS[ride.seatIndex];
  const pose = world.railway.getObservationDeckPose(seat.id);
  walkState.position.set(pose.x, pose.y, pose.z);
  walkAvatar.position.set(pose.x, pose.seatY, pose.z);
  if (!ride.autoLook || clock.elapsedTime < (ride.manualLookUntil ?? 0)) {
    walkState.yaw = pose.yaw + seat.defaultYawOffset;
    walkState.pitch = -0.02;
  }
  ride.manualLookUntil = 0;
  applyWalkCamera();
  syncTrainTourHud();
  audio.click();
  showToast(`Seated · ${seat.label}`, 1800);
}

function toggleTrainPause(forced = null) {
  const ride = walkState.ride;
  if (ride?.type !== 'train' || !world.railway) return;
  ride.paused = forced === null ? !ride.paused : !!forced;
  world.railway.setSpeedMultiplier(ride.paused ? 0 : ride.speed);
  syncTrainTourHud();
  audio.click();
  showToast(ride.paused ? 'Crestfall Express paused at siding' : 'Crestfall Express under way', 1600);
}

function toggleTrainAutoLook(forced = null) {
  const ride = walkState.ride;
  if (ride?.type !== 'train') return;
  ride.autoLook = forced === null ? !ride.autoLook : !!forced;
  ride.manualLookUntil = 0;
  syncTrainTourHud();
  audio.click();
  showToast(ride.autoLook ? 'Scenic Auto-Look on · drag anytime to look freely' : 'Free manual look on', 2000);
}

function toggleTrainSpeed(forced = null) {
  const ride = walkState.ride;
  if (ride?.type !== 'train' || !world.railway) return;
  const fast = forced === null ? ride.speed <= 1.25 : Number(forced) > 1.25;
  ride.speed = fast ? 2.0 : 1.0;
  if (!ride.paused) world.railway.setSpeedMultiplier(ride.speed);
  syncTrainTourHud();
  audio.click();
  showToast(fast ? '2× Excursion Pace' : '1× Scenic Pace', 1600);
}

function jumpTrainStop(delta) {
  const ride = walkState.ride;
  if (ride?.type !== 'train' || !world.railway) return;
  const current = world.railway.getTourStatus?.() ?? { index: 0 };
  const result = world.railway.jumpToTourStop(current.index + delta);
  const seat = TRAIN_SEATS[ride.seatIndex] ?? TRAIN_SEATS[0];
  const pose = world.railway.getObservationDeckPose(seat.id);
  ride.lastPoseYaw = pose.yaw;
  ride.lastStopId = result.stop.id;
  ride.manualLookUntil = 0;
  walkState.position.set(pose.x, pose.y, pose.z);
  walkAvatar.position.set(pose.x, pose.seatY, pose.z);
  if (ride.autoLook) {
    const aim = computeTrainScenicAim(walkState.position, result.stop.lookAt);
    walkState.yaw = aim.yaw;
    walkState.pitch = aim.pitch;
  } else {
    walkState.yaw = pose.yaw + seat.defaultYawOffset;
    walkState.pitch = -0.02;
  }
  applyWalkCamera();
  syncTrainTourHud();
  mapTimer = 0;
  compassTimer = 0;
  audio.chime();
}

function startTrainRide(stationId = 'station-south-gate', options = {}) {
  const { returnToWalk = true, autoLook = true, seatIndex = 0 } = options;
  if (!walkState.active || walkState.ride || !world.railway) return;
  if (document.pointerLockElement === renderer.domElement) document.exitPointerLock();
  const station = world.railway.boardAtStation(stationId);
  const clampedSeat = ((seatIndex % TRAIN_SEATS.length) + TRAIN_SEATS.length) % TRAIN_SEATS.length;
  const seat = TRAIN_SEATS[clampedSeat];
  const pose = world.railway.getObservationDeckPose(seat.id);
  const status = world.railway.getTourStatus();
  walkState.ride = {
    type: 'train',
    stationId: station.id,
    returnToWalk,
    seatIndex: clampedSeat,
    paused: false,
    speed: 1.0,
    autoLook,
    manualLookUntil: 0,
    lastAnnounced: station.id,
    lastStopId: status.stop.id,
    lastPoseYaw: pose.yaw,
  };
  world.railway.setSpeedMultiplier(1.0);
  walkState.velocity.set(0, 0);
  walkState.verticalVelocity = 0;
  walkState.grounded = true;
  walkState.transition = null;
  walkState.keys.clear();
  walkState.position.set(pose.x, pose.y, pose.z);
  walkAvatar.position.set(pose.x, pose.seatY, pose.z);
  walkAvatar.rotation.y = pose.yaw;
  if (autoLook && status.stop?.lookAt) {
    const aim = computeTrainScenicAim(walkState.position, status.stop.lookAt);
    walkState.yaw = aim.yaw;
    walkState.pitch = aim.pitch;
  } else {
    walkState.yaw = pose.yaw + seat.defaultYawOffset;
    walkState.pitch = -0.02;
  }
  document.body.classList.add('train-riding');
  trainTourHud?.setAttribute('aria-hidden', 'false');
  trainTourButton?.classList.add('is-active');
  syncTrainTourHud();
  applyWalkCamera();
  audio.bell();
  showToast(
    returnToWalk
      ? `Seated aboard Crestfall Express · ${station.name} · Press E to alight`
      : `Seated aboard Crestfall Express · Drag anytime to look around`,
    3400,
  );
  updateWalkInteraction();
}

function startTrainTour(stationId = 'station-south-gate') {
  if (!document.body.classList.contains('is-ready') || !world.railway) return;
  if (walkState.ride?.type === 'train') return;
  if (walkState.transition) return;
  if (walkState.ride) walkState.ride = null;
  const wasWalking = walkState.active;
  if (!wasWalking) {
    startWalk({ lockPointer: false });
  }
  if (!walkState.active) return;
  startTrainRide(stationId, {
    returnToWalk: wasWalking,
    autoLook: true,
    seatIndex: 0,
  });
}

function alightFromTrain(forceExitToOrbit = false) {
  const ride = walkState.ride;
  if (ride?.type !== 'train' || !world.railway) return;
  world.railway.setSpeedMultiplier(1.0);
  document.body.classList.remove('train-riding');
  trainTourHud?.setAttribute('aria-hidden', 'true');
  trainTourButton?.classList.remove('is-active');
  if (forceExitToOrbit || !ride.returnToWalk) {
    endWalk();
    return;
  }
  const alight = world.railway.getTracksideAlightPose();
  walkState.ride = null;
  walkState.grounded = true;
  walkState.verticalVelocity = 0;
  walkState.velocity.set(0, 0);
  walkState.position.set(alight.x, alight.y + WALK.eye, alight.z);
  walkAvatar.position.set(alight.x, alight.y, alight.z);
  walkState.yaw = alight.yaw;
  walkState.pitch = 0.02;
  applyWalkCamera();
  audio.bell();
  showToast(
    alight.station
      ? `Alighted at ${alight.station.name}`
      : 'Stepped trackside from the Crestfall Express',
    2800,
  );
  updateWalkInteraction();
}

function updateRide(dt) {
  const ride = walkState.ride;
  if (ride.type === 'train') {
    const seat = TRAIN_SEATS[ride.seatIndex] ?? TRAIN_SEATS[0];
    const pose = world.railway?.getObservationDeckPose?.(seat.id);
    if (!pose) {
      alightFromTrain(true);
      return;
    }
    let dYaw = pose.yaw - (ride.lastPoseYaw ?? pose.yaw);
    while (dYaw > Math.PI) dYaw -= Math.PI * 2;
    while (dYaw < -Math.PI) dYaw += Math.PI * 2;
    ride.lastPoseYaw = pose.yaw;

    walkState.position.set(pose.x, pose.y, pose.z);
    walkAvatar.position.set(pose.x, pose.seatY, pose.z);
    walkAvatar.rotation.y = pose.yaw;

    const status = world.railway.getTourStatus?.();
    if (status) {
      if (status.stop.id !== ride.lastStopId) {
        ride.lastStopId = status.stop.id;
        syncTrainTourHud();
      } else if (trainProgressBar) {
        trainProgressBar.style.width = `${(status.progress * 100).toFixed(2)}%`;
      }
      if (ride.autoLook && clock.elapsedTime > (ride.manualLookUntil ?? 0)) {
        const aim = computeTrainScenicAim(walkState.position, status.stop.lookAt);
        const k = Math.min(1, dt * 1.45);
        walkState.yaw = lerpAngle(walkState.yaw, aim.yaw, k);
        walkState.pitch += (aim.pitch - walkState.pitch) * k;
      } else {
        walkState.yaw += dYaw * 0.55;
      }
    } else {
      walkState.yaw += dYaw * 0.55;
    }

    applyWalkCamera();

    const near = world.railway.getNearestStation?.(pose.x, pose.z, 15);
    if (near && near.station.id !== ride.lastAnnounced) {
      ride.lastAnnounced = near.station.id;
      audio.chime();
      showToast(
        ride.returnToWalk
          ? `Now passing ${near.station.name} · Press E to alight`
          : `Now passing ${near.station.name}`,
        2800,
      );
    } else if (!near && ride.lastAnnounced) {
      ride.lastAnnounced = null;
    }
    return;
  }

  ride.t += dt;
  const k = clamp(ride.t / ride.duration, 0, 1);
  const e = k * k * (3 - 2 * k);

  if (ride.type === 'ferry') {
    roadsApi.ferry.setProgress(ride.fromSouth ? e : 1 - e);
    const south = roadsApi.ferry.south;
    const north = roadsApi.ferry.north;
    const z = (south.z - 2.4) + (north.z + 2.4 - (south.z - 2.4)) * e;
    walkState.position.set(roadsApi.ferry.south.x, ferryDeckY(), z);
    camera.position.copy(walkState.position);
    camera.rotation.set(walkState.pitch, walkState.yaw, 0, 'YXZ');
    if (k >= 1) {
      const arrival = ride.fromSouth ? ferryNorthAnchor : ferrySouthAnchor;
      walkState.ride = null;
      walkState.position.set(arrival.x, WALK.eye, arrival.z);
      walkState.grounded = true;
      walkState.verticalVelocity = 0;
      applyWalkCamera();
      audio.bell();
      showToast('The ferry touches the far bank');
    }
    return;
  }

  const topFeet = walkSurfaceAt(inclineTop.x, inclineTop.z, 30, 0);
  const from = ride.up
    ? new THREE.Vector3(inclineBase.x, WALK.eye, inclineBase.z)
    : new THREE.Vector3(inclineTop.x, topFeet + WALK.eye, inclineTop.z);
  const to = ride.up
    ? new THREE.Vector3(inclineTop.x, topFeet + WALK.eye, inclineTop.z)
    : new THREE.Vector3(inclineBase.x, WALK.eye, inclineBase.z);
  const mid = from.clone().lerp(to, 0.5);
  mid.y += 0.5;
  const path = new THREE.CatmullRomCurve3([from, mid, to], false, 'centripetal', 0.5);
  const p = path.getPointAt(e);
  walkState.position.copy(p);
  camera.position.copy(p);
  camera.rotation.set(walkState.pitch, walkState.yaw, 0, 'YXZ');
  if (k >= 1) {
    walkState.ride = null;
    walkState.grounded = true;
    walkState.verticalVelocity = 0;
    applyWalkCamera();
  }
}

/* ---------------- Interactions ---------------- */

const ferryAnchors = [];
if (ferrySouthAnchor) ferryAnchors.push({ ...ferrySouthAnchor, side: 'south' });
if (ferryNorthAnchor) ferryAnchors.push({ ...ferryNorthAnchor, side: 'north' });

function nearestFerryAnchor() {
  let best = null;
  let bestDistance = Infinity;
  for (const anchor of ferryAnchors) {
    const d = Math.hypot(walkState.position.x - anchor.x, walkState.position.z - anchor.z);
    if (d < 9 && d < bestDistance) {
      best = anchor;
      bestDistance = d;
    }
  }
  return best;
}

const NOTICE_LINES = [
  'Proclamation · Nine neighborhood courtyards & plazas now stand open across Crestfall.',
  'Guild Notice · Browse saffron & silks beneath the new Guild Arcade south of the Piazza.',
  "Astronomer's Notice · Turn the brass armillary in the northeast Observatory court.",
  'Wayfarer Rumor · Seventeen relics rest across the city quarters, Citadel & frontier.',
  'Civic Decree · Evening sonnets are recited beside the Civic Amphitheater.',
];
const WELL_FORTUNES = [
  'Your silver coin ripples — fortune favors the Botanical Cloister & Observatory.',
  'The spring echoes softly — seek the Golden Stag tavern at twilight.',
  'Clear water glints — seventeen frontier, Citadel & guild relics await sharp eyes.',
  'A gentle breeze answers — climb the Hourstone roof to turn the hour.',
];
const MARKET_QUOTES = [
  'Merchant · Fresh Val d’Oro saffron, sun-dried figs and copper-pressed olive oil!',
  'Merchant · Just landed at Port Aurelia — ask for our vintage oak casks!',
  'Merchant · Visit the Guild Arcade south boulevard for spun Venetian damask!',
];
let noticeIndex = 0;
let fortuneIndex = 0;
let marketIndex = 0;
let dispatchIndex = 0;

function nearestRelic(feet) {
  let best = null;
  let bestD = Infinity;
  for (const r of world.relics ?? []) {
    if (collectedRelics.has(r.id)) continue;
    const d = Math.hypot(walkState.position.x - r.x, walkState.position.z - r.z);
    if (d <= 3.4 && Math.abs(feet - (r.y ?? 0)) <= 3.0 && d < bestD) {
      best = r;
      bestD = d;
    }
  }
  return best;
}

function nearestActivity(feet) {
  let best = null;
  let bestD = Infinity;
  for (const act of world.activities ?? []) {
    if (Math.abs(feet - (act.y ?? 0)) > 3.2) continue;
    const d = Math.hypot(walkState.position.x - act.x, walkState.position.z - act.z);
    if (d <= (act.radius ?? 4.0) && d < bestD) {
      best = act;
      bestD = d;
    }
  }
  return best;
}

function updateWalkInteraction() {
  if (!walkState.active) return;
  let next = null;
  if (walkState.ride?.type === 'train' && !walkState.frozen && !walkState.photoMode) {
    next = { type: 'train-alight', text: 'Alight from the Crestfall Express' };
  } else if (!walkState.transition && !walkState.ride && !walkState.frozen && !walkState.photoMode) {
    const feet = walkState.position.y - WALK.eye;
    const stone = roadsApi?.rooftop?.stone;
    if (walkState.spyglass) {
      next = { type: 'spyglass-exit', text: 'Lower the brass spyglass' };
    } else if (onRoof() && stone) {
      const d = Math.hypot(walkState.position.x - stone.x, walkState.position.z - stone.z);
      if (d < 4.2) {
        next = { type: 'hourstone', text: 'Touch the Hourstone', detail: MOOD_NAMES[state.mood] };
      } else {
        next = { type: 'descend', text: 'Descend the rooftop ladder' };
      }
    } else if (nearViewpointBase() && feet < 3) {
      next = { type: 'climb', text: 'Climb to the Hourstone rooftop' };
    } else {
      const relic = nearestRelic(feet);
      if (relic) {
        next = { type: 'relic', relic, text: `Collect ${relic.name}` };
      } else {
        const anchor = nearestFerryAnchor();
        if (anchor) {
          next = {
            type: 'ferry',
            side: anchor.side,
            text: 'Ride the river ferry',
            detail: anchor.side === 'south' ? 'to the north bank' : 'to the city',
          };
        } else {
          const baseDistance = Math.hypot(walkState.position.x - inclineBase.x, walkState.position.z - inclineBase.z);
          const topDistance = Math.hypot(walkState.position.x - inclineTop.x, walkState.position.z - inclineTop.z);
          if (baseDistance < 4.2 && feet < 6) {
            next = { type: 'incline', direction: 'up', text: 'Ride the incline lift up' };
          } else if (topDistance < 4.2 && feet > 7) {
            next = { type: 'incline', direction: 'down', text: 'Ride the incline lift down' };
          } else {
            const act = nearestActivity(feet);
            if (act) {
              next = { type: 'activity', activity: act, text: act.text };
            }
          }
        }
      }
    }
  }

  walkState.interaction = next;
  const text = next?.text ?? '';
  if (walkPromptText.textContent !== text) walkPromptText.textContent = text;
  const visible = !!text;
  walkPrompt.classList.toggle('is-visible', visible);
  walkPrompt.setAttribute('aria-hidden', String(!visible));
  walkPrompt.classList.toggle('walk-prompt-interact', !!next && next.type !== 'climb' && next.type !== 'descend');
}

function walkInteract() {
  const action = walkState.interaction;
  if (!action || !walkState.active || walkState.transition) return;
  if (walkState.ride) {
    if (action.type === 'train-alight') {
      alightFromTrain();
    }
    return;
  }
  if (action.type === 'spyglass-exit') {
    walkState.spyglass = false;
    audio.click();
    showToast('Brass spyglass lowered', 1400);
  } else if (action.type === 'climb') {
    startViewpointTransition('up');
  } else if (action.type === 'descend') {
    startViewpointTransition('down');
  } else if (action.type === 'hourstone') {
    cycleMood();
  } else if (action.type === 'ferry') {
    startFerryRide(action.side === 'south');
  } else if (action.type === 'incline') {
    startInclineRide(action.direction);
  } else if (action.type === 'relic') {
    const relic = action.relic;
    if (relic && !collectedRelics.has(relic.id)) {
      collectedRelics.add(relic.id);
      saveRelics();
      audio.chime();
      const total = (world.relics ?? []).length || 18;
      showToast(`Relic ${collectedRelics.size} / ${total} · ${relic.name}`, 3400);
      if (collectedRelics.size === total) {
        window.setTimeout(() => {
          showToast(`Master Wayfarer · All ${total} Frontier Relics Discovered!`, 4500);
          audio.chime();
        }, 800);
      }
    }
  } else if (action.type === 'activity') {
    const act = action.activity;
    if (act.type === 'well') {
      audio.chime();
      showToast(WELL_FORTUNES[fortuneIndex++ % WELL_FORTUNES.length], 3200);
    } else if (act.type === 'forge') {
      world.districts?.triggerForge?.();
      world.life?.triggerForgeSparks?.();
      audio.bell();
      showToast('The hammer rings true — golden embers shower the forge', 2800);
    } else if (act.type === 'tavern') {
      audio.chime();
      showToast('Spiced cider & lute strings drift across the Golden Stag terrace', 3000);
    } else if (act.type === 'bell') {
      world.districts?.triggerBell?.();
      audio.bell();
      showToast('The Civic Guild Bell rings out across Crestfall', 3000);
    } else if (act.type === 'spyglass') {
      walkState.spyglass = true;
      if (act.lookAt) {
        const aim = lookAngles(
          walkState.position,
          new THREE.Vector3(act.lookAt[0], act.lookAt[1], act.lookAt[2]),
        );
        walkState.yaw = aim.yaw;
        walkState.pitch = aim.pitch;
      }
      audio.click();
      showToast(
        act.id === 'citadel-spyglass'
          ? 'Spyglass trained on Crestfall Valley · Press E or move to lower'
          : 'Spyglass trained on the Citadel · Press E or move to lower',
        3000,
      );
    } else if (act.type === 'noticeboard') {
      audio.click();
      showToast(NOTICE_LINES[noticeIndex++ % NOTICE_LINES.length], 3800);
    } else if (act.type === 'market') {
      audio.chime();
      showToast(MARKET_QUOTES[marketIndex++ % MARKET_QUOTES.length], 3200);
    } else if (act.type === 'brazier') {
      world.districts?.triggerBrazier?.();
      world.life?.triggerWatchfireSparks?.();
      audio.whoosh();
      showToast('The South Gate watchfire flares bright against the stone arch', 2800);
    } else if (act.type === 'citadel-beacon') {
      world.scenery?.triggerBeacon?.();
      world.life?.triggerWatchfireSparks?.();
      audio.whoosh();
      showToast('The Citadel Signal Beacon roars skyward across the green valley', 3200);
    } else if (act.type === 'wartable') {
      audio.chime();
      showToast(CITADEL_DISPATCHES[dispatchIndex++ % CITADEL_DISPATCHES.length], 3800);
    } else if (act.type === 'windmill') {
      audio.chime();
      showToast('The Tuscan windmill grinds golden valley grain', 3000);
    } else if (act.type === 'sawmill') {
      audio.whoosh();
      showToast('The Redrock waterwheel turns steadily beside the millstream', 3000);
    } else if (act.type === 'arcade') {
      world.districts?.triggerBrazier?.();
      audio.chime();
      showToast('Merchant Guild Arcade · Silk, ambergris & saffron bales gleam under lantern light', 3400);
    } else if (act.type === 'conservatory') {
      world.districts?.triggerBrazier?.();
      audio.chime();
      showToast('Apothecary Conservatory · Warm basil, lavender & rosemary mist rises under the dome', 3400);
    } else if (act.type === 'observatory') {
      world.districts?.triggerArmillary?.();
      world.districts?.triggerBrazier?.();
      audio.chime();
      showToast('Brass Armillary aligned — rings orbit in celestial harmony', 3400);
    } else if (act.type === 'amphitheater') {
      world.districts?.triggerBrazier?.();
      audio.bell();
      showToast('The Civic Stage lantern footlights brighten for evening verse', 3400);
    } else if (act.type === 'railway-station') {
      startTrainRide(act.stationId);
    } else if (act.type === 'vanitas') {
      audio.chime();
      showToast('The Book of Vanitas hums with cobalt clockwork light beneath the Crimson Moon', 3800);
    } else if (act.type === 'lumiere') {
      audio.chime();
      showToast('Sunlit breeze rustles vintage prints and poetry along the emerald quays of Lumière', 3800);
    } else if (act.type === 'lumiere-fountain') {
      audio.chime();
      showToast('Arcing water dances across the Baroque basin of Place Royale', 3600);
    } else if (act.type === 'lumiere-galerie') {
      audio.bell();
      showToast('Golden light streams through the vaulted skylight of the Grand Galerie', 3600);
    } else if (act.type === 'vanitas-balcony') {
      completeVanitasQuestStep(act.id);
      audio.chime();
      showToast('Crimson rose petals swirl around the balcony overlook beneath the full moon', 3800);
    } else if (act.type === 'vanitas-roses') {
      completeVanitasQuestStep(act.id);
      audio.chime();
      showToast('You gather luminous twilight roses from the terraced hillside fields', 3600);
    } else if (act.type === 'vanitas-windmill') {
      completeVanitasQuestStep(act.id);
      world.vanitasRegion?.triggerWindmill?.();
      audio.whoosh();
      showToast('A night gust catches the ridge windmill sails, turning them swiftly', 3600);
    } else if (act.type === 'vanitas-estate') {
      completeVanitasQuestStep(act.id);
      audio.bell();
      showToast("The courtyard chime echoes across Noé's moonlit Gothic estate", 3600);
    } else if (act.type === 'vanitas-village') {
      completeVanitasQuestStep(act.id);
      audio.whoosh();
      showToast('Sapphire river water drives the timber wheel of the Countryside Village mill', 3600);
    } else if (act.type === 'vanitas-royal') {
      completeVanitasQuestStep(act.id);
      audio.chime();
      showToast('Warm amber lanterns light the cobbled midnight stalls of the Royal District', 3600);
    } else if (act.type === 'vanitas-cathedral') {
      completeVanitasQuestStep(act.id);
      world.vanitasRegion?.triggerCarillon?.();
      audio.bell();
      showToast('The Great Moonlit Carillon of Vanitas Cathedral resonates across the valley!', 4000);
    } else if (act.type === 'vanitas-chapel') {
      completeVanitasQuestStep(act.id);
      world.vanitasRegion?.triggerChapelCandles?.();
      audio.chime();
      showToast('Vigil candles blaze to life on the terrace of the Forgotten Chapel', 3800);
    }
  }
  updateWalkInteraction();
}

function cycleMood(show = false) {
  const next = moodOrder[(moodOrder.indexOf(state.mood) + 1) % moodOrder.length];
  applyMood(next);
  cycleClock = 0;
  if (show || walkState.active) {
    showToast(`The Hourstone turns · ${MOOD_NAMES[next]}`);
    audio.chime();
  }
}

/* ---------------- Map, compass and waypoints ---------------- */

const atlasCache = buildRdr2AtlasCache(roadsApi?.routes ?? []);

function getFerryMapPos() {
  const pos = roadsApi?.ferry?.group?.position;
  return pos ? { x: pos.x, z: pos.z } : null;
}

function getTrainMapPos() {
  return world.railway?.getMapPos?.() ?? null;
}

function updateWaypointLabel() {
  const label = document.getElementById('walk-waypoint-label');
  if (!label) return;
  if (!waypoint) {
    label.textContent = 'Click radar to mark';
    return;
  }
  const d = Math.hypot(walkState.position.x - waypoint.x, walkState.position.z - waypoint.z);
  label.textContent = `Waypoint · ${Math.round(d)} m`;
}

function clearWaypoint() {
  waypoint = null;
  updateWaypointLabel();
  syncWorldMapDetail();
  drawMap();
  audio.click();
}

function setWaypoint(x, z, silent = false) {
  waypoint = {
    x: clamp(x, MAP_BOUNDS.minX + 10, MAP_BOUNDS.maxX - 10),
    z: clamp(z, MAP_BOUNDS.minZ + 10, MAP_BOUNDS.maxZ - 10),
  };
  updateWaypointLabel();
  syncWorldMapDetail();
  drawMap();
  if (!silent) audio.click();
  if (walkState.active) {
    showToast('Waypoint set · press G to fast travel');
  } else if (worldMapOpen) {
    showToast('Waypoint marked · click Walk Here or Fast Travel', 2200);
  }
}

function drawMap() {
  if (!mapCanvas) return;
  renderRdr2Minimap({
    canvas: mapCanvas,
    cache: atlasCache,
    playerX: walkState.position.x,
    playerZ: walkState.position.z,
    playerYaw: walkState.yaw,
    waypoint,
    places: PLACES,
    stamped,
    ferryPos: getFerryMapPos(),
    trainPos: getTrainMapPos(),
  });
}

function syncWorldMapDetail() {
  if (!worldMapDetailTitle || !worldMapDetailSub || !worldMapDetailMeta) return;
  const place = selectedMapPlaceId ? PLACES.find((p) => p.id === selectedMapPlaceId) : null;

  for (const item of worldMapItems) {
    item.classList.toggle('is-selected', item.dataset.place === selectedMapPlaceId);
  }

  if (place) {
    const spot = place.walk ?? { x: 0, z: 0 };
    const elev = Math.round(terrainElevationAt(spot.x, spot.z));
    const isStamped = stamped.has(place.id);
    if (worldMapDetailKicker) {
      worldMapDetailKicker.textContent = `Landmark ${place.numeral} · ${place.mood.toUpperCase()}`;
    }
    worldMapDetailTitle.textContent = place.name;
    worldMapDetailSub.textContent = place.sub;
    worldMapDetailMeta.textContent = `${isStamped ? 'Stamped' : 'Unvisited'} · Elev ${elev} m · (${Math.round(spot.x)}, ${Math.round(spot.z)})`;
    if (worldMapFlyButton) worldMapFlyButton.disabled = walkState.active;
    if (worldMapWalkButton) worldMapWalkButton.disabled = !place.walk;
  } else if (waypoint) {
    const elev = Math.round(terrainElevationAt(waypoint.x, waypoint.z));
    if (worldMapDetailKicker) worldMapDetailKicker.textContent = 'Crimson Waypoint';
    worldMapDetailTitle.textContent = 'Marked Survey Point';
    worldMapDetailSub.textContent =
      'A hand-drawn marker sits on your chosen ridge or street. Fast travel directly to this ground, or click anywhere else to move it.';
    worldMapDetailMeta.textContent = `Elev ${elev} m · (${Math.round(waypoint.x)}, ${Math.round(waypoint.z)})`;
    if (worldMapFlyButton) worldMapFlyButton.disabled = true;
    if (worldMapWalkButton) worldMapWalkButton.disabled = true;
  } else {
    if (worldMapDetailKicker) worldMapDetailKicker.textContent = 'Active Survey';
    worldMapDetailTitle.textContent = 'Select a Landmark';
    worldMapDetailSub.textContent =
      'Click any numbered medallion on the parchment to inspect it, or click open terrain to drop a crimson waypoint.';
    worldMapDetailMeta.textContent = `${stamped.size} / ${PLACES.length} wayfarer stamps`;
    if (worldMapFlyButton) worldMapFlyButton.disabled = true;
    if (worldMapWalkButton) worldMapWalkButton.disabled = true;
  }

  if (worldMapTravelButton) worldMapTravelButton.disabled = !waypoint;
  if (worldMapClearWpButton) worldMapClearWpButton.disabled = !waypoint;
}

const fullWorldMap = createFullWorldMapController({
  canvas: worldMapCanvas,
  cache: atlasCache,
  places: PLACES,
  stamped,
  getActorState: () =>
    walkState.active
      ? { x: walkState.position.x, z: walkState.position.z, yaw: walkState.yaw }
      : null,
  getWaypoint: () => waypoint,
  getFerryPos: getFerryMapPos,
  getTrainPos: getTrainMapPos,
  onDropWaypoint: (x, z) => {
    setWaypoint(x, z);
  },
  onSelectPlace: (place) => {
    selectedMapPlaceId = place?.id ?? null;
    syncWorldMapDetail();
    audio.click();
  },
  onHoverCoords: ({ x, z, elev, place }) => {
    if (!worldMapCoords) return;
    const label = place ? `${place.numeral}. ${place.name} · ` : '';
    worldMapCoords.textContent = `${label}${Math.round(x)} E, ${Math.round(-z)} N · Elev ${Math.round(elev)} m`;
  },
});

function buildWorldMapIndex() {
  if (!worldMapIndex) return;
  worldMapIndex.innerHTML = '';
  worldMapItems.length = 0;
  for (const place of PLACES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'world-map-item';
    btn.dataset.place = place.id;
    btn.innerHTML = `
      <span class="world-map-item-num">${place.numeral}</span>
      <span>
        <span class="world-map-item-name">${place.name}</span>
        <span class="world-map-item-sub">${place.sub}</span>
      </span>
      <span class="world-map-item-stamp">${stamped.has(place.id) ? 'Stamped' : ''}</span>
    `;
    btn.addEventListener('click', () => {
      selectedMapPlaceId = place.id;
      fullWorldMap.selectPlace(place.id);
      if (place.walk) {
        fullWorldMap.focusWorld(place.walk.x, place.walk.z, Math.max(fullWorldMap.view.zoom, 1.35));
      }
      syncWorldMapDetail();
      audio.click();
    });
    worldMapIndex.append(btn);
    worldMapItems.push(btn);
  }
  syncWorldMapDetail();
}

function openWorldMap() {
  if (!worldMapOverlay || tourState.active || walkState.photoMode) return;
  closePlaces();
  window.clearTimeout(idleTimer);
  controls.autoRotate = false;
  if (walkState.active) {
    walkState.keys.clear();
    walkState.velocity.set(0, 0);
    if (document.pointerLockElement === renderer.domElement) document.exitPointerLock();
  }
  worldMapOpen = true;
  document.body.classList.add('world-map-open');
  worldMapOverlay.setAttribute('aria-hidden', 'false');
  mapLaunchButton?.classList.add('is-active');
  if (worldMapStage) {
    fullWorldMap.resize(worldMapStage.clientWidth, worldMapStage.clientHeight);
    fullWorldMap.fitToCanvas();
    if (walkState.active) {
      fullWorldMap.focusWorld(walkState.position.x, walkState.position.z, Math.max(fullWorldMap.view.zoom, 1.15));
    }
  }
  syncWorldMapDetail();
  fullWorldMap.render();
  audio.click();
}

function closeWorldMap() {
  if (!worldMapOpen) return;
  worldMapOpen = false;
  document.body.classList.remove('world-map-open');
  worldMapOverlay?.setAttribute('aria-hidden', 'true');
  mapLaunchButton?.classList.remove('is-active');
  if (state.cinematic && !state.tween && !tourState.active && !walkState.active) {
    scheduleResume(1200);
  }
}

function toggleWorldMap() {
  if (worldMapOpen) closeWorldMap();
  else openWorldMap();
}

buildWorldMapIndex();

function drawCompass() {
  if (!compassCanvas) return;
  const ctx = compassCanvas.getContext('2d');
  if (!ctx) return;
  const w = compassCanvas.width;
  const h = compassCanvas.height;
  ctx.clearRect(0, 0, w, h);
  const center = w / 2;
  const scale = w / 128; // pixels per degree, about 128 degrees across
  const heading = ((-walkState.yaw * 180) / Math.PI + 360) % 360;

  const marks = [
    [0, 'N'], [45, 'NE'], [90, 'E'], [135, 'SE'],
    [180, 'S'], [225, 'SW'], [270, 'W'], [315, 'NW'],
  ];
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let deg = 0; deg < 360; deg += 15) {
    let rel = ((deg - heading + 540) % 360) - 180;
    if (Math.abs(rel) > 64) continue;
    const x = center + rel * scale;
    const major = deg % 45 === 0;
    ctx.strokeStyle = major ? 'rgba(236, 225, 201, 0.56)' : 'rgba(236, 225, 201, 0.2)';
    ctx.lineWidth = major ? 1.2 : 1;
    ctx.beginPath();
    ctx.moveTo(x, h - 10);
    ctx.lineTo(x, h - (major ? 24 : 17));
    ctx.stroke();
    if (major) {
      const label = marks.find((m) => m[0] === deg)?.[1];
      if (label) {
        ctx.fillStyle = deg === 0 ? 'rgba(226, 190, 115, 0.95)' : 'rgba(236, 225, 201, 0.52)';
        ctx.font = `${deg === 0 ? '600 ' : ''}10px Inter, sans-serif`;
        ctx.fillText(label, x, h - 32);
      }
    }
  }

  // Places on the rim.
  for (const place of PLACES) {
    const spot = place.walk;
    if (!spot) continue;
    const dx = spot.x - walkState.position.x;
    const dz = spot.z - walkState.position.z;
    const distance = Math.hypot(dx, dz);
    if (distance < 12) continue;
    const bearing = ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
    const rel = ((bearing - heading + 540) % 360) - 180;
    if (Math.abs(rel) > 62) continue;
    const x = center + rel * scale;
    ctx.fillStyle = 'rgba(201, 168, 106, 0.78)';
    ctx.beginPath();
    ctx.arc(x, h - 7, 1.7, 0, Math.PI * 2);
    ctx.fill();
  }

  // Centre pointer.
  ctx.fillStyle = 'rgba(236, 225, 201, 0.9)';
  ctx.beginPath();
  ctx.moveTo(center, 7);
  ctx.lineTo(center - 4, 14);
  ctx.lineTo(center + 4, 14);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(201, 168, 106, 0.9)';
  ctx.font = '8px Inter, sans-serif';
  ctx.fillText(`${Math.round(heading)}°`, center, 25);
}

function fastTravelToWaypoint() {
  if (!walkState.active || walkState.photoMode || walkState.transition || walkState.ride) return;
  if (!waypoint) {
    showToast('Choose a point on the map first');
    return;
  }
  const target = resolveWalkTarget(waypoint.x, waypoint.z);
  if (!target) {
    showToast('That way is not a walkable landing');
    return;
  }
  travelTo(target.x, target.z, target.y, walkState.yaw, walkState.pitch, 'Fast travel · waypoint');
}

function resolveWalkTarget(x, z) {
  const offsets = [
    [0, 0], [2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5],
    [5, 0], [-5, 0], [0, 5], [0, -5], [8, 4], [-8, -4],
  ];
  for (const [dx, dz] of offsets) {
    const px = clamp(x + dx, WALK.bounds.minX + 2, WALK.bounds.maxX - 2);
    const pz = clamp(z + dz, WALK.bounds.minZ + 2, WALK.bounds.maxZ - 2);
    const feet = walkSurfaceAt(px, pz, 220, 0);
    if (roadsApi?.blockedAt?.(px, pz)) continue;
    if (walkBlocked(px, pz, feet)) continue;
    return { x: px, z: pz, y: feet };
  }
  return null;
}

/* ---------------- Travel ---------------- */

function travelTo(x, z, feet, yaw = walkState.yaw, pitch = 0.02, label = 'Fast travel') {
  if (!walkState.active) return;
  window.clearTimeout(travelTimer);
  walkState.frozen = true;
  walkState.ride = null;
  walkState.transition = null;
  world.railway?.setSpeedMultiplier?.(1.0);
  document.body.classList.remove('train-riding');
  trainTourHud?.setAttribute('aria-hidden', 'true');
  trainTourButton?.classList.remove('is-active');
  travelVeil?.classList.add('is-on');
  audio.whoosh();
  travelTimer = window.setTimeout(() => {
    walkState.position.set(x, feet + WALK.eye, z);
    walkState.velocity.set(0, 0);
    walkState.verticalVelocity = 0;
    walkState.grounded = true;
    walkState.coyote = 0;
    walkState.yaw = yaw;
    walkState.pitch = pitch;
    walkState.frozen = false;
    walkState.viewpoint = isRoofSpot(x, z, feet) ? 'roof' : 'ground';
    walkState.onRoof = walkState.viewpoint === 'roof';
    walkState.currentPlace = null;
    placeScanTimer = 0;
    walkAvatar.position.set(x, feet, z);
    applyWalkCamera();
    updateWalkInteraction();
    travelVeil?.classList.remove('is-on');
    showToast(label, 2400);
  }, 320);
}

function walkToPlace(id) {
  const preset = presets[id];
  if (!preset?.walk) return;
  const hadWalk = walkState.active;
  walkState.lastPlace = id;
  if (!hadWalk) startWalk();
  if (!walkState.active) return;
  applyMood(preset.mood, preset.sun);
  const spot = preset.walk;
  travelTo(
    spot.x,
    spot.z,
    spot.y,
    Math.atan2(-(spot.lookX - spot.x), -(spot.lookZ - spot.z)),
    0.02,
    `Wayfarer · ${preset.name}`,
  );
  window.setTimeout(() => stampPlace(id), 430);
}

/* ---------------- Camera mode, photo mode ---------------- */

function setThirdPerson(on) {
  if (!walkState.active) return;
  walkState.thirdPerson = !!on;
  walkAvatar.visible = walkState.thirdPerson && !walkState.photoMode && !walkState.transition;
  walkViewButton?.classList.toggle('is-active', walkState.thirdPerson);
  walkViewButton?.setAttribute('aria-pressed', String(walkState.thirdPerson));
  if (walkState.thirdPerson) showToast('Third-person view', 1600);
}

function setPhotoMode(on) {
  if (!walkState.active) return;
  const enabled = !!on;
  if (walkState.photoMode === enabled) return;
  if (enabled) closeWorldMap();
  walkState.spyglass = false;
  walkState.photoMode = enabled;
  document.body.classList.toggle('photo-active', enabled);
  photoUI?.setAttribute('aria-hidden', String(!enabled));
  if (enabled) {
    walkState.photoReturnThird = walkState.thirdPerson;
    walkState.thirdPerson = false;
    walkAvatar.visible = false;
    walkState.keys.clear();
    walkState.touch = { forward: false, back: false, left: false, right: false };
    if (photoZoom) {
      photoZoom.value = String(Math.round(walkState.fov));
      photoZoomValue.textContent = `${Math.round(walkState.fov)}°`;
    }
    showToast('Photo mode · Enter to capture, Esc to exit', 2600);
  } else {
    walkState.thirdPerson = !!walkState.photoReturnThird;
    walkState.fov = 58;
    camera.fov = 58;
    camera.updateProjectionMatrix();
    if (walkState.thirdPerson) walkAvatar.visible = true;
    photoUI?.setAttribute('aria-hidden', 'true');
  }
}

function capturePhoto() {
  if (!walkState.photoMode || captureRequest) return;
  captureRequest = true;
  photoFlash?.classList.remove('is-flashing');
  // Force a reflow so the flash animation retriggers.
  void photoFlash?.offsetWidth;
  photoFlash?.classList.add('is-flashing');
  audio.click();
  window.clearTimeout(photoFlashTimer);
  photoFlashTimer = window.setTimeout(() => photoFlash?.classList.remove('is-flashing'), 500);
}

/* ---------------- On-foot entry and exit ---------------- */

function requestWalkPointerLock() {
  if (isCoarsePointer()) return;
  try {
    const request = renderer.domElement.requestPointerLock?.();
    if (request && typeof request.catch === 'function') request.catch(() => {});
  } catch {
    // Pointer lock can be refused (e.g. an embedded preview); drag-to-look remains.
  }
}

function startWalk(options = {}) {
  const { lockPointer = true } = options;
  if (walkState.active || !document.body.classList.contains('is-ready')) {
    return;
  }
  if (tourState.active) {
    endTour(false);
  }

  if (state.tween) {
    camera.position.copy(state.tween.toPosition);
    controls.target.copy(state.tween.toTarget);
    state.tween = null;
  }

  window.clearTimeout(idleTimer);
  walkState.saved = {
    position: camera.position.clone(),
    target: controls.target.clone(),
    autoRotate: controls.autoRotate,
    fov: camera.fov,
    activeShot:
      shotButtons.find((button) => button.classList.contains('is-active'))?.dataset.shot ?? null,
  };

  closePlaces();
  controls.enabled = false;
  controls.autoRotate = false;

  const spawnId = walkState.lastPlace && presets[walkState.lastPlace]?.walk ? walkState.lastPlace : 'market';
  const spot = presets[spawnId]?.walk ?? WALK_SPAWNS.market;

  walkState.active = true;
  walkState.pointerLocked = false;
  walkState.dragging = false;
  walkState.activePointer = null;
  walkState.keys.clear();
  walkState.touch = { forward: false, back: false, left: false, right: false };
  walkState.viewpoint = isRoofSpot(spot.x, spot.z, spot.y) ? 'roof' : 'ground';
  walkState.onRoof = walkState.viewpoint === 'roof';
  walkState.transition = null;
  walkState.ride = null;
  walkState.frozen = false;
  walkState.prompt = '';
  walkState.velocity.set(0, 0);
  walkState.verticalVelocity = 0;
  walkState.grounded = true;
  walkState.coyote = 0;
  walkState.jumpQueued = false;
  walkState.landDip = 0;
  walkState.currentPlace = spawnId;
  walkState.photoMode = false;
  walkState.thirdPerson = false;
  walkState.photoReturnThird = false;
  walkState.spyglass = false;
  walkState.position.set(spot.x, spot.y + WALK.eye, spot.z);
  walkState.yaw = Math.atan2(-(spot.lookX - spot.x), -(spot.lookZ - spot.z));
  walkState.pitch = 0.02;
  walkState.bobPhase = 0;
  walkState.fov = 58;
  walkState.stepDistance = 0;
  walkState.lastSurface = 'stone';

  audio.start();
  audio.setEnabled(true);
  soundButton?.classList.add('is-active');
  soundButton?.setAttribute('aria-pressed', 'true');

  camera.fov = 58;
  camera.updateProjectionMatrix();
  camera.position.copy(walkState.position);
  camera.rotation.set(walkState.pitch, walkState.yaw, 0, 'YXZ');
  walkAvatar.position.set(spot.x, spot.y, spot.z);
  walkAvatar.visible = false;

  document.body.classList.add('walk-active');
  document.body.classList.remove('photo-active');
  walkHud?.setAttribute('aria-hidden', 'false');
  document.getElementById('walk-map-wrap')?.setAttribute('aria-hidden', 'false');
  document.getElementById('walk-compass-wrap')?.setAttribute('aria-hidden', 'false');
  walkPrompt?.classList.remove('is-visible');
  walkButton.classList.add('is-active');
  setActiveShot(null);
  setWalkPlaceLabel(PLACES.find((p) => p.id === spawnId)?.name ?? null);
  setThirdPerson(false);
  updateWalkInteraction();
  updateStampDisplays();
  syncRelicMeshes();
  if (lockPointer) requestWalkPointerLock();
  window.setTimeout(() => stampPlace(spawnId), 700);
}

function endWalk() {
  if (!walkState.active) return;

  window.clearTimeout(travelTimer);
  window.clearTimeout(toastTimer);
  walkState.active = false;
  walkState.pointerLocked = false;
  walkState.dragging = false;
  walkState.activePointer = null;
  walkState.keys.clear();
  walkState.touch = { forward: false, back: false, left: false, right: false };
  walkState.transition = null;
  walkState.ride = null;
  walkState.frozen = false;
  walkState.viewpoint = 'ground';
  walkState.photoMode = false;
  walkState.thirdPerson = false;
  walkState.spyglass = false;
  walkState.velocity.set(0, 0);
  walkState.verticalVelocity = 0;
  walkState.prompt = '';
  walkState.interaction = null;
  walkAvatar.visible = false;

  if (document.pointerLockElement === renderer.domElement) document.exitPointerLock();

  world.railway?.setSpeedMultiplier?.(1.0);
  document.body.classList.remove('walk-active', 'photo-active', 'train-riding');
  walkHud?.setAttribute('aria-hidden', 'true');
  trainTourHud?.setAttribute('aria-hidden', 'true');
  trainTourButton?.classList.remove('is-active');
  document.getElementById('walk-map-wrap')?.setAttribute('aria-hidden', 'true');
  document.getElementById('walk-compass-wrap')?.setAttribute('aria-hidden', 'true');
  photoUI?.setAttribute('aria-hidden', 'true');
  walkPrompt?.classList.remove('is-visible');
  walkPrompt?.setAttribute('aria-hidden', 'true');
  walkButton.classList.remove('is-active');
  walkExitButton?.blur();
  trainExitButton?.blur();
  walkPrompt?.blur();
  walkPadButtons.forEach((button) => button.blur());
  setThirdPerson(false);
  walkViewButton?.classList.remove('is-active');
  walkViewButton?.setAttribute('aria-pressed', 'false');
  setWalkPlaceLabel(null);
  travelVeil?.classList.remove('is-on');
  walkToast?.classList.remove('is-visible');
  window.clearTimeout(toastTimer);

  const saved = walkState.saved;
  walkState.saved = null;
  camera.fov = saved?.fov ?? 50;
  camera.updateProjectionMatrix();

  if (saved) {
    camera.position.copy(saved.position);
    controls.target.copy(saved.target);
    setActiveShot(saved.activeShot);
    controls.enabled = true;
    controls.autoRotate = saved.autoRotate && state.cinematic;
    controls.update();
    if (!controls.autoRotate) scheduleResume(2500);
  } else {
    controls.enabled = true;
    controls.update();
  }
}

/* ---------------- Walk simulation ---------------- */

function updateWalk(dt) {
  const w = walkState;
  if (!w.active) return;

  if (w.photoMode) {
    if (w.ride?.type === 'train') updateRide(dt);
    else applyWalkCamera();
    return;
  }

  if (w.transition) {
    const tr = w.transition;
    tr.elapsed += dt;
    const k = Math.min(1, tr.elapsed / tr.duration);
    const e = k * k * (3 - 2 * k);
    camera.position.copy(tr.curve.getPointAt(e));
    w.yaw = lerpAngle(tr.fromYaw, tr.toYaw, e);
    w.pitch = tr.fromPitch + (tr.toPitch - tr.fromPitch) * e;
    camera.rotation.set(w.pitch, w.yaw, 0, 'YXZ');
    updateWalkFov(dt, false);
    if (k >= 1) {
      w.transition = null;
      if (tr.type === 'up') {
        w.viewpoint = 'roof';
        w.onRoof = true;
        w.position.copy(WALK_VIEW.ridge);
        w.yaw = tr.toYaw;
        w.pitch = tr.toPitch;
        stampPlace('arrival');
        stampMoodPlace();
      } else {
        w.viewpoint = 'ground';
        w.onRoof = false;
        w.position.copy(WALK_VIEW.base);
        w.yaw = tr.toYaw;
        w.pitch = tr.toPitch;
      }
      w.grounded = true;
      w.verticalVelocity = 0;
      applyWalkCamera();
      updateWalkInteraction();
      audio.land(0.2);
    }
    return;
  }

  if (w.ride) {
    updateRide(dt);
    updateWalkFov(dt, false);
    updateWalkInteraction();
    updatePlaceScan(dt);
    return;
  }

  if (w.frozen) {
    applyWalkCamera();
    updateWalkFov(dt, false);
    return;
  }

  const keys = w.keys;
  let forward = 0;
  let strafe = 0;
  if (keys.has('w') || keys.has('arrowup') || w.touch.forward) forward += 1;
  if (keys.has('s') || keys.has('arrowdown') || w.touch.back) forward -= 1;
  if (keys.has('d') || keys.has('arrowright') || w.touch.right) strafe += 1;
  if (keys.has('a') || keys.has('arrowleft') || w.touch.left) strafe -= 1;

  const inputLength = Math.hypot(forward, strafe);
  if (inputLength > 1) {
    forward /= inputLength;
    strafe /= inputLength;
  }
  if (inputLength > 0.05 && w.spyglass) {
    w.spyglass = false;
    showToast('Brass spyglass lowered', 1200);
  }

  const running = keys.has('shift');
  const speed = running ? WALK.runSpeed : WALK.speed;
  const sin = Math.sin(w.yaw);
  const cos = Math.cos(w.yaw);
  const targetX = (-sin * forward + cos * strafe) * speed;
  const targetZ = (-cos * forward - sin * strafe) * speed;
  const smoothing = 1 - Math.exp(-dt * (inputLength > 0 ? 12 : 16));
  w.velocity.x += (targetX - w.velocity.x) * smoothing;
  w.velocity.y += (targetZ - w.velocity.y) * smoothing;

  const feet = w.position.y - WALK.eye;
  const stepX = w.velocity.x * dt;
  if (!walkBlocked(w.position.x + stepX, w.position.z, feet)) {
    w.position.x += stepX;
  } else {
    w.velocity.x = 0;
  }

  const stepZ = w.velocity.y * dt;
  if (!walkBlocked(w.position.x, w.position.z + stepZ, feet)) {
    w.position.z += stepZ;
  } else {
    w.velocity.y = 0;
  }

  w.position.x = clamp(w.position.x, WALK.bounds.minX, WALK.bounds.maxX);
  w.position.z = clamp(w.position.z, WALK.bounds.minZ, WALK.bounds.maxZ);

  // Layered ground sampling: bridges, stairs, the wall walk, the ridge and the
  // rooftop terrace all hand the walker a different height from the same x/z.
  let surface = walkSurfaceAt(w.position.x, w.position.z, feet, WALK.stepUp);
  if (w.grounded) {
    if (surface < feet - 0.6) {
      w.grounded = false;
      w.verticalVelocity = 0;
    } else {
      w.position.y = surface + WALK.eye;
      w.verticalVelocity = 0;
    }
  }

  if (w.grounded) {
    w.coyote = 0.12;
  } else {
    w.coyote = Math.max(0, w.coyote - dt);
  }

  if (w.jumpQueued && (w.grounded || w.coyote > 0)) {
    w.verticalVelocity = WALK.jumpSpeed;
    w.grounded = false;
    w.coyote = 0;
    w.jumpQueued = false;
    audio.jump();
  } else {
    w.jumpQueued = false;
  }

  if (!w.grounded) {
    w.verticalVelocity -= WALK.gravity * dt;
    let nextFeet = w.position.y - WALK.eye + w.verticalVelocity * dt;
    surface = walkSurfaceAt(w.position.x, w.position.z, nextFeet + 0.3, WALK.stepUp);
    if (nextFeet <= surface) {
      nextFeet = surface;
      const impact = Math.max(0, -w.verticalVelocity);
      w.verticalVelocity = 0;
      w.grounded = true;
      if (impact > 2.2) {
        w.landDip = clamp(impact * 0.018, 0, 0.16);
        audio.land(clamp(impact / 12, 0.2, 1));
      }
    }
    w.position.y = nextFeet + WALK.eye;
  }

  w.landDip *= Math.exp(-dt * 9);
  const planarSpeed = w.velocity.length();
  if (planarSpeed > 0.2 && w.grounded) {
    w.bobPhase += dt * (7.5 + planarSpeed * 0.55);
    w.stepDistance += planarSpeed * dt;
    const stride = running ? 2.7 : 2.0;
    if (w.stepDistance > stride) {
      w.stepDistance = 0;
      w.lastSurface = roadsApi?.surfaceAt?.(w.position.x, w.position.z) ?? 'stone';
      audio.step(w.lastSurface, running);
    }
  }
  const bob =
    planarSpeed > 0.2 && w.grounded
      ? Math.sin(w.bobPhase) * Math.min(0.045, planarSpeed * 0.0065)
      : 0;

  walkAvatar.position.set(w.position.x, w.position.y - WALK.eye, w.position.z);
  walkAvatar.rotation.y = w.yaw + Math.PI;
  const gait = w.bobPhase;
  if (walkAvatar.userData.legs) {
    const swing = planarSpeed > 0.2 ? Math.sin(gait) * Math.min(0.55, planarSpeed * 0.08) : 0;
    walkAvatar.userData.legs[0].rotation.x = swing;
    walkAvatar.userData.legs[1].rotation.x = -swing;
    walkAvatar.userData.arms[0].rotation.x = -swing * 0.7;
    walkAvatar.userData.arms[1].rotation.x = swing * 0.7;
  }
  walkAvatar.visible = w.thirdPerson && !w.photoMode && !w.transition;
  walkAvatar.position.y -= w.landDip * 0.3;

  applyWalkCamera(bob - w.landDip);
  updateWalkFov(dt, running && planarSpeed > 1.5);
  updatePlaceScan(dt);
  updateWalkInteraction();

  // Reaching a waypoint on foot clears it with a small chime.
  if (waypoint) {
    const d = Math.hypot(w.position.x - waypoint.x, w.position.z - waypoint.z);
    if (d < 3.2) {
      waypoint = null;
      const label = document.getElementById('walk-waypoint-label');
      if (label) label.textContent = 'No waypoint';
      audio.chime();
      showToast('Waypoint reached', 2200);
    } else if (mapTimer <= 0) {
      const label = document.getElementById('walk-waypoint-label');
      if (label) label.textContent = `Waypoint · ${Math.round(d)} m`;
    }
  }
}

/* ---------------- On-foot input ---------------- */

walkButton.addEventListener('click', () => startWalk());
walkExitButton.addEventListener('click', endWalk);
walkPrompt.addEventListener('click', walkInteract);
trainTourButton?.addEventListener('click', () => startTrainTour());
trainPrevButton?.addEventListener('click', () => jumpTrainStop(-1));
trainPauseButton?.addEventListener('click', () => toggleTrainPause());
trainNextButton?.addEventListener('click', () => jumpTrainStop(1));
trainSeatButton?.addEventListener('click', () => setTrainSeat(1, true));
trainAutoLookButton?.addEventListener('click', () => toggleTrainAutoLook());
trainSpeedButton?.addEventListener('click', () => toggleTrainSpeed());
trainPhotoButton?.addEventListener('click', () => setPhotoMode(!walkState.photoMode));
trainExitButton?.addEventListener('click', () => alightFromTrain(false));
for (const button of placesModeButtons) {
  button.addEventListener('click', () => {
    setPlacesMode(button.dataset.placesMode);
    audio.click();
  });
}

walkViewButton?.addEventListener('click', () => setThirdPerson(!walkState.thirdPerson));
walkJumpButton?.addEventListener('click', () => {
  if (!walkState.active || walkState.photoMode) return;
  walkState.jumpQueued = true;
  audio.click();
});
photoShot?.addEventListener('click', capturePhoto);
photoExit?.addEventListener('click', () => setPhotoMode(false));
document.getElementById('photo-toggle')?.addEventListener('click', () => setPhotoMode(!walkState.photoMode));
document.getElementById('walk-travel')?.addEventListener('click', fastTravelToWaypoint);

photoZoom?.addEventListener('input', () => {
  const value = Number(photoZoom.value);
  if (photoZoomValue) photoZoomValue.textContent = `${value}°`;
  if (walkState.photoMode) {
    walkState.fov = value;
    camera.fov = value;
    camera.updateProjectionMatrix();
  }
});

soundButton?.addEventListener('click', () => {
  const on = audio.toggle();
  soundButton.classList.toggle('is-active', on);
  soundButton.setAttribute('aria-pressed', String(on));
  showToast(on ? 'Sound on' : 'Sound off', 1500);
});

weatherButton?.addEventListener('click', () => setWeather(weather !== 'rain'));
cycleButton?.addEventListener('click', () => setCycle(!cycleEnabled));

mapCanvas?.addEventListener('pointerdown', (event) => {
  if (!walkState.active) return;
  const rect = mapCanvas.getBoundingClientRect();
  const px = ((event.clientX - rect.left) / rect.width) * mapCanvas.width;
  const py = ((event.clientY - rect.top) / rect.height) * mapCanvas.height;
  const cx = mapCanvas.width * 0.5;
  const cy = mapCanvas.height * 0.5;
  const metersShown = 160;
  const wx = walkState.position.x + ((px - cx) / cx) * metersShown;
  const wz = walkState.position.z + ((py - cy) / cy) * metersShown;
  setWaypoint(wx, wz);
});

mapLaunchButton?.addEventListener('click', openWorldMap);
walkMapExpandButton?.addEventListener('click', openWorldMap);
worldMapCloseButton?.addEventListener('click', closeWorldMap);
worldMapOverlay?.addEventListener('click', (event) => {
  if (event.target === worldMapOverlay || event.target.classList.contains('world-map-veil')) {
    closeWorldMap();
  }
});
worldMapZoomIn?.addEventListener('click', () => fullWorldMap.zoomBy(1.25));
worldMapZoomOut?.addEventListener('click', () => fullWorldMap.zoomBy(1 / 1.25));
worldMapReset?.addEventListener('click', () => fullWorldMap.fitToCanvas());
for (const btn of worldMapLayerButtons) {
  btn.addEventListener('click', () => {
    const layer = btn.dataset.mapLayer;
    const next = !btn.classList.contains('is-on');
    btn.classList.toggle('is-on', next);
    btn.setAttribute('aria-pressed', String(next));
    fullWorldMap.setLayer(layer, next);
    audio.click();
  });
}
worldMapFlyButton?.addEventListener('click', () => {
  if (!selectedMapPlaceId || walkState.active) return;
  closeWorldMap();
  flyTo(selectedMapPlaceId);
});
worldMapWalkButton?.addEventListener('click', () => {
  if (!selectedMapPlaceId) return;
  closeWorldMap();
  walkToPlace(selectedMapPlaceId);
});
worldMapTravelButton?.addEventListener('click', () => {
  if (!waypoint) return;
  closeWorldMap();
  if (!walkState.active) startWalk();
  window.setTimeout(() => fastTravelToWaypoint(), 80);
});
worldMapClearWpButton?.addEventListener('click', clearWaypoint);

function setWeather(rain) {
  weather = rain ? 'rain' : 'clear';
  state.weather = weather;
  world.life?.setRain(rain);
  weatherButton?.classList.toggle('is-active', rain);
  weatherButton?.setAttribute('aria-pressed', String(rain));
  document.body.dataset.weather = weather;
  showToast(rain ? 'Rain sweeps the valley' : 'The rain clears', 2200);
  audio.click();
}

function setCycle(on) {
  cycleEnabled = !!on;
  cycleClock = 0;
  cycleButton?.classList.toggle('is-active', cycleEnabled);
  cycleButton?.setAttribute('aria-pressed', String(cycleEnabled));
  showToast(cycleEnabled ? 'The hours begin to turn' : 'The hours hold still', 2000);
  audio.click();
}

renderer.domElement.addEventListener('pointerdown', (event) => {
  if (!walkState.active || walkState.transition) return;
  if (event.pointerType === 'mouse') {
    if (event.button !== 0) return;
    walkState.dragging = true;
    walkState.lastPointerX = event.clientX;
    walkState.lastPointerY = event.clientY;
    if (document.pointerLockElement !== renderer.domElement) requestWalkPointerLock();
  } else {
    walkState.activePointer = event.pointerId;
    walkState.lastPointerX = event.clientX;
    walkState.lastPointerY = event.clientY;
  }
});

window.addEventListener('pointermove', (event) => {
  if (!walkState.active || walkState.transition) return;
  if (document.pointerLockElement === renderer.domElement) return;

  if (event.pointerType === 'touch') {
    if (event.pointerId !== walkState.activePointer) return;
    const dx = event.clientX - walkState.lastPointerX;
    const dy = event.clientY - walkState.lastPointerY;
    walkState.lastPointerX = event.clientX;
    walkState.lastPointerY = event.clientY;
    rotateWalk(dx, dy, 0.0042);
  } else if (walkState.dragging) {
    const dx = event.clientX - walkState.lastPointerX;
    const dy = event.clientY - walkState.lastPointerY;
    walkState.lastPointerX = event.clientX;
    walkState.lastPointerY = event.clientY;
    rotateWalk(dx, dy, 0.0026);
  }
});

document.addEventListener('mousemove', (event) => {
  if (!walkState.active || walkState.transition) return;
  if (document.pointerLockElement !== renderer.domElement) return;
  rotateWalk(event.movementX || 0, event.movementY || 0);
});

window.addEventListener('pointerup', (event) => {
  if (!walkState.active) return;
  if (event.pointerType === 'touch') {
    if (event.pointerId === walkState.activePointer) walkState.activePointer = null;
  } else {
    walkState.dragging = false;
  }
});

window.addEventListener('pointercancel', (event) => {
  if (!walkState.active) return;
  if (event.pointerType === 'touch') {
    if (event.pointerId === walkState.activePointer) walkState.activePointer = null;
  } else {
    walkState.dragging = false;
  }
});

document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === renderer.domElement;
  walkState.pointerLocked = locked;
  if (locked && !walkState.active) document.exitPointerLock();
});

document.addEventListener('pointerlockerror', () => {
  walkState.pointerLocked = false;
});

for (const button of walkPadButtons) {
  const direction = button.dataset.walk;
  const press = (event) => {
    event.preventDefault();
    walkState.touch[direction] = true;
    try {
      button.setPointerCapture(event.pointerId);
    } catch {
      // The pad still works without pointer capture.
    }
  };
  const release = () => {
    walkState.touch[direction] = false;
  };
  button.addEventListener('pointerdown', press);
  button.addEventListener('pointerup', release);
  button.addEventListener('pointercancel', release);
  button.addEventListener('lostpointercapture', release);
}

window.addEventListener('blur', () => {
  walkState.keys.clear();
  walkState.touch = { forward: false, back: false, left: false, right: false };
  walkState.dragging = false;
  walkState.activePointer = null;
});

window.addEventListener('keydown', (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  const key = event.key.toLowerCase();

  if (tourState.active) {
    if (key === 'escape') {
      event.preventDefault();
      endTour(false);
    } else if (key === ' ' && !event.repeat) {
      event.preventDefault();
      toggleTourPause();
    } else if (key === 'arrowright') {
      event.preventDefault();
      jumpTourChapter(1);
    } else if (key === 'arrowleft') {
      event.preventDefault();
      jumpTourChapter(-1);
    }
    return;
  }

  if (walkState.active) {
    if (key === 'tab') {
      event.preventDefault();
      toggleWorldMap();
      return;
    }
    if (key === 'escape') {
      event.preventDefault();
      if (walkState.spyglass) {
        walkState.spyglass = false;
        updateWalkInteraction();
      } else if (walkState.photoMode) setPhotoMode(false);
      else if (worldMapOpen) closeWorldMap();
      else if (document.body.classList.contains('places-open')) closePlaces();
      else endWalk();
      return;
    }
    if (worldMapOpen) {
      if (key === 'g' && waypoint) {
        event.preventDefault();
        closeWorldMap();
        fastTravelToWaypoint();
      }
      return;
    }
    if (key === 'f') {
      event.preventDefault();
      endWalk();
      return;
    }
    if (key === 'p') {
      event.preventDefault();
      if (document.body.classList.contains('places-open')) closePlaces();
      else openPlaces();
      return;
    }
    if (key === 'e') {
      event.preventDefault();
      walkInteract();
      return;
    }
    if (key === 'v') {
      setThirdPerson(!walkState.thirdPerson);
      return;
    }
    if (key === 'o') {
      event.preventDefault();
      setPhotoMode(!walkState.photoMode);
      return;
    }
    if (key === 'enter' && walkState.photoMode) {
      event.preventDefault();
      capturePhoto();
      return;
    }
    if (key === 'n') {
      event.preventDefault();
      document.getElementById('walk-map-wrap')?.classList.toggle('is-collapsed');
      return;
    }
    if (key === 'g') {
      event.preventDefault();
      fastTravelToWaypoint();
      return;
    }
    if (key === 'b') {
      soundButton?.click();
      return;
    }
    if (key === 'r') {
      weatherButton?.click();
      return;
    }
    if (key === 'k') {
      cycleButton?.click();
      return;
    }
    if (key === 'u') {
      setUELook(!state.ueLook);
      showToast(state.ueLook ? 'UE look on' : 'UE look off · lighter rendering', 1800);
      return;
    }
    if (key === 'm') {
      event.preventDefault();
      cycleMood(true);
      return;
    }
    if (walkState.ride?.type === 'train' && !worldMapOpen && !document.body.classList.contains('places-open') && !walkState.photoMode) {
      if (key === 'escape') {
        event.preventDefault();
        alightFromTrain(true);
        return;
      }
      if (key === 'e') {
        event.preventDefault();
        alightFromTrain(false);
        return;
      }
      if (key === ' ' && !event.repeat) {
        event.preventDefault();
        toggleTrainPause();
        return;
      }
      if (key === 'arrowleft') {
        event.preventDefault();
        jumpTrainStop(-1);
        return;
      }
      if (key === 'arrowright') {
        event.preventDefault();
        jumpTrainStop(1);
        return;
      }
      if (key === 'l' && !event.repeat) {
        event.preventDefault();
        toggleTrainAutoLook();
        return;
      }
      if (key === 'x' && !event.repeat) {
        event.preventDefault();
        toggleTrainSpeed();
        return;
      }
      if ((key === '1' || key === '2' || key === '3') && !event.repeat) {
        event.preventDefault();
        setTrainSeat(Number(key) - 1, false);
        return;
      }
    }
    if (key === 'y' && !event.repeat) {
      event.preventDefault();
      if (walkState.ride?.type === 'train') alightFromTrain(false);
      else startTrainTour();
      return;
    }
    if (key === ' ') {
      event.preventDefault();
      if (!event.repeat && !walkState.photoMode) walkState.jumpQueued = true;
      return;
    }
    if (
      key === 'w' ||
      key === 'a' ||
      key === 's' ||
      key === 'd' ||
      key === 'arrowup' ||
      key === 'arrowdown' ||
      key === 'arrowleft' ||
      key === 'arrowright' ||
      key === 'shift'
    ) {
      walkState.keys.add(key);
      event.preventDefault();
    }
    return;
  }

  if (key === 'tab') {
    event.preventDefault();
    toggleWorldMap();
    return;
  }

  if (event.repeat) return;

  if (key === 'escape' && worldMapOpen) {
    event.preventDefault();
    closeWorldMap();
    return;
  }

  if (key === 'escape' && document.body.classList.contains('places-open')) {
    event.preventDefault();
    closePlaces();
    return;
  }

  if (key === 'v') setEagle(!state.eagle);
  else if (key === 'c') setCinematic(!state.cinematic);
  else if (key === 'u') {
    setUELook(!state.ueLook);
    showToast(state.ueLook ? 'UE look on' : 'UE look off · lighter rendering', 1800);
  } else if (key === 'p') {
    if (document.body.classList.contains('places-open')) closePlaces();
    else openPlaces();
  } else if (key === 'm') {
    cycleMood(false);
  } else if (placeByKey.has(key)) flyTo(placeByKey.get(key));
  else if (key === 't') startTour();
  else if (key === 'y') startTrainTour();
  else if (key === 'f') startWalk();
  else if (key === 'h') document.body.classList.toggle('hud-hidden');
});

window.addEventListener('keyup', (event) => {
  walkState.keys.delete(event.key.toLowerCase());
});

/* ---------------- Cinematic stack ---------------- */

const cinematicDir = new THREE.Vector3();
const cinematicSun = new THREE.Vector3();
const cinematicNDC = new THREE.Vector2(0, 0);
const focusRaycaster = new THREE.Raycaster();
let focusSampleAge = 1;
let taaActive = false;
let taaFrame = 0;
const taaPrevPosition = new THREE.Vector3(1e9, 1e9, 1e9);
const taaPrevQuaternion = new THREE.Quaternion();

function updateLightShafts(dt) {
  if (!state.ueLook) {
    lightShafts.uniforms.uIntensity.value = 0;
    return;
  }
  camera.updateMatrixWorld();
  camera.getWorldDirection(cinematicDir);
  cinematicSun
    .copy(atmosphere.sunDirection)
    .multiplyScalar(1400)
    .add(camera.position)
    .project(camera);

  const facing = cinematicDir.dot(atmosphere.sunDirection);
  const x = cinematicSun.x * 0.5 + 0.5;
  const y = cinematicSun.y * 0.5 + 0.5;
  const overrun = Math.max(0, -x, x - 1, -y, y - 1);
  const edge = clamp(1 - overrun / 0.28, 0, 1);
  const weatherScale = weather === 'rain' ? 0.32 : 1;
  const mood = MOODS[state.mood] || MOODS.golden;
  const target =
    cinematicSun.z < 1 && facing > 0.02
      ? mood.shaft * edge * clamp(facing * 3, 0, 1) * weatherScale
      : 0;
  const current = lightShafts.uniforms.uIntensity.value;
  lightShafts.uniforms.uIntensity.value += (target - current) * Math.min(1, dt * 3.2);
  lightShafts.uniforms.uSun.value.set(x, y);
  lightShafts.uniforms.uTime.value = clock.elapsedTime;
}

function updateDepthOfField(dt) {
  if (!state.ueLook) {
    bokeh.enabled = false;
    return;
  }
  const photo = walkState.active && walkState.photoMode;
  bokeh.enabled = photo;
  if (!bokeh.enabled) return;

  let target = state.focusDistance;
  focusSampleAge += dt;
  if (focusSampleAge > 0.22) {
    focusSampleAge = 0;
    camera.updateMatrixWorld();
    focusRaycaster.setFromCamera(cinematicNDC, camera);
    const hits = focusRaycaster.intersectObjects(scene.children, true);
    const hit = hits.find(
      (item) =>
        item.object !== atmosphere.sky &&
        !item.object.isSprite &&
        !item.object.isPoints &&
        item.distance > 1.2,
    );
    if (hit) target = hit.distance;
  }

  state.focusDistance += (target - state.focusDistance) * Math.min(1, dt * 4);
  bokeh.uniforms.focus.value = state.focusDistance;
  bokeh.uniforms.aperture.value = 0.00012;
  bokeh.uniforms.maxblur.value = 0.0085;
}

function updateEyeAdaptation(dt) {
  if (!state.ueLook) {
    renderer.toneMappingExposure = state.baseExposure;
    return;
  }
  camera.getWorldDirection(cinematicDir);
  const skyward = Math.max(0, cinematicDir.y);
  const groundward = Math.max(0, -cinematicDir.y);
  const facingSun = Math.max(0, cinematicDir.dot(atmosphere.sunDirection));
  const target =
    state.baseExposure * (1 - skyward * 0.14 - facingSun * 0.06 + groundward * 0.05);
  renderer.toneMappingExposure +=
    (target - renderer.toneMappingExposure) * Math.min(1, dt * 2.2);
}

function halton(index, base) {
  let result = 0;
  let fraction = 1;
  let i = index;
  while (i > 0) {
    fraction /= base;
    result += fraction * (i % base);
    i = Math.floor(i / base);
  }
  return result;
}

function updateTemporalAA() {
  const photo = state.ueLook && walkState.active && walkState.photoMode;
  if (!photo) {
    taaActive = false;
    taa.enabled = false;
    return;
  }

  const still =
    camera.position.distanceToSquared(taaPrevPosition) < 1e-6 &&
    Math.abs(taaPrevQuaternion.dot(camera.quaternion)) > 0.999999 &&
    walkState.fov === camera.fov;
  taaPrevPosition.copy(camera.position);
  taaPrevQuaternion.copy(camera.quaternion);

  if (!still) {
    taaActive = false;
    taa.enabled = false;
    return;
  }

  if (!taaActive) {
    taaActive = true;
    taa.enabled = true;
    taa.reset = true;
  }
}

function applyTemporalJitter() {
  if (!taaActive) return;
  taaFrame += 1;
  const width = window.innerWidth;
  const height = window.innerHeight;
  const jx = (halton(taaFrame % 16 + 1, 2) - 0.5) * 0.9;
  const jy = (halton(taaFrame % 16 + 1, 3) - 0.5) * 0.9;
  camera.setViewOffset(width, height, jx, jy, width, height);
}

function clearTemporalJitter() {
  if (taaActive) camera.clearViewOffset();
}

/* ---------------- Boot + loop ---------------- */

buildPlacesGallery();
applyMood('golden', [12, 205]);
setActiveShot('arrival');
updateGrain();

const clock = new THREE.Clock();
let firstFrame = true;

function tick() {
  const rawDt = clock.getDelta();
  const dt = Math.min(rawDt, 0.05);
  const t = clock.elapsedTime;
  state.frames += 1;
  state.frameMs += (rawDt * 1000 - state.frameMs) * 0.08;

  if (tourState.active) {
    updateTour(rawDt);
  } else if (walkState.active) {
    updateWalk(dt);
  } else if (state.tween) {
    const tw = state.tween;
    tw.elapsed += rawDt;
    const k = Math.min(1, tw.elapsed / tw.duration);
    const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    camera.position.lerpVectors(tw.fromPosition, tw.toPosition, e);
    controls.target.lerpVectors(tw.fromTarget, tw.toTarget, e);
    camera.position.y = Math.max(camera.position.y, 1.4);
    camera.lookAt(controls.target);
    if (k >= 1) {
      state.tween = null;
      controls.enabled = true;
      controls.update();
      scheduleResume(1500);
    }
  } else {
    controls.update();
    if (camera.position.y < 1.35) {
      camera.position.y = 1.35;
      controls.update();
    }
  }

  world.update(t, dt, weather);
  if (walkState.active && walkState.ride?.type === 'train') {
    const ride = walkState.ride;
    const seat = TRAIN_SEATS[ride.seatIndex] ?? TRAIN_SEATS[0];
    const pose = world.railway?.getObservationDeckPose?.(seat.id);
    if (pose) {
      walkState.position.set(pose.x, pose.y, pose.z);
      walkAvatar.position.set(pose.x, pose.seatY, pose.z);
      walkAvatar.rotation.y = pose.yaw;
      applyWalkCamera();
    }
  }
  world.life?.update(t, dt, {
    mood: state.mood,
    weather,
    player: { x: camera.position.x, z: camera.position.z },
  });
  atmosphere.update(t);
  audio.update(t, dt, {
    mood: state.mood,
    weather,
    player: { x: camera.position.x, z: camera.position.z },
  });

  if (cycleEnabled && !walkState.photoMode) {
    cycleClock += dt;
    if (cycleClock > 58) {
      cycleClock = 0;
      cycleMood(false);
      if (walkState.active) showToast(`The hour turns · ${MOOD_NAMES[state.mood]}`, 2400);
    }
  }

  const targetEagle = state.eagle ? 1 : 0;
  state.eagleMix += (targetEagle - state.eagleMix) * Math.min(1, dt * 5.5);
  grade.uniforms.uEagle.value = state.eagleMix;
  grade.uniforms.uTime.value = t;
  bloom.strength = parseFloat(bloomInput.value);

  updateLightShafts(dt);
  updateDepthOfField(dt);
  updateEyeAdaptation(dt);
  updateTemporalAA();
  applyTemporalJitter();

  _lightPoolTimer -= dt;
  if (_lightPoolTimer <= 0) {
    _lightPoolTimer = 0.08;
    updatePointLightPool();
  }
  if (renderer.shadowMap.enabled) {
    _shadowRefreshTimer -= dt;
    const sunMoved = atmosphere.sunLight.position.distanceToSquared(_lastShadowSunPos) > 0.25;
    if (sunMoved || _shadowRefreshTimer <= 0) {
      _lastShadowSunPos.copy(atmosphere.sunLight.position);
      _shadowRefreshTimer = 0.45;
      renderer.shadowMap.needsUpdate = true;
    }
  }

  composer.render();
  clearTemporalJitter();

  if (captureRequest) {
    captureRequest = false;
    try {
      const url = renderer.domElement.toDataURL('image/png');
      const link = document.createElement('a');
      link.href = url;
      link.download = `crestfall-${new Date().toISOString().replace(/[:.]/g, '-')}.png`;
      link.click();
      showToast('Photo saved to your downloads', 2400);
    } catch {
      showToast('The photograph could not be saved', 2400);
    }
  }

  if (walkState.active) {
    mapTimer -= dt;
    if (mapTimer <= 0) {
      mapTimer = 0.18;
      drawMap();
    }
    compassTimer -= dt;
    if (compassTimer <= 0) {
      compassTimer = 0.08;
      drawCompass();
    }
  } else {
    mapTimer = 0;
    compassTimer = 0;
  }

  if (worldMapOpen) {
    fullWorldMap.render();
  }

  if (firstFrame) {
    firstFrame = false;
    window.setTimeout(() => {
      document.getElementById('boot').classList.add('is-done');
      document.body.classList.add('is-ready');
    }, 420);
  }

  scheduleNextFrame();
}

function scheduleNextFrame() {
  if (!isSoftwareGl) {
    requestAnimationFrame(tick);
    return;
  }
  if (typeof gl.fenceSync === 'function') {
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const wait = (tries = 0) => {
      const status = gl.clientWaitSync(sync, 0, 0);
      if (status === gl.ALREADY_SIGNALED || status === gl.CONDITION_SATISFIED || tries >= 250) {
        gl.deleteSync(sync);
        window.setTimeout(() => requestAnimationFrame(tick), 600);
      } else {
        window.setTimeout(() => wait(tries + 1), 40);
      }
    };
    wait();
  } else {
    window.setTimeout(() => requestAnimationFrame(tick), 600);
  }
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  sizeCinematicPasses();
  if (worldMapOpen && worldMapStage) {
    fullWorldMap.resize(worldMapStage.clientWidth, worldMapStage.clientHeight);
    fullWorldMap.render();
  }
});

tick();

// Debug handle (harmless, handy for tweaking shots from the console).
window.__firenze = {
  camera,
  controls,
  state,
  flyTo,
  openMap: openWorldMap,
  scene,
  renderer,
  world,
  materials,
  textures,
  atmosphere,
  bloom,
  grade,
  gtao,
  bokeh,
  lightShafts,
  smaa,
  taa,
  environment,
  setUELook,
  resizeCinematic: sizeCinematicPasses,
  presets,
  roads: roadsApi,
  audio,
  tour: {
    state: tourState,
    chapters: tourChapters,
    start: startTour,
    stop: () => endTour(false),
    pause: () => toggleTourPause(true),
    resume: () => toggleTourPause(false),
    next: () => jumpTourChapter(1),
    prev: () => jumpTourChapter(-1),
    seek(seconds) {
      if (!tourState.active) startTour();
      if (!tourState.active) return;
      toggleTourPause(true);
      tourState.elapsed = clamp(seconds, 0, tourState.duration);
      const k = tourState.elapsed / tourState.duration;
      applyTour(k);
      updateTourStage(k);
      tourProgressBar.style.width = `${(k * 100).toFixed(2)}%`;
    },
  },
  walk: {
    state: walkState,
    config: WALK,
    viewpoint: WALK_VIEW,
    start: startWalk,
    stop: endWalk,
    climb: toggleWalkViewpoint,
    interact: walkInteract,
    setWaypoint,
    travel: fastTravelToWaypoint,
    toPlace: walkToPlace,
    stamp: stampPlace,
    stamps: stamped,
    setWeather,
    setCycle,
    setPhotoMode,
    cycleMood,
    boardTrain: startTrainRide,
    alightTrain: alightFromTrain,
    trainTour: {
      start: startTrainTour,
      exit: () => alightFromTrain(false),
      setSeat: (idx) => setTrainSeat(idx, false),
      next: () => jumpTrainStop(1),
      prev: () => jumpTrainStop(-1),
      togglePause: toggleTrainPause,
      toggleAutoLook: toggleTrainAutoLook,
      toggleSpeed: toggleTrainSpeed,
      getStatus: () => world.railway?.getTourStatus?.() ?? null,
    },
    blocked: (x, z, feet = null) =>
      walkBlocked(x, z, feet ?? walkSurfaceAt(x, z, 220, 0)),
    surface: (x, z) => walkSurfaceAt(x, z, 220, 0),
    step(seconds = 1 / 60, steps = 1) {
      if (!walkState.active) return;
      for (let i = 0; i < steps; i++) updateWalk(seconds);
    },
    teleport(x, z, yaw = walkState.yaw, pitch = walkState.pitch, y = null) {
      if (!walkState.active) startWalk();
      if (!walkState.active) return;
      walkState.transition = null;
      walkState.ride = null;
      walkState.frozen = false;
      const feet = y ?? walkSurfaceAt(x, z, 220, 0);
      walkState.position.set(x, feet + WALK.eye, z);
      walkState.viewpoint = isRoofSpot(x, z, feet) ? 'roof' : 'ground';
      walkState.onRoof = walkState.viewpoint === 'roof';
      walkState.velocity.set(0, 0);
      walkState.verticalVelocity = 0;
      walkState.grounded = true;
      walkState.yaw = yaw;
      walkState.pitch = pitch;
      walkAvatar.position.set(x, feet, z);
      applyWalkCamera();
      updateWalkInteraction();
    },
  },
};
