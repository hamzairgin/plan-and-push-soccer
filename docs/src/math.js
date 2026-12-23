// Shared quadratic Bezier & subtle-curve math for Plan & Push Soccer
import { CURVE_LIMITS, PHYSICS, getMaxRangeForAction } from './constants.js';

export function clamp(val, min, max) {
  return val < min ? min : val > max ? max : val;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function dist2D(ax, az, bx, bz) {
  return Math.hypot(bx - ax, bz - az);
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
  const margin = action === 'shoot' || action === 'pass' ? PHYSICS.BALL_RADIUS * 0.6 : PHYSICS.PLAYER_RADIUS + 0.15;
  const maxW = pitch.halfW - margin;
  const z = clamp(pt.z, -maxW, maxW);
  let maxL = pitch.halfL - margin;
  // Allow shots to aim into the goal mouths
  if (action === 'shoot' && Math.abs(z) < pitch.goalHalfW - PHYSICS.BALL_RADIUS * 0.5) {
    maxL = pitch.halfL + pitch.goalDepth * 0.8;
  }
  const x = clamp(pt.x, -maxL, maxL);
  return { x, z };
}

export function clampCurvePlan(plan, pitch) {
  if (!plan || !plan.p0 || !plan.p2) return null;
  const action = CURVE_LIMITS[plan.action] !== undefined ? plan.action : 'move';
  const maxRange = getMaxRangeForAction(action);
  const p0 = { x: Number(plan.p0.x) || 0, z: Number(plan.p0.z) || 0 };
  let rawEnd = { x: Number(plan.p2.x) || p0.x, z: Number(plan.p2.z) || p0.z };

  // Clamp endpoint distance to action max range
  let dx = rawEnd.x - p0.x;
  let dz = rawEnd.z - p0.z;
  let chordLen = Math.hypot(dx, dz);
  if (chordLen < PHYSICS.MIN_PLAN_DIST) {
    return null;
  }
  if (chordLen > maxRange) {
    const scale = maxRange / chordLen;
    rawEnd = { x: p0.x + dx * scale, z: p0.z + dz * scale };
  }

  const p2 = clampPointToPitch(rawEnd, pitch, action);
  dx = p2.x - p0.x;
  dz = p2.z - p0.z;
  chordLen = Math.hypot(dx, dz);
  if (chordLen < PHYSICS.MIN_PLAN_DIST) {
    return null;
  }

  const ux = dx / chordLen;
  const uz = dz / chordLen;
  // Perpendicular unit vector (left-hand normal on XZ plane)
  const nx = -uz;
  const nz = ux;

  const midX = (p0.x + p2.x) * 0.5;
  const midZ = (p0.z + p2.z) * 0.5;

  const rawP1 = plan.p1 || { x: midX, z: midZ };
  const ctrlOffset = (Number(rawP1.x) - midX) * nx + (Number(rawP1.z) - midZ) * nz;
  // For a quadratic Bezier, midpoint deflection equals 0.5 * control offset
  const maxDeflect = CURVE_LIMITS[action] * chordLen;
  const deflect = clamp(ctrlOffset * 0.5, -maxDeflect, maxDeflect);
  const p1 = {
    x: midX + nx * (deflect * 2),
    z: midZ + nz * (deflect * 2),
  };

  const table = buildArcLengthTable(p0, p1, p2, 24);
  const bendRatio = chordLen > 1e-4 ? deflect / chordLen : 0;

  return {
    action,
    p0,
    p1,
    p2,
    length: table.totalLength,
    bendRatio,
  };
}

/**
 * Fits a smooth, realistic subtle quadratic Bezier curve from a freehand stroke.
 * extraBend is in normalized units [-1, 1] scaled against the action's CURVE_LIMITS.
 */
export function fitSubtleCurveFromStroke(p0Input, strokePoints, action, pitch, extraBend = 0) {
  if (!strokePoints || strokePoints.length === 0) return null;
  const safeAction = CURVE_LIMITS[action] !== undefined ? action : 'move';
  const maxRange = getMaxRangeForAction(safeAction);
  const p0 = { x: p0Input.x, z: p0Input.z };
  const last = strokePoints[strokePoints.length - 1];

  let dx = last.x - p0.x;
  let dz = last.z - p0.z;
  let chordLen = Math.hypot(dx, dz);
  if (chordLen < PHYSICS.MIN_PLAN_DIST) {
    return null;
  }

  let endCandidate = last;
  if (chordLen > maxRange) {
    const s = maxRange / chordLen;
    endCandidate = { x: p0.x + dx * s, z: p0.z + dz * s };
  }
  const p2 = clampPointToPitch(endCandidate, pitch, safeAction);
  dx = p2.x - p0.x;
  dz = p2.z - p0.z;
  chordLen = Math.hypot(dx, dz);
  if (chordLen < PHYSICS.MIN_PLAN_DIST) {
    return null;
  }

  const ux = dx / chordLen;
  const uz = dz / chordLen;
  const nx = -uz;
  const nz = ux;

  // Weighted perpendicular deviation from the chord across the stroke
  let weightSum = 0;
  let weightedDev = 0;
  for (let i = 0; i < strokePoints.length; i++) {
    const sp = strokePoints[i];
    const relX = sp.x - p0.x;
    const relZ = sp.z - p0.z;
    const proj = relX * ux + relZ * uz;
    const u = proj / chordLen;
    if (u <= 0.05 || u >= 0.95) continue;
    const perp = relX * nx + relZ * nz;
    // Quadratic Bezier basis weight peaked at u = 0.5
    const w = Math.sin(u * Math.PI);
    weightedDev += perp * w;
    weightSum += w * (4 * u * (1 - u));
  }

  const maxDeflect = CURVE_LIMITS[safeAction] * chordLen;
  let deflect = weightSum > 0.25 ? (weightedDev / weightSum) * 0.92 : 0;
  // Deadzone so straight drags feel crisp and clean
  if (Math.abs(deflect) < 0.03 * chordLen) {
    deflect = 0;
  }
  // Add manual bend adjustment (Q/E or wheel)
  if (extraBend !== 0) {
    deflect += clamp(extraBend, -1, 1) * maxDeflect;
  }
  deflect = clamp(deflect, -maxDeflect, maxDeflect);

  const midX = (p0.x + p2.x) * 0.5;
  const midZ = (p0.z + p2.z) * 0.5;
  const p1 = {
    x: midX + nx * (deflect * 2),
    z: midZ + nz * (deflect * 2),
  };

  const table = buildArcLengthTable(p0, p1, p2, 24);
  return {
    action: safeAction,
    p0,
    p1,
    p2,
    length: table.totalLength,
    bendRatio: chordLen > 1e-4 ? deflect / chordLen : 0,
  };
}

/**
 * Helper for AI / programmatic curves with an explicit normalized bend in [-1, 1].
 */
export function buildCurvePlan(action, p0, p2, normalizedBend, pitch) {
  const safeAction = CURVE_LIMITS[action] !== undefined ? action : 'move';
  const dx = p2.x - p0.x;
  const dz = p2.z - p0.z;
  const len = Math.hypot(dx, dz) || 1;
  const nx = -dz / len;
  const nz = dx / len;
  const midX = (p0.x + p2.x) * 0.5;
  const midZ = (p0.z + p2.z) * 0.5;
  const maxDeflect = CURVE_LIMITS[safeAction] * len;
  const deflect = clamp(normalizedBend, -1, 1) * maxDeflect;
  const p1 = {
    x: midX + nx * (deflect * 2),
    z: midZ + nz * (deflect * 2),
  };
  return clampCurvePlan({ action: safeAction, p0, p1, p2 }, pitch);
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
 * Keeps a point inside the rounded-rectangle arena perimeter (excluding goal mouths).
 */
export function resolveCornerBevel(x, z, pitch, radius) {
  const cornerL = pitch.halfL - PHYSICS.CORNER_BEVEL;
  const cornerW = pitch.halfW - PHYSICS.CORNER_BEVEL;
  if (Math.abs(x) > cornerL && Math.abs(z) > cornerW) {
    const sx = x >= 0 ? 1 : -1;
    const sz = z >= 0 ? 1 : -1;
    const dx = Math.abs(x) - cornerL;
    const dz = Math.abs(z) - cornerW;
    const maxSum = PHYSICS.CORNER_BEVEL - radius;
    const sum = (dx + dz) * Math.SQRT1_2;
    if (sum > maxSum) {
      const pen = sum - maxSum;
      const nx = -sx * Math.SQRT1_2;
      const nz = -sz * Math.SQRT1_2;
      return { hit: true, x: x + nx * pen, z: z + nz * pen, nx, nz };
    }
  }
  return { hit: false, x, z, nx: 0, nz: 0 };
}
