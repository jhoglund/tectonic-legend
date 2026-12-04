import type { CellBorders } from './cellBorders';
import type { HighlightSides } from './Board';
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
  /** Which sides of the highlight ring to draw. Null means all four;
   *  a false side is one shared with a cell in the same highlight, so
   *  the ring is drawn around the set and not around each cell (I13). */
  highlightSides: HighlightSides | null;
  ghostValue: number;
  notes: Set<number>;
  /** A deductive hint's candidate-note reasoning, drawn in this cell
   *  (ADR-0015). Takes precedence over the value / player notes. */
  hintNotes: HintNotes | null;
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

/** Box-shadow colour for each contradiction-chain highlight. Semantic
 *  tokens — see design-tokens §4. */
const HIGHLIGHT_COLOR: Record<string, string> = {
  assumption: 'var(--cell-assumption)',
  deduction: 'var(--cell-deduction)',
  contradiction: 'var(--cell-contradiction)',
  conclusion: 'var(--cell-conclusion)',
};

/** Stacking order when two highlighted cells touch. A ring overhangs its
 *  neighbour by the width of the grid line it lands on, so the cell that
 *  matters most to the step has to sit highest or the neighbour paints
 *  over the overhang. The struck cell is the point of every step, so
 *  `conclusion` wins; the cells that merely support it give way. */
const HIGHLIGHT_Z: Record<string, number> = {
  assumption: 5,
  deduction: 6,
  contradiction: 7,
  conclusion: 8,
};

/** Every ring is the same thickness. It has to be: a ring reaches into
 *  its neighbour by its own width to land on the grid line there, so two
 *  ringed cells that touch overlap by that much. Two different widths
 *  and the thicker one's reach outruns the thinner one's, leaving a
 *  hairline of the wrong colour inside the thinner ring. */
const RING_WIDTH = 3;

const ALL_SIDES: HighlightSides = {
  top: true,
  right: true,
  bottom: true,
  left: true,
};

/**
 * One ring layer's geometry, shared by the selection, hint, region and
 * hint-step rings, which differ only in colour, width and which sides
 * they draw.
 *
 * Each side is an inset of the layer's own box, and the box stretches
 * `width` past the cell on an interior right / bottom edge so the ring
 * lands *on* the grid line the neighbour draws rather than beside it.
 * The stretch is what used to be an outset shadow, and an outset shadow
 * is the whole box shifted: the right one covered the cell's full
 * height, the bottom one its full width, and neither covered the square
 * diagonally outside the cell, so every ring showed a notch at its
 * bottom-right corner. Insets of one box meet at the corners. On the
 * board frame this cell draws the line itself, so there is nothing to
 * stretch over.
 */
function ringLayer(
  color: string,
  width: number,
  sides: HighlightSides,
  borders: CellBorders,
): { boxShadow: string; right: number; bottom: number } {
  return {
    boxShadow: [
      sides.top ? `inset 0 ${width}px 0 0 ${color}` : null,
      sides.left ? `inset ${width}px 0 0 0 ${color}` : null,
      sides.right ? `inset -${width}px 0 0 0 ${color}` : null,
      sides.bottom ? `inset 0 -${width}px 0 0 ${color}` : null,
    ]
      .filter(Boolean)
      .join(', '),
    right: sides.right && borders.right !== 'cage' ? -width : 0,
    bottom: sides.bottom && borders.bottom !== 'cage' ? -width : 0,
  };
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
    <div className="grid h-full w-full grid-cols-3 gap-0 p-0.5">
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
 * The selected cell's ring is a separate child layer that fades in
 * (`cell-ring-in`). It is one of four rings (selection, hint, region
 * and hint-step highlight) that share `ringLayer`, so each lands on
 * the grid line and, raised above its neighbours, replaces it rather
 * than doubling it.
 * A player-entered value grows into place via `cell-value-enter`. Both
 * keyframes live in src/index.css. The selected cell's background, ring,
 * and value ink are a darker tint of its own cage colour — the
 * `.cell-selected` / `.cell-selected-ink` classes in src/index.css.
 */
export function Cell({
  value,
  isClue,
  isSelected,
  isError,
  isHinted,
  isDimmed,
  cellHighlight,
  highlightSides,
  ghostValue,
  notes,
  hintNotes,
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
  // class and take precedence over the selection tint.
  const stateBgClass = isHinted ? 'bg-amber-300' : isError ? 'bg-red-200' : '';
  const dimClass = isDimmed ? 'opacity-30' : '';
  // The selected cell gets the `.cell-selected` cage-tint class — a
  // darker tint of its own cage — unless a hint / error already owns
  // it. A notes hint owns the cell too: its ring stands in for the
  // selection ring, so the selection tint steps aside.
  const selectedTint = isSelected && !stateBgClass && !hintNotes;

  // Background: hint / error and the selected cell come from classes;
  // every other cell takes its cage fill inline.
  const background =
    stateBgClass || selectedTint ? undefined : 'var(--cell-fill)';

  // Value ink — error red and the selected cell come from classes; a
  // clue is bold dark ink, a player entry the cage-tinted ink.
  const valueWeight = isClue ? 'font-bold' : 'font-medium';
  const valueColor = isClue ? 'var(--cell-text)' : 'var(--cell-player)';

  // Box-shadow stack — the cell's grid lines as insets, cage entries
  // first so the darker 2px line always paints over the 1px inner line
  // at a shared corner; a chain-highlight ring goes on top. `top`/`left`
  // are always drawn; `bottom`/`right` only on the board's edge cells
  // (the outer frame). The selection ring is a separate child layer.
  const shadows: string[] = [];
  const cage: string[] = [];
  const inner: string[] = [];
  if (borders.top === 'cage') {
    cage.push('inset 0 var(--border-cage-width) 0 0 var(--border-cage)');
  } else if (borders.top === 'inner') {
    inner.push('inset 0 var(--border-inner-width) 0 0 var(--cell-inner)');
  }
  if (borders.left === 'cage') {
    cage.push('inset var(--border-cage-width) 0 0 0 var(--border-cage)');
  } else if (borders.left === 'inner') {
    inner.push('inset var(--border-inner-width) 0 0 0 var(--cell-inner)');
  }
  if (borders.bottom === 'cage') {
    cage.push('inset 0 calc(-1 * var(--border-cage-width)) 0 0 var(--border-cage)');
  }
  if (borders.right === 'cage') {
    cage.push('inset calc(-1 * var(--border-cage-width)) 0 0 0 var(--border-cage)');
  }
  shadows.push(...cage, ...inner);

  // The selected cell is outlined on all four sides. It used to skip an
  // edge inside its own cage, leaving the pale 1px gridline to stand in
  // for the ring there, which read as a box missing its bottom. The
  // brand colour is a fallback for the rare selected-while-hinted, where
  // the amber state fill means the cell carries no `--cell-sel-ring`.
  const rc = 'var(--cell-sel-ring, var(--brand-600))';
  const selectionRing = ringLayer(rc, RING_WIDTH, ALL_SIDES, borders);

  // A notes hint rings its target cell (ADR-0015) — conclusion green
  // when the answer is settled, assumption amber for a bare candidate
  // list.
  const hintSettled =
    !!hintNotes &&
    (hintNotes.kind === 'answer' ||
      (hintNotes.kind === 'grid' && hintNotes.survivor !== undefined));
  const hrc = hintSettled
    ? HIGHLIGHT_COLOR.conclusion
    : HIGHLIGHT_COLOR.assumption;
  const hintRing = ringLayer(hrc, RING_WIDTH, ALL_SIDES, borders);

  // A hint step's highlight ring (ADR-0023). It owns the cell outright
  // and replaces the hint ring, which is what used to bury the target
  // cell's green under the step's amber. Sides shared with a cell in the
  // same highlight are skipped, so a set of cells reads as one shape.
  const hlc = cellHighlight ? HIGHLIGHT_COLOR[cellHighlight] : null;
  const hs = highlightSides ?? ALL_SIDES;
  const highlightRing = hlc ? ringLayer(hlc, RING_WIDTH, hs, borders) : null;

  // A constrained region's evidence ring (ADR-0016) — the Forced move's
  // dominating cage, in `--cell-deduction` blue.
  const regionRing = ringLayer('var(--cell-deduction)', RING_WIDTH, ALL_SIDES, borders);

  // A board-corner cell rounds that corner, so its frame box-shadow
  // (and the selection ring) follow the board's radius.
  const cornerRadius =
    borders.boardCorner === 'tl'
      ? { borderTopLeftRadius: 'var(--radius-card)' }
      : borders.boardCorner === 'tr'
        ? { borderTopRightRadius: 'var(--radius-card)' }
        : borders.boardCorner === 'bl'
          ? { borderBottomLeftRadius: 'var(--radius-card)' }
          : borders.boardCorner === 'br'
            ? { borderBottomRightRadius: 'var(--radius-card)' }
            : {};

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
        ${cageClass} ${stateBgClass} ${dimClass} ${selectedTint ? 'cell-selected' : ''}`}
      style={{
        aspectRatio: '1',
        containerType: 'inline-size',
        transition:
          'background-color var(--motion-fast), opacity var(--motion-fast)',
        ...cornerRadius,
        ...(background ? { background } : {}),
        ...(shadows.length ? { boxShadow: shadows.join(', ') } : {}),
        // Raise a selected, hinted or region cell so its ring child's
        // outset segments sit above the neighbouring cells' grid lines.
        ...(cellHighlight
          ? { zIndex: HIGHLIGHT_Z[cellHighlight] }
          : isSelected || hintNotes || isRegionCell
            ? { zIndex: 5 }
            : {}),
      }}
      onClick={onClick}
    >
      {/* Cage-corner patch — closes a cage L whose corner falls in this
          cell but is reached by neither of its own edges. Drawn even
          when selected, since the selection ring no longer covers inner
          edges; suppressed only when a hint / region ring owns the cell. */}
      {!hintNotes && !isRegionCell && !cellHighlight && borders.cornerTL && (
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: 'var(--border-cage-width)',
            height: 'var(--border-cage-width)',
            background: 'var(--border-cage)',
          }}
        />
      )}
      {/* Selection ring — a child layer so it fades in cleanly
          (cell-ring-in). See `ringShadow` for the per-edge geometry. A
          notes hint or a region ring owns the cell, so its ring stands
          in for this one. */}
      {isSelected && !hintNotes && !isRegionCell && !cellHighlight && (
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: selectionRing.right,
            bottom: selectionRing.bottom,
            pointerEvents: 'none',
            ...cornerRadius,
            boxShadow: selectionRing.boxShadow,
            animation: 'cell-ring-in var(--motion-fast)',
          }}
        />
      )}
      {/* Hint ring — a raised child layer with the same per-edge
          geometry as the selection ring, so an interior bottom/right
          edge sits *on* the grid line rather than beside it (which read
          as a thicker ring). See `hintRingShadow`. */}
      {hintNotes && !cellHighlight && (
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: hintRing.right,
            bottom: hintRing.bottom,
            pointerEvents: 'none',
            ...cornerRadius,
            boxShadow: hintRing.boxShadow,
            animation: 'cell-ring-in var(--motion-fast)',
          }}
        />
      )}
      {/* Highlight ring — the role a cell plays in the current hint
          step (ADR-0023). It owns the cell outright: it replaces the
          hint ring rather than stacking on it, which is what used to
          bury the target cell's green under the step's amber. */}
      {highlightRing && (
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: highlightRing.right,
            bottom: highlightRing.bottom,
            pointerEvents: 'none',
            ...cornerRadius,
            boxShadow: highlightRing.boxShadow,
            animation: 'cell-ring-in var(--motion-fast)',
          }}
        />
      )}
      {/* Region ring — the same per-edge child layer in the deduction
          blue, marking a cell of a hint's constrained region (ADR-0016). */}
      {isRegionCell && (
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: regionRing.right,
            bottom: regionRing.bottom,
            pointerEvents: 'none',
            ...cornerRadius,
            boxShadow: regionRing.boxShadow,
            animation: 'cell-ring-in var(--motion-fast)',
          }}
        />
      )}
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
            selectedTint ? 'cell-selected-ink' : ''
          }`}
          style={{
            fontSize: '42cqw',
            lineHeight: 1,
            ...(isError || selectedTint ? {} : { color: valueColor }),
            // A player-entered value grows into place and its colour
            // settles in; clues are given, so they simply appear.
            ...(isClue ? {} : { animation: 'cell-value-enter var(--motion-base)' }),
          }}
        >
          {value}
        </span>
      ) : notes.size > 0 ? (
        <div className="grid h-full w-full grid-cols-3 gap-0 p-0.5">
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
  );
}
