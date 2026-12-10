import { DEFAULT_GAMMA, parseTileId, tileId, validateGamma } from "./geometry.js";

export const MAX_K = 5;
export const DEFAULT_SELECTION = "0:1:0:0";
export const constrainedGamma = gamma => {
  const first = gamma.slice(0, 4);
  const S = first.reduce((sum, x) => sum + x, 0);
  // Equivalent to (-S) mod 1, using the same operation order as the slice.
  return [...first, Math.ceil(S) - S];
};

export function initialState(overrides = {}) {
  const state = {
    gamma: [...DEFAULT_GAMMA], mode: "independent", K: 2, selectedId: DEFAULT_SELECTION,
    aArcs: true, cArcs: true, allLinks: false, strip: -1, epsilon: 0.12,
    source: "initial", ...overrides,
  };
  validateGamma(state.gamma);
  if (state.gamma.some(x => x < 0 || x >= 1)) throw new RangeError("Phases must lie in [0,1).");
  if (state.mode !== "penrose" && state.mode !== "independent") throw new RangeError("Unknown phase mode.");
  if (!Number.isInteger(state.K) || state.K < 0 || state.K > MAX_K) throw new RangeError("Unsupported K.");
  if (state.mode === "penrose") state.gamma = constrainedGamma(state.gamma);
  state.selectedId = boundedSelection(state.selectedId, state.K);
  return state;
}

function boundedSelection(id, K) {
  const t = parseTileId(id);
  const clamp = k => Math.max(-K, Math.min(K, k));
  return tileId({ ...t, ka: clamp(t.ka), kb: clamp(t.kb) });
}

export function reducer(state, action) {
  let next = { ...state, gamma: [...state.gamma], source: action.source || action.type };
  switch (action.type) {
    case "phase": {
      if (!Number.isInteger(action.n) || action.n < 0 || action.n >= 5 ||
          !Number.isFinite(action.value) || action.value < 0 || action.value >= 1) return state;
      if (action.n === 4 && state.mode === "penrose") return state;
      next.gamma[action.n] = action.value;
      break;
    }
    case "phases":
      validateGamma(action.gamma);
      if (action.gamma.some(x => x < 0 || x >= 1)) return state;
      next.gamma = [...action.gamma];
      if (action.mode) {
        if (!["penrose", "independent"].includes(action.mode)) return state;
        next.mode = action.mode;
      }
      break;
    case "mode":
      if (!["penrose", "independent"].includes(action.value)) return state;
      next.mode = action.value;
      break;
    case "K":
      if (!Number.isInteger(action.value) || action.value < 0 || action.value > MAX_K) return state;
      next.K = action.value;
      next.selectedId = boundedSelection(state.selectedId, next.K);
      break;
    case "select": {
      const t = parseTileId(action.id);
      const requiredK = Math.max(Math.abs(t.ka), Math.abs(t.kb));
      if (requiredK > MAX_K) return state;
      // A K=2 chamber preview may be clicked while the main patch uses K=0.
      // Expand the common range so the actual clicked record stays selected.
      next.K = Math.max(state.K, requiredK);
      next.selectedId = action.id;
      break;
    }
    case "toggle":
      if (!["aArcs", "cArcs", "allLinks"].includes(action.key)) return state;
      next[action.key] = Boolean(action.value);
      break;
    case "strip":
      if (!Number.isInteger(action.value) || action.value < -1 || action.value > 4) return state;
      next.strip = action.value;
      break;
    case "epsilon":
      if (!Number.isFinite(action.value) || action.value < 0.002 || action.value > 0.5) return state;
      next.epsilon = action.value;
      break;
    case "reset":
      next = initialState();
      next.source = "reset";
      break;
    default: return state;
  }
  if (next.mode === "penrose") next.gamma = constrainedGamma(next.gamma);
  return next;
}

export function createStore(overrides = {}) {
  let state = initialState(overrides);
  const listeners = new Set();
  return {
    getState: () => ({ ...state, gamma: [...state.gamma] }),
    dispatch(action) {
      const next = reducer(state, action);
      if (next === state) return;
      state = next;
      for (const listener of listeners) listener(this.getState(), action);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
