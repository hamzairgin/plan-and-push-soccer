// Bright 3D overhead renderer with real stadium.glb cutaway (Three.js)
import * as THREE from '../vendor/three.module.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { MeshoptDecoder } from '../vendor/meshopt_decoder.module.js';
import {
  ACTION_COLORS,
  PHYSICS,
  TEAM_COLORS,
  getMaxRangeForAction,
} from './constants.js';
import { buildArcLengthTable, clamp, sample3DTrajectory } from './math.js';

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

function createSoccerBallTexture() {
  const w = 512;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fcfdff';
  ctx.fillRect(0, 0, w, h);

  // Playful bold pentagon-like spots for classic unmistakable soccer ball look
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

function createSkyTexture() {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 512;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0.0, '#4bb3ff');
  g.addColorStop(0.48, '#8ed8ff');
  g.addColorStop(0.75, '#dcf6ff');
  g.addColorStop(1.0, '#e8ffe9');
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
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.localClippingEnabled = true;

    this.scene = new THREE.Scene();
    this.scene.background = createSkyTexture();
    this.scene.fog = new THREE.Fog('#c8f0ff', 120, 340);

    this.camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.5, 420);
    this.baseCamPos = new THREE.Vector3(0, 26, 23);
    this.baseCamTarget = new THREE.Vector3(0, 0, 1.0);
    this.shakeAmount = 0;
    this.isMatchMode = false;
    this.rightGutterPx = 0;
    this.bottomGutterPx = 0;

    // Diagonal cutaway clipping plane removes near-side (+Z) upper roof & upper stands
    // while keeping far-side stands (-Z), end stands, floodlights, and lower perimeter intact.
    this.stadiumClipPlane = new THREE.Plane(new THREE.Vector3(0, -0.9, -1.0).normalize(), 12.0);
    this.onStadiumStatus = null;
    this.stadiumRoot = null;
    this.stadiumReady = false;

    this.shadowTex = createToyShadowTexture();
    this.netTex = createNetTexture();
    this.ballTex = createSoccerBallTexture();

    this.pitchGroup = new THREE.Group();
    this.scene.add(this.pitchGroup);
    this.stadiumGroup = new THREE.Group();
    this.scene.add(this.stadiumGroup);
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

    this._setupLights();
    this._setupClouds();
    this._setupBall();
    this._setupSelectionRings();
    this._setupBallTrail();
    this._initArrowPool(10);
    this._loadStadiumModel();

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
    this.handleResize();
    window.addEventListener('resize', () => this.handleResize());
  }

  _setupLights() {
    const hemi = new THREE.HemisphereLight('#eefaff', '#48a84f', 0.95);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight('#fff8e6', 1.45);
    sun.position.set(16, 36, 22);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 5;
    sun.shadow.camera.far = 115;
    const d = 28;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    this.sunLight = sun;
    this.scene.add(sun);

    // Subtle cool rim fill light from opposite side for chunky toy highlights
    const rim = new THREE.DirectionalLight('#a8dcff', 0.42);
    rim.position.set(-20, 16, -18);
    this.scene.add(rim);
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
    this.ballMesh.castShadow = true;
    this.ballGroup.add(this.ballMesh);
    this.scene.add(this.ballGroup);

    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.shadowTex,
      transparent: true,
      depthWrite: false,
    });
    this.ballShadow = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3), shadowMat);
    this.ballShadow.rotation.x = -Math.PI / 2;
    this.ballShadow.position.y = 0.025;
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

  _loadStadiumModel() {
    this.onStadiumStatus?.('loading');
    const loader = new GLTFLoader();
    if (MeshoptDecoder && MeshoptDecoder.supported) {
      loader.setMeshoptDecoder(MeshoptDecoder);
    }
    loader.load(
      './assets/stadium/stadium.glb',
      (gltf) => {
        const root = gltf.scene;
        root.traverse((obj) => {
          // Hide bundled decorative goalposts so only our interactive wider goals & foosball rails appear
          if (obj.name && obj.name.toLowerCase().includes('goal_post')) {
            obj.visible = false;
          }
          if (obj.isMesh) {
            obj.castShadow = false;
            obj.receiveShadow = true;
            if (obj.material) {
              const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
              mats.forEach((m) => {
                m.clippingPlanes = [this.stadiumClipPlane];
                m.clipShadows = true;
                if (!m.transparent) {
                  m.side = THREE.DoubleSide;
                }
              });
            }
          }
        });
        this.stadiumRoot = root;
        this.stadiumGroup.add(root);
        this.stadiumReady = true;
        if (this.lastPitchConfig) {
          this._fitStadiumToPitch(this.lastPitchConfig);
        }
        this.onStadiumStatus?.('ready');
      },
      undefined,
      (err) => {
        console.warn('Stadium GLB failed to load, keeping diorama fallback:', err);
        this.stadiumReady = false;
        this.onStadiumStatus?.('error');
      }
    );
  }

  _fitStadiumToPitch(pitch) {
    if (!this.stadiumRoot) return;
    // Verified world bounds of stadium.glb:
    // Goal lines at X = ±2265.2, advertising boards at Z = ±1749.8, turf floor at Y ≈ 38.0
    // Place stadium end walls cleanly behind the back of both goal nets so zero ad-boards intersect the goals!
    const scaleX = (pitch.halfL + (pitch.goalDepth || 2.8) + 2.2) / 2265.2;
    const scaleZ = (pitch.halfW + 3.2) / 1520.0;
    const scaleY = (scaleX + scaleZ) * 0.52;
    this.stadiumRoot.scale.set(scaleX, scaleY, scaleZ);
    // Align original stadium floor slightly below y=0 so our checkered pitch sits cleanly on top
    this.stadiumRoot.position.set(0, -38.8 * scaleY - 0.14, 0);
    // Keep near-side cutaway plane scaled to this pitch so zero roof/upper-stand blocks overhead camera!
    this.stadiumClipPlane.constant = (pitch.halfW + 4.2) / Math.hypot(0.9, 1.0);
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

  rebuildPitch(pitch) {
    const key = `${pitch.teamSize}_${pitch.halfL}_${pitch.halfW}_${pitch.goalHalfW}`;
    if (this.currentPitchKey === key) return;
    this.currentPitchKey = key;
    this.lastPitchConfig = pitch;

    while (this.pitchGroup.children.length > 0) {
      this.pitchGroup.remove(this.pitchGroup.children[0]);
    }
    this.crowdPegs = [];

    const L = pitch.halfL * 2;
    const W = pitch.halfW * 2;

    // 1. Main playable grass turf
    const turfMat = new THREE.MeshStandardMaterial({
      map: createPitchTexture(pitch),
      roughness: 0.85,
      metalness: 0.0,
    });
    const turf = new THREE.Mesh(new THREE.PlaneGeometry(L, W), turfMat);
    turf.rotation.x = -Math.PI / 2;
    turf.receiveShadow = true;
    this.pitchGroup.add(turf);

    // Ground base apron (sits under turf & stadium)
    const islandGeo = new THREE.BoxGeometry(L + 16.5, 2.2, W + 19.0);
    const islandMat = new THREE.MeshStandardMaterial({ color: 0x3fa64a, roughness: 0.9 });
    const island = new THREE.Mesh(islandGeo, islandMat);
    island.position.y = -1.22;
    island.receiveShadow = true;
    this.pitchGroup.add(island);

    // 2. Bouncy glossy arena bumper walls
    const wallH = 0.92;
    const wallThick = 0.55;
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf7faff, roughness: 0.35, metalness: 0.05 });
    const blueRailMat = new THREE.MeshStandardMaterial({ color: TEAM_COLORS.blue.primary, roughness: 0.32 });
    const redRailMat = new THREE.MeshStandardMaterial({ color: TEAM_COLORS.red.primary, roughness: 0.32 });

    // Sideline walls (north & south)
    for (const sz of [-1, 1]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(L + wallThick * 2, wallH, wallThick), whiteMat);
      side.position.set(0, wallH * 0.5, sz * (pitch.halfW + wallThick * 0.5));
      side.castShadow = true;
      side.receiveShadow = true;
      this.pitchGroup.add(side);

      // Colorful top trim stripe
      const stripeL = new THREE.Mesh(new THREE.BoxGeometry(L * 0.5, 0.22, wallThick + 0.08), blueRailMat);
      stripeL.position.set(-L * 0.25, wallH + 0.06, sz * (pitch.halfW + wallThick * 0.5));
      this.pitchGroup.add(stripeL);
      const stripeR = new THREE.Mesh(new THREE.BoxGeometry(L * 0.5, 0.22, wallThick + 0.08), redRailMat);
      stripeR.position.set(L * 0.25, wallH + 0.06, sz * (pitch.halfW + wallThick * 0.5));
      this.pitchGroup.add(stripeR);
    }

    // End walls split around each goal mouth
    const endSegLen = pitch.halfW - pitch.goalHalfW;
    for (const sx of [-1, 1]) {
      const railMat = sx < 0 ? blueRailMat : redRailMat;
      for (const sz of [-1, 1]) {
        const seg = new THREE.Mesh(new THREE.BoxGeometry(wallThick, wallH, endSegLen), whiteMat);
        seg.position.set(
          sx * (pitch.halfL + wallThick * 0.5),
          wallH * 0.5,
          sz * (pitch.goalHalfW + endSegLen * 0.5)
        );
        seg.castShadow = true;
        seg.receiveShadow = true;
        this.pitchGroup.add(seg);

        const cap = new THREE.Mesh(new THREE.BoxGeometry(wallThick + 0.08, 0.22, endSegLen), railMat);
        cap.position.set(
          sx * (pitch.halfL + wallThick * 0.5),
          wallH + 0.06,
          sz * (pitch.goalHalfW + endSegLen * 0.5)
        );
        this.pitchGroup.add(cap);
      }

      // Corner bevel bumper pads
      for (const sz of [-1, 1]) {
        const bev = new THREE.Mesh(new THREE.BoxGeometry(PHYSICS.CORNER_BEVEL * 1.48, wallH + 0.04, 0.45), whiteMat);
        bev.position.set(
          sx * (pitch.halfL - PHYSICS.CORNER_BEVEL * 0.46),
          wallH * 0.5,
          sz * (pitch.halfW - PHYSICS.CORNER_BEVEL * 0.46)
        );
        bev.rotation.y = sx * sz * (Math.PI / 4);
        bev.castShadow = true;
        this.pitchGroup.add(bev);
      }

      // 3. Build 3D Goals + Foosball Chrome Rail
      this._buildGoalAndRail(pitch, sx);
    }

    // Scale and fit imported 3D stadium cleanly around the dynamic pitch!
    if (this.stadiumReady) {
      this._fitStadiumToPitch(pitch);
    }

    // Update optimal framing camera & shadow frustum for this pitch size
    if (this.sunLight) {
      const sd = pitch.halfL + 12;
      this.sunLight.shadow.camera.left = -sd;
      this.sunLight.shadow.camera.right = sd;
      this.sunLight.shadow.camera.top = sd;
      this.sunLight.shadow.camera.bottom = -sd;
      this.sunLight.shadow.camera.updateProjectionMatrix();
    }
    this._updateCameraFraming(pitch);
  }

  _buildGoalAndRail(pitch, signX) {
    const teamColor = signX < 0 ? TEAM_COLORS.blue.primary : TEAM_COLORS.red.primary;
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
      const post = new THREE.Mesh(new THREE.CylinderGeometry(PHYSICS.POST_RADIUS, PHYSICS.POST_RADIUS, goalH, 16), postMat);
      post.position.set(gx, goalH * 0.5, sz * gHalfW);
      post.castShadow = true;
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
    const crossbar = new THREE.Mesh(new THREE.CylinderGeometry(PHYSICS.POST_RADIUS * 0.92, PHYSICS.POST_RADIUS * 0.92, gHalfW * 2, 16), postMat);
    crossbar.rotation.x = Math.PI / 2;
    crossbar.position.set(gx, goalH, 0);
    crossbar.castShadow = true;
    this.pitchGroup.add(crossbar);

    // Goal floor tint
    const gFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(gDepth, gHalfW * 2),
      new THREE.MeshStandardMaterial({ color: teamColor, transparent: true, opacity: 0.22 })
    );
    gFloor.rotation.x = -Math.PI / 2;
    gFloor.position.set(gx + signX * gDepth * 0.5, 0.02, 0);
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

    // Signature FOOSBALL CHROME RAIL spanning across the goalmouth!
    const railX = signX * (pitch.halfL - pitch.gkInset);
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe6edf5, roughness: 0.14, metalness: 0.88 });
    const railLen = gHalfW * 2 + 1.5;
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, railLen, 16), chromeMat);
    rod.rotation.x = Math.PI / 2;
    rod.position.set(railX, 0.22, 0);
    rod.receiveShadow = true;
    this.pitchGroup.add(rod);

    // Subtle recessed rail track strip on turf
    const track = new THREE.Mesh(
      new THREE.PlaneGeometry(0.48, gHalfW * 2),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 })
    );
    track.rotation.x = -Math.PI / 2;
    track.position.set(railX, 0.015, 0);
    this.pitchGroup.add(track);

    // Toy foosball end knobs / handles!
    for (const sz of [-1, 1]) {
      const mount = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.42, 12), teamMat);
      mount.rotation.x = Math.PI / 2;
      mount.position.set(railX, 0.24, sz * (gHalfW + 0.55));
      this.pitchGroup.add(mount);

      const handle = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), postMat);
      handle.position.set(railX, 0.24, sz * (gHalfW + 0.82));
      this.pitchGroup.add(handle);
    }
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
      step.receiveShadow = true;
      step.castShadow = true;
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
    trunk.castShadow = true;
    g.add(trunk);

    const leafMat = new THREE.MeshStandardMaterial({ color: 0x3ec95a, roughness: 0.65 });
    const leafTop = new THREE.Mesh(new THREE.SphereGeometry(1.15, 10, 8), leafMat);
    leafTop.position.y = 2.05;
    leafTop.castShadow = true;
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
      const offsetX = Math.round(this.rightGutterPx * 0.5);
      const offsetY = Math.round(this.bottomGutterPx * 0.38);
      this.camera.setViewOffset(w, h, offsetX, offsetY, w, h);
    } else {
      this.camera.clearViewOffset();
    }
  }

  setLayoutInsets(inMatch, rightPx = 0, bottomPx = 0) {
    this.isMatchMode = Boolean(inMatch);
    this.rightGutterPx = this.isMatchMode ? Math.max(0, rightPx) : 0;
    this.bottomGutterPx = this.isMatchMode ? Math.max(0, bottomPx) : 0;
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this._applyViewOffset(w, h);
    this.camera.updateProjectionMatrix();
    if (this.lastPitchConfig) {
      this._updateCameraFraming(this.lastPitchConfig);
    }
  }

  _updateCameraFraming(pitch) {
    const w = Math.max(1, this.canvas.clientWidth || window.innerWidth);
    const h = Math.max(1, this.canvas.clientHeight || window.innerHeight);
    const aspect = Math.max(0.65, w / h);
    const vFov = (this.camera.fov * Math.PI) / 180;
    const hFov = 2 * Math.atan(Math.tan(vFov * 0.5) * aspect);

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
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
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
    this.renderer.setPixelRatio(isLow ? 1.0 : Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.shadowMap.enabled = !isLow;
    if (this.sunLight) {
      this.sunLight.castShadow = !isLow;
    }
    this.cloudsGroup.visible = !isLow;
    if (this.stadiumRoot) {
      this.stadiumRoot.traverse((obj) => {
        if (obj.isMesh) obj.receiveShadow = !isLow;
      });
    }
    this.handleResize();
    return this.graphicsMode;
  }

  toggleGraphicsMode() {
    return this.setGraphicsMode(this.graphicsMode === 'high' ? 'low' : 'high');
  }

  _createToyPlayerMesh(player) {
    const group = new THREE.Group();
    const palette = TEAM_COLORS[player.team] || TEAM_COLORS.blue;
    const isGk = player.role === 'gk';
    const bodyColor = isGk ? palette.gk : palette.primary;
    const accentColor = isGk ? palette.gkAccent : palette.secondary;

    const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.28, metalness: 0.06 });
    const accentMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.32 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xffe0c4, roughness: 0.45 });
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x161c28, roughness: 0.1 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 });

    // Ground soft shadow disc
    const sh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.75, 1.75),
      new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, depthWrite: false })
    );
    sh.rotation.x = -Math.PI / 2;
    sh.position.y = 0.02;
    group.add(sh);

    const rig = new THREE.Group();
    group.add(rig);

    // Chunky glossy toy capsule body (Knockout Penguin silhouette!)
    const bodyScale = isGk ? 1.12 : 1.0;
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.48 * bodyScale, 0.48 * bodyScale, 8, 16), bodyMat);
    torso.position.y = 0.72 * bodyScale;
    torso.castShadow = true;
    rig.add(torso);

    // Belly/jersey stripe band
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.505 * bodyScale, 0.48 * bodyScale, 0.24, 16), accentMat);
    band.position.y = 0.68 * bodyScale;
    rig.add(band);

    // Cute rounded head
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.4 * bodyScale, 16, 14), skinMat);
    head.position.y = 1.46 * bodyScale;
    head.castShadow = true;
    rig.add(head);

    // Glossy eyes facing +X (local forward)
    for (const sz of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), eyeMat);
      eye.position.set(0.32 * bodyScale, 1.49 * bodyScale, sz * 0.15 * bodyScale);
      rig.add(eye);
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 6), whiteMat);
      glint.position.set(0.39 * bodyScale, 1.52 * bodyScale, sz * 0.13 * bodyScale);
      rig.add(glint);
    }

    if (isGk) {
      // Keeper cap + visor + oversized bouncy goalie gloves!
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.43 * bodyScale, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), bodyMat);
      cap.position.y = 1.51 * bodyScale;
      rig.add(cap);
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.08, 0.52), accentMat);
      visor.position.set(0.28, 1.66 * bodyScale, 0);
      rig.add(visor);

      for (const sz of [-1, 1]) {
        const glove = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), whiteMat);
        glove.position.set(0.34, 0.92, sz * 0.66);
        glove.castShadow = true;
        rig.add(glove);
      }

      // Sliding chrome carriage collar under GK
      const collar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.24, 0.26, 12),
        new THREE.MeshStandardMaterial({ color: 0xffd43b, roughness: 0.25, metalness: 0.45 })
      );
      collar.position.y = 0.2;
      group.add(collar);
    } else {
      // Cute hair tuft / team crest beanie
      const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.36, 8), bodyMat);
      tuft.position.set(-0.04, 1.9, 0);
      tuft.rotation.z = 0.25;
      rig.add(tuft);

      // Stubby little flippers/arms
      for (const sz of [-1, 1]) {
        const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.28, 6, 8), bodyMat);
        arm.position.set(0.06, 0.85, sz * 0.52);
        arm.rotation.x = sz * 0.45;
        arm.castShadow = true;
        rig.add(arm);
      }
    }

    // Stubby waddling feet
    const footMat = new THREE.MeshStandardMaterial({ color: 0x222938, roughness: 0.4 });
    const leftFoot = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.24), footMat);
    leftFoot.position.set(0.12, 0.09, -0.21);
    leftFoot.castShadow = true;
    const rightFoot = leftFoot.clone();
    rightFoot.position.z = 0.21;
    rig.add(leftFoot, rightFoot);

    group.userData = { rig, leftFoot, rightFoot, isGk, team: player.team };
    return group;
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
      const ribbonGeo = new THREE.BufferGeometry();
      ribbonGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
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
    const color =
      plan.action === 'shoot'
        ? ACTION_COLORS.shoot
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
      rig.mat.opacity = isLocalHuman ? 0.94 : 0.65;

      const sampled = sample3DTrajectory(plan, this.arrowSegments, rig.ptBuf);
      const pts = sampled.points;
      rig.totalLen = sampled.totalLength;
      const halfW = isLocalHuman ? (plan.action === 'shoot' ? 0.2 : 0.16) : 0.11;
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

  spawnBurst(x, z, color = 0xffffff, count = 10, speed = 5.5, confetti = false) {
    for (let i = 0; i < count; i++) {
      const palette = [0xff5a5f, 0xffd43b, 0x3b9dff, 0x51cf66, 0xcc5de8, 0xffffff];
      const mat = new THREE.MeshBasicMaterial({
        color: confetti ? palette[i % palette.length] : color,
      });
      const geo = confetti ? new THREE.BoxGeometry(0.24, 0.08, 0.18) : new THREE.SphereGeometry(0.16, 6, 6);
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

    this.rebuildPitch(snapshot.pitch);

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

    // Sync players
    const activeIds = new Set();
    for (const p of snapshot.players) {
      activeIds.add(p.id);
      let mesh = this.playerMeshes.get(p.id);
      if (!mesh || mesh.userData.isGk !== (p.role === 'gk') || mesh.userData.team !== p.team) {
        if (mesh) this.playersGroup.remove(mesh);
        mesh = this._createToyPlayerMesh(p);
        this.playersGroup.add(mesh);
        this.playerMeshes.set(p.id, mesh);
      }

      mesh.visible = true;

      mesh.position.set(p.x, 0, p.z);
      const { rig, leftFoot, rightFoot } = mesh.userData;
      // Rotate rig so local +X faces (cos(facing), sin(facing))
      rig.rotation.y = -p.facing;

      // Waddle & squash-and-stretch animations
      const spd = Math.hypot(p.vx || 0, p.vz || 0);
      const waddle = Math.min(1, spd / 5.0);
      const bob = Math.abs(Math.sin(p.animPhase || 0)) * 0.16 * waddle;
      rig.position.y = bob;
      rig.rotation.z = Math.sin(p.animPhase || 0) * 0.08 * waddle;

      if (p.kickAnim > 0) {
        const stretch = 1 + Math.sin(p.kickAnim * Math.PI) * 0.24;
        rig.scale.set(stretch, 1 / Math.sqrt(stretch), stretch);
      } else if (p.bumpAnim > 0) {
        const pop = 1 + Math.sin(p.bumpAnim * Math.PI) * 0.18;
        rig.scale.set(pop, 0.85, pop);
      } else if (p.gkDiveTimer > 0) {
        rig.rotation.x = -(p.gkDiveDir || 1) * 0.38;
        rig.scale.set(1.05, 0.92, 1.18);
      } else {
        rig.rotation.x = 0;
        rig.scale.set(1, 1, 1);
      }

      leftFoot.position.x = 0.12 + Math.sin(p.animPhase || 0) * 0.16 * waddle;
      rightFoot.position.x = 0.12 - Math.sin(p.animPhase || 0) * 0.16 * waddle;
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

    this.ballShadow.position.set(b.x, 0.025, b.z);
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
      this.humanHalo.material.color.setHex(localPlayer.role === 'gk' ? 0xffeb66 : 0x00f0ff);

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
    const w = window.innerWidth;
    const h = window.innerHeight;
    const seen = new Set();
    const v = this._tmpProj;

    const camDir = this._tmpCamDir;
    this.camera.getWorldDirection(camDir);
    const toTarget = this._tmpToTarget;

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
      el.className = `player-tag ${p.team}${isYou ? ' is-you' : ''}${p.role === 'gk' ? ' is-gk' : ''}`;
      el.textContent = isYou ? (p.role === 'gk' ? 'YOU • GK' : 'YOU') : p.name;

      v.set(p.x, p.role === 'gk' ? 2.5 : 2.38, p.z);
      toTarget.subVectors(v, this.camera.position);
      const inFront = toTarget.dot(camDir) > 0.2;
      v.project(this.camera);
      if (!inFront || v.z > 1 || v.z < -1) {
        el.style.display = 'none';
      } else {
        el.style.display = 'block';
        const sx = (v.x * 0.5 + 0.5) * w;
        const sy = (-v.y * 0.5 + 0.5) * h;
        el.style.transform = `translate(-50%, -100%) translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px)`;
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
