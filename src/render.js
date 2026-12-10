import {
  FAMILY_COLORS, add, scale, square, stripPolygon, regionPolygon, neighboringLabels, directions,
} from "./geometry.js";

export const fmt = (n, digits = 3) => (Math.abs(n) < 10 ** -digits / 2 ? 0 : n).toFixed(digits);
export const tuple = values => `(${values.map(v => Number.isInteger(v) ? v : fmt(v)).join(", ")})`;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const family = (n, content = `u${n}`) => `<span style="color:${FAMILY_COLORS[n]}">${content}</span>`;

export function view(width, height, radius, center = [0, 0], offset = [0, 0]) {
  const factor = Math.min(width, height) / (radius * 2);
  return {
    width, height, radius, center, factor, offset,
    screen: p => [offset[0] + width / 2 + (p[0] - center[0]) * factor,
      offset[1] + height / 2 - (p[1] - center[1]) * factor],
    world: p => [center[0] + (p[0] - offset[0] - width / 2) / factor,
      center[1] - (p[1] - offset[1] - height / 2) / factor],
  };
}

function attrs(properties) {
  return Object.entries(properties).map(([k, v]) => `${k}="${esc(v)}"`).join(" ");
}
export const polygon = (points, v, properties = {}) =>
  `<polygon points="${points.map(p => v.screen(p).join(",")).join(" ")}" ${attrs(properties)}/>`;
export function line(a, b, v, properties = {}) {
  const [x1, y1] = v.screen(a), [x2, y2] = v.screen(b);
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" ${attrs(properties)}/>`;
}
export function dot(point, v, properties = {}) {
  const [cx, cy] = v.screen(point);
  return `<circle cx="${cx}" cy="${cy}" ${attrs({ r: 3, ...properties })}/>`;
}
export function text(point, value, v, properties = {}) {
  const [x, y] = v.screen(point);
  return `<text x="${x}" y="${y}" ${attrs({ fill: "currentColor", "font-size": 12, ...properties })}>${esc(value)}</text>`;
}

export function axes(v, color = "#c8d1d0") {
  const [x, y] = v.center, r = v.radius;
  return line([x - r * 2, 0], [x + r * 2, 0], v, { stroke: color, "stroke-width": 0.6 }) +
    line([0, y - r], [0, y + r], v, { stroke: color, "stroke-width": 0.6 });
}

/** Fixed reference: unit normals and their γ=0, k=0 perpendicular lines. */
export function directionsMarkup(v) {
  const U = directions();
  const origin = v.screen([0, 0]);
  let html = `<defs>${FAMILY_COLORS.map((color, n) =>
    `<marker id="direction-arrow-${n}" viewBox="0 0 6 6" markerWidth="6" markerHeight="6" refX="5.25" refY="3" orient="auto" markerUnits="userSpaceOnUse"><path d="M0.75,0.75 L5.25,3 L0.75,5.25" fill="none" stroke="${color}" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"/></marker>`).join("")}</defs>`;
  html += `<circle cx="${origin[0]}" cy="${origin[1]}" r="${v.factor}" fill="none" stroke="#c6cec8" stroke-dasharray="4 5"/>`;
  for (let n = 0; n < 5; n++) {
    const tangent = scale([-U[n][1], U[n][0]], v.radius * 4);
    html += line(scale(tangent, -1), tangent, v, {
      stroke: FAMILY_COLORS[n], "stroke-width": 1.4, opacity: 0.5,
      "data-reference-family": n, "data-k": 0, "data-gamma": 0,
    });
  }
  for (let n = 0; n < 5; n++) {
    html += line([0, 0], U[n], v, {
      stroke: FAMILY_COLORS[n], "stroke-width": 1.4, "stroke-linecap": "round",
      "marker-end": `url(#direction-arrow-${n})`, "data-normal": n,
    });
    html += text(scale(U[n], 1.18), `u${n}`, v, {
      fill: FAMILY_COLORS[n], "font-weight": 700, dy: 4, "text-anchor": "middle",
    });
  }
  html += `<circle cx="${origin[0]}" cy="${origin[1]}" r="3" fill="#182b36"/>`;
  html += text([0, 0], "0", v, { dx: 8, dy: 15 });
  return html;
}

export function gridMarkup(state, selected, v, { crossings = null, normals = false, lines = true } = {}) {
  let html = axes(v);
  if (lines) for (let n = 0; n < 5; n++) for (let k = -state.K; k <= state.K; k++) {
    const u = selected.U[n], center = scale(u, k - state.gamma[n]);
    const tangent = scale([-u[1], u[0]], v.radius * 5);
    const isSelected = (n === selected.a && k === selected.ka) || (n === selected.b && k === selected.kb);
    html += line(add(center, tangent), add(center, scale(tangent, -1)), v, {
      stroke: FAMILY_COLORS[n], "stroke-width": isSelected ? 2.4 : 0.8, opacity: isSelected ? 1 : 0.38,
      "data-grid-family": n, "data-k": k, "data-gamma": state.gamma[n],
    });
  }
  if (normals) for (let n = 0; n < 5; n++) {
    const endpoint = scale(selected.U[n], v.radius * 0.38);
    html += line([0, 0], endpoint, v, { stroke: FAMILY_COLORS[n], "stroke-width": 2.3 });
    html += dot(endpoint, v, { fill: FAMILY_COLORS[n], r: 3 });
    html += text(scale(endpoint, 1.18), `u${n}`, v, { fill: FAMILY_COLORS[n], "font-weight": 700 });
  }
  if (crossings) for (const t of crossings) {
    html += dot(t.p, v, {
      r: t.id === selected.id ? 4.5 : 2.2, fill: t.id === selected.id ? "#e5a944" : "#334d58",
      opacity: t.id === selected.id ? 1 : 0.56, "data-id": t.id,
    });
  }
  html += dot(selected.p, v, { r: 7, fill: "none", stroke: "#162c39", "stroke-width": 1.5 });
  html += dot(selected.p, v, { r: 3.4, fill: "#d68b2d", "data-id": selected.id });
  html += text(selected.p, "p", v, { dx: 11, dy: -10, "font-weight": 700, "paint-order": "stroke", stroke: "#fbfaf5", "stroke-width": 3 });
  return html;
}

export function arcMarkup(arc, v, width = 2) {
  const c = v.screen(arc.center), a = v.screen(arc.first), b = v.screen(arc.second);
  const start = Math.atan2(a[1] - c[1], a[0] - c[0]);
  const end = Math.atan2(b[1] - c[1], b[0] - c[0]);
  let delta = end - start;
  if (delta > Math.PI) delta -= 2 * Math.PI;
  if (delta < -Math.PI) delta += 2 * Math.PI;
  return `<path d="M${a} A${arc.radius * v.factor},${arc.radius * v.factor} 0 0 ${delta >= 0 ? 1 : 0} ${b}" fill="none" stroke="${arc.family === "A" ? "#00b4d8" : "#ffb703"}" stroke-width="${width}" stroke-linecap="round" pointer-events="none"/>`;
}

export function patchMarkup(tiles, selected, state, v, { dark = false, arcs = false, vertices = false } = {}) {
  let html = "";
  const drawingOrder = [...tiles.filter(t => t.id !== selected.id), ...tiles.filter(t => t.id === selected.id)];
  for (const t of drawingOrder) {
    const active = t.id === selected.id;
    html += polygon(t.vertices, v, {
      fill: active ? (dark ? "#e8c277" : "#f6d692") : (t.type === "thick" ? (dark ? "#703dac" : "#b9d9d4") : (dark ? "#b78adc" : "#e4cbb6")),
      stroke: active ? (dark ? "#fff6d6" : "#8a501b") : (dark ? "#c7aadf" : "#6f8f94"),
      "stroke-width": active ? 2 : 0.65, "stroke-linejoin": "round", "data-id": t.id,
    });
    if (arcs) for (const arc of t.arcs) {
      if (arc.family === "A" ? state.aArcs : state.cArcs) html += arcMarkup(arc, v, Math.max(0.9, Math.min(1.7, v.factor / 7)));
    }
  }
  if (vertices) html += dot(selected.v, v, { fill: dark ? "#fff1bd" : "#9c591b", r: 4.5 });
  return html;
}

export function regionMarkup(state, selected, v) {
  const box = square(v.center, v.radius * 3);
  const labels = [];
  let html = "";
  for (let n = 0; n < 5; n++) {
    const focused = state.strip === -1 || state.strip === n;
    html += polygon(stripPolygon(n, selected.r, state.gamma, box, selected.U), v, {
      fill: FAMILY_COLORS[n], "fill-opacity": focused ? 0.15 : 0.025, stroke: "none",
    });
    for (const [k, closed] of [[selected.r[n] - 1, false], [selected.r[n], true]]) {
      const center = scale(selected.U[n], k - state.gamma[n]);
      const tangent = scale([-selected.U[n][1], selected.U[n][0]], v.radius * 5);
      html += line(add(center, tangent), add(center, scale(tangent, -1)), v, {
        stroke: FAMILY_COLORS[n], "stroke-width": focused ? 1.8 : 0.65,
        "stroke-dasharray": closed ? "none" : "5 4", opacity: focused ? 0.85 : 0.22,
        "data-strip-family": n, "data-k": k, "data-boundary": closed ? "upper" : "lower",
      });
      labels.push({ n, k, closed, focused });
    }
  }
  html += polygon(regionPolygon(selected.r, state.gamma, box, selected.U), v, {
    fill: "#fcdf87", "fill-opacity": 0.65, stroke: "#665222", "stroke-width": 2.2,
  });
  const occupied = [];
  for (const { n, k, closed, focused } of labels) {
    const u = selected.U[n], label = `k${"₀₁₂₃₄"[n]} = ${k}`;
    // Anchor on the actual boundary, near the viewport edge in its tangent direction.
    const distance = k - state.gamma[n] - (u[0] * v.center[0] + u[1] * v.center[1]);
    const origin = v.screen(add(v.center, scale(u, distance)));
    const direction = [-u[1], -u[0]], halfWidth = label.length * 4 + 3;
    const limits = direction.map((d, axis) => Math.abs(d) < 1e-12 ? Infinity :
      ((d > 0 ? [v.width - halfWidth - 10, v.height - 18][axis] : [halfWidth + 10, 18][axis]) - origin[axis]) / d);
    const edge = Math.min(...limits);
    let position, bounds;
    for (let inset = 0; inset <= 120; inset += 24) {
      position = origin.map((value, axis) => value + direction[axis] * Math.max(0, edge - inset));
      bounds = [position[0] - halfWidth, position[1] - 10, position[0] + halfWidth, position[1] + 10];
      if (!occupied.some(b => bounds[0] < b[2] && bounds[2] > b[0] && bounds[1] < b[3] && bounds[3] > b[1])) break;
    }
    occupied.push(bounds);
    html += text(v.world(position), label, v, {
      fill: FAMILY_COLORS[n], "font-size": 13, "font-weight": 700,
      "text-anchor": "middle", "dominant-baseline": "middle",
      "paint-order": "stroke", stroke: "#fbfaf5", "stroke-width": 4, "stroke-linejoin": "round",
      opacity: focused ? 1 : 0.6, "pointer-events": "none",
      "data-strip-label": n, "data-k": k, "data-boundary": closed ? "upper" : "lower",
      "aria-label": `Family ${n}, line index ${k}, ${closed ? "included upper" : "excluded lower"} boundary`,
    });
  }
  html += dot(selected.p, v, { r: 5, fill: "#172e39", stroke: "#fff8de", "stroke-width": 2 });
  html += text(selected.p, "p", v, { dx: 10, dy: -10, "font-weight": 700 });
  return html;
}

export const OVERLAY_DUAL_SCALE = 2 / 5;

/** Zoom 2× into the full-patch fit, keeping the shared origin fixed. */
export function correspondenceOverlayView(tiles, width = 900, height = 520) {
  const extent = [1, 1], padding = 36;
  for (const tile of tiles) {
    for (const point of [tile.p, ...tile.vertices.map(point => scale(point, OVERLAY_DUAL_SCALE))]) {
      for (let axis = 0; axis < 2; axis++) extent[axis] = Math.max(extent[axis], Math.abs(point[axis]));
    }
  }
  const factor = 2 * Math.min((width - padding * 2) / (extent[0] * 2), (height - padding * 2) / (extent[1] * 2));
  return view(width, height, Math.min(width, height) / (factor * 2));
}

/** Compare unscaled p with (2/5)v; the displayed tiling uses that same dual scale. */
export function correspondenceOverlayMarkup(tiles, selected, v) {
  const dual = point => scale(point, OVERLAY_DUAL_SCALE);
  const ordered = [...tiles.filter(tile => tile.id !== selected.id),
    ...tiles.filter(tile => tile.id === selected.id)];
  let html = axes(v);
  for (const tile of ordered) {
    const active = tile.id === selected.id;
    html += polygon(tile.vertices.map(dual), v, {
      fill: active ? "#f6d692" : tile.type === "thick" ? "#b9d9d4" : "#e4cbb6",
      "fill-opacity": active ? 0.85 : 0.3,
      stroke: active ? "#8a501b" : "#6f8f94", "stroke-opacity": active ? 1 : 0.5,
      "stroke-width": active ? 2.5 : 0.65, "stroke-linejoin": "round",
      "data-overlay-tile": tile.id, "data-id": tile.id, "data-selected": active,
    });
  }
  for (const record of ordered) {
    const active = record.id === selected.id;
    html += line(record.p, dual(record.v), v, {
      stroke: active ? "#bd7d2a" : "#77939c", "stroke-width": active ? 3 : 0.7,
      opacity: active ? 1 : 0.16, "pointer-events": "none",
      "data-connector": record.id, "data-selected": active,
    });
  }
  for (const record of ordered) {
    const active = record.id === selected.id;
    html += dot(record.p, v, {
      r: active ? 5 : 2.2, fill: "#226e69", opacity: active ? 1 : 0.5,
      stroke: active ? "#fffef9" : "none", "stroke-width": 1.5,
      "data-id": record.id, "data-endpoint": "p",
    });
    html += dot(dual(record.v), v, {
      r: active ? 3 : 1.6, fill: "#a64e2e", stroke: "none", opacity: active ? 1 : 0.5,
      "data-id": record.id, "data-endpoint": "v",
    });
  }
  for (const [field, dx, dy, color] of [["p", -12, -12, "#226e69"], ["v", 12, 17, "#a64e2e"]]) {
    const point = field === "p" ? selected.p : dual(selected.v);
    if (field === "p") html += dot(point, v, {
      r: 8, fill: "none", stroke: color, "stroke-width": 1.5,
      "pointer-events": "none", "data-selection-ring": "p",
    });
    html += text(point, field === "p" ? "p" : "v′", v, {
      dx, dy, fill: color, "font-size": 14, "font-weight": 700,
      "text-anchor": field === "p" ? "end" : "start", "pointer-events": "none",
      "paint-order": "stroke", stroke: "#fffef9", "stroke-width": 3,
    });
  }
  return html;
}

export function rhombusMarkup(selected, v, { arcs = false, state = {} } = {}) {
  let html = polygon(selected.vertices, v, { fill: "#e8d1a7", stroke: "#87643f", "stroke-width": 2 });
  const labels = ["v = Uᵀr", "v + uₐ", "v + uₐ + uᵦ", "v + uᵦ"];
  selected.vertices.forEach((point, i) => {
    html += dot(point, v, { r: 4, fill: i === 0 ? "#a55421" : "#215b60" });
    const vx = point[0] - selected.c[0], vy = point[1] - selected.c[1];
    html += text(point, labels[i], v, { dx: vx < 0 ? -9 : 9, dy: vy < 0 ? 19 : -12,
      "text-anchor": vx < 0 ? "end" : "start", "font-size": 11 });
  });
  html += dot(selected.c, v, { r: 2.8, fill: "#756453" }) + text(selected.c, "c", v, { dx: 7, dy: 5 });
  html += line(selected.v, selected.vertices[1], v, { stroke: FAMILY_COLORS[selected.a], "stroke-width": 4 });
  html += line(selected.v, selected.vertices[3], v, { stroke: FAMILY_COLORS[selected.b], "stroke-width": 4 });
  if (arcs) for (const arc of selected.arcs) if (arc.family === "A" ? state.aArcs : state.cArcs) {
    html += arcMarkup(arc, v, 4);
    html += text(arc.center, arc.family, v, { dx: 0, dy: 32, "text-anchor": "middle",
      fill: arc.family === "A" ? "#007f99" : "#b07c00", "font-weight": 700 });
  }
  return html;
}

export function vectorTable(selected) {
  return `<table class="vector-table"><caption>Five coordinates for the intersection of interest</caption>
    <thead><tr><th>Family</th><th>zₙ</th><th>rₙ = ⌈zₙ⌉</th><th>Selected strip</th></tr></thead>
    <tbody>${selected.z.map((z, n) => `<tr class="${n === selected.a || n === selected.b ? "is-active" : ""}">
      <th>${family(n, `n = ${n}`)}</th><td class="mono">${n === selected.a || n === selected.b ? z : fmt(z, 5)}${n === selected.a || n === selected.b ? " *" : ""}</td>
      <td class="mono">${selected.r[n]}</td><td class="mono">${selected.r[n] - 1} &lt; z${n} ≤ ${selected.r[n]}</td>
    </tr>`).join("")}</tbody></table><p class="small muted">* Fixed integer by the selected line equation. Other coordinates are evaluated in binary64.</p>`;
}

export function adjacentRegionTable(selected) {
  return `<div class="readout"><span class="small">Four adjacent region labels, in vertex order</span>
    ${neighboringLabels(selected).map((r, i) => `<div class="mono">V${i}: ${tuple(r)}</div>`).join("")}</div>`;
}
