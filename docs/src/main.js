// Main application controller wiring menus, Training Mode, Dual-Channel PeerJS 60 FPS Multiplayer,
// interactive Ball Strike Point widget, Graphics toggle (High/Low), and FPS & Ping telemetry.
import { ARENAS, DEFAULT_ARENA, PHYSICS, PITCH_CONFIGS, canUseFirstTimeShot, sanitizeArenaId } from './constants.js';
import { MatchSimulation } from './simulation.js';
import { GameRenderer } from './renderer.js';
import { InputController } from './input.js';
import { ArcadeAudio } from './audio.js';
import { PeerMultiplayer } from './network.js';
import { buildPlanFromAim } from './math.js';
import {
  subscribeAuthState,
  signInWithGoogle,
  signInAsGuest,
  claimUsername,
  signOutUser,
  isInAppBrowser,
  IN_APP_HELPER_MSG,
} from '../firebase-auth.js';
import { validateUsername } from '../profanity-filter.js';

const $ = (id) => document.getElementById(id);

const canvas = $('game-canvas');
const labelLayer = $('label-layer');
const renderer = new GameRenderer(canvas, labelLayer);
const audio = new ArcadeAudio();

const state = {
  screen: 'menu', // 'menu' | 'training' | 'online' | 'lobby' | 'match'
  mode: 'training', // 'training' | 'online'
  selectedSize: 3,
  selectedArena: DEFAULT_ARENA,
  trainTeam: 'blue',
  trainRole: 'outfield',
  sim: null, // Used for BOTH Training AND Online local 60 FPS simulation (Host or Replica Guest!)
  localPlayerId: null,
  lobby: null,
  myClientId: null,
  pingMs: null,
  lastCountdownInt: null,
  lastShownEnd: false,
  fpsFrames: 0,
  fpsAccum: 0,
  currentFps: 60,
  auth: {
    status: 'loading',
    user: null,
    profile: null,
    isGuest: false,
    displayName: null,
  },
  pendingInviteCode: null,
};

// Persist Graphics quality preference (High / Low)
const savedGfx = (() => {
  try {
    return localStorage.getItem('ppsoccer_gfx') === 'low' ? 'low' : 'high';
  } catch {
    return 'high';
  }
})();
function applyGraphicsMode(mode) {
  const actual = renderer.setGraphicsMode(mode);
  try {
    localStorage.setItem('ppsoccer_gfx', actual);
  } catch {}
  const isLow = actual === 'low';
  const menuBtn = $('btn-menu-gfx');
  const hudBtn = $('btn-hud-gfx');
  if (menuBtn) {
    menuBtn.textContent = isLow ? '⚡ Grafik: DÜŞÜK' : '⚡ Grafik: YÜKSEK';
    menuBtn.classList.toggle('is-low', isLow);
  }
  if (hudBtn) {
    hudBtn.textContent = isLow ? 'Grafik: Düşük' : 'Grafik: Yüksek';
    hudBtn.classList.toggle('is-low', isLow);
  }
}
applyGraphicsMode(savedGfx);

// ==================== MOBILE ORIENTATION LOCK & LAYOUT INSETS ====================
function isTouchOrMobile() {
  return (
    window.matchMedia?.('(pointer: coarse)').matches ||
    (navigator.maxTouchPoints && navigator.maxTouchPoints > 0) ||
    Math.min(window.innerWidth, window.innerHeight) <= 600
  );
}

function updateOrientationOverlay() {
  const overlay = $('rotate-overlay');
  if (!overlay) return;
  const isPortrait = window.innerHeight > window.innerWidth;
  overlay.classList.toggle('hidden', !(isPortrait && isTouchOrMobile()));
}

function tryLockMobileLandscape() {
  if (!isTouchOrMobile()) return;
  try {
    if (screen.orientation && typeof screen.orientation.lock === 'function') {
      const p = screen.orientation.lock('landscape');
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
  } catch {}
}

function syncRendererLayout() {
  if (state.screen === 'match') {
    const dock = $('hud-right-dock');
    const pill = $('bottom-status-pill');
    const dockRect = dock ? dock.getBoundingClientRect() : null;
    const dockW =
      dockRect && dockRect.width > 0
        ? Math.ceil(Math.max(dockRect.width + 14, window.innerWidth - dockRect.left + 6))
        : 170;
    const pillH = pill ? Math.ceil(pill.getBoundingClientRect().height) + 12 : 46;
    renderer.setLayoutInsets(true, dockW, pillH);
  } else {
    renderer.setLayoutInsets(false, 0, 0);
  }
}

function getFullscreenElement() {
  return document.fullscreenElement || document.webkitFullscreenElement || null;
}

function isFullscreenSupported() {
  const el = document.documentElement;
  return Boolean(el.requestFullscreen || el.webkitRequestFullscreen);
}

let fsHintTimer = null;
function updateFullscreenButton() {
  const btn = $('btn-fullscreen');
  if (!btn) return;
  const active = Boolean(getFullscreenElement());
  btn.textContent = active ? '⛶ Küçült' : '⛶ Tam Ekran';
  btn.classList.toggle('is-active', active);
}

function tryEnterMobileFullscreen() {
  if (!isTouchOrMobile() || getFullscreenElement() || !isFullscreenSupported()) return;
  try {
    const el = document.documentElement;
    const fn = el.requestFullscreen || el.webkitRequestFullscreen;
    const res = fn.call(el, { navigationUI: 'hide' });
    if (res && typeof res.catch === 'function') res.catch(() => {});
  } catch {}
}

function toggleFullscreen() {
  const btn = $('btn-fullscreen');
  if (!isFullscreenSupported()) {
    if (btn) {
      btn.textContent = 'Ana Ekrana Ekle';
      clearTimeout(fsHintTimer);
      fsHintTimer = setTimeout(updateFullscreenButton, 2200);
    }
    return;
  }
  try {
    if (getFullscreenElement()) {
      const exitFn = document.exitFullscreen || document.webkitExitFullscreen;
      const res = exitFn?.call(document);
      if (res && typeof res.catch === 'function') res.catch(() => {});
    } else {
      const el = document.documentElement;
      const reqFn = el.requestFullscreen || el.webkitRequestFullscreen;
      const res = reqFn.call(el, { navigationUI: 'hide' });
      if (res && typeof res.catch === 'function') res.catch(() => {});
    }
  } catch {}
}

function handleViewportUpdate() {
  updateOrientationOverlay();
  renderer.handleResize();
  syncRendererLayout();
}

window.addEventListener('resize', handleViewportUpdate);
window.addEventListener('orientationchange', () => {
  setTimeout(handleViewportUpdate, 120);
});
window.visualViewport?.addEventListener('resize', handleViewportUpdate);
window.visualViewport?.addEventListener('scroll', handleViewportUpdate);
screen.orientation?.addEventListener?.('change', handleViewportUpdate);
document.addEventListener('fullscreenchange', () => {
  updateFullscreenButton();
  setTimeout(handleViewportUpdate, 80);
});
document.addEventListener('webkitfullscreenchange', () => {
  updateFullscreenButton();
  setTimeout(handleViewportUpdate, 80);
});
updateOrientationOverlay();
updateFullscreenButton();

// ==================== COLLAPSIBLE SETTINGS DRAWER ====================
const settingsWrapper = $('settings-wrapper');
const settingsToggle = $('btn-settings-toggle');
function setSettingsOpen(open) {
  if (!settingsWrapper || !settingsToggle) return;
  settingsWrapper.classList.toggle('open', open);
  settingsToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  const drawer = $('settings-drawer');
  if (drawer) drawer.setAttribute('aria-hidden', open ? 'false' : 'true');
}
settingsToggle?.addEventListener('click', (e) => {
  e.stopPropagation();
  audio.playButton();
  setSettingsOpen(!settingsWrapper.classList.contains('open'));
});
settingsWrapper?.addEventListener('pointerdown', (e) => e.stopPropagation());
document.addEventListener('pointerdown', (e) => {
  if (settingsWrapper && settingsWrapper.classList.contains('open') && !settingsWrapper.contains(e.target)) {
    setSettingsOpen(false);
  }
});

// ==================== INTERACTIVE BALL STRIKE POINT WIDGET ====================
function drawStrikeBallCanvas() {
  const c = $('strike-ball-canvas');
  if (!c) return;
  const ctx = c.getContext('2d');
  const w = c.width;
  const h = c.height;
  const cx = w * 0.5;
  const cy = h * 0.5;
  const r = w * 0.5;

  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();

  // Base white shaded 3D sphere
  const baseGrad = ctx.createRadialGradient(cx * 0.72, cy * 0.62, r * 0.08, cx, cy, r * 1.05);
  baseGrad.addColorStop(0.0, '#ffffff');
  baseGrad.addColorStop(0.55, '#eef2f6');
  baseGrad.addColorStop(0.88, '#c0cad6');
  baseGrad.addColorStop(1.0, '#8a97a8');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, w, h);

  // Classic crisp pentagon patches
  const drawPent = (px, py, pr, rot = -Math.PI / 2) => {
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = rot + (i * Math.PI * 2) / 5;
      const vx = px + Math.cos(a) * pr;
      const vy = py + Math.sin(a) * pr;
      if (i === 0) ctx.moveTo(vx, vy);
      else ctx.lineTo(vx, vy);
    }
    ctx.closePath();
    ctx.fillStyle = '#18202c';
    ctx.fill();
  };

  // Seam lines radiating from center pentagon
  ctx.strokeStyle = 'rgba(30,40,56,0.38)';
  ctx.lineWidth = 2.2;
  const centerR = 20;
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / 5;
    const x1 = cx + Math.cos(a) * centerR;
    const y1 = cy + Math.sin(a) * centerR;
    const x2 = cx + Math.cos(a) * (r + 12);
    const y2 = cy + Math.sin(a) * (r + 12);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    // Outer pentagon sitting on each seam edge
    const ox = cx + Math.cos(a) * (r * 0.92);
    const oy = cy + Math.sin(a) * (r * 0.92);
    drawPent(ox, oy, 20, a + Math.PI);
  }
  drawPent(cx, cy, centerR);

  // Glossy specular highlight on upper-left
  const spec = ctx.createRadialGradient(cx * 0.65, cy * 0.5, 2, cx * 0.65, cy * 0.5, r * 0.5);
  spec.addColorStop(0, 'rgba(255,255,255,0.52)');
  spec.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = spec;
  ctx.fillRect(0, 0, w, h);

  ctx.restore();
}
drawStrikeBallCanvas();

function updateStrikeWidgetUI(hitX, hitY) {
  const reticle = $('strike-reticle');
  const label = $('strike-label');
  if (!reticle || !label) return;
  // Map hitX [-1,1] -> left [12%, 88%], hitY [-1,1] (bottom=-1, top=+1) -> top [88%, 12%]
  const leftPct = 50 + hitX * 36;
  const topPct = 50 - hitY * 36;
  reticle.style.left = `${leftPct}%`;
  reticle.style.top = `${topPct}%`;

  const parts = [];
  const hasH = Math.abs(hitX) >= 0.14;
  const hasV = Math.abs(hitY) >= 0.14;
  if (!hasH && !hasV) {
    label.textContent = 'Merkez • Düz';
    return;
  }
  if (hasH && !hasV) {
    label.textContent = hitX > 0 ? 'Sağdan Sola Falso' : 'Soldan Sağa Falso';
    return;
  }
  if (hitX >= 0.14) parts.push('Sola Kavis');
  else if (hitX <= -0.14) parts.push('Sağa Kavis');
  if (hitY <= -0.14) parts.push('Aşırtma');
  else if (hitY >= 0.14) parts.push('Sert Alçak');
  label.textContent = parts.join(' • ');
}

let strikeDragging = false;
const strikePad = $('strike-pad');
function updateStrikeFromPointer(clientX, clientY) {
  const rect = strikePad.getBoundingClientRect();
  const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
  const ny = -(((clientY - rect.top) / rect.height) * 2 - 1); // bottom = -1, top = +1
  const sp = input.setStrikePoint(nx, ny);
  updateStrikeWidgetUI(sp.hitX, sp.hitY);
}
strikePad.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  e.stopPropagation();
  strikeDragging = true;
  strikePad.setPointerCapture?.(e.pointerId);
  updateStrikeFromPointer(e.clientX, e.clientY);
});
window.addEventListener('pointermove', (e) => {
  if (!strikeDragging) return;
  e.preventDefault();
  updateStrikeFromPointer(e.clientX, e.clientY);
});
window.addEventListener('pointerup', () => {
  strikeDragging = false;
});
window.addEventListener('pointercancel', () => {
  strikeDragging = false;
});
strikePad.addEventListener('dblclick', () => {
  audio.playButton();
  const sp = input.setStrikePoint(0, 0);
  updateStrikeWidgetUI(sp.hitX, sp.hitY);
});
$('btn-strike-center').addEventListener('click', () => {
  audio.playButton();
  const sp = input.setStrikePoint(0, 0);
  updateStrikeWidgetUI(sp.hitX, sp.hitY);
});

// Keep a live diorama simulation running softly behind the main menu
let menuPreviewSim = new MatchSimulation({ teamSize: state.selectedSize, arena: state.selectedArena, humanTeam: 'blue', humanRole: 'outfield' });

function showScreen(name) {
  state.screen = name;
  $('auth-loading-screen')?.classList.toggle('hidden', name !== 'auth-loading');
  $('login-screen')?.classList.toggle('hidden', name !== 'login');
  $('username-screen')?.classList.toggle('hidden', name !== 'username');
  $('menu-screen').classList.toggle('hidden', name !== 'menu');
  $('training-screen').classList.toggle('hidden', name !== 'training');
  $('online-screen').classList.toggle('hidden', name !== 'online');
  $('lobby-screen').classList.toggle('hidden', name !== 'lobby');
  $('match-hud').classList.toggle('hidden', name !== 'match');
  if (name !== 'match') {
    setSettingsOpen(false);
    $('end-screen').classList.add('hidden');
    $('goal-splash').classList.add('hidden');
    $('strike-widget').classList.add('hidden');
    renderer.setLayoutInsets(false, 0, 0);
  } else {
    requestAnimationFrame(() => syncRendererLayout());
  }
}

function syncSizePills(size) {
  state.selectedSize = Number(size);
  const cfg = PITCH_CONFIGS[state.selectedSize];
  ['menu-size-pills', 'train-size-pills', 'online-size-pills'].forEach((gid) => {
    const group = $(gid);
    if (!group) return;
    group.querySelectorAll('.pill-btn').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.size) === state.selectedSize);
    });
  });
  $('menu-size-desc').textContent = cfg.desc;
  if (state.screen === 'menu') {
    menuPreviewSim = new MatchSimulation({ teamSize: state.selectedSize, arena: state.selectedArena, humanTeam: 'blue', humanRole: 'outfield' });
  }
}

function syncArenaPills(arena) {
  state.selectedArena = sanitizeArenaId(arena);
  const cfg = ARENAS[state.selectedArena];
  ['menu-arena-pills', 'train-arena-pills', 'online-arena-pills'].forEach((gid) => {
    const group = $(gid);
    if (!group) return;
    group.querySelectorAll('.pill-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.arena === state.selectedArena);
    });
  });
  const descEl = $('menu-arena-desc');
  if (descEl && cfg) descEl.textContent = cfg.desc;
  if (menuPreviewSim) menuPreviewSim.arena = state.selectedArena;
}

function buildSimSnapshot(sim) {
  return {
    teamSize: sim.teamSize,
    arena: sim.arena || state.selectedArena,
    pitch: sim.pitch,
    phase: sim.phase,
    phaseTimer: Math.max(0, sim.phaseTimer),
    phaseDuration: sim.phaseDuration,
    turnNumber: sim.turnNumber,
    score: sim.score,
    lastScorerTeam: sim.lastScorerTeam,
    winnerTeam: sim.winnerTeam,
    players: sim.players,
    ball: sim.ball,
  };
}

function getActiveSnapshot() {
  if (state.screen !== 'match') {
    return buildSimSnapshot(menuPreviewSim);
  }
  return state.sim ? buildSimSnapshot(state.sim) : null;
}

// ==================== INPUT CONTROLLER ====================
const input = new InputController(canvas, renderer, {
  getContext() {
    const snap = getActiveSnapshot();
    if (!snap || state.screen !== 'match') return { active: false };
    const localPlayer = snap.players.find((p) => p.id === state.localPlayerId) || null;
    return {
      active: true,
      phase: snap.phase,
      pitch: snap.pitch,
      localPlayer,
      isCarrier: Boolean(localPlayer && snap.ball.ownerId === localPlayer.id),
      canFirstTimeShot: canUseFirstTimeShot(localPlayer, snap),
    };
  },
  onPlanChange(plan) {
    if (state.screen !== 'match' || !state.sim) return;
    state.sim.setPlayerPlan(state.localPlayerId, plan);
    if (state.mode === 'online') {
      net.submitPlan(plan);
    }
  },
  onReadyToggle() {
    if (state.screen !== 'match' || !state.sim) return;
    const me = state.sim.getPlayer(state.localPlayerId);
    if (!me || me.role !== 'outfield' || state.sim.phase !== 'plan') return;
    const nextReady = !me.ready;
    audio.playButton();
    if (state.mode === 'online') {
      me.ready = nextReady;
      net.setReady(nextReady);
    } else {
      state.sim.setPlayerReady(state.localPlayerId, nextReady);
    }
  },
  onGkInput(gkInput) {
    if (state.screen !== 'match' || !state.sim) return;
    // Always apply locally immediately for ZERO-LAG client-side GK prediction!
    state.sim.setGoalkeeperInput(state.localPlayerId, gkInput);
    if (state.mode === 'online') {
      net.sendGkInput(gkInput);
    }
  },
  onActionChange(action) {
    document.querySelectorAll('.action-btn[data-action]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.action === action);
    });
  },
  onOffballActionChange(action) {
    $('btn-offball-fts')?.classList.toggle('active', action === 'first_time_shot');
    $('btn-offball-move')?.classList.toggle('active', action === 'move');
  },
});

// ==================== DUAL-CHANNEL PEERJS WEBRTC MULTIPLAYER ====================
const net = new PeerMultiplayer({
  onStatus(text) {
    const el = $('p2p-status');
    if (text) {
      el.textContent = text;
      el.classList.remove('hidden');
    } else {
      el.classList.add('hidden');
    }
  },
  onPing(ms) {
    state.pingMs = ms;
  },
  onMessage(msg) {
    if (msg.type === 'room_joined') {
      state.myClientId = msg.clientId;
      state.lobby = msg.lobby;
      hideErrors();
      $('p2p-status').classList.add('hidden');
      renderLobby();
      showScreen('lobby');
    } else if (msg.type === 'lobby_state') {
      state.lobby = msg.lobby;
      renderLobby();
    } else if (msg.type === 'room_left') {
      state.lobby = null;
      state.sim = null;
      state.pingMs = null;
      if (state.screen === 'lobby' || state.screen === 'match') {
        showScreen('online');
      }
    } else if (msg.type === 'match_started') {
      state.mode = 'online';
      state.localPlayerId = msg.playerId;
      state.lastCountdownInt = null;
      state.lastShownEnd = false;
      state.pingMs = msg.isHost ? 0 : state.pingMs;

      if (msg.isHost) {
        // Host renders its authoritative simulation directly at 60 FPS!
        state.sim = net.hostSim;
      } else {
        // Guest creates a local replica MatchSimulation to run 60 FPS deterministic PUSH! + zero-lag GK!
        state.sim = new MatchSimulation({
          teamSize: msg.teamSize,
          arena: msg.arena || (state.lobby ? state.lobby.arena : DEFAULT_ARENA),
          slotAssignments: msg.slots,
          isClientReplica: true,
        });
        if (msg.sync) state.sim.applyPhaseSync(msg.sync);
      }
      input.resetTurn();
      updateStrikeWidgetUI(0, 0);
      tryLockMobileLandscape();
      showScreen('match');
      audio.playWhistle();
    } else if (msg.type === 'turn_start') {
      // Guest launches deterministic PUSH! locally at 60 FPS!
      if (state.sim && !net.isHost) {
        state.sim.applyTurnStartPacket(msg.pkt);
        state.sim.consumeEvents();
        input.resetTurn();
        updateStrikeWidgetUI(0, 0);
        if (msg.events) processEvents(msg.events, state.sim.pitch);
      }
    } else if (msg.type === 'phase_sync') {
      if (state.sim && !net.isHost) {
        const prevPhase = state.sim.phase;
        state.sim.applyPhaseSync(msg.sync);
        if (msg.sync.phase === 'plan' && prevPhase !== 'plan') {
          input.resetTurn();
          updateStrikeWidgetUI(0, 0);
          state.lastCountdownInt = null;
        }
        if (msg.sync.events) processEvents(msg.sync.events, state.sim.pitch);
      }
    } else if (msg.type === 'corr') {
      if (state.sim && !net.isHost) {
        state.sim.applyFastCorrection(msg.c, state.localPlayerId);
      }
    } else if (msg.type === 'ev' || msg.type === 'host_events') {
      if (state.sim && msg.events) {
        processEvents(msg.events, state.sim.pitch);
      }
    } else if (msg.type === 'teammate_plan') {
      if (state.sim && state.sim.phase === 'plan' && msg.id !== state.localPlayerId) {
        const p = state.sim.getPlayer(msg.id);
        if (p) {
          p.plan = msg.p
            ? buildPlanFromAim({ x: p.x, z: p.z }, { x: msg.p[1], z: msg.p[2] }, msg.p[0], state.sim.pitch, msg.p[3], msg.p[4])
            : null;
        }
      }
    } else if (msg.type === 'team_plans_batch') {
      if (state.sim && state.sim.phase === 'plan' && Array.isArray(msg.list)) {
        for (const row of msg.list) {
          const p = state.sim.getPlayer(row[0]);
          if (!p || p.id === state.localPlayerId) continue;
          p.plan = buildPlanFromAim({ x: p.x, z: p.z }, { x: row[2], z: row[3] }, row[1], state.sim.pitch, row[4], row[5]);
        }
      }
    } else if (msg.type === 'player_ready') {
      if (state.sim) {
        const p = state.sim.getPlayer(msg.id);
        if (p) p.ready = Boolean(msg.r);
      }
    } else if (msg.type === 'error') {
      showOnlineError(msg.message);
    }
  },
});

function showOnlineError(text) {
  $('p2p-status').classList.add('hidden');
  const target = state.screen === 'lobby' ? $('lobby-error') : $('online-error');
  target.textContent = text;
  target.classList.remove('hidden');
}
function hideErrors() {
  $('online-error').classList.add('hidden');
  $('lobby-error').classList.add('hidden');
}

function renderLobby() {
  const lob = state.lobby;
  if (!lob) return;
  const isHost = lob.hostId === state.myClientId;
  $('lobby-room-code').textContent = lob.code;
  $('lobby-fill-bots').checked = Boolean(lob.fillBots);
  $('lobby-fill-bots').disabled = !isHost;

  const badge = $('lobby-role-badge');
  badge.textContent = isHost ? 'P2P HOST' : 'P2P GUEST';
  badge.className = `vis-badge ${isHost ? 'host' : 'guest'}`;

  $('lobby-size-pills').querySelectorAll('.pill-btn').forEach((btn) => {
    const s = Number(btn.dataset.size);
    btn.classList.toggle('active', s === lob.teamSize);
    btn.disabled = !isHost;
  });

  const lobArena = sanitizeArenaId(lob.arena);
  $('lobby-arena-pills')?.querySelectorAll('.pill-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.arena === lobArena);
    btn.disabled = !isHost;
  });

  const meSlot = lob.slots.find((s) => s.clientId === state.myClientId);
  if (meSlot && document.activeElement !== $('lobby-name-input')) {
    $('lobby-name-input').value =
      (!state.auth.isGuest && state.auth.displayName) ||
      meSlot.name ||
      $('player-name-input').value.trim() ||
      'Striker';
  }
  syncAccountUI();

  $('btn-lobby-start').classList.toggle('hidden', !isHost);
  $('lobby-waiting-badge').classList.toggle('hidden', isHost);

  const blueWrap = $('lobby-blue-slots');
  const redWrap = $('lobby-red-slots');
  blueWrap.innerHTML = '';
  redWrap.innerHTML = '';

  lob.slots.forEach((slot) => {
    const btn = document.createElement('button');
    const isMe = slot.clientId === state.myClientId;
    btn.className = `slot-btn${isMe ? ' is-me' : ''}`;
    const roleLabel = slot.role === 'gk' ? 'GK' : `OUT #${slot.slotIndex}`;
    const occLabel = slot.clientId
      ? `${slot.name}${slot.isHost ? ' ★' : ''}`
      : lob.fillBots
        ? 'AI Bot (Open)'
        : 'Open Slot';
    btn.innerHTML = `
      <span class="slot-role ${slot.role === 'gk' ? 'gk' : ''}">${roleLabel}</span>
      <span>${occLabel}</span>
    `;
    btn.addEventListener('click', () => {
      if (!slot.clientId || isMe) {
        audio.playButton();
        net.pickSlot(slot.team, slot.role, slot.slotIndex);
      }
    });
    (slot.team === 'blue' ? blueWrap : redWrap).appendChild(btn);
  });
}

// ==================== MATCH EVENTS & HUD SYNC ====================
function processEvents(events, pitch) {
  for (const ev of events) {
    if (ev.type === 'phase_push') {
      input.resetTurn();
      updateStrikeWidgetUI(0, 0);
      audio.playWhistle();
    } else if (ev.type === 'phase_plan') {
      input.resetTurn();
      updateStrikeWidgetUI(0, 0);
      state.lastCountdownInt = null;
    } else if (ev.type === 'kick') {
      audio.playKick(ev.power || 0.7);
      renderer.spawnBurst(ev.x, ev.z, 0xffd43b, 10, 4.5);
      renderer.addShake(0.28 + (ev.power || 0.5) * 0.25);
    } else if (ev.type === 'first_time_shot') {
      audio.playKick(1.0);
      renderer.spawnBurst(ev.x, ev.z, 0xffc107, 16, 6.2);
      renderer.addShake(0.42);
    } else if (ev.type === 'pass') {
      audio.playPass();
      renderer.spawnBurst(ev.x, ev.z, 0x64e6ff, 6, 3.5);
    } else if (ev.type === 'bounce') {
      audio.playBounce();
      renderer.spawnBurst(ev.x, ev.z, 0xffffff, 5, 3.0);
    } else if (ev.type === 'bump') {
      audio.playBump(ev.intensity || 0.6);
      renderer.spawnBurst(ev.x, ev.z, 0xfff3bf, 9, 4.8);
      renderer.addShake(0.22 * (ev.intensity || 0.6));
    } else if (ev.type === 'post') {
      audio.playPostClang();
      renderer.spawnBurst(ev.x, ev.z, 0xffffff, 12, 6.0);
      renderer.addShake(0.35);
    } else if (ev.type === 'save') {
      audio.playSave();
      renderer.spawnBurst(ev.x, ev.z, 0x51cf66, 12, 5.2);
      renderer.addShake(0.3);
    } else if (ev.type === 'goal') {
      audio.playGoalFanfare();
      renderer.spawnGoalConfetti(pitch, ev.team);
      renderer.addShake(0.65);
      $('goal-splash-text').textContent = 'GOAL!';
      const scorerLabel = ev.team === 'red' ? 'KIRMIZI' : 'MAVİ';
      $('goal-splash-sub').textContent = `${scorerLabel} GOL ATTI!`;
      $('goal-splash').classList.remove('hidden');
    }
  }
}

function updateHud(snap) {
  if (!snap || state.screen !== 'match') return;
  $('score-blue').textContent = snap.score.blue;
  $('score-red').textContent = snap.score.red;
  $('hud-mode-badge').textContent = `${snap.teamSize}v${snap.teamSize}`;
  $('hud-turn').textContent = `Tur ${snap.turnNumber}`;

  const pill = $('bottom-status-pill');
  if (pill) {
    pill.className = `bottom-status-pill phase-${snap.phase}`;
  }
  const banner = $('phase-banner');
  banner.className = `phase-banner phase-${snap.phase}`;
  const phaseLabel =
    snap.phase === 'plan'
      ? 'PLAN!'
      : snap.phase === 'push'
        ? 'PUSH!'
        : snap.phase === 'goal'
          ? 'GOL!'
          : 'SONUÇ!';
  $('phase-text').textContent = phaseLabel;
  $('phase-time').textContent = snap.phase === 'match_end' ? 'GG!' : snap.phaseTimer.toFixed(1);
  const pct = snap.phaseDuration > 0 ? Math.max(0, Math.min(100, (snap.phaseTimer / snap.phaseDuration) * 100)) : 0;
  $('phase-bar-fill').style.width = `${pct}%`;

  if (snap.phase !== 'goal') {
    $('goal-splash').classList.add('hidden');
  }

  // Countdown tick during final 3 seconds of PLAN
  if (snap.phase === 'plan' && snap.phaseTimer <= 3.0 && snap.phaseTimer > 0.05) {
    const sec = Math.ceil(snap.phaseTimer);
    if (sec !== state.lastCountdownInt) {
      state.lastCountdownInt = sec;
      audio.playCountdownTick(sec === 1);
    }
  }

  // Right dock control bar & interactive Ball Strike Point widget
  const me = snap.players.find((p) => p.id === state.localPlayerId) || null;
  const teamBadge = $('hud-team-badge');
  if (teamBadge && me) {
    const isRed = me.team === 'red';
    teamBadge.textContent = isRed ? 'KIRMIZI' : 'MAVİ';
    teamBadge.classList.toggle('red', isRed);
    teamBadge.classList.toggle('blue', !isRed);
  }
  const isGk = me && me.role === 'gk';
  const isCarrier = me && snap.ball.ownerId === me.id;
  const canFts = !isGk && !isCarrier && canUseFirstTimeShot(me, snap);
  if (!canFts && input.offballAction === 'first_time_shot') {
    input.offballAction = 'move';
    input.callbacks.onOffballActionChange?.('move');
  }
  const ftsBtn = $('btn-offball-fts');
  if (ftsBtn) ftsBtn.classList.toggle('hidden', !canFts);

  const showStrikeWidget = Boolean(
    snap.phase === 'plan' &&
      !isGk &&
      ((isCarrier && (input.selectedAction === 'shoot' || input.selectedAction === 'pass')) ||
        (canFts && input.offballAction === 'first_time_shot'))
  );

  $('strike-widget').classList.toggle('hidden', !showStrikeWidget);
  $('gk-controls').classList.toggle('hidden', !isGk);
  $('carrier-actions').classList.toggle('hidden', Boolean(isGk || snap.phase !== 'plan' || !isCarrier));
  $('offball-actions').classList.toggle('hidden', Boolean(isGk || snap.phase !== 'plan' || isCarrier));
  $('push-indicator').classList.toggle('hidden', Boolean(isGk || snap.phase !== 'push'));

  if (isGk && me) {
    const readyFrac = Math.max(0, Math.min(1, 1 - (me.gkDiveCooldown || 0) / PHYSICS.GK_DIVE_COOLDOWN));
    $('dive-fill').style.width = `${readyFrac * 100}%`;
    $('dive-fill').style.background = readyFrac >= 0.99 ? '#2ed573' : '#ffd43b';
  }
  if (me && !isGk && snap.phase === 'plan') {
    const btnC = $('btn-ready-carrier');
    const btnO = $('btn-ready-offball');
    btnC.classList.toggle('is-ready', Boolean(me.ready));
    btnO.classList.toggle('is-ready', Boolean(me.ready));
    btnC.innerHTML = me.ready ? 'HAZIR ✓' : 'HAZIR! <kbd>Space</kbd>';
    btnO.innerHTML = me.ready ? 'HAZIR ✓' : 'HAZIR! <kbd>Space</kbd>';
  }

  // Victory overlay
  if (snap.phase === 'match_end' && !state.lastShownEnd) {
    state.lastShownEnd = true;
    const winTeam = (snap.winnerTeam || 'blue').toUpperCase();
    $('end-title').textContent = `${winTeam} WINS!`;
    $('end-title').style.color = snap.winnerTeam === 'red' ? '#ff3b5c' : '#2589ff';
    $('end-score').textContent = `${snap.score.blue} — ${snap.score.red}`;
    $('btn-end-rematch').textContent =
      state.mode === 'online'
        ? net.isHost
          ? 'Rematch'
          : 'Waiting for Host…'
        : 'Play Again';
    $('btn-end-rematch').disabled = state.mode === 'online' && !net.isHost;
    $('end-screen').classList.remove('hidden');
  }
}

// ==================== UI EVENT WIRING ====================
['menu-size-pills', 'train-size-pills', 'online-size-pills'].forEach((gid) => {
  $(gid).querySelectorAll('.pill-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      audio.unlock();
      audio.playButton();
      syncSizePills(btn.dataset.size);
    });
  });
});

$('lobby-size-pills').querySelectorAll('.pill-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.playButton();
    net.setLobbyConfig({ teamSize: Number(btn.dataset.size) });
  });
});

['menu-arena-pills', 'train-arena-pills', 'online-arena-pills'].forEach((gid) => {
  const group = $(gid);
  if (!group) return;
  group.querySelectorAll('.pill-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      audio.unlock();
      audio.playButton();
      syncArenaPills(btn.dataset.arena);
    });
  });
});

$('lobby-arena-pills')?.querySelectorAll('.pill-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (!net.isHost) return;
    audio.playButton();
    net.setLobbyConfig({ arena: btn.dataset.arena });
  });
});

$('lobby-fill-bots').addEventListener('change', (e) => {
  net.setLobbyConfig({ fillBots: e.target.checked });
});

$('btn-menu-gfx').addEventListener('click', () => {
  audio.unlock();
  audio.playButton();
  applyGraphicsMode(renderer.graphicsMode === 'high' ? 'low' : 'high');
});
$('btn-hud-gfx').addEventListener('click', () => {
  audio.playButton();
  applyGraphicsMode(renderer.graphicsMode === 'high' ? 'low' : 'high');
});

$('btn-copy-invite').addEventListener('click', async () => {
  if (!state.lobby) return;
  audio.playButton();
  const inviteUrl = `${window.location.origin}${window.location.pathname}?room=${state.lobby.code}`;
  try {
    await navigator.clipboard.writeText(inviteUrl);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = inviteUrl;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  const btn = $('btn-copy-invite');
  btn.textContent = 'Copied! ✓';
  btn.classList.add('copied');
  setTimeout(() => {
    btn.textContent = '🔗 Copy Invite Link';
    btn.classList.remove('copied');
  }, 1800);
});

$('btn-lobby-name-save').addEventListener('click', () => {
  if (!state.auth.isGuest && state.auth.displayName) return;
  audio.playButton();
  const name = $('lobby-name-input').value.trim() || state.auth.displayName || 'Striker';
  $('player-name-input').value = name;
  net.setName(name);
});

$('train-team-toggle').querySelectorAll('.toggle-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.playButton();
    state.trainTeam = btn.dataset.team;
    $('train-team-toggle').querySelectorAll('.toggle-btn').forEach((b) => b.classList.toggle('active', b === btn));
  });
});

$('train-role-toggle').querySelectorAll('.toggle-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.playButton();
    state.trainRole = btn.dataset.role;
    $('train-role-toggle').querySelectorAll('.toggle-btn').forEach((b) => b.classList.toggle('active', b === btn));
  });
});

$('btn-open-training').addEventListener('click', () => {
  audio.unlock();
  audio.playButton();
  showScreen('training');
});
$('btn-train-back').addEventListener('click', () => {
  audio.playButton();
  showScreen('menu');
});
$('btn-train-start').addEventListener('click', () => {
  audio.unlock();
  audio.playWhistle();
  tryEnterMobileFullscreen();
  startTrainingMatch();
});

$('btn-open-online').addEventListener('click', () => {
  audio.unlock();
  audio.playButton();
  hideErrors();
  $('p2p-status').classList.add('hidden');
  showScreen('online');
});
$('btn-online-back').addEventListener('click', () => {
  audio.playButton();
  showScreen('menu');
});
$('btn-create-room').addEventListener('click', () => {
  audio.playButton();
  hideErrors();
  const name = $('player-name-input').value.trim() || 'Host';
  net.createRoom(name, state.selectedSize, state.selectedArena);
});
$('btn-join-code').addEventListener('click', () => {
  audio.playButton();
  hideErrors();
  const code = $('room-code-input').value.trim().toUpperCase();
  if (!code) {
    showOnlineError('Enter a 4-letter room code.');
    return;
  }
  const name = $('player-name-input').value.trim() || 'Friend';
  net.joinRoom(code, name);
});

$('btn-lobby-leave').addEventListener('click', () => {
  audio.playButton();
  net.leaveRoom();
});
$('btn-lobby-start').addEventListener('click', () => {
  audio.playButton();
  tryEnterMobileFullscreen();
  net.startMatch();
});

document.querySelectorAll('.action-btn[data-action]').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.playButton();
    input.setAction(btn.dataset.action);
  });
});

$('btn-offball-fts')?.addEventListener('click', () => {
  audio.playButton();
  input.setOffballAction('first_time_shot');
});
$('btn-offball-move')?.addEventListener('click', () => {
  audio.playButton();
  input.setOffballAction('move');
});

$('btn-ready-carrier').addEventListener('click', () => input.callbacks.onReadyToggle());
$('btn-ready-offball').addEventListener('click', () => input.callbacks.onReadyToggle());
$('btn-gk-dive')?.addEventListener('click', () => {
  audio.playButton();
  input.triggerGkDive();
});

$('btn-fullscreen')?.addEventListener('click', () => {
  audio.playButton();
  toggleFullscreen();
});

$('btn-mute').addEventListener('click', () => {
  const muted = audio.toggleMute();
  const btn = $('btn-mute');
  btn.textContent = muted ? '🔇 Sessiz' : '🔊 Ses';
  btn.classList.toggle('is-muted', muted);
});

$('btn-exit-match').addEventListener('click', () => {
  audio.playButton();
  setSettingsOpen(false);
  if (state.mode === 'online') {
    net.leaveRoom();
  }
  state.sim = null;
  state.pingMs = null;
  input.resetTurn();
  updateStrikeWidgetUI(0, 0);
  showScreen('menu');
});

$('btn-end-rematch').addEventListener('click', () => {
  audio.playButton();
  tryEnterMobileFullscreen();
  $('end-screen').classList.add('hidden');
  state.lastShownEnd = false;
  if (state.mode === 'online') {
    net.rematch();
  } else {
    startTrainingMatch();
  }
});
$('btn-end-menu').addEventListener('click', () => {
  audio.playButton();
  if (state.mode === 'online') net.leaveRoom();
  state.sim = null;
  state.pingMs = null;
  showScreen('menu');
});

function startTrainingMatch() {
  state.mode = 'training';
  state.pingMs = null;
  state.sim = new MatchSimulation({
    teamSize: state.selectedSize,
    arena: state.selectedArena,
    humanTeam: state.trainTeam,
    humanRole: state.trainRole,
  });
  state.localPlayerId = state.sim.humanId;
  state.lastCountdownInt = null;
  state.lastShownEnd = false;
  input.resetTurn();
  updateStrikeWidgetUI(0, 0);
  tryLockMobileLandscape();
  showScreen('match');
}

// ==================== MAIN 60 FPS ANIMATION & LOCAL SIMULATION LOOP ====================
let lastTime = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const rawDt = (now - lastTime) / 1000;
  const dt = Math.min(0.05, Math.max(0.001, rawDt));
  lastTime = now;

  // Rolling FPS & Ping telemetry pill (updated every 500ms)
  state.fpsFrames += 1;
  state.fpsAccum += rawDt;
  if (state.fpsAccum >= 0.5) {
    state.currentFps = Math.round(state.fpsFrames / state.fpsAccum);
    state.fpsFrames = 0;
    state.fpsAccum = 0;
    const perfEl = $('perf-badge');
    if (perfEl && state.screen === 'match') {
      const ms = state.mode === 'online' && state.pingMs !== null ? state.pingMs : 0;
      perfEl.textContent = `${state.currentFps} FPS • ${ms} ms`;
    }
  }

  if (state.screen === 'match' && state.sim) {
    input.pollContinuous();

    // Training Mode OR Online Guest local 60 FPS deterministic physics + zero-lag GK prediction!
    // (Online Host is driven by network.js's background 30 Hz authoritative interval.)
    if (state.mode === 'training') {
      state.sim.step(dt);
      const events = state.sim.consumeEvents();
      if (events.length > 0) processEvents(events, state.sim.pitch);
    } else if (state.mode === 'online' && !net.isHost) {
      state.sim.step(dt);
      state.sim.consumeEvents();
    }

    const snap = getActiveSnapshot();
    updateHud(snap);
    renderer.syncAndRender(dt, snap, state.localPlayerId, input.previewPlan, 'match');
  } else {
    renderer.syncAndRender(dt, buildSimSnapshot(menuPreviewSim), null, null, 'menu');
  }
}

syncSizePills(3);
syncArenaPills(DEFAULT_ARENA);
showScreen('auth-loading');
requestAnimationFrame(loop);

// ==================== FIREBASE AUTH, USERNAME SETUP & ACCOUNT UI ====================
function showLoginError(msg) {
  const el = $('login-error');
  if (!el) return;
  if (msg) {
    el.textContent = msg;
    el.classList.remove('hidden');
  } else {
    el.classList.add('hidden');
  }
}

function showUsernameError(msg) {
  const el = $('username-error');
  if (!el) return;
  if (msg) {
    el.textContent = msg;
    el.classList.remove('hidden');
  } else {
    el.classList.add('hidden');
  }
}

function syncAccountUI() {
  const { status, isGuest, displayName } = state.auth;
  const labelName = displayName || (isGuest ? 'Misafir' : '—');
  const badgeText = isGuest ? 'Misafir' : 'Google';
  const badgeClass = `account-badge ${isGuest ? 'guest' : 'google'}`;

  const mName = $('menu-account-name');
  const mBadge = $('menu-account-badge');
  const mUpgrade = $('btn-menu-upgrade-google');
  if (mName) mName.textContent = labelName;
  if (mBadge) {
    mBadge.textContent = badgeText;
    mBadge.className = badgeClass;
  }
  if (mUpgrade) mUpgrade.classList.toggle('hidden', !isGuest);

  const lName = $('lobby-account-name');
  const lBadge = $('lobby-account-badge');
  const lUpgrade = $('btn-lobby-upgrade-google');
  const lGuestNote = $('lobby-guest-note');
  if (lName) lName.textContent = labelName;
  if (lBadge) {
    lBadge.textContent = badgeText;
    lBadge.className = badgeClass;
  }
  if (lUpgrade) lUpgrade.classList.toggle('hidden', !isGuest);
  if (lGuestNote) lGuestNote.classList.toggle('hidden', !isGuest);

  // Keep verified Google username locked & authoritative in room forms
  const pInput = $('player-name-input');
  const lInput = $('lobby-name-input');
  const lSave = $('btn-lobby-name-save');
  if (status === 'authenticated' && displayName) {
    if (pInput) {
      pInput.value = displayName;
      pInput.readOnly = true;
    }
    if (lInput) {
      lInput.value = displayName;
      lInput.readOnly = true;
    }
    if (lSave) lSave.classList.add('hidden');
    if (state.lobby && net.myName !== displayName) {
      net.setName(displayName);
    }
  } else if (status === 'guest' && displayName) {
    if (pInput) {
      pInput.readOnly = false;
      if (!pInput.value || pInput.value === 'Striker') pInput.value = displayName;
    }
    if (lInput) lInput.readOnly = false;
    if (lSave) lSave.classList.remove('hidden');
  }
}

async function handleGoogleLoginClick(btnEl) {
  audio.unlock();
  audio.playButton();
  showLoginError('');
  if (btnEl) btnEl.disabled = true;
  const res = await signInWithGoogle();
  if (btnEl) btnEl.disabled = false;
  if (!res.ok) {
    if (state.screen !== 'login') showScreen('login');
    showLoginError(res.error);
  }
}

async function handleLogoutClick() {
  audio.playButton();
  if (state.lobby || state.mode === 'online') {
    net.leaveRoom();
  }
  state.sim = null;
  state.lobby = null;
  state.pingMs = null;
  input.resetTurn();
  updateStrikeWidgetUI(0, 0);
  await signOutUser();
}

$('btn-google-login')?.addEventListener('click', () => handleGoogleLoginClick($('btn-google-login')));
$('btn-menu-upgrade-google')?.addEventListener('click', () => handleGoogleLoginClick($('btn-menu-upgrade-google')));
$('btn-lobby-upgrade-google')?.addEventListener('click', () => handleGoogleLoginClick($('btn-lobby-upgrade-google')));

$('btn-guest-login')?.addEventListener('click', async () => {
  audio.unlock();
  audio.playButton();
  showLoginError('');
  const btn = $('btn-guest-login');
  btn.disabled = true;
  await signInAsGuest();
  btn.disabled = false;
});

$('btn-menu-logout')?.addEventListener('click', handleLogoutClick);
$('btn-lobby-logout')?.addEventListener('click', handleLogoutClick);
$('btn-username-signout')?.addEventListener('click', handleLogoutClick);

const usernameInput = $('username-setup-input');
const usernameCounter = $('username-char-count');
usernameInput?.addEventListener('input', () => {
  if (usernameCounter) usernameCounter.textContent = `${usernameInput.value.length}/16`;
  showUsernameError('');
});

$('username-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  audio.playButton();
  const raw = usernameInput ? usernameInput.value : '';
  const localCheck = validateUsername(raw);
  if (!localCheck.ok) {
    showUsernameError(localCheck.error);
    return;
  }
  const btn = $('btn-username-submit');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Kontrol ediliyor…';
  }
  const res = await claimUsername(raw);
  if (btn) {
    btn.disabled = false;
    btn.textContent = 'Kaydet ve Devam Et';
  }
  if (!res.ok) {
    showUsernameError(res.error);
  } else {
    showUsernameError('');
  }
});

// Capture shareable invite link (?room=XXXX) immediately, and auto-join once auth resolves
(function captureInviteLink() {
  const params = new URLSearchParams(window.location.search);
  const code = (params.get('room') || '').trim().toUpperCase();
  if (!code) return;
  state.pendingInviteCode = code;
  const banner = $('login-invite-banner');
  if (banner) {
    banner.textContent = `🔗 "${code}" odasına katılmak için giriş yapın`;
    banner.classList.remove('hidden');
  }
})();

function tryConsumePendingInvite() {
  if (!state.pendingInviteCode) return false;
  const code = state.pendingInviteCode;
  state.pendingInviteCode = null;
  const joinName = state.auth.displayName || `Misafir_${Math.floor(1000 + Math.random() * 9000)}`;
  showScreen('online');
  $('room-code-input').value = code;
  $('player-name-input').value = joinName;
  net.joinRoom(code, joinName);
  return true;
}

if (isInAppBrowser()) {
  showLoginError(IN_APP_HELPER_MSG);
}

let authResolved = false;
const authFailsafe = setTimeout(() => {
  if (!authResolved) {
    showScreen('login');
  }
}, 6000);

subscribeAuthState((authState) => {
  state.auth = authState;
  if (authState.status === 'loading') {
    showScreen('auth-loading');
    return;
  }

  authResolved = true;
  clearTimeout(authFailsafe);
  syncAccountUI();

  if (authState.status === 'unauthenticated') {
    if (isInAppBrowser()) showLoginError(IN_APP_HELPER_MSG);
    showScreen('login');
    return;
  }

  if (authState.status === 'needs_username') {
    if (authState.error) showUsernameError(authState.error);
    showScreen('username');
    setTimeout(() => usernameInput?.focus(), 60);
    return;
  }

  // authenticated (Google + profile) OR guest
  if (tryConsumePendingInvite()) return;

  if (
    state.screen === 'auth-loading' ||
    state.screen === 'login' ||
    state.screen === 'username'
  ) {
    showScreen('menu');
  }
});
