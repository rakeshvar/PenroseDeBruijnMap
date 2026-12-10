/**
 * De Bruijn's pentagrid, keeping the explanatory p → z → r → v records.
 * Conventions: Scaling_Debruijn/docs/algorithm/debruijn_algorithm.md and
 * PenroseDebruim/debruijn_np.py. No runtime dependency on either project.
 */
export const TAU = 2 * Math.PI;
export const FAMILY_COLORS = ["#087f85", "#c05b35", "#4266b0", "#aa4b83", "#79852b"];
export const DEFAULT_GAMMA = [0.2, 0.2, 0.2, 0.2, 0.2];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
export const subtract = (a, b) => [a[0] - b[0], a[1] - b[1]];
export const scale = (a, f) => [a[0] * f, a[1] * f];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
export const mod = (x, n = 1) => ((x % n) + n) % n;
export const directions = (rotation = 0) => Array.from({ length: 5 }, (_, n) =>
  [Math.cos(TAU * n / 5 + rotation), Math.sin(TAU * n / 5 + rotation)]);
export const tileId = ({ a, b, ka, kb }) => `${a}:${b}:${ka}:${kb}`;

export function parseTileId(id) {
  const [a, b, ka, kb] = String(id).split(":").map(Number);
  const t = { a, b, ka, kb };
  validateIndex(t);
  if (tileId(t) !== id) throw new RangeError("Invalid crossing identity.");
  return t;
}

export function validateIndex({ a, b, ka, kb }) {
  if (![a, b, ka, kb].every(Number.isInteger) || a < 0 || a >= b || b >= 5) {
    throw new RangeError("A crossing needs 0 ≤ a < b < 5 and integer line indices.");
  }
}

export function validateGamma(gamma) {
  if (!Array.isArray(gamma) || gamma.length !== 5 || !gamma.every(Number.isFinite)) {
    throw new TypeError("Five finite phase coordinates are required.");
  }
}

export function indices(K) {
  if (!Number.isInteger(K) || K < 0) throw new RangeError("K must be a nonnegative integer.");
  const result = [];
  for (let a = 0; a < 5; a++) for (let b = a + 1; b < 5; b++) {
    for (let ka = -K; ka <= K; ka++) for (let kb = -K; kb <= K; kb++) {
      result.push({ a, b, ka, kb });
    }
  }
  return result;
}

export function lift(point, gamma, U = directions()) {
  return U.map((u, n) => dot(point, u) + gamma[n]);
}

export function project(r, U = directions()) {
  return r.reduce((v, value, n) => add(v, scale(U[n], value)), [0, 0]);
}

export function ceilingLabels(z) {
  return z.map(value => Math.ceil(value) || 0);
}

export function tile(gamma, t, rotation = 0) {
  validateGamma(gamma);
  validateIndex(t);
  const { a, b, ka, kb } = t;
  const U = directions(rotation);
  const ua = U[a], ub = U[b];
  const da = ka - gamma[a], db = kb - gamma[b];
  const D = ua[0] * ub[1] - ua[1] * ub[0];
  const p = [(da * ub[1] - db * ua[1]) / D, (ua[0] * db - ub[0] * da) / D];
  const rawZ = lift(p, gamma, U);
  // These identities follow from the two line equations, not proximity to
  // an arbitrary integer. Never shift every ceiling wall with an epsilon.
  const z = [...rawZ];
  z[a] = ka;
  z[b] = kb;
  const r = ceilingLabels(z);
  const v = project(r, U);
  const vertices = [v, add(v, ua), add(add(v, ua), ub), add(v, ub)];
  const c = add(v, scale(add(ua, ub), 0.5));
  const gap = Math.min(b - a, 5 - (b - a));
  const parity = mod(r.reduce((sum, n) => sum + n, 0), 2);
  const boundaryFamilies = z.flatMap((value, n) =>
    n !== a && n !== b && Math.abs(value - Math.round(value)) < 1e-10 ? [n] : []);
  return {
    ...t, id: tileId(t), U, p, rawZ, z, r, v, c, vertices, parity,
    type: gap === 1 ? "thick" : "thin",
    acuteAngle: gap === 1 ? 72 : 36,
    boundaryFamilies, singular: boundaryFamilies.length > 0,
    arcs: arcRecords(vertices, parity),
  };
}

export function patch(gamma, K, rotation = 0) {
  return indices(K).map(t => tile(gamma, t, rotation));
}

export function arcRecords(vertices, parity) {
  const aIndex = mod(parity, 2) === 0 ? 0 : 2;
  return [aIndex, (aIndex + 2) % 4].map((index, family) => {
    const center = vertices[index];
    const first = scale(add(center, vertices[(index + 1) % 4]), 0.5);
    const second = scale(add(center, vertices[(index + 3) % 4]), 0.5);
    return { family: family === 0 ? "A" : "C", index, center, first, second, radius: 0.5 };
  });
}

/** Clip a convex polygon to u·x ≤ rhs. Closed edges are for drawing only. */
export function clipPolygon(polygon, u, rhs) {
  const output = [];
  polygon.forEach((start, i) => {
    const end = polygon[(i + 1) % polygon.length];
    const a = dot(start, u) - rhs, b = dot(end, u) - rhs;
    const insideA = a <= 1e-12, insideB = b <= 1e-12;
    if (insideA) output.push(start);
    if (insideA !== insideB) {
      const t = a / (a - b);
      output.push(add(start, scale(subtract(end, start), t)));
    }
  });
  return output;
}

export function square(center = [0, 0], radius = 4) {
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(p => add(center, scale(p, radius)));
}

export function stripPolygon(n, r, gamma, box = square(), U = directions()) {
  let polygon = clipPolygon(box, U[n], r[n] - gamma[n]);
  polygon = clipPolygon(polygon, scale(U[n], -1), gamma[n] - r[n] + 1);
  return polygon;
}

export function regionPolygon(r, gamma, box = square(), U = directions()) {
  return U.reduce((polygon, _, n) => stripPolygon(n, r, gamma, polygon, U), box);
}

/** Half-open region membership; tolerance only for display/test diagnostics. */
export function inRegion(point, r, gamma, U = directions(), tolerance = 0) {
  return lift(point, gamma, U).every((z, n) =>
    z > r[n] - 1 + tolerance && z <= r[n] + tolerance);
}

export function correspondenceRecords(tiles) {
  // Do not deduplicate by v: distinct crossings can have the same base vertex.
  return tiles.map(({ id, p, v, c }) => ({ id, p, v, c }));
}

export function neighboringLabels(t) {
  return [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) =>
    t.r.map((value, n) => value + (n === t.a ? a : 0) + (n === t.b ? b : 0)));
}

export function nearestRecords(records, point, field, radius) {
  const hits = records.map(record => ({ record, distance: Math.hypot(...subtract(record[field], point)) }))
    .filter(hit => hit.distance <= radius).sort((a, b) => a.distance - b.distance);
  if (!hits.length) return [];
  const nearest = hits[0].distance;
  return hits.filter(hit => hit.distance <= nearest + 1e-7).map(hit => hit.record);
}
