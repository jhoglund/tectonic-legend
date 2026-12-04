# ADR-0023: A hint step names its cells, and the board dims to them

**Date:** 2026-12-02
**Status:** Accepted, extends [ADR-0015](ADR-0015-notes-as-hint-visual-language.md) and [ADR-0016](ADR-0016-value-set-chip-for-constrained-regions.md)

## Context

A stepped pair-elimination hint ([ADR-0015](ADR-0015-notes-as-hint-visual-language.md))
crosses candidates off the target cell one step at a time and prints a sentence for each
step. The sentence names cells; the board does not point at them. The player reads "Cells
C2, C3 and D3 see each other" and then has to find three coordinates on a 64-cell grid by
eye before the claim means anything.

Two problems surfaced together while reading a real Expert board:

**The sentence was incomplete.** `connectedGroupElimination` implements the refinement in
`solving-techniques.md` §6a: a cell connected to *some* group members loses a value that
is absent from the members it *cannot* see. The code checks exactly that. The sentence
only said the group holds those values, then jumped to the conclusion, so it read as a
claim about a cell the target cannot even see. The deduction was sound and the
explanation was a non sequitur.

**The board stayed flat.** Everything the step talked about looked like everything it did
not. The contradiction stepper already had the answer: `cellOverlays` rings the cells of
the current chain step and dims the rest. Nothing fed that machinery from an elimination.

## Decision

**Every elimination carries the cells its sentence names, and the board dims to them.**

`Elimination` and each frame of a `steps` walkthrough gain `cells: HintStepCell[]`, with
three roles:

| Role | Means | Ring |
|---|---|---|
| `target` | the cell being struck | `--cell-conclusion` |
| `support` | an empty cell whose candidates carry the argument | `--cell-deduction` |
| `blocker` | a filled cell whose value rules something out | `--cell-assumption` |

All four strike producers fill it through one `stepCells` helper, so a cell never draws
two rings. The opening step of a walkthrough ("D4 starts open to 1–5…") marks the filled
cells that take those values, which until now were named in prose only.

`SolvingScreen` builds `cellOverlays` from the current step, reusing the contradiction
stepper's path, so a dimmed board costs no new rendering. **It does not accumulate.** The
contradiction chain builds a story and keeps earlier links lit; an elimination makes one
self-contained claim per step, so each step stands alone.

The sentence is completed at the same time: the refinement now names where the value can
still live and says the target touches those cells. The leap it used to make is the
missing clause, not a missing rule.

## Consequences

- **The picture and the sentence agree.** Step 1 of the example board lights D4 and the
  six filled cells that block 2, 4 and 5; step 2 lights D4 and the trio. 57 and 60 of the
  64 cells dim, respectively.
- **The candidate-note grid survives the dimming.** `Board` used to suppress a notes hint
  whenever overlays were present, because only the contradiction chain produced overlays
  and it never carries notes. The target cell now needs both at once.
- **No new design tokens.** The roles map onto the four chain tokens
  (design-tokens §4), so both walkthroughs read the same way and dark mode is already
  handled.
- **Every future technique inherits it.** A new strike producer must supply its cells, and
  the compiler says so. That is deliberate: a technique that cannot name the cells it
  leans on cannot explain itself either.
- **The roles are about argument, not chain position.** `assumption` means "filled cell in
  the way" here and "the cell we guessed" in a contradiction chain. Same colour, different
  sentence. Accepted because the player meets one walkthrough at a time, but it is the
  first place to look if the two ever appear together.

## Amended 2026-12-02: the ring is a layer, and it belongs to the set

First play found the decision sound and the drawing wrong (backlog I13, now closed).
Three defects, one cause: a highlight was a box-shadow on the cell itself, so it knew
nothing about its neighbours and nothing about the layers above it.

- **The target cell's green ring was buried.** Not by the cage borders, as first
  reported, but by the ADR-0015 hint ring: that is a positioned child, so it paints above
  every box-shadow on the parent no matter what order they are listed in. Only the bottom
  edge showed, where the child's outset segment left the parent's inset visible. The
  highlight ring is now a raised child layer of its own and **replaces** the hint ring on
  any cell it owns, rather than stacking under it.
- **Two touching cells drew two rings.** Each cell ringed itself, so a shared edge got
  two lines side by side. A highlighted cell now skips any edge it shares with a cell in
  the *same* highlight (`HighlightSides`, computed in `Board`), so a set of cells reads as
  one shape. Two different roles meeting still draw two lines, which is right: they are
  two different claims and two different colours.
- **Support cells showed no candidates.** A step said "C2, C3 and D3 can only hold 1, 2
  and 3 between them" and those cells were blank, so the claim could not be checked,
  which is the very thing this ADR set out to fix. `HintStepCell` now carries
  `candidates`, taken from the live candidate sets at the moment the strike is made, and
  any cell a step names can draw a candidate grid. A ghost value wins over the grid, so a
  cell a trial is standing on shows the assumed value instead.

## Amended 2026-12-03: the overhang is a box, and roles stack

Second play found two more drawing faults, both from the same habit of drawing an edge
as an outset box-shadow.

- **A ring's overhang was painted over by the neighbour it hangs on.** Every highlighted
  cell was raised to the same z-index, so the later cell in the row won. On the board
  that prompted this, D4's green right edge vanished under E4's amber, burying the one
  cell the step is about. Roles now stack: `conclusion` above `contradiction` above
  `deduction` above `assumption`. The struck cell is the point of every step, so it sits
  highest and its ring closes.
- **The bottom-right corner was a notch.** An outset box-shadow is a copy of the box
  shifted whole, so the right one covered the full height and the bottom one the full
  width, and neither covered the 3px square diagonally outside the cell. The grid line
  behind showed through at the corner of every ring. The ring layer now carries its own
  overhang: the span is stretched 3px past the cell on an interior right or bottom edge
  and draws all four sides as insets of that one box, so the corners meet.

The selection, hint and region rings still use the outset geometry and still notch at the
corner. Left alone deliberately: they ring one cell at a time, where the fault is far less
visible, and changing them is not what this ADR is about.

Both amendments are superseded by [ADR-0025](ADR-0025-one-ring-geometry.md), which gives
all four rings one geometry and one stacking order instead of patching them one at a time.

## Alternatives considered

- **Reuse `regions` (ADR-0016) for the group.** It already draws a set of cells with a
  value-set chip. Rejected: `regions` is a property of the whole hint, not of a step, and
  it says "these cells hold this set", which is only one of the three roles a step needs.
- **Accumulate like the contradiction chain.** Rejected: by the last step the board would
  be lit everywhere the walkthrough had ever pointed, which is the flat board again.
- **Fix only the sentence.** Rejected. It was the smaller half. The reading problem was
  that a correct sentence still made the player hunt for coordinates, and three rounds of
  "why can't X be Y?" on one hint came from the board, not the prose.
