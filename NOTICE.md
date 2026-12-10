# Sources and notices

## Mathematical and project provenance

The original pentagrid construction is due to N. G. de Bruijn:
“Algebraic theory of Penrose’s non-periodic tilings of the plane. I” (1981),
https://doi.org/10.1016/1385-7258(81)90016-0.

The article and standalone implementation draw on these projects in the
author’s Diffusion workspace:

- `Scaling_Debruijn/docs/algorithm/debruijn_algorithm.md`: intersection,
  lifting, ceiling, projection, and ordered-table conventions.
- `Scaling_Debruijn/docs/widgets/debruijn_walkthrough/`: the persistent
  intersection/tile selection and the construction sequence.
- `Scaling_Debruijn/docs/learnable/learnable_debruijn_elementwise.tex`:
  affine–ceil–affine coefficients.
- `Scaling_Debruijn/docs/widgets/gamma23_chambers/arrangement.js`:
  the slice-arrangement method and threshold coefficient lists, adapted
  into the standalone `src/chambers.js`.
- `Scaling_Debruijn/docs/uniquetilings/kmax_table_counts.tex`,
  `kmax0_table_count.tex`, and `verify_kmax_counts.py`: published exact
  constrained-domain counts. Additional provenance is stored with the data.
- `Scaling_Debruijn/docs/scaling/` and `docs/xy_scale_derivation.pdf`:
  coordinate-scale derivation and calibration.
- [PenroseDebruim](https://github.com/rakeshvar/PenroseDebruim),
  particularly `debruijn_np.py`, `web/src/geometry.js`, and
  `web/src/renderer.js`: parity-directed geometry and Ammann arcs.
- `PenroseSeem/images/ten_rhombii.svg`: the thick and thin tile and arc paths
  used in `public/images/thick-rhombus.svg` and
  `public/images/thin-rhombus.svg`. The two tiles are isolated at the same
  edge-length scale and recolored to match the purple tiling palette.
  Original vertex and angle labels are omitted.

No separate license file was present in the two local reference project
roots when this standalone project was prepared. This notice records
attribution; it does not assign a new license to their material or select
a license for the original article.

## Bundled runtime dependency: KaTeX

The static build bundles KaTeX and its supplied styles/fonts.
KaTeX is distributed under the following MIT license.

The MIT License (MIT)

Copyright (c) 2013-2020 Khan Academy and other contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

Vite and jsdom are development/test dependencies, not runtime scripts shipped
with the page. Their own notices remain in the installed packages.
