import * as THREE from 'three';
import { mulberry32 } from './util.js';

/**
 * All textures are painted procedurally on 2D canvases at runtime.
 * No external image assets = the demo stays a single portable folder.
 */
export function createTextures(renderer) {
  const rng = mulberry32(20261207);
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const wrap = (canvas, repeat = [1, 1]) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAniso;
    return tex;
  };

  const plasterCanvas = makePlaster(rng);
  const pavingCanvas = makePaving(rng);
  const marbleCanvas = makeMarble(rng);

  return {
    plaster: wrap(plasterCanvas, [1.6, 1.6]),
    paving: wrap(pavingCanvas, [38, 38]),
    plaza: wrap(pavingCanvas, [9, 7]),
    roof: wrap(makeRoof(rng), [1, 1]),
    slate: wrap(makeSlate(rng), [1, 1]),
    grass: wrap(makeGrass(rng), [48, 48]),
    dirt: wrap(makeDirt(rng), [1, 1]),
    ashlar: wrap(makeAshlar(rng), [3, 2]),
    marble: wrap(marbleCanvas, [3, 2]),
    wood: wrap(makeWood(rng), [1, 1]),
    awning: wrap(makeAwning(rng), [2, 1]),
    awningBlue: wrap(makeAwning(rng, ['#3f6e70', '#e9ddc2']), [2, 1]),
    awningGreen: wrap(makeAwning(rng, ['#667a45', '#e7d8b9']), [2, 1]),
    bannerRed: wrapClamp(makeBanner(rng, '#6e1e20', '#e9dcc2')),
    bannerCream: wrapClamp(makeBanner(rng, '#e2d3b5', '#7c2723')),
    glow: wrapClamp(makeGlow()),
  };

  function wrapClamp(canvas) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAniso;
    return tex;
  }
}

function canvas2d(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return [canvas, canvas.getContext('2d')];
}

function makePlaster(rng) {
  const [canvas, g] = canvas2d(512, 512);
  g.fillStyle = '#e8dbc3';
  g.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 9000; i++) {
    const a = 0.015 + rng() * 0.045;
    g.fillStyle = `rgba(${(92 + rng() * 70) | 0},${(72 + rng() * 55) | 0},${(50 + rng() * 40) | 0},${a})`;
    g.fillRect(rng() * 512, rng() * 512, 1 + rng() * 2, 1 + rng() * 2);
  }

  for (let i = 0; i < 30; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const r = 30 + rng() * 100;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(118,92,58,${0.025 + rng() * 0.035})`);
    grad.addColorStop(1, 'rgba(118,92,58,0)');
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }

  for (let i = 0; i < 28; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const w = 2 + rng() * 12;
    const h = 70 + rng() * 300;
    const grad = g.createLinearGradient(0, y, 0, y + h);
    grad.addColorStop(0, 'rgba(84,64,40,0.06)');
    grad.addColorStop(1, 'rgba(84,64,40,0)');
    g.fillStyle = grad;
    g.fillRect(x, y, w, h);
  }

  g.strokeStyle = 'rgba(80,64,44,0.16)';
  g.lineWidth = 1;
  for (let i = 0; i < 12; i++) {
    let x = rng() * 512;
    let y = rng() * 512;
    g.beginPath();
    g.moveTo(x, y);
    for (let s = 0; s < 5; s++) {
      x += (rng() - 0.5) * 34;
      y += 8 + rng() * 22;
      g.lineTo(x, y);
    }
    g.stroke();
  }

  return canvas;
}

function makePaving(rng) {
  const size = 1024;
  const [canvas, g] = canvas2d(size, size);
  g.fillStyle = '#837b6b';
  g.fillRect(0, 0, size, size);

  let y = -20;
  while (y < size) {
    const rowH = 80 + rng() * 58;
    let x = -rng() * 90;
    while (x < size) {
      const w = 76 + rng() * 120;
      const tone = 128 + rng() * 38;
      g.fillStyle = `rgb(${(tone + 8) | 0},${(tone - 2) | 0},${(tone - 18) | 0})`;
      g.fillRect(x + 4, y + 4, w - 8, rowH - 8);
      g.fillStyle = 'rgba(255,252,240,0.055)';
      g.fillRect(x + 4, y + 4, w - 8, 3);
      g.fillStyle = 'rgba(35,28,20,0.10)';
      g.fillRect(x + 4, y + rowH - 8, w - 8, 4);
      x += w;
    }
    y += rowH;
  }

  for (let i = 0; i < 4000; i++) {
    g.fillStyle = `rgba(${(60 + rng() * 60) | 0},${(55 + rng() * 50) | 0},${(40 + rng() * 40) | 0},${0.02 + rng() * 0.05})`;
    g.fillRect(rng() * size, rng() * size, 1 + rng() * 2, 1 + rng() * 2);
  }

  for (let i = 0; i < 26; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 24 + rng() * 90;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(58,66,42,${0.03 + rng() * 0.05})`);
    grad.addColorStop(1, 'rgba(58,66,42,0)');
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }

  return canvas;
}

function makeRoof(rng) {
  const [canvas, g] = canvas2d(512, 512);
  g.fillStyle = '#96513a';
  g.fillRect(0, 0, 512, 512);

  const rowH = 26;
  for (let row = 0; row < 21; row++) {
    const y = row * rowH;
    const offset = (row % 2) * 18;
    for (let x = -40; x < 552; x += 36) {
      const cx = x + offset;
      const tone = 0.82 + rng() * 0.35;
      g.fillStyle = `rgb(${(168 * tone) | 0},${(92 * tone) | 0},${(62 * tone) | 0})`;
      g.beginPath();
      g.moveTo(cx - 16, y + 2);
      g.lineTo(cx + 16, y + 2);
      g.lineTo(cx + 16, y + rowH - 9);
      g.quadraticCurveTo(cx, y + rowH + 5, cx - 16, y + rowH - 9);
      g.closePath();
      g.fill();
      g.fillStyle = 'rgba(255,225,190,0.10)';
      g.fillRect(cx - 15, y + 3, 4, rowH - 10);
      g.fillStyle = 'rgba(48,20,12,0.16)';
      g.fillRect(cx + 12, y + 3, 3, rowH - 10);
    }
    g.fillStyle = 'rgba(42,18,10,0.30)';
    g.fillRect(0, y + rowH - 3, 512, 3);
  }

  for (let i = 0; i < 2600; i++) {
    g.fillStyle = `rgba(${(40 + rng() * 60) | 0},${(30 + rng() * 40) | 0},${(20 + rng() * 30) | 0},${0.02 + rng() * 0.06})`;
    g.fillRect(rng() * 512, rng() * 512, 1 + rng() * 2, 1 + rng() * 2);
  }
  return canvas;
}

function makeGrass(rng) {
  const [canvas, g] = canvas2d(512, 512);
  g.fillStyle = '#647448';
  g.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 26; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const r = 24 + rng() * 100;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    const tone = rng() < 0.5 ? '86,104,58' : '56,74,42';
    grad.addColorStop(0, `rgba(${tone},${0.12 + rng() * 0.14})`);
    grad.addColorStop(1, `rgba(${tone},0)`);
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }

  for (let i = 0; i < 15000; i++) {
    const green = 0.55 + rng() * 0.55;
    g.fillStyle = `rgba(${(72 * green + rng() * 40) | 0},${(92 * green + rng() * 40) | 0},${(52 * green) | 0},${0.08 + rng() * 0.2})`;
    g.fillRect(rng() * 512, rng() * 512, 1 + rng() * 2, 1 + rng() * 4);
  }
  for (let i = 0; i < 700; i++) {
    g.fillStyle = `rgba(${(168 + rng() * 50) | 0},${(154 + rng() * 40) | 0},${(88 + rng() * 40) | 0},${0.08 + rng() * 0.08})`;
    g.fillRect(rng() * 512, rng() * 512, 1, 1 + rng() * 3);
  }
  return canvas;
}

function makeDirt(rng) {
  const size = 512;
  const [canvas, g] = canvas2d(size, size);
  g.fillStyle = '#8b7a5e';
  g.fillRect(0, 0, size, size);

  for (let i = 0; i < 9000; i++) {
    const tone = 0.62 + rng() * 0.55;
    g.fillStyle = `rgba(${(120 * tone) | 0},${(104 * tone) | 0},${(78 * tone) | 0},${0.06 + rng() * 0.16})`;
    g.fillRect(rng() * size, rng() * size, 1 + rng() * 2.5, 1 + rng() * 2);
  }

  for (let i = 0; i < 520; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 0.8 + rng() * 3.2;
    g.fillStyle = `rgba(${(100 + rng() * 55) | 0},${(92 + rng() * 46) | 0},${(74 + rng() * 34) | 0},${0.2 + rng() * 0.35})`;
    g.beginPath();
    g.ellipse(x, y, r, r * (0.6 + rng() * 0.6), rng() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }

  for (let i = 0; i < 24; i++) {
    const x = rng() * size;
    const r = 30 + rng() * 90;
    const grad = g.createRadialGradient(x, 0, 0, x, 0, r);
    grad.addColorStop(0, 'rgba(74,64,48,0.10)');
    grad.addColorStop(1, 'rgba(74,64,48,0)');
    g.fillStyle = grad;
    g.fillRect(x - r, 0, r * 2, size);
  }

  return canvas;
}

function makeSlate(rng) {
  const [canvas, g] = canvas2d(512, 512);
  g.fillStyle = '#4b4a45';
  g.fillRect(0, 0, 512, 512);

  const rowH = 32;
  for (let row = 0; row < 16; row++) {
    const y = row * rowH;
    const offset = (row % 2) * 20;
    for (let x = -44; x < 552; x += 40) {
      const cx = x + offset;
      const tone = 0.75 + rng() * 0.42;
      g.fillStyle = `rgb(${(84 * tone) | 0},${(83 * tone) | 0},${(78 * tone) | 0})`;
      g.fillRect(cx, y + 2, 38, rowH - 4);
      g.fillStyle = 'rgba(230,224,205,0.09)';
      g.fillRect(cx, y + 2, 38, 2);
      g.fillStyle = 'rgba(20,20,18,0.32)';
      g.fillRect(cx, y + rowH - 5, 38, 3);
    }
    g.fillStyle = 'rgba(18,18,16,0.4)';
    g.fillRect(0, y + rowH - 2, 512, 2);
  }

  for (let i = 0; i < 800; i++) {
    g.fillStyle = `rgba(${(70 + rng() * 50) | 0},${(62 + rng() * 40) | 0},${(58 + rng() * 40) | 0},${0.03 + rng() * 0.05})`;
    g.fillRect(rng() * 512, rng() * 512, 1 + rng() * 2, 1 + rng() * 2);
  }
  return canvas;
}

function makeAshlar(rng) {
  const [canvas, g] = canvas2d(512, 512);
  const base = g.createLinearGradient(0, 0, 512, 512);
  base.addColorStop(0, '#b7ac94');
  base.addColorStop(0.5, '#a79b84');
  base.addColorStop(1, '#938873');
  g.fillStyle = base;
  g.fillRect(0, 0, 512, 512);

  let y = -10;
  let row = 0;
  while (y < 512) {
    const h = 58 + rng() * 30;
    let x = row % 2 ? -50 : -8;
    while (x < 512) {
      const w = 72 + rng() * 84;
      const tone = 0.88 + rng() * 0.22;
      g.fillStyle = `rgba(${(178 * tone) | 0},${(166 * tone) | 0},${(142 * tone) | 0},0.9)`;
      g.fillRect(x + 3, y + 3, w - 6, h - 6);
      g.fillStyle = 'rgba(255,248,230,0.13)';
      g.fillRect(x + 3, y + 3, w - 6, 2);
      g.fillStyle = 'rgba(54,48,38,0.25)';
      g.fillRect(x + 3, y + h - 6, w - 6, 3);
      x += w;
    }
    y += h;
    row++;
  }

  for (let i = 0; i < 5000; i++) {
    g.fillStyle = `rgba(${(70 + rng() * 70) | 0},${(64 + rng() * 60) | 0},${(48 + rng() * 50) | 0},${0.012 + rng() * 0.04})`;
    g.fillRect(rng() * 512, rng() * 512, 1 + rng() * 3, 1 + rng() * 3);
  }
  for (let i = 0; i < 32; i++) {
    const x = rng() * 512;
    const y2 = rng() * 512;
    const r = 16 + rng() * 70;
    const grad = g.createRadialGradient(x, y2, 0, x, y2, r);
    grad.addColorStop(0, 'rgba(60,80,48,0.08)');
    grad.addColorStop(1, 'rgba(60,80,48,0)');
    g.fillStyle = grad;
    g.fillRect(x - r, y2 - r, r * 2, r * 2);
  }
  return canvas;
}

function makeMarble(rng) {
  const [canvas, g] = canvas2d(512, 512);
  g.fillStyle = '#e9e1ce';
  g.fillRect(0, 0, 512, 512);

  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 2; col++) {
      const x = col * 256;
      const y = row * 171;
      g.fillStyle = `rgba(${(222 + rng() * 22) | 0},${(214 + rng() * 20) | 0},${(194 + rng() * 20) | 0},1)`;
      g.fillRect(x + 10, y + 10, 236, 151);
      g.strokeStyle = 'rgba(72,84,64,0.8)';
      g.lineWidth = 5;
      g.strokeRect(x + 10, y + 10, 236, 151);
      g.strokeStyle = 'rgba(144,104,88,0.35)';
      g.lineWidth = 2;
      g.strokeRect(x + 22, y + 22, 212, 127);
    }
  }

  g.strokeStyle = 'rgba(110,105,90,0.08)';
  for (let i = 0; i < 22; i++) {
    g.lineWidth = 0.6 + rng() * 1.4;
    g.beginPath();
    g.moveTo(rng() * 512, 0);
    g.bezierCurveTo(rng() * 512, 180, rng() * 512, 330, rng() * 512, 512);
    g.stroke();
  }

  for (let i = 0; i < 1800; i++) {
    g.fillStyle = `rgba(120,110,90,${0.015 + rng() * 0.035})`;
    g.fillRect(rng() * 512, rng() * 512, 1 + rng() * 2, 1 + rng() * 2);
  }
  return canvas;
}

function makeWood(rng) {
  const [canvas, g] = canvas2d(256, 512);
  for (let i = 0; i < 6; i++) {
    const x = i * 43;
    const tone = 0.72 + rng() * 0.3;
    g.fillStyle = `rgb(${(74 * tone) | 0},${(50 * tone) | 0},${(34 * tone) | 0})`;
    g.fillRect(x, 0, 43, 512);
    g.fillStyle = 'rgba(20,12,8,0.5)';
    g.fillRect(x, 0, 3, 512);
    g.strokeStyle = 'rgba(30,18,10,0.25)';
    g.lineWidth = 1;
    for (let s = 0; s < 4; s++) {
      g.beginPath();
      g.moveTo(x + 7 + rng() * 28, 0);
      g.bezierCurveTo(x + rng() * 43, 170, x + rng() * 43, 330, x + 7 + rng() * 28, 512);
      g.stroke();
    }
  }
  g.fillStyle = '#1f1712';
  g.fillRect(0, 20, 256, 14);
  g.fillRect(0, 478, 256, 14);
  g.fillStyle = 'rgba(196,168,110,0.55)';
  for (let i = 0; i < 6; i++) {
    g.beginPath();
    g.arc(i * 43 + 21, 90, 3, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.arc(i * 43 + 21, 420, 3, 0, Math.PI * 2);
    g.fill();
  }
  return canvas;
}

function makeAwning(rng, palette = ['#9d4938', '#e7d7ba']) {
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

  // Banner silhouette with a torn, wavy hem.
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

  // Frayed threads along the hem.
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
