/**
 * Standalone adaptation of the user's existing
 * Scaling_Debruijn/docs/widgets/gamma23_chambers/arrangement.js.
 * Level coefficients are copied from that reference and agree with
 * Scaling_Debruijn/docs/uniquetilings/verify_kmax_counts.py, threshold_levels.
 * See public/references/counts.md for the conventions and numerical policy.
 *
 * This module describes ceiling chambers only: no tile/center generator,
 * independent fifth phase, or cross-project runtime import is involved.
 */

export const RHO = (Math.sqrt(5) - 1) / 2;
export const PHI = (Math.sqrt(5) + 1) / 2;
export const SUM_BOUNDARY_EPSILON = 1e-9;
export const THRESHOLD_BOUNDARY_EPSILON = 1e-8;

// Each pair [a, b] represents the exact algebraic level a + b*rho.
export const LEVELS = {
  0: {
    1: [[0, 0], [0, 1]],
    2: [[0, 0], [1, -1], [0, 1], [1, 0], [0, 2], [0, 3]],
    3: [[1, -2], [0, 0], [0, 1], [1, 0], [0, 2], [2, -1], [0, 3]],
    4: [[0, 1], [2, -2], [1, 0], [0, 2], [0, 3]],
  },
  1: {
    1: [[2, -4], [-1, 1], [1, -2], [-2, 3], [0, 0], [2, -3], [-1, 2], [1, -1], [-2, 4], [0, 1], [2, -2], [-1, 3]],
    2: [[2, -4], [-1, 1], [1, -2], [-2, 3], [0, 0], [2, -3], [-1, 2], [1, -1], [-2, 4], [0, 1], [2, -2], [-1, 3], [1, 0], [-2, 5], [0, 2], [2, -1], [-1, 4], [1, 1], [-2, 6], [0, 3]],
    3: [[2, -4], [-1, 1], [1, -2], [-2, 3], [0, 0], [2, -3], [-1, 2], [1, -1], [-2, 4], [0, 1], [2, -2], [-1, 3], [1, 0], [-2, 5], [0, 2], [2, -1], [-1, 4], [1, 1], [-2, 6], [3, -2], [0, 3]],
    4: [[-2, 4], [0, 1], [2, -2], [-1, 3], [1, 0], [-2, 5], [3, -3], [0, 2], [2, -1], [-1, 4], [1, 1], [-2, 6], [3, -2], [0, 3]],
  },
  2: {
    1: [[-3, 4], [2, -4], [-1, 1], [4, -7], [-4, 6], [1, -2], [-2, 3], [3, -5], [0, 0], [-3, 5], [2, -3], [-1, 2], [4, -6], [-4, 7], [1, -1], [-2, 4], [3, -4], [0, 1], [-3, 6], [2, -2], [-1, 3], [4, -5], [-4, 8]],
    2: [[-3, 4], [2, -4], [-1, 1], [4, -7], [-4, 6], [1, -2], [-2, 3], [3, -5], [0, 0], [-3, 5], [2, -3], [-1, 2], [4, -6], [-4, 7], [1, -1], [-2, 4], [3, -4], [0, 1], [-3, 6], [2, -2], [-1, 3], [4, -5], [-4, 8], [1, 0], [-2, 5], [3, -3], [0, 2], [-3, 7], [2, -1], [-1, 4], [4, -4], [-4, 9], [1, 1], [-2, 6], [3, -2], [0, 3], [-3, 8]],
    3: [[-3, 4], [2, -4], [-1, 1], [4, -7], [-4, 6], [1, -2], [-2, 3], [3, -5], [0, 0], [-3, 5], [2, -3], [-1, 2], [4, -6], [-4, 7], [1, -1], [-2, 4], [3, -4], [0, 1], [-3, 6], [2, -2], [-1, 3], [4, -5], [-4, 8], [1, 0], [-2, 5], [3, -3], [0, 2], [-3, 7], [2, -1], [-1, 4], [4, -4], [-4, 9], [1, 1], [-2, 6], [3, -2], [0, 3], [-3, 8]],
    4: [[-2, 4], [3, -4], [0, 1], [-3, 6], [2, -2], [-1, 3], [4, -5], [-4, 8], [1, 0], [-2, 5], [3, -3], [0, 2], [-3, 7], [2, -1], [-1, 4], [4, -4], [-4, 9], [1, 1], [-2, 6], [3, -2], [0, 3], [-3, 8]],
  },
};

// Cache once, not once per pixel. Freeze the public coefficient lists so that
// callers cannot silently invalidate this cache.
const NUMERIC_LEVELS = {};
for (const K of [0, 1, 2]) {
  NUMERIC_LEVELS[K] = {};
  for (const s of [1, 2, 3, 4]) {
    for (const pair of LEVELS[K][s]) Object.freeze(pair);
    Object.freeze(LEVELS[K][s]);
    NUMERIC_LEVELS[K][s] = LEVELS[K][s].map(([a, b]) => a + b * RHO)
      .sort((a, b) => a - b);
  }
  Object.freeze(LEVELS[K]);
}
Object.freeze(LEVELS);

function assertK(K) {
  if (!Number.isInteger(K) || K < 0 || K > 2) {
    throw new RangeError("The slice explorer supports integer K = 0, 1, or 2.");
  }
}

function assertFixedPhases(g0, g1) {
  if (!(Number.isFinite(g0) && g0 >= 0 && g0 <= 1
      && Number.isFinite(g1) && g1 >= 0 && g1 <= 1)) {
    throw new RangeError("Fixed phases must be finite numbers in [0, 1].");
  }
}

/**
 * The raw integer-sum completion. onSum detects a numerical boundary only:
 * neither S, ceil(S), nor g4 is snapped, even when onSum is true.
 */
export function phaseState(g0, g1, x, y) {
  if (![g0, g1, x, y].every(Number.isFinite)) {
    throw new RangeError("Phases must be finite numbers.");
  }
  const S = g0 + g1 + x + y;
  const s = Math.ceil(S);
  return { S, s, g4: s - S, onSum: Math.abs(S - Math.round(S)) <= SUM_BOUNDARY_EPSILON };
}

export function gammaAt(g0, g1, x, y) {
  return [g0, g1, x, y, phaseState(g0, g1, x, y).g4];
}

/**
 * A generic chamber signature, or null outside the open phase cube / within
 * the documented numerical boundary bands. bins[t] counts levels below A_t.
 * Keys include K and s and delimit every bin; no fixed-radix packing is used.
 */
export function signature(g0, g1, K, x, y) {
  assertK(K);
  if (!(Number.isFinite(g0) && g0 > 0 && g0 < 1
      && Number.isFinite(g1) && g1 > 0 && g1 < 1
      && Number.isFinite(x) && x > 0 && x < 1
      && Number.isFinite(y) && y > 0 && y < 1)) return null;
  const S = g0 + g1 + x + y;
  if (Math.abs(S - Math.round(S)) <= SUM_BOUNDARY_EPSILON) return null;
  const s = Math.ceil(S);
  const levels = NUMERIC_LEVELS[K][s];
  const bins = [0, 0, 0, 0, 0];
  // Avoid constructing five affine-coordinate objects and rescanning all
  // levels for every raster pixel: one binary search per family suffices.
  for (let t = 0; t < 5; t++) {
    let value;
    switch (t) {
      case 0: value = g0 - RHO * g1 + x; break;
      case 1: value = g1 - RHO * x + y; break;
      case 2: value = s - g0 - g1 - PHI * y; break;
      case 3: value = PHI * g0 + RHO * g1 + RHO * x + PHI * y - RHO * s; break;
      default: value = s - PHI * g0 - x - y;
    }
    let lo = 0;
    let hi = levels.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (levels[mid] < value) lo = mid + 1;
      else hi = mid;
    }
    if ((lo < levels.length && Math.abs(value - levels[lo]) <= THRESHOLD_BOUNDARY_EPSILON)
        || (lo > 0 && Math.abs(value - levels[lo - 1]) <= THRESHOLD_BOUNDARY_EPSILON)) {
      return null;
    }
    bins[t] = lo;
  }
  return { s, bins, g4: s - S, S, key: `${K}:${s}:${bins.join(",")}` };
}

/** Pass a signature returned by signature(); null stays null for UI callers. */
export function signatureKey(sig) {
  return sig === null ? null : sig.key;
}

// Muted terracotta, apricot, sand, rose and parchment. Colors intentionally
// repeat: they are paint, never chamber identities.
const PALETTE = [
  [231, 193, 169], [239, 211, 176], [224, 185, 172], [235, 219, 190],
  [220, 198, 173], [238, 204, 184], [225, 203, 187], [234, 195, 183],
  [227, 213, 182], [242, 222, 198], [215, 187, 165], [232, 207, 195],
];

export function chamberColor(sig) {
  if (sig === null) return [247, 243, 234];
  const key = signatureKey(sig);
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) {
    hash = Math.imul(hash ^ key.charCodeAt(i), 16777619);
  }
  return PALETTE[(hash >>> 0) % PALETTE.length].slice();
}

function dedupPoly(poly) {
  const clean = [];
  for (const pt of poly) {
    const last = clean[clean.length - 1];
    if (!last || Math.abs(pt[0] - last[0]) > 1e-10 || Math.abs(pt[1] - last[1]) > 1e-10) {
      clean.push(pt);
    }
  }
  if (clean.length > 1) {
    const first = clean[0];
    const last = clean[clean.length - 1];
    if (Math.abs(first[0] - last[0]) < 1e-10 && Math.abs(first[1] - last[1]) < 1e-10) clean.pop();
  }
  return clean;
}

function clipHalfPlane(poly, p, q, rhs, greater) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const fa = p * a[0] + q * a[1] - rhs;
    const fb = p * b[0] + q * b[1] - rhs;
    const ain = greater ? fa >= -1e-12 : fa <= 1e-12;
    const bin = greater ? fb >= -1e-12 : fb <= 1e-12;
    if (ain !== bin) {
      const t = fa / (fa - fb);
      out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
    }
    if (bin) out.push(b);
  }
  return dedupPoly(out);
}

function slabPolygon(sumFixed, s) {
  let poly = [[0, 0], [1, 0], [1, 1], [0, 1]];
  poly = clipHalfPlane(poly, 1, 1, s - 1 - sumFixed, true);
  return clipHalfPlane(poly, 1, 1, s - sumFixed, false);
}

function strictlyInside(poly, pt, epsilon) {
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    if (-(b[1] - a[1]) * (pt[0] - a[0]) + (b[0] - a[0]) * (pt[1] - a[1]) <= epsilon) {
      return false;
    }
  }
  return true;
}

function clipLine(poly, p, q, r) {
  if (poly.length < 3) return null;
  const norm = Math.hypot(p, q);
  const dx = -q / norm;
  const dy = p / norm;
  const x0 = Math.abs(p) >= Math.abs(q) ? r / p : 0;
  const y0 = Math.abs(p) >= Math.abs(q) ? 0 : r / q;
  let seg = [[x0 - 5 * dx, y0 - 5 * dy], [x0 + 5 * dx, y0 + 5 * dy]];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const nx = -(b[1] - a[1]);
    const ny = b[0] - a[0];
    const A = seg[0];
    const B = seg[1];
    const sa = nx * (A[0] - a[0]) + ny * (A[1] - a[1]);
    const sb = nx * (B[0] - a[0]) + ny * (B[1] - a[1]);
    if (sa >= -1e-9 && sb >= -1e-9) continue;
    if (sa < -1e-9 && sb < -1e-9) return null;
    const t = sa / (sa - sb);
    const point = [A[0] + t * (B[0] - A[0]), A[1] + t * (B[1] - A[1])];
    seg = sa >= -1e-9 ? [A, point] : [point, B];
  }
  if (Math.hypot(seg[0][0] - seg[1][0], seg[0][1] - seg[1][1]) < 1e-8) return null;
  const mid = [(seg[0][0] + seg[1][0]) / 2, (seg[0][1] + seg[1][1]) / 2];
  return strictlyInside(poly, mid, 1e-7) ? seg : null;
}

function thresholdEquations(g0, g1, s, K) {
  const lines = [];
  for (const level of NUMERIC_LEVELS[K][s]) {
    lines.push(
      [1, 0, level - g0 + RHO * g1],
      [-RHO, 1, level - g1],
      [0, 1, (s - g0 - g1 - level) / PHI],
      [RHO, PHI, level - PHI * g0 - RHO * g1 + RHO * s],
      [1, 1, s - PHI * g0 - level],
    );
  }
  return lines;
}

/**
 * Binary64 slice arrangement in [0,1]^2. chambers is a computed approximate
 * numerical count, NOT a new exact-arithmetic proof. Clipping, endpoint
 * exclusion and intersection clustering retain the reference tolerances.
 * Polygon vertices and segments are in (gamma2,gamma3), not screen space.
 */
export function arrangement(g0, g1, K) {
  assertK(K);
  assertFixedPhases(g0, g1);
  const sumFixed = g0 + g1;
  const square = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const segments = [];
  const slabs = [];
  let chambers = 0;
  let thresholdCount = 0;

  for (const s of [1, 2, 3, 4]) {
    const poly = slabPolygon(sumFixed, s);
    if (poly.length < 3) continue;
    slabs.push({ s, poly });
    const chords = [];
    // The five family normals are nonparallel and levels are distinct, so
    // the source's rounded line-deduplication keys are unnecessary here.
    for (const [p, q, r] of thresholdEquations(g0, g1, s, K)) {
      const seg = clipLine(poly, p, q, r);
      if (!seg) continue;
      chords.push({ seg, p, q, r });
      segments.push({
        x1: seg[0][0], y1: seg[0][1], x2: seg[1][0], y2: seg[1][1],
        kind: "threshold", s,
      });
    }
    let faces = 1;
    const existing = [];
    for (const chord of chords) {
      const A = chord.seg[0];
      const B = chord.seg[1];
      const vx = B[0] - A[0];
      const vy = B[1] - A[1];
      const points = new Set();
      for (const other of existing) {
        const det = chord.p * other.q - chord.q * other.p;
        if (Math.abs(det) < 1e-10) continue;
        const x = (chord.r * other.q - chord.q * other.r) / det;
        const y = (chord.p * other.r - chord.r * other.p) / det;
        const t = ((x - A[0]) * vx + (y - A[1]) * vy) / (vx * vx + vy * vy);
        if (t <= 1e-6 || t >= 1 - 1e-6) continue;
        const C = other.seg[0];
        const D = other.seg[1];
        const wx = D[0] - C[0];
        const wy = D[1] - C[1];
        const u = ((x - C[0]) * wx + (y - C[1]) * wy) / (wx * wx + wy * wy);
        if (u <= 1e-6 || u >= 1 - 1e-6) continue;
        points.add(Math.round(t * 1e7) / 1e7);
      }
      faces += points.size + 1;
      existing.push(chord);
    }
    chambers += faces;
    thresholdCount += chords.length;
  }
  for (let s = 1; s <= 4; s++) {
    const seg = clipLine(square, 1, 1, s - sumFixed);
    if (!seg) continue;
    segments.push({
      x1: seg[0][0], y1: seg[0][1], x2: seg[1][0], y2: seg[1][1],
      kind: "slab", s,
    });
  }
  return { chambers, thresholdCount, segments, slabs };
}
