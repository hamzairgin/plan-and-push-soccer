// Bright 3D renderer with First-Person Perspective (FPP) & real stadium.glb asset (Three.js)
import * as THREE from '../vendor/three.module.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { MeshoptDecoder } from '../vendor/meshopt_decoder.module.js';
import {
  ACTION_COLORS,
  PHYSICS,
  TEAM_COLORS,
  getMaxRangeForAction,
} from './constants.js';
import { buildArcLengthTable, clamp } from './math.js';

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
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();
    this.scene.background = createSkyTexture();
    this.scene.fog = new THREE.Fog('#c8f0ff', 120, 340);

    this.camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.25, 460);
    this.baseCamPos = new THREE.Vector3(0, 26, 23);
    this.baseCamTarget = new THREE.Vector3(0, 0, 1.0);
    this.shakeAmount = 0;

    // Camera mode: 'fpp' (default immersive first-person) | 'tactical' (elevated overview)
    this.cameraMode = 'fpp';
    this.fppYaw = 0;
    this.fppPitch = -0.22;
    this.fppTargetYaw = 0;
    this.fppTargetPitch = -0.22;
    this.fppAutoAimActive = true;
    this.fppCamPos = new THREE.Vector3(0, 1.9, 0);
    this.fppInitialized = false;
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
    this._loadStadiumModel();

    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.raycaster = new THREE.Raycaster();
    this.prevBallPos = new THREE.Vector3(0, PHYSICS.BALL_RADIUS, 0);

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

    // Destination glow ring & vertical light beacon for pass/shot/move preview (super legible in FPP!)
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

    this.destBeacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.36, 2.8, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x1fd6ff,
        transparent: true,
        opacity: 0.38,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.destBeacon.position.y = 1.4;
    this.destBeacon.visible = false;
    this.scene.add(this.destBeacon);

    // Subtle ground hover reticle so aiming in FPP feels crisp and exact
    this.hoverMarker = new THREE.Mesh(
      new THREE.RingGeometry(0.24, 0.4, 24),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      })
    );
    this.hoverMarker.rotation.x = -Math.PI / 2;
    this.hoverMarker.position.y = 0.07;
    this.hoverMarker.visible = false;
    this.scene.add(this.hoverMarker);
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
                if (m.transparent) return;
                m.side = THREE.DoubleSide;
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
  }

  setCameraMode(mode) {
    this.cameraMode = mode === 'tactical' ? 'tactical' : 'fpp';
    this.camera.fov = this.cameraMode === 'fpp' ? 62 : 42;
    this.camera.updateProjectionMatrix();
    if (this.lastPitchConfig && this.cameraMode === 'tactical') {
      this._updateCameraFraming(this.lastPitchConfig);
    }
    return this.cameraMode;
  }

  toggleCameraMode() {
    return this.setCameraMode(this.cameraMode === 'fpp' ? 'tactical' : 'fpp');
  }

  _wrapAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  _lerpAngle(cur, target, alpha) {
    const diff = this._wrapAngle(target - cur);
    return cur + diff * alpha;
  }

  resetFppForTurn(localPlayer, ball, pitch) {
    if (!localPlayer) return;
    let targetYaw = localPlayer.team === 'blue' ? 0 : Math.PI;
    let targetPitch = -0.22;

    if (localPlayer.role === 'gk') {
      targetYaw = localPlayer.team === 'blue' ? 0 : Math.PI;
      targetPitch = -0.14;
    } else if (ball && ball.ownerId === localPlayer.id) {
      // Ball carrier looks straight toward the opponent's goal!
      const goalX = (localPlayer.team === 'blue' ? 1 : -1) * pitch.halfL;
      targetYaw = Math.atan2(0 - localPlayer.z, goalX - localPlayer.x);
      targetPitch = -0.2;
    } else if (ball) {
      // Off-ball player looks straight at the ball
      targetYaw = Math.atan2(ball.z - localPlayer.z, ball.x - localPlayer.x);
      targetPitch = -0.22;
    }

    this.fppTargetYaw = targetYaw;
    this.fppTargetPitch = targetPitch;
    this.fppAutoAimActive = true;
    if (!this.fppInitialized) {
      this.fppYaw = targetYaw;
      this.fppPitch = targetPitch;
      this.fppCamPos.set(localPlayer.x, localPlayer.role === 'gk' ? 2.05 : 1.9, localPlayer.z);
      this.fppInitialized = true;
    }
  }

  adjustFppLook(deltaYaw, deltaPitch, isGk = false, team = 'blue') {
    this.fppAutoAimActive = false;
    this.fppYaw = this._wrapAngle(this.fppYaw + deltaYaw);
    this.fppPitch = clamp(this.fppPitch + deltaPitch, -0.72, 0.34);

    if (isGk) {
      const baseForward = team === 'blue' ? 0 : Math.PI;
      const rel = this._wrapAngle(this.fppYaw - baseForward);
      this.fppYaw = this._wrapAngle(baseForward + clamp(rel, -1.2, 1.2));
    }
  }

  setHoverPoint(pt) {
    if (!pt) {
      this.hoverMarker.visible = false;
      return;
    }
    this.hoverMarker.visible = true;
    this.hoverMarker.position.set(pt.x, 0.075, pt.z);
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

  _updateCameraFraming(pitch) {
    const aspect = Math.max(0.65, this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight));
    const vFov = (this.camera.fov * Math.PI) / 180;
    const hFov = 2 * Math.atan(Math.tan(vFov * 0.5) * aspect);

    // Compute exact distance so both full goals (width) and pitch + bleachers (depth) fit cleanly
    const halfSpanX = pitch.halfL + (pitch.goalDepth || 2.8) + 2.8;
    const halfSpanZ = pitch.halfW + 4.8;
    const distX = halfSpanX / Math.tan(hFov * 0.5);
    const distZ = (halfSpanZ * 1.18) / Math.tan(vFov * 0.5);
    const dist = Math.max(distX, distZ) * 1.02;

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
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    if (this.lastPitchConfig) {
      this._updateCameraFraming(this.lastPitchConfig);
    }
  }

  screenToGround(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const hit = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.groundPlane, hit)) {
      return { x: hit.x, z: hit.z };
    }
    return null;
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

  _buildTrajectoryArrow(plan, isLocalHuman, isPreview = false) {
    const group = new THREE.Group();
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

    const table = buildArcLengthTable(plan.p0, plan.p1, plan.p2, 28);
    const isShoot = plan.action === 'shoot';
    const baseY = isLocalHuman ? 0.3 : 0.24;
    const pts = [];
    const poly = table.getPolyline(24);
    for (let i = 0; i < poly.length; i++) {
      const frac = i / (poly.length - 1);
      // Slight parabolic loft on shots & passes makes trajectories pop clearly in FPP!
      const loft = isShoot ? Math.sin(frac * Math.PI) * 0.72 : Math.sin(frac * Math.PI) * 0.2;
      pts.push(new THREE.Vector3(poly[i].x, baseY + loft, poly[i].z));
    }
    const curve = new THREE.CatmullRomCurve3(pts);

    const radius = isLocalHuman ? (isShoot ? 0.16 : 0.13) : 0.095;
    const opacity = isLocalHuman ? (isPreview ? 0.98 : 0.92) : 0.7;
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
    });

    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 26, radius, 8, false), mat);
    group.add(tube);

    // Arrowhead cone at tip
    const endSample = table.sampleAtDistance(table.totalLength);
    const head = new THREE.Mesh(new THREE.ConeGeometry(radius * 2.6, radius * 5.2, 10), mat);
    head.position.set(endSample.x, baseY + 0.04, endSample.z);
    // Align cone tip (+Y) with tangent direction (tx, 0, tz)
    const dir = new THREE.Vector3(endSample.tx, 0, endSample.tz).normalize();
    head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    group.add(head);

    // Moving bright bead markers along curve (great depth cues in FPP!)
    const beadCount = Math.max(2, Math.floor(table.totalLength / 1.9));
    const beadGeo = new THREE.SphereGeometry(radius * (isLocalHuman ? 1.5 : 1.25), 8, 6);
    for (let i = 1; i < beadCount; i++) {
      const f = (i / beadCount + (this.time * 0.55) % 1) % 1;
      const p = table.sampleAtDistance(f * table.totalLength);
      const loft = isShoot ? Math.sin(f * Math.PI) * 0.72 : Math.sin(f * Math.PI) * 0.2;
      const bead = new THREE.Mesh(
        beadGeo,
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: isLocalHuman ? 0.95 : 0.72,
          depthWrite: false,
        })
      );
      bead.position.set(p.x, baseY + loft + 0.02, p.z);
      group.add(bead);
    }

    return group;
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
    const isFppMatch = mode === 'match' && this.cameraMode === 'fpp' && Boolean(localPlayer);

    // Camera positioning: Menu orbit, FPP gameplay (default), or Tactical overview (V toggle)
    let sx = 0;
    let sy = 0;
    if (this.shakeAmount > 0.005) {
      sx = (Math.random() - 0.5) * this.shakeAmount;
      sy = (Math.random() - 0.5) * this.shakeAmount;
      this.shakeAmount = Math.max(0, this.shakeAmount - dt * 2.8);
    }

    if (mode === 'menu') {
      const swayX = Math.sin(this.time * 0.28) * 6.5;
      const swayZ = Math.cos(this.time * 0.22) * 2.5;
      this.camera.fov = 44;
      this.camera.updateProjectionMatrix();
      this.camera.position.set(this.baseCamPos.x + swayX, Math.max(13, this.baseCamPos.y * 0.62), Math.max(16, this.baseCamPos.z * 0.68) + swayZ);
      this.camera.lookAt(0, 1.0, 0);
    } else if (isFppMatch) {
      if (this.camera.fov !== 62) {
        this.camera.fov = 62;
        this.camera.updateProjectionMatrix();
      }
      const eyeY = localPlayer.role === 'gk' ? 2.05 : 1.92;
      const desiredPos = new THREE.Vector3(localPlayer.x, eyeY, localPlayer.z);
      const posAlpha = 1 - Math.exp(-14 * dt);
      this.fppCamPos.lerp(desiredPos, posAlpha);

      if (snapshot.phase === 'plan') {
        if (this.fppAutoAimActive) {
          const rotAlpha = 1 - Math.exp(-7.5 * dt);
          this.fppYaw = this._lerpAngle(this.fppYaw, this.fppTargetYaw, rotAlpha);
          this.fppPitch += (this.fppTargetPitch - this.fppPitch) * rotAlpha;
        }
      } else if (snapshot.phase === 'push' || snapshot.phase === 'goal') {
        if (localPlayer.role === 'outfield') {
          const spd = Math.hypot(localPlayer.vx || 0, localPlayer.vz || 0);
          let steerYaw = null;
          if (spd > 1.2) {
            steerYaw = Math.atan2(localPlayer.vz, localPlayer.vx);
          } else {
            steerYaw = Math.atan2(snapshot.ball.z - localPlayer.z, snapshot.ball.x - localPlayer.x);
          }
          if (this.fppAutoAimActive || spd > 1.2) {
            this.fppYaw = this._lerpAngle(this.fppYaw, steerYaw, 1 - Math.exp(-4.0 * dt));
            this.fppPitch += (-0.18 - this.fppPitch) * (1 - Math.exp(-4.0 * dt));
          }
        }
      }

      const lookX = this.fppCamPos.x + Math.cos(this.fppYaw) * Math.cos(this.fppPitch) * 10;
      const lookY = this.fppCamPos.y + Math.sin(this.fppPitch) * 10;
      const lookZ = this.fppCamPos.z + Math.sin(this.fppYaw) * Math.cos(this.fppPitch) * 10;
      this.camera.position.set(this.fppCamPos.x + sx * 0.45, this.fppCamPos.y + sy * 0.45, this.fppCamPos.z);
      this.camera.lookAt(lookX, lookY, lookZ);
    } else {
      if (this.camera.fov !== 42) {
        this.camera.fov = 42;
        this.camera.updateProjectionMatrix();
      }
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

      // Hide own character mesh while looking out of their eyes in FPP!
      mesh.visible = !(isFppMatch && p.id === localPlayerId);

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

    // Rebuild trajectory arrows during PLAN
    while (this.arrowsGroup.children.length > 0) {
      this.arrowsGroup.remove(this.arrowsGroup.children[0]);
    }
    this.destMarker.visible = false;
    this.destBeacon.visible = false;
    if (mode !== 'match' || snapshot.phase !== 'plan') {
      this.hoverMarker.visible = false;
    }

    if (mode === 'match' && snapshot.phase === 'plan') {
      // Draw teammate plans (elevated & clearly visible in FPP, never enemy plans!)
      for (const p of snapshot.players) {
        if (!p.plan || p.id === localPlayerId) continue;
        if (localPlayer && p.team !== localPlayer.team) continue;
        const arr = this._buildTrajectoryArrow(p.plan, false, false);
        this.arrowsGroup.add(arr);
      }

      // Draw local player's active preview or locked plan prominently on top
      const shownPlan = previewPlan || (localPlayer ? localPlayer.plan : null);
      if (shownPlan && localPlayer && localPlayer.role === 'outfield') {
        const arr = this._buildTrajectoryArrow(shownPlan, true, Boolean(previewPlan));
        this.arrowsGroup.add(arr);

        // Glowing destination marker + vertical light beacon (super readable at eye level!)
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

        this.destBeacon.visible = true;
        this.destBeacon.position.set(shownPlan.p2.x, 1.4, shownPlan.p2.z);
        this.destBeacon.material.color.setHex(dColor);
        this.destBeacon.material.opacity = 0.28 + Math.sin(this.time * 6.0) * 0.1;
      }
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
    const v = new THREE.Vector3();

    const camDir = new THREE.Vector3();
    this.camera.getWorldDirection(camDir);
    const toTarget = new THREE.Vector3();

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
      // Hide our own floating tag when inside our own FPP eyes
      if (isYou && this.cameraMode === 'fpp') {
        el.style.display = 'none';
        continue;
      }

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
