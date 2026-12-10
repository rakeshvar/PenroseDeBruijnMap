/**
 * A compiled, fixed-crossing De Bruijn map: affine → ceiling → affine.
 * These are analytic weights, not a learned model: no training, inference
 * service, or model download is involved.
 */
const FAMILIES = 5;
const THETA = (2 * Math.PI) / FAMILIES;

/** Unrotated pentagrid normals, one [x, y] row per family. */
export const U = Object.freeze(
  Array.from({ length: FAMILIES }, (_, n) =>
    Object.freeze([Math.cos(n * THETA), Math.sin(n * THETA)]),
  ),
);

function validateTile(t) {
  if (
    !t ||
    !Number.isInteger(t.a) ||
    !Number.isInteger(t.b) ||
    t.a < 0 ||
    t.a >= t.b ||
    t.b >= FAMILIES ||
    !Number.isSafeInteger(t.ka) ||
    !Number.isSafeInteger(t.kb)
  ) {
    throw new TypeError(
      "t must be {a, b, ka, kb}, with 0 <= a < b < 5 and safe integer indices",
    );
  }
}

function validateGamma(gamma) {
  if (
    gamma == null ||
    gamma.length !== FAMILIES ||
    !Array.from(gamma).every(
      (value) => Number.isFinite(value) && value >= 0 && value <= 1,
    )
  ) {
    throw new RangeError("gamma must contain five finite phases in [0, 1]");
  }
}

function validateEpsilon(epsilon) {
  if (!Number.isFinite(epsilon) || epsilon <= 0) {
    throw new RangeError("epsilon must be positive and finite");
  }
}

/**
 * Compile z = A gamma + b, v = W r, c = v + offset.
 *
 * A = I - U M⁻¹ S and b = U M⁻¹ k. The selected rows simplify
 * symbolically to A[a] = A[b] = 0 and b[a] = ka, b[b] = kb:
 * write those identities directly, rather than repairing a rounded result.
 * Rotation leaves A and b unchanged and rotates W and offset only.
 */
export function compileNetwork(t, rotation = 0) {
  validateTile(t);
  if (!Number.isFinite(rotation)) {
    throw new RangeError("rotation must be finite (radians)");
  }
  const { a, b, ka, kb } = t;
  const determinant = Math.sin((b - a) * THETA);
  const A = Array.from({ length: FAMILIES }, () => Array(FAMILIES).fill(0));
  const bias = Array(FAMILIES);

  for (let n = 0; n < FAMILIES; n += 1) {
    if (n === a || n === b) {
      bias[n] = n === a ? ka : kb;
      continue;
    }
    const alpha = Math.sin((b - n) * THETA) / determinant;
    const beta = Math.sin((n - a) * THETA) / determinant;
    A[n][n] = 1;
    A[n][a] = -alpha;
    A[n][b] = -beta;
    bias[n] = alpha * ka + beta * kb;
  }

  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  const normals = U.map(([x, y]) => [cos * x - sin * y, sin * x + cos * y]);
  const W = [normals.map(([x]) => x), normals.map(([, y]) => y)];
  const offset = [
    (normals[a][0] + normals[b][0]) / 2,
    (normals[a][1] + normals[b][1]) / 2,
  ];
  const model = {
    A,
    b: bias,
    W,
    offset,
    t: { a, b, ka, kb },
    rotation,
  };
  model.bounds = rangeBounds(model);
  return model;
}

/**
 * Exact real-arithmetic extrema of each affine row on the closed unit cube.
 * low = floor(min)-1, high = ceil(max)+1 pad the finite staircase.
 * Its integer thresholds are low, low+1, …, high-1; the baseline is low.
 * Returned extrema are subject only to ordinary binary64 arithmetic.
 */
export function rangeBounds(model) {
  return model.A.map((row, n) => {
    let min = model.b[n];
    let max = model.b[n];
    for (const weight of row) {
      min += Math.min(0, weight);
      max += Math.max(0, weight);
    }
    const low = Math.floor(min) - 1;
    const high = Math.ceil(max) + 1;
    if (
      !Number.isFinite(min) ||
      !Number.isFinite(max) ||
      !Number.isSafeInteger(low) ||
      !Number.isSafeInteger(high) ||
      !Number.isSafeInteger(high - low)
    ) {
      throw new RangeError("affine range exceeds safe finite integer thresholds");
    }
    return { min, max, low, high };
  });
}

function preactivate(model, gamma) {
  validateGamma(gamma);
  return model.A.map((row, n) => {
    let z = model.b[n];
    for (let j = 0; j < FAMILIES; j += 1) z += row[j] * gamma[j];
    return z;
  });
}

function project(model, z, r) {
  const v = model.W.map((row) =>
    row.reduce((sum, weight, n) => sum + weight * r[n], 0),
  );
  const c = v.map((value, d) => value + model.offset[d]);
  return { z, r, v, c };
}

/** Literal ceiling: there is deliberately no epsilon shift or wall snapping. */
export function evaluateNetwork(model, gamma) {
  const z = preactivate(model, gamma);
  return project(model, z, z.map((value) => Math.ceil(value)));
}

/**
 * hε(t) = (ReLU(t) - ReLU(t-ε)) / ε.
 * This equivalent piecewise evaluation avoids subtracting two large ReLUs.
 * In particular hε(0) = 0: an integer belongs to the lower ceiling region.
 */
export function rampStep(t, epsilon = 0.1) {
  validateEpsilon(epsilon);
  if (!Number.isFinite(t)) throw new RangeError("ramp input must be finite");
  if (t <= 0) return 0;
  if (t >= epsilon) return 1;
  return t / epsilon;
}

/**
 * Finite ordinary-ReLU network on low <= z <= high:
 *   low + Σ[m=low,…,high-1] hε(z-m).
 * Bounds may be omitted for a scalar demonstration. A compiled model always
 * uses fixed bounds, independent of the phases. Saturated ramps are counted
 * as integers, avoiding both needless work and drift at integer ties.
 *
 * For 0 < ε <= 1 every integer is exact; ε > 1 is also accepted, but then
 * adjacent ramps overlap and integer preservation is not generally true.
 */
export function approximateCeil(
  z,
  epsilon = 0.1,
  low = Math.floor(z) - 1,
  high = Math.ceil(z) + 1,
) {
  validateEpsilon(epsilon);
  if (
    !Number.isFinite(z) ||
    !Number.isSafeInteger(low) ||
    !Number.isSafeInteger(high) ||
    !Number.isSafeInteger(high - low) ||
    low >= high ||
    z < low ||
    z > high
  ) {
    throw new RangeError("finite z must lie in safe integer bounds low < high");
  }

  // Exclude the threshold z itself even if z-epsilon rounds back to z.
  const lastActive = Math.min(high - 1, Math.ceil(z) - 1);
  let saturatedEnd = Math.min(lastActive, Math.floor(z - epsilon));
  // z-epsilon can round UP to an integer even though its ramp is partial.
  // Compare the stable ramp argument itself before counting that threshold.
  if (saturatedEnd >= low && z - saturatedEnd < epsilon) saturatedEnd -= 1;
  const saturatedCount = Math.max(0, saturatedEnd - low + 1);
  let result = low + saturatedCount;
  for (let m = Math.max(low, saturatedEnd + 1); m <= lastActive; m += 1) {
    result += rampStep(z - m, epsilon);
  }
  return result;
}

/** Same fixed affine layers, replacing every ceiling by its ReLU staircase. */
export function approximateNetwork(model, gamma, epsilon = 0.1) {
  validateEpsilon(epsilon);
  const z = preactivate(model, gamma);
  const bounds = model.bounds ?? rangeBounds(model);
  const r = z.map((value, n) =>
    approximateCeil(value, epsilon, bounds[n].low, bounds[n].high),
  );
  return project(model, z, r);
}
