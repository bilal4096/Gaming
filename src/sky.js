import * as THREE from 'three';

/**
 * Storybook sky for Crestfall. The palette is painted by hand rather than
 * simulated: a luminous blue zenith, a band of warm haze at the horizon and
 * billowing fair-weather cumulus. Three moods (golden hour, violet dusk and
 * moonlit night) share one shader, so time of day is a smooth uniform swap.
 */
const skyVertexShader = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const skyFragmentShader = /* glsl */ `
  precision highp float;
  uniform vec3 uSunDirection;
  uniform float uTime;
  uniform vec3 uZenith;
  uniform vec3 uMid;
  uniform vec3 uHorizon;
  uniform vec3 uHaze;
  uniform vec3 uCloudTint;
  uniform vec3 uSunTint;
  uniform float uNight;
  varying vec3 vDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float amp = 0.55;
    for (int i = 0; i < 5; i++) {
      v += noise(p) * amp;
      p = p * 2.03 + 17.1;
      amp *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vDir);
    float h = clamp(dir.y, -0.12, 1.0);
    float sunDot = clamp(dot(dir, uSunDirection), 0.0, 1.0);

    float t = pow(clamp(h, 0.0, 1.0), 0.5);
    vec3 sky = mix(uHorizon, uMid, smoothstep(0.0, 0.34, t));
    sky = mix(sky, uZenith, smoothstep(0.2, 0.94, t));

    // Thick luminous haze gathers along the horizon.
    sky = mix(uHaze, sky, smoothstep(-0.02, 0.22, h));

    // Forward scattering: Rayleigh + warm Mie aureole around sun/moon.
    float glow = pow(sunDot, 5.0) * 0.42 + pow(sunDot, 42.0) * 0.72 + pow(sunDot, 160.0) * 0.45;
    float horizonWeight = 1.0 - 0.38 * smoothstep(0.0, 0.64, h);
    sky += uSunTint * glow * horizonWeight * (1.0 - uNight * 0.58);

    // High cirrus veil + sculpted volumetric-lit cumulus deck.
    vec2 cuv = dir.xz / (max(dir.y, 0.045) + 0.30) * 0.86;
    float band = 1.0 - smoothstep(0.10, 0.74, h);
    float high = fbm(cuv * 1.45 + vec2(uTime * 0.0042, uTime * 0.0014));
    high = smoothstep(0.55, 0.88, high) * band * 0.34;

    vec2 lowUv = dir.xz / (max(dir.y, 0.055) + 0.38) * 1.48;
    float lowBase = fbm(lowUv * 0.80 + vec2(uTime * 0.0055, -uTime * 0.0016));
    float lowDetail = fbm(lowUv * 2.6 + vec2(uTime * 0.011, uTime * 0.0028));
    float sunShift = fbm((lowUv - uSunDirection.xz * 0.055) * 0.82 + vec2(uTime * 0.0055, -uTime * 0.0016));
    float cloudDensity = smoothstep(0.49, 0.79, lowBase + lowDetail * 0.24);
    float horizonFade = 1.0 - smoothstep(0.24, 0.82, h);
    float silverEdge = clamp((lowBase - sunShift) * 3.4 + 0.48, 0.0, 1.0);
    float silverLining = pow(sunDot, 6.0) * smoothstep(0.2, 0.7, cloudDensity) * (1.0 - cloudDensity * 0.45);

    vec3 cloudLit = mix(uCloudTint, uSunTint * 1.25, 0.35 + pow(sunDot, 4.0) * 0.45);
    vec3 cloudShade = mix(uCloudTint * 0.72, uZenith * 1.15, 0.45 + uNight * 0.22);
    vec3 cloudCol = mix(cloudShade, cloudLit, clamp(silverEdge * 0.72 + 0.28 * smoothstep(0.0, 0.55, sunDot), 0.0, 1.0));
    cloudCol += uSunTint * silverLining * 0.65 * (1.0 - uNight * 0.68);
    cloudCol = mix(cloudCol, vec3(1.03, 0.96, 0.88), (1.0 - uNight) * 0.12);

    float lowAlpha = cloudDensity * horizonFade * 0.78;
    sky = mix(sky, cloudCol, clamp(lowAlpha * 0.78 + high * 0.48, 0.0, 0.90));

    // Stars, only above the horizon and only at night.
    vec2 sp = vec2(atan(dir.z, dir.x) * 2.2, asin(clamp(dir.y, -1.0, 1.0))) * vec2(82.0, 116.0);
    vec2 cell = floor(sp);
    vec2 f = fract(sp) - 0.5;
    float rnd = hash21(cell);
    float twinkle = 0.68 + 0.32 * sin(uTime * 1.7 + rnd * 47.0);
    float star = smoothstep(0.12, 0.01, length(f)) * step(0.982, rnd) * twinkle;
    sky += vec3(0.82, 0.9, 1.0) * star * uNight * smoothstep(0.02, 0.2, h) * 1.35;
    float milky = fbm(vec2(atan(dir.z, dir.x) * 3.4, dir.y * 7.0 + 3.0));
    sky += vec3(0.16, 0.2, 0.32) * smoothstep(0.58, 0.82, milky) * uNight * smoothstep(0.08, 0.5, h) * 0.28;

    // Sun / moon disc, hot enough to trigger the bloom pass.
    float disk = smoothstep(0.99958, 0.99985, sunDot);
    vec3 discColor = mix(vec3(7.2, 4.8, 2.4), vec3(1.6, 1.85, 2.3), uNight);
    sky += discColor * disk;

    // Slightly deepen the very bottom of the dome so it does not glow under
    // the terrain when the camera dips below the horizon.
    sky *= 1.0 - smoothstep(0.0, -0.12, dir.y) * 0.28 * (1.0 - uNight * 0.5);

    gl_FragColor = vec4(sky, 1.0);
  }
`;

const MOODS = {
  golden: {
    zenith: 0x1d5499,
    mid: 0x5c96cc,
    horizon: 0xf7cfa0,
    haze: 0xfde2bc,
    cloudTint: 0xfff1dd,
    sunTint: 0xffd092,
    night: 0,
    sunColor: 0xffd49e,
    sunIntensity: 3.75,
    hemiSky: 0x9ac4f5,
    hemiGround: 0x8f6b47,
    hemiIntensity: 1.18,
    bounceIntensity: 0.40,
    fillColor: 0xffbe88,
    fillIntensity: 0.36,
  },
  twilight: {
    zenith: 0x141d4a,
    mid: 0x525694,
    horizon: 0xf08c5c,
    haze: 0xf4b288,
    cloudTint: 0xf2b59e,
    sunTint: 0xff925c,
    night: 0.42,
    sunColor: 0xff9a64,
    sunIntensity: 3.4,
    hemiSky: 0x7686c2,
    hemiGround: 0x62423a,
    hemiIntensity: 0.90,
    bounceIntensity: 0.32,
    fillColor: 0xffa074,
    fillIntensity: 0.32,
  },
  night: {
    zenith: 0x050e24,
    mid: 0x102247,
    horizon: 0x2c426e,
    haze: 0x3b4d78,
    cloudTint: 0x2b3b5f,
    sunTint: 0xb8d0f8,
    night: 1,
    sunColor: 0xb5cef8,
    sunIntensity: 2.05,
    hemiSky: 0x385284,
    hemiGround: 0x1c2028,
    hemiIntensity: 0.78,
    bounceIntensity: 0.32,
    fillColor: 0x8ba4dc,
    fillIntensity: 0.34,
  },
};

export function createAtmosphere(scene) {
  const uniforms = {
    uSunDirection: { value: new THREE.Vector3(0, 0.25, -1) },
    uTime: { value: 0 },
    uZenith: { value: new THREE.Color(MOODS.golden.zenith) },
    uMid: { value: new THREE.Color(MOODS.golden.mid) },
    uHorizon: { value: new THREE.Color(MOODS.golden.horizon) },
    uHaze: { value: new THREE.Color(MOODS.golden.haze) },
    uCloudTint: { value: new THREE.Color(MOODS.golden.cloudTint) },
    uSunTint: { value: new THREE.Color(MOODS.golden.sunTint) },
    uNight: { value: 0 },
  };

  const skyMaterial = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: skyVertexShader,
    fragmentShader: skyFragmentShader,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });

  const sky = new THREE.Mesh(new THREE.SphereGeometry(3000, 48, 28), skyMaterial);
  sky.frustumCulled = false;
  scene.add(sky);

  const sunDirection = new THREE.Vector3();
  const sunLight = new THREE.DirectionalLight(0xffc98c, 3.4);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 20;
  sunLight.shadow.camera.far = 440;
  sunLight.shadow.camera.left = -140;
  sunLight.shadow.camera.right = 140;
  sunLight.shadow.camera.top = 140;
  sunLight.shadow.camera.bottom = -140;
  sunLight.shadow.bias = -0.00028;
  sunLight.shadow.normalBias = 0.026;
  sunLight.shadow.radius = 1.75;
  sunLight.target.position.set(0, 0, -16);
  scene.add(sunLight, sunLight.target);

  const hemi = new THREE.HemisphereLight(0x8eb8ec, 0xa47448, 0.95);
  scene.add(hemi);

  const bounce = new THREE.DirectionalLight(0x7daae0, 0.34);
  bounce.position.set(-60, 24, -90);
  scene.add(bounce);

  const warmFill = new THREE.DirectionalLight(0xffb37a, 0.28);
  warmFill.position.set(60, 12, 90);
  scene.add(warmFill);

  let currentMoodName = 'golden';
  let currentMood = MOODS.golden;
  let currentElevation = 12;
  let currentAzimuth = 25;

  function setMood(name) {
    currentMood = MOODS[name] || MOODS.golden;
    currentMoodName = MOODS[name] ? name : 'golden';
    uniforms.uZenith.value.setHex(currentMood.zenith);
    uniforms.uMid.value.setHex(currentMood.mid);
    uniforms.uHorizon.value.setHex(currentMood.horizon);
    uniforms.uHaze.value.setHex(currentMood.haze);
    uniforms.uCloudTint.value.setHex(currentMood.cloudTint);
    uniforms.uSunTint.value.setHex(currentMood.sunTint);
    uniforms.uNight.value = currentMood.night;
    hemi.color.setHex(currentMood.hemiSky);
    hemi.groundColor.setHex(currentMood.hemiGround);
    bounce.intensity = currentMood.bounceIntensity;
    warmFill.color.setHex(currentMood.fillColor);
    warmFill.intensity = currentMood.fillIntensity;
    setSun(currentElevation, currentAzimuth);
  }

  /**
   * @param {number} elevation sun height in degrees (3 = sunset, 45 = midday)
   * @param {number} azimuth compass-ish angle: 0 = +Z, 90 = +X
   */
  function setSun(elevation, azimuth) {
    currentElevation = elevation;
    currentAzimuth = azimuth;
    const phi = THREE.MathUtils.degToRad(90 - elevation);
    const theta = THREE.MathUtils.degToRad(azimuth);
    sunDirection.setFromSphericalCoords(1, phi, theta);
    uniforms.uSunDirection.value.copy(sunDirection);
    sunLight.position.copy(sunDirection).multiplyScalar(220);
    sunLight.position.z -= 20;

    sunLight.color.setHex(currentMood.sunColor);
    const heightFactor = 0.82 + Math.min(elevation, 30) * 0.012;
    sunLight.intensity = currentMood.sunIntensity * heightFactor;
    hemi.intensity = currentMood.hemiIntensity + Math.min(elevation, 30) * 0.008;
    warmFill.intensity = currentMood.fillIntensity + (1 - currentMood.night) * 0.04;
  }

  function update(time) {
    uniforms.uTime.value = time;
  }

  return {
    sky,
    sunLight,
    hemi,
    bounce,
    warmFill,
    sunDirection,
    uniforms,
    setSun,
    setMood,
    update,
    get mood() {
      return currentMoodName;
    },
    get palette() {
      return currentMood;
    },
  };
}
