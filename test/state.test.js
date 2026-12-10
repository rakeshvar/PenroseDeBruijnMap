import test from "node:test";
import assert from "node:assert/strict";
import { createStore, initialState, reducer, constrainedGamma } from "../src/state.js";

test("the default shared example uses independent phases without deriving gamma4", () => {
  const s = initialState();
  assert.equal(s.mode, "independent");
  assert.equal(s.selectedId, "0:1:0:0");
  assert.deepEqual(s.gamma, [0.2, 0.2, 0.2, 0.2, 0.2]);
  const gamma = [0.17, 0.31, 0.43, 0.58, 0.23];
  assert.deepEqual(initialState({ gamma }).gamma, gamma);
  const store = createStore();
  store.dispatch({ type: "phase", n: 4, value: 0.23 });
  store.dispatch({ type: "phase", n: 0, value: 0.37 });
  assert.equal(store.getState().gamma[4], 0.23);
});

test("integer-sum phase completion is applied only when explicitly selected", () => {
  const gamma = [0.17, 0.31, 0.43, 0.58, 0.23];
  const s = initialState({ gamma, mode: "penrose" });
  assert.deepEqual(s.gamma, constrainedGamma(gamma));
  assert.ok(Math.abs(s.gamma.reduce((a, b) => a + b, 0) - 2) < 1e-14);
  assert.deepEqual(constrainedGamma([0.75, 0.25, 0.4, 0.6, 0.1]), [0.75, 0.25, 0.4, 0.6, 0]);
});

test("selection from every view is one shared ID and survives phase changes", () => {
  const store = createStore();
  const sources = ["hero-svg", "crossings-svg", "correspondence-svg", "finite-svg", "parity-patch-svg", "chamber-patch-1"];
  let notifications = 0;
  const unsubscribe = store.subscribe(() => notifications++);
  for (const source of sources) {
    store.dispatch({ type: "select", id: "1:4:-1:1", source });
    store.dispatch({ type: "phase", n: 2, value: 0.37, source });
    assert.equal(store.getState().selectedId, "1:4:-1:1");
    assert.equal(store.getState().gamma[2], 0.37);
  }
  assert.equal(notifications, 12);
  unsubscribe();
});

test("shrinking K deterministically clamps the same families' indices", () => {
  const store = createStore({ K: 5, selectedId: "2:4:-5:3" });
  store.dispatch({ type: "K", value: 1 });
  assert.equal(store.getState().selectedId, "2:4:-1:1");
  store.dispatch({ type: "K", value: 0 });
  assert.equal(store.getState().selectedId, "2:4:0:0");
});

test("choosing a tile from a larger-K chamber preview expands the shared range", () => {
  const store = createStore({ K: 0 });
  store.dispatch({ type: "select", id: "1:3:-2:1", source: "chamber-patch-2" });
  assert.equal(store.getState().K, 2);
  assert.equal(store.getState().selectedId, "1:3:-2:1");
});

test("independent mode unlocks gamma4 and reentering constrained mode derives it", () => {
  const store = createStore({ gamma: [0.17, 0.31, 0.43, 0.58, 0.23], mode: "penrose" });
  store.dispatch({ type: "phase", n: 4, value: 0.2 });
  assert.notEqual(store.getState().gamma[4], 0.2);
  store.dispatch({ type: "mode", value: "independent" });
  store.dispatch({ type: "phase", n: 4, value: 0.2 });
  assert.equal(store.getState().gamma[4], 0.2);
  store.dispatch({ type: "mode", value: "penrose" });
  assert.ok(Math.abs(store.getState().gamma[4] - 0.51) < 1e-14);
});

test("invalid inputs do not corrupt state, callers cannot mutate the stored vector", () => {
  const store = createStore(), before = store.getState();
  for (const value of [NaN, Infinity, -0.1, 1]) store.dispatch({ type: "phase", n: 0, value });
  for (const value of [-1, 1.5, 6]) store.dispatch({ type: "K", value });
  store.dispatch({ type: "epsilon", value: 0 });
  assert.deepEqual(store.getState(), before);
  const copy = store.getState();
  copy.gamma[0] = 99;
  assert.equal(store.getState().gamma[0], before.gamma[0]);
  assert.equal(reducer(before, { type: "nonsense" }), before);
});

test("reset resets geometry, decorations, and neural approximation together", () => {
  const store = createStore({ mode: "penrose", K: 4, allLinks: true, strip: 2 });
  store.dispatch({ type: "phase", n: 0, value: 0.73 });
  store.dispatch({ type: "reset" });
  const s = store.getState();
  assert.equal(s.K, 2); assert.equal(s.mode, "independent");
  assert.deepEqual(s.gamma, [0.2, 0.2, 0.2, 0.2, 0.2]);
  assert.equal(s.allLinks, false); assert.equal(s.strip, -1);
  assert.equal(s.selectedId, "0:1:0:0");
});
