# Cell states

The single source of truth for what one board cell looks like in every state, and for the
rules that decide what happens when two states meet. Read this before touching
`src/components/Cell.tsx`, `src/components/cellBorders.ts` or the board rules in
`src/index.css`.

**Status: accepted** 2026-12-04, rings removed 2026-12-05, hint states replaced 2027-01-02
([ADR-0035](../docs/decisions/ADR-0035-one-meaning-per-hint-colour.md)). Sections 1 to 4
are the rules the code follows. Section 5 lists the states to draw, section 6 the defects
the rings caused and section 7 what the board is checked against. Section 8 is the ring
geometry as it stood, kept because the defect list refers to it.

---

## 1. The state model

A cell carries two things. They combine, so a cell can be both at once.

**Fill** says what the cell is. **Exactly one thing owns it**, in this order. A louder
claim replaces a quieter one rather than stacking on it.

| Fill | When | Value |
|---|---|---|
| Error | the entered value conflicts | `bg-red-200` |
| Hint | a hint is open and says something about this cell | by role, below |
| Marked | a tutorial points at this cell | `bg-amber-300` |
| Cursor | the player's cursor is here | `--cell-cursor`, gold, the same on every cage |
| Cage | everything else | `--cell-fill` from the `.cage-N` class |

**Content** says what is printed: the hint's marks if it has any for this cell, else the
value, else the player's notes, else nothing. While a hint explains itself, pencil notes
are hidden on the whole board. They come back when it closes.

### While a hint is open

A hint that argues something takes the **whole board**. Cage colours go, every cell gets
one of the roles below, and no colour means two things. `hintBoardView` in
`src/engine/hintView.ts` picks the role; `HintMarks.tsx` only paints it.

| Role | The cell is | Drawn as |
|---|---|---|
| `now` | the one this step is about | black (white in dark mode), with its number, its crossed number, or the numbers it can still hold |
| `evidence` | where the number can still go, or one of a group | blue fill, blue numbers |
| `rest` | another cell of the cage being searched | pale blue, its number crossed if it is open |
| `blocker` | a filled cell that rules the number out | strong ink, no fill |
| `used` | an earlier result this step rests on | blue outline, its number crossed |
| `past` | an earlier result this step does not rest on | grey fill, its number crossed |
| `pretend` | a number a test has put there for now | amber, dashed; solid when this step rests on it |
| `tested` | the cell whose number the test ruled out | amber dashed, its number crossed |
| `goal` | the cell the hint is for, not settled yet | its count so far, or `?` before any |
| `idle` | no part of this step | no fill; a filled cell's number goes grey |

- **A number that cannot go in a cell is drawn large and crossed out.** Never as a pencil
  note, and never with a "not equal" sign: Jonas found the sign harder to read.
- **A cell the argument counts down shows the whole count**: what it can still be, large, over
  the numbers that are out, small and crossed. That is the cell being solved, from the first
  step that says something about it to the last; a cell of a group ("they are 1, 3 and 4 in
  some order"); and, in "Why not?", a cell that "can only be 1 or 2". On the current cell the
  slash is `--hint-cut` for a number this step rules out. Any other cell shows only the number
  the step is about, since the rest of its numbers play no part.
- **A walkthrough numbers its steps.** A cell settled by a step wears that step's number in
  its corner, two at most (not the current cell when it shows its count, which needs the
  room), and the card shows the same numbers in a row with the same
  colours. A one-step hint shows no numbers.
- **A whole cage's numbers are drawn once**, in a blue bar across the longest run of its
  open cells (a Forced move). In every cell apart they would read as that cell's options.
- **Cage lines keep their weight** and inner lines go faint, so cage shape reads from the
  lines alone. A step often turns on which cage a cell is in.
- **The cursor shrinks to a gold dot** in the bottom-right corner, ringed in
  `--cell-cursor-mark`. It is left off the `now` cell and off the cell the hint is for.

A hint that argues nothing (Show candidates, Reveal, the "Why not?" question) marks its own
cell as `now` and leaves the rest of the board as it was.

### No rings, and no focus ring

**The board draws no rings.** Everything a ring used to say is said with the fill. The
outlines of the `used`, `pretend` and `tested` roles are not rings in this sense: each is a
border inside one cell, clear of its grid lines, so it has no neighbour to collide with. The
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

Every digit and pencil note sits in a box inset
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
| any | any, while a hint explains itself | the same line, in `--hint-inner-line` or `--hint-cage-line` |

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

**Hint:** each role in section 1, in light and dark; `now` with a number, a crossed number,
two to four numbers, and a count with one to four numbers out; a cell with two step numbers; the blue bar across and down; the
gold dot on a cell the step has named.

**Adjacency:** `evidence` beside `rest`; `used` beside `now`; a filled cell beside a plain
cell of another cage.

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
5. **The grid reads evenly while a hint is open.** Every inner line is `--hint-inner-line`
   and every cage line `--hint-cage-line`, whatever the cells beside it are doing.
6. **One current cell.** Each step has exactly one `now` cell, and every step number drawn
   as used on the board is drawn as used in the card's row (`hintView.test.ts`).
7. **The cursor is findable on every cage.** On a plain board, in both modes. In dark mode
   that is at least 3:1 in luminance against each of the five cages; in light mode the
   cages are pale pastels, so the cursor carries it on saturation instead and the check is
   by eye on all five.
8. **The cursor survives a step.** On a cell the step has named, the gold dot is visible
   against that role's fill, the amber one included.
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
region, the selection) and a cell drew at most one.

`--cell-sel-ring` was `oklch(from var(--cell-fill) calc(l - 0.38) calc(c * 2.1) h)`.
Against `--border-cage` at 54% lightness that gave, per cage: 58.5%, **54%**, 50%, 50.5%,
58.5% in light mode. Cage 2 was identical to the cage line, which is defect 10; the gap
was doing all the separating.
