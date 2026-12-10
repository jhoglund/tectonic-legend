# Cell states

The single source of truth for what one board cell looks like in every state, and for the
rules that decide what happens when two states meet. Read this before touching
`src/components/Cell.tsx`, `src/components/cellBorders.ts` or the board rules in
`src/index.css`.

**Status: accepted** 2026-12-04, rings removed 2026-12-05. Sections 1 to 4 are the rules
the code follows. Section 5 lists the states to draw, section 6 the defects the rings
caused and section 7 what the board is checked against. Section 8 is the ring geometry as
it stood, kept because the defect list refers to it.

---

## 1. The state model

A cell carries two things. They combine, so a cell can be both at once.

**Fill** says what the cell is. **Exactly one thing owns it**, in this order. A louder
claim replaces a quieter one rather than stacking on it.

| Fill | When | Value |
|---|---|---|
| Error | the entered value conflicts | `bg-red-200` |
| Hinted | this cell is the hint's subject, with no reasoning printed in it | `bg-amber-300` |
| Role | the current step names this cell | `--cell-<role>-fill` for its role |
| Hint subject | the hint prints its reasoning here | `--cell-conclusion-fill` once the answer is settled, `--cell-assumption-fill` while it is still a candidate list |
| Region | this cell belongs to the hint's constrained region | `--hint-region-fill` |
| Cursor | the player's cursor is here | `--cell-cursor`, gold, the same on every cage |
| Cage | everything else | `--cell-fill` from the `.cage-N` class |

The cursor is the quietest of them, so on a cell something louder has claimed it does not
take the fill at all. It shows as a **small gold dot** in the cell's bottom-right corner
instead, ringed in `--cell-cursor-mark` so it still reads on the amber assumption fill.
What the step is saying about that cell is the reason the board is open; the cursor only
has to be findable.

**Not on the hint's own cell.** That cell prints the running record of the deduction, and
it is the cell the player is reading on every step. A gold dot in the corner of it is one
mark too many, and the cursor is findable again the moment the hint closes.

The cursor's gold is one colour the player learns once, not a tint of whatever cage it
lands on. In light mode it separates by saturation, since the cages are pale pastels and
the luminance contrast is only 1.0 to 1.3:1; in dark mode it separates by lightness and
sits at least 3.1:1 from every cage.

**Content** says what is printed. Exactly one applies, in this order:

| Content | When |
|---|---|
| Ghost value | a trial stands on this cell holding that value |
| Hint notes | the hint prints its reasoning in this cell (candidate grid, or a settled answer) |
| Region chip | this cell carries the region's value set |
| Value | the cell holds a number, clue or player entry |
| Player notes | the player has pencilled candidates |
| Nothing | empty |

### Dimming during a step

Dimming is a property of the board, not of the cell: while a stepped hint is open, every
cell the step does not name is dimmed.

**Every inner line on the board goes to the dim ink**, on named and unnamed cells alike:
`--cell-inner-dim`, the ink mixed with the board's background rather than faded over the
cell's own fill. So a named cell is not fenced off by four darker sides.

**Cage lines keep their weight.** A locked-candidate step argues across a cage boundary:
"in one cage, 4 can only go in D1, D2 and E2, and each of those touches E1" only means
anything if the player can see which cage each of those cells is in. Dimming the boundary
hides the fact the sentence turns on. Jonas, reading that step: "Sorry, I missed that E1
was the other cage."

**The cage fills step back.** Every cell still wearing its cage keeps only
`--cage-step-mix` (40%) of its colour for the length of the step. The four role fills and
the five cage pastels share their hues, so a lit cage next to a role fill of the same hue
says the same thing twice: before this, the deduction fill sat 0.027 from the blue cage
in oklab, where the two closest cage colours are 0.054 apart. The lines carry cage shape
while the fills are quiet, and the pastels come back the moment the hint closes
(ADR-0029).

**The cell the hint is about never dims**, even on the steps that argue about somewhere
else. Its note grid is the running record of the deduction, so it has to stay readable
throughout.

**The steps before the current one keep their notes.** Only the step being read wears its
role fills; the cells of earlier steps keep the candidates they were shown with, strike
the ones that have gone since, and go back to their cage colour. The argument accumulates
on the board instead of the board forgetting each step as it leaves it.

That is why a dimmed cell cannot simply fade whole, which is what it used to do: fading
an already dim inner line would dim it twice and the grid would drop out from under the
step.
Instead a dimmed cell **mixes its fill down** by `--dim-mix` toward `--surface-board` and
**fades its content** to `--dim-opacity`.

Mixed rather than faded, for the lines, because a named cell keeps its fill: faded ink
over a full-strength fill lands darker than the same ink over the page, and two faded
lines meeting at a corner stack into a dark square (defects 14 and 15).

### No rings, and no focus ring

**The board draws no rings.** Everything a ring used to say is said with the fill. The
cursor had been ringed only while a hint was open, on the reasoning that a board with
other rings on it needs one for the cursor too; with no rings at all that reason is gone.

Rings went because they are four bands of colour squeezed into the few pixels either side
of a grid line, and almost every defect in section 6 is two layers fighting over those
pixels. The fill has the whole cell and nothing to collide with.

**A cell draws no browser focus ring either** (`[role='gridcell']:focus-visible` is set to
`outline: none` in `src/index.css`). The board uses a roving tabindex, so DOM focus always
sits on the selected cell: an arrow key left the browser drawing its own white-and-orange
box over the cell the fill already marked, in whatever accent colour the machine happened
to be set to. The fill is the focus indicator, and it tracks the arrows because focus and
selection are the same cell. Anything that moves DOM focus onto a cell the fill does not
mark would have to bring its own indicator back.

---

## 2. Grid lines

Three facts about the board decide this:

- A grid line is an inset box-shadow, not a border.
- An interior line belongs to the cell **below** or **to the right** of it, drawn as that
  cell's `top` or `left` inset. A cell's own `bottom` and `right` are drawn only on the
  board frame.
- A line is 2px between two cages (`--border-cage-width`) and 1px inside one cage
  (`--border-inner-width`).

**Rule: the grid is never broken.** Every cage line, inner line and frame segment is drawn
in full, whatever the cells either side of it are doing. The cage structure is the puzzle;
a hint is an overlay on it, and an overlay that erases the board underneath is worse than
no overlay. With the rings gone there is no longer any exception to this: a highlight set
keeps its internal lines, and reads as one thing because its cells share one fill.

**Rule: lines stack by weight.** Inner lines are laid down first and cage lines over them,
so a 1px line can never cut the 2px cage line or the board frame it runs into.

**The cage-corner patch.** Where a cage boundary turns a corner that neither of the cell's
own edges reaches, the cell paints a small cage-coloured square at its top-left to close
the L. Always drawn, since nothing covers a grid line any more.

### The content box

Every digit, candidate note, ghost value and region chip sits in a box inset
`--cell-content-inset` from the cell's edge: **5px**, the widest grid line (2px) plus 3px
of margin. **The same box in every cell**, so a hint appearing or going cannot shift a
digit by a pixel.

The candidate grid divides that box, 3 columns by as many rows as the puzzle's candidate
count needs, rather than taking fixed offsets from the cell edge. A 5x5 board uses two
rows, an 8x8 board three.

### Corners

A board-corner cell rounds that corner by `--radius-card`.

---

## 3. What a boundary looks like

| Left / upper cell | Right / lower cell | Between them |
|---|---|---|
| plain, same cage | plain, same cage | 1px `--cell-inner` |
| plain | plain, other cage | 2px `--border-cage` |
| any | any, during a step | the same line, in the dim ink, whether or not the step names either cell |

Two cells in the same highlight set are told apart from their neighbours by sharing one
fill, not by anything the boundary between them does.

---

## 4. Z-order

Nothing a cell draws reaches outside its own box, so stacking decides nothing. Two rules
remain, for tidiness rather than correctness:

- Inner lines before cage lines, so a 1px line never cuts a 2px one or the frame.
- The cage-corner patch over both.

Cells carry no `z-index`. They used to be raised against each other because a ring reached
into its neighbour to land on the shared grid line, and whichever cell sat higher won the
overlap.

---

## 5. The states to draw

**Resting:** empty inside a cage; empty on a cage boundary; clue; player value; player
notes; board-corner cell.

**Player:** selected empty; selected with a value; selected on a cage boundary; error.

**Hint:** hint subject open (assumption fill, candidate grid); hint subject settled
(conclusion fill, answer); region cell; region cell carrying the chip.

**Step:** each of the four role fills; a role set of three cells in an L; a ghost value
during a trial; a dimmed cell; the cursor's gold dot on a cell the step has named; a
prerequisite step's own crossing, struck in the note grid of the cell it settles rather
than in the hint subject's ([ADR-0028](../docs/decisions/ADR-0028-a-hint-shows-the-strikes-it-quotes.md)).

**Adjacency:** selected beside hint subject; two role fills side by side; a filled cell
beside a plain cell of another cage.

---

## 6. Defects the rings caused

Found by playing, 2026-12-02 to 2026-12-05; 7 to 11 by reading the drafts of this spec.
Almost every one is two layers fighting over the same few pixels at a cell boundary, which
is the case for dropping rings altogether.

1. **A ring's reach was painted over by the neighbour it reached into.** The target cell's
   green vanished under the neighbour's amber.
2. **Every ring notched at its bottom-right corner.** An outset shadow is the box shifted
   whole, so the right and bottom shadows never covered the square diagonally outside the
   cell.
3. **The selection ring was missing its bottom edge**, by an old rule that let the pale
   grid line stand in for the ring inside a cage.
4. **A thinner ring leaked.** A 3px hint ring above a 2px selection ring left a 1px amber
   hairline inside the blue.
5. **Two rings on one cell.** A gold ring drawn inside a green one, which the precedence
   in section 1 forbids outright.
6. **A white hairline between a ring and the cell above it.** Never reproduced.
7. **A ring swallowed the grid around it.** The first draft of this spec dropped the line
   on every boundary a ring touched, so a ringed cell lost the cage structure on its right
   and below.
8. **A highlight set notched at its inner bend.** Where the outline turned a corner across
   a cell, neither that cell nor its neighbours owned the corner square.
9. **An inner line cut the board frame.** A 1px line drawn after the 2px frame ran
   straight through it.
10. **A dark ring fused with the cage line.** The cage line is `oklch(54% 0 0)`. The
    selection ring was the cage fill taken down 0.38 in lightness, which on `--cage-2`
    lands on exactly 54%. Two bands of one lightness, touching, read as a single border
    5px thick, and both the cage boundary and the ring are lost. See section 8.
11. **The gap was even on two sides and three times too wide on the other two.** The fix
    for 8 gave a set one inset measured from the cell, which makes the visible gap the
    inset on the right and bottom but the inset minus the line's width on the top and
    left.
12. **A run of the outline stepped.** Each cell cleared its own line by 1px, so where a
    cage boundary gave way to a within-cage line down the side of a set, the band moved
    1px sideways.
13. **A named cell kept two dark sides during a step.** Dimming faded a cell whole, lines
    included, but a named cell is not dimmed, so its own top and left stayed at full
    strength against its neighbours' faint ones.
14. **Fading those lines by alpha doubled them at the corner.** Two 30% shadows meeting in
    a cell's top-left corner composite to 51% and leave a dark square there. Measured on a
    hint cell: left line `(175,185,200)`, top line `(195,208,230)`, corner `(170,179,194)`.
15. **And left them darker than the lines beside them.** 30% ink over a named cell's
    full-strength fill is not 30% ink over the page, which is what a dimmed cell's line
    composites to: `(175,185,200)` against `(208,208,208)` for the same cage line, so the
    line changed colour where it passed a named cell. 14 and 15 are why the dim colours
    are mixed and opaque, not faded.
16. **A cage corner at the edge of a set was left open.** The patch that closes a cage L
    turning inside a cell was skipped whenever the cell shared its top or left with a
    highlight set.

Found by Jonas in play on 2026-12-05, which ended the rings:

17. **The selection ring looked wrong on the gold fill.** A teal ring on a gold cell, and
    the ring sat on the one cell whose fill already said everything a ring could. Pulling
    on that thread found no ring with a job the fill could not do: the step dims every
    other cell, so a role's fill is already the loudest thing on the board, and a region's
    and the hint subject's fills are too. The rings went, and defects 1 to 16 with them.

---

## 7. Success criteria

Each is checkable on a rendered board, and each is a thing that has actually gone wrong.

1. **One claim per fill.** No cell blends two of the fills in section 1. Reading a cell's
   computed `background-color` gives exactly one of them.
2. **The grid is whole.** Every cage line, inner line and frame segment is drawn in full,
   whatever the cells either side of it are doing. No boundary anywhere is missing a line.
3. **Lines stack by weight.** No 1px inner line cuts a 2px cage line or the board frame.
4. **Content clears the line.** No digit, note or chip touches a grid line, and nothing
   moves when a hint appears or goes.
5. **The grid reads evenly during a step.** No cell shows a line heavier, darker or
   differently tinted than its neighbours' because the step names it, and no corner
   darkens where two lines meet. Checkable without eyes: every line on the board equals
   the ink mixed `--dim-mix` with `--surface`.
6. **A dimmed cell recedes without taking the grid with it.** Its fill is mixed down and
   its content faded; its lines are the same colour as every other line on the board.
7. **The cursor is findable on every cage.** On a plain board, in both modes. In dark mode
   that is at least 3:1 in luminance against each of the five cages; in light mode the
   cages are pale pastels, so the cursor carries it on saturation instead and the check is
   by eye on all five.
8. **The cursor survives a step.** On a cell the step has named, the gold dot is visible
   against that role's fill, the amber assumption fill included.
9. **No white.** No pixel of the page or board background appears between two cells' fills
   at 1x or 2x device pixels. A grid line between them is not a gap; the background is.
10. **Both modes.** 1 to 9 hold in light and dark mode, and on all five cages.
11. **Every state drawn.** Each state in section 5 renders.

Checked at 2x device pixels, because several of these are invisible at 1x.

---

## 8. History: the ring geometry

Kept because the defects above refer to it. None of this is in the code.

A ring was the outline of its region, drawn as one path, `--ring-width` (3px) thick and
drawn inward. The gap to the grid line was measured **from the line, not from the cell**:
a segment whose line lay inside the region stepped in by that line's width plus
`--ring-gap` (1px), a segment whose line lay in the cell outside stepped in by the gap
alone, so the visible distance was the same the whole way round. A straight run of the
outline kept one offset, the largest any of its segments needed, so a run that passed a
cage boundary and then a within-cage line did not step sideways. A boundary between two
cells of the same highlight set carried no grid line, the only boundary on the board that
did not.

Four things could ring a cell (a step's highlight, the hint's subject, a constrained
region, the selection) and a cell drew at most one, by a precedence that is now the fill
order in section 1.

`--cell-sel-ring` was `oklch(from var(--cell-fill) calc(l - 0.38) calc(c * 2.1) h)`.
Against `--border-cage` at 54% lightness that gave, per cage: 58.5%, **54%**, 50%, 50.5%,
58.5% in light mode. Cage 2 was identical to the cage line, which is defect 10; the gap
was doing all the separating.
