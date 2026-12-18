# ADR-0030: The hint card takes the keypad's place

**Date:** 2026-12-18
**Status:** Superseded by [ADR-0031](ADR-0031-number-keys-stay-under-a-hint.md)
**Source:** [`PRD.md`](../../PRD.md) (Solve view)

## Context

Jonas, from his phone: "The Hint card hides below global toolbar forcing me to scroll to
see the hints." The card was the last thing on the solving screen, under the toolbar, so
on an 8×8 board it opened behind the tab bar. Reading a step and seeing the cells it
names needed two scroll positions.

He chose between three clickable mockups
([Hint card placement](https://claude.ai/artifact/7t4TG6Np8kjMueogqdik2J)): the card
takes the keypad's place, the card squeezes in under a smaller keypad, or the tab bar
hides while a hint is open.

## Decision

The space between the board and the toolbar is one slot. It holds the keypad, or the hint
card, which points at the Hint button. The Hint button opens the hint menu, and while a
card is up it fills with the brand colour, shows a cross and closes the card. The card has
no Skip of its own.

Three rules follow from it:

1. **Only a hint with steps or a move to place takes the slot.** A short message
   ("Possible values: 2, 3", or the "Why not?" prompt, which is answered *on* the keypad)
   sits above the keypad and leaves it up.
2. **A hint that proves a move offers it.** The last step ends in "Place 5 in E3", since
   the keypad is not there to type it. The cell was already marked as hinted, so the move
   never counts as self-applied (`specs/progression.md` §3).
3. **Nothing else moves.** The screen fills the height above the tab bar, the toolbar
   rests at the bottom of it, and the coordinate letters' room is kept while they are off.
   A step longer than the card scrolls inside it.

To make the room, the timer moved under the title and the developer link into the nav bar.

## Alternatives

**Keep the keypad and shrink it.** Every control stays live, but the card is left with
four lines and nothing to give on a shorter phone.

**Hide the tab bar.** The card gets its room, but the toolbar drops when a hint opens, so
the button the player just tapped moves away from their finger.

## Consequences

- Entering a number of your own while a walkthrough is open means closing it first. A
  hardware keyboard still types straight through.
- One card component (`HintCard`) replaces `NotesStepper`, `ContradictionStepper` and the
  inline message card.
- Clearing cells now closes an open hint, as undo already did. Its argument was about a
  board that is gone, and it must not offer to place the result.
- On a phone too short for board, card and toolbar together, the page scrolls the card
  clear of the tab bar when it opens.
