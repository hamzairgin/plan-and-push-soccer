// Deterministic simultaneous turn-based football simulation + intelligent AI bots
import {
  BOT_NAMES,
  PHYSICS,
  RULES,
  TIMINGS,
  canUseFirstTimeShot,
  getPitchConfig,
  isInOpponentPenaltyBox,
  sanitizeArenaId,
} from './constants.js?v=20261226_planball_v2';
import {
  buildArcLengthTable,
  buildPlanFromAim,
  clamp,
  clampCurvePlan,
  computeBallLaunchParams,
  computeGoalAngleDeg,
  dist2D,
  evalGkArc,
  lerp,
  minDistToCurve,
  minDistToSegment,
  resolveCornerBevel,
  round2,
} from './math.js?v=20261226_planball_v2';
import {
  DEFAULT_TEAM_KITS,
  generateBotAppearance,
  sanitizeAppearance,
  sanitizeKitId,
} from './kits.js?v=20261226_planball_v2';

function getFormations(teamSize, pitch) {
  const halfL = pitch.halfL;
  const halfW = pitch.halfW;
  const outfieldCount = Math.max(1, teamSize - 1);

  // Relative positions for Blue team (attacking +X). Red mirrors X and Z.
  const presets = {
    1: [{ x: -1.2, z: 0 }],
    2: [
      { x: -1.25, z: 0 },
      { x: -halfL * 0.48, z: halfW * 0.34 },
    ],
    3: [
      { x: -1.25, z: 0 },
      { x: -halfL * 0.36, z: -halfW * 0.45 },
      { x: -halfL * 0.56, z: halfW * 0.25 },
    ],
    4: [
      { x: -1.25, z: 0 },
      { x: -halfL * 0.28, z: -halfW * 0.5 },
      { x: -halfL * 0.34, z: halfW * 0.48 },
      { x: -halfL * 0.62, z: 0 },
    ],
  };

  return presets[outfieldCount] || presets[2];
}

export class MatchSimulation {
  constructor(options = {}) {
    this.teamSize = clamp(Math.round(Number(options.teamSize) || 3), RULES.MIN_TEAM_SIZE, RULES.MAX_TEAM_SIZE);
    this.pitch = getPitchConfig(this.teamSize);
    this.arena = sanitizeArenaId(options.arena);
    this.teamKits = {
      blue: sanitizeKitId(options.teamKits?.blue, DEFAULT_TEAM_KITS.blue),
      red: sanitizeKitId(options.teamKits?.red, DEFAULT_TEAM_KITS.red),
    };
    this.humanTeam = options.humanTeam || 'blue';
    this.humanRole = options.humanRole || 'outfield';
    this.humanName = options.humanName || 'YOU';
    this.humanUid = options.humanUid || null;
    this.humanAppearance = options.humanAppearance ? sanitizeAppearance(options.humanAppearance) : null;
    this.slotAssignments = options.slotAssignments || null; // optional { [slotId]: { clientId, name, uid, appearance } }
    this.isClientReplica = Boolean(options.isClientReplica);
    this.humanId = null;

    this.phase = 'plan'; // 'plan' | 'push' | 'goal' | 'halftime' | 'golden_goal_intro' | 'restart_pause' | 'match_end'
    this.phaseTimer = TIMINGS.PLAN_DURATION;
    this.phaseDuration = TIMINGS.PLAN_DURATION;
    this.phaseElapsed = 0;
    this.turnNumber = 1;
    this.matchClockSec = 0;
    this.half = 1;
    this.sidesSwapped = false;
    this.halftimeTriggered = false;
    this.isKnockout = Boolean(options.isKnockout);
    this.realisticRules = Boolean(options.realisticRules || options.arena === 'gercekci');
    this.aiDifficulty = clamp(Number(options.aiDifficulty) || 1.0, 0.75, 1.35);
    this.blueTeamName = options.blueTeamName || null;
    this.redTeamName = options.redTeamName || null;
    this.isGoldenGoal = false;
    this.goldenGoalWon = false;
    this.isKickoffTurn = true;
    this.pendingRestart = null;
    this.score = { blue: 0, red: 0 };
    this.kickoffTeam = 'blue';
    this.lastScorerTeam = null;
    this.winnerTeam = null;
    this.aiPlannedThisTurn = false;
    this.simTime = 0;
    this.ballHistory = [];
    this.events = [];

    this.players = [];
    this.ball = this._createBall();

    this._initPlayers();
    this._setupKickoff(this.kickoffTeam);
  }

  getTeamAttackDir(team) {
    return (team === 'blue' ? 1 : -1) * (this.sidesSwapped ? -1 : 1);
  }

  getTeamDefendSign(team) {
    return -this.getTeamAttackDir(team);
  }

  _createBall() {
    return {
      x: 0,
      y: PHYSICS.BALL_RADIUS,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      radius: PHYSICS.BALL_RADIUS,
      ownerId: null,
      lastTouchTeam: null,
      lastTouch: null,
      prevTouch: null,
      kickImmunityId: null,
      kickImmunityTimer: 0,
      curveActive: false,
      curveTable: null,
      curveDist: 0,
      curveSpeed: 0,
      curveAction: null,
      dragMult: 1.0,
      backspin: 0.0,
      topspin: 0.0,
      spin: 0,
      outHighEmitted: false,
      trail: [],
    };
  }

  _initPlayers() {
    this.players = [];
    const teams = ['blue', 'red'];
    const outfieldCount = this.teamSize - 1;

    for (const team of teams) {
      const sign = this.getTeamDefendSign(team);
      const attackDir = this.getTeamAttackDir(team);
      const gkId = `${team}_gk`;
      const gkAssign = this.slotAssignments ? this.slotAssignments[gkId] : null;
      const isHumanGk = this.slotAssignments
        ? Boolean(gkAssign && gkAssign.clientId)
        : team === this.humanTeam && this.humanRole === 'gk';
      const gk = {
        id: gkId,
        team,
        role: 'gk',
        slotIndex: 0,
        clientId: isHumanGk ? (gkAssign ? gkAssign.clientId : 'local') : null,
        uid: isHumanGk ? (gkAssign ? gkAssign.uid || null : this.humanUid) : null,
        name: isHumanGk ? (gkAssign ? gkAssign.name : this.humanName) : `${team === 'blue' ? 'B' : 'R'}-GK`,
        appearance: isHumanGk
          ? sanitizeAppearance(gkAssign ? gkAssign.appearance : this.humanAppearance)
          : generateBotAppearance(team, 0),
        isBot: !isHumanGk,
        x: sign * (this.pitch.halfL - this.pitch.gkInset),
        z: 0,
        vx: 0,
        vz: 0,
        facing: attackDir > 0 ? 0 : Math.PI,
        radius: PHYSICS.GK_RADIUS,
        animPhase: 0,
        kickAnim: 0,
        bumpAnim: 0,
        bumpSlowTimer: 0,
        bumpOffX: 0,
        bumpOffZ: 0,
        stunnedTimer: 0,
        pickupCooldown: 0,
        gkTargetZ: 0,
        gkInputDir: 0,
        gkUseTarget: false,
        gkDiveTimer: 0,
        gkRecoverTimer: 0,
        gkJumpTimer: 0,
        gkHasBall: false,
        gkBallMode: null,
        gkDiveCooldown: 0,
        gkDiveDir: 0,
        bumpCooldown: 0,
        plan: null,
        curveTable: null,
        curveDist: 0,
        curveMaxDist: 0,
        curveSpeed: 0,
        curveActive: false,
        ready: true,
      };
      this.players.push(gk);
      if (isHumanGk) this.humanId = gkId;

      for (let i = 0; i < outfieldCount; i++) {
        const slotIdx = i + 1;
        const pid = `${team}_${slotIdx}`;
        const outAssign = this.slotAssignments ? this.slotAssignments[pid] : null;
        const isHumanOut = this.slotAssignments
          ? Boolean(outAssign && outAssign.clientId)
          : team === this.humanTeam && this.humanRole === 'outfield' && i === 0;
        const botNameList = BOT_NAMES[team];
        const p = {
          id: pid,
          team,
          role: 'outfield',
          slotIndex: slotIdx,
          clientId: isHumanOut ? (outAssign ? outAssign.clientId : 'local') : null,
          uid: isHumanOut ? (outAssign ? outAssign.uid || null : this.humanUid) : null,
          name: isHumanOut ? (outAssign ? outAssign.name : this.humanName) : botNameList[i % botNameList.length],
          appearance: isHumanOut
            ? sanitizeAppearance(outAssign ? outAssign.appearance : this.humanAppearance)
            : generateBotAppearance(team, slotIdx),
          isBot: !isHumanOut,
          x: 0,
          z: 0,
          vx: 0,
          vz: 0,
          facing: attackDir > 0 ? 0 : Math.PI,
          radius: PHYSICS.PLAYER_RADIUS,
          animPhase: Math.random() * Math.PI * 2,
          kickAnim: 0,
          bumpAnim: 0,
          bumpSlowTimer: 0,
          bumpOffX: 0,
          bumpOffZ: 0,
          stunnedTimer: 0,
          pickupCooldown: 0,
          gkTargetZ: 0,
          gkInputDir: 0,
          gkUseTarget: false,
          gkDiveTimer: 0,
          gkRecoverTimer: 0,
          gkJumpTimer: 0,
          gkHasBall: false,
          gkBallMode: null,
          gkDiveCooldown: 0,
          gkDiveDir: 0,
          bumpCooldown: 0,
          plan: null,
          firstTimeShot: null,
          ftsOriginX: 0,
          ftsOriginZ: 0,
          curveTable: null,
          curveDist: 0,
          curveMaxDist: 0,
          curveSpeed: 0,
          curveActive: false,
          ready: false,
        };
        this.players.push(p);
        if (isHumanOut) this.humanId = pid;
      }
    }
  }

  _setupKickoff(kickoffTeam) {
    this.kickoffTeam = kickoffTeam;
    const blueForm = getFormations(this.teamSize, this.pitch);
    const redForm = getFormations(this.teamSize, this.pitch);

    for (const p of this.players) {
      p.vx = 0;
      p.vz = 0;
      p.plan = null;
      p.firstTimeShot = null;
      p.curveTable = null;
      p.curveDist = 0;
      p.curveActive = false;
      p.ready = p.role === 'gk';
      p.stunnedTimer = 0;
      p.pickupCooldown = 0;
      p.kickAnim = 0;
      p.bumpAnim = 0;
      p.bumpSlowTimer = 0;
      p.bumpOffX = 0;
      p.bumpOffZ = 0;
      p.bumpCooldown = 0;
      p.gkDiveTimer = 0;
      p.gkRecoverTimer = 0;
      p.gkJumpTimer = 0;
      p.gkHasBall = false;
      p.gkBallMode = null;
      p.gkDiveCooldown = 0;
      p.curveMaxDist = 0;

      const attackDir = this.getTeamAttackDir(p.team);
      const defendSign = this.getTeamDefendSign(p.team);
      if (p.role === 'gk') {
        const arc = evalGkArc(this.pitch, p.team, 0, defendSign);
        p.x = arc.x;
        p.z = 0;
        p.gkTargetZ = 0;
        p.facing = arc.facing;
      } else {
        const form = p.team === 'blue' ? blueForm : redForm;
        const pos = form[p.slotIndex - 1] || { x: -3.5, z: 0 };
        let x = pos.x * attackDir;
        const z = pos.z * attackDir;
        // Shift non-kickoff striker slightly further back so teams don't overlap on Turn 1
        if (p.slotIndex === 1 && p.team !== kickoffTeam) {
          x = (pos.x - 2.6) * attackDir;
        }
        p.x = x;
        p.z = z;
        p.facing = attackDir > 0 ? 0 : Math.PI;
      }
    }

    // Place ball at center and grant kickoff possession to kickoff team's striker #1
    this.ball = this._createBall();
    const striker = this.players.find((p) => p.team === kickoffTeam && p.slotIndex === 1);
    if (striker) {
      const dir = this.getTeamAttackDir(kickoffTeam);
      const hasMates = this.players.some((p) => p.team === kickoffTeam && p.role === 'outfield' && p.id !== striker.id);
      striker.x = -dir * PHYSICS.POSSESSION_OFFSET * 0.65;
      striker.z = 0;
      // Orient kickoff taker slightly back/sideways toward own supporting teammate for realistic Santra!
      striker.facing = hasMates
        ? (dir > 0 ? Math.PI * 0.78 : Math.PI * 0.22)
        : (dir > 0 ? 0 : Math.PI);
      this.ball.ownerId = striker.id;
      this.ball.lastTouch = null;
      this.ball.prevTouch = null;
      this._recordBallTouch(striker);
      this._snapBallToOwner(striker);
    }

    this.isKickoffTurn = true;
    this.pendingRestart = null;
    this.phase = 'plan';
    this.phaseDuration = TIMINGS.PLAN_DURATION;
    this.phaseTimer = TIMINGS.PLAN_DURATION;
    this.phaseElapsed = 0;
    this.aiPlannedThisTurn = false;
    this.ballHistory = [];
    this._recordBallHistory();
    this._emit('phase_plan', { turn: this.turnNumber });
  }

  _recordBallHistory() {
    this.ballHistory.push({
      t: this.simTime,
      x: this.ball.x,
      z: this.ball.z,
      vx: this.ball.vx,
      vz: this.ball.vz,
    });
    const cutoff = this.simTime - 0.6;
    while (this.ballHistory.length > 2 && this.ballHistory[0].t < cutoff) {
      this.ballHistory.shift();
    }
  }

  _getDelayedBall(delaySec) {
    if (this.ballHistory.length === 0) {
      return { x: this.ball.x, z: this.ball.z, vx: this.ball.vx, vz: this.ball.vz };
    }
    const targetT = this.simTime - delaySec;
    for (let i = this.ballHistory.length - 1; i >= 0; i--) {
      if (this.ballHistory[i].t <= targetT) {
        return this.ballHistory[i];
      }
    }
    return this.ballHistory[0];
  }

  _emit(type, data = {}) {
    this.events.push({ type, ...data });
  }

  consumeEvents() {
    if (this.events.length === 0) return [];
    const out = this.events;
    this.events = [];
    return out;
  }

  getPlayer(id) {
    return this.players.find((p) => p.id === id) || null;
  }

  getPlayerByClient(clientId) {
    if (!clientId) return null;
    return this.players.find((p) => p.clientId === clientId) || null;
  }

  releaseClientToBot(clientId) {
    const p = this.getPlayerByClient(clientId);
    if (p) {
      p.clientId = null;
      p.isBot = true;
      p.ready = true;
    }
  }

  buildSnapshotForTeam(viewerTeam, events = []) {
    const playersOut = this.players.map((p) => {
      const showPlan =
        this.phase === 'plan' &&
        p.plan !== null &&
        (!viewerTeam || p.team === viewerTeam);
      return {
        id: p.id,
        team: p.team,
        role: p.role,
        slotIndex: p.slotIndex,
        name: p.name,
        uid: p.uid || null,
        appearance: p.appearance || null,
        isBot: p.isBot,
        x: Math.round(p.x * 1000) / 1000,
        z: Math.round(p.z * 1000) / 1000,
        vx: Math.round(p.vx * 100) / 100,
        vz: Math.round(p.vz * 100) / 100,
        facing: Math.round(p.facing * 1000) / 1000,
        animPhase: Math.round(p.animPhase * 100) / 100,
        kickAnim: Math.round(p.kickAnim * 100) / 100,
        bumpAnim: Math.round(p.bumpAnim * 100) / 100,
        gkDiveTimer: Math.round(p.gkDiveTimer * 100) / 100,
        gkRecoverTimer: Math.round((p.gkRecoverTimer || 0) * 100) / 100,
        gkJumpTimer: Math.round((p.gkJumpTimer || 0) * 100) / 100,
        gkHasBall: Boolean(p.gkHasBall),
        gkBallMode: p.gkBallMode || null,
        gkDiveCooldown: Math.round(p.gkDiveCooldown * 100) / 100,
        gkDiveDir: p.gkDiveDir,
        ready: p.ready,
        hasFirstTimeShot: Boolean(p.firstTimeShot),
        plan: showPlan ? p.plan : null,
      };
    });

    return {
      teamSize: this.teamSize,
      arena: this.arena,
      teamKits: this.teamKits,
      pitch: this.pitch,
      phase: this.phase,
      phaseTimer: Math.max(0, Math.round(this.phaseTimer * 100) / 100),
      phaseDuration: this.phaseDuration,
      turnNumber: this.turnNumber,
      matchClockSec: Math.round(this.matchClockSec * 100) / 100,
      half: this.half,
      sidesSwapped: this.sidesSwapped,
      isKnockout: this.isKnockout,
      realisticRules: this.realisticRules,
      isGoldenGoal: this.isGoldenGoal,
      goldenGoalWon: this.goldenGoalWon,
      blueTeamName: this.blueTeamName,
      redTeamName: this.redTeamName,
      score: { ...this.score },
      lastScorerTeam: this.lastScorerTeam,
      winnerTeam: this.winnerTeam,
      players: playersOut,
      ball: {
        x: Math.round(this.ball.x * 1000) / 1000,
        y: Math.round(this.ball.y * 1000) / 1000,
        z: Math.round(this.ball.z * 1000) / 1000,
        vx: Math.round(this.ball.vx * 100) / 100,
        vz: Math.round(this.ball.vz * 100) / 100,
        ownerId: this.ball.ownerId,
        curveActive: this.ball.curveActive,
        curveAction: this.ball.curveAction,
        trail: this.ball.trail,
      },
      events,
    };
  }

  getHumanPlayer() {
    return this.getPlayer(this.humanId);
  }

  setPlayerPlan(playerId, rawPlan) {
    if (this.phase !== 'plan') return null;
    const p = this.getPlayer(playerId);
    if (!p) return null;
    const isCarrier = this.ball.ownerId === p.id;
    // Allow a GK holding the ball (catch/restart/back-pass) to plan a distribution pass or punt!
    if (p.role === 'gk' && !isCarrier) return null;

    if (!rawPlan) {
      p.plan = null;
      return null;
    }

    let action = rawPlan.action || (p.role === 'gk' ? 'pass' : 'move');
    if (p.role === 'gk') {
      action = action === 'shoot' ? 'shoot' : 'pass';
    } else if (!isCarrier) {
      if (
        action === 'first_time_shot' &&
        canUseFirstTimeShot(p, {
          pitch: this.pitch,
          players: this.players,
          ball: this.ball,
          sidesSwapped: this.sidesSwapped,
        })
      ) {
        action = 'first_time_shot';
      } else {
        // Off-ball players outside opponent box (or without team advantage) are restricted to move
        action = 'move';
      }
    } else if (action !== 'shoot' && action !== 'pass' && action !== 'dribble') {
      action = 'dribble';
    }

    const isStrike = action === 'shoot' || action === 'first_time_shot' || action === 'pass';
    const clamped = buildPlanFromAim(
      { x: p.x, z: p.z },
      rawPlan.p2,
      action,
      this.pitch,
      isStrike ? (rawPlan.hitX || 0) : 0,
      isStrike ? (rawPlan.hitY || 0) : 0
    );
    p.plan = clamped;
    // Dynamically update teammate bots on the human's team so they react to drawn arrows & human intent!
    if (!this.isClientReplica && !p.isBot && this.aiPlannedThisTurn) {
      this._computeAllBotPlans(p.team);
    }
    return clamped;
  }

  setPlayerReady(playerId, ready = true) {
    if (this.phase !== 'plan') return;
    const p = this.getPlayer(playerId);
    if (!p) return;
    if (p.role === 'gk' && this.ball.ownerId !== p.id) return;
    p.ready = Boolean(ready);
    if (this._allHumanOutfieldReady()) {
      // Refresh bot plans one final time right before launch so human intent & endpoints are respected
      this._computeAllBotPlans();
      this.aiPlannedThisTurn = true;
      this._startPushPhase();
    }
  }

  setGoalkeeperInput(playerId, input) {
    const gk = this.getPlayer(playerId);
    if (!gk || gk.role !== 'gk') return;
    // Anchor GK cleanly during distribution planning turn
    if (this.phase === 'plan' && this.ball.ownerId === gk.id) return;
    if (input.dir !== undefined) {
      gk.gkInputDir = clamp(Number(input.dir) || 0, -1, 1);
      if (Math.abs(gk.gkInputDir) > 0.01) {
        gk.gkUseTarget = false;
      }
    }
    if (input.targetZ !== undefined && input.targetZ !== null) {
      const arc = evalGkArc(this.pitch, gk.team, input.targetZ, this.getTeamDefendSign(gk.team));
      gk.gkTargetZ = arc.z;
      gk.gkUseTarget = true;
    }
    if (input.dive) {
      this._triggerGkDive(gk, input.diveDir, Boolean(input.wantJump));
    }
  }

  _triggerGkDive(gk, explicitDir, wantJump = false) {
    if (
      gk.gkDiveCooldown > 0 ||
      gk.gkDiveTimer > 0 ||
      (gk.gkJumpTimer || 0) > 0 ||
      (gk.gkRecoverTimer || 0) > 0
    ) {
      return;
    }
    const noDir = explicitDir === undefined || Math.abs(explicitDir) <= 0.05;
    const ballAirborne = this.ball.y > 1.25 || this.ball.vy > 2.2;
    if (wantJump || (noDir && Math.abs(gk.gkInputDir) <= 0.05 && ballAirborne)) {
      gk.gkJumpTimer = PHYSICS.GK_JUMP_DURATION || 0.44;
      gk.gkDiveTimer = 0;
      gk.gkDiveDir = 0;
      gk.gkRecoverTimer = 0;
      gk.gkDiveCooldown = PHYSICS.GK_DIVE_COOLDOWN;
      gk.gkUseTarget = false;
      this._emit('gk_jump', { team: gk.team, x: gk.x, z: gk.z });
      return;
    }

    let dir = 0;
    if (explicitDir !== undefined && Math.abs(explicitDir) > 0.05) {
      // Player explicitly held A/Left (-1) or D/Right (+1) while pressing Space!
      dir = Math.sign(explicitDir);
    } else if (Math.abs(gk.gkInputDir) > 0.05) {
      dir = Math.sign(gk.gkInputDir);
    } else if (gk.gkUseTarget && Math.abs(gk.gkTargetZ - gk.z) > 0.25) {
      dir = Math.sign(gk.gkTargetZ - gk.z);
    } else if (Math.abs(this.ball.z - gk.z) > 0.35) {
      dir = Math.sign(this.ball.z - gk.z);
    } else {
      // Dead-center ball with no direction held -> quick low spread block!
      dir = 0;
    }
    gk.gkDiveDir = dir;
    gk.gkDiveTimer = PHYSICS.GK_DIVE_DURATION;
    gk.gkRecoverTimer = 0;
    gk.gkDiveCooldown = PHYSICS.GK_DIVE_COOLDOWN;
    gk.gkUseTarget = false;
    this._emit('gk_dive', { team: gk.team, x: gk.x, z: gk.z, dir });
  }

  _allHumanOutfieldReady() {
    const humanPlanners = this.players.filter(
      (p) => !p.isBot && (p.role === 'outfield' || (p.role === 'gk' && this.ball.ownerId === p.id))
    );
    return humanPlanners.length > 0 && humanPlanners.every((p) => p.ready);
  }

  step(rawDt) {
    const dt = Math.min(rawDt, 0.05);
    const maxSubDt = 1 / 60;
    const steps = Math.max(1, Math.ceil(dt / maxSubDt));
    const subDt = dt / steps;
    for (let i = 0; i < steps; i++) {
      this._subStep(subDt);
    }
  }

  _subStep(dt) {
    this.simTime += dt;
    this.phaseElapsed += dt;
    this._recordBallHistory();

    // Timers on players
    for (const p of this.players) {
      if (p.kickAnim > 0) p.kickAnim = Math.max(0, p.kickAnim - dt * 3.8);
      if (p.bumpAnim > 0) p.bumpAnim = Math.max(0, p.bumpAnim - dt * 4.5);
      if (p.bumpSlowTimer > 0) p.bumpSlowTimer = Math.max(0, p.bumpSlowTimer - dt);
      if (p.bumpCooldown > 0) p.bumpCooldown = Math.max(0, p.bumpCooldown - dt);
      if (p.gkJumpTimer > 0) p.gkJumpTimer = Math.max(0, p.gkJumpTimer - dt);
      if (p.bumpOffX || p.bumpOffZ) {
        const bDecay = Math.exp(-5.5 * dt);
        p.bumpOffX *= bDecay;
        p.bumpOffZ *= bDecay;
        if (Math.hypot(p.bumpOffX, p.bumpOffZ) < 0.01) {
          p.bumpOffX = 0;
          p.bumpOffZ = 0;
        }
      }
      if (p.stunnedTimer > 0) p.stunnedTimer = Math.max(0, p.stunnedTimer - dt);
      if (p.pickupCooldown > 0) p.pickupCooldown = Math.max(0, p.pickupCooldown - dt);
      if (p.gkDiveCooldown > 0) p.gkDiveCooldown = Math.max(0, p.gkDiveCooldown - dt);
    }
    if (this.ball.kickImmunityTimer > 0) {
      this.ball.kickImmunityTimer = Math.max(0, this.ball.kickImmunityTimer - dt);
      if (this.ball.kickImmunityTimer === 0) this.ball.kickImmunityId = null;
    }

    // Advance 90-minute football clock (180 real seconds = 90') during active play
    if (this.phase === 'plan' || this.phase === 'push') {
      if (!this.isGoldenGoal) {
        this.matchClockSec = Math.min(TIMINGS.MATCH_REAL_DURATION, this.matchClockSec + dt);
      }
      this._updateGoalkeepers(dt);
    }

    if (!this.isClientReplica && !this.isGoldenGoal && (this.phase === 'plan' || this.phase === 'push')) {
      if (this.matchClockSec >= TIMINGS.MATCH_REAL_DURATION) {
        this._finishMatch();
        return;
      }
      if (!this.halftimeTriggered && this.matchClockSec >= TIMINGS.HALFTIME_REAL_SEC) {
        this._triggerHalftime();
        return;
      }
    }

    if (this.phase === 'plan') {
      this.phaseTimer = Math.max(0, this.phaseTimer - dt);
      if (!this.isClientReplica) {
        // AI bots show their planned arrows slightly after PLAN begins
        if (!this.aiPlannedThisTurn && this.phaseElapsed >= TIMINGS.AI_PLAN_DELAY) {
          this._computeAllBotPlans();
          this.aiPlannedThisTurn = true;
        }
        if (this.phaseTimer <= 0) {
          this._computeAllBotPlans();
          this.aiPlannedThisTurn = true;
          this._startPushPhase();
        }
      }
    } else if (this.phase === 'push') {
      this.phaseTimer = Math.max(0, this.phaseTimer - dt);
      this._updatePushPhysics(dt);
      if (!this.isClientReplica && this.phase === 'push') {
        const allDone = this.players.every((p) => !p.curveActive);
        const ballSpeed = Math.hypot(this.ball.vx, this.ball.vz);
        if (
          this.phaseTimer <= 0 ||
          (this.phaseElapsed >= TIMINGS.SETTLE_MIN_TIME && allDone && !this.ball.curveActive && ballSpeed < 0.55)
        ) {
          this._startPlanPhase();
        }
      }
    } else if (this.phase === 'goal') {
      this.phaseTimer = Math.max(0, this.phaseTimer - dt);
      this._updateGoalCelebrationBall(dt);
      if (!this.isClientReplica && this.phaseTimer <= 0) {
        if (this.isGoldenGoal && this.goldenGoalWon) {
          this._finishMatch();
        } else if (!this.isGoldenGoal && this.matchClockSec >= TIMINGS.MATCH_REAL_DURATION) {
          this._finishMatch();
        } else if (!this.isGoldenGoal && !this.halftimeTriggered && this.matchClockSec >= TIMINGS.HALFTIME_REAL_SEC) {
          this._triggerHalftime();
        } else {
          const nextKickoff = this.lastScorerTeam === 'blue' ? 'red' : 'blue';
          this.turnNumber += 1;
          this._setupKickoff(nextKickoff);
        }
      }
    } else if (this.phase === 'halftime') {
      this.phaseTimer = Math.max(0, this.phaseTimer - dt);
      if (!this.isClientReplica && this.phaseTimer <= 0) {
        this.turnNumber += 1;
        this._setupKickoff('red');
      }
    } else if (this.phase === 'golden_goal_intro') {
      this.phaseTimer = Math.max(0, this.phaseTimer - dt);
      if (!this.isClientReplica && this.phaseTimer <= 0) {
        this.turnNumber += 1;
        this._setupKickoff('blue');
      }
    } else if (this.phase === 'restart_pause') {
      this.phaseTimer = Math.max(0, this.phaseTimer - dt);
      if (!this.isClientReplica && this.phaseTimer <= 0) {
        this._applyPendingRestart();
      }
    }
  }

  _scheduleRestart(info) {
    if (this.isClientReplica || this.phase !== 'push') return;
    this.pendingRestart = { ...info };
    this.phase = 'restart_pause';
    this.phaseDuration = TIMINGS.RESTART_BANNER_DURATION || 1.05;
    this.phaseTimer = TIMINGS.RESTART_BANNER_DURATION || 1.05;
    this.phaseElapsed = 0;
    this.ball.curveActive = false;
    this.ball.vx = 0;
    this.ball.vz = 0;
    this.ball.vy = 0;
    this.ball.ownerId = null;
    this.ball.trail = [];
    for (const p of this.players) {
      p.curveActive = false;
      p.vx = 0;
      p.vz = 0;
      p.plan = null;
    }
    this._emit('restart_banner', { kind: info.kind, team: info.team });
  }

  _applyPendingRestart() {
    const info = this.pendingRestart;
    this.pendingRestart = null;
    if (!info) {
      this._startPlanPhase();
      return;
    }
    const team = info.team === 'red' ? 'red' : 'blue';
    const oppTeam = team === 'blue' ? 'red' : 'blue';

    for (const p of this.players) {
      p.vx = 0;
      p.vz = 0;
      p.plan = null;
      p.firstTimeShot = null;
      p.curveActive = false;
      p.curveTable = null;
      p.curveDist = 0;
      p.gkHasBall = false;
      p.gkBallMode = null;
      p.gkDiveTimer = 0;
      p.gkJumpTimer = 0;
      p.gkRecoverTimer = 0;
      p.bumpOffX = 0;
      p.bumpOffZ = 0;
      p.bumpSlowTimer = 0;
      p.ready = p.role === 'gk';
    }

    if (info.mode === 'gk') {
      const gk = this.players.find((p) => p.team === team && p.role === 'gk');
      if (gk) {
        const defendSign = this.getTeamDefendSign(team);
        const arc = evalGkArc(this.pitch, team, 0, defendSign);
        gk.x = arc.x;
        gk.z = 0;
        gk.facing = arc.facing;
        gk.gkHasBall = true;
        gk.gkBallMode = this.realisticRules && info.kind === 'out' ? 'feet' : 'hands';
        gk.ready = false;
        this.ball.ownerId = gk.id;
        this._recordBallTouch(gk);
        this._snapBallToOwner(gk);

        // Gently nudge ONLY opposing players inside restarting GK's penalty box just outside
        const boxDepth = this.pitch.penaltyL + 1.35;
        for (const op of this.players) {
          if (op.team !== oppTeam || op.role !== 'outfield') continue;
          const inBoxX = defendSign < 0
            ? op.x < -this.pitch.halfL + boxDepth
            : op.x > this.pitch.halfL - boxDepth;
          const inBoxZ = Math.abs(op.z) <= this.pitch.penaltyW + 0.6;
          if (inBoxX && inBoxZ) {
            op.x = defendSign < 0 ? -this.pitch.halfL + boxDepth : this.pitch.halfL - boxDepth;
          }
        }
      }
    } else if (info.kind === 'throw_in') {
      const sz = info.exitZ >= 0 ? 1 : -1;
      const sx = clamp(info.exitX || 0, -this.pitch.halfL + 1.2, this.pitch.halfL - 1.2);
      const spotZ = sz * (this.pitch.halfW - 0.55);
      const takers = this.players.filter((p) => p.team === team && p.role === 'outfield');
      takers.sort((a, b) => dist2D(a.x, a.z, sx, spotZ) - dist2D(b.x, b.z, sx, spotZ));
      const taker = takers[0];
      if (taker) {
        taker.x = sx;
        taker.z = spotZ;
        taker.facing = sz > 0 ? -Math.PI / 2 : Math.PI / 2;
        this.ball.ownerId = taker.id;
        this._recordBallTouch(taker);
        this._snapBallToOwner(taker);
        // Push opponents safely back from throw-in spot
        for (const op of this.players) {
          if (op.team !== oppTeam || op.role !== 'outfield') continue;
          const dx = op.x - sx;
          const dz = op.z - spotZ;
          const d = Math.hypot(dx, dz);
          if (d < 3.8) {
            const nx = d > 1e-4 ? dx / d : 0;
            const nz = d > 1e-4 ? dz / d : -sz;
            op.x = clamp(sx + nx * 3.8, -this.pitch.halfL + 1.0, this.pitch.halfL - 1.0);
            op.z = clamp(spotZ + nz * 3.8, -this.pitch.halfW + 1.0, this.pitch.halfW - 1.0);
          }
        }
      }
    } else if (info.kind === 'corner' && info.mode === 'corner_arc') {
      const signX = info.exitX >= 0 ? 1 : -1;
      const signZ = info.exitZ >= 0 ? 1 : -1;
      const cx = signX * (this.pitch.halfL - 0.65);
      const cz = signZ * (this.pitch.halfW - 0.65);
      const takers = this.players.filter((p) => p.team === team && p.role === 'outfield');
      takers.sort((a, b) => dist2D(a.x, a.z, cx, cz) - dist2D(b.x, b.z, cx, cz));
      const taker = takers[0];
      if (taker) {
        taker.x = cx;
        taker.z = cz;
        taker.facing = Math.atan2(-signZ, -signX * 0.5);
        this.ball.ownerId = taker.id;
        this._recordBallTouch(taker);
        this._snapBallToOwner(taker);
        // Push defenders outside corner baraj radius (4.5 units)
        for (const op of this.players) {
          if (op.team !== oppTeam || op.role !== 'outfield') continue;
          const dx = op.x - cx;
          const dz = op.z - cz;
          const d = Math.hypot(dx, dz);
          if (d < 4.5) {
            const nx = d > 1e-4 ? dx / d : -signX * Math.SQRT1_2;
            const nz = d > 1e-4 ? dz / d : -signZ * Math.SQRT1_2;
            op.x = clamp(cx + nx * 4.5, -this.pitch.halfL + 1.0, this.pitch.halfL - 1.0);
            op.z = clamp(cz + nz * 4.5, -this.pitch.halfW + 1.0, this.pitch.halfW - 1.0);
          }
        }
      }
    }

    this.ball.curveActive = false;
    this.ball.trail = [];
    this.phase = 'plan';
    this.phaseDuration = TIMINGS.PLAN_DURATION;
    this.phaseTimer = TIMINGS.PLAN_DURATION;
    this.phaseElapsed = 0;
    this.turnNumber += 1;
    this.aiPlannedThisTurn = false;
    this._emit('phase_plan', { turn: this.turnNumber });
  }

  _startGoldenGoal() {
    this.isGoldenGoal = true;
    this.goldenGoalWon = false;
    this.matchClockSec = TIMINGS.MATCH_REAL_DURATION;
    this.phase = 'golden_goal_intro';
    this.phaseDuration = TIMINGS.GOLDEN_GOAL_BANNER_DURATION || 2.4;
    this.phaseTimer = TIMINGS.GOLDEN_GOAL_BANNER_DURATION || 2.4;
    this.phaseElapsed = 0;
    for (const p of this.players) {
      p.plan = null;
      p.firstTimeShot = null;
      p.curveActive = false;
      p.curveTable = null;
      p.curveDist = 0;
      p.vx = 0;
      p.vz = 0;
    }
    this.ball.curveActive = false;
    this.ball.ownerId = null;
    this.ball.vx = 0;
    this.ball.vz = 0;
    this.ball.vy = 0;
    this.ball.trail = [];
    this._emit('golden_goal_start', {});
  }

  _triggerHalftime() {
    this.halftimeTriggered = true;
    this.half = 2;
    this.sidesSwapped = true;
    this.matchClockSec = TIMINGS.HALFTIME_REAL_SEC;
    this.phase = 'halftime';
    this.phaseDuration = TIMINGS.HALFTIME_BANNER_DURATION;
    this.phaseTimer = TIMINGS.HALFTIME_BANNER_DURATION;
    this.phaseElapsed = 0;
    for (const p of this.players) {
      p.plan = null;
      p.firstTimeShot = null;
      p.curveActive = false;
      p.curveTable = null;
      p.curveDist = 0;
      p.vx = 0;
      p.vz = 0;
      p.bumpOffX = 0;
      p.bumpOffZ = 0;
      p.bumpSlowTimer = 0;
    }
    this.ball.curveActive = false;
    this.ball.ownerId = null;
    this.ball.vx = 0;
    this.ball.vz = 0;
    this.ball.vy = 0;
    this.ball.trail = [];
    this._emit('halftime', { half: 2, sidesSwapped: true });
  }

  _finishMatch() {
    // Knockout tiebreaker: tied at 90' -> Golden Goal sudden-death overtime (no draws!)
    if (this.isKnockout && this.score.blue === this.score.red && !this.isGoldenGoal) {
      this._startGoldenGoal();
      return;
    }
    this.matchClockSec = TIMINGS.MATCH_REAL_DURATION;
    this.phase = 'match_end';
    this.phaseTimer = 0;
    this.winnerTeam =
      this.score.blue > this.score.red
        ? 'blue'
        : this.score.red > this.score.blue
          ? 'red'
          : 'draw';
    this.ball.curveActive = false;
    this.ball.ownerId = null;
    this.ball.vx = 0;
    this.ball.vz = 0;
    for (const p of this.players) {
      p.plan = null;
      p.firstTimeShot = null;
      p.curveActive = false;
      p.vx = 0;
      p.vz = 0;
    }
    this._emit('match_end', {
      winner: this.winnerTeam,
      score: { ...this.score },
      goldenGoal: this.goldenGoalWon,
    });
  }

  _startPlanPhase() {
    this.phase = 'plan';
    this.phaseDuration = TIMINGS.PLAN_DURATION;
    this.phaseTimer = TIMINGS.PLAN_DURATION;
    this.phaseElapsed = 0;
    this.turnNumber += 1;
    this.aiPlannedThisTurn = false;

    for (const p of this.players) {
      p.plan = null;
      p.firstTimeShot = null;
      p.curveActive = false;
      p.curveTable = null;
      p.curveDist = 0;
      p.ready = p.role === 'gk';
      p.vx *= 0.25;
      p.vz *= 0.25;
    }
    // Keep ball momentum gently damped into next planning phase.
    // In Sokak (no nets), spot any missed ball that rolled past the endline cleanly back in play.
    if (!this.ball.ownerId) {
      const r = PHYSICS.BALL_RADIUS;
      if (this.arena === 'sokak' && Math.abs(this.ball.x) > this.pitch.halfL - r) {
        const s = Math.sign(this.ball.x) || 1;
        this.ball.x = s * (this.pitch.halfL - 2.2);
        this.ball.z = clamp(this.ball.z, -this.pitch.halfW + 1.5, this.pitch.halfW - 1.5);
        this.ball.vx = 0;
        this.ball.vz = 0;
        this.ball.vy = 0;
        this.ball.y = r;
      } else {
        this.ball.vx *= 0.45;
        this.ball.vz *= 0.45;
        if (Math.hypot(this.ball.vx, this.ball.vz) < 0.4) {
          this.ball.vx = 0;
          this.ball.vz = 0;
        }
      }
    }
    this.ball.curveActive = false;
    this.ball.trail = [];
    this._emit('phase_plan', { turn: this.turnNumber });
  }

  _startPushPhase() {
    this.phase = 'push';
    this.phaseDuration = TIMINGS.EXEC_DURATION;
    this.phaseTimer = TIMINGS.EXEC_DURATION;
    this.phaseElapsed = 0;
    this.isKickoffTurn = false;
    this.ball.trail = [];

    for (const p of this.players) {
      if (!p.plan) continue;
      const isCarrier = this.ball.ownerId === p.id;
      if (p.role === 'gk') {
        if (!isCarrier) {
          p.plan = null;
          continue;
        }
        const gkPlan = clampCurvePlan({ ...p.plan, p0: { x: p.x, z: p.z } }, this.pitch);
        if (gkPlan && (gkPlan.action === 'pass' || gkPlan.action === 'shoot')) {
          this._launchBallCurve(p, gkPlan);
          const tan = buildArcLengthTable(gkPlan.p0, gkPlan.p1, gkPlan.p2, 10).sampleAtDistance(0.1);
          p.facing = Math.atan2(tan.tz, tan.tx);
          p.kickAnim = 1.0;
        }
        p.gkHasBall = false;
        p.gkBallMode = null;
        p.plan = null;
        p.ready = true;
        continue;
      }

      const plan = clampCurvePlan({ ...p.plan, p0: { x: p.x, z: p.z } }, this.pitch);
      if (!plan) continue;

      p.firstTimeShot = null;
      if (isCarrier && (plan.action === 'shoot' || plan.action === 'pass' || plan.action === 'first_time_shot')) {
        const launchPlan = plan.action === 'first_time_shot' ? { ...plan, action: 'shoot' } : plan;
        this._launchBallCurve(p, launchPlan);
        // Subtle follow-through lunge step by the kicker
        const tan = buildArcLengthTable(launchPlan.p0, launchPlan.p1, launchPlan.p2, 10).sampleAtDistance(0.1);
        p.facing = Math.atan2(tan.tz, tan.tx);
        p.vx = tan.tx * 2.5;
        p.vz = tan.tz * 2.5;
        p.kickAnim = 1.0;
        p.plan = null;
      } else if (!isCarrier && plan.action === 'first_time_shot') {
        // Arm Event-Chained One-Touch Shot ("Gelişine Şut") — hold ready stance inside the box!
        p.firstTimeShot = plan;
        p.ftsOriginX = p.x;
        p.ftsOriginZ = p.z;
        p.curveActive = false;
        p.curveTable = null;
        p.curveDist = 0;
        p.curveMaxDist = 0;
        const aimAngle = Math.atan2(plan.p2.z - p.z, plan.p2.x - p.x);
        p.facing = aimAngle;
        p.vx = 0;
        p.vz = 0;
        p.plan = null;
      } else {
        // Movement or Dribble
        const table = buildArcLengthTable(plan.p0, plan.p1, plan.p2, 32);
        p.curveTable = table;
        p.curveDist = 0;
        p.curveMaxDist = table.totalLength;
        p.curveActive = true;
        const baseSpeed = plan.action === 'dribble' ? PHYSICS.PLAYER_DRIBBLE_SPEED : PHYSICS.PLAYER_RUN_SPEED;
        // Scale speed gently so long paths finish within EXEC_DURATION while short paths feel snappy
        const idealSpeed = table.totalLength / Math.max(0.85, TIMINGS.EXEC_DURATION * 0.68);
        p.curveSpeed = clamp(Math.max(baseSpeed * 0.72, idealSpeed), baseSpeed * 0.55, baseSpeed * 1.48);
        p.plan = null;
      }
    }

    this._emit('phase_push', { turn: this.turnNumber });
  }

  _recordBallTouch(player) {
    if (!player) return;
    const prev = this.ball.lastTouch;
    if (prev && prev.team !== player.team) {
      // Opponent intercepted, tackled, saved, or struck the ball: clear previous assist chain!
      this.ball.prevTouch = null;
    } else if (prev && prev.team === player.team && prev.playerId !== player.id) {
      this.ball.prevTouch = prev;
    }
    this.ball.lastTouch = {
      playerId: player.id,
      team: player.team,
      uid: player.uid || null,
      name: player.name || (player.team === 'blue' ? 'Mavi' : 'Kırmızı'),
    };
    this.ball.lastTouchTeam = player.team;
  }

  _launchBallCurve(player, plan, eventType = null) {
    const table = buildArcLengthTable(plan.p0, plan.p1, plan.p2, 36);
    const isShoot = plan.action === 'shoot' || plan.action === 'first_time_shot';
    const lp = computeBallLaunchParams(
      plan.action,
      table.totalLength,
      plan.hitX || 0,
      plan.hitY || 0,
      !isShoot ? (plan.passSpeed || null) : null,
      plan.goalDistFrac !== undefined ? plan.goalDistFrac : null
    );

    const startSample = table.sampleAtDistance(0.1);
    if (player.role === 'gk') {
      player.gkHasBall = false;
      player.gkBallMode = null;
    }
    this.ball.ownerId = null;
    this._recordBallTouch(player);
    this.ball.kickImmunityId = player.id;
    this.ball.kickImmunityTimer = PHYSICS.KICK_IMMUNITY_TIME;
    this.ball.curveActive = true;
    this.ball.curveTable = table;
    this.ball.curveDist = 0.05;
    this.ball.curveSpeed = lp.speed;
    this.ball.curveAction = isShoot ? 'shoot' : 'pass';
    this.ball.dragMult = lp.dragMult;
    this.ball.backspin = lp.backspin;
    this.ball.topspin = lp.topspin;
    this.ball.vx = startSample.tx * lp.speed;
    this.ball.vz = startSample.tz * lp.speed;
    this.ball.vy = lp.vy;
    this.ball.outHighEmitted = false;
    this.ball.spin = (plan.hitX || 0) * (isShoot ? 18 : 10);

    this._emit(eventType || (isShoot ? 'kick' : 'pass'), {
      team: player.team,
      x: this.ball.x,
      z: this.ball.z,
      power: lp.powerFrac,
      curved: Math.abs(plan.hitX || 0) > 0.12,
      chipped: (plan.hitY || 0) < -0.2,
    });
  }

  _getSokakRunoff() {
    return this.pitch.halfL * 0.56;
  }

  _updateGoalkeepers(dt) {
    for (const gk of this.players) {
      if (gk.role !== 'gk') continue;
      // Anchor GK calmly during distribution planning turn (hands or back-pass feet)
      if (this.phase === 'plan' && this.ball.ownerId === gk.id) {
        gk.vx = 0;
        gk.vz = 0;
        continue;
      }
      const defendSign = this.getTeamDefendSign(gk.team);
      const curArc = evalGkArc(this.pitch, gk.team, gk.z, defendSign);
      const maxZ = curArc.maxZ;
      gk.x = curArc.x;
      gk.facing = curArc.facing;

      // Bot GK predicts horizontal (x, z) AND vertical (y) intercept for aerial/lofted shots
      // and triggers lateral dives or vertical upward jumps accordingly!
      if (gk.isBot) {
        const oppScale = gk.team === 'red' ? clamp(this.aiDifficulty, 0.85, 1.3) : 1.0;
        const gkDelay = PHYSICS.GK_AI_REACTION_DELAY / oppScale;
        const dBall = this._getDelayedBall(gkDelay);
        const headingToward =
          (defendSign < 0 && dBall.vx < -1.2) ||
          (defendSign > 0 && dBall.vx > 1.2);

        let targetZ = 0;
        let trackingShot = false;
        if (headingToward) {
          const timeToGoal = Math.abs((curArc.x - dBall.x) / (dBall.vx || -1));
          if (timeToGoal < 1.35) {
            trackingShot = true;
            let predictedZ = dBall.z + dBall.vz * timeToGoal * 0.9;
            // If ball is actively following a curved Bezier path, sample horizontal curve intercept!
            if (this.ball.curveActive && this.ball.curveTable) {
              const totalL = this.ball.curveTable.totalLength;
              const startD = this.ball.curveDist || 0;
              let bestDx = Infinity;
              const steps = 16;
              for (let s = 0; s <= steps; s++) {
                const sd = startD + ((totalL - startD) * s) / steps;
                const pt = this.ball.curveTable.sampleAtDistance(sd);
                const errX = Math.abs(pt.x - curArc.x);
                if (errX < bestDx) {
                  bestDx = errX;
                  predictedZ = pt.z;
                }
              }
            }
            predictedZ += Math.sin(this.simTime * 2.9 + (gk.team === 'blue' ? 0 : 1.7)) * (0.14 / oppScale);
            targetZ = clamp(predictedZ, -maxZ, maxZ);

            // Vertical high-ball jump save prediction when shot passes above GK's head below crossbar!
            const predictedY = Math.max(
              PHYSICS.BALL_RADIUS,
              this.ball.y + this.ball.vy * timeToGoal - 0.5 * PHYSICS.GRAVITY * timeToGoal * timeToGoal
            );
            const barY = this.pitch.goalHeight || 3.15;
            if (
              timeToGoal < 0.58 &&
              Math.abs(targetZ - gk.z) <= 1.3 &&
              predictedY >= 1.5 &&
              predictedY <= barY + 0.15 &&
              gk.gkDiveCooldown <= 0 &&
              (gk.gkJumpTimer || 0) <= 0 &&
              (gk.gkRecoverTimer || 0) <= 0
            ) {
              this._triggerGkDive(gk, 0, true);
            } else if (
              Math.abs(dBall.vx) > 7.5 / Math.sqrt(oppScale) &&
              Math.abs(targetZ - gk.z) > 0.75 &&
              timeToGoal < 0.72 &&
              gk.gkDiveCooldown <= 0 &&
              (gk.gkJumpTimer || 0) <= 0 &&
              (gk.gkRecoverTimer || 0) <= 0
            ) {
              this._triggerGkDive(gk, Math.sign(targetZ - gk.z), false);
            }
          }
        }
        if (!trackingShot) {
          targetZ = clamp(dBall.z * 0.6, -maxZ * 0.75, maxZ * 0.75);
        }

        gk.gkTargetZ = targetZ;
        gk.gkUseTarget = true;
      }

      let desiredVz = 0;
      let rate = PHYSICS.GK_DECEL;
      if (gk.gkDiveTimer > 0) {
        const diveDur = PHYSICS.GK_DIVE_DURATION || 0.36;
        const midRem = Math.max(0, gk.gkDiveTimer - dt * 0.5);
        gk.gkDiveTimer = Math.max(0, gk.gkDiveTimer - dt);
        if (gk.gkDiveDir !== 0) {
          // Quadratic ease-out lateral displacement: ~21% of goal width over ~0.36s
          const diveDist = this.pitch.goalHalfW * 2 * (PHYSICS.GK_DIVE_GOAL_FRAC || 0.21);
          const remFrac = clamp(midRem / diveDur, 0, 1);
          desiredVz = gk.gkDiveDir * ((2 * diveDist) / diveDur) * remFrac;
          rate = 140.0;
        } else {
          desiredVz = 0;
          rate = PHYSICS.GK_DECEL * 3.0;
        }
        if (gk.gkDiveTimer <= 0) {
          gk.gkRecoverTimer = PHYSICS.GK_RECOVER_DURATION || 0.22;
        }
      } else if ((gk.gkRecoverTimer || 0) > 0) {
        gk.gkRecoverTimer = Math.max(0, gk.gkRecoverTimer - dt);
        desiredVz = 0;
        rate = PHYSICS.GK_DECEL * 1.8;
      } else if (gk.gkUseTarget) {
        const diff = gk.gkTargetZ - gk.z;
        desiredVz = clamp(diff * 5.2, -PHYSICS.GK_SPEED, PHYSICS.GK_SPEED);
        const speedingUp = Math.abs(desiredVz) > Math.abs(gk.vz) && (gk.vz === 0 || Math.sign(desiredVz) === Math.sign(gk.vz));
        rate = speedingUp ? PHYSICS.GK_ACCEL : PHYSICS.GK_DECEL;
      } else if (Math.abs(gk.gkInputDir) > 0.01) {
        desiredVz = gk.gkInputDir * PHYSICS.GK_SPEED;
        const speedingUp = Math.abs(desiredVz) > Math.abs(gk.vz) && (gk.vz === 0 || Math.sign(desiredVz) === Math.sign(gk.vz));
        rate = speedingUp ? PHYSICS.GK_ACCEL : PHYSICS.GK_DECEL;
      }

      // Smooth acceleration / deceleration inertia instead of instant snapping
      gk.vz += clamp(desiredVz - gk.vz, -rate * dt, rate * dt);
      gk.z += gk.vz * dt;
      if (gk.z < -maxZ) {
        gk.z = -maxZ;
        if (gk.vz < 0) gk.vz = 0;
      } else if (gk.z > maxZ) {
        gk.z = maxZ;
        if (gk.vz > 0) gk.vz = 0;
      }

      // Lock goalkeeper strictly onto the smooth curved arc facing outward into the pitch
      const nextArc = evalGkArc(this.pitch, gk.team, gk.z, defendSign);
      gk.vx = dt > 1e-5 ? (nextArc.x - gk.x) / dt : 0;
      gk.x = nextArc.x;
      gk.facing = nextArc.facing;

      if (Math.abs(gk.vz) > 0.35 && gk.gkDiveTimer <= 0) {
        gk.animPhase += Math.abs(gk.vz) * dt * 2.2;
      }
    }
  }

  _updatePushPhysics(dt) {
    // 1. Advance outfield players along their active Bezier curves or slide with friction
    for (const p of this.players) {
      if (p.role !== 'outfield') continue;

      if (p.curveActive && p.curveTable && p.stunnedTimer <= 0) {
        const prevX = p.x;
        const prevZ = p.z;
        const speedMult = p.bumpSlowTimer > 0 ? 0.72 : 1.0;
        const maxD = p.curveMaxDist > 0 ? Math.min(p.curveMaxDist, p.curveTable.totalLength) : p.curveTable.totalLength;
        p.curveDist += p.curveSpeed * speedMult * dt;
        if (p.curveDist >= maxD) {
          const endSample = p.curveTable.sampleAtDistance(maxD);
          p.x = endSample.x + (p.bumpOffX || 0);
          p.z = endSample.z + (p.bumpOffZ || 0);
          p.facing = Math.atan2(endSample.tz, endSample.tx);
          p.vx = endSample.tx * p.curveSpeed * speedMult * 0.28;
          p.vz = endSample.tz * p.curveSpeed * speedMult * 0.28;
          p.curveActive = false;
        } else {
          const s = p.curveTable.sampleAtDistance(p.curveDist);
          p.x = s.x + (p.bumpOffX || 0);
          p.z = s.z + (p.bumpOffZ || 0);
          p.facing = Math.atan2(s.tz, s.tx);
          p.vx = dt > 1e-5 ? (p.x - prevX) / dt : s.tx * p.curveSpeed * speedMult;
          p.vz = dt > 1e-5 ? (p.z - prevZ) / dt : s.tz * p.curveSpeed * speedMult;
        }
        p.animPhase += Math.hypot(p.vx, p.vz) * dt * 1.9;
      } else if (p.firstTimeShot && !this.ball.ownerId && this.ball.lastTouchTeam === p.team && p.stunnedTimer <= 0) {
        // Hold ready stance, taking a controlled intercept step onto an approaching teammate pass
        const db = Math.hypot(this.ball.x - p.x, this.ball.z - p.z);
        const origDist = Math.hypot(p.x - p.ftsOriginX, p.z - p.ftsOriginZ);
        const bSpd = Math.hypot(this.ball.vx, this.ball.vz);
        const approaching =
          bSpd < 1.2 ||
          ((this.ball.vx * (p.x - this.ball.x) + this.ball.vz * (p.z - this.ball.z)) / Math.max(1e-4, db * bSpd)) > 0.15;
        if (approaching && db < 3.6 && db > 0.32 && origDist < 1.65) {
          const sx = (this.ball.x - p.x) / db;
          const sz = (this.ball.z - p.z) / db;
          p.vx = sx * 5.2;
          p.vz = sz * 5.2;
          p.x += p.vx * dt;
          p.z += p.vz * dt;
          p.animPhase += 5.2 * dt * 1.4;
        } else {
          p.vx *= Math.exp(-PHYSICS.PLAYER_SLIDE_DRAG * dt);
          p.vz *= Math.exp(-PHYSICS.PLAYER_SLIDE_DRAG * dt);
          p.facing = Math.atan2(p.firstTimeShot.p2.z - p.z, p.firstTimeShot.p2.x - p.x);
        }
      } else {
        p.x += p.vx * dt;
        p.z += p.vz * dt;
        const decay = Math.exp(-PHYSICS.PLAYER_SLIDE_DRAG * dt);
        p.vx *= decay;
        p.vz *= decay;
        const spd = Math.hypot(p.vx, p.vz);
        if (spd > 0.5) {
          p.animPhase += spd * dt * 1.8;
          p.facing = Math.atan2(p.vz, p.vx);
        }
      }

      // Clamp outfield players within pitch walls + quarter-circle bumpers (skip in Realistic open pitch)
      const pad = p.radius + 0.08;
      if (!this.realisticRules) {
        if (p.x < -this.pitch.halfL + pad) {
          p.x = -this.pitch.halfL + pad;
          p.vx = Math.abs(p.vx) * 0.4;
        } else if (p.x > this.pitch.halfL - pad) {
          p.x = this.pitch.halfL - pad;
          p.vx = -Math.abs(p.vx) * 0.4;
        }
        if (p.z < -this.pitch.halfW + pad) {
          p.z = -this.pitch.halfW + pad;
          p.vz = Math.abs(p.vz) * 0.4;
        } else if (p.z > this.pitch.halfW - pad) {
          p.z = this.pitch.halfW - pad;
          p.vz = -Math.abs(p.vz) * 0.4;
        }
        const bev = resolveCornerBevel(p.x, p.z, this.pitch, p.radius + 0.08);
        if (bev.hit) {
          p.x = bev.x;
          p.z = bev.z;
          // Soft outward radial pinball bounce so players glide off circular corner bumpers smoothly
          const vn = p.vx * bev.nx + p.vz * bev.nz;
          if (vn < 0) {
            p.vx -= 1.6 * vn * bev.nx;
            p.vz -= 1.6 * vn * bev.nz;
            if (-vn > 0.4) {
              p.vx += bev.nx * 1.2;
              p.vz += bev.nz * 1.2;
            }
          } else {
            p.vx += bev.nx * 0.9;
            p.vz += bev.nz * 0.9;
          }
          if (p.curveActive) {
            p.bumpOffX = clamp((p.bumpOffX || 0) + bev.nx * 0.14, -0.95, 0.95);
            p.bumpOffZ = clamp((p.bumpOffZ || 0) + bev.nz * 0.14, -0.95, 0.95);
          }
        }
      } else {
        // Keep outfielders within generous touchline/endline apron in Realistic Mode
        p.x = clamp(p.x, -this.pitch.halfL - 1.5, this.pitch.halfL + 1.5);
        p.z = clamp(p.z, -this.pitch.halfW - 1.5, this.pitch.halfW + 1.5);
      }
    }

    // 2. Player-to-player elastic collisions with lateral sidestep push & moderate distance penalty
    for (let i = 0; i < this.players.length; i++) {
      for (let j = i + 1; j < this.players.length; j++) {
        const a = this.players[i];
        const b = this.players[j];
        if (a.role === 'gk' && b.role === 'gk') continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dz);
        const minDist = a.radius + b.radius;
        if (dist < minDist) {
          const nx = dist > 1e-5 ? dx / dist : 1;
          const nz = dist > 1e-5 ? dz / dist : 0;
          const overlap = minDist - dist;

          if (a.role === 'gk') {
            b.x += nx * overlap;
            b.z += nz * overlap;
            b.vx += nx * 4.5;
            b.vz += nz * 4.5;
            b.curveActive = false;
            continue;
          }
          if (b.role === 'gk') {
            a.x -= nx * overlap;
            a.z -= nz * overlap;
            a.vx -= nx * 4.5;
            a.vz -= nz * 4.5;
            a.curveActive = false;
            continue;
          }

          const spdA = Math.hypot(a.vx, a.vz);
          const spdB = Math.hypot(b.vx, b.vz);
          const aIsMover = spdA > 1.8 && spdB < 0.85;
          const bIsMover = spdB > 1.8 && spdA < 0.85;

          if (aIsMover || bIsMover) {
            // Lateral sidestep push: do NOT bulldoze stationary players straight forward!
            const mover = aIsMover ? a : b;
            const stat = aIsMover ? b : a;
            const mvSpd = aIsMover ? spdA : spdB;
            const mvx = mover.vx / (mvSpd || 1);
            const mvz = mover.vz / (mvSpd || 1);
            let px = -mvz;
            let pz = mvx;
            const toStatX = stat.x - mover.x;
            const toStatZ = stat.z - mover.z;
            if (px * toStatX + pz * toStatZ < 0) {
              px = -px;
              pz = -pz;
            }
            // Gently sidestep stationary player perpendicular to mover's path
            stat.x += px * overlap * 0.35;
            stat.z += pz * overlap * 0.35;
            stat.vx = px * 0.9;
            stat.vz = pz * 0.9;
            // Slide mover around the opposite lateral side cleanly
            mover.x -= px * overlap * 0.65;
            mover.z -= pz * overlap * 0.65;
            if (mover.curveActive) {
              mover.bumpOffX = clamp((mover.bumpOffX || 0) - px * 0.16, -0.85, 0.85);
              mover.bumpOffZ = clamp((mover.bumpOffZ || 0) - pz * 0.16, -0.85, 0.85);
            }
          } else {
            a.x -= nx * overlap * 0.5;
            a.z -= nz * overlap * 0.5;
            b.x += nx * overlap * 0.5;
            b.z += nz * overlap * 0.5;
          }

          const rvx = b.vx - a.vx;
          const rvz = b.vz - a.vz;
          const relNormal = rvx * nx + rvz * nz;
          if (relNormal < 0) {
            const impulse = Math.max(2.0, -relNormal * 0.72);
            a.bumpAnim = 1.0;
            b.bumpAnim = 1.0;
            a.bumpSlowTimer = 0.34;
            b.bumpSlowTimer = 0.34;

            // Moderate travel distance penalty (~25%–35% of remaining curve distance depending on angle)
            const applyDistPenalty = (p) => {
              if (!p.curveActive || (p.bumpCooldown || 0) > 0 || p.curveMaxDist <= p.curveDist) return;
              const pSpd = Math.hypot(p.vx, p.vz) || 1;
              const headOn = Math.abs((p.vx / pSpd) * nx + (p.vz / pSpd) * nz);
              const frac = lerp(0.24, 0.35, clamp(headOn, 0, 1));
              const rem = p.curveMaxDist - p.curveDist;
              p.curveMaxDist = Math.max(p.curveDist + 0.18, p.curveMaxDist - rem * frac);
              p.bumpCooldown = 0.25;
            };
            applyDistPenalty(a);
            applyDistPenalty(b);

            if (!aIsMover && !bIsMover) {
              if (a.curveActive) {
                a.bumpOffX = clamp((a.bumpOffX || 0) - nx * 0.2, -0.85, 0.85);
                a.bumpOffZ = clamp((a.bumpOffZ || 0) - nz * 0.2, -0.85, 0.85);
              } else {
                a.vx -= nx * impulse * 0.55;
                a.vz -= nz * impulse * 0.55;
              }
              if (b.curveActive) {
                b.bumpOffX = clamp((b.bumpOffX || 0) + nx * 0.2, -0.85, 0.85);
                b.bumpOffZ = clamp((b.bumpOffZ || 0) + nz * 0.2, -0.85, 0.85);
              } else {
                b.vx += nx * impulse * 0.55;
                b.vz += nz * impulse * 0.55;
              }
            }

            if (impulse > 2.8) {
              this._emit('bump', { x: (a.x + b.x) * 0.5, z: (a.z + b.z) * 0.5, intensity: clamp(impulse / 10, 0.3, 1) });
            }

            // Directional tackle / steal rule: ONLY front ±90° hemisphere (dot(carrierFwd, toTackler) >= 0)!
            if (a.team !== b.team && impulse >= PHYSICS.STEAL_BUMP_SPEED) {
              const trySteal = (carrier, tackler, toTx, toTz) => {
                const cfx = Math.cos(carrier.facing);
                const cfz = Math.sin(carrier.facing);
                if (cfx * toTx + cfz * toTz < 0) return false;
                carrier.pickupCooldown = 0.45;
                this.ball.ownerId = tackler.id;
                this._recordBallTouch(tackler);
                this._snapBallToOwner(tackler);
                this._emit('tackle', { team: tackler.team, x: tackler.x, z: tackler.z });
                return true;
              };
              if (this.ball.ownerId === a.id) {
                trySteal(a, b, nx, nz);
              } else if (this.ball.ownerId === b.id) {
                trySteal(b, a, -nx, -nz);
              }
            }
          }
        }
      }
    }

    // 3. Advance the ball
    const owner = this.ball.ownerId ? this.getPlayer(this.ball.ownerId) : null;
    if (owner) {
      this._snapBallToOwner(owner);
      this.ball.vx = owner.vx;
      this.ball.vz = owner.vz;
      this.ball.vy = 0;
      this.ball.y = PHYSICS.BALL_RADIUS;
    } else {
      if (this.ball.curveActive && this.ball.curveTable) {
        this.ball.curveDist += this.ball.curveSpeed * dt;
        const minCurveSpd = this.ball.curveAction === 'shoot' ? 9.5 : 5.5;
        this.ball.curveSpeed = Math.max(
          minCurveSpd,
          this.ball.curveSpeed * Math.exp(-0.28 * (this.ball.dragMult || 1) * dt)
        );
        if (this.ball.curveDist >= this.ball.curveTable.totalLength) {
          const endSample = this.ball.curveTable.sampleAtDistance(this.ball.curveTable.totalLength);
          this.ball.x = endSample.x;
          this.ball.z = endSample.z;
          this.ball.vx = endSample.tx * this.ball.curveSpeed * 0.88;
          this.ball.vz = endSample.tz * this.ball.curveSpeed * 0.88;
          this.ball.curveActive = false;
        } else {
          const s = this.ball.curveTable.sampleAtDistance(this.ball.curveDist);
          this.ball.x = s.x;
          this.ball.z = s.z;
          this.ball.vx = s.tx * this.ball.curveSpeed;
          this.ball.vz = s.tz * this.ball.curveSpeed;
        }
      } else {
        this.ball.x += this.ball.vx * dt;
        this.ball.z += this.ball.vz * dt;
        const drag = Math.exp(-PHYSICS.GRASS_DRAG * (this.ball.dragMult || 1) * dt);
        this.ball.vx *= drag;
        this.ball.vz *= drag;
      }

      // Vertical bounce physics + Halısaha overhead net ceiling + backspin brake on landing
      this.ball.vy -= PHYSICS.GRAVITY * dt;
      this.ball.y += this.ball.vy * dt;
      if (this.arena === 'halisaha' && !this.realisticRules) {
        const ceilY = (PHYSICS.HALISAHA_CEILING_Y || 5.4) - PHYSICS.BALL_RADIUS;
        if (this.ball.y >= ceilY && this.ball.vy > 0) {
          this.ball.y = ceilY;
          this.ball.vy = -this.ball.vy * 0.42;
          this.ball.vx *= 0.82;
          this.ball.vz *= 0.82;
          this.ball.curveActive = false;
          this._emit('bounce', { x: this.ball.x, z: this.ball.z });
        }
      }
      if (this.ball.y <= PHYSICS.BALL_RADIUS) {
        this.ball.y = PHYSICS.BALL_RADIUS;
        if (this.ball.vy < -2.2) {
          this.ball.vy = -this.ball.vy * PHYSICS.BALL_BOUNCE_Y;
          if (this.ball.backspin > 0) {
            const brake = Math.max(0.55, 1 - PHYSICS.BACKSPIN_BOUNCE_BRAKE * this.ball.backspin);
            this.ball.vx *= brake;
            this.ball.vz *= brake;
            this.ball.curveSpeed *= brake;
            this.ball.backspin *= 0.4;
          }
        } else {
          this.ball.vy = 0;
        }
      }

      // Record brief visual trail for fast / curved balls
      const spd = Math.hypot(this.ball.vx, this.ball.vz);
      if (this.ball.curveActive || spd > 10) {
        this.ball.trail.push({ x: this.ball.x, y: this.ball.y, z: this.ball.z });
        if (this.ball.trail.length > 18) this.ball.trail.shift();
      } else if (this.ball.trail.length > 0) {
        this.ball.trail.shift();
      }
    }

    // 4. Resolve Ball Collisions (Goalposts, Goalkeepers, Outfield, Walls, Goals)
    if (!this.ball.ownerId) {
      this._resolveBallGoalposts();
      this._resolveBallGoalkeepers();
      this._resolveBallOutfieldPickups();
      this._resolveBallWallsAndGoals();
    }
  }

  _snapBallToOwner(owner) {
    const fx = Math.cos(owner.facing);
    const fz = Math.sin(owner.facing);
    const inHands = owner.role === 'gk' && owner.gkBallMode === 'hands';
    const offset = inHands ? 0.72 : PHYSICS.POSSESSION_OFFSET;
    this.ball.x = owner.x + fx * offset;
    this.ball.z = owner.z + fz * offset;
    this.ball.y = inHands ? 0.96 : PHYSICS.BALL_RADIUS;
    // Keep owned ball inside pitch bounds & clear of corner bumpers (skip bumpers in Realistic Mode)
    const maxL = this.pitch.halfL - PHYSICS.BALL_RADIUS - 0.1;
    const maxW = this.pitch.halfW - PHYSICS.BALL_RADIUS - 0.1;
    this.ball.x = clamp(this.ball.x, -maxL, maxL);
    this.ball.z = clamp(this.ball.z, -maxW, maxW);
    if (!this.realisticRules) {
      const bev = resolveCornerBevel(this.ball.x, this.ball.z, this.pitch, PHYSICS.BALL_RADIUS + 0.06);
      if (bev.hit) {
        this.ball.x = bev.x;
        this.ball.z = bev.z;
      }
    }
  }

  _resolveBallGoalposts() {
    const posts = [
      { x: -this.pitch.halfL, z: -this.pitch.goalHalfW },
      { x: -this.pitch.halfL, z: this.pitch.goalHalfW },
      { x: this.pitch.halfL, z: -this.pitch.goalHalfW },
      { x: this.pitch.halfL, z: this.pitch.goalHalfW },
    ];
    for (const post of posts) {
      const dx = this.ball.x - post.x;
      const dz = this.ball.z - post.z;
      const dist = Math.hypot(dx, dz);
      const minDist = PHYSICS.BALL_RADIUS + PHYSICS.POST_RADIUS;
      if (dist < minDist) {
        const nx = dist > 1e-5 ? dx / dist : 1;
        const nz = dist > 1e-5 ? dz / dist : 0;
        this.ball.x = post.x + nx * minDist;
        this.ball.z = post.z + nz * minDist;
        const vn = this.ball.vx * nx + this.ball.vz * nz;
        if (vn < 0) {
          this.ball.vx -= (1 + PHYSICS.POST_RESTITUTION) * vn * nx;
          this.ball.vz -= (1 + PHYSICS.POST_RESTITUTION) * vn * nz;
        }
        this.ball.curveActive = false;
        this._emit('post', { x: post.x, z: post.z });
      }
    }
  }

  _resolveBallGoalkeepers() {
    for (const gk of this.players) {
      if (gk.role !== 'gk') continue;
      if (gk.id === this.ball.kickImmunityId && this.ball.kickImmunityTimer > 0) continue;
      // Generous aerial reach for vertical jump & lateral diving saves!
      const reachH =
        (gk.gkJumpTimer || 0) > 0
          ? (PHYSICS.GK_JUMP_REACH_HEIGHT || 3.22)
          : gk.gkDiveTimer > 0
            ? (PHYSICS.GK_DIVE_REACH_HEIGHT || 2.95)
            : PHYSICS.GK_REACH_HEIGHT;
      if (this.ball.y > reachH) continue;
      let dist;
      let dx;
      let dz;
      let minDist;

      if (gk.gkDiveTimer > 0) {
        const arc = evalGkArc(this.pitch, gk.team, gk.z, this.getTeamDefendSign(gk.team));
        let ax, az, bx, bz;
        if (gk.gkDiveDir === 0) {
          ax = gk.x - arc.tx * 0.65;
          az = gk.z - arc.tz * 0.65;
          bx = gk.x + arc.tx * 0.65;
          bz = gk.z + arc.tz * 0.65;
        } else {
          const d = Math.sign(gk.gkDiveDir);
          ax = gk.x - arc.tx * d * 0.15;
          az = gk.z - arc.tz * d * 0.15;
          bx = gk.x + arc.tx * d * 1.18;
          bz = gk.z + arc.tz * d * 1.18;
        }
        dist = minDistToSegment(ax, az, bx, bz, this.ball.x, this.ball.z);
        dx = this.ball.x - gk.x;
        dz = this.ball.z - gk.z;
        minDist = PHYSICS.BALL_RADIUS + gk.radius * 0.96;
      } else {
        dx = this.ball.x - gk.x;
        dz = this.ball.z - gk.z;
        dist = Math.hypot(dx, dz);
        minDist = PHYSICS.BALL_RADIUS + gk.radius + ((gk.gkJumpTimer || 0) > 0 ? 0.24 : 0.08);
      }

      if (dist < minDist) {
        const fromTeammate = (this.ball.lastTouch?.team || this.ball.lastTouchTeam) === gk.team;
        this.ball.ownerId = gk.id;
        this.ball.curveActive = false;
        this.ball.trail = [];
        this.ball.vx = 0;
        this.ball.vz = 0;
        this.ball.vy = 0;
        gk.gkHasBall = true;
        // Back-pass from teammate -> foot control only! Opponent shot/ball -> catch in hands!
        gk.gkBallMode = fromTeammate ? 'feet' : 'hands';
        gk.ready = false;
        this._recordBallTouch(gk);
        this._snapBallToOwner(gk);
        gk.kickAnim = 0.7;
        // Shorten remaining push timer cleanly so distribution planning starts promptly
        if (this.phase === 'push' && this.phaseTimer > 0.45) {
          this.phaseTimer = 0.45;
        }
        this._emit(fromTeammate ? 'pass' : 'save', {
          team: gk.team,
          x: this.ball.x,
          z: this.ball.z,
          diving: gk.gkDiveTimer > 0 || (gk.gkJumpTimer || 0) > 0,
        });
        return;
      }
    }
  }

  _resolveBallOutfieldPickups() {
    // First-time volley ("Gelişine Şut") check has a generous height & reach window!
    if (this.ball.y > PHYSICS.PLAYER_HEIGHT + 0.45) return;
    for (const p of this.players) {
      if (p.role !== 'outfield') continue;
      if (p.id === this.ball.kickImmunityId && this.ball.kickImmunityTimer > 0) continue;
      if (p.pickupCooldown > 0) continue;

      const dx = this.ball.x - p.x;
      const dz = this.ball.z - p.z;
      const dist = Math.hypot(dx, dz);

      // Event-Chained One-Touch Shot ("Gelişine Şut"): triggers automatically on teammate pass!
      if (p.firstTimeShot && this.ball.lastTouchTeam === p.team) {
        const volleyDist = p.radius + PHYSICS.BALL_RADIUS + 0.68;
        if (dist < volleyDist) {
          const fts = p.firstTimeShot;
          p.firstTimeShot = null;
          const liveShot = buildPlanFromAim(
            { x: this.ball.x, z: this.ball.z },
            fts.p2,
            'shoot',
            this.pitch,
            fts.hitX || 0,
            fts.hitY || 0
          );
          if (liveShot) {
            this._launchBallCurve(p, liveShot, 'first_time_shot');
            p.facing = Math.atan2(liveShot.p2.z - p.z, liveShot.p2.x - p.x);
            p.kickAnim = 1.0;
            // Guarantee enough remaining PUSH! time for the chained shot to reach goal / GK
            if (this.phaseTimer < 1.65) {
              this.phaseTimer = 1.65;
              this.phaseDuration = Math.max(this.phaseDuration, this.phaseElapsed + this.phaseTimer);
            }
            return;
          }
        }
      }

      if (this.ball.y > PHYSICS.PLAYER_HEIGHT) continue;
      const minDist = p.radius + PHYSICS.BALL_RADIUS + 0.14;
      if (dist < minDist) {
        const ballSpd = Math.hypot(this.ball.vx, this.ball.vz);
        // Very fast rocket shots bounce off defenders' bodies cleanly instead of magically gluing
        if (ballSpd > PHYSICS.BLOCK_SPEED_THRESHOLD && p.team !== this.ball.lastTouchTeam) {
          const nx = dist > 1e-5 ? dx / dist : 1;
          const nz = dist > 1e-5 ? dz / dist : 0;
          this.ball.x = p.x + nx * (minDist + 0.08);
          this.ball.z = p.z + nz * (minDist + 0.08);
          const vn = this.ball.vx * nx + this.ball.vz * nz;
          if (vn < 0) {
            this.ball.vx -= 1.65 * vn * nx;
            this.ball.vz -= 1.65 * vn * nz;
          }
          this.ball.vx *= 0.72;
          this.ball.vz *= 0.72;
          this.ball.curveActive = false;
          this._recordBallTouch(p);
          p.bumpAnim = 1.0;
          this._emit('bump', { x: this.ball.x, z: this.ball.z, intensity: 0.7 });
        } else {
          this.ball.ownerId = p.id;
          this._recordBallTouch(p);
          this.ball.curveActive = false;
          this.ball.trail = [];
          this._snapBallToOwner(p);
          p.kickAnim = 0.55;
        }
        return;
      }
    }
  }

  _resolveBallWallsAndGoals() {
    const r = PHYSICS.BALL_RADIUS;
    const isSokak = this.arena === 'sokak' && !this.realisticRules;
    const isHalisaha = this.arena === 'halisaha' && !this.realisticRules;
    const isOpenGoalLine = !isHalisaha && !this.realisticRules; // Sokak & Orman Normal Mode
    const inGoalMouthZ = Math.abs(this.ball.z) < this.pitch.goalHalfW - r * 0.25;
    const barY = this.pitch.goalHeight || 3.15;
    const crossingLeft = this.ball.x < -this.pitch.halfL - r * 0.35;
    const crossingRight = this.ball.x > this.pitch.halfL + r * 0.35;

    const handleGoalLineExit = (exitLeft) => {
      const attackingTeam = exitLeft
        ? (this.sidesSwapped ? 'blue' : 'red')
        : (this.sidesSwapped ? 'red' : 'blue');
      const defendingTeam = attackingTeam === 'blue' ? 'red' : 'blue';
      const ltTeam = this.ball.lastTouch?.team || this.ball.lastTouchTeam || attackingTeam;
      if (ltTeam === attackingTeam) {
        this._scheduleRestart({ kind: 'out', mode: 'gk', team: defendingTeam, exitX: this.ball.x, exitZ: this.ball.z });
      } else {
        this._scheduleRestart({
          kind: 'corner',
          mode: this.realisticRules ? 'corner_arc' : 'gk',
          team: attackingTeam,
          exitX: this.ball.x,
          exitZ: this.ball.z,
        });
      }
    };

    // 1. Goal Scoring & Goal-Line Exits
    if (crossingLeft || crossingRight) {
      const scoringTeam = crossingLeft
        ? (this.sidesSwapped ? 'blue' : 'red')
        : (this.sidesSwapped ? 'red' : 'blue');

      if (inGoalMouthZ) {
        if (this.ball.y <= barY) {
          if (!this.isClientReplica) this._registerGoal(scoringTeam);
          return;
        }
        if (isHalisaha) {
          if (this.ball.y <= barY + r * 0.85) {
            this.ball.x = crossingLeft ? -this.pitch.halfL + r : this.pitch.halfL - r;
            this.ball.vx = -this.ball.vx * PHYSICS.POST_RESTITUTION;
            this.ball.vy = Math.abs(this.ball.vy) * 0.35 + 1.5;
            this.ball.curveActive = false;
            this._emit('post', { x: this.ball.x, z: this.ball.z });
            return;
          }
          // Enclosed Halısaha cage rebounds high shots cleanly back into play — zero out/corner!
          this.ball.x = crossingLeft ? -this.pitch.halfL + r : this.pitch.halfL - r;
          this.ball.vx = -this.ball.vx * PHYSICS.WALL_RESTITUTION * 0.55;
          this.ball.curveActive = false;
          this._emit('bounce', { x: this.ball.x, z: this.ball.z });
          return;
        }
        if (this.ball.y > barY + r * 0.65) {
          handleGoalLineExit(crossingLeft);
          return;
        }
      } else if (this.realisticRules) {
        handleGoalLineExit(crossingLeft);
        return;
      } else if (isOpenGoalLine && this.ball.y > 1.65) {
        handleGoalLineExit(crossingLeft);
        return;
      }
    }

    // 2. Realistic Mode open sidelines -> Taç (Throw-in)
    if (this.realisticRules) {
      if (Math.abs(this.ball.z) > this.pitch.halfW + r * 0.45) {
        const ltTeam = this.ball.lastTouch?.team || this.ball.lastTouchTeam || 'blue';
        const throwTeam = ltTeam === 'blue' ? 'red' : 'blue';
        this._scheduleRestart({
          kind: 'throw_in',
          mode: 'throw_in',
          team: throwTeam,
          exitX: this.ball.x,
          exitZ: this.ball.z,
        });
      }
      return;
    }

    // 3. Normal Mode Sidelines (100% solid walls — never throw-ins!)
    const inSokakRunoff = isSokak && Math.abs(this.ball.x) > this.pitch.halfL + r;
    const sideBound = inSokakRunoff ? this.pitch.halfW + 1.85 : this.pitch.halfW;
    if (this.ball.z < -sideBound + r) {
      this.ball.z = -sideBound + r;
      if (this.ball.vz < 0) {
        this.ball.vz = -this.ball.vz * PHYSICS.WALL_RESTITUTION;
        this.ball.curveActive = false;
        this._emit('bounce', { x: this.ball.x, z: this.ball.z });
      }
    } else if (this.ball.z > sideBound - r) {
      this.ball.z = sideBound - r;
      if (this.ball.vz > 0) {
        this.ball.vz = -this.ball.vz * PHYSICS.WALL_RESTITUTION;
        this.ball.curveActive = false;
        this._emit('bounce', { x: this.ball.x, z: this.ball.z });
      }
    }

    // 4. End walls / Goal-flank parked cars (solid low walls in Normal Mode)
    if (!inGoalMouthZ) {
      if (isSokak) {
        const hitFlankCar = Math.abs(this.ball.z) >= this.pitch.goalHalfW + 0.1 && this.ball.y <= 1.55;
        if (hitFlankCar) {
          if (this.ball.x < -this.pitch.halfL + r && this.ball.x > -this.pitch.halfL - 1.2 && this.ball.vx < 0) {
            this.ball.x = -this.pitch.halfL + r;
            this.ball.vx = -this.ball.vx * PHYSICS.WALL_RESTITUTION;
            this.ball.curveActive = false;
            this._emit('bounce', { x: this.ball.x, z: this.ball.z });
          } else if (this.ball.x > this.pitch.halfL - r && this.ball.x < this.pitch.halfL + 1.2 && this.ball.vx > 0) {
            this.ball.x = this.pitch.halfL - r;
            this.ball.vx = -this.ball.vx * PHYSICS.WALL_RESTITUTION;
            this.ball.curveActive = false;
            this._emit('bounce', { x: this.ball.x, z: this.ball.z });
          }
        }
      } else {
        if (this.ball.x < -this.pitch.halfL + r) {
          this.ball.x = -this.pitch.halfL + r;
          if (this.ball.vx < 0) {
            this.ball.vx = -this.ball.vx * PHYSICS.WALL_RESTITUTION;
            this.ball.curveActive = false;
            this._emit('bounce', { x: this.ball.x, z: this.ball.z });
          }
        } else if (this.ball.x > this.pitch.halfL - r) {
          this.ball.x = this.pitch.halfL - r;
          if (this.ball.vx > 0) {
            this.ball.vx = -this.ball.vx * PHYSICS.WALL_RESTITUTION;
            this.ball.curveActive = false;
            this._emit('bounce', { x: this.ball.x, z: this.ball.z });
          }
        }
      }
    }

    // Outer street curb boundary behind both goals in Sokak
    if (isSokak) {
      const outerX = this.pitch.halfL + this._getSokakRunoff();
      if (this.ball.x < -outerX + r) {
        this.ball.x = -outerX + r;
        if (this.ball.vx < 0) {
          this.ball.vx = -this.ball.vx * 0.55;
          this.ball.curveActive = false;
          this._emit('bounce', { x: this.ball.x, z: this.ball.z });
        }
      } else if (this.ball.x > outerX - r) {
        this.ball.x = outerX - r;
        if (this.ball.vx > 0) {
          this.ball.vx = -this.ball.vx * 0.55;
          this.ball.curveActive = false;
          this._emit('bounce', { x: this.ball.x, z: this.ball.z });
        }
      }
    }

    // Circular Pinball Corner Bumpers (exact radial normal reflection; disabled in Realistic Mode!)
    if (!inSokakRunoff && !this.realisticRules) {
      const bev = resolveCornerBevel(this.ball.x, this.ball.z, this.pitch, r);
      if (bev.hit) {
        this.ball.x = bev.x;
        this.ball.z = bev.z;
        const vn = this.ball.vx * bev.nx + this.ball.vz * bev.nz;
        if (vn < 0) {
          const rest = 0.88;
          this.ball.vx -= (1 + rest) * vn * bev.nx;
          this.ball.vz -= (1 + rest) * vn * bev.nz;
          const spd = Math.hypot(this.ball.vx, this.ball.vz);
          if (spd < 2.2) {
            this.ball.vx = bev.nx * 2.2;
            this.ball.vz = bev.nz * 2.2;
          }
          this.ball.curveActive = false;
          this._emit('bounce', { x: this.ball.x, z: this.ball.z });
        }
      }
    }
  }

  _registerGoal(scoringTeam) {
    this.score[scoringTeam] += 1;
    this.lastScorerTeam = scoringTeam;
    this.ball.curveActive = false;
    this.ball.ownerId = null;
    if (this.arena === 'sokak') {
      // No net in Sokak: ball keeps realistic rolling/flying momentum into the behind-the-goal run-off!
      this.ball.vx *= 0.88;
      this.ball.vz *= 0.88;
    } else {
      this.ball.vx *= 0.25;
      this.ball.vz *= 0.25;
      this.ball.vy = 2.8;
    }

    const lt = this.ball.lastTouch;
    const pt = this.ball.prevTouch;
    const isOwnGoal = Boolean(lt && lt.team !== scoringTeam);
    const scorer = !isOwnGoal && lt && lt.team === scoringTeam ? lt : null;
    const assister =
      !isOwnGoal && scorer && pt && pt.team === scoringTeam && pt.playerId !== scorer.playerId
        ? pt
        : null;

    if (this.isGoldenGoal) {
      this.goldenGoalWon = true;
    }

    this._emit('goal', {
      team: scoringTeam,
      score: { ...this.score },
      isOwnGoal,
      goldenGoal: this.isGoldenGoal,
      scorerId: scorer ? scorer.playerId : null,
      scorerName: scorer ? scorer.name : null,
      scorerUid: scorer ? scorer.uid : null,
      assisterId: assister ? assister.playerId : null,
      assisterName: assister ? assister.name : null,
      assisterUid: assister ? assister.uid : null,
    });

    // 90-minute match clock: no first-to-5 early win — always celebrate and continue!
    this.phase = 'goal';
    this.phaseDuration = TIMINGS.GOAL_CELEBRATION_DURATION;
    this.phaseTimer = TIMINGS.GOAL_CELEBRATION_DURATION;
    this.phaseElapsed = 0;
  }

  _updateGoalCelebrationBall(dt) {
    const sign = this.lastScorerTeam ? this.getTeamAttackDir(this.lastScorerTeam) : 1;
    const isSokak = this.arena === 'sokak';
    this.ball.x += this.ball.vx * dt;
    this.ball.z += this.ball.vz * dt;
    const dragRate = isSokak ? 1.15 : 3.5;
    this.ball.vx *= Math.exp(-dragRate * dt);
    this.ball.vz *= Math.exp(-dragRate * dt);

    const minNetX = sign * (this.pitch.halfL + PHYSICS.BALL_RADIUS * 0.5);
    const maxDepth = isSokak ? this._getSokakRunoff() : this.pitch.goalDepth;
    const maxNetX = sign * (this.pitch.halfL + maxDepth - PHYSICS.BALL_RADIUS);
    if (sign > 0) {
      if (this.ball.x < minNetX) this.ball.x = minNetX;
      if (this.ball.x > maxNetX) {
        this.ball.x = maxNetX;
        this.ball.vx = -Math.abs(this.ball.vx) * 0.45;
      }
    } else {
      if (this.ball.x > minNetX) this.ball.x = minNetX;
      if (this.ball.x < maxNetX) {
        this.ball.x = maxNetX;
        this.ball.vx = Math.abs(this.ball.vx) * 0.45;
      }
    }
    const maxZ = isSokak ? this.pitch.halfW + 1.6 : this.pitch.goalHalfW - PHYSICS.BALL_RADIUS;
    this.ball.z = clamp(this.ball.z, -maxZ, maxZ);
    this.ball.vy -= PHYSICS.GRAVITY * dt;
    this.ball.y += this.ball.vy * dt;
    if (this.ball.y < PHYSICS.BALL_RADIUS) {
      this.ball.y = PHYSICS.BALL_RADIUS;
      this.ball.vy = -this.ball.vy * (isSokak ? 0.52 : 0.45);
    }
  }

  // ==================== TACTICAL ROLE-BASED BOT AI ====================
  // Dynamically assigns non-overlapping outfield roles per team every turn:
  // - 5v5 (4 outfield): chaser (Role 1) + support (Role 2) + runner (Role 3) + anchor (Role 4)
  // - 4v4 (3 outfield): chaser (Role 1) + hybrid_4v4 (Role 2/3) + anchor (Role 4)
  // - 3v3 (2 outfield): chaser (Role 1) + hybrid_3v3 (Role 2/4)
  // - 2v2 (1 outfield): chaser_2v2 (Role 1 / angle-cutting cover)
  // Humans closest to / contesting the ball automatically hold Role 1 so bots never crowd them.
  _computeAllBotPlans(onlyTeam = null) {
    const owner = this.ball.ownerId ? this.getPlayer(this.ball.ownerId) : null;
    const ballPred = {
      x: clamp(this.ball.x + (owner ? 0 : this.ball.vx * 0.35), -this.pitch.halfL + 1.2, this.pitch.halfL - 1.2),
      z: clamp(this.ball.z + (owner ? 0 : this.ball.vz * 0.35), -this.pitch.halfW + 1.2, this.pitch.halfW - 1.2),
    };

    const teamsToRun = onlyTeam ? [onlyTeam] : ['blue', 'red'];
    for (const team of teamsToRun) {
      const teamOutfield = this.players.filter((p) => p.team === team && p.role === 'outfield');
      const oppOutfield = this.players.filter((p) => p.team !== team && p.role === 'outfield');
      if (teamOutfield.length === 0) continue;

      const attackDir = this.getTeamAttackDir(team);
      const pitchLen = this.pitch.halfL * 2;
      const ownGoalX = -attackDir * this.pitch.halfL;
      const oppGoalX = attackDir * this.pitch.halfL;

      const roles = this._assignTeamRoles(team, teamOutfield, ballPred, owner, attackDir);
      const chaser = teamOutfield.find((p) => roles.get(p.id) === 'chaser' || roles.get(p.id) === 'chaser_2v2') || teamOutfield[0];
      const ownTeamHasBall = Boolean(owner && owner.team === team);
      const oppTeamHasBall = Boolean(owner && owner.team !== team);

      const ctx = {
        team,
        attackDir,
        pitchLen,
        ownGoalX,
        oppGoalX,
        owner,
        ownTeamHasBall,
        oppTeamHasBall,
        ballPred,
        teamOutfield,
        oppOutfield,
        roles,
        chaser,
      };

      // Save assigned role for inspection/debugging
      for (const p of teamOutfield) {
        p.aiRole = roles.get(p.id) || 'support';
      }

      // Track planned destinations so teammates spread out and Role 1 can pass into live runs
      const chosenTargets = [];
      const orderRank = {
        anchor: 0,
        support: 1,
        hybrid_3v3: 1,
        runner: 2,
        hybrid_4v4: 2,
        chaser: 3,
        chaser_2v2: 3,
      };
      const sorted = teamOutfield.slice().sort(
        (a, b) => (orderRank[a.aiRole] ?? 2) - (orderRank[b.aiRole] ?? 2)
      );

      for (const p of sorted) {
        if (!p.isBot) {
          if (p.plan?.p2) chosenTargets.push({ x: p.plan.p2.x, z: p.plan.p2.z, role: p.aiRole, id: p.id });
          continue;
        }

        let plan = null;
        if (this.ball.ownerId === p.id) {
          plan = this._aiPlanBallCarrier(p, ctx);
        } else if (
          ctx.ownTeamHasBall &&
          ctx.owner &&
          isInOpponentPenaltyBox(p, this.pitch, this.sidesSwapped) &&
          dist2D(p.x, p.z, ctx.owner.x, ctx.owner.z) <= PHYSICS.MAX_PASS_RANGE * 0.92 &&
          Math.random() < 0.72
        ) {
          // Bot inside opponent's penalty box can arm a first-time volley ("Gelişine Şut")!
          plan = this._aiPlanFirstTimeShot(p, ctx);
        } else {
          switch (p.aiRole) {
            case 'anchor':
              plan = this._aiPlanAnchor(p, ctx, chosenTargets);
              break;
            case 'support':
              plan = this._aiPlanSupport(p, ctx, chosenTargets);
              break;
            case 'runner':
              plan = this._aiPlanRunner(p, ctx, chosenTargets);
              break;
            case 'hybrid_4v4':
              plan = this._aiPlanHybrid4v4(p, ctx, chosenTargets);
              break;
            case 'hybrid_3v3':
              plan = this._aiPlanHybrid3v3(p, ctx, chosenTargets);
              break;
            case 'chaser_2v2':
              plan = this._aiPlanChaserOffBall(p, ctx, true);
              break;
            case 'chaser':
            default:
              plan = this._aiPlanChaserOffBall(p, ctx, false);
              break;
          }
        }

        if (!plan) {
          plan = this._buildBotMovePlan(p, { x: p.x + attackDir * 2.2, z: p.z }, attackDir, 0);
        }
        p.plan = plan;
        p.ready = true;
        if (plan?.p2) {
          chosenTargets.push({ x: plan.p2.x, z: plan.p2.z, role: p.aiRole, id: p.id });
        }
      }
    }

    // AI GK distribution plan when holding the ball (catch, restart, or teammate back-pass)
    for (const gk of this.players) {
      if (gk.role !== 'gk' || !gk.isBot || this.ball.ownerId !== gk.id || this.phase !== 'plan') continue;
      const mates = this.players.filter((m) => m.team === gk.team && m.role === 'outfield');
      if (mates.length === 0) continue;
      const opps = this.players.filter((o) => o.team !== gk.team && o.role === 'outfield');
      let bestTarget = null;
      let bestScore = -999;
      for (const m of mates) {
        const dest = m.plan?.p2 || { x: m.x, z: m.z };
        const d = dist2D(gk.x, gk.z, dest.x, dest.z);
        if (d > PHYSICS.MAX_PASS_RANGE * 0.95) continue;
        let oppClear = 99;
        for (const o of opps) {
          oppClear = Math.min(oppClear, minDistToSegment(gk.x, gk.z, dest.x, dest.z, o.x, o.z));
        }
        const score = Math.min(oppClear, 6) * 2.5 - Math.abs(d - 8) * 0.25;
        if (score > bestScore) {
          bestScore = score;
          bestTarget = dest;
        }
      }
      const chosen = bestTarget || { x: mates[0].x, z: mates[0].z };
      gk.plan = buildPlanFromAim({ x: gk.x, z: gk.z }, chosen, 'pass', this.pitch, 0, bestTarget ? -0.15 : -0.35);
      gk.ready = true;
    }
  }

  _isHumanTargetingBall(player, ballPred) {
    if (!player || player.isBot || !player.plan || player.plan.action !== 'move') return false;
    const endDist = dist2D(player.plan.p2.x, player.plan.p2.z, ballPred.x, ballPred.z);
    if (endDist <= 2.8) return true;
    const pathDist = minDistToSegment(
      player.plan.p0.x,
      player.plan.p0.z,
      player.plan.p2.x,
      player.plan.p2.z,
      ballPred.x,
      ballPred.z
    );
    return pathDist <= 1.9;
  }

  _assignTeamRoles(team, teamOutfield, ballPred, owner, attackDir) {
    const roles = new Map();
    const n = teamOutfield.length;

    if (n === 1) {
      roles.set(teamOutfield[0].id, 'chaser_2v2');
      return roles;
    }

    // 1. Role 1 — Single Ball Chaser with strict Human Intent Check!
    let chaser = null;
    if (owner && owner.team === team && owner.role === 'outfield') {
      chaser = owner;
    } else if (!owner) {
      // Loose ball: a human player occupies Role 1 ONLY if they are closest AND aimed toward the ball.
      // If the human aimed elsewhere, primed Gelişine Şut, or left no plan, the closest bot chases!
      const closestHuman = teamOutfield
        .filter((p) => !p.isBot)
        .sort((a, b) => dist2D(a.x, a.z, ballPred.x, ballPred.z) - dist2D(b.x, b.z, ballPred.x, ballPred.z))[0];
      const closestAny = teamOutfield
        .slice()
        .sort((a, b) => dist2D(a.x, a.z, ballPred.x, ballPred.z) - dist2D(b.x, b.z, ballPred.x, ballPred.z))[0];

      if (closestHuman && closestAny && closestHuman.id === closestAny.id && this._isHumanTargetingBall(closestHuman, ballPred)) {
        chaser = closestHuman;
      } else {
        const bots = teamOutfield.filter((p) => p.isBot);
        chaser = (bots.length > 0 ? bots : teamOutfield)
          .slice()
          .sort((a, b) => dist2D(a.x, a.z, ballPred.x, ballPred.z) - dist2D(b.x, b.z, ballPred.x, ballPred.z))[0];
      }
    } else {
      // Opponent owns the ball: closest teammate presses; if human aimed away, closest bot presses
      const eligible = teamOutfield.filter((p) => p.isBot || this._isHumanTargetingBall(p, ballPred));
      const pool = eligible.length > 0 ? eligible : teamOutfield;
      chaser = pool
        .slice()
        .sort((a, b) => dist2D(a.x, a.z, ballPred.x, ballPred.z) - dist2D(b.x, b.z, ballPred.x, ballPred.z))[0];
    }
    roles.set(chaser.id, 'chaser');

    const remaining = teamOutfield.filter((p) => p.id !== chaser.id);

    if (n === 2) {
      // 3v3: Role 1 (chaser) + Role 2/4 Hybrid
      roles.set(remaining[0].id, 'hybrid_3v3');
      return roles;
    }

    // Deepest remaining outfielder (smallest attackDir * x) takes Role 4 (Defensive Anchor)
    const sortedByDepth = remaining.slice().sort((a, b) => (a.x - b.x) * attackDir);
    const anchor = sortedByDepth[0];
    roles.set(anchor.id, 'anchor');

    const mids = remaining.filter((p) => p.id !== anchor.id);
    if (n === 3) {
      // 4v4: Role 1 (chaser) + Role 2/3 Hybrid + Role 4 (anchor)
      roles.set(mids[0].id, 'hybrid_4v4');
      return roles;
    }

    // 5v5 (4+ outfielders): closest remaining to chaser -> Role 2 (support), rest -> Role 3 (runner)
    mids.sort((a, b) => dist2D(a.x, a.z, chaser.x, chaser.z) - dist2D(b.x, b.z, chaser.x, chaser.z));
    roles.set(mids[0].id, 'support');
    for (let i = 1; i < mids.length; i++) {
      roles.set(mids[i].id, 'runner');
    }
    return roles;
  }

  /**
   * Builds a guaranteed valid non-null movement plan for an AI bot using the correct
   * buildPlanFromAim(p0, p2, 'move', pitch, 0, 0) signature and clamping to MAX_MOVE_DIST.
   */
  _buildBotMovePlan(bot, target, fallbackDirX = 1, fallbackDirZ = 0) {
    const p0 = { x: bot.x, z: bot.z };
    const maxD = PHYSICS.MAX_MOVE_DIST * 0.92;
    const minD = PHYSICS.MIN_PLAN_DIST * 1.4;
    const padX = this.pitch.halfL - PHYSICS.PLAYER_RADIUS - 0.55;
    const padZ = this.pitch.halfW - PHYSICS.PLAYER_RADIUS - 0.55;

    let dx = (target ? target.x : bot.x) - bot.x;
    let dz = (target ? target.z : bot.z) - bot.z;
    let d = Math.hypot(dx, dz);

    if (d > maxD) {
      const s = maxD / d;
      dx *= s;
      dz *= s;
      d = maxD;
    }

    let dest = {
      x: clamp(bot.x + dx, -padX, padX),
      z: clamp(bot.z + dz, -padZ, padZ),
    };

    let plan = buildPlanFromAim(p0, dest, 'move', this.pitch, 0, 0);
    if (plan) return plan;

    // Fallback: small deliberate tactical step away from walls so bots never freeze
    const fLen = Math.hypot(fallbackDirX, fallbackDirZ) || 1;
    const fx = fallbackDirX / fLen;
    const fz = fallbackDirZ / fLen;
    const candidates = [
      { x: fx, z: fz },
      { x: -bot.x, z: -bot.z },
      { x: -fz, z: fx },
      { x: fz, z: -fx },
    ];
    for (const dir of candidates) {
      const dl = Math.hypot(dir.x, dir.z) || 1;
      const stepDist = Math.max(minD, 1.45);
      const fd = {
        x: clamp(bot.x + (dir.x / dl) * stepDist, -padX, padX),
        z: clamp(bot.z + (dir.z / dl) * stepDist, -padZ, padZ),
      };
      plan = buildPlanFromAim(p0, fd, 'move', this.pitch, 0, 0);
      if (plan) return plan;
    }
    return null;
  }

  _aiPlanAnchor(bot, ctx) {
    const { attackDir, pitchLen, ownGoalX, ballPred, oppOutfield, chaser, oppTeamHasBall } = ctx;
    const minDistFromGoal = pitchLen * 0.2;
    const maxDistFromGoal = pitchLen * 0.3;

    // Check if an opponent has broken into the defensive third and isn't already closer to chaser
    const threatDistThresh = pitchLen * 0.34;
    const threats = oppOutfield
      .filter((o) => Math.abs(o.x - ownGoalX) < threatDistThresh)
      .sort((a, b) => Math.abs(a.x - ownGoalX) - Math.abs(b.x - ownGoalX));

    if (threats.length > 0 && oppTeamHasBall) {
      const threat = threats[0];
      const chaserDist = chaser ? dist2D(chaser.x, chaser.z, threat.x, threat.z) : 99;
      if (chaserDist > 3.2) {
        // Step up goal-side to cut off the breakaway opponent
        const intercept = {
          x: lerp(threat.x, ownGoalX, 0.28),
          z: threat.z * 0.72,
        };
        return this._buildBotMovePlan(bot, intercept, ownGoalX - bot.x, -bot.z);
      }
    }

    // Standard defensive anchor positioned along ball ↔ own goal center line (20%–30% from goal)
    const ballDistFromGoal = Math.abs(ballPred.x - ownGoalX);
    const anchorDepth = clamp(ballDistFromGoal * 0.45, minDistFromGoal, maxDistFromGoal);
    const frac = ballDistFromGoal > 0.5 ? clamp(anchorDepth / ballDistFromGoal, 0.18, 0.55) : 0.35;
    const dest = {
      x: ownGoalX + attackDir * anchorDepth,
      z: clamp(ballPred.z * Math.min(0.68, frac + 0.12), -this.pitch.halfW * 0.55, this.pitch.halfW * 0.55),
    };
    return this._buildBotMovePlan(bot, dest, dest.x - bot.x, dest.z - bot.z);
  }

  _getHumanHalfSign(teamOutfield) {
    const humans = (teamOutfield || []).filter((p) => !p.isBot && p.role === 'outfield');
    if (humans.length === 0) return 0;
    const h = humans[0];
    const refZ =
      h.plan && h.plan.p2 && (h.plan.action === 'move' || h.plan.action === 'dribble')
        ? h.plan.p2.z
        : h.z;
    if (Math.abs(refZ) < 0.35) {
      return h.z < 0 ? -1 : h.z > 0 ? 1 : 0;
    }
    return refZ < 0 ? -1 : 1;
  }

  _aiPlanSupport(bot, ctx, chosenTargets) {
    const { attackDir, pitchLen, ballPred, chaser, oppOutfield, oppTeamHasBall, teamOutfield } = ctx;
    const origin = chaser || { x: ballPred.x, z: ballPred.z };
    const humanHalf = this._getHumanHalfSign(teamOutfield);
    // Stop teammates from blindly retreating when the ball carrier checks backward to open space!
    const carrierCheckingBack = Boolean(
      chaser &&
      !chaser.isBot &&
      chaser.plan?.p2 &&
      (chaser.plan.p2.x - chaser.x) * attackDir < -0.6
    );
    const anchorX = carrierCheckingBack
      ? Math.max(origin.x * attackDir, ballPred.x * attackDir) * attackDir
      : origin.x;

    // Pressure-adaptive support distance:
    // High opponent pressure -> close short escape pass (15%–22% pitch length)
    // Low opponent pressure  -> wider, stretched passing lane (30%–40% pitch length)
    let nearestOppDist = 99;
    for (const opp of oppOutfield) {
      nearestOppDist = Math.min(nearestOppDist, dist2D(origin.x, origin.z, opp.x, opp.z));
    }
    const highPressure = nearestOppDist < pitchLen * 0.19;
    const laneDist = highPressure ? pitchLen * 0.185 : pitchLen * 0.35;
    const minAcceptDist = highPressure ? pitchLen * 0.12 : pitchLen * 0.22;
    const forwardBias = oppTeamHasBall
      ? -attackDir * pitchLen * 0.05
      : attackDir * pitchLen * (carrierCheckingBack ? 0.16 : (highPressure ? 0.05 : 0.11));
    const padX = this.pitch.halfL - 2.0;
    const padZ = this.pitch.halfW - 1.5;

    const candidates = [
      { x: anchorX + forwardBias, z: origin.z + laneDist * 0.9 },
      { x: anchorX + forwardBias, z: origin.z - laneDist * 0.9 },
      { x: anchorX + attackDir * laneDist * 0.72, z: origin.z + laneDist * 0.68 },
      { x: anchorX + attackDir * laneDist * 0.72, z: origin.z - laneDist * 0.68 },
      { x: anchorX + attackDir * laneDist * 0.96, z: origin.z + laneDist * 0.38 },
      { x: anchorX + attackDir * laneDist * 0.96, z: origin.z - laneDist * 0.38 },
      { x: anchorX - attackDir * laneDist * 0.35, z: origin.z + laneDist * 0.78 },
      { x: anchorX - attackDir * laneDist * 0.35, z: origin.z - laneDist * 0.78 },
    ];

    let bestDest = null;
    let bestScore = -999;

    for (const raw of candidates) {
      const cand = {
        x: clamp(raw.x, -padX, padX),
        z: clamp(raw.z, -padZ, padZ),
      };
      const distFromOrigin = dist2D(origin.x, origin.z, cand.x, cand.z);
      if (distFromOrigin < minAcceptDist) continue;

      let laneClear = 99;
      let oppClear = 99;
      for (const opp of oppOutfield) {
        laneClear = Math.min(laneClear, minDistToSegment(origin.x, origin.z, cand.x, cand.z, opp.x, opp.z));
        oppClear = Math.min(oppClear, dist2D(cand.x, cand.z, opp.x, opp.z));
      }

      let mateSpacing = 99;
      for (const t of chosenTargets) {
        if (t.id === bot.id) continue;
        mateSpacing = Math.min(mateSpacing, dist2D(cand.x, cand.z, t.x, t.z));
      }

      const travel = dist2D(bot.x, bot.z, cand.x, cand.z);
      const idealDist = Math.abs(distFromOrigin - laneDist);
      const humanHalfBonus =
        humanHalf !== 0
          ? cand.z * humanHalf < -0.6
            ? 2.4
            : cand.z * humanHalf > 0.6
              ? -3.5
              : 0
          : 0;
      const score =
        Math.min(laneClear, 5.5) * 2.4 +
        Math.min(oppClear, 6.0) * 1.3 +
        Math.min(mateSpacing, 6.0) * 0.9 -
        idealDist * 0.65 -
        travel * 0.22 +
        humanHalfBonus +
        ((cand.x - origin.x) * attackDir > 0 && !oppTeamHasBall ? 1.1 : 0);

      if (score > bestScore) {
        bestScore = score;
        bestDest = cand;
      }
    }

    const fallbackHalf = humanHalf !== 0 ? -humanHalf : (bot.z >= 0 ? 1 : -1);
    const finalDest = bestDest || {
      x: clamp(origin.x + forwardBias, -padX, padX),
      z: clamp(fallbackHalf * this.pitch.halfW * 0.52, -padZ, padZ),
    };
    return this._buildBotMovePlan(bot, finalDest, attackDir, fallbackHalf * 0.5);
  }

  _aiPlanRunner(bot, ctx, chosenTargets) {
    const { attackDir, oppGoalX, oppOutfield, ballPred, oppTeamHasBall, teamOutfield } = ctx;
    const padX = this.pitch.halfL - 2.3;
    const padZ = this.pitch.halfW - 1.5;
    const humanHalf = this._getHumanHalfSign(teamOutfield);

    // Identify opponent's deepest outfield defender
    let deepestOppX = oppGoalX - attackDir * 4.5;
    if (oppOutfield.length > 0) {
      deepestOppX = oppOutfield
        .slice()
        .sort((a, b) => (b.x - a.x) * attackDir)[0].x;
    }

    // Choose opposite half (weak side) from the human player so runner never crowds YOU!
    const supportTarget = chosenTargets.find((t) => t.role === 'support' || t.role === 'hybrid_3v3');
    let flankSign;
    if (humanHalf !== 0) {
      flankSign = -humanHalf;
    } else {
      let oppTopCount = 0;
      let oppBotCount = 0;
      for (const o of oppOutfield) {
        if (o.z < 0) oppTopCount += 1;
        else oppBotCount += 1;
      }
      flankSign = oppTopCount <= oppBotCount ? -1 : 1;
      if (supportTarget && Math.abs(supportTarget.z) > 1.2) {
        flankSign = -Math.sign(supportTarget.z);
      }
    }

    // When defending deep, hold a smart counter-attacking outlet past midfield on the weak side
    const defendingDeep = oppTeamHasBall && (ballPred.x * attackDir < -this.pitch.halfL * 0.28);
    let targetX;
    if (defendingDeep) {
      targetX = attackDir * this.pitch.halfL * 0.14;
    } else {
      const behindLine = deepestOppX + attackDir * 2.8;
      const goalApproach = oppGoalX - attackDir * 4.0;
      targetX = attackDir > 0
        ? clamp(Math.max(behindLine, ballPred.x + 4.8), -padX, goalApproach)
        : clamp(Math.min(behindLine, ballPred.x - 4.8), goalApproach, padX);
    }

    let dest = {
      x: clamp(targetX, -padX, padX),
      z: clamp(flankSign * this.pitch.halfW * 0.58, -padZ, padZ),
    };

    // Keep wide separation from Role 2 support player without flipping back into the human's half
    if (supportTarget && dist2D(dest.x, dest.z, supportTarget.x, supportTarget.z) < 5.0) {
      if (humanHalf !== 0) {
        const shiftX = (dest.x >= supportTarget.x ? 1 : -1) * 4.2;
        dest.x = clamp(dest.x + shiftX, -padX, padX);
        dest.z = clamp(flankSign * this.pitch.halfW * 0.62, -padZ, padZ);
      } else {
        dest.z = clamp(-Math.sign(supportTarget.z || 1) * this.pitch.halfW * 0.62, -padZ, padZ);
      }
    }

    return this._buildBotMovePlan(bot, dest, attackDir, flankSign * 0.4);
  }

  _aiPlanHybrid4v4(bot, ctx, chosenTargets) {
    const { attackDir, ballPred, ownTeamHasBall } = ctx;
    const inAttackingHalf = ballPred.x * attackDir > -1.0;
    if (ownTeamHasBall && inAttackingHalf) {
      return this._aiPlanRunner(bot, ctx, chosenTargets);
    }
    return this._aiPlanSupport(bot, ctx, chosenTargets);
  }

  _aiPlanHybrid3v3(bot, ctx, chosenTargets) {
    const { attackDir, ballPred, ownTeamHasBall, oppTeamHasBall, chaser } = ctx;
    if (ownTeamHasBall) {
      return this._aiPlanSupport(bot, ctx, chosenTargets);
    }
    if (oppTeamHasBall || (chaser && ballPred.x * attackDir < -this.pitch.halfL * 0.15)) {
      return this._aiPlanAnchor(bot, ctx);
    }
    // Loose midfield ball: give angled support slightly behind the chaser
    return this._aiPlanSupport(bot, ctx, chosenTargets);
  }

  _aiPlanChaserOffBall(bot, ctx, is2v2) {
    const { attackDir, ownGoalX, owner, oppTeamHasBall, ballPred } = ctx;

    // Loose ball: sprint cleanly through the predicted ball position to claim possession
    if (!owner) {
      let dest = { x: ballPred.x, z: ballPred.z };
      const d = dist2D(bot.x, bot.z, dest.x, dest.z);
      if (d < 1.35) {
        dest = {
          x: ballPred.x + attackDir * 1.4,
          z: ballPred.z,
        };
      }
      return this._buildBotMovePlan(bot, dest, dest.x - bot.x, dest.z - bot.z);
    }

    // 2v2 solo outfielder tracks back to cut shooting angle when opponent threatens
    if (is2v2 && oppTeamHasBall) {
      const oppDistToOwnGoal = Math.abs(owner.x - ownGoalX);
      const cutFactor = oppDistToOwnGoal < this.pitch.halfL * 0.95 ? 0.34 : 0.22;
      const dest = {
        x: lerp(owner.x, ownGoalX, cutFactor),
        z: owner.z * (1 - cutFactor * 0.65),
      };
      return this._buildBotMovePlan(bot, dest, ownGoalX - bot.x, -bot.z);
    }

    // Press opponent ball carrier slightly goal-side to contest & block direct shots
    if (oppTeamHasBall) {
      const dest = {
        x: owner.x - attackDir * 0.85,
        z: owner.z * 0.94,
      };
      return this._buildBotMovePlan(bot, dest, owner.x - bot.x, owner.z - bot.z);
    }

    // Fallback (should rarely happen if teammate holds ball and role was reassigned)
    return this._aiPlanSupport(bot, ctx, []);
  }

  _aiPlanFirstTimeShot(bot, ctx) {
    const { attackDir, oppGoalX } = ctx;
    const oppGk = this.players.find((p) => p.team !== bot.team && p.role === 'gk');
    const tz = oppGk && oppGk.z > 0 ? -this.pitch.goalHalfW * 0.68 : this.pitch.goalHalfW * 0.68;
    const hx = oppGk && oppGk.z > 0 ? 0.42 : -0.42;
    const hy = Math.random() < 0.28 ? -0.35 : 0.45;
    return buildPlanFromAim(
      { x: bot.x, z: bot.z },
      { x: oppGoalX + attackDir * 0.6, z: tz },
      'first_time_shot',
      this.pitch,
      hx,
      hy
    );
  }

  _aiPlanBallCarrier(bot, ctx) {
    const attackDir = ctx ? ctx.attackDir : this.getTeamAttackDir(bot.team);
    const pitchLen = this.pitch.halfL * 2;
    const goalX = attackDir * this.pitch.halfL;
    const distToGoal = Math.hypot(goalX - bot.x, -bot.z);
    const goalAngleDeg = computeGoalAngleDeg(bot.x, bot.z, goalX, this.pitch.goalHalfW);
    const opps = this.players.filter((p) => p.team !== bot.team);
    const oppGk = opps.find((p) => p.role === 'gk');
    const mates = this.players.filter((p) => p.team === bot.team && p.role === 'outfield' && p.id !== bot.id);

    // 0. Kickoff (Santra): always open with a controlled back/sideways pass to a teammate!
    if (this.isKickoffTurn && mates.length > 0) {
      const sortedMates = mates
        .slice()
        .sort((a, b) => dist2D(bot.x, bot.z, a.x, a.z) - dist2D(bot.x, bot.z, b.x, b.z));
      const targetMate = sortedMates[0];
      const kickDest = targetMate.plan?.p2 || { x: targetMate.x, z: targetMate.z };
      const kickPass = buildPlanFromAim({ x: bot.x, z: bot.z }, kickDest, 'pass', this.pitch, 0, 0);
      if (kickPass) return kickPass;
    }

    // 1. Smart Shot Filtering: reject shots that are too far (>55% pitch length),
    //    too narrow (<22° visible goal angle), or blocked by an opponent in the shot corridor!
    const canAttemptShot =
      distToGoal <= Math.min(PHYSICS.MAX_SHOT_RANGE * 0.92, pitchLen * 0.55) &&
      goalAngleDeg >= 22.0;

    if (canAttemptShot) {
      const oppScale = bot.team === 'red' ? clamp(this.aiDifficulty, 0.85, 1.3) : 1.0;
      const cornerSpread = oppScale >= 1.15 ? 0.78 : 0.72;
      const targetZs = [
        -this.pitch.goalHalfW * cornerSpread,
        this.pitch.goalHalfW * cornerSpread,
        oppGk && oppGk.z > 0 ? -this.pitch.goalHalfW * 0.56 : this.pitch.goalHalfW * 0.56,
      ];
      // Realistic (hitX, hitY) contact points: straight, subtle curl, driven low, or lofted chip
      const strikes = [
        [0, 0],
        [0.62, 0.1],
        [-0.62, 0.1],
        [0.32, 0.55],
        [-0.32, 0.55],
        [0, -0.68],
      ];
      let bestShot = null;
      let bestScore = -999;

      for (const tz of targetZs) {
        for (const [hx, hy] of strikes) {
          const plan = buildPlanFromAim(
            { x: bot.x, z: bot.z },
            { x: goalX + attackDir * 0.6, z: tz },
            'shoot',
            this.pitch,
            hx,
            hy
          );
          if (!plan) continue;
          const isChip = hy <= -0.5;
          let blocked = false;
          let minOppClear = 99;
          for (const opp of opps) {
            if (opp.role === 'gk') continue;
            const dCurve = minDistToCurve(plan, opp.x, opp.z, 14);
            const dBot = dist2D(bot.x, bot.z, opp.x, opp.z);
            if (!isChip && dCurve < 1.65) {
              // Defender stands directly between shooter and target corner!
              blocked = true;
              break;
            }
            if (isChip && dBot < 2.4 && dCurve < 1.4) {
              // Immediate blocker right in front can smother a chip launch
              blocked = true;
              break;
            }
            minOppClear = Math.min(minOppClear, isChip ? 4.5 : dCurve);
          }
          if (blocked) continue;

          const gkDist = oppGk ? Math.abs(tz - oppGk.z) : 1.5;
          const score =
            minOppClear * 2.0 +
            gkDist * 1.45 +
            (goalAngleDeg - 22) * 0.08 -
            distToGoal * 0.14 +
            (hy > 0.3 ? 0.25 : 0) +
            Math.random() * (0.35 / oppScale);
          if (score > bestScore) {
            bestScore = score;
            bestShot = plan;
          }
        }
      }
      if (bestShot && bestScore > 2.4) {
        return bestShot;
      }
    }

    // 2. Predictive Passing to Planned Endpoints + Strict Blocked-Lane Avoidance!
    let bestPass = null;
    let bestPassScore = -999;
    const pressureDist = opps.reduce(
      (min, o) => (o.role === 'gk' ? min : Math.min(min, dist2D(bot.x, bot.z, o.x, o.z))),
      99
    );

    for (const mate of mates) {
      const isFtsReady = mate.plan?.action === 'first_time_shot';
      const receiverAngleBase = (tx, tz) =>
        goalAngleDeg < 22 ? Math.max(0, (computeGoalAngleDeg(tx, tz, goalX, this.pitch.goalHalfW) - 18) * 0.14) : 0;
      const roleBase =
        (isFtsReady ? 3.2 : 0) +
        (mate.aiRole === 'runner' || mate.aiRole === 'hybrid_4v4'
          ? 1.4
          : mate.aiRole === 'support' || mate.aiRole === 'hybrid_3v3'
            ? 1.0
            : -0.5);

      // Build physics-calibrated rendezvous candidate fractions:
      // - FTS ready inside box: pass directly to stationary foot
      // - Short/medium runs (<= 5.0): aim directly at planned endpoint (92%–100%)
      // - Long runs (> 5.0): sample from 100% down toward 68% (56% fallback ONLY if far segment blocked)
      let candidates = [];
      if (isFtsReady) {
        candidates.push({ f: 0, runDist: 0, vPlayer: 1, x: mate.x, z: mate.z, fallback: false });
      } else if (mate.plan?.p2) {
        const runDist = dist2D(mate.x, mate.z, mate.plan.p2.x, mate.plan.p2.z);
        const baseSpd = mate.plan.action === 'dribble' ? PHYSICS.PLAYER_DRIBBLE_SPEED : PHYSICS.PLAYER_RUN_SPEED;
        const idealSpd = runDist / Math.max(0.85, TIMINGS.EXEC_DURATION * 0.68);
        const vPlayer = clamp(Math.max(baseSpd * 0.72, idealSpd), baseSpd * 0.55, baseSpd * 1.48);
        const fracs = runDist <= 5.0 ? [1.0, 0.92] : [1.0, 0.92, 0.84, 0.76, 0.68, 0.56];
        for (const f of fracs) {
          candidates.push({
            f,
            runDist,
            vPlayer,
            x: lerp(mate.x, mate.plan.p2.x, f),
            z: lerp(mate.z, mate.plan.p2.z, f),
            fallback: f < 0.65,
          });
        }
      } else {
        candidates.push({ f: 1.0, runDist: 1.5, vPlayer: PHYSICS.PLAYER_RUN_SPEED * 0.8, x: mate.x + attackDir * 1.5, z: mate.z, fallback: false });
      }

      let foundUnblockedPrimary = false;
      for (const cand of candidates) {
        // Only fall back behind 65% if every far segment was blocked by an opponent
        if (cand.fallback && foundUnblockedPrimary) continue;

        const target = {
          x: clamp(cand.x, -this.pitch.halfL + 1.8, this.pitch.halfL - 1.8),
          z: clamp(cand.z, -this.pitch.halfW + 1.5, this.pitch.halfW - 1.5),
        };
        const passDist = dist2D(bot.x, bot.z, target.x, target.z);
        if (passDist < 2.2 || passDist > PHYSICS.MAX_PASS_RANGE * 0.94) continue;

        // Calibrate ball launch speed so ball decelerates cleanly into the receiver's stride at rendezvous
        const tPlayer = isFtsReady ? passDist / PHYSICS.PASS_MAX_SPEED : (cand.f * cand.runDist) / Math.max(2.0, cand.vPlayer);
        const calibratedSpeed = isFtsReady
          ? null
          : clamp((passDist / Math.max(0.28, tPlayer)) / 0.88, 5.0, PHYSICS.PASS_MAX_SPEED);
        const effectiveAvgSpeed = calibratedSpeed ? calibratedSpeed * 0.88 : PHYSICS.PASS_MAX_SPEED * 0.8;
        const tBall = passDist / Math.max(4.4, effectiveAvgSpeed);
        const timeErr = isFtsReady ? 0 : Math.abs(tBall - tPlayer);

        const roleBonus = roleBase + receiverAngleBase(target.x, target.z);

        for (const [hx, hy] of [[0, 0], [0.58, 0], [-0.58, 0], [0, -0.74]]) {
          const plan = buildPlanFromAim(
            { x: bot.x, z: bot.z },
            target,
            'pass',
            this.pitch,
            hx,
            hy,
            calibratedSpeed
          );
          if (!plan) continue;
          const isChip = hy <= -0.5;
          let blocked = false;
          let minOppClear = 99;
          for (const opp of opps) {
            if (opp.role === 'gk') continue;
            const dCurve = minDistToCurve(plan, opp.x, opp.z, 14);
            if (!isChip && dCurve < 1.82) {
              // Hard-reject passes routed through an opponent standing in the lane!
              blocked = true;
              break;
            }
            if (
              isChip &&
              (dist2D(bot.x, bot.z, opp.x, opp.z) < 1.65 || dist2D(target.x, target.z, opp.x, opp.z) < 1.55)
            ) {
              blocked = true;
              break;
            }
            minOppClear = Math.min(minOppClear, isChip ? 4.2 : dCurve);
          }
          if (blocked) continue;
          if (!cand.fallback) foundUnblockedPrimary = true;

          const progress = (target.x - bot.x) * attackDir;
          const narrowUrgency = goalAngleDeg < 22 ? 2.8 : 0;
          const leadBonus = isFtsReady ? 0 : (cand.f - 0.5) * 3.8;
          const fallbackPenalty = cand.fallback ? 3.0 : 0;
          const score =
            minOppClear * 2.0 +
            progress * 0.5 +
            roleBonus +
            narrowUrgency +
            leadBonus -
            timeErr * 1.45 -
            fallbackPenalty +
            (pressureDist < 4.0 ? 2.8 : -0.4);
          if (score > bestPassScore) {
            bestPassScore = score;
            bestPass = plan;
          }
        }
      }
    }
    if (bestPass && (pressureDist < 4.8 || goalAngleDeg < 22 || bestPassScore > 4.6)) {
      return bestPass;
    }

    // 3. Otherwise dribble into open space to create a clear passing/shooting angle!
    const nearestOpp = opps
      .filter((o) => o.role === 'outfield')
      .sort((a, b) => dist2D(bot.x, bot.z, a.x, a.z) - dist2D(bot.x, bot.z, b.x, b.z))[0];
    let targetZ = bot.z * 0.65;
    if (nearestOpp && dist2D(bot.x, bot.z, nearestOpp.x, nearestOpp.z) < 6.0) {
      const avoidDir = bot.z >= nearestOpp.z ? 1 : -1;
      targetZ = clamp(bot.z + avoidDir * 2.6, -this.pitch.halfW + 1.5, this.pitch.halfW - 1.5);
    }
    const dribbleCandidates = [
      { x: bot.x + attackDir * PHYSICS.MAX_DRIBBLE_DIST * 0.85, z: targetZ },
      { x: bot.x + attackDir * 3.5, z: -Math.sign(bot.z || 1) * 3.0 },
      { x: bot.x - attackDir * 2.5, z: bot.z + (bot.z >= 0 ? -2.2 : 2.2) },
    ];
    for (const raw of dribbleCandidates) {
      const t = {
        x: clamp(raw.x, -this.pitch.halfL + 2.0, this.pitch.halfL - 2.0),
        z: clamp(raw.z, -this.pitch.halfW + 1.5, this.pitch.halfW - 1.5),
      };
      const plan = buildPlanFromAim({ x: bot.x, z: bot.z }, t, 'dribble', this.pitch, 0, 0);
      if (plan) return plan;
    }
    return this._buildBotMovePlan(bot, { x: bot.x + attackDir * 2.0, z: targetZ }, attackDir, 0);
  }

  // ==================== COMPACT MULTIPLAYER SYNC & SOFT RECONCILIATION ====================
  exportTurnStartPacket() {
    return {
      turn: this.turnNumber,
      score: { ...this.score },
      b: [round2(this.ball.x), round2(this.ball.y), round2(this.ball.z), this.ball.ownerId || ''],
      p: this.players.map((p) => {
        const pl = p.plan;
        return [
          p.id,
          round2(p.x),
          round2(p.z),
          round2(p.facing),
          pl ? [pl.action, round2(pl.p2.x), round2(pl.p2.z), round2(pl.hitX || 0), round2(pl.hitY || 0), pl.passSpeed ? round2(pl.passSpeed) : 0] : null,
        ];
      }),
    };
  }

  applyTurnStartPacket(pkt) {
    if (!pkt) return;
    this.turnNumber = pkt.turn;
    this.score = { ...pkt.score };
    this.phase = 'plan';
    this.ball.x = pkt.b[0];
    this.ball.y = pkt.b[1];
    this.ball.z = pkt.b[2];
    this.ball.ownerId = pkt.b[3] || null;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.vz = 0;
    this.ball.curveActive = false;

    for (const row of pkt.p) {
      const p = this.getPlayer(row[0]);
      if (!p) continue;
      p.x = row[1];
      p.z = row[2];
      p.vx = 0;
      p.vz = 0;
      p.facing = row[3];
      p.curveActive = false;
      p.curveTable = null;
      p.plan = row[4]
        ? buildPlanFromAim(
            { x: p.x, z: p.z },
            { x: row[4][1], z: row[4][2] },
            row[4][0],
            this.pitch,
            row[4][3],
            row[4][4],
            row[4][5] || null
          )
        : null;
    }
    // Launch exact deterministic PUSH! physics locally at 60 FPS!
    this._startPushPhase();
  }

  exportFastCorrection() {
    const ownerIdx = this.ball.ownerId ? this.players.findIndex((p) => p.id === this.ball.ownerId) : -1;
    return {
      pt: round2(this.phaseTimer),
      mc: round2(this.matchClockSec),
      p: this.players.map((p) => [
        round2(p.x),
        round2(p.z),
        round2(p.vx),
        round2(p.vz),
        round2(p.facing),
        round2(p.gkDiveTimer),
        round2(p.gkDiveCooldown),
        round2(p.gkRecoverTimer || 0),
        p.gkDiveDir || 0,
        round2(p.gkJumpTimer || 0),
        p.gkHasBall ? 1 : 0,
        p.gkBallMode || '',
      ]),
      b: [
        round2(this.ball.x),
        round2(this.ball.y),
        round2(this.ball.z),
        round2(this.ball.vx),
        round2(this.ball.vy),
        round2(this.ball.vz),
        ownerIdx,
        this.ball.curveActive ? 1 : 0,
      ],
    };
  }

  applyFastCorrection(corr, localPlayerId) {
    if (!corr || !corr.p || corr.p.length !== this.players.length) return;
    this.phaseTimer = corr.pt;
    if (corr.mc !== undefined) this.matchClockSec = corr.mc;
    const smooth = 0.22;

    for (let i = 0; i < this.players.length; i++) {
      const p = this.players[i];
      const d = corr.p[i];
      const isLocalGk = p.id === localPlayerId && p.role === 'gk';

      if (isLocalGk) {
        // Preserve zero-lag client-side prediction for own GK; gently pull only on real drift
        const err = Math.abs(d[1] - p.z);
        if (err > 1.8) {
          p.z = d[1];
          p.vz = d[3];
        } else if (err > 0.65) {
          p.z = lerp(p.z, d[1], 0.16);
        }
        p.gkDiveCooldown = d[6];
        continue;
      }

      const distErr = Math.hypot(d[0] - p.x, d[1] - p.z);
      if (distErr >= 2.2) {
        p.x = d[0];
        p.z = d[1];
        p.vx = d[2];
        p.vz = d[3];
        p.facing = d[4];
      } else if (distErr > 0.03) {
        p.x = lerp(p.x, d[0], smooth);
        p.z = lerp(p.z, d[1], smooth);
        p.vx = lerp(p.vx, d[2], smooth);
        p.vz = lerp(p.vz, d[3], smooth);
        p.facing = d[4];
      }
      p.gkDiveTimer = d[5];
      p.gkDiveCooldown = d[6];
      if (d[7] !== undefined) p.gkRecoverTimer = d[7];
      if (d[8] !== undefined) p.gkDiveDir = d[8];
      if (d[9] !== undefined) p.gkJumpTimer = d[9];
      if (d[10] !== undefined) p.gkHasBall = Boolean(d[10]);
      if (d[11] !== undefined) p.gkBallMode = d[11] || null;
    }

    if (corr.b) {
      const b = corr.b;
      const bErr = Math.hypot(b[0] - this.ball.x, b[1] - this.ball.y, b[2] - this.ball.z);
      if (bErr >= 2.4) {
        this.ball.x = b[0];
        this.ball.y = b[1];
        this.ball.z = b[2];
        this.ball.vx = b[3];
        this.ball.vy = b[4];
        this.ball.vz = b[5];
      } else if (bErr > 0.04) {
        this.ball.x = lerp(this.ball.x, b[0], smooth);
        this.ball.y = lerp(this.ball.y, b[1], smooth);
        this.ball.z = lerp(this.ball.z, b[2], smooth);
        this.ball.vx = lerp(this.ball.vx, b[3], smooth);
        this.ball.vy = lerp(this.ball.vy, b[4], smooth);
        this.ball.vz = lerp(this.ball.vz, b[5], smooth);
      }
      const nextOwner = b[6] >= 0 && this.players[b[6]] ? this.players[b[6]].id : null;
      this.ball.ownerId = nextOwner;
      this.ball.curveActive = Boolean(b[7]);
    }
  }

  exportPhaseSync(events = []) {
    return {
      phase: this.phase,
      phaseTimer: round2(Math.max(0, this.phaseTimer)),
      phaseDuration: this.phaseDuration,
      turn: this.turnNumber,
      matchClockSec: round2(this.matchClockSec),
      half: this.half,
      sidesSwapped: this.sidesSwapped,
      halftimeTriggered: this.halftimeTriggered,
      isKnockout: this.isKnockout,
      realisticRules: this.realisticRules,
      isGoldenGoal: this.isGoldenGoal,
      goldenGoalWon: this.goldenGoalWon,
      blueTeamName: this.blueTeamName,
      redTeamName: this.redTeamName,
      score: { ...this.score },
      lastScorerTeam: this.lastScorerTeam,
      winnerTeam: this.winnerTeam,
      b: [round2(this.ball.x), round2(this.ball.y), round2(this.ball.z), round2(this.ball.vx), round2(this.ball.vy), round2(this.ball.vz), this.ball.ownerId || ''],
      p: this.players.map((p) => [p.id, round2(p.x), round2(p.z), round2(p.facing), p.ready ? 1 : 0]),
      events,
    };
  }

  applyPhaseSync(sync) {
    if (!sync) return;
    this.phase = sync.phase;
    this.phaseTimer = sync.phaseTimer;
    this.phaseDuration = sync.phaseDuration;
    this.turnNumber = sync.turn;
    if (sync.matchClockSec !== undefined) this.matchClockSec = sync.matchClockSec;
    if (sync.half !== undefined) this.half = sync.half;
    if (sync.sidesSwapped !== undefined) this.sidesSwapped = Boolean(sync.sidesSwapped);
    if (sync.halftimeTriggered !== undefined) this.halftimeTriggered = Boolean(sync.halftimeTriggered);
    if (sync.isKnockout !== undefined) this.isKnockout = Boolean(sync.isKnockout);
    if (sync.realisticRules !== undefined) this.realisticRules = Boolean(sync.realisticRules);
    if (sync.isGoldenGoal !== undefined) this.isGoldenGoal = Boolean(sync.isGoldenGoal);
    if (sync.goldenGoalWon !== undefined) this.goldenGoalWon = Boolean(sync.goldenGoalWon);
    if (sync.blueTeamName !== undefined) this.blueTeamName = sync.blueTeamName;
    if (sync.redTeamName !== undefined) this.redTeamName = sync.redTeamName;
    this.score = { ...sync.score };
    this.lastScorerTeam = sync.lastScorerTeam;
    this.winnerTeam = sync.winnerTeam;
    this.ball.x = sync.b[0];
    this.ball.y = sync.b[1];
    this.ball.z = sync.b[2];
    this.ball.vx = sync.b[3];
    this.ball.vy = sync.b[4];
    this.ball.vz = sync.b[5];
    this.ball.ownerId = sync.b[6] || null;
    this.ball.curveActive = false;
    this.ball.trail = [];

    for (const row of sync.p) {
      const p = this.getPlayer(row[0]);
      if (!p) continue;
      p.x = row[1];
      p.z = row[2];
      p.vx = 0;
      p.vz = 0;
      p.facing = row[3];
      p.ready = Boolean(row[4]);
      p.curveActive = false;
      p.curveTable = null;
      if (this.phase !== 'plan') p.plan = null;
    }
  }
}
