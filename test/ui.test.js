import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { JSDOM } from "jsdom";
import renderMathInElement from "katex/contrib/auto-render";
import { mountApp } from "../src/ui.js";
import { createStore } from "../src/state.js";
import { tile, patch, parseTileId, DEFAULT_GAMMA, FAMILY_COLORS } from "../src/geometry.js";
import { view, correspondenceOverlayView } from "../src/render.js";

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const widgets = ["hero", "directions", "families", "crossings", "lift", "regions", "correspondence", "correspondence-overlay", "rhombus", "chambers", "truncation", "counts", "parity", "network", "mlp"];
const contentsLabel = link => {
  const label = link.cloneNode(true);
  label.querySelector("span").remove();
  return label.textContent.trim();
};

function setup({ K = 0, canvas = false } = {}) {
  const dom = new JSDOM(html, { pretendToBeVisual: true, url: "http://localhost/PenroseDeBruijnMap/" });
  const { window } = dom, { document } = window;
  const errors = [];
  window.addEventListener("error", event => errors.push(event.error));
  let drawCalls = 0;
  if (canvas) window.HTMLCanvasElement.prototype.getContext = function () {
    return {
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData() { drawCalls++; }, clearRect() {}, fillRect() {}, drawImage() { drawCalls++; },
      beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, strokeRect() {},
      arc() {}, fill() {}, fillText() {},
    };
  };
  const app = mountApp(document, { store: createStore({ K }), renderCanvases: canvas, schedule: fn => fn() });
  const $ = id => document.getElementById(id);
  const event = (id, type, value) => {
    const el = $(id);
    if (value !== undefined) el.value = value;
    el.dispatchEvent(new window.Event(type, { bubbles: true }));
    assert.deepEqual(errors, [], "event handler should not throw");
  };
  const clickTile = (svgId, id) => {
    const el = $(svgId).querySelector(`[data-id="${id}"]`);
    assert.ok(el, `Missing ${id} in ${svgId}`);
    el.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert.deepEqual(errors, []);
  };
  return { dom, window, document, app, $, event, clickTile, errors, drawCalls: () => drawCalls,
    close() { app.destroy(); window.close(); } };
}

test("the article and contents share an introduction and four supersections with numbered subordinate headings", () => {
  const dom = new JSDOM(html), doc = dom.window.document;
  const parts = [
    ["intro", "0", "Infinite Chaotic Tiling", []],
    ["construction", "1", "The Construction", [
      ["lines", "Five Families"], ["intersections", "Intersection Points"], ["lift", "Up to 5D"],
      ["regions", "Address as a 5D chamber"], ["vertex", "Back to 2D"], ["tile", "From vertex to tile"],
    ]],
    ["complexity", "2", "The Complexity", [
      ["chambers", "Piece-wise constant"], ["finite", "A finite window"],
      ["unique", "Finitely many distinct outputs for a given K"],
    ]],
    ["learning", "3", "The Learning", [["network", "An exact network"], ["mlp", "An MLP"]]],
    ["appendices", "A", "Appendices", [
      ["arcs", "Ammann Arcs via Parity"], ["phase-redundancy", "Five phases, four inputs"],
      ["counting-map", "Why a four-phase counting problem has a two-dimensional map"],
      ["scaling", "A note on scale"], ["glossary", "Pocket glossary"], ["references", "References"],
    ]],
  ];
  const appendixHeadings = {
    scaling: "A note on scale: why co-ordinates grow like \\(K\\)",
    glossary: "A pocket glossary", references: "References and provenance",
  };
  assert.deepEqual([...doc.querySelectorAll("article > section")].map(s => s.id), parts.map(([id]) => id));
  const partLinks = [...doc.querySelectorAll(".contents-parts > .contents-part > .contents-part-link")];
  assert.deepEqual(partLinks.map(link => link.hash.slice(1)), parts.map(([id]) => id));
  for (const [index, [id, number, title, children]] of parts.entries()) {
    const part = doc.getElementById(id), link = partLinks[index];
    assert.ok(part.classList.contains("article-part"));
    assert.equal(part.dataset.part, number);
    assert.equal(part.firstElementChild.classList.contains("part-heading"), true);
    assert.equal(part.querySelector(":scope > header > .part-number").textContent, number);
    const heading = part.querySelector(":scope > header > h2");
    assert.equal(heading.textContent, title);
    assert.equal(part.getAttribute("aria-labelledby"), heading.id);
    assert.equal(contentsLabel(link), title);
    assert.equal(link.querySelector("span").textContent, number);
    const sections = [...part.querySelectorAll(":scope > .article-section")];
    const links = [...link.parentElement.querySelectorAll(":scope > ol > li > a")];
    assert.deepEqual(sections.map(section => section.id), children.map(([childId]) => childId));
    assert.deepEqual(links.map(child => child.hash.slice(1)), children.map(([childId]) => childId));
    for (const [childIndex, [childId, childTitle]] of children.entries()) {
      const section = sections[childIndex], childLink = links[childIndex], step = `${number}.${childIndex + 1}`;
      assert.equal(section.dataset.step, step);
      assert.equal(section.firstElementChild.className, "section-number");
      assert.equal(section.firstElementChild.textContent, step);
      const subheading = section.firstElementChild.nextElementSibling;
      assert.equal(subheading.tagName, "H3");
      assert.equal(subheading.textContent, appendixHeadings[childId] || childTitle);
      assert.equal(section.getAttribute("aria-labelledby"), subheading.id);
      assert.equal(contentsLabel(childLink), childTitle);
      assert.equal(childLink.querySelector("span").textContent, step);
      assert.equal(section.querySelectorAll(".section-number").length, 1);
    }
  }
  assert.equal(doc.querySelector("#intro > .section-number"), null, "the introduction is its own supersection");
  assert.equal(doc.querySelector("#shared-settings-title").tagName, "H4");
  assert.equal(doc.querySelector("#shared-settings .section-number"), null, "settings do not add a numbered subsection");
  assert.equal(doc.querySelectorAll("#phase-redundancy > h4").length, 3);
  assert.equal(doc.querySelectorAll(".article-section h2").length, 0, "subsections do not use supersection-level headings");
  assert.equal(doc.querySelector("#appendices").previousElementSibling.id, "learning");
  const appendices = doc.querySelector("#arcs").previousElementSibling;
  assert.ok(appendices.classList.contains("appendices-heading"));
  assert.equal(appendices.querySelector("h2").textContent, "Appendices");
  assert.match(appendices.querySelector("p").textContent, /Optional reading/);
  assert.equal(doc.querySelector("#arcs [data-widget]").dataset.widget, "parity");
  assert.equal(doc.querySelector("#arcs .figure-number").textContent, "Fig. A.1");
  for (const [id, figure] of [["network", "11"], ["mlp", "12"]]) {
    assert.equal(doc.querySelector(`#${id} .figure-number`).textContent, `Fig. ${figure}`);
  }
  assert.equal(doc.querySelector("#scaling-title").textContent, "A note on scale: why co-ordinates grow like \\(K\\)");
  assert.equal(contentsLabel(doc.querySelector('.contents-appendix a[href="#scaling"]')), "A note on scale");
  widgets.forEach(name => assert.equal(doc.querySelectorAll(`[data-widget="${name}"]`).length, 1));
  const ids = [...doc.querySelectorAll("[id]")].map(el => el.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const a of doc.querySelectorAll('a[href^="#"]')) assert.ok(doc.getElementById(a.hash.slice(1)), a.href);
  assert.ok(doc.querySelector("#vertex [data-widget=correspondence]"));
  const correspondenceWidgets = [...doc.querySelectorAll("#vertex [data-widget]")].map(el => el.dataset.widget);
  assert.deepEqual(correspondenceWidgets, ["correspondence", "correspondence-overlay"]);
  assert.ok(doc.querySelector("#tile [data-widget=rhombus]"));
  assert.ok(doc.querySelector("#regions [data-widget=regions]"));
  assert.ok(doc.querySelector("#network > p").textContent.includes("\\(t=(a,b,k_a,k_b)\\)"));
  const mlpIntro = doc.querySelector("#mlp > p");
  assert.ok(mlpIntro.textContent.includes("For a fixed finite patch (\\(|k|\\leq K\\)) and compact phase domain (\\(\\gamma\\in[0,1]^5\\))"));
  assert.ok(mlpIntro.textContent.endsWith("The exact scalar identity is"));
  assert.equal(mlpIntro.nextElementSibling.className, "equation");
  assert.ok(doc.querySelector("article").textContent.split(/\s+/).length > 3200, "a detailed article, not placeholder prose");
  dom.window.close();
});

test("the four-input appendix separates grid translation, integer relabelling, and the counting restriction", () => {
  const dom = new JSDOM(html), doc = dom.window.document;
  const section = doc.querySelector("#appendices > #phase-redundancy.appendix-section");
  assert.ok(section);
  assert.equal(section.dataset.step, "A.2");
  assert.equal(section.previousElementSibling.id, "arcs");
  assert.equal(section.nextElementSibling.id, "counting-map");
  assert.equal(section.querySelector("h3").textContent, "Five phases, four inputs");
  assert.equal(contentsLabel(doc.querySelector('.contents-appendix a[href="#phase-redundancy"]')), section.querySelector("h3").textContent);
  assert.ok(doc.querySelector('#counting-phases a[href="#phase-redundancy"]'));
  assert.equal(section.querySelectorAll(".equation").length, 4);
  assert.ok(section.textContent.includes("\\gamma'=\\gamma-Ud"));
  assert.ok(section.textContent.includes("\\widehat\\gamma_4=0"));
  assert.ok(section.textContent.includes("v'=U^T(r+m)=v+U^Tm"));
  assert.match(section.textContent, /four inputs are sufficient, not minimal/);
  assert.match(section.textContent, /finite window with fixed line indices/);
  assert.match(section.textContent, /Neither operation can turn an arbitrary total phase into an integer/);
  assert.ok(section.querySelector('a[href="#counting-map"]'));
  dom.window.close();
});

test("the two-dimensional counting derivation is a standalone appendix linked from the counts discussion", () => {
  const dom = new JSDOM(html), doc = dom.window.document;
  const section = doc.querySelector("#appendices > #counting-map.appendix-section");
  assert.ok(section);
  assert.equal(section.dataset.step, "A.3");
  assert.equal(section.previousElementSibling.id, "phase-redundancy");
  assert.equal(section.nextElementSibling.id, "scaling");
  const title = "Why a four-phase counting problem has a two-dimensional map";
  assert.equal(section.querySelector("h3").textContent, title);
  assert.equal(contentsLabel(doc.querySelector('.contents-appendix a[href="#counting-map"]')), title);
  assert.ok(doc.querySelector('#unique a[href="#counting-map"]'));
  assert.equal(doc.querySelector("#unique details.derivation"), null);
  assert.equal(section.querySelectorAll("p").length, 3);
  assert.equal(section.querySelector("details"), null);
  assert.ok(section.querySelector(".equation").textContent.includes("A_2=s-X-\\varphi Y"));
  assert.match(section.textContent, /removes two translation directions/);
  assert.ok(section.querySelector('a[href="#chambers"]'));
  assert.doesNotMatch(section.textContent, /widget above/);
  dom.window.close();
});

test("the counting section closes with a summary distinguishing dense jump walls from finite-patch stability", () => {
  const dom = new JSDOM(html), doc = dom.window.document;
  const note = doc.querySelector("#unique > aside#complexity-note.margin-note");
  assert.ok(note);
  assert.equal(note.previousElementSibling.tagName, "P");
  assert.ok(note.previousElementSibling.textContent.startsWith("Reflections are not identified."));
  assert.equal(doc.querySelector("#unique").lastElementChild, note);
  assert.equal(note.querySelector("strong").textContent, "A complexity dial.");
  assert.ok(note.textContent.includes("\\(\\gamma\\in[0,1]^5\\)"));
  assert.match(note.textContent, /finitely many ordered outputs.*piecewise constant/);
  assert.match(note.textContent, /countable, dense family of jump hyperplanes.*uncountably many phase points/);
  assert.match(note.textContent, /no open neighborhood.*entire infinite output is fixed/);
  assert.match(note.textContent, /fixed finite patch remains stable.*away from its own walls/);
  assert.match(note.textContent, /affine maps and a ceiling/);
  assert.doesNotMatch(note.textContent, /countably finite|discontinuous (?:at every|everywhere)/);
  dom.window.close();
});

test("the two tile types are introduced before the first figure and get a separate construction section", () => {
  const dom = new JSDOM(html), doc = dom.window.document;
  const intro = doc.querySelector("#intro-tile-types");
  const pictures = intro.nextElementSibling;
  assert.equal(pictures.id, "intro-tile-pictures");
  assert.equal(pictures.querySelectorAll("img").length, 2);
  for (const type of ["thick", "thin"]) {
    const picture = pictures.querySelector(`figure[data-tile-type="${type}"]`);
    assert.equal(picture.querySelector("img").getAttribute("src"), `/images/${type}-rhombus.svg`);
    assert.match(picture.querySelector("img").alt, new RegExp(`${type} Penrose rhombus`, "i"));
    assert.equal(picture.querySelector("figcaption").textContent.toLowerCase(), `${type} rhombus`);
  }
  assert.equal(pictures.nextElementSibling.querySelector("[data-widget]").dataset.widget, "hero");
  assert.match(intro.textContent, /thick rhombus/);
  assert.match(intro.textContent, /thin rhombus/);
  assert.match(intro.textContent, /72|108/);
  assert.match(intro.textContent, /36|144/);
  const section = doc.querySelector("#tile");
  assert.equal(section.previousElementSibling.id, "vertex");
  assert.equal(section.querySelector("h3").textContent, "From vertex to tile");
  assert.match(section.querySelector("p").textContent, /Apply.*to the four neighboring addresses/);
  assert.match(section.textContent, /thick.*smaller angle between.*u_a.*u_b.*2\\pi\/5.*otherwise.*thin/);
  assert.doesNotMatch(section.textContent, /D_\{ab\}|squared length|\\sqrt5|u_a-u_b/);
  const rows = [...doc.querySelectorAll("#tile-type-table tbody tr")];
  assert.equal(rows.length, 2);
  assert.equal(doc.querySelectorAll("#tile-type-table tr").length, 2);
  const expectedPairs = {
    thick: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 0]],
    thin: [[0, 2], [1, 3], [2, 4], [3, 0], [4, 1]],
  };
  const pairs = new Set();
  for (const row of rows) {
    const type = row.dataset.tileType;
    assert.match(row.querySelector('th[scope="row"]').textContent, new RegExp(`${type} tiles`, "i"));
    assert.equal(row.querySelector("img").getAttribute("src"), `/images/${type}-rhombus.svg`);
    const entries = [...row.querySelectorAll(".family-pair")];
    assert.deepEqual(entries.map(pair => [Number(pair.dataset.familyA), Number(pair.dataset.familyB)]), expectedPairs[type]);
    for (const pair of entries) {
      const a = Number(pair.dataset.familyA), b = Number(pair.dataset.familyB);
      assert.equal(pair.textContent, `(${a}, ${b})`);
      const [lo, hi] = [Math.min(a, b), Math.max(a, b)];
      pairs.add(`${lo}:${hi}`);
      assert.equal(tile(DEFAULT_GAMMA, { a: lo, b: hi, ka: 0, kb: 0 }).type, type);
    }
  }
  assert.equal(pairs.size, 10);
  dom.window.close();
});

test("the family-pair table highlights the same type as the shared selected tile", () => {
  const f = setup({ K: 1 });
  const checkActive = (a, b, type) => {
    const rows = f.document.querySelectorAll("#tile-type-table tbody tr.is-active");
    assert.equal(rows.length, 1);
    assert.equal(rows[0].dataset.tileType, type.toLowerCase());
    const pair = rows[0].querySelector(".family-pair.is-active");
    const first = Number(pair.dataset.familyA), second = Number(pair.dataset.familyB);
    assert.deepEqual([Math.min(first, second), Math.max(first, second)], [a, b]);
    assert.equal(pair.getAttribute("aria-current"), "true");
    assert.equal(f.document.querySelectorAll("#tile-type-table [aria-current]").length, 1);
  };
  checkActive(0, 1, "Thick");
  f.event("crossing-select", "change", "1:4:-1:1");
  checkActive(1, 4, "Thin");
  f.event("phase-2", "input", "0.61");
  f.event("global-K", "change", "0");
  checkActive(1, 4, "Thin");
  f.clickTile("hero-svg", "0:4:0:0");
  checkActive(0, 4, "Thick");
  assert.equal(f.document.querySelector("#tile-type-table .family-pair.is-active").textContent, "(4, 0)");
  for (let a = 0; a < 5; a++) for (let b = a + 1; b < 5; b++) {
    f.event("crossing-select", "change", `${a}:${b}:0:0`);
    checkActive(a, b, tile(DEFAULT_GAMMA, { a, b, ka: 0, kb: 0 }).type);
  }
  f.close();
});

test("the compact rhombus diagram keeps every family pair centered with all corner labels and addresses", () => {
  const f = setup();
  const svg = f.$("rhombus-svg");
  assert.equal(svg.getAttribute("viewBox"), "0 0 420 280");
  for (let a = 0; a < 5; a++) for (let b = a + 1; b < 5; b++) {
    f.event("crossing-select", "change", `${a}:${b}:0:0`);
    const points = svg.querySelector("polygon").getAttribute("points").split(" ").map(p => p.split(",").map(Number));
    assert.equal(points.length, 4);
    for (const [x, y] of points) assert.ok(x > 25 && x < 395 && y > 25 && y < 255, `${a},${b}: corners fit the compact view`);
    assert.equal(svg.querySelectorAll("text").length, 5);
    const center = [...svg.querySelectorAll("circle")].at(-1);
    assert.ok(Math.abs(Number(center.getAttribute("cx")) - 210) < 1e-8);
    assert.ok(Math.abs(Number(center.getAttribute("cy")) - 140) < 1e-8);
    for (let n = 0; n < 4; n++) assert.match(f.$("rhombus-readout").textContent, new RegExp(`V${n}:`));
  }
  f.close();
});

test("the opening uses the requested title and copy without the removed masthead and hero extras", () => {
  const dom = new JSDOM(html), doc = dom.window.document;
  assert.equal(doc.querySelector(".masthead"), null);
  assert.equal(doc.querySelector(".page-heading .eyebrow"), null);
  assert.equal(doc.title, "Interactive Penrose Debruijn Mapping");
  assert.equal(doc.querySelector("h1").textContent, "Interactive Penrose Debruijn Mapping.");
  assert.equal(doc.querySelector(".deck").textContent, "Five families of parallel lines, an infinite pattern of non-repeating tiles.");
  assert.equal(doc.querySelector("#intro .section-label"), null);
  assert.equal(doc.querySelector("#lines .section-label"), null);
  assert.equal(doc.querySelector("#lines-title").textContent, "Five Families");
  assert.doesNotMatch(doc.querySelector("#intro .lead").textContent, /nonzero|not a proof of|and then to ask/);
  assert.match(doc.querySelector("#intro .lead").textContent, /The aim of this article is to/);
  assert.match(doc.querySelector("#intro .hero-figure figcaption").textContent, /A finite indexed patch\./);
  const settings = doc.querySelector("#lines #shared-settings");
  assert.ok(settings);
  assert.match(settings.previousElementSibling.textContent, /phase.*slides that entire family/);
  assert.ok(settings.nextElementSibling.querySelector('[data-widget="families"]'));
  assert.ok(doc.querySelector(".shared-tools .control-dock #global-controls"), "floating selector stays in place");
  dom.window.close();
});

test("Ammann terminology is consistent across the article, controls, assets, and documentation", async () => {
  const files = ["index.html", "src/ui.js", "src/styles.css", "README.md", "NOTICE.md",
    "public/images/thick-rhombus.svg", "public/images/thin-rhombus.svg"];
  for (const file of files) {
    const source = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /ameth[y]st|matte[r]/i, file);
    if (!file.endsWith(".css")) assert.match(source, /Ammann arcs?/, file);
  }
  const f = setup();
  assert.equal(f.$("arcs-title").textContent, "Ammann Arcs via Parity");
  assert.match(f.document.querySelector('.contents a[href="#arcs"]').textContent, /Ammann arcs/i);
  for (const id of ["a-arcs", "c-arcs"]) assert.match(f.$(id).parentElement.textContent, /Ammann arcs/);
  for (const id of ["parity-tile-svg", "parity-patch-svg"]) assert.match(f.$(id).getAttribute("aria-label"), /Ammann arcs/);
  for (const img of f.document.querySelectorAll("#intro-tile-pictures img")) assert.match(img.alt, /Ammann arcs/);
  assert.match(f.$("parity-readout").textContent, /Ammann arc radius/);
  assert.doesNotMatch(f.document.documentElement.outerHTML, /ameth[y]st|matte[r]/i);
  f.close();
});

test("phase completion is a short counting sidenote with four explicit terms and no visible pre-headings", () => {
  const dom = new JSDOM(html), doc = dom.window.document;
  assert.equal(doc.querySelectorAll(".section-label").length, 0);
  assert.equal(doc.querySelector("#intersections").dataset.sectionLabel, "Choose one event");
  assert.equal(doc.querySelector("#intersections").dataset.step, "1.2");
  assert.doesNotMatch(doc.querySelector("#lines").textContent, /\\gamma_4=|The default mode constrains/);
  const note = doc.querySelector("#unique #counting-phases");
  assert.ok(note);
  assert.equal(note.previousElementSibling.id, "unique-title");
  assert.match(note.querySelector(".equation").textContent, /\\gamma_0\+\\gamma_1\+\\gamma_2\+\\gamma_3/);
  assert.doesNotMatch(doc.querySelector("#unique").textContent, /\\sum/);
  assert.match(note.textContent, /preserves their total modulo one/);
  assert.match(note.textContent, /separate redundancy/);
  const indexDefinition = doc.querySelector("#intersections > p");
  assert.equal(indexDefinition.querySelector("code").textContent, "index");
  assert.doesNotMatch(indexDefinition.textContent, /persistent name|its name will not/);
  dom.window.close();
});

test("the lift's numerical caveat is a separate indented note", () => {
  const dom = new JSDOM(html), doc = dom.window.document;
  const note = doc.querySelector("#lift > aside.margin-note.numerical-note");
  assert.ok(note);
  assert.match(note.previousElementSibling.textContent, /The line equations immediately imply/);
  assert.doesNotMatch(note.previousElementSibling.textContent, /These identities/);
  assert.ok(note.textContent.startsWith("These identities"));
  assert.match(note.textContent, /No tolerance changes the mathematical definition that follows\./);
  dom.window.close();
});

test("the square normal reference draws half-length unit arrows with delicate heads and perpendicular zero-phase lines", () => {
  const f = setup(), diagram = f.$("directions-svg"), v = view(640, 640, 640 / (2 * 60));
  assert.equal(diagram.getAttribute("viewBox"), "0 0 640 640");
  const figure = f.document.querySelector('[data-widget="directions"]').closest("figure");
  assert.match(figure.previousElementSibling.textContent, /u_n=/);
  assert.ok(figure.nextElementSibling.nextElementSibling.matches("#line-family-equation"));
  const referenceLines = [...diagram.querySelectorAll("line[data-reference-family]")];
  const normals = [...diagram.querySelectorAll("line[data-normal]")];
  assert.equal(referenceLines.length, 5);
  assert.equal(normals.length, 5);
  for (let n = 0; n < 5; n++) {
    const theta = 2 * Math.PI * n / 5, u = [Math.cos(theta), Math.sin(theta)];
    const normal = normals[n], reference = referenceLines[n];
    const screenStart = [Number(normal.getAttribute("x1")), Number(normal.getAttribute("y1"))];
    const screenEnd = [Number(normal.getAttribute("x2")), Number(normal.getAttribute("y2"))];
    const start = v.world(screenStart), end = v.world(screenEnd);
    assert.ok(Math.hypot(...start) < 1e-12);
    assert.ok(Math.hypot(end[0] - u[0], end[1] - u[1]) < 1e-12);
    const originalArrowLength = view(640, 360, 1.5).factor;
    assert.ok(Math.abs(Math.hypot(screenEnd[0] - screenStart[0], screenEnd[1] - screenStart[1]) - originalArrowLength / 2) < 1e-10);
    assert.equal(normal.getAttribute("stroke-width"), "1.4");
    const marker = diagram.querySelector(`#direction-arrow-${n}`);
    assert.equal(marker.getAttribute("markerUnits"), "userSpaceOnUse");
    assert.equal(marker.getAttribute("markerWidth"), "6");
    assert.equal(marker.getAttribute("markerHeight"), "6");
    assert.equal(marker.querySelector("path").getAttribute("fill"), "none");
    assert.equal(marker.querySelector("path").getAttribute("stroke"), FAMILY_COLORS[n]);
    assert.equal(marker.querySelector("path").getAttribute("stroke-width"), "1.1");
    assert.equal(reference.dataset.k, "0");
    assert.equal(reference.dataset.gamma, "0");
    for (const suffix of ["1", "2"]) {
      const point = v.world([Number(reference.getAttribute(`x${suffix}`)), Number(reference.getAttribute(`y${suffix}`))]);
      assert.ok(Math.abs(point[0] * u[0] + point[1] * u[1]) < 1e-12);
    }
    const label = [...diagram.querySelectorAll("text")].find(el => el.textContent === `u${n}`);
    assert.equal(label.getAttribute("fill"), FAMILY_COLORS[n]);
  }
  const fixedMarkup = diagram.innerHTML;
  f.event("inline-phase-0", "input", "0.29");
  assert.equal(diagram.innerHTML, fixedMarkup, "the zero-phase reference is not the shifted live grid");
  assert.equal(f.$("families-svg").querySelectorAll('text[data-normal], line[data-normal]').length, 0);
  f.close();
});

test("the live overview draws eleven lines per family and uses exact pi-based angle labels", () => {
  const f = setup();
  const checkLines = () => {
    const lines = [...f.$("families-svg").querySelectorAll("line[data-grid-family]")];
    assert.equal(lines.length, 55);
    for (let n = 0; n < 5; n++) {
      assert.deepEqual(lines.filter(line => Number(line.dataset.gridFamily) === n).map(line => Number(line.dataset.k)),
        [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5]);
    }
  };
  checkLines();
  for (const id of ["direction-legend", "family-legend"]) {
    assert.doesNotMatch(f.$(id).textContent, /°|degrees?/);
    for (const angle of ["2π/5", "4π/5", "6π/5", "8π/5"]) assert.ok(f.$(id).textContent.includes(angle));
  }
  const originalX = f.$("families-svg").querySelector('line[data-grid-family="0"]').getAttribute("x1");
  f.event("inline-phase-0", "input", "0.29");
  assert.notEqual(f.$("families-svg").querySelector('line[data-grid-family="0"]').getAttribute("x1"), originalX);
  f.event("global-K", "change", "1");
  checkLines();
  assert.deepEqual(f.errors, []);
  f.close();
});

test("the crossing diagram uses a 2x zoom and hit testing follows the zoomed coordinates", () => {
  const f = setup({ K: 2 }), svg = f.$("crossings-svg");
  svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: 640, height: 420 });
  const checkZoom = K => {
    const record = tile(f.app.store.getState().gamma, { a: 0, b: 1, ka: 0, kb: 0 });
    const originalView = view(640, 420, 3.5 * K + 4);
    const original = originalView.screen(record.p);
    const point = svg.querySelector('circle[data-id="0:1:0:0"]');
    assert.ok(Math.abs(Number(point.getAttribute("cx")) - (320 + 2 * (original[0] - 320))) < 1e-10);
    assert.ok(Math.abs(Number(point.getAttribute("cy")) - (210 + 2 * (original[1] - 210))) < 1e-10);
  };
  checkZoom(2);
  const target = svg.querySelector('circle[data-id="0:1:0:1"]');
  svg.dispatchEvent(new f.window.MouseEvent("click", {
    bubbles: true, clientX: Number(target.getAttribute("cx")), clientY: Number(target.getAttribute("cy")),
  }));
  assert.equal(f.app.store.getState().selectedId, "0:1:0:1");
  f.event("global-K", "change", "0");
  checkZoom(0);
  assert.deepEqual(f.errors, []);
  f.close();
});

test("all static equations typeset without KaTeX errors", () => {
  const dom = new JSDOM(html);
  const previous = { document: globalThis.document, Node: globalThis.Node };
  globalThis.document = dom.window.document;
  globalThis.Node = dom.window.Node;
  try {
    renderMathInElement(dom.window.document.body, {
      delimiters: [{ left: "$$", right: "$$", display: true }, { left: "\\(", right: "\\)", display: false }],
      throwOnError: true, strict: "error", trust: false,
    });
    assert.ok(dom.window.document.querySelectorAll(".katex").length > 100);
    assert.doesNotMatch(dom.window.document.querySelector(".contents").textContent, /\\[()]/);
    assert.equal(dom.window.document.querySelectorAll(".katex-error").length, 0);
  } finally {
    globalThis.document = previous.document;
    globalThis.Node = previous.Node;
    dom.window.close();
  }
});

test("inline and floating controls synchronize phases, mode, crossing, K, and reset without duplicate IDs", () => {
  const f = setup({ K: 1 });
  const checkDefaultPhases = () => {
    assert.deepEqual(f.app.store.getState().gamma, [0.2, 0.2, 0.2, 0.2, 0.2]);
    for (const prefix of ["", "inline-"]) for (let n = 0; n < 5; n++) {
      assert.equal(Number(f.$(`${prefix}phase-${n}`).value), 0.2);
      assert.equal(Number(f.$(`${prefix}phase-number-${n}`).value), 0.2);
    }
  };
  checkDefaultPhases();
  for (const prefix of ["", "inline-"]) {
    assert.equal(f.$(`${prefix}phase-mode`).value, "independent");
    assert.equal(f.$(`${prefix}phase-4`).disabled, false);
    assert.equal(f.$(`${prefix}phase-number-4`).disabled, false);
  }
  f.event("inline-phase-number-4", "input", "0.27");
  f.event("inline-phase-0", "input", "0.23");
  assert.equal(Number(f.$("phase-0").value), 0.23);
  assert.equal(Number(f.$("phase-number-0").value), 0.23);
  assert.equal(Number(f.$("phase-number-4").value), 0.27, "other phase edits do not derive gamma4 by default");
  f.event("phase-number-1", "input", "0.42");
  assert.equal(Number(f.$("inline-phase-1").value), 0.42);
  assert.equal(Number(f.$("inline-phase-number-1").value), 0.42);
  f.event("inline-crossing-select", "change", "1:3:-1:1");
  assert.equal(f.$("crossing-select").value, "1:3:-1:1");
  f.event("global-K", "change", "0");
  assert.equal(f.$("inline-global-K").value, "0");
  assert.equal(f.$("inline-crossing-select").value, "1:3:0:0");
  f.event("inline-phase-mode", "change", "penrose");
  assert.equal(f.$("phase-mode").value, "penrose");
  assert.equal(f.$("phase-4").disabled, true);
  assert.equal(f.$("inline-phase-number-4").disabled, true);
  f.event("inline-phase-mode", "change", "independent");
  assert.equal(f.$("phase-mode").value, "independent");
  assert.equal(f.$("phase-4").disabled, false);
  assert.equal(f.$("inline-phase-4").disabled, false);
  f.event("phase-number-4", "input", "0.25");
  assert.equal(Number(f.$("inline-phase-number-4").value), 0.25);
  f.$("inline-reset-map").click();
  assert.equal(f.$("global-K").value, "2");
  assert.equal(f.$("inline-global-K").value, "2");
  assert.equal(f.$("phase-mode").value, "independent");
  assert.equal(f.$("inline-phase-mode").value, "independent");
  assert.equal(f.$("phase-4").disabled, false);
  assert.equal(f.$("inline-phase-number-4").disabled, false);
  assert.equal(f.$("inline-crossing-select").value, "0:1:0:0");
  checkDefaultPhases();
  f.event("phase-3", "input", "0.61");
  f.$("reset-map").click();
  checkDefaultPhases();
  const ids = [...f.document.querySelectorAll("[id]")].map(el => el.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const label of f.document.querySelectorAll("#inline-controls label[for]")) {
    assert.ok(f.$("inline-controls").contains(f.$(label.htmlFor)), label.htmlFor);
  }
  assert.deepEqual(f.errors, []);
  f.close();
});

test("the two starred lift coordinates display as exact integers while the other three retain decimal precision", () => {
  const f = setup({ K: 1 });
  const checkCoordinates = () => {
    const state = f.app.store.getState(), t = parseTileId(state.selectedId);
    const rows = [...f.$("lift-readout").querySelectorAll("tbody tr")];
    assert.equal(rows.length, 5);
    for (let n = 0; n < 5; n++) {
      const displayed = rows[n].cells[1].textContent;
      if (n === t.a || n === t.b) {
        assert.equal(displayed, `${n === t.a ? t.ka : t.kb} *`);
        assert.match(displayed, /^-?\d+ \*$/);
      } else {
        assert.match(displayed, /^-?\d+\.\d{5}$/);
      }
    }
  };
  checkCoordinates();
  f.event("crossing-select", "change", "0:2:-1:1");
  checkCoordinates();
  f.event("phase-0", "input", "0.61");
  checkCoordinates();
  f.close();
});

test("the hero has no metric boxes and its fit control still works", () => {
  const f = setup();
  assert.equal(f.$("hero-metrics"), null);
  assert.equal(f.document.querySelector('[data-widget="hero"] .metrics'), null);
  f.$("whole-patch").checked = true;
  f.event("whole-patch", "change");
  assert.ok(f.$("hero-svg").querySelector("polygon"));
  assert.deepEqual(f.errors, []);
  f.close();
});

test("real event wiring links menu, phase controls, readouts, tile views, and keyboard selection", () => {
  const f = setup({ K: 1 });
  f.event("crossing-select", "change", "1:3:-1:1");
  assert.equal(f.app.store.getState().selectedId, "1:3:-1:1");
  assert.match(f.$("selection-summary").textContent, /1, 3; -1, 1/);
  assert.match(f.$("correspondence-readout").textContent, /1, 3; -1, 1/);
  f.event("phase-2", "input", "0.367");
  assert.equal(f.app.store.getState().gamma[2], 0.367);
  assert.equal(f.app.store.getState().selectedId, "1:3:-1:1");
  assert.equal(f.$("crossing-select").value, "1:3:-1:1");
  for (const name of ["hero-svg", "finite-svg", "parity-patch-svg"]) {
    f.clickTile(name, "0:2:0:1");
    assert.equal(f.$("crossing-select").value, "0:2:0:1");
  }
  f.$("crossings-svg").dispatchEvent(new f.window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  assert.notEqual(f.app.store.getState().selectedId, "0:2:0:1");
  assert.deepEqual(f.errors, []);
  f.close();
});

test("p and v correspondence endpoints select the actual shared record", () => {
  const f = setup({ K: 1 }), svg = f.$("correspondence-svg");
  svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: 900, height: 460 });
  const target = svg.querySelector('circle[data-id="0:1:0:1"]');
  target.dispatchEvent(new f.window.MouseEvent("click", {
    bubbles: true, clientX: Number(target.getAttribute("cx")), clientY: Number(target.getAttribute("cy")),
  }));
  assert.equal(f.app.store.getState().selectedId, "0:1:0:1");
  const record = f.app.getCorrespondences().find(r => r.id === "0:1:0:1");
  assert.deepEqual(record.p, tile(DEFAULT_GAMMA, { a: 0, b: 1, ka: 0, kb: 1 }).p);
  // Right-side shared vertex: repeated click cycles among coincident records.
  const endpoint = svg.querySelectorAll('circle[data-id="0:1:0:1"]')[1];
  const x = Number(endpoint.getAttribute("cx")), y = Number(endpoint.getAttribute("cy"));
  const ids = new Set();
  for (let i = 0; i < 8; i++) {
    svg.dispatchEvent(new f.window.MouseEvent("click", { bubbles: true, clientX: x, clientY: y }));
    ids.add(f.app.store.getState().selectedId);
  }
  const coincident = f.app.getCorrespondences().filter(r => Math.hypot(r.v[0] - record.v[0], r.v[1] - record.v[1]) < 1e-8);
  assert.equal(ids.size, coincident.length);
  assert.deepEqual(f.errors, []);
  f.close();
});

test("the side-by-side correspondence views are zoomed 2x about their own origins", () => {
  const f = setup({ K: 1 }), svg = f.$("correspondence-svg");
  const checkZoom = K => {
    const record = f.app.getCorrespondences().find(record => record.id === "0:1:0:0");
    for (const [field, radius, offset] of [["p", 3.5 * K + 4, [10, 42]], ["v", 8.5 * K + 8, [460, 42]]]) {
      const originalView = view(430, 390, radius, [0, 0], offset);
      const original = originalView.screen(record[field]), origin = originalView.screen([0, 0]);
      const endpoint = svg.querySelector(`circle[data-id="${record.id}"][data-endpoint="${field}"]`);
      for (const [axis, attribute] of [[0, "cx"], [1, "cy"]]) {
        assert.ok(Math.abs(Number(endpoint.getAttribute(attribute)) - (origin[axis] + 2 * (original[axis] - origin[axis]))) < 1e-10);
      }
      assert.equal(endpoint.parentElement.getAttribute("clip-path"), `url(#correspondence-${field}-clip)`);
    }
  };
  checkZoom(1);
  f.event("global-K", "change", "0");
  checkZoom(0);
  f.close();
});

test("the overlay compares p with two fifths v over the full scaled tiling, highlighting the shared tile and connector", () => {
  const f = setup({ K: 1 }), svg = f.$("correspondence-overlay-svg");
  const checkOverlay = () => {
    const state = f.app.store.getState(), records = f.app.getCorrespondences();
    const tiles = patch(state.gamma, state.K), v = correspondenceOverlayView(tiles);
    const connectors = [...svg.querySelectorAll("line[data-connector]")];
    const polygons = [...svg.querySelectorAll("polygon[data-overlay-tile]")];
    assert.equal(connectors.length, 10 * (2 * state.K + 1) ** 2);
    assert.equal(polygons.length, records.length);
    assert.equal(svg.querySelectorAll('line[data-selected="true"]').length, 1);
    assert.equal(svg.querySelectorAll('polygon[data-selected="true"]').length, 1);
    assert.equal(connectors.at(-1).dataset.connector, state.selectedId, "bold connector is drawn above faint ones");
    assert.equal(polygons.at(-1).dataset.overlayTile, state.selectedId, "selected tile is drawn above other tiles");
    assert.equal(svg.querySelectorAll("circle[data-endpoint]").length, records.length * 2);
    assert.equal(svg.querySelectorAll('circle[fill="none"]').length, 1, "only p keeps a selection ring");
    assert.ok(svg.querySelector('circle[data-selection-ring="p"]'));
    for (const record of records) {
      const connector = svg.querySelector(`line[data-connector="${record.id}"]`);
      const active = record.id === state.selectedId;
      assert.equal(connector.getAttribute("stroke-width"), active ? "3" : "0.7");
      assert.equal(connector.getAttribute("opacity"), active ? "1" : "0.16");
      for (const [field, suffix] of [["p", "1"], ["v", "2"]]) {
        const point = v.screen(record[field].map(value => field === "v" ? value * (2 / 5) : value));
        const endpoint = svg.querySelector(`circle[data-id="${record.id}"][data-endpoint="${field}"]`);
        if (field === "v") {
          assert.equal(endpoint.getAttribute("stroke"), "none");
          assert.equal(endpoint.getAttribute("fill"), "#a64e2e");
          assert.ok(Number(endpoint.getAttribute("r")) <= 3, "v is a small filled point, not a circle around the vertex");
        }
        for (const [axis, attribute] of [[0, "x"], [1, "y"]]) {
          assert.ok(Math.abs(Number(connector.getAttribute(`${attribute}${suffix}`)) - point[axis]) < 1e-10);
          assert.ok(Math.abs(Number(endpoint.getAttribute(`c${attribute}`)) - point[axis]) < 1e-10);
        }
      }
    }
    for (const tile of tiles) {
      const polygon = svg.querySelector(`polygon[data-overlay-tile="${tile.id}"]`);
      const points = tile.vertices.map(point => v.screen(point.map(value => value * (2 / 5))));
      assert.equal(polygon.getAttribute("points"), points.map(point => point.join(",")).join(" "));
      assert.equal(polygon.getAttribute("stroke-width"), tile.id === state.selectedId ? "2.5" : "0.65");
      for (const [x, y] of [...points, v.screen(tile.p)]) {
        const fittedX = 450 + (x - 450) / 2, fittedY = 260 + (y - 260) / 2;
        assert.ok(fittedX >= 35.99 && fittedX <= 864.01 && fittedY >= 35.99 && fittedY <= 484.01, "the overlay is zoomed 2x about the original full-patch fit");
      }
    }
    assert.ok(f.$("correspondence-overlay-readout").textContent.startsWith(f.$("correspondence-readout").textContent));
    assert.match(f.$("correspondence-overlay-readout").textContent, /v′ = \(2\/5\)v =/);
    assert.ok([...svg.querySelectorAll("text")].some(label => label.textContent === "v′"));
  };
  checkOverlay();
  f.event("crossing-select", "change", "1:3:0:1");
  f.event("phase-2", "input", "0.367");
  f.event("phase-mode", "change", "independent");
  f.event("phase-number-4", "input", "0.21");
  checkOverlay();
  f.$("all-links").checked = true; f.event("all-links", "change");
  checkOverlay();
  f.event("global-K", "change", "2");
  f.event("crossing-select", "change", "0:3:2:2");
  checkOverlay();
  f.event("global-K", "change", "0");
  checkOverlay();
  f.app.store.dispatch({ type: "phases", gamma: [0, 0, 0, 0, 0] });
  checkOverlay();
  f.close();
});

test("overlay tiles and scaled endpoints share selection, cycle coincident vertices, and support letterboxed clicks and keys", () => {
  const f = setup({ K: 1 }), svg = f.$("correspondence-overlay-svg");
  svg.getBoundingClientRect = () => ({ left: 15, top: 20, width: 900, height: 600 });
  const clickAt = point => svg.dispatchEvent(new f.window.MouseEvent("click", {
    bubbles: true, clientX: 15 + point[0], clientY: 20 + 40 + point[1],
  }));
  const tileTarget = svg.querySelector('polygon[data-overlay-tile="0:2:-1:1"]');
  tileTarget.dispatchEvent(new f.window.MouseEvent("click", { bubbles: true }));
  assert.equal(f.$("crossing-select").value, "0:2:-1:1");
  assert.equal(svg.querySelector('polygon[data-selected="true"]').dataset.overlayTile, "0:2:-1:1");
  assert.match(f.$("rhombus-readout").textContent, /thin/);
  const target = svg.querySelector('circle[data-id="0:1:0:1"][data-endpoint="p"]');
  clickAt([Number(target.getAttribute("cx")), Number(target.getAttribute("cy"))]);
  assert.equal(f.$("crossing-select").value, "0:1:0:1");
  assert.match(f.$("correspondence-readout").textContent, /0, 1; 0, 1/);
  const record = f.app.getCorrespondences().find(record => record.id === "0:1:0:1");
  const v = correspondenceOverlayView(patch(f.app.store.getState().gamma, 1));
  const coincident = f.app.getCorrespondences().filter(other => Math.hypot(other.v[0] - record.v[0], other.v[1] - record.v[1]) < 1e-8);
  const ids = new Set();
  for (let i = 0; i < coincident.length; i++) {
    clickAt(v.screen(record.v.map(value => value * (2 / 5))));
    ids.add(f.app.store.getState().selectedId);
  }
  assert.deepEqual(ids, new Set(coincident.map(record => record.id)));
  svg.dispatchEvent(new f.window.KeyboardEvent("keydown", { key: "Home", bubbles: true }));
  assert.equal(f.$("crossing-select").value, "0:1:-1:-1");
  svg.dispatchEvent(new f.window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  assert.equal(f.$("crossing-select").value, "0:1:-1:0");
  assert.deepEqual(f.errors, []);
  f.close();
});

test("region boundaries show both live line indices per family at their actual line positions", () => {
  const f = setup({ K: 1 }), svg = f.$("regions-svg");
  const checkLabels = () => {
    const state = f.app.store.getState();
    const selected = tile(state.gamma, parseTileId(state.selectedId));
    const v = view(640, 440, 2.1, selected.p);
    const labels = [...svg.querySelectorAll("text[data-strip-label]")];
    assert.equal(labels.length, 10);
    for (let n = 0; n < 5; n++) for (const boundary of ["lower", "upper"]) {
      const label = svg.querySelector(`text[data-strip-label="${n}"][data-boundary="${boundary}"]`);
      const line = svg.querySelector(`line[data-strip-family="${n}"][data-boundary="${boundary}"]`);
      const k = selected.r[n] - (boundary === "lower" ? 1 : 0);
      assert.equal(Number(label.dataset.k), k);
      assert.equal(Number(line.dataset.k), k);
      assert.equal(label.textContent, `k${"₀₁₂₃₄"[n]} = ${k}`);
      assert.equal(label.getAttribute("fill"), FAMILY_COLORS[n]);
      assert.equal(line.getAttribute("stroke-dasharray"), boundary === "lower" ? "5 4" : "none");
      const screen = [Number(label.getAttribute("x")), Number(label.getAttribute("y"))];
      assert.ok(screen[0] > 10 && screen[0] < 630 && screen[1] > 10 && screen[1] < 430);
      const point = v.world(screen);
      assert.ok(Math.abs(selected.U[n][0] * point[0] + selected.U[n][1] * point[1] + state.gamma[n] - k) < 1e-10);
      assert.equal(label.getAttribute("opacity"), state.strip === -1 || state.strip === n ? "1" : "0.6");
    }
  };
  checkLabels();
  f.event("phase-2", "input", "0.731");
  f.event("crossing-select", "change", "1:4:-1:-1");
  checkLabels();
  f.event("strip-focus", "change", "3");
  checkLabels();
  f.app.store.dispatch({ type: "phases", gamma: [0, 0, 0, 0, 0] });
  checkLabels();
  f.close();
});

test("five-strip focus, arc switches, and ramp controls update their linked figures", () => {
  const f = setup();
  f.event("strip-focus", "change", "3");
  assert.equal(f.app.store.getState().strip, 3);
  assert.equal(f.$("regions-svg").querySelectorAll("polygon").length, 6);
  assert.ok(f.$("parity-patch-svg").querySelector('path[stroke="#00b4d8"]'));
  f.$("a-arcs").checked = false; f.event("a-arcs", "change");
  assert.equal(f.$("parity-patch-svg").querySelector('path[stroke="#00b4d8"]'), null);
  assert.ok(f.$("parity-patch-svg").querySelector('path[stroke="#ffb703"]'));
  f.event("ramp-epsilon", "input", "-2");
  assert.ok(Math.abs(f.app.store.getState().epsilon - 0.01) < 1e-12);
  assert.match(f.$("mlp-readout").textContent, /0\.0100/);
  f.close();
});

test("slice editing restores constrained mode and selecting a larger preview expands K", () => {
  const f = setup();
  f.event("phase-mode", "change", "independent");
  assert.equal(f.$("phase-4").disabled, false);
  f.event("phase-number-4", "input", "0.133");
  assert.equal(f.app.store.getState().gamma[4], 0.133);
  assert.match(f.$("counts-note").textContent, /outside this counting convention/);
  const record = tile(f.app.store.getState().gamma, { a: 0, b: 1, ka: 0, kb: 0 });
  const previewView = view(280, 220, 8);
  assert.equal(f.$("chamber-patch-0").querySelector('[data-id="0:1:0:0"]').getAttribute("points"),
    record.vertices.map(p => previewView.screen(p).join(",")).join(" "));
  assert.match(f.$("chamber-signature-0").textContent, /no signature/);
  f.event("slice-x", "input", "0.333");
  assert.equal(f.app.store.getState().mode, "penrose");
  assert.equal(f.$("phase-4").disabled, true);
  f.clickTile("chamber-patch-2", "1:3:-2:1");
  assert.equal(f.app.store.getState().K, 2);
  assert.equal(f.app.store.getState().selectedId, "1:3:-2:1");
  f.event("finite-K", "input", "0");
  assert.equal(f.$("crossing-select").value, "1:3:0:0");
  f.close();
});

test("slice markers work with both canvas dragging and keyboard alternatives", () => {
  const f = setup({ canvas: true });
  assert.ok(f.drawCalls() >= 6);
  const plot = f.$("chamber-0");
  plot.getBoundingClientRect = () => ({ left: 0, top: 0, width: 280, height: 280 });
  plot.dispatchEvent(new f.window.MouseEvent("pointerdown", { clientX: 140, clientY: 140, bubbles: true }));
  plot.dispatchEvent(new f.window.MouseEvent("pointerup", { bubbles: true }));
  assert.equal(f.app.store.getState().gamma[2], 0.5);
  assert.equal(f.app.store.getState().gamma[3], 0.5);
  plot.dispatchEvent(new f.window.KeyboardEvent("keydown", { key: "ArrowRight", shiftKey: true, bubbles: true }));
  assert.ok(Math.abs(f.app.store.getState().gamma[2] - 0.501) < 1e-12);
  assert.deepEqual(f.errors, []);
  f.close();
});

test("singular states are announced; reset restores all linked controls", () => {
  const f = setup();
  f.app.store.dispatch({ type: "phases", gamma: [0, 0, 0, 0, 0] });
  assert.equal(f.$("singular-status").hidden, false);
  assert.match(f.$("singular-status").textContent, /extra grid line/);
  f.$("reset-map").click();
  assert.equal(f.$("global-K").value, "2");
  assert.equal(f.$("phase-mode").value, "independent");
  assert.equal(f.$("crossing-select").value, "0:1:0:0");
  assert.deepEqual(f.errors, []);
  f.close();
});
