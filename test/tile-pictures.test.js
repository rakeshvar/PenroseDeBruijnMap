import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { JSDOM } from "jsdom";
import { DEFAULT_GAMMA, tile } from "../src/geometry.js";
import { patchMarkup, view } from "../src/render.js";

test("the extracted tile pictures preserve both shapes and match the tiling's colors and midpoint arcs", async () => {
  const edgeLengths = [];
  for (const [type, acuteAngle] of [["thick", 72], ["thin", 36]]) {
    const source = await readFile(new URL(`../public/images/${type}-rhombus.svg`, import.meta.url), "utf8");
    const dom = new JSDOM(source, { contentType: "image/svg+xml" });
    const svg = dom.window.document.documentElement;
    assert.match(svg.querySelector("desc").textContent, /PenroseSeem\/images\/ten_rhombii\.svg/);
    assert.deepEqual(svg.getAttribute("viewBox").split(" ").slice(2).map(Number), [320, 280]);
    assert.equal(svg.querySelectorAll("path").length, 3);
    const path = svg.querySelector(`path[data-tile-shape="${type}"]`);
    const sample = tile(DEFAULT_GAMMA, { a: 0, b: type === "thick" ? 1 : 2, ka: 0, kb: 0 });
    const reference = new JSDOM(`<svg xmlns="http://www.w3.org/2000/svg">${patchMarkup([sample], { id: "" },
      { aArcs: true, cArcs: true }, view(320, 280, 2), { dark: true, arcs: true })}</svg>`, { contentType: "image/svg+xml" });
    const referenceTile = reference.window.document.querySelector("polygon");
    assert.equal(path.getAttribute("fill"), referenceTile.getAttribute("fill"));
    assert.equal(path.getAttribute("stroke"), referenceTile.getAttribute("stroke"));
    const coordinates = path.getAttribute("d").match(/-?\d*\.?\d+/g).map(Number);
    assert.equal(coordinates.length, 8);
    const points = Array.from({ length: 4 }, (_, n) => coordinates.slice(n * 2, n * 2 + 2));
    const angles = [];
    for (let n = 0; n < 4; n++) {
      const previous = points[(n + 3) % 4].map((value, axis) => value - points[n][axis]);
      const next = points[(n + 1) % 4].map((value, axis) => value - points[n][axis]);
      const a = Math.hypot(...previous), b = Math.hypot(...next);
      edgeLengths.push(b);
      angles.push(Math.acos((previous[0] * next[0] + previous[1] * next[1]) / (a * b)) * 180 / Math.PI);
    }
    assert.ok(Math.abs(Math.min(...angles) - acuteAngle) < 0.002);
    assert.ok(Math.abs(Math.max(...angles) - (180 - acuteAngle)) < 0.002);
    for (const [index, family] of ["A", "C"].entries()) {
      const arc = svg.querySelector(`path[data-arc="${family}"]`);
      assert.equal(arc.getAttribute("fill"), "none");
      assert.equal(arc.getAttribute("stroke"), reference.window.document.querySelectorAll("path")[index].getAttribute("stroke"));
      const values = arc.getAttribute("d").match(/-?\d*\.?\d+/g).map(Number);
      assert.equal(values.length, 9);
      const centerIndex = index * 2, center = points[centerIndex];
      const ends = [values.slice(0, 2), values.slice(7, 9)];
      const midpoints = [-1, 1].map(offset => points[(centerIndex + offset + 4) % 4].map((value, axis) => (value + center[axis]) / 2));
      for (const end of ends) assert.ok(midpoints.some(point => Math.hypot(point[0] - end[0], point[1] - end[1]) < 0.002));
      assert.ok(Math.abs(values[2] - edgeLengths.at(-1) / 2) < 0.002);
      assert.equal(values[2], values[3]);
      assert.equal(values[5], 0, "use the shorter arc inside the rhombus");
      const start = Math.atan2(ends[0][1] - center[1], ends[0][0] - center[0]);
      const finish = Math.atan2(ends[1][1] - center[1], ends[1][0] - center[0]);
      let sweep = finish - start;
      if (sweep > Math.PI) sweep -= 2 * Math.PI;
      if (sweep < -Math.PI) sweep += 2 * Math.PI;
      assert.equal(values[6], sweep >= 0 ? 1 : 0);
    }
    reference.window.close();
    dom.window.close();
  }
  assert.ok(Math.max(...edgeLengths) - Math.min(...edgeLengths) < 0.001);
});
