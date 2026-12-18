# ADR-0031: The number keys stay while a hint is open

**Date:** 2026-12-18
**Status:** Accepted
**Supersedes:** [ADR-0030](ADR-0030-hint-card-takes-the-keypads-place.md)
**Source:** [`PRD.md`](../../PRD.md) (Solve view)

## Context

[ADR-0030](ADR-0030-hint-card-takes-the-keypads-place.md) moved the hint card out from
behind the tab bar by giving it the keypad's place. Jonas, the same day: "I missed that
the number keys was removed in A. So, go with B but with A hint button." A player reading
a hint has to be able to type what it taught them.

He then chose between two versions of that on the
[Hint card placement](https://claude.ai/artifact/7t4TG6Np8kjMueogqdik2J) canvas.

## Decision

The number keys are one row of rectangular keys, 56px tall, and they and the toolbar sit
right under the board. Opening a hint grows the card between the two: the keys keep their
shape and drop to 44px, and the toolbar slides down as the card opens and back up as it
closes (`motion-slow`). Every kind of hint uses this one layout, the "Why not?"
prompt included.

These parts of ADR-0030 stand:

- The Hint button fills with the brand colour, shows a cross and closes the card, which
  points at it. The card has no Skip.
- The board does not move when a hint opens. A step longer than the card scrolls inside it.
- The timer sits under the title and the developer link in the nav bar.
- Clearing cells closes an open hint, because its argument was about a board that is gone.

"Place 5 in E3" is gone. It stood in for the missing keys, and the hint already selects
the cell, so the answer is one key away.

## Alternatives

**Round keys, with the answer key lit on the last step** (B3). The keys keep their shape,
but the keypad gives the answer away.

**A toolbar pinned to the tab bar**, so the Hint button never moves. It shipped in build 14
and left the round keys floating in an empty gap whenever no hint was open, which is most
of the time.

## Consequences

- The card shows about four lines. Of 2,558 hint texts the engine produced on generated
  Expert boards, about 99% were 150 characters or shorter, which is roughly that.
- On a phone as short as an iPhone SE, board, keys, card and toolbar do not fit together.
  The page scrolls the card clear of the tab bar when it opens.
- The Hint button moves when tapped. The card growing into the space it left says why.
- The step track is gone from the card; "2 of 3" carries the position.
