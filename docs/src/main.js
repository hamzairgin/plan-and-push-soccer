// Main application controller wiring menus, Training Mode, Dual-Channel PeerJS 60 FPS Multiplayer,
// interactive Ball Strike Point widget, Graphics toggle (High/Low), and FPS & Ping telemetry.
import * as THREE from '../vendor/three.module.js?v=20261226_planball_v2';
import { ARENAS, DEFAULT_ARENA, PHYSICS, PITCH_CONFIGS, canUseFirstTimeShot, sanitizeArenaId } from './constants.js?v=20261226_planball_v2';
import {
  BOOT_COLORS,
  DEFAULT_APPEARANCE,
  DEFAULT_TEAM_KITS,
  GLASSES_STYLES,
  HAIR_COLORS,
  HAIR_STYLES,
  KIT_ORDER,
  SKIN_COLORS,
  TEAM_KITS,
  buildToyCharacterMesh,
  drawKitThumbnail,
  pickContrastingKit,
  sanitizeAppearance,
  sanitizeKitId,
} from './kits.js?v=20261226_planball_v2';
import { MatchSimulation } from './simulation.js?v=20261226_planball_v2';
import { GameRenderer } from './renderer.js?v=20261226_planball_v2';
import { InputController } from './input.js?v=20261226_planball_v2';
import { ArcadeAudio } from './audio.js?v=20261226_planball_v2';
import { PeerMultiplayer } from './network.js?v=20261226_planball_v2';
import { buildPlanFromAim } from './math.js?v=20261226_planball_v2';
import { getLang, setLang, t, applyDomTranslations } from './i18n.js?v=20261226_planball_v2';
import {
  ROUND_KEYS,
  createTournament,
  getMatchSetupForCurrentRound,
  getPlayerCurrentMatch,
  getTeamById,
  recordPlayerMatchAndAdvance,
} from './tournament.js?v=20261226_planball_v2';
import {
  subscribeAuthState,
  signInWithGoogle,
  signInAsGuest,
  claimUsername,
  signOutUser,
  isInAppBrowser,
  IN_APP_HELPER_MSG,
  getStoredGuestAppearance,
  saveUserAppearance,
  commitCompletedMatchStats,
  fetchLeaderboard,
  resetAllLeaderboardStats,
  refreshUserProfile,
} from '../firebase-auth.js?v=20261226_planball_v2';
import { validateUsername } from '../profanity-filter.js?v=20261226_planball_v2';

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
  appearance: getStoredGuestAppearance(),
  teamKits: { ...DEFAULT_TEAM_KITS },
  kitVoteMode: null, // 'training' | 'online' | null
  kitVoteMyTeam: 'blue',
  kitVoteSelected: 'turquoise_gold',
  kitVoteCounts: null,
  kitVoteMap: {},
  kitVoteTickHandle: null,
  kitVoteEndAt: 0,
  autBannerUntil: 0,
  pendingMatchStats: { goals: 0, assists: 0 },
  matchCompletedNormally: false,
  matchStatRecorded: false,
  lastGoalEventKey: '',
  pendingInviteCode: null,
  isTournamentMatch: false,
  tournPlayMode: 'solo', // 'solo' | 'coop'
  tournRulesMode: 'normal', // 'normal' | 'realistic'
  tournArenaMode: 'random',
  tournKitId: 'turquoise_gold',
  tournTeamSize: 3,
  tournament: null,
  tournLastOutcome: null,
  tournChampionCelebrated: false,
  bgArenaIndex: 0,
};

let activeLbTab = 'goals';
let activeLbMode = 'total';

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
  const hudBtn = $('btn-hud-gfx');
  if (hudBtn) {
    hudBtn.textContent = isLow ? t('hud_gfx_low') : t('hud_gfx_high');
    hudBtn.classList.toggle('is-low', isLow);
  }
}
applyGraphicsMode(savedGfx);

function updateAudioControlsUI() {
  const muted = Boolean(audio.muted);
  const pct = Math.round((audio.getVolume ? audio.getVolume() : 0.8) * 100);
  const slider = $('settings-volume-slider');
  const valEl = $('settings-volume-val');
  const sMuteBtn = $('btn-settings-mute');
  const hudMuteBtn = $('btn-mute');
  if (slider) slider.value = String(pct);
  if (valEl) valEl.textContent = `${muted ? 0 : pct}%`;
  if (sMuteBtn) {
    sMuteBtn.textContent = muted || pct === 0 ? '🔇' : pct < 45 ? '🔉' : '🔊';
    sMuteBtn.classList.toggle('is-muted', muted || pct === 0);
  }
  if (hudMuteBtn) {
    hudMuteBtn.textContent = muted ? t('hud_sound_off') : t('hud_sound_on');
    hudMuteBtn.classList.toggle('is-muted', muted);
  }
}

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
  btn.textContent = active ? t('hud_fs_exit') : t('hud_fs_enter');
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
      btn.textContent = t('hud_fs_hint');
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
  // Center-based clamping: the center of the green reticle reaches the full outer edge of the ball
  const leftPct = 50 + hitX * 50;
  const topPct = 50 - hitY * 50;
  reticle.style.left = `${leftPct}%`;
  reticle.style.top = `${topPct}%`;

  const parts = [];
  const hasH = Math.abs(hitX) >= 0.14;
  const hasV = Math.abs(hitY) >= 0.14;
  if (!hasH && !hasV) {
    label.textContent = t('hud_strike_straight');
    return;
  }
  if (hasH && !hasV) {
    label.textContent = hitX > 0 ? t('hud_strike_rl_curl') : t('hud_strike_lr_curl');
    return;
  }
  if (hitX >= 0.14) parts.push(t('hud_strike_l_curl'));
  else if (hitX <= -0.14) parts.push(t('hud_strike_r_curl'));
  if (hitY <= -0.14) parts.push(t('hud_strike_chip'));
  else if (hitY >= 0.14) parts.push(t('hud_strike_low'));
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
  $('kit-vote-screen')?.classList.toggle('hidden', name !== 'kit-vote');
  $('tournament-setup-screen')?.classList.toggle('hidden', name !== 'tournament-setup');
  $('tournament-bracket-screen')?.classList.toggle('hidden', name !== 'tournament-bracket');
  $('match-hud').classList.toggle('hidden', name !== 'match');
  if (name !== 'kit-vote') stopKitVoteDisplayTimer();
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
  ['train-size-pills', 'online-size-pills'].forEach((gid) => {
    const group = $(gid);
    if (!group) return;
    group.querySelectorAll('.pill-btn').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.size) === state.selectedSize);
    });
  });
}

function getArenaRuleText(arenaId) {
  if (arenaId === 'halisaha') return t('arena_rule_halisaha');
  if (arenaId === 'gercekci') return t('arena_rule_gercekci');
  if (arenaId === 'random') return t('arena_rule_random');
  return t('arena_rule_open');
}

function updateArenaRuleNotices() {
  const tr = $('train-arena-rule');
  if (tr) tr.textContent = getArenaRuleText(state.selectedArena);
  const on = $('online-arena-rule');
  if (on) on.textContent = getArenaRuleText(state.selectedArena);
  const lob = $('lobby-arena-rule');
  if (lob && state.lobby) {
    lob.textContent =
      state.lobby.roomMode === 'tournament' && state.lobby.tournamentConfig?.rulesMode === 'realistic'
        ? t('arena_rule_gercekci')
        : getArenaRuleText(sanitizeArenaId(state.lobby.arena));
  }
  const tou = $('tourn-arena-rule');
  if (tou) {
    const isReal = state.tournRulesMode === 'realistic';
    tou.textContent = isReal ? t('arena_rule_gercekci') : getArenaRuleText(state.tournArenaMode);
    tou.classList.toggle('is-realistic', isReal);
  }
}

function syncArenaPills(arena) {
  state.selectedArena = sanitizeArenaId(arena);
  ['train-arena-pills', 'online-arena-pills'].forEach((gid) => {
    const group = $(gid);
    if (!group) return;
    group.querySelectorAll('.pill-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.arena === state.selectedArena);
    });
  });
  updateArenaRuleNotices();
  if (menuPreviewSim) menuPreviewSim.arena = state.selectedArena;
}

function buildSimSnapshot(sim) {
  return {
    teamSize: sim.teamSize,
    arena: sim.arena || state.selectedArena,
    realisticRules: Boolean(sim.realisticRules),
    teamKits: sim.teamKits || state.teamKits,
    pitch: sim.pitch,
    phase: sim.phase,
    phaseTimer: Math.max(0, sim.phaseTimer),
    phaseDuration: sim.phaseDuration,
    turnNumber: sim.turnNumber,
    matchClockSec: sim.matchClockSec || 0,
    half: sim.half || 1,
    sidesSwapped: Boolean(sim.sidesSwapped),
    isKnockout: Boolean(sim.isKnockout),
    isGoldenGoal: Boolean(sim.isGoldenGoal),
    goldenGoalWon: Boolean(sim.goldenGoalWon),
    blueTeamName: sim.blueTeamName || null,
    redTeamName: sim.redTeamName || null,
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
    const canPlan = me && (me.role === 'outfield' || (me.role === 'gk' && state.sim.ball.ownerId === me.id));
    if (!canPlan || state.sim.phase !== 'plan') return;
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
    } else if (msg.type === 'kicked') {
      state.lobby = null;
      state.sim = null;
      state.pingMs = null;
      state.tournament = null;
      state.isTournamentMatch = false;
      state.pendingMatchStats = { goals: 0, assists: 0 };
      state.matchCompletedNormally = false;
      resetTeamKitTheme();
      showGlobalToast(t('lobby_kicked_msg'), 3600);
      showScreen('menu');
    } else if (msg.type === 'return_to_lobby') {
      state.sim = null;
      state.lobby = msg.lobby;
      state.isTournamentMatch = false;
      state.lastShownEnd = false;
      state.lastCountdownInt = null;
      state.pendingMatchStats = { goals: 0, assists: 0 };
      state.matchCompletedNormally = false;
      resetTeamKitTheme();
      input.resetTurn();
      updateStrikeWidgetUI(0, 0);
      renderLobby();
      showScreen('lobby');
    } else if (msg.type === 'tournament_state') {
      state.tournament = msg.tournament;
      state.tournChampionCelebrated = false;
      state.sim = null;
      state.isTournamentMatch = false;
      resetTeamKitTheme();
      renderTournamentBracket();
      showScreen('tournament-bracket');
    } else if (msg.type === 'tournament_match_result') {
      state.tournament = msg.tournament;
      state.tournLastOutcome = msg.outcome || null;
      if (state.screen === 'match' && state.sim?.phase === 'match_end') {
        const isChamp = Boolean(msg.outcome?.isChampion);
        const btnBracket = $('btn-end-bracket');
        if (btnBracket) btnBracket.classList.remove('hidden');
        if (isChamp && !state.tournChampionCelebrated) {
          state.tournChampionCelebrated = true;
          audio.playChampionFanfare();
          renderer.spawnGoalConfetti(state.sim.pitch, 'blue');
          $('end-title').textContent = t('tourn_champion_title', { team: state.tournament?.config?.teamName || '' });
          $('end-title').style.color = '#f59f00';
        }
        if (!state.matchStatRecorded && !state.auth.isGuest && state.auth.user?.uid) {
          state.matchStatRecorded = true;
          const toCommit = {
            goals: state.pendingMatchStats.goals,
            assists: state.pendingMatchStats.assists,
            won: !msg.outcome?.isEliminated,
            tournamentWon: isChamp,
          };
          state.pendingMatchStats = { goals: 0, assists: 0 };
          commitCompletedMatchStats(state.auth.user.uid, toCommit);
        }
      }
    } else if (msg.type === 'room_left') {
      state.lobby = null;
      state.sim = null;
      state.pingMs = null;
      state.isTournamentMatch = false;
      state.tournament = null;
      // Early disconnect / leave discards pending stats without writing to Firestore
      state.pendingMatchStats = { goals: 0, assists: 0 };
      state.matchCompletedNormally = false;
      if (state.screen === 'lobby' || state.screen === 'match' || state.screen === 'tournament-bracket') {
        showScreen('online');
      }
    } else if (msg.type === 'kit_voting_start') {
      openOnlineKitVoting(msg.duration || 8, msg.counts, msg.myTeam || 'blue', msg.votes || {});
    } else if (msg.type === 'kit_votes_sync') {
      state.kitVoteCounts = msg.counts;
      state.kitVoteMap = msg.votes || {};
      renderKitVoteCards();
    } else if (msg.type === 'kit_votes_update') {
      state.kitVoteCounts = msg.counts;
      renderKitVoteCards();
    } else if (msg.type === 'kit_vote_result') {
      state.teamKits = msg.teamKits || {
        blue: sanitizeKitId(msg.teamAKit, DEFAULT_TEAM_KITS.blue),
        red: sanitizeKitId(msg.teamBKit, DEFAULT_TEAM_KITS.red),
      };
      applyTeamKitTheme(state.teamKits);
      renderer.clearPlayerMeshes();
    } else if (msg.type === 'match_started') {
      stopKitVoteDisplayTimer();
      state.mode = 'online';
      state.isTournamentMatch = Boolean(msg.isTournament);
      state.localPlayerId = msg.playerId;
      state.lastCountdownInt = null;
      state.lastShownEnd = false;
      state.pendingMatchStats = { goals: 0, assists: 0 };
      state.matchCompletedNormally = false;
      state.matchStatRecorded = false;
      state.lastGoalEventKey = '';
      state.autBannerUntil = 0;
      state.pingMs = msg.isHost ? 0 : state.pingMs;
      state.teamKits = msg.teamKits || { ...DEFAULT_TEAM_KITS };
      applyTeamKitTheme(state.teamKits);
      renderer.clearPlayerMeshes();

      if (msg.isHost) {
        // Host renders its authoritative simulation directly at 60 FPS!
        state.sim = net.hostSim;
      } else {
        // Guest creates a local replica MatchSimulation to run 60 FPS deterministic PUSH! + zero-lag GK!
        state.sim = new MatchSimulation({
          teamSize: msg.teamSize,
          arena: msg.arena || (state.lobby ? state.lobby.arena : DEFAULT_ARENA),
          realisticRules: Boolean(msg.realisticRules || msg.arena === 'gercekci'),
          teamKits: state.teamKits,
          slotAssignments: msg.slots,
          isKnockout: Boolean(msg.isKnockout),
          blueTeamName: msg.blueTeamName || null,
          redTeamName: msg.redTeamName || null,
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

let globalToastTimer = null;
function showGlobalToast(text, durationMs = 3200) {
  const el = $('global-toast');
  if (!el) return;
  el.textContent = text;
  el.classList.remove('hidden');
  clearTimeout(globalToastTimer);
  globalToastTimer = setTimeout(() => {
    el.classList.add('hidden');
  }, durationMs);
}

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
  const isCoopTourn = lob.roomMode === 'tournament';
  $('lobby-room-code').textContent = lob.code;
  $('lobby-fill-bots').checked = Boolean(lob.fillBots);
  $('lobby-fill-bots').disabled = !isHost;

  const titleEl = $('lobby-title-text');
  const subEl = $('lobby-status-text');
  if (titleEl) titleEl.textContent = isCoopTourn ? t('lobby_title_coop') : t('lobby_title');
  if (subEl) subEl.textContent = isCoopTourn ? t('lobby_sub_coop') : t('lobby_sub');

  const blueTitleEl = $('lobby-blue-title');
  if (blueTitleEl) blueTitleEl.textContent = isCoopTourn ? t('lobby_your_squad') : t('lobby_blue_team');

  $('lobby-arena-wrap')?.classList.toggle('hidden', isCoopTourn);
  $('lobby-red-col')?.classList.toggle('hidden', isCoopTourn);
  $('lobby-coop-info')?.classList.toggle('hidden', !isCoopTourn);

  if (isCoopTourn) {
    const tc = lob.tournamentConfig || {};
    const kit = TEAM_KITS[sanitizeKitId(tc.kitId, DEFAULT_TEAM_KITS.blue)];
    const isReal = tc.rulesMode === 'realistic';
    const arenaLabel = isReal
      ? t('arena_gercekci')
      : tc.arenaMode === 'random'
        ? t('arena_random')
        : t(`arena_${sanitizeArenaId(tc.arenaMode)}`);
    const rulesLabel = isReal ? t('tourn_rules_realistic') : t('tourn_rules_normal');
    const card = $('lobby-coop-card');
    if (card) {
      card.innerHTML = `
        <div>🏆 <b>${tc.teamName || state.auth.displayName || 'FC Striker'}</b></div>
        <div>${rulesLabel}</div>
        <div>👕 ${kit ? kit.name : '—'}</div>
        <div>🏟️ ${arenaLabel} • ${lob.teamSize}v${lob.teamSize}</div>
        <div style="font-size:11.5px;color:#5b7290;">${t('tourn_ai_note')}</div>
      `;
    }
  }
  updateArenaRuleNotices();

  const startBtn = $('btn-lobby-start');
  if (startBtn) {
    startBtn.textContent = isCoopTourn ? t('lobby_start_tournament') : t('btn_start_match');
    startBtn.classList.toggle('hidden', !isHost);
  }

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

  $('lobby-waiting-badge').classList.toggle('hidden', isHost);

  const blueWrap = $('lobby-blue-slots');
  const redWrap = $('lobby-red-slots');
  blueWrap.innerHTML = '';
  redWrap.innerHTML = '';

  lob.slots.forEach((slot) => {
    const row = document.createElement('div');
    row.className = 'slot-row';
    const btn = document.createElement('button');
    const isMe = slot.clientId === state.myClientId;
    btn.className = `slot-btn${isMe ? ' is-me' : ''}`;
    const roleLabel = slot.role === 'gk' ? 'GK' : `OUT #${slot.slotIndex}`;
    const occLabel = slot.clientId
      ? `${slot.name}${slot.isHost ? ' ★' : ''}`
      : lob.fillBots
        ? t('lobby_slot_bot')
        : t('lobby_slot_open');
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
    row.appendChild(btn);

    if (isHost && slot.clientId && !slot.isHost) {
      const kickBtn = document.createElement('button');
      kickBtn.type = 'button';
      kickBtn.className = 'slot-kick-btn';
      kickBtn.title = t('lobby_kick_title', { name: slot.name });
      kickBtn.setAttribute('aria-label', t('lobby_kick_title', { name: slot.name }));
      kickBtn.textContent = '✕';
      kickBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        audio.playButton();
        net.kickGuest(slot.clientId);
      });
      row.appendChild(kickBtn);
    }

    (slot.team === 'blue' ? blueWrap : redWrap).appendChild(row);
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
    } else if (ev.type === 'gk_jump') {
      audio.playBounce();
    } else if (ev.type === 'restart_banner') {
      audio.playWhistle();
      const splash = $('goal-splash');
      splash.classList.remove('is-assist-splash');
      const teamLabel =
        ev.team === 'red'
          ? state.sim?.redTeamName || t('hud_team_red')
          : state.sim?.blueTeamName || t('hud_team_blue');
      if (ev.kind === 'throw_in') {
        $('goal-splash-text').textContent = t('restart_throw_in');
        $('goal-splash-sub').textContent = t('restart_sub_throw', { team: teamLabel });
      } else if (ev.kind === 'corner') {
        $('goal-splash-text').textContent = t('restart_corner');
        $('goal-splash-sub').textContent = t('restart_sub_corner', { team: teamLabel });
      } else {
        $('goal-splash-text').textContent = t('restart_out');
        $('goal-splash-sub').textContent = t('restart_sub_gk', { team: teamLabel });
      }
      $('goal-splash-assist').classList.add('hidden');
      splash.classList.remove('hidden');
    } else if (ev.type === 'out_high') {
      audio.playBounce();
      state.autBannerUntil = Date.now() + 1400;
      const splash = $('goal-splash');
      splash.classList.remove('is-assist-splash');
      $('goal-splash-text').textContent = t('splash_out_high');
      $('goal-splash-sub').textContent = t('splash_out_high_sub');
      $('goal-splash-assist').classList.add('hidden');
      splash.classList.remove('hidden');
    } else if (ev.type === 'halftime') {
      audio.playWhistle();
      input.resetTurn();
      updateStrikeWidgetUI(0, 0);
      state.lastCountdownInt = null;
      const splash = $('goal-splash');
      splash.classList.remove('is-assist-splash');
      $('goal-splash-text').textContent = t('splash_halftime');
      $('goal-splash-sub').textContent = t('splash_halftime_sub');
      $('goal-splash-assist').classList.add('hidden');
      splash.classList.remove('hidden');
    } else if (ev.type === 'golden_goal_start') {
      audio.playGoldenGoalAlert();
      input.resetTurn();
      updateStrikeWidgetUI(0, 0);
      state.lastCountdownInt = null;
      const splash = $('goal-splash');
      splash.classList.remove('is-assist-splash');
      $('goal-splash-text').textContent = t('splash_golden_goal');
      $('goal-splash-sub').textContent = t('splash_golden_goal_sub');
      $('goal-splash-assist').classList.add('hidden');
      splash.classList.remove('hidden');
    } else if (ev.type === 'goal') {
      audio.playGoalFanfare();
      renderer.spawnGoalConfetti(pitch, ev.team);
      renderer.addShake(0.65);

      const goalKey = `${state.sim?.turnNumber || 0}|${ev.score?.blue || 0}-${ev.score?.red || 0}`;
      const splash = $('goal-splash');
      const titleEl = $('goal-splash-text');
      const subEl = $('goal-splash-sub');
      const assistEl = $('goal-splash-assist');
      const teamLabel =
        ev.team === 'red'
          ? state.sim?.redTeamName || t('hud_team_red')
          : state.sim?.blueTeamName || t('hud_team_blue');
      const isLocalAssister = Boolean(ev.assisterId && ev.assisterId === state.localPlayerId);
      const isLocalScorer = Boolean(!ev.isOwnGoal && ev.scorerId && ev.scorerId === state.localPlayerId);

      if (isLocalAssister) {
        splash.classList.add('is-assist-splash');
        titleEl.textContent = t('splash_assist_you');
        subEl.textContent = t('splash_goal_by', { name: ev.scorerName || teamLabel });
        assistEl.classList.add('hidden');
      } else {
        splash.classList.remove('is-assist-splash');
        titleEl.textContent = ev.goldenGoal ? t('splash_golden_goal') : t('splash_goal');
        subEl.textContent = ev.isOwnGoal
          ? t('splash_own_goal', { team: teamLabel })
          : ev.scorerName
            ? `${ev.scorerName} (${teamLabel})`
            : t('splash_goal_team', { team: teamLabel });
        if (ev.assisterName) {
          assistEl.textContent = t('splash_assist_by', { name: ev.assisterName });
          assistEl.classList.remove('hidden');
        } else {
          assistEl.classList.add('hidden');
        }
      }
      splash.classList.remove('hidden');

      // Hold stats ONLY in local memory until normal full-time match completion!
      if (state.lastGoalEventKey !== goalKey) {
        state.lastGoalEventKey = goalKey;
        if (!state.auth.isGuest && state.auth.user?.uid) {
          if (isLocalScorer) state.pendingMatchStats.goals += 1;
          if (isLocalAssister) state.pendingMatchStats.assists += 1;
        }
      }
    }
  }
}

const hudCache = {};
function setHudText(id, val) {
  const s = String(val);
  if (hudCache[id] !== s) {
    hudCache[id] = s;
    const el = $(id);
    if (el) el.textContent = s;
  }
}

function updateHud(snap) {
  if (!snap || state.screen !== 'match') return;
  const blueLabel = snap.blueTeamName || t('hud_team_blue');
  const redLabel = snap.redTeamName || t('hud_team_red');
  setHudText('score-label-blue', blueLabel);
  setHudText('score-label-red', redLabel);
  setHudText('score-blue', snap.score.blue);
  setHudText('score-red', snap.score.red);
  setHudText('hud-mode-badge', `${snap.teamSize}v${snap.teamSize}`);
  setHudText('hud-turn', t('hud_turn', { n: snap.turnNumber }));
  const matchMin = Math.min(90, Math.floor((snap.matchClockSec || 0) / 2));
  setHudText('hud-clock', snap.isGoldenGoal ? 'GG' : `${String(matchMin).padStart(2, '0')}'`);

  const pill = $('bottom-status-pill');
  const pillCls = `bottom-status-pill phase-${snap.phase}`;
  if (pill && hudCache.pillCls !== pillCls) {
    hudCache.pillCls = pillCls;
    pill.className = pillCls;
  }
  const banner = $('phase-banner');
  const banCls = `phase-banner phase-${snap.phase}`;
  if (banner && hudCache.banCls !== banCls) {
    hudCache.banCls = banCls;
    banner.className = banCls;
  }
  const phaseLabel =
    snap.phase === 'plan'
      ? t('hud_phase_plan')
      : snap.phase === 'push'
        ? t('hud_phase_push')
        : snap.phase === 'goal'
          ? t('hud_phase_goal')
          : snap.phase === 'halftime'
            ? t('hud_phase_halftime')
            : snap.phase === 'golden_goal_intro'
              ? t('hud_phase_gg')
              : t('hud_phase_end');
  setHudText('phase-text', phaseLabel);
  setHudText('phase-time', snap.phase === 'match_end' ? (snap.isGoldenGoal ? 'GG' : "90'") : snap.phaseTimer.toFixed(1));
  const pct = snap.phaseDuration > 0 ? Math.max(0, Math.min(100, (snap.phaseTimer / snap.phaseDuration) * 100)) : 0;
  const pctStr = `${pct.toFixed(1)}%`;
  if (hudCache.barPct !== pctStr) {
    hudCache.barPct = pctStr;
    $('phase-bar-fill').style.width = pctStr;
  }

  if (snap.phase !== 'goal' && snap.phase !== 'halftime' && snap.phase !== 'golden_goal_intro' && snap.phase !== 'restart_pause' && Date.now() >= state.autBannerUntil) {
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
    teamBadge.textContent = isRed ? redLabel : blueLabel;
    teamBadge.classList.toggle('red', isRed);
    teamBadge.classList.toggle('blue', !isRed);
  }
  const isGk = me && me.role === 'gk';
  const isCarrier = me && snap.ball.ownerId === me.id;
  const isGkPlanning = Boolean(isGk && isCarrier && snap.phase === 'plan');
  const canFts = !isGk && !isCarrier && canUseFirstTimeShot(me, snap);
  if (!canFts && input.offballAction === 'first_time_shot') {
    input.offballAction = 'move';
    input.callbacks.onOffballActionChange?.('move');
  }
  const ftsBtn = $('btn-offball-fts');
  if (ftsBtn) ftsBtn.classList.toggle('hidden', !canFts);

  // When GK holds ball during PLAN, allow planning pass/punt with Strike Point widget (no dribble!)
  if (isGkPlanning && input.selectedAction === 'dribble') {
    input.setAction('pass');
  }
  $('btn-action-dribble')?.classList.toggle('hidden', isGkPlanning);
  const gkDistPill = $('gk-dist-pill');
  if (gkDistPill) {
    gkDistPill.classList.toggle('hidden', !isGkPlanning);
    if (isGkPlanning) {
      gkDistPill.textContent = me.gkBallMode === 'feet' ? t('hud_gk_feet_pill') : t('hud_gk_hands_pill');
    }
  }

  const showStrikeWidget = Boolean(
    snap.phase === 'plan' &&
      ((isCarrier && (input.selectedAction === 'shoot' || input.selectedAction === 'pass')) ||
        (canFts && input.offballAction === 'first_time_shot'))
  );

  $('strike-widget').classList.toggle('hidden', !showStrikeWidget);
  $('gk-controls').classList.toggle('hidden', Boolean(!isGk || isGkPlanning));
  $('carrier-actions').classList.toggle('hidden', Boolean(snap.phase !== 'plan' || !isCarrier));
  $('offball-actions').classList.toggle('hidden', Boolean(isGk || snap.phase !== 'plan' || isCarrier));
  $('push-indicator').classList.toggle('hidden', Boolean(isGk || snap.phase !== 'push'));

  if (isGk && me) {
    const readyFrac = Math.max(0, Math.min(1, 1 - (me.gkDiveCooldown || 0) / PHYSICS.GK_DIVE_COOLDOWN));
    $('dive-fill').style.width = `${readyFrac * 100}%`;
    $('dive-fill').style.background = readyFrac >= 0.99 ? '#2ed573' : '#ffd43b';
  }
  if (me && (!isGk || isGkPlanning) && snap.phase === 'plan') {
    const btnC = $('btn-ready-carrier');
    const btnO = $('btn-ready-offball');
    btnC.classList.toggle('is-ready', Boolean(me.ready));
    btnO.classList.toggle('is-ready', Boolean(me.ready));
    btnC.innerHTML = me.ready ? t('hud_ready_done') : `${t('hud_ready')} <kbd>Space</kbd>`;
    btnO.innerHTML = me.ready ? t('hud_ready_done') : `${t('hud_ready')} <kbd>Space</kbd>`;
  }

  // Victory overlay & persistent match/win/trophy stat increment (ONLY at normal full-time!)
  if (snap.phase === 'match_end' && !state.lastShownEnd) {
    state.lastShownEnd = true;
    const winTeam = snap.winnerTeam || 'draw';
    const isTourn = Boolean(state.isTournamentMatch && state.tournament);
    const isOnline = state.mode === 'online';

    let outcome = null;
    if (isTourn && !isOnline) {
      outcome = recordPlayerMatchAndAdvance(state.tournament, {
        playerScore: snap.score.blue,
        oppScore: snap.score.red,
        goldenGoal: Boolean(snap.goldenGoalWon),
      });
      state.tournLastOutcome = outcome;
    }

    const isChamp = Boolean(outcome?.isChampion);
    if (isChamp && !state.tournChampionCelebrated) {
      state.tournChampionCelebrated = true;
      audio.playChampionFanfare();
      renderer.spawnGoalConfetti(snap.pitch, 'blue');
    }

    if (isChamp) {
      $('end-title').textContent = t('tourn_champion_title', { team: state.tournament?.config?.teamName || blueLabel });
      $('end-title').style.color = '#f59f00';
    } else if (winTeam === 'draw') {
      $('end-title').textContent = t('end_draw');
      $('end-title').style.color = '#5b7290';
    } else {
      const winLabel = winTeam === 'red' ? redLabel : blueLabel;
      $('end-title').textContent = t('end_wins', { team: winLabel });
      $('end-title').style.color = winTeam === 'red' ? '#ff3b5c' : '#2589ff';
    }
    $('end-score').textContent = `${snap.score.blue} — ${snap.score.red}${snap.goldenGoalWon ? ' (GG)' : ''}`;

    const rematchBtn = $('btn-end-rematch');
    const bracketBtn = $('btn-end-bracket');
    const lobbyBtn = $('btn-end-lobby');
    if (isTourn) {
      rematchBtn?.classList.add('hidden');
      lobbyBtn?.classList.add('hidden');
      if (bracketBtn) {
        bracketBtn.classList.remove('hidden');
        bracketBtn.disabled = isOnline && !net.isHost;
        bracketBtn.textContent = isOnline && !net.isHost ? t('end_waiting_host') : t('tourn_view_bracket');
      }
    } else {
      bracketBtn?.classList.add('hidden');
      if (rematchBtn) {
        rematchBtn.classList.remove('hidden');
        rematchBtn.textContent = isOnline ? (net.isHost ? t('end_rematch') : t('end_waiting_host')) : t('end_rematch');
        rematchBtn.disabled = isOnline && !net.isHost;
      }
      if (lobbyBtn) {
        lobbyBtn.classList.toggle('hidden', !isOnline);
        lobbyBtn.disabled = isOnline && !net.isHost;
      }
    }
    $('end-screen').classList.remove('hidden');

    // Solo / normal match commits immediately; co-op tournament commits on tournament_match_result
    if ((!isTourn || !isOnline) && !state.matchStatRecorded && !state.auth.isGuest && state.auth.user?.uid && me) {
      state.matchStatRecorded = true;
      state.matchCompletedNormally = true;
      const toCommit = {
        goals: state.pendingMatchStats.goals,
        assists: state.pendingMatchStats.assists,
        won: winTeam !== 'draw' && me.team === winTeam,
        tournamentWon: isChamp,
      };
      state.pendingMatchStats = { goals: 0, assists: 0 };
      commitCompletedMatchStats(state.auth.user.uid, toCommit);
    }
  }
}

// ==================== UI EVENT WIRING ====================
['train-size-pills', 'online-size-pills'].forEach((gid) => {
  $(gid)?.querySelectorAll('.pill-btn').forEach((btn) => {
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

['train-arena-pills', 'online-arena-pills'].forEach((gid) => {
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
  btn.textContent = t('btn_copied');
  btn.classList.add('copied');
  setTimeout(() => {
    btn.textContent = t('btn_copy_invite');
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
  audio.playButton();
  openTrainingKitPicker();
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
  net.createRoom(name, state.selectedSize, state.selectedArena, getLocalProfileMeta());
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
  net.joinRoom(code, name, getLocalProfileMeta());
});

$('btn-lobby-leave').addEventListener('click', () => {
  audio.playButton();
  net.leaveRoom();
});
$('btn-lobby-start').addEventListener('click', () => {
  audio.playButton();
  tryEnterMobileFullscreen();
  if (state.lobby?.roomMode === 'tournament') {
    net.startTournament();
  } else {
    net.startMatch();
  }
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
  audio.toggleMute();
  updateAudioControlsUI();
});

$('btn-exit-match').addEventListener('click', () => {
  audio.playButton();
  setSettingsOpen(false);
  if (state.mode === 'online') {
    net.leaveRoom();
  }
  // Early quit: discard pending stats completely (zero Firestore writes!)
  state.pendingMatchStats = { goals: 0, assists: 0 };
  state.matchCompletedNormally = false;
  state.isTournamentMatch = false;
  state.tournament = null;
  state.sim = null;
  state.pingMs = null;
  resetTeamKitTheme();
  input.resetTurn();
  updateStrikeWidgetUI(0, 0);
  refreshUserProfile();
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
    openTrainingKitPicker();
  }
});
$('btn-end-bracket')?.addEventListener('click', () => {
  audio.playButton();
  $('end-screen').classList.add('hidden');
  if (state.mode === 'online') {
    if (net.isHost) net.openTournamentBracket();
  } else if (state.tournament) {
    state.sim = null;
    state.isTournamentMatch = false;
    resetTeamKitTheme();
    renderTournamentBracket();
    showScreen('tournament-bracket');
  }
});
$('btn-end-lobby')?.addEventListener('click', () => {
  audio.playButton();
  if (state.mode === 'online' && net.isHost) {
    net.returnToLobby();
  }
});
$('btn-end-menu').addEventListener('click', () => {
  audio.playButton();
  if (state.mode === 'online') net.leaveRoom();
  state.sim = null;
  state.isTournamentMatch = false;
  state.tournament = null;
  state.pingMs = null;
  resetTeamKitTheme();
  refreshUserProfile();
  showScreen('menu');
});

function startTrainingMatch() {
  state.mode = 'training';
  state.isTournamentMatch = false;
  state.pingMs = null;
  state.pendingMatchStats = { goals: 0, assists: 0 };
  state.matchCompletedNormally = false;
  state.matchStatRecorded = false;
  state.lastGoalEventKey = '';
  state.autBannerUntil = 0;
  const myKit = sanitizeKitId(state.kitVoteSelected, DEFAULT_TEAM_KITS[state.trainTeam]);
  const oppKit = pickContrastingKit(myKit);
  state.teamKits = state.trainTeam === 'red' ? { blue: oppKit, red: myKit } : { blue: myKit, red: oppKit };
  applyTeamKitTheme(state.teamKits);
  renderer.clearPlayerMeshes();

  state.sim = new MatchSimulation({
    teamSize: state.selectedSize,
    arena: state.selectedArena,
    teamKits: state.teamKits,
    humanTeam: state.trainTeam,
    humanRole: state.trainRole,
    humanName: state.auth.displayName || 'YOU',
    humanUid: !state.auth.isGuest ? state.auth.user?.uid || null : null,
    humanAppearance: state.appearance,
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
let lastMenuRenderTime = 0;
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
      const perfTxt = `${state.currentFps} FPS • ${ms} ms`;
      if (hudCache.perfTxt !== perfTxt) {
        hudCache.perfTxt = perfTxt;
        perfEl.textContent = perfTxt;
      }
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
    // Pause background WebGL diorama while Karakterim 3D modal is open; throttle menus to ~20 FPS
    const charOpen = !$('character-modal')?.classList.contains('hidden');
    if (!charOpen && now - lastMenuRenderTime >= 50) {
      const menuDt = Math.min(0.1, (now - lastMenuRenderTime) / 1000 || 0.05);
      lastMenuRenderTime = now;
      renderer.syncAndRender(menuDt, buildSimSnapshot(menuPreviewSim), null, null, 'menu');
    }
  }
}

// ==================== SETTINGS MODAL (TR/EN + VOLUME) ====================
function refreshLanguageUI() {
  applyDomTranslations();
  $('btn-lang-tr')?.classList.toggle('active', getLang() === 'tr');
  $('btn-lang-en')?.classList.toggle('active', getLang() === 'en');
  applyGraphicsMode(renderer.graphicsMode);
  updateFullscreenButton();
  updateAudioControlsUI();
  updateStrikeWidgetUI(input.hitX || 0, input.hitY || 0);
  updateArenaRuleNotices();
  updateLeaderboardModeButton();
  syncAccountUI();
  if (state.lobby) renderLobby();
  if (state.tournament) renderTournamentBracket();
  if (!$('character-modal')?.classList.contains('hidden')) renderCharControls();
  if (!$('kit-vote-screen')?.classList.contains('hidden')) renderKitVoteCards();
  if (!$('leaderboard-modal')?.classList.contains('hidden')) loadLeaderboardTab(activeLbTab, activeLbMode);
}

function openSettingsModal() {
  audio.unlock();
  audio.playButton();
  $('btn-lang-tr')?.classList.toggle('active', getLang() === 'tr');
  $('btn-lang-en')?.classList.toggle('active', getLang() === 'en');
  updateAudioControlsUI();
  $('settings-modal')?.classList.remove('hidden');
}

function closeSettingsModal() {
  $('settings-modal')?.classList.add('hidden');
}

$('btn-open-settings')?.addEventListener('click', openSettingsModal);
$('btn-settings-close')?.addEventListener('click', () => { audio.playButton(); closeSettingsModal(); });
$('btn-settings-done')?.addEventListener('click', () => { audio.playButton(); closeSettingsModal(); });

$('btn-lang-tr')?.addEventListener('click', () => {
  setLang('tr');
  audio.playButton();
  refreshLanguageUI();
});
$('btn-lang-en')?.addEventListener('click', () => {
  setLang('en');
  audio.playButton();
  refreshLanguageUI();
});

$('settings-volume-slider')?.addEventListener('input', (e) => {
  audio.unlock();
  const vol = Math.max(0, Math.min(1, Number(e.target.value) / 100));
  audio.setVolume(vol);
  updateAudioControlsUI();
});
$('btn-settings-mute')?.addEventListener('click', () => {
  audio.toggleMute();
  audio.playButton();
  updateAudioControlsUI();
});

// ==================== 16-TEAM KNOCKOUT TOURNAMENT UI ("SON 16") ====================
function renderTournamentKitPicker() {
  const wrap = $('tourn-kit-pills');
  if (!wrap) return;
  wrap.innerHTML = '';
  for (const kitId of KIT_ORDER) {
    const kit = TEAM_KITS[kitId];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `tourn-kit-btn${state.tournKitId === kitId ? ' active' : ''}`;
    btn.innerHTML = `
      <span class="tourn-kit-swatch" style="background:linear-gradient(135deg, ${kit.primary} 50%, ${kit.secondary} 50%);"></span>
      <span class="tourn-kit-name">${kit.name.split(' - ')[0]}</span>
    `;
    btn.addEventListener('click', () => {
      audio.playButton();
      state.tournKitId = kitId;
      renderTournamentKitPicker();
    });
    wrap.appendChild(btn);
  }
}

function syncTournamentSetupUI() {
  $('tourn-play-mode')?.querySelectorAll('.toggle-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.tmode === state.tournPlayMode);
  });
  $('tourn-rules-mode')?.querySelectorAll('.toggle-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.rules === state.tournRulesMode);
  });
  $('tourn-size-pills')?.querySelectorAll('.pill-btn').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.size) === state.tournTeamSize);
  });
  $('tourn-arena-wrap')?.classList.toggle('hidden', state.tournRulesMode === 'realistic');
  $('tourn-arena-pills')?.querySelectorAll('.pill-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.arena === state.tournArenaMode);
  });
  $('tourn-coop-join-box')?.classList.toggle('hidden', state.tournPlayMode !== 'coop');
  const startBtn = $('btn-tourn-setup-start');
  if (startBtn) {
    startBtn.textContent = state.tournPlayMode === 'coop' ? t('tourn_start_coop') : t('tourn_start_solo');
  }
  updateArenaRuleNotices();
  renderTournamentKitPicker();
}

function openTournamentSetup() {
  audio.unlock();
  audio.playButton();
  $('tourn-error')?.classList.add('hidden');
  const nameInput = $('tourn-team-name');
  if (nameInput && !nameInput.value.trim()) {
    nameInput.value = state.auth.displayName || 'FC Striker';
  }
  syncTournamentSetupUI();
  showScreen('tournament-setup');
}

function launchTournamentRoundMatch() {
  if (!state.tournament || state.tournament.status !== 'active') return;
  const setup = getMatchSetupForCurrentRound(state.tournament);
  if (!setup) return;

  state.mode = 'training';
  state.isTournamentMatch = true;
  state.pingMs = null;
  state.pendingMatchStats = { goals: 0, assists: 0 };
  state.matchCompletedNormally = false;
  state.matchStatRecorded = false;
  state.lastGoalEventKey = '';
  state.autBannerUntil = 0;
  state.tournChampionCelebrated = false;
  state.teamKits = { ...setup.teamKits };
  applyTeamKitTheme(state.teamKits);
  renderer.clearPlayerMeshes();

  state.sim = new MatchSimulation({
    teamSize: setup.teamSize,
    arena: setup.arena,
    realisticRules: Boolean(setup.realisticRules),
    teamKits: state.teamKits,
    humanTeam: 'blue',
    humanRole: 'outfield',
    humanName: state.auth.displayName || 'YOU',
    humanUid: !state.auth.isGuest ? state.auth.user?.uid || null : null,
    humanAppearance: state.appearance,
    isKnockout: true,
    aiDifficulty: setup.aiDifficulty,
    blueTeamName: setup.playerTeam.name,
    redTeamName: setup.opponentTeam.name,
  });
  state.localPlayerId = state.sim.humanId;
  state.lastCountdownInt = null;
  state.lastShownEnd = false;
  input.resetTurn();
  updateStrikeWidgetUI(0, 0);
  tryLockMobileLandscape();
  tryEnterMobileFullscreen();
  showScreen('match');
  audio.playWhistle();
}

function renderBracketMatchCard(tourn, match, isActive = false) {
  const el = document.createElement('div');
  const hasPlayer = match.teamA === tourn.playerTeamId || match.teamB === tourn.playerTeamId;
  el.className = `bk-match${hasPlayer ? ' is-player-match' : ''}${isActive ? ' is-active-match' : ''}`;

  const renderRow = (teamId, score, isWinner, isLoser) => {
    const team = getTeamById(tourn, teamId);
    const isPlayer = teamId === tourn.playerTeamId;
    const row = document.createElement('div');
    row.className = `bk-team${isPlayer ? ' is-player-team' : ''}${isWinner ? ' is-winner' : ''}${isLoser ? ' is-loser' : ''}`;
    if (!team) {
      row.innerHTML = `
        <span class="bk-crest" style="background:rgba(255,255,255,0.16);color:#94a3b8;">?</span>
        <span class="bk-name">${t('tourn_tbd')}</span>
        <span class="bk-score"></span>
      `;
      return row;
    }
    const textInk = team.crestBg.toLowerCase() === '#f8fafc' || team.crestBg.toLowerCase() === '#f5c518' || team.crestBg.toLowerCase() === '#eab308' ? '#111827' : '#ffffff';
    const scoreTxt = match.played && score !== null ? `${score}${match.goldenGoal && isWinner ? '<span class="bk-gg-tag">GG</span>' : ''}` : '';
    row.innerHTML = `
      <span class="bk-crest" style="background:${team.crestBg};border-color:${team.crestAccent};color:${textInk};">${team.code.slice(0, 3)}</span>
      <span class="bk-name" title="${team.name}">${team.name}</span>
      <span class="bk-score">${scoreTxt}</span>
    `;
    return row;
  };

  const wA = Boolean(match.played && match.winnerId === match.teamA);
  const wB = Boolean(match.played && match.winnerId === match.teamB);
  el.appendChild(renderRow(match.teamA, match.scoreA, wA, Boolean(match.played && !wA)));
  el.appendChild(renderRow(match.teamB, match.scoreB, wB, Boolean(match.played && !wB)));
  return el;
}

function renderTournamentBracket() {
  const tourn = state.tournament;
  const board = $('tourn-bracket-board');
  const shell = $('tourn-bracket-card');
  if (!tourn || !board || !shell) return;

  const isCoop = Boolean(tourn.config?.isCoop);
  const isHost = !isCoop || net.isHost;
  const curRoundKey = ROUND_KEYS[Math.min(3, tourn.currentRound)] || 'final';
  const curArenaId = tourn.roundArenas?.[Math.min(3, tourn.currentRound)] || 'sokak';
  const curMatch = getPlayerCurrentMatch(tourn);

  shell.classList.toggle('is-champion', tourn.status === 'champion');
  const metaEl = $('tourn-meta-pill');
  if (metaEl) {
    metaEl.textContent = t('tourn_club_meta', {
      team: tourn.config.teamName,
      arena: t(`arena_${sanitizeArenaId(curArenaId)}`),
      size: `${tourn.config.teamSize}v${tourn.config.teamSize}`,
    });
  }
  const titleEl = $('tourn-round-title');
  if (titleEl) {
    titleEl.textContent =
      tourn.status === 'champion'
        ? t('tourn_round_final')
        : t(`tourn_round_${curRoundKey}`);
  }

  const banner = $('tourn-banner-summary');
  if (banner) {
    if (tourn.status === 'champion') {
      banner.textContent = t('tourn_champion_title', { team: tourn.config.teamName });
      banner.className = 'bracket-summary-banner is-champion';
    } else if (tourn.status === 'eliminated') {
      const elimKey = ROUND_KEYS[tourn.eliminatedRound ?? 0] || 'r16';
      banner.textContent = t('tourn_eliminated_title', { round: t(`tourn_round_${elimKey}`) });
      banner.className = 'bracket-summary-banner is-eliminated';
    } else if (state.tournLastOutcome?.advanced) {
      banner.textContent = t('tourn_round_complete', { round: t(`tourn_round_${curRoundKey}`) });
      banner.className = 'bracket-summary-banner';
    } else {
      banner.classList.add('hidden');
    }
  }

  // Build symmetric 7-column layout matching EURO/UCL bracket reference
  board.innerHTML = '';
  const makeCol = (cls, roundIdx, matchIndices, labelKey) => {
    const col = document.createElement('div');
    col.className = `bk-col ${cls}`;
    const tag = document.createElement('div');
    tag.className = 'bk-col-tag';
    tag.textContent = t(labelKey);
    col.appendChild(tag);
    for (const mi of matchIndices) {
      const m = tourn.rounds[roundIdx][mi];
      const active = Boolean(curMatch && curMatch.id === m.id);
      col.appendChild(renderBracketMatchCard(tourn, m, active));
    }
    return col;
  };

  board.appendChild(makeCol('side-left', 0, [0, 1, 2, 3], 'tourn_round_r16'));
  board.appendChild(makeCol('side-left', 1, [0, 1], 'tourn_round_qf'));
  board.appendChild(makeCol('side-left', 2, [0], 'tourn_round_sf'));

  // Center Trophy + Final Pedestal
  const center = document.createElement('div');
  center.className = 'bk-center-col';
  const pedestal = document.createElement('div');
  pedestal.className = 'bracket-trophy-pedestal';
  pedestal.innerHTML = `
    <div class="bracket-trophy-svg" aria-hidden="true">🏆</div>
    <div class="bracket-final-label">${t('tourn_final_badge')}</div>
  `;
  const finalMatch = tourn.rounds[3][0];
  const finalCard = renderBracketMatchCard(tourn, finalMatch, Boolean(curMatch && curMatch.id === finalMatch.id));
  finalCard.classList.add('bracket-final-card');
  pedestal.appendChild(finalCard);
  if (finalMatch.played && finalMatch.winnerId) {
    const champ = getTeamById(tourn, finalMatch.winnerId);
    if (champ) {
      const pill = document.createElement('div');
      pill.className = 'bracket-champion-pill';
      pill.textContent = `👑 ${champ.name}`;
      pedestal.appendChild(pill);
    }
  }
  center.appendChild(pedestal);
  board.appendChild(center);

  board.appendChild(makeCol('side-right', 2, [1], 'tourn_round_sf'));
  board.appendChild(makeCol('side-right', 1, [2, 3], 'tourn_round_qf'));
  board.appendChild(makeCol('side-right', 0, [4, 5, 6, 7], 'tourn_round_r16'));

  // Footer controls
  const nextBtn = $('btn-tourn-next-match');
  const newBtn = $('btn-tourn-new');
  const waitBadge = $('tourn-waiting-host');
  if (tourn.status === 'active') {
    newBtn?.classList.add('hidden');
    if (isHost) {
      nextBtn?.classList.remove('hidden');
      waitBadge?.classList.add('hidden');
    } else {
      nextBtn?.classList.add('hidden');
      waitBadge?.classList.remove('hidden');
    }
  } else {
    nextBtn?.classList.add('hidden');
    waitBadge?.classList.add('hidden');
    newBtn?.classList.remove('hidden');
  }
}

$('btn-open-tournament')?.addEventListener('click', openTournamentSetup);
$('btn-tourn-setup-back')?.addEventListener('click', () => {
  audio.playButton();
  showScreen('menu');
});
$('tourn-play-mode')?.querySelectorAll('.toggle-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.playButton();
    state.tournPlayMode = btn.dataset.tmode === 'coop' ? 'coop' : 'solo';
    syncTournamentSetupUI();
  });
});
$('tourn-rules-mode')?.querySelectorAll('.toggle-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.playButton();
    state.tournRulesMode = btn.dataset.rules === 'realistic' ? 'realistic' : 'normal';
    syncTournamentSetupUI();
  });
});
$('tourn-size-pills')?.querySelectorAll('.pill-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.playButton();
    state.tournTeamSize = Number(btn.dataset.size) || 3;
    syncTournamentSetupUI();
  });
});
$('tourn-arena-pills')?.querySelectorAll('.pill-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.playButton();
    state.tournArenaMode = btn.dataset.arena || 'random';
    syncTournamentSetupUI();
  });
});
$('btn-tourn-join-code')?.addEventListener('click', () => {
  audio.playButton();
  const code = ($('tourn-join-code-input')?.value || '').trim().toUpperCase();
  const errEl = $('tourn-error');
  if (!code || code.length !== 4) {
    if (errEl) {
      errEl.textContent = '4 haneli oda kodu girin.';
      errEl.classList.remove('hidden');
    }
    return;
  }
  errEl?.classList.add('hidden');
  const name = state.auth.displayName || $('player-name-input')?.value.trim() || 'Friend';
  net.joinRoom(code, name, getLocalProfileMeta());
});
$('btn-tourn-setup-start')?.addEventListener('click', () => {
  audio.unlock();
  audio.playButton();
  const teamName = ($('tourn-team-name')?.value || '').trim().slice(0, 18) || state.auth.displayName || 'FC Striker';
  if (state.tournPlayMode === 'coop') {
    const hostName = state.auth.displayName || $('player-name-input')?.value.trim() || 'Host';
    const startArena = state.tournRulesMode === 'realistic'
      ? 'gercekci'
      : (state.tournArenaMode === 'random' ? 'sokak' : state.tournArenaMode);
    net.createRoom(hostName, state.tournTeamSize, startArena, {
      ...getLocalProfileMeta(),
      roomMode: 'tournament',
      tournamentConfig: {
        teamName,
        kitId: state.tournKitId,
        arenaMode: state.tournArenaMode,
        rulesMode: state.tournRulesMode,
        teamSize: state.tournTeamSize,
      },
    });
    return;
  }
  state.tournament = createTournament({
    teamName,
    kitId: state.tournKitId,
    teamSize: state.tournTeamSize,
    arenaMode: state.tournArenaMode,
    rulesMode: state.tournRulesMode,
    isCoop: false,
  });
  state.tournLastOutcome = null;
  state.tournChampionCelebrated = false;
  renderTournamentBracket();
  showScreen('tournament-bracket');
});
$('btn-tourn-next-match')?.addEventListener('click', () => {
  audio.playButton();
  if (state.tournament?.config?.isCoop) {
    if (net.isHost) net.startTournamentMatch();
  } else {
    launchTournamentRoundMatch();
  }
});
$('btn-tourn-new')?.addEventListener('click', () => {
  audio.playButton();
  if (state.tournament?.config?.isCoop) {
    net.leaveRoom();
  }
  state.tournament = null;
  state.tournLastOutcome = null;
  openTournamentSetup();
});
$('btn-tourn-home')?.addEventListener('click', () => {
  audio.playButton();
  if (state.tournament?.config?.isCoop || state.mode === 'online') {
    net.leaveRoom();
  }
  state.tournament = null;
  state.tournLastOutcome = null;
  state.sim = null;
  state.isTournamentMatch = false;
  resetTeamKitTheme();
  refreshUserProfile();
  showScreen('menu');
});

// ==================== AUTO-CYCLING 3D BACKGROUND ARENAS ====================
const MENU_ARENA_CYCLE = ['sokak', 'halisaha', 'orman'];
const bgFadeEl = $('bg-arena-fade');
setInterval(() => {
  if (state.screen === 'match') return;
  if (!$('character-modal')?.classList.contains('hidden')) return;
  if (!menuPreviewSim) return;
  state.bgArenaIndex = (state.bgArenaIndex + 1) % MENU_ARENA_CYCLE.length;
  const nextArena = MENU_ARENA_CYCLE[state.bgArenaIndex];
  if (bgFadeEl) bgFadeEl.classList.add('is-fading');
  setTimeout(() => {
    if (menuPreviewSim) menuPreviewSim.arena = nextArena;
    setTimeout(() => {
      if (bgFadeEl) bgFadeEl.classList.remove('is-fading');
    }, 90);
  }, 220);
}, 11000);

syncSizePills(3);
syncArenaPills(DEFAULT_ARENA);
// Full startup runs in initApp() at the bottom of the module after all top-level bindings are initialized.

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

function getLocalProfileMeta() {
  return {
    name: state.auth.displayName || $('player-name-input')?.value.trim() || 'Striker',
    uid: !state.auth.isGuest ? state.auth.user?.uid || null : null,
    appearance: sanitizeAppearance(state.appearance),
  };
}

function applyTeamKitTheme(teamKits) {
  const bKit = TEAM_KITS[sanitizeKitId(teamKits?.blue, DEFAULT_TEAM_KITS.blue)];
  const rKit = TEAM_KITS[sanitizeKitId(teamKits?.red, DEFAULT_TEAM_KITS.red)];
  const rootEl = document.documentElement;
  if (bKit) {
    rootEl.style.setProperty('--team-blue-kit', bKit.badgeBg);
    rootEl.style.setProperty('--team-blue-kit-ink', bKit.badgeText);
    rootEl.style.setProperty('--team-blue-kit-border', bKit.secondary || '#fff');
  }
  if (rKit) {
    rootEl.style.setProperty('--team-red-kit', rKit.badgeBg);
    rootEl.style.setProperty('--team-red-kit-ink', rKit.badgeText);
    rootEl.style.setProperty('--team-red-kit-border', rKit.secondary || '#fff');
  }
}

function resetTeamKitTheme() {
  const rootEl = document.documentElement;
  rootEl.style.removeProperty('--team-blue-kit');
  rootEl.style.removeProperty('--team-blue-kit-ink');
  rootEl.style.removeProperty('--team-blue-kit-border');
  rootEl.style.removeProperty('--team-red-kit');
  rootEl.style.removeProperty('--team-red-kit-ink');
  rootEl.style.removeProperty('--team-red-kit-border');
}

function syncAccountUI() {
  const { status, isGuest, displayName, profile } = state.auth;
  const labelName = displayName || (isGuest ? t('badge_guest') : '—');
  const badgeText = isGuest ? t('badge_guest') : t('badge_google');
  const badgeClass = `account-badge ${isGuest ? 'guest' : 'google'}`;
  const goals = !isGuest && profile?.stats ? Number(profile.stats.goals) || 0 : 0;
  const assists = !isGuest && profile?.stats ? Number(profile.stats.assists) || 0 : 0;
  const trophies = !isGuest && profile?.stats ? Number(profile.stats.tournamentsWon) || 0 : 0;
  const statsText = `⚽ G: ${goals} • 🎯 A: ${assists} • 🏆 ${trophies}`;

  if (!isGuest && profile?.appearance) {
    state.appearance = sanitizeAppearance(profile.appearance);
  } else if (isGuest) {
    state.appearance = getStoredGuestAppearance();
  }

  const mName = $('menu-account-name');
  const mBadge = $('menu-account-badge');
  const mStats = $('menu-stats-pill');
  const mUpgrade = $('btn-menu-upgrade-google');
  if (mName) mName.textContent = labelName;
  if (mBadge) {
    mBadge.textContent = badgeText;
    mBadge.className = badgeClass;
  }
  if (mStats) mStats.textContent = statsText;
  if (mUpgrade) mUpgrade.classList.toggle('hidden', !isGuest);

  const lName = $('lobby-account-name');
  const lBadge = $('lobby-account-badge');
  const lStats = $('lobby-stats-pill');
  const lUpgrade = $('btn-lobby-upgrade-google');
  const lGuestNote = $('lobby-guest-note');
  if (lName) lName.textContent = labelName;
  if (lBadge) {
    lBadge.textContent = badgeText;
    lBadge.className = badgeClass;
  }
  if (lStats) lStats.textContent = statsText;
  if (lUpgrade) lUpgrade.classList.toggle('hidden', !isGuest);
  if (lGuestNote) lGuestNote.classList.toggle('hidden', !isGuest);

  syncLeaderboardAdminUI();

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
  state.pendingMatchStats = { goals: 0, assists: 0 };
  state.matchCompletedNormally = false;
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
    banner.textContent = t('auth_invite_code', { code });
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
  net.joinRoom(code, joinName, getLocalProfileMeta());
  return true;
}

// ==================== "KARAKTERİM" 3D PREVIEW & CUSTOMIZATION MODAL ====================
let charDraft = sanitizeAppearance(state.appearance);
let previewRenderer = null;
let previewScene = null;
let previewCamera = null;
let previewMesh = null;
let previewBuilt = null;
let previewMeshKey = '';
let previewRaf = null;
let previewYaw = -0.35;
let previewDragging = false;
let previewLastX = 0;

function initCharPreview3D() {
  const c = $('char-preview-canvas');
  if (!c || previewRenderer) return;
  previewRenderer = new THREE.WebGLRenderer({ canvas: c, alpha: true, antialias: true });
  previewRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  previewRenderer.setSize(c.clientWidth || 260, c.clientHeight || 270, false);

  previewScene = new THREE.Scene();
  const hemi = new THREE.HemisphereLight('#ffffff', '#4e9e4c', 1.15);
  previewScene.add(hemi);
  const key = new THREE.DirectionalLight('#fff8e6', 1.35);
  key.position.set(3, 5, 4);
  previewScene.add(key);
  const rim = new THREE.DirectionalLight('#a8dcff', 0.55);
  rim.position.set(-4, 2, -3);
  previewScene.add(rim);

  // Clean turf pedestal disc
  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(1.05, 1.12, 0.14, 28),
    new THREE.MeshStandardMaterial({ color: 0x3da644, roughness: 0.78 })
  );
  disc.position.y = -0.07;
  previewScene.add(disc);

  previewCamera = new THREE.PerspectiveCamera(36, (c.clientWidth || 260) / (c.clientHeight || 270), 0.1, 30);
  previewCamera.position.set(0, 1.36, 3.68);
  previewCamera.lookAt(0, 1.0, 0);

  c.addEventListener('pointerdown', (e) => {
    previewDragging = true;
    previewLastX = e.clientX;
    c.setPointerCapture?.(e.pointerId);
  });
  c.addEventListener('pointermove', (e) => {
    if (!previewDragging) return;
    previewYaw += (e.clientX - previewLastX) * 0.015;
    previewLastX = e.clientX;
  });
  const stopDrag = () => { previewDragging = false; };
  c.addEventListener('pointerup', stopDrag);
  c.addEventListener('pointercancel', stopDrag);
}

function updateCharPreviewMesh() {
  if (!previewScene) return;
  const kitId = sanitizeKitId(state.kitVoteSelected, DEFAULT_TEAM_KITS.blue);
  const key = `${kitId}|${charDraft.hairStyle}|${charDraft.hairColor}|${charDraft.skinColor}|${charDraft.bootColor}|${charDraft.glasses}|${charDraft.jerseyNumber}`;
  if (previewMesh && previewMeshKey === key) return;
  if (previewMesh) previewScene.remove(previewMesh);
  const built = buildToyCharacterMesh(THREE, {
    team: 'blue',
    role: 'outfield',
    kitId,
    appearance: charDraft,
  });
  previewBuilt = built;
  previewMesh = built.group;
  previewMeshKey = key;
  // Turn front (+X) toward preview camera (+Z) at yaw=0
  previewMesh.rotation.y = Math.PI * 0.5 + previewYaw;
  previewScene.add(previewMesh);
}

function startCharPreviewLoop() {
  initCharPreview3D();
  updateCharPreviewMesh();
  if (previewRaf) return;
  const tick = (nowMs) => {
    if ($('character-modal').classList.contains('hidden')) {
      previewRaf = null;
      return;
    }
    previewRaf = requestAnimationFrame(tick);
    if (!previewDragging) previewYaw += 0.004;
    if (previewMesh) previewMesh.rotation.y = Math.PI * 0.5 + previewYaw;
    if (previewBuilt?.rig) {
      const t = (nowMs || performance.now()) * 0.001;
      const b = Math.sin(t * 2.6);
      previewBuilt.rig.position.y = b * 0.022;
      previewBuilt.headPivot.rotation.y = Math.sin(t * 1.1) * 0.1;
      previewBuilt.leftArm.rotation.set(0.24, 0, 0.07 + b * 0.04);
      previewBuilt.rightArm.rotation.set(-0.24, 0, 0.07 - b * 0.04);
      previewBuilt.leftLeg.rotation.z = 0.025;
      previewBuilt.rightLeg.rotation.z = -0.025;
    }
    const c = $('char-preview-canvas');
    if (c && previewRenderer && previewCamera) {
      const w = Math.max(100, c.clientWidth || 260);
      const h = Math.max(100, c.clientHeight || 270);
      if (c.width !== w || c.height !== h) {
        previewRenderer.setSize(w, h, false);
        previewCamera.aspect = w / h;
        previewCamera.updateProjectionMatrix();
      }
      previewRenderer.render(previewScene, previewCamera);
    }
  };
  tick();
}

function renderCharControls() {
  const hairWrap = $('char-hair-styles');
  if (hairWrap) {
    hairWrap.innerHTML = '';
    for (const s of HAIR_STYLES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `char-pill${charDraft.hairStyle === s.id ? ' active' : ''}`;
      btn.textContent = s.label;
      btn.addEventListener('click', () => {
        audio.playButton();
        charDraft.hairStyle = s.id;
        renderCharControls();
        updateCharPreviewMesh();
      });
      hairWrap.appendChild(btn);
    }
  }

  const glassesWrap = $('char-glasses-styles');
  if (glassesWrap) {
    glassesWrap.innerHTML = '';
    for (const gs of GLASSES_STYLES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `char-pill${charDraft.glasses === gs.id ? ' active' : ''}`;
      btn.textContent = gs.label;
      btn.addEventListener('click', () => {
        audio.playButton();
        charDraft.glasses = gs.id;
        renderCharControls();
        updateCharPreviewMesh();
      });
      glassesWrap.appendChild(btn);
    }
  }

  const fillSwatches = (containerId, list, field) => {
    const wrap = $(containerId);
    if (!wrap) return;
    wrap.innerHTML = '';
    for (const sw of list) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `swatch-btn${charDraft[field].toLowerCase() === sw.hex.toLowerCase() ? ' active' : ''}`;
      btn.style.backgroundColor = sw.hex;
      btn.title = sw.label;
      btn.addEventListener('click', () => {
        audio.playButton();
        charDraft[field] = sw.hex;
        renderCharControls();
        updateCharPreviewMesh();
      });
      wrap.appendChild(btn);
    }
  };
  fillSwatches('char-hair-colors', HAIR_COLORS, 'hairColor');
  fillSwatches('char-skin-colors', SKIN_COLORS, 'skinColor');
  fillSwatches('char-boot-colors', BOOT_COLORS, 'bootColor');

  const numInput = $('char-number-input');
  if (numInput && document.activeElement !== numInput) {
    numInput.value = charDraft.jerseyNumber;
  }
}

function openCharacterModal() {
  audio.playButton();
  charDraft = sanitizeAppearance(state.appearance);
  previewYaw = -0.3;
  $('char-save-msg').classList.add('hidden');
  $('char-guest-note').classList.toggle('hidden', !state.auth.isGuest);
  renderCharControls();
  $('character-modal').classList.remove('hidden');
  requestAnimationFrame(() => startCharPreviewLoop());
}

function closeCharacterModal() {
  $('character-modal').classList.add('hidden');
  if (previewRaf) {
    cancelAnimationFrame(previewRaf);
    previewRaf = null;
  }
}

$('btn-menu-character')?.addEventListener('click', openCharacterModal);
$('btn-lobby-character')?.addEventListener('click', openCharacterModal);
$('btn-train-character')?.addEventListener('click', openCharacterModal);
$('btn-tourn-character')?.addEventListener('click', openCharacterModal);
$('btn-char-close')?.addEventListener('click', () => { audio.playButton(); closeCharacterModal(); });
$('btn-char-cancel')?.addEventListener('click', () => { audio.playButton(); closeCharacterModal(); });

$('btn-num-minus')?.addEventListener('click', () => {
  charDraft.jerseyNumber = Math.max(1, (Number(charDraft.jerseyNumber) || 10) - 1);
  $('char-number-input').value = charDraft.jerseyNumber;
  updateCharPreviewMesh();
});
$('btn-num-plus')?.addEventListener('click', () => {
  charDraft.jerseyNumber = Math.min(99, (Number(charDraft.jerseyNumber) || 10) + 1);
  $('char-number-input').value = charDraft.jerseyNumber;
  updateCharPreviewMesh();
});
$('char-number-input')?.addEventListener('input', (e) => {
  const v = Math.round(Number(e.target.value));
  if (Number.isFinite(v)) {
    charDraft.jerseyNumber = Math.max(1, Math.min(99, v));
    updateCharPreviewMesh();
  }
});

$('btn-char-save')?.addEventListener('click', async () => {
  audio.playButton();
  const btn = $('btn-char-save');
  const msg = $('char-save-msg');
  btn.disabled = true;
  btn.textContent = 'Kaydediliyor…';
  const res = await saveUserAppearance(charDraft);
  btn.disabled = false;
  btn.textContent = 'Kaydet';
  if (!res.ok) {
    msg.textContent = res.error;
    msg.classList.remove('hidden');
    return;
  }
  state.appearance = res.appearance;
  if (state.lobby) {
    net.setProfileMeta({ appearance: state.appearance });
  }
  closeCharacterModal();
});

// ==================== 6-KIT PRE-MATCH VOTING OVERLAY ====================
function stopKitVoteDisplayTimer() {
  if (state.kitVoteTickHandle) {
    clearInterval(state.kitVoteTickHandle);
    state.kitVoteTickHandle = null;
  }
}

function renderKitVoteCards() {
  const grid = $('kit-vote-grid');
  if (!grid) return;
  const team = state.kitVoteMyTeam || 'blue';
  const counts = state.kitVoteCounts && state.kitVoteCounts[team] ? state.kitVoteCounts[team] : null;
  grid.innerHTML = '';

  for (const kitId of KIT_ORDER) {
    const kit = TEAM_KITS[kitId];
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `kit-card${state.kitVoteSelected === kitId ? ' active' : ''}`;
    const vCount = counts ? counts[kitId] || 0 : 0;
    const voterNames =
      state.kitVoteMode === 'online'
        ? Object.values(state.kitVoteMap || {})
            .filter((v) => v && v.team === team && v.kitId === kitId)
            .map((v) => v.name)
            .filter(Boolean)
        : [];

    card.innerHTML = `
      <div class="kit-card-visual">
        <canvas width="180" height="112"></canvas>
        <div class="kit-swatches">
          <span style="background:${kit.primary};"></span>
          <span style="background:${kit.secondary};"></span>
        </div>
        ${state.kitVoteMode === 'online' ? `<span class="kit-vote-badge">${t('kit_votes_count', { n: vCount })}</span>` : ''}
      </div>
      <div class="kit-card-name">${kit.name}</div>
      ${state.kitVoteMode === 'online' ? `<div class="kit-voters-line">${voterNames.join(', ')}</div>` : ''}
    `;
    const cv = card.querySelector('canvas');
    drawKitThumbnail(cv, kitId);

    card.addEventListener('click', () => {
      audio.playButton();
      state.kitVoteSelected = kitId;
      if (state.kitVoteMode === 'online') {
        net.castKitVote(kitId);
      }
      renderKitVoteCards();
    });
    grid.appendChild(card);
  }

  const teamBadge = $('kit-team-badge');
  if (teamBadge) {
    teamBadge.textContent = team === 'red' ? 'KIRMIZI' : 'MAVİ';
    teamBadge.classList.toggle('red', team === 'red');
    teamBadge.classList.toggle('blue', team !== 'red');
  }

  const botPrev = $('kit-bot-preview');
  const botName = $('kit-bot-name');
  if (state.kitVoteMode === 'training' && botPrev && botName) {
    const oppId = pickContrastingKit(state.kitVoteSelected);
    botName.textContent = TEAM_KITS[oppId].name;
    botPrev.classList.remove('hidden');
  } else if (botPrev) {
    botPrev.classList.add('hidden');
  }
}

function openTrainingKitPicker() {
  stopKitVoteDisplayTimer();
  state.kitVoteMode = 'training';
  state.kitVoteMyTeam = state.trainTeam;
  state.kitVoteCounts = null;
  state.kitVoteSelected = sanitizeKitId(state.kitVoteSelected, DEFAULT_TEAM_KITS[state.trainTeam]);
  const kitPrevText = $('kit-vote-sub');
  if (kitPrevText) kitPrevText.textContent = t('kit_sub_train');
  $('kit-vote-timer').classList.add('hidden');
  $('btn-kit-back').classList.remove('hidden');
  $('btn-kit-start').classList.remove('hidden');
  $('kit-online-wait').classList.add('hidden');
  renderKitVoteCards();
  showScreen('kit-vote');
}

function openOnlineKitVoting(durationSec, counts, myTeam, votes = {}) {
  stopKitVoteDisplayTimer();
  state.kitVoteMode = 'online';
  state.kitVoteMyTeam = myTeam === 'red' ? 'red' : 'blue';
  state.kitVoteCounts = counts || null;
  state.kitVoteMap = votes || {};
  state.kitVoteSelected = sanitizeKitId(state.kitVoteSelected, DEFAULT_TEAM_KITS[state.kitVoteMyTeam]);
  state.kitVoteEndAt = Date.now() + durationSec * 1000;
  $('kit-vote-sub').textContent = t('kit_sub_online');
  const timerEl = $('kit-vote-timer');
  timerEl.textContent = `${durationSec}s`;
  timerEl.classList.remove('hidden');
  $('btn-kit-back').classList.add('hidden');
  $('btn-kit-start').classList.add('hidden');
  $('kit-online-wait').classList.remove('hidden');
  renderKitVoteCards();
  showScreen('kit-vote');

  state.kitVoteTickHandle = setInterval(() => {
    const rem = Math.max(0, Math.ceil((state.kitVoteEndAt - Date.now()) / 1000));
    timerEl.textContent = `${rem}s`;
    if (rem <= 0) stopKitVoteDisplayTimer();
  }, 200);
}

$('btn-kit-back')?.addEventListener('click', () => {
  audio.playButton();
  showScreen('training');
});

$('btn-kit-start')?.addEventListener('click', () => {
  audio.unlock();
  audio.playWhistle();
  tryEnterMobileFullscreen();
  startTrainingMatch();
});

// ==================== GLOBAL SERVER LEADERBOARD ("🏆 Sıralama") ====================
function isCreatorUser() {
  return Boolean(
    state.auth.status === 'authenticated' &&
    !state.auth.isGuest &&
    state.auth.user &&
    !state.auth.user.isAnonymous &&
    String(state.auth.profile?.usernameLower || '').toLowerCase() === 'hamzairgin'
  );
}

function syncLeaderboardAdminUI() {
  const allowed = isCreatorUser();
  $('lb-admin-bar')?.classList.toggle('hidden', !allowed);
  if (!allowed) {
    $('lb-reset-confirm')?.classList.add('hidden');
  }
}

function updateLeaderboardModeButton() {
  const btn = $('btn-lb-mode');
  if (!btn) return;
  const isPerMatch = activeLbMode === 'per_match';
  btn.textContent = isPerMatch ? t('lb_mode_per_match') : t('lb_mode_total');
  btn.dataset.mode = activeLbMode;
  btn.classList.toggle('is-per-match', isPerMatch);
}

function renderLeaderboardRows(rows, category, mode = 'total') {
  const listEl = $('lb-list');
  const statusEl = $('lb-status');
  if (!listEl || !statusEl) return;
  listEl.innerHTML = '';

  const isPerMatch = mode === 'per_match';
  if (!rows || rows.length === 0) {
    statusEl.textContent = isPerMatch ? t('lb_empty_per_match') : t('lb_empty');
    statusEl.classList.remove('hidden');
    return;
  }
  statusEl.classList.add('hidden');

  const myUid = !state.auth.isGuest ? state.auth.user?.uid : null;
  const gAbbr = t('lb_abbr_g');
  const aAbbr = t('lb_abbr_a');
  const mAbbr = t('lb_abbr_m');
  const wAbbr = t('lb_abbr_w');

  rows.forEach((row, idx) => {
    const rank = idx + 1;
    const rankBadge = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : `#${rank}`;
    const isMe = Boolean(myUid && row.uid === myUid);
    const el = document.createElement('div');
    el.className = `lb-row${isMe ? ' is-me-row' : ''}`;

    let mainVal;
    let subHtml;
    if (isPerMatch) {
      if (category === 'assists') {
        const avg = (Number(row.assistsPerMatch) || 0).toFixed(2);
        mainVal = `🎯 ${avg}`;
        subHtml = `<span class="lb-stat-sub">${row.assists}${aAbbr} / ${row.matches}${mAbbr}</span>`;
      } else {
        const avg = (Number(row.goalsPerMatch) || 0).toFixed(2);
        mainVal = `⚽ ${avg}`;
        subHtml = `<span class="lb-stat-sub">${row.goals}${gAbbr} / ${row.matches}${mAbbr}</span>`;
      }
    } else {
      mainVal = category === 'assists' ? `🎯 ${row.assists}` : `⚽ ${row.goals}`;
      const secVal = category === 'assists' ? `⚽ ${row.goals}` : `🎯 ${row.assists}`;
      subHtml = `<span class="lb-stat-sub">${secVal}</span><span class="lb-stat-sub">${row.matches}${mAbbr}/${row.wins}${wAbbr}</span>`;
    }

    el.innerHTML = `
      <div class="lb-rank">${rankBadge}</div>
      <div class="lb-name">${row.username}${isMe ? t('lb_you_suffix') : ''}</div>
      <div class="lb-metrics">
        <span class="lb-stat-main">${mainVal}</span>
        ${subHtml}
      </div>
    `;
    listEl.appendChild(el);
  });
}

async function loadLeaderboardTab(category, mode = activeLbMode) {
  activeLbTab = category === 'assists' ? 'assists' : 'goals';
  activeLbMode = mode === 'per_match' ? 'per_match' : 'total';
  $('tab-lb-goals')?.classList.toggle('active', activeLbTab === 'goals');
  $('tab-lb-assists')?.classList.toggle('active', activeLbTab === 'assists');
  updateLeaderboardModeButton();
  syncLeaderboardAdminUI();
  const statusEl = $('lb-status');
  const listEl = $('lb-list');
  if (listEl) listEl.innerHTML = '';
  if (statusEl) {
    statusEl.textContent = t('lb_loading');
    statusEl.classList.remove('hidden');
  }
  const res = await fetchLeaderboard(activeLbTab, activeLbMode);
  if (!res.ok) {
    if (statusEl) {
      statusEl.textContent = res.error;
      statusEl.classList.remove('hidden');
    }
    return;
  }
  renderLeaderboardRows(res.rows, activeLbTab, activeLbMode);
}

function openLeaderboardModal() {
  audio.playButton();
  $('lb-reset-confirm')?.classList.add('hidden');
  syncLeaderboardAdminUI();
  updateLeaderboardModeButton();
  $('leaderboard-modal')?.classList.remove('hidden');
  loadLeaderboardTab(activeLbTab, activeLbMode);
}

function closeLeaderboardModal() {
  $('lb-reset-confirm')?.classList.add('hidden');
  $('leaderboard-modal')?.classList.add('hidden');
}

$('btn-menu-leaderboard')?.addEventListener('click', openLeaderboardModal);
$('btn-lobby-leaderboard')?.addEventListener('click', openLeaderboardModal);
$('btn-lb-close')?.addEventListener('click', () => { audio.playButton(); closeLeaderboardModal(); });
$('btn-lb-refresh')?.addEventListener('click', () => { audio.playButton(); loadLeaderboardTab(activeLbTab, activeLbMode); });
$('tab-lb-goals')?.addEventListener('click', () => { audio.playButton(); loadLeaderboardTab('goals', activeLbMode); });
$('tab-lb-assists')?.addEventListener('click', () => { audio.playButton(); loadLeaderboardTab('assists', activeLbMode); });
$('btn-lb-mode')?.addEventListener('click', () => {
  audio.playButton();
  const nextMode = activeLbMode === 'total' ? 'per_match' : 'total';
  loadLeaderboardTab(activeLbTab, nextMode);
});
$('btn-lb-reset')?.addEventListener('click', () => {
  if (!isCreatorUser()) return;
  audio.playButton();
  $('lb-reset-confirm')?.classList.toggle('hidden');
});
$('btn-lb-reset-cancel')?.addEventListener('click', () => {
  audio.playButton();
  $('lb-reset-confirm')?.classList.add('hidden');
});
$('btn-lb-reset-yes')?.addEventListener('click', async () => {
  if (!isCreatorUser()) return;
  audio.playButton();
  const yesBtn = $('btn-lb-reset-yes');
  if (yesBtn) {
    yesBtn.disabled = true;
    yesBtn.textContent = t('lb_reset_busy');
  }
  const res = await resetAllLeaderboardStats();
  if (yesBtn) {
    yesBtn.disabled = false;
    yesBtn.textContent = t('lb_reset_confirm_yes');
  }
  $('lb-reset-confirm')?.classList.add('hidden');
  if (res.ok) {
    syncAccountUI();
    await loadLeaderboardTab(activeLbTab, activeLbMode);
    showGlobalToast(t('lb_reset_success', { n: res.count }), 3600);
  } else if (res.code === 'permission-denied' || res.code === 'forbidden') {
    showGlobalToast(t('lb_reset_denied'), 4200);
  } else {
    showGlobalToast(t('lb_reset_failed'), 3800);
  }
});

function initApp() {
  // 1. Immediately localize loading text so "Checking session..." / "Oturum kontrol ediliyor..." is accurate
  try {
    applyDomTranslations();
  } catch (err) {
    console.error('[Init] applyDomTranslations error:', err);
  }

  // 2. Hard 5-second safety timeout so the loading overlay can NEVER freeze indefinitely
  let authResolved = false;
  const authFailsafe = setTimeout(() => {
    if (!authResolved) {
      authResolved = true;
      console.warn('[Init] Auth safety timeout reached (5s); showing Login screen.');
      try {
        showScreen('login');
      } catch (err) {
        console.error('[Init] Failed to show login screen on timeout:', err);
      }
    }
  }, 5000);

  // 3. Safely run initial UI/render setup
  try {
    syncSizePills(3);
    syncArenaPills(DEFAULT_ARENA);
    refreshLanguageUI();
    showScreen('auth-loading');
    requestAnimationFrame(loop);
    if (isInAppBrowser()) {
      showLoginError(IN_APP_HELPER_MSG);
    }
  } catch (err) {
    console.error('[Init] Startup UI setup error:', err);
  }

  // 4. Attach bulletproof auth state listener
  try {
    subscribeAuthState((authState) => {
      let handled = false;
      try {
        state.auth = authState;
        if (authState.status === 'loading') {
          showScreen('auth-loading');
          handled = true;
          return;
        }

        authResolved = true;
        clearTimeout(authFailsafe);
        syncAccountUI();

        if (authState.status === 'unauthenticated') {
          if (isInAppBrowser()) showLoginError(IN_APP_HELPER_MSG);
          showScreen('login');
          handled = true;
          return;
        }

        if (authState.status === 'needs_username') {
          if (authState.error) showUsernameError(authState.error);
          showScreen('username');
          setTimeout(() => usernameInput?.focus(), 60);
          handled = true;
          return;
        }

        // authenticated (Google + profile) OR guest
        if (tryConsumePendingInvite()) {
          handled = true;
          return;
        }

        if (
          state.screen === 'auth-loading' ||
          state.screen === 'login' ||
          state.screen === 'username'
        ) {
          showScreen('menu');
        }
        handled = true;
      } catch (err) {
        console.error('[Init] Auth state handler error:', err);
      } finally {
        if (!handled) {
          authResolved = true;
          clearTimeout(authFailsafe);
          try {
            showScreen('login');
          } catch {}
        }
      }
    });
  } catch (err) {
    console.error('[Init] subscribeAuthState failed:', err);
    authResolved = true;
    clearTimeout(authFailsafe);
    try {
      showScreen('login');
    } catch {}
  }
}

initApp();
