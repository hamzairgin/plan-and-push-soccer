// Shared quadratic Bezier, Ball Strike Point (hitX, hitY) & 3D loft/spin math
import { CURVE_LIMITS, PHYSICS, STRIKE_CURVE_LIMITS, getMaxRangeForAction } from './constants.js?v=20261226_planball_v2';

export function clamp(val, min, max) {
  return val < min ? min : val > max ? max : val;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function dist2D(ax, az, bx, bz) {
  return Math.hypot(bx - ax, bz - az);
}

/**
 * Clamps normalized strike coordinates (hitX, hitY) inside the unit circle.
 * hitX in [-1, 1]: right (+1) curls left, left (-1) curls right.
 * hitY in [-1, 1]: bottom (-1) lofts/chips high with backspin, top (+1) drives low with topspin.
 */
export function clampStrikePoint(hitX = 0, hitY = 0) {
  let x = Number(hitX) || 0;
  let y = Number(hitY) || 0;
  const r = Math.hypot(x, y);
  if (r > 1) {
    x /= r;
    y /= r;
  }
  return {
    hitX: round2(clamp(x, -1, 1)),
    hitY: round2(clamp(y, -1, 1)),
  };
}

/**
 * Shared deterministic launch parameters used by BOTH simulation physics and 3D trajectory preview.
 */
export function computeBallLaunchParams(action, length, hitX = 0, hitY = 0, customPassSpeed = null, goalDistFrac = null) {
  const isShoot = action === 'shoot' || action === 'first_time_shot';
  const sp = clampStrikePoint(hitX, hitY);
  const powerFrac = clamp(
    length / (isShoot ? PHYSICS.MAX_SHOT_RANGE * 0.85 : PHYSICS.MAX_PASS_RANGE * 0.85),
    0.18,
    1.0
  );

  const chip = sp.hitY < 0 ? clamp(-sp.hitY, 0, 1) : 0;
  const topspin = sp.hitY > 0 ? clamp(sp.hitY, 0, 1) : 0;

  let baseSpeed = isShoot
    ? PHYSICS.SHOT_MIN_SPEED + (PHYSICS.SHOT_MAX_SPEED - PHYSICS.SHOT_MIN_SPEED) * powerFrac
    : Number.isFinite(customPassSpeed) && customPassSpeed > 0
      ? clamp(customPassSpeed, 4.8, PHYSICS.PASS_MAX_SPEED)
      : PHYSICS.PASS_MIN_SPEED + (PHYSICS.PASS_MAX_SPEED - PHYSICS.PASS_MIN_SPEED) * powerFrac;

  // Topspin drives the ball harder & faster; strong chips trade slight horizontal speed for loft height
  baseSpeed *= 1 + topspin * PHYSICS.TOPSPIN_SPEED_BONUS - chip * 0.14;

  // Distance-scaled loft attenuation for shots:
  // Close range (<= 28% pitch length) keeps full chip sensitivity (can chip GK or go over crossbar).
  // Medium to long range smoothly attenuates vertical lift so far bottom hits dip back toward goal!
  let loftScale = 1.0;
  if (isShoot) {
    const distFrac =
      goalDistFrac !== null && Number.isFinite(goalDistFrac)
        ? clamp(goalDistFrac, 0, 1)
        : clamp(length / PHYSICS.MAX_SHOT_RANGE, 0, 1);
    if (distFrac > 0.28) {
      loftScale = lerp(1.0, 0.56, clamp((distFrac - 0.28) / 0.57, 0, 1));
    }
  }

  const baseLowVy = isShoot ? 0.55 + powerFrac * 0.65 : 0.3 + powerFrac * 0.35;
  const maxChipVy = isShoot ? PHYSICS.CHIP_MAX_VY_SHOOT : PHYSICS.CHIP_MAX_VY_PASS;
  const chipShape = isShoot ? Math.pow(chip, 1.05) : Math.pow(chip, 0.85);
  const vy =
    chip > 0.02
      ? baseLowVy + chipShape * (maxChipVy - baseLowVy) * (0.65 + 0.35 * powerFrac) * loftScale
      : Math.max(0.18, baseLowVy * (1 - topspin * 0.65));

  const dragMult = 1 - topspin * 0.22 + chip * 0.18;

  return {
    speed: baseSpeed,
    vy,
    dragMult,
    backspin: chip,
    topspin,
    powerFrac,
    loftScale,
  };
}

export function evalQuadBezier(p0, p1, p2, t) {
  const u = 1 - t;
  return {
    x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
    z: u * u * p0.z + 2 * u * t * p1.z + t * t * p2.z,
  };
}

export function evalQuadBezierTangent(p0, p1, p2, t) {
  const dx = 2 * (1 - t) * (p1.x - p0.x) + 2 * t * (p2.x - p1.x);
  const dz = 2 * (1 - t) * (p1.z - p0.z) + 2 * t * (p2.z - p1.z);
  const len = Math.hypot(dx, dz) || 1e-6;
  return { x: dx / len, z: dz / len };
}

export function buildArcLengthTable(p0, p1, p2, samples = 32) {
  const pts = [];
  const cum = [];
  let total = 0;

  let prev = evalQuadBezier(p0, p1, p2, 0);
  pts.push(prev);
  cum.push(0);

  for (let i = 1; i <= samples; i++) {
    const t = i / samples;
    const cur = evalQuadBezier(p0, p1, p2, t);
    total += Math.hypot(cur.x - prev.x, cur.z - prev.z);
    pts.push(cur);
    cum.push(total);
    prev = cur;
  }

  return {
    totalLength: total,
    sampleAtDistance(s) {
      if (total <= 1e-5) {
        return { x: p0.x, z: p0.z, tx: 1, tz: 0, t: 0 };
      }
      const clamped = clamp(s, 0, total);
      let lo = 0;
      let hi = samples;
      while (lo < hi - 1) {
        const mid = (lo + hi) >> 1;
        if (cum[mid] <= clamped) lo = mid;
        else hi = mid;
      }
      const segStart = cum[lo];
      const segEnd = cum[hi];
      const frac = segEnd > segStart ? (clamped - segStart) / (segEnd - segStart) : 0;
      const t = (lo + frac) / samples;
      const x = lerp(pts[lo].x, pts[hi].x, frac);
      const z = lerp(pts[lo].z, pts[hi].z, frac);
      const tan = evalQuadBezierTangent(p0, p1, p2, t);
      return { x, z, tx: tan.x, tz: tan.z, t };
    },
    getPolyline(count = 24) {
      const out = [];
      for (let i = 0; i <= count; i++) {
        out.push(evalQuadBezier(p0, p1, p2, i / count));
      }
      return out;
    },
  };
}

export function clampPointToPitch(pt, pitch, action) {
  const isShot = action === 'shoot' || action === 'first_time_shot';
  const margin = isShot || action === 'pass' ? PHYSICS.BALL_RADIUS * 0.6 : PHYSICS.PLAYER_RADIUS + 0.15;
  const maxW = pitch.halfW - margin;
  const z = clamp(pt.z, -maxW, maxW);
  let maxL = pitch.halfL - margin;
  if (isShot && Math.abs(z) < pitch.goalHalfW - PHYSICS.BALL_RADIUS * 0.5) {
    maxL = pitch.halfL + pitch.goalDepth * 0.8;
  }
  const x = clamp(pt.x, -maxL, maxL);
  return { x, z };
}

/**
 * Builds a clean straight base aim plan shaped solely by the Ball Strike Point (hitX, hitY).
 * - Right side of ball (hitX > 0) bends subtly LEFT relative to shot direction.
 * - Left side of ball (hitX < 0) bends subtly RIGHT relative to shot direction.
 * - Move & Dribble are always straight (hitX = 0, hitY = 0).
 */
export function buildPlanFromAim(p0Input, p2Input, action, pitch, hitX = 0, hitY = 0, customPassSpeed = null) {
  if (!p0Input || !p2Input) return null;
  const safeAction = CURVE_LIMITS[action] !== undefined ? action : 'move';
  const maxRange = getMaxRangeForAction(safeAction);
  const p0 = { x: round2(p0Input.x), z: round2(p0Input.z) };
  let rawEnd = { x: Number(p2Input.x) || p0.x, z: Number(p2Input.z) || p0.z };

  let dx = rawEnd.x - p0.x;
  let dz = rawEnd.z - p0.z;
  let chordLen = Math.hypot(dx, dz);
  if (chordLen < PHYSICS.MIN_PLAN_DIST) return null;

  if (chordLen > maxRange) {
    const scale = maxRange / chordLen;
    rawEnd = { x: p0.x + dx * scale, z: p0.z + dz * scale };
  }

  const p2c = clampPointToPitch(rawEnd, pitch, safeAction);
  const p2 = { x: round2(p2c.x), z: round2(p2c.z) };
  dx = p2.x - p0.x;
  dz = p2.z - p0.z;
  chordLen = Math.hypot(dx, dz);
  if (chordLen < PHYSICS.MIN_PLAN_DIST) return null;

  const isBallStrike = safeAction === 'shoot' || safeAction === 'first_time_shot' || safeAction === 'pass';
  const sp = isBallStrike ? clampStrikePoint(hitX, hitY) : { hitX: 0, hitY: 0 };

  // Physically accurate Magnus curl via right-hand normal viewed from +Y above:
  // For unit aim u = (ux, uz), right-hand normal is R = (-uz, ux) and left-hand normal is L = (uz, -ux).
  // Quadratic Bézier acceleration is B''(t) = 4 * (mid - p1), so placing p1 along +R bows out to the right
  // and curves COUNTER-CLOCKWISE (right-to-left, accelerating along +L) into p2!
  // - Right strike (hitX > 0): bows right, curves RIGHT -> LEFT (CCW from above).
  // - Left strike (hitX < 0): bows left, curves LEFT -> RIGHT (CW from above).
  const ux = dx / chordLen;
  const uz = dz / chordLen;
  const rx = -uz;
  const rz = ux;

  const curveLimit = isBallStrike ? STRIKE_CURVE_LIMITS[safeAction] : 0;
  const deflect = sp.hitX * curveLimit * chordLen;
  const midX = (p0.x + p2.x) * 0.5;
  const midZ = (p0.z + p2.z) * 0.5;
  const p1 = {
    x: round2(midX + rx * (deflect * 2)),
    z: round2(midZ + rz * (deflect * 2)),
  };

  const table = buildArcLengthTable(p0, p1, p2, 24);
  const targetGoalX = p2.x >= p0.x ? pitch.halfL : -pitch.halfL;
  const goalDistFrac = clamp(Math.abs(targetGoalX - p0.x) / Math.max(1, pitch.halfL * 2), 0, 1);
  return {
    action: safeAction,
    p0,
    p1,
    p2,
    hitX: sp.hitX,
    hitY: sp.hitY,
    goalDistFrac: round2(goalDistFrac),
    passSpeed: safeAction === 'pass' && Number.isFinite(customPassSpeed) && customPassSpeed > 0
      ? round2(clamp(customPassSpeed, 4.8, PHYSICS.PASS_MAX_SPEED))
      : null,
    length: round2(table.totalLength),
    bendRatio: chordLen > 1e-4 ? round2(deflect / chordLen) : 0,
  };
}

/**
 * Sanitizes any plan from network or AI using buildPlanFromAim so physics stay deterministic.
 */
export function clampCurvePlan(plan, pitch) {
  if (!plan || !plan.p0 || !plan.p2) return null;
  const action = CURVE_LIMITS[plan.action] !== undefined ? plan.action : 'move';
  return buildPlanFromAim(
    plan.p0,
    plan.p2,
    action,
    pitch,
    plan.hitX !== undefined ? plan.hitX : 0,
    plan.hitY !== undefined ? plan.hitY : 0,
    plan.passSpeed || null
  );
}

/**
 * Evaluates accurate 3D trajectory points [{ x, y, z }] for live preview ribbons,
 * matching both subtle horizontal Magnus curl and true vertical chip/loft height with bounce!
 */
export function sample3DTrajectory(plan, count = 24, outBuffer = null) {
  const table = buildArcLengthTable(plan.p0, plan.p1, plan.p2, Math.max(20, count));
  const isBallStrike = plan.action === 'shoot' || plan.action === 'first_time_shot' || plan.action === 'pass';
  const out = outBuffer || new Array(count + 1);

  if (!isBallStrike) {
    for (let i = 0; i <= count; i++) {
      const f = i / count;
      const s = table.sampleAtDistance(f * table.totalLength);
      if (out[i]) {
        out[i].x = s.x;
        out[i].y = 0.14;
        out[i].z = s.z;
      } else {
        out[i] = { x: s.x, y: 0.14, z: s.z };
      }
    }
    return { points: out, totalLength: table.totalLength };
  }

  const params = computeBallLaunchParams(
    plan.action,
    table.totalLength,
    plan.hitX || 0,
    plan.hitY || 0,
    plan.passSpeed || null,
    plan.goalDistFrac !== undefined ? plan.goalDistFrac : null
  );
  const totalTime = table.totalLength / Math.max(4, params.speed * 0.94);
  const dt = totalTime / count;

  let y = PHYSICS.BALL_RADIUS;
  let vy = params.vy;
  let dist = 0;
  let spd = params.speed;
  let backspin = params.backspin;
  const minSpd = plan.action === 'shoot' || plan.action === 'first_time_shot' ? 9.5 : 5.5;

  for (let i = 0; i <= count; i++) {
    const s = table.sampleAtDistance(dist);
    const drawY = Math.max(0.14, y * 0.96);
    if (out[i]) {
      out[i].x = s.x;
      out[i].y = drawY;
      out[i].z = s.z;
    } else {
      out[i] = { x: s.x, y: drawY, z: s.z };
    }

    if (i < count) {
      dist = Math.min(table.totalLength, dist + spd * dt);
      spd = Math.max(minSpd, spd * Math.exp(-0.28 * params.dragMult * dt));
      vy -= PHYSICS.GRAVITY * dt;
      y += vy * dt;
      if (y <= PHYSICS.BALL_RADIUS) {
        y = PHYSICS.BALL_RADIUS;
        if (vy < -2.2) {
          vy = -vy * PHYSICS.BALL_BOUNCE_Y;
          if (backspin > 0) {
            spd *= Math.max(0.55, 1 - PHYSICS.BACKSPIN_BOUNCE_BRAKE * backspin);
            backspin *= 0.4;
          }
        } else {
          vy = 0;
        }
      }
    }
  }

  return { points: out, totalLength: table.totalLength, peakY: params.vy };
}

/**
 * Computes minimum distance from a line segment (a -> b) to point p (for passing-lane clearance).
 */
export function minDistToSegment(ax, az, bx, bz, px, pz) {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-6) return Math.hypot(px - ax, pz - az);
  const t = clamp(((px - ax) * vx + (pz - az) * vz) / lenSq, 0, 1);
  return Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
}

/**
 * Computes minimum distance from a quadratic Bezier curve to a point (for AI lane clearance).
 */
export function minDistToCurve(plan, px, pz, samples = 14) {
  if (!plan) return Infinity;
  let best = Infinity;
  for (let i = 1; i <= samples; i++) {
    const pt = evalQuadBezier(plan.p0, plan.p1, plan.p2, i / samples);
    const d = Math.hypot(pt.x - px, pt.z - pz);
    if (d < best) best = d;
  }
  return best;
}

/**
 * Resolves collision against circular cylindrical pinball bumpers centered directly
 * on all 4 pitch corner vertices (sx * halfL, sz * halfW).
 */
export function resolveCornerBevel(x, z, pitch, radius) {
  const bumperR = PHYSICS.CORNER_BUMPER_RADIUS || PHYSICS.CORNER_BEVEL || 2.15;
  const sx = x >= 0 ? 1 : -1;
  const sz = z >= 0 ? 1 : -1;
  const cx = sx * pitch.halfL;
  const cz = sz * pitch.halfW;
  const dx = x - cx;
  const dz = z - cz;
  const dist = Math.hypot(dx, dz);
  const minDist = bumperR + radius;
  if (dist < minDist) {
    let nx;
    let nz;
    if (dist > 1e-5) {
      nx = dx / dist;
      nz = dz / dist;
    } else {
      nx = -sx * Math.SQRT1_2;
      nz = -sz * Math.SQRT1_2;
    }
    return { hit: true, x: cx + nx * minDist, z: cz + nz * minDist, nx, nz };
  }
  return { hit: false, x, z, nx: 0, nz: 0 };
}

/**
 * Evaluates a goalkeeper's smooth outward-bowing curved arc track in front of the goal mouth.
 * Supports explicit goalSideSign (-1 left, +1 right) for halftime side swaps.
 * Returns position (x, z), outward normal (nx, nz), facing angle, unit tangent (tx, tz) along +Z, and maxZ.
 */
export function evalGkArc(pitch, team, zInput = 0, goalSideSign = null) {
  const sign = goalSideSign === -1 || goalSideSign === 1 ? goalSideSign : (team === 'blue' ? -1 : 1);
  const maxZ = Math.max(0.8, pitch.goalHalfW - PHYSICS.GK_RADIUS * 0.65);
  const z = clamp(Number(zInput) || 0, -maxZ, maxZ);
  const u = z / maxZ; // [-1, 1]
  const edgeInset = Math.max(0.48, pitch.gkInset * 0.45);
  const arcBulge = clamp(pitch.penaltyL * (PHYSICS.GK_ARC_BULGE_RATIO || 0.1), 0.4, 0.58);
  const x = sign * (pitch.halfL - edgeInset - arcBulge * (1 - u * u));

  // Derivative dx/dz along increasing z
  const dxdz = sign * ((2 * arcBulge * u) / maxZ);
  const tLen = Math.hypot(dxdz, 1) || 1;
  const tx = dxdz / tLen;
  const tz = 1 / tLen;

  // Outward normal pointing into the pitch (toward midfield)
  const outSign = -sign;
  let nx = outSign * tz;
  let nz = -outSign * tx;
  const nLen = Math.hypot(nx, nz) || 1;
  nx /= nLen;
  nz /= nLen;

  return {
    x,
    z,
    nx,
    nz,
    tx,
    tz,
    facing: Math.atan2(nz, nx),
    maxZ,
    edgeInset,
    arcBulge,
  };
}

/**
 * Computes the visible open shooting angle (in degrees) between the two goalposts from (x, z).
 */
export function computeGoalAngleDeg(x, z, goalX, goalHalfW) {
  const ax = goalX - x;
  const az = -goalHalfW - z;
  const bx = goalX - x;
  const bz = goalHalfW - z;
  const la = Math.hypot(ax, az);
  const lb = Math.hypot(bx, bz);
  if (la < 1e-4 || lb < 1e-4) return 0;
  const dot = clamp((ax * bx + az * bz) / (la * lb), -1, 1);
  return (Math.acos(dot) * 180) / Math.PI;
}
