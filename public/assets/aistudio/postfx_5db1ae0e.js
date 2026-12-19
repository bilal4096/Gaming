import * as THREE from 'three';

/**
 * Final display-space grade: chromatic fringe, a light unsharp mask, warm
 * film stock, vignette, animated grain, plus the "Eagle Vision" alternate
 * grade. Runs after OutputPass so all math happens on display-referred colour.
 */
export const CinematicShader = {
  name: 'CinematicShader',
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uSharpness: { value: 0.38 },
    uGrain: { value: 0.045 },
    uVignette: { value: 0.55 },
    uAberration: { value: 0.0011 },
    uEagle: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform vec2 uResolution;
    uniform float uSharpness;
    uniform float uGrain;
    uniform float uVignette;
    uniform float uAberration;
    uniform float uEagle;
    varying vec2 vUv;

    float hash(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    void main() {
      vec2 dir = vUv - 0.5;
      float radius = length(dir);
      vec2 fringe = dir * uAberration * (0.35 + radius * 3.2);

      vec3 col;
      col.r = texture2D(tDiffuse, vUv + fringe).r;
      col.g = texture2D(tDiffuse, vUv).g;
      col.b = texture2D(tDiffuse, vUv - fringe).b;

      // Console-style unsharp mask: crisp the stone courses and roof tiles
      // without the halos of a heavy sharpen.
      vec2 texel = 1.0 / max(uResolution, vec2(1.0));
      vec3 soft = (
        texture2D(tDiffuse, vUv + vec2(texel.x, 0.0)).rgb +
        texture2D(tDiffuse, vUv - vec2(texel.x, 0.0)).rgb +
        texture2D(tDiffuse, vUv + vec2(0.0, texel.y)).rgb +
        texture2D(tDiffuse, vUv - vec2(0.0, texel.y)).rgb
      ) * 0.25;
      col += (col - soft) * uSharpness;

      float luma = dot(col, vec3(0.299, 0.587, 0.114));

      // Golden-hour grade: a filmic S-curve, richer chroma, amber highlights
      // and a teal lift in the shadows for warm/cool separation.
      col = mix(vec3(luma), col, 1.22);
      col = (col - 0.5) * 1.06 + 0.5;

      float shadowW = 1.0 - smoothstep(0.02, 0.5, luma);
      float highlightW = smoothstep(0.46, 1.0, luma);
      col += vec3(-0.015, 0.004, 0.03) * shadowW;
      col += vec3(0.045, 0.016, -0.028) * highlightW;
      col = col * 0.97 + 0.015;

      // Optical vignette.
      float vig = smoothstep(0.34, 0.82, radius);
      col *= 1.0 - vig * uVignette;
      col *= 0.985 + 0.015 * smoothstep(0.0, 1.0, luma);

      // Eagle Vision: desaturated ice shadows, gold on warm-lit stone, heavy edges.
      vec3 eagle = vec3(luma);
      eagle = mix(eagle, vec3(luma * 0.62, luma * 0.86, luma * 1.18 + 0.015), 0.85);
      float warmStone = smoothstep(0.0, 0.1, col.r - col.b);
      eagle += vec3(1.0, 0.72, 0.24) * smoothstep(0.3, 0.78, luma) * warmStone * 0.85;
      eagle = (eagle - 0.5) * 1.22 + 0.5;
      eagle *= 1.0 - smoothstep(0.22, 0.86, radius) * 0.5;
      eagle += vec3(0.03, 0.05, 0.08) * (0.5 + 0.5 * sin(uTime * 1.4));
      col = mix(col, eagle, uEagle);

      // Film grain.
      vec2 grainUv = vUv * vec2(1920.0, 1080.0) + fract(uTime * 0.37) * 137.0;
      float grain = hash(grainUv) - 0.5;
      col += grain * uGrain * (0.65 + 0.35 * (1.0 - luma));

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};

/**
 * Screen-space crepuscular rays. Only sky pixels (depth == far) contribute,
 * so sunlit masonry does not smear across the frame. Runs before bloom, which
 * then picks up the shafts and gives them the same glow as the sun disc.
 */
export const LightShaftShader = {
  name: 'LightShaftShader',
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    uSun: { value: new THREE.Vector2(0.5, 0.65) },
    uIntensity: { value: 0 },
    uTime: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform vec2 uSun;
    uniform float uIntensity;
    uniform float uTime;
    varying vec2 vUv;

    float shaftLuma(vec3 colour) {
      return dot(colour, vec3(0.2126, 0.7152, 0.0722));
    }

    void main() {
      vec3 base = texture2D(tDiffuse, vUv).rgb;
      if (uIntensity < 0.001) {
        gl_FragColor = vec4(base, 1.0);
        return;
      }

      vec2 delta = uSun - vUv;
      // Offset the sampling stride per pixel to break up the discrete
      // streak banding that a fixed step leaves across the sky.
      float dither = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
      vec2 stepUv = delta / 48.0 * (0.82 + 0.16 * dither);
      vec3 shafts = vec3(0.0);
      float weight = 0.0;

      for (int i = 1; i <= 48; i++) {
        vec2 uv = vUv + stepUv * float(i);
        if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) continue;
        float depth = texture2D(tDepth, uv).x;
        float sky = step(0.9995, depth);
        vec3 sampleColour = texture2D(tDiffuse, uv).rgb;
        float bright = smoothstep(0.62, 1.08, shaftLuma(sampleColour));
        float fade = 1.0 - float(i) / 48.0;
        shafts += sampleColour * bright * sky * fade;
        weight += fade;
      }

      shafts /= max(weight, 0.001);
      // Keep the rays as a halo around the sun instead of a whole-frame veil.
      vec2 sunDelta = (uSun - vUv) * vec2(1.78, 1.0);
      float halo = 1.0 - smoothstep(0.08, 0.92, length(sunDelta));
      // A slow shimmer keeps the rays alive without strobing.
      shafts *= uIntensity * pow(halo, 1.35) * (0.9 + 0.1 * sin(uTime * 0.7));
      gl_FragColor = vec4(base + shafts, 1.0);
    }
  `,
};
