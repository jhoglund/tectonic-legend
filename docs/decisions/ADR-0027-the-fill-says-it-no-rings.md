# ADR-0027: The fill says it. The board draws no rings

**Date:** 2026-12-05
**Status:** Accepted, supersedes [ADR-0026](ADR-0026-ring-is-an-outline-measured-from-the-line.md)
and the geometry in [ADR-0025](ADR-0025-one-ring-geometry.md)
**Source:** [`specs/cell-states.md`](../../specs/cell-states.md)
**Amended:** 2027-01-02, [ADR-0035](ADR-0035-one-meaning-per-hint-colour.md) replaces how a hint is drawn

## Context

ADR-0026 got the ring geometry right, and the rings still looked wrong. Jonas, playing the
build: a teal selection ring on the gold cursor cell, which is the one cell whose fill
already says everything a ring could.

Pulling on that found no ring with a job the fill could not do. A step dims every cell it
does not name, so a named cell's fill is already the loudest thing on the board; the hint
subject's and the region's fills are too. A ring on top of that is a second way of saying
one thing.

And rings are expensive to say it with. They are four bands of colour squeezed into the
few pixels either side of a grid line, where two layers are always competing for the same
pixels. Sixteen defects in three days, all of that family: rings swallowing the grid,
notched bends, a 1px line cutting the frame, a dark ring fusing with the cage line, a gap
even on two sides and three times too wide on the other two, a run that stepped where the
line beside it changed weight.

## Decision

**Every state that used to be ringed is said with the cell's fill, and exactly one thing
owns the fill**, by the order in `specs/cell-states.md` §1: error, hint subject, the
step's role, the region, the cursor, the cage. A louder claim replaces a quieter one
rather than stacking on it.

**A role's fill is mixed over the board, not over the cage.** Mixed into the cage, one
role wears five faces across a board and stops reading as one thing. The cage is what is
given up for that, and during a step the role is the louder fact.

**The cursor is gold, the same on every cage.** It replaced a darker tint of the cell's
own cage: with no ring to carry the cursor, the fill is the only mark it has, and a tint
that changes with the cage under it is too quiet to be that mark. Where something louder
has the fill, the cursor shrinks to a small gold dot in the cell's bottom-right corner,
ringed so it reads on the amber assumption fill too.

**While a step is open, every grid line on the board goes to the dim ink** (defect 13 was
fixed by dimming a *named* cell's own lines; this goes the rest of the way). One weight of
line everywhere, so the fills are the only thing at full strength and a named cell is not
fenced off by four darker sides. A cell the step does not name therefore cannot fade
whole, which would dim an already dim line twice: it mixes its fill down and fades its
content instead.

## Consequences

- **Sixteen defects go with the rings**, and so does the machinery that caused them:
  `ringInset`, `sideInset`, `ringShadow`, `bendLegs`, `RingBend`, `RingEdges`,
  `HighlightSides`, `runEdge`, `runEdges`, the `cell-ring-in` keyframes and the
  `--ring-width` / `--ring-gap` tokens. `Cell.tsx` lost about 150 lines and `Board.tsx`
  about 140.
- **The content box shrinks** from 8px to 5px (the widest grid line plus a margin), so
  digits sit larger in the cell. Still one box in every cell, so a hint appearing cannot
  shift a digit.
- **A highlight set reads as one thing by sharing a fill**, not by dropping the lines
  between its cells. The grid now has no exception at all: every boundary carries its
  line.
- **The cage is lost under a role.** Accepted, as above. If a step ever has to argue about
  cages, it will need a mark that is not the fill.
- **A new state is a fill colour and a place in the precedence list.** Nothing else.
- **The visual-spec artifact for `cell-states.md` is stale** (it draws rings) and is not
  linked from the spec any more.

## Amended 2026-12-10

The gold dot is not drawn on the cell the hint is about: that cell prints the deduction,
and the dot was one mark too many on the one cell the player is reading. It still marks
the cursor on any other cell a step has named. Dimming every grid line, decided here, is
narrowed to the inner lines by the amendment to
[ADR-0023](ADR-0023-hint-steps-dim-the-board.md) of the same date; `--border-cage-dim` is
gone with it.

## Alternatives considered

- **Keep the rings and recolour the selection ring** so it does not clash with the gold.
  That is the fix for the symptom Jonas reported, and leaves fifteen other defects' worth
  of geometry in place to cause the sixteenth.
- **Ringless but with the cursor as a tint of its own cage**, the old "Soft tint". Too
  quiet once it is the only mark the cursor has.
- **Keep the cursor's fill on a cell a step has named**, and let the role go. Rejected:
  what the step is saying about that cell is the reason the board is open. The cursor only
  has to be findable, which the dot does.
