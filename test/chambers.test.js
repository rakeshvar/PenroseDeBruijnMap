import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  arrangement, signature, phaseState, gammaAt, signatureKey, chamberColor,
  LEVELS, RHO, PHI, SUM_BOUNDARY_EPSILON, THRESHOLD_BOUNDARY_EPSILON,
} from "../src/chambers.js";
import { constrainedGamma } from "../src/state.js";

const counts = JSON.parse(await readFile(new URL("../data/unique-counts.json", import.meta.url), "utf8"));
const sum = (values) => values.reduce((a, b) => a + b, 0);
const close = (actual, expected, epsilon = 1e-12) => {
  assert.ok(Math.abs(actual - expected) <= epsilon, `${actual} should be within ${epsilon} of ${expected}`);
};

test("computed binary64 slice counts reproduce both reference fixtures", () => {
  for (const fixture of counts.sliceFixtures.slices) {
    for (const K of fixture.k) {
      const result = arrangement(fixture.gamma0, fixture.gamma1, K);
      assert.equal(result.chambers, fixture.chambers[K]);
      assert.equal(result.thresholdCount, fixture.thresholdCount[K]);
      assert.equal(result.thresholdCount, result.segments.filter((line) => line.kind === "threshold").length);
      assert.deepEqual(result.slabs.map((slab) => slab.s), [2, 3]);
      assert.equal(result.segments.filter((line) => line.kind === "slab").length, 1);
      for (const line of result.segments) {
        assert.ok(line.kind === "threshold" || line.kind === "slab");
        for (const value of [line.x1, line.x2, line.y1, line.y2]) {
          assert.ok(Number.isFinite(value) && value >= -1e-8 && value <= 1 + 1e-8);
        }
        const S = fixture.gamma0 + fixture.gamma1 + (line.x1 + line.x2 + line.y1 + line.y2) / 2;
        if (line.kind === "threshold") assert.ok(S > line.s - 1 && S < line.s);
        else close(S, line.s);
      }
    }
  }
});

test("slice fixtures are distinct from the full generic constrained-phase counts", () => {
  assert.deepEqual(counts.sliceFixtures.slices[0].chambers, [119, 639, 1791]);
  assert.deepEqual(counts.sliceFixtures.slices[1].chambers, [110, 652, 1812]);
  assert.deepEqual(counts.counts.slice(0, 3).map((row) => row.labelledTotal), [609, 4739, 13324]);
});

test("all four open sum slabs can occur and have valid polygons", () => {
  for (const [g0, g1, expectedSlabs] of [[0.1, 0.2, [1, 2, 3]], [0.8, 0.9, [2, 3, 4]]]) {
    const result = arrangement(g0, g1, 0);
    assert.deepEqual(result.slabs.map((slab) => slab.s), expectedSlabs);
    let totalArea = 0;
    for (const { s, poly } of result.slabs) {
      let twiceArea = 0;
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        twiceArea += a[0] * b[1] - a[1] * b[0];
        assert.ok(g0 + g1 + a[0] + a[1] >= s - 1 - 1e-12);
        assert.ok(g0 + g1 + a[0] + a[1] <= s + 1e-12);
      }
      assert.ok(twiceArea > 0);
      totalArea += twiceArea / 2;
    }
    close(totalArea, 1);
  }
});

// Exact sign in Z[rho], using 2*(a+b*rho) = (2a-b) + b*sqrt(5).
// These tiny test integers keep all squared comparisons exact in binary64.
function goldenSign(a, b) {
  const rational = 2 * a - b;
  if (b === 0) return Math.sign(rational);
  if (rational === 0) return Math.sign(b);
  if (Math.sign(rational) === Math.sign(b)) return Math.sign(rational);
  return Math.sign(rational) * Math.sign(rational * rational - 5 * b * b);
}

test("copied coefficient sets satisfy the exact counter's threshold formula", () => {
  close(PHI * RHO, 1);
  for (const K of [0, 1, 2]) {
    for (const s of [1, 2, 3, 4]) {
      const lower = s === 4 ? [1, -1] : [0, -1];
      const upper = s === 1 ? [1, 0] : [2, 0];
      const generated = [];
      // These generous finite bounds enclose all three strips for K <= 2
      // intersected with -rho < a+b*rho < 2 (also for the smaller intervals).
      for (let a = -20; a <= 20; a++) {
        for (let b = -40; b <= 40; b++) {
          if (goldenSign(a - lower[0], b - lower[1]) <= 0
              || goldenSign(a - upper[0], b - upper[1]) >= 0) continue;
          if (Math.abs(b) <= K || Math.abs(a) <= 2 * K || Math.abs(a - b - s) <= 2 * K) {
            generated.push(`${a},${b}`);
          }
        }
      }
      const stored = LEVELS[K][s].map((pair) => pair.join(","));
      assert.equal(new Set(stored).size, stored.length);
      assert.deepEqual(stored.sort(), generated.sort(), `K=${K}, s=${s}`);
    }
  }
  assert.ok(Object.isFrozen(LEVELS[2][4][0]));
});

test("signatures stay constant near generic interior points in every slab", () => {
  const points = [
    [0.13, 0.17, 0.19, 0.23, 1],
    [0.75, 0.25, 0.31, 0.27, 2],
    [0.75, 0.25, 0.71, 0.67, 3],
    [0.81, 0.83, 0.71, 0.77, 4],
  ];
  for (const K of [0, 1, 2]) {
    for (const [g0, g1, x, y, s] of points) {
      const base = signature(g0, g1, K, x, y);
      assert.ok(base);
      assert.equal(base.s, s);
      assert.equal(signatureKey(base), base.key);
      assert.equal(typeof base.key, "string");
      for (const [dx, dy] of [[1e-7, 0], [-1e-7, 0], [0, 1e-7], [0, -1e-7]]) {
        const other = signature(g0, g1, K, x + dx, y + dy);
        assert.ok(other);
        assert.deepEqual(other.bins, base.bins);
        assert.equal(other.key, base.key);
      }
      close(sum(gammaAt(g0, g1, x, y)), s);
    }
  }
});

test("signatures exclude phase endpoints, sum walls, and out-of-domain coordinates", () => {
  for (const K of [0, 1, 2]) {
    for (const [x, y] of [[0, 0.3], [1, 0.3], [0.3, 0], [0.3, 1], [-0.1, 0.3], [0.3, 1.1], [NaN, 0.3], ["0.3", 0.3]]) {
      assert.equal(signature(0.75, 0.25, K, x, y), null);
    }
    assert.equal(signature(0, 0.25, K, 0.31, 0.27), null);
    assert.equal(signature(0.75, 1, K, 0.31, 0.27), null);
    assert.equal(signature(0.75, 0.25, K, 0.4, 0.6), null);
    assert.equal(signature(0.75, 0.25, K, 0.4, 0.6 + SUM_BOUNDARY_EPSILON / 4), null);
  }
  assert.equal(signatureKey(null), null);
});

test("each drawn threshold is excluded and crossing a generic wall changes the key", () => {
  for (const K of [0, 1, 2]) {
    const lines = arrangement(0.75, 0.25, K).segments.filter((line) => line.kind === "threshold");
    let checkedCrossing = false;
    for (const line of lines) {
      const x = (line.x1 + line.x2) / 2;
      const y = (line.y1 + line.y2) / 2;
      assert.equal(signature(0.75, 0.25, K, x, y), null);
      const length = Math.hypot(line.x2 - line.x1, line.y2 - line.y1);
      const dx = (line.y2 - line.y1) / length * 1e-6;
      const dy = -(line.x2 - line.x1) / length * 1e-6;
      const a = signature(0.75, 0.25, K, x + dx, y + dy);
      const b = signature(0.75, 0.25, K, x - dx, y - dy);
      if (a && b) {
        assert.notEqual(a.key, b.key);
        checkedCrossing = true;
      }
    }
    assert.ok(checkedCrossing);
  }
  // An explicit A_0 = rho wall in slab 2.
  const x = RHO - 0.75 + RHO * 0.25;
  assert.equal(signature(0.75, 0.25, 0, x + THRESHOLD_BOUNDARY_EPSILON / 4, 0.4), null);
});

test("raw completion matches the constrained global convention without tolerance snapping", () => {
  for (const [g0, g1, x, y] of [
    [0.1, 0.2, 0.15, 0.11],
    [0.75, 0.25, 0.31, 0.27],
    [0.75, 0.25, 0.71, 0.67],
    [0.81, 0.83, 0.71, 0.77],
    [0.75, 0.25, 0.4, 0.6],
    [0.75, 0.25, 0.4, 0.6 - 1e-10],
    [0.75, 0.25, 0.4, 0.6 + 1e-10],
  ]) {
    const state = phaseState(g0, g1, x, y);
    const supplied = [g0, g1, x, y];
    const S = g0 + g1 + x + y;
    const gamma = gammaAt(g0, g1, x, y);
    assert.deepEqual(gamma.slice(0, 4), supplied);
    assert.equal(state.S, S);
    assert.equal(state.s, Math.ceil(S));
    assert.equal(state.g4, Math.ceil(S) - S);
    assert.equal(gamma[4], state.g4);
    const globalGamma = constrainedGamma([...supplied, 0.123]);
    assert.deepEqual(globalGamma.slice(0, 4), supplied);
    close(gamma[4], globalGamma[4]);
    close(sum(gamma), Math.ceil(S));
  }
  const below = phaseState(0.75, 0.25, 0.4, 0.6 - 1e-10);
  const above = phaseState(0.75, 0.25, 0.4, 0.6 + 1e-10);
  assert.ok(below.onSum && above.onSum);
  assert.ok(below.g4 > 0 && below.g4 < 1e-9);
  assert.equal(below.s, 2);
  assert.ok(above.g4 > 1 - 1e-9 && above.g4 < 1);
  assert.equal(above.s, 3);
});

test("unsupported K always throws, even when the point is on a boundary", () => {
  for (const K of [-1, 3, 10, 0.5, NaN, Infinity, "1", undefined]) {
    assert.throws(() => arrangement(0.75, 0.25, K), RangeError);
    assert.throws(() => signature(0.75, 0.25, K, 0, 0), RangeError);
  }
  for (const [g0, g1] of [[NaN, 0.25], [0.75, Infinity], [-0.1, 0.25], [0.75, 1.1]]) {
    assert.throws(() => arrangement(g0, g1, 0), RangeError);
  }
  assert.throws(() => gammaAt(0.75, 0.25, NaN, 0.3), RangeError);
});

test("keys are K-scoped strings and deterministic colors are not identities", () => {
  const sigs = [0, 1, 2].map((K) => signature(0.75, 0.25, K, 0.31, 0.27));
  assert.equal(new Set(sigs.map(signatureKey)).size, 3);
  for (const sig of sigs) {
    const rgb = chamberColor(sig);
    assert.deepEqual(rgb, chamberColor({ ...sig }));
    assert.equal(rgb.length, 3);
    for (const channel of rgb) assert.ok(Number.isInteger(channel) && channel >= 0 && channel <= 255);
    assert.ok(rgb[0] >= rgb[1] && rgb[1] >= rgb[2]);
    rgb[0] = 0;
    assert.notEqual(chamberColor(sig)[0], 0);
  }
  const signatures = new Map();
  for (let i = 0; i < 40; i++) {
    for (let j = 0; j < 40; j++) {
      const sig = signature(0.75, 0.25, 0, (i + 0.5) / 40, (j + 0.5) / 40);
      if (sig) signatures.set(sig.key, sig);
    }
  }
  assert.ok(signatures.size > 12);
  const colors = new Set([...signatures.values()].map((sig) => chamberColor(sig).join(",")));
  assert.ok(colors.size < signatures.size);
  assert.deepEqual(chamberColor(null), [247, 243, 234]);
});

test("published rows, four slab totals, and C5 Burnside quotients are consistent", () => {
  assert.deepEqual(counts.slabOrder, [1, 2, 3, 4]);
  assert.deepEqual(counts.counts.map((row) => row.k), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 15, 20]);
  assert.deepEqual(counts.counts.map((row) => row.labelledTotal),
    [609, 4739, 13324, 26869, 45514, 69099, 97769, 131184, 169634, 213144, 260764, 577029, 1017284]);
  assert.deepEqual(counts.counts.map((row) => row.rotationTotal),
    [125, 951, 2668, 5377, 9106, 13823, 19557, 26240, 33930, 42632, 52156, 115409, 203460]);
  const symmetry = counts.symmetry;
  assert.equal(symmetry.rotationOrder, 5);
  assert.equal(sum(symmetry.fixedBySlabPerNonidentityRotation), symmetry.fixedTotalPerNonidentityRotation);
  for (const row of counts.counts) {
    assert.equal(row.outputRows, 10 * (2 * row.k + 1) ** 2);
    assert.equal(row.labelledBySlab.length, 4);
    assert.equal(row.rotationBySlab.length, 4);
    assert.equal(sum(row.labelledBySlab), row.labelledTotal);
    assert.equal(sum(row.rotationBySlab), row.rotationTotal);
    for (let i = 0; i < 4; i++) {
      const numerator = row.labelledBySlab[i] + 4 * symmetry.fixedBySlabPerNonidentityRotation[i];
      assert.equal(numerator % 5, 0);
      assert.equal(row.rotationBySlab[i], numerator / 5);
    }
    assert.equal(row.rotationTotal, (row.labelledTotal + 16) / 5);
  }
});

test("K=0 reflection quotient uses the full D5 Burnside formula, not halving", () => {
  const row = counts.counts[0];
  const reflection = counts.reflectionsK0;
  assert.deepEqual(reflection.fixedBySlabPerReflection, [4, 10, 12, 9]);
  assert.equal(sum(reflection.fixedBySlabPerReflection), 35);
  assert.equal(reflection.dihedralTotal, 80);
  assert.equal(sum(reflection.dihedralBySlab), reflection.dihedralTotal);
  for (let i = 0; i < 4; i++) {
    const numerator = row.labelledBySlab[i] + 4 + 5 * reflection.fixedBySlabPerReflection[i];
    assert.equal(reflection.dihedralBySlab[i], numerator / reflection.groupOrder);
  }
  assert.equal(reflection.dihedralTotal,
    (row.labelledTotal + 4 * 4 + reflection.reflectionCount * reflection.fixedTotalPerReflection) / reflection.groupOrder);
  assert.notEqual(reflection.dihedralTotal, row.rotationTotal / 2);
  assert.ok(counts.provenance.some((source) => source.path.endsWith("verify_kmax_counts.py")));
  assert.match(counts.scope, /not counts of five independent phases or of global infinite tilings/);
});
