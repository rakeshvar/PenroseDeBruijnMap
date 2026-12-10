# What the chamber explorer counts

The explorer studies finite, ordered De Bruijn center tables, not global
infinite tilings. At line-index radius `K`, a table contains
`10 * (2*K + 1)^2` ordered rows: one for each pair of five line families and
each pair of line indices from `-K` through `K`.

The counting convention supplies four phases and derives the fifth:

```text
S = gamma0 + gamma1 + gamma2 + gamma3
s = ceil(S)
gamma4 = s - S
```

Generic table counts require all five phases strictly between zero and one,
and exclude ceiling thresholds. There are four open sum slabs,
`s - 1 < S < s`, labelled `s = 1, 2, 3, 4`. These counts do not apply to a
generator with five independent phase inputs.

## Mathematical reduction

Write `rho = (sqrt(5) - 1)/2` and `phi = 1 + rho`. With `gamma0 = g0`,
`gamma1 = g1`, `gamma2 = x`, and `gamma3 = y`, every relevant ceiling wall
in one sum slab is a level set of one of five affine coordinates:

```text
A0 = g0 - rho*g1 + x
A1 = g1 - rho*x + y
A2 = s - g0 - g1 - phi*y
A3 = phi*g0 + rho*g1 + rho*x + phi*y - rho*s
A4 = s - phi*g0 - x - y
```

The shared threshold levels are the algebraic numbers `a + b*rho`, with
integer `a, b`, that lie in the open interval `I_s` and satisfy

```text
|b| <= K  or  |a| <= 2*K  or  |a - b - s| <= 2*K

I_1 = (-rho, 1)
I_2 = I_3 = (-rho, 2)
I_4 = (1 - rho, 2)
```

The module contains only the small coefficient lists for `K = 0, 1, 2`,
adapted from the existing widget. Tests independently check those lists
against this formula using exact integer-pair comparisons.

Inside a generic chamber, each `bins[t]` is the number of levels below
`A_t`. These five bins and the sum slab determine a constant ceiling
signature. For a fixed `K`, each signature is a convex intersection of
strips, so it cannot identify two disconnected chambers. `signature().key`
also includes `K`, avoiding accidental comparisons between different table
sizes. It is a delimited string, not an integer packed into a fixed radix.
The key is an identity; its warm pastel color is not.

## Published exact counts and symmetry

`data/unique-counts.json` transcribes the exact published tables for
`K = 0` through `10`, plus the explicitly reported checkpoints `15` and
`20`. The omitted rows are not interpolated. Each entry contains
`outputRows`, four `labelledBySlab` values and `labelledTotal`, and four
`rotationBySlab` values and `rotationTotal`.

The full constrained-phase labelled totals for `K = 0, 1, 2` are
`609, 4739, 13324`. These are not the counts on a single fixed-phase slice.
The source derives them using exact arithmetic in `Q(sqrt(5))`, with
integer pairs representing elements of `Z[rho]`.

Translation directions disappear in the rank-two affine image, not merely
by deriving the fifth phase. Cyclic family relabelling then gives the
five-element rotation group `C5`. Every nonidentity rotation fixes exactly
one chamber in each sum slab. Burnside's lemma therefore gives

```text
rotationBySlab = (labelledBySlab + 4) / 5
rotationTotal = (labelledTotal + 16) / 5
```

This identifies rotations through multiples of `2*pi/5`, and excludes
reflections. At `K = 0` only, the source additionally reports that each of
the five reflections fixes `4, 10, 12, 9` tables in the respective slabs.
Thus identifying mirror images as well gives

```text
(609 + 4*4 + 5*(4 + 10 + 12 + 9)) / 10 = 80
```

The rotation-only result is `125`, not `80`. The reflection fixed counts
are not asserted for other `K`; dividing rotation totals by two is wrong.

## Floating-point explorer policy

The interactive slice implementation is binary64, not an exact-arithmetic
counter. `arrangement(g0, g1, K)` computes its chamber count from clipped
threshold chords and their intersections. It does not infer a count from
raster samples. The number remains an approximate numerical result,
especially for near-degenerate fixed phases or extremely narrow cells.
Reference clipping and intersection tolerances are retained: polygon
cleanup uses `1e-10`, clipping uses `1e-12`/`1e-9`, a chord midpoint must
clear polygon edges by `1e-7` in the unnormalized edge test, chord lengths
below `1e-8` are discarded, parallel determinants below `1e-10` are ignored,
intersection parameters within `1e-6` of chord endpoints are excluded, and
coincident intersections are clustered by rounding that parameter to
`1e-7`.

The regression fixtures for `(g0, g1) = (0.75, 0.25)` are
`119, 639, 1791` chambers at `K = 0, 1, 2`; for `(0.5, 0.5)` they are
`110, 652, 1812`. A raster need not encounter every chamber: some are thinner
than a pixel. These slice counts are separate from the published full
generic constrained-phase totals.

`phaseState` and `gammaAt` always use the raw formulas above. Neither
`gamma4` nor a supplied phase is snapped or shifted by a tolerance.
`phaseState.onSum` flags `abs(S - round(S)) <= 1e-9`; it does not replace
`ceil(S)` by the nearest integer. In particular, just above an integer,
the derived fifth phase remains just below one.

`signature` returns `null` at any supplied phase endpoint, outside the
open phase cube, within `1e-9` of an integer sum, or within `1e-8` of an
affine-coordinate threshold. These bands are numerical boundary detection,
not changes to the underlying phase or ceiling mathematics. The module
does not implement a tile generator or apply a blanket ceiling epsilon.

## API usage

```js
import {
  arrangement, phaseState, gammaAt, signature, signatureKey, chamberColor,
} from "./src/chambers.js";

const g0 = 0.75, g1 = 0.25, K = 2, x = 0.31, y = 0.27;
const { chambers, thresholdCount, segments, slabs } = arrangement(g0, g1, K);
const gamma = gammaAt(g0, g1, x, y); // Pass to the shared geometry generator.
const phase = phaseState(g0, g1, x, y);
const sig = signature(g0, g1, K, x, y);
if (sig) {
  const identity = signatureKey(sig); // Same as sig.key; includes K and s.
  const [r, g, b] = chamberColor(sig); // Integer channels in [0,255].
}
```

Segment and polygon coordinates are the untransformed `(gamma2, gamma3)`
coordinates in `[0,1]^2`. Segments have `kind: "threshold"` or `"slab"` and
a slab label `s`; slab segments mean `S = s`. Every `slabs` item is
`{ s, poly }`, with `poly` a counterclockwise array of `[x, y]` vertices.
`thresholdCount` counts clipped threshold chords, excluding sum walls.

Both `arrangement` and `signature` throw `RangeError` unless `K` is the
integer `0`, `1`, or `2`. `arrangement` accepts finite fixed phases in the
closed interval `[0,1]` for drawing; a generic signature additionally
requires all four supplied phases in the open interval. `phaseState` and
`gammaAt` accept finite numbers and return the raw integer-sum completion.
`signatureKey(null)` returns `null`, and `chamberColor(null)` returns a
neutral parchment RGB value. Colors deliberately repeat; use keys for
selection and identity.

## Source provenance

These are references to the original workspace sources, not runtime
dependencies:

- `Scaling_Debruijn/docs/widgets/gamma23_chambers/arrangement.js`:
  the slice construction, clipping/counting policy, and small threshold lists.
- `Scaling_Debruijn/docs/uniquetilings/verify_kmax_counts.py`:
  the exact threshold constructor and exact chamber counter.
- `Scaling_Debruijn/docs/uniquetilings/kmax_table_counts.tex`
  (December 1, 2026): the labelled and rotation quotient tables, generic
  phase conventions, and the general Burnside argument.
- `Scaling_Debruijn/docs/uniquetilings/kmax0_table_count.tex`
  (December 1, 2026): the `K = 0` reflection fixed counts and `80` classes.
- `Scaling_Debruijn/docs/widgets/gamma23_chambers/output/summary_g0_0.75_g1_0.25.json`
  and `summary_g0_0.5_g1_0.5.json`: the two slice regression fixtures.

The adaptation adds no external runtime dependencies and makes no new
licensing claim about the existing sources.
