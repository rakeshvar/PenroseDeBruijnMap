# PenroseDeBruijnMap

**Interactive Penrose Debruijn Mapping**

A standalone, long-form interactive explanation of de Bruijn’s pentagrid:
five infinite line families → a crossing **p** → five coordinates **z** →
ceiling labels **r** → a dual vertex **v** → a rhombus.

The introduction, **0 · Infinite Chaotic Tiling**, stands on its own.
The main sections are **1 · The Construction**, **2 · The Complexity**,
**3 · The Learning**, and **A · Appendices**. Their subsections use numbers
such as `1.1`, `2.1`, `3.1`, and `A.1` in both the article and contents.

The Complexity explores piecewise-constant finite outputs and unique-table
counts. The Learning covers an exact affine–ceil–affine representation and
a constructive one-hidden-layer ReLU limit. Optional appendices begin with parity-based
Ammann arcs, followed by four-input phase coordinates and translation
redundancy, the two-dimensional counting reduction, coordinate scaling,
a glossary, and references.

## Run locally

Requires Node.js 20.19+ and npm.

```bash
cd /d/work/Diffusion/PenroseDeBruijnMap
npm ci
npm run dev
```

Open the localhost URL printed by Vite (normally `http://localhost:5173`).
Use HTTP serving, not `file://`: the page uses JavaScript modules.
No Python, model checkpoints, ONNX downloads, external fonts, or cloud
services are required.

```bash
npm test          # Mathematical, shared-state, content, and DOM wiring tests
npm run build    # Self-contained static site in dist/
npm run preview  # Serve the production build
npm run test:dist # Execute the built bundle and check repository-subpath assets
npm run check    # All tests, the production build, and the built-site smoke test
```

## Use the linked experiments

Open **Shared phases & selection** near the top of the page. Select a crossing
with the menu, a pentagrid dot, a tile, or either endpoint in the correspondence
diagram. All views follow its tuple `(a, b, ka, kb)`, not its current location.
Click coincident dots repeatedly to cycle their crossing identities.

- Changing phases preserves the selected identity even when its tile jumps.
- Decreasing K clamps its line indices into the new range, preserving the
  family pair. Clicking a larger-K chamber preview can expand the shared K.
- Five colored strips show the five ceiling constraints; gold highlights
  their common region. Solid upper boundaries are included; dashed lower
  boundaries are excluded.
- Two correspondence diagrams connect `p(t)` to `v(t)`: a side-by-side
  comparison at 2× zoom and a normalized overlay. The overlay displays
  `p` against `v′ = (2/5)v`, with every tile corner scaled by the same `2/5`,
  at 2× zoom relative to the full-patch fit. Vertices use small filled points
  without rings. It highlights the shared selected tile and connector while
  keeping the other correspondences faintly visible.
  Click a tile or either endpoint to select its record. This display scaling
  does not alter the underlying geometry or other widgets.
  The map is not one-to-one: a base vertex can belong to several crossing records.
- The default phase mode leaves all five phases independent and editable.
  Integer phase sum is optional: selecting it derives gamma4. Reset returns
  to independent phases.
- Chamber plots are constrained-phase slices for K=0,1,2. Their numeric
  controls, drag markers, and arrow keys update the same global phases.
  Editing a slice explicitly returns the page to constrained mode.
  In independent mode their background is labelled as inapplicable to the
  current fifth phase, while every tile preview still uses the shared input.
- Plot arrow keys step through crossing IDs. Chamber arrow keys move the
  phase marker; hold Shift for finer steps. Every pointer selection also
  has a keyboard alternative.
- The ReLU width control changes a constructive approximation, not a trained
  neural model.

## Mathematical and numerical conventions

The article uses unit normals at angles `2πn/5`, selected line indices
`−K,…,K`, and family-pair-major enumeration with `kb` varying fastest.
The output contains `10(2K+1)^2` indexed rhombi. This index window is not a
circular spatial crop, and its equal thick/thin pair counts are not the
spatial frequencies of an infinite Penrose tiling.

The mathematical ceiling is literal. In browser arithmetic, the two selected
coordinates are set to their exact, structurally known line indices before
ceiling; nonselected ceiling walls are not shifted by an epsilon. Values near
an additional integer coordinate trigger a singularity notice. This is a
diagnostic tolerance, not a proof of regularity or a singularity resolver.
The direct and compiled calculations can disagree right at a wall because
binary64 evaluates their algebra in different orders.

The unique-table data is copied from the exact constrained-domain study, with
provenance and assumptions in `data/unique-counts.json` and
`public/references/counts.md`. It does **not** count all infinite tilings,
five-independent-phase outputs, or cells in a fixed two-dimensional slice.
The browser’s slice incidence calculation is floating-point, not an exact
arithmetic certificate. Chamber colors may repeat.

The exact network holds the crossing indices and normals fixed. Exact
representability does not imply gradient-based optimization will find it.
Finite ordinary continuous MLPs cannot equal the discontinuities everywhere;
the ReLU construction approaches them pointwise, uniformly away from walls,
and in expected squared error for absolutely continuous phase distributions.

## Project layout

- `index.html`, `src/styles.css`: article and responsive presentation.
- `src/geometry.js`: crossing records, strips, vertices, parity, and Ammann arcs.
- `src/state.js`: the only shared phases/selection state.
- `src/render.js`, `src/ui.js`: SVG/Canvas figures and linked interactions.
- `src/chambers.js`: finite ceiling arrangements and slice signatures.
- `src/network.js`: exact affine weights and constructive ReLU ramps.
- `data/unique-counts.json`: published exact count fixtures.
- `test/`: Node mathematics and jsdom integration tests.

All runtime source and data live inside this directory. The neighboring
reference projects are not imported, served, or modified.

## GitHub and Pages

- Repository: [rakeshvar/PenroseDeBruijnMap](https://github.com/rakeshvar/PenroseDeBruijnMap).
- Article URL: [Interactive Penrose Debruijn Mapping](https://rakeshvar.github.io/PenroseDeBruijnMap/).
- Default branch: `master`.

The workflow in `.github/workflows/pages.yml` publishes the article on
every push to `master`, and can also be started manually from the Actions
tab. It installs the locked dependencies, runs `npm run check` (all tests,
the production build, and the repository-subpath smoke test), and deploys
**only the contents of `dist/`** using a GitHub Pages artifact. A failed
check prevents deployment.

For initial setup, create an empty public repository named
`PenroseDeBruijnMap` under `rakeshvar`, without a generated README,
`.gitignore`, or license. Connect this directory to
`git@github.com:rakeshvar/PenroseDeBruijnMap.git` and push `master`.
Enable **Settings → Pages → Build and deployment → Source: GitHub Actions**.
No custom domain, deployment branch, or repository secrets are needed.
If the first run finishes before Pages is enabled, rerun it from Actions.

`base: "./"` makes JavaScript, CSS, fonts, and other built assets relative,
so both `https://rakeshvar.github.io/PenroseDeBruijnMap/` and a custom-domain
root work without changing source paths. Vite copies `public/.nojekyll`
and the reference note into `dist/`; the build also includes `NOTICE.md`.
KaTeX and its fonts are bundled
locally; the deployed page makes no runtime requests to a CDN.

Source provenance and third-party license notices are recorded in
[NOTICE.md](NOTICE.md). No license for the original article/project is
selected on the author’s behalf.
