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

    // Forward scattering: the sky lights up around the sun/moon.
    float glow = pow(sunDot, 4.0) * 0.46 + pow(sunDot, 36.0) * 0.62;
    float horizonWeight = 1.0 - 0.42 * smoothstep(0.0, 0.62, h);
    sky += uSunTint * glow * horizonWeight * (1.0 - uNight * 0.62);

    // A high veil of cirrus plus two layers of billowing fair-weather cloud.
    vec2 cuv = dir.xz / (max(dir.y, 0.05) + 0.32) * 0.82;
    float band = 1.0 - smoothstep(0.12, 0.68, h);
    float high = fbm(cuv * 1.3 + vec2(uTime * 0.0045, uTime * 0.0016));
    high = smoothstep(0.58, 0.9, high) * band * 0.3;

    vec2 lowUv = dir.xz / (max(dir.y, 0.06) + 0.42) * 1.55;
    float low = fbm(lowUv * 0.82 + vec2(uTime * 0.006, -uTime * 0.0018));
    float lowDetail = fbm(lowUv * 2.4 + vec2(uTime * 0.012, uTime * 0.003));
    low = smoothstep(0.5, 0.78, low + lowDetail * 0.22);
    low *= 1.0 - smoothstep(0.26, 0.8, h);
    low *= 0.72;

    vec3 cloudLit = mix(uCloudTint, uSunTint, pow(sunDot, 5.0) * 0.45);
    vec3 cloudShade = mix(uCloudTint, uZenith, 0.38 + uNight * 0.22);
    vec3 cloudCol = mix(cloudShade, cloudLit, 0.35 + 0.6 * smoothstep(0.0, 0.5, sunDot));
    cloudCol = mix(cloudCol, vec3(1.02, 0.85, 0.7), (1.0 - uNight) * 0.16);

    sky = mix(sky, cloudCol, clamp(low * 0.72 + high * 0.5, 0.0, 0.88));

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
    float disk = smoothstep(0.99955, 0.99982, sunDot);
    vec3 discColor = mix(vec3(7.0, 4.6, 2.2), vec3(1.55, 1.8, 2.25), uNight);
    sky += discColor * disk;

    // Slightly deepen the very bottom of the dome so it does not glow under
    // the terrain when the camera dips below the horizon.
    sky *= 1.0 - smoothstep(0.0, -0.12, dir.y) * 0.28 * (1.0 - uNight * 0.5);

    gl_FragColor = vec4(sky, 1.0);
  }
`;

const MOODS = {
  golden: {
    zenith: 0x2f5f8c,
    mid: 0x86a6b9,
    horizon: 0xf6c48d,
    haze: 0xffd9a3,
    cloudTint: 0xffe4c6,
    sunTint: 0xffc286,
    night: 0,
    sunColor: 0xffc486,
    sunIntensity: 4.6,
    hemiSky: 0xa9c9e8,
    hemiGround: 0x8a6a48,
    hemiIntensity: 0.98,
    bounceIntensity: 0.28,
    fillColor: 0xffb37a,
    fillIntensity: 0.42,
  },
  twilight: {
    zenith: 0x1b2248,
    mid: 0x6a6390,
    horizon: 0xf08e63,
    haze: 0xf6b184,
    cloudTint: 0xf0ae96,
    sunTint: 0xff8a54,
    night: 0.42,
    sunColor: 0xff8f5c,
    sunIntensity: 3.6,
    hemiSky: 0x7476a8,
    hemiGround: 0x62423c,
    hemiIntensity: 0.78,
    bounceIntensity: 0.22,
    fillColor: 0xff9a6e,
    fillIntensity: 0.28,
  },
  night: {
    zenith: 0x030a18,
    mid: 0x0a1733,
    horizon: 0x243457,
    haze: 0x364366,
    cloudTint: 0x232e4c,
    sunTint: 0xaac4f0,
    night: 1,
    sunColor: 0xa6c0ef,
    sunIntensity: 1.7,
    hemiSky: 0x2b3e66,
    hemiGround: 0x171819,
    hemiIntensity: 0.66,
    bounceIntensity: 0.22,
    fillColor: 0x8196c8,
    fillIntensity: 0.26,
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
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.025;
  sunLight.target.position.set(0, 0, -16);
  scene.add(sunLight, sunLight.target);

  const hemi = new THREE.HemisphereLight(0x9db9da, 0x8d6a46, 0.62);
  scene.add(hemi);

  const bounce = new THREE.DirectionalLight(0x8fb4d8, 0.18);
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
