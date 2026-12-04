# ADR-0025: Every ring on the board is drawn the same way

**Date:** 2026-12-04
**Status:** Accepted, supersedes the drawing half of
[ADR-0023](ADR-0023-hint-steps-dim-the-board.md)'s amendments

## Context

Four things ring a cell: the selection, a notes hint
([ADR-0015](ADR-0015-notes-as-hint-visual-language.md)), a constrained region
([ADR-0016](ADR-0016-value-set-chip-for-constrained-regions.md)) and a hint step's
highlight ([ADR-0023](ADR-0023-hint-steps-dim-the-board.md)). Each grew its own copy of
the same box-shadow stack, and the copies drifted. Play turned up three faults in one
session, each in a different copy:

- the selection ring read as a box with its bottom missing,
- every ring showed a notch at its bottom-right corner, with the grid line through it,
- a highlighted cell's ring was painted over by the neighbour it hangs on.

Grid lines are inset box-shadows, not borders, and an interior line belongs to the cell
below or to the right of it. So a ring that wants to sit *on* that line has to reach into
its neighbour. Each copy did that with an outset box-shadow, which is where the faults
came from: an outset shadow is the whole box shifted, so the right one covers the cell's
full height, the bottom one its full width, and neither covers the square diagonally
outside the cell.

## Decision

**One helper, `ringLayer(color, width, sides, borders)`, draws all four rings.** They
differ in colour, in width (2px for the selection, 3px for the rest) and in which sides
they draw. Nothing else.

Each side is an inset of the layer's own box, and the box is stretched `width` past the
cell on an interior right or bottom edge. The reach into the neighbour is the box, not a
shifted copy of it, so the four sides are sides of one rectangle and the corners meet. On
the board frame the cell draws the line itself, so there is nothing to stretch over.

**A selected cell is outlined on all four sides.** It used to skip an edge inside its own
cage, leaving the pale 1px gridline to stand in for the ring, on the theory that the
selection should still read as part of its region. On a board it reads as a box with a
side missing. The region is legible from the cage fill without help.

**Rings stack by what they mean, not by position in the row.** The roles of a hint step
are ordered `conclusion` above `contradiction` above `deduction` above `assumption`, so
the cell a step is about keeps its ring where two highlighted cells touch.

## Consequences

- **A new ring is a call, not a copy.** The next one that needs a different colour or a
  skipped side gets them as arguments, and inherits the corner and overhang behaviour.
- **`rightEdge` / `bottomEdge` are gone from `CellBorders`.** They existed only so a ring
  could skip an edge inside its own cage, which no ring does any more.
- **A set of cells still reads as one shape**, because `sides` is per cell: the hint-step
  highlight skips an edge it shares with a cell in the same highlight, and that is now the
  only reason any side is skipped.
- **Two rings of different roles meeting still draw two lines.** Two claims, two colours.
- **The widths stay different.** 2px for selection against 3px for the rest is what tells
  "you are here" from "look at this", so the helper takes a width rather than fixing one.

## Alternatives considered

- **Keep the outset shadows and patch the corner with a fifth shadow.** Rejected: it fixes
  the notch and leaves the neighbour-overlap and the four copies.
- **Draw the ring with `outline` instead.** Rejected: an outline cannot be drawn per side,
  and three of the four rings need that.
- **Let the neighbour draw the shared edge.** Rejected: a cell would have to know which of
  its neighbours is ringed and in what colour, which is the dimming machinery inside out.
