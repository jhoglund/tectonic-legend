# ADR-0034: A 6×12 grid

**Date:** 2027-01-01
**Status:** Accepted
**Source:** [`PRD.md`](../../PRD.md) (Difficulty picker, Solve view)

## Context

[ADR-0033](ADR-0033-4x8-grid.md) added 4×8, which has large cells but half the puzzle of
an 8×8. Jonas asked for the 6×12 board from the same
[One-handed keyboard layouts](https://claude.ai/artifact/KMKhGe6V7MQfCgA7dey3gt) canvas
as well. At 72 cells it is the longest game in the app.

## Decision

6×12 (six columns, twelve rows) is the fourth and last size in the New puzzle sheet, at
all four difficulties. The daily puzzle stays 5×5.

- **Side keys:** the board takes all the height the title row and toolbar leave, up to
  44px cells. An open hint card covers both of those and has its own close button. Board
  and keys do not move. The card always has room for four lines of text, the
  most a hint step needs. On phones up to 880px tall that takes the nav bar's room, so the
  nav bar hides until the card closes (amended 2027-01-02).
- **Standard:** the board is as tall as it can be with room left for the keys, a hint card
  and the toolbar. That gives 34px cells on an iPhone 17 Air.
- **Generator:** a filled large grid is now carved up to 30 times before another is
  filled. Filling took about 500 ms and carving 2 ms, so one carve per fill wasted nearly
  all the time.
- **Par times** follow the cell count: 210, 420, 840 and 1680 seconds.

Generation time on a Mac, in seconds, median and slowest. 6×12 had 30 seeds before and 60
after, 8×8 had 30 and 40. No run failed.

| Size and difficulty | One carve per fill | Up to 30 |
|---------------------|--------------------|----------|
| 6×12 Medium | 3.5, 17.0 | 0.3, 3.0 |
| 6×12 Hard | 5.6, 26.5 | 0.5, 4.9 |
| 8×8 Medium | 1.5, 10.2 | 0.4, 2.1 |
| 8×8 Hard | 2.0, 23.4 | 0.5, 2.6 |

## Consequences

- The top row is about 101 mm from the thumb joint, against 82 for 8×8 in Side keys and
  124 for 8×8 in Standard. Some of the stretch comes back.
- While a hint is open in Side keys, Check and Clear are out of reach until it closes.
- Cells shrink on shorter phones, to 32px in Side keys and 29px in Standard on an iPhone SE.
- Small grids still get one carve per fill, so a given seed gives the same daily puzzle
  as before.
- Share links use version 2 of the format, and a solve stores its par time, both for the
  reasons in ADR-0033.
