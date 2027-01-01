# ADR-0032: A Side keys layout, for either hand

**Date:** 2026-12-29
**Status:** Accepted
**Source:** [`PRD.md`](../../PRD.md) (Solve view, Settings)

## Context

Jonas, playing on an iPhone 17 Air: his right thumb hurts from stretching to the board's
top row. The Standard layout puts the board at the top of the screen and leaves about
170px empty under the toolbar, so the farthest cell is about 124 mm from the thumb joint
(taking the joint to be at the lower right edge of the screen).

He chose from playable mockups on the
[One-handed keyboard layouts](https://claude.ai/artifact/KMKhGe6V7MQfCgA7dey3gt) canvas.

## Decision

The player picks a layout and a playing hand. **Standard** ([ADR-0031](ADR-0031-number-keys-stay-under-a-hint.md))
stays the default and is the same for both hands. **Side keys** is new:

- The board rests on the tab bar, with the number keys in a column beside it on the
  playing hand's side and the toolbar over both. The farthest cell is about 82 mm away.
- The toolbar runs so that Notes, then Hint, sit nearest the thumb.
- The title, timer and Pause sit just over the toolbar. A hint card takes that room and
  they return to the nav bar, so opening a hint moves neither board, keys nor toolbar.

The picker is in Settings and in the pause sheet, so switching does not leave the puzzle.

**The choice stays on the device**, in its own `localStorage` key, not in the player
profile. The profile syncs as one blob and the newest `updatedAt` wins
([ADR-0020](ADR-0020-sync-off-supabase-cloudflare-worker.md)), so a layout change could
overwrite progress made on another device. It is also a fact about one phone and one hand.

## Alternatives

**Low board**: the full-size board moved down, keys under it. About 96 mm. Cells keep
their size, but the top row is still a stretch.

**Thumb pad**: slide on a pad to move the cursor. No reach at all, but a new gesture to
learn.

**Taller, narrower grids** (6×12, 4×8) with side keys. 6×12 brings the stretch back
(about 101 mm). 4×8 reaches no better than 8×8 (about 80 mm) and halves the puzzle.
[ADR-0033](ADR-0033-4x8-grid.md) later added 4×8 for its larger cells,
and [ADR-0034](ADR-0034-6x12-grid.md) added 6×12.

## Consequences

- On the Air an 8×8 cell shrinks from 48 to 41px, and on a 375px-wide phone to 35px. Both
  are under the 44px touch minimum, which is one reason Standard stays the default.
- Two solving layouts to keep working. They share the board, keys, toolbar and card;
  only the arrangement differs.
- The Newcomer tutorials keep their own layout.
