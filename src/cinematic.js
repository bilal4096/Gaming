import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/**
 * Image-based lighting (IBL) probe synthesized from the live atmospheric sky,
 * cumulus cloud deck, sun corona, and valley terrain albedo bounce so PBR
 * glass, bronze, water, and damp stone reflect realistic lighting per mood.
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
    const gradient = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    gradient.addColorStop(0, css(palette.zenith));
    gradient.addColorStop(0.30, css(palette.mid));
    gradient.addColorStop(0.47, css(palette.horizon));
    gradient.addColorStop(0.505, css(palette.haze));
    gradient.addColorStop(0.57, css(palette.hemiGround));
    gradient.addColorStop(1, css(palette.hemiGround));
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const azimuth = Math.atan2(sunDirection.x, sunDirection.z);
    const sunU = ((azimuth / (Math.PI * 2)) + 0.5 + 1) % 1;
    const sunV = 0.5 - Math.asin(THREE.MathUtils.clamp(sunDirection.y, -1, 1)) / Math.PI;
    const sx = sunU * WIDTH;
    const sy = sunV * HEIGHT;

    // Directional Mie horizon glow centered around solar azimuth.
    const band = ctx.createRadialGradient(sx, HEIGHT * 0.49, 0, sx, HEIGHT * 0.49, WIDTH * 0.46);
    band.addColorStop(0, `rgba(255, 224, 174, ${0.34 - palette.night * 0.22})`);
    band.addColorStop(0.45, `rgba(255, 192, 132, ${0.14 - palette.night * 0.09})`);
    band.addColorStop(1, 'rgba(255, 190, 120, 0)');
    ctx.fillStyle = band;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // Subtle sunlit cumulus cloud puffs in the sky probe so glossy roofs, water,
    // and clearcoat architectural windows pick up natural sky breakup.
    const cloudAlpha = palette.night > 0.7 ? 0.08 : 0.22;
    for (let i = 0; i < 28; i++) {
      const cu = ((i * 0.6180339887) % 1) * WIDTH;
      const cv = HEIGHT * (0.20 + ((i * 37) % 19) * 0.013);
      const rx = 44 + ((i * 29) % 58);
      const ry = 10 + ((i * 13) % 14);
      const distToSun = Math.abs(cu - sx);
      const warm = Math.max(0, 1 - distToSun / (WIDTH * 0.35));
      const cr = Math.round(220 + warm * 35 - palette.night * 140);
      const cg = Math.round(212 + warm * 24 - palette.night * 125);
      const cb = Math.round(206 - warm * 10 - palette.night * 75);
      const cGrad = ctx.createRadialGradient(cu, cv, 1, cu, cv, rx);
      cGrad.addColorStop(0, `rgba(${cr},${cg},${cb},${cloudAlpha})`);
      cGrad.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
      ctx.save();
      ctx.translate(cu, cv);
      ctx.scale(1, ry / rx);
      ctx.translate(-cu, -cv);
      ctx.fillStyle = cGrad;
      ctx.fillRect(cu - rx, cv - rx, rx * 2, rx * 2);
      ctx.restore();
    }

    // Distant ridge silhouette dark band along horizon for realistic reflections.
    ctx.fillStyle = palette.night > 0.7 ? 'rgba(18, 28, 46, 0.55)' : 'rgba(66, 74, 58, 0.32)';
    ctx.beginPath();
    ctx.moveTo(0, HEIGHT * 0.52);
    for (let x = 0; x <= WIDTH; x += 32) {
      const ridgeY = HEIGHT * 0.495 - Math.sin(x * 0.018) * 7 - Math.cos(x * 0.043) * 4;
      ctx.lineTo(x, ridgeY);
    }
    ctx.lineTo(WIDTH, HEIGHT * 0.55);
    ctx.lineTo(0, HEIGHT * 0.55);
    ctx.closePath();
    ctx.fill();

    // Solar/lunar specular hotspot in the IBL probe.
    const radius = Math.max(WIDTH * 0.045, 48);
    const disc = ctx.createRadialGradient(sx, sy, 0, sx, sy, radius);
    const sunHex = palette.night > 0.7 ? '214, 228, 255' : '255, 234, 192';
    disc.addColorStop(0, `rgba(${sunHex}, ${0.98 - palette.night * 0.32})`);
    disc.addColorStop(0.22, `rgba(${sunHex}, ${0.52 - palette.night * 0.2})`);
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
    scene.environmentIntensity = palette.night > 0.7 ? 0.56 : palette.night > 0.2 ? 0.58 : 0.55;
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
