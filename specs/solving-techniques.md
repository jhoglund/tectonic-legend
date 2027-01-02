# Solving-techniques spec

> The catalogue of deductive techniques the hint engine should use, ordered from cheap-and-human to last-resort. The guiding rule: **a logic hint should explain a deduction, not narrate a trial-and-error search.**

**Last updated:** 2026-08-23
**Source:** the technique names and the group rule come from Dav Data's
[Solving Tectonic puzzles](https://www.davdata.nl/math/tectonicsolving.html), the page this
catalogue was originally built from. Its terms *flip-flop*, *equality* and *group* are kept
here deliberately so the two can be read side by side. Cross-checked against
[Sander Huisman's Wolfram Community write-up](https://community.wolfram.com/groups/-/m/t/1077888),
which covers the same ground in solver terms (neighbour elimination, hidden singles,
pointing pairs, naked pairs, backtracking).
**Related:** [`ARCHITECTURE.md`](../ARCHITECTURE.md) (hint chain), [`progression.md`](progression.md) (technique mastery)

---

## 1. The two rules everything derives from

Tectonic / Suguru has exactly two constraints:

1. **Cage rule.** A cage of `N` cells contains each of `1…N` exactly once.
2. **Adjacency rule.** Two equal values may not be king-adjacent — orthogonally *or* diagonally.

Every technique below is a consequence of these two. The adjacency rule (diagonals included) is what makes Tectonic deductions different from Sudoku.

---

## 2. Why deductive techniques, not backtracking

The hint engine today (`src/engine/hints.ts`, `findHint`) does three things in order: naked single → hidden single → **contradiction trial**. There is no middle tier — the moment a puzzle needs more than a hidden single, the engine jumps straight to "assume a value, propagate, look for a contradiction." That is cell-by-cell backtracking dressed up as a hint.

A backtracking hint is a poor teacher: it shows *that* a value is wrong, not *why* the board makes it wrong. A human solver almost never backtracks first — they read shapes. The hint engine should do the same: exhaust the deductive tiers below, and only fall back to contradiction trials when none of them fire.

This also keeps the hint honest about difficulty. A puzzle solvable by domination is not "hard" just because the current engine can only crack it by searching.

---

## 3. The technique tiers

Hints are searched top-down; the first technique that fires wins.

| Tier | Technique | Needs filled cells? | Notes |
|------|-----------|---------------------|-------|
| 1 | Naked single | candidates | One candidate left in a cell. *(built)* |
| 1 | Hidden single | candidates | A value with one possible cell in its cage. *(built)* |
| 1 | Last cell in cage | filled | Cage with one empty cell → the missing value. *(no separate code: `computeCandidates` already reduces that cell to a single candidate, so **naked single** solves it. Only the hint wording differs, see §3a.)* |
| 2 | **Cage domination** | **no** | §4 — pure geometry, available from move zero. |
| 2 | Partial domination | filled | §5 — a cell sees some filled cells of a cage. |
| 3 | Naked subset (pair/triple) | candidates | §6, *within one cage.* *(built)* |
| 3 | Hidden subset (pair/triple) | candidates | §6 *(built)* |
| 3 | **Connected group (cross-cage)** | candidates | §6a, the general form; reads across cage lines. *(built 2026-08-23)* |
| 4 | Locked candidates ("sibling pairs") | candidates | §7 *(built)* |
| 5 | Flip-flop / equality | candidates | §8 — advanced; parity chains. |
| 6 | Contradiction trial | — | §9 — last resort. *(built)* |

---

### 3a. Last cell in cage is not a separate technique

Worth recording so nobody builds it twice. When a cage of size `N` has `N-1` cells filled,
`computeCandidates` strips every filled value from the one empty cell, leaving exactly one
candidate. **Naked single already fires.** There is no solving power to add here.

What *is* missing is the explanation: the player is told "only 4 fits here" via an
elimination list, where the natural sentence is "this cage already holds 1, 2, 3 and 5, so
this cell is 4." That is a hint-wording improvement in `buildNakedSingleReason`, not a new
tier.

---

## 4. Cage domination — the headline technique

**Principle.** Call a cell **C** *dominated by* a cage **K** when C is king-adjacent to **every** cell of K. Because K (size `N`) is guaranteed to contain the whole set `{1…N}`, C is king-adjacent to all of those values at once, so:

> C cannot be any value in `1…N`.

Combined with C's own cage (size `M`), C's candidates are `{N+1 … M}`. When `N = M − 1`, C is **solved** outright.

The technique needs **no filled-in numbers** — only the cage shapes. It is the strongest opening move and the one most worth surfacing.

### Which cage shapes have a dominating cell

A cell C dominates K only if every cell of K fits inside C's 3×3 ring (the 8 cells around C). Working through every connected cage shape of size 1–5:

| Cage size | Shapes with a dominating cell | C is excluded from | If C is in a cage of size… |
|-----------|-------------------------------|--------------------|-----------------------------|
| 1 | the single cell | 1 | — (any neighbour ≠ 1) |
| 2 | every domino | 1, 2 → **≥ 3** | 3 → C = **3** |
| 3 | straight tromino **and** L-tromino — both | 1, 2, 3 → **≥ 4** | 4 → C = **4** |
| 4 | **only the L / J tetromino** | 1, 2, 3, 4 → **≥ 5** | 5 → C = **5** |
| 5 | none — a dominated 5-cage would force C ≥ 6 | — | — |

Key results:

- Among **4-cell** cages the L-shape is the *only* dominating shape. The square (O), T, S, Z and bar (I) tetrominoes have no fully-dominating external cell.
- Among **3-cell** cages **both** shapes work — the straight tromino is dominated by the cell centred on the opposite side of its middle; the L-tromino by its inner-corner cell.
- A **5-cell** cage is never dominated by an empty cell in a valid puzzle (it would need a 6). Only partial domination (§5) applies.

The dominating cell sits in the "inner corner" of an L, or directly across the middle of a straight run.

### Worked cases

- **L-tetromino → 5.** The inner-corner cell of a 4-cell L touches all four of `{1,2,3,4}`. If it belongs to a 5-cage it must be 5.
- **L-tromino + 4-cage → 4.** The inner-corner cell of a 3-cell L touches `{1,2,3}`. In a 4-cage it must be 4.
- **Domino + 3-cage → 3.** A cell touching both cells of a 2-cage touches `{1,2}`. In a 3-cage it must be 3.

---

## 5. Partial domination

When C is king-adjacent to *some* cells of a cage and those cells are already **filled** with distinct values `{v₁…vₖ}`, then C ≠ any `vᵢ`. This is ordinary adjacency elimination, but framed as a single readable hint ("this cell already sees the 1, 2 and 3 of that cage") rather than three separate ones.

Unlike §4, partial domination needs filled cells — touching `k` *empty* cells of a cage tells you nothing by size alone, because any value could be in any of them.

---

## 6. Candidate-set logic within a cage

- **Naked subset.** If `k` cells of a cage share exactly the same `k` candidates, those `k` values are locked to those cells — remove them from the cage's other cells. (`k = 2` pair, `k = 3` triple.)
- **Hidden subset.** If `k` values can only go in the same `k` cells of a cage, those cells are limited to those `k` values — remove all other candidates from them.

Naked and hidden subsets are duals; in a small cage (≤ 5) one is usually easier to spot than the other.

---

## 6a. Connected groups, the general rule (built 2026-08-23)

This is the technique the source page treats as its main insight, and the one the engine
was missing. It is why hints used to collapse into contradiction trials.

**Connected.** Two cells are *connected* when they can never hold the same value: they
share a cage, or they are king-adjacent.

**Group.** `k` cells, pairwise connected, whose candidates together span exactly `k`
values. Those `k` values are used up among those `k` cells.

**The rule.** A cell connected to every member of a group cannot hold any group value.

**The refinement, which subsumes it.** A cell connected to *some* members cannot hold a
group value that is **absent from the members it cannot see**, because that value has
nowhere else in the group to live. The full-connection case is just this with an empty
disconnected set.

**Explaining it.** The refinement is the one rule whose sentence cannot stop at the group.
A player reading "C2, C3 and D3 hold 1, 2 and 3, so D4 is not 1" will look for a line
between D4 and C2 and find none, because there is none: the strike works through *where
the 1 can still live*. So the hint must name those cells and say how the target sees them
("the 1 is in C3 or D3. D4 touches both"). "Touches" is only for cells next to
it; for the rest the hint says "shares a cage with". Shipped 2026-12-02 with
[ADR-0023](../docs/decisions/ADR-0023-hint-steps-dim-the-board.md).

The group's own cells get the same care: the hint says they touch each other, share a cage,
or "D2 and D4 share a cage and C3 touches both". It never says "see each other", which hid
which of the two was meant (2027-01-02).

**Why it matters here and not in Sudoku.** A naked subset in Sudoku lives inside one
house. In Tectonic, adjacency connects cells *across cage boundaries*, so a group can span
several cages. The source page calls this out as the property it had overlooked, and the
one that unstuck puzzles its own solver could not finish. Our `nakedSubsetElimination`
(§6) is the special case where every member happens to share a cage.

**As built.** `connectedGroupElimination` in `hints.ts`, run after the cage-local
techniques so existing hint wording stays stable, for `k` of 2 and 3, and skipping groups
that sit wholly inside one cage since §6 already has those. It reports under the
`pair-elimination` mastery slot (§11).

**Measured effect.** Over 12 Expert 5x5 boards, frozen before the change so both engines
solved the *same* boards, contradiction hints fell **17 → 5**, about a 71% cut, with
`pair-elimination` rising 21 → 47. Hard boards were unchanged (235 hints, identical mix):
they never needed a cross-cage group. 8x8 generation time was unaffected.

---

## 7. Locked candidates — the "sibling pair" family

**Principle.** Within cage K, if a value `V` can only land in a set `S` of cells, then any cell **outside K** that is king-adjacent to **every** cell of `S` cannot be `V` — whichever cell of `S` ends up holding `V` kills it for that outside cell.

The common, recognisable case is `|S| = 2`: `V` is confined to two "sibling" cells of a cage, and any cell touching both siblings loses `V`. Larger `S` works the same way but a fully-shared neighbour gets rarer.

This is the cross-cage counterpart of domination: §4 uses a *whole cage* to exclude values; §7 uses the *confined locations of one value*.

**"Only land in" is a claim about the whole cage.** `findDeductiveHint` strikes candidates
cumulatively, so by the time this sentence is written the set `S` may be small only because
earlier strikes emptied the cage's other cells. The sentence is then true of the narrowed
position and false of the board the player is looking at. So every elimination declares
what its sentence reads (`Elimination.reads`), and a hint plays the strikes it quotes
before it quotes them ([ADR-0028](../docs/decisions/ADR-0028-a-hint-shows-the-strikes-it-quotes.md)).
The same holds for the hidden subset of §6 and the partial case of §6a.

**"The only home" is a claim about the whole cage too.** When strikes leave a value one cell
in its cage, the hint shows every strike that took the value off another cell of that cage,
then names the home as its own last step.

---

## 8. Flip-flop / equality (advanced)

When two 2-candidate cages (or two confined pairs) interlock, they force an alternating pattern: the value at one cell determines a chain of forced values, and cells of the same "phase" must hold equal values. That equality can then eliminate candidates elsewhere.

These are parity chains — powerful but hard to render as a short, legible hint. Lower priority than Tiers 1–4; revisit once those are in.

---

## 9. Contradiction trial — last resort only

The existing `findContradictionHint`: assume a candidate, propagate naked/hidden singles, and if a cell runs out of options the candidate is eliminated. Correct, but it explains a *search*, not a deduction.

It stays in the engine as the final fallback **for a stuck player who asks**, and it must run after every deductive tier above. A puzzle that any of Tiers 1 to 4 can crack should never receive a contradiction hint.

**No puzzle requires it any more.** Since [ADR-0021](../docs/decisions/ADR-0021-expert-is-deductive-not-search.md) (2026-08-23) every difficulty is deductive: a carve that needs a contradiction trial is rejected at generation rather than labelled Expert. Expert now means the advanced deductive tier (§6, §6a, §7).

---

## 10. Hint-engine integration

`findHint` should try the techniques in the Tier order of §3, returning the first hit. Concretely, the new deductive passes (last-cell, cage domination, partial domination, subsets, locked candidates) are inserted between the hidden-single pass and the `findContradictionHint` fallback.

Each pass produces the existing `Hint` shape; the `type` union and the `HintChainEntry` roles already in `hints.ts` cover the new explanations (a domination hint is a `target` cell plus `info` entries for the dominating cage).

**Difficulty grading (done 2026-05-18).** The generator grades a puzzle by the hardest technique the hint engine needs — `gradeDifficulty` loops `findHint` and maps its `type` to a tier (naked → Easy, hidden → Medium, domination/pair-elimination → Hard, contradiction → Expert). This replaced the old backtrack-count proxy, so a difficulty label means "needs this technique" (progression.md §2). `solver.ts`'s backtracking solver stays — it still powers the unique-solution check (`countSolutions`).

---

## 11. Technique-slot mapping

`progression.md` §3 defines five mastery slots: `naked-single`, `hidden-single`, `forced-move`, `pair-elimination`, `contradiction-chain`. Before this work the engine emitted only the first two and `contradiction-chain`; `forced-move` and `pair-elimination` were unused names.

Mapping (accepted, as built):

| Slot | Engine technique |
|------|------------------|
| `naked-single` | unchanged |
| `hidden-single` | unchanged (also covers last-cell-in-cage) |
| `forced-move` | **cage domination** (`findDominationHint`) |
| `pair-elimination` | **naked/hidden subsets + locked candidates** (`findDeductiveHint`) |
| `contradiction-chain` | unchanged — the trial fallback |

This keeps the profile schema and the five chips stable. `findDeductiveHint` runs a candidate-elimination loop (§6–§7) and surfaces a hint the instant a strike pins a cell or a value; multi-step deductive chains that never pin anything are still left to the contradiction fallback. `pair-elimination` moves are not yet self-credited by `classifyMove` — a noted follow-up.

**The walkthrough is the whole argument** (ADR-0028). It replays every strike the placement rests on, not just the strikes that landed on the cell it solves. Each strike is drawn on the cell it lands on. The chain is found by walking `Elimination.reads` backwards from the strikes on the target, so it carries what the sentences quote and nothing else. Measured on three expert boards: 2 to 4 steps typically, 7 at worst.

**One group, one step.** When a cell sees every member of a group, and that group uses up all its candidates but one on the board as it stands, the hint says so in one step and strikes them together (`oneGroupPlacement`). If filled cells have already taken some values, the usual opening step comes first.

**How a step is written** (ADR-0035). Every hint is a list of steps, one long or more, and
each step has two parts: `lead`, the facts on the board, and `so`, what follows from them,
shown in bold. Use the same few sentence shapes every time: "In this cage, 3 only fits in E1
or E2. **D2 touches both, so D2 is not 3.**" A step also lists the cells it reads and the
earlier steps it rests on (`uses`), which is what the board draws. The trial fallback and
"Why not?" are steps of the same kind, with their numbers marked `pretend`.

---

## Open questions

- **Clue-density tuning.** Per-tier carve densities (`generator.ts`) are tuned so a carve usually lands on the requested tier. Large-easy was raised to 0.62 on 2026-05-18; 8×8 medium currently generates in ~6 s — acceptable but worth a density pass if it grows.
- **Self-credit for `pair-elimination`.** `classifyMove` credits self-applied naked/hidden singles and domination, but not the subset / locked-candidate techniques (attributing a move to them needs the full elimination loop). Until it does, `pair-elimination` can show `usedCount` but never reaches the `mastered` chip state.
- **Flip-flop hints.** Whether parity chains (§8) are worth the rendering complexity for v1, or deferred.
