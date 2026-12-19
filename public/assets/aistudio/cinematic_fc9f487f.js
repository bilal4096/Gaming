import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/**
 * A tiny image-based lighting rig. The painted sky is baked into a PMREM
 * environment so stone, water, glass and gold pick up believable ambient
 * reflections. It is regenerated only when the palette changes, so the cost
 * is a one-off handful of milliseconds per mood rather than a per-frame tax.
 */
export function createSkyEnvironment(renderer, scene) {
  const WIDTH = 1024;
  const HEIGHT = 512;

  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');

  const source = new THREE.CanvasTexture(canvas);
  source.mapping = THREE.EquirectangularReflectionMapping;
  source.colorSpace = THREE.SRGBColorSpace;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  let target = null;
  let lastKey = '';

  const color = new THREE.Color();

  function css(value) {
    color.setHex(value);
    return `#${color.getHexString()}`;
  }

  function paint(palette, sunDirection) {
    // Canvas top is the zenith; the horizon sits halfway down. Three's
    // equirectangular sampling flips Y, which puts the canvas top at +Y.
    const gradient = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    gradient.addColorStop(0, css(palette.zenith));
    gradient.addColorStop(0.34, css(palette.mid));
    gradient.addColorStop(0.485, css(palette.horizon));
    gradient.addColorStop(0.515, css(palette.haze));
    gradient.addColorStop(0.58, css(palette.hemiGround));
    gradient.addColorStop(1, css(palette.hemiGround));
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // A warm band of forward scattering along the horizon gives low sun
    // angles a broad, soft source for water and polished stone to reflect.
    const band = ctx.createRadialGradient(
      WIDTH * 0.5,
      HEIGHT * 0.5,
      0,
      WIDTH * 0.5,
      HEIGHT * 0.5,
      WIDTH * 0.55,
    );
    band.addColorStop(0, `rgba(255, 220, 165, ${0.22 - palette.night * 0.13})`);
    band.addColorStop(0.55, `rgba(255, 190, 120, ${0.08 - palette.night * 0.05})`);
    band.addColorStop(1, 'rgba(255, 190, 120, 0)');
    ctx.fillStyle = band;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // Place the sun/moon in the bake. The direct light already supplies the
    // crisp highlight; this blob mainly feeds rough metal and roof tiles.
    const azimuth = Math.atan2(sunDirection.x, sunDirection.z);
    const sunU = ((azimuth / (Math.PI * 2)) + 0.5 + 1) % 1;
    const sunV = 0.5 - Math.asin(THREE.MathUtils.clamp(sunDirection.y, -1, 1)) / Math.PI;
    const radius = Math.max(WIDTH * 0.035, 42);
    const disc = ctx.createRadialGradient(
      sunU * WIDTH,
      sunV * HEIGHT,
      0,
      sunU * WIDTH,
      sunV * HEIGHT,
      radius,
    );
    const sunHex = palette.night > 0.7 ? '212, 226, 255' : '255, 226, 176';
    disc.addColorStop(0, `rgba(${sunHex}, ${0.95 - palette.night * 0.35})`);
    disc.addColorStop(0.25, `rgba(${sunHex}, ${0.45 - palette.night * 0.18})`);
    disc.addColorStop(1, `rgba(${sunHex}, 0)`);
    ctx.fillStyle = disc;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
  }

  function update(palette, sunDirection) {
    const key = [
      palette.zenith,
      palette.mid,
      palette.horizon,
      palette.haze,
      palette.hemiGround,
      palette.night,
      Math.round(sunDirection.x * 100),
      Math.round(sunDirection.y * 100),
      Math.round(sunDirection.z * 100),
    ].join(':');
    if (key === lastKey) return;

    paint(palette, sunDirection);
    source.needsUpdate = true;

    const next = pmrem.fromEquirectangular(source);
    const previous = target;
    target = next;
    scene.environment = next.texture;
    scene.environmentIntensity = palette.night > 0.7 ? 0.48 : palette.night > 0.2 ? 0.46 : 0.38;
    lastKey = key;

    if (previous) previous.dispose();
  }

  function dispose() {
    if (target) target.dispose();
    pmrem.dispose();
    source.dispose();
  }

  return { update, dispose };
}

const taaBlendShader = {
  name: 'TemporalAABlend',
  uniforms: {
    tNew: { value: null },
    tOld: { value: null },
    uBlend: { value: 0.14 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tNew;
    uniform sampler2D tOld;
    uniform float uBlend;
    varying vec2 vUv;
    void main() {
      vec4 current = texture2D(tNew, vUv);
      vec4 history = texture2D(tOld, vUv);
      gl_FragColor = vec4(mix(history.rgb, current.rgb, clamp(uBlend, 0.0, 1.0)), 1.0);
    }
  `,
};

const taaCopyShader = {
  name: 'TemporalAACopy',
  uniforms: { tDiffuse: { value: null } },
  vertexShader: taaBlendShader.vertexShader,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    varying vec2 vUv;
    void main() {
      gl_FragColor = texture2D(tDiffuse, vUv);
    }
  `,
};

/**
 * A static-camera temporal accumulator. Deliberately simple: no motion
 * vectors, so the main loop enables it only when the photo camera is still.
 * Sub-pixel projection jitter + a short exponential history resolve edges and
 * calm specular shimmer far beyond what MSAA alone can do.
 */
export class TemporalAAPass extends Pass {
  constructor() {
    super();
    this.needsSwap = true;
    this.clear = false;
    this.reset = true;

    const options = {
      type: THREE.HalfFloatType,
      depthBuffer: false,
      stencilBuffer: false,
    };
    this.historyA = new THREE.WebGLRenderTarget(1, 1, options);
    this.historyB = new THREE.WebGLRenderTarget(1, 1, options);
    this.historyA.texture.name = 'TemporalAAPass.historyA';
    this.historyB.texture.name = 'TemporalAAPass.historyB';

    this.blendMaterial = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.clone(taaBlendShader.uniforms),
      vertexShader: taaBlendShader.vertexShader,
      fragmentShader: taaBlendShader.fragmentShader,
      depthTest: false,
      depthWrite: false,
    });
    this.copyMaterial = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.clone(taaCopyShader.uniforms),
      vertexShader: taaCopyShader.vertexShader,
      fragmentShader: taaCopyShader.fragmentShader,
      depthTest: false,
      depthWrite: false,
    });

    this.blendQuad = new FullScreenQuad(this.blendMaterial);
    this.copyQuad = new FullScreenQuad(this.copyMaterial);
  }

  setSize(width, height) {
    this.historyA.setSize(width, height);
    this.historyB.setSize(width, height);
  }

  render(renderer, writeBuffer, readBuffer) {
    this.blendMaterial.uniforms.tNew.value = readBuffer.texture;
    this.blendMaterial.uniforms.tOld.value = this.historyA.texture;
    this.blendMaterial.uniforms.uBlend.value = this.reset ? 1 : 0.14;

    renderer.setRenderTarget(this.historyB);
    this.blendQuad.render(renderer);

    const previous = this.historyA;
    this.historyA = this.historyB;
    this.historyB = previous;

    this.copyMaterial.uniforms.tDiffuse.value = this.historyA.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    if (this.clear) renderer.clear();
    this.copyQuad.render(renderer);

    this.reset = false;
  }

  dispose() {
    this.historyA.dispose();
    this.historyB.dispose();
    this.blendMaterial.dispose();
    this.copyMaterial.dispose();
    this.blendQuad.dispose();
    this.copyQuad.dispose();
  }
}
