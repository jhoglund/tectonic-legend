# ADR-0033: A 4×8 grid

**Date:** 2027-01-01
**Status:** Accepted
**Source:** [`PRD.md`](../../PRD.md) (Difficulty picker, Solve view)

## Context

[ADR-0032](ADR-0032-side-keys-and-playing-hand.md) brought the board nearer the thumb
but shrank the 8×8 cells to 41px on an iPhone 17 Air. Jonas chose 4×8 as the next step
from the mockups on the
[One-handed keyboard layouts](https://claude.ai/artifact/KMKhGe6V7MQfCgA7dey3gt) canvas.
Four columns leave room for large cells beside the keys.

## Decision

4×8 (four columns, eight rows) is a third size in the New puzzle sheet, between 5×5 and
8×8, at all four difficulties. The daily puzzle stays 5×5.

- **Side keys:** 52px cells where the phone has the height, never under 41px. The board
  stays against the keys. Undo and Notes head the key column, so the toolbar holds Hint,
  Check and Clear.
- **Standard:** the board is as tall as an 8×8 one and centred, so nothing else moves.
- **Generator:** it uses the small-board settings. 100 seeds per difficulty all gave a
  puzzle, the slowest in 0.3 s on a Mac.
- **Par times** sit between the other two sizes by cell count: 80, 160, 320 and 640
  seconds.

## Consequences

- A 4×8 share link carries version 2 of the format. Older builds turn it away instead of
  drawing the wrong board. Links for the square sizes do not change.
- A 4×8 solve stores its par time. The profile syncs, and a build from before this one has
  no par for 4×8 and would fail looking it up.
- An older build does not list an unfinished 4×8 puzzle.
- A 4×8 puzzle has half the cells of an 8×8, so it is a shorter game. 8×8 stays.
- Another size needs an entry in `GRID_SIZES`, in the par times and in the share format.
  The stored par should then cover that size as well.
