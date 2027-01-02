# ADR-0035: While a hint is open, every colour on the board means one thing

**Date:** 2027-01-02
**Status:** Accepted, supersedes [ADR-0015](ADR-0015-notes-as-hint-visual-language.md),
[ADR-0016](ADR-0016-value-set-chip-for-constrained-regions.md) and
[ADR-0029](ADR-0029-role-fills-clear-the-cage-palette.md), and the drawing in
[ADR-0023](ADR-0023-hint-steps-dim-the-board.md),
[ADR-0027](ADR-0027-the-fill-says-it-no-rings.md) and
[ADR-0028](ADR-0028-a-hint-shows-the-strikes-it-quotes.md)
**Source:** [`specs/cell-states.md`](../../specs/cell-states.md) §1. Drawn on a Claude Design
canvas, variants A to F: https://claude.ai/artifact/FFcVKQu64aQR2ur4dvXwQg (private to Jonas)

## Context

Jonas, on a ten-step Expert hint: "Currently it's hard to follow step by step, and what's
happening in the current step. The notes are tiny and hard to see when striked through,
there's a lot of colors and hard to understand what the colors mean, it's hard to understand
what notes are part of a step and of the chain (any step) or not involved in the hint all
together."

A hint drew four role colours over five cage colours, and put its argument in pencil notes
that looked like the player's own.

## Decision

1. **The cages give up their colour while a hint explains itself.** The lines carry cage
   shape. Pencil notes are hidden, and filled cells with no part in the step go grey.
2. **One meaning per colour.** Black is the cell this step is about, blue is its evidence,
   grey is an earlier result it does not use, amber is a number a test only pretends.
3. **Numbers are large.** One that cannot go in a cell is crossed out, not shown with a "not
   equal" sign, which Jonas found harder to understand.
4. **Steps have numbers**, in the corner of the cell each one settled and in a row in the
   card. An earlier result the current step rests on is outlined in both places.
5. **Every hint is a list of steps**, the one-step hints and "Why not?" included. A step says
   the facts first and the conclusion in bold.
6. **The engine decides what each cell is** (`src/engine/hintView.ts`), so the rules can be
   tested without a browser.

## Alternatives

Variants A to E on the canvas kept more of the old board or moved the chain into the card.
Jonas chose A and D to combine, with crossed numbers; F is that combination, and he approved
it after seeing it on seven more hint types and in dark mode.

## Consequences

- The cage colours leave and return as a hint opens and closes.
- The card needs a row for the step numbers, so it is a little taller. On an iPhone SE in the
  Standard layout, the longest sentence we measured has 2px to scroll.
- The role tokens, the region tokens and the dimming tokens are gone.
- Outlines are back, but inside one cell, so the ring defects in `cell-states.md` §6 do not
  apply.

## Amendment, 2027-01-02: show what is already out

Jonas, on the last step of the same hint: "I kind of miss seeing already excluded numbers from
a cell as we walk through. Here I can't see that 2 is the only option left."

Step 1 had said B8 was 1 or 2, and nothing on the board kept it. The cell being solved now
carries its count through every step: what is left, large, over what is out, small and
crossed. He chose that over a row in the card, the number keys, and a layout with all five
numbers the same size. He asked whether other cells need it too. They do where a step counts
their options (a group, or a "Why not?" cell that "can only be 1 or 2"), and not where it is
about one number. The small numbers are about 9px in the Standard layout on a 6x12 board.
