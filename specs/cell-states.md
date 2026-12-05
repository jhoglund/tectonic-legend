# Cell states

The single source of truth for what one board cell looks like in every state, and for the
rules that decide what happens when two states meet. Read this before touching
`src/components/Cell.tsx`, `src/components/cellBorders.ts` or any ring in `src/index.css`.

Drawn to scale, state by state, at
<https://claude.ai/artifact/MqZmNo7K9s6LM7PvPedPYZ>. That page generates its drawings from
the rules below, so the two cannot drift apart by accident.

**Status: accepted** 2026-12-04, and built the same day
([ADR-0026](../docs/decisions/ADR-0026-ring-is-an-outline-measured-from-the-line.md)).
Sections 1 to 4 are the rules the code now follows. Section 6 lists the defects this
replaced and section 7 the criteria it was checked against.

---

## 1. The state model

A cell carries three independent things. They combine, so a cell can be all three at once.

**Fill** says whose cell it is. Exactly one applies, in this order:

| Fill | When | Value |
|---|---|---|
| Error | the entered value conflicts | `bg-red-200` |
| Hinted | this cell is the hint's subject | `bg-amber-300` |
| Selected | the player's cursor is here | `.cell-selected`, a darker tint of the cell's own cage |
| Cage | everything else | `--cell-fill` from the `.cage-N` class |

A dimmed cell keeps its fill and fades to `--dim-opacity`, lines and all. Dimming is a
property of the board, not of the cell: during a stepped hint every cell the step does not
name is dimmed. **A cell the step does name paints its own grid lines in the colour a
dimmed line comes out as**, `--border-cage-dim` and `--cell-inner-dim`: the ink mixed with
the board's background, not faded over the cell's own fill. Without that the named cell
carries two dark sides, its own top and left, against two faint ones drawn by its dimmed
neighbours, which is not a border anyone drew. Mixed rather than faded, because a named
cell keeps its fill: faded ink over a full-strength fill lands darker than the same ink
over the page, and two faded lines meeting at a corner stack into a dark square. The ring
is what marks a named cell; the grid stays even.

**Content** says what is printed. Exactly one applies, in this order:

| Content | When |
|---|---|
| Ghost value | a trial stands on this cell holding that value |
| Hint notes | the hint prints its reasoning in this cell (candidate grid, or a settled answer) |
| Region chip | this cell carries the region's value set |
| Value | the cell holds a number, clue or player entry |
| Player notes | the player has pencilled candidates |
| Nothing | empty |

**Ring** says why the cell is worth looking at. **Exactly one ring, or none.** This is the
rule the current code breaks, and section 2 is about it.

| Ring | Colour | Meaning |
|---|---|---|
| Highlight | the role's chain token | this cell's part in the current hint step |
| Hint | `--cell-conclusion` settled, `--cell-assumption` open | this cell is the hint's subject |
| Region | `--cell-deduction` | this cell belongs to the hint's constrained region |
| Selection | `--cell-sel-ring`, a stronger tint of the cell's own cage (darker in light mode, lighter in dark) | the player's cursor is here, **and a hint is open** |

### Precedence

When more than one ring applies to the same cell, the first in this list wins and the
others are not drawn:

1. **Highlight** (a step is making a claim about this cell)
2. **Hint** (the hint's subject)
3. **Region** (membership in a set)
4. **Selection** (where the cursor is)

The cell never draws two. A selected cell that is also the hint's subject shows the hint
ring, because the hint is the louder thing and the fill already says where the cursor is.

**The selection ring is drawn only while a hint is open.** On a plain board the tint is
the only mark on the grid, so it carries the cursor by itself and a ring around it is one
line too many: the player sees a cell boxed off for no reason the board explains. Once a
hint is open the board has other rings to tell apart, and the cursor needs one of its own
so it is read as a mark rather than as a shade of the cage. The tint stays either way.

**A cell draws no browser focus ring either** (`[role='gridcell']:focus-visible` is set to
`outline: none` in `src/index.css`). The board uses a roving tabindex, so DOM focus always
sits on the selected cell: an arrow key left the browser drawing its own white-and-orange
box over the cell the tint already marked, in whatever accent colour the machine happened
to be set to. The tint is the focus indicator, and it tracks the arrows because focus and
selection are the same cell. Anything that moves DOM focus onto a cell the tint does not
mark would have to bring its own indicator back.

---

## 2. The ring geometry

Three facts about the board decide this:

- A grid line is an inset box-shadow, not a border.
- An interior line belongs to the cell **below** or **to the right** of it, drawn as that
  cell's `top` or `left` inset. A cell's own `bottom` and `right` are drawn only on the
  board frame.
- A line is 2px between two cages (`--border-cage-width`) and 1px inside one cage
  (`--border-inner-width`).

**Rule: a ring is the outline of its region, drawn as one path.** The region is one cell,
or a whole highlight set. The outline is `--ring-width` thick and drawn inward. Its corners
are where the offset segments cross, so a turn is a mitre rather than two rectangles that
have to agree about where the corner is. Nothing is stretched past the region, nothing is
drawn outset.

**Rule: the gap is measured from the grid line, not from the cell.** A segment whose line
lies **inside** the region steps in by that line's width plus `--ring-gap`; a segment whose
line lies in the cell **outside** steps in by `--ring-gap` alone. The visible distance
between ring and line is then the same 1px the whole way round.

Those two rules are one decision, and it is the decision the first four drafts got wrong.
Per-cell rectangles cannot satisfy both of the things we want, because a grid line belongs
to the cell below or right of it: it lies inside the region along a cell's top and left and
outside it along the right and bottom. Measure the inset from the cell and the gap comes
out 1px on two sides and 3px on the other two. Measure it from the line and the gap is even
but the rectangles disagree at a corner by the line's width, which shows as a step or a
blob at every bend. A path has neither problem: each segment takes its own offset, and the
corner is wherever the two offset segments happen to cross.

**Rule: a straight run of the outline keeps one offset, the largest any of its segments
needs.** A run can pass two weights of line: a cage boundary beside one cell of it and a
within-cage line beside the next. Giving each cell its own offset clears both by 1px and
steps the band by the difference, which reads as a broken line. One offset per run makes
the band straight, 1px clear of the heaviest line it passes and no closer anywhere. This
holds for a region's cells too, which keep a full ring each: the collinear bands down one
side of a region are one run.

**Rule: the grid is never broken.** Every cage line, inner line and frame segment is drawn
in full, whatever rings sit beside it. A ring never replaces, covers or shortens one. The
cage structure is the puzzle; a hint is an overlay on it, and an overlay that erases the
board underneath is worse than no overlay. One exception follows.

**Rule: lines stack by weight.** Inner lines are laid down first and cage lines over them,
so a 1px line can never cut the 2px cage line or the board frame it runs into.

### The one exception

**A boundary between two cells of the same highlight set carries no grid line.** The set is
one region and one claim for as long as the step lasts, so it has one outline and nothing
inside it. This is the only boundary anywhere that has no line.

### Implementation

Every ring is drawn per cell, by `Cell.tsx`, as four insets of one box: `ringInset` gives
each side its offset from the line its run passes (`runEdge` in `Board`), and a side shared with a cell in the same
set is not drawn and its box reaches the boundary, so the two cells' bands overlap there
and the outline runs on. The box's corners are the vertices an offset path would have.

A multi-cell set needs one thing more. Where the set wraps round the cell diagonally
outside a corner, the outline turns inside a cell that draws neither of the two sides
meeting there, and neither neighbour's band reaches round the turn. `Board` finds those
corners (`RingBend`) and hands each one the two neighbours' line kinds; `bendLegs` draws
the L between the two bands, each leg where that neighbour's own band sits.

The visual spec draws the same thing as a single path, and its generated outline for the
L-shaped set of three is:

```
M95 3 L95 50 L143 50 L143 95 L50 95 L50 3 Z
M92 6 L92 53 L140 53 L140 92 L53 92 L53 6 Z
```

Outer ring then inner, `fill-rule: evenodd`, on a 48px grid whose top edge is the 2px board
frame. Every segment sits 1px clear of its line, and the bend at (95, 50) is a vertex. The
per-cell boxes and legs land on those same pixels, which is why the app does not carry an
SVG overlay and a `ResizeObserver` to measure the board.

### Width

`--ring-width` is **3px**, the same for every ring. The rings are told apart by colour,
not by weight. `--ring-gap` is **1px**, the same on every segment.

### The content box

Every digit, candidate note, ghost value and region chip sits in a box inset
`--cell-content-inset` from the cell's edge: **8px**, which is the widest grid line (2px),
the gap (1px), a ring (3px) and 2px of margin. **The same box in every cell, ringed or
not**, so a hint appearing or going cannot shift a digit by a pixel.

The candidate grid divides that box, 3 columns by as many rows as the puzzle's candidate
count needs, rather than taking fixed offsets from the cell edge. A 5x5 board uses two
rows, an 8x8 board three.

### Corners

A board-corner cell rounds that corner by `--radius-card`, and its ring follows.

---

## 3. What a boundary looks like

| Left / upper cell | Right / lower cell | Between them |
|---|---|---|
| plain, same cage | plain, same cage | 1px `--cell-inner` |
| plain | plain, other cage | 2px `--border-cage` |
| ringed | plain | the line as usual, with the ring 1px inside it |
| plain | ringed | the line as usual, with the ring 1px inside it |
| ringed | ringed, different rings | the line as usual, a ring 1px clear of it on each side, no third colour |
| ringed | ringed, same highlight set | nothing: no grid line, and neither cell rings it |

---

## 4. Z-order

With nothing reaching outside its own region, and a gap between every ring and every line,
stacking stops deciding anything. Two rules remain, for tidiness rather than correctness:

- Lines before rings.
- Inner lines before cage lines, so a 1px line never cuts a 2px one or the frame.

A multi-cell set's outline is still drawn by the cells, each its own part of it. It can
be, because no part of it overlaps anything.

---

## 5. The states to draw

The visual spec renders each of these. They are the full set.

**Resting:** empty inside a cage; empty on a cage boundary; clue; player value; player
notes; board-corner cell.

**Player:** selected empty; selected with a value; selected on a cage boundary; error. The
three selected states are tint only, since no hint is open in them (§1).

**Hint:** hint subject open (amber ring, candidate grid); hint subject settled (green ring,
answer); region cell; region cell carrying the chip.

**Step:** each of the four highlight roles; a highlight set of three cells in an L; a
ghost value during a trial; a dimmed cell.

**Adjacency:** selected beside hint subject; two highlight roles side by side; a ringed
cell beside a plain cell of another cage.

---

## 6. Defects this replaces

Found by playing, 2026-12-02 to 2026-12-04; 7 to 11 by reading the drafts of this spec.
Every one is two layers fighting over the same few pixels at a cell boundary.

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
6. **A white hairline between a ring and the cell above it.** Not yet reproduced; the
   geometry in section 2 should make it impossible, and criterion 9 is how we check.
7. **A ring swallowed the grid around it.** The first draft of this spec dropped the line
   on every boundary a ring touched, so a ringed cell lost the cage structure on its right
   and below. The grid is now untouchable.
8. **A highlight set notched at its inner bend.** Where the outline turned a corner across
   a cell, neither that cell nor its neighbours owned the corner square.
9. **An inner line cut the board frame.** A 1px line drawn after the 2px frame ran
   straight through it.
10. **A dark ring fused with the cage line.** The cage line is `oklch(54% 0 0)`. The
    selection ring is the cage fill taken down 0.38 in lightness, which on `--cage-2`
    lands on exactly 54%. Two bands of one lightness, touching, read as a single border
    5px thick, and both the cage boundary and the ring are lost. `--ring-gap` is the
    answer; a colour change was considered and not taken, section 8.
11. **The gap was even on two sides and three times too wide on the other two.** The fix
    for 8 gave a set one inset measured from the cell, which makes the visible gap the
    inset on the right and bottom but the inset minus the line's width on the top and
    left. Measuring from the line instead, and drawing the outline as a path, settles 8
    and 11 together. That is the rule in section 2.

Found by Jonas in play on 2026-12-04, against the first build of this spec:

12. **A run of the outline stepped.** Each cell cleared its own line by 1px, so where a
    cage boundary gave way to a within-cage line down the side of a set, the band moved
    1px sideways. The same showed down the side of a region, whose cells ring themselves.
    One offset per run is the rule in section 2.
13. **A named cell kept two dark sides during a step.** Dimming fades a cell whole, lines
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
    highlight set. Sharing a side is not enough: the cage can turn at a point the set only
    touches. Along the left of a set, the cage corner read as a pale 1px inner line where
    the 2px cage line should have met it. The patch is now skipped only when the corner
    itself is interior to the set, with the cells above, left and up-left all in it.

---

## 7. Success criteria

Each is checkable on a rendered board, and each is a thing that has actually gone wrong.

1. **One ring.** No cell ever shows two ring colours. Inspecting any cell finds at most
   one ring layer in the DOM.
2. **Inside the cell.** A ring paints no pixel outside its own cell's box.
3. **Closed.** Every ring is unbroken on all four sides it draws, including its corners.
   No notch, no gap, no pixel of a grid line inside a corner.
4. **The grid is whole.** Every cage line, inner line and frame segment is drawn in full,
   whatever rings sit beside it. The only boundary without a line is one inside a
   highlight set.
5. **Lines stack by weight.** No 1px inner line cuts a 2px cage line or the board frame.
   No ring band touches a grid line: on every cage and every cage boundary the two read as
   two things, not as one thicker border.
6. **Content clears the ring.** No digit, note or chip touches a ring or a grid line, and
   nothing moves when a ring appears or goes.
7. **Sets read as one.** Cells in the same highlight set show neither a ring line nor a
   grid line between them, and the outline around the set is unbroken, inner bends
   included. It keeps one thickness and one distance from the grid the whole way round:
   no step and no thickening at a corner.
8. **Two kinds meet cleanly.** Two adjacent ringed cells of different kinds each keep a
   full ring inside their own cell, separated by that boundary's own grid line and nothing
   else. No third colour.
9. **No white.** No pixel of the page or board background appears between a ring and an
   adjacent cell's fill, at 1x and at 2x device pixels. A grid line between them is not a
   gap; the background is.
10. **Both modes.** 1 to 9 hold in light and dark mode, and on all five cages.
11. **Every state drawn.** Each state in section 5 renders, and matches the visual spec.
12. **Runs are straight.** A straight run of any outline keeps one offset the whole way,
    and no part of it is closer than `--ring-gap` to a line.
13. **The grid reads evenly during a step.** No cell shows a line heavier, darker or
    differently tinted than its neighbours' because the step names it, and no corner
    darkens where two lines meet. Checkable without eyes: a named cell's line colour
    equals the ink mixed `--dim-mix` with `--surface`, which is what a dimmed cell's line
    composites to.

Checked at 2x device pixels, because several of these are invisible at 1x.

---

## 8. Settled: the selection ring's colour

`--cell-sel-ring` is `oklch(from var(--cell-fill) calc(l - 0.38) calc(c * 2.1) h)`. Against
`--border-cage` at 54% lightness that gives, per cage: 58.5%, **54%**, 50%, 50.5%, 58.5% in
light mode, and 66.5%, 62%, 58%, 58.5%, 66.5% in dark. Cage 2 is identical to the cage line
and the rest are within a few points, so `--ring-gap` is doing all the separating.

Taking it to `l - 0.58` in light mode would give 38.5%, 34%, 30%, 30.5%, 38.5%, every one
at least 15 points clear of the line. **Not taken** (decided 2026-12-04): the gap separates
them well enough, and leaving `--cell-sel-ring` alone keeps the selection reading as a tint
of its own cage. The visual spec draws cage 2 three ways, flush, gapped, and gapped plus
this colour, under "A dark ring against the cage line".

The chain tokens do not have this problem: amber, blue, red and green are far from a
neutral grey in both hue and chroma.
