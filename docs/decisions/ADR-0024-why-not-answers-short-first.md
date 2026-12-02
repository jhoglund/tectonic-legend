# ADR-0024: "Why not?" answers short first, and only then offers a trial

**Date:** 2026-12-02
**Status:** Accepted, builds on [ADR-0023](ADR-0023-hint-steps-dim-the-board.md)

## Context

A player stuck on a cell asks the same question every time: *why can't this number go
here?* The game had no way to ask it. The nearest thing, the contradiction chain, answers
a question nobody asked ("here is a cell I can settle by search") and an earlier attempt
at a per-cell version ran to ten or more steps, which is a proof, not an explanation. It
was pulled for that reason.

The failure was not the length. It was the method. The old feature reached for a trial
first, and a trial is open-ended by construction: it asks "does this eventually break?"
and has to play the board out to find out. Most of the time the honest answer is far
shorter, and the board already holds it.

Three questions sit behind the same words, and only the third needs a trial:

1. **Is it taken?** A filled cell in the cage, or touching, already holds that value.
2. **Is it crowded out?** One deduction available right now strikes it.
3. **Is it just not ruled out?** Nothing on the board forbids it. The player is asking
   about the wrong cell, and the useful answer names a cell they *can* settle.

## Decision

**`explainWhyNot` answers in one card wherever it can, and a trial is something the
player steps into, never something they are handed.**

The entry point returns an ordinary `Hint` with `type: 'why_not'` and a `steps`
walkthrough, so the existing stepper and the step-dimming from
[ADR-0023](ADR-0023-hint-steps-dim-the-board.md) render it with no new component.

| Case | Cards | What it says |
|---|---|---|
| Cell already filled | 0 (plain card) | Clear it first. |
| Value past the cage size | 1 | The cage only holds 1 to N. |
| Taken nearby | 1 | Which cell holds it, and whether it is cage or contact. |
| Crowded out | 1 | The deduction's own sentence, unchanged. |
| Not ruled out, no dead end | 1 | Says so, and names the decidable cell. |
| Not ruled out, dead end | 2 to 5 | The redirect, then the trial behind `›`. |

Two things make this honest rather than merely short.

**The crowded-out case is filtered, not guessed.** The four strike producers gained an
optional `StrikeFilter`, so they can be asked "can you strike *this* cell and *this*
value, from the position exactly as it stands" instead of returning the first strike
anywhere. Without the filter the card would print a sound deduction about a different
cell under the player's question. The soundness test fails within six seeds if the filter
is removed, which is how it was checked.

**The trial is capped at three forced moves**, then summarises the rest ("2 more forced
moves follow, and then it dead-ends: D1 has no value left"). Five cards is the ceiling.
The cap is the decision: a player who wants every move of the proof is better served by
playing it out themselves.

The trial frames reuse the step roles, with one addition. `conflict` marks the cell a
trial strands with nothing left, in `--cell-contradiction`. Cells already standing on the
assumption take `blocker`, and `HintStepCell` gained `ghost`, so each trial move shows its
value faintly in place without touching the board.

**Asking costs two taps.** "Why not?" in the hint menu arms the keypad; the next number
asks the question instead of entering a value. Nothing is written to the grid, and
selecting another cell re-points the prompt.

## Consequences

- **Asked about E3 = 3 on the board that prompted this, the answer is five cards**: the
  redirect to D4, three forced moves, and the dead end at D1. The same trial through the
  old chain formatter is seven entries, and nothing caps it.
- **Most answers are one card.** Over six Expert boards, of 397 questions 188 were taken
  already, 17 crowded out, 99 not ruled out at all, and 93 reached a trial.
- **"Nothing rules it out" is a real answer**, not a failure. It is the one that teaches:
  the player learns their question was about the wrong cell, and gets the right one.
- **The keypad has a mode.** It writes a value or asks a question, and the only thing
  distinguishing them is the hint card above it. Watch this if a third mode ever appears.
- **Nothing is revealed.** When the asked cell is itself the decidable one, the card says
  so and sends the player to a logic hint rather than naming the value.
- **The grade ladder gained a tier-5 entry.** `why_not` is a player-requested mode and is
  never returned by the search `gradeDifficulty` walks, so it is mapped above the ladder
  and rejected rather than silently graded, like `reveal` and `candidates`.

## Alternatives considered

- **Always run the trial.** This is what the old feature did. Rejected: it answers a
  one-sentence question with a proof, and it was pulled once already for that.
- **Run the trial, then compress it to a summary.** Rejected: a summary of a search is
  still a search. The player cannot check it, so it buys brevity by giving up the one
  thing an explanation is for.
- **Accept any strike the engine finds next, not one about the asked cell.** Rejected as
  dishonest. It prints a true sentence as the answer to a question it does not answer.
- **A long-press on a candidate note instead of a hint mode.** Rejected for now: the
  candidate grid is not always drawn, so the gesture would be available only sometimes.
  Worth revisiting once notes are more central.
