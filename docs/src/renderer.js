// Bright 3D overhead renderer with 3 custom procedural arenas: Sokak, Halisaha, Orman (Three.js)
import * as THREE from '../vendor/three.module.js?v=20261226_planball_v2';
import {
  ACTION_COLORS,
  DEFAULT_ARENA,
  PHYSICS,
  TEAM_COLORS,
  getMaxRangeForAction,
  sanitizeArenaId,
} from './constants.js?v=20261226_planball_v2';
import { buildArcLengthTable, clamp, evalGkArc, sample3DTrajectory } from './math.js?v=20261226_planball_v2';
import { t } from './i18n.js?v=20261226_planball_v2';
import {
  DEFAULT_TEAM_KITS,
  TEAM_KITS,
  appearanceKey,
  buildToyCharacterMesh,
  pickGkKit,
  sanitizeKitId,
} from './kits.js?v=20261226_planball_v2';

function createSeededRng(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function createAsphaltTexture(pitch) {
  const w = 1024;
  const h = Math.round(1024 * (pitch.halfW / pitch.halfL));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const rng = createSeededRng(4207);

  // Dark-gray urban asphalt with subtle surface wear — ZERO painted lines!
  ctx.fillStyle = '#3f444c';
  ctx.fillRect(0, 0, w, h);

  // Broad worn asphalt tonal patches
  for (let i = 0; i < 42; i++) {
    const px = rng() * w;
    const py = rng() * h;
    const rad = 50 + rng() * 140;
    const shade = rng() > 0.5 ? 'rgba(92,98,108,0.14)' : 'rgba(34,37,42,0.18)';
    const g = ctx.createRadialGradient(px, py, 4, px, py, rad);
    g.addColorStop(0, shade);
    g.addColorStop(1, 'rgba(63,68,76,0)');
    ctx.fillStyle = g;
    ctx.fillRect(px - rad, py - rad, rad * 2, rad * 2);
  }

  // Subtle aggregate grain speckles
  for (let i = 0; i < 5500; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const sz = 1 + rng() * 2.2;
    const bright = Math.floor(46 + rng() * 48);
    ctx.fillStyle = `rgba(${bright},${bright + 2},${bright + 6},0.42)`;
    ctx.fillRect(x, y, sz, sz);
  }

  // Faint weathered hairline cracks
  ctx.strokeStyle = 'rgba(26,28,33,0.42)';
  ctx.lineWidth = 1.6;
  for (let c = 0; c < 10; c++) {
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

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createForestGrassTexture(pitch) {
  const w = 1024;
  const h = Math.round(1024 * (pitch.halfW / pitch.halfL));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const rng = createSeededRng(7331);

  // Natural lush forest meadow grass — ZERO painted stadium lines!
  ctx.fillStyle = '#4cb344';
  ctx.fillRect(0, 0, w, h);

  // Organic grass mottling
  for (let i = 0; i < 70; i++) {
    const px = rng() * w;
    const py = rng() * h;
    const rad = 45 + rng() * 130;
    const g = ctx.createRadialGradient(px, py, 6, px, py, rad);
    const tone = rng() > 0.45 ? 'rgba(98,198,74,0.28)' : 'rgba(46,128,44,0.26)';
    g.addColorStop(0, tone);
    g.addColorStop(1, 'rgba(76,179,68,0)');
    ctx.fillStyle = g;
    ctx.fillRect(px - rad, py - rad, rad * 2, rad * 2);
  }

  // Soft worn dirt patches at center kickoff & both goalmouths
  const drawDirtPatch = (cx, cy, rx, ry, alpha = 0.52) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, rx * 0.12, 0, 0, rx);
    g.addColorStop(0, `rgba(156,122,74,${alpha})`);
    g.addColorStop(0.58, `rgba(138,108,64,${alpha * 0.55})`);
    g.addColorStop(1, 'rgba(76,179,68,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };
  drawDirtPatch(w * 0.5, h * 0.5, w * 0.12, h * 0.2, 0.52);
  drawDirtPatch(w * 0.08, h * 0.5, w * 0.1, h * 0.26, 0.62);
  drawDirtPatch(w * 0.92, h * 0.5, w * 0.1, h * 0.26, 0.62);

  // Fine blades / clover specks
  for (let i = 0; i < 4000; i++) {
    const x = rng() * w;
    const y = rng() * h;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(130,218,96,0.34)' : 'rgba(42,112,38,0.3)';
    ctx.fillRect(x, y, 2, 3.2);
  }

  // Tiny wildflower dots near edges
  for (let i = 0; i < 55; i++) {
    const edgeY = rng() > 0.5 ? rng() * h * 0.14 : h - rng() * h * 0.14;
    ctx.fillStyle = rng() > 0.45 ? 'rgba(255,248,180,0.65)' : 'rgba(255,255,255,0.65)';
    ctx.beginPath();
    ctx.arc(rng() * w, edgeY, 2 + rng() * 1.5, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createWireFenceTexture() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(225,235,245,0.88)';
  ctx.lineWidth = 3.6;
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

function createPitchTexture(pitch) {
  const w = 1024;
  const h = Math.round(1024 * (pitch.halfW / pitch.halfL));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // Bright toy checkered mowed grass grid scaled proportionally with pitch.scale
  const scale = pitch.scale || (pitch.halfL / 11.5);
  const cols = Math.max(8, Math.round(10 * scale));
  const rows = Math.max(4, Math.round(6 * scale));
  const cellW = w / cols;
  const cellH = h / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#50d45e' : '#3fb94d';
      ctx.fillRect(c * cellW, r * cellH, cellW + 1, cellH + 1);
    }
  }

  // Subtle sunlit sheen overlay
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.45, h * 0.1, w * 0.5, h * 0.5, w * 0.65);
  grad.addColorStop(0, 'rgba(255,255,220,0.12)');
  grad.addColorStop(1, 'rgba(20,90,30,0.14)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Convert pitch coords to canvas coords
  const px = (x) => ((x + pitch.halfL) / (pitch.halfL * 2)) * w;
  const pz = (z) => ((z + pitch.halfW) / (pitch.halfW * 2)) * h;
  const sx = w / (pitch.halfL * 2);
  const sz = h / (pitch.halfW * 2);

  // Crisp white painted turf markings
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = Math.max(4, w * 0.0065);
  ctx.lineJoin = 'round';

  const pad = ctx.lineWidth * 1.4;
  ctx.strokeRect(pad, pad, w - pad * 2, h - pad * 2);

  // Halfway line
  ctx.beginPath();
  ctx.moveTo(px(0), pad);
  ctx.lineTo(px(0), h - pad);
  ctx.stroke();

  // Center circle & spot
  ctx.beginPath();
  ctx.ellipse(px(0), pz(0), pitch.centerRadius * sx, pitch.centerRadius * sz, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(px(0), pz(0), Math.max(5, w * 0.009), 0, Math.PI * 2);
  ctx.fill();

  // Penalty boxes
  const pLen = pitch.penaltyL;
  const pHalfW = pitch.penaltyW;
  // Left (Blue)
  ctx.strokeRect(pad, pz(-pHalfW), pLen * sx - pad, pHalfW * 2 * sz);
  // Right (Red)
  ctx.strokeRect(px(pitch.halfL - pLen), pz(-pHalfW), pLen * sx - pad, pHalfW * 2 * sz);

  // Goal area inner tints
  ctx.fillStyle = 'rgba(37, 137, 255, 0.14)';
  ctx.fillRect(pad, pz(-pitch.goalHalfW), 1.6 * sx, pitch.goalHalfW * 2 * sz);
  ctx.fillStyle = 'rgba(255, 59, 92, 0.14)';
  ctx.fillRect(px(pitch.halfL - 1.6), pz(-pitch.goalHalfW), 1.6 * sx - pad, pitch.goalHalfW * 2 * sz);

  // Penalty spots
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath();
  ctx.arc(px(-pitch.halfL + pLen * 0.68), pz(0), Math.max(4, w * 0.007), 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(px(pitch.halfL - pLen * 0.68), pz(0), Math.max(4, w * 0.007), 0, Math.PI * 2);
  ctx.fill();

  // Corner arcs
  const cr = 1.4 * sx;
  ctx.beginPath();
  ctx.arc(pad, pad, cr, 0, Math.PI * 0.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(w - pad, pad, cr, Math.PI * 0.5, Math.PI);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(w - pad, h - pad, cr, Math.PI, Math.PI * 1.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(pad, h - pad, cr, Math.PI * 1.5, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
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

function createSkyTexture(top = '#4bb3ff', mid = '#8ed8ff', horizon = '#dcf6ff', bottom = '#e8ffe9') {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 512;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0.0, top);
  g.addColorStop(0.48, mid);
  g.addColorStop(0.75, horizon);
  g.addColorStop(1.0, bottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4, 512);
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
    this.graphicsMode = 'high';
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    // Real-time shadow maps completely disabled on all presets for locked high FPS
    this.renderer.shadowMap.enabled = false;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.skyTextures = {
      sokak: createSkyTexture('#5ab6ff', '#9dd8ff', '#e4f2fb', '#dfe6ec'),
      halisaha: createSkyTexture('#091326', '#14294a', '#24416b', '#1b2b44'),
      orman: createSkyTexture('#56c1ff', '#9ce0ff', '#ddf7cf', '#c9ebb8'),
      gercekci: createSkyTexture('#3b82f6', '#7ec8ff', '#dceeff', '#c8f0cf'),
    };
    this.scene = new THREE.Scene();
    this.scene.background = this.skyTextures.sokak;
    this.scene.fog = new THREE.Fog('#dcebf5', 110, 260);

    // Tight near/far planes preserve maximum WebGL depth-buffer precision (zero Z-fighting!)
    this.camera = new THREE.PerspectiveCamera(42, 16 / 9, 1.0, 260);
    this.baseCamPos = new THREE.Vector3(0, 26, 23);
    this.baseCamTarget = new THREE.Vector3(0, 0, 1.0);
    this.shakeAmount = 0;
    this.isMatchMode = false;
    this.rightGutterPx = 0;
    this.bottomGutterPx = 0;

    this.currentArena = DEFAULT_ARENA;
    this.shadowTex = createToyShadowTexture();
    this.netTex = createNetTexture();
    this.ballTex = createFootballTexture();
    this.wireTex = createWireFenceTexture();
    this.ftsDashTex = createDashTexture();

    this.pitchGroup = new THREE.Group();
    this.scene.add(this.pitchGroup);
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

  _applyArenaAtmosphere(arenaId) {
    const isLow = this.graphicsMode === 'low';
    this.scene.background = this.skyTextures[arenaId] || this.skyTextures.sokak;
    const pageBg = arenaId === 'halisaha' ? '#1b2b44' : arenaId === 'orman' ? '#3b8f39' : '#383d45';
    document.documentElement.style.backgroundColor = pageBg;
    document.body.style.backgroundColor = pageBg;
    if (arenaId === 'halisaha') {
      this.scene.fog.color.set('#142540');
      this.scene.fog.near = 95;
      this.scene.fog.far = 260;
      this.hemiLight.color.set('#a8caff');
      this.hemiLight.groundColor.set('#224d2c');
      this.hemiLight.intensity = 0.85;
      this.sunLight.color.set('#fff1d1');
      this.sunLight.intensity = 1.68;
      this.rimLight.color.set('#6aaeff');
      this.rimLight.intensity = 0.58;
      this.renderer.toneMappingExposure = 1.12;
      this.cloudsGroup.visible = false;
    } else if (arenaId === 'orman') {
      this.scene.fog.color.set('#d8f2d2');
      this.scene.fog.near = 105;
      this.scene.fog.far = 285;
      this.hemiLight.color.set('#f6ffe8');
      this.hemiLight.groundColor.set('#3f8e38');
      this.hemiLight.intensity = 0.98;
      this.sunLight.color.set('#fff5d6');
      this.sunLight.intensity = 1.48;
      this.rimLight.color.set('#b8f0c8');
      this.rimLight.intensity = 0.38;
      this.renderer.toneMappingExposure = 1.06;
      this.cloudsGroup.visible = !isLow;
    } else {
      // Sokak — bright daylight urban street
      this.scene.fog.color.set('#dbeaf5');
      this.scene.fog.near = 110;
      this.scene.fog.far = 310;
      this.hemiLight.color.set('#f0f8ff');
      this.hemiLight.groundColor.set('#6a7078');
      this.hemiLight.intensity = 0.96;
      this.sunLight.color.set('#fff9ea');
      this.sunLight.intensity = 1.45;
      this.rimLight.color.set('#a8d8ff');
      this.rimLight.intensity = 0.42;
      this.renderer.toneMappingExposure = 1.08;
      this.cloudsGroup.visible = !isLow;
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
    while (this.pitchGroup.children.length > 0) {
      const child = this.pitchGroup.children[0];
      this.pitchGroup.remove(child);
    }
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
          const tireMat = new THREE.MeshStandardMaterial({ color: 0x22262c, roughness: 0.85, side: THREE.DoubleSide });
          const ringMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.38, side: THREE.DoubleSide });
          const centerMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.65, side: THREE.DoubleSide });

          const body = new THREE.Mesh(
            new THREE.CylinderGeometry(bumperR, bumperR, 0.44, 16, 1, false, thetaStart, Math.PI * 0.5),
            tireMat
          );
          body.position.set(cx, 0.22, cz);
          this.pitchGroup.add(body);

          const topRing = new THREE.Mesh(
            new THREE.CylinderGeometry(bumperR * 0.94, bumperR * 0.97, 0.08, 16, 1, false, thetaStart, Math.PI * 0.5),
            ringMat
          );
          topRing.position.set(cx, 0.48, cz);
          this.pitchGroup.add(topRing);

          const cap = new THREE.Mesh(
            new THREE.CylinderGeometry(bumperR * 0.7, bumperR * 0.7, 0.1, 14, 1, false, thetaStart, Math.PI * 0.5),
            centerMat
          );
          cap.position.set(cx, 0.51, cz);
          this.pitchGroup.add(cap);
        } else if (arenaId === 'halisaha') {
          const padMat = new THREE.MeshStandardMaterial({ color: sideColor, roughness: 0.32, metalness: 0.1, side: THREE.DoubleSide });
          const trimMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.28, side: THREE.DoubleSide });
          const coreMat = new THREE.MeshStandardMaterial({ color: 0x1c2735, roughness: 0.5, side: THREE.DoubleSide });

          const body = new THREE.Mesh(
            new THREE.CylinderGeometry(bumperR, bumperR, 0.62, 16, 1, false, thetaStart, Math.PI * 0.5),
            padMat
          );
          body.position.set(cx, 0.31, cz);
          this.pitchGroup.add(body);

          const whiteRing = new THREE.Mesh(
            new THREE.CylinderGeometry(bumperR * 0.9, bumperR * 0.93, 0.1, 16, 1, false, thetaStart, Math.PI * 0.5),
            trimMat
          );
          whiteRing.position.set(cx, 0.67, cz);
          this.pitchGroup.add(whiteRing);

          const core = new THREE.Mesh(
            new THREE.CylinderGeometry(bumperR * 0.65, bumperR * 0.68, 0.12, 14, 1, false, thetaStart, Math.PI * 0.5),
            coreMat
          );
          core.position.set(cx, 0.72, cz);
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

  // ==================== ARENA 1: SOKAK (STREET FOOTBALL) ====================
  _buildSokakArena(pitch, sidesSwapped = false) {
    const L = pitch.halfL * 2;
    const W = pitch.halfW * 2;
    const rng = createSeededRng(1042);

    // 1. Dark-gray textured asphalt ground (zero center line, zero painted touchlines)
    const runoff = pitch.halfL * 0.56;
    const streetSurface = new THREE.Mesh(
      new THREE.PlaneGeometry(L, W),
      new THREE.MeshStandardMaterial({ map: createAsphaltTexture(pitch), roughness: 0.9, metalness: 0.04 })
    );
    streetSurface.rotation.x = -Math.PI / 2;
    streetSurface.position.y = 0.0;
    this.pitchGroup.add(streetSurface);

    // Wide open asphalt run-off extending cleanly behind both stone goals (dropped well below y=0!)
    const totalStreetL = L + runoff * 2 + 12;
    const outerAsphalt = new THREE.Mesh(
      new THREE.BoxGeometry(totalStreetL, 1.4, W + 44),
      new THREE.MeshStandardMaterial({ color: 0x383d45, roughness: 0.94 })
    );
    outerAsphalt.position.y = -0.82;
    this.pitchGroup.add(outerAsphalt);

    // Subtle concrete sidewalks & curbs ONLY behind the top & bottom parked car rows
    const curbMat = new THREE.MeshStandardMaterial({ color: 0x9aa2ab, roughness: 0.85 });
    const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0xc2c8ce, roughness: 0.88 });
    for (const sz of [-1, 1]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(totalStreetL - 2, 0.22, 0.45), curbMat);
      curb.position.set(0, 0.11, sz * (pitch.halfW + 2.35));
      this.pitchGroup.add(curb);

      const walk = new THREE.Mesh(new THREE.BoxGeometry(totalStreetL + 2, 0.18, 4.2), sidewalkMat);
      walk.position.set(0, 0.09, sz * (pitch.halfW + 4.6));
      this.pitchGroup.add(walk);
    }

    // Subtle outer street curbs & corner bollards marking the end of the behind-the-goal run-off corridor
    const bollardMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4 });
    for (const sx of [-1, 1]) {
      const outerX = sx * (pitch.halfL + runoff + 0.35);
      const endCurb = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.34, W + 4.2), curbMat);
      endCurb.position.set(outerX, 0.17, 0);
      this.pitchGroup.add(endCurb);
      for (let bi = -2; bi <= 2; bi++) {
        const bol = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.72, 8), bollardMat);
        bol.position.set(outerX, 0.52, bi * (pitch.halfW * 0.42));
        this.pitchGroup.add(bol);
      }

      // Two chunky 3D stones/rocks resting on the ground marking the goalposts (NO crossbar, NO nets!)
      this._buildStreetStoneGoal(pitch, sx, rng, sidesSwapped);
      this._buildGkRail(pitch, sx, 'chrome', sidesSwapped);
    }
    this._buildArenaCornerBumpers(pitch, 'sokak', sidesSwapped);

    // 2. Rows of stylized low-poly parked cars lining top (-Z) and bottom (+Z) sidelines as side barriers!
    const carColors = [0xe05252, 0x3b82f6, 0xf59e0b, 0x10b981, 0xf1f5f9, 0x8b5cf6, 0xec4899, 0x14b8a6, 0xf97316];
    const carSlotLen = 4.45;
    const usableLen = L - 1.2;
    const count = Math.max(4, Math.floor(usableLen / carSlotLen));
    const spacing = usableLen / count;

    for (const sz of [-1, 1]) {
      const isNearCamera = sz > 0;
      for (let i = 0; i < count; i++) {
        const cx = -usableLen * 0.5 + spacing * (i + 0.5);
        const color = carColors[(i + (sz > 0 ? 4 : 0)) % carColors.length];
        const carLen = Math.min(3.95, spacing * 0.88);
        const car = this._createLowPolyCar(color, carLen, isNearCamera);
        // Inner side of car aligns right along the physical sideline rebound plane ±pitch.halfW
        car.position.set(cx, 0, sz * (pitch.halfW + 0.96));
        car.rotation.y = sz < 0 ? 0 : Math.PI;
        this.pitchGroup.add(car);
      }
    }

    // 3. Parked cars flanking BOTH left and right sides of each stone goal line (central corridor stays OPEN!)
    const flankGap = pitch.halfW - pitch.goalHalfW;
    const flankCount = flankGap >= 7.0 ? 2 : 1;
    const flankUsable = Math.max(2.6, flankGap - 0.85);
    const flankSpacing = flankUsable / flankCount;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const isNearCamera = sz > 0;
        for (let fi = 0; fi < flankCount; fi++) {
          const cz = sz * (pitch.goalHalfW + 0.55 + flankSpacing * (fi + 0.5));
          const carLen = Math.min(3.55, flankSpacing * 0.88);
          const color = carColors[(fi * 3 + (sx > 0 ? 2 : 5) + (sz > 0 ? 1 : 0)) % carColors.length];
          const flankCar = this._createLowPolyCar(color, carLen, isNearCamera);
          // Oriented along Z flanking the goalposts, inner face aligned right on ±pitch.halfL rebound plane
          flankCar.position.set(sx * (pitch.halfL + 0.94), 0, cz);
          flankCar.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
          this.pitchGroup.add(flankCar);
        }
      }
    }

    // Small decorative streetlamp posts on the far sidewalk (-Z only so zero camera obstruction)
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x3c434d, metalness: 0.6, roughness: 0.4 });
    const bulbMat = new THREE.MeshStandardMaterial({ color: 0xfff8dc, emissive: 0xffe49c, emissiveIntensity: 0.45 });
    for (const lx of [-pitch.halfL * 0.72, 0, pitch.halfL * 0.72]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 5.2, 8), poleMat);
      post.position.set(lx, 2.6, -pitch.halfW - 4.4);
      this.pitchGroup.add(post);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 1.3), poleMat);
      arm.position.set(lx, 5.15, -pitch.halfW - 3.85);
      this.pitchGroup.add(arm);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.16, 0.35), bulbMat);
      lamp.position.set(lx, 5.05, -pitch.halfW - 3.35);
      this.pitchGroup.add(lamp);
    }

    // Low stylized building facades far back along -Z sidewalk for rich street atmosphere
    const facadeColors = [0xe8d5c4, 0xd4dee8, 0xf2dfc4, 0xcad6d0, 0xe8ccd2];
    const bCount = Math.max(4, Math.floor((L + 16) / 7.5));
    for (let i = 0; i < bCount; i++) {
      const bw = 6.6;
      const bh = 4.6 + (i % 3) * 1.4;
      const bx = -((bCount - 1) * 7.2) * 0.5 + i * 7.2;
      const bldg = new THREE.Mesh(
        new THREE.BoxGeometry(bw, bh, 3.8),
        new THREE.MeshStandardMaterial({ color: facadeColors[i % facadeColors.length], roughness: 0.85 })
      );
      bldg.position.set(bx, bh * 0.5, -pitch.halfW - 8.8);
      this.pitchGroup.add(bldg);
    }
  }

  _buildStreetStoneGoal(pitch, signX, rng, sidesSwapped = false) {
    const teamColor = this._goalSideColor(signX, sidesSwapped);
    const gx = signX * pitch.halfL;
    const gHalfW = pitch.goalHalfW;

    const stoneMatA = new THREE.MeshStandardMaterial({ color: 0x8d959e, roughness: 0.92, flatShading: true });
    const stoneMatB = new THREE.MeshStandardMaterial({ color: 0x767e87, roughness: 0.95, flatShading: true });
    const chalkMat = new THREE.MeshBasicMaterial({
      color: teamColor,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    // Subtle chalk goal-line dashes directly above asphalt between the two stones (zero Z-fighting)
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.16, gHalfW * 2 - 0.5), chalkMat);
    strip.rotation.x = -Math.PI / 2;
    strip.position.set(gx, 0.036, 0);
    this.pitchGroup.add(strip);

    for (const sz of [-1, 1]) {
      const rockGroup = new THREE.Group();
      const baseGeo = new THREE.DodecahedronGeometry(PHYSICS.POST_RADIUS * 2.25, 0);
      const rock = new THREE.Mesh(baseGeo, sz < 0 ? stoneMatA : stoneMatB);
      rock.scale.set(1.05, 0.82, 1.18);
      rock.position.y = 0.3;
      rock.rotation.set(rng() * 0.4, rng() * Math.PI, rng() * 0.35);
      rockGroup.add(rock);

      // Smaller secondary pebble tucked beside main stone
      const pebble = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), stoneMatA);
      pebble.scale.set(1.1, 0.72, 0.95);
      pebble.position.set(signX * 0.24, 0.14, sz * 0.32);
      rockGroup.add(pebble);

      // Team color chalk ring under the rock for instant Blue/Red readability
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.64, 16), chalkMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.044;
      rockGroup.add(ring);

      rockGroup.position.set(gx, 0, sz * gHalfW);
      this.pitchGroup.add(rockGroup);
    }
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

    // Main chassis
    const body = new THREE.Mesh(new THREE.BoxGeometry(length, 0.56 * hScale, width), bodyMat);
    body.position.y = 0.5 * hScale;
    car.add(body);

    // Cabin / greenhouse
    const cabinLen = length * 0.54;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(cabinLen, 0.46 * hScale, width * 0.86), bodyMat);
    cabin.position.set(-length * 0.06, 0.96 * hScale, 0);
    car.add(cabin);

    // Windshield band
    const glass = new THREE.Mesh(new THREE.BoxGeometry(cabinLen + 0.05, 0.3 * hScale, width * 0.88), glassMat);
    glass.position.set(-length * 0.06, 0.94 * hScale, 0);
    car.add(glass);

    // Wheels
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

    // Headlights (+X) & taillights (-X)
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

  // ==================== ARENA 2: HALISAHA (ENCLOSED ASTRO-TURF CAGE) ====================
  _buildHalisahaArena(pitch, sidesSwapped = false) {
    const L = pitch.halfL * 2;
    const W = pitch.halfW * 2;

    // 1. Vibrant striped green astro-turf with crisp white markings
    const turf = new THREE.Mesh(
      new THREE.PlaneGeometry(L, W),
      new THREE.MeshStandardMaterial({ map: createPitchTexture(pitch), roughness: 0.82, metalness: 0.0 })
    );
    turf.rotation.x = -Math.PI / 2;
    turf.position.y = 0.0;
    this.pitchGroup.add(turf);

    // Dark surrounding paved apron (dropped well below y=0)
    const apron = new THREE.Mesh(
      new THREE.BoxGeometry(L + 28, 1.4, W + 32),
      new THREE.MeshStandardMaterial({ color: 0x202c3a, roughness: 0.9 })
    );
    apron.position.y = -0.82;
    this.pitchGroup.add(apron);

    // 2. Chain-link wire cage enclosure + kickboard base + metal posts
    const kickH = 0.58;
    const wallThick = 0.36;
    const kickMat = new THREE.MeshStandardMaterial({ color: 0x1c2735, roughness: 0.55, metalness: 0.35 });
    const postMat = new THREE.MeshStandardMaterial({ color: 0x425368, roughness: 0.35, metalness: 0.72 });
    const blueRailMat = new THREE.MeshStandardMaterial({ color: this._goalSideColor(-1, sidesSwapped), roughness: 0.3 });
    const redRailMat = new THREE.MeshStandardMaterial({ color: this._goalSideColor(1, sidesSwapped), roughness: 0.3 });

    const makeWireMat = (repX, repY, opacity) => {
      const tex = this.wireTex.clone();
      tex.needsUpdate = true;
      tex.repeat.set(repX, repY);
      return new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
    };

    // Sideline fences (north -Z taller/crisper; south +Z lower & extra-translucent for clear camera view)
    for (const sz of [-1, 1]) {
      const isNear = sz > 0;
      const fenceH = isNear ? 1.1 : 2.55;
      const zPos = sz * (pitch.halfW + wallThick * 0.5);

      const kick = new THREE.Mesh(new THREE.BoxGeometry(L + wallThick * 2, kickH, wallThick), kickMat);
      kick.position.set(0, kickH * 0.5, zPos);
      this.pitchGroup.add(kick);

      // Team trim strip cleanly above kickboard top (zero coplanar flicker)
      const trimL = new THREE.Mesh(new THREE.BoxGeometry(L * 0.5, 0.14, wallThick + 0.06), blueRailMat);
      trimL.position.set(-L * 0.25, kickH + 0.08, zPos);
      this.pitchGroup.add(trimL);
      const trimR = new THREE.Mesh(new THREE.BoxGeometry(L * 0.5, 0.14, wallThick + 0.06), redRailMat);
      trimR.position.set(L * 0.25, kickH + 0.08, zPos);
      this.pitchGroup.add(trimR);

      const wire = new THREE.Mesh(
        new THREE.PlaneGeometry(L, fenceH),
        makeWireMat(Math.round(L * 0.85), Math.max(1, Math.round(fenceH * 0.85)), isNear ? 0.34 : 0.72)
      );
      wire.position.set(0, kickH + fenceH * 0.5, zPos);
      this.pitchGroup.add(wire);

      // Top rail bar
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(L + wallThick, 0.09, 0.12), postMat);
      topBar.position.set(0, kickH + fenceH, zPos);
      this.pitchGroup.add(topBar);

      // Metal fence posts
      const pCount = Math.max(5, Math.round(L / 4.2));
      for (let i = 0; i <= pCount; i++) {
        const px = -pitch.halfL + (i / pCount) * L;
        const post = new THREE.Mesh(
          new THREE.CylinderGeometry(isNear ? 0.06 : 0.09, isNear ? 0.06 : 0.09, kickH + fenceH, 8),
          postMat
        );
        post.position.set(px, (kickH + fenceH) * 0.5, zPos);
        this.pitchGroup.add(post);
      }
    }

    // End fences around both recessed goal cages + bevels
    const endSegLen = pitch.halfW - pitch.goalHalfW;
    const endFenceH = 2.55;
    for (const sx of [-1, 1]) {
      const railMat = sx < 0 ? blueRailMat : redRailMat;
      const xPos = sx * (pitch.halfL + wallThick * 0.5);
      for (const sz of [-1, 1]) {
        const zCenter = sz * (pitch.goalHalfW + endSegLen * 0.5);
        const kick = new THREE.Mesh(new THREE.BoxGeometry(wallThick, kickH, endSegLen), kickMat);
        kick.position.set(xPos, kickH * 0.5, zCenter);
        this.pitchGroup.add(kick);

        const cap = new THREE.Mesh(new THREE.BoxGeometry(wallThick + 0.06, 0.14, endSegLen), railMat);
        cap.position.set(xPos, kickH + 0.08, zCenter);
        this.pitchGroup.add(cap);

        const wire = new THREE.Mesh(
          new THREE.PlaneGeometry(endSegLen, endFenceH),
          makeWireMat(Math.max(2, Math.round(endSegLen * 0.9)), 2, 0.72)
        );
        wire.rotation.y = Math.PI / 2;
        wire.position.set(xPos, kickH + endFenceH * 0.5, zCenter);
        this.pitchGroup.add(wire);

        const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, endSegLen), postMat);
        topBar.position.set(xPos, kickH + endFenceH, zCenter);
        this.pitchGroup.add(topBar);
      }

      this._buildGoalAndRail(pitch, sx, sidesSwapped);
    }
    this._buildArenaCornerBumpers(pitch, 'halisaha', sidesSwapped);

    // 3. Lightly rendered overhead ceiling net (ball bounces back in — never goes out!)
    const ceilY = PHYSICS.HALISAHA_CEILING_Y || 5.4;
    const ceilNetTex = this.wireTex.clone();
    ceilNetTex.needsUpdate = true;
    ceilNetTex.repeat.set(Math.max(8, Math.round(L * 0.7)), Math.max(5, Math.round(W * 0.7)));
    const ceilNet = new THREE.Mesh(
      new THREE.PlaneGeometry(L, W),
      new THREE.MeshBasicMaterial({
        map: ceilNetTex,
        transparent: true,
        opacity: 0.11,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    ceilNet.rotation.x = Math.PI / 2;
    ceilNet.position.y = ceilY;
    this.pitchGroup.add(ceilNet);

    // 4. Four warm evening corner floodlight poles positioned outside camera sightlines
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0xfff8e1,
      emissive: 0xffe8a3,
      emissiveIntensity: 1.5,
    });
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const isNear = sz > 0;
        const fx = sx * (pitch.halfL + 2.2);
        const fz = sz * (pitch.halfW + (isNear ? 3.2 : 2.3));
        const pH = isNear ? 5.2 : 7.8;

        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, pH, 10), postMat);
        pole.position.set(fx, pH * 0.5, fz);
        this.pitchGroup.add(pole);

        const head = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.55, 0.38), lampMat);
        head.position.set(fx, pH + 0.1, fz);
        head.lookAt(0, 0, 0);
        this.pitchGroup.add(head);
      }
    }
  }

  // ==================== ARENA 4: GERÇEKÇİ STADYUM (OPEN-AIR REGULATION PITCH) ====================
  _buildGercekciArena(pitch, sidesSwapped = false) {
    const L = pitch.halfL * 2;
    const W = pitch.halfW * 2;

    // Regulation striped lush green turf with crisp white touchlines, goal lines, penalty boxes & corner arcs
    const turf = new THREE.Mesh(
      new THREE.PlaneGeometry(L + 8.5, W + 8.5),
      new THREE.MeshStandardMaterial({ color: 0x3da849, roughness: 0.9 })
    );
    turf.rotation.x = -Math.PI / 2;
    turf.position.y = -0.025;
    this.pitchGroup.add(turf);

    const playable = new THREE.Mesh(
      new THREE.PlaneGeometry(L, W),
      new THREE.MeshStandardMaterial({ map: createPitchTexture(pitch), roughness: 0.82 })
    );
    playable.rotation.x = -Math.PI / 2;
    playable.position.y = 0.0;
    this.pitchGroup.add(playable);

    // Wide outer stadium surround apron (dropped below y=0)
    const surround = new THREE.Mesh(
      new THREE.BoxGeometry(L + 36, 1.4, W + 40),
      new THREE.MeshStandardMaterial({ color: 0x2f5e3e, roughness: 0.95 })
    );
    surround.position.y = -0.82;
    this.pitchGroup.add(surround);

    // Low distant trackside advertising boards WELL outside play area (+3.9 units from touchlines)
    const boardMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.55 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 });
    const backBoard = new THREE.Mesh(new THREE.BoxGeometry(L + 10, 0.75, 0.3), boardMat);
    backBoard.position.set(0, 0.37, -(pitch.halfW + 4.1));
    this.pitchGroup.add(backBoard);
    const backTrim = new THREE.Mesh(new THREE.BoxGeometry(L + 10, 0.12, 0.34), trimMat);
    backTrim.position.set(0, 0.8, -(pitch.halfW + 4.1));
    this.pitchGroup.add(backTrim);

    // Netted goals + curved GK arc rail — NO walls and NO corner bumpers!
    for (const sx of [-1, 1]) {
      this._buildGoalAndRail(pitch, sx, sidesSwapped);
    }

    // Subtle open-air corner flags marking exact corner arcs
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.3 });
    const flagMat = new THREE.MeshStandardMaterial({ color: 0xef4444, side: THREE.DoubleSide, roughness: 0.45 });
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.15, 6), poleMat);
        pole.position.set(sx * pitch.halfL, 0.575, sz * pitch.halfW);
        this.pitchGroup.add(pole);
        const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.3), flagMat);
        flag.position.set(sx * pitch.halfL - sx * 0.22, 1.0, sz * pitch.halfW);
        this.pitchGroup.add(flag);
      }
    }

    // Cheerful open-air bleachers far behind -Z only (zero camera obstruction)
    this._buildToyBleachers(pitch);
  }

  // ==================== ARENA 3: ORMAN (FOREST PITCH) ====================
  _buildOrmanArena(pitch, sidesSwapped = false) {
    const L = pitch.halfL * 2;
    const W = pitch.halfW * 2;
    const rng = createSeededRng(9123);

    // 1. Lush natural grass ground with worn dirt patches (zero painted stadium lines)
    const grass = new THREE.Mesh(
      new THREE.PlaneGeometry(L, W),
      new THREE.MeshStandardMaterial({ map: createForestGrassTexture(pitch), roughness: 0.9, metalness: 0.0 })
    );
    grass.rotation.x = -Math.PI / 2;
    grass.position.y = 0.0;
    this.pitchGroup.add(grass);

    // Wide forest clearing meadow floor (dropped well below y=0)
    const clearing = new THREE.Mesh(
      new THREE.BoxGeometry(L + 36, 1.6, W + 46),
      new THREE.MeshStandardMaterial({ color: 0x3b8f39, roughness: 0.95 })
    );
    clearing.position.y = -0.92;
    this.pitchGroup.add(clearing);

    // Low rustic wooden log edges along sidelines & end segments outside goal mouths
    const logMat = new THREE.MeshStandardMaterial({ color: 0x7a4e2d, roughness: 0.9, flatShading: true });
    for (const sz of [-1, 1]) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, L + 0.6, 8), logMat);
      log.rotation.z = Math.PI / 2;
      log.position.set(0, 0.22, sz * (pitch.halfW + 0.24));
      this.pitchGroup.add(log);
    }

    const endSegLen = pitch.halfW - pitch.goalHalfW;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const endLog = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, endSegLen, 8), logMat);
        endLog.rotation.x = Math.PI / 2;
        endLog.position.set(sx * (pitch.halfL + 0.24), 0.22, sz * (pitch.goalHalfW + endSegLen * 0.5));
        this.pitchGroup.add(endLog);
      }

      // Standing upright forest trees serving directly as the left and right goalposts!
      this._buildForestTreeGoal(pitch, sx, sidesSwapped);
      this._buildGkRail(pitch, sx, 'rustic', sidesSwapped);
    }
    this._buildArenaCornerBumpers(pitch, 'orman', sidesSwapped);

    // 2. Surrounding forest framing (tall pines/trees behind -Z & outer ends; LOW bushes/rocks on near +Z!)
    const treePosList = [];
    // Far side (-Z) dense picturesque treeline
    const backCount = Math.max(8, Math.round(L / 2.7));
    for (let i = 0; i < backCount; i++) {
      const tx = -pitch.halfL - 5.5 + (i / (backCount - 1)) * (L + 11);
      treePosList.push({ x: tx, z: -pitch.halfW - 3.0 - rng() * 2.5, s: 1.05 + rng() * 0.55, pine: i % 2 === 0 });
      if (i % 2 === 0) {
        treePosList.push({ x: tx + (rng() - 0.5) * 1.8, z: -pitch.halfW - 6.8 - rng() * 2.0, s: 1.25 + rng() * 0.5, pine: i % 3 !== 0 });
      }
    }
    // Outer ends behind goals (offset clear of goal mouth sightlines)
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        treePosList.push({ x: sx * (pitch.halfL + 5.6 + rng() * 1.5), z: sz * (pitch.goalHalfW + 2.8 + rng() * 1.6), s: 0.95 + rng() * 0.45, pine: true });
        treePosList.push({ x: sx * (pitch.halfL + 8.0 + rng() * 1.8), z: sz * (rng() * pitch.halfW * 0.6), s: 1.1 + rng() * 0.4, pine: false });
      }
    }
    for (const tp of treePosList) {
      this._buildForestTree(tp.x, tp.z, tp.s, tp.pine);
    }

    // Low bushes & mossy rocks along the near (+Z) edge and sidelines — zero tall sightline blockers!
    const bushMatA = new THREE.MeshStandardMaterial({ color: 0x389c40, roughness: 0.8, flatShading: true });
    const bushMatB = new THREE.MeshStandardMaterial({ color: 0x4cb850, roughness: 0.78, flatShading: true });
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x868e96, roughness: 0.92, flatShading: true });
    const bushCount = Math.max(8, Math.round(L / 2.8));
    for (let i = 0; i < bushCount; i++) {
      const bx = -pitch.halfL - 2 + (i / (bushCount - 1)) * (L + 4);
      const b = new THREE.Mesh(new THREE.DodecahedronGeometry(0.65 + rng() * 0.35, 0), i % 2 === 0 ? bushMatA : bushMatB);
      b.scale.set(1.25, 0.72, 1.0);
      b.position.set(bx, 0.36, pitch.halfW + 1.55 + rng() * 1.1);
      this.pitchGroup.add(b);

      if (i % 3 === 1) {
        const rk = new THREE.Mesh(new THREE.DodecahedronGeometry(0.4 + rng() * 0.2, 0), rockMat);
        rk.scale.set(1.2, 0.65, 1.0);
        rk.position.set(bx + 1.1, 0.2, pitch.halfW + 1.2 + rng() * 0.7);
        this.pitchGroup.add(rk);
      }
    }
  }

  _buildForestTreeGoal(pitch, signX, sidesSwapped = false) {
    const teamColor = this._goalSideColor(signX, sidesSwapped);
    const gx = signX * pitch.halfL;
    const gHalfW = pitch.goalHalfW;

    const barkMat = new THREE.MeshStandardMaterial({ color: 0x6f4728, roughness: 0.95, flatShading: true });
    const leafDark = new THREE.MeshStandardMaterial({ color: 0x2c8a36, roughness: 0.78, flatShading: true });
    const leafLight = new THREE.MeshStandardMaterial({ color: 0x47b54a, roughness: 0.76, flatShading: true });
    const ribbonMat = new THREE.MeshStandardMaterial({ color: teamColor, roughness: 0.4 });

    // Subtle mossy grass line marking goal threshold
    const strip = new THREE.Mesh(
      new THREE.PlaneGeometry(0.14, gHalfW * 2 - 0.5),
      new THREE.MeshBasicMaterial({
        color: teamColor,
        transparent: true,
        opacity: 0.38,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    strip.rotation.x = -Math.PI / 2;
    strip.position.set(gx, 0.036, 0);
    this.pitchGroup.add(strip);

    for (const sz of [-1, 1]) {
      const isNear = sz > 0;
      const g = new THREE.Group();
      const trunkH = isNear ? 2.15 : 2.65;

      // Subtle root flare base anchoring the trunk firmly into the grass
      const rootBase = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.52, 0.24, 9), barkMat);
      rootBase.position.y = 0.12;
      g.add(rootBase);

      // Sturdy upright tree trunk aligned precisely at goal collider (gx, sz * gHalfW)
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.38, trunkH, 9), barkMat);
      trunk.position.y = trunkH * 0.5;
      g.add(trunk);

      // Team-colored ribbon band wrapped around trunk for clear goal identification
      const ribbon = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.36, 0.24, 10), ribbonMat);
      ribbon.position.y = 0.95;
      g.add(ribbon);

      // Canopy centered DIRECTLY on top of the trunk (never floating detached to the side!)
      const canopyScale = isNear ? 0.64 : 0.88;
      const c1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95 * canopyScale, 0), leafDark);
      c1.position.set(0, trunkH + 0.42 * canopyScale, 0);
      g.add(c1);

      const c2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.68 * canopyScale, 0), leafLight);
      c2.position.set(0, trunkH + 1.0 * canopyScale, 0);
      g.add(c2);

      g.position.set(gx, 0, sz * gHalfW);
      this.pitchGroup.add(g);
    }
  }

  _buildForestTree(x, z, scale = 1, pine = true) {
    const g = new THREE.Group();
    const barkMat = new THREE.MeshStandardMaterial({ color: 0x6e472b, roughness: 0.94, flatShading: true });
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 1.9, 7), barkMat);
    trunk.position.y = 0.95;
    g.add(trunk);

    if (pine) {
      const mat1 = new THREE.MeshStandardMaterial({ color: 0x246e34, roughness: 0.85, flatShading: true });
      const mat2 = new THREE.MeshStandardMaterial({ color: 0x338a42, roughness: 0.82, flatShading: true });
      const cone1 = new THREE.Mesh(new THREE.ConeGeometry(1.45, 2.2, 7), mat1);
      cone1.position.y = 2.5;
      g.add(cone1);
      const cone2 = new THREE.Mesh(new THREE.ConeGeometry(1.05, 1.85, 7), mat2);
      cone2.position.y = 3.7;
      g.add(cone2);
    } else {
      const leafMat = new THREE.MeshStandardMaterial({ color: 0x3aa844, roughness: 0.78, flatShading: true });
      const top = new THREE.Mesh(new THREE.DodecahedronGeometry(1.3, 0), leafMat);
      top.position.y = 2.65;
      g.add(top);
      const puff = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.85, 0),
        new THREE.MeshStandardMaterial({ color: 0x56c758, roughness: 0.78, flatShading: true })
      );
      puff.position.set(0.65, 2.2, 0.28);
      g.add(puff);
    }

    g.position.set(x, 0, z);
    g.scale.setScalar(scale);
    this.pitchGroup.add(g);
  }

  _buildGoalAndRail(pitch, signX, sidesSwapped = false) {
    const teamColor = this._goalSideColor(signX, sidesSwapped);
    const goalH = pitch.goalHeight || 3.15;
    const gHalfW = pitch.goalHalfW;
    const gDepth = pitch.goalDepth;
    const gx = signX * pitch.halfL;

    const postMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.22, metalness: 0.12 });
    const teamMat = new THREE.MeshStandardMaterial({ color: teamColor, roughness: 0.3, metalness: 0.08 });
    const netMat = new THREE.MeshStandardMaterial({
      map: this.netTex,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      roughness: 0.7,
    });

    // Two chunky front posts
    for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(PHYSICS.POST_RADIUS, PHYSICS.POST_RADIUS, goalH, 14), postMat);
      post.position.set(gx, goalH * 0.5, sz * gHalfW);
      this.pitchGroup.add(post);

      // Post cap sphere
      const cap = new THREE.Mesh(new THREE.SphereGeometry(PHYSICS.POST_RADIUS * 1.15, 12, 10), teamMat);
      cap.position.set(gx, goalH + 0.04, sz * gHalfW);
      this.pitchGroup.add(cap);

      // Side depth bar
      const backBar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, gDepth, 10), teamMat);
      backBar.rotation.z = Math.PI / 2;
      backBar.position.set(gx + signX * gDepth * 0.5, goalH, sz * gHalfW);
      this.pitchGroup.add(backBar);

      const backPost = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, goalH, 10), teamMat);
      backPost.position.set(gx + signX * gDepth, goalH * 0.5, sz * gHalfW);
      this.pitchGroup.add(backPost);
    }

    // Crossbar
    const crossbar = new THREE.Mesh(new THREE.CylinderGeometry(PHYSICS.POST_RADIUS * 0.92, PHYSICS.POST_RADIUS * 0.92, gHalfW * 2, 14), postMat);
    crossbar.rotation.x = Math.PI / 2;
    crossbar.position.set(gx, goalH, 0);
    this.pitchGroup.add(crossbar);

    // Goal floor tint cleanly elevated with polygonOffset
    const gFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(gDepth, gHalfW * 2),
      new THREE.MeshStandardMaterial({
        color: teamColor,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    gFloor.rotation.x = -Math.PI / 2;
    gFloor.position.set(gx + signX * gDepth * 0.5, 0.025, 0);
    this.pitchGroup.add(gFloor);

    // Back, top, and side nets
    const backNet = new THREE.Mesh(new THREE.PlaneGeometry(gHalfW * 2, goalH), netMat);
    backNet.position.set(gx + signX * gDepth, goalH * 0.5, 0);
    backNet.rotation.y = Math.PI / 2;
    this.pitchGroup.add(backNet);

    const topNet = new THREE.Mesh(new THREE.PlaneGeometry(gDepth, gHalfW * 2), netMat);
    topNet.rotation.x = -Math.PI / 2;
    topNet.position.set(gx + signX * gDepth * 0.5, goalH, 0);
    this.pitchGroup.add(topNet);

    for (const sz of [-1, 1]) {
      const sideNet = new THREE.Mesh(new THREE.PlaneGeometry(gDepth, goalH), netMat);
      sideNet.position.set(gx + signX * gDepth * 0.5, goalH * 0.5, sz * gHalfW);
      this.pitchGroup.add(sideNet);
    }

    // Signature curved arc goalkeeper track in front of the goal mouth!
    this._buildGkRail(pitch, signX, 'chrome', sidesSwapped);
  }

  _buildToyBleachers(pitch) {
    const standLen = pitch.halfL * 1.48;
    const zBack = -pitch.halfW - 2.35;
    const stepColors = [0xf2f7ff, 0xe2eefc, 0xd4e5f9];
    const crowdPalette = [0xff5a5f, 0xffd43b, 0x3b9dff, 0x51cf66, 0xcc5de8, 0xff922b, 0xffffff];

    for (let row = 0; row < 3; row++) {
      const step = new THREE.Mesh(
        new THREE.BoxGeometry(standLen, 0.85, 1.35),
        new THREE.MeshStandardMaterial({ color: stepColors[row], roughness: 0.65 })
      );
      step.position.set(0, 0.42 + row * 0.82, zBack - row * 1.2);
      this.pitchGroup.add(step);

      // Cute colorful toy peg spectators
      const count = Math.floor(standLen * 0.85);
      for (let i = 0; i < count; i++) {
        if (Math.random() < 0.22) continue;
        const pegColor = crowdPalette[Math.floor(Math.random() * crowdPalette.length)];
        const peg = new THREE.Mesh(
          new THREE.CapsuleGeometry(0.24, 0.42, 6, 8),
          new THREE.MeshStandardMaterial({ color: pegColor, roughness: 0.4 })
        );
        const px = -standLen * 0.46 + (i / Math.max(1, count - 1)) * standLen * 0.92;
        const py = 1.22 + row * 0.82;
        const pz = zBack - row * 1.2 + (Math.random() - 0.5) * 0.2;
        peg.position.set(px, py, pz);
        peg.userData.baseY = py;
        peg.userData.phase = Math.random() * Math.PI * 2;
        this.pitchGroup.add(peg);
        this.crowdPegs.push(peg);
      }
    }

    // Two cheerful corner floodlight towers
    for (const sx of [-1, 1]) {
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.26, 9.5, 10),
        new THREE.MeshStandardMaterial({ color: 0xe6edf5, roughness: 0.4, metalness: 0.3 })
      );
      pole.position.set(sx * (pitch.halfL + 1.4), 4.75, -pitch.halfW - 1.5);
      this.pitchGroup.add(pole);

      const lamp = new THREE.Mesh(
        new THREE.BoxGeometry(1.9, 0.72, 0.55),
        new THREE.MeshStandardMaterial({ color: 0xfffde6, emissive: 0xfff5b8, emissiveIntensity: 0.75 })
      );
      lamp.position.set(sx * (pitch.halfL + 1.4), 9.6, -pitch.halfW - 1.2);
      lamp.rotation.x = 0.45;
      this.pitchGroup.add(lamp);
    }
  }

  _buildToyTree(x, z, scale = 1) {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.36, 1.5, 8),
      new THREE.MeshStandardMaterial({ color: 0x9c6644, roughness: 0.9 })
    );
    trunk.position.y = 0.75;
    g.add(trunk);

    const leafMat = new THREE.MeshStandardMaterial({ color: 0x3ec95a, roughness: 0.65 });
    const leafTop = new THREE.Mesh(new THREE.SphereGeometry(1.15, 10, 8), leafMat);
    leafTop.position.y = 2.05;
    g.add(leafTop);

    const puff = new THREE.Mesh(
      new THREE.SphereGeometry(0.78, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0x5be072, roughness: 0.65 })
    );
    puff.position.set(0.55, 1.65, 0.3);
    g.add(puff);

    g.position.set(x, 0, z);
    g.scale.setScalar(scale);
    this.pitchGroup.add(g);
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
      const extraRunoff = this.currentArena === 'sokak' ? pitch.halfL * 0.06 : 0;
      const halfSpanX = pitch.halfL + (pitch.goalDepth || 2.8) + 0.95 + extraRunoff;
      const halfSpanZ = pitch.halfW + 1.65;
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
    const extraRunoff = this.currentArena === 'sokak' ? pitch.halfL * 0.16 : 0;
    const halfSpanX = pitch.halfL + (pitch.goalDepth || 2.8) + 2.6 + extraRunoff;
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

  setGraphicsMode(mode) {
    this.graphicsMode = mode === 'low' ? 'low' : 'high';
    const isLow = this.graphicsMode === 'low';
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isLow ? 1.0 : 1.5));
    // Real-time shadows stay OFF across both YÜKSEK and DÜŞÜK presets
    this.renderer.shadowMap.enabled = false;
    this.cloudsGroup.visible = !isLow && this.currentArena !== 'halisaha';
    this.handleResize();
    return this.graphicsMode;
  }

  toggleGraphicsMode() {
    return this.setGraphicsMode(this.graphicsMode === 'high' ? 'low' : 'high');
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
