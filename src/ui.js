import {
  FAMILY_COLORS, patch, parseTileId, nearestRecords, correspondenceRecords, scale,
} from "./geometry.js";
import { createStore, MAX_K } from "./state.js";
import {
  view, line, dot, text, gridMarkup, patchMarkup, regionMarkup, rhombusMarkup,
  vectorTable, adjacentRegionTable, directionsMarkup, correspondenceOverlayMarkup, fmt, tuple,
  correspondenceOverlayView, OVERLAY_DUAL_SCALE,
} from "./render.js";
import { compileNetwork, evaluateNetwork, approximateNetwork, rampStep } from "./network.js";
import { arrangement, signature, chamberColor, phaseState } from "./chambers.js";
import countData from "../data/unique-counts.json" with { type: "json" };

const byWidget = (doc, name) => doc.querySelector(`[data-widget="${name}"]`);
const svg = (id, label, width = 640, height = 400) =>
  `<svg id="${id}" class="diagram" viewBox="0 0 ${width} ${height}" role="group" tabindex="0" aria-label="${label}"></svg>`;
const caption = message => `<p class="small muted">${message}</p>`;
const head = (title, right = "") => `<div class="widget-head"><span>${title}</span>${right}</div>`;
const selectLabel = t => `(${t.a}, ${t.b}; ${t.ka}, ${t.kb})`;
const isIncluded = (t, K) => Math.abs(t.ka) <= K && Math.abs(t.kb) <= K;
const FAMILY_ANGLES = ["0", "2π/5", "4π/5", "6π/5", "8π/5"];
const matrix = M => `<div class="table-scroll"><table class="matrix-table"><tbody>${M.map(row =>
  `<tr>${row.map(x => `<td>${fmt(x, 4)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;

/** Mount the UI separately from the Vite entry, so the real event wiring is testable. */
export function mountApp(doc, { store = createStore(), renderCanvases = true, schedule } = {}) {
  const win = doc.defaultView;
  const request = schedule || (fn => win.requestAnimationFrame(fn));
  const cleanups = [];
  const on = (el, event, fn, options) => {
    if (!el) return;
    el.addEventListener(event, fn, options);
    cleanups.push(() => el.removeEventListener(event, fn, options));
  };
  const put = (name, html) => {
    const root = byWidget(doc, name);
    if (root) { root.classList.add("widget"); root.innerHTML = html; }
  };
  const $ = id => doc.getElementById(id);
  const dispatch = action => store.dispatch(action);
  const controls = $("global-controls");
  if (!controls) throw new Error("Missing shared controls.");
  controls.innerHTML = `
    <div class="widget-head"><strong>One map. One shared example.</strong><button id="reset-map" type="button">Reset</button></div>
    <div class="control-row"><label for="phase-mode">Phase domain</label>
      <select id="phase-mode"><option value="independent">Generalized · five independent phases</option><option value="penrose">Penrose · integer phase sum</option></select>
      <label for="global-K">K</label><select id="global-K">${Array.from({ length: MAX_K + 1 }, (_, K) => `<option>${K}</option>`).join("")}</select></div>
    <div class="phase-controls">${FAMILY_COLORS.map((color, n) => `<div class="phase-row">
      <label for="phase-${n}" style="color:${color}">γ<sub>${n}</sub></label>
      <input id="phase-${n}" data-phase="${n}" type="range" min="0" max="0.999" step="0.001" aria-label="Phase gamma ${n}">
      <input id="phase-number-${n}" data-phase="${n}" type="number" min="0" max="0.999999" step="0.001" aria-label="Exact phase gamma ${n}">
      </div>`).join("")}</div>
    <div class="control-row"><label for="crossing-select">Intersection / tile of interest</label>
      <select id="crossing-select" aria-describedby="selection-summary"></select></div>
    <div id="phase-domain-note" class="small muted"></div>`;

  // Keep the floating dock unchanged and expose the same controls in the
  // article after γ is introduced. Both surfaces dispatch to the one store.
  const controlPrefixes = [""];
  const inlineControls = $("inline-controls");
  if (inlineControls) {
    inlineControls.replaceChildren(...[...controls.childNodes].map(node => node.cloneNode(true)));
    inlineControls.querySelectorAll("[id]").forEach(el => { el.id = `inline-${el.id}`; });
    inlineControls.querySelectorAll("label[for]").forEach(el => { el.htmlFor = `inline-${el.htmlFor}`; });
    controlPrefixes.push("inline-");
  }

  put("hero", `${head("A finite window into an infinite construction", `<label class="small"><input id="whole-patch" type="checkbox"> Fit all indexed tiles</label>`)}
    <div class="dark-frame">${svg("hero-svg", "Tiling: select a tile, or use the shared crossing menu.", 900, 520)}</div>`);
  put("directions", `${head("Five unit normals · five perpendicular lines")}
    <svg id="directions-svg" class="diagram" viewBox="0 0 640 640" role="img" aria-label="Five unit normal arrows and the perpendicular lines u n dot x equals zero, with all phases and line indices fixed to zero."></svg>
    <div id="direction-legend" class="legend"></div>`);
  put("families", `${head("Five families · 11 lines per family")}${svg("families-svg", "Five parallel line families, each with k from minus 5 through 5, at the shared phases.", 640, 420)}<div id="family-legend" class="legend"></div>`);
  put("crossings", `${head("Select a crossing", '<span class="badge">Linked throughout</span>')}${svg("crossings-svg", "Choose an intersection. Arrow keys move through crossing IDs.", 640, 420)}<div id="point-readout" class="readout mono"></div>${caption("Click a point; click again to cycle coincident points. The menu above and arrow keys provide keyboard selection.")}`);
  put("lift", `${head("Five measurements of the same point")}<div id="lift-readout"></div>`);
  put("regions", `${head("One strip per family · one common region")}
    <label for="strip-focus">Emphasize a family</label> <select id="strip-focus"><option value="-1">All five</option>${FAMILY_COLORS.map((_, n) => `<option value="${n}">Family ${n}</option>`).join("")}</select>
    ${svg("regions-svg", "Five highlighted strips. Gold marks their common region containing the selected crossing.", 640, 440)}
    <div id="strip-readout" class="readout"></div>${caption("Labels k₀…k₄ give each family's line indices. Solid: kₙ = rₙ, included. Dashed: kₙ = rₙ − 1, excluded. The gold overlap is the common region.")}`);
  put("correspondence", `${head("Crossings p → base vertices v", '<label class="small"><input id="all-links" type="checkbox"> Show all correspondences</label>')}
    ${svg("correspondence-svg", "Left: crossings p. Right: base vertices v. Select either endpoint; arrow keys change the shared selection.", 900, 460)}
    <div id="correspondence-readout" class="readout mono"></div>${caption("Separate coordinate planes, not a literal overlay. Several crossing IDs can share a base vertex: click again to cycle them.")}`);
  put("correspondence-overlay", `${head("Crossings p → scaled vertices v′ · tiling overlay", '<span class="badge">Linked throughout</span>')}
    ${svg("correspondence-overlay-svg", "Crossings p and scaled base vertices v prime equal two fifths v, with the tiling at the same two fifths scale and a two times zoom. The selected tile and its connector are highlighted. Click a tile or either endpoint; arrow keys change the shared selection.", 900, 520)}
    <div id="correspondence-overlay-readout" class="readout mono"></div>${caption("2× zoom. v′ = (2/5)v. Teal points: p; copper points: v′. The tiling is scaled by the same 2/5. Click a tile or endpoint; click again to cycle coincident endpoints.")}`);
  put("rhombus", `${head("Four neighboring regions → four corners")}${svg("rhombus-svg", "Selected tile with its four projected vertices and center.", 420, 280)}<div id="rhombus-readout"></div>`);
  put("chambers", `${head("A two-dimensional phase slice", '<button id="slice-preset" type="button">Reference slice: γ₀=.75, γ₁=.25</button>')}
    <div class="control-row"><label for="slice-x">γ₂</label><input id="slice-x" type="number" min="0" max="0.999999" step="0.001">
      <label for="slice-y">γ₃</label><input id="slice-y" type="number" min="0" max="0.999999" step="0.001">
      <button id="slice-enable" type="button">Use constrained slice</button></div>
    <div id="slice-domain" class="small"></div><div class="chamber-grid">${[0, 1, 2].map(K => `<div class="chamber-panel">
      <div class="widget-head"><strong>K = ${K}</strong><button type="button" data-use-k="${K}">Use K=${K}</button></div>
      <canvas id="chamber-${K}" width="280" height="280" tabindex="0" role="group" aria-label="K ${K} phase slice. Click or drag; arrows adjust gamma 2 and gamma 3. Shift gives finer steps."></canvas>
      <p id="chamber-stats-${K}" class="small mono"></p>
      ${svg(`chamber-patch-${K}`, `K ${K} patch at the shared phases; select a tile.`, 280, 220)}
      <p id="chamber-signature-${K}" class="small mono"></p></div>`).join("")}</div>
    ${caption("Colored cells are constant finite-output chambers; colors may repeat. Red lines are phase-sum seams. Browser slice counts use floating-point incidence, unlike the exact published counts below.")}`);
  put("truncation", `${head("An index cutoff, not a circular crop")}<div class="control-row"><label for="finite-K">Line limit K</label><input id="finite-K" type="range" min="0" max="${MAX_K}" step="1"><output id="finite-k-output"></output></div><div id="finite-metrics" class="metrics"></div>${svg("finite-svg", "Finite indexed patch: select a tile.", 640, 390)}${caption("The full indexed patch is fitted here. Region labels are never clipped to [−K,K]. Boundary fingers are a property of the indexing window.")}`);
  put("counts", `${head("Distinct generic ordered center tables")}<div id="count-summary" class="metrics"></div><div id="counts-table" class="table-scroll"></div><div id="counts-note" class="small muted"></div>`);
  put("parity", `${head("A/C Ammann arcs are distinguished by parity")}
    <div class="button-row"><label><input id="a-arcs" type="checkbox"> Ammann arcs A · cyan</label><label><input id="c-arcs" type="checkbox"> Ammann arcs C · gold</label></div>
    <div class="widget-grid"><div>${svg("parity-tile-svg", "Selected tile: parity determines the corners for its A and C Ammann arcs.", 460, 340)}<div id="parity-readout" class="readout"></div></div>
    <div class="dark-frame">${svg("parity-patch-svg", "Selected tile within the patch decorated with Ammann arcs. Select any tile.", 460, 340)}</div></div>`);
  put("network", `${head("The algorithm compiled into two affine layers")}<div id="network-stages" class="network-stages"></div>
    <details><summary>Inspect the actual matrices for this crossing</summary><div id="network-matrices"></div></details><div id="network-error" class="readout mono"></div>`);
  put("mlp", `${head("Replace each step with a narrowing ReLU ramp")}<div class="control-row"><label for="ramp-epsilon">Ramp width ε</label><input id="ramp-epsilon" type="range" min="-2.7" max="-0.30103" step="0.01"><output id="epsilon-output"></output></div>
    <div class="widget-grid"><div>${svg("ramp-svg", "Exact strict step compared with the ReLU ramp.", 460, 290)}</div>
    <div>${svg("approx-svg", "Exact tile and MLP approximation at the selected phases.", 460, 290)}</div></div>
    <div id="mlp-readout" class="readout mono"></div>${caption("The ramp is a constructive MLP, not a trained model. Exact outline: teal; approximate outline: copper. Narrowing ε concentrates—not removes—the nonuniform boundary error.")}`);

  const legend = FAMILY_COLORS.map((c, n) =>
    `<span class="legend-item"><i class="swatch" style="background:${c}"></i> Family ${n} · ${FAMILY_ANGLES[n]} normal</span>`).join("");
  for (const id of ["direction-legend", "family-legend"]) if ($(id)) $(id).innerHTML = legend;
  let liveTiles = [], selected, lastIndexK = -1, pending = false, wholePatch = false;
  let cycleKey = "", cycleIndex = 0;
  const views = new Map(), chamberCache = new Map();
  const setSvg = (id, markup, v) => {
    const el = $(id);
    if (el) el.innerHTML = markup;
    if (v) views.set(id, v);
  };
  // One world unit spans 60 SVG units, half the previous arrow length.
  setSvg("directions-svg", directionsMarkup(view(640, 640, 640 / (2 * 60))));
  const select = (id, source) => dispatch({ type: "select", id, source });
  const chooseCandidates = (records, source) => {
    if (!records.length) return;
    const key = records.map(t => t.id).sort().join("|");
    cycleIndex = key === cycleKey ? (cycleIndex + 1) % records.length : 0;
    cycleKey = key;
    select(records[cycleIndex].id, source);
  };
  const svgPoint = (event, el) => {
    const box = el.getBoundingClientRect();
    const dims = el.getAttribute("viewBox").split(" ").map(Number);
    // SVG uses xMidYMid meet, including letterbox padding if CSS constrains it.
    const factor = Math.min(box.width / dims[2], box.height / dims[3]);
    if (!factor) return [0, 0];
    return [(event.clientX - box.left - (box.width - dims[2] * factor) / 2) / factor,
      (event.clientY - box.top - (box.height - dims[3] * factor) / 2) / factor];
  };
  for (const id of ["hero-svg", "crossings-svg", "correspondence-svg", "correspondence-overlay-svg", "finite-svg", "parity-patch-svg", ...[0, 1, 2].map(K => `chamber-patch-${K}`)]) {
    const el = $(id);
    on(el, "click", event => {
      if (id === "correspondence-overlay-svg") {
        const tileTarget = event.target.closest("[data-overlay-tile]");
        if (tileTarget) {
          select(tileTarget.getAttribute("data-overlay-tile"), id);
          return;
        }
        const v = views.get(id);
        if (v) {
          const point = v.world(svgPoint(event, el));
          const endpoints = liveTiles.flatMap(record => [
            { id: record.id, point: record.p }, { id: record.id, point: scale(record.v, OVERLAY_DUAL_SCALE) },
          ]);
          const hits = nearestRecords(endpoints, point, "point", 12 / v.factor);
          chooseCandidates([...new Map(hits.map(hit => [hit.id, hit])).values()], id);
        }
      } else if (id === "crossings-svg" || id === "correspondence-svg") {
        const screen = svgPoint(event, el);
        const route = id === "correspondence-svg" ? (screen[0] < 450 ? "p" : "v") : "p";
        const v = views.get(id === "correspondence-svg" ? `map-${route}` : id);
        if (v) chooseCandidates(nearestRecords(liveTiles, v.world(screen), route, 12 / v.factor), id);
      } else {
        const target = event.target.closest("[data-id]");
        if (target) select(target.getAttribute("data-id"), id);
      }
    });
    on(el, "keydown", event => {
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const current = liveTiles.findIndex(t => t.id === store.getState().selectedId);
      const index = event.key === "Home" ? 0 : event.key === "End" ? liveTiles.length - 1 :
        (current + (["ArrowLeft", "ArrowDown"].includes(event.key) ? -1 : 1) + liveTiles.length) % liveTiles.length;
      select(liveTiles[index].id, id);
    });
  }
  for (const prefix of controlPrefixes) {
    for (let n = 0; n < 5; n++) for (const id of [`${prefix}phase-${n}`, `${prefix}phase-number-${n}`]) on($(id), "input", event => {
      if (event.target.value === "") return;
      dispatch({ type: "phase", n, value: Number(event.target.value), source: id });
    });
    on($(`${prefix}phase-mode`), "change", event => dispatch({ type: "mode", value: event.target.value }));
    on($(`${prefix}global-K`), "change", event => dispatch({ type: "K", value: Number(event.target.value) }));
    on($(`${prefix}reset-map`), "click", () => dispatch({ type: "reset" }));
    on($(`${prefix}crossing-select`), "change", event => select(event.target.value, `${prefix}crossing-select`));
  }
  on($("finite-K"), "input", event => dispatch({ type: "K", value: Number(event.target.value) }));
  on($("strip-focus"), "change", event => dispatch({ type: "strip", value: Number(event.target.value) }));
  on($("ramp-epsilon"), "input", event => dispatch({ type: "epsilon", value: Math.max(0.002, Math.min(0.5, 10 ** Number(event.target.value))) }));
  for (const [id, key] of [["a-arcs", "aArcs"], ["c-arcs", "cArcs"], ["all-links", "allLinks"]]) {
    on($(id), "change", event => dispatch({ type: "toggle", key, value: event.target.checked }));
  }
  on($("whole-patch"), "change", event => { wholePatch = event.target.checked; enqueue(); });
  on($("slice-preset"), "click", () => {
    const gamma = store.getState().gamma;
    dispatch({ type: "phases", gamma: [0.75, 0.25, gamma[2], gamma[3], 0], mode: "penrose", source: "slice-preset" });
  });
  on($("slice-enable"), "click", () => dispatch({ type: "mode", value: "penrose", source: "slice-enable" }));
  for (const [id, n] of [["slice-x", 2], ["slice-y", 3]]) on($(id), "input", event => {
    const value = Number(event.target.value), s = store.getState();
    if (event.target.value !== "" && value >= 0 && value < 1) {
      s.gamma[n] = value;
      dispatch({ type: "phases", gamma: s.gamma, mode: "penrose", source: id });
    }
  });
  doc.querySelectorAll("[data-use-k]").forEach(button =>
    on(button, "click", () => dispatch({ type: "K", value: Number(button.dataset.useK) })));
  for (const K of [0, 1, 2]) {
    const canvas = $(`chamber-${K}`);
    const move = event => {
      const box = canvas.getBoundingClientRect();
      if (!box.width || !box.height) return;
      const x = ((event.clientX - box.left) * 280 / box.width - 28) / 224;
      const y = (252 - (event.clientY - box.top) * 280 / box.height) / 224;
      const s = store.getState();
      s.gamma[2] = Math.max(0, Math.min(0.999, x));
      s.gamma[3] = Math.max(0, Math.min(0.999, y));
      dispatch({ type: "phases", gamma: s.gamma, mode: "penrose", source: `chamber-${K}` });
    };
    let dragging = false;
    on(canvas, "pointerdown", event => {
      dragging = true;
      canvas.setPointerCapture?.(event.pointerId);
      move(event);
    });
    on(canvas, "pointermove", event => { if (dragging) move(event); });
    on(canvas, "pointerup", () => { dragging = false; });
    on(canvas, "pointercancel", () => { dragging = false; });
    on(canvas, "keydown", event => {
      if (!event.key.startsWith("Arrow")) return;
      event.preventDefault();
      const s = store.getState(), step = event.shiftKey ? 0.001 : 0.01;
      const n = ["ArrowLeft", "ArrowRight"].includes(event.key) ? 2 : 3;
      s.gamma[n] = Math.max(0, Math.min(0.999, s.gamma[n] + (["ArrowLeft", "ArrowDown"].includes(event.key) ? -step : step)));
      dispatch({ type: "phases", gamma: s.gamma, mode: "penrose", source: `chamber-${K}` });
    });
  }

  function drawChamber(K, state, slice) {
    const canvas = $(`chamber-${K}`), context = canvas.getContext("2d");
    if (!context) return;
    const [g0, g1, x, y] = state.gamma;
    const key = `${g0}:${g1}:${K}`;
    let cached = chamberCache.get(key);
    if (!cached) {
      const background = doc.createElement("canvas");
      const resolution = 160;
      background.width = background.height = resolution;
      const ctx = background.getContext("2d"), image = ctx.createImageData(resolution, resolution);
      for (let py = 0; py < resolution; py++) for (let px = 0; px < resolution; px++) {
        const sig = signature(g0, g1, K, (px + 0.5) / resolution, 1 - (py + 0.5) / resolution);
        const rgb = sig ? chamberColor(sig) : [242, 238, 230];
        const offset = (py * resolution + px) * 4;
        image.data.set([...rgb, 255], offset);
      }
      ctx.putImageData(image, 0, 0);
      cached = background;
      if (chamberCache.size > 12) chamberCache.clear();
      chamberCache.set(key, cached);
    }
    context.clearRect(0, 0, 280, 280);
    context.fillStyle = "#fbfaf5";
    context.fillRect(0, 0, 280, 280);
    context.drawImage(cached, 28, 28, 224, 224);
    for (const segment of slice.segments) {
      context.beginPath();
      context.moveTo(28 + segment.x1 * 224, 252 - segment.y1 * 224);
      context.lineTo(28 + segment.x2 * 224, 252 - segment.y2 * 224);
      context.strokeStyle = segment.kind === "slab" ? "#bd3d34" : "#6f7a7c88";
      context.lineWidth = segment.kind === "slab" ? 1.5 : 0.5;
      context.stroke();
    }
    context.strokeStyle = "#253f4c"; context.lineWidth = 1;
    context.strokeRect(28, 28, 224, 224);
    context.beginPath(); context.arc(28 + x * 224, 252 - y * 224, 5, 0, 2 * Math.PI);
    context.fillStyle = "#122e3d"; context.fill();
    context.strokeStyle = "#fff9db"; context.lineWidth = 2; context.stroke();
    context.font = "12px system-ui"; context.fillStyle = "#253f4c";
    context.fillText("0", 15, 265); context.fillText("1", 248, 267);
    context.fillText("γ₂ →", 125, 273); context.fillText("γ₃", 2, 20); context.fillText("1", 12, 35);
  }

  let sliceCacheKey = "", slices = [];
  function render() {
    const state = store.getState(), t = parseTileId(state.selectedId);
    liveTiles = patch(state.gamma, state.K);
    selected = liveTiles.find(record => record.id === state.selectedId);
    const gammaSum = state.gamma.reduce((s, n) => s + n, 0);
    for (const prefix of controlPrefixes) {
      for (let n = 0; n < 5; n++) {
        $(`${prefix}phase-${n}`).value = state.gamma[n];
        // Do not replace a partially typed numeric value on every keystroke.
        if (doc.activeElement !== $(`${prefix}phase-number-${n}`)) $(`${prefix}phase-number-${n}`).value = Number(state.gamma[n].toFixed(6));
        $(`${prefix}phase-${n}`).disabled = $(`${prefix}phase-number-${n}`).disabled = state.mode === "penrose" && n === 4;
      }
      $(`${prefix}phase-mode`).value = state.mode;
      $(`${prefix}global-K`).value = state.K;
      if (lastIndexK !== state.K) {
        $(`${prefix}crossing-select`).innerHTML = liveTiles.map(record =>
          `<option value="${record.id}">${selectLabel(record)} · ${record.type}</option>`).join("");
      }
      $(`${prefix}crossing-select`).value = state.selectedId;
      $(`${prefix}phase-domain-note`).textContent = `Σγ = ${fmt(gammaSum, 6)}. ${state.mode === "penrose" ? "γ₄ follows the first four phases." : "All five phases can be adjusted."}`;
    }
    lastIndexK = state.K;
    $("finite-K").value = state.K;
    $("finite-k-output").value = `K = ${state.K}`;
    $("strip-focus").value = state.strip;
    $("ramp-epsilon").value = Math.log10(state.epsilon);
    $("epsilon-output").value = fmt(state.epsilon, 4);
    for (const [id, key] of [["a-arcs", "aArcs"], ["c-arcs", "cArcs"], ["all-links", "allLinks"]]) $(id).checked = state[key];
    for (const [id, n] of [["slice-x", 2], ["slice-y", 3]]) if (doc.activeElement !== $(id)) $(id).value = Number(state.gamma[n].toFixed(6));
    $("selection-summary").textContent = `Following t = ${selectLabel(t)} · ${selected.type} · r = ${tuple(selected.r)}`;
    const singularCount = liveTiles.filter(record => record.singular).length;
    $("singular-status").hidden = singularCount === 0;
    $("singular-status").textContent = `${singularCount} indexed crossings are on or very near an extra grid line. Boundary rhombi may overlap; this view does not choose a singularity resolution.${selected.singular ? " The selected crossing is affected." : ""}`;
    const announcement = $("announcement");
    if (announcement) announcement.textContent = `Selected intersection ${selectLabel(t)}; ${selected.type} tile; parity ${selected.parity}.`;

    const heroView = view(900, 520, wholePatch ? 8.5 * state.K + 8 : 3.8 * state.K + 5.5);
    setSvg("hero-svg", patchMarkup(liveTiles, selected, state, heroView, { dark: true, arcs: true }), heroView);
    const gridView = view(640, 420, (3.5 * state.K + 4) / 2);
    const familyView = view(640, 420, Math.max(7, 3.5 * state.K + 4));
    setSvg("families-svg", gridMarkup({ ...state, K: 5 }, selected, familyView), familyView);
    setSvg("crossings-svg", gridMarkup(state, selected, gridView, { crossings: liveTiles }), gridView);
    $("point-readout").textContent = `p = ${tuple(selected.p)} · families ${t.a}, ${t.b} · line indices ${t.ka}, ${t.kb}`;
    $("lift-readout").innerHTML = vectorTable(selected);
    const regionView = view(640, 440, 2.1, selected.p);
    setSvg("regions-svg", regionMarkup(state, selected, regionView), regionView);
    $("strip-readout").innerHTML = `<strong>Common address:</strong> <span class="mono">r = ${tuple(selected.r)}</span><br><span class="small">The two selected strips include p on their upper boundaries. Other coordinates determine which neighboring pentagrid region is chosen.</span>`;

    const pv = view(430, 390, (3.5 * state.K + 4) / 2, [0, 0], [10, 42]);
    const vv = view(430, 390, (8.5 * state.K + 8) / 2, [0, 0], [460, 42]);
    views.set("map-p", pv); views.set("map-v", vv);
    let links = '<defs><clipPath id="correspondence-p-clip"><rect x="10" y="42" width="430" height="390"/></clipPath><clipPath id="correspondence-v-clip"><rect x="460" y="42" width="430" height="390"/></clipPath></defs>';
    links += '<text x="24" y="26" font-size="13" fill="#435863">Pentagrid plane · p</text><text x="474" y="26" font-size="13" fill="#435863">Dual plane · v</text>';
    links += '<line x1="450" y1="35" x2="450" y2="440" stroke="#d7ddda"/>';
    const records = correspondenceRecords(liveTiles);
    for (const record of records) {
      const a = pv.screen(record.p), b = vv.screen(record.v), active = record.id === selected.id;
      if (state.allLinks || active) links += `<path d="M${a} C430,${a[1]} 470,${b[1]} ${b}" fill="none" stroke="${active ? "#bd7d2a" : "#77939c"}" stroke-width="${active ? 2.4 : 0.45}" opacity="${active ? 1 : 0.1}" pointer-events="none"/>`;
    }
    for (const [field, v] of [["p", pv], ["v", vv]]) {
      links += `<g clip-path="url(#correspondence-${field}-clip)">`;
      for (const record of records) {
        const active = record.id === selected.id;
        links += dot(record[field], v, {
          r: active ? 5 : 2.2, fill: active ? "#bd7d2a" : "#365b69",
          opacity: active ? 1 : 0.55, "data-id": record.id, "data-endpoint": field,
        });
      }
      links += dot(selected[field], v, { r: 8, fill: "none", stroke: "#bd7d2a", "stroke-width": 1.4 });
      links += "</g>";
    }
    setSvg("correspondence-svg", links);
    const correspondenceReadout = `t = ${selectLabel(t)}: p = ${tuple(selected.p)} → r = ${tuple(selected.r)} → v = ${tuple(selected.v)}`;
    $("correspondence-readout").textContent = correspondenceReadout;
    const overlayView = correspondenceOverlayView(liveTiles);
    setSvg("correspondence-overlay-svg", correspondenceOverlayMarkup(liveTiles, selected, overlayView), overlayView);
    $("correspondence-overlay-readout").textContent = `${correspondenceReadout} · v′ = (2/5)v = ${tuple(scale(selected.v, OVERLAY_DUAL_SCALE))}`;
    setSvg("rhombus-svg", rhombusMarkup(selected, view(420, 280, 1.2, selected.c)));
    $("rhombus-readout").innerHTML = adjacentRegionTable(selected) +
      `<p class="mono small">${selected.type} · acute angle ${selected.acuteAngle}° · c = ${tuple(selected.c)}</p>`;
    doc.querySelectorAll("#tile-type-table tbody tr").forEach(row => {
      row.classList.toggle("is-active", row.dataset.tileType === selected.type);
    });
    doc.querySelectorAll("#tile-type-table .family-pair").forEach(pair => {
      const a = Number(pair.dataset.familyA), b = Number(pair.dataset.familyB);
      const active = (a === t.a && b === t.b) || (a === t.b && b === t.a);
      pair.classList.toggle("is-active", active);
      if (active) pair.setAttribute("aria-current", "true");
      else pair.removeAttribute("aria-current");
    });

    const [g0, g1, x, y] = state.gamma, key = `${g0}:${g1}`;
    if (sliceCacheKey !== key) { slices = [0, 1, 2].map(K => arrangement(g0, g1, K)); sliceCacheKey = key; }
    const slicePhase = phaseState(g0, g1, x, y);
    $("slice-domain").textContent = state.mode === "penrose"
      ? `Linked slice: γ₀=${fmt(g0)}, γ₁=${fmt(g1)}, γ₄=${fmt(slicePhase.g4)}. Click, drag, type, or use the plot arrow keys.`
      : "Independent mode: the chamber backgrounds describe the constrained slice and do not classify your current γ₄. All tile previews still follow your actual shared phases. Editing a slice control explicitly returns every widget to constrained mode.";
    for (const K of [0, 1, 2]) {
      const slice = slices[K], sig = signature(g0, g1, K, x, y);
      if (renderCanvases) drawChamber(K, state, slice);
      $(`chamber-stats-${K}`).textContent = `${slice.chambers.toLocaleString()} slice chambers · ${slice.thresholdCount} ceiling segments`;
      $(`chamber-signature-${K}`).textContent = state.mode !== "penrose" ? "Current independent input has no signature in this constrained slice" :
        sig ? `Signature ${sig.key}${isIncluded(t, K) ? "" : " · selection outside this K"}` : "On / near an excluded chamber boundary";
      const tiles = patch(state.gamma, K), sel = isIncluded(t, K) ? selected : { id: "" };
      setSvg(`chamber-patch-${K}`, patchMarkup(tiles, sel, state, view(280, 220, 8.5 * K + 8)));
    }
    $("finite-metrics").innerHTML = `<span class="metric"><strong>${5 * (2 * state.K + 1)}</strong> selected lines</span><span class="metric"><strong>10 × ${2 * state.K + 1}²</strong> family-pair crossings</span><span class="metric"><strong>${liveTiles.length}</strong> ordered rows</span>`;
    setSvg("finite-svg", patchMarkup(liveTiles, selected, state, view(640, 390, 8.5 * state.K + 8)));
    renderCounts(state);

    setSvg("parity-tile-svg", rhombusMarkup(selected, view(460, 340, 1.5, selected.c), { arcs: true, state }));
    setSvg("parity-patch-svg", patchMarkup(liveTiles, selected, state, view(460, 340, 3 * state.K + 4), { dark: true, arcs: true }));
    $("parity-readout").innerHTML = `Σr = ${selected.r.reduce((a, b) => a + b, 0)} → parity <strong>${selected.parity} (${selected.parity ? "odd" : "even"})</strong><br>A at V${selected.arcs[0].index} · C at V${selected.arcs[1].index}<br><span class="small">Ammann arc radius = ½ · endpoints = incident edge midpoints.</span>`;
    const model = compileNetwork(t), exact = evaluateNetwork(model, state.gamma);
    const error = Math.hypot(exact.v[0] - selected.v[0], exact.v[1] - selected.v[1]);
    $("network-stages").innerHTML = [
      ["γ", tuple(state.gamma)], ["Aₜγ + bₜ = z", tuple(exact.z)], ["⌈z⌉ = r", tuple(exact.r)], ["Uᵀr = v", tuple(exact.v)],
    ].map(([label, value]) => `<div class="stage"><strong>${label}</strong><span class="mono small">${value}</span></div>`).join("");
    $("network-matrices").innerHTML = `<h4>Aₜ · 5 × 5</h4>${matrix(model.A)}<p class="mono">bₜ = ${tuple(model.b)}</p><h4>Uᵀ · 2 × 5</h4>${matrix(model.W)}<p class="mono">Center bias = ${tuple(model.offset)}</p>`;
    $("network-error").textContent = `Direct / compiled vertex difference: ${error.toExponential(2)}${exact.r.some((n, i) => n !== selected.r[i]) ? " · Boundary-sensitive ceiling disagreement; inspect the singular-state notice." : " · same integer label"}`;
    renderMLP(state, selected, model, exact);
  }

  function renderCounts(state) {
    // Data schema is intentionally small; exact source counts remain distinct
    // from the floating-point two-dimensional slice enumeration above.
    const rows = countData.counts;
    const rowK = row => row.k;
    const labelled = row => row.labelledTotal;
    const rotations = row => row.rotationTotal;
    const current = rows.find(row => rowK(row) === state.K);
    $("count-summary").innerHTML = `<span class="metric"><strong>${labelled(current).toLocaleString()}</strong> labelled tables at K=${state.K}</span><span class="metric"><strong>${rotations(current).toLocaleString()}</strong> translation / C₅ classes</span>`;
    $("counts-table").innerHTML = `<table><caption>Published exact results · constrained, generic phase domain</caption><thead><tr><th>K</th><th>Tiles / table</th><th>Labelled tables</th><th>Translation + C₅ classes</th></tr></thead><tbody>${rows.map(row =>
      `<tr class="${rowK(row) === state.K ? "is-active" : ""}"><th>${rowK(row)}</th><td>${(10 * (2 * rowK(row) + 1) ** 2).toLocaleString()}</td><td>${labelled(row).toLocaleString()}</td><td>${rotations(row).toLocaleString()}</td></tr>`).join("")}</tbody></table>`;
    $("counts-note").textContent = `Four supplied phases, derived γ₄, all five phases strictly in (0,1), and nonselected ceiling walls excluded. These count finite ordered center tables, not infinite tilings and not chambers in a fixed slice.${state.mode === "independent" ? " Your independent-phase input is outside this counting convention." : ""} Reflections are a separate quotient: K=0 has 80 classes when they too are identified.`;
  }

  function renderMLP(state, selected, model, exact) {
    const approx = approximateNetwork(model, state.gamma, state.epsilon);
    const error = Math.hypot(approx.v[0] - exact.v[0], approx.v[1] - exact.v[1]);
    const v = view(460, 290, 0.72, [0.2, 0.4]);
    let html = line([-0.5, 0], [0.9, 0], v, { stroke: "#9ba9ad" }) +
      line([0, -0.15], [0, 1.2], v, { stroke: "#9ba9ad" });
    html += line([-0.5, 0], [0, 0], v, { stroke: "#127e81", "stroke-width": 3 }) +
      line([0, 1], [0.9, 1], v, { stroke: "#127e81", "stroke-width": 3 });
    html += dot([0, 0], v, { r: 4, fill: "#127e81" }) + dot([0, 1], v, { r: 4, fill: "#fbfaf5", stroke: "#127e81", "stroke-width": 1.5 });
    const points = Array.from({ length: 161 }, (_, i) => {
      const x = -0.45 + i * 1.3 / 160;
      return v.screen([x, rampStep(x, state.epsilon)]).join(",");
    });
    html += `<polyline points="${points.join(" ")}" fill="none" stroke="#c05b35" stroke-width="2.5"/>`;
    html += text([state.epsilon, -0.08], "ε", v) + text([0.75, 0.13], "t", v) + text([-0.06, 1.13], "h(t)", v);
    setSvg("ramp-svg", html);
    const tv = view(460, 290, 1.65, selected.c);
    let tileHtml = rhombusMarkup(selected, tv);
    const shift = [approx.v[0] - selected.v[0], approx.v[1] - selected.v[1]];
    const pointsApprox = selected.vertices.map(p => tv.screen([p[0] + shift[0], p[1] + shift[1]]).join(","));
    tileHtml += `<polygon points="${pointsApprox.join(" ")}" fill="#c05b3518" stroke="#c05b35" stroke-width="2.5" stroke-dasharray="6 4"/>`;
    setSvg("approx-svg", tileHtml);
    $("mlp-readout").textContent = `ε = ${fmt(state.epsilon, 4)} · approximate r = ${tuple(approx.r)} · vertex error = ${error.toExponential(3)}. Two affine maps; hidden ReLUs implement the finite threshold ramps.`;
  }

  function enqueue() {
    if (pending) return;
    pending = true;
    request(() => { pending = false; render(); });
  }
  const unsubscribe = store.subscribe(enqueue);
  render();
  return {
    store, render,
    destroy() { unsubscribe(); cleanups.forEach(fn => fn()); },
    getCorrespondences: () => correspondenceRecords(liveTiles),
  };
}
