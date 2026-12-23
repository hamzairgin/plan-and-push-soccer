// 100% Static Serverless P2P Multiplayer via PeerJS (WebRTC DataChannels)
// The room creator acts as the authoritative host directly in their browser.
import { MatchSimulation } from './simulation.js';
import { clamp } from './math.js';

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
    this.handlers = handlers; // { onStatus, onMessage }
    this.peer = null;
    this.isHost = false;
    this.clientId = null;
    this.myName = 'Striker';
    this.roomCode = null;

    // Host-only state
    this.teamSize = 3;
    this.fillBots = true;
    this.lobbyState = 'lobby'; // 'lobby' | 'playing'
    this.slots = {}; // { [slotId]: { clientId, name, team, role } }
    this.guestConns = new Map(); // clientId -> DataConnection
    this.guestNames = new Map(); // clientId -> string
    this.hostSim = null;
    this.tickHandle = null;
    this.lastTickTime = 0;

    // Guest-only state
    this.hostConn = null;
    this.connectTimer = null;
    this.lastGkSendTime = 0;
  }

  _emit(msg) {
    this.handlers.onMessage?.(msg);
  }

  _status(text) {
    this.handlers.onStatus?.(text);
  }

  _cleanupPeer() {
    this._stopHostLoop();
    if (this.connectTimer) {
      clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
    if (this.hostConn) {
      try {
        this.hostConn.close();
      } catch {}
      this.hostConn = null;
    }
    for (const conn of this.guestConns.values()) {
      try {
        conn.close();
      } catch {}
    }
    this.guestConns.clear();
    this.guestNames.clear();
    this.slots = {};
    this.hostSim = null;
    this.lobbyState = 'lobby';
    this.isHost = false;
    this.roomCode = null;
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {}
      this.peer = null;
    }
  }

  leaveRoom() {
    if (!this.isHost && this.hostConn && this.hostConn.open) {
      try {
        this.hostConn.send({ type: 'leave' });
      } catch {}
    }
    this._cleanupPeer();
    this._emit({ type: 'room_left' });
  }

  // ==================== HOST ROOM ====================
  async createRoom(name, teamSize = 3) {
    if (typeof window.Peer !== 'function') {
      this._emit({ type: 'error', message: 'PeerJS failed to load. Refresh and try again.' });
      return;
    }
    this._cleanupPeer();
    this.isHost = true;
    this.clientId = 'host';
    this.myName = (name || 'Host').trim().slice(0, 14) || 'Host';
    this.teamSize = clamp(Math.round(Number(teamSize) || 3), 2, 5);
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
    this._assignFirstOpenSlot('host', this.myName);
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
        peer.on('connection', (conn) => this._handleIncomingGuest(conn));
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

  _handleIncomingGuest(conn) {
    const cid = conn.peer || `guest-${Math.random().toString(36).slice(2, 8)}`;

    conn.on('open', () => {
      if (this.lobbyState !== 'lobby') {
        conn.send({ type: 'error', message: 'Match already in progress.' });
        setTimeout(() => {
          try {
            conn.close();
          } catch {}
        }, 250);
        return;
      }
      if (this.guestConns.size + 1 >= this.teamSize * 2) {
        conn.send({ type: 'error', message: 'Room is full.' });
        setTimeout(() => {
          try {
            conn.close();
          } catch {}
        }, 250);
        return;
      }

      this.guestConns.set(cid, conn);
      const defaultName = `Friend-${this.guestConns.size}`;
      this.guestNames.set(cid, defaultName);
      this._assignFirstOpenSlot(cid, defaultName);

      conn.send({
        type: 'room_joined',
        clientId: cid,
        isHost: false,
        lobby: this._buildLobbyState(),
      });
      this._broadcastLobby();
    });

    conn.on('data', (msg) => {
      if (!msg || typeof msg !== 'object') return;
      this._handleHostMessage(cid, msg);
    });

    const handleDisconnect = () => {
      if (!this.guestConns.has(cid)) return;
      this.guestConns.delete(cid);
      this.guestNames.delete(cid);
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
    if (msg.type === 'hello' || msg.type === 'set_name') {
      const clean = String(msg.name || '').trim().slice(0, 14) || this.guestNames.get(cid) || 'Friend';
      this.guestNames.set(cid, clean);
      const slot = this._findClientSlot(cid);
      if (slot) slot.info.name = clean;
      if (this.lobbyState === 'lobby') this._broadcastLobby();
    } else if (msg.type === 'pick_slot') {
      if (this._pickSlotForClient(cid, msg.team, msg.role, msg.slotIndex)) {
        this._broadcastLobby();
      }
    } else if (msg.type === 'submit_plan') {
      if (this.hostSim) {
        const p = this.hostSim.getPlayerByClient(cid);
        if (p) {
          this.hostSim.setPlayerPlan(p.id, msg.plan);
          this._broadcastSnapshotsNow([]);
        }
      }
    } else if (msg.type === 'set_ready') {
      if (this.hostSim) {
        const p = this.hostSim.getPlayerByClient(cid);
        if (p) {
          this.hostSim.setPlayerReady(p.id, Boolean(msg.ready));
          this._broadcastSnapshotsNow(this.hostSim.consumeEvents());
        }
      }
    } else if (msg.type === 'gk_input') {
      if (this.hostSim) {
        const p = this.hostSim.getPlayerByClient(cid);
        if (p) {
          this.hostSim.setGoalkeeperInput(p.id, msg);
        }
      }
    } else if (msg.type === 'leave') {
      const conn = this.guestConns.get(cid);
      if (conn) {
        try {
          conn.close();
        } catch {}
      }
    }
  }

  _validSlotIds() {
    const ids = [];
    for (const team of ['blue', 'red']) {
      ids.push(`${team}_gk`);
      for (let i = 1; i < this.teamSize; i++) {
        ids.push(`${team}_${i}`);
      }
    }
    return ids;
  }

  _assignFirstOpenSlot(cid, name) {
    const preferred = [];
    for (let i = 1; i < this.teamSize; i++) {
      preferred.push(`blue_${i}`);
      preferred.push(`red_${i}`);
    }
    preferred.push('blue_gk', 'red_gk');
    for (const sid of preferred) {
      if (!this.slots[sid]) {
        const team = sid.startsWith('blue') ? 'blue' : 'red';
        const role = sid.endsWith('_gk') ? 'gk' : 'outfield';
        this.slots[sid] = { clientId: cid, name, team, role };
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
    if (team !== 'blue' && team !== 'red') return false;
    if (role !== 'gk' && role !== 'outfield') return false;
    const idx = clamp(Math.round(Number(slotIndex) || 1), 1, this.teamSize - 1);
    const sid = role === 'gk' ? `${team}_gk` : `${team}_${idx}`;
    if (!this._validSlotIds().includes(sid)) return false;
    const occ = this.slots[sid];
    if (occ && occ.clientId !== cid) return false;

    const existing = this._findClientSlot(cid);
    const name = existing ? existing.info.name : cid === 'host' ? this.myName : this.guestNames.get(cid) || 'Friend';
    if (existing) delete this.slots[existing.sid];
    this.slots[sid] = { clientId: cid, name, team, role };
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
      this._assignFirstOpenSlot(d.clientId, d.name);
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
        isHost: Boolean(occ && occ.clientId === 'host'),
      };
    });

    return {
      code: this.roomCode,
      hostId: 'host',
      teamSize: this.teamSize,
      fillBots: this.fillBots,
      state: this.lobbyState,
      slots: slotsList,
      playerCount: 1 + this.guestConns.size,
    };
  }

  _broadcastLobby() {
    const payload = { type: 'lobby_state', lobby: this._buildLobbyState() };
    this._emit(payload);
    for (const conn of this.guestConns.values()) {
      if (conn.open) conn.send(payload);
    }
  }

  _startHostLoop() {
    this._stopHostLoop();
    this.lastTickTime = performance.now();
    this.tickHandle = setInterval(() => {
      if (!this.hostSim || this.lobbyState !== 'playing') return;
      const now = performance.now();
      const dt = Math.min(0.05, (now - this.lastTickTime) / 1000);
      this.lastTickTime = now;
      this.hostSim.step(dt);
      const events = this.hostSim.consumeEvents();
      this._broadcastSnapshotsNow(events);
    }, 33); // ~30 Hz authoritative host simulation & snapshot broadcast
  }

  _stopHostLoop() {
    if (this.tickHandle) {
      clearInterval(this.tickHandle);
      this.tickHandle = null;
    }
  }

  _broadcastSnapshotsNow(events = []) {
    if (!this.hostSim) return;
    const blueSnap = {
      type: 'match_snapshot',
      snapshot: this.hostSim.buildSnapshotForTeam('blue', events),
    };
    const redSnap = {
      type: 'match_snapshot',
      snapshot: this.hostSim.buildSnapshotForTeam('red', events),
    };

    const hostSlot = this._findClientSlot('host');
    const hostTeam = hostSlot ? hostSlot.info.team : 'blue';
    this._emit(hostTeam === 'red' ? redSnap : blueSnap);

    for (const [cid, conn] of this.guestConns.entries()) {
      if (!conn.open) continue;
      const gSlot = this._findClientSlot(cid);
      const gTeam = gSlot ? gSlot.info.team : 'blue';
      conn.send(gTeam === 'red' ? redSnap : blueSnap);
    }
  }

  // ==================== GUEST JOIN ====================
  joinRoom(rawCode, name) {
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
    this.myName = (name || 'Friend').trim().slice(0, 14) || 'Friend';
    this._status(`Connecting to room ${code}…`);

    const peer = new window.Peer({
      debug: 0,
      config: { iceServers: ICE_SERVERS },
    });
    this.peer = peer;

    this.connectTimer = setTimeout(() => {
      if (!this.hostConn || !this.hostConn.open) {
        this._cleanupPeer();
        this._emit({
          type: 'error',
          message: `Could not connect to room "${code}". Check that the host's tab is open.`,
        });
      }
    }, 12000);

    peer.on('open', () => {
      const conn = peer.connect(PEER_PREFIX + code, { reliable: true });
      this.hostConn = conn;

      conn.on('open', () => {
        if (this.connectTimer) {
          clearTimeout(this.connectTimer);
          this.connectTimer = null;
        }
        this._status('Connected!');
        conn.send({ type: 'hello', name: this.myName });
      });

      conn.on('data', (msg) => {
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'room_joined') {
          this.clientId = msg.clientId;
        }
        this._emit(msg);
      });

      conn.on('close', () => {
        this._cleanupPeer();
        this._emit({ type: 'error', message: 'Host disconnected from the room.' });
        this._emit({ type: 'room_left' });
      });

      conn.on('error', () => {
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

  // ==================== UNIFIED ACTIONS (HOST OR GUEST) ====================
  setName(name) {
    const clean = String(name || '').trim().slice(0, 14) || 'Striker';
    this.myName = clean;
    if (this.isHost) {
      const slot = this._findClientSlot('host');
      if (slot) slot.info.name = clean;
      if (this.lobbyState === 'lobby') this._broadcastLobby();
    } else if (this.hostConn && this.hostConn.open) {
      this.hostConn.send({ type: 'set_name', name: clean });
    }
  }

  setLobbyConfig(config) {
    if (!this.isHost || this.lobbyState !== 'lobby') return;
    if (config.teamSize !== undefined) {
      this.teamSize = clamp(Math.round(Number(config.teamSize) || 3), 2, 5);
      this._pruneSlotsForSize();
    }
    if (config.fillBots !== undefined) {
      this.fillBots = Boolean(config.fillBots);
    }
    this._broadcastLobby();
  }

  pickSlot(team, role, slotIndex = 1) {
    if (this.isHost) {
      if (this._pickSlotForClient('host', team, role, slotIndex)) {
        this._broadcastLobby();
      }
    } else if (this.hostConn && this.hostConn.open) {
      this.hostConn.send({ type: 'pick_slot', team, role, slotIndex });
    }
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

    this.lobbyState = 'playing';
    this.hostSim = new MatchSimulation({
      teamSize: this.teamSize,
      slotAssignments: this.slots,
    });

    const hostSlot = this._findClientSlot('host');
    this._emit({
      type: 'match_started',
      playerId: hostSlot ? hostSlot.sid : null,
      team: hostSlot ? hostSlot.info.team : 'blue',
      teamSize: this.teamSize,
      code: this.roomCode,
    });

    for (const [cid, conn] of this.guestConns.entries()) {
      if (!conn.open) continue;
      const gSlot = this._findClientSlot(cid);
      conn.send({
        type: 'match_started',
        playerId: gSlot ? gSlot.sid : null,
        team: gSlot ? gSlot.info.team : 'blue',
        teamSize: this.teamSize,
        code: this.roomCode,
      });
    }

    this._broadcastSnapshotsNow(this.hostSim.consumeEvents());
    this._startHostLoop();
  }

  rematch() {
    if (!this.isHost) return;
    this._stopHostLoop();
    this.lobbyState = 'lobby';
    this.startMatch();
  }

  submitPlan(plan) {
    if (this.isHost) {
      if (this.hostSim) {
        const p = this.hostSim.getPlayerByClient('host');
        if (p) {
          this.hostSim.setPlayerPlan(p.id, plan);
          this._broadcastSnapshotsNow([]);
        }
      }
    } else if (this.hostConn && this.hostConn.open) {
      this.hostConn.send({ type: 'submit_plan', plan });
    }
  }

  setReady(ready = true) {
    if (this.isHost) {
      if (this.hostSim) {
        const p = this.hostSim.getPlayerByClient('host');
        if (p) {
          this.hostSim.setPlayerReady(p.id, Boolean(ready));
          this._broadcastSnapshotsNow(this.hostSim.consumeEvents());
        }
      }
    } else if (this.hostConn && this.hostConn.open) {
      this.hostConn.send({ type: 'set_ready', ready: Boolean(ready) });
    }
  }

  sendGkInput(input) {
    if (this.isHost) {
      if (this.hostSim) {
        const p = this.hostSim.getPlayerByClient('host');
        if (p) {
          this.hostSim.setGoalkeeperInput(p.id, input);
        }
      }
      return;
    }
    const now = performance.now();
    if (!input.dive && now - this.lastGkSendTime < 30) return;
    this.lastGkSendTime = now;
    if (this.hostConn && this.hostConn.open) {
      this.hostConn.send({ type: 'gk_input', ...input });
    }
  }
}
