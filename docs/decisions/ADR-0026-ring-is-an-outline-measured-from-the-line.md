# ADR-0026: A ring is the outline of its region, measured from the grid line

**Date:** 2026-12-04
**Status:** Superseded by
[ADR-0027](ADR-0027-the-fill-says-it-no-rings.md), which drops the rings this ADR
draws. It supersedes the geometry in [ADR-0025](ADR-0025-one-ring-geometry.md)
**Source:** [`specs/cell-states.md`](../../specs/cell-states.md)

## Context

ADR-0025 gave the four rings one helper, and kept the model underneath: a ring lands *on*
the grid line by reaching into the neighbour that draws it. That model is what kept
breaking. Play and four drafts of a visual spec turned up five more faults of one family:
a ring swallowing the grid around it, a notch at every inner bend of a highlight set, a
1px line cutting the board frame, a dark ring fusing with the cage line into one 5px
border, and a gap that read 1px on two sides and 3px on the other two.

They are one fault. A grid line belongs to the cell below or to the right of it, so it
lies inside a region along a cell's top and left and outside it along the right and
bottom. Measure a ring's inset from the cell and the gap comes out uneven; measure it from
the line and per-cell rectangles disagree at a corner by the line's width, which shows as
a step or a blob at every bend. Patching the corner fixed one symptom and broke another,
three times.

## Decision

**A ring is the outline of its region, and every segment is `--ring-gap` inside its own
grid line.** The region is one cell or a whole highlight set. A segment whose line lies
inside the region steps in by that line's width plus the gap; a segment whose line lies in
the cell outside steps in by the gap alone. Corners are where the offset segments cross.

**The grid is never broken.** A ring never replaces, covers or shortens a line. The one
exception is a boundary between two cells of the same highlight set, which carries no
line: the set is one region and one claim while the step lasts.

**A straight run of the outline keeps one offset**, the largest any of its segments needs,
so a band cannot step where the line beside it changes weight. **A cell a step names paints its own
grid lines in the colour a dimmed line comes out as**, so naming a cell cannot leave it
with two dark sides and two faint ones. That colour is mixed with the board's background
and opaque, not the ink faded over the cell's own fill: a named cell keeps its fill, so
faded ink lands darker there than on its dimmed neighbours, and two faded lines meeting at
a corner stack into a dark square.

`--ring-width` is 3px and `--ring-gap` 1px for every ring, so rings are told apart by
colour. Content sits in one box, `--cell-content-inset` (8px) from the cell's edge,
whether the cell is ringed or not. `specs/cell-states.md` is the full statement, with the
drawing of every state and the eleven criteria it is checked against.

## Consequences

- **Nothing a cell draws leaves its own box**, so stacking decides nothing and the
  per-cell `z-index` is gone. That is what used to bury a target cell's green under a
  neighbour's amber.
- **A highlight set is still drawn per cell, not as one SVG path over the board.** Each
  cell takes its own four insets, and a cell at a concave corner closes the turn with two
  legs placed from its neighbours' insets. The geometry is the path's, vertex for vertex,
  without `Board` having to measure itself in pixels.
- **The content box is fixed**, so a hint appearing or going cannot shift a digit. A
  thumbnail overrides it, since it never draws a ring and 8px would crush the digits.
- **A new ring is a colour.** Width, gap, insets and corners come with it.
- **The spec is the gate.** A change to a ring is checked against the eleven criteria in
  `specs/cell-states.md` on a rendered board at 2x device pixels, not by eye at 1x.

## Alternatives considered

- **One SVG path over the board**, built by walking the set's boundary. The honest shape
  of the idea, and what the visual spec draws, but in the app it means measuring the board
  in pixels and keeping that in step with a responsive grid through a `ResizeObserver`.
  Per-cell boxes give the same pixels with none of that.
- **Keep the ring on the line and patch the corner.** Tried three ways across four drafts.
  Each fixed one symptom and broke another.
- **Darken `--cell-sel-ring`** so it cannot fuse with the cage line. Not taken: the gap
  separates them, and the darker tint stops the selection reading as its own cage.
  `specs/cell-states.md` §8 records the numbers.
