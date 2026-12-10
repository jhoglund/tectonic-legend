import type { CSSProperties } from 'react';
import type { CellBorders } from './cellBorders';
import type { HintNotes } from '../engine/hints';

export type CellHighlight = 'assumption' | 'deduction' | 'contradiction' | 'conclusion' | null;

interface CellProps {
  value: number;
  isClue: boolean;
  isSelected: boolean;
  isError: boolean;
  isHinted: boolean;
  isDimmed: boolean;
  cellHighlight: CellHighlight;
  /** A hint step owns the board: cells it does not name are dimmed, and
   *  a cell it names dims its own grid lines to match (ADR-0023). */
  inStep: boolean;
  ghostValue: number;
  notes: Set<number>;
  /** A deductive hint's candidate-note reasoning, drawn in this cell
   *  (ADR-0015). Takes precedence over the value / player notes. Any
   *  cell a step has named can carry notes, not only the hint's own. */
  hintNotes: HintNotes | null;
  /** This cell is the one the hint is about, so its notes are the
   *  deduction itself and take the hint subject's fill. A cell that
   *  merely carries notes from an earlier step keeps its cage. */
  isHintSubject: boolean;
  /** This cell belongs to a hint's constrained region (ADR-0016) — the
   *  Forced move's dominating cage. Drawn with a blue evidence ring. */
  isRegionCell: boolean;
  /** The region's value-set, drawn in this cell as a blue chip. Set on
   *  one cell of the region; null on the others. */
  regionSet: number[] | null;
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

/** The fill for the hint's own target cell: conclusion green once the
 *  answer is settled, assumption amber while it is still a candidate
 *  list (ADR-0015). */
function hintSettledFill(notes: HintNotes): string {
  const settled =
    notes.kind === 'answer' ||
    (notes.kind === 'grid' && notes.survivor !== undefined);
  return settled
    ? 'var(--cell-conclusion-fill)'
    : 'var(--cell-assumption-fill)';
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
 * A deductive hint's reasoning drawn inside its target cell (ADR-0015):
 * `grid` paints the cell's candidate notes — struck-through where ruled
 * out, the answer in the conclusion colour; `answer` simply states the
 * value, for a hidden single.
 */
function HintNotesView({ notes }: { notes: HintNotes }) {
  if (notes.kind === 'answer') {
    return (
      <span
        className="font-bold"
        style={{ fontSize: '42cqw', lineHeight: 1, color: 'var(--cell-conclusion)' }}
      >
        {notes.value}
      </span>
    );
  }
  // A `steps` script is unrolled to a `grid` frame per step by the
  // caller (SolvingScreen) — the cell only ever draws a `grid`.
  if (notes.kind === 'steps') return null;
  const present = notes.present ? new Set(notes.present) : null;
  const crossed = new Set(notes.crossed ?? []);
  return (
    <div className="grid h-full w-full grid-cols-3 gap-0">
      {Array.from({ length: notes.cageSize }, (_, i) => i + 1).map((n) => {
        const isSurvivor = notes.survivor === n;
        return (
          <span
            key={n}
            className="flex items-center justify-center font-semibold leading-none"
            style={{
              fontSize: '20cqw',
              color: isSurvivor ? 'var(--cell-conclusion)' : 'var(--cell-note)',
              textDecoration: crossed.has(n) ? 'line-through' : undefined,
              textDecorationThickness: '2px',
            }}
          >
            {!present || present.has(n) ? n : ''}
          </span>
        );
      })}
    </div>
  );
}

/**
 * A hint's constrained-region value-set, drawn in one cell of the
 * region (ADR-0016). A single horizontal row of digits on a tinted
 * blue pill — deliberately unlike the 3-column candidate-note grid, so
 * "this region holds these values" never reads as a player's pencil
 * marks. Sized down for longer sets so the chip stays inside the cell.
 */
function RegionChip({ set }: { set: number[] }) {
  const fontSize =
    set.length <= 4 ? '20cqw' : set.length <= 6 ? '15cqw' : '11cqw';
  return (
    <div
      className="flex items-center justify-center"
      style={{
        gap: '5cqw',
        padding: '5cqw 7cqw',
        borderRadius: '14cqw',
        background: 'var(--hint-region-fill)',
        border: '1px solid var(--hint-region-line)',
      }}
    >
      {set.map((v) => (
        <span
          key={v}
          className="font-bold"
          style={{
            fontSize,
            lineHeight: 1,
            fontFamily: 'var(--font-mono)',
            color: 'var(--cell-deduction)',
          }}
        >
          {v}
        </span>
      ))}
    </div>
  );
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
 * The cell draws no rings. Everything that used to be ringed is said
 * with the fill instead, and exactly one thing owns it, by the
 * precedence in specs/cell-states.md §1. A player-entered value grows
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
  isDimmed,
  cellHighlight,
  inStep,
  ghostValue,
  notes,
  hintNotes,
  isHintSubject,
  isRegionCell,
  regionSet,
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

  // The fill is the only mark a cell has now, so exactly one thing may
  // own it, by the precedence in specs/cell-states.md §1: error, hint
  // subject, the step's role, the region, the cursor, the cage. A
  // louder claim replaces a quieter one rather than stacking on it.
  //
  // The cursor is the quietest of them, so on a cell the step has
  // already named it does not get the fill at all. It shows as a small
  // gold mark instead: what the step is saying about that cell is the
  // reason the board is open, and the cursor only has to be findable.
  const roleFill = cellHighlight
    ? `var(--cell-${cellHighlight}-fill)`
    : isHintSubject && hintNotes
      ? hintSettledFill(hintNotes)
      : isRegionCell
        ? 'var(--hint-region-fill)'
        : null;
  const selectedFill = isSelected && !stateBgClass && !roleFill;
  // The cursor lost the fill to something louder but is still here.
  // Not on the hint's own cell, though: that cell carries the running
  // record of the deduction in its note grid, and a gold dot in the
  // corner of it is one mark too many on the one cell the player is
  // reading (ADR-0027, amended 2026-12-10).
  const cursorMark =
    isSelected && !selectedFill && !stateBgClass && !isHintSubject;

  // Background: hint / error and the cursor come from classes, a role
  // and the region from the tokens above, every other cell its cage.
  const ownFill =
    stateBgClass || selectedFill ? undefined : (roleFill ?? 'var(--cell-fill)');
  // A cage pastel and a role fill of the same hue say the same thing
  // twice, so while a step owns the board every cell still wearing its
  // cage steps back toward the board (ADR-0029). A role fill, the
  // region tint and the state classes keep their colour.
  const stepFill =
    inStep && ownFill && !roleFill
      ? `color-mix(in oklab, ${ownFill} var(--cage-step-mix), var(--surface-board))`
      : ownFill;
  // A cell the step does not name mixes its fill down toward the board
  // rather than fading, so its grid lines keep the one dim weight every
  // other line on the board already has.
  const background =
    isDimmed && stepFill
      ? `color-mix(in srgb, ${stepFill} var(--dim-mix), var(--surface-board))`
      : stepFill;

  // Value ink — error red and the cursor come from classes; on a role
  // fill the ink has to clear four different colours, so it is its own
  // token; otherwise a clue is bold dark ink and a player entry the
  // cage-tinted ink.
  const valueWeight = isClue ? 'font-bold' : 'font-medium';
  const valueColor = roleFill
    ? 'var(--cell-role-ink)'
    : isClue
      ? 'var(--cell-text)'
      : 'var(--cell-player)';

  // Box-shadow stack — the cell's grid lines as insets, cage entries
  // first so the darker 2px line always paints over the 1px inner line
  // at a shared corner. `top`/`left` are always drawn; `bottom`/`right`
  // only on the board's edge cells (the outer frame).
  //
  // While a step owns the board the inner lines go to the dim ink, on
  // named and unnamed cells alike, so a named cell is not fenced off by
  // sides darker than its neighbours'. **Cage lines keep their weight.**
  // A locked-candidate step argues across a cage boundary ("in one cage,
  // 4 can only go in D1, D2 and E2, and each of those touches E1"), and
  // dimming the boundary hides the one fact the sentence turns on: which
  // cage each cell is in (ADR-0023, amended 2026-12-10).
  //
  // An unnamed cell still cannot fade whole: fading an already dim inner
  // line would dim it twice and the grid would drop out from under the
  // step. Its fill is mixed down and its content faded instead.
  const cageLine = 'var(--border-cage)';
  const innerLine = inStep ? 'var(--cell-inner-dim)' : 'var(--cell-inner)';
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
      {/* The cursor on a cell the step has already named: it lost the
          fill to the louder claim, so it shrinks to a gold dot with a
          dark hairline, which keeps it findable even on the amber
          assumption fill. */}
      {cursorMark && (
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            right: 'var(--cell-content-inset)',
            bottom: 'var(--cell-content-inset)',
            width: '13cqw',
            height: '13cqw',
            borderRadius: '50%',
            background: 'var(--cell-cursor)',
            boxShadow: '0 0 0 1px var(--cell-cursor-mark)',
            pointerEvents: 'none',
          }}
        />
      )}
      {/* Content sits in one box, inset `--cell-content-inset` from the
          cell's edge: the widest grid line plus a margin. The same box in
          every cell, so a hint appearing or going cannot shift a digit by
          a pixel. A cell the step does not name fades its content here
          rather than on the cell, which would fade the grid lines too
          (they are already dim, see the box-shadow stack above). */}
      <div
        style={{
          position: 'absolute',
          inset: 'var(--cell-content-inset)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          transition: 'opacity var(--motion-fast)',
          ...(isDimmed ? { opacity: 'var(--dim-opacity)' } : {}),
        }}
      >
        {/* A ghost wins over the candidate grid: while a trial stands on
            this cell holding that value, showing its candidates instead
            would contradict the sentence (I13). */}
        {ghostValue !== 0 && value === 0 ? (
          <span
            className="font-semibold text-amber-500 opacity-70"
            style={{ fontSize: '42cqw', lineHeight: 1 }}
          >
            {ghostValue}
          </span>
        ) : hintNotes ? (
          <HintNotesView notes={hintNotes} />
        ) : regionSet ? (
          <RegionChip set={regionSet} />
        ) : ghostValue !== 0 && value === 0 ? (
          <span
            className="font-semibold text-amber-500 opacity-70"
            style={{ fontSize: '42cqw', lineHeight: 1 }}
          >
            {ghostValue}
          </span>
        ) : value !== 0 ? (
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
      </div>
    </div>
  );
}
