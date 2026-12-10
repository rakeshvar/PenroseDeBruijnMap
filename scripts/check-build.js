import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

const root = fileURLToPath(new URL("../dist/", import.meta.url));
const prefix = "/PenroseDeBruijnMap/";
const html = await readFile(resolve(root, "index.html"), "utf8");
const parsed = new JSDOM(html);
const paths = [...parsed.window.document.querySelectorAll("script[src], link[rel=stylesheet]")]
  .map(el => el.getAttribute("src") || el.getAttribute("href"));
const tileImages = [...parsed.window.document.querySelectorAll("#intro-tile-pictures img, #tile-type-table img")];
assert.equal(tileImages.length, 4);
const imagePaths = [...new Set(tileImages.map(el => el.getAttribute("src")))];
assert.doesNotMatch(html, /ameth[y]st|matte[r]/i);
assert.match(html, /Ammann Arcs via Parity/);
const doc = parsed.window.document;
assert.deepEqual([...doc.querySelectorAll("article > .article-part")].map(part => part.id),
  ["intro", "construction", "complexity", "learning", "appendices"]);
const shortLabels = { "#scaling": "A note on scale", "#glossary": "Pocket glossary", "#references": "References" };
for (const link of doc.querySelectorAll(".contents a")) {
  const label = link.cloneNode(true);
  label.querySelector("span").remove();
  const section = doc.getElementById(link.hash.slice(1));
  const heading = doc.getElementById(section.getAttribute("aria-labelledby"));
  assert.equal(label.textContent.trim(), shortLabels[link.hash] || heading.textContent);
  assert.equal(link.querySelector("span").textContent, section.dataset.part ?? section.dataset.step);
  assert.equal(heading.tagName, link.classList.contains("contents-part-link") ? "H2" : "H3");
}
assert.ok(paths.length >= 2);
for (const path of paths) assert.match(path, /^\.\/assets\//, `Asset must survive subpath hosting: ${path}`);
assert.equal(imagePaths.length, 2);
for (const path of imagePaths) {
  assert.match(path, /^\.\/images\//, `Tile picture must survive subpath hosting: ${path}`);
  const picture = await readFile(resolve(root, path), "utf8");
  assert.match(picture, /PenroseSeem\/images\/ten_rhombii\.svg/);
  assert.match(picture, /Ammann arcs/);
  assert.doesNotMatch(picture, /ameth[y]st|matte[r]/i);
}
const cssPath = paths.find(path => path.endsWith(".css"));
const css = await readFile(resolve(root, cssPath), "utf8");
assert.doesNotMatch(css, /ameth[y]st|matte[r]/i);
for (const [, path] of css.matchAll(/url\((?:["']?)([^"')]+)(?:["']?)\)/g)) {
  if (path.startsWith("data:")) continue;
  assert.ok(!path.startsWith("/") && !path.includes("://"), `Font is not local: ${path}`);
  await readFile(resolve(root, "assets", path));
}
const notice = await readFile(resolve(root, "NOTICE.md"), "utf8");
assert.match(notice, /Khan Academy/);
assert.doesNotMatch(notice, /ameth[y]st|matte[r]/i);
await readFile(resolve(root, ".nojekyll"));
await readFile(resolve(root, "references/counts.md"));

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    if (!url.pathname.startsWith(prefix)) { res.writeHead(404).end(); return; }
    const relative = decodeURIComponent(url.pathname.slice(prefix.length)) || "index.html";
    const path = resolve(root, relative);
    if (!path.startsWith(root.endsWith(sep) ? root : `${root}${sep}`)) { res.writeHead(403).end(); return; }
    const data = await readFile(path);
    const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" }[extname(path)] || "application/octet-stream";
    res.writeHead(200, { "content-type": mime }).end(data);
  } catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
let dom;
try {
  const url = `http://127.0.0.1:${server.address().port}${prefix}`;
  assert.equal((await fetch(url)).status, 200);
  for (const path of [...paths, ...imagePaths]) assert.equal((await fetch(new URL(path, url))).status, 200);
  const context = () => ({
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData() {}, clearRect() {}, fillRect() {}, drawImage() {},
    beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, strokeRect() {},
    arc() {}, fill() {}, fillText() {},
  });
  dom = new JSDOM(html, { url, runScripts: "outside-only", pretendToBeVisual: true });
  dom.window.HTMLCanvasElement.prototype.getContext = context;
  const errors = [];
  dom.window.addEventListener("error", event => errors.push(event.error));
  const entry = paths.find(path => path.endsWith(".js"));
  const code = await (await fetch(new URL(entry, url))).text();
  dom.window.eval(code);
  assert.doesNotMatch(dom.window.document.documentElement.outerHTML, /ameth[y]st|matte[r]/i);
  assert.match(dom.window.document.getElementById("a-arcs").parentElement.textContent, /Ammann arcs/);
  assert.ok(dom.window.document.querySelectorAll(".katex").length > 100, "production formulas render");
  assert.equal(dom.window.document.getElementById("phase-mode").value, "independent");
  assert.equal(dom.window.document.getElementById("inline-phase-mode").value, "independent");
  assert.equal(dom.window.document.getElementById("phase-4").disabled, false);
  assert.equal(dom.window.document.getElementById("inline-phase-number-4").disabled, false);
  assert.equal(dom.window.document.querySelectorAll("#hero-svg polygon").length, 250);
  assert.equal(dom.window.document.querySelectorAll("#correspondence-overlay-svg line[data-connector]").length, 250);
  assert.equal(dom.window.document.querySelectorAll("#correspondence-overlay-svg polygon[data-overlay-tile]").length, 250);
  assert.equal(dom.window.document.querySelectorAll("#tile-type-table tr").length, 2);
  const select = dom.window.document.getElementById("crossing-select");
  select.value = "1:3:0:1";
  select.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
  await new Promise(resolve => dom.window.requestAnimationFrame(() => dom.window.requestAnimationFrame(resolve)));
  assert.match(dom.window.document.getElementById("selection-summary").textContent, /1, 3; 0, 1/);
  assert.match(dom.window.document.getElementById("correspondence-readout").textContent, /1, 3; 0, 1/);
  assert.match(dom.window.document.getElementById("correspondence-overlay-readout").textContent, /1, 3; 0, 1/);
  assert.match(dom.window.document.getElementById("correspondence-overlay-readout").textContent, /v′ = \(2\/5\)v/);
  assert.equal(dom.window.document.querySelector("#tile-type-table tr.is-active").dataset.tileType, "thin");
  assert.equal(dom.window.document.querySelector("#tile-type-table .family-pair[aria-current]").textContent, "(1, 3)");
  assert.equal(dom.window.document.querySelector('#correspondence-overlay-svg line[data-selected="true"]').dataset.connector, "1:3:0:1");
  assert.equal(dom.window.document.querySelector('#correspondence-overlay-svg polygon[data-selected="true"]').dataset.overlayTile, "1:3:0:1");
  assert.deepEqual(errors, []);
  console.log("Production bundle runs, linked selection works, and all assets resolve under /PenroseDeBruijnMap/.");
  console.log("KaTeX fonts, source/license notices, and the count reference are included. No CDN assets.");
} finally {
  dom?.window.close();
  parsed.window.close();
  await new Promise(resolve => server.close(resolve));
}
