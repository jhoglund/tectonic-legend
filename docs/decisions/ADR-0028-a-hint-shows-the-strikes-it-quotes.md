# ADR-0028: A hint shows every strike it quotes

**Date:** 2026-12-10
**Status:** Accepted
**Source:** [`specs/solving-techniques.md`](../../specs/solving-techniques.md) §7, §10
**Amended:** 2027-01-02, [ADR-0035](ADR-0035-one-meaning-per-hint-colour.md) replaces how a hint is drawn

## Context

Jonas, mid-game at Expert: "I don't get this hint. Why can't 3 go into E1?" The open hint
settled G2 and its last step read "In one cage, 4 can only go in F1 and G3, and each of
those touches G2." The cage is E1, F1, F2, F3, G3. On the board in front of him 4 was
still live in E1 and F3 as well, so the sentence was plainly false of what he could see,
and the only way to accept it was on trust.

The cause is in `findDeductiveHint`. It strikes candidates in a loop over a working copy
of the candidate grid, and each technique writes its sentence from that copy. By the time
the sentence above was written, earlier strikes in the same loop had taken 4 off E1 and
F3. `elimSteps` then showed only the strikes that landed on the hint's own cell, so the
strikes that made the sentence true never reached the player.

That is the hint engine failing at the one thing it is for. A hint that cannot be checked
against the board teaches nothing, and a player who checks it finds it wrong.

## Decision

**A hint shows every strike its sentences quote, in the order they were made.** Each
elimination now declares `reads`: the cells whose candidates its sentence quantifies over,
and which of their values matter. Walking that relation backwards gives the strikes a
placement rests on, and the walkthrough plays all of them, not just the ones that landed
on the cell it solves.

A strike away from that cell crosses its value **in its own cell's note grid** and leaves
the target's grid alone, because what it settles is that other cell. The single-home
placement has no walkthrough, so its prerequisites go in front of its reason as sentences.

## Consequences

- Enables: every sentence in a walkthrough is true of the board as the player sees it at
  that step. Jonas's question is now answered inside the hint, as step 6 of 7: "In one
  cage, 4 can only go in D1, D2 and E2, and each of those touches E1. So E1 cannot be 4."
- Implies: walkthroughs get longer. On the three expert boards measured, a stepped hint
  runs 2 to 4 steps and the worst is 7, against 1 to 3 before.
- Implies: a new technique must declare `reads` honestly, or its sentence can quote a
  narrowing the player never saw. The invariant is tested, not just documented.
- Implies: `HintStepCell` carries `crossedCandidates`, so the board can strike a candidate
  in a cell other than the hint's target (`specs/cell-states.md` §5).
- Precludes: nothing in the engine's reach. The loop still strikes as deeply as it did, so
  `gradeDifficulty` grades the same puzzles the same way. Refusing deep chains instead
  would have been the small change, and it would have pushed expert boards onto the
  contradiction fallback that [ADR-0021](ADR-0021-expert-is-deductive-not-search.md) got
  them off.

## Amended 2027-01-01: one group is one step

A walkthrough replayed every strike its sentences quoted, even when one sentence covered
the whole placement. On a 6x12 board A1, A2 and B2 held 1, 2 and 4 between them and A3 saw
all three, so A3 was 3. The hint took four steps, the first about B2. Now, when one group
on the untouched board leaves the cell a single value, the hint makes that one claim. The
rule above still holds: the sentence quotes nothing the player cannot see.

## Amended 2027-01-01: an only home is argued for the whole cage

"That makes F1 the only home for 1 in its cage" is a claim about every open cell of the
cage, but the hint argued only the last one to lose its 1. Jonas asked why 1 could not go
in E1: the engine had ruled it out, and the text did not say so. The hint now shows every
strike that took the value off a cell of the cage. That is too much for one message, so
this placement is a walkthrough too, and its last step names the cells that are out and
the home that is left.

## Alternatives considered

**Only offer a placement whose strikes hold against the untouched board.** Two lines in
the loop. It throws away the deductions that make Expert expert: the G2 hint above is
sound, and under this rule the board would have answered with a contradiction trial
instead, which explains a search rather than a deduction (§9). Rejected.

**Reword the sentence to hedge.** "4 can only go in F1 and G3 once the others are ruled
out" is true and teaches nothing: the player still cannot see the ruling out. Rejected.
