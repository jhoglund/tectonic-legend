import { useEffect, useMemo, useRef, type CSSProperties } from 'react';
import type { GameState, PuzzleLayout } from '../engine/types';
import { posKey } from '../engine/types';
import type { HintBoardView } from '../engine/hintView';
import { columnLetter } from '../engine/hints';
import { Cell } from './Cell';
import { HintSpanMark } from './HintMarks';
import { computeBorders } from './cellBorders';

/** Number of distinct cage tints in the design palette
 *  (`--cage-1`…`--cage-5`). The greedy plain-smallest coloring would
 *  often only use the first three slots, leaving boards visually
 *  monotone; this lets us spread across all five when the layout has
 *  enough groups. */
const CAGE_PALETTE_SIZE = 5;

/** Room the coordinate letters take above the board (and the row numbers
 *  beside it) while `showCoordinates` is on. */
export const BOARD_GUTTER = '1.2rem';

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

interface BoardProps {
  gameState: GameState;
  selectedCell: [number, number] | null;
  /** Marks one cell, for the tutorials. An open hint uses `hintView`. */
  markedCell?: [number, number] | null;
  /** What the step being read says about every cell (ADR-0035). */
  hintView?: HintBoardView | null;
  onCellClick: (row: number, col: number) => void;
  /** Surface wrong entries in red. Off by default — validation is
   *  explicit (the Validate control), never live. */
  showErrors?: boolean;
  /** Draw a chess-style coordinate gutter (A–E columns, 1–5 rows)
   *  around the board — shown while a hint is open so its cell
   *  references are easy to locate. */
  showCoordinates?: boolean;
  /** Which edge the row numbers sit on. The Side keys layout moves them
   *  away from keys standing on the left. */
  rowNumberSide?: 'left' | 'right';
  /** A board taller than it is wide is drawn to fit a square as wide as its
   *  container, centred, so it takes no more height than a square board. Set
   *  this when the container already has the board's own shape. */
  fillWidth?: boolean;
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
  hint?: string,
): string {
  const at = `${columnLetter(c)}${r + 1}`;
  if (hint) return `${at}, ${value !== 0 ? `${value}, ` : ''}${hint}`;
  if (value !== 0) return `${at}, ${isClue ? 'given ' : ''}${value}`;
  if (notes.size > 0) {
    return `${at}, empty, notes ${[...notes].sort((a, b) => a - b).join(' ')}`;
  }
  return `${at}, empty`;
}

export function Board({
  gameState,
  selectedCell,
  markedCell = null,
  hintView = null,
  onCellClick,
  showErrors = false,
  showCoordinates = false,
  rowNumberSide = 'left',
  fillWidth = false,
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
  const boardWidth = fillWidth || cols >= rows ? '100%' : `${(cols / rows) * 100}%`;
  const boardStyle: CSSProperties & Record<string, string> = {
    width: showCoordinates ? '100%' : boardWidth,
    marginInline: 'auto',
    gridTemplateColumns: `repeat(${cols}, 1fr)`,
    borderRadius: 'var(--radius-card)',
    overflow: 'hidden',
    position: 'relative',
    // A thumbnail keeps the lines proportional, and pulls its content
    // inset in with them: at this size the full inset would crush the
    // digits.
    ...(compact
      ? {
          '--border-cage-width': '1px',
          '--border-inner-width': '0.5px',
          '--cell-content-inset': 'calc(var(--border-cage-width) + 1px)',
          '--radius-card': '5px',
        }
      : {}),
  };

  // The board grows to the full content width (solving-shapes
  // graduation, variant 11): equal `1fr` tracks, square cells. The
  // outer frame is drawn by the edge cells themselves (cellBorders),
  // not as a container border. The radius still clips the corner cells.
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
          const key = posKey(r, c);
          const cellHint = hintView?.cells.get(key) ?? null;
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
              isHinted={markedCell?.[0] === r && markedCell[1] === c}
              hintView={cellHint}
              isHintGoal={hintView?.goal === key}
              notes={notes[r][c]}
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
                        cellHint?.label,
                      ),
                    }
                  : null
              }
            />
          );
        })
      ))}
      {hintView?.span && <HintSpanMark span={hintView.span} rows={rows} cols={cols} />}
    </div>
  );

  if (!showCoordinates) return boardGrid;

  // Coordinate gutter — column letters above, row numbers beside it.
  // Both are absolutely positioned, so the board grid keeps the full
  // content width and stays aligned with the keypad and hint card
  // below; only `marginTop` makes vertical room for the letters.
  const labelStyle: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '0.7rem',
    fontFamily: 'var(--font-mono)',
    color: 'var(--text-tertiary)',
  };

  return (
    <div style={{
        position: 'relative',
        width: boardWidth,
        marginInline: 'auto',
        marginTop: BOARD_GUTTER,
      }}>
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: '100%',
          height: BOARD_GUTTER,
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
          [rowNumberSide === 'left' ? 'right' : 'left']: '100%',
          width: BOARD_GUTTER,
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
