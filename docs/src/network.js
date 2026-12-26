// Dual-channel Zero-HoL Serverless P2P Multiplayer via PeerJS (WebRTC DataChannels)
// - Reliable channel ('rel'): lobby updates, phase transitions, turn_start, ready, kickoff/goals
// - Unreliable unordered channel ('fast'): 10 Hz plan previews, 18 Hz GK rail updates, 15 Hz soft corrections, ping/pong
import { MatchSimulation } from './simulation.js?v=20261226_planball_v2';
import { DEFAULT_ARENA, sanitizeArenaId } from './constants.js?v=20261226_planball_v2';
import { clamp, round2 } from './math.js?v=20261226_planball_v2';
import {
  DEFAULT_APPEARANCE,
  DEFAULT_TEAM_KITS,
  KIT_ORDER,
  resolveTeamKits,
  sanitizeAppearance,
  sanitizeKitId,
} from './kits.js?v=20261226_planball_v2';
import {
  createTournament,
  getMatchSetupForCurrentRound,
  recordPlayerMatchAndAdvance,
} from './tournament.js?v=20261226_planball_v2';

const PEER_PREFIX = 'ppsoccer-v1-';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
];

function randomRoomCode() {
  let out = '';
  for (let i = 0; i < 4; i++) {
    out += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return out;
}

export class PeerMultiplayer {
  constructor(handlers = {}) {
    this.handlers = handlers; // { onStatus, onMessage, onPing }
    this.peer = null;
    this.isHost = false;
    this.clientId = null;
    this.myName = 'Striker';
    this.myUid = null;
    this.myAppearance = { ...DEFAULT_APPEARANCE };
    this.roomCode = null;

    // Host-only state
    this.teamSize = 3;
    this.arena = DEFAULT_ARENA;
    this.teamKits = { ...DEFAULT_TEAM_KITS };
    this.kitVotes = {}; // authoritative { [peerId]: { peerId, team, kitId, name } }
    this.kitVoteTimer = null;
    this.kitVoteFinalizeTimer = null;
    this.kitVoteInterval = null;
    this.kitVoteDeadline = 0;
    this.wasKicked = false;
    this.roomMode = 'normal'; // 'normal' | 'tournament'
    this.tournamentConfig = null;
    this.tournament = null;
    this.tournamentMatchHandled = false;
    this.fillBots = true;
    this.lobbyState = 'lobby';
    this.slots = {};
    this.guests = new Map(); // cid -> { rel, fast, name, lastPlanKey }
    this.hostSim = null;
    this.tickHandle = null;
    this.lastTickTime = 0;
    this.tickCounter = 0;

    // Guest-only state
    this.relConn = null;
    this.fastConn = null;
    this.connectTimer = null;
    this.pingTimer = null;
    this.lastPingMs = null;

    // Client throttling & change detection (leading + trailing so final strike point always syncs!)
    this.lastPlanSendTime = 0;
    this.lastPlanKey = '';
    this.pendingPlan = null;
    this.pendingPlanKey = '';
    this.pendingPlanTimer = null;
    this.lastGkSendTime = 0;
  }

  _emit(msg) {
    this.handlers.onMessage?.(msg);
  }

  _status(text) {
    this.handlers.onStatus?.(text);
  }

  _sendRel(conn, payload) {
    if (conn && conn.open) {
      try {
        conn.send(payload);
      } catch {}
    }
  }

  _sendFast(guestOrConn, payload, fallbackRel = null) {
    // Host passes guest entry { rel, fast }; Guest passes null to send to host
    if (guestOrConn && typeof guestOrConn === 'object' && 'rel' in guestOrConn) {
      if (guestOrConn.fast && guestOrConn.fast.open) {
        try {
          guestOrConn.fast.send(payload);
          return;
        } catch {}
      }
      if (guestOrConn.rel && guestOrConn.rel.open) {
        try {
          guestOrConn.rel.send(payload);
        } catch {}
      }
      return;
    }
    const fast = this.fastConn;
    const rel = fallbackRel || this.relConn;
    if (fast && fast.open) {
      try {
        fast.send(payload);
        return;
      } catch {}
    }
    if (rel && rel.open) {
      try {
        rel.send(payload);
      } catch {}
    }
  }

  _stopKitVoteTimers() {
    if (this.kitVoteTimer) {
      clearTimeout(this.kitVoteTimer);
      this.kitVoteTimer = null;
    }
    if (this.kitVoteFinalizeTimer) {
      clearTimeout(this.kitVoteFinalizeTimer);
      this.kitVoteFinalizeTimer = null;
    }
    if (this.kitVoteInterval) {
      clearInterval(this.kitVoteInterval);
      this.kitVoteInterval = null;
    }
  }

  _cleanupPeer() {
    this._stopHostLoop();
    this._stopPingLoop();
    this._stopKitVoteTimers();
    if (this.connectTimer) {
      clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
    if (this.fastConn) {
      try {
        this.fastConn.close();
      } catch {}
      this.fastConn = null;
    }
    if (this.relConn) {
      try {
        this.relConn.close();
      } catch {}
      this.relConn = null;
    }
    for (const g of this.guests.values()) {
      try {
        g.fast?.close();
      } catch {}
      try {
        g.rel?.close();
      } catch {}
    }
    this.guests.clear();
    this.slots = {};
    this.hostSim = null;
    this.lobbyState = 'lobby';
    this.isHost = false;
    this.roomCode = null;
    this.roomMode = 'normal';
    this.tournamentConfig = null;
    this.tournament = null;
    this.tournamentMatchHandled = false;
    if (this.pendingPlanTimer) {
      clearTimeout(this.pendingPlanTimer);
      this.pendingPlanTimer = null;
    }
    this.pendingPlan = null;
    this.lastPlanKey = '';
    this.lastPingMs = null;
    this.handlers.onPing?.(null);
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {}
      this.peer = null;
    }
  }

  kickGuest(cid) {
    if (!this.isHost || !cid || cid === 'host') return false;
    const g = this.guests.get(cid);
    if (!g) return false;
    this._sendRel(g.rel, { type: 'kick', message: 'Odadan çıkarıldınız.' });
    this.guests.delete(cid);
    for (const sid of Object.keys(this.slots)) {
      if (this.slots[sid].clientId === cid) delete this.slots[sid];
    }
    delete this.kitVotes[cid];
    if (this.hostSim) {
      this.hostSim.releaseClientToBot(cid);
    }
    setTimeout(() => {
      try {
        g.fast?.close();
      } catch {}
      try {
        g.rel?.close();
      } catch {}
    }, 120);
    if (this.lobbyState === 'lobby') {
      this._broadcastLobby();
    }
    return true;
  }

  returnToLobby() {
    if (!this.isHost) return;
    this._stopHostLoop();
    this._stopKitVoteTimers();
    this.hostSim = null;
    this.lobbyState = 'lobby';
    this.lastTurnStartPkt = null;
    this.kitVotes = {};
    const msg = { type: 'return_to_lobby', lobby: this._buildLobbyState() };
    this._emit(msg);
    for (const g of this.guests.values()) {
      this._sendRel(g.rel, msg);
    }
  }

  leaveRoom() {
    if (!this.isHost && this.relConn && this.relConn.open) {
      this._sendRel(this.relConn, { type: 'leave' });
    }
    this._cleanupPeer();
    this._emit({ type: 'room_left' });
  }

  // ==================== HOST ROOM ====================
  async createRoom(name, teamSize = 3, arena = DEFAULT_ARENA, meta = {}) {
    if (typeof window.Peer !== 'function') {
      this._emit({ type: 'error', message: 'PeerJS failed to load. Refresh and try again.' });
      return;
    }
    this._cleanupPeer();
    this.isHost = true;
    this.clientId = 'host';
    this.myName = (name || 'Host').trim().slice(0, 16) || 'Host';
    this.myUid = meta.uid || null;
    this.myAppearance = sanitizeAppearance(meta.appearance);
    this.teamSize = clamp(Math.round(Number(teamSize) || 3), 2, 5);
    this.arena = sanitizeArenaId(arena);
    this.teamKits = { ...DEFAULT_TEAM_KITS };
    this.roomMode = meta.roomMode === 'tournament' ? 'tournament' : 'normal';
    this.tournamentConfig = this.roomMode === 'tournament' ? { ...(meta.tournamentConfig || {}) } : null;
    this.tournament = null;
    this.tournamentMatchHandled = false;
    this.fillBots = true;
    this.lobbyState = 'lobby';
    this._status('Creating room…');

    let opened = false;
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = randomRoomCode();
      try {
        await this._openHostPeer(code);
        this.roomCode = code;
        opened = true;
        break;
      } catch (err) {
        if (err && err.type === 'unavailable-id') continue;
        this._cleanupPeer();
        this._emit({
          type: 'error',
          message: err?.message || 'Could not reach PeerJS signaling server.',
        });
        return;
      }
    }

    if (!opened) {
      this._cleanupPeer();
      this._emit({ type: 'error', message: 'Could not allocate a unique room code. Try again.' });
      return;
    }

    this.slots = {};
    this._assignFirstOpenSlot('host', this.myName, { uid: this.myUid, appearance: this.myAppearance });
    this._status('Host ready');
    this._emit({
      type: 'room_joined',
      clientId: 'host',
      isHost: true,
      lobby: this._buildLobbyState(),
    });
  }

  _openHostPeer(code) {
    return new Promise((resolve, reject) => {
      const peer = new window.Peer(PEER_PREFIX + code, {
        debug: 0,
        config: { iceServers: ICE_SERVERS },
      });
      this.peer = peer;

      const onOpen = () => {
        peer.off('error', onInitError);
        peer.on('connection', (conn) => this._handleIncomingChannel(conn));
        peer.on('error', (err) => {
          this._emit({ type: 'error', message: `Connection notice: ${err.type || err.message}` });
        });
        resolve();
      };
      const onInitError = (err) => {
        peer.off('open', onOpen);
        try {
          peer.destroy();
        } catch {}
        this.peer = null;
        reject(err);
      };

      peer.once('open', onOpen);
      peer.once('error', onInitError);
    });
  }

  _handleIncomingChannel(conn) {
    const cid = conn.peer || `guest-${Math.random().toString(36).slice(2, 8)}`;
    const isFast = conn.label === 'fast';

    const getOrCreateGuest = () => {
      let g = this.guests.get(cid);
      if (!g) {
        g = { rel: null, fast: null, name: `Friend-${this.guests.size + 1}`, joined: false };
        this.guests.set(cid, g);
      }
      return g;
    };

    conn.on('open', () => {
      const g = getOrCreateGuest();
      if (isFast) {
        g.fast = conn;
      } else {
        g.rel = conn;
        if (!g.joined) {
          if (this.lobbyState !== 'lobby') {
            this._sendRel(conn, { type: 'error', message: 'Match already in progress.' });
            setTimeout(() => {
              try {
                conn.close();
              } catch {}
            }, 250);
            this.guests.delete(cid);
            return;
          }
          const activeCount = Array.from(this.guests.values()).filter((x) => x.joined).length;
          if (activeCount + 1 >= this.teamSize * 2) {
            this._sendRel(conn, { type: 'error', message: 'Room is full.' });
            setTimeout(() => {
              try {
                conn.close();
              } catch {}
            }, 250);
            this.guests.delete(cid);
            return;
          }
          g.joined = true;
          this._assignFirstOpenSlot(cid, g.name, { uid: g.uid || null, appearance: g.appearance || DEFAULT_APPEARANCE });
          this._sendRel(conn, {
            type: 'room_joined',
            clientId: cid,
            isHost: false,
            lobby: this._buildLobbyState(),
          });
          this._broadcastLobby();
        }
      }
    });

    conn.on('data', (msg) => {
      if (!msg || typeof msg !== 'object') return;
      this._handleHostMessage(cid, msg);
    });

    const handleDisconnect = () => {
      const g = this.guests.get(cid);
      if (!g) return;
      if (isFast) {
        g.fast = null;
        return; // Losing fast channel alone falls back cleanly to rel
      }
      try {
        g.fast?.close();
      } catch {}
      this.guests.delete(cid);
      for (const sid of Object.keys(this.slots)) {
        if (this.slots[sid].clientId === cid) delete this.slots[sid];
      }
      if (this.hostSim) {
        this.hostSim.releaseClientToBot(cid);
      }
      if (this.lobbyState === 'lobby') {
        this._broadcastLobby();
      }
    };

    conn.on('close', handleDisconnect);
    conn.on('error', handleDisconnect);
  }

  _handleHostMessage(cid, msg) {
    const g = this.guests.get(cid);
    if (msg.type === 'ping') {
      if (g) this._sendFast(g, { type: 'pong', ts: msg.ts });
      return;
    }

    if (msg.type === 'hello' || msg.type === 'set_name' || msg.type === 'profile_meta') {
      const clean = msg.name !== undefined
        ? String(msg.name || '').trim().slice(0, 16) || (g ? g.name : 'Friend')
        : (g ? g.name : 'Friend');
      const app = msg.appearance ? sanitizeAppearance(msg.appearance) : (g ? g.appearance : DEFAULT_APPEARANCE);
      const uid = msg.uid !== undefined ? (msg.uid || null) : (g ? g.uid : null);
      if (g) {
        g.name = clean;
        g.appearance = app;
        g.uid = uid;
      }
      const slot = this._findClientSlot(cid);
      if (slot) {
        slot.info.name = clean;
        slot.info.appearance = app;
        slot.info.uid = uid;
      }
      if (this.lobbyState === 'lobby') this._broadcastLobby();
    } else if (msg.type === 'kit_vote') {
      if (this.lobbyState === 'kit_voting') {
        this._recordKitVoteForClient(cid, msg.kitId);
      }
    } else if (msg.type === 'pick_slot') {
      if (this._pickSlotForClient(cid, msg.team, msg.role, msg.slotIndex)) {
        this._broadcastLobby();
      }
    } else if (msg.type === 'plan_preview') {
      if (this.hostSim && this.hostSim.phase === 'plan') {
        const p = this.hostSim.getPlayerByClient(cid);
        if (p) {
          const decoded = msg.p
            ? {
                action: msg.p[0],
                p2: { x: msg.p[1], z: msg.p[2] },
                hitX: msg.p[3] || 0,
                hitY: msg.p[4] || 0,
              }
            : null;
          const sanitized = this.hostSim.setPlayerPlan(p.id, decoded);
          // Relay live teammate arrow ONLY to same-team guests (strict fog-of-war!)
          this._relayTeamPlan(p.team, p.id, sanitized);
        }
      }
    } else if (msg.type === 'set_ready') {
      if (this.hostSim) {
        const p = this.hostSim.getPlayerByClient(cid);
        if (p) {
          const wasPhase = this.hostSim.phase;
          const allOtherHumanReady = this.hostSim.players.every((pl) => {
            if (pl.isBot || pl.id === p.id) return true;
            const mustPlan = pl.role === 'outfield' || (pl.role === 'gk' && this.hostSim.ball.ownerId === pl.id);
            return !mustPlan || pl.ready;
          });
          if (wasPhase === 'plan' && msg.ready && allOtherHumanReady) {
            this.hostSim._computeAllBotPlans();
            this.hostSim.aiPlannedThisTurn = true;
            this.lastTurnStartPkt = this.hostSim.exportTurnStartPacket();
          }
          this.hostSim.setPlayerReady(p.id, Boolean(msg.ready));
          this._broadcastReadyState(p.id, Boolean(msg.ready));
          if (wasPhase === 'plan' && this.hostSim.phase === 'push') {
            this._broadcastTurnStart(this.hostSim.consumeEvents());
          }
        }
      }
    } else if (msg.type === 'gk_fast') {
      if (this.hostSim) {
        const p = this.hostSim.getPlayerByClient(cid);
        if (p && p.role === 'gk') {
          this.hostSim.setGoalkeeperInput(p.id, {
            dir: msg.d,
            targetZ: msg.tz,
            dive: Boolean(msg.dv),
            diveDir: msg.dd,
            wantJump: Boolean(msg.jp),
          });
        }
      }
    } else if (msg.type === 'leave') {
      if (g) {
        try {
          g.rel?.close();
        } catch {}
      }
    }
  }

  _relayTeamPlan(team, playerId, plan) {
    const compact = plan
      ? [plan.action, round2(plan.p2.x), round2(plan.p2.z), round2(plan.hitX || 0), round2(plan.hitY || 0)]
      : null;
    const pkt = { type: 'teammate_plan', id: playerId, p: compact };
    for (const [cid, g] of this.guests.entries()) {
      const slot = this._findClientSlot(cid);
      if (slot && slot.info.team === team) {
        this._sendFast(g, pkt);
      }
    }
  }

  _broadcastReadyState(playerId, ready) {
    const pkt = { type: 'player_ready', id: playerId, r: ready ? 1 : 0 };
    for (const g of this.guests.values()) {
      this._sendRel(g.rel, pkt);
    }
  }

  _broadcastAiPlans() {
    if (!this.hostSim) return;
    const bluePlans = [];
    const redPlans = [];
    for (const p of this.hostSim.players) {
      if (!p.plan || !p.isBot) continue;
      const entry = [
        p.id,
        p.plan.action,
        round2(p.plan.p2.x),
        round2(p.plan.p2.z),
        round2(p.plan.hitX || 0),
        round2(p.plan.hitY || 0),
      ];
      if (p.team === 'blue') bluePlans.push(entry);
      else redPlans.push(entry);
    }
    for (const [cid, g] of this.guests.entries()) {
      const slot = this._findClientSlot(cid);
      const list = slot && slot.info.team === 'red' ? redPlans : bluePlans;
      this._sendFast(g, { type: 'team_plans_batch', list });
    }
  }

  _validSlotIds() {
    const ids = [];
    const teams = this.roomMode === 'tournament' ? ['blue'] : ['blue', 'red'];
    for (const team of teams) {
      ids.push(`${team}_gk`);
      for (let i = 1; i < this.teamSize; i++) {
        ids.push(`${team}_${i}`);
      }
    }
    return ids;
  }

  _assignFirstOpenSlot(cid, name, meta = {}) {
    const preferred = [];
    for (let i = 1; i < this.teamSize; i++) {
      preferred.push(`blue_${i}`);
      if (this.roomMode !== 'tournament') preferred.push(`red_${i}`);
    }
    preferred.push('blue_gk');
    if (this.roomMode !== 'tournament') preferred.push('red_gk');
    for (const sid of preferred) {
      if (!this.slots[sid]) {
        const team = sid.startsWith('blue') ? 'blue' : 'red';
        const role = sid.endsWith('_gk') ? 'gk' : 'outfield';
        this.slots[sid] = {
          clientId: cid,
          name,
          team,
          role,
          uid: meta.uid || null,
          appearance: sanitizeAppearance(meta.appearance),
        };
        return sid;
      }
    }
    return null;
  }

  _findClientSlot(cid) {
    for (const [sid, info] of Object.entries(this.slots)) {
      if (info.clientId === cid) return { sid, info };
    }
    return null;
  }

  _pickSlotForClient(cid, team, role, slotIndex) {
    if (this.lobbyState !== 'lobby') return false;
    if (this.roomMode === 'tournament' && team !== 'blue') return false;
    if (team !== 'blue' && team !== 'red') return false;
    if (role !== 'gk' && role !== 'outfield') return false;
    const idx = clamp(Math.round(Number(slotIndex) || 1), 1, this.teamSize - 1);
    const sid = role === 'gk' ? `${team}_gk` : `${team}_${idx}`;
    if (!this._validSlotIds().includes(sid)) return false;
    const occ = this.slots[sid];
    if (occ && occ.clientId !== cid) return false;

    const existing = this._findClientSlot(cid);
    const g = this.guests.get(cid);
    const name = existing ? existing.info.name : cid === 'host' ? this.myName : g ? g.name : 'Friend';
    const uid = existing ? existing.info.uid : cid === 'host' ? this.myUid : g ? g.uid : null;
    const appearance = existing
      ? existing.info.appearance
      : cid === 'host'
        ? this.myAppearance
        : sanitizeAppearance(g ? g.appearance : DEFAULT_APPEARANCE);
    if (existing) delete this.slots[existing.sid];
    this.slots[sid] = { clientId: cid, name, team, role, uid, appearance };
    return true;
  }

  _pruneSlotsForSize() {
    const valid = new Set(this._validSlotIds());
    const displaced = [];
    for (const sid of Object.keys(this.slots)) {
      if (!valid.has(sid)) {
        displaced.push(this.slots[sid]);
        delete this.slots[sid];
      }
    }
    for (const d of displaced) {
      this._assignFirstOpenSlot(d.clientId, d.name, { uid: d.uid, appearance: d.appearance });
    }
  }

  _buildLobbyState() {
    const slotsList = this._validSlotIds().map((sid) => {
      const team = sid.startsWith('blue') ? 'blue' : 'red';
      const role = sid.endsWith('_gk') ? 'gk' : 'outfield';
      const slotIndex = role === 'gk' ? 0 : Number(sid.split('_')[1]);
      const occ = this.slots[sid] || null;
      return {
        slotId: sid,
        team,
        role,
        slotIndex,
        clientId: occ ? occ.clientId : null,
        name: occ ? occ.name : null,
        uid: occ ? occ.uid || null : null,
        appearance: occ ? sanitizeAppearance(occ.appearance) : null,
        isHost: Boolean(occ && occ.clientId === 'host'),
      };
    });

    const activeGuests = Array.from(this.guests.values()).filter((g) => g.joined).length;
    return {
      code: this.roomCode,
      hostId: 'host',
      teamSize: this.teamSize,
      arena: this.arena,
      fillBots: this.fillBots,
      state: this.lobbyState,
      roomMode: this.roomMode,
      tournamentConfig: this.tournamentConfig,
      slots: slotsList,
      playerCount: 1 + activeGuests,
    };
  }

  _broadcastLobby() {
    const payload = { type: 'lobby_state', lobby: this._buildLobbyState() };
    this._emit(payload);
    for (const g of this.guests.values()) {
      this._sendRel(g.rel, payload);
    }
  }

  _broadcastTurnStart(events = []) {
    if (!this.hostSim) return;
    // NOTE: Before calling _startPushPhase, plans were locked. Here we pass exported pre-push pkt.
    const pkt = this.lastTurnStartPkt;
    if (pkt) {
      const msg = { type: 'turn_start', pkt, events };
      for (const g of this.guests.values()) {
        this._sendRel(g.rel, msg);
      }
    }
    if (events.length > 0) {
      this._emit({ type: 'host_events', events });
    }
  }

  _broadcastPhaseSync(events = []) {
    if (!this.hostSim) return;
    const sync = this.hostSim.exportPhaseSync(events);
    const msg = { type: 'phase_sync', sync };
    for (const g of this.guests.values()) {
      this._sendRel(g.rel, msg);
    }
    if (events.length > 0) {
      this._emit({ type: 'host_events', events });
    }
  }

  _startHostLoop() {
    this._stopHostLoop();
    this.lastTickTime = performance.now();
    this.tickCounter = 0;
    this.hostAiSentTurn = -1;

    this.tickHandle = setInterval(() => {
      if (!this.hostSim || this.lobbyState !== 'playing') return;
      const now = performance.now();
      const dt = Math.min(0.05, (now - this.lastTickTime) / 1000);
      this.lastTickTime = now;
      this.tickCounter += 1;

      const prevPhase = this.hostSim.phase;
      // Save exact locked plans right before automatic PLAN -> PUSH transition!
      if (prevPhase === 'plan' && this.hostSim.phaseTimer - dt <= 0.01) {
        this.hostSim._computeAllBotPlans();
        this.hostSim.aiPlannedThisTurn = true;
        this.lastTurnStartPkt = this.hostSim.exportTurnStartPacket();
      }

      this.hostSim.step(dt);
      const events = this.hostSim.consumeEvents();
      const curPhase = this.hostSim.phase;

      // Once AI bots plan during PLAN, share ONLY same-team AI arrows once reliably
      if (
        curPhase === 'plan' &&
        this.hostSim.aiPlannedThisTurn &&
        this.hostAiSentTurn !== this.hostSim.turnNumber
      ) {
        this.hostAiSentTurn = this.hostSim.turnNumber;
        this._broadcastAiPlans();
      }

      if (prevPhase !== curPhase) {
        if (curPhase === 'push') {
          this._broadcastTurnStart(events);
        } else {
          this._broadcastPhaseSync(events);
        }
        if (
          this.roomMode === 'tournament' &&
          this.tournament &&
          curPhase === 'match_end' &&
          !this.tournamentMatchHandled
        ) {
          this.tournamentMatchHandled = true;
          const outcome = recordPlayerMatchAndAdvance(this.tournament, {
            playerScore: this.hostSim.score.blue,
            oppScore: this.hostSim.score.red,
            goldenGoal: Boolean(this.hostSim.goldenGoalWon),
          });
          const tMsg = {
            type: 'tournament_match_result',
            tournament: this.tournament,
            outcome,
          };
          this._emit(tMsg);
          for (const g of this.guests.values()) {
            this._sendRel(g.rel, tMsg);
          }
        }
      } else if (events.length > 0) {
        // Forward crisp instant SFX/VFX events during execution (kicks, bumps, saves, posts!)
        this._emit({ type: 'host_events', events });
        const evMsg = { type: 'ev', events };
        for (const g of this.guests.values()) {
          this._sendFast(g, evMsg);
        }
      }

      // Send ultra-compact 15 Hz unreliable correction packet (every 2 ticks @ 30 Hz)!
      if (this.tickCounter % 2 === 0) {
        const corrMsg = { type: 'corr', c: this.hostSim.exportFastCorrection() };
        for (const g of this.guests.values()) {
          this._sendFast(g, corrMsg);
        }
      }
    }, 33);
  }

  _stopHostLoop() {
    if (this.tickHandle) {
      clearInterval(this.tickHandle);
      this.tickHandle = null;
    }
  }

  // ==================== GUEST JOIN (DUAL CHANNEL) ====================
  joinRoom(rawCode, name, meta = {}) {
    if (typeof window.Peer !== 'function') {
      this._emit({ type: 'error', message: 'PeerJS failed to load. Refresh and try again.' });
      return;
    }
    const code = String(rawCode || '').trim().toUpperCase();
    if (code.length !== 4) {
      this._emit({ type: 'error', message: 'Please enter a valid 4-character room code.' });
      return;
    }

    this._cleanupPeer();
    this.isHost = false;
    this.roomCode = code;
    this.myName = (name || 'Friend').trim().slice(0, 16) || 'Friend';
    this.myUid = meta.uid || null;
    this.myAppearance = sanitizeAppearance(meta.appearance);
    this._status(`Connecting to room ${code}…`);

    const peer = new window.Peer({
      debug: 0,
      config: { iceServers: ICE_SERVERS },
    });
    this.peer = peer;

    this.connectTimer = setTimeout(() => {
      if (!this.relConn || !this.relConn.open) {
        this._cleanupPeer();
        this._emit({
          type: 'error',
          message: `Could not connect to room "${code}". Check that the host's tab is open.`,
        });
      }
    }, 12000);

    peer.on('open', () => {
      const hostPeerId = PEER_PREFIX + code;
      // Channel 1: Reliable ordered for critical events (lobby, turn_start, phase_sync, ready)
      const rel = peer.connect(hostPeerId, { label: 'rel', reliable: true });
      // Channel 2: Unreliable unordered for real-time streams (previews, GK rail, 15 Hz corrections, ping)
      const fast = peer.connect(hostPeerId, { label: 'fast', reliable: false });
      this.relConn = rel;
      this.fastConn = fast;

      const onData = (msg) => {
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'pong') {
          const rtt = Math.max(1, Math.round(performance.now() - msg.ts));
          this.lastPingMs = rtt;
          this.handlers.onPing?.(rtt);
          return;
        }
        if (msg.type === 'room_joined') {
          this.clientId = msg.clientId;
        }
        if (msg.type === 'kick') {
          this.wasKicked = true;
          const kickMsg = msg.message || 'Odadan çıkarıldınız.';
          this._cleanupPeer();
          this._emit({ type: 'kicked', message: kickMsg });
          return;
        }
        this._emit(msg);
      };

      rel.on('open', () => {
        if (this.connectTimer) {
          clearTimeout(this.connectTimer);
          this.connectTimer = null;
        }
        this._status('Connected!');
        this._sendRel(rel, {
          type: 'hello',
          name: this.myName,
          uid: this.myUid,
          appearance: this.myAppearance,
        });
        this._startPingLoop();
      });

      rel.on('data', onData);
      fast.on('data', onData);

      rel.on('close', () => {
        if (this.wasKicked) {
          this.wasKicked = false;
          return;
        }
        this._cleanupPeer();
        this._emit({ type: 'error', message: 'Host disconnected from the room.' });
        this._emit({ type: 'room_left' });
      });

      rel.on('error', () => {
        this._cleanupPeer();
        this._emit({ type: 'error', message: `Connection error with room "${code}".` });
      });
    });

    peer.on('error', (err) => {
      if (this.connectTimer) {
        clearTimeout(this.connectTimer);
        this.connectTimer = null;
      }
      this._cleanupPeer();
      const friendly =
        err && err.type === 'peer-unavailable'
          ? `Room "${code}" not found. Ask the host to verify the code.`
          : `WebRTC error: ${err?.type || err?.message || 'Connection failed'}`;
      this._emit({ type: 'error', message: friendly });
    });
  }

  _startPingLoop() {
    this._stopPingLoop();
    const sendPing = () => {
      if (!this.isHost) {
        this._sendFast(null, { type: 'ping', ts: performance.now() });
      }
    };
    sendPing();
    this.pingTimer = setInterval(sendPing, 2000);
  }

  _stopPingLoop() {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  // ==================== UNIFIED ACTIONS (HOST OR GUEST) ====================
  setName(name) {
    const clean = String(name || '').trim().slice(0, 16) || 'Striker';
    this.myName = clean;
    if (this.isHost) {
      const slot = this._findClientSlot('host');
      if (slot) slot.info.name = clean;
      if (this.lobbyState === 'lobby') this._broadcastLobby();
    } else {
      this._sendRel(this.relConn, { type: 'set_name', name: clean });
    }
  }

  setProfileMeta({ name, uid, appearance } = {}) {
    if (name !== undefined) this.myName = String(name || '').trim().slice(0, 16) || this.myName;
    if (uid !== undefined) this.myUid = uid || null;
    if (appearance !== undefined) this.myAppearance = sanitizeAppearance(appearance);
    if (this.isHost) {
      const slot = this._findClientSlot('host');
      if (slot) {
        slot.info.name = this.myName;
        slot.info.uid = this.myUid;
        slot.info.appearance = this.myAppearance;
      }
      if (this.lobbyState === 'lobby') this._broadcastLobby();
    } else if (this.relConn && this.relConn.open) {
      this._sendRel(this.relConn, {
        type: 'profile_meta',
        name: this.myName,
        uid: this.myUid,
        appearance: this.myAppearance,
      });
    }
  }

  setLobbyConfig(config) {
    if (!this.isHost || this.lobbyState !== 'lobby') return;
    if (config.teamSize !== undefined) {
      this.teamSize = clamp(Math.round(Number(config.teamSize) || 3), 2, 5);
      this._pruneSlotsForSize();
    }
    if (config.arena !== undefined) {
      this.arena = sanitizeArenaId(config.arena);
    }
    if (config.fillBots !== undefined) {
      this.fillBots = Boolean(config.fillBots);
    }
    this._broadcastLobby();
  }

  setTournamentConfig(cfg) {
    if (!this.isHost || this.roomMode !== 'tournament') return;
    this.tournamentConfig = { ...(this.tournamentConfig || {}), ...(cfg || {}) };
    if (cfg.teamSize !== undefined) {
      this.teamSize = clamp(Math.round(Number(cfg.teamSize) || 3), 2, 5);
      this._pruneSlotsForSize();
    }
    this._broadcastLobby();
  }

  startTournament() {
    if (!this.isHost || this.roomMode !== 'tournament') return;
    const cfg = this.tournamentConfig || {};
    this.tournament = createTournament({
      teamName: cfg.teamName || this.myName || 'FC Striker',
      kitId: cfg.kitId || 'turquoise_gold',
      teamSize: this.teamSize,
      arenaMode: cfg.arenaMode || 'random',
      rulesMode: cfg.rulesMode || 'normal',
      isCoop: true,
    });
    this.tournamentMatchHandled = false;
    this.lobbyState = 'tournament_bracket';
    const msg = { type: 'tournament_state', tournament: this.tournament, isHost: true };
    this._emit(msg);
    for (const g of this.guests.values()) {
      this._sendRel(g.rel, { type: 'tournament_state', tournament: this.tournament, isHost: false });
    }
  }

  startTournamentMatch() {
    if (!this.isHost || !this.tournament || this.tournament.status !== 'active') return;
    const setup = getMatchSetupForCurrentRound(this.tournament);
    if (!setup) return;
    this._stopHostLoop();
    this.tournamentMatchHandled = false;
    this.teamKits = { ...setup.teamKits };
    this.arena = setup.arena;
    this.lobbyState = 'playing';
    this.lastTurnStartPkt = null;
    this.hostAiSentTurn = -1;

    this.hostSim = new MatchSimulation({
      teamSize: this.teamSize,
      arena: setup.arena,
      realisticRules: Boolean(setup.realisticRules),
      teamKits: { ...setup.teamKits },
      slotAssignments: this.slots,
      isKnockout: true,
      aiDifficulty: setup.aiDifficulty,
      blueTeamName: setup.playerTeam.name,
      redTeamName: setup.opponentTeam.name,
    });

    const initSync = this.hostSim.exportPhaseSync(this.hostSim.consumeEvents());
    const hostSlot = this._findClientSlot('host');
    this._emit({
      type: 'match_started',
      playerId: hostSlot ? hostSlot.sid : null,
      team: 'blue',
      teamSize: this.teamSize,
      arena: setup.arena,
      realisticRules: Boolean(setup.realisticRules),
      teamKits: { ...setup.teamKits },
      isTournament: true,
      isKnockout: true,
      roundIndex: setup.roundIndex,
      roundKey: setup.roundKey,
      blueTeamName: setup.playerTeam.name,
      redTeamName: setup.opponentTeam.name,
      code: this.roomCode,
      slots: this.slots,
      isHost: true,
      sync: initSync,
    });

    for (const [cid, g] of this.guests.entries()) {
      const gSlot = this._findClientSlot(cid);
      this._sendRel(g.rel, {
        type: 'match_started',
        playerId: gSlot ? gSlot.sid : null,
        team: 'blue',
        teamSize: this.teamSize,
        arena: setup.arena,
        realisticRules: Boolean(setup.realisticRules),
        teamKits: { ...setup.teamKits },
        isTournament: true,
        isKnockout: true,
        roundIndex: setup.roundIndex,
        roundKey: setup.roundKey,
        blueTeamName: setup.playerTeam.name,
        redTeamName: setup.opponentTeam.name,
        code: this.roomCode,
        slots: this.slots,
        isHost: false,
        sync: initSync,
      });
    }

    this._startHostLoop();
  }

  openTournamentBracket() {
    if (!this.isHost || !this.tournament) return;
    this._stopHostLoop();
    this.hostSim = null;
    this.lobbyState = 'tournament_bracket';
    const msg = { type: 'tournament_state', tournament: this.tournament, isHost: true };
    this._emit(msg);
    for (const g of this.guests.values()) {
      this._sendRel(g.rel, { type: 'tournament_state', tournament: this.tournament, isHost: false });
    }
  }

  pickSlot(team, role, slotIndex = 1) {
    if (this.isHost) {
      if (this._pickSlotForClient('host', team, role, slotIndex)) {
        this._broadcastLobby();
      }
    } else {
      this._sendRel(this.relConn, { type: 'pick_slot', team, role, slotIndex });
    }
  }

  _countTeamVotes() {
    const counts = { blue: {}, red: {} };
    for (const id of KIT_ORDER) {
      counts.blue[id] = 0;
      counts.red[id] = 0;
    }
    for (const entry of Object.values(this.kitVotes || {})) {
      if (!entry || !counts[entry.team]) continue;
      if (counts[entry.team][entry.kitId] !== undefined) {
        counts[entry.team][entry.kitId] += 1;
      }
    }
    return counts;
  }

  _recordKitVoteForClient(cid, kitId) {
    const slot = this._findClientSlot(cid);
    if (!slot) return;
    const safeKit = sanitizeKitId(kitId, DEFAULT_TEAM_KITS[slot.info.team]);
    this.kitVotes[cid] = {
      peerId: cid,
      team: slot.info.team,
      kitId: safeKit,
      name: slot.info.name || (cid === 'host' ? this.myName : 'Oyuncu'),
    };
    const counts = this._countTeamVotes();
    const votesCopy = {};
    for (const [k, v] of Object.entries(this.kitVotes)) {
      votesCopy[k] = { ...v };
    }
    const msg = { type: 'kit_votes_sync', votes: votesCopy, counts };
    this._emit(msg);
    for (const g of this.guests.values()) {
      this._sendRel(g.rel, msg);
    }

    // Finish gracefully 650ms after every connected human slot has voted so everyone sees the final vote
    const allHumanCids = Object.values(this.slots).map((s) => s.clientId).filter(Boolean);
    const allVoted = allHumanCids.every((id) => Boolean(this.kitVotes[id]));
    if (allVoted && allHumanCids.length > 0 && !this.kitVoteFinalizeTimer) {
      this.kitVoteFinalizeTimer = setTimeout(() => {
        this._finalizeKitVoting();
      }, 650);
    }
  }

  castKitVote(kitId) {
    const safeKit = sanitizeKitId(kitId);
    if (this.isHost) {
      if (this.lobbyState === 'kit_voting') {
        this._recordKitVoteForClient('host', safeKit);
      }
    } else {
      this._sendRel(this.relConn, { type: 'kit_vote', kitId: safeKit });
    }
  }

  _finalizeKitVoting() {
    if (!this.isHost || this.lobbyState !== 'kit_voting') return;
    this._stopKitVoteTimers();
    const blueVotes = {};
    const redVotes = {};
    for (const entry of Object.values(this.kitVotes || {})) {
      if (!entry) continue;
      if (entry.team === 'blue') blueVotes[entry.peerId] = entry.kitId;
      else if (entry.team === 'red') redVotes[entry.peerId] = entry.kitId;
    }
    this.teamKits = resolveTeamKits(blueVotes, redVotes);

    // Broadcast authoritative resolved kit selection before match_started
    const resultMsg = {
      type: 'kit_vote_result',
      teamAKit: this.teamKits.blue,
      teamBKit: this.teamKits.red,
      teamKits: { ...this.teamKits },
    };
    this._emit(resultMsg);
    for (const g of this.guests.values()) {
      this._sendRel(g.rel, resultMsg);
    }

    this.lobbyState = 'playing';
    this.lastTurnStartPkt = null;
    this.hostAiSentTurn = -1;
    this.hostSim = new MatchSimulation({
      teamSize: this.teamSize,
      arena: this.arena,
      teamKits: { ...this.teamKits },
      slotAssignments: this.slots,
    });

    const initSync = this.hostSim.exportPhaseSync(this.hostSim.consumeEvents());
    const hostSlot = this._findClientSlot('host');
    this._emit({
      type: 'match_started',
      playerId: hostSlot ? hostSlot.sid : null,
      team: hostSlot ? hostSlot.info.team : 'blue',
      teamSize: this.teamSize,
      arena: this.arena,
      teamKits: { ...this.teamKits },
      code: this.roomCode,
      slots: this.slots,
      isHost: true,
      sync: initSync,
    });

    for (const [cid, g] of this.guests.entries()) {
      const gSlot = this._findClientSlot(cid);
      this._sendRel(g.rel, {
        type: 'match_started',
        playerId: gSlot ? gSlot.sid : null,
        team: gSlot ? gSlot.info.team : 'blue',
        teamSize: this.teamSize,
        arena: this.arena,
        teamKits: { ...this.teamKits },
        code: this.roomCode,
        slots: this.slots,
        isHost: false,
        sync: initSync,
      });
    }

    this._startHostLoop();
  }

  startMatch() {
    if (!this.isHost) return;
    const humanCount = Object.keys(this.slots).length;
    if (!this.fillBots && humanCount < this.teamSize * 2) {
      this._emit({
        type: 'error',
        message: 'Enable "AI Bot Fill" or wait for all slots to be filled.',
      });
      return;
    }

    // Open 8-second "Soyunma Odası — Forma Oylaması" before kickoff!
    this._stopKitVoteTimers();
    this.lobbyState = 'kit_voting';
    this.kitVotes = {};
    this.kitVoteDeadline = Date.now() + 8000;
    const counts = this._countTeamVotes();
    const hostSlot = this._findClientSlot('host');

    this._emit({
      type: 'kit_voting_start',
      duration: 8,
      votes: {},
      counts,
      myTeam: hostSlot ? hostSlot.info.team : 'blue',
    });
    for (const [cid, g] of this.guests.entries()) {
      const gSlot = this._findClientSlot(cid);
      this._sendRel(g.rel, {
        type: 'kit_voting_start',
        duration: 8,
        votes: {},
        counts,
        myTeam: gSlot ? gSlot.info.team : 'blue',
      });
    }

    this.kitVoteTimer = setTimeout(() => {
      this._finalizeKitVoting();
    }, 8000);
  }

  rematch() {
    if (!this.isHost) return;
    this._stopHostLoop();
    this._stopKitVoteTimers();
    this.lobbyState = 'lobby';
    this.startMatch();
  }

  _flushPlanSend(plan, compact, key) {
    this.lastPlanKey = key;
    this.lastPlanSendTime = performance.now();
    this.pendingPlan = null;
    if (this.isHost) {
      if (this.hostSim) {
        const p = this.hostSim.getPlayerByClient('host');
        if (p) {
          const sanitized = this.hostSim.setPlayerPlan(p.id, plan);
          this._relayTeamPlan(p.team, p.id, sanitized);
        }
      }
      return;
    }
    this._sendFast(null, { type: 'plan_preview', p: compact });
  }

  submitPlan(plan) {
    const compact = plan
      ? [plan.action, round2(plan.p2.x), round2(plan.p2.z), round2(plan.hitX || 0), round2(plan.hitY || 0)]
      : null;
    const key = compact ? compact.join('|') : 'null';

    // Always keep Host's local sim state up-to-date immediately
    if (this.isHost && this.hostSim) {
      const p = this.hostSim.getPlayerByClient('host');
      if (p) this.hostSim.setPlayerPlan(p.id, plan);
    }

    if (key === this.lastPlanKey) {
      if (this.pendingPlanTimer) {
        clearTimeout(this.pendingPlanTimer);
        this.pendingPlanTimer = null;
      }
      return;
    }

    const elapsed = performance.now() - this.lastPlanSendTime;
    if (elapsed >= 100) {
      if (this.pendingPlanTimer) {
        clearTimeout(this.pendingPlanTimer);
        this.pendingPlanTimer = null;
      }
      this._flushPlanSend(plan, compact, key);
    } else {
      // Schedule trailing send so final (hitX, hitY) strike point is NEVER dropped by throttling!
      this.pendingPlan = { plan, compact, key };
      if (!this.pendingPlanTimer) {
        this.pendingPlanTimer = setTimeout(() => {
          this.pendingPlanTimer = null;
          if (this.pendingPlan) {
            const { plan: pp, compact: cc, key: kk } = this.pendingPlan;
            this._flushPlanSend(pp, cc, kk);
          }
        }, 105 - elapsed);
      }
    }
  }

  setReady(ready = true) {
    if (this.isHost) {
      if (this.hostSim) {
        const p = this.hostSim.getPlayerByClient('host');
        if (p) {
          const wasPhase = this.hostSim.phase;
          // Ensure latest plan is relayed to teammates before launching!
          if (p.plan) this._relayTeamPlan(p.team, p.id, p.plan);
          if (wasPhase === 'plan' && ready) {
            this.hostSim._computeAllBotPlans();
            this.hostSim.aiPlannedThisTurn = true;
            this.lastTurnStartPkt = this.hostSim.exportTurnStartPacket();
          }
          this.hostSim.setPlayerReady(p.id, Boolean(ready));
          if (wasPhase === 'plan' && this.hostSim.phase === 'push') {
            this._broadcastTurnStart(this.hostSim.consumeEvents());
          }
        }
      }
    } else {
      this._sendRel(this.relConn, { type: 'set_ready', ready: Boolean(ready) });
    }
  }

  sendGkInput(input) {
    if (this.isHost) {
      if (this.hostSim) {
        const p = this.hostSim.getPlayerByClient('host');
        if (p) this.hostSim.setGoalkeeperInput(p.id, input);
      }
      return;
    }

    // Throttle GK fast updates to ~18 Hz (55ms), send Dive immediately!
    const now = performance.now();
    if (!input.dive && now - this.lastGkSendTime < 55) return;
    this.lastGkSendTime = now;
    const pkt = { type: 'gk_fast' };
    if (input.dir !== undefined) pkt.d = round2(input.dir);
    if (input.targetZ !== undefined) pkt.tz = round2(input.targetZ);
    if (input.dive) {
      pkt.dv = 1;
      if (input.diveDir !== undefined) pkt.dd = Math.sign(input.diveDir);
      if (input.wantJump) pkt.jp = 1;
    }
    this._sendFast(null, pkt);
  }
}
