import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_GAMMA, directions, dot, tile, patch, indices, parseTileId, tileId, lift,
  project, regionPolygon, stripPolygon, square, inRegion, neighboringLabels,
  correspondenceRecords, nearestRecords, arcRecords, ceilingLabels,
} from "../src/geometry.js";
import {
  arcMarkup, view, gridMarkup, patchMarkup, regionMarkup, dot as renderDot, text as renderText,
  correspondenceOverlayView, correspondenceOverlayMarkup, OVERLAY_DUAL_SCALE,
} from "../src/render.js";

const close = (a, b, eps = 2e-11) => assert.ok(Math.abs(a - b) <= eps, `${a} ≠ ${b}`);
const closeV = (a, b) => a.forEach((v, i) => close(v, b[i]));

test("SVG label colors and point sizes override defaults without duplicate attributes", () => {
  const v = view(600, 400, 2);
  const label = renderText([0, 0], "u0", v, { fill: "#087f85", "font-size": 14 });
  assert.equal((label.match(/\bfill="/g) || []).length, 1);
  assert.match(label, /fill="#087f85"/);
  assert.equal((label.match(/font-size="/g) || []).length, 1);
  const point = renderDot([0, 0], v, { r: 7 });
  assert.equal((point.match(/\br="/g) || []).length, 1);
  assert.match(point, /r="7"/);
});

test("infinite-family line equations and lift recover selected integer coordinates", () => {
  for (const t of patch(DEFAULT_GAMMA, 3)) {
    close(dot(t.p, t.U[t.a]) + DEFAULT_GAMMA[t.a], t.ka);
    close(dot(t.p, t.U[t.b]) + DEFAULT_GAMMA[t.b], t.kb);
    assert.equal(t.z[t.a], t.ka);
    assert.equal(t.z[t.b], t.kb);
    close(t.z.reduce((a, b) => a + b, 0), DEFAULT_GAMMA.reduce((a, b) => a + b, 0));
    closeV(project(t.r), t.v);
    t.vertices.forEach((v, i) => close(Math.hypot(v[0] - t.vertices[(i + 1) % 4][0], v[1] - t.vertices[(i + 1) % 4][1]), 1));
  }
});

test("fivefold synthesis is not an inverse lift", () => {
  const p = [0.37, -1.23], U = directions();
  const z = lift(p, DEFAULT_GAMMA);
  const expected = project(DEFAULT_GAMMA);
  closeV(project(z), [2.5 * p[0] + expected[0], 2.5 * p[1] + expected[1]]);
  closeV(U.reduce((v, u) => [v[0] + u[0], v[1] + u[1]], [0, 0]), [0, 0]);
});

test("grid-origin shifts preserve tile addresses and vertices as well as the total phase", () => {
  const gamma = [0.173, 0.317, 0.439, 0.583, 0.719];
  const total = gamma.reduce((sum, value) => sum + value, 0);
  assert.ok(Math.abs(total - Math.round(total)) > 0.1, "the example has a noninteger total");
  for (const rotation of [0, 0.37]) for (const d of [[0.31, -0.27], [1.2, 0.9]]) {
    const U = directions(rotation), shifted = gamma.map((value, n) => value - dot(U[n], d));
    close(shifted.reduce((sum, value) => sum + value, 0), total);
    for (const t of indices(2)) {
      const before = tile(gamma, t, rotation), after = tile(shifted, t, rotation);
      assert.equal(before.singular, false);
      closeV(after.p, before.p.map((value, axis) => value + d[axis]));
      closeV(after.z, before.z);
      assert.deepEqual(after.r, before.r);
      assert.deepEqual(after.vertices, before.vertices);
    }
  }
});

test("fixing the fifth phase to zero gives four inputs without changing the unwrapped indexed geometry", () => {
  for (const gamma of [DEFAULT_GAMMA, [0.173, 0.317, 0.439, 0.583, 0.719]]) {
    for (const rotation of [0, 0.37]) {
      const U = directions(rotation), d = U[4].map(value => gamma[4] * value);
      const fixed = gamma.map((value, n) => value - dot(U[n], d));
      close(fixed[4], 0);
      fixed[4] = 0;
      close(fixed.reduce((sum, value) => sum + value, 0), gamma.reduce((sum, value) => sum + value, 0));
      for (const t of indices(2)) {
        const before = tile(gamma, t, rotation), after = tile(fixed, t, rotation);
        closeV(after.z, before.z);
        assert.deepEqual(after.r, before.r);
        assert.deepEqual(after.vertices, before.vertices);
      }
    }
  }
});

test("integer phase shifts and matching line relabelling translate all vertices and account for global arc-label swaps", () => {
  const gamma = [0.173, 0.317, 0.439, 0.583, 0.719];
  for (const rotation of [0, 0.37]) for (const m of [[1, -2, 0, 3, -1], [2, 0, -1, 1, 0]]) {
    const shifted = gamma.map((value, n) => value + m[n]);
    const translation = project(m, directions(rotation));
    const totalShift = m.reduce((sum, value) => sum + value, 0);
    const oddShift = ((totalShift % 2) + 2) % 2;
    for (const t of indices(1)) {
      const before = tile(gamma, t, rotation);
      const after = tile(shifted, { ...t, ka: t.ka + m[t.a], kb: t.kb + m[t.b] }, rotation);
      closeV(after.p, before.p);
      closeV(after.z, before.z.map((value, n) => value + m[n]));
      assert.deepEqual(after.r, before.r.map((value, n) => value + m[n]));
      after.vertices.forEach((point, i) => closeV(point, before.vertices[i].map((value, axis) => value + translation[axis])));
      assert.equal(after.parity, (before.parity + oddShift) % 2);
      assert.equal(after.arcs[0].index, before.arcs[oddShift].index);
    }
  }
});

test("centers reproduce the original PenroseDebruim NumPy-derived fixture", () => {
  // Recorded in PenroseDebruim/web/test/geometry.test.js, independent of this
  // implementation. thetaOffset=.625 corresponds to rotation pi/40.
  const expected = [
    [-2.2232665796184907, -3.1495711050297523],
    [-3.225144812481768, -0.73082308740484],
    [-2.6139769153909214, 1.814874413834307],
  ];
  const records = patch([0.125, 0.25, 0.375, 0.5, 0.75], 1, Math.PI / 40);
  expected.forEach((point, i) => closeV(records[i].c, point));
});

test("finite enumeration counts and stable tuple IDs do not depend on phases", () => {
  for (const K of [0, 1, 2, 5]) {
    const records = patch(DEFAULT_GAMMA, K);
    assert.equal(records.length, 10 * (2 * K + 1) ** 2);
    assert.equal(new Set(records.map(t => t.id)).size, records.length);
    assert.equal(records.filter(t => t.type === "thick").length, records.length / 2);
    assert.equal(records.filter(t => t.type === "thin").length, records.length / 2);
    records.forEach(t => assert.equal(tileId(parseTileId(t.id)), t.id));
  }
  assert.throws(() => indices(-1));
  assert.throws(() => parseTileId("0:0:1:0"));
  assert.throws(() => parseTileId("0:1:0:0:5"));
  assert.throws(() => tile([NaN, 0, 0, 0, 0], { a: 0, b: 1, ka: 0, kb: 0 }));
});

test("normal gaps classify thick versus thin correctly, including wraparound", () => {
  for (const [a, b, type, angle] of [[0, 1, "thick", 72], [0, 4, "thick", 72], [0, 2, "thin", 36], [1, 4, "thin", 36]]) {
    const t = tile(DEFAULT_GAMMA, { a, b, ka: 0, kb: 0 });
    assert.equal(t.type, type); assert.equal(t.acuteAngle, angle);
    const x = t.U[a], y = t.U[b];
    close(Math.acos(Math.abs(dot(x, y))) * 180 / Math.PI, angle);
  }
});

test("the smaller angle between family vectors is two pi over five for thick tiles and four pi over five for thin tiles", () => {
  for (const gamma of [DEFAULT_GAMMA, [0.12, 0.23, 0.34, 0.45, 0.56]]) {
    for (const rotation of [0, 0.37, Math.PI]) {
      for (let a = 0; a < 5; a++) for (let b = a + 1; b < 5; b++) {
        const t = tile(gamma, { a, b, ka: -2, kb: 3 }, rotation);
        const angle = Math.acos(Math.max(-1, Math.min(1, dot(t.U[a], t.U[b]))));
        close(angle, (t.type === "thick" ? 2 : 4) * Math.PI / 5);
        assert.equal(Math.abs(angle - 2 * Math.PI / 5) < 1e-10 ? "thick" : "thin", t.type);
      }
    }
  }
});

test("region polygons are the common intersection of all five strips", () => {
  for (const t of patch(DEFAULT_GAMMA, 1)) {
    const box = square(t.p, 3);
    const common = regionPolygon(t.r, DEFAULT_GAMMA, box);
    assert.ok(common.length >= 3);
    const centroid = common.reduce((sum, p) => [sum[0] + p[0] / common.length, sum[1] + p[1] / common.length], [0, 0]);
    assert.ok(inRegion(centroid, t.r, DEFAULT_GAMMA));
    for (let n = 0; n < 5; n++) {
      const strip = stripPolygon(n, t.r, DEFAULT_GAMMA, box);
      assert.ok(strip.length >= 3);
      for (const point of common) {
        const z = dot(point, t.U[n]) + DEFAULT_GAMMA[n];
        assert.ok(z >= t.r[n] - 1 - 1e-10 && z <= t.r[n] + 1e-10);
      }
    }
    const labels = neighboringLabels(t);
    labels.forEach((r, i) => closeV(project(r), t.vertices[i]));
  }
});

test("ceil uses strict lower / closed upper bounds including negative values", () => {
  assert.deepEqual(ceilingLabels([-2.1, -2, -1.999, 0, 0.001]), [-2, -2, -1, 0, 1]);
  // Unlike ceil(z-epsilon), a nonselected value just above an integer stays above.
  assert.equal(ceilingLabels([1 + 1e-14])[0], 2);
  assert.ok(inRegion([0, 0], [1, 1, 1, 1, 1], [1, 1, 1, 1, 1]));
  assert.equal(inRegion([0, 0], [1, 1, 1, 1, 1], [0, 0, 0, 0, 0]), false);
});

test("parity remains correct for negative sums and switches A/C opposite corners", () => {
  const vertices = [[0, 0], [1, 0], [1.3, 0.95], [0.3, 0.95]];
  assert.equal(arcRecords(vertices, -1)[0].index, 2);
  assert.equal(arcRecords(vertices, -2)[0].index, 0);
  for (const t of patch(DEFAULT_GAMMA, 2)) {
    for (const arc of t.arcs) {
      assert.equal(arc.radius, 0.5);
      close(Math.hypot(arc.first[0] - arc.center[0], arc.first[1] - arc.center[1]), 0.5);
      close(Math.hypot(arc.second[0] - arc.center[0], arc.second[1] - arc.center[1]), 0.5);
    }
    assert.equal(t.arcs[0].index, t.parity === 0 ? 0 : 2);
    assert.equal(t.arcs[1].index, t.parity === 0 ? 2 : 0);
  }
});

test("rotation preserves labels and rotates both coordinate planes", () => {
  const theta = 0.37, rotate = p => [Math.cos(theta) * p[0] - Math.sin(theta) * p[1], Math.sin(theta) * p[0] + Math.cos(theta) * p[1]];
  for (const t of indices(1)) {
    const a = tile(DEFAULT_GAMMA, t), b = tile(DEFAULT_GAMMA, t, theta);
    assert.deepEqual(a.r, b.r);
    closeV(rotate(a.p), b.p); closeV(rotate(a.v), b.v); closeV(rotate(a.c), b.c);
  }
});

test("singular triple crossings are flagged without altering nonselected ceilings", () => {
  const t = tile([0, 0, 0, 0, 0], { a: 0, b: 1, ka: 0, kb: 0 });
  assert.equal(t.singular, true);
  assert.deepEqual(t.boundaryFamilies, [2, 3, 4]);
  const records = patch(DEFAULT_GAMMA, 0);
  assert.ok(records.some(t => t.r.some(n => Math.abs(n) > 0)), "labels must not be clipped to the selected line range");
});

test("correspondences preserve records when a projected vertex is shared", () => {
  const tiles = patch(DEFAULT_GAMMA, 1), records = correspondenceRecords(tiles);
  assert.equal(records.length, tiles.length);
  const target = records.find(a => records.some(b => a.id !== b.id && Math.hypot(a.v[0] - b.v[0], a.v[1] - b.v[1]) < 1e-8));
  assert.ok(target, "fixture should contain a shared base vertex");
  const hits = nearestRecords(records, target.v, "v", 0.01);
  assert.ok(hits.length > 1);
  assert.equal(new Set(hits.map(t => t.id)).size, hits.length);
});

test("the normalized overlay zooms 2x into the full-patch fit, including K=0, K=5, and singular phases", () => {
  assert.equal(OVERLAY_DUAL_SCALE, 2 / 5);
  for (const gamma of [DEFAULT_GAMMA, [0, 0, 0, 0, 0], [0.999, 0.21, 0.67, 0.83, 0.97]]) {
    for (const K of [0, 2, 5]) for (const rotation of [0, 0.37]) {
      const tiles = patch(gamma, K, rotation), v = correspondenceOverlayView(tiles);
      closeV(v.screen([0, 0]), [450, 260]);
      const points = tiles.flatMap(tile => [tile.p, ...tile.vertices.map(point => point.map(value => value * (2 / 5)))]);
      const extent = [0, 1].map(axis => Math.max(1, ...points.map(point => Math.abs(point[axis]))));
      const fittedFactor = Math.min((900 - 72) / (extent[0] * 2), (520 - 72) / (extent[1] * 2));
      close(v.factor, fittedFactor * 2);
      for (const point of points) {
        const [zoomX, zoomY] = v.screen(point);
        const [x, y] = [450 + (zoomX - 450) / 2, 260 + (zoomY - 260) / 2];
        assert.ok(x >= 36 - 1e-10 && x <= 864 + 1e-10);
        assert.ok(y >= 36 - 1e-10 && y <= 484 + 1e-10);
      }
    }
  }
});

test("normalizing the overlay is display-only and does not mutate tile geometry", () => {
  const tiles = patch(DEFAULT_GAMMA, 1), original = structuredClone(tiles);
  correspondenceOverlayMarkup(tiles, tiles[0], correspondenceOverlayView(tiles));
  assert.deepEqual(tiles, original);
});

test("SVG renderers retain IDs, emit arcs, and show five region strips", () => {
  const tiles = patch(DEFAULT_GAMMA, 1), t = tiles[0], state = { gamma: DEFAULT_GAMMA, K: 1, strip: -1, aArcs: true, cArcs: true };
  const v = view(600, 400, 10);
  assert.ok(gridMarkup(state, t, v, { crossings: tiles }).includes(`data-id="${t.id}"`));
  assert.ok(patchMarkup(tiles, t, state, v, { arcs: true }).includes("<path"));
  assert.equal((regionMarkup(state, t, v).match(/<polygon/g) || []).length, 6);
  assert.ok(arcMarkup(t.arcs[0], v).includes("A"));
  closeV(v.world(v.screen([0.3, -0.5])), [0.3, -0.5]);
});
