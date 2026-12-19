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
import { RIVER, BRIDGE } from './scenery.js';

const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.58;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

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
controls.maxDistance = 380;
controls.maxPolarAngle = Math.PI * 0.7;
controls.autoRotate = true;
controls.autoRotateSpeed = 0.22;
controls.update();

const textures = createTextures(renderer);
const materials = createMaterials(textures);
const atmosphere = createAtmosphere(scene);
atmosphere.setSun(12, 25);
const world = buildWorld(scene, materials, textures, atmosphere);

const state = {
  cinematic: true,
  ueLook: true,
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
const UE_DPR_CAP = 1.6;
function renderPixelRatio() {
  return Math.min(window.devicePixelRatio || 1, state?.ueLook === false ? 2 : UE_DPR_CAP);
}
composer.setPixelRatio(renderPixelRatio());
composer.setSize(window.innerWidth, window.innerHeight);
composer.renderTarget1.samples = 4;
composer.renderTarget2.samples = 4;

const renderPass = new RenderPass(scene, camera);
composer.addPass(renderPass);

// Ground-truth ambient occlusion. Rendering the AO buffer at 60% resolution
// keeps the contact shadows while leaving headroom for the rest of the stack.
const gtao = new GTAOPass(scene, camera, window.innerWidth, window.innerHeight);
gtao.output = GTAOPass.OUTPUT.Default;
gtao.blendIntensity = 0.9;
gtao.updateGtaoMaterial({
  radius: 2.4,
  distanceExponent: 1.2,
  thickness: 1.6,
  scale: 1.35,
  samples: 16,
  distanceFallOff: 1.2,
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
  gtao.setSize(
    Math.max(1, Math.round(width * ratio * ANISO_SCALE)),
    Math.max(1, Math.round(height * ratio * ANISO_SCALE)),
  );
  grade.uniforms.uResolution.value.set(width * ratio, height * ratio);
}
sizeCinematicPasses();

function applyShadowQuality() {
  const shadow = atmosphere.sunLight.shadow;
  const size = state.ueLook ? 3072 : 2048;
  if (shadow.mapSize.x === size) return;
  shadow.mapSize.set(size, size);
  if (shadow.map) {
    shadow.map.dispose();
    shadow.map = null;
  }
}
applyShadowQuality();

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

/** Feet-level spawn for every place, so flying there and pressing F stays there. */
const WALK_SPAWNS = {
  arrival: { x: 10.5, z: 27.6, y: roofLevel, lookX: -4, lookZ: -60 },
  citadel: { x: -56, z: -168, y: castleLevel, lookX: -56, lookZ: -157 },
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
    haze: 1.3,
    bloom: 0.45,
    bloomThreshold: 0.82,
    shaft: 0.12,
    exposure: 0.7,
    fogHigh: 0xead9bd,
    fogLow: 0xd9ad7c,
    sunElevation: 12,
    sunAzimuth: 25,
    hillsNear: 0xffffff,
    hillsFar: 0xffffff,
  },
  twilight: {
    haze: 1.55,
    bloom: 0.62,
    bloomThreshold: 0.72,
    shaft: 0.09,
    exposure: 0.9,
    fogHigh: 0x9c8aa2,
    fogLow: 0xd08a76,
    sunElevation: 4,
    sunAzimuth: 248,
    hillsNear: 0xd8babc,
    hillsFar: 0xb3a7bb,
  },
  night: {
    haze: 1.85,
    bloom: 0.78,
    bloomThreshold: 0.6,
    shaft: 0.06,
    exposure: 1.08,
    fogHigh: 0x101d34,
    fogLow: 0x1b2c47,
    sunElevation: 26,
    sunAzimuth: 215,
    hillsNear: 0x5b7192,
    hillsFar: 0x47597a,
  },
};

/* ---------------- Memory sequence ---------------- */

const TOUR_DURATION = 26;

// A single crane shot: high over the eastern roofs, down into the market,
// across the viaduct and up the river valley to the citadel on its crag.
const tourCameraPoints = [
  [92, 50, 64],
  [58, 34, 44],
  [30, 14, 20],
  [18, 7.2, 17],
  [26, 12, 0],
  [58, 22, -60],
  [92, 24, -96],
  [40, 30, -120],
  [-10, 38, -120],
  [-40, 34, -150],
  [-54, 27, -168],
].map(([x, y, z]) => new THREE.Vector3(x, y, z));

const tourTargetPoints = [
  [-12, 16, -46],
  [-6, 14, -40],
  [-4, 8, -20],
  [-6, 5, -10],
  [6, 8, -30],
  [40, 10, -110],
  [46, 8, -124],
  [-20, 16, -150],
  [-52, 16, -176],
  [-56, 18, -176],
  [-56, 24, -176],
].map(([x, y, z]) => new THREE.Vector3(x, y, z));

const tourCameraCurve = new THREE.CatmullRomCurve3(tourCameraPoints, false, 'centripetal', 0.5);
const tourTargetCurve = new THREE.CatmullRomCurve3(tourTargetPoints, false, 'centripetal', 0.5);
tourCameraCurve.arcLengthDivisions = 800;
tourTargetCurve.arcLengthDivisions = 800;

const tourChapters = [
  { at: 0, index: 'I', label: 'Golden Hour' },
  { at: 0.24, index: 'II', label: 'Market Day' },
  { at: 0.53, index: 'III', label: 'The Great Viaduct' },
  { at: 0.79, index: 'IV', label: 'The Citadel' },
];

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
  bounds: { minX: -245, maxX: 232, minZ: -205, maxZ: 238 },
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
  ride: null,
  frozen: false,
  interaction: null,
  onRoof: false,
  coyote: 0,
  jumpQueued: false,
  landDip: 0,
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
const tourChapterIndex = document.getElementById('tour-chapter-index');
const tourChapterLabel = document.getElementById('tour-chapter-label');
const tourProgressBar = document.getElementById('tour-progress-bar');
const walkButton = document.getElementById('walk-launch');
const walkExitButton = document.getElementById('walk-exit');
const walkHud = document.getElementById('walk-hud');
const walkPrompt = document.getElementById('walk-prompt');
const walkPromptText = document.getElementById('walk-prompt-text');
const walkPadButtons = [...document.querySelectorAll('[data-walk]')];
const moodButtons = [...document.querySelectorAll('[data-mood]')];
const placesButton = document.getElementById('places-launch');
const placesOverlay = document.getElementById('places');
const placesCloseButton = document.getElementById('places-close');
const placesGrid = document.getElementById('places-grid');
const placesModeButtons = [...document.querySelectorAll('[data-places-mode]')];
const placesStampCount = document.getElementById('places-stamp-count');
const walkPlaceLabel = document.querySelector('.walk-place');
const walkStampCount = document.getElementById('walk-stamp-count');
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
  for (const card of placeCards) {
    const has = stamped.has(card.dataset.place);
    card.dataset.stamped = String(has);
    const badge = card.querySelector('.place-stamp');
    if (badge) badge.textContent = has ? 'Stamped' : '';
  }
}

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
  controls.maxDistance = interior ? 9.5 : 380;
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
  gtao.enabled = state.ueLook;
  lightShafts.enabled = state.ueLook;
  // DOF is photo-mode only; updateDepthOfField decides per frame.
  bokeh.enabled = false;
  smaa.enabled = state.ueLook;
  if (!state.ueLook) taa.enabled = false;
  applyShadowQuality();
  sizeCinematicPasses();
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
  setCinematic(preset.cinematic);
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
  const eased = k * k * (3 - 2 * k);
  const position = tourCameraCurve.getPointAt(eased);
  const target = tourTargetCurve.getPointAt(eased);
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
  tourChapterIndex.textContent = stage.index;
  tourChapterLabel.textContent = stage.label;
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

function startTour() {
  if (tourState.active || walkState.active || !document.body.classList.contains('is-ready')) return;

  closePlaces();
  state.tween = null;
  window.clearTimeout(idleTimer);
  controls.enabled = false;
  controls.autoRotate = false;
  setControlLimits(false);
  applyMood('golden', [9, 205]);

  tourState.active = true;
  tourState.paused = false;
  tourState.elapsed = 0;
  tourState.stage = null;
  tourState.hudWasHidden = document.body.classList.contains('hud-hidden');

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
    setActiveShot('citadel');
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
    const headY = w.position.y + 0.25 + bob * 0.4;
    const dist = 4.4;
    const cp = Math.cos(w.pitch);
    const fx = -Math.sin(w.yaw) * cp;
    const fy = Math.sin(w.pitch);
    const fz = -Math.cos(w.yaw) * cp;
    let cx = w.position.x - fx * dist;
    let cy = headY - fy * dist + 1.1;
    let cz = w.position.z - fz * dist;
    const floor = walkSurfaceAt(cx, cz, headY - WALK.eye, 200);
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

function updateRide(dt) {
  const ride = walkState.ride;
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

function updateWalkInteraction() {
  if (!walkState.active) return;
  let next = null;
  if (!walkState.transition && !walkState.ride && !walkState.frozen && !walkState.photoMode) {
    const feet = walkState.position.y - WALK.eye;
    const stone = roadsApi?.rooftop?.stone;
    if (onRoof() && stone) {
      const d = Math.hypot(walkState.position.x - stone.x, walkState.position.z - stone.z);
      if (d < 4.2) {
        next = { type: 'hourstone', text: 'Touch the Hourstone', detail: MOOD_NAMES[state.mood] };
      } else {
        next = { type: 'descend', text: 'Descend the rooftop ladder' };
      }
    } else if (nearViewpointBase() && feet < 3) {
      next = { type: 'climb', text: 'Climb to the Hourstone rooftop' };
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
  if (!action || !walkState.active || walkState.transition || walkState.ride) return;
  if (action.type === 'climb') {
    startViewpointTransition('up');
  } else if (action.type === 'descend') {
    startViewpointTransition('down');
  } else if (action.type === 'hourstone') {
    cycleMood();
  } else if (action.type === 'ferry') {
    startFerryRide(action.side === 'south');
  } else if (action.type === 'incline') {
    startInclineRide(action.direction);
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

const MAP_BOUNDS = { minX: -272, maxX: 272, minZ: -232, maxZ: 240 };

function projectMap(x, z, width, height) {
  return {
    x: ((x - MAP_BOUNDS.minX) / (MAP_BOUNDS.maxX - MAP_BOUNDS.minX)) * width,
    y: ((z - MAP_BOUNDS.minZ) / (MAP_BOUNDS.maxZ - MAP_BOUNDS.minZ)) * height,
  };
}

function unprojectMap(px, py, width, height) {
  return {
    x: MAP_BOUNDS.minX + (px / width) * (MAP_BOUNDS.maxX - MAP_BOUNDS.minX),
    z: MAP_BOUNDS.minZ + (py / height) * (MAP_BOUNDS.maxZ - MAP_BOUNDS.minZ),
  };
}

function setWaypoint(x, z) {
  waypoint = { x, z };
  const label = document.getElementById('walk-waypoint-label');
  if (label) {
    const d = Math.hypot(walkState.position.x - x, walkState.position.z - z);
    label.textContent = `Waypoint · ${Math.round(d)} m`;
  }
  audio.click();
  showToast('Waypoint set · press G to fast travel');
}

function drawMap() {
  if (!mapCanvas) return;
  const ctx = mapCanvas.getContext('2d');
  if (!ctx) return;
  const w = mapCanvas.width;
  const h = mapCanvas.height;
  ctx.clearRect(0, 0, w, h);

  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, 'rgba(20, 27, 20, 0.94)');
  bg.addColorStop(1, 'rgba(28, 22, 15, 0.96)');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // River band.
  ctx.strokeStyle = 'rgba(91, 130, 128, 0.72)';
  ctx.lineWidth = Math.max(5, ((RIVER.halfWidth * 2) / (MAP_BOUNDS.maxX - MAP_BOUNDS.minX)) * w);
  ctx.beginPath();
  for (let i = 0; i <= 60; i++) {
    const x = MAP_BOUNDS.minX + ((MAP_BOUNDS.maxX - MAP_BOUNDS.minX) * i) / 60;
    const p = projectMap(x, RIVER.centerZ(x), w, h);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();

  // City wall and gates.
  ctx.strokeStyle = 'rgba(196, 176, 137, 0.32)';
  ctx.lineWidth = 1.5;
  const wallZ = 120.5;
  const wl = projectMap(-148, wallZ, w, h);
  const wr = projectMap(148, wallZ, w, h);
  ctx.beginPath();
  ctx.moveTo(wl.x, wl.y);
  ctx.lineTo(wr.x, wr.y);
  ctx.stroke();
  for (const gx of [-15.5, 15.5]) {
    const p = projectMap(gx, wallZ, w, h);
    ctx.fillStyle = 'rgba(201, 168, 106, 0.75)';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Roads and trails.
  const routes = roadsApi?.routes ?? [];
  for (const route of routes) {
    ctx.strokeStyle =
      route.surface === 'trail' ? 'rgba(177, 151, 99, 0.34)' : 'rgba(208, 190, 150, 0.5)';
    ctx.lineWidth = route.surface === 'trail' ? 1 : 1.8;
    ctx.beginPath();
    route.points.forEach(([x, z], i) => {
      const p = projectMap(x, z, w, h);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
  }

  // Viaduct deck.
  const bridgeA = projectMap(BRIDGE.x - BRIDGE.width / 2, BRIDGE.z - BRIDGE.length / 2, w, h);
  const bridgeB = projectMap(BRIDGE.x + BRIDGE.width / 2, BRIDGE.z + BRIDGE.length / 2, w, h);
  ctx.strokeStyle = 'rgba(224, 204, 164, 0.86)';
  ctx.lineWidth = Math.max(3, (BRIDGE.width / (MAP_BOUNDS.maxX - MAP_BOUNDS.minX)) * w);
  ctx.beginPath();
  ctx.moveTo(bridgeA.x, bridgeA.y);
  ctx.lineTo(bridgeB.x, bridgeB.y);
  ctx.stroke();

  // Sentinel Ridge.
  if (roadsApi?.ridge) {
    const p = projectMap(roadsApi.ridge.x, roadsApi.ridge.z, w, h);
    const r = (roadsApi.ridge.radius / (MAP_BOUNDS.maxX - MAP_BOUNDS.minX)) * w;
    ctx.fillStyle = 'rgba(123, 118, 84, 0.2)';
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Places, one mark per distinct walk spawn.
  const seen = new Set();
  for (const place of PLACES) {
    const spot = place.walk;
    if (!spot) continue;
    const key = `${Math.round(spot.x / 4)}:${Math.round(spot.z / 4)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const p = projectMap(spot.x, spot.z, w, h);
    ctx.fillStyle = 'rgba(201, 168, 106, 0.82)';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(236, 225, 201, 0.58)';
    ctx.font = '7px Inter, sans-serif';
    ctx.fillText(place.numeral, p.x + 4, p.y + 2.6);
  }

  // Waypoint.
  if (waypoint) {
    const p = projectMap(waypoint.x, waypoint.z, w, h);
    ctx.strokeStyle = 'rgba(240, 196, 118, 0.95)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(p.x - 8, p.y);
    ctx.lineTo(p.x + 8, p.y);
    ctx.moveTo(p.x, p.y - 8);
    ctx.lineTo(p.x, p.y + 8);
    ctx.stroke();
  }

  // Player arrow.
  const pp = projectMap(walkState.position.x, walkState.position.z, w, h);
  const angle = Math.atan2(-Math.cos(walkState.yaw), -Math.sin(walkState.yaw));
  ctx.save();
  ctx.translate(pp.x, pp.y);
  ctx.rotate(angle);
  ctx.fillStyle = '#f4e3be';
  ctx.beginPath();
  ctx.moveTo(6, 0);
  ctx.lineTo(-4, 3.6);
  ctx.lineTo(-2, 0);
  ctx.lineTo(-4, -3.6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Frame.
  ctx.strokeStyle = 'rgba(236, 225, 201, 0.16)';
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
}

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

function startWalk() {
  if (walkState.active || tourState.active || !document.body.classList.contains('is-ready')) {
    return;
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
  requestWalkPointerLock();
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
  walkState.velocity.set(0, 0);
  walkState.verticalVelocity = 0;
  walkState.prompt = '';
  walkState.interaction = null;
  walkAvatar.visible = false;

  if (document.pointerLockElement === renderer.domElement) document.exitPointerLock();

  document.body.classList.remove('walk-active', 'photo-active');
  walkHud?.setAttribute('aria-hidden', 'true');
  document.getElementById('walk-map-wrap')?.setAttribute('aria-hidden', 'true');
  document.getElementById('walk-compass-wrap')?.setAttribute('aria-hidden', 'true');
  photoUI?.setAttribute('aria-hidden', 'true');
  walkPrompt?.classList.remove('is-visible');
  walkPrompt?.setAttribute('aria-hidden', 'true');
  walkButton.classList.remove('is-active');
  walkExitButton?.blur();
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
    applyWalkCamera();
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

walkButton.addEventListener('click', startWalk);
walkExitButton.addEventListener('click', endWalk);
walkPrompt.addEventListener('click', walkInteract);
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
  const worldPoint = unprojectMap(px, py, mapCanvas.width, mapCanvas.height);
  setWaypoint(worldPoint.x, worldPoint.z);
});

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
    }
    return;
  }

  if (walkState.active) {
    if (key === 'escape') {
      event.preventDefault();
      if (walkState.photoMode) setPhotoMode(false);
      else if (document.body.classList.contains('places-open')) closePlaces();
      else endWalk();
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

  if (event.repeat) return;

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

  if (firstFrame) {
    firstFrame = false;
    window.setTimeout(() => {
      document.getElementById('boot').classList.add('is-done');
      document.body.classList.add('is-ready');
    }, 420);
  }

  requestAnimationFrame(tick);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  sizeCinematicPasses();
});

tick();

// Debug handle (harmless, handy for tweaking shots from the console).
window.__firenze = {
  camera,
  controls,
  state,
  flyTo,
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
    start: startTour,
    stop: () => endTour(false),
    seek(seconds) {
      if (!tourState.active) startTour();
      if (!tourState.active) return;
      tourState.paused = true;
      tourState.elapsed = clamp(seconds, 0, tourState.duration);
      const k = tourState.elapsed / tourState.duration;
      applyTour(k);
      updateTourStage(k);
      tourProgressBar.style.width = `${(k * 100).toFixed(2)}%`;
    },
    resume() {
      tourState.paused = false;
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
