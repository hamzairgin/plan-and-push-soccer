// Main application controller wiring menus, Training Mode, PeerJS P2P Multiplayer, renderer, input & audio
import { PHYSICS, PITCH_CONFIGS } from './constants.js';
import { MatchSimulation } from './simulation.js';
import { GameRenderer } from './renderer.js';
import { InputController } from './input.js';
import { ArcadeAudio } from './audio.js';
import { PeerMultiplayer } from './network.js';

const $ = (id) => document.getElementById(id);

const canvas = $('game-canvas');
const labelLayer = $('label-layer');
const renderer = new GameRenderer(canvas, labelLayer);
const audio = new ArcadeAudio();

const state = {
  screen: 'menu', // 'menu' | 'training' | 'online' | 'lobby' | 'match'
  mode: 'training', // 'training' | 'online'
  selectedSize: 3,
  trainTeam: 'blue',
  trainRole: 'outfield',
  sim: null,
  netSnapshot: null,
  localPlayerId: null,
  lobby: null,
  myClientId: null,
  lastPhase: null,
  lastCountdownInt: null,
  lastShownEnd: false,
};

renderer.onStadiumStatus = (status) => {
  const el = $('stadium-status');
  if (!el) return;
  if (status === 'loading') {
    el.textContent = 'Loading 3D Stadium…';
    el.classList.remove('hidden');
  } else {
    el.classList.add('hidden');
  }
};

function syncCameraButton() {
  const btn = $('btn-cam-toggle');
  if (!btn) return;
  btn.textContent = renderer.cameraMode === 'fpp' ? '📷 FPP [V]' : '🛰️ TOP [V]';
}

// Keep a live diorama simulation running softly behind the main menu
let menuPreviewSim = new MatchSimulation({ teamSize: state.selectedSize, humanTeam: 'blue', humanRole: 'outfield' });

function showScreen(name) {
  state.screen = name;
  $('menu-screen').classList.toggle('hidden', name !== 'menu');
  $('training-screen').classList.toggle('hidden', name !== 'training');
  $('online-screen').classList.toggle('hidden', name !== 'online');
  $('lobby-screen').classList.toggle('hidden', name !== 'lobby');
  $('match-hud').classList.toggle('hidden', name !== 'match');
  if (name !== 'match') {
    $('end-screen').classList.add('hidden');
    $('goal-splash').classList.add('hidden');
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
    menuPreviewSim = new MatchSimulation({ teamSize: state.selectedSize, humanTeam: 'blue', humanRole: 'outfield' });
  }
}

function getActiveSnapshot() {
  if (state.screen !== 'match') {
    return buildSimSnapshot(menuPreviewSim);
  }
  if (state.mode === 'online') {
    return state.netSnapshot;
  }
  return state.sim ? buildSimSnapshot(state.sim) : null;
}

function buildSimSnapshot(sim) {
  return {
    teamSize: sim.teamSize,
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
    };
  },
  onPlanChange(plan) {
    if (state.screen !== 'match') return;
    if (state.mode === 'online') {
      net.submitPlan(plan);
    } else if (state.sim) {
      state.sim.setPlayerPlan(state.localPlayerId, plan);
    }
  },
  onReadyToggle() {
    if (state.screen !== 'match') return;
    const snap = getActiveSnapshot();
    if (!snap || snap.phase !== 'plan') return;
    const me = snap.players.find((p) => p.id === state.localPlayerId);
    if (!me || me.role !== 'outfield') return;
    const nextReady = !me.ready;
    audio.playButton();
    if (state.mode === 'online') {
      net.setReady(nextReady);
    } else if (state.sim) {
      state.sim.setPlayerReady(state.localPlayerId, nextReady);
    }
  },
  onGkInput(gkInput) {
    if (state.screen !== 'match') return;
    if (state.mode === 'online') {
      net.sendGkInput(gkInput);
    } else if (state.sim) {
      state.sim.setGoalkeeperInput(state.localPlayerId, gkInput);
    }
  },
  onActionChange(action) {
    document.querySelectorAll('.action-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.action === action);
    });
  },
  onToggleCamera() {
    audio.playButton();
    renderer.toggleCameraMode();
    syncCameraButton();
  },
});

// ==================== PEERJS WEBRTC MULTIPLAYER ====================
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
      state.netSnapshot = null;
      if (state.screen === 'lobby' || state.screen === 'match') {
        showScreen('online');
      }
    } else if (msg.type === 'match_started') {
      state.mode = 'online';
      state.localPlayerId = msg.playerId;
      state.netSnapshot = null;
      state.lastPhase = null;
      state.lastCountdownInt = null;
      state.lastShownEnd = false;
      renderer.fppInitialized = false;
      renderer.setCameraMode('fpp');
      syncCameraButton();
      input.resetTurn();
      showScreen('match');
      audio.playWhistle();
    } else if (msg.type === 'match_snapshot') {
      state.netSnapshot = msg.snapshot;
      if (msg.snapshot.events && msg.snapshot.events.length > 0) {
        processEvents(msg.snapshot.events, msg.snapshot.pitch);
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

  const meSlot = lob.slots.find((s) => s.clientId === state.myClientId);
  if (meSlot && document.activeElement !== $('lobby-name-input')) {
    $('lobby-name-input').value = meSlot.name || $('player-name-input').value.trim() || 'Striker';
  }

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
      audio.playWhistle();
    } else if (ev.type === 'phase_plan') {
      input.resetTurn();
      state.lastCountdownInt = null;
    } else if (ev.type === 'kick') {
      audio.playKick(ev.power || 0.7);
      renderer.spawnBurst(ev.x, ev.z, 0xffd43b, 10, 4.5);
      renderer.addShake(0.28 + (ev.power || 0.5) * 0.25);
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
      $('goal-splash-sub').textContent = `${ev.team.toUpperCase()} SCORES!`;
      $('goal-splash').classList.remove('hidden');
    }
  }
}

function updateHud(snap) {
  if (!snap || state.screen !== 'match') return;

  // Auto-orient FPP camera toward the ball (or opponent goal if carrying) at the start of every PLAN! turn
  if (snap.phase !== state.lastPhase) {
    state.lastPhase = snap.phase;
    if (snap.phase === 'plan') {
      const meNow = snap.players.find((p) => p.id === state.localPlayerId) || null;
      renderer.resetFppForTurn(meNow, snap.ball, snap.pitch);
    }
  }

  $('score-blue').textContent = snap.score.blue;
  $('score-red').textContent = snap.score.red;
  $('hud-mode-badge').textContent = `${snap.teamSize}v${snap.teamSize}`;
  $('hud-turn').textContent = `Turn ${snap.turnNumber}`;

  const banner = $('phase-banner');
  banner.className = `phase-banner phase-${snap.phase}`;
  const phaseLabel =
    snap.phase === 'plan'
      ? 'PLAN!'
      : snap.phase === 'push'
        ? 'PUSH!'
        : snap.phase === 'goal'
          ? 'GOAL!'
          : 'FINAL!';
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

  // Bottom control bar according to role & phase
  const me = snap.players.find((p) => p.id === state.localPlayerId) || null;
  const isGk = me && me.role === 'gk';
  const isCarrier = me && snap.ball.ownerId === me.id;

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
    btnC.innerHTML = me.ready ? 'READY ✓' : 'READY! <kbd>Space</kbd>';
    btnO.innerHTML = me.ready ? 'READY ✓' : 'READY! <kbd>Space</kbd>';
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

$('lobby-fill-bots').addEventListener('change', (e) => {
  net.setLobbyConfig({ fillBots: e.target.checked });
});

$('btn-copy-invite').addEventListener('click', async () => {
  if (!state.lobby) return;
  audio.playButton();
  // Exact GitHub Pages subpath-safe invite URL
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
  audio.playButton();
  const name = $('lobby-name-input').value.trim() || 'Striker';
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
  net.createRoom(name, state.selectedSize);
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
  net.startMatch();
});

document.querySelectorAll('.action-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.playButton();
    input.setAction(btn.dataset.action);
  });
});

$('btn-ready-carrier').addEventListener('click', () => input.callbacks.onReadyToggle());
$('btn-ready-offball').addEventListener('click', () => input.callbacks.onReadyToggle());

$('btn-cam-toggle').addEventListener('click', () => {
  audio.playButton();
  renderer.toggleCameraMode();
  syncCameraButton();
});

$('btn-mute').addEventListener('click', () => {
  const muted = audio.toggleMute();
  $('btn-mute').textContent = muted ? '🔇' : '🔊';
});

$('btn-exit-match').addEventListener('click', () => {
  audio.playButton();
  if (state.mode === 'online') {
    net.leaveRoom();
  }
  state.sim = null;
  state.netSnapshot = null;
  input.resetTurn();
  showScreen('menu');
});

$('btn-end-rematch').addEventListener('click', () => {
  audio.playButton();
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
  state.netSnapshot = null;
  showScreen('menu');
});

function startTrainingMatch() {
  state.mode = 'training';
  state.sim = new MatchSimulation({
    teamSize: state.selectedSize,
    humanTeam: state.trainTeam,
    humanRole: state.trainRole,
  });
  state.localPlayerId = state.sim.humanId;
  state.lastPhase = null;
  state.lastCountdownInt = null;
  state.lastShownEnd = false;
  renderer.fppInitialized = false;
  renderer.setCameraMode('fpp');
  syncCameraButton();
  const me = state.sim.getPlayer(state.localPlayerId);
  renderer.resetFppForTurn(me, state.sim.ball, state.sim.pitch);
  input.resetTurn();
  showScreen('match');
}

// ==================== MAIN ANIMATION LOOP ====================
let lastTime = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (state.screen === 'match') {
    input.pollContinuous(dt);
    if (state.mode === 'training' && state.sim) {
      state.sim.step(dt);
      const events = state.sim.consumeEvents();
      if (events.length > 0) processEvents(events, state.sim.pitch);
    }
    const snap = getActiveSnapshot();
    updateHud(snap);
    renderer.syncAndRender(dt, snap, state.localPlayerId, input.previewPlan, 'match');
  } else {
    renderer.syncAndRender(dt, buildSimSnapshot(menuPreviewSim), null, null, 'menu');
  }
}

syncSizePills(3);
showScreen('menu');
requestAnimationFrame(loop);

// Auto-join friend's room when opened via shareable invite link: ?room=XXXX
(function checkInviteLink() {
  const params = new URLSearchParams(window.location.search);
  const code = (params.get('room') || '').trim().toUpperCase();
  if (!code) return;
  showScreen('online');
  $('room-code-input').value = code;
  const guestName = `Friend-${Math.floor(100 + Math.random() * 899)}`;
  $('player-name-input').value = guestName;
  net.joinRoom(code, guestName);
})();
