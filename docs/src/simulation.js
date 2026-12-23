// Deterministic simultaneous turn-based soccer simulation + intelligent AI bots
import {
  BOT_NAMES,
  PHYSICS,
  RULES,
  TIMINGS,
  getPitchConfig,
} from './constants.js';
import {
  buildArcLengthTable,
  buildCurvePlan,
  clamp,
  clampCurvePlan,
  dist2D,
  minDistToCurve,
  resolveCornerBevel,
} from './math.js';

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
    this.humanTeam = options.humanTeam || 'blue';
    this.humanRole = options.humanRole || 'outfield';
    this.slotAssignments = options.slotAssignments || null; // optional { [slotId]: { clientId, name } }
    this.humanId = null;

    this.phase = 'plan'; // 'plan' | 'push' | 'goal' | 'match_end'
    this.phaseTimer = TIMINGS.PLAN_DURATION;
    this.phaseDuration = TIMINGS.PLAN_DURATION;
    this.phaseElapsed = 0;
    this.turnNumber = 1;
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
      kickImmunityId: null,
      kickImmunityTimer: 0,
      curveActive: false,
      curveTable: null,
      curveDist: 0,
      curveSpeed: 0,
      curveAction: null,
      spin: 0,
      trail: [],
    };
  }

  _initPlayers() {
    this.players = [];
    const teams = ['blue', 'red'];
    const outfieldCount = this.teamSize - 1;

    for (const team of teams) {
      const sign = team === 'blue' ? -1 : 1;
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
        name: isHumanGk ? (gkAssign ? gkAssign.name : 'YOU') : `${team === 'blue' ? 'B' : 'R'}-GK`,
        isBot: !isHumanGk,
        x: sign * (this.pitch.halfL - this.pitch.gkInset),
        z: 0,
        vx: 0,
        vz: 0,
        facing: team === 'blue' ? 0 : Math.PI,
        radius: PHYSICS.GK_RADIUS,
        animPhase: 0,
        kickAnim: 0,
        bumpAnim: 0,
        stunnedTimer: 0,
        pickupCooldown: 0,
        gkTargetZ: 0,
        gkInputDir: 0,
        gkUseTarget: false,
        gkDiveTimer: 0,
        gkDiveCooldown: 0,
        gkDiveDir: 0,
        plan: null,
        curveTable: null,
        curveDist: 0,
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
          name: isHumanOut ? (outAssign ? outAssign.name : 'YOU') : botNameList[i % botNameList.length],
          isBot: !isHumanOut,
          x: 0,
          z: 0,
          vx: 0,
          vz: 0,
          facing: team === 'blue' ? 0 : Math.PI,
          radius: PHYSICS.PLAYER_RADIUS,
          animPhase: Math.random() * Math.PI * 2,
          kickAnim: 0,
          bumpAnim: 0,
          stunnedTimer: 0,
          pickupCooldown: 0,
          gkTargetZ: 0,
          gkInputDir: 0,
          gkUseTarget: false,
          gkDiveTimer: 0,
          gkDiveCooldown: 0,
          gkDiveDir: 0,
          plan: null,
          curveTable: null,
          curveDist: 0,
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
      p.curveTable = null;
      p.curveDist = 0;
      p.curveActive = false;
      p.ready = p.role === 'gk';
      p.stunnedTimer = 0;
      p.pickupCooldown = 0;
      p.kickAnim = 0;
      p.bumpAnim = 0;
      p.gkDiveTimer = 0;
      p.gkDiveCooldown = 0;

      if (p.role === 'gk') {
        const sign = p.team === 'blue' ? -1 : 1;
        p.x = sign * (this.pitch.halfL - this.pitch.gkInset);
        p.z = 0;
        p.gkTargetZ = 0;
        p.facing = p.team === 'blue' ? 0 : Math.PI;
      } else {
        const form = p.team === 'blue' ? blueForm : redForm;
        const pos = form[p.slotIndex - 1] || { x: -3.5, z: 0 };
        const sign = p.team === 'blue' ? 1 : -1;
        let x = pos.x * sign;
        const z = pos.z * sign;
        // Shift non-kickoff striker slightly further back so teams don't overlap on Turn 1
        if (p.slotIndex === 1 && p.team !== kickoffTeam) {
          x = (pos.x - 2.6) * sign;
        }
        p.x = x;
        p.z = z;
        p.facing = p.team === 'blue' ? 0 : Math.PI;
      }
    }

    // Place ball at center and grant kickoff possession to kickoff team's striker #1
    this.ball = this._createBall();
    const striker = this.players.find((p) => p.team === kickoffTeam && p.slotIndex === 1);
    if (striker) {
      const dir = kickoffTeam === 'blue' ? 1 : -1;
      striker.x = -dir * PHYSICS.POSSESSION_OFFSET * 0.92;
      striker.z = 0;
      striker.facing = kickoffTeam === 'blue' ? 0 : Math.PI;
      this.ball.ownerId = striker.id;
      this.ball.lastTouchTeam = striker.team;
      this._snapBallToOwner(striker);
    }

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
        gkDiveCooldown: Math.round(p.gkDiveCooldown * 100) / 100,
        gkDiveDir: p.gkDiveDir,
        ready: p.ready,
        plan: showPlan ? p.plan : null,
      };
    });

    return {
      teamSize: this.teamSize,
      pitch: this.pitch,
      phase: this.phase,
      phaseTimer: Math.max(0, Math.round(this.phaseTimer * 100) / 100),
      phaseDuration: this.phaseDuration,
      turnNumber: this.turnNumber,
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
    if (!p || p.role !== 'outfield') return null;

    if (!rawPlan) {
      p.plan = null;
      return null;
    }

    const isCarrier = this.ball.ownerId === p.id;
    let action = rawPlan.action || 'move';
    if (!isCarrier) {
      // Outfield without ball is strictly restricted to movement only
      action = 'move';
    } else if (action !== 'shoot' && action !== 'pass' && action !== 'dribble') {
      action = 'dribble';
    }

    const anchored = {
      action,
      p0: { x: p.x, z: p.z },
      p1: rawPlan.p1,
      p2: rawPlan.p2,
    };
    const clamped = clampCurvePlan(anchored, this.pitch);
    p.plan = clamped;
    return clamped;
  }

  setPlayerReady(playerId, ready = true) {
    if (this.phase !== 'plan') return;
    const p = this.getPlayer(playerId);
    if (!p || p.role !== 'outfield') return;
    p.ready = Boolean(ready);
    if (this._allHumanOutfieldReady()) {
      if (!this.aiPlannedThisTurn) {
        this._computeAllBotPlans();
        this.aiPlannedThisTurn = true;
      }
      this._startPushPhase();
    }
  }

  setGoalkeeperInput(playerId, input) {
    const gk = this.getPlayer(playerId);
    if (!gk || gk.role !== 'gk') return;
    if (input.dir !== undefined) {
      gk.gkInputDir = clamp(Number(input.dir) || 0, -1, 1);
      if (Math.abs(gk.gkInputDir) > 0.01) {
        gk.gkUseTarget = false;
      }
    }
    if (input.targetZ !== undefined && input.targetZ !== null) {
      const limit = this.pitch.goalHalfW - gk.radius * 0.72;
      gk.gkTargetZ = clamp(Number(input.targetZ), -limit, limit);
      gk.gkUseTarget = true;
    }
    if (input.dive) {
      this._triggerGkDive(gk, input.diveDir);
    }
  }

  _triggerGkDive(gk, explicitDir) {
    if (gk.gkDiveCooldown > 0 || gk.gkDiveTimer > 0) return;
    let dir = 0;
    if (explicitDir !== undefined && Math.abs(explicitDir) > 0.05) {
      dir = Math.sign(explicitDir);
    } else if (Math.abs(gk.gkInputDir) > 0.05) {
      dir = Math.sign(gk.gkInputDir);
    } else if (gk.gkUseTarget && Math.abs(gk.gkTargetZ - gk.z) > 0.15) {
      dir = Math.sign(gk.gkTargetZ - gk.z);
    } else if (Math.abs(this.ball.z - gk.z) > 0.15) {
      dir = Math.sign(this.ball.z - gk.z);
    } else {
      dir = 1;
    }
    gk.gkDiveDir = dir;
    gk.gkDiveTimer = PHYSICS.GK_DIVE_DURATION;
    gk.gkDiveCooldown = PHYSICS.GK_DIVE_COOLDOWN;
    this._emit('gk_dive', { team: gk.team, x: gk.x, z: gk.z });
  }

  _allHumanOutfieldReady() {
    const humanOut = this.players.filter((p) => !p.isBot && p.role === 'outfield');
    return humanOut.length > 0 && humanOut.every((p) => p.ready);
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
      if (p.stunnedTimer > 0) p.stunnedTimer = Math.max(0, p.stunnedTimer - dt);
      if (p.pickupCooldown > 0) p.pickupCooldown = Math.max(0, p.pickupCooldown - dt);
      if (p.gkDiveCooldown > 0) p.gkDiveCooldown = Math.max(0, p.gkDiveCooldown - dt);
    }
    if (this.ball.kickImmunityTimer > 0) {
      this.ball.kickImmunityTimer = Math.max(0, this.ball.kickImmunityTimer - dt);
      if (this.ball.kickImmunityTimer === 0) this.ball.kickImmunityId = null;
    }

    // GOALKEEPERS ALWAYS UPDATE IN REAL TIME — during BOTH PLAN and PUSH!
    if (this.phase === 'plan' || this.phase === 'push') {
      this._updateGoalkeepers(dt);
    }

    if (this.phase === 'plan') {
      this.phaseTimer -= dt;
      // AI bots show their planned arrows slightly after PLAN begins
      if (!this.aiPlannedThisTurn && this.phaseElapsed >= TIMINGS.AI_PLAN_DELAY) {
        this._computeAllBotPlans();
        this.aiPlannedThisTurn = true;
      }
      if (this.phaseTimer <= 0) {
        if (!this.aiPlannedThisTurn) {
          this._computeAllBotPlans();
          this.aiPlannedThisTurn = true;
        }
        this._startPushPhase();
      }
    } else if (this.phase === 'push') {
      this.phaseTimer -= dt;
      this._updatePushPhysics(dt);
      if (this.phase === 'push') {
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
      this.phaseTimer -= dt;
      this._updateGoalCelebrationBall(dt);
      if (this.phaseTimer <= 0) {
        const nextKickoff = this.lastScorerTeam === 'blue' ? 'red' : 'blue';
        this.turnNumber += 1;
        this._setupKickoff(nextKickoff);
      }
    }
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
      p.curveActive = false;
      p.curveTable = null;
      p.curveDist = 0;
      p.ready = p.role === 'gk';
      p.vx *= 0.25;
      p.vz *= 0.25;
    }
    // Keep ball momentum gently damped into next planning phase
    if (!this.ball.ownerId) {
      this.ball.vx *= 0.45;
      this.ball.vz *= 0.45;
      if (Math.hypot(this.ball.vx, this.ball.vz) < 0.4) {
        this.ball.vx = 0;
        this.ball.vz = 0;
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
    this.ball.trail = [];

    for (const p of this.players) {
      if (p.role !== 'outfield' || !p.plan) continue;
      const plan = clampCurvePlan({ ...p.plan, p0: { x: p.x, z: p.z } }, this.pitch);
      if (!plan) continue;

      const isCarrier = this.ball.ownerId === p.id;
      if (isCarrier && (plan.action === 'shoot' || plan.action === 'pass')) {
        this._launchBallCurve(p, plan);
        // Subtle follow-through lunge step by the kicker
        const tan = buildArcLengthTable(plan.p0, plan.p1, plan.p2, 10).sampleAtDistance(0.1);
        p.facing = Math.atan2(tan.tz, tan.tx);
        p.vx = tan.tx * 2.5;
        p.vz = tan.tz * 2.5;
        p.kickAnim = 1.0;
        p.plan = null;
      } else {
        // Movement or Dribble
        const table = buildArcLengthTable(plan.p0, plan.p1, plan.p2, 32);
        p.curveTable = table;
        p.curveDist = 0;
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

  _launchBallCurve(player, plan) {
    const table = buildArcLengthTable(plan.p0, plan.p1, plan.p2, 36);
    const isShoot = plan.action === 'shoot';
    const powerFrac = clamp(
      table.totalLength / (isShoot ? PHYSICS.MAX_SHOT_RANGE * 0.85 : PHYSICS.MAX_PASS_RANGE * 0.85),
      0.18,
      1.0
    );
    const speed = isShoot
      ? PHYSICS.SHOT_MIN_SPEED + (PHYSICS.SHOT_MAX_SPEED - PHYSICS.SHOT_MIN_SPEED) * powerFrac
      : PHYSICS.PASS_MIN_SPEED + (PHYSICS.PASS_MAX_SPEED - PHYSICS.PASS_MIN_SPEED) * powerFrac;

    const startSample = table.sampleAtDistance(0.1);
    this.ball.ownerId = null;
    this.ball.lastTouchTeam = player.team;
    this.ball.kickImmunityId = player.id;
    this.ball.kickImmunityTimer = PHYSICS.KICK_IMMUNITY_TIME;
    this.ball.curveActive = true;
    this.ball.curveTable = table;
    this.ball.curveDist = 0.05;
    this.ball.curveSpeed = speed;
    this.ball.curveAction = plan.action;
    this.ball.vx = startSample.tx * speed;
    this.ball.vz = startSample.tz * speed;
    // Slight loft on powerful shots for juicy 3D feel
    this.ball.vy = isShoot ? 2.2 + powerFrac * 4.4 : 0.7 + powerFrac * 1.1;
    this.ball.spin = plan.bendRatio * (isShoot ? 22 : 12);

    this._emit(isShoot ? 'kick' : 'pass', {
      team: player.team,
      x: this.ball.x,
      z: this.ball.z,
      power: powerFrac,
      curved: Math.abs(plan.bendRatio) > 0.05,
    });
  }

  _updateGoalkeepers(dt) {
    for (const gk of this.players) {
      if (gk.role !== 'gk') continue;
      const sign = gk.team === 'blue' ? -1 : 1;
      const railX = sign * (this.pitch.halfL - this.pitch.gkInset);
      const maxZ = this.pitch.goalHalfW - gk.radius * 0.72;
      gk.x = railX;
      gk.facing = gk.team === 'blue' ? 0 : Math.PI;

      // Bot GK cuts the angle strictly on the Ball <-> Goal Center line
      // with the exact same slower speed, smooth inertia, and 200ms human-like reaction delay!
      if (gk.isBot) {
        const dBall = this._getDelayedBall(PHYSICS.GK_AI_REACTION_DELAY);
        const goalX = sign * this.pitch.halfL; // Blue: -halfL, Red: +halfL
        const denom = dBall.x - goalX;
        let targetZ = 0;

        if (Math.abs(denom) > 0.2 && Math.sign(denom) === -sign) {
          // Straight line intersection between (goalX, 0) and (dBall.x, dBall.z) on x = railX
          const t = clamp((railX - goalX) / denom, 0, 1);
          targetZ = clamp(dBall.z * t, -maxZ, maxZ);
        } else {
          // Ball is behind/on the rail edge: protect near side safely
          targetZ = clamp(dBall.z, -maxZ, maxZ);
        }

        // Occasional smart dive on fast shots heading straight toward the goal
        const headingToward = (gk.team === 'blue' && dBall.vx < -15.5) || (gk.team === 'red' && dBall.vx > 15.5);
        if (headingToward) {
          const timeToGoal = Math.abs((railX - dBall.x) / (dBall.vx || -1));
          if (timeToGoal < 0.45 && Math.abs(targetZ - gk.z) > 1.15 && gk.gkDiveCooldown <= 0) {
            this._triggerGkDive(gk, Math.sign(targetZ - gk.z));
          }
        }

        gk.gkTargetZ = targetZ;
        gk.gkUseTarget = true;
      }

      let desiredVz = 0;
      let rate = PHYSICS.GK_DECEL;
      if (gk.gkDiveTimer > 0) {
        gk.gkDiveTimer = Math.max(0, gk.gkDiveTimer - dt);
        desiredVz = gk.gkDiveDir * PHYSICS.GK_DIVE_SPEED;
        rate = PHYSICS.GK_ACCEL * 2.2;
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

      gk.vx = 0;
      if (Math.abs(gk.vz) > 0.35) {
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
        p.curveDist += p.curveSpeed * dt;
        if (p.curveDist >= p.curveTable.totalLength) {
          const endSample = p.curveTable.sampleAtDistance(p.curveTable.totalLength);
          p.x = endSample.x;
          p.z = endSample.z;
          p.facing = Math.atan2(endSample.tz, endSample.tx);
          p.vx = endSample.tx * p.curveSpeed * 0.28;
          p.vz = endSample.tz * p.curveSpeed * 0.28;
          p.curveActive = false;
        } else {
          const s = p.curveTable.sampleAtDistance(p.curveDist);
          p.x = s.x;
          p.z = s.z;
          p.facing = Math.atan2(s.tz, s.tx);
          p.vx = dt > 1e-5 ? (p.x - prevX) / dt : s.tx * p.curveSpeed;
          p.vz = dt > 1e-5 ? (p.z - prevZ) / dt : s.tz * p.curveSpeed;
        }
        p.animPhase += Math.hypot(p.vx, p.vz) * dt * 1.9;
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

      // Clamp outfield players within pitch walls + bevels
      const pad = p.radius + 0.08;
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
      const bev = resolveCornerBevel(p.x, p.z, this.pitch, p.radius + 0.05);
      if (bev.hit) {
        p.x = bev.x;
        p.z = bev.z;
      }
    }

    // 2. Player-to-player elastic toy collisions (Knockout Penguin bump feel!)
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

          a.x -= nx * overlap * 0.5;
          a.z -= nz * overlap * 0.5;
          b.x += nx * overlap * 0.5;
          b.z += nz * overlap * 0.5;

          const rvx = b.vx - a.vx;
          const rvz = b.vz - a.vz;
          const relNormal = rvx * nx + rvz * nz;
          if (relNormal < 0) {
            const impulse = Math.max(2.2, -relNormal * 0.92);
            a.vx -= nx * impulse;
            a.vz -= nz * impulse;
            b.vx += nx * impulse;
            b.vz += nz * impulse;
            a.bumpAnim = 1.0;
            b.bumpAnim = 1.0;

            if (impulse > 3.0) {
              // Knock opponents slightly off scripted paths on heavy bumps
              a.curveActive = false;
              b.curveActive = false;
              a.stunnedTimer = 0.22;
              b.stunnedTimer = 0.22;
              this._emit('bump', { x: (a.x + b.x) * 0.5, z: (a.z + b.z) * 0.5, intensity: clamp(impulse / 10, 0.3, 1) });
            }

            // Steal / tackle logic if colliding with opposing ball carrier
            if (a.team !== b.team && impulse >= PHYSICS.STEAL_BUMP_SPEED) {
              if (this.ball.ownerId === a.id) {
                a.pickupCooldown = 0.45;
                this.ball.ownerId = b.id;
                this.ball.lastTouchTeam = b.team;
                this._snapBallToOwner(b);
                this._emit('tackle', { team: b.team, x: b.x, z: b.z });
              } else if (this.ball.ownerId === b.id) {
                b.pickupCooldown = 0.45;
                this.ball.ownerId = a.id;
                this.ball.lastTouchTeam = a.team;
                this._snapBallToOwner(a);
                this._emit('tackle', { team: a.team, x: a.x, z: a.z });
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
        // Subtle aerodynamic drag along curve
        const minCurveSpd = this.ball.curveAction === 'shoot' ? 9.5 : 5.5;
        this.ball.curveSpeed = Math.max(minCurveSpd, this.ball.curveSpeed * Math.exp(-0.28 * dt));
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
        const drag = Math.exp(-PHYSICS.GRASS_DRAG * dt);
        this.ball.vx *= drag;
        this.ball.vz *= drag;
      }

      // Vertical bounce physics
      this.ball.vy -= PHYSICS.GRAVITY * dt;
      this.ball.y += this.ball.vy * dt;
      if (this.ball.y <= PHYSICS.BALL_RADIUS) {
        this.ball.y = PHYSICS.BALL_RADIUS;
        if (this.ball.vy < -2.2) {
          this.ball.vy = -this.ball.vy * PHYSICS.BALL_BOUNCE_Y;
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
    this.ball.x = owner.x + fx * PHYSICS.POSSESSION_OFFSET;
    this.ball.z = owner.z + fz * PHYSICS.POSSESSION_OFFSET;
    this.ball.y = PHYSICS.BALL_RADIUS;
    // Keep owned ball inside pitch bounds
    const maxL = this.pitch.halfL - PHYSICS.BALL_RADIUS - 0.1;
    const maxW = this.pitch.halfW - PHYSICS.BALL_RADIUS - 0.1;
    this.ball.x = clamp(this.ball.x, -maxL, maxL);
    this.ball.z = clamp(this.ball.z, -maxW, maxW);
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
      const dx = this.ball.x - gk.x;
      const dz = this.ball.z - gk.z;
      const dist = Math.hypot(dx, dz);
      const minDist = PHYSICS.BALL_RADIUS + gk.radius + (gk.gkDiveTimer > 0 ? 0.22 : 0.06);
      if (dist < minDist) {
        const awayX = gk.team === 'blue' ? 1 : -1;
        let nx = dist > 1e-5 ? dx / dist : awayX;
        let nz = dist > 1e-5 ? dz / dist : 0;
        // Bias deflection firmly outward toward midfield so shots never clip through GK
        if (nx * awayX < 0.35) {
          nx = awayX * 0.72;
          nz = Math.sign(nz || 1) * 0.69;
        }
        const nLen = Math.hypot(nx, nz) || 1;
        nx /= nLen;
        nz /= nLen;

        this.ball.x = gk.x + nx * (minDist + 0.06);
        this.ball.z = gk.z + nz * (minDist + 0.06);
        const inSpd = Math.hypot(this.ball.vx, this.ball.vz);
        const outSpd = Math.max(PHYSICS.GK_DEFLECT_MIN_X, inSpd * 0.78);
        this.ball.vx = awayX * Math.max(PHYSICS.GK_DEFLECT_MIN_X * 0.85, Math.abs(nx * outSpd));
        this.ball.vz = nz * outSpd + gk.vz * 0.42;
        this.ball.vy = Math.max(this.ball.vy, 2.2);
        this.ball.curveActive = false;
        this.ball.lastTouchTeam = gk.team;
        this.ball.kickImmunityId = null;
        gk.kickAnim = 1.0;
        this._emit('save', { team: gk.team, x: this.ball.x, z: this.ball.z, diving: gk.gkDiveTimer > 0 });
      }
    }
  }

  _resolveBallOutfieldPickups() {
    for (const p of this.players) {
      if (p.role !== 'outfield') continue;
      if (p.id === this.ball.kickImmunityId && this.ball.kickImmunityTimer > 0) continue;
      if (p.pickupCooldown > 0) continue;

      const dx = this.ball.x - p.x;
      const dz = this.ball.z - p.z;
      const dist = Math.hypot(dx, dz);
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
          this.ball.lastTouchTeam = p.team;
          p.bumpAnim = 1.0;
          this._emit('bump', { x: this.ball.x, z: this.ball.z, intensity: 0.7 });
        } else {
          this.ball.ownerId = p.id;
          this.ball.lastTouchTeam = p.team;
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
    const inGoalMouthZ = Math.abs(this.ball.z) < this.pitch.goalHalfW - r * 0.25;

    // Check Goal Scoring!
    if (inGoalMouthZ) {
      if (this.ball.x < -this.pitch.halfL - r * 0.35) {
        this._registerGoal('red');
        return;
      }
      if (this.ball.x > this.pitch.halfL + r * 0.35) {
        this._registerGoal('blue');
        return;
      }
    }

    // Sidelines
    if (this.ball.z < -this.pitch.halfW + r) {
      this.ball.z = -this.pitch.halfW + r;
      if (this.ball.vz < 0) {
        this.ball.vz = -this.ball.vz * PHYSICS.WALL_RESTITUTION;
        this.ball.curveActive = false;
        this._emit('bounce', { x: this.ball.x, z: this.ball.z });
      }
    } else if (this.ball.z > this.pitch.halfW - r) {
      this.ball.z = this.pitch.halfW - r;
      if (this.ball.vz > 0) {
        this.ball.vz = -this.ball.vz * PHYSICS.WALL_RESTITUTION;
        this.ball.curveActive = false;
        this._emit('bounce', { x: this.ball.x, z: this.ball.z });
      }
    }

    // End walls (outside the goal mouth)
    if (!inGoalMouthZ) {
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

    // Corner bevels
    const bev = resolveCornerBevel(this.ball.x, this.ball.z, this.pitch, r);
    if (bev.hit) {
      this.ball.x = bev.x;
      this.ball.z = bev.z;
      const vn = this.ball.vx * bev.nx + this.ball.vz * bev.nz;
      if (vn < 0) {
        this.ball.vx -= (1 + PHYSICS.WALL_RESTITUTION) * vn * bev.nx;
        this.ball.vz -= (1 + PHYSICS.WALL_RESTITUTION) * vn * bev.nz;
        this.ball.curveActive = false;
        this._emit('bounce', { x: this.ball.x, z: this.ball.z });
      }
    }
  }

  _registerGoal(scoringTeam) {
    this.score[scoringTeam] += 1;
    this.lastScorerTeam = scoringTeam;
    this.ball.curveActive = false;
    this.ball.ownerId = null;
    this.ball.vx *= 0.25;
    this.ball.vz *= 0.25;
    this.ball.vy = 2.8;

    this._emit('goal', { team: scoringTeam, score: { ...this.score } });

    if (this.score[scoringTeam] >= RULES.WIN_SCORE) {
      this.phase = 'match_end';
      this.winnerTeam = scoringTeam;
      this.phaseTimer = 0;
      this._emit('match_end', { winner: scoringTeam, score: { ...this.score } });
    } else {
      this.phase = 'goal';
      this.phaseDuration = TIMINGS.GOAL_CELEBRATION_DURATION;
      this.phaseTimer = TIMINGS.GOAL_CELEBRATION_DURATION;
      this.phaseElapsed = 0;
    }
  }

  _updateGoalCelebrationBall(dt) {
    const sign = this.lastScorerTeam === 'blue' ? 1 : -1;
    this.ball.x += this.ball.vx * dt;
    this.ball.z += this.ball.vz * dt;
    this.ball.vx *= Math.exp(-3.5 * dt);
    this.ball.vz *= Math.exp(-3.5 * dt);
    const minNetX = sign * (this.pitch.halfL + PHYSICS.BALL_RADIUS * 0.5);
    const maxNetX = sign * (this.pitch.halfL + this.pitch.goalDepth - PHYSICS.BALL_RADIUS);
    if (sign > 0) this.ball.x = clamp(this.ball.x, minNetX, maxNetX);
    else this.ball.x = clamp(this.ball.x, maxNetX, minNetX);
    this.ball.z = clamp(this.ball.z, -this.pitch.goalHalfW + PHYSICS.BALL_RADIUS, this.pitch.goalHalfW - PHYSICS.BALL_RADIUS);
    this.ball.vy -= PHYSICS.GRAVITY * dt;
    this.ball.y += this.ball.vy * dt;
    if (this.ball.y < PHYSICS.BALL_RADIUS) {
      this.ball.y = PHYSICS.BALL_RADIUS;
      this.ball.vy = -this.ball.vy * 0.45;
    }
  }

  // ==================== INTELLIGENT BOT AI ====================
  _computeAllBotPlans() {
    for (const p of this.players) {
      if (!p.isBot || p.role !== 'outfield') continue;
      if (this.ball.ownerId === p.id) {
        p.plan = this._aiPlanBallCarrier(p);
      } else {
        p.plan = this._aiPlanOffBall(p);
      }
      p.ready = true;
    }
  }

  _aiPlanBallCarrier(bot) {
    const attackDir = bot.team === 'blue' ? 1 : -1;
    const goalX = attackDir * this.pitch.halfL;
    const distToGoal = Math.hypot(goalX - bot.x, -bot.z);
    const opps = this.players.filter((p) => p.team !== bot.team);
    const oppGk = opps.find((p) => p.role === 'gk');
    const mates = this.players.filter((p) => p.team === bot.team && p.role === 'outfield' && p.id !== bot.id);

    // 1. Evaluate subtle curved shots if in range
    if (distToGoal < PHYSICS.MAX_SHOT_RANGE * 0.88) {
      const targetZs = [
        -this.pitch.goalHalfW * 0.72,
        this.pitch.goalHalfW * 0.72,
        oppGk && oppGk.z > 0 ? -this.pitch.goalHalfW * 0.56 : this.pitch.goalHalfW * 0.56,
      ];
      const bends = [0, -0.75, 0.75, -0.45, 0.45];
      let bestShot = null;
      let bestScore = -999;

      for (const tz of targetZs) {
        for (const bend of bends) {
          const plan = buildCurvePlan('shoot', { x: bot.x, z: bot.z }, { x: goalX + attackDir * 0.6, z: tz }, bend, this.pitch);
          if (!plan) continue;
          let minOppClear = 99;
          for (const opp of opps) {
            if (opp.role === 'gk') continue;
            minOppClear = Math.min(minOppClear, minDistToCurve(plan, opp.x, opp.z, 12));
          }
          const gkDist = oppGk ? Math.abs(tz - oppGk.z) : 1.5;
          const score = minOppClear * 2.2 + gkDist * 1.4 - distToGoal * 0.14 + Math.random() * 0.4;
          if (score > bestScore) {
            bestScore = score;
            bestShot = plan;
          }
        }
      }
      if (bestShot && bestScore > 2.2) {
        return bestShot;
      }
    }

    // 2. Evaluate smart passes (including subtle curves around defenders)
    let bestPass = null;
    let bestPassScore = -999;
    const pressureDist = opps.reduce(
      (min, o) => (o.role === 'gk' ? min : Math.min(min, dist2D(bot.x, bot.z, o.x, o.z))),
      99
    );

    for (const mate of mates) {
      const target = {
        x: clamp(mate.x + attackDir * 1.6, -this.pitch.halfL + 1.8, this.pitch.halfL - 1.8),
        z: clamp(mate.z, -this.pitch.halfW + 1.5, this.pitch.halfW - 1.5),
      };
      const passDist = dist2D(bot.x, bot.z, target.x, target.z);
      if (passDist < 2.2 || passDist > PHYSICS.MAX_PASS_RANGE * 0.92) continue;

      for (const bend of [0, -0.65, 0.65]) {
        const plan = buildCurvePlan('pass', { x: bot.x, z: bot.z }, target, bend, this.pitch);
        if (!plan) continue;
        let minOppClear = 99;
        for (const opp of opps) {
          if (opp.role === 'gk') continue;
          minOppClear = Math.min(minOppClear, minDistToCurve(plan, opp.x, opp.z, 12));
        }
        const progress = (target.x - bot.x) * attackDir;
        const score = minOppClear * 2.0 + progress * 0.55 + (pressureDist < 3.6 ? 2.5 : -0.6);
        if (score > bestPassScore && minOppClear > 1.35) {
          bestPassScore = score;
          bestPass = plan;
        }
      }
    }
    if (bestPass && (pressureDist < 4.2 || bestPassScore > 5.0)) {
      return bestPass;
    }

    // 3. Otherwise dribble forward with gentle swerve away from nearest defender
    const nearestOpp = opps
      .filter((o) => o.role === 'outfield')
      .sort((a, b) => dist2D(bot.x, bot.z, a.x, a.z) - dist2D(bot.x, bot.z, b.x, b.z))[0];
    let targetZ = bot.z * 0.65;
    let bend = 0;
    if (nearestOpp && dist2D(bot.x, bot.z, nearestOpp.x, nearestOpp.z) < 6.0) {
      const avoidDir = bot.z >= nearestOpp.z ? 1 : -1;
      targetZ = clamp(bot.z + avoidDir * 2.2, -this.pitch.halfW + 1.5, this.pitch.halfW - 1.5);
      bend = avoidDir * attackDir * 0.45;
    }
    const target = {
      x: clamp(bot.x + attackDir * PHYSICS.MAX_DRIBBLE_DIST * 0.85, -this.pitch.halfL + 2.0, this.pitch.halfL - 2.0),
      z: targetZ,
    };
    return buildCurvePlan('dribble', { x: bot.x, z: bot.z }, target, bend, this.pitch);
  }

  _aiPlanOffBall(bot) {
    const attackDir = bot.team === 'blue' ? 1 : -1;
    const owner = this.ball.ownerId ? this.getPlayer(this.ball.ownerId) : null;
    const mates = this.players.filter((p) => p.team === bot.team && p.role === 'outfield');
    const opps = this.players.filter((p) => p.team !== bot.team && p.role === 'outfield');

    const distToBall = dist2D(bot.x, bot.z, this.ball.x, this.ball.z);
    const closestMateToBall = mates.slice().sort(
      (a, b) => dist2D(a.x, a.z, this.ball.x, this.ball.z) - dist2D(b.x, b.z, this.ball.x, this.ball.z)
    )[0];

    let dest = { x: bot.x + attackDir * 3.0, z: bot.z };
    let bend = 0;

    if (!owner) {
      // Loose ball: closest teammate sprints directly to claim it
      if (closestMateToBall && closestMateToBall.id === bot.id) {
        dest = {
          x: this.ball.x + this.ball.vx * 0.25,
          z: this.ball.z + this.ball.vz * 0.25,
        };
      } else {
        dest = {
          x: this.ball.x - attackDir * 2.5,
          z: bot.z + (bot.z >= 0 ? 1.8 : -1.8),
        };
      }
    } else if (owner.team === bot.team) {
      // Own team has ball: make smart supporting run ahead into open lane
      const sideSign = bot.slotIndex % 2 === 0 ? -1 : 1;
      dest = {
        x: clamp(owner.x + attackDir * (4.2 + (bot.slotIndex % 2) * 1.4), -this.pitch.halfL + 2.5, this.pitch.halfL - 2.6),
        z: clamp(sideSign * this.pitch.halfW * 0.54, -this.pitch.halfW + 1.5, this.pitch.halfW - 1.5),
      };
      // Avoid crowding another teammate's target
      if (dist2D(dest.x, dest.z, owner.x, owner.z) < 3.5) {
        dest.z = -Math.sign(owner.z || 1) * this.pitch.halfW * 0.5;
      }
      bend = sideSign * 0.28;
    } else {
      // Opponent has ball: press carrier or block shooting lane!
      if (closestMateToBall && closestMateToBall.id === bot.id) {
        dest = {
          x: owner.x - attackDir * 0.7,
          z: owner.z,
        };
      } else {
        // Block shooting lane halfway between ball carrier and own goal
        const ownGoalX = -attackDir * (this.pitch.halfL - 2.6);
        const markOpp = opps[bot.slotIndex % opps.length];
        if (bot.slotIndex === 2 || opps.length <= 2) {
          dest = {
            x: (owner.x + ownGoalX) * 0.5,
            z: owner.z * 0.55,
          };
        } else if (markOpp) {
          dest = {
            x: markOpp.x - attackDir * 1.4,
            z: markOpp.z,
          };
        }
      }
    }

    // Clamp destination distance to MAX_MOVE_DIST
    const dx = dest.x - bot.x;
    const dz = dest.z - bot.z;
    const d = Math.hypot(dx, dz);
    if (d > PHYSICS.MAX_MOVE_DIST * 0.92) {
      const s = (PHYSICS.MAX_MOVE_DIST * 0.92) / d;
      dest = { x: bot.x + dx * s, z: bot.z + dz * s };
    }
    return buildCurvePlan('move', { x: bot.x, z: bot.z }, dest, bend, this.pitch);
  }
}
