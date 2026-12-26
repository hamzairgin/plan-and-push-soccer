// Shared game constants for Plan & Push Soccer

export const PITCH_CONFIGS = {
  2: {
    teamSize: 2,
    scale: 1.0,
    label: '2v2',
    desc: '2v2',
    halfL: 11.5,
    halfW: 7.2,
    goalHalfW: 2.95,
    goalHeight: 3.15,
    goalDepth: 2.6,
    gkInset: 1.15,
    penaltyL: 4.0,
    penaltyW: 4.6,
    centerRadius: 2.3,
  },
  3: {
    teamSize: 3,
    scale: 1.25,
    label: '3v3',
    desc: '3v3',
    halfL: 14.375,
    halfW: 9.0,
    goalHalfW: 3.28,
    goalHeight: 3.15,
    goalDepth: 2.75,
    gkInset: 1.2,
    penaltyL: 5.0,
    penaltyW: 5.4,
    centerRadius: 2.85,
  },
  4: {
    teamSize: 4,
    scale: 1.5,
    label: '4v4',
    desc: '4v4',
    halfL: 17.25,
    halfW: 10.8,
    goalHalfW: 3.6,
    goalHeight: 3.15,
    goalDepth: 2.9,
    gkInset: 1.25,
    penaltyL: 6.0,
    penaltyW: 6.2,
    centerRadius: 3.4,
  },
  5: {
    teamSize: 5,
    scale: 1.75,
    label: '5v5',
    desc: '5v5',
    halfL: 20.125,
    halfW: 12.6,
    goalHalfW: 3.92,
    goalHeight: 3.15,
    goalDepth: 3.05,
    gkInset: 1.3,
    penaltyL: 7.0,
    penaltyW: 7.0,
    centerRadius: 3.95,
  },
};

export const TIMINGS = {
  PLAN_DURATION: 6.0,
  EXEC_DURATION: 2.8,
  GOAL_CELEBRATION_DURATION: 2.4,
  HALFTIME_BANNER_DURATION: 2.6,
  GOLDEN_GOAL_BANNER_DURATION: 2.4,
  RESTART_BANNER_DURATION: 1.05,
  MATCH_REAL_DURATION: 180.0,
  HALFTIME_REAL_SEC: 90.0,
  SETTLE_MIN_TIME: 1.1,
  AI_PLAN_DELAY: 0.42,
};

export const RULES = {
  WIN_SCORE: 5,
  MIN_TEAM_SIZE: 2,
  MAX_TEAM_SIZE: 5,
};

export const PHYSICS = {
  PLAYER_RADIUS: 0.62,
  GK_RADIUS: 0.68,
  BALL_RADIUS: 0.38,
  POST_RADIUS: 0.22,
  CORNER_BEVEL: 2.15,
  CORNER_BUMPER_RADIUS: 2.15,

  MAX_MOVE_DIST: 7.5,
  MAX_DRIBBLE_DIST: 6.2,
  MAX_PASS_RANGE: 18.0,
  MAX_SHOT_RANGE: 22.0,

  MIN_PLAN_DIST: 0.75,

  // Speeds (world units per second)
  PLAYER_RUN_SPEED: 7.8,
  PLAYER_DRIBBLE_SPEED: 6.6,
  PASS_MIN_SPEED: 7.2,
  PASS_MAX_SPEED: 13.8,
  SHOT_MIN_SPEED: 16.5,
  SHOT_MAX_SPEED: 30.0,

  // Goalkeeper curved arc rail physics (short controlled lateral hop-and-stretch dive along the arc)
  GK_SPEED: 8.6,
  GK_DIVE_GOAL_FRAC: 0.21,
  GK_DIVE_DURATION: 0.36,
  GK_RECOVER_DURATION: 0.22,
  GK_DIVE_COOLDOWN: 1.15,
  GK_ARC_BULGE_RATIO: 0.1,
  GK_ACCEL: 32.0,
  GK_DECEL: 26.0,
  GK_AI_REACTION_DELAY: 0.2,
  GK_DEFLECT_MIN_X: 10.5,

  // Friction, loft/spin & restitution
  GRASS_DRAG: 1.55,
  PLAYER_SLIDE_DRAG: 5.2,
  WALL_RESTITUTION: 0.78,
  POST_RESTITUTION: 0.85,
  GRAVITY: 26.0,
  BALL_BOUNCE_Y: 0.54,
  PLAYER_HEIGHT: 1.85,
  GK_REACH_HEIGHT: 2.4,
  GK_DIVE_REACH_HEIGHT: 2.95,
  GK_JUMP_DURATION: 0.44,
  GK_JUMP_REACH_HEIGHT: 3.22,
  HALISAHA_CEILING_Y: 5.4,
  CHIP_MAX_VY_SHOOT: 21.5,
  CHIP_MAX_VY_PASS: 17.5,
  TOPSPIN_SPEED_BONUS: 0.1,
  BACKSPIN_BOUNCE_BRAKE: 0.28,
  KICK_IMMUNITY_TIME: 0.24,
  BLOCK_SPEED_THRESHOLD: 19.0,
  POSSESSION_OFFSET: 1.08,
  STEAL_BUMP_SPEED: 2.2,
};

// Realistic, subtle Magnus lateral curl limits when |hitX| = 1.0 on the Ball Strike Point widget.
// Keeps shots & passes tactical and authentic — never boomerang curves.
export const STRIKE_CURVE_LIMITS = {
  shoot: 0.13,
  first_time_shot: 0.13,
  pass: 0.1,
};

export const CURVE_LIMITS = {
  shoot: 0.13,
  first_time_shot: 0.13,
  pass: 0.1,
  dribble: 0.0,
  move: 0.0,
};

export const ACTION_COLORS = {
  shoot: 0xff5a36,
  first_time_shot: 0xffc107,
  pass: 0x1fd6ff,
  dribble: 0xffd43b,
  move_blue: 0x3b9dff,
  move_red: 0xff4f6d,
};

export const TEAM_COLORS = {
  blue: {
    primary: 0x2589ff,
    secondary: 0x64b5ff,
    dark: 0x1152a8,
    gk: 0x19d68b,
    gkAccent: 0xffeb66,
    css: '#2589ff',
    lightCss: '#64b5ff',
    label: 'BLUE',
  },
  red: {
    primary: 0xff3b5c,
    secondary: 0xff758f,
    dark: 0xad1633,
    gk: 0xffb324,
    gkAccent: 0xffffff,
    css: '#ff3b5c',
    lightCss: '#ff758f',
    label: 'RED',
  },
};

export const BOT_NAMES = {
  blue: ['Bloop', 'Pip', 'Flip', 'Nori', 'Mochi'],
  red: ['Blaze', 'Koko', 'Zazu', 'Riko', 'Poppy'],
};

export function getMaxRangeForAction(action) {
  switch (action) {
    case 'shoot':
    case 'first_time_shot':
      return PHYSICS.MAX_SHOT_RANGE;
    case 'pass':
      return PHYSICS.MAX_PASS_RANGE;
    case 'dribble':
      return PHYSICS.MAX_DRIBBLE_DIST;
    case 'move':
    default:
      return PHYSICS.MAX_MOVE_DIST;
  }
}

export function isInOpponentPenaltyBox(player, pitch, sidesSwapped = false) {
  if (!player || !pitch || player.role !== 'outfield') return false;
  const inZ = Math.abs(player.z) <= pitch.penaltyW + 0.35;
  if (!inZ) return false;
  const attackDir = (player.team === 'blue' ? 1 : -1) * (sidesSwapped ? -1 : 1);
  if (attackDir > 0) {
    return player.x >= pitch.halfL - pitch.penaltyL - 0.35;
  }
  return player.x <= -pitch.halfL + pitch.penaltyL + 0.35;
}

export function canUseFirstTimeShot(player, snapshot) {
  if (!player || !snapshot || player.role !== 'outfield') return false;
  if (snapshot.ball.ownerId === player.id) return false;
  if (!isInOpponentPenaltyBox(player, snapshot.pitch, Boolean(snapshot.sidesSwapped))) return false;

  const owner = snapshot.ball.ownerId
    ? snapshot.players.find((p) => p.id === snapshot.ball.ownerId)
    : null;
  if (owner) return owner.team === player.team;

  // Loose ball: allow if a teammate is closest to contesting it (ball chaser)
  const bx = snapshot.ball.x;
  const bz = snapshot.ball.z;
  let closestTeam = null;
  let bestDist = Infinity;
  for (const p of snapshot.players) {
    if (p.role !== 'outfield') continue;
    const d = Math.hypot(p.x - bx, p.z - bz);
    if (d < bestDist) {
      bestDist = d;
      closestTeam = p.team;
    }
  }
  return closestTeam === player.team || snapshot.ball.lastTouchTeam === player.team;
}

export function getPitchConfig(teamSize) {
  const clamped = Math.max(2, Math.min(5, Math.round(Number(teamSize) || 3)));
  return PITCH_CONFIGS[clamped];
}

export const DEFAULT_ARENA = 'sokak';

export const ARENAS = {
  sokak: {
    id: 'sokak',
    label: 'Sokak',
    icon: '🚗',
    desc: 'Asfalt sokak • Taş direkler • Park etmiş arabalar',
  },
  halisaha: {
    id: 'halisaha',
    label: 'Halısaha',
    icon: '🏟️',
    desc: 'Çizgili suni çim • Tel örgü kafes • Gece projektörleri',
  },
  orman: {
    id: 'orman',
    label: 'Orman',
    icon: '🌲',
    desc: 'Doğal çim • Ağaç direkler • Orman açıklığı',
  },
  gercekci: {
    id: 'gercekci',
    label: 'Stadyum',
    icon: '🏟️',
    desc: 'Gerçekçi saha • Taç, Aut ve Korner aktif',
  },
};

export function sanitizeArenaId(id) {
  return ARENAS[id] ? id : DEFAULT_ARENA;
}
