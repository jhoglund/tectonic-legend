import type { CSSProperties } from 'react';
import type { HintCellView } from '../engine/hintView';
import type { CellBorders } from './cellBorders';
import { HintMarks, hintFill } from './HintMarks';

interface CellProps {
  value: number;
  isClue: boolean;
  isSelected: boolean;
  isError: boolean;
  isHinted: boolean;
  /** What an open hint says about this cell. It replaces the cage colour,
   *  the value and the player's notes (ADR-0035). */
  hintView: HintCellView | null;
  /** The cell the hint is about: it never draws the cursor's mark. */
  isHintGoal: boolean;
  notes: Set<number>;
  groupSize: number;
  colorIndex: number;
  borders: CellBorders;
  onClick: () => void;
  /** Grid semantics. Only the playable board sets these; preview boards
   *  render as a picture and expose no cells (see `Board`'s `interactive`). */
  gridCell?: {
    /** `data-cell` target so `Board` can move focus with the selection. */
    id: string;
    /** Roving tabindex: 0 on the selected cell, -1 on every other. */
    tabIndex: number;
    /** Spoken description, e.g. "B3, given 4" or "A1, empty". */
    label: string;
  } | null;
}

/** Round one board corner, by the board's radius. */
function cornerRadius(
  corner: CellBorders['boardCorner'],
  radius: string,
): CSSProperties {
  switch (corner) {
    case 'tl':
      return { borderTopLeftRadius: radius };
    case 'tr':
      return { borderTopRightRadius: radius };
    case 'bl':
      return { borderBottomLeftRadius: radius };
    case 'br':
      return { borderBottomRightRadius: radius };
    default:
      return {};
  }
}

/**
 * One board cell. The cell is square (`aspect-ratio: 1`) and sizes
 * itself from the board's responsive grid track — the board grew to the
 * screen width in the 2026-05-17 solving-shapes graduation (variant
 * 11), so cells no longer carry fixed pixel sizes. Each cell is a query
 * container; the value font scales with the cell via `cqw` units.
 *
 * Grid lines are drawn as **inset box-shadows**, not CSS borders, so
 * they paint in list order — the 2px cage line, listed first, always
 * wins a shared corner over the 1px inner line. Where a cage boundary
 * turns a corner that neither of the cell's own edges reaches
 * (`borders.cornerTL`), the cell paints a small cage patch to close it.
 *
 * Exactly one thing owns the fill, by the precedence in
 * specs/cell-states.md §1. A player-entered value grows
 * into place via `cell-value-enter` in src/index.css. The cursor's gold
 * fill and the ink that reads on it are the `.cell-selected` /
 * `.cell-selected-ink` classes there.
 */
export function Cell({
  value,
  isClue,
  isSelected,
  isError,
  isHinted,
  hintView,
  isHintGoal,
  notes,
  groupSize,
  colorIndex,
  borders,
  onClick,
  gridCell = null,
}: CellProps) {
  // Cage fill comes from the design tokens via the `.cage-N` class.
  const cageClass = `cage-${(colorIndex % 5) + 1}`;
  // Transient hint / error states override the fill via a Tailwind
  // class and take precedence over everything below them.
  const stateBgClass = isHinted ? 'bg-amber-300' : isError ? 'bg-red-200' : '';

  // A hint says something about this cell with its fill, so the cursor
  // does not get it. It shows as a small gold mark instead, and not at
  // all on the cells the player is already reading.
  const inHint = hintView !== null && !stateBgClass;
  const selectedFill = isSelected && !stateBgClass && !inHint;
  const cursorMark =
    isSelected && inHint && hintView.role !== 'now' && !isHintGoal;

  // Background: hint / error and the cursor come from classes, a hint
  // from its own tokens, every other cell its cage.
  const background =
    stateBgClass || selectedFill
      ? undefined
      : inHint
        ? hintFill(hintView)
        : 'var(--cell-fill)';

  // Value ink: error red and the cursor come from classes; a clue is
  // bold dark ink and a player entry the cage-tinted ink.
  const valueWeight = isClue ? 'font-bold' : 'font-medium';
  const valueColor = isClue ? 'var(--cell-text)' : 'var(--cell-player)';

  // Box-shadow stack — the cell's grid lines as insets, cage entries
  // first so the darker 2px line always paints over the 1px inner line
  // at a shared corner. `top`/`left` are always drawn; `bottom`/`right`
  // only on the board's edge cells (the outer frame).
  // While a hint is open the inner lines go faint and the cage lines stay
  // strong: with the cage colours gone they alone say which cage a cell
  // is in, and a hint argues across that boundary.
  const cageLine = hintView ? 'var(--hint-cage-line)' : 'var(--border-cage)';
  const innerLine = hintView ? 'var(--hint-inner-line)' : 'var(--cell-inner)';
  const shadows: string[] = [];
  const cage: string[] = [];
  const inner: string[] = [];
  if (borders.top === 'cage') {
    cage.push(`inset 0 var(--border-cage-width) 0 0 ${cageLine}`);
  } else if (borders.top === 'inner') {
    inner.push(`inset 0 var(--border-inner-width) 0 0 ${innerLine}`);
  }
  if (borders.left === 'cage') {
    cage.push(`inset var(--border-cage-width) 0 0 0 ${cageLine}`);
  } else if (borders.left === 'inner') {
    inner.push(`inset var(--border-inner-width) 0 0 0 ${innerLine}`);
  }
  if (borders.bottom === 'cage') {
    cage.push(`inset 0 calc(-1 * var(--border-cage-width)) 0 0 ${cageLine}`);
  }
  if (borders.right === 'cage') {
    cage.push(`inset calc(-1 * var(--border-cage-width)) 0 0 0 ${cageLine}`);
  }
  shadows.push(...cage, ...inner);

  // A board-corner cell rounds that corner, so its frame box-shadow
  // follows the board's radius.
  const cellCorner = cornerRadius(borders.boardCorner, 'var(--radius-card)');

  return (
    // Keys are handled once, by SolvingScreen's window keydown listener
    // (arrows move the selection, digits enter values). A per-cell key handler
    // would double-fire, so the cell stays click-only and `Board` keeps DOM
    // focus on the selected cell instead.
    // biome-ignore lint/a11y/useKeyWithClickEvents: keys handled board-level, see above
    // biome-ignore lint/a11y/noStaticElementInteractions: gets role=gridcell on the playable board; preview boards are role=img and expose no cells
    <div
      {...(gridCell
        ? {
            role: 'gridcell',
            'data-cell': gridCell.id,
            tabIndex: gridCell.tabIndex,
            'aria-label': gridCell.label,
            'aria-selected': isSelected,
            'aria-readonly': isClue || undefined,
            'aria-invalid': isError || undefined,
          }
        : {})}
      className={`relative flex cursor-pointer select-none items-center justify-center
        ${cageClass} ${stateBgClass} ${selectedFill ? 'cell-selected' : ''}`}
      style={{
        aspectRatio: '1',
        containerType: 'inline-size',
        transition:
          'background-color var(--motion-fast), opacity var(--motion-fast)',
        ...cellCorner,
        ...(background ? { background } : {}),
        ...(shadows.length ? { boxShadow: shadows.join(', ') } : {}),
        // No z-index: a cell draws nothing outside its own box, so
        // stacking decides nothing (specs/cell-states.md §4). Cells used
        // to be raised against each other because a ring reached into
        // its neighbour to land on the shared grid line, and whichever
        // cell sat higher won the overlap.
      }}
      onClick={onClick}
    >
      {/* Cage-corner patch: closes a cage L whose corner falls in this
          cell but is reached by neither of its own edges. Always drawn,
          since nothing covers a grid line any more. */}
      {borders.cornerTL && (
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: 'var(--border-cage-width)',
            height: 'var(--border-cage-width)',
            background: cageLine,
          }}
        />
      )}
      {/* The cursor while a hint is open: a gold dot with a dark hairline,
          findable on every one of the hint's fills. */}
      {cursorMark && (
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            right: 'var(--cell-content-inset)',
            bottom: 'var(--cell-content-inset)',
            width: '16cqw',
            height: '16cqw',
            borderRadius: '50%',
            background: 'var(--cell-cursor)',
            boxShadow: '0 0 0 1px var(--cell-cursor-mark)',
            pointerEvents: 'none',
          }}
        />
      )}
      {inHint && <HintMarks view={hintView} />}
      {/* Content sits in one box, inset `--cell-content-inset` from the
          cell's edge: the widest grid line plus a margin. */}
      {!inHint && <div
        style={{
          position: 'absolute',
          inset: 'var(--cell-content-inset)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {value !== 0 ? (
          <span
            // Keyed by value so a freshly entered number remounts and
            // replays the grow-in animation.
            key={value}
            className={`${valueWeight} ${isError ? 'text-red-600' : ''} ${
              selectedFill ? 'cell-selected-ink' : ''
            }`}
            style={{
              fontSize: '42cqw',
              lineHeight: 1,
              ...(isError || selectedFill ? {} : { color: valueColor }),
              // A player-entered value grows into place and its colour
              // settles in; clues are given, so they simply appear.
              ...(isClue ? {} : { animation: 'cell-value-enter var(--motion-base)' }),
            }}
          >
            {value}
          </span>
        ) : notes.size > 0 ? (
          <div className="grid h-full w-full grid-cols-3 gap-0">
            {Array.from({ length: groupSize }, (_, i) => i + 1).map((n) => (
              <span
                key={n}
                className="flex items-center justify-center leading-none font-medium"
                style={{ fontSize: '16cqw', color: 'var(--cell-note)' }}
              >
                {notes.has(n) ? n : ''}
              </span>
            ))}
          </div>
        ) : null}
      </div>}
    </div>
  );
}
