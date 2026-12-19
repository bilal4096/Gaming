import * as THREE from 'three';
import { mulberry32 } from './util.js';

/**
 * Procedural PBR texture suite (Albedo + Tangent-Space Normal + Roughness)
 * synthesized on 2D canvases at startup. No external image assets required.
 */
export function createTextures(renderer) {
  const rng = mulberry32(20261207);
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const wrapAlbedo = (canvas, repeat = [1, 1]) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAniso;
    return tex;
  };

  const wrapLinear = (canvas, repeat = [1, 1]) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
    tex.colorSpace = THREE.NoColorSpace;
    tex.anisotropy = maxAniso;
    return tex;
  };

  const wrapClamp = (canvas, linear = false) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.colorSpace = linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    tex.anisotropy = maxAniso;
    return tex;
  };

  const makePbrPair = (albedoCanvas, heightField, w, h, repeat, normalStrength, roughMin, roughMax, invertRough = false) => {
    const { normalCanvas, roughCanvas } = buildNormalAndRoughness(
      heightField,
      w,
      h,
      normalStrength,
      roughMin,
      roughMax,
      invertRough,
    );
    return {
      map: wrapAlbedo(albedoCanvas, repeat),
      normalMap: wrapLinear(normalCanvas, repeat),
      roughnessMap: wrapLinear(roughCanvas, repeat),
    };
  };

  const plaster = makePlaster(rng);
  const paving = makePaving(rng);
  const roof = makeRoof(rng);
  const slate = makeSlate(rng);
  const grass = makeGrass(rng);
  const dirt = makeDirt(rng);
  const ashlar = makeAshlar(rng);
  const marble = makeMarble(rng);
  const wood = makeWood(rng);
  const bark = makeBark(rng);
  const rock = makeRock(rng);
  const fabric = makeFabricHeight(rng);

  const plasterPbr = makePbrPair(plaster.canvas, plaster.height, 512, 512, [1.6, 1.6], 2.2, 0.78, 0.96, true);
  const pavingPbr = makePbrPair(paving.canvas, paving.height, 512, 512, [38, 38], 3.8, 0.42, 0.96, true);
  const plazaMap = pavingPbr.map.clone();
  plazaMap.repeat.set(9, 7);
  plazaMap.needsUpdate = true;
  const plazaNormal = pavingPbr.normalMap.clone();
  plazaNormal.repeat.set(9, 7);
  plazaNormal.needsUpdate = true;
  const plazaRough = pavingPbr.roughnessMap.clone();
  plazaRough.repeat.set(9, 7);
  plazaRough.needsUpdate = true;

  const roofPbr = makePbrPair(roof.canvas, roof.height, 512, 512, [1, 1], 4.4, 0.62, 0.92, true);
  const slatePbr = makePbrPair(slate.canvas, slate.height, 512, 512, [1, 1], 3.6, 0.36, 0.78, true);
  const grassPbr = makePbrPair(grass.canvas, grass.height, 512, 512, [48, 48], 2.6, 0.82, 0.98, true);
  const dirtPbr = makePbrPair(dirt.canvas, dirt.height, 512, 512, [1, 1], 3.2, 0.80, 0.98, true);
  const ashlarPbr = makePbrPair(ashlar.canvas, ashlar.height, 512, 512, [3, 2], 4.0, 0.68, 0.96, true);
  const marblePbr = makePbrPair(marble.canvas, marble.height, 512, 512, [3, 2], 2.1, 0.16, 0.54, true);
  const woodPbr = makePbrPair(wood.canvas, wood.height, 256, 512, [1, 1], 3.4, 0.56, 0.90, true);
  const barkPbr = makePbrPair(bark.canvas, bark.height, 256, 512, [2, 2], 5.2, 0.84, 0.99, true);
  const rockPbr = makePbrPair(rock.canvas, rock.height, 512, 512, [2.5, 2.5], 4.8, 0.70, 0.96, true);
  const fabricPbr = buildNormalAndRoughness(fabric.height, 256, 256, 1.8, 0.84, 0.97, true);

  return {
    plaster: plasterPbr.map,
    plasterNormal: plasterPbr.normalMap,
    plasterRough: plasterPbr.roughnessMap,

    paving: pavingPbr.map,
    pavingNormal: pavingPbr.normalMap,
    pavingRough: pavingPbr.roughnessMap,

    plaza: plazaMap,
    plazaNormal,
    plazaRough,

    roof: roofPbr.map,
    roofNormal: roofPbr.normalMap,
    roofRough: roofPbr.roughnessMap,

    slate: slatePbr.map,
    slateNormal: slatePbr.normalMap,
    slateRough: slatePbr.roughnessMap,

    grass: grassPbr.map,
    grassNormal: grassPbr.normalMap,
    grassRough: grassPbr.roughnessMap,

    dirt: dirtPbr.map,
    dirtNormal: dirtPbr.normalMap,
    dirtRough: dirtPbr.roughnessMap,

    ashlar: ashlarPbr.map,
    ashlarNormal: ashlarPbr.normalMap,
    ashlarRough: ashlarPbr.roughnessMap,

    marble: marblePbr.map,
    marbleNormal: marblePbr.normalMap,
    marbleRough: marblePbr.roughnessMap,

    wood: woodPbr.map,
    woodNormal: woodPbr.normalMap,
    woodRough: woodPbr.roughnessMap,

    bark: barkPbr.map,
    barkNormal: barkPbr.normalMap,
    barkRough: barkPbr.roughnessMap,

    rock: rockPbr.map,
    rockNormal: rockPbr.normalMap,
    rockRough: rockPbr.roughnessMap,

    fabricNormal: wrapLinear(fabricPbr.normalCanvas, [4, 4]),
    fabricRough: wrapLinear(fabricPbr.roughCanvas, [4, 4]),

    awning: wrapAlbedo(makeAwning(rng), [2, 1]),
    awningBlue: wrapAlbedo(makeAwning(rng, ['#355f62', '#e8dcc1']), [2, 1]),
    awningGreen: wrapAlbedo(makeAwning(rng, ['#556a3c', '#e6d7b8']), [2, 1]),
    bannerRed: wrapClamp(makeBanner(rng, '#6b1d1f', '#e9dcc2')),
    bannerCream: wrapClamp(makeBanner(rng, '#e2d3b5', '#7c2723')),
    clockDial: wrapClamp(makeClockDial()),
    glow: wrapClamp(makeGlow()),
  };
}

function canvas2d(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return [canvas, canvas.getContext('2d')];
}

/**
 * Converts a scalar height canvas (or Float32Array) into paired tangent-space
 * Normal and linear Roughness maps using seamless wrapping Sobel gradients.
 */
function buildNormalAndRoughness(heightSource, w, h, strength, roughMin, roughMax, invertRough) {
  const heights = new Float32Array(w * h);
  if (heightSource instanceof Float32Array) {
    heights.set(heightSource);
  } else {
    const ctx = heightSource.getContext('2d');
    const img = ctx.getImageData(0, 0, w, h).data;
    for (let i = 0; i < w * h; i++) {
      heights[i] = img[i * 4] / 255;
    }
  }

  const [normalCanvas, ng] = canvas2d(w, h);
  const nImg = ng.createImageData(w, h);
  const nd = nImg.data;

  const [roughCanvas, rg] = canvas2d(w, h);
  const rImg = rg.createImageData(w, h);
  const rd = rImg.data;

  const sample = (x, y) => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return heights[wy * w + wx];
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const c = heights[idx];
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);

      let nx = -dx * strength;
      let ny = dy * strength;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const p = idx * 4;
      nd[p] = (nx * 0.5 + 0.5) * 255;
      nd[p + 1] = (ny * 0.5 + 0.5) * 255;
      nd[p + 2] = (nz * 0.5 + 0.5) * 255;
      nd[p + 3] = 255;

      const tRough = invertRough ? 1 - c : c;
      const rVal = Math.max(0, Math.min(255, (roughMin + tRough * (roughMax - roughMin)) * 255));
      rd[p] = rVal;
      rd[p + 1] = rVal;
      rd[p + 2] = rVal;
      rd[p + 3] = 255;
    }
  }

  ng.putImageData(nImg, 0, 0);
  rg.putImageData(rImg, 0, 0);
  return { normalCanvas, roughCanvas };
}

function makePlaster(rng) {
  const [canvas, g] = canvas2d(512, 512);
  const [height, hg] = canvas2d(512, 512);
  g.fillStyle = '#e7dac2';
  g.fillRect(0, 0, 512, 512);
  hg.fillStyle = 'rgb(185,185,185)';
  hg.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 42; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const r = 24 + rng() * 88;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(116,90,56,${0.03 + rng() * 0.04})`);
    grad.addColorStop(1, 'rgba(116,90,56,0)');
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);

    const hGrad = hg.createRadialGradient(x, y, 0, x, y, r);
    const v = rng() < 0.5 ? 220 : 148;
    hGrad.addColorStop(0, `rgba(${v},${v},${v},0.22)`);
    hGrad.addColorStop(1, `rgba(${v},${v},${v},0)`);
    hg.fillStyle = hGrad;
    hg.fillRect(x - r, y - r, r * 2, r * 2);
  }

  for (let i = 0; i < 11000; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const sz = 1 + rng() * 2;
    const a = 0.018 + rng() * 0.05;
    g.fillStyle = `rgba(${(90 + rng() * 72) | 0},${(70 + rng() * 56) | 0},${(48 + rng() * 42) | 0},${a})`;
    g.fillRect(x, y, sz, sz);
    const hv = (130 + rng() * 110) | 0;
    hg.fillStyle = `rgba(${hv},${hv},${hv},0.28)`;
    hg.fillRect(x, y, sz, sz);
  }

  // Subtle hairline plaster fissures
  g.strokeStyle = 'rgba(78,60,40,0.20)';
  g.lineWidth = 1;
  hg.strokeStyle = 'rgba(65,65,65,0.6)';
  hg.lineWidth = 1.2;
  for (let i = 0; i < 16; i++) {
    let x = rng() * 512;
    let y = rng() * 512;
    g.beginPath();
    hg.beginPath();
    g.moveTo(x, y);
    hg.moveTo(x, y);
    for (let s = 0; s < 6; s++) {
      x += (rng() - 0.5) * 34;
      y += 8 + rng() * 24;
      g.lineTo(x, y);
      hg.lineTo(x, y);
    }
    g.stroke();
    hg.stroke();
  }

  for (let i = 0; i < 28; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const w = 3 + rng() * 14;
    const h = 75 + rng() * 260;
    const grad = g.createLinearGradient(0, y, 0, y + h);
    grad.addColorStop(0, 'rgba(84,64,40,0.065)');
    grad.addColorStop(1, 'rgba(84,64,40,0)');
    g.fillStyle = grad;
    g.fillRect(x, y, w, h);
  }

  return { canvas, height };
}

function makePaving(rng) {
  const size = 512;
  const [canvas, g] = canvas2d(size, size);
  const [height, hg] = canvas2d(size, size);
  g.fillStyle = '#524b3f';
  g.fillRect(0, 0, size, size);
  hg.fillStyle = 'rgb(36,36,36)';
  hg.fillRect(0, 0, size, size);

  let y = 0;
  while (y < size) {
    const rowH = Math.min(size - y, 36 + ((rng() * 24) | 0));
    if (rowH < 18) break;
    let x = 0;
    while (x < size) {
      const w = Math.min(size - x, 38 + ((rng() * 54) | 0));
      if (w < 18) break;
      const tone = 122 + rng() * 44;
      const bw = w - 4;
      const bh = rowH - 4;
      const sx = x + 2;
      const sy = y + 2;

      // Stone face
      g.fillStyle = `rgb(${(tone + 9) | 0},${(tone - 1) | 0},${(tone - 18) | 0})`;
      g.beginPath();
      g.roundRect(sx, sy, bw, bh, 4);
      g.fill();

      // Domed height crown per cobblestone
      const hGrad = hg.createRadialGradient(
        sx + bw * 0.5,
        sy + bh * 0.5,
        2,
        sx + bw * 0.5,
        sy + bh * 0.5,
        Math.max(bw, bh) * 0.65,
      );
      const crown = (205 + rng() * 45) | 0;
      hGrad.addColorStop(0, `rgb(${crown},${crown},${crown})`);
      hGrad.addColorStop(0.75, `rgb(${(crown * 0.85) | 0},${(crown * 0.85) | 0},${(crown * 0.85) | 0})`);
      hGrad.addColorStop(1, 'rgb(75,75,75)');
      hg.fillStyle = hGrad;
      hg.beginPath();
      hg.roundRect(sx, sy, bw, bh, 4);
      hg.fill();

      // Subtle bevel edge
      g.fillStyle = 'rgba(255,250,235,0.09)';
      g.fillRect(sx + 2, sy + 1, bw - 4, 2);
      g.fillStyle = 'rgba(25,20,14,0.16)';
      g.fillRect(sx + 2, sy + bh - 3, bw - 4, 2);
      x += w;
    }
    y += rowH;
  }

  for (let i = 0; i < 4500; i++) {
    const px = rng() * size;
    const py = rng() * size;
    const sz = 1 + rng() * 2;
    g.fillStyle = `rgba(${(55 + rng() * 65) | 0},${(50 + rng() * 55) | 0},${(38 + rng() * 42) | 0},${0.03 + rng() * 0.06})`;
    g.fillRect(px, py, sz, sz);
    const hv = (120 + rng() * 120) | 0;
    hg.fillStyle = `rgba(${hv},${hv},${hv},0.16)`;
    hg.fillRect(px, py, sz, sz);
  }

  for (let i = 0; i < 20; i++) {
    const px = rng() * size;
    const py = rng() * size;
    const r = 18 + rng() * 56;
    const grad = g.createRadialGradient(px, py, 0, px, py, r);
    grad.addColorStop(0, `rgba(58,68,42,${0.05 + rng() * 0.06})`);
    grad.addColorStop(1, 'rgba(58,68,42,0)');
    g.fillStyle = grad;
    g.fillRect(px - r, py - r, r * 2, r * 2);
  }

  return { canvas, height };
}

function makeRoof(rng) {
  const [canvas, g] = canvas2d(512, 512);
  const [height, hg] = canvas2d(512, 512);
  g.fillStyle = '#733826';
  g.fillRect(0, 0, 512, 512);
  hg.fillStyle = 'rgb(42,42,42)';
  hg.fillRect(0, 0, 512, 512);

  const rowH = 32;
  const colW = 32;
  for (let row = 0; row < 16; row++) {
    const y = row * rowH;
    const offset = (row % 2) * (colW * 0.5);
    for (let x = -colW; x < 512 + colW; x += colW) {
      const cx = x + offset;
      const tone = 0.8 + rng() * 0.36;
      const r = Math.min(255, (172 * tone) | 0);
      const gr = Math.min(255, (92 * tone) | 0);
      const b = Math.min(255, (60 * tone) | 0);

      // Barrel tile gradient across X for 3D cylindrical illusion
      const cGrad = g.createLinearGradient(cx - 14, 0, cx + 14, 0);
      cGrad.addColorStop(0, `rgb(${(r * 0.62) | 0},${(gr * 0.6) | 0},${(b * 0.6) | 0})`);
      cGrad.addColorStop(0.35, `rgb(${Math.min(255, (r * 1.1) | 0)},${Math.min(255, (gr * 1.1) | 0)},${Math.min(255, (b * 1.1) | 0)})`);
      cGrad.addColorStop(0.7, `rgb(${r},${gr},${b})`);
      cGrad.addColorStop(1, `rgb(${(r * 0.55) | 0},${(gr * 0.52) | 0},${(b * 0.52) | 0})`);
      g.fillStyle = cGrad;

      g.beginPath();
      g.moveTo(cx - 15, y + 1);
      g.lineTo(cx + 15, y + 1);
      g.lineTo(cx + 15, y + rowH - 6);
      g.quadraticCurveTo(cx, y + rowH + 4, cx - 15, y + rowH - 6);
      g.closePath();
      g.fill();

      // True curved coppo height profile
      const hGrad = hg.createLinearGradient(cx - 15, 0, cx + 15, 0);
      hGrad.addColorStop(0, 'rgb(70,70,70)');
      hGrad.addColorStop(0.5, 'rgb(245,245,245)');
      hGrad.addColorStop(1, 'rgb(70,70,70)');
      hg.fillStyle = hGrad;
      hg.beginPath();
      hg.moveTo(cx - 15, y + 1);
      hg.lineTo(cx + 15, y + 1);
      hg.lineTo(cx + 15, y + rowH - 5);
      hg.quadraticCurveTo(cx, y + rowH + 3, cx - 15, y + rowH - 5);
      hg.closePath();
      hg.fill();
    }
    // Horizontal tile course shadow lip
    g.fillStyle = 'rgba(34,14,8,0.42)';
    g.fillRect(0, y + rowH - 4, 512, 4);
    hg.fillStyle = 'rgb(24,24,24)';
    hg.fillRect(0, y + rowH - 4, 512, 4);
  }

  for (let i = 0; i < 3200; i++) {
    const px = rng() * 512;
    const py = rng() * 512;
    g.fillStyle = `rgba(${(45 + rng() * 65) | 0},${(32 + rng() * 45) | 0},${(22 + rng() * 30) | 0},${0.03 + rng() * 0.06})`;
    g.fillRect(px, py, 1 + rng() * 2, 1 + rng() * 2);
  }
  return { canvas, height };
}

function makeSlate(rng) {
  const [canvas, g] = canvas2d(512, 512);
  const [height, hg] = canvas2d(512, 512);
  g.fillStyle = '#3c3b38';
  g.fillRect(0, 0, 512, 512);
  hg.fillStyle = 'rgb(40,40,40)';
  hg.fillRect(0, 0, 512, 512);

  const rowH = 32;
  const colW = 32;
  for (let row = 0; row < 16; row++) {
    const y = row * rowH;
    const offset = (row % 2) * 16;
    for (let x = -colW; x < 512 + colW; x += colW) {
      const cx = x + offset;
      const tone = 0.78 + rng() * 0.4;
      g.fillStyle = `rgb(${(86 * tone) | 0},${(85 * tone) | 0},${(80 * tone) | 0})`;
      g.fillRect(cx + 1, y + 1, colW - 2, rowH - 3);
      g.fillStyle = 'rgba(225,220,208,0.12)';
      g.fillRect(cx + 1, y + 1, colW - 2, 2);

      const hv = (150 + rng() * 90) | 0;
      const hGrad = hg.createLinearGradient(0, y, 0, y + rowH);
      hGrad.addColorStop(0, `rgb(${(hv * 0.78) | 0},${(hv * 0.78) | 0},${(hv * 0.78) | 0})`);
      hGrad.addColorStop(1, `rgb(${hv},${hv},${hv})`);
      hg.fillStyle = hGrad;
      hg.fillRect(cx + 1, y + 1, colW - 2, rowH - 3);
    }
    g.fillStyle = 'rgba(16,16,14,0.46)';
    g.fillRect(0, y + rowH - 3, 512, 3);
    hg.fillStyle = 'rgb(28,28,28)';
    hg.fillRect(0, y + rowH - 3, 512, 3);
  }

  for (let i = 0; i < 1200; i++) {
    const px = rng() * 512;
    const py = rng() * 512;
    g.fillStyle = `rgba(${(72 + rng() * 48) | 0},${(68 + rng() * 44) | 0},${(62 + rng() * 42) | 0},${0.035 + rng() * 0.05})`;
    g.fillRect(px, py, 1 + rng() * 2, 1 + rng() * 2);
  }
  return { canvas, height };
}

function makeGrass(rng) {
  const [canvas, g] = canvas2d(512, 512);
  const [height, hg] = canvas2d(512, 512);
  g.fillStyle = '#5c6e40';
  g.fillRect(0, 0, 512, 512);
  hg.fillStyle = 'rgb(115,115,115)';
  hg.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 32; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const r = 22 + rng() * 90;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    const tone = rng() < 0.5 ? '84,104,54' : '50,68,36';
    grad.addColorStop(0, `rgba(${tone},${0.14 + rng() * 0.16})`);
    grad.addColorStop(1, `rgba(${tone},0)`);
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }

  for (let i = 0; i < 16000; i++) {
    const px = rng() * 512;
    const py = rng() * 512;
    const w = 1 + rng() * 1.5;
    const h = 2 + rng() * 5;
    const green = 0.55 + rng() * 0.55;
    g.fillStyle = `rgba(${(68 * green + rng() * 42) | 0},${(90 * green + rng() * 44) | 0},${(48 * green) | 0},${0.10 + rng() * 0.22})`;
    g.fillRect(px, py, w, h);
    const hv = (130 + rng() * 120) | 0;
    hg.fillStyle = `rgba(${hv},${hv},${hv},0.35)`;
    hg.fillRect(px, py, w, h);
  }

  for (let i = 0; i < 750; i++) {
    g.fillStyle = `rgba(${(168 + rng() * 48) | 0},${(152 + rng() * 42) | 0},${(86 + rng() * 38) | 0},${0.08 + rng() * 0.09})`;
    g.fillRect(rng() * 512, rng() * 512, 1, 1 + rng() * 3);
  }
  return { canvas, height };
}

function makeDirt(rng) {
  const size = 512;
  const [canvas, g] = canvas2d(size, size);
  const [height, hg] = canvas2d(size, size);
  g.fillStyle = '#827155';
  g.fillRect(0, 0, size, size);
  hg.fillStyle = 'rgb(110,110,110)';
  hg.fillRect(0, 0, size, size);

  for (let i = 0; i < 10000; i++) {
    const px = rng() * size;
    const py = rng() * size;
    const tone = 0.62 + rng() * 0.55;
    g.fillStyle = `rgba(${(118 * tone) | 0},${(102 * tone) | 0},${(76 * tone) | 0},${0.07 + rng() * 0.16})`;
    g.fillRect(px, py, 1 + rng() * 2.5, 1 + rng() * 2);
    const hv = (85 + rng() * 90) | 0;
    hg.fillStyle = `rgba(${hv},${hv},${hv},0.28)`;
    hg.fillRect(px, py, 2, 2);
  }

  for (let i = 0; i < 650; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 0.9 + rng() * 3.5;
    g.fillStyle = `rgba(${(104 + rng() * 58) | 0},${(96 + rng() * 48) | 0},${(76 + rng() * 38) | 0},${0.25 + rng() * 0.35})`;
    g.beginPath();
    g.ellipse(x, y, r, r * (0.6 + rng() * 0.6), rng() * Math.PI, 0, Math.PI * 2);
    g.fill();

    const pv = (180 + rng() * 70) | 0;
    hg.fillStyle = `rgb(${pv},${pv},${pv})`;
    hg.beginPath();
    hg.ellipse(x, y, r, r * 0.7, 0, 0, Math.PI * 2);
    hg.fill();
  }

  for (let i = 0; i < 24; i++) {
    const x = rng() * size;
    const r = 30 + rng() * 90;
    const grad = g.createRadialGradient(x, 0, 0, x, 0, r);
    grad.addColorStop(0, 'rgba(66,56,42,0.12)');
    grad.addColorStop(1, 'rgba(66,56,42,0)');
    g.fillStyle = grad;
    g.fillRect(x - r, 0, r * 2, size);
  }
  return { canvas, height };
}

function makeAshlar(rng) {
  const [canvas, g] = canvas2d(512, 512);
  const [height, hg] = canvas2d(512, 512);
  g.fillStyle = '#6f6656';
  g.fillRect(0, 0, 512, 512);
  hg.fillStyle = 'rgb(34,34,34)';
  hg.fillRect(0, 0, 512, 512);

  let y = 0;
  let row = 0;
  while (y < 512) {
    const h = Math.min(512 - y, 56 + ((rng() * 28) | 0));
    if (h < 28) break;
    let x = row % 2 ? -40 : 0;
    while (x < 512) {
      const w = 72 + ((rng() * 82) | 0);
      const tone = 0.86 + rng() * 0.24;
      const sx = x + 3;
      const sy = y + 3;
      const bw = w - 6;
      const bh = h - 6;

      g.fillStyle = `rgba(${(180 * tone) | 0},${(168 * tone) | 0},${(144 * tone) | 0},0.96)`;
      g.fillRect(sx, sy, bw, bh);
      g.fillStyle = 'rgba(255,248,230,0.16)';
      g.fillRect(sx, sy, bw, 2);
      g.fillStyle = 'rgba(48,42,34,0.28)';
      g.fillRect(sx, sy + bh - 3, bw, 3);

      const hv = (195 + rng() * 50) | 0;
      hg.fillStyle = `rgb(${hv},${hv},${hv})`;
      hg.fillRect(sx + 2, sy + 2, bw - 4, bh - 4);
      hg.strokeStyle = 'rgb(120,120,120)';
      hg.lineWidth = 3;
      hg.strokeRect(sx + 1, sy + 1, bw - 2, bh - 2);

      x += w;
    }
    y += h;
    row++;
  }

  for (let i = 0; i < 6000; i++) {
    const px = rng() * 512;
    const py = rng() * 512;
    const sz = 1 + rng() * 2.8;
    g.fillStyle = `rgba(${(68 + rng() * 72) | 0},${(62 + rng() * 60) | 0},${(48 + rng() * 50) | 0},${0.018 + rng() * 0.045})`;
    g.fillRect(px, py, sz, sz);
    const hv = (135 + rng() * 90) | 0;
    hg.fillStyle = `rgba(${hv},${hv},${hv},0.22)`;
    hg.fillRect(px, py, sz, sz);
  }

  for (let i = 0; i < 32; i++) {
    const x = rng() * 512;
    const y2 = rng() * 512;
    const r = 16 + rng() * 70;
    const grad = g.createRadialGradient(x, y2, 0, x, y2, r);
    grad.addColorStop(0, 'rgba(60,80,48,0.09)');
    grad.addColorStop(1, 'rgba(60,80,48,0)');
    g.fillStyle = grad;
    g.fillRect(x - r, y2 - r, r * 2, r * 2);
  }
  return { canvas, height };
}

function makeMarble(rng) {
  const [canvas, g] = canvas2d(512, 512);
  const [height, hg] = canvas2d(512, 512);
  g.fillStyle = '#eae2cf';
  g.fillRect(0, 0, 512, 512);
  hg.fillStyle = 'rgb(225,225,225)';
  hg.fillRect(0, 0, 512, 512);

  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 2; col++) {
      const x = col * 256;
      const y = row * 171;
      g.fillStyle = `rgba(${(222 + rng() * 22) | 0},${(214 + rng() * 20) | 0},${(194 + rng() * 20) | 0},1)`;
      g.fillRect(x + 10, y + 10, 236, 151);
      g.strokeStyle = 'rgba(62,74,56,0.85)';
      g.lineWidth = 5;
      g.strokeRect(x + 10, y + 10, 236, 151);
      g.strokeStyle = 'rgba(144,104,88,0.4)';
      g.lineWidth = 2;
      g.strokeRect(x + 22, y + 22, 212, 127);

      hg.strokeStyle = 'rgb(90,90,90)';
      hg.lineWidth = 5;
      hg.strokeRect(x + 10, y + 10, 236, 151);
      hg.strokeStyle = 'rgb(165,165,165)';
      hg.lineWidth = 2;
      hg.strokeRect(x + 22, y + 22, 212, 127);
    }
  }

  g.strokeStyle = 'rgba(105,100,88,0.11)';
  for (let i = 0; i < 28; i++) {
    g.lineWidth = 0.6 + rng() * 1.5;
    g.beginPath();
    g.moveTo(rng() * 512, 0);
    g.bezierCurveTo(rng() * 512, 180, rng() * 512, 330, rng() * 512, 512);
    g.stroke();
  }

  for (let i = 0; i < 1800; i++) {
    g.fillStyle = `rgba(120,110,90,${0.015 + rng() * 0.035})`;
    g.fillRect(rng() * 512, rng() * 512, 1 + rng() * 2, 1 + rng() * 2);
  }
  return { canvas, height };
}

function makeWood(rng) {
  const [canvas, g] = canvas2d(256, 512);
  const [height, hg] = canvas2d(256, 512);
  hg.fillStyle = 'rgb(176,176,176)';
  hg.fillRect(0, 0, 256, 512);

  // Rich Italian walnut / oiled chestnut vertical planks with subtle bevel seams
  const plankCount = 8;
  const plankW = 256 / plankCount;
  for (let i = 0; i < plankCount; i++) {
    const x = i * plankW;
    const tone = 0.78 + rng() * 0.24;
    const r = Math.min(255, Math.round(92 * tone));
    const gr = Math.min(255, Math.round(58 * tone));
    const bl = Math.min(255, Math.round(37 * tone));
    const pGrad = g.createLinearGradient(x, 0, x + plankW, 0);
    pGrad.addColorStop(0, `rgb(${Math.round(r * 0.74)},${Math.round(gr * 0.74)},${Math.round(bl * 0.74)})`);
    pGrad.addColorStop(0.18, `rgb(${r},${gr},${bl})`);
    pGrad.addColorStop(0.82, `rgb(${Math.round(r * 0.96)},${Math.round(gr * 0.95)},${Math.round(bl * 0.94)})`);
    pGrad.addColorStop(1, `rgb(${Math.round(r * 0.68)},${Math.round(gr * 0.68)},${Math.round(bl * 0.68)})`);
    g.fillStyle = pGrad;
    g.fillRect(x, 0, plankW, 512);

    // Subtle V-groove seam between boards
    g.fillStyle = 'rgba(22,13,8,0.62)';
    g.fillRect(x, 0, 2, 512);
    hg.fillStyle = 'rgb(64,64,64)';
    hg.fillRect(x, 0, 2, 512);

    // Soft organic woodgrain fibers & medullary rays
    for (let s = 0; s < 10; s++) {
      const gx = x + 4 + rng() * (plankW - 8);
      const cx1 = gx + (rng() - 0.5) * 14;
      const cx2 = gx + (rng() - 0.5) * 14;
      const dark = rng() < 0.62;
      g.strokeStyle = dark
        ? `rgba(34,20,11,${0.14 + rng() * 0.16})`
        : `rgba(138,94,62,${0.10 + rng() * 0.12})`;
      g.lineWidth = 0.7 + rng() * 1.1;
      g.beginPath();
      g.moveTo(gx, 0);
      g.bezierCurveTo(cx1, 170, cx2, 340, gx + (rng() - 0.5) * 4, 512);
      g.stroke();

      hg.strokeStyle = dark ? 'rgba(132,132,132,0.32)' : 'rgba(204,204,204,0.28)';
      hg.lineWidth = 0.9;
      hg.beginPath();
      hg.moveTo(gx, 0);
      hg.bezierCurveTo(cx1, 170, cx2, 340, gx, 512);
      hg.stroke();
    }

    // Fine tonal speckles for satin oiled finish
    for (let n = 0; n < 35; n++) {
      const nx = x + 2 + rng() * (plankW - 4);
      const ny = rng() * 512;
      g.fillStyle = `rgba(28,16,9,${0.05 + rng() * 0.08})`;
      g.fillRect(nx, ny, 1.5, 4 + rng() * 8);
    }
  }

  return { canvas, height };
}

function makeBark(rng) {
  const [canvas, g] = canvas2d(256, 512);
  const [height, hg] = canvas2d(256, 512);
  g.fillStyle = '#53402e';
  g.fillRect(0, 0, 256, 512);
  hg.fillStyle = 'rgb(128,128,128)';
  hg.fillRect(0, 0, 256, 512);

  for (let i = 0; i < 180; i++) {
    const x = rng() * 256;
    const y = rng() * 512;
    const h = 36 + rng() * 140;
    const w = 2 + rng() * 7;
    const dark = rng() < 0.55;
    g.fillStyle = dark ? `rgba(34,24,16,${0.25 + rng() * 0.35})` : `rgba(116,96,72,${0.2 + rng() * 0.3})`;
    g.beginPath();
    g.ellipse(x, y, w, h * 0.5, (rng() - 0.5) * 0.14, 0, Math.PI * 2);
    g.fill();

    const hv = dark ? (42 + rng() * 48) | 0 : (185 + rng() * 65) | 0;
    hg.fillStyle = `rgba(${hv},${hv},${hv},0.55)`;
    hg.beginPath();
    hg.ellipse(x, y, w, h * 0.5, 0, 0, Math.PI * 2);
    hg.fill();
  }

  // Horizontal lenticels / lichen flecks
  for (let i = 0; i < 60; i++) {
    const x = rng() * 256;
    const y = rng() * 512;
    g.fillStyle = `rgba(118,126,90,${0.12 + rng() * 0.14})`;
    g.fillRect(x, y, 4 + rng() * 12, 2 + rng() * 4);
  }
  return { canvas, height };
}

function makeRock(rng) {
  const [canvas, g] = canvas2d(512, 512);
  const [height, hg] = canvas2d(512, 512);
  g.fillStyle = '#756f63';
  g.fillRect(0, 0, 512, 512);
  hg.fillStyle = 'rgb(128,128,128)';
  hg.fillRect(0, 0, 512, 512);

  // Stratified sedimentary fractures & mineral veins
  for (let i = 0; i < 70; i++) {
    const y = rng() * 512;
    const h = 4 + rng() * 26;
    const tone = 92 + rng() * 60;
    g.fillStyle = `rgba(${tone | 0},${(tone - 6) | 0},${(tone - 14) | 0},${0.18 + rng() * 0.25})`;
    g.fillRect(0, y, 512, h);

    const hv = (90 + rng() * 130) | 0;
    hg.fillStyle = `rgba(${hv},${hv},${hv},0.26)`;
    hg.fillRect(0, y, 512, h);
  }

  for (let i = 0; i < 40; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const r = 18 + rng() * 72;
    const tone = rng() < 0.5 ? '58,55,48' : '148,140,124';
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(${tone},${0.16 + rng() * 0.16})`);
    grad.addColorStop(1, `rgba(${tone},0)`);
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);

    const hv = rng() < 0.5 ? 60 : 215;
    const hGrad = hg.createRadialGradient(x, y, 0, x, y, r);
    hGrad.addColorStop(0, `rgba(${hv},${hv},${hv},0.35)`);
    hGrad.addColorStop(1, `rgba(${hv},${hv},${hv},0)`);
    hg.fillStyle = hGrad;
    hg.fillRect(x - r, y - r, r * 2, r * 2);
  }

  hg.strokeStyle = 'rgba(28,28,28,0.65)';
  g.strokeStyle = 'rgba(42,38,32,0.28)';
  for (let i = 0; i < 24; i++) {
    let x = rng() * 512;
    let y = rng() * 512;
    g.lineWidth = 1 + rng() * 1.4;
    hg.lineWidth = 1.4 + rng() * 1.8;
    g.beginPath();
    hg.beginPath();
    g.moveTo(x, y);
    hg.moveTo(x, y);
    for (let s = 0; s < 5; s++) {
      x += 12 + rng() * 34;
      y += (rng() - 0.45) * 26;
      g.lineTo(x, y);
      hg.lineTo(x, y);
    }
    g.stroke();
    hg.stroke();
  }
  return { canvas, height };
}

function makeFabricHeight(rng) {
  const [height, hg] = canvas2d(256, 256);
  hg.fillStyle = 'rgb(128,128,128)';
  hg.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    hg.fillStyle = y % 4 === 0 ? 'rgba(180,180,180,0.45)' : 'rgba(95,95,95,0.45)';
    hg.fillRect(0, y, 256, 1);
  }
  for (let x = 0; x < 256; x += 2) {
    hg.fillStyle = x % 4 === 0 ? 'rgba(175,175,175,0.35)' : 'rgba(95,95,95,0.35)';
    hg.fillRect(x, 0, 1, 256);
  }
  for (let i = 0; i < 1000; i++) {
    const hv = (105 + rng() * 50) | 0;
    hg.fillStyle = `rgba(${hv},${hv},${hv},0.2)`;
    hg.fillRect(rng() * 256, rng() * 256, 2, 2);
  }
  return { height };
}

function makeAwning(rng, palette = ['#964333', '#e7d7ba']) {
  const [canvas, g] = canvas2d(256, 256);
  for (let i = 0; i < 8; i++) {
    g.fillStyle = i % 2 ? palette[0] : palette[1];
    g.fillRect(i * 32, 0, 32, 256);
  }
  g.fillStyle = 'rgba(40,30,20,0.16)';
  for (let i = 0; i < 8; i++) g.fillRect(i * 32 + 31, 0, 2, 256);
  for (let i = 0; i < 1600; i++) {
    g.fillStyle = `rgba(${(50 + rng() * 60) | 0},${(40 + rng() * 50) | 0},${(30 + rng() * 40) | 0},${0.015 + rng() * 0.04})`;
    g.fillRect(rng() * 256, rng() * 256, 1, 1 + rng() * 3);
  }
  const shade = g.createLinearGradient(0, 0, 0, 256);
  shade.addColorStop(0, 'rgba(255,245,220,0.10)');
  shade.addColorStop(1, 'rgba(30,15,10,0.18)');
  g.fillStyle = shade;
  g.fillRect(0, 0, 256, 256);
  return canvas;
}

function makeClockDial() {
  const [canvas, g] = canvas2d(256, 256);
  g.fillStyle = '#ddd0b2';
  g.fillRect(0, 0, 256, 256);

  const grad = g.createRadialGradient(128, 128, 22, 128, 128, 124);
  grad.addColorStop(0, '#efe6cf');
  grad.addColorStop(0.75, '#d5c5a2');
  grad.addColorStop(1, '#9c8b6d');
  g.fillStyle = grad;
  g.beginPath();
  g.arc(128, 128, 122, 0, Math.PI * 2);
  g.fill();

  g.strokeStyle = '#3c3123';
  g.lineWidth = 6;
  g.beginPath();
  g.arc(128, 128, 114, 0, Math.PI * 2);
  g.stroke();

  g.strokeStyle = '#9c7838';
  g.lineWidth = 2.5;
  g.beginPath();
  g.arc(128, 128, 84, 0, Math.PI * 2);
  g.stroke();

  const numerals = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  g.fillStyle = '#2b2319';
  g.font = 'bold 18px Georgia, serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    g.save();
    g.translate(128 + Math.cos(a) * 98, 128 + Math.sin(a) * 98);
    g.rotate(a + Math.PI / 2);
    g.fillText(numerals[i], 0, 0);
    g.restore();
  }

  // Sunburst rosette at dial center
  g.fillStyle = '#b48d46';
  g.beginPath();
  g.arc(128, 128, 10, 0, Math.PI * 2);
  g.fill();
  return canvas;
}

function makeFleur(g, cx, cy, s, color) {
  g.save();
  g.translate(cx, cy);
  g.fillStyle = color;

  g.beginPath();
  g.moveTo(0, -0.95 * s);
  g.bezierCurveTo(0.3 * s, -0.5 * s, 0.26 * s, 0.1 * s, 0, 0.4 * s);
  g.bezierCurveTo(-0.26 * s, 0.1 * s, -0.3 * s, -0.5 * s, 0, -0.95 * s);
  g.fill();

  for (const dir of [-1, 1]) {
    g.beginPath();
    g.moveTo(dir * 0.05 * s, 0.18 * s);
    g.bezierCurveTo(dir * 0.5 * s, 0.32 * s, dir * 0.86 * s, -0.12 * s, dir * 0.58 * s, -0.55 * s);
    g.bezierCurveTo(dir * 0.6 * s, -0.05 * s, dir * 0.3 * s, 0.06 * s, dir * 0.1 * s, 0.06 * s);
    g.closePath();
    g.fill();

    g.beginPath();
    g.moveTo(dir * 0.03 * s, 0.34 * s);
    g.bezierCurveTo(dir * 0.36 * s, 0.52 * s, dir * 0.32 * s, 0.86 * s, dir * 0.08 * s, 1.02 * s);
    g.bezierCurveTo(dir * 0.12 * s, 0.76 * s, dir * 0.02 * s, 0.53 * s, 0, 0.44 * s);
    g.closePath();
    g.fill();
  }

  g.fillRect(-0.3 * s, 0.26 * s, 0.6 * s, 0.11 * s);
  g.restore();
}

function makeBanner(rng, bg, fg) {
  const [canvas, g] = canvas2d(512, 1024);
  g.clearRect(0, 0, 512, 1024);

  g.save();
  g.beginPath();
  g.moveTo(38, 26);
  g.lineTo(474, 26);
  g.lineTo(486, 900);
  for (let x = 486; x >= 26; x -= 24) {
    const hem = 944 + Math.sin(x * 0.09) * 14 + rng() * 20;
    g.lineTo(x, hem);
  }
  g.lineTo(38, 26);
  g.closePath();
  g.clip();

  const shade = g.createLinearGradient(0, 0, 512, 0);
  shade.addColorStop(0, shadeColor(bg, -22));
  shade.addColorStop(0.4, bg);
  shade.addColorStop(0.72, shadeColor(bg, 14));
  shade.addColorStop(1, shadeColor(bg, -30));
  g.fillStyle = shade;
  g.fillRect(0, 0, 512, 1024);

  g.fillStyle = 'rgba(255,248,226,0.05)';
  for (let x = 60; x < 460; x += 34) g.fillRect(x, 0, 2, 1024);

  g.strokeStyle = fg;
  g.lineWidth = 8;
  g.globalAlpha = 0.9;
  g.strokeRect(62, 58, 388, 820);
  g.lineWidth = 2;
  g.globalAlpha = 0.55;
  g.strokeRect(78, 74, 356, 788);
  g.globalAlpha = 1;

  makeFleur(g, 256, 450, 176, fg);

  g.fillStyle = fg;
  g.globalAlpha = 0.8;
  for (let i = 0; i < 3; i++) {
    const y = 700 + i * 28;
    g.fillRect(226, y, 60, 5);
  }
  g.globalAlpha = 1;

  for (let i = 0; i < 1500; i++) {
    g.fillStyle = `rgba(30,16,10,${0.012 + rng() * 0.03})`;
    g.fillRect(rng() * 512, rng() * 1024, 1 + rng() * 2, 1 + rng() * 4);
  }
  g.restore();

  g.strokeStyle = bg;
  g.lineWidth = 2;
  g.globalAlpha = 0.6;
  for (let i = 0; i < 26; i++) {
    const x = 40 + rng() * 430;
    g.beginPath();
    g.moveTo(x, 930 + rng() * 20);
    g.lineTo(x + (rng() - 0.5) * 12, 960 + rng() * 40);
    g.stroke();
  }
  g.globalAlpha = 1;
  return canvas;
}

function shadeColor(hex, amount) {
  const c = new THREE.Color(hex);
  const r = Math.round(Math.min(255, Math.max(0, c.r * 255 + amount)));
  const g = Math.round(Math.min(255, Math.max(0, c.g * 255 + amount)));
  const b = Math.round(Math.min(255, Math.max(0, c.b * 255 + amount)));
  return `rgb(${r},${g},${b})`;
}

function makeGlow() {
  const [canvas, g] = canvas2d(64, 64);
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,240,210,1)');
  grad.addColorStop(0.35, 'rgba(255,225,180,0.55)');
  grad.addColorStop(1, 'rgba(255,220,170,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return canvas;
}
