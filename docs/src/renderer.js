// Bright 3D overhead renderer with 3 custom procedural arenas: Sokak, Halisaha, Orman (Three.js)
import * as THREE from '../vendor/three.module.js?v=20261226_sokaknet';
import {
  ACTION_COLORS,
  DEFAULT_ARENA,
  PHYSICS,
  TEAM_COLORS,
  getMaxRangeForAction,
  sanitizeArenaId,
} from './constants.js?v=20261226_sokaknet';
import { clamp, evalGkArc, sample3DTrajectory } from './math.js?v=20261226_sokaknet';
import { t } from './i18n.js?v=20261226_sokaknet';
import {
  DEFAULT_TEAM_KITS,
  TEAM_KITS,
  appearanceKey,
  buildToyCharacterMesh,
  pickGkKit,
  sanitizeKitId,
} from './kits.js?v=20261226_sokaknet';

function createSeededRng(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function drawVectorFootball(ctx, cx, cy, r, lineColor = '#1e2430', fillColor = '#ffffff') {
  ctx.save();
  ctx.fillStyle = fillColor;
  ctx.strokeStyle = lineColor;
  ctx.lineWidth = Math.max(2, r * 0.09);
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Center pentagon
  ctx.fillStyle = lineColor;
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / 5;
    const x = cx + Math.cos(a) * r * 0.38;
    const y = cy + Math.sin(a) * r * 0.38;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();

  // Radial seams + edge patches clipped inside ball circle
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.96, 0, Math.PI * 2);
  ctx.clip();
  ctx.lineWidth = Math.max(1.5, r * 0.07);
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / 5;
    const x1 = cx + Math.cos(a) * r * 0.35;
    const y1 = cy + Math.sin(a) * r * 0.35;
    const x2 = cx + Math.cos(a) * r * 0.88;
    const y2 = cy + Math.sin(a) * r * 0.88;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    // Outer partial pentagon cap
    const px = cx + Math.cos(a) * r * 0.94;
    const py = cy + Math.sin(a) * r * 0.94;
    ctx.beginPath();
    ctx.arc(px, py, r * 0.25, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  ctx.restore();
}

function drawRegulationMarkings(ctx, w, h, pitch, { stroke = 'rgba(255,255,255,0.92)', inset = 6, lineWidthScale = 0.007, weathered = false } = {}) {
  const px = (x) => inset + ((x + pitch.halfL) / (pitch.halfL * 2)) * (w - inset * 2);
  const pz = (z) => inset + ((z + pitch.halfW) / (pitch.halfW * 2)) * (h - inset * 2);
  const sx = (w - inset * 2) / (pitch.halfL * 2);
  const sz = (h - inset * 2) / (pitch.halfW * 2);
  const lw = Math.max(4, w * lineWidthScale);

  ctx.save();
  ctx.strokeStyle = stroke;
  ctx.fillStyle = stroke;
  ctx.lineWidth = lw;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Outer perimeter line flush at court boundary
  ctx.strokeRect(inset, inset, w - inset * 2, h - inset * 2);

  // Halfway line
  ctx.beginPath();
  ctx.moveTo(px(0), inset);
  ctx.lineTo(px(0), h - inset);
  ctx.stroke();

  // Center circle & spot
  ctx.beginPath();
  ctx.ellipse(px(0), pz(0), pitch.centerRadius * sx, pitch.centerRadius * sz, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(px(0), pz(0), Math.max(5, lw * 1.15), 0, Math.PI * 2);
  ctx.fill();

  // Penalty boxes, inner 6-yard goal boxes, penalty spots & arcs
  const pLen = pitch.penaltyL;
  const pHalfW = pitch.penaltyW;
  const gBoxL = pLen * 0.36;
  const gBoxW = Math.min(pHalfW - 0.6, pitch.goalHalfW + 0.45);
  const spotX = pitch.halfL - pLen * 0.68;
  const arcR = pitch.centerRadius * 0.66;

  // Left penalty box & 6-yard box
  ctx.strokeRect(inset, pz(-pHalfW), pLen * sx, pHalfW * 2 * sz);
  ctx.strokeRect(inset, pz(-gBoxW), gBoxL * sx, gBoxW * 2 * sz);
  ctx.beginPath();
  ctx.arc(px(-spotX), pz(0), Math.max(4.5, lw * 0.9), 0, Math.PI * 2);
  ctx.fill();

  // Left penalty arc (clipped outside left box line)
  ctx.save();
  ctx.beginPath();
  ctx.rect(px(-pitch.halfL + pLen), 0, w, h);
  ctx.clip();
  ctx.beginPath();
  ctx.ellipse(px(-spotX), pz(0), arcR * sx, arcR * sz, 0, -Math.PI * 0.5, Math.PI * 0.5);
  ctx.stroke();
  ctx.restore();

  // Right penalty box & 6-yard box
  ctx.strokeRect(px(pitch.halfL - pLen), pz(-pHalfW), pLen * sx, pHalfW * 2 * sz);
  ctx.strokeRect(px(pitch.halfL - gBoxL), pz(-gBoxW), gBoxL * sx, gBoxW * 2 * sz);
  ctx.beginPath();
  ctx.arc(px(spotX), pz(0), Math.max(4.5, lw * 0.9), 0, Math.PI * 2);
  ctx.fill();

  // Right penalty arc (clipped outside right box line)
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, px(pitch.halfL - pLen), h);
  ctx.clip();
  ctx.beginPath();
  ctx.ellipse(px(spotX), pz(0), arcR * sx, arcR * sz, 0, Math.PI * 0.5, Math.PI * 1.5);
  ctx.stroke();
  ctx.restore();

  // Corner arcs
  const cr = 1.25 * sx;
  ctx.beginPath();
  ctx.arc(inset, inset, cr, 0, Math.PI * 0.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(w - inset, inset, cr, Math.PI * 0.5, Math.PI);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(w - inset, h - inset, cr, Math.PI, Math.PI * 1.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(inset, h - inset, cr, Math.PI * 1.5, Math.PI * 2);
  ctx.stroke();

  if (weathered) {
    const rng = createSeededRng(5521);
    ctx.fillStyle = 'rgba(84,89,96,0.16)';
    for (let i = 0; i < 65; i++) {
      ctx.beginPath();
      ctx.arc(rng() * w, rng() * h, 6 + rng() * 14, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function createAsphaltCourtTexture(pitch) {
  const w = 1024;
  const h = Math.round(1024 * (pitch.halfW / pitch.halfL));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const rng = createSeededRng(4207);

  // Rich slate-grey urban asphalt court matching golden-hour concept art
  ctx.fillStyle = '#5c6066';
  ctx.fillRect(0, 0, w, h);

  // Subtle sun-warmed tonal variation patches
  for (let i = 0; i < 48; i++) {
    const px = rng() * w;
    const py = rng() * h;
    const rad = 55 + rng() * 145;
    const shade = rng() > 0.45 ? 'rgba(130,132,135,0.16)' : 'rgba(54,57,62,0.19)';
    const g = ctx.createRadialGradient(px, py, 6, px, py, rad);
    g.addColorStop(0, shade);
    g.addColorStop(1, 'rgba(92,96,102,0)');
    ctx.fillStyle = g;
    ctx.fillRect(px - rad, py - rad, rad * 2, rad * 2);
  }

  // Fine mineral aggregate speckles
  for (let i = 0; i < 6500; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const sz = 1 + rng() * 2.0;
    const bright = Math.floor(66 + rng() * 58);
    ctx.fillStyle = `rgba(${bright},${bright + 1},${bright + 3},0.34)`;
    ctx.fillRect(x, y, sz, sz);
  }

  // Subtle weathered hairline cracks
  ctx.strokeStyle = 'rgba(42,45,50,0.44)';
  ctx.lineWidth = 1.6;
  for (let c = 0; c < 11; c++) {
    let cx = rng() * w;
    let cy = rng() * h;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let s = 0; s < 5; s++) {
      cx += (rng() - 0.5) * 65;
      cy += (rng() - 0.5) * 45;
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }

  // Crisp painted slightly weathered white court markings
  drawRegulationMarkings(ctx, w, h, pitch, {
    stroke: 'rgba(244,244,242,0.88)',
    inset: 10,
    lineWidthScale: 0.0072,
    weathered: true,
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createHalisahaTurfTexture(pitch) {
  const w = 1024;
  const h = Math.round(1024 * (pitch.halfW / pitch.halfL));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const rng = createSeededRng(2027);

  // Vibrant alternating vertical emerald-green astro-turf stripes matching Halısaha concept art
  const stripeCount = 14;
  const stripeW = w / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#49ad52' : '#3d9946';
    ctx.fillRect(i * stripeW, 0, stripeW + 1, h);
  }

  // Subtle artificial turf blade grain
  for (let i = 0; i < 4200; i++) {
    const x = rng() * w;
    const y = rng() * h;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(130,224,118,0.16)' : 'rgba(26,78,34,0.16)';
    ctx.fillRect(x, y, 2, 2.5);
  }

  // Warm floodlit center glow vignette
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.48, h * 0.14, w * 0.5, h * 0.5, w * 0.62);
  grad.addColorStop(0, 'rgba(255,250,210,0.13)');
  grad.addColorStop(1, 'rgba(16,44,24,0.18)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Crisp regulation white pitch lines flush near perimeter fences
  drawRegulationMarkings(ctx, w, h, pitch, {
    stroke: 'rgba(248,252,248,0.93)',
    inset: 8,
    lineWidthScale: 0.0072,
    weathered: false,
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createSkyDomeTexture(arenaId) {
  const w = 512;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, h);

  if (arenaId === 'halisaha') {
    g.addColorStop(0.0, '#131d3a');
    g.addColorStop(0.32, '#23325b');
    g.addColorStop(0.52, '#434b78');
    g.addColorStop(0.62, '#2b3847');
    g.addColorStop(1.0, '#1d2b22');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Subtle faint stars in the upper twilight hemisphere
    const rng = createSeededRng(8801);
    for (let i = 0; i < 110; i++) {
      const sx = rng() * w;
      const sy = rng() * h * 0.44;
      const sr = 0.6 + rng() * 1.1;
      const alpha = 0.25 + rng() * 0.55;
      ctx.fillStyle = `rgba(235,242,255,${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (arenaId === 'sokak') {
    g.addColorStop(0.0, '#b9697b');
    g.addColorStop(0.28, '#e38f73');
    g.addColorStop(0.49, '#ffcf8f');
    g.addColorStop(0.58, '#f0b882');
    g.addColorStop(0.68, '#b58d78');
    g.addColorStop(1.0, '#5a4e4b');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Soft glowing golden sunset sun bloom
    const sunG = ctx.createRadialGradient(w * 0.68, h * 0.46, 6, w * 0.68, h * 0.46, 95);
    sunG.addColorStop(0.0, 'rgba(255,246,204,0.85)');
    sunG.addColorStop(0.32, 'rgba(255,214,148,0.42)');
    sunG.addColorStop(1.0, 'rgba(255,190,120,0)');
    ctx.fillStyle = sunG;
    ctx.fillRect(0, 0, w, h);
  } else if (arenaId === 'orman') {
    g.addColorStop(0.0, '#5fb8ff');
    g.addColorStop(0.32, '#9bd8ff');
    g.addColorStop(0.51, '#e8f5e6');
    g.addColorStop(0.62, '#a8cba6');
    g.addColorStop(1.0, '#568c44');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Soft bright sun haze near upper horizon
    const sunG = ctx.createRadialGradient(w * 0.56, h * 0.42, 10, w * 0.56, h * 0.42, 110);
    sunG.addColorStop(0.0, 'rgba(255,252,232,0.75)');
    sunG.addColorStop(0.45, 'rgba(255,250,220,0.28)');
    sunG.addColorStop(1.0, 'rgba(255,250,220,0)');
    ctx.fillStyle = sunG;
    ctx.fillRect(0, 0, w, h);
  } else {
    // Evening floodlit stadium twilight sky dome (Gerçekçi Mod)
    g.addColorStop(0.0, '#121d3b');
    g.addColorStop(0.3, '#223564');
    g.addColorStop(0.52, '#415284');
    g.addColorStop(0.64, '#27344d');
    g.addColorStop(1.0, '#192232');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    const rng = createSeededRng(6412);
    for (let i = 0; i < 105; i++) {
      const sx = rng() * w;
      const sy = rng() * h * 0.42;
      const sr = 0.6 + rng() * 1.1;
      const alpha = 0.25 + rng() * 0.55;
      ctx.fillStyle = `rgba(235,242,255,${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPlanBallBannerTexture(variant = 'dark') {
  const w = 512;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const isDark = variant === 'dark';

  ctx.fillStyle = isDark ? '#202632' : '#f1f3f6';
  ctx.fillRect(0, 0, w, h);

  // Subtle matte vinyl sheen
  const vg = ctx.createLinearGradient(0, 0, 0, h);
  vg.addColorStop(0, isDark ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.4)');
  vg.addColorStop(1, isDark ? 'rgba(0,0,0,0.22)' : 'rgba(0,0,0,0.08)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, w, h);

  // Subtle inset border
  ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.16)' : 'rgba(30,36,48,0.16)';
  ctx.lineWidth = 6;
  ctx.strokeRect(12, 12, w - 24, h - 24);

  // Metal grommet rings at all 4 corners
  for (const [gx, gy] of [[24, 24], [w - 24, 24], [24, h - 24], [w - 24, h - 24]]) {
    ctx.fillStyle = '#9aa4b2';
    ctx.beginPath();
    ctx.arc(gx, gy, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = isDark ? '#121822' : '#4a5568';
    ctx.beginPath();
    ctx.arc(gx, gy, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crisp football icon above bold PlanBall wordmark
  drawVectorFootball(
    ctx,
    w * 0.5,
    h * 0.36,
    46,
    isDark ? '#181e28' : '#1f2530',
    isDark ? '#f8fafc' : '#ffffff'
  );
  ctx.fillStyle = isDark ? '#f8fafc' : '#1e2430';
  ctx.font = '800 72px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PlanBall', w * 0.5, h * 0.75);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createPlanBallBoardTexture(variant = 'blue') {
  const w = 512;
  const h = 160;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  const palettes = {
    blue: ['#3b74e6', '#214fb5'],
    orange: ['#e06247', '#b83c2f'],
    teal: ['#38a29f', '#217574'],
  };
  const [cTop, cBot] = palettes[variant] || palettes.blue;
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, cTop);
  g.addColorStop(1, cBot);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Clean subtle white border framing each panel
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, w - 10, h - 10);

  // Crisp football emblem on the left + bold white PlanBall text
  drawVectorFootball(ctx, 84, h * 0.5, 42, cBot, '#ffffff');
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 84px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('PlanBall', 148, h * 0.53);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createGraffitiWallTexture() {
  const w = 1024;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const rng = createSeededRng(3097);

  // Warm weathered concrete base
  ctx.fillStyle = '#bcb7af';
  ctx.fillRect(0, 0, w, h);

  // Subtle concrete panel joints & vertical streaks
  for (let i = 0; i < 40; i++) {
    const px = rng() * w;
    const py = rng() * h;
    const rad = 35 + rng() * 90;
    const g = ctx.createRadialGradient(px, py, 4, px, py, rad);
    g.addColorStop(0, rng() > 0.5 ? 'rgba(218,214,206,0.25)' : 'rgba(92,88,84,0.2)');
    g.addColorStop(1, 'rgba(188,183,175,0)');
    ctx.fillStyle = g;
    ctx.fillRect(px - rad, py - rad, rad * 2, rad * 2);
  }
  ctx.fillStyle = 'rgba(72,68,66,0.18)';
  for (let x = 256; x < w; x += 256) {
    ctx.fillRect(x - 2, 0, 4, h);
  }

  // Stylized geometric street-art graffiti clusters (zero text/letters)
  const drawShardCluster = (cx, palette) => {
    for (let s = 0; s < 10; s++) {
      ctx.save();
      const ox = cx + (rng() - 0.5) * 190;
      const oy = h * (0.3 + rng() * 0.45);
      const pts = 4 + Math.floor(rng() * 3);
      ctx.beginPath();
      for (let p = 0; p < pts; p++) {
        const ang = (p / pts) * Math.PI * 2 + rng() * 0.4;
        const rx = 28 + rng() * 52;
        const ry = 20 + rng() * 38;
        const px = ox + Math.cos(ang) * rx;
        const py = oy + Math.sin(ang) * ry;
        if (p === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = palette[s % palette.length];
      ctx.fill();
      ctx.strokeStyle = '#252932';
      ctx.lineWidth = 6;
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
    }
    // Spray dot accents
    for (let d = 0; d < 12; d++) {
      ctx.fillStyle = palette[d % palette.length];
      ctx.beginPath();
      ctx.arc(cx + (rng() - 0.5) * 230, h * (0.25 + rng() * 0.55), 4 + rng() * 7, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  drawShardCluster(215, ['#38bdf8', '#fb923c', '#facc15', '#f472b6', '#4ade80']);
  drawShardCluster(565, ['#f43f5e', '#f59e0b', '#2dd4bf', '#a78bfa', '#fde047']);
  drawShardCluster(865, ['#fb7185', '#34d399', '#60a5fa', '#fbbf24', '#c084fc']);

  // Top coping ledge shadow & lower dirt splash band
  const topS = ctx.createLinearGradient(0, 0, 0, 38);
  topS.addColorStop(0, 'rgba(60,56,52,0.42)');
  topS.addColorStop(1, 'rgba(60,56,52,0)');
  ctx.fillStyle = topS;
  ctx.fillRect(0, 0, w, 38);

  const botS = ctx.createLinearGradient(0, h - 38, 0, h);
  botS.addColorStop(0, 'rgba(54,50,48,0)');
  botS.addColorStop(1, 'rgba(54,50,48,0.46)');
  ctx.fillStyle = botS;
  ctx.fillRect(0, h - 38, w, 38);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createChainLinkTexture(strokeColor = 'rgba(205,214,224,0.88)', lineW = 3.8) {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = lineW;
  const step = 32;
  for (let i = -size; i <= size * 2; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(i, size);
    ctx.lineTo(i + size, 0);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createAwningTexture(stripeA = '#2c8a4b', stripeB = '#f5f7f5') {
  const w = 256;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const count = 8;
  const sw = w / count;
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = i % 2 === 0 ? stripeA : stripeB;
    ctx.fillRect(i * sw, 0, sw + 1, h);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBuildingFacadeTexture(wallHex = '#e7cfa8', trimHex = '#c9ae84', seed = 101) {
  const w = 256;
  const h = 384;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const rng = createSeededRng(seed);

  ctx.fillStyle = wallHex;
  ctx.fillRect(0, 0, w, h);

  // Subtle horizontal floor stringcourses
  ctx.fillStyle = trimHex;
  for (const fy of [96, 192, 288]) {
    ctx.fillRect(0, fy, w, 6);
  }

  // Ground-floor base plinth
  ctx.fillStyle = 'rgba(65,55,48,0.18)';
  ctx.fillRect(0, h - 22, w, 22);

  // Windows across 3 upper stories + ground row
  const cols = 3;
  const rows = 4;
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const wx = 26 + col * 78;
      const wy = 24 + r * 92;
      const ww = 46;
      const wh = r === rows - 1 && col === 1 ? 68 : 54;
      const isDoor = r === rows - 1 && col === 1;

      if (isDoor) {
        ctx.fillStyle = '#5c4132';
        ctx.fillRect(wx - 2, wy, ww + 4, wh);
        ctx.fillStyle = '#f2c879';
        ctx.fillRect(wx + 6, wy + 8, ww - 12, 20);
        continue;
      }

      // Window frame & sill
      ctx.fillStyle = '#ece6de';
      ctx.fillRect(wx - 4, wy - 3, ww + 8, wh + 6);
      ctx.fillStyle = trimHex;
      ctx.fillRect(wx - 7, wy + wh + 2, ww + 14, 7);

      // Cozy mix of warm golden lit evening windows & dark dusk glass
      const lit = rng() > 0.36;
      if (lit) {
        const wg = ctx.createLinearGradient(0, wy, 0, wy + wh);
        wg.addColorStop(0, '#ffe49e');
        wg.addColorStop(1, '#f5b864');
        ctx.fillStyle = wg;
      } else {
        ctx.fillStyle = '#474f60';
      }
      ctx.fillRect(wx, wy, ww, wh);

      // Mullion cross
      ctx.fillStyle = '#dfd8cf';
      ctx.fillRect(wx + ww * 0.5 - 2, wy, 4, wh);
      ctx.fillRect(wx, wy + wh * 0.48 - 2, ww, 4);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createContactShadowTexture() {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(s / 2, s / 2, 4, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(12,18,24,0.44)');
  g.addColorStop(0.58, 'rgba(12,18,24,0.2)');
  g.addColorStop(1, 'rgba(12,18,24,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  return new THREE.CanvasTexture(c);
}

function createPureMeadowGrassTexture(pitch) {
  const w = 1024;
  const h = Math.round(1024 * (pitch.halfW / pitch.halfL));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const rng = createSeededRng(7331);

  // Pure uniform sunlit natural meadow grass — STRICTLY NO mowed stripes, NO white lines, NO dirt circles!
  ctx.fillStyle = '#73ab42';
  ctx.fillRect(0, 0, w, h);

  // Soft sunlit organic grass tonal variation across the clearing
  const sunGrad = ctx.createRadialGradient(w * 0.48, h * 0.46, h * 0.08, w * 0.5, h * 0.5, w * 0.68);
  sunGrad.addColorStop(0.0, 'rgba(154,204,76,0.28)');
  sunGrad.addColorStop(0.65, 'rgba(115,171,66,0.08)');
  sunGrad.addColorStop(1.0, 'rgba(58,108,38,0.22)');
  ctx.fillStyle = sunGrad;
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 64; i++) {
    const px = rng() * w;
    const py = rng() * h;
    const rad = 45 + rng() * 125;
    const g = ctx.createRadialGradient(px, py, 6, px, py, rad);
    const tone = rng() > 0.48 ? 'rgba(148,196,76,0.18)' : 'rgba(72,126,44,0.18)';
    g.addColorStop(0, tone);
    g.addColorStop(1, 'rgba(115,171,66,0)');
    ctx.fillStyle = g;
    ctx.fillRect(px - rad, py - rad, rad * 2, rad * 2);
  }

  // Fine natural grass blade speckles
  for (let i = 0; i < 5200; i++) {
    const x = rng() * w;
    const y = rng() * h;
    ctx.fillStyle = rng() > 0.46 ? 'rgba(164,214,88,0.24)' : 'rgba(56,102,36,0.22)';
    ctx.fillRect(x, y, 1.8, 3.2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createWoodBarkTexture() {
  const w = 256;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const rng = createSeededRng(4117);

  ctx.fillStyle = '#8b5e36';
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 95; i++) {
    const x = rng() * w;
    const ww = 3 + rng() * 9;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(162,118,74,0.3)' : 'rgba(76,46,24,0.34)';
    ctx.fillRect(x, 0, ww, h);
  }
  for (let k = 0; k < 12; k++) {
    ctx.fillStyle = 'rgba(64,38,20,0.4)';
    ctx.beginPath();
    ctx.ellipse(rng() * w, rng() * h, 7 + rng() * 10, 3 + rng() * 5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHempNetTexture() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(226,204,168,0.88)';
  ctx.lineWidth = 4.2;
  const step = 32;
  for (let i = -size; i <= size * 2; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i, size);
    ctx.lineTo(i + size, 0);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPlanBallRusticBoardTexture(variant = 'green') {
  const w = 512;
  const h = 160;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const rng = createSeededRng(variant === 'green' ? 5011 : 5029);

  // Outer warm rustic timber frame
  ctx.fillStyle = '#8b5e36';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#5c3c20';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, w - 8, h - 8);

  if (variant === 'green') {
    ctx.fillStyle = '#336c42';
    ctx.fillRect(18, 18, w - 36, h - 36);
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 3;
    ctx.strokeRect(20, 20, w - 40, h - 40);
  } else {
    ctx.fillStyle = '#9e7045';
    ctx.fillRect(18, 18, w - 36, h - 36);
    for (let y = 26; y < h - 22; y += 22) {
      ctx.fillStyle = rng() > 0.5 ? 'rgba(130,86,48,0.25)' : 'rgba(190,146,98,0.2)';
      ctx.fillRect(18, y, w - 36, 9);
    }
  }

  drawVectorFootball(ctx, 88, h * 0.5, 40, variant === 'green' ? '#234a2e' : '#5e3f23', '#ffffff');
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 80px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('PlanBall', 148, h * 0.53);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createPlanBallStadiumBoardTexture() {
  const w = 512;
  const h = 144;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#2c333f');
  g.addColorStop(1, '#1a1f28');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(0, 0, w, 5);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(0, h - 5, w, 5);

  drawVectorFootball(ctx, 90, h * 0.5, 36, '#1a1f28', '#f8fafc');
  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 76px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('PlanBall', 148, h * 0.53);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createDashTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 16;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 64, 16);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 40, 16);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(6, 1);
  return tex;
}

function createNetTexture() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(255,255,255,0.78)';
  ctx.lineWidth = 4;
  const step = 32;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFootballTexture() {
  const w = 512;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fcfdff';
  ctx.fillRect(0, 0, w, h);

  // Playful bold pentagon-like spots for classic unmistakable football look
  ctx.fillStyle = '#1b2434';
  const spots = [
    [0.12, 0.25], [0.38, 0.25], [0.64, 0.25], [0.89, 0.25],
    [0.25, 0.5], [0.51, 0.5], [0.77, 0.5], [0.0, 0.5], [1.0, 0.5],
    [0.12, 0.75], [0.38, 0.75], [0.64, 0.75], [0.89, 0.75],
    [0.5, 0.04], [0.5, 0.96],
  ];
  const drawPoly = (cx, cy, r, sides) => {
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2 - Math.PI / 2;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
  };
  spots.forEach(([ux, uy]) => drawPoly(ux * w, uy * h, 26, 5));

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createToyShadowTexture() {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(s / 2, s / 2, 4, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(15,45,25,0.42)');
  g.addColorStop(0.65, 'rgba(15,45,25,0.18)');
  g.addColorStop(1, 'rgba(15,45,25,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  return new THREE.CanvasTexture(c);
}

export class GameRenderer {
  constructor(canvas, labelLayer) {
    this.canvas = canvas;
    this.labelLayer = labelLayer;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    // Real-time shadow maps permanently disabled for locked high FPS
    this.renderer.shadowMap.enabled = false;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this._envCache = new Map();
    this.skyDomeTextures = {
      sokak: createSkyDomeTexture('sokak'),
      halisaha: createSkyDomeTexture('halisaha'),
      orman: createSkyDomeTexture('orman'),
      gercekci: createSkyDomeTexture('gercekci'),
    };
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#c88b76');
    this.scene.fog = new THREE.Fog('#e3a684', 92, 245);

    // Tight near/far planes preserve maximum WebGL depth-buffer precision while framing skyDome cleanly
    this.camera = new THREE.PerspectiveCamera(42, 16 / 9, 1.0, 320);
    this.baseCamPos = new THREE.Vector3(0, 26, 23);
    this.baseCamTarget = new THREE.Vector3(0, 0, 1.0);
    this.shakeAmount = 0;
    this.isMatchMode = false;
    this.rightGutterPx = 0;
    this.bottomGutterPx = 0;

    this.currentArena = DEFAULT_ARENA;
    this.shadowTex = createToyShadowTexture();
    this.contactShadowTex = this._getCached('contactShadowTex', () => createContactShadowTexture());
    this.netTex = createNetTexture();
    this.ballTex = createFootballTexture();
    this.darkWireTex = this._getCached('darkWireTex', () => createChainLinkTexture('rgba(46,96,66,0.92)', 3.8));
    this.galvWireTex = this._getCached('galvWireTex', () => createChainLinkTexture('rgba(202,210,220,0.88)', 3.8));
    this.ftsDashTex = createDashTexture();

    // Persistent procedural gradient sky dome (zero fog, zero depthWrite)
    this.skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(190, 24, 16),
      new THREE.MeshBasicMaterial({
        map: this.skyDomeTextures.sokak,
        side: THREE.BackSide,
        fog: false,
        depthWrite: false,
      })
    );
    this.scene.add(this.skyDome);

    this.pitchGroup = new THREE.Group();
    this.scene.add(this.pitchGroup);
    this.environmentGroup = new THREE.Group();
    this.scene.add(this.environmentGroup);
    this.playersGroup = new THREE.Group();
    this.scene.add(this.playersGroup);
    this.arrowsGroup = new THREE.Group();
    this.scene.add(this.arrowsGroup);
    this.fxGroup = new THREE.Group();
    this.scene.add(this.fxGroup);
    this.cloudsGroup = new THREE.Group();
    this.scene.add(this.cloudsGroup);

    this.playerMeshes = new Map();
    this.labelEls = new Map();
    this.crowdPegs = [];
    this.particles = [];
    this.currentPitchKey = null;
    this._particleSphereGeo = new THREE.SphereGeometry(0.16, 6, 6);
    this._particleConfettiGeo = new THREE.BoxGeometry(0.24, 0.08, 0.18);
    this._particleMatCache = new Map();

    this._setupLights();
    this._setupClouds();
    this._setupBall();
    this._setupSelectionRings();
    this._setupBallTrail();
    this._initArrowPool(10);

    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.raycaster = new THREE.Raycaster();
    this.prevBallPos = new THREE.Vector3(0, PHYSICS.BALL_RADIUS, 0);
    this._tmpUp = new THREE.Vector3(0, 1, 0);
    this._tmpDir = new THREE.Vector3();
    this._tmpNdc = new THREE.Vector2();
    this._tmpHit = new THREE.Vector3();
    this._tmpProj = new THREE.Vector3();
    this._tmpCamDir = new THREE.Vector3();
    this._tmpToTarget = new THREE.Vector3();

    this.time = 0;
    this._onViewportChange = () => this.handleResize();
    this.handleResize();
    window.addEventListener('resize', this._onViewportChange);
    window.addEventListener('orientationchange', this._onViewportChange);
    document.addEventListener('fullscreenchange', this._onViewportChange);
    document.addEventListener('webkitfullscreenchange', this._onViewportChange);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', this._onViewportChange);
      window.visualViewport.addEventListener('scroll', this._onViewportChange);
    }
  }

  _getViewportSize() {
    const rect = this.canvas ? this.canvas.getBoundingClientRect() : null;
    const vv = window.visualViewport;
    const w = Math.max(1, Math.round((rect && rect.width) || (vv && vv.width) || window.innerWidth || 1));
    const h = Math.max(1, Math.round((rect && rect.height) || (vv && vv.height) || window.innerHeight || 1));
    return { w, h };
  }

  _isCompactLandscape(w, h) {
    return h <= 520 && w / h >= 1.35;
  }

  _setupLights() {
    const hemi = new THREE.HemisphereLight('#eefaff', '#48a84f', 0.95);
    this.hemiLight = hemi;
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight('#fff8e6', 1.45);
    sun.position.set(16, 36, 22);
    this.sunLight = sun;
    this.scene.add(sun);

    // Subtle cool rim fill light from opposite side for chunky toy highlights
    const rim = new THREE.DirectionalLight('#a8dcff', 0.42);
    this.rimLight = rim;
    rim.position.set(-20, 16, -18);
    this.scene.add(rim);
  }

  _getCached(key, factory) {
    if (!this._envCache.has(key)) {
      this._envCache.set(key, factory());
    }
    return this._envCache.get(key);
  }

  _disposeGroup(group) {
    group.traverse((obj) => {
      if (obj.geometry && !obj.userData?.sharedGeo) {
        obj.geometry.dispose();
      }
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          if (mat && !mat.userData?.sharedMat) {
            // Dispose transient cloned textures marked disposable, never cached ones
            if (mat.map && mat.map.userData?.disposeWithMat) {
              mat.map.dispose();
            }
            mat.dispose();
          }
        }
      }
    });
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
  }

  _applyArenaAtmosphere(arenaId) {
    const tex = this.skyDomeTextures[arenaId] || this.skyDomeTextures.sokak;
    if (this.skyDome && this.skyDome.material) {
      this.skyDome.material.map = tex;
      this.skyDome.material.needsUpdate = true;
    }
    const pageBg =
      arenaId === 'halisaha' ? '#1c2640' : arenaId === 'orman' ? '#589445' : arenaId === 'gercekci' ? '#1c2740' : '#b8826c';
    this.scene.background.set(pageBg);
    document.documentElement.style.backgroundColor = pageBg;
    document.body.style.backgroundColor = pageBg;

    if (arenaId === 'halisaha') {
      this.scene.fog.color.set('#263052');
      this.scene.fog.near = 92;
      this.scene.fog.far = 235;
      this.hemiLight.color.set('#8ca8e8');
      this.hemiLight.groundColor.set('#1f3b28');
      this.hemiLight.intensity = 0.8;
      this.sunLight.color.set('#fff4da');
      this.sunLight.position.set(10, 34, 16);
      this.sunLight.intensity = 1.66;
      this.rimLight.color.set('#7ab4ff');
      this.rimLight.position.set(-22, 18, -18);
      this.rimLight.intensity = 0.56;
      this.renderer.toneMappingExposure = 1.12;
      this.cloudsGroup.visible = false;
    } else if (arenaId === 'orman') {
      this.scene.fog.color.set('#cde6da');
      this.scene.fog.near = 95;
      this.scene.fog.far = 250;
      this.hemiLight.color.set('#f2fcff');
      this.hemiLight.groundColor.set('#4f8f3b');
      this.hemiLight.intensity = 0.98;
      this.sunLight.color.set('#fff6dc');
      this.sunLight.position.set(18, 34, 16);
      this.sunLight.intensity = 1.54;
      this.rimLight.color.set('#c4f0cc');
      this.rimLight.position.set(-22, 16, -18);
      this.rimLight.intensity = 0.42;
      this.renderer.toneMappingExposure = 1.06;
      this.cloudsGroup.visible = true;
    } else if (arenaId === 'gercekci') {
      // Deep twilight indigo-blue evening floodlit stadium
      this.scene.fog.color.set('#243458');
      this.scene.fog.near = 105;
      this.scene.fog.far = 275;
      this.hemiLight.color.set('#92b2f0');
      this.hemiLight.groundColor.set('#203a2a');
      this.hemiLight.intensity = 0.82;
      this.sunLight.color.set('#fff5de');
      this.sunLight.position.set(12, 38, 18);
      this.sunLight.intensity = 1.66;
      this.rimLight.color.set('#7ab6ff');
      this.rimLight.position.set(-24, 22, -20);
      this.rimLight.intensity = 0.55;
      this.renderer.toneMappingExposure = 1.12;
      this.cloudsGroup.visible = false;
    } else {
      // Sokak — warm golden-hour sunset urban street court
      this.scene.fog.color.set('#e3a684');
      this.scene.fog.near = 92;
      this.scene.fog.far = 240;
      this.hemiLight.color.set('#ffe2c6');
      this.hemiLight.groundColor.set('#634d44');
      this.hemiLight.intensity = 0.96;
      this.sunLight.color.set('#ffd498');
      this.sunLight.position.set(26, 22, -16);
      this.sunLight.intensity = 1.56;
      this.rimLight.color.set('#c8a2d8');
      this.rimLight.position.set(-22, 16, 18);
      this.rimLight.intensity = 0.48;
      this.renderer.toneMappingExposure = 1.08;
      this.cloudsGroup.visible = false;
    }
  }

  _setupClouds() {
    const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0.0 });
    for (let i = 0; i < 8; i++) {
      const g = new THREE.Group();
      const puffs = 3 + (i % 2);
      for (let j = 0; j < puffs; j++) {
        const s = 1.6 + Math.random() * 1.4;
        const m = new THREE.Mesh(new THREE.SphereGeometry(s, 10, 8), cloudMat);
        m.position.set((j - 1) * 1.9, Math.random() * 0.6, (Math.random() - 0.5) * 0.9);
        m.scale.set(1.2, 0.65, 0.9);
        g.add(m);
      }
      g.position.set(-42 + i * 13, 14 + Math.random() * 6, -32 - Math.random() * 14);
      g.userData.speed = 0.6 + Math.random() * 0.8;
      this.cloudsGroup.add(g);
    }
  }

  _setupBall() {
    this.ballGroup = new THREE.Group();
    const ballMat = new THREE.MeshStandardMaterial({
      map: this.ballTex,
      roughness: 0.28,
      metalness: 0.05,
    });
    this.ballMesh = new THREE.Mesh(new THREE.SphereGeometry(PHYSICS.BALL_RADIUS, 24, 18), ballMat);
    this.ballGroup.add(this.ballMesh);
    this.scene.add(this.ballGroup);

    // Lightweight static unlit ground contact disc under the ball (zero shadow map cost)
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.shadowTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.ballShadow = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3), shadowMat);
    this.ballShadow.rotation.x = -Math.PI / 2;
    this.ballShadow.position.y = 0.036;
    this.scene.add(this.ballShadow);
  }

  _setupSelectionRings() {
    // Active human player halo
    const ringGeo = new THREE.RingGeometry(0.84, 1.06, 32);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    this.humanHalo = new THREE.Mesh(ringGeo, ringMat);
    this.humanHalo.rotation.x = -Math.PI / 2;
    this.humanHalo.position.y = 0.04;
    this.humanHalo.visible = false;
    this.scene.add(this.humanHalo);

    // Ball carrier golden ring
    const carryGeo = new THREE.RingGeometry(0.76, 0.96, 32);
    const carryMat = new THREE.MeshBasicMaterial({
      color: 0xffd43b,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    this.carrierHalo = new THREE.Mesh(carryGeo, carryMat);
    this.carrierHalo.rotation.x = -Math.PI / 2;
    this.carrierHalo.position.y = 0.035;
    this.carrierHalo.visible = false;
    this.scene.add(this.carrierHalo);

    // Subtle range circle during PLAN
    this.rangeCircle = new THREE.Mesh(
      new THREE.RingGeometry(0.985, 1.0, 64),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.38,
        depthWrite: false,
      })
    );
    this.rangeCircle.rotation.x = -Math.PI / 2;
    this.rangeCircle.position.y = 0.03;
    this.rangeCircle.visible = false;
    this.scene.add(this.rangeCircle);

    // Reusable pulsing golden rings for players armed with "Gelişine Şut" during PUSH!
    this.ftsHalos = [];
    const ftsRingGeo = new THREE.RingGeometry(0.92, 1.18, 32);
    for (let i = 0; i < 4; i++) {
      const hm = new THREE.Mesh(
        ftsRingGeo,
        new THREE.MeshBasicMaterial({
          color: 0xffd43b,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.9,
          depthWrite: false,
        })
      );
      hm.rotation.x = -Math.PI / 2;
      hm.position.y = 0.05;
      hm.visible = false;
      this.scene.add(hm);
      this.ftsHalos.push(hm);
    }

    // Destination glow ring for pass/shot/move target preview
    this.destMarker = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.78, 28),
      new THREE.MeshBasicMaterial({
        color: 0x1fd6ff,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.96,
        depthWrite: false,
      })
    );
    this.destMarker.rotation.x = -Math.PI / 2;
    this.destMarker.position.y = 0.08;
    this.destMarker.visible = false;
    this.scene.add(this.destMarker);
  }

  _setupBallTrail() {
    this.trailDots = [];
    const dotGeo = new THREE.SphereGeometry(0.18, 8, 6);
    for (let i = 0; i < 16; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xfff099,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const m = new THREE.Mesh(dotGeo, mat);
      m.visible = false;
      this.scene.add(m);
      this.trailDots.push(m);
    }
  }

  _clearPitchGroup() {
    this._disposeGroup(this.pitchGroup);
    this._disposeGroup(this.environmentGroup);
    this.crowdPegs = [];
  }

  clearPlayerMeshes() {
    for (const mesh of this.playerMeshes.values()) {
      this.playersGroup.remove(mesh);
    }
    this.playerMeshes.clear();
  }

  rebuildPitch(pitch, arenaId = DEFAULT_ARENA, sidesSwapped = false) {
    const safeArena = sanitizeArenaId(arenaId);
    const swappedFlag = Boolean(sidesSwapped);
    const key = `${safeArena}_${pitch.teamSize}_${pitch.halfL}_${pitch.halfW}_${pitch.goalHalfW}_${swappedFlag ? 1 : 0}`;
    if (this.currentPitchKey === key) return;
    this.currentPitchKey = key;
    this.currentArena = safeArena;
    this.currentSidesSwapped = swappedFlag;
    this.lastPitchConfig = pitch;

    this._clearPitchGroup();
    this._applyArenaAtmosphere(safeArena);

    if (safeArena === 'halisaha') {
      this._buildHalisahaArena(pitch, swappedFlag);
    } else if (safeArena === 'orman') {
      this._buildOrmanArena(pitch, swappedFlag);
    } else if (safeArena === 'gercekci') {
      this._buildGercekciArena(pitch, swappedFlag);
    } else {
      this._buildSokakArena(pitch, swappedFlag);
    }

    // Update optimal framing camera for this pitch size
    this._updateCameraFraming(pitch);
  }

  _goalSideColor(signX, sidesSwapped = false) {
    const isBlueSide = signX < 0 ? !sidesSwapped : sidesSwapped;
    return isBlueSide ? TEAM_COLORS.blue.primary : TEAM_COLORS.red.primary;
  }

  // ==================== SHARED CURVED ARC GK RAIL ====================
  _buildGkRail(pitch, signX, style = 'chrome', sidesSwapped = false) {
    const team = signX < 0 ? (sidesSwapped ? 'red' : 'blue') : (sidesSwapped ? 'blue' : 'red');
    const teamColor = team === 'blue' ? TEAM_COLORS.blue.primary : TEAM_COLORS.red.primary;
    const centerArc = evalGkArc(pitch, team, 0, signX);
    const maxZ = centerArc.maxZ;
    const segs = 24;

    const arcPts = [];
    for (let i = 0; i <= segs; i++) {
      const z = -maxZ + (i / segs) * maxZ * 2;
      const a = evalGkArc(pitch, team, z, signX);
      arcPts.push(new THREE.Vector3(a.x, 0.19, a.z));
    }
    const curve = new THREE.CatmullRomCurve3(arcPts);

    const rodColor = style === 'rustic' ? 0xcfd6dc : 0xe6edf5;
    const rodMat = new THREE.MeshStandardMaterial({ color: rodColor, roughness: 0.2, metalness: 0.8 });
    const teamMat = new THREE.MeshStandardMaterial({ color: teamColor, roughness: 0.35, metalness: 0.1 });
    const capMat = new THREE.MeshStandardMaterial({ color: style === 'rustic' ? 0x6b4423 : 0xffffff, roughness: 0.38 });

    // Smooth curved 3D arc bar in front of the goal mouth
    const rod = new THREE.Mesh(new THREE.TubeGeometry(curve, segs, 0.085, 8, false), rodMat);
    this.pitchGroup.add(rod);

    // Subtle recessed flat turf ribbon directly underneath the curved arc track
    const trackSegs = segs;
    const positions = new Float32Array((trackSegs + 1) * 2 * 3);
    const indices = [];
    const halfW = 0.22;
    for (let i = 0; i <= trackSegs; i++) {
      const z = -maxZ + (i / trackSegs) * maxZ * 2;
      const a = evalGkArc(pitch, team, z, signX);
      const idx = i * 6;
      positions[idx] = a.x + a.nx * halfW;
      positions[idx + 1] = 0.028;
      positions[idx + 2] = a.z + a.nz * halfW;
      positions[idx + 3] = a.x - a.nx * halfW;
      positions[idx + 4] = 0.028;
      positions[idx + 5] = a.z - a.nz * halfW;
      if (i < trackSegs) {
        const v0 = i * 2;
        indices.push(v0, v0 + 1, v0 + 2, v0 + 1, v0 + 3, v0 + 2);
      }
    }
    const trackGeo = new THREE.BufferGeometry();
    trackGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    trackGeo.setIndex(indices);
    const track = new THREE.Mesh(
      trackGeo,
      new THREE.MeshBasicMaterial({
        color: style === 'chrome' ? 0xffffff : teamColor,
        transparent: true,
        opacity: style === 'chrome' ? 0.3 : 0.2,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    this.pitchGroup.add(track);

    // End anchor mounts & knobs sitting near each goalpost
    for (const sz of [-1, 1]) {
      const endA = evalGkArc(pitch, team, sz * maxZ, signX);
      const mount = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.36, 10), teamMat);
      mount.position.set(endA.x, 0.19, endA.z);
      this.pitchGroup.add(mount);

      const handle = new THREE.Mesh(new THREE.SphereGeometry(0.21, 10, 8), capMat);
      handle.position.set(endA.x, 0.38, endA.z);
      this.pitchGroup.add(handle);
    }
  }

  // ==================== ARENA-STYLED INSIDE-ONLY QUARTER-CIRCLE CORNER BUMPERS ====================
  _buildArenaCornerBumpers(pitch, arenaId, sidesSwapped = false) {
    const bumperR = PHYSICS.CORNER_BUMPER_RADIUS || PHYSICS.CORNER_BEVEL || 2.15;
    // CylinderGeometry maps theta -> (r*sin(t), y, r*cos(t)).
    // Pick exact thetaStart for each corner so ONLY the 90° interior arc inside the pitch renders!
    const getThetaStart = (sx, sz) => {
      if (sx < 0 && sz < 0) return 0;               // (+x, +z) inward
      if (sx < 0 && sz > 0) return Math.PI * 0.5;   // (+x, -z) inward
      if (sx > 0 && sz > 0) return Math.PI;         // (-x, -z) inward
      return Math.PI * 1.5;                         // (-x, +z) inward
    };

    for (const sx of [-1, 1]) {
      const sideColor = this._goalSideColor(sx, sidesSwapped);
      for (const sz of [-1, 1]) {
        const cx = sx * pitch.halfL;
        const cz = sz * pitch.halfW;
        const thetaStart = getThetaStart(sx, sz);

        if (arenaId === 'sokak') {
          const curbBodyMat = new THREE.MeshStandardMaterial({ color: 0xb4b8be, roughness: 0.86, side: THREE.DoubleSide });
          const curbTopMat = new THREE.MeshStandardMaterial({ color: 0xd4d7dc, roughness: 0.78, side: THREE.DoubleSide });
          const innerMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.9, side: THREE.DoubleSide });

          const body = new THREE.Mesh(
            new THREE.CylinderGeometry(bumperR, bumperR, 0.42, 16, 1, false, thetaStart, Math.PI * 0.5),
            curbBodyMat
          );
          body.position.set(cx, 0.21, cz);
          this.pitchGroup.add(body);

          const topLip = new THREE.Mesh(
            new THREE.CylinderGeometry(bumperR * 0.96, bumperR * 0.99, 0.08, 16, 1, false, thetaStart, Math.PI * 0.5),
            curbTopMat
          );
          topLip.position.set(cx, 0.44, cz);
          this.pitchGroup.add(topLip);

          const cap = new THREE.Mesh(
            new THREE.CylinderGeometry(bumperR * 0.72, bumperR * 0.74, 0.08, 14, 1, false, thetaStart, Math.PI * 0.5),
            innerMat
          );
          cap.position.set(cx, 0.46, cz);
          this.pitchGroup.add(cap);
        } else if (arenaId === 'halisaha') {
          const padMat = new THREE.MeshStandardMaterial({ color: 0x265c3b, roughness: 0.52, metalness: 0.08, side: THREE.DoubleSide });
          const trimMat = new THREE.MeshStandardMaterial({ color: 0xeef4f0, roughness: 0.35, side: THREE.DoubleSide });
          const coreMat = new THREE.MeshStandardMaterial({ color: 0x1c3d29, roughness: 0.65, side: THREE.DoubleSide });

          const body = new THREE.Mesh(
            new THREE.CylinderGeometry(bumperR, bumperR, 0.46, 16, 1, false, thetaStart, Math.PI * 0.5),
            padMat
          );
          body.position.set(cx, 0.23, cz);
          this.pitchGroup.add(body);

          const whiteRing = new THREE.Mesh(
            new THREE.CylinderGeometry(bumperR * 0.93, bumperR * 0.96, 0.08, 16, 1, false, thetaStart, Math.PI * 0.5),
            trimMat
          );
          whiteRing.position.set(cx, 0.48, cz);
          this.pitchGroup.add(whiteRing);

          const core = new THREE.Mesh(
            new THREE.CylinderGeometry(bumperR * 0.72, bumperR * 0.74, 0.09, 14, 1, false, thetaStart, Math.PI * 0.5),
            coreMat
          );
          core.position.set(cx, 0.5, cz);
          this.pitchGroup.add(core);
        } else {
          const stumpMat = new THREE.MeshStandardMaterial({ color: 0x6e4426, roughness: 0.9, flatShading: true, side: THREE.DoubleSide });
          const ringMat = new THREE.MeshStandardMaterial({ color: 0x4cb850, roughness: 0.82, flatShading: true, side: THREE.DoubleSide });
          const woodTopMat = new THREE.MeshStandardMaterial({ color: 0xc29b6d, roughness: 0.86, flatShading: true, side: THREE.DoubleSide });

          const body = new THREE.Mesh(
            new THREE.CylinderGeometry(bumperR * 0.98, bumperR, 0.5, 16, 1, false, thetaStart, Math.PI * 0.5),
            stumpMat
          );
          body.position.set(cx, 0.25, cz);
          this.pitchGroup.add(body);

          const mossBand = new THREE.Mesh(
            new THREE.CylinderGeometry(bumperR * 0.94, bumperR * 0.96, 0.08, 16, 1, false, thetaStart, Math.PI * 0.5),
            ringMat
          );
          mossBand.position.set(cx, 0.52, cz);
          this.pitchGroup.add(mossBand);

          const topWood = new THREE.Mesh(
            new THREE.CylinderGeometry(bumperR * 0.76, bumperR * 0.78, 0.09, 14, 1, false, thetaStart, Math.PI * 0.5),
            woodTopMat
          );
          topWood.position.set(cx, 0.55, cz);
          this.pitchGroup.add(topWood);
        }
      }
    }
  }

  // ==================== SHARED STYLIZED FUTSAL GOAL + INSTANCED ENV HELPERS ====================
  _buildStylizedGoal(pitch, signX, sidesSwapped = false) {
    const goalH = pitch.goalHeight || 3.15;
    const gHalfW = pitch.goalHalfW;
    const gDepth = pitch.goalDepth;
    const gx = signX * pitch.halfL;
    const postR = Math.min(PHYSICS.POST_RADIUS, 0.16);

    const postMat = new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.26, metalness: 0.12 });
    const netMat = new THREE.MeshStandardMaterial({
      map: this.netTex,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      roughness: 0.72,
    });

    // Subtle ground crease tint inside goal pocket (polygonOffset prevents Z-fighting)
    const teamColor = this._goalSideColor(signX, sidesSwapped);
    const gFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(gDepth, gHalfW * 2),
      new THREE.MeshBasicMaterial({
        color: teamColor,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    gFloor.rotation.x = -Math.PI / 2;
    gFloor.position.set(gx + signX * gDepth * 0.5, 0.02, 0);
    this.pitchGroup.add(gFloor);

    // Front posts & crossbar
    const barLen = gHalfW * 2;
    const crossbar = new THREE.Mesh(new THREE.CylinderGeometry(postR, postR, barLen, 12), postMat);
    crossbar.rotation.x = Math.PI / 2;
    crossbar.position.set(gx, goalH, 0);
    this.pitchGroup.add(crossbar);

    const topDepth = gDepth * 0.42;
    const rearTopBar = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, barLen, 10), postMat);
    rearTopBar.rotation.x = Math.PI / 2;
    rearTopBar.position.set(gx + signX * topDepth, goalH, 0);
    this.pitchGroup.add(rearTopBar);

    const rearBotBar = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, barLen, 10), postMat);
    rearBotBar.rotation.x = Math.PI / 2;
    rearBotBar.position.set(gx + signX * gDepth, 0.085, 0);
    this.pitchGroup.add(rearBotBar);

    const diagDx = gDepth - topDepth;
    const diagLen = Math.hypot(diagDx, goalH);
    const diagAngle = Math.atan2(diagDx, goalH);

    for (const sz of [-1, 1]) {
      const gz = sz * gHalfW;
      const frontPost = new THREE.Mesh(new THREE.CylinderGeometry(postR, postR, goalH, 12), postMat);
      frontPost.position.set(gx, goalH * 0.5, gz);
      this.pitchGroup.add(frontPost);

      const cornerCap = new THREE.Mesh(new THREE.SphereGeometry(postR * 1.08, 10, 8), postMat);
      cornerCap.position.set(gx, goalH, gz);
      this.pitchGroup.add(cornerCap);

      const topSide = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, topDepth, 8), postMat);
      topSide.rotation.z = Math.PI / 2;
      topSide.position.set(gx + signX * topDepth * 0.5, goalH, gz);
      this.pitchGroup.add(topSide);

      const botSide = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, gDepth, 8), postMat);
      botSide.rotation.z = Math.PI / 2;
      botSide.position.set(gx + signX * gDepth * 0.5, 0.085, gz);
      this.pitchGroup.add(botSide);

      // Sloped rear stanchion connecting top rear bar to ground rear bar
      const backStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, diagLen, 8), postMat);
      backStrut.position.set(gx + signX * (topDepth + diagDx * 0.5), goalH * 0.5, gz);
      backStrut.rotation.z = signX * diagAngle;
      this.pitchGroup.add(backStrut);

      // Side net shaped as trapezoid matching sloped rear stanchion
      const sideShape = new THREE.Shape();
      if (signX > 0) {
        sideShape.moveTo(0, 0);
        sideShape.lineTo(gDepth, 0);
        sideShape.lineTo(topDepth, goalH);
        sideShape.lineTo(0, goalH);
      } else {
        sideShape.moveTo(0, 0);
        sideShape.lineTo(-gDepth, 0);
        sideShape.lineTo(-topDepth, goalH);
        sideShape.lineTo(0, goalH);
      }
      sideShape.closePath();
      const sGeo = new THREE.ShapeGeometry(sideShape);
      const sUv = sGeo.attributes.uv;
      for (let i = 0; i < sUv.count; i++) {
        sUv.setXY(i, sUv.getX(i) * 0.5, sUv.getY(i) * 0.5);
      }
      const sideNet = new THREE.Mesh(sGeo, netMat);
      sideNet.position.set(gx, 0, gz);
      this.pitchGroup.add(sideNet);
    }

    // Top net
    const topNet = new THREE.Mesh(new THREE.PlaneGeometry(topDepth, barLen), netMat);
    topNet.rotation.x = -Math.PI / 2;
    topNet.position.set(gx + signX * topDepth * 0.5, goalH, 0);
    this.pitchGroup.add(topNet);

    // Sloped back net
    const backNet = new THREE.Mesh(new THREE.PlaneGeometry(barLen, diagLen), netMat);
    backNet.position.set(gx + signX * (topDepth + diagDx * 0.5), goalH * 0.5, 0);
    backNet.rotation.order = 'YXZ';
    backNet.rotation.y = signX > 0 ? Math.PI / 2 : -Math.PI / 2;
    backNet.rotation.x = -diagAngle;
    this.pitchGroup.add(backNet);

    // Signature curved arc goalkeeper track in front of the goal mouth
    this._buildGkRail(pitch, signX, 'chrome', sidesSwapped);
  }

  _addInstancedContactShadows(entries, group = this.environmentGroup) {
    if (!entries || entries.length === 0) return;
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      map: this.contactShadowTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const inst = new THREE.InstancedMesh(geo, mat, entries.length);
    const dummy = new THREE.Object3D();
    entries.forEach((e, i) => {
      dummy.position.set(e.x, e.y ?? 0.015, e.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(e.sx, 1, e.sz ?? e.sx);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    group.add(inst);
  }

  _addInstancedPosts(positions, radius, height, colorHex, yBase = 0, group = this.environmentGroup) {
    if (!positions || positions.length === 0) return;
    const geo = new THREE.CylinderGeometry(radius, radius * 1.05, height, 8);
    const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.42, metalness: 0.55 });
    const inst = new THREE.InstancedMesh(geo, mat, positions.length);
    const dummy = new THREE.Object3D();
    positions.forEach(([x, z], i) => {
      dummy.position.set(x, yBase + height * 0.5, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    group.add(inst);
  }

  _addInstancedRoundedTrees(trees, palette = [0x3d7c3f, 0x4c9144, 0x2f6835], group = this.environmentGroup) {
    if (!trees || trees.length === 0) return;
    const dummy = new THREE.Object3D();

    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 2.0, 8);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4b34, roughness: 0.9 });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);

    // Three canopy puffs per tree batched into a single InstancedMesh
    const puffGeo = new THREE.DodecahedronGeometry(1.0, 1);
    const puffMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.84, flatShading: false });
    const puffs = new THREE.InstancedMesh(puffGeo, puffMat, trees.length * 3);
    const color = new THREE.Color();
    const shadows = [];

    trees.forEach((tr, i) => {
      const s = tr.s ?? 1;
      dummy.position.set(tr.x, 1.0 * s, tr.z);
      dummy.rotation.set(0, tr.rot ?? 0, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      const offsets = [
        [0, 2.65, 0, 1.32, 1.18, 1.25],
        [-0.72, 2.15, 0.36, 0.88, 0.8, 0.88],
        [0.68, 2.28, -0.32, 0.92, 0.82, 0.88],
      ];
      offsets.forEach(([ox, oy, oz, sx, sy, sz], k) => {
        dummy.position.set(tr.x + ox * s, oy * s, tr.z + oz * s);
        dummy.rotation.set(k * 0.4, (tr.rot ?? 0) + k * 1.1, 0);
        dummy.scale.set(sx * s, sy * s, sz * s);
        dummy.updateMatrix();
        const idx = i * 3 + k;
        puffs.setMatrixAt(idx, dummy.matrix);
        const pal = tr.colors || palette;
        color.set(pal[(i + k) % pal.length]);
        puffs.setColorAt(idx, color);
      });

      shadows.push({ x: tr.x, z: tr.z, sx: 3.4 * s, sz: 3.4 * s, y: 0.01 });
    });

    trunks.instanceMatrix.needsUpdate = true;
    puffs.instanceMatrix.needsUpdate = true;
    if (puffs.instanceColor) puffs.instanceColor.needsUpdate = true;
    group.add(trunks);
    group.add(puffs);
    this._addInstancedContactShadows(shadows, group);
  }

  _addInstancedBushes(bushes, palette = [0x356e39, 0x438241], group = this.environmentGroup) {
    if (!bushes || bushes.length === 0) return;
    const dummy = new THREE.Object3D();
    const geo = new THREE.DodecahedronGeometry(0.75, 1);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86 });
    const inst = new THREE.InstancedMesh(geo, mat, bushes.length);
    const color = new THREE.Color();
    const shadows = [];
    bushes.forEach((b, i) => {
      const s = b.s ?? 1;
      dummy.position.set(b.x, 0.42 * s, b.z);
      dummy.rotation.set(0, i * 1.3, 0);
      dummy.scale.set(1.22 * s, 0.78 * s, 1.05 * s);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      color.set(palette[i % palette.length]);
      inst.setColorAt(i, color);
      shadows.push({ x: b.x, z: b.z, sx: 2.1 * s, sz: 1.8 * s, y: 0.01 });
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    group.add(inst);
    this._addInstancedContactShadows(shadows, group);
  }

  // ==================== ARENA 1: SOKAK (GOLDEN-HOUR URBAN STREET COURT) ====================
  _buildSokakArena(pitch, sidesSwapped = false) {
    const L = pitch.halfL * 2;
    const W = pitch.halfW * 2;
    const gHalfW = pitch.goalHalfW;
    const gDepth = pitch.goalDepth;
    const wallH = 1.04;
    const wallT = 0.36;
    const fenceH = 1.65;
    const totalWallTop = wallH + fenceH;
    const rng = createSeededRng(1042);

    // 1. Textured dark slate-grey asphalt court WITH crisp painted white court markings
    const streetSurface = new THREE.Mesh(
      new THREE.PlaneGeometry(L, W),
      new THREE.MeshStandardMaterial({ map: createAsphaltCourtTexture(pitch), roughness: 0.9, metalness: 0.03 })
    );
    streetSurface.rotation.x = -Math.PI / 2;
    streetSurface.position.y = 0.0;
    this.pitchGroup.add(streetSurface);

    // Smooth concrete inner corner curbs matching existing 90° quarter-circle bumper radius
    this._buildArenaCornerBumpers(pitch, 'sokak', sidesSwapped);

    // Clean white sloped street futsal goals at exact goal line ±pitch.halfL
    for (const sx of [-1, 1]) {
      this._buildStylizedGoal(pitch, sx, sidesSwapped);
    }

    // 2. Surrounding concrete sidewalks & golden-hour neighborhood asphalt roads (strictly in environmentGroup)
    const outerGround = new THREE.Mesh(
      new THREE.PlaneGeometry(L + 110, W + 110),
      new THREE.MeshStandardMaterial({ color: 0x54565e, roughness: 0.95 })
    );
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.y = -0.06;
    this.environmentGroup.add(outerGround);

    const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0xc2b9ae, roughness: 0.88 });
    const curbMat = new THREE.MeshStandardMaterial({ color: 0xd6cdc1, roughness: 0.82 });

    // Concrete apron wrapping directly outside court walls (top, left, right) + bottom board strip
    const backWalk = new THREE.Mesh(new THREE.BoxGeometry(L + gDepth * 2 + 6.4, 0.14, 2.7), sidewalkMat);
    backWalk.position.set(0, -0.01, -(pitch.halfW + wallT + 1.35));
    this.environmentGroup.add(backWalk);

    for (const sx of [-1, 1]) {
      const sideWalk = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.14, W + 4.4), sidewalkMat);
      sideWalk.position.set(sx * (pitch.halfL + gDepth + wallT + 1.35), -0.01, 0.35);
      this.environmentGroup.add(sideWalk);
    }

    // Front narrow concrete sidewalk directly beneath the continuous PlanBall ad boards
    const frontWalk = new THREE.Mesh(new THREE.BoxGeometry(L + gDepth * 2 + 6.4, 0.14, 2.8), sidewalkMat);
    frontWalk.position.set(0, -0.01, pitch.halfW + 1.42);
    this.environmentGroup.add(frontWalk);

    // Far sidewalks supporting the pastel apartment buildings behind top, left & right streets
    const farBackWalk = new THREE.Mesh(new THREE.BoxGeometry(L + 42, 0.18, 12.0), sidewalkMat);
    farBackWalk.position.set(0, 0.01, -(pitch.halfW + 13.5));
    this.environmentGroup.add(farBackWalk);
    for (const sx of [-1, 1]) {
      const farSideWalk = new THREE.Mesh(new THREE.BoxGeometry(11.0, 0.18, W + 38), sidewalkMat);
      farSideWalk.position.set(sx * (pitch.halfL + gDepth + 13.5), 0.01, -4.0);
      this.environmentGroup.add(farSideWalk);
    }

    // 3. 100% Continuous unbroken concrete graffiti wall + galvanized wire fence flush on top (-Z), left (-X), right (+X)
    const graffitiTex = this._getCached('graffitiWallTex', () => createGraffitiWallTexture());
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0xbeb9b1, roughness: 0.88 });
    const postPositions = [];

    const addWallSegment = (cx, cz, lenX, lenZ, faceGraffiti = 'both', addWire = true) => {
      const isAlongX = lenX >= lenZ;
      const mats = [concreteMat, concreteMat, curbMat, concreteMat, concreteMat, concreteMat];
      const segLen = Math.max(lenX, lenZ);
      const makeGrafMat = () => {
        const gt = graffitiTex.clone();
        gt.needsUpdate = true;
        gt.userData = { disposeWithMat: true };
        gt.repeat.set(Math.max(1, segLen / 10.5), 1);
        return new THREE.MeshStandardMaterial({ map: gt, roughness: 0.86 });
      };
      if (faceGraffiti === 'posZ' || faceGraffiti === 'both') mats[4] = makeGrafMat();
      if (faceGraffiti === 'negZ' || faceGraffiti === 'both') mats[5] = makeGrafMat();
      if (faceGraffiti === 'posX') mats[0] = makeGrafMat();
      if (faceGraffiti === 'negX') mats[1] = makeGrafMat();

      const wall = new THREE.Mesh(new THREE.BoxGeometry(lenX, wallH, lenZ), mats);
      wall.position.set(cx, wallH * 0.5, cz);
      this.environmentGroup.add(wall);

      // Pale concrete coping cap
      const cap = new THREE.Mesh(new THREE.BoxGeometry(lenX + 0.06, 0.1, lenZ + 0.06), curbMat);
      cap.position.set(cx, wallH + 0.05, cz);
      this.environmentGroup.add(cap);

      if (addWire) {
        const wt = this.galvWireTex.clone();
        wt.needsUpdate = true;
        wt.userData = { disposeWithMat: true };
        wt.repeat.set(Math.max(1, Math.round(segLen * 0.9)), 2);
        const wireMat = new THREE.MeshBasicMaterial({
          map: wt,
          transparent: true,
          opacity: 0.82,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const wire = new THREE.Mesh(new THREE.PlaneGeometry(segLen, fenceH), wireMat);
        wire.position.set(cx, wallH + fenceH * 0.5, cz);
        if (!isAlongX) wire.rotation.y = Math.PI / 2;
        this.environmentGroup.add(wire);

        // Galvanized top rail
        const topRail = new THREE.Mesh(
          new THREE.BoxGeometry(isAlongX ? segLen + 0.08 : 0.1, 0.09, isAlongX ? 0.1 : segLen + 0.08),
          new THREE.MeshStandardMaterial({ color: 0xaab2bc, roughness: 0.35, metalness: 0.65 })
        );
        topRail.position.set(cx, totalWallTop, cz);
        this.environmentGroup.add(topRail);

        // Collect steel fence posts for InstancedMesh batching
        const pCount = Math.max(1, Math.round(segLen / 3.8));
        for (let i = 0; i <= pCount; i++) {
          const frac = i / pCount - 0.5;
          postPositions.push(isAlongX ? [cx + frac * segLen, cz] : [cx, cz + frac * segLen]);
        }
      }
    };

    // Unbroken top (-Z) wall flush right along white top touchline
    addWallSegment(0, -(pitch.halfW + wallT * 0.5), L + wallT * 2, wallT, 'posZ', true);

    // Flush left (-X) & right (+X) walls tightly wrapping recessed goal pockets (ZERO gaps!)
    const wingLen = pitch.halfW - gHalfW;
    for (const sx of [-1, 1]) {
      const innerFace = sx < 0 ? 'posX' : 'negX';
      const xFlush = sx * (pitch.halfL + wallT * 0.5);
      const xPocket = sx * (pitch.halfL + gDepth + wallT * 0.5);

      for (const sz of [-1, 1]) {
        // Wing flush along endline outside goal post
        const zCenter = sz * (gHalfW + wingLen * 0.5);
        addWallSegment(xFlush, zCenter, wallT, wingLen + wallT, innerFace, true);

        // Goal-pocket side cheek connecting endline flush to pocket back wall
        const cheekLen = gDepth + wallT;
        addWallSegment(
          sx * (pitch.halfL + gDepth * 0.5 + wallT * 0.5),
          sz * (gHalfW + wallT * 0.5),
          cheekLen,
          wallT,
          sz < 0 ? 'posZ' : 'negZ',
          true
        );
      }

      // Goal-pocket back wall sealing behind the net seamlessly
      addWallSegment(xPocket, 0, wallT, gHalfW * 2 + wallT * 2, innerFace, true);
    }

    // Single InstancedMesh for ALL galvanized steel fence posts
    this._addInstancedPosts(postPositions, 0.055, fenceH, 0x9aa4b0, wallH, this.environmentGroup);

    // 4. 100% Continuous unbroken bottom foreground row of 8 PlanBall ad boards (ZERO middle gap!)
    this._buildPlanBallAdBoards(pitch);

    // 5. Warm golden-hour neighborhood backdrop: pastel apartment buildings, lamps, benches, trees & parked cars
    this._buildNeighborhoodBackdrop(pitch, rng);
  }

  _buildPlanBallAdBoards(pitch) {
    const L = pitch.halfL * 2;
    const panelCount = 8;
    const panelW = L / panelCount; // STRICTLY zero gap edge-to-edge!
    const sequence = ['blue', 'orange', 'teal', 'orange', 'teal', 'blue', 'orange', 'teal'];
    const boardH = 0.68;
    const boardDepth = 0.44;
    const zBack = pitch.halfW + 0.08;
    const zCenter = zBack + boardDepth * 0.52;

    const backMat = new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.72 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x262c36, roughness: 0.55 });
    const basePlinth = new THREE.Mesh(
      new THREE.BoxGeometry(L + 0.16, 0.1, boardDepth + 0.16),
      trimMat
    );
    basePlinth.position.set(0, 0.05, zCenter);
    this.environmentGroup.add(basePlinth);

    const shadows = [];
    for (let i = 0; i < panelCount; i++) {
      const variant = sequence[i % sequence.length];
      const tex = this._getCached(`board_${variant}`, () => createPlanBallBoardTexture(variant));
      const faceMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.34, metalness: 0.06 });
      const px = -pitch.halfL + panelW * (i + 0.5);

      // Angled low-profile wedge facing directly outward toward camera (+Z) so logo is crisp & upright
      const boardGeo = new THREE.BoxGeometry(panelW - 0.008, boardH, 0.16);
      const mats = [backMat, backMat, backMat, backMat, faceMat, backMat];
      const panel = new THREE.Mesh(boardGeo, mats);
      panel.position.set(px, boardH * 0.46 + 0.08, zCenter);
      panel.rotation.x = -0.46; // Tilted slightly upward toward elevated broadcast camera
      this.environmentGroup.add(panel);

      // Subtle low rear support spine flush against base
      const spine = new THREE.Mesh(new THREE.BoxGeometry(panelW - 0.02, 0.38, 0.2), backMat);
      spine.position.set(px, 0.24, zBack + 0.12);
      this.environmentGroup.add(spine);

      shadows.push({ x: px, z: zCenter + 0.18, sx: panelW * 1.05, sz: 0.85, y: 0.062 });
    }
    this._addInstancedContactShadows(shadows, this.environmentGroup);
  }

  _buildNeighborhoodBackdrop(pitch, rng) {
    const L = pitch.halfL * 2;
    const gDepth = pitch.goalDepth;
    const buildingDefs = [
      // Back row (-Z) pastel apartment blocks
      { x: -pitch.halfL - 5.2, z: -(pitch.halfW + 12.2), w: 6.4, h: 9.2, d: 5.2, wall: '#e4c7a0', trim: '#c7a479', awning: '#c84b3e' },
      { x: -pitch.halfL * 0.58, z: -(pitch.halfW + 11.8), w: 7.2, h: 10.6, d: 5.4, wall: '#d88b73', trim: '#b86d58', awning: '#3b74c4' },
      { x: -pitch.halfL * 0.02, z: -(pitch.halfW + 12.6), w: 6.2, h: 7.8, d: 5.0, wall: '#e9d3b6', trim: '#c9b08e', awning: null },
      { x: pitch.halfL * 0.52, z: -(pitch.halfW + 11.6), w: 7.0, h: 10.8, d: 5.4, wall: '#c78c90', trim: '#a66e73', awning: '#2f8a57' },
      { x: pitch.halfL + 4.8, z: -(pitch.halfW + 12.2), w: 6.8, h: 9.4, d: 5.2, wall: '#94a7ba', trim: '#73889c', awning: '#c84b3e' },
      // Second background depth row (-Z farther) for lush city skyline feel
      { x: -pitch.halfL * 0.85, z: -(pitch.halfW + 19.2), w: 8.2, h: 12.4, d: 5.0, wall: '#cfa296', trim: '#b08479', awning: null },
      { x: -pitch.halfL * 0.25, z: -(pitch.halfW + 18.8), w: 7.8, h: 11.5, d: 5.0, wall: '#dfc8ad', trim: '#bfa689', awning: null },
      { x: pitch.halfL * 0.3, z: -(pitch.halfW + 19.6), w: 8.0, h: 12.8, d: 5.0, wall: '#a2b0bf', trim: '#82909e', awning: null },
      { x: pitch.halfL * 0.9, z: -(pitch.halfW + 18.6), w: 7.6, h: 10.8, d: 5.0, wall: '#d89d86', trim: '#b87f69', awning: null },
      // Left side (-X) framing apartments
      { x: -(pitch.halfL + gDepth + 12.2), z: -pitch.halfW * 0.65, w: 5.6, h: 9.8, d: 6.8, wall: '#8da3b8', trim: '#6f859b', awning: '#d05245' },
      { x: -(pitch.halfL + gDepth + 12.0), z: pitch.halfW * 0.25, w: 5.6, h: 8.2, d: 6.4, wall: '#e2bf9d', trim: '#c29e7d', awning: null },
      // Right side (+X) framing apartments
      { x: pitch.halfL + gDepth + 12.2, z: -pitch.halfW * 0.62, w: 5.6, h: 9.6, d: 6.8, wall: '#d99a82', trim: '#ba7b64', awning: '#2e867c' },
      { x: pitch.halfL + gDepth + 12.0, z: pitch.halfW * 0.28, w: 5.6, h: 8.4, d: 6.4, wall: '#e5d0b5', trim: '#c4af94', awning: null },
    ];

    const parapetMat = new THREE.MeshStandardMaterial({ color: 0xd6cabd, roughness: 0.85 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x2c3038, roughness: 0.55, metalness: 0.5 });
    const acMat = new THREE.MeshStandardMaterial({ color: 0xc2c6cc, roughness: 0.7 });
    const awningTex = this._getCached('cafeAwningRed', () => createAwningTexture('#c94a3f', '#f7f2eb'));

    buildingDefs.forEach((b, idx) => {
      const fTex = this._getCached(`bldg_${b.wall}_${idx % 4}`, () =>
        createBuildingFacadeTexture(b.wall, b.trim, 300 + idx * 71)
      );
      const wallMat = new THREE.MeshStandardMaterial({
        color: b.wall,
        roughness: 0.86,
      });
      const facadeMat = new THREE.MeshStandardMaterial({
        map: fTex,
        emissive: new THREE.Color('#ffbe64'),
        emissiveMap: fTex,
        emissiveIntensity: 0.22,
        roughness: 0.78,
      });
      const mats = [facadeMat, facadeMat, parapetMat, wallMat, facadeMat, facadeMat];
      const box = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), mats);
      box.position.set(b.x, b.h * 0.5, b.z);
      this.environmentGroup.add(box);

      // Roof cornice ledge & tiny rooftop AC unit
      const cornice = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.35, 0.34, b.d + 0.35), parapetMat);
      cornice.position.set(b.x, b.h + 0.14, b.z);
      this.environmentGroup.add(cornice);

      if (idx % 2 === 0) {
        const ac = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.65, 0.8), acMat);
        ac.position.set(b.x + (idx % 4 === 0 ? -1.1 : 1.1), b.h + 0.6, b.z);
        this.environmentGroup.add(ac);
      }

      // Simple sleek dark-iron balcony rail on front face of primary back buildings
      if (idx < 5) {
        const balc = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.1, 0.56), parapetMat);
        balc.position.set(b.x, b.h * 0.54, b.z + b.d * 0.5 + 0.26);
        this.environmentGroup.add(balc);
        const rail = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.22, 0.06), ironMat);
        rail.position.set(b.x, b.h * 0.54 + 0.18, b.z + b.d * 0.5 + 0.5);
        this.environmentGroup.add(rail);
      }

      // Ground-floor striped awning on select buildings
      if (b.awning) {
        const aw = new THREE.Mesh(
          new THREE.BoxGeometry(Math.min(b.w * 0.48, 2.8), 0.12, 1.0),
          new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.75 })
        );
        aw.position.set(b.x - b.w * 0.18, 2.55, b.z + b.d * 0.5 + 0.42);
        aw.rotation.x = 0.28;
        this.environmentGroup.add(aw);
      }
    });

    // 2 small wooden park benches behind the top (-Z) wall on sidewalk
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x9b6b43, roughness: 0.86 });
    for (const bx of [-pitch.halfL * 0.26, pitch.halfL * 0.18]) {
      const seat = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.12, 0.58), woodMat);
      seat.position.set(bx, 0.5, -(pitch.halfW + 1.55));
      this.environmentGroup.add(seat);
      const back = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.46, 0.1), woodMat);
      back.position.set(bx, 0.82, -(pitch.halfW + 1.82));
      this.environmentGroup.add(back);
      for (const lx of [-0.82, 0.82]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.48, 0.52), ironMat);
        leg.position.set(bx + lx, 0.24, -(pitch.halfW + 1.55));
        this.environmentGroup.add(leg);
      }
    }

    // Glowing golden-hour street lamps (InstancedMesh poles + emissive globes)
    const lampCoords = [
      [-pitch.halfL * 0.78, -(pitch.halfW + 1.85)],
      [-pitch.halfL * 0.04, -(pitch.halfW + 1.85)],
      [pitch.halfL * 0.74, -(pitch.halfW + 1.85)],
      [-(pitch.halfL + gDepth + 1.7), -pitch.halfW * 0.45],
      [-(pitch.halfL + gDepth + 1.7), pitch.halfW * 0.38],
      [pitch.halfL + gDepth + 1.7, -pitch.halfW * 0.45],
      [pitch.halfL + gDepth + 1.7, pitch.halfW * 0.38],
    ];
    this._addInstancedPosts(lampCoords, 0.08, 4.35, 0x2f343d, 0, this.environmentGroup);
    const globeGeo = new THREE.SphereGeometry(0.24, 10, 8);
    const globeMat = new THREE.MeshBasicMaterial({ color: 0xffe8a8 });
    const globes = new THREE.InstancedMesh(globeGeo, globeMat, lampCoords.length);
    const dummy = new THREE.Object3D();
    lampCoords.forEach(([lx, lz], i) => {
      dummy.position.set(lx, 4.48, lz);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      globes.setMatrixAt(i, dummy.matrix);
    });
    globes.instanceMatrix.needsUpdate = true;
    this.environmentGroup.add(globes);

    // Warm golden-hour stylized urban trees along sidewalk corners and between buildings
    const warmPal = [0x8c8a45, 0xa88f44, 0xb57d3c, 0x728446];
    const urbanTrees = [
      { x: -(pitch.halfL + 1.8), z: -(pitch.halfW + 4.8), s: 0.92, rot: 0.3 },
      { x: -(pitch.halfL * 0.42), z: -(pitch.halfW + 8.6), s: 0.85, rot: 1.2 },
      { x: pitch.halfL * 0.16, z: -(pitch.halfW + 8.8), s: 0.95, rot: 2.1 },
      { x: pitch.halfL + 1.9, z: -(pitch.halfW + 4.8), s: 0.9, rot: 0.8 },
      { x: -(pitch.halfL + gDepth + 6.2), z: -(pitch.halfW + 5.6), s: 0.95, rot: 1.7 },
      { x: pitch.halfL + gDepth + 6.2, z: -(pitch.halfW + 5.4), s: 0.98, rot: 2.6 },
      { x: -(pitch.halfL + gDepth + 7.2), z: pitch.halfW * 0.95, s: 0.88, rot: 0.5 },
      { x: pitch.halfL + gDepth + 7.0, z: pitch.halfW * 0.92, s: 0.86, rot: 1.9 },
    ];
    this._addInstancedRoundedTrees(urbanTrees, warmPal, this.environmentGroup);

    // 3 cute chunky low-poly parked cars on the far asphalt street behind the top fence
    const roadZ = -(pitch.halfW + 5.2);
    const carConfigs = [
      { x: pitch.halfL * 0.18, z: roadZ, color: 0xe6e7ea, rot: 0 },
      { x: pitch.halfL * 0.62, z: roadZ, color: 0xd9a15b, rot: Math.PI },
      { x: -(pitch.halfL * 0.62), z: roadZ, color: 0x7b9bb8, rot: 0 },
    ];
    const carShadows = [];
    for (const cc of carConfigs) {
      const car = this._createLowPolyCar(cc.color, 3.2, false);
      car.position.set(cc.x, 0, cc.z);
      car.rotation.y = cc.rot;
      this.environmentGroup.add(car);
      carShadows.push({ x: cc.x, z: cc.z, sx: 3.9, sz: 2.3, y: 0.01 });
    }
    this._addInstancedContactShadows(carShadows, this.environmentGroup);
  }

  _createLowPolyCar(colorHex, length = 3.8, lowProfile = false) {
    const car = new THREE.Group();
    const hScale = lowProfile ? 0.74 : 0.92;
    const width = 1.62;
    const bodyMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.32, metalness: 0.18 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x26384d, roughness: 0.15, metalness: 0.45 });
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1d2026, roughness: 0.8 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xd0d7de, roughness: 0.25, metalness: 0.7 });
    const headMat = new THREE.MeshBasicMaterial({ color: 0xfff5c0 });
    const tailMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });

    const body = new THREE.Mesh(new THREE.BoxGeometry(length, 0.56 * hScale, width), bodyMat);
    body.position.y = 0.5 * hScale;
    car.add(body);

    const cabinLen = length * 0.54;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(cabinLen, 0.46 * hScale, width * 0.86), bodyMat);
    cabin.position.set(-length * 0.06, 0.96 * hScale, 0);
    car.add(cabin);

    const glass = new THREE.Mesh(new THREE.BoxGeometry(cabinLen + 0.05, 0.3 * hScale, width * 0.88), glassMat);
    glass.position.set(-length * 0.06, 0.94 * hScale, 0);
    car.add(glass);

    const wheelGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.24, 10);
    wheelGeo.rotateX(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.26, 8);
    rimGeo.rotateX(Math.PI / 2);
    for (const wx of [-length * 0.32, length * 0.32]) {
      for (const wz of [-width * 0.48, width * 0.48]) {
        const w = new THREE.Mesh(wheelGeo, wheelMat);
        w.position.set(wx, 0.28, wz);
        car.add(w);
        const r = new THREE.Mesh(rimGeo, rimMat);
        r.position.set(wx, 0.28, wz);
        car.add(r);
      }
    }

    for (const lz of [-width * 0.33, width * 0.33]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.28), headMat);
      hl.position.set(length * 0.5 + 0.01, 0.54 * hScale, lz);
      car.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.28), tailMat);
      tl.position.set(-length * 0.5 - 0.01, 0.54 * hScale, lz);
      car.add(tl);
    }

    return car;
  }

  // ==================== ARENA 2: HALISAHA (EVENING FLOODLIT ASTRO-TURF) ====================
  _buildHalisahaArena(pitch, sidesSwapped = false) {
    const L = pitch.halfL * 2;
    const W = pitch.halfW * 2;
    const gHalfW = pitch.goalHalfW;
    const gDepth = pitch.goalDepth;
    const fenceH = 3.2;

    // 1. Vibrant alternating vertical emerald-green artificial turf stripes + crisp white markings
    const turf = new THREE.Mesh(
      new THREE.PlaneGeometry(L, W),
      new THREE.MeshStandardMaterial({ map: createHalisahaTurfTexture(pitch), roughness: 0.84, metalness: 0.0 })
    );
    turf.rotation.x = -Math.PI / 2;
    turf.position.y = 0.0;
    this.pitchGroup.add(turf);

    // Wide twilight exterior grass meadow (strictly in environmentGroup, zero physics impact)
    const exteriorGrass = new THREE.Mesh(
      new THREE.PlaneGeometry(L + 95, W + 95),
      new THREE.MeshStandardMaterial({ color: 0x354b34, roughness: 0.96, metalness: 0.0 })
    );
    exteriorGrass.rotation.x = -Math.PI / 2;
    exteriorGrass.position.y = -0.05;
    this.environmentGroup.add(exteriorGrass);

    // Subtle dark-green/white quarter-circle corner bumpers (unchanged physics radius!)
    this._buildArenaCornerBumpers(pitch, 'halisaha', sidesSwapped);

    // Clean white futsal goals with sloped rear nets at exact goal line ±pitch.halfL
    for (const sx of [-1, 1]) {
      this._buildStylizedGoal(pitch, sx, sidesSwapped);
    }

    // 2. Flush dark-green steel-post chain-link fences ONLY on top (-Z), left (-X), right (+X)
    //    NO visible overhead ceiling net, NO overhead cross-cables, NO bottom fence!
    const railMat = new THREE.MeshStandardMaterial({ color: 0x22523a, roughness: 0.42, metalness: 0.55 });
    const postPositions = [];

    const addFenceSpan = (cx, cz, len, isAlongX) => {
      const wt = this.darkWireTex.clone();
      wt.needsUpdate = true;
      wt.userData = { disposeWithMat: true };
      wt.repeat.set(Math.max(1, Math.round(len * 1.15)), Math.max(2, Math.round(fenceH * 1.1)));
      const wireMat = new THREE.MeshBasicMaterial({
        map: wt,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const wire = new THREE.Mesh(new THREE.PlaneGeometry(len, fenceH), wireMat);
      wire.position.set(cx, fenceH * 0.5, cz);
      if (!isAlongX) wire.rotation.y = Math.PI / 2;
      this.environmentGroup.add(wire);

      // Top, mid & bottom horizontal steel rails
      for (const ry of [0.1, fenceH * 0.5, fenceH]) {
        const rail = new THREE.Mesh(
          new THREE.BoxGeometry(isAlongX ? len + 0.08 : 0.09, 0.09, isAlongX ? 0.09 : len + 0.08),
          railMat
        );
        rail.position.set(cx, ry, cz);
        this.environmentGroup.add(rail);
      }

      const pCount = Math.max(1, Math.round(len / 3.9));
      for (let i = 0; i <= pCount; i++) {
        const frac = i / pCount - 0.5;
        postPositions.push(isAlongX ? [cx + frac * len, cz] : [cx, cz + frac * len]);
      }
    };

    // Unbroken top (-Z) fence flush along white top touchline
    addFenceSpan(0, -(pitch.halfW + 0.08), L + 0.16, true);

    // Flush left (-X) & right (+X) fences wrapping cleanly around recessed white goals
    const wingLen = pitch.halfW - gHalfW;
    for (const sx of [-1, 1]) {
      const xFlush = sx * (pitch.halfL + 0.08);
      const xPocket = sx * (pitch.halfL + gDepth + 0.14);
      for (const sz of [-1, 1]) {
        addFenceSpan(xFlush, sz * (gHalfW + wingLen * 0.5), wingLen + 0.08, false);
        addFenceSpan(sx * (pitch.halfL + gDepth * 0.5 + 0.07), sz * (gHalfW + 0.08), gDepth + 0.14, true);
      }
      addFenceSpan(xPocket, 0, gHalfW * 2 + 0.16, false);
    }

    this._addInstancedPosts(postPositions, 0.068, fenceH + 0.08, 0x204d37, 0, this.environmentGroup);

    // 3. Six alternating dark & white PlanBall vinyl banners hung on upper top (-Z) fence with 4 corner tie ropes
    const bannerCount = 6;
    const slotW = L / bannerCount;
    const bannerW = Math.min(3.5, slotW * 0.78);
    const bannerH = bannerW * 0.5;
    const bannerY = 2.08;
    const bannerZ = -pitch.halfW + 0.03;
    const ropeMat = new THREE.MeshBasicMaterial({ color: 0xdce4ee });

    for (let i = 0; i < bannerCount; i++) {
      const variant = i % 2 === 0 ? 'dark' : 'white';
      const tex = this._getCached(`banner_${variant}`, () => createPlanBallBannerTexture(variant));
      const bx = -pitch.halfL + slotW * (i + 0.5);

      const banner = new THREE.Mesh(
        new THREE.PlaneGeometry(bannerW, bannerH),
        new THREE.MeshStandardMaterial({ map: tex, roughness: 0.62, metalness: 0.02 })
      );
      banner.position.set(bx, bannerY, bannerZ);
      this.environmentGroup.add(banner);

      // 4 thin light corner tie ropes angled out toward the fence
      for (const rx of [-1, 1]) {
        for (const ry of [-1, 1]) {
          const start = new THREE.Vector3(bx + rx * (bannerW * 0.48), bannerY + ry * (bannerH * 0.46), bannerZ);
          const end = new THREE.Vector3(bx + rx * (bannerW * 0.57), bannerY + ry * (bannerH * 0.62), bannerZ - 0.11);
          const dir = new THREE.Vector3().subVectors(end, start);
          const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, dir.length(), 5), ropeMat);
          rope.position.copy(start).addScaledVector(dir, 0.5);
          rope.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
          this.environmentGroup.add(rope);
        }
      }
    }

    // 4. All 4 tall corner floodlight towers STRICTLY OUTSIDE the fence enclosure + glowing additive beams
    this._buildHalisahaFloodlights(pitch);

    // 5. Exterior stylized rounded trees, bushes & pebbles behind fences (InstancedMesh)
    const extTrees = [
      { x: -(pitch.halfL + 5.2), z: -(pitch.halfW + 3.2), s: 1.05, rot: 0.2 },
      { x: -(pitch.halfL + 8.0), z: -pitch.halfW * 0.35, s: 0.92, rot: 1.1 },
      { x: -(pitch.halfL + 7.2), z: pitch.halfW * 0.72, s: 0.96, rot: 2.3 },
      { x: pitch.halfL + 5.4, z: -(pitch.halfW + 3.0), s: 1.08, rot: 0.7 },
      { x: pitch.halfL + 8.2, z: -pitch.halfW * 0.4, s: 0.95, rot: 1.8 },
      { x: pitch.halfL + 7.0, z: pitch.halfW * 0.75, s: 0.92, rot: 2.9 },
      { x: -(pitch.halfL * 0.62), z: -(pitch.halfW + 4.8), s: 0.88, rot: 0.4 },
      { x: pitch.halfL * 0.58, z: -(pitch.halfW + 4.9), s: 0.9, rot: 1.6 },
    ];
    this._addInstancedRoundedTrees(extTrees, [0x3c6f3c, 0x4b8444, 0x2f5a33], this.environmentGroup);

    const extBushes = [
      { x: -(pitch.halfL * 0.8), z: -(pitch.halfW + 1.55), s: 0.9 },
      { x: -(pitch.halfL * 0.5), z: -(pitch.halfW + 1.5), s: 0.8 },
      { x: pitch.halfL * 0.52, z: -(pitch.halfW + 1.55), s: 0.85 },
      { x: pitch.halfL * 0.82, z: -(pitch.halfW + 1.5), s: 0.92 },
      { x: -(pitch.halfL + 4.6), z: -(pitch.halfW * 0.82), s: 0.86 },
      { x: pitch.halfL + 4.7, z: -(pitch.halfW * 0.82), s: 0.88 },
      { x: -(pitch.halfL + 4.8), z: pitch.halfW * 0.42, s: 0.82 },
      { x: pitch.halfL + 4.8, z: pitch.halfW * 0.4, s: 0.82 },
      { x: -(pitch.halfL * 0.84), z: pitch.halfW + 3.4, s: 1.05 },
      { x: pitch.halfL * 0.84, z: pitch.halfW + 3.4, s: 1.05 },
    ];
    this._addInstancedBushes(extBushes, [0x325e36, 0x407241], this.environmentGroup);

    // 6. Bottom foreground grey concrete apron strictly outside +Z touchline with compact low-profile props
    this._buildHalisahaApronProps(pitch);
  }

  _buildHalisahaFloodlights(pitch) {
    const mastMat = new THREE.MeshStandardMaterial({ color: 0x5c6878, roughness: 0.45, metalness: 0.65 });
    const housingMat = new THREE.MeshStandardMaterial({ color: 0x2c3440, roughness: 0.5, metalness: 0.55 });
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x7d8690, roughness: 0.85 });
    const ledMat = new THREE.MeshBasicMaterial({ color: 0xfff8dc });
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfff2c6,
      transparent: true,
      opacity: 0.085,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const isNear = sz > 0;
        // Strictly OUTSIDE the chain-link fence & goal pockets
        const fx = sx * (pitch.halfL + (isNear ? 2.55 : pitch.goalDepth * 0.5 + 1.9));
        const fz = sz * (pitch.halfW + (isNear ? 2.35 : 2.1));
        const pH = isNear ? 6.6 : 8.6;

        // Concrete plinth base
        const base = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.36, 0.95), baseMat);
        base.position.set(fx, 0.18, fz);
        this.environmentGroup.add(base);

        // Tapered steel mast
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.21, pH, 8), mastMat);
        pole.position.set(fx, pH * 0.5, fz);
        this.environmentGroup.add(pole);

        // Head housing aimed toward center of pitch
        const headGroup = new THREE.Group();
        headGroup.position.set(fx, pH + 0.15, fz);
        headGroup.lookAt(0, 0.6, 0);

        const frame = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.88, 0.28), housingMat);
        headGroup.add(frame);

        // Glowing 4x2 LED grid array
        for (let col = 0; col < 4; col++) {
          for (let row = 0; row < 2; row++) {
            const led = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.3), ledMat);
            led.position.set(-0.54 + col * 0.36, -0.18 + row * 0.36, 0.155);
            headGroup.add(led);
          }
        }

        // Soft translucent additive light-beam cone sweeping toward the turf (back towers brighter)
        const beamLen = isNear ? 7.5 : 10.2;
        const beam = new THREE.Mesh(
          new THREE.ConeGeometry(isNear ? 2.6 : 3.4, beamLen, 16, 1, true),
          isNear ? beamMat.clone() : beamMat
        );
        if (isNear) beam.material.opacity = 0.045;
        beam.position.set(0, 0, beamLen * 0.5);
        beam.rotation.x = -Math.PI / 2;
        headGroup.add(beam);

        this.environmentGroup.add(headGroup);
      }
    }
  }

  _buildHalisahaApronProps(pitch) {
    const L = pitch.halfL * 2;
    const apronZ = pitch.halfW + 1.3;
    const apronMat = new THREE.MeshStandardMaterial({ color: 0x9aa2ab, roughness: 0.9 });
    const jointMat = new THREE.MeshStandardMaterial({ color: 0x7c848e, roughness: 0.92 });
    const apron = new THREE.Mesh(new THREE.BoxGeometry(L + 1.0, 0.14, 2.5), apronMat);
    apron.position.set(0, -0.02, apronZ);
    this.environmentGroup.add(apron);

    // Subtle concrete expansion joints
    for (const jx of [-L * 0.33, 0, L * 0.33]) {
      const joint = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.15, 2.52), jointMat);
      joint.position.set(jx, -0.02, apronZ);
      this.environmentGroup.add(joint);
    }

    const shadows = [];
    const propZ = pitch.halfW + 1.24;

    // 1. Stylized "Çay Ocağı" Tea Kiosk (green-and-white striped awning, counter, stools, trash bin)
    const kioskX = -pitch.halfL * 0.5;
    const kiosk = new THREE.Group();
    const greenWood = new THREE.MeshStandardMaterial({ color: 0x1e5c3d, roughness: 0.65 });
    const counterMat = new THREE.MeshStandardMaterial({ color: 0xcab08a, roughness: 0.72 });
    const awningTex = this._getCached('kioskAwningGreen', () => createAwningTexture('#268247', '#f5f8f5'));
    const awningMat = new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.7 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.78, 0.85), greenWood);
    base.position.y = 0.44;
    kiosk.add(base);
    const ledge = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.08, 0.98), counterMat);
    ledge.position.y = 0.86;
    kiosk.add(ledge);
    // Tiny decorative red tea tray & kettle on counter
    const tray = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.05, 0.3), new THREE.MeshStandardMaterial({ color: 0xd1493f, roughness: 0.5 }));
    tray.position.set(-0.35, 0.92, 0.05);
    kiosk.add(tray);
    const kettle = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.22, 8), new THREE.MeshStandardMaterial({ color: 0xdde3ea, metalness: 0.7, roughness: 0.25 }));
    kettle.position.set(0.32, 1.0, 0.04);
    kiosk.add(kettle);
    for (const sx of [-0.8, 0.8]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.75, 6), greenWood);
      pole.position.set(sx, 1.24, -0.32);
      kiosk.add(pole);
    }
    const awning = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.12, 1.15), awningMat);
    awning.position.set(0, 1.56, 0.08);
    awning.rotation.x = 0.28;
    kiosk.add(awning);
    // Two miniature wooden stools in front
    const stoolMat = new THREE.MeshStandardMaterial({ color: 0x8b6239, roughness: 0.85 });
    for (const stx of [-0.45, 0.42]) {
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.07, 0.36), stoolMat);
      seat.position.set(stx, 0.38, 0.68);
      kiosk.add(seat);
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 0.28), stoolMat);
      leg.position.set(stx, 0.18, 0.68);
      kiosk.add(leg);
    }
    kiosk.position.set(kioskX, 0.05, propZ);
    this.environmentGroup.add(kiosk);
    shadows.push({ x: kioskX, z: propZ + 0.18, sx: 2.45, sz: 1.85, y: 0.055 });

    // Small grey cylindrical trash bin beside the kiosk
    const bin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.15, 0.56, 10),
      new THREE.MeshStandardMaterial({ color: 0x67707a, roughness: 0.6 })
    );
    bin.position.set(kioskX + 1.28, 0.33, propZ - 0.05);
    this.environmentGroup.add(bin);
    shadows.push({ x: kioskX + 1.28, z: propZ - 0.05, sx: 0.55, sz: 0.55, y: 0.055 });

    // 2. Four white plastic sideline chairs facing the pitch (-Z)
    const chairMat = new THREE.MeshStandardMaterial({ color: 0xeef2f6, roughness: 0.38 });
    const chairStartX = -pitch.halfL * 0.24;
    for (let i = 0; i < 4; i++) {
      const cx = chairStartX + i * 0.78;
      const ch = new THREE.Group();
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.07, 0.48), chairMat);
      seat.position.y = 0.4;
      ch.add(seat);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.42, 0.07), chairMat);
      back.position.set(0, 0.62, 0.2);
      ch.add(back);
      for (const lx of [-0.2, 0.2]) {
        for (const lz of [-0.18, 0.18]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.025, 0.4, 5), chairMat);
          leg.position.set(lx, 0.2, lz);
          ch.add(leg);
        }
      }
      ch.position.set(cx, 0.05, propZ + 0.08);
      this.environmentGroup.add(ch);
      shadows.push({ x: cx, z: propZ + 0.08, sx: 0.72, sz: 0.72, y: 0.055 });
    }

    // 3. Sleek low-profile covered team bench (4 seats + translucent canopy)
    const benchX = pitch.halfL * 0.24;
    const bench = new THREE.Group();
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x3b4654, roughness: 0.4, metalness: 0.65 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xcfe0f0,
      transparent: true,
      opacity: 0.36,
      roughness: 0.18,
      metalness: 0.1,
      side: THREE.DoubleSide,
    });
    const benchFloor = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.08, 0.96), frameMat);
    benchFloor.position.y = 0.04;
    bench.add(benchFloor);
    for (let i = 0; i < 4; i++) {
      const bs = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 0.42), chairMat);
      bs.position.set(-0.96 + i * 0.64, 0.42, -0.04);
      bench.add(bs);
    }
    const benchBar = new THREE.Mesh(new THREE.BoxGeometry(2.82, 0.08, 0.08), frameMat);
    benchBar.position.set(0, 1.32, 0.42);
    bench.add(benchBar);
    for (const px of [-1.38, 1.38]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.3, 0.08), frameMat);
      post.position.set(px, 0.67, 0.42);
      bench.add(post);
      const frontStrut = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.15, 0.07), frameMat);
      frontStrut.position.set(px, 0.58, -0.4);
      bench.add(frontStrut);
    }
    const canopy = new THREE.Mesh(new THREE.PlaneGeometry(2.86, 1.05), glassMat);
    canopy.rotation.x = -Math.PI / 2 - 0.18;
    canopy.position.set(0, 1.24, 0.0);
    bench.add(canopy);
    const backGlass = new THREE.Mesh(new THREE.PlaneGeometry(2.84, 1.25), glassMat);
    backGlass.position.set(0, 0.68, 0.43);
    bench.add(backGlass);
    bench.position.set(benchX, 0.05, propZ + 0.06);
    this.environmentGroup.add(bench);
    shadows.push({ x: benchX, z: propZ + 0.06, sx: 3.3, sz: 1.5, y: 0.055 });

    // 4. Compact 2-tier metal football rack holding 6 miniature footballs
    const rackX = pitch.halfL * 0.48;
    const rack = new THREE.Group();
    const rackMat = new THREE.MeshStandardMaterial({ color: 0x3b4450, roughness: 0.4, metalness: 0.7 });
    const miniBallMat = new THREE.MeshStandardMaterial({ map: this.ballTex, roughness: 0.3 });
    const miniBallGeo = new THREE.SphereGeometry(0.16, 10, 8);
    for (const rx of [-0.52, 0.52]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.72, 0.44), rackMat);
      side.position.set(rx, 0.38, 0);
      rack.add(side);
    }
    for (const ty of [0.22, 0.56]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.05, 0.4), rackMat);
      bar.position.set(0, ty, 0);
      rack.add(bar);
      for (const bx of [-0.32, 0, 0.32]) {
        const mb = new THREE.Mesh(miniBallGeo, miniBallMat);
        mb.position.set(bx, ty + 0.16, 0);
        rack.add(mb);
      }
    }
    rack.position.set(rackX, 0.05, propZ + 0.05);
    this.environmentGroup.add(rack);
    shadows.push({ x: rackX, z: propZ + 0.05, sx: 1.45, sz: 0.9, y: 0.055 });

    this._addInstancedContactShadows(shadows, this.environmentGroup);
  }

  // ==================== ARENA 4: GERÇEKÇİ MOD — EVENING FLOODLIT STADIUM ====================
  _buildGercekciArena(pitch, sidesSwapped = false) {
    const L = pitch.halfL * 2;
    const W = pitch.halfW * 2;
    const gDepth = pitch.goalDepth;
    const rng = createSeededRng(2099);

    // 1. Lush emerald striped regulation pitch + crisp white markings (NO walls, NO corner bumpers)
    const playable = new THREE.Mesh(
      new THREE.PlaneGeometry(L, W),
      new THREE.MeshStandardMaterial({ map: createHalisahaTurfTexture(pitch), roughness: 0.84, metalness: 0.0 })
    );
    playable.rotation.x = -Math.PI / 2;
    playable.position.y = 0.0;
    this.pitchGroup.add(playable);

    // Slightly wider grass surround border (0.9m green apron right around touchlines)
    const turfSkirt = new THREE.Mesh(
      new THREE.PlaneGeometry(L + 2.4, W + 2.2),
      new THREE.MeshStandardMaterial({ color: 0x3b8f42, roughness: 0.9 })
    );
    turfSkirt.rotation.x = -Math.PI / 2;
    turfSkirt.position.y = -0.02;
    this.environmentGroup.add(turfSkirt);

    // Sleek dark slate-blue synthetic stadium perimeter apron
    const synthApron = new THREE.Mesh(
      new THREE.PlaneGeometry(L + 95, W + 95),
      new THREE.MeshStandardMaterial({ color: 0x314358, roughness: 0.88, metalness: 0.06 })
    );
    synthApron.rotation.x = -Math.PI / 2;
    synthApron.position.y = -0.06;
    this.environmentGroup.add(synthApron);

    // Classic white sloped goals + curved GK rail (zero walls, zero corner bumpers!)
    for (const sx of [-1, 1]) {
      this._buildStylizedGoal(pitch, sx, sidesSwapped);
    }

    // 4 crisp red corner flags right at exact pitch corners
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.3 });
    const flagMat = new THREE.MeshStandardMaterial({ color: 0xef4444, side: THREE.DoubleSide, roughness: 0.45 });
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.12, 6), poleMat);
        pole.position.set(sx * pitch.halfL, 0.56, sz * pitch.halfW);
        this.pitchGroup.add(pole);
        const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.28), flagMat);
        flag.position.set(sx * pitch.halfL - sx * 0.21, 0.98, sz * pitch.halfW);
        this.pitchGroup.add(flag);
      }
    }

    // 2. 4-Sided Dark Charcoal PlanBall Pitchside Advertising Boards + Two Dugout Shelters
    const adTex = this._getCached('stadiumAdTex', () => createPlanBallStadiumBoardTexture());
    const adBackMat = new THREE.MeshStandardMaterial({ color: 0x1e242e, roughness: 0.7 });
    const adFaceMat = new THREE.MeshStandardMaterial({ map: adTex, roughness: 0.36, metalness: 0.08 });
    const addAdRow = (cx, cz, length, panelCount, rotY, tiltX = -0.25, height = 0.62) => {
      const pw = length / panelCount;
      const g = new THREE.Group();
      g.position.set(cx, 0, cz);
      g.rotation.y = rotY;
      for (let i = 0; i < panelCount; i++) {
        const px = -length * 0.5 + pw * (i + 0.5);
        const p = new THREE.Mesh(
          new THREE.BoxGeometry(pw - 0.015, height, 0.14),
          [adBackMat, adBackMat, adBackMat, adBackMat, adFaceMat, adBackMat]
        );
        p.position.set(px, height * 0.48 + 0.04, 0);
        p.rotation.x = tiltX;
        g.add(p);
      }
      this.environmentGroup.add(g);
    };

    // Bottom foreground (+Z): continuous low-profile camera-facing row (zero pitch obstruction!)
    const botZ = pitch.halfW + 1.85;
    addAdRow(0, botZ, L + 2.2, 10, 0, -0.34, 0.58);

    // Top (-Z): two segments flanking center opening for two covered player dugout shelters
    const topZ = -(pitch.halfW + 2.15);
    const sideSegW = Math.max(4.5, (L - 7.8) * 0.5);
    addAdRow(-(L * 0.5 - sideSegW * 0.5 + 0.6), topZ, sideSegW, 4, 0, -0.18, 0.66);
    addAdRow(L * 0.5 - sideSegW * 0.5 + 0.6, topZ, sideSegW, 4, 0, -0.18, 0.66);

    // Left (-X) & Right (+X) side pitchside boards outside goal pocket depth
    const sideX = pitch.halfL + gDepth + 1.8;
    addAdRow(-sideX, 0, W + 2.2, 6, Math.PI / 2, -0.18, 0.62);
    addAdRow(sideX, 0, W + 2.2, 6, -Math.PI / 2, -0.18, 0.62);

    // Two subtle covered player dugout shelters flanking halfway line on top (-Z) apron
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x384454, roughness: 0.4, metalness: 0.6 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xcbe0f5,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      roughness: 0.16,
    });
    const seatMat = new THREE.MeshStandardMaterial({ color: 0x8ea0b5, roughness: 0.5 });
    const dashMat = new THREE.MeshBasicMaterial({ color: 0xe6eef6, transparent: true, opacity: 0.7 });
    for (const sx of [-1, 1]) {
      const dx = sx * 2.5;
      const dugout = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.08, 1.0), frameMat);
      base.position.y = 0.04;
      dugout.add(base);
      for (let i = 0; i < 4; i++) {
        const s = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.12, 0.4), seatMat);
        s.position.set(-1.05 + i * 0.7, 0.36, -0.05);
        dugout.add(s);
      }
      for (const px of [-1.52, 1.52]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.15, 0.08), frameMat);
        post.position.set(px, 0.6, -0.44);
        dugout.add(post);
      }
      const canopy = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.1), glassMat);
      canopy.rotation.x = -Math.PI / 2 + 0.18;
      canopy.position.set(0, 1.12, 0.0);
      dugout.add(canopy);
      const backP = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.08), glassMat);
      backP.position.set(0, 0.58, -0.46);
      dugout.add(backP);
      dugout.position.set(dx, 0, topZ - 0.15);
      this.environmentGroup.add(dugout);

      // Subtle white technical-area box line on synthetic apron
      const tech = new THREE.Mesh(new THREE.PlaneGeometry(3.5, 0.07), dashMat);
      tech.rotation.x = -Math.PI / 2;
      tech.position.set(dx, 0.006, topZ + 0.65);
      this.environmentGroup.add(tech);
    }

    // 3. Sleek 2-Tier Concrete/Steel Stadium Grandstands (Top -Z, Left -X, Right +X — Bottom +Z open!)
    const crowdMatrices = [];
    const crowdColors = [];
    const dummy = new THREE.Object3D();
    const specPalette = [
      0xe05252, 0x3b82f6, 0xf59e0b, 0xf8fafc, 0x22c55e, 0xec4899,
      0x94a3b8, 0xf97316, 0x1d4ed8, 0xd97706, 0xe2e8f0, 0x60a5fa,
    ];
    const concreteDeck = new THREE.MeshStandardMaterial({ color: 0x455366, roughness: 0.88 });
    const fasciaMat = new THREE.MeshStandardMaterial({ color: 0xaab4c2, roughness: 0.68 });
    const tunnelMat = new THREE.MeshStandardMaterial({ color: 0x1b2330, roughness: 0.95 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x5c6a7d, roughness: 0.55, metalness: 0.25 });
    const roofTrim = new THREE.MeshStandardMaterial({ color: 0x9aa6b5, roughness: 0.45, metalness: 0.35 });
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x3d4858, roughness: 0.5, metalness: 0.5 });

    const buildStand = (cx, cz, length, rotY, addRoof = true, tunnelCount = 1) => {
      const stand = new THREE.Group();
      stand.position.set(cx, 0, cz);
      stand.rotation.y = rotY;
      stand.updateMatrixWorld(true);

      const lowerRows = 6;
      const upperRows = 6;
      const rowH = 0.54;
      const rowD = 0.72;
      const fasciaH = 0.95;

      // Solid backing shell & side walls
      const totalD = (lowerRows + upperRows + 2) * rowD + 1.0;
      const totalH = (lowerRows + upperRows) * rowH + fasciaH + 1.6;
      const backWall = new THREE.Mesh(new THREE.BoxGeometry(length + 0.4, totalH, 0.8), concreteDeck);
      backWall.position.set(0, totalH * 0.5, -totalD * 0.5 - 0.35);
      stand.add(backWall);

      // Front low pitchside concrete wall
      const frontWall = new THREE.Mesh(new THREE.BoxGeometry(length + 0.2, 0.88, 0.4), fasciaMat);
      frontWall.position.set(0, 0.44, totalD * 0.5 - 0.2);
      stand.add(frontWall);

      const addTierRow = (rIdx, yBase, zFront, tierTag) => {
        const z = zFront - rIdx * rowD;
        const step = new THREE.Mesh(new THREE.BoxGeometry(length, rowH, rowD + 0.06), concreteDeck);
        step.position.set(0, yBase + rIdx * rowH + rowH * 0.5, z);
        stand.add(step);

        // Populate spectators into single global InstancedMesh buffer
        const cols = Math.floor(length / 0.58);
        for (let ci = 0; ci < cols; ci++) {
          const lx = -length * 0.48 + (ci / Math.max(1, cols - 1)) * length * 0.96;
          // Leave clean aisle staircases every ~6.5 units
          const nearAisle = Math.abs(((lx + length * 0.5) % 6.5) - 3.25) < 0.42;
          // Leave dark vomitory tunnel opening in center of lower/upper tier
          const inTunnel =
            tunnelCount === 1
              ? Math.abs(lx) < 1.15 && rIdx < 3 && tierTag === 'lower'
              : (Math.abs(lx - length * 0.25) < 1.0 || Math.abs(lx + length * 0.25) < 1.0) && rIdx < 3;
          if (nearAisle || inTunnel || rng() < 0.14) continue;

          dummy.position.set(lx, yBase + (rIdx + 1) * rowH + 0.21, z + (rng() - 0.5) * 0.1);
          dummy.rotation.set(0, rng() * 0.5 - 0.25, 0);
          const sc = 0.88 + rng() * 0.24;
          dummy.scale.set(sc, sc, sc);
          dummy.updateMatrix();

          const worldMat = new THREE.Matrix4().multiplyMatrices(stand.matrixWorld, dummy.matrix);
          crowdMatrices.push(worldMat);
          crowdColors.push(specPalette[Math.floor(rng() * specPalette.length)]);
        }
      };

      const zFrontLower = totalD * 0.5 - 0.6;
      for (let r = 0; r < lowerRows; r++) addTierRow(r, 0.4, zFrontLower, 'lower');

      // Mid-level pale concrete fascia band
      const midY = 0.4 + lowerRows * rowH;
      const midZ = zFrontLower - lowerRows * rowD - 0.3;
      const midFascia = new THREE.Mesh(new THREE.BoxGeometry(length + 0.2, fasciaH, 0.55), fasciaMat);
      midFascia.position.set(0, midY + fasciaH * 0.5, midZ);
      stand.add(midFascia);

      // Recessed dark entrance tunnel mouths tucked cleanly into lower concrete deck
      const tOffsets = tunnelCount === 1 ? [0] : [-length * 0.25, length * 0.25];
      for (const tx of tOffsets) {
        const tun = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.45, 0.32), tunnelMat);
        tun.position.set(tx, 1.15, zFrontLower - 0.58);
        stand.add(tun);
      }

      const zFrontUpper = midZ - 0.65;
      for (let r = 0; r < upperRows; r++) addTierRow(r, midY + fasciaH * 0.45, zFrontUpper, 'upper');

      // Overhanging steel roof canopy over upper tier
      if (addRoof) {
        const roofY = midY + fasciaH * 0.45 + upperRows * rowH + 2.15;
        const roofD = upperRows * rowD + 2.6;
        const roofZ = zFrontUpper - roofD * 0.42;
        const canopy = new THREE.Mesh(new THREE.BoxGeometry(length + 0.6, 0.32, roofD), roofMat);
        canopy.position.set(0, roofY, roofZ);
        canopy.rotation.x = 0.08;
        stand.add(canopy);
        const lip = new THREE.Mesh(new THREE.BoxGeometry(length + 0.64, 0.42, 0.26), roofTrim);
        lip.position.set(0, roofY - 0.16, roofZ + roofD * 0.5);
        stand.add(lip);

        const colCount = Math.max(3, Math.round(length / 7.5));
        for (let ci = 0; ci < colCount; ci++) {
          const px = -length * 0.46 + (ci / Math.max(1, colCount - 1)) * length * 0.92;
          const col = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 2.5, 6), pillarMat);
          col.position.set(px, roofY - 1.25, roofZ - roofD * 0.38);
          stand.add(col);
        }
      }

      this.environmentGroup.add(stand);
    };

    const backStandZ = -(pitch.halfW + 9.2);
    const sideStandX = pitch.halfL + gDepth + 9.2;
    buildStand(0, backStandZ, L + 5.0, 0, true, 1);
    buildStand(-sideStandX, -0.5, W + 4.0, Math.PI / 2, true, 1);
    buildStand(sideStandX, -0.5, W + 4.0, -Math.PI / 2, true, 1);
    // Mitered diagonal corner stands sealing the stadium bowl seamlessly
    const cornerOffX = pitch.halfL + gDepth + 4.15;
    const cornerOffZ = -(pitch.halfW + 4.75);
    buildStand(-cornerOffX, cornerOffZ, 11.2, Math.PI * 0.25, false, 0);
    buildStand(cornerOffX, cornerOffZ, 11.2, -Math.PI * 0.25, false, 0);

    // Build ALL spectators across all 5 stand sections in ONE single InstancedMesh draw call!
    if (crowdMatrices.length > 0) {
      const specGeo = new THREE.BoxGeometry(0.28, 0.44, 0.24);
      const specMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 });
      const crowdInst = new THREE.InstancedMesh(specGeo, specMat, crowdMatrices.length);
      const col = new THREE.Color();
      for (let i = 0; i < crowdMatrices.length; i++) {
        crowdInst.setMatrixAt(i, crowdMatrices[i]);
        col.setHex(crowdColors[i]);
        crowdInst.setColorAt(i, col);
      }
      crowdInst.instanceMatrix.needsUpdate = true;
      if (crowdInst.instanceColor) crowdInst.instanceColor.needsUpdate = true;
      this.environmentGroup.add(crowdInst);
    }

    // 4. Four Tall Stadium Floodlight Pylons rising cleanly above the roof canopies + additive light beams
    const pylonCoords = [
      { x: -(pitch.halfL + gDepth + 9.8), z: -(pitch.halfW + 12.2), h: 17.5 },
      { x: -(pitch.halfL * 0.56), z: -(pitch.halfW + 15.8), h: 19.2 },
      { x: pitch.halfL * 0.56, z: -(pitch.halfW + 15.8), h: 19.2 },
      { x: pitch.halfL + gDepth + 9.8, z: -(pitch.halfW + 12.2), h: 17.5 },
    ];
    const mastMat = new THREE.MeshStandardMaterial({ color: 0x5c6a7d, roughness: 0.4, metalness: 0.65 });
    const housingMat = new THREE.MeshStandardMaterial({ color: 0x262f3b, roughness: 0.45, metalness: 0.55 });
    const ledMat = new THREE.MeshBasicMaterial({ color: 0xfff8dc });
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfff2c6,
      transparent: true,
      opacity: 0.08,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    for (const pc of pylonCoords) {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.42, pc.h, 8), mastMat);
      mast.position.set(pc.x, pc.h * 0.5, pc.z);
      this.environmentGroup.add(mast);

      const head = new THREE.Group();
      head.position.set(pc.x, pc.h + 0.4, pc.z);
      head.lookAt(0, 0.5, 0);

      const panel = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.2, 0.35), housingMat);
      head.add(panel);
      for (let col = 0; col < 5; col++) {
        for (let row = 0; row < 4; row++) {
          const bulb = new THREE.Mesh(new THREE.CircleGeometry(0.18, 8), ledMat);
          bulb.position.set(-1.1 + col * 0.55, -0.72 + row * 0.48, 0.19);
          head.add(bulb);
        }
      }
      const beam = new THREE.Mesh(new THREE.ConeGeometry(5.2, 16.5, 16, 1, true), beamMat);
      beam.position.set(0, 0, 8.2);
      beam.rotation.x = -Math.PI / 2;
      head.add(beam);
      this.environmentGroup.add(head);
    }
  }

  // ==================== ARENA 3: ORMAN (PURE NATURAL MEADOW & WOODEN LOG GOALS) ====================
  _buildOrmanArena(pitch, sidesSwapped = false) {
    const L = pitch.halfL * 2;
    const W = pitch.halfW * 2;
    const gHalfW = pitch.goalHalfW;
    const gDepth = pitch.goalDepth;
    const rng = createSeededRng(9123);

    // 1. PURE uniform natural meadow grass — strictly NO stripes, NO white lines, NO dirt circles!
    const grass = new THREE.Mesh(
      new THREE.PlaneGeometry(L, W),
      new THREE.MeshStandardMaterial({ map: createPureMeadowGrassTexture(pitch), roughness: 0.92, metalness: 0.0 })
    );
    grass.rotation.x = -Math.PI / 2;
    grass.position.y = 0.0;
    this.pitchGroup.add(grass);

    // Wide surrounding sunlit forest meadow floor (strictly in environmentGroup)
    const meadow = new THREE.Mesh(
      new THREE.PlaneGeometry(L + 110, W + 110),
      new THREE.MeshStandardMaterial({ color: 0x5f9640, roughness: 0.96, metalness: 0.0 })
    );
    meadow.rotation.x = -Math.PI / 2;
    meadow.position.y = -0.05;
    this.environmentGroup.add(meadow);

    // Winding sandy-brown dirt forest trail curving behind top fence into the distant woods
    const trailMat = new THREE.MeshStandardMaterial({ color: 0xb58e60, roughness: 0.96 });
    const trailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-(pitch.halfL + 11), 0.01, -pitch.halfW * 0.2),
      new THREE.Vector3(-(pitch.halfL + 4.5), 0.01, -(pitch.halfW + 3.2)),
      new THREE.Vector3(-pitch.halfL * 0.2, 0.01, -(pitch.halfW + 3.6)),
      new THREE.Vector3(pitch.halfL * 0.05, 0.01, -(pitch.halfW + 9.2)),
      new THREE.Vector3(-pitch.halfL * 0.06, 0.01, -(pitch.halfW + 18.5)),
    ]);
    const mainTrail = new THREE.Mesh(new THREE.TubeGeometry(trailCurve, 28, 1.35, 6, false), trailMat);
    mainTrail.scale.set(1, 0.03, 1);
    mainTrail.position.y = -0.01;
    this.environmentGroup.add(mainTrail);

    // Subtle organic dirt clearing patches outside right side & bottom center (soft rounded ovals, never sharp rectangles)
    const sidePath = new THREE.Mesh(new THREE.CircleGeometry(3.8, 16), trailMat);
    sidePath.rotation.x = -Math.PI / 2;
    sidePath.scale.set(1.25, 0.52, 1);
    sidePath.position.set(pitch.halfL + 5.9, -0.025, 0.2);
    this.environmentGroup.add(sidePath);
    const frontPath = new THREE.Mesh(new THREE.CircleGeometry(3.4, 18), trailMat);
    frontPath.rotation.x = -Math.PI / 2;
    frontPath.scale.set(1.15, 0.65, 1);
    frontPath.position.set(0.2, -0.03, pitch.halfW + 2.45);
    this.environmentGroup.add(frontPath);

    // Keep the 4 inside-pitch quarter-circle corner bumpers (unchanged physics radius!)
    this._buildArenaCornerBumpers(pitch, 'orman', sidesSwapped);

    // 2. Rustic wooden tree-log goals matching exact regulation goal width/height/depth + hemp net
    for (const sx of [-1, 1]) {
      this._buildWoodenLogGoal(pitch, sx, sidesSwapped);
    }

    // 3. Flush rustic wooden log & X-cross-rail perimeter fence (top -Z, left -X, right +X)
    const barkTex = this._getCached('woodBarkTex', () => createWoodBarkTexture());
    const woodMat = new THREE.MeshStandardMaterial({ map: barkTex, roughness: 0.9, color: 0xb68a62 });
    const fenceH = 1.24;
    const postPositions = [];

    const addRusticFenceSpan = (cx, cz, len, isAlongX) => {
      const bayCount = Math.max(1, Math.round(len / 3.4));
      const bayLen = len / bayCount;
      for (let i = 0; i <= bayCount; i++) {
        const off = -len * 0.5 + i * bayLen;
        postPositions.push(isAlongX ? [cx + off, cz] : [cx, cz + off]);
      }

      // Top & bottom horizontal rails
      for (const ry of [0.28, fenceH - 0.14]) {
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.08, len, 7), woodMat);
        if (isAlongX) rail.rotation.z = Math.PI / 2;
        else rail.rotation.x = Math.PI / 2;
        rail.position.set(cx, ry, cz);
        this.environmentGroup.add(rail);
      }

      // X-shaped diagonal cross-braces inside every fence bay
      const diagH = fenceH - 0.42;
      const diagLen = Math.hypot(bayLen, diagH);
      const diagAng = Math.atan2(diagH, bayLen);
      const diagGeo = new THREE.CylinderGeometry(0.05, 0.05, diagLen, 6);
      for (let b = 0; b < bayCount; b++) {
        const midOff = -len * 0.5 + bayLen * (b + 0.5);
        for (const s of [-1, 1]) {
          const brace = new THREE.Mesh(diagGeo, woodMat);
          if (isAlongX) {
            brace.position.set(cx + midOff, 0.28 + diagH * 0.5, cz);
            brace.rotation.z = Math.PI / 2 - s * diagAng;
          } else {
            brace.position.set(cx, 0.28 + diagH * 0.5, cz + midOff);
            brace.rotation.x = Math.PI / 2 - s * diagAng;
          }
          this.environmentGroup.add(brace);
        }
      }
    };

    // Unbroken top (-Z) rustic fence flush right along top boundary
    addRusticFenceSpan(0, -(pitch.halfW + 0.12), L + 0.24, true);

    // Flush left (-X) & right (+X) fences wrapping seamlessly behind wooden log goal pockets
    const wingLen = pitch.halfW - gHalfW;
    for (const sx of [-1, 1]) {
      const xFlush = sx * (pitch.halfL + 0.12);
      const xPocket = sx * (pitch.halfL + gDepth + 0.16);
      for (const sz of [-1, 1]) {
        addRusticFenceSpan(xFlush, sz * (gHalfW + wingLen * 0.5), wingLen + 0.12, false);
        addRusticFenceSpan(sx * (pitch.halfL + gDepth * 0.5 + 0.08), sz * (gHalfW + 0.12), gDepth + 0.2, true);
      }
      addRusticFenceSpan(xPocket, 0, gHalfW * 2 + 0.24, false);
    }

    this._addInstancedPosts(postPositions, 0.11, fenceH + 0.1, 0x875c36, 0, this.environmentGroup);

    // 4. Continuous bottom foreground row of 10 rustic wood/forest-green PlanBall boards (ZERO middle gap!)
    const panelCount = 10;
    const panelW = L / panelCount;
    const seq = ['green', 'wood', 'green', 'wood', 'green', 'green', 'wood', 'green', 'wood', 'green'];
    const boardH = 0.66;
    const zBoard = pitch.halfW + 0.48;
    const woodTrim = new THREE.MeshStandardMaterial({ color: 0x6b4626, roughness: 0.88 });
    const bShadows = [];
    for (let i = 0; i < panelCount; i++) {
      const variant = seq[i % seq.length];
      const tex = this._getCached(`rusticBoard_${variant}`, () => createPlanBallRusticBoardTexture(variant));
      const fMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.68 });
      const px = -pitch.halfL + panelW * (i + 0.5);
      const panel = new THREE.Mesh(
        new THREE.BoxGeometry(panelW - 0.01, boardH, 0.16),
        [woodTrim, woodTrim, woodTrim, woodTrim, fMat, woodTrim]
      );
      panel.position.set(px, boardH * 0.46 + 0.04, zBoard);
      panel.rotation.x = -0.36;
      this.environmentGroup.add(panel);
      bShadows.push({ x: px, z: zBoard + 0.14, sx: panelW * 1.04, sz: 0.72, y: 0.01 });
    }
    this._addInstancedContactShadows(bShadows, this.environmentGroup);

    // 5. Soft layered blue-green distant mountain hills along the far horizon (-Z)
    const hillDefs = [
      { x: -pitch.halfL * 1.25, z: -(pitch.halfW + 46), r: 22, h: 11.5, c: 0x6d9986 },
      { x: -pitch.halfL * 0.35, z: -(pitch.halfW + 52), r: 26, h: 14.5, c: 0x7ca797 },
      { x: pitch.halfL * 0.55, z: -(pitch.halfW + 48), r: 24, h: 12.8, c: 0x6d9986 },
      { x: pitch.halfL * 1.38, z: -(pitch.halfW + 44), r: 20, h: 10.8, c: 0x7aa492 },
    ];
    for (const hd of hillDefs) {
      const hill = new THREE.Mesh(
        new THREE.ConeGeometry(hd.r, hd.h, 12),
        new THREE.MeshStandardMaterial({ color: hd.c, roughness: 0.98, flatShading: true })
      );
      hill.position.set(hd.x, hd.h * 0.42, hd.z);
      hill.scale.set(1.5, 1, 0.55);
      this.environmentGroup.add(hill);
    }

    // 6. Instanced layered pine trees & rounded multi-sphere oak trees framing top, left & right
    const pineTrees = [];
    const oakTrees = [];
    const backSpan = L + 22;
    for (let i = 0; i < 16; i++) {
      const tx = -backSpan * 0.5 + (i / 15) * backSpan;
      const tz = -(pitch.halfW + 5.8 + (i % 3) * 3.8 + rng() * 1.8);
      if (Math.abs(tx) < 2.8 && tz > -(pitch.halfW + 10.5)) continue; // Keep winding trail clear
      const entry = { x: tx, z: tz, s: 0.95 + rng() * 0.52, rot: rng() * Math.PI };
      if (i % 3 === 1) oakTrees.push(entry);
      else pineTrees.push(entry);
    }
    for (const sx of [-1, 1]) {
      for (let j = 0; j < 6; j++) {
        const tz = -pitch.halfW * 0.9 + (j / 5) * (W + 4);
        const tx = sx * (pitch.halfL + gDepth + 4.8 + (j % 2) * 3.2 + rng() * 1.5);
        const entry = { x: tx, z: tz, s: 0.92 + rng() * 0.46, rot: rng() * Math.PI };
        if (j % 2 === 0) pineTrees.push(entry);
        else oakTrees.push(entry);
      }
    }
    // Distant horizon pine treeline
    for (let d = 0; d < 18; d++) {
      const tx = -(L * 1.05) + (d / 17) * (L * 2.1);
      const tz = -(pitch.halfW + 20 + rng() * 8);
      pineTrees.push({ x: tx, z: tz, s: 1.3 + rng() * 0.65, rot: rng() * Math.PI });
    }
    this._addInstancedPineTrees(pineTrees, [0x2f6d3a, 0x3f7f42, 0x265c32], this.environmentGroup);
    this._addInstancedRoundedTrees(oakTrees, [0x4c8a3a, 0x679e43, 0x3e7732], this.environmentGroup);

    // 7. Instanced mossy boulders & low fern tufts (leaving bottom center open & unobstructed!)
    const boulders = [
      { x: -(pitch.halfL * 0.58), z: -(pitch.halfW + 2.8), s: 1.15 },
      { x: -(pitch.halfL * 0.36), z: -(pitch.halfW + 3.8), s: 0.78 },
      { x: pitch.halfL * 0.66, z: -(pitch.halfW + 3.1), s: 1.05 },
      { x: -(pitch.halfL + gDepth + 3.2), z: -pitch.halfW * 0.42, s: 0.95 },
      { x: pitch.halfL + gDepth + 3.0, z: -pitch.halfW * 0.38, s: 0.92 },
      { x: -(pitch.halfL * 0.78), z: pitch.halfW + 2.6, s: 0.65 },
      { x: pitch.halfL * 0.78, z: pitch.halfW + 2.6, s: 0.68 },
    ];
    this._addInstancedBoulders(boulders, this.environmentGroup);

    const ferns = [
      { x: -(pitch.halfL * 0.95), z: -(pitch.halfW + 1.45), s: 0.9 },
      { x: -(pitch.halfL * 0.48), z: -(pitch.halfW + 1.55), s: 0.85 },
      { x: pitch.halfL * 0.44, z: -(pitch.halfW + 1.5), s: 0.88 },
      { x: pitch.halfL * 0.9, z: -(pitch.halfW + 1.55), s: 0.92 },
      { x: -(pitch.halfL * 0.66), z: pitch.halfW + 2.55, s: 0.78 },
      { x: -(pitch.halfL * 0.36), z: pitch.halfW + 2.6, s: 0.7 },
      { x: pitch.halfL * 0.36, z: pitch.halfW + 2.6, s: 0.7 },
      { x: pitch.halfL * 0.66, z: pitch.halfW + 2.55, s: 0.78 },
    ];
    this._addInstancedBushes(ferns, [0x478c36, 0x5ba33f], this.environmentGroup);

    // 8. Low-poly wooden picnic table & attached log benches outside top-left fence
    const tableX = -(pitch.halfL * 0.84);
    const tableZ = -(pitch.halfW + 2.45);
    const table = new THREE.Group();
    const plankMat = new THREE.MeshStandardMaterial({ color: 0xa47448, roughness: 0.86 });
    const legMat = new THREE.MeshStandardMaterial({ color: 0x734d2c, roughness: 0.9 });
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.14, 0.92), plankMat);
    top.position.y = 0.76;
    table.add(top);
    for (const bx of [-0.78, 0.78]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.74, 0.78), legMat);
      leg.position.set(bx, 0.37, 0);
      table.add(leg);
    }
    for (const sz of [-0.72, 0.72]) {
      const bench = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.12, 0.36), plankMat);
      bench.position.set(0, 0.44, sz);
      table.add(bench);
      for (const bx of [-0.78, 0.78]) {
        const bleg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.42, 0.28), legMat);
        bleg.position.set(bx, 0.21, sz);
        table.add(bleg);
      }
    }
    table.position.set(tableX, 0, tableZ);
    table.rotation.y = 0.18;
    this.environmentGroup.add(table);
    this._addInstancedContactShadows([{ x: tableX, z: tableZ, sx: 3.1, sz: 2.35, y: 0.01 }], this.environmentGroup);
  }

  _buildWoodenLogGoal(pitch, signX, sidesSwapped = false) {
    const goalH = pitch.goalHeight || 3.15;
    const gHalfW = pitch.goalHalfW;
    const gDepth = pitch.goalDepth;
    const gx = signX * pitch.halfL;
    const postR = Math.min(PHYSICS.POST_RADIUS, 0.18);

    const barkTex = this._getCached('woodBarkTex', () => createWoodBarkTexture());
    const hempTex = this._getCached('hempNetTex', () => createHempNetTexture());
    const logMat = new THREE.MeshStandardMaterial({ map: barkTex, color: 0xb08256, roughness: 0.88 });
    const lashingMat = new THREE.MeshStandardMaterial({ color: 0x4b3320, roughness: 0.92 });
    const netMat = new THREE.MeshStandardMaterial({
      map: hempTex,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      roughness: 0.82,
    });

    // Subtle team strip along threshold line
    const teamColor = this._goalSideColor(signX, sidesSwapped);
    const strip = new THREE.Mesh(
      new THREE.PlaneGeometry(0.14, gHalfW * 2 - 0.5),
      new THREE.MeshBasicMaterial({
        color: teamColor,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    strip.rotation.x = -Math.PI / 2;
    strip.position.set(gx, 0.025, 0);
    this.pitchGroup.add(strip);

    const barLen = gHalfW * 2;
    const topDepth = gDepth * 0.42;
    const diagDx = gDepth - topDepth;
    const diagLen = Math.hypot(diagDx, goalH);
    const diagAngle = Math.atan2(diagDx, goalH);

    // Log crossbar & rear timber bars
    const crossbar = new THREE.Mesh(new THREE.CylinderGeometry(postR, postR * 1.04, barLen + 0.32, 10), logMat);
    crossbar.rotation.x = Math.PI / 2;
    crossbar.position.set(gx, goalH, 0);
    this.pitchGroup.add(crossbar);

    const rearTop = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, barLen, 8), logMat);
    rearTop.rotation.x = Math.PI / 2;
    rearTop.position.set(gx + signX * topDepth, goalH, 0);
    this.pitchGroup.add(rearTop);

    const rearBot = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, barLen, 8), logMat);
    rearBot.rotation.x = Math.PI / 2;
    rearBot.position.set(gx + signX * gDepth, 0.1, 0);
    this.pitchGroup.add(rearBot);

    for (const sz of [-1, 1]) {
      const gz = sz * gHalfW;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(postR, postR * 1.12, goalH + 0.16, 10), logMat);
      post.position.set(gx, goalH * 0.5, gz);
      this.pitchGroup.add(post);

      // Dark timber/rope corner lashing collar
      const knot = new THREE.Mesh(new THREE.TorusGeometry(postR * 1.05, 0.045, 6, 10), lashingMat);
      knot.position.set(gx, goalH - 0.04, gz);
      knot.rotation.x = Math.PI / 2;
      this.pitchGroup.add(knot);

      const topSide = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, topDepth, 8), logMat);
      topSide.rotation.z = Math.PI / 2;
      topSide.position.set(gx + signX * topDepth * 0.5, goalH, gz);
      this.pitchGroup.add(topSide);

      const botSide = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, gDepth, 8), logMat);
      botSide.rotation.z = Math.PI / 2;
      botSide.position.set(gx + signX * gDepth * 0.5, 0.1, gz);
      this.pitchGroup.add(botSide);

      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.095, diagLen, 8), logMat);
      strut.position.set(gx + signX * (topDepth + diagDx * 0.5), goalH * 0.5, gz);
      strut.rotation.z = signX * diagAngle;
      this.pitchGroup.add(strut);

      const sideShape = new THREE.Shape();
      if (signX > 0) {
        sideShape.moveTo(0, 0);
        sideShape.lineTo(gDepth, 0);
        sideShape.lineTo(topDepth, goalH);
        sideShape.lineTo(0, goalH);
      } else {
        sideShape.moveTo(0, 0);
        sideShape.lineTo(-gDepth, 0);
        sideShape.lineTo(-topDepth, goalH);
        sideShape.lineTo(0, goalH);
      }
      sideShape.closePath();
      const sGeo = new THREE.ShapeGeometry(sideShape);
      const sUv = sGeo.attributes.uv;
      for (let i = 0; i < sUv.count; i++) {
        sUv.setXY(i, sUv.getX(i) * 0.5, sUv.getY(i) * 0.5);
      }
      const sideNet = new THREE.Mesh(sGeo, netMat);
      sideNet.position.set(gx, 0, gz);
      this.pitchGroup.add(sideNet);
    }

    const topNet = new THREE.Mesh(new THREE.PlaneGeometry(topDepth, barLen), netMat);
    topNet.rotation.x = -Math.PI / 2;
    topNet.position.set(gx + signX * topDepth * 0.5, goalH, 0);
    this.pitchGroup.add(topNet);

    const backNet = new THREE.Mesh(new THREE.PlaneGeometry(barLen, diagLen), netMat);
    backNet.position.set(gx + signX * (topDepth + diagDx * 0.5), goalH * 0.5, 0);
    backNet.rotation.order = 'YXZ';
    backNet.rotation.y = signX > 0 ? Math.PI / 2 : -Math.PI / 2;
    backNet.rotation.x = -diagAngle;
    this.pitchGroup.add(backNet);

    this._buildGkRail(pitch, signX, 'rustic', sidesSwapped);
  }

  _addInstancedPineTrees(trees, palette = [0x2f6d3a, 0x3f7f42, 0x265c32], group = this.environmentGroup) {
    if (!trees || trees.length === 0) return;
    const dummy = new THREE.Object3D();
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.28, 1.8, 7);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b472b, roughness: 0.92 });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);

    const coneGeo = new THREE.ConeGeometry(1.0, 1.5, 7);
    const coneMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, flatShading: true });
    const tiers = new THREE.InstancedMesh(coneGeo, coneMat, trees.length * 3);
    const color = new THREE.Color();
    const shadows = [];

    trees.forEach((tr, i) => {
      const s = tr.s ?? 1;
      dummy.position.set(tr.x, 0.9 * s, tr.z);
      dummy.rotation.set(0, tr.rot ?? 0, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      const defs = [
        [2.05, 1.55, 1.25],
        [3.15, 1.22, 1.15],
        [4.12, 0.86, 1.05],
      ];
      defs.forEach(([ty, trR, tyS], k) => {
        dummy.position.set(tr.x, ty * s, tr.z);
        dummy.rotation.set(0, (tr.rot ?? 0) + k * 0.7, 0);
        dummy.scale.set(trR * s, tyS * s, trR * s);
        dummy.updateMatrix();
        const idx = i * 3 + k;
        tiers.setMatrixAt(idx, dummy.matrix);
        color.set(palette[(i + k) % palette.length]);
        tiers.setColorAt(idx, color);
      });
      shadows.push({ x: tr.x, z: tr.z, sx: 3.1 * s, sz: 3.1 * s, y: 0.01 });
    });
    trunks.instanceMatrix.needsUpdate = true;
    tiers.instanceMatrix.needsUpdate = true;
    if (tiers.instanceColor) tiers.instanceColor.needsUpdate = true;
    group.add(trunks);
    group.add(tiers);
    this._addInstancedContactShadows(shadows, group);
  }

  _addInstancedBoulders(boulders, group = this.environmentGroup) {
    if (!boulders || boulders.length === 0) return;
    const dummy = new THREE.Object3D();
    const geo = new THREE.DodecahedronGeometry(0.8, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, flatShading: true });
    const inst = new THREE.InstancedMesh(geo, mat, boulders.length);
    const pal = [0x8b9094, 0x767c80, 0x9aa09a];
    const col = new THREE.Color();
    const shadows = [];
    boulders.forEach((b, i) => {
      const s = b.s ?? 1;
      dummy.position.set(b.x, 0.36 * s, b.z);
      dummy.rotation.set(i * 0.3, i * 1.1, 0.2);
      dummy.scale.set(1.25 * s, 0.78 * s, 1.0 * s);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      col.setHex(pal[i % pal.length]);
      inst.setColorAt(i, col);
      shadows.push({ x: b.x, z: b.z, sx: 2.3 * s, sz: 1.9 * s, y: 0.01 });
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    group.add(inst);
    this._addInstancedContactShadows(shadows, group);
  }

  _applyViewOffset(w, h) {
    if (this.isMatchMode && (this.rightGutterPx > 0 || this.bottomGutterPx > 0)) {
      const compact = this._isCompactLandscape(w, h);
      const offsetX = Math.round(this.rightGutterPx * (compact ? 0.48 : 0.5));
      const offsetY = Math.round(this.bottomGutterPx * (compact ? 0.36 : 0.38));
      this.camera.setViewOffset(w, h, offsetX, offsetY, w, h);
    } else {
      this.camera.clearViewOffset();
    }
  }

  setLayoutInsets(inMatch, rightPx = 0, bottomPx = 0) {
    this.isMatchMode = Boolean(inMatch);
    this.rightGutterPx = this.isMatchMode ? Math.max(0, rightPx) : 0;
    this.bottomGutterPx = this.isMatchMode ? Math.max(0, bottomPx) : 0;
    const { w, h } = this._getViewportSize();
    this._applyViewOffset(w, h);
    this.camera.updateProjectionMatrix();
    if (this.lastPitchConfig) {
      this._updateCameraFraming(this.lastPitchConfig);
    }
  }

  _updateCameraFraming(pitch) {
    const { w, h } = this._getViewportSize();
    const aspect = Math.max(0.65, w / h);
    const vFov = (this.camera.fov * Math.PI) / 180;
    const hFov = 2 * Math.atan(Math.tan(vFov * 0.5) * aspect);

    if (this.isMatchMode && this._isCompactLandscape(w, h)) {
      // Tight mobile landscape framing so the pitch fills ~82%-90% of viewport height cleanly
      // while keeping both goals & R-GK completely clear of the right-hand controls!
      const availWFrac = Math.max(0.68, (w - this.rightGutterPx * 0.9) / w);
      const availHFrac = Math.max(0.75, (h - this.bottomGutterPx * 0.68) / h);
      const halfSpanX = pitch.halfL + (pitch.goalDepth || 2.8) + 1.1;
      const halfSpanZ = pitch.halfW + 1.85;
      const elev = 0.86;
      const distX = (halfSpanX / availWFrac) / Math.tan(hFov * 0.5);
      const distZ = ((halfSpanZ * Math.sin(elev)) / (availHFrac * 0.87)) / Math.tan(vFov * 0.5);
      const dist = Math.max(distX, distZ);
      this.baseCamPos.set(0, dist * Math.sin(elev), dist * Math.cos(elev));
      this.baseCamTarget.set(0, -0.35, 0.35);
      this.camera.position.copy(this.baseCamPos);
      this.camera.lookAt(this.baseCamTarget);
      return;
    }

    const availWFrac = this.isMatchMode ? Math.max(0.55, (w - this.rightGutterPx) / w) : 1.0;
    const availHFrac = this.isMatchMode ? Math.max(0.58, (h - this.bottomGutterPx - 14) / h) : 1.0;

    // Compute exact distance so both full goals (width) and pitch + sidelines (depth) fit inside the unobstructed play area
    const halfSpanX = pitch.halfL + (pitch.goalDepth || 2.8) + 2.6;
    const halfSpanZ = pitch.halfW + 4.4;
    const distX = (halfSpanX / availWFrac) / Math.tan(hFov * 0.5);
    const distZ = ((halfSpanZ * 1.18) / availHFrac) / Math.tan(vFov * 0.5);
    const dist = Math.max(distX, distZ) * (this.isMatchMode ? 1.0 : 1.02);

    // Classic elevated 3/4 isometric broadcast angle (~47 deg elevation)
    const elev = 0.82;
    const camY = dist * Math.sin(elev);
    const camZ = dist * Math.cos(elev);
    this.baseCamPos.set(0, camY, camZ);
    this.baseCamTarget.set(0, -0.4, 0.35);
    this.camera.position.copy(this.baseCamPos);
    this.camera.lookAt(this.baseCamTarget);
  }

  handleResize() {
    const { w, h } = this._getViewportSize();
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this._applyViewOffset(w, h);
    this.camera.updateProjectionMatrix();
    if (this.lastPitchConfig) {
      this._updateCameraFraming(this.lastPitchConfig);
    }
  }

  screenToGround(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    this._tmpNdc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(this._tmpNdc, this.camera);
    if (this.raycaster.ray.intersectPlane(this.groundPlane, this._tmpHit)) {
      return { x: this._tmpHit.x, z: this._tmpHit.z };
    }
    return null;
  }

  _createToyPlayerMesh(player, teamKits = DEFAULT_TEAM_KITS) {
    const blueKit = sanitizeKitId(teamKits?.blue, DEFAULT_TEAM_KITS.blue);
    const redKit = sanitizeKitId(teamKits?.red, DEFAULT_TEAM_KITS.red);
    const kitId = player.team === 'red' ? redKit : blueKit;
    const gkPalette = player.role === 'gk' ? pickGkKit(blueKit, redKit, player.team) : null;
    return buildToyCharacterMesh(THREE, {
      team: player.team,
      role: player.role,
      kitId,
      gkPalette,
      appearance: player.appearance,
      shadowTex: this.shadowTex,
    }).group;
  }

  // Zero-GC pooled 3D trajectory arrow rigs (supports horizontal curl + true 3D vertical chip/loft height!)
  _initArrowPool(poolSize = 10) {
    this.arrowSegments = 24;
    this.arrowBeadCount = 6;
    this.arrowPool = [];

    const headGeo = new THREE.ConeGeometry(0.32, 0.72, 10);
    const beadGeo = new THREE.SphereGeometry(0.16, 8, 6);
    const beadMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const segCount = this.arrowSegments + 1;
    const indices = [];
    for (let i = 0; i < this.arrowSegments; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }

    for (let i = 0; i < poolSize; i++) {
      const group = new THREE.Group();
      group.visible = false;

      const mat = new THREE.MeshBasicMaterial({
        color: 0xff5a36,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false,
      });

      // Flat ribbon strip (2 vertices per sample) updated in-place — zero allocation on drag!
      const positions = new Float32Array(segCount * 2 * 3);
      const uvs = new Float32Array(segCount * 2 * 2);
      for (let k = 0; k < segCount; k++) {
        const u = k / this.arrowSegments;
        uvs[k * 4] = u;
        uvs[k * 4 + 1] = 0;
        uvs[k * 4 + 2] = u;
        uvs[k * 4 + 3] = 1;
      }
      const ribbonGeo = new THREE.BufferGeometry();
      ribbonGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      ribbonGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      ribbonGeo.setIndex(indices);
      const ribbonMesh = new THREE.Mesh(ribbonGeo, mat);
      ribbonMesh.frustumCulled = false;
      group.add(ribbonMesh);

      const headMesh = new THREE.Mesh(headGeo, mat);
      group.add(headMesh);

      const beads = [];
      for (let b = 0; b < this.arrowBeadCount; b++) {
        const bm = new THREE.Mesh(beadGeo, beadMat);
        bm.visible = false;
        group.add(bm);
        beads.push(bm);
      }

      // Reusable sample point buffer for sample3DTrajectory
      const ptBuf = new Array(segCount);
      for (let k = 0; k < segCount; k++) ptBuf[k] = { x: 0, y: 0, z: 0 };

      this.arrowsGroup.add(group);
      this.arrowPool.push({
        group,
        mat,
        ribbonMesh,
        ribbonGeo,
        positions,
        headMesh,
        beads,
        ptBuf,
        key: '',
        totalLen: 0,
      });
    }
  }

  _updateArrowRig(rig, plan, isLocalHuman) {
    const isFts = plan.action === 'first_time_shot';
    const color =
      plan.action === 'shoot'
        ? ACTION_COLORS.shoot
        : isFts
          ? ACTION_COLORS.first_time_shot
          : plan.action === 'pass'
            ? ACTION_COLORS.pass
            : plan.action === 'dribble'
              ? ACTION_COLORS.dribble
              : isLocalHuman
                ? 0x00f0ff
                : 0xffffff;

    const key = `${plan.action}|${plan.p0.x.toFixed(2)},${plan.p0.z.toFixed(2)}|${plan.p2.x.toFixed(2)},${plan.p2.z.toFixed(2)}|${(plan.hitX || 0).toFixed(2)},${(plan.hitY || 0).toFixed(2)}|${isLocalHuman ? 1 : 0}`;
    if (rig.key !== key) {
      rig.key = key;
      rig.mat.color.setHex(color);
      rig.mat.opacity = isLocalHuman ? 0.96 : isFts ? 0.85 : 0.65;
      rig.mat.map = isFts ? this.ftsDashTex : null;
      rig.mat.needsUpdate = true;

      const sampled = sample3DTrajectory(plan, this.arrowSegments, rig.ptBuf);
      const pts = sampled.points;
      rig.totalLen = sampled.totalLength;
      const halfW = isLocalHuman ? (plan.action === 'shoot' || isFts ? 0.21 : 0.16) : isFts ? 0.16 : 0.11;
      const posArr = rig.positions;

      for (let i = 0; i <= this.arrowSegments; i++) {
        const p = pts[i];
        const prev = i > 0 ? pts[i - 1] : p;
        const next = i < this.arrowSegments ? pts[i + 1] : p;
        const tx = next.x - prev.x;
        const tz = next.z - prev.z;
        const tLen = Math.hypot(tx, tz) || 1;
        const nx = -tz / tLen;
        const nz = tx / tLen;
        const idx = i * 6;
        posArr[idx] = p.x + nx * halfW;
        posArr[idx + 1] = p.y;
        posArr[idx + 2] = p.z + nz * halfW;
        posArr[idx + 3] = p.x - nx * halfW;
        posArr[idx + 4] = p.y;
        posArr[idx + 5] = p.z - nz * halfW;
      }
      rig.ribbonGeo.attributes.position.needsUpdate = true;

      const end = pts[this.arrowSegments];
      const prev = pts[this.arrowSegments - 1];
      this._tmpDir.set(end.x - prev.x, end.y - prev.y, end.z - prev.z);
      if (this._tmpDir.lengthSq() < 1e-6) this._tmpDir.set(1, 0, 0);
      this._tmpDir.normalize();
      rig.headMesh.position.set(end.x, end.y + 0.04, end.z);
      rig.headMesh.quaternion.setFromUnitVectors(this._tmpUp, this._tmpDir);
      const headScale = isLocalHuman ? 1.0 : 0.72;
      rig.headMesh.scale.setScalar(headScale);
    }

    // Animate beads smoothly along cached 3D trajectory points (zero allocation!)
    const activeBeads = Math.min(this.arrowBeadCount, Math.max(2, Math.floor(rig.totalLen / 2.2)));
    const phase = (this.time * 0.55) % 1;
    const pts = rig.ptBuf;
    const bScale = isLocalHuman ? 0.95 : 0.65;
    for (let b = 0; b < this.arrowBeadCount; b++) {
      const bm = rig.beads[b];
      if (b >= activeBeads) {
        bm.visible = false;
        continue;
      }
      bm.visible = true;
      const f = ((b / activeBeads) + phase) % 1;
      const fi = f * this.arrowSegments;
      const i0 = Math.floor(fi);
      const i1 = Math.min(this.arrowSegments, i0 + 1);
      const alpha = fi - i0;
      bm.position.set(
        pts[i0].x + (pts[i1].x - pts[i0].x) * alpha,
        pts[i0].y + (pts[i1].y - pts[i0].y) * alpha + 0.04,
        pts[i0].z + (pts[i1].z - pts[i0].z) * alpha
      );
      bm.scale.setScalar(bScale);
    }
    rig.group.visible = true;
  }

  addShake(amount) {
    this.shakeAmount = Math.max(this.shakeAmount, amount);
  }

  _getParticleMat(colorHex) {
    let mat = this._particleMatCache.get(colorHex);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({ color: colorHex });
      this._particleMatCache.set(colorHex, mat);
    }
    return mat;
  }

  spawnBurst(x, z, color = 0xffffff, count = 10, speed = 5.5, confetti = false) {
    const palette = [0xff5a5f, 0xffd43b, 0x3b9dff, 0x51cf66, 0xcc5de8, 0xffffff];
    const geo = confetti ? this._particleConfettiGeo : this._particleSphereGeo;
    for (let i = 0; i < count; i++) {
      const mat = this._getParticleMat(confetti ? palette[i % palette.length] : color);
      const mesh = new THREE.Mesh(geo, mat);
      const angle = Math.random() * Math.PI * 2;
      const spd = (0.4 + Math.random() * 0.9) * speed;
      mesh.position.set(x, confetti ? 1.5 : 0.45, z);
      mesh.userData = {
        vx: Math.cos(angle) * spd,
        vy: (confetti ? 7.5 : 2.8) + Math.random() * (confetti ? 6 : 2.5),
        vz: Math.sin(angle) * spd,
        life: confetti ? 1.8 + Math.random() * 0.8 : 0.42 + Math.random() * 0.25,
        maxLife: confetti ? 2.4 : 0.65,
        confetti,
      };
      this.fxGroup.add(mesh);
      this.particles.push(mesh);
    }
  }

  spawnGoalConfetti(pitch, scoringTeam) {
    const gx = (scoringTeam === 'blue' ? 1 : -1) * pitch.halfL * 0.65;
    this.spawnBurst(gx, 0, 0xffd43b, 42, 9.0, true);
    this.spawnBurst(0, 0, 0xffffff, 28, 7.5, true);
  }

  syncAndRender(dt, snapshot, localPlayerId, previewPlan, mode = 'match') {
    this.time += dt;
    if (!snapshot) {
      this.renderer.render(this.scene, this.camera);
      return;
    }

    this.rebuildPitch(snapshot.pitch, snapshot.arena || DEFAULT_ARENA, Boolean(snapshot.sidesSwapped));

    const localPlayer = snapshot.players.find((p) => p.id === localPlayerId) || null;

    // Elevated overhead 3D camera only (gentle orbit on Main Menu)
    let sx = 0;
    let sy = 0;
    if (this.shakeAmount > 0.005) {
      sx = (Math.random() - 0.5) * this.shakeAmount;
      sy = (Math.random() - 0.5) * this.shakeAmount;
      this.shakeAmount = Math.max(0, this.shakeAmount - dt * 2.8);
    }

    if (mode === 'menu') {
      const swayX = Math.sin(this.time * 0.28) * 5.0;
      const swayZ = Math.cos(this.time * 0.22) * 1.8;
      this.camera.position.set(this.baseCamPos.x + swayX, this.baseCamPos.y - 1.0, this.baseCamPos.z + swayZ);
      this.camera.lookAt(0, 0, 0);
    } else {
      this.camera.position.set(this.baseCamPos.x + sx, this.baseCamPos.y + sy, this.baseCamPos.z);
      this.camera.lookAt(this.baseCamTarget);
    }

    // Animate puffy clouds
    for (const cloud of this.cloudsGroup.children) {
      cloud.position.x += cloud.userData.speed * dt;
      if (cloud.position.x > 55) cloud.position.x = -55;
    }

    // Sync players with full customized hair/skin/boots/number + winning 6-kit textures
    const activeIds = new Set();
    const teamKits = snapshot.teamKits || DEFAULT_TEAM_KITS;
    const blueKit = sanitizeKitId(teamKits.blue, DEFAULT_TEAM_KITS.blue);
    const redKit = sanitizeKitId(teamKits.red, DEFAULT_TEAM_KITS.red);
    for (const p of snapshot.players) {
      activeIds.add(p.id);
      const isGk = p.role === 'gk';
      const kitId = isGk ? pickGkKit(blueKit, redKit, p.team).id : (p.team === 'red' ? redKit : blueKit);
      const desiredKey = appearanceKey(p.appearance, kitId, p.role, p.team);
      let mesh = this.playerMeshes.get(p.id);
      if (!mesh || mesh.userData.meshKey !== desiredKey) {
        if (mesh) this.playersGroup.remove(mesh);
        mesh = this._createToyPlayerMesh(p, teamKits);
        this.playersGroup.add(mesh);
        this.playerMeshes.set(p.id, mesh);
      }

      mesh.visible = true;

      mesh.position.set(p.x, 0, p.z);
      const ud = mesh.userData;
      const { rig, torsoGroup, headPivot, leftArm, rightArm, leftLeg, rightLeg } = ud;
      if (ud.phaseSeed === undefined) {
        let h = 0;
        const pid = String(p.id || '');
        for (let ci = 0; ci < pid.length; ci++) h = (h * 31 + pid.charCodeAt(ci)) % 997;
        ud.phaseSeed = (h / 997) * Math.PI * 2;
      }
      const phaseSeed = ud.phaseSeed;
      const tNow = this.time;

      // Rotate rig so local +X faces (cos(facing), sin(facing))
      rig.rotation.y = -p.facing;

      const spd = Math.hypot(p.vx || 0, p.vz || 0);
      const runAmt = Math.min(1, spd / 5.5);
      const stride = p.animPhase || 0;
      const sinStride = Math.sin(stride);
      const isGoalCelebrating = snapshot.phase === 'goal' && snapshot.lastScorerTeam === p.team;

      // Reset baseline transforms cleanly (zero per-frame allocations)
      rig.position.y = 0;
      rig.rotation.x = 0;
      rig.rotation.z = 0;
      rig.scale.set(1, 1, 1);
      torsoGroup.rotation.y = 0;
      headPivot.rotation.set(0, 0, 0);
      leftArm.rotation.set(0.22, 0, 0);
      rightArm.rotation.set(-0.22, 0, 0);
      leftLeg.rotation.set(0, 0, 0);
      rightLeg.rotation.set(0, 0, 0);

      if (isGoalCelebrating) {
        // Joyful arms-raised bouncing celebration hop for the scoring team!
        const hopWave = Math.sin(tNow * 9.5 + phaseSeed);
        rig.position.y = Math.abs(hopWave) * 0.42;
        rig.rotation.z = Math.sin(tNow * 4.8 + phaseSeed) * 0.08;
        leftArm.rotation.set(0.32, 0, 2.45 + Math.sin(tNow * 12 + phaseSeed) * 0.22);
        rightArm.rotation.set(-0.32, 0, 2.45 - Math.sin(tNow * 12 + phaseSeed) * 0.22);
        leftLeg.rotation.z = 0.28 * hopWave;
        rightLeg.rotation.z = -0.28 * hopWave;
        headPivot.rotation.z = 0.08 + Math.sin(tNow * 8 + phaseSeed) * 0.06;
      } else if ((p.gkJumpTimer || 0) > 0) {
        // Goalkeeper vertical reaching high-ball jump save!
        const jDur = PHYSICS.GK_JUMP_DURATION || 0.44;
        const progress = clamp(1 - p.gkJumpTimer / jDur, 0, 1);
        const jumpY = Math.sin(progress * Math.PI) * 1.15;
        rig.position.y = jumpY;
        rig.rotation.z = 0.06;
        leftArm.rotation.set(0.18, 0, 2.65);
        rightArm.rotation.set(-0.18, 0, 2.65);
        leftLeg.rotation.z = -0.28 * Math.sin(progress * Math.PI);
        rightLeg.rotation.z = 0.24 * Math.sin(progress * Math.PI);
        headPivot.rotation.z = 0.16;
      } else if (p.gkDiveTimer > 0) {
        if (p.gkDiveDir === 0) {
          // Dead-center quick low spread block!
          rig.position.y = -0.10;
          rig.rotation.z = -0.16;
          leftArm.rotation.set(1.05, 0, 0.55);
          rightArm.rotation.set(-1.05, 0, 0.55);
          leftLeg.rotation.x = 0.34;
          rightLeg.rotation.x = -0.34;
        } else {
          // Short controlled hop-and-stretch (~60 deg lean + full reaching dive arm) along arc
          const localDiveSign = (Math.cos(p.facing) >= 0 ? 1 : -1) * Math.sign(p.gkDiveDir);
          const diveDur = PHYSICS.GK_DIVE_DURATION || 0.36;
          const progress = clamp(1 - p.gkDiveTimer / diveDur, 0, 1);
          const leanEase = clamp(progress / 0.22, 0.35, 1);
          const hopY = Math.sin(progress * Math.PI) * 0.34;
          rig.rotation.x = localDiveSign * 1.05 * leanEase;
          rig.position.y = 0.08 + hopY;
          if (localDiveSign < 0) {
            leftArm.rotation.set(0.16, 0, 2.48);
            rightArm.rotation.set(-0.72, 0, 0.55);
          } else {
            rightArm.rotation.set(-0.16, 0, 2.48);
            leftArm.rotation.set(0.72, 0, 0.55);
          }
          leftLeg.rotation.z = -0.22;
          rightLeg.rotation.z = 0.22;
        }
      } else if (p.gkRecoverTimer > 0) {
        const frac = clamp(p.gkRecoverTimer / (PHYSICS.GK_RECOVER_DURATION || 0.22), 0, 1);
        if (p.gkDiveDir === 0) {
          rig.position.y = -0.10 * frac;
          leftArm.rotation.set(0.22 + 0.8 * frac, 0, 0.4 * frac);
          rightArm.rotation.set(-0.22 - 0.8 * frac, 0, 0.4 * frac);
        } else {
          const localDiveSign = (Math.cos(p.facing) >= 0 ? 1 : -1) * Math.sign(p.gkDiveDir);
          rig.rotation.x = localDiveSign * 1.05 * frac;
          rig.position.y = 0.08 * frac;
          leftArm.rotation.set(0.22, 0, 1.3 * frac);
          rightArm.rotation.set(-0.22, 0, 1.3 * frac);
        }
      } else if (p.kickAnim > 0) {
        // Snappy kick backswing -> crisp forward strike follow-through + counter-swinging arm
        const k = p.kickAnim;
        let kickSwing;
        let twist;
        if (k > 0.65) {
          const bk = (k - 0.65) / 0.35;
          kickSwing = -0.95 * (1 - bk);
          twist = -0.28 * (1 - bk);
        } else {
          const fw = 1 - k / 0.65;
          kickSwing = -0.95 + Math.sin(fw * Math.PI * 0.62) * 2.15;
          twist = -0.28 + Math.sin(fw * Math.PI * 0.62) * 0.58;
        }
        rig.position.y = Math.sin(k * Math.PI) * 0.08;
        rig.rotation.z = -0.14;
        torsoGroup.rotation.y = twist;
        rightLeg.rotation.z = kickSwing;
        leftLeg.rotation.z = -0.24 * Math.sin(k * Math.PI);
        leftArm.rotation.z = 0.92 * Math.sin(k * Math.PI);
        rightArm.rotation.z = -0.58 * Math.sin(k * Math.PI);
        headPivot.rotation.y = -twist * 0.5;
      } else if (p.bumpAnim > 0) {
        const pop = Math.sin(p.bumpAnim * Math.PI);
        rig.position.y = pop * 0.07;
        rig.rotation.z = pop * 0.22;
        leftArm.rotation.set(0.68, 0, -0.35 * pop);
        rightArm.rotation.set(-0.68, 0, -0.35 * pop);
        leftLeg.rotation.z = -0.25 * pop;
        rightLeg.rotation.z = 0.25 * pop;
      } else if (p.role === 'gk') {
        // Athletic crouched GK ready stance with gloved hands forward & arc side-stepping
        const breathe = Math.sin(tNow * 3.4 + phaseSeed);
        const slideStep = Math.sin(stride) * 0.35 * runAmt;
        rig.position.y = -0.04 + breathe * 0.018 + Math.abs(Math.sin(stride)) * 0.06 * runAmt;
        rig.rotation.z = -0.14;
        leftArm.rotation.set(0.46, 0, 0.72 + breathe * 0.04);
        rightArm.rotation.set(-0.46, 0, 0.72 - breathe * 0.04);
        leftLeg.rotation.x = 0.16 + slideStep * 0.4;
        rightLeg.rotation.x = -0.16 - slideStep * 0.4;
        leftLeg.rotation.z = 0.14;
        rightLeg.rotation.z = -0.14;
        headPivot.rotation.z = 0.10;
      } else if (runAmt > 0.08) {
        // Energetic running cycle: counter-swinging arms & legs + athletic forward lean
        const bob = Math.abs(sinStride) * 0.14 * runAmt;
        rig.position.y = bob;
        rig.rotation.z = -0.14 * runAmt;
        rig.rotation.x = sinStride * 0.045 * runAmt;
        torsoGroup.rotation.y = -sinStride * 0.16 * runAmt;
        leftLeg.rotation.z = sinStride * 0.78 * runAmt;
        rightLeg.rotation.z = -sinStride * 0.78 * runAmt;
        leftArm.rotation.z = -sinStride * 0.68 * runAmt;
        rightArm.rotation.z = sinStride * 0.68 * runAmt;
        headPivot.rotation.y = sinStride * 0.1 * runAmt;
        headPivot.rotation.z = 0.08 * runAmt;
      } else {
        // Outfield idle: subtle athletic ready-stance breathing bob & attentive head scan
        const breathe = Math.sin(tNow * 2.8 + phaseSeed);
        rig.position.y = breathe * 0.024;
        rig.rotation.z = -0.025;
        leftArm.rotation.set(0.24, 0, 0.06 + breathe * 0.035);
        rightArm.rotation.set(-0.24, 0, 0.06 - breathe * 0.035);
        leftLeg.rotation.z = 0.03;
        rightLeg.rotation.z = -0.03;
        headPivot.rotation.y = Math.sin(tNow * 1.1 + phaseSeed) * 0.12;
      }
    }

    for (const [id, mesh] of this.playerMeshes.entries()) {
      if (!activeIds.has(id)) {
        this.playersGroup.remove(mesh);
        this.playerMeshes.delete(id);
      }
    }

    // Sync ball & rolling rotation
    const b = snapshot.ball;
    const dx = b.x - this.prevBallPos.x;
    const dz = b.z - this.prevBallPos.z;
    this.ballGroup.position.set(b.x, b.y, b.z);
    if (Math.hypot(dx, dz) > 0.001) {
      this.ballMesh.rotation.z -= dx / PHYSICS.BALL_RADIUS;
      this.ballMesh.rotation.x += dz / PHYSICS.BALL_RADIUS;
    }
    this.prevBallPos.set(b.x, b.y, b.z);

    this.ballShadow.position.set(b.x, 0.036, b.z);
    const heightScale = clamp(1 - (b.y - PHYSICS.BALL_RADIUS) * 0.12, 0.45, 1.0);
    this.ballShadow.scale.setScalar(heightScale);

    // Sync ball curve trail dots
    const trail = b.trail || [];
    for (let i = 0; i < this.trailDots.length; i++) {
      const dot = this.trailDots[i];
      const idx = trail.length - 1 - i;
      if (idx >= 0 && trail[idx]) {
        dot.visible = true;
        dot.position.set(trail[idx].x, trail[idx].y, trail[idx].z);
        const f = 1 - i / this.trailDots.length;
        dot.scale.setScalar(f * 0.95);
        dot.material.opacity = f * 0.65;
        dot.material.color.setHex(b.curveAction === 'shoot' ? 0xff922b : 0x64e6ff);
      } else {
        dot.visible = false;
      }
    }

    // Selection halos & range ring
    if (localPlayer && mode === 'match') {
      this.humanHalo.visible = true;
      this.humanHalo.position.set(localPlayer.x, 0.04, localPlayer.z);
      const pulse = 1 + Math.sin(this.time * 5.2) * 0.07;
      this.humanHalo.scale.setScalar(pulse);
      const ringHex =
        localPlayer.role === 'gk'
          ? 0xffeb66
          : TEAM_KITS[localPlayer.team === 'red' ? redKit : blueKit]?.ringHex || 0x00f0ff;
      this.humanHalo.material.color.setHex(ringHex);

      const isCarrier = b.ownerId === localPlayer.id;
      if (snapshot.phase === 'plan' && localPlayer.role === 'outfield') {
        const rangeAction = isCarrier ? (previewPlan?.action || 'dribble') : 'move';
        const r = getMaxRangeForAction(rangeAction);
        this.rangeCircle.visible = rangeAction === 'move' || rangeAction === 'dribble';
        this.rangeCircle.position.set(localPlayer.x, 0.03, localPlayer.z);
        this.rangeCircle.scale.setScalar(r);
      } else {
        this.rangeCircle.visible = false;
      }
    } else {
      this.humanHalo.visible = false;
      this.rangeCircle.visible = false;
    }

    if (b.ownerId) {
      const carrier = snapshot.players.find((p) => p.id === b.ownerId);
      if (carrier) {
        this.carrierHalo.visible = true;
        this.carrierHalo.position.set(carrier.x, 0.035, carrier.z);
        this.carrierHalo.scale.setScalar(1 + Math.sin(this.time * 6.5) * 0.05);
      } else {
        this.carrierHalo.visible = false;
      }
    } else {
      this.carrierHalo.visible = false;
    }

    // Update pulsing golden rings on players holding armed "Gelişine Şut" during PUSH!
    let ftsIdx = 0;
    if (mode === 'match' && snapshot.phase === 'push' && this.ftsHalos) {
      for (const p of snapshot.players) {
        if (!p.hasFirstTimeShot || ftsIdx >= this.ftsHalos.length) continue;
        const hm = this.ftsHalos[ftsIdx++];
        hm.visible = true;
        hm.position.set(p.x, 0.05, p.z);
        hm.scale.setScalar(1 + Math.sin(this.time * 10.0) * 0.12);
      }
    }
    if (this.ftsHalos) {
      for (let i = ftsIdx; i < this.ftsHalos.length; i++) {
        this.ftsHalos[i].visible = false;
      }
    }

    // Update pooled trajectory arrows during PLAN (zero GC allocation!)
    let poolIdx = 0;
    this.destMarker.visible = false;

    if (mode === 'match' && snapshot.phase === 'plan') {
      // Draw teammate plans (never enemy plans!)
      for (const p of snapshot.players) {
        if (!p.plan || p.id === localPlayerId) continue;
        if (localPlayer && p.team !== localPlayer.team) continue;
        if (poolIdx < this.arrowPool.length) {
          this._updateArrowRig(this.arrowPool[poolIdx++], p.plan, false);
        }
      }

      // Draw local player's active preview or locked plan prominently on top
      const shownPlan = previewPlan || (localPlayer ? localPlayer.plan : null);
      if (shownPlan && localPlayer && localPlayer.role === 'outfield') {
        if (poolIdx < this.arrowPool.length) {
          this._updateArrowRig(this.arrowPool[poolIdx++], shownPlan, true);
        }

        const dColor =
          shownPlan.action === 'shoot'
            ? ACTION_COLORS.shoot
            : shownPlan.action === 'first_time_shot'
              ? ACTION_COLORS.first_time_shot
              : shownPlan.action === 'pass'
                ? ACTION_COLORS.pass
                : shownPlan.action === 'dribble'
                  ? ACTION_COLORS.dribble
                  : 0x00f0ff;
        this.destMarker.visible = true;
        this.destMarker.position.set(shownPlan.p2.x, 0.09, shownPlan.p2.z);
        this.destMarker.scale.setScalar(1 + Math.sin(this.time * 8.0) * 0.16);
        this.destMarker.material.color.setHex(dColor);
      }
    }

    for (let i = poolIdx; i < this.arrowPool.length; i++) {
      this.arrowPool[i].group.visible = false;
    }

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      const d = p.userData;
      d.life -= dt;
      if (d.life <= 0) {
        this.fxGroup.remove(p);
        this.particles.splice(i, 1);
        continue;
      }
      p.position.x += d.vx * dt;
      p.position.y += d.vy * dt;
      p.position.z += d.vz * dt;
      d.vy -= (d.confetti ? 10.5 : 14.0) * dt;
      if (p.position.y < 0.08) {
        p.position.y = 0.08;
        d.vy = Math.abs(d.vy) * 0.35;
        d.vx *= 0.7;
        d.vz *= 0.7;
      }
      if (d.confetti) {
        p.rotation.x += dt * 7;
        p.rotation.z += dt * 5;
      } else {
        p.scale.setScalar(Math.max(0.05, d.life / d.maxLife));
      }
    }

    this.renderer.render(this.scene, this.camera);

    // Sync lightweight screen-projected HTML nameplates
    this._syncNameplates(snapshot, localPlayerId, mode);
  }

  _syncNameplates(snapshot, localPlayerId, mode) {
    if (!this.labelLayer) return;
    if (mode !== 'match') {
      this.labelLayer.style.display = 'none';
      return;
    }
    this.labelLayer.style.display = 'block';
    const { w, h } = this._getViewportSize();
    const compact = this._isCompactLandscape(w, h);
    const seen = new Set();
    const v = this._tmpProj;

    const camDir = this._tmpCamDir;
    this.camera.getWorldDirection(camDir);
    const toTarget = this._tmpToTarget;

    const visibleItems = [];
    for (const p of snapshot.players) {
      seen.add(p.id);
      let el = this.labelEls.get(p.id);
      if (!el) {
        el = document.createElement('div');
        el.className = 'player-tag';
        this.labelLayer.appendChild(el);
        this.labelEls.set(p.id, el);
      }

      const isYou = p.id === localPlayerId;
      const cls = `player-tag ${p.team}${isYou ? ' is-you' : ''}${p.role === 'gk' ? ' is-gk' : ''}`;
      if (el._cCls !== cls) {
        el._cCls = cls;
        el.className = cls;
      }
      const txt = isYou ? (p.role === 'gk' ? t('hud_you_gk') : t('hud_you')) : p.name;
      if (el._cTxt !== txt) {
        el._cTxt = txt;
        el.textContent = txt;
      }

      const labelY = p.role === 'gk' ? (compact ? 2.35 : 2.5) : (compact ? 2.2 : 2.38);
      v.set(p.x, labelY, p.z);
      toTarget.subVectors(v, this.camera.position);
      const inFront = toTarget.dot(camDir) > 0.2;
      v.project(this.camera);
      if (!inFront || v.z > 1 || v.z < -1) {
        if (el._cDisp !== 'none') {
          el._cDisp = 'none';
          el.style.display = 'none';
        }
      } else {
        if (el._cDisp !== 'block') {
          el._cDisp = 'block';
          el.style.display = 'block';
        }
        const sx = (v.x * 0.5 + 0.5) * w;
        const sy = (-v.y * 0.5 + 0.5) * h;
        visibleItems.push({ el, sx, sy, isYou });
      }
    }

    // Lock YOU first, then gently separate overlapping neighbor labels vertically
    visibleItems.sort((a, b) => (a.isYou === b.isYou ? a.sy - b.sy : a.isYou ? -1 : 1));
    const minDx = compact ? 38 : 50;
    const minDy = compact ? 14 : 18;
    const placed = [];
    for (const item of visibleItems) {
      let px = item.sx;
      let py = item.sy;
      if (!item.isYou) {
        for (let iter = 0; iter < 3; iter++) {
          let nudged = false;
          for (const other of placed) {
            if (Math.abs(px - other.x) < minDx && Math.abs(py - other.y) < minDy) {
              const dir = py >= other.y ? 1 : -1;
              py = other.y + dir * minDy;
              nudged = true;
            }
          }
          if (!nudged) break;
        }
      }
      py = Math.max(16, Math.min(h - 6, py));
      placed.push({ x: px, y: py });
      const xf = `translate(-50%, -100%) translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)`;
      if (item.el._cXf !== xf) {
        item.el._cXf = xf;
        item.el.style.transform = xf;
      }
    }

    for (const [id, el] of this.labelEls.entries()) {
      if (!seen.has(id)) {
        el.remove();
        this.labelEls.delete(id);
      }
    }
  }
}
