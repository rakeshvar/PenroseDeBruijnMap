import test from "node:test";
import assert from "node:assert/strict";
import {
  U,
  compileNetwork,
  evaluateNetwork,
  approximateNetwork,
  rangeBounds,
  rampStep,
  approximateCeil,
} from "../src/network.js";

const pairs = [];
for (let a = 0; a < 5; a += 1) {
  for (let b = a + 1; b < 5; b += 1) pairs.push([a, b]);
}
const fixtures = [
  [0.173, 0.317, 0.439, 0.583, 0.719],
  [0.023, 0.941, 0.271, 0.629, 0.457],
  [0.877, 0.119, 0.697, 0.353, 0.229],
];
const cubeCorners = Array.from({ length: 32 }, (_, mask) =>
  Array.from({ length: 5 }, (_, j) => (mask >> j) & 1),
);

function close(actual, expected, tolerance = 2e-12) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected)),
    `${actual} should equal ${expected} (tolerance ${tolerance})`,
  );
}

function vectorClose(actual, expected, tolerance = 2e-12) {
  assert.equal(actual.length, expected.length);
  actual.forEach((value, j) => close(value, expected[j], tolerance));
}

// Independent geometric reference: solve the two crossing lines directly,
// project p onto five freshly constructed normals, then project integer r.
// Only the two mathematical line identities are substituted explicitly.
// No compiled coefficients, implementation normals, or epsilon are reused.
function directReference(t, gamma, rotation = 0) {
  const normals = Array.from({ length: 5 }, (_, n) => [
    Math.cos((2 * Math.PI * n) / 5 + rotation),
    Math.sin((2 * Math.PI * n) / 5 + rotation),
  ]);
  const ua = normals[t.a];
  const ub = normals[t.b];
  const da = t.ka - gamma[t.a];
  const db = t.kb - gamma[t.b];
  const determinant = ua[0] * ub[1] - ua[1] * ub[0];
  const p = [
    (da * ub[1] - db * ua[1]) / determinant,
    (ua[0] * db - ub[0] * da) / determinant,
  ];
  const rawZ = normals.map(([x, y], n) => x * p[0] + y * p[1] + gamma[n]);
  const z = rawZ.map((value, n) =>
    n === t.a ? t.ka : n === t.b ? t.kb : value,
  );
  const r = z.map((value) => Math.ceil(value));
  const v = [0, 0];
  for (let n = 0; n < 5; n += 1) {
    v[0] += r[n] * normals[n][0];
    v[1] += r[n] * normals[n][1];
  }
  const c = v.map((value, d) => value + (ua[d] + ub[d]) / 2);
  return { p, rawZ, z, r, v, c };
}

function rotate([x, y], angle) {
  return [
    Math.cos(angle) * x - Math.sin(angle) * y,
    Math.sin(angle) * x + Math.cos(angle) * y,
  ];
}

test("compiled model exposes the fixed 5→5→2 affine layers", () => {
  const tile = { a: 1, b: 4, ka: -3, kb: 5 };
  const model = compileNetwork(tile);
  assert.equal(model.A.length, 5);
  model.A.forEach((row) => assert.equal(row.length, 5));
  assert.equal(model.b.length, 5);
  assert.equal(model.W.length, 2);
  model.W.forEach((row) => assert.equal(row.length, 5));
  assert.equal(model.offset.length, 2);
  assert.deepEqual(model.t, tile);
  assert.notEqual(model.t, tile);
  for (let n = 0; n < 5; n += 1) {
    vectorClose([model.W[0][n], model.W[1][n]], U[n], 0);
    close(Math.hypot(...U[n]), 1);
  }
  assert.deepEqual(model.bounds, rangeBounds(model));
});

test("independent p/z/r/v/c geometry agrees across every pair and K=5", () => {
  for (const [a, b] of pairs) {
    for (let ka = -5; ka <= 5; ka += 1) {
      for (let kb = -5; kb <= 5; kb += 1) {
        const t = { a, b, ka, kb };
        const model = compileNetwork(t);
        for (const gamma of fixtures) {
          const reference = directReference(t, gamma);
          const actual = evaluateNetwork(model, gamma);
          close(reference.rawZ[a], ka);
          close(reference.rawZ[b], kb);
          // Generic fixtures must genuinely avoid unselected walls. Requiring
          // identical ceil results at a numerically ambiguous wall is invalid.
          reference.z.forEach((z, n) => {
            if (n !== a && n !== b) {
              assert.ok(Math.abs(z - Math.round(z)) > 1e-8);
            }
          });
          vectorClose(actual.z, reference.z);
          vectorClose(actual.r, reference.r, 0);
          vectorClose(actual.v, reference.v);
          vectorClose(actual.c, reference.c);
        }
      }
    }
  }
});

test("selected identities are structural and exact near every phase boundary", () => {
  const boundaryPhases = [
    ...cubeCorners,
    [Number.EPSILON, 1 - Number.EPSILON, Number.MIN_VALUE, 1, 0],
    [1 - Number.EPSILON, Number.MIN_VALUE, 1, 0, Number.EPSILON],
  ];
  for (const [a, b] of pairs) {
    for (let ka = -5; ka <= 5; ka += 1) {
      for (let kb = -5; kb <= 5; kb += 1) {
        const model = compileNetwork({ a, b, ka, kb }, 0.731);
        assert.deepEqual(model.A[a], [0, 0, 0, 0, 0]);
        assert.deepEqual(model.A[b], [0, 0, 0, 0, 0]);
        assert.equal(model.b[a], ka);
        assert.equal(model.b[b], kb);
        for (const gamma of boundaryPhases) {
          const exact = evaluateNetwork(model, gamma);
          const approximate = approximateNetwork(model, gamma);
          for (const [n, k] of [[a, ka], [b, kb]]) {
            assert.equal(exact.z[n], k);
            assert.equal(exact.r[n], k);
            assert.equal(approximate.z[n], k);
            assert.equal(approximate.r[n], k);
          }
        }
      }
    }
  }
});

test("unselected coordinates use literal ceil, including just above a wall", () => {
  const model = compileNetwork({ a: 0, b: 1, ka: 0, kb: 0 });
  const onWall = evaluateNetwork(model, [0, 0, 0, 0, 0]);
  const aboveWall = evaluateNetwork(model, [0, 0, 1e-14, 0, 0]);
  assert.equal(onWall.z[2], 0);
  assert.equal(onWall.r[2], 0);
  assert.equal(aboveWall.z[2], 1e-14);
  assert.equal(aboveWall.r[2], 1);
  assert.ok(approximateNetwork(model, [0, 0, 1e-14, 0, 0]).r[2] < 1e-12);
});

test("rotation preserves all preactivations and rotates only physical outputs", () => {
  for (const angle of [-2.4, 0.431, Math.PI / 2, 2 * Math.PI]) {
    for (const [a, b] of pairs) {
      const t = { a, b, ka: -5, kb: 4 };
      const base = compileNetwork(t);
      const rotated = compileNetwork(t, angle);
      assert.deepEqual(rotated.A, base.A);
      assert.deepEqual(rotated.b, base.b);
      vectorClose(rotated.offset, rotate(base.offset, angle));
      for (const gamma of fixtures) {
        const direct = directReference(t, gamma, angle);
        for (const evaluate of [evaluateNetwork, approximateNetwork]) {
          const before = evaluate(base, gamma);
          const after = evaluate(rotated, gamma);
          assert.deepEqual(after.z, before.z);
          assert.deepEqual(after.r, before.r);
          vectorClose(after.v, rotate(before.v, angle));
          vectorClose(after.c, rotate(before.c, angle));
        }
        vectorClose(evaluateNetwork(rotated, gamma).c, direct.c);
      }
    }
  }
});

test("unit-cube affine extrema and finite threshold bounds cover every corner", () => {
  for (const [a, b] of pairs) {
    for (const ka of [-5, -1, 0, 2, 5]) {
      for (const kb of [-5, -2, 0, 1, 5]) {
        const model = compileNetwork({ a, b, ka, kb });
        const bounds = rangeBounds(model);
        const extrema = Array.from({ length: 5 }, () => ({
          min: Infinity,
          max: -Infinity,
        }));
        for (const gamma of cubeCorners) {
          evaluateNetwork(model, gamma).z.forEach((z, n) => {
            extrema[n].min = Math.min(extrema[n].min, z);
            extrema[n].max = Math.max(extrema[n].max, z);
            assert.ok(z >= bounds[n].low && z <= bounds[n].high);
          });
        }
        bounds.forEach(({ min, max, low, high }, n) => {
          close(min, extrema[n].min);
          close(max, extrema[n].max);
          assert.equal(low, Math.floor(min) - 1);
          assert.equal(high, Math.ceil(max) + 1);
          assert.ok(Number.isSafeInteger(low) && Number.isSafeInteger(high));
          assert.ok(low < min && high > max);
        });
        for (const n of [a, b]) {
          assert.equal(bounds[n].min, model.b[n]);
          assert.equal(bounds[n].max, model.b[n]);
        }
      }
    }
  }
});

test("rampStep is exactly the ordinary two-ReLU ramp, with strict zero", () => {
  const relu = (x) => Math.max(0, x);
  for (const epsilon of [0.0001, 0.1, 1, 2.5]) {
    for (const t of [-5, -epsilon, 0, epsilon / 4, epsilon / 2, epsilon, 5]) {
      close(rampStep(t, epsilon), (relu(t) - relu(t - epsilon)) / epsilon, 1e-10);
    }
    assert.equal(rampStep(0, epsilon), 0);
    assert.equal(rampStep(epsilon, epsilon), 1);
    assert.equal(rampStep(Number.MAX_VALUE, epsilon), 1);
  }
});

test("finite ceil approximation agrees with a literal sum of ReLU ramps", () => {
  const low = -8;
  const high = 8;
  const relu = (x) => Math.max(0, x);
  for (const epsilon of [0.01, 0.1, 1, 1.7, 100]) {
    for (let j = -80; j <= 80; j += 1) {
      const z = j / 10;
      let expected = low;
      for (let m = low; m < high; m += 1) {
        expected += (relu(z - m) - relu(z - m - epsilon)) / epsilon;
      }
      close(approximateCeil(z, epsilon, low, high), expected, 1e-10);
    }
  }
});

test("negative ceil and exact integer ties obey the strict convention", () => {
  for (const epsilon of [Number.MIN_VALUE, 1e-16, 0.1, 0.75, 1]) {
    for (let k = -6; k <= 6; k += 1) {
      assert.equal(approximateCeil(k, epsilon, -8, 8), k);
    }
  }
  for (const z of [-5.9, -3.2, -1.9, -1.001, -0.5, -0.101]) {
    close(approximateCeil(z, 0.0001), Math.ceil(z), 0);
  }
  close(approximateCeil(-2 + 0.025, 0.1), -1.75);
  close(approximateCeil(-0.025, 0.1), 0, 0);
  close(approximateCeil(0.025, 0.1), 0.25);
});

test("tiny partial ramps are not misclassified by rounded z-epsilon", () => {
  const positiveZ = 1 + 2 ** -52;
  const positiveWidth = 9 * 2 ** -55;
  assert.equal(positiveZ - positiveWidth, 1);
  close(approximateCeil(positiveZ, positiveWidth, -3, 3), 1 + 8 / 9);

  const negativeZ = -1 + 2 ** -53;
  const negativeWidth = 3 * 2 ** -54;
  assert.equal(negativeZ - negativeWidth, -1);
  close(approximateCeil(negativeZ, negativeWidth, -3, 3), -1 + 2 / 3);
});

test("positive finite widths over one are accepted as overlapping ramps", () => {
  close(approximateCeil(0, 2, -2, 2), -0.5, 0);
  const model = compileNetwork({ a: 0, b: 1, ka: 0, kb: 0 });
  approximateNetwork(model, fixtures[0], 2).r.forEach((value) =>
    assert.ok(Number.isFinite(value)),
  );
});

test("ramp ceilings converge pointwise, including at the integers themselves", () => {
  const widths = [0.5, 0.1, 0.01, 0.001, 1e-5, 1e-7];
  for (const z of [-3, -2.9, -1.03, -0.0001, 0, 0.0001, 0.02, 0.2, 1, 1.005, 2.7]) {
    let previousError = Infinity;
    for (const epsilon of widths) {
      const error = Math.abs(approximateCeil(z, epsilon) - Math.ceil(z));
      assert.ok(error <= previousError + 1e-13);
      previousError = error;
    }
    close(previousError, 0, 0);
  }
});

test("convergence is uniform away from ceiling walls", () => {
  for (let k = -5; k <= 5; k += 1) {
    for (let j = 20; j <= 80; j += 1) {
      const z = k + j / 100;
      for (const epsilon of [0.1, 0.01, 0.001]) {
        close(approximateCeil(z, epsilon, -7, 7), Math.ceil(z), 0);
      }
    }
  }
  let tested = 0;
  for (const [a, b] of pairs) {
    const model = compileNetwork({ a, b, ka: -3, kb: 4 });
    for (const gamma of fixtures) {
      const exact = evaluateNetwork(model, gamma);
      const awayFromWalls = exact.z.every(
        (z, n) => n === a || n === b || Math.abs(z - Math.round(z)) > 0.01,
      );
      if (!awayFromWalls) continue;
      const approximate = approximateNetwork(model, gamma, 0.01);
      for (const key of ["z", "r", "v", "c"]) {
        vectorClose(approximate[key], exact[key], 0);
      }
      tested += 1;
    }
  }
  assert.ok(tested >= 20, "enough genuinely off-wall network fixtures");
});

test("jump walls prevent uniform convergence, also in physical center space", () => {
  const model = compileNetwork({ a: 0, b: 1, ka: 0, kb: 0 });
  for (const epsilon of [0.1, 0.01, 1e-4, 1e-8]) {
    const z = epsilon / 4;
    close(Math.ceil(z) - approximateCeil(z, epsilon), 0.75);
    const gamma = [0, 0, z, 0, 0];
    const exact = evaluateNetwork(model, gamma);
    const approximate = approximateNetwork(model, gamma, epsilon);
    close(exact.r[2] - approximate.r[2], 0.75);
    close(Math.hypot(...exact.c.map((value, d) => value - approximate.c[d])), 0.75);
  }
});

test("evaluation neither mutates the phases nor the compiled coefficients", () => {
  const model = compileNetwork({ a: 2, b: 4, ka: -2, kb: 3 });
  const original = JSON.stringify(model);
  const gamma = Object.freeze([...fixtures[0]]);
  evaluateNetwork(model, gamma);
  approximateNetwork(model, gamma);
  assert.equal(JSON.stringify(model), original);
  const typed = new Float64Array(gamma);
  vectorClose(evaluateNetwork(model, typed).c, evaluateNetwork(model, gamma).c, 0);
});

test("invalid phases, indices, rotations, widths, and finite ranges are rejected", () => {
  const tile = { a: 0, b: 1, ka: 0, kb: 0 };
  for (const invalid of [
    null,
    "0:1:0:0",
    { ...tile, a: -1 },
    { ...tile, a: 1 },
    { ...tile, b: 5 },
    { ...tile, a: 0.5 },
    { ...tile, ka: 0.5 },
    { ...tile, kb: Infinity },
    { ...tile, ka: Number.MAX_VALUE },
  ]) {
    assert.throws(() => compileNetwork(invalid), TypeError);
  }
  for (const rotation of [NaN, Infinity, "0"]) {
    assert.throws(() => compileNetwork(tile, rotation), RangeError);
  }
  const model = compileNetwork(tile);
  for (const gamma of [
    null,
    [],
    [0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0],
    [-0.001, 0, 0, 0, 0],
    [0, 0, 1.001, 0, 0],
    [0, 0, NaN, 0, 0],
    [0, 0, 0, Infinity, 0],
  ]) {
    assert.throws(() => evaluateNetwork(model, gamma), RangeError);
    assert.throws(() => approximateNetwork(model, gamma), RangeError);
  }
  for (const epsilon of [0, -0.1, NaN, Infinity, "0.1"]) {
    assert.throws(() => rampStep(0, epsilon), RangeError);
    assert.throws(() => approximateCeil(0, epsilon), RangeError);
    assert.throws(() => approximateNetwork(model, fixtures[0], epsilon), RangeError);
  }
  for (const z of [NaN, Infinity, -Infinity]) {
    assert.throws(() => rampStep(z), RangeError);
    assert.throws(() => approximateCeil(z), RangeError);
  }
  for (const bounds of [[0, 0], [1, -1], [0.1, 2], [-2, 0.1], [1, 2], [-2, -1]]) {
    assert.throws(() => approximateCeil(0, 0.1, ...bounds), RangeError);
  }
  assert.throws(
    () => rangeBounds({ A: [[Number.MAX_VALUE]], b: [0] }),
    RangeError,
  );
});
