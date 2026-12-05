import { useEffect, useMemo, useRef, type CSSProperties } from 'react';
import type { GameState, PuzzleLayout } from '../engine/types';
import { posKey } from '../engine/types';
import type { Hint, HintNotes } from '../engine/hints';
import { columnLetter } from '../engine/hints';
import { Cell } from './Cell';
import type { CellHighlight } from './Cell';
import { computeBorders } from './cellBorders';
import type { CellEdge } from './cellBorders';
import type { PuzzleLayout as Layout } from '../engine/types';

/** Number of distinct cage tints in the design palette
 *  (`--cage-1`…`--cage-5`). The greedy plain-smallest coloring would
 *  often only use the first three slots, leaving boards visually
 *  monotone; this lets us spread across all five when the layout has
 *  enough groups. */
const CAGE_PALETTE_SIZE = 5;

function colorGroups(layout: PuzzleLayout): number[] {
  const { rows, cols, groups, cellToGroup } = layout;

  const adj = new Map<number, Set<number>>();
  for (const group of groups) {
    adj.set(group.id, new Set());
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const gid = cellToGroup.get(posKey(r, c))!;
      for (const [dr, dc] of [[0, 1], [1, 0], [0, -1], [-1, 0]] as const) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
          const nid = cellToGroup.get(posKey(nr, nc))!;
          if (nid !== gid) adj.get(gid)!.add(nid);
        }
      }
    }
  }

  // Color the groups balanced across the 5-tint palette: process the
  // most-constrained group (largest adjacency) first, and at each step
  // pick the palette colour with the lowest current usage that no
  // neighbour already owns. This spreads the five tints evenly — five
  // groups produce all five colours when the adjacency allows it,
  // rather than the plain-greedy "use the smallest free index" that
  // tended to reuse only the first three.
  const colors = new Array(groups.length).fill(-1);
  const usage = new Array(CAGE_PALETTE_SIZE).fill(0);
  const order = groups
    .map((g) => g.id)
    .sort((a, b) => adj.get(b)!.size - adj.get(a)!.size);

  for (const gid of order) {
    const banned = new Set<number>();
    for (const nid of adj.get(gid)!) {
      if (colors[nid] !== -1) banned.add(colors[nid]);
    }
    let pick = -1;
    let pickUsage = Infinity;
    for (let c = 0; c < CAGE_PALETTE_SIZE; c++) {
      if (banned.has(c)) continue;
      if (usage[c] < pickUsage) {
        pickUsage = usage[c];
        pick = c;
      }
    }
    if (pick === -1) {
      // Adjacency consumed every palette slot (rare — the Four Colour
      // Theorem makes this all but impossible on planar cage maps).
      // Fall back to the original smallest-free-index pattern; the
      // Cell renderer mods by the palette size so the cage still draws.
      let c = CAGE_PALETTE_SIZE;
      while (banned.has(c % CAGE_PALETTE_SIZE)) c++;
      pick = c;
    } else {
      usage[pick]++;
    }
    colors[gid] = pick;
  }
  return colors;
}

export interface CellOverlay {
  highlight: CellHighlight;
  ghostValue: number;
  /** Candidates to draw in this cell, so a step that argues about a
   *  cell's candidates shows them (I13). Null on cells whose value or
   *  ghost already says everything. */
  candidates?: number[] | null;
}

/** Which sides of a highlighted cell draw a ring. An edge shared with
 *  a cell in the same highlight draws none, so a set of cells reads as
 *  one shape instead of each cell ringing itself (I13). */
export interface HighlightSides {
  top: boolean;
  right: boolean;
  bottom: boolean;
  left: boolean;
}

/** A concave corner of a highlight set's outline, falling inside one
 *  cell: the set wraps round the cell diagonally outside that corner, so
 *  this cell draws neither of the two sides meeting there and has to
 *  close the turn itself. The two edges say which grid lines the
 *  neighbours' bands clear, which is where the legs have to meet them
 *  (`bendLegs` in Cell). */
export interface RingBend {
  corner: 'tl' | 'tr' | 'bl' | 'br';
  /** The line the cell above / below steps over on its left or right. */
  vertical: CellEdge;
  /** The line the cell beside steps over on its top or bottom. */
  horizontal: CellEdge;
}

export type RingSide = 'top' | 'right' | 'bottom' | 'left';

/** The line each side of a ring steps over, which fixes its inset. */
export type RingEdges = Record<RingSide, CellEdge>;

/** Outward direction of each side. */
export const OUTWARD: Record<RingSide, [number, number]> = {
  top: [-1, 0],
  right: [0, 1],
  bottom: [1, 0],
  left: [0, -1],
};

function widest(a: CellEdge, b: CellEdge): CellEdge {
  if (a === 'cage' || b === 'cage') return 'cage';
  if (a === 'inner' || b === 'inner') return 'inner';
  return 'none';
}

/**
 * The widest line one straight run of a set's outline passes.
 *
 * A run can meet lines of two weights: a cage boundary beside one cell
 * of it and a within-cage line beside the next. Giving each cell its own
 * inset would clear both by 1px and step the band by the difference,
 * which reads as a broken line. **One offset per run, the largest any of
 * its segments needs**: the band is straight, and 1px clear of the
 * heaviest line it passes (specs/cell-states.md §2).
 *
 * `continues` says which neighbour carries the same run: for a highlight
 * set, one in the set whose own side is on the outline; for a region,
 * whose cells each keep a full ring, simply one in the region, since
 * there every collinear band is part of the same straight line.
 */
function runEdge(
  row: number,
  col: number,
  side: RingSide,
  continues: (r: number, c: number) => boolean,
  layout: Layout,
): CellEdge {
  // The run goes along the side, at a right angle to the way it faces.
  const [sr, sc] = side === 'left' || side === 'right' ? [1, 0] : [0, 1];
  let edge = computeBorders(row, col, layout)[side];
  for (const dir of [-1, 1]) {
    let r = row + sr * dir;
    let c = col + sc * dir;
    while (continues(r, c)) {
      edge = widest(edge, computeBorders(r, c, layout)[side]);
      r += sr * dir;
      c += sc * dir;
    }
  }
  return edge;
}

/** Every side of a ring, run by run. */
function runEdges(
  row: number,
  col: number,
  continues: (side: RingSide) => (r: number, c: number) => boolean,
  layout: Layout,
): RingEdges {
  return {
    top: runEdge(row, col, 'top', continues('top'), layout),
    right: runEdge(row, col, 'right', continues('right'), layout),
    bottom: runEdge(row, col, 'bottom', continues('bottom'), layout),
    left: runEdge(row, col, 'left', continues('left'), layout),
  };
}

interface BoardProps {
  gameState: GameState;
  selectedCell: [number, number] | null;
  hint: Hint | null;
  cellOverlays: Map<string, CellOverlay> | null;
  onCellClick: (row: number, col: number) => void;
  /** Surface wrong entries in red. Off by default — validation is
   *  explicit (the Validate control), never live. */
  showErrors?: boolean;
  /** Draw a chess-style coordinate gutter (A–E columns, 1–5 rows)
   *  around the board — shown while a hint is open so its cell
   *  references are easy to locate. */
  showCoordinates?: boolean;
  /** Candidate-note reasoning to draw in the hint's target cell
   *  (ADR-0015). For a stepped pair-elimination hint, the caller passes
   *  the frame for the current step. */
  hintNotes?: HintNotes | null;
  /** Compact previews keep cage/grid lines proportional at thumbnail size. */
  compact?: boolean;
  /** Expose real grid semantics: `role="grid"` with focusable cells and a
   *  roving tabindex, so the board can be reached and read by a screen reader.
   *  Only the playable board sets this. Every other `Board` is a thumbnail or a
   *  guided illustration, and announces itself as a single picture instead of
   *  spilling one node per cell. */
  interactive?: boolean;
}

/** What a screen reader says when the selection lands on a cell. */
function cellLabel(
  r: number,
  c: number,
  value: number,
  isClue: boolean,
  notes: Set<number>,
): string {
  const at = `${columnLetter(c)}${r + 1}`;
  if (value !== 0) return `${at}, ${isClue ? 'given ' : ''}${value}`;
  if (notes.size > 0) {
    return `${at}, empty, notes ${[...notes].sort((a, b) => a - b).join(' ')}`;
  }
  return `${at}, empty`;
}

export function Board({
  gameState,
  selectedCell,
  hint,
  cellOverlays,
  onCellClick,
  showErrors = false,
  showCoordinates = false,
  hintNotes = null,
  compact = false,
  interactive = false,
}: BoardProps) {
  const { puzzle, grid, isClue, notes } = gameState;
  const { layout } = puzzle;
  const { rows, cols, groups, cellToGroup } = layout;

  const gridRef = useRef<HTMLDivElement>(null);

  // Keep DOM focus on the selected cell, but only once focus is already inside
  // the board. Without the guard, mounting the screen (or clicking the keypad)
  // would yank focus onto the grid; with it, arrow-key play moves focus so a
  // screen reader announces each cell as the selection lands on it.
  useEffect(() => {
    if (!interactive || !selectedCell) return;
    const root = gridRef.current;
    if (!root?.contains(document.activeElement)) return;
    root
      .querySelector<HTMLElement>(
        `[data-cell="${selectedCell[0]}-${selectedCell[1]}"]`,
      )
      ?.focus();
  }, [interactive, selectedCell]);

  const groupColors = useMemo(() => colorGroups(layout), [layout]);
  const boardStyle: CSSProperties & Record<string, string> = {
    width: '100%',
    gridTemplateColumns: `repeat(${cols}, 1fr)`,
    borderRadius: 'var(--radius-card)',
    overflow: 'hidden',
    // A thumbnail keeps the lines proportional. It never draws a ring,
    // so its content only has to clear the cage line, not a ring and a
    // gap as well: at this size the full inset would crush the digits.
    ...(compact
      ? {
          '--border-cage-width': '1px',
          '--border-inner-width': '0.5px',
          '--ring-width': '1.5px',
          '--ring-gap': '0.5px',
          '--cell-content-inset': 'calc(var(--border-cage-width) + 1px)',
          '--radius-card': '5px',
        }
      : {}),
  };

  // A region hint (ADR-0016) — the Forced move's dominating cage —
  // rings its empty cells blue and draws the value-set chip on one of
  // them: every cell for a tiny region, the cell nearest the hint's
  // target for a larger one. Suppressed while a contradiction-chain
  // overlay owns the board.
  const regionCells = useMemo(() => {
    if (cellOverlays || !hint?.regions) return null;
    const ring = new Set<string>();
    const chip = new Map<string, number[]>();
    for (const region of hint.regions) {
      for (const { row, col } of region.cells) ring.add(posKey(row, col));
      const empty = region.cells.filter(({ row, col }) => grid[row][col] === 0);
      if (empty.length === 0) continue;
      const dist = (c: { row: number; col: number }) =>
        Math.hypot(c.row - hint.row, c.col - hint.col);
      const carriers =
        empty.length <= 2
          ? empty
          : [empty.reduce((best, c) => (dist(c) < dist(best) ? c : best))];
      for (const { row, col } of carriers) {
        chip.set(posKey(row, col), region.set);
      }
    }
    return { ring, chip };
  }, [hint, cellOverlays, grid]);

  // The board grows to the full content width (solving-shapes
  // graduation, variant 11): equal `1fr` tracks, square cells. The
  // outer frame is drawn by the edge cells themselves (cellBorders),
  // not as a container border — so a selected edge cell's ring can
  // replace it cleanly. The radius still clips the corner cells.
  // `role="row"` is required between a grid and its cells, but the cells must
  // stay direct children of the CSS grid to keep the single-track layout, so
  // the row wrappers use `display: contents` and add structure without a box.
  const rowWrapper = (r: number, children: React.ReactNode) =>
    interactive ? (
      // A grid row is structure, not a stop: focus lives on the cells via the
      // roving tabindex, and <tr> cannot be used outside a table (nor carry
      // display:contents, which is what keeps the CSS grid intact).
      // biome-ignore lint/a11y/useFocusableInteractive: rows are not focus stops, see above
      // biome-ignore lint/a11y/useSemanticElements: <tr> is invalid here, see above
      <div key={`row-${r}`} role="row" style={{ display: 'contents' }}>
        {children}
      </div>
    ) : (
      children
    );

  const boardGrid = (
    <div
      ref={gridRef}
      className="grid"
      style={boardStyle}
      {...(interactive
        ? {
            role: 'grid',
            'aria-label': `Puzzle board, ${rows} by ${cols}`,
            'aria-rowcount': rows,
            'aria-colcount': cols,
          }
        : { role: 'img', 'aria-label': `Puzzle board preview, ${rows} by ${cols}` })}
    >
      {Array.from({ length: rows }, (_, r) =>
        rowWrapper(r, Array.from({ length: cols }, (_, c) => {
          const groupId = cellToGroup.get(posKey(r, c))!;
          const groupSize = groups[groupId].cells.length;
          const borders = computeBorders(r, c, layout);
          const isSelected =
            selectedCell !== null &&
            selectedCell[0] === r &&
            selectedCell[1] === c;
          const isHintCell =
            hint !== null && hint.row === r && hint.col === c;
          // A notes hint (ADR-0015) draws its reasoning in the cell; it
          // rings the cell itself, so it suppresses the amber fill. It
          // survives an overlay pass, because a stepped elimination
          // dims the board *and* keeps crossing candidates off the
          // target cell (ADR-0023).
          const cellHintNotes = isHintCell ? hintNotes : null;
          const key = posKey(r, c);
          const overlay = cellOverlays?.get(key) ?? null;
          const isDimmed = cellOverlays !== null && !cellOverlays.has(key);
          // One ring around the set: an edge against a cell in the same
          // highlight draws nothing, so two neighbours never stack two
          // rings along a shared line (I13).
          const sameHl = (rr: number, cc: number): boolean =>
            rr >= 0 &&
            cc >= 0 &&
            rr < rows &&
            cc < cols &&
            (cellOverlays?.get(posKey(rr, cc))?.highlight ?? null) ===
              overlay!.highlight;
          const highlightSides: HighlightSides | null = overlay?.highlight
            ? {
                top: !sameHl(r - 1, c),
                right: !sameHl(r, c + 1),
                bottom: !sameHl(r + 1, c),
                left: !sameHl(r, c - 1),
              }
            : null;
          // Where the set wraps round the cell diagonally outside a
          // corner, the outline turns inside this cell: both sides there
          // are shared, so the cell draws neither, and the two
          // neighbours' bands stop at its edge. It closes the turn with
          // two legs, placed from those neighbours' own insets.
          // A set's run carries on through a cell whose own side is on
          // the outline too; where the set turns, the run ends.
          const alongSet =
            (side: RingSide) =>
            (rr: number, ccc: number): boolean => {
              const [or, oc] = OUTWARD[side];
              return sameHl(rr, ccc) && !sameHl(rr + or, ccc + oc);
            };
          const highlightEdges: RingEdges | null = overlay?.highlight
            ? runEdges(r, c, alongSet, layout)
            : null;
          // A region's cells each keep a full ring, with the grid lines
          // between them, so a run is simply the cells of the region.
          const inRegion = (rr: number, ccc: number): boolean =>
            regionCells?.ring.has(posKey(rr, ccc)) ?? false;
          const regionEdges: RingEdges | null = inRegion(r, c)
            ? runEdges(r, c, () => inRegion, layout)
            : null;
          // The cage patch at this cell's top-left point is only
          // redundant when that point sits inside the set, with all
          // three of up, left and up-left in the same highlight. A cell
          // whose top is shared but whose up-left is not still has a
          // cage corner to close.
          const cornerInSet = Boolean(
            overlay?.highlight &&
              sameHl(r - 1, c) &&
              sameHl(r, c - 1) &&
              sameHl(r - 1, c - 1),
          );
          const highlightBends: RingBend[] = [];
          if (overlay?.highlight) {
            const turns = [
              ['tl', -1, -1],
              ['tr', -1, 1],
              ['bl', 1, -1],
              ['br', 1, 1],
            ] as const;
            for (const [corner, dr, dc] of turns) {
              if (
                !sameHl(r + dr, c) ||
                !sameHl(r, c + dc) ||
                sameHl(r + dr, c + dc)
              ) {
                continue;
              }
              // The legs meet the neighbours' bands, so they take the
              // neighbours' run insets, not those cells' own lines.
              highlightBends.push({
                corner,
                vertical: runEdge(
                  r + dr,
                  c,
                  dc < 0 ? 'left' : 'right',
                  alongSet(dc < 0 ? 'left' : 'right'),
                  layout,
                ),
                horizontal: runEdge(
                  r,
                  c + dc,
                  dr < 0 ? 'top' : 'bottom',
                  alongSet(dr < 0 ? 'top' : 'bottom'),
                  layout,
                ),
              });
            }
          }
          // A step can put candidates in any cell it names, not just
          // the hint's own target cell (I13).
          const overlayNotes: HintNotes | null =
            overlay?.candidates && overlay.candidates.length > 0
              ? { kind: 'grid', cageSize: groupSize, present: overlay.candidates }
              : null;
          const isWrongEntry =
            showErrors &&
            !isClue[r][c] &&
            grid[r][c] !== 0 &&
            grid[r][c] !== puzzle.solution[r][c];

          return (
            <Cell
              key={key}
              value={grid[r][c]}
              isClue={isClue[r][c]}
              isSelected={isSelected}
              isError={isWrongEntry}
              isHinted={!cellOverlays && isHintCell && !cellHintNotes}
              isDimmed={isDimmed}
              cellHighlight={overlay?.highlight ?? null}
              ghostValue={overlay?.ghostValue ?? 0}
              notes={notes[r][c]}
              hintNotes={cellHintNotes ?? overlayNotes}
              highlightSides={highlightSides}
              highlightEdges={highlightEdges}
              regionEdges={regionEdges}
              highlightBends={highlightBends}
              cornerInSet={cornerInSet}
              inStep={cellOverlays !== null}
              hintOpen={hint !== null}
              isRegionCell={regionCells?.ring.has(key) ?? false}
              regionSet={regionCells?.chip.get(key) ?? null}
              groupSize={groupSize}
              colorIndex={groupColors[groupId]}
              borders={borders}
              onClick={() => onCellClick(r, c)}
              gridCell={
                interactive
                  ? {
                      id: `${r}-${c}`,
                      // Roving tabindex: one stop for the whole grid. With no
                      // selection yet, A1 is the way in.
                      tabIndex:
                        isSelected || (selectedCell === null && r === 0 && c === 0)
                          ? 0
                          : -1,
                      label: cellLabel(
                        r,
                        c,
                        grid[r][c],
                        isClue[r][c],
                        notes[r][c],
                      ),
                    }
                  : null
              }
            />
          );
        })
      ))}
    </div>
  );

  if (!showCoordinates) return boardGrid;

  // Coordinate gutter — column letters above, row numbers to the left.
  // Both are absolutely positioned, so the board grid keeps the full
  // content width and stays aligned with the keypad and hint card
  // below; only `marginTop` makes vertical room for the letters.
  const GUTTER = '1.2rem';
  const labelStyle: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '0.7rem',
    fontFamily: 'var(--font-mono)',
    color: 'var(--text-tertiary)',
  };

  return (
    <div style={{ position: 'relative', width: '100%', marginTop: GUTTER }}>
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: '100%',
          height: GUTTER,
          display: 'grid',
          gridTemplateColumns: `repeat(${cols}, 1fr)`,
        }}
      >
        {Array.from({ length: cols }, (_, c) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed grid axis, the column index is the identity
          <span key={c} style={labelStyle}>
            {columnLetter(c)}
          </span>
        ))}
      </div>
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          right: '100%',
          width: GUTTER,
          display: 'grid',
          gridTemplateRows: `repeat(${rows}, 1fr)`,
        }}
      >
        {Array.from({ length: rows }, (_, r) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed grid axis, the row index is the identity
          <span key={r} style={labelStyle}>
            {r + 1}
          </span>
        ))}
      </div>
      {boardGrid}
    </div>
  );
}
