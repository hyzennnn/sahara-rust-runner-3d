import * as THREE from 'three';

export interface ProceduralTextureSet {
  roadColor: THREE.CanvasTexture;
  roadBump: THREE.CanvasTexture;
  roadNormal: THREE.CanvasTexture;
  roadRoughness: THREE.CanvasTexture;
  roadAo: THREE.CanvasTexture;
  sandColor: THREE.CanvasTexture;
  sandBump: THREE.CanvasTexture;
  sandNormal: THREE.CanvasTexture;
  sandRoughness: THREE.CanvasTexture;
  sandAo: THREE.CanvasTexture;
  carArmorColor: THREE.CanvasTexture;
  carArmorBump: THREE.CanvasTexture;
  carArmorNormal: THREE.CanvasTexture;
  carArmorRoughness: THREE.CanvasTexture;
  carRustPlateColor: THREE.CanvasTexture;
  carRustNormal: THREE.CanvasTexture;
  corrugatedColor: THREE.CanvasTexture;
  corrugatedBump: THREE.CanvasTexture;
  corrugatedNormal: THREE.CanvasTexture;
  containerRedColor: THREE.CanvasTexture;
  containerOchreColor: THREE.CanvasTexture;
  containerSlateColor: THREE.CanvasTexture;
  concreteColor: THREE.CanvasTexture;
  concreteBump: THREE.CanvasTexture;
  concreteNormal: THREE.CanvasTexture;
  tireTreadColor: THREE.CanvasTexture;
  tireTreadBump: THREE.CanvasTexture;
  rampColor: THREE.CanvasTexture;
  barrelColor: THREE.CanvasTexture;
  rockStrataColor: THREE.CanvasTexture;
  rockStrataBump: THREE.CanvasTexture;
  woodPlankColor: THREE.CanvasTexture;
  woodPlankBump: THREE.CanvasTexture;
  shadowDisc: THREE.CanvasTexture;
  dustSprite: THREE.CanvasTexture;
  flameSprite: THREE.CanvasTexture;
  gantrySign: THREE.CanvasTexture;
  sunGlow: THREE.CanvasTexture;
  dispose: () => void;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

/**
 * Generates a tileable tangent-space normal map canvas from a grayscale height canvas
 * using Sobel finite differences so PBR materials catch sunlight micro-relief accurately.
 */
function buildNormalCanvasFromHeight(heightCanvas: HTMLCanvasElement, strength = 2.4): HTMLCanvasElement {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const hCtx = heightCanvas.getContext('2d')!;
  const src = hCtx.getImageData(0, 0, w, h).data;
  const [outCanvas, oCtx] = makeCanvas(w, h);
  const dstImg = oCtx.createImageData(w, h);
  const dst = dstImg.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const t = sample(x, y - 1);
      const b = sample(x, y + 1);
      const dx = (l - r) * strength;
      const dy = (t - b) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);
      const i = (y * w + x) * 4;
      dst[i] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      dst[i + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      dst[i + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      dst[i + 3] = 255;
    }
  }
  oCtx.putImageData(dstImg, 0, 0);
  return outCanvas;
}

/**
 * Derives a linear grayscale roughness/AO canvas from a height canvas using linear mapping.
 */
function buildRemappedGrayCanvas(
  heightCanvas: HTMLCanvasElement,
  lowVal: number,
  highVal: number,
): HTMLCanvasElement {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const src = heightCanvas.getContext('2d')!.getImageData(0, 0, w, h).data;
  const [outCanvas, oCtx] = makeCanvas(w, h);
  const dstImg = oCtx.createImageData(w, h);
  const dst = dstImg.data;
  for (let i = 0; i < src.length; i += 4) {
    const t = src[i] / 255;
    const v = Math.max(0, Math.min(255, Math.round((lowVal + t * (highVal - lowVal)) * 255)));
    dst[i] = v;
    dst[i + 1] = v;
    dst[i + 2] = v;
    dst[i + 3] = 255;
  }
  oCtx.putImageData(dstImg, 0, 0);
  return outCanvas;
}

function finishTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const aniso = Math.max(1, Math.min(8, maxAnisotropy));
  const textures: THREE.CanvasTexture[] = [];
  const track = (t: THREE.CanvasTexture) => {
    textures.push(t);
    return t;
  };

  // 1. Weathered charcoal-gray asphalt highway (#3a3d42) with granite grit, crisp lines & edge sand
  const [roadC, rctx] = makeCanvas(512, 512);
  const [roadB, rbctx] = makeCanvas(512, 512);
  const rRand = seededRand(101);

  rctx.fillStyle = '#3a3d42';
  rctx.fillRect(0, 0, 512, 512);
  rbctx.fillStyle = '#7c7c7c';
  rbctx.fillRect(0, 0, 512, 512);

  // Broad subtle tonal variation / tar patches so asphalt never looks flat
  for (let i = 0; i < 24; i++) {
    const px = 48 + rRand() * 416;
    const py = rRand() * 512;
    const pw = 28 + rRand() * 90;
    const ph = 42 + rRand() * 140;
    const dark = rRand() > 0.45;
    rctx.fillStyle = dark ? 'rgba(38, 40, 46, 0.34)' : 'rgba(78, 82, 88, 0.24)';
    rctx.fillRect(px - pw * 0.5, py - ph * 0.5, pw, ph);
    rbctx.fillStyle = dark ? 'rgba(90,90,90,0.2)' : 'rgba(145,145,145,0.2)';
    rbctx.fillRect(px - pw * 0.5, py - ph * 0.5, pw, ph);
  }

  // Subtle longitudinal tire wear tracks
  for (const laneX of [138, 198, 314, 374]) {
    const rut = rctx.createLinearGradient(laneX - 26, 0, laneX + 26, 0);
    rut.addColorStop(0, 'rgba(30, 32, 36, 0)');
    rut.addColorStop(0.5, 'rgba(26, 28, 32, 0.42)');
    rut.addColorStop(1, 'rgba(30, 32, 36, 0)');
    rctx.fillStyle = rut;
    rctx.fillRect(laneX - 26, 0, 52, 512);
  }

  // Dense procedural asphalt aggregate grain noise (light granite flecks + dark bitumen grit)
  for (let i = 0; i < 7200; i++) {
    const x = rRand() * 512;
    const y = rRand() * 512;
    const w = 1 + rRand() * 2.4;
    const roll = rRand();
    if (roll > 0.62) {
      rctx.fillStyle = `rgba(128, 130, 134, ${0.14 + rRand() * 0.2})`;
      rbctx.fillStyle = 'rgba(195,195,195,0.28)';
    } else if (roll > 0.2) {
      rctx.fillStyle = `rgba(42, 44, 48, ${0.18 + rRand() * 0.28})`;
      rbctx.fillStyle = 'rgba(65,65,65,0.28)';
    } else {
      rctx.fillStyle = `rgba(198, 152, 98, ${0.09 + rRand() * 0.16})`;
      rbctx.fillStyle = 'rgba(165,165,165,0.22)';
    }
    rctx.fillRect(x, y, w, w);
    rbctx.fillRect(x, y, w, w);
  }

  // Weathered tar-sealed cracks
  rctx.strokeStyle = 'rgba(24, 24, 28, 0.68)';
  rctx.lineWidth = 2.0;
  rbctx.strokeStyle = '#181818';
  rbctx.lineWidth = 2.4;
  for (let c = 0; c < 18; c++) {
    let cx = 56 + rRand() * 400;
    let cy = rRand() * 512;
    rctx.beginPath();
    rbctx.beginPath();
    rctx.moveTo(cx, cy);
    rbctx.moveTo(cx, cy);
    for (let s = 0; s < 6; s++) {
      cx += (rRand() - 0.5) * 42;
      cy += 20 + rRand() * 26;
      rctx.lineTo(cx, cy);
      rbctx.lineTo(cx, cy);
    }
    rctx.stroke();
    rbctx.stroke();
  }

  // Crisp worn white shoulder edge lines
  rctx.fillStyle = 'rgba(232, 228, 220, 0.84)';
  rctx.fillRect(46, 0, 10, 512);
  rctx.fillRect(456, 0, 10, 512);

  // Crisp painted yellow dashed double center lines
  rctx.fillStyle = 'rgba(244, 189, 54, 0.94)';
  for (let y = 18; y < 512; y += 128) {
    rctx.fillRect(245, y, 8, 76);
    rctx.fillRect(259, y, 8, 76);
  }
  // Light wear speckles over painted lines so they feel sun-baked & real
  for (let i = 0; i < 650; i++) {
    const pick = rRand();
    const lx = pick < 0.5 ? 245 + rRand() * 22 : pick < 0.75 ? 46 + rRand() * 10 : 456 + rRand() * 10;
    const ly = rRand() * 512;
    rctx.fillStyle = `rgba(58, 61, 66, ${0.18 + rRand() * 0.35})`;
    rctx.fillRect(lx, ly, 2 + rRand() * 3, 2 + rRand() * 3);
  }

  // Subtle desert sand/dust drifting inward across road edges
  const leftSand = rctx.createLinearGradient(0, 0, 86, 0);
  leftSand.addColorStop(0, 'rgba(202, 142, 82, 0.88)');
  leftSand.addColorStop(0.45, 'rgba(196, 138, 80, 0.38)');
  leftSand.addColorStop(1, 'rgba(196, 138, 80, 0)');
  rctx.fillStyle = leftSand;
  rctx.fillRect(0, 0, 86, 512);

  const rightSand = rctx.createLinearGradient(512, 0, 426, 0);
  rightSand.addColorStop(0, 'rgba(202, 142, 82, 0.88)');
  rightSand.addColorStop(0.45, 'rgba(196, 138, 80, 0.38)');
  rightSand.addColorStop(1, 'rgba(196, 138, 80, 0)');
  rctx.fillStyle = rightSand;
  rctx.fillRect(426, 0, 86, 512);

  // Soft wisps of blown dust drifting over lanes
  for (let i = 0; i < 36; i++) {
    const sx = rRand() * 512;
    const sy = rRand() * 512;
    const rx = 34 + rRand() * 68;
    const drift = rctx.createRadialGradient(sx, sy, 2, sx, sy, rx);
    drift.addColorStop(0, `rgba(206, 148, 86, ${0.1 + rRand() * 0.1})`);
    drift.addColorStop(1, 'rgba(206, 148, 86, 0)');
    rctx.fillStyle = drift;
    rctx.fillRect(sx - rx, sy - rx * 0.35, rx * 2, rx * 0.7);
  }

  // Use repeat (1,1) here; world-Z vCoord in updateRoadRibbons controls crisp segment spacing!
  const roadColor = track(finishTexture(roadC, true, aniso, 1, 1));
  const roadBump = track(finishTexture(roadB, false, aniso, 1, 1));
  const roadNormal = track(finishTexture(buildNormalCanvasFromHeight(roadB, 2.2), false, aniso, 1, 1));
  const roadRoughness = track(finishTexture(buildRemappedGrayCanvas(roadB, 0.94, 0.68), false, aniso, 1, 1));
  const roadAo = track(finishTexture(buildRemappedGrayCanvas(roadB, 0.72, 1.0), false, aniso, 1, 1));

  // 2. Sahara golden wind-rippled sand (deep rich ochre so sunset sunlight glows warmly instead of washing out!)
  const [sandC, sctx] = makeCanvas(512, 512);
  const [sandB, sbctx] = makeCanvas(512, 512);
  const sRand = seededRand(202);
  sctx.fillStyle = '#9e5d2c';
  sctx.fillRect(0, 0, 512, 512);
  sbctx.fillStyle = '#808080';
  sbctx.fillRect(0, 0, 512, 512);

  // Diagonal wind ripples with warm ochre crests and deep amber troughs
  for (let y = 0; y < 512; y += 2) {
    const wave = Math.sin((y / 512) * Math.PI * 22) * 0.5 + 0.5;
    sctx.fillStyle = `rgba(196, 128, 62, ${0.08 + wave * 0.16})`;
    sctx.fillRect(0, y, 512, 2);
    sbctx.fillStyle = `rgb(${Math.round(88 + wave * 84)},${Math.round(88 + wave * 84)},${Math.round(88 + wave * 84)})`;
    sbctx.fillRect(0, y, 512, 2);
  }
  for (let i = 0; i < 4200; i++) {
    const x = sRand() * 512;
    const y = sRand() * 512;
    const bright = sRand() > 0.45;
    sctx.fillStyle = bright
      ? `rgba(218, 152, 82, ${0.08 + sRand() * 0.14})`
      : `rgba(98, 52, 24, ${0.12 + sRand() * 0.16})`;
    sctx.fillRect(x, y, 2, 2);
  }
  const sandColor = track(finishTexture(sandC, true, aniso, 24, 24));
  const sandBump = track(finishTexture(sandB, false, aniso, 24, 24));
  const sandNormal = track(finishTexture(buildNormalCanvasFromHeight(sandB, 3.2), false, aniso, 24, 24));
  const sandRoughness = track(finishTexture(buildRemappedGrayCanvas(sandB, 0.98, 0.72), false, aniso, 24, 24));
  const sandAo = track(finishTexture(buildRemappedGrayCanvas(sandB, 0.55, 1.0), false, aniso, 24, 24));

  // 3. Player Car weathered steel & desert dust armor (cleaner larger plates matching references!)
  const [armorC, actx] = makeCanvas(512, 512);
  const [armorB, abctx] = makeCanvas(512, 512);
  const aRand = seededRand(303);
  actx.fillStyle = '#4f5d66';
  actx.fillRect(0, 0, 512, 512);
  abctx.fillStyle = '#888888';
  abctx.fillRect(0, 0, 512, 512);

  // Subtle weathered steel grime, bone-tan dust scuffs & rust streaks
  for (let i = 0; i < 220; i++) {
    const x = aRand() * 512;
    const y = aRand() * 512;
    const r = 18 + aRand() * 62;
    const pick = aRand();
    if (pick < 0.34) {
      actx.fillStyle = `rgba(196, 178, 152, ${0.06 + aRand() * 0.1})`;
    } else if (pick < 0.68) {
      actx.fillStyle = `rgba(112, 58, 28, ${0.08 + aRand() * 0.14})`;
    } else {
      actx.fillStyle = `rgba(42, 50, 58, ${0.09 + aRand() * 0.14})`;
    }
    actx.beginPath();
    actx.ellipse(x, y, r, r * (0.45 + aRand() * 0.65), aRand() * Math.PI, 0, Math.PI * 2);
    actx.fill();
    abctx.fillStyle = pick < 0.68 ? 'rgba(72,72,72,0.12)' : 'rgba(142,142,142,0.12)';
    abctx.fillRect(x - r * 0.3, y - 2, r * 0.6, 4);
  }
  // Welded seams & rivets
  actx.strokeStyle = 'rgba(28, 18, 12, 0.52)';
  actx.lineWidth = 3;
  for (let y = 128; y < 512; y += 128) {
    actx.beginPath();
    actx.moveTo(0, y);
    actx.lineTo(512, y);
    actx.stroke();
    for (let x = 24; x < 512; x += 48) {
      actx.fillStyle = '#c89e74';
      actx.beginPath();
      actx.arc(x, y + 8, 2.5, 0, Math.PI * 2);
      actx.fill();
      abctx.fillStyle = '#ffffff';
      abctx.beginPath();
      abctx.arc(x, y + 8, 2.8, 0, Math.PI * 2);
      abctx.fill();
    }
  }
  // Long battle scratches
  actx.strokeStyle = 'rgba(218, 212, 200, 0.28)';
  actx.lineWidth = 1.4;
  for (let i = 0; i < 60; i++) {
    const x = aRand() * 512;
    const y = aRand() * 512;
    actx.beginPath();
    actx.moveTo(x, y);
    actx.lineTo(x + (aRand() - 0.5) * 90, y + (aRand() - 0.5) * 16);
    actx.stroke();
  }
  const carArmorColor = track(finishTexture(armorC, true, aniso, 0.28, 0.28));
  const carArmorBump = track(finishTexture(armorB, false, aniso, 0.28, 0.28));
  const carArmorNormal = track(finishTexture(buildNormalCanvasFromHeight(armorB, 2.2), false, aniso, 0.28, 0.28));
  const carArmorRoughness = track(finishTexture(buildRemappedGrayCanvas(armorB, 0.85, 0.36), false, aniso, 0.28, 0.28));

  // Heavy oxidized rust plate (for bumper, armor doors, rollcage brackets)
  const [rustC, ruCtx] = makeCanvas(256, 256);
  const ruRand = seededRand(309);
  ruCtx.fillStyle = '#6f3e24';
  ruCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 800; i++) {
    const x = ruRand() * 256;
    const y = ruRand() * 256;
    const s = 2 + ruRand() * 14;
    const p = ruRand();
    ruCtx.fillStyle =
      p < 0.45
        ? `rgba(148, 72, 30, ${0.15 + ruRand() * 0.25})`
        : p < 0.8
          ? `rgba(60, 34, 22, ${0.2 + ruRand() * 0.3})`
          : `rgba(182, 146, 108, ${0.12 + ruRand() * 0.2})`;
    ruCtx.fillRect(x, y, s, s * 0.7);
  }
  const carRustPlateColor = track(finishTexture(rustC, true, aniso, 1, 1));
  const carRustNormal = track(finishTexture(buildNormalCanvasFromHeight(rustC, 2.6), false, aniso, 1, 1));

  // 4. Corrugated rusted shack sheet metal
  const [corrC, cctx] = makeCanvas(256, 256);
  const [corrB, cbctx] = makeCanvas(256, 256);
  const cRand = seededRand(404);
  for (let x = 0; x < 256; x++) {
    const rib = Math.sin((x / 256) * Math.PI * 36) * 0.5 + 0.5;
    const shade = Math.round(88 + rib * 56);
    cctx.fillStyle = `rgb(${shade + 22}, ${Math.round(shade * 0.72)}, ${Math.round(shade * 0.56)})`;
    cctx.fillRect(x, 0, 1, 256);
    const b = Math.round(60 + rib * 145);
    cbctx.fillStyle = `rgb(${b},${b},${b})`;
    cbctx.fillRect(x, 0, 1, 256);
  }
  for (let i = 0; i < 420; i++) {
    cctx.fillStyle = `rgba(110, 48, 22, ${0.12 + cRand() * 0.28})`;
    cctx.fillRect(cRand() * 256, cRand() * 256, 6 + cRand() * 18, 12 + cRand() * 34);
  }
  const corrugatedColor = track(finishTexture(corrC, true, aniso, 1, 1));
  const corrugatedBump = track(finishTexture(corrB, false, aniso, 1, 1));
  const corrugatedNormal = track(finishTexture(buildNormalCanvasFromHeight(corrB, 3.0), false, aniso, 1, 1));

  // Helper for shipping containers
  const makeContainerTex = (baseHex: string, seed: number) => {
    const [cv, cx] = makeCanvas(256, 256);
    const rnd = seededRand(seed);
    cx.fillStyle = baseHex;
    cx.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 12) {
      cx.fillStyle = 'rgba(0,0,0,0.2)';
      cx.fillRect(x, 0, 4, 256);
      cx.fillStyle = 'rgba(255,235,205,0.12)';
      cx.fillRect(x + 4, 0, 3, 256);
    }
    cx.strokeStyle = 'rgba(30, 18, 12, 0.55)';
    cx.lineWidth = 10;
    cx.strokeRect(5, 5, 246, 246);
    for (let i = 0; i < 240; i++) {
      cx.fillStyle = `rgba(116, 58, 26, ${0.12 + rnd() * 0.25})`;
      cx.fillRect(rnd() * 256, rnd() * 256, 6 + rnd() * 14, 10 + rnd() * 28);
    }
    // Faded stencil cargo numbers
    cx.fillStyle = 'rgba(242, 228, 200, 0.45)';
    cx.font = 'bold 20px monospace';
    cx.fillText(`SR-${seed}`, 26, 48);
    return track(finishTexture(cv, true, aniso, 1, 1));
  };

  const containerRedColor = makeContainerTex('#8a3c28', 501);
  const containerOchreColor = makeContainerTex('#a87938', 502);
  const containerSlateColor = makeContainerTex('#495962', 503);

  // 5. Cracked sun-baked desert concrete (richer midtone so ruins don't glare white)
  const [concC, cnctx] = makeCanvas(256, 256);
  const [concB, cnbctx] = makeCanvas(256, 256);
  const cnRand = seededRand(606);
  cnctx.fillStyle = '#796754';
  cnctx.fillRect(0, 0, 256, 256);
  cnbctx.fillStyle = '#808080';
  cnbctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1200; i++) {
    const bright = cnRand() > 0.5;
    cnctx.fillStyle = bright ? 'rgba(176, 148, 118, 0.14)' : 'rgba(48, 38, 28, 0.22)';
    const x = cnRand() * 256;
    const y = cnRand() * 256;
    cnctx.fillRect(x, y, 4, 4);
    cnbctx.fillStyle = bright ? 'rgba(175,175,175,0.2)' : 'rgba(60,60,60,0.2)';
    cnbctx.fillRect(x, y, 4, 4);
  }
  const concreteColor = track(finishTexture(concC, true, aniso, 1, 1));
  const concreteBump = track(finishTexture(concB, false, aniso, 1, 1));
  const concreteNormal = track(finishTexture(buildNormalCanvasFromHeight(concB, 2.4), false, aniso, 1, 1));

  // 6. Knobby off-road tire tread
  const [tireC, tctx] = makeCanvas(256, 128);
  const [tireB, tbctx] = makeCanvas(256, 128);
  tctx.fillStyle = '#201b17';
  tctx.fillRect(0, 0, 256, 128);
  tbctx.fillStyle = '#282828';
  tbctx.fillRect(0, 0, 256, 128);
  for (let x = 0; x < 256; x += 24) {
    // Alternating angled aggressive desert lugs
    tctx.fillStyle = '#382d23';
    tctx.fillRect(x + 2, 8, 14, 34);
    tctx.fillRect(x + 10, 48, 14, 32);
    tctx.fillRect(x + 2, 86, 14, 34);
    tbctx.fillStyle = '#e8e8e8';
    tbctx.fillRect(x + 2, 8, 14, 34);
    tbctx.fillRect(x + 10, 48, 14, 32);
    tbctx.fillRect(x + 2, 86, 14, 34);
    // Dust settled in tread grooves
    tctx.fillStyle = 'rgba(182, 132, 78, 0.35)';
    tctx.fillRect(x, 0, 3, 128);
  }
  const tireTreadColor = track(finishTexture(tireC, true, aniso, 2, 1));
  const tireTreadBump = track(finishTexture(tireB, false, aniso, 2, 1));

  // 7. Metal jump ramp chevron stripes
  const [rampC, rpctx] = makeCanvas(256, 256);
  rpctx.fillStyle = '#534338';
  rpctx.fillRect(0, 0, 256, 256);
  // Upward amber chevron arrows signaling JUMP!
  rpctx.strokeStyle = '#f59e0b';
  rpctx.lineWidth = 22;
  for (let y = 32; y < 290; y += 72) {
    rpctx.beginPath();
    rpctx.moveTo(24, y + 40);
    rpctx.lineTo(128, y - 16);
    rpctx.lineTo(232, y + 40);
    rpctx.stroke();
  }
  rpctx.fillStyle = 'rgba(60, 34, 18, 0.35)';
  for (let i = 0; i < 400; i++) {
    rpctx.fillRect((i * 73) % 256, (i * 41) % 256, 8, 4);
  }
  const rampColor = track(finishTexture(rampC, true, aniso, 1, 1));

  // 8. Rusty oil barrel hazard bands
  const [barC, bctx] = makeCanvas(256, 256);
  const bRand = seededRand(808);
  bctx.fillStyle = '#993822';
  bctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = '#e29828';
  bctx.fillRect(0, 96, 256, 64);
  bctx.fillStyle = '#241812';
  for (let x = 0; x < 256; x += 48) {
    bctx.beginPath();
    bctx.moveTo(x, 96);
    bctx.lineTo(x + 22, 96);
    bctx.lineTo(x + 4, 160);
    bctx.lineTo(x - 18, 160);
    bctx.fill();
  }
  for (let i = 0; i < 360; i++) {
    bctx.fillStyle = `rgba(74, 34, 18, ${0.18 + bRand() * 0.25})`;
    bctx.fillRect(bRand() * 256, bRand() * 256, 6 + bRand() * 12, 6 + bRand() * 16);
  }
  const barrelColor = track(finishTexture(barC, true, aniso, 1, 1));

  // 9. Soft radial contact shadow disc
  const [shC, shCtx] = makeCanvas(128, 128);
  const shGrad = shCtx.createRadialGradient(64, 64, 10, 64, 64, 62);
  shGrad.addColorStop(0, 'rgba(18, 9, 4, 0.72)');
  shGrad.addColorStop(0.55, 'rgba(22, 11, 4, 0.36)');
  shGrad.addColorStop(1, 'rgba(22, 11, 4, 0)');
  shCtx.fillStyle = shGrad;
  shCtx.fillRect(0, 0, 128, 128);
  const shadowDisc = new THREE.CanvasTexture(shC);
  shadowDisc.colorSpace = THREE.SRGBColorSpace;
  textures.push(shadowDisc);

  // 10. Soft desert dust sprite
  const [dC, dCtx] = makeCanvas(64, 64);
  const dGrad = dCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
  dGrad.addColorStop(0, 'rgba(244, 206, 152, 0.92)');
  dGrad.addColorStop(0.45, 'rgba(218, 166, 104, 0.48)');
  dGrad.addColorStop(1, 'rgba(218, 166, 104, 0)');
  dCtx.fillStyle = dGrad;
  dCtx.fillRect(0, 0, 64, 64);
  const dustSprite = new THREE.CanvasTexture(dC);
  dustSprite.colorSpace = THREE.SRGBColorSpace;
  textures.push(dustSprite);

  // 11. Nitro flame sprite
  const [fC, fCtx] = makeCanvas(64, 64);
  const fGrad = fCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
  fGrad.addColorStop(0, 'rgba(255, 250, 224, 1)');
  fGrad.addColorStop(0.35, 'rgba(255, 164, 48, 0.9)');
  fGrad.addColorStop(0.7, 'rgba(232, 72, 16, 0.45)');
  fGrad.addColorStop(1, 'rgba(180, 28, 8, 0)');
  fCtx.fillStyle = fGrad;
  fCtx.fillRect(0, 0, 64, 64);
  const flameSprite = new THREE.CanvasTexture(fC);
  flameSprite.colorSpace = THREE.SRGBColorSpace;
  textures.push(flameSprite);

  // 12. Weathered desert highway gantry signboard
  const [gsC, gsCtx] = makeCanvas(512, 128);
  gsCtx.fillStyle = '#382a21';
  gsCtx.fillRect(0, 0, 512, 128);
  // Subtle amber frame stripe
  gsCtx.strokeStyle = '#d98a2b';
  gsCtx.lineWidth = 8;
  gsCtx.strokeRect(10, 10, 492, 108);
  // Rust drips
  for (let i = 0; i < 38; i++) {
    gsCtx.fillStyle = 'rgba(128, 52, 20, 0.34)';
    gsCtx.fillRect((i * 47) % 512, 0, 6 + (i % 10), 28 + (i % 48));
  }
  gsCtx.fillStyle = '#f5ddb2';
  gsCtx.font = 'bold 32px sans-serif';
  gsCtx.textAlign = 'center';
  gsCtx.textBaseline = 'middle';
  gsCtx.fillText('SECTOR 09 · SAHARA HWY', 256, 54);
  gsCtx.fillStyle = '#f59e0b';
  gsCtx.font = 'bold 18px monospace';
  gsCtx.fillText('KEEP MOVING · NO MERCY', 256, 94);
  const gantrySign = track(finishTexture(gsC, true, aniso, 1, 1));

  // 13. Soft atmospheric sunset sun halo disc
  const [sgC, sgCtx] = makeCanvas(256, 256);
  const sgGrad = sgCtx.createRadialGradient(128, 128, 16, 128, 128, 126);
  sgGrad.addColorStop(0, 'rgba(255, 248, 214, 1)');
  sgGrad.addColorStop(0.28, 'rgba(255, 204, 118, 0.92)');
  sgGrad.addColorStop(0.55, 'rgba(235, 134, 62, 0.38)');
  sgGrad.addColorStop(1, 'rgba(220, 118, 52, 0)');
  sgCtx.fillStyle = sgGrad;
  sgCtx.fillRect(0, 0, 256, 256);
  const sunGlow = new THREE.CanvasTexture(sgC);
  sunGlow.colorSpace = THREE.SRGBColorSpace;
  textures.push(sunGlow);

  // 14. Layered sedimentary Sahara sandstone canyon rock strata
  const [rkC, rkCtx] = makeCanvas(512, 512);
  const [rkB, rkBctx] = makeCanvas(512, 512);
  const rkRand = seededRand(777);
  rkCtx.fillStyle = '#9e5d33';
  rkCtx.fillRect(0, 0, 512, 512);
  rkBctx.fillStyle = '#808080';
  rkBctx.fillRect(0, 0, 512, 512);

  // Horizontal sedimentary rock strata bands with natural waviness
  const strataPalette = ['#7d4324', '#9e5b32', '#be7845', '#683820', '#c98e57', '#8a4c2a', '#a9673c'];
  let sy = 0;
  while (sy < 512) {
    const bandH = 8 + Math.floor(rkRand() * 24);
    const col = strataPalette[Math.floor(rkRand() * strataPalette.length)];
    const bVal = 70 + Math.floor(rkRand() * 120);
    rkCtx.fillStyle = col;
    rkBctx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
    rkCtx.beginPath();
    rkBctx.beginPath();
    const phase = rkRand() * Math.PI * 2;
    const amp = 2 + rkRand() * 5;
    rkCtx.moveTo(0, sy);
    rkBctx.moveTo(0, sy);
    for (let x = 0; x <= 512; x += 32) {
      const yy = sy + Math.sin((x / 512) * Math.PI * 2 * 2 + phase) * amp;
      rkCtx.lineTo(x, yy);
      rkBctx.lineTo(x, yy);
    }
    rkCtx.lineTo(512, sy + bandH + 6);
    rkCtx.lineTo(0, sy + bandH + 6);
    rkCtx.closePath();
    rkCtx.fill();
    rkBctx.lineTo(512, sy + bandH + 6);
    rkBctx.lineTo(0, sy + bandH + 6);
    rkBctx.closePath();
    rkBctx.fill();
    // Dark erosion seam under band
    rkCtx.fillStyle = 'rgba(38, 18, 10, 0.36)';
    rkCtx.fillRect(0, sy + bandH - 1, 512, 2);
    rkBctx.fillStyle = '#2c2c2c';
    rkBctx.fillRect(0, sy + bandH - 1, 512, 2);
    sy += bandH;
  }
  // Vertical cliff fractures & pitting grain
  rkCtx.strokeStyle = 'rgba(42, 20, 12, 0.48)';
  rkCtx.lineWidth = 2;
  rkBctx.strokeStyle = '#1f1f1f';
  rkBctx.lineWidth = 2.5;
  for (let i = 0; i < 26; i++) {
    let fx = rkRand() * 512;
    let fy = rkRand() * 260;
    rkCtx.beginPath();
    rkBctx.beginPath();
    rkCtx.moveTo(fx, fy);
    rkBctx.moveTo(fx, fy);
    for (let s = 0; s < 5; s++) {
      fx += (rkRand() - 0.5) * 18;
      fy += 22 + rkRand() * 32;
      rkCtx.lineTo(fx, fy);
      rkBctx.lineTo(fx, fy);
    }
    rkCtx.stroke();
    rkBctx.stroke();
  }
  for (let i = 0; i < 3600; i++) {
    const x = rkRand() * 512;
    const y = rkRand() * 512;
    rkCtx.fillStyle = rkRand() > 0.5 ? 'rgba(220,165,108,0.16)' : 'rgba(45,22,12,0.2)';
    rkCtx.fillRect(x, y, 2, 2);
  }
  // Sandy dust blend along base of rock strata texture
  const sandFoot = rkCtx.createLinearGradient(0, 390, 0, 512);
  sandFoot.addColorStop(0, 'rgba(202, 140, 78, 0)');
  sandFoot.addColorStop(1, 'rgba(202, 140, 78, 0.65)');
  rkCtx.fillStyle = sandFoot;
  rkCtx.fillRect(0, 390, 512, 122);

  const rockStrataColor = track(finishTexture(rkC, true, aniso, 2, 2));
  const rockStrataBump = track(finishTexture(rkB, false, aniso, 2, 2));

  // 15. Weathered sun-bleached desert scrapyard wood planks
  const [wdC, wdCtx] = makeCanvas(512, 512);
  const [wdB, wdBctx] = makeCanvas(512, 512);
  const wdRand = seededRand(888);
  const plankCount = 8;
  const plankH = 512 / plankCount;
  for (let p = 0; p < plankCount; p++) {
    const py = p * plankH;
    const shade = Math.floor(wdRand() * 28);
    wdCtx.fillStyle = `rgb(${112 + shade}, ${78 + Math.floor(shade * 0.7)}, ${50 + Math.floor(shade * 0.5)})`;
    wdCtx.fillRect(0, py, 512, plankH - 3);
    wdBctx.fillStyle = `rgb(${120 + shade}, ${120 + shade}, ${120 + shade})`;
    wdBctx.fillRect(0, py, 512, plankH - 3);
    // Plank gap shadow
    wdCtx.fillStyle = '#24170f';
    wdCtx.fillRect(0, py + plankH - 3, 512, 3);
    wdBctx.fillStyle = '#202020';
    wdBctx.fillRect(0, py + plankH - 3, 512, 3);
    // Wood grain streaks
    for (let g = 0; g < 22; g++) {
      const gy = py + wdRand() * (plankH - 6);
      wdCtx.fillStyle = wdRand() > 0.5 ? 'rgba(62, 38, 22, 0.25)' : 'rgba(176, 138, 96, 0.16)';
      wdCtx.fillRect(0, gy, 512, 1 + wdRand() * 2);
      wdBctx.fillStyle = 'rgba(70,70,70,0.22)';
      wdBctx.fillRect(0, gy, 512, 1.5);
    }
    // Rusted nail heads near ends
    for (const nx of [18, 256, 494]) {
      wdCtx.fillStyle = '#361f14';
      wdCtx.fillRect(nx, py + 12, 4, 4);
      wdCtx.fillRect(nx, py + plankH - 18, 4, 4);
    }
  }
  const woodPlankColor = track(finishTexture(wdC, true, aniso, 1, 1));
  const woodPlankBump = track(finishTexture(wdB, false, aniso, 1, 1));

  return {
    roadColor,
    roadBump,
    roadNormal,
    roadRoughness,
    roadAo,
    sandColor,
    sandBump,
    sandNormal,
    sandRoughness,
    sandAo,
    carArmorColor,
    carArmorBump,
    carArmorNormal,
    carArmorRoughness,
    carRustPlateColor,
    carRustNormal,
    corrugatedColor,
    corrugatedBump,
    corrugatedNormal,
    containerRedColor,
    containerOchreColor,
    containerSlateColor,
    concreteColor,
    concreteBump,
    concreteNormal,
    tireTreadColor,
    tireTreadBump,
    rampColor,
    barrelColor,
    rockStrataColor,
    rockStrataBump,
    woodPlankColor,
    woodPlankBump,
    shadowDisc,
    dustSprite,
    flameSprite,
    gantrySign,
    sunGlow,
    dispose: () => {
      textures.forEach((t) => t.dispose());
    },
  };
}
