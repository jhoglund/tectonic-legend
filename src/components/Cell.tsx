import type { CSSProperties } from 'react';
import type { CellBorders, CellEdge } from './cellBorders';
import type { HighlightSides, RingBend, RingEdges } from './Board';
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
  /** The line each side of a highlight set's outline steps over here.
   *  A whole straight run shares one, so the band cannot step where the
   *  line beside it changes weight (`runEdge` in Board). */
  highlightEdges: RingEdges | null;
  /** Concave corners of a highlight set's outline that fall inside this
   *  cell, with the neighbours' insets the legs have to meet. Empty for
   *  a single cell, and for a cell on a straight run (see `bendLegs`). */
  highlightBends: RingBend[];
  /** This cell's top-left point is inside a highlight set, so the set
   *  carries no lines through it and the cage patch is left out. True
   *  only when the cells above, left and up-left share the highlight. */
  cornerInSet: boolean;
  /** The line each side of this cell's region ring steps over, one per
   *  straight run of the region's edge (`runEdge` in Board). */
  regionEdges: RingEdges | null;
  /** A hint step owns the board: cells it does not name are dimmed, and
   *  a cell it names dims its own grid lines to match (ADR-0023). */
  inStep: boolean;
  /** A hint is open on the board. The selection ring is drawn only
   *  then: with a hint on screen the board carries other rings to be
   *  told apart, so the cursor needs one too. On a plain board the
   *  tint is the only mark there is, so it says where the cursor is
   *  on its own (specs/cell-states.md §1). */
  hintOpen: boolean;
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

/** Ring colour for each contradiction-chain highlight. Semantic tokens,
 *  see design-tokens §4. */
const HIGHLIGHT_COLOR: Record<string, string> = {
  assumption: 'var(--cell-assumption)',
  deduction: 'var(--cell-deduction)',
  contradiction: 'var(--cell-contradiction)',
  conclusion: 'var(--cell-conclusion)',
};

const ALL_SIDES: HighlightSides = {
  top: true,
  right: true,
  bottom: true,
  left: true,
};

/** One ring: its colour, the sides it draws, and the concave corners of
 *  a multi-cell outline that fall inside this cell. A cell draws exactly
 *  one ring, or none (specs/cell-states.md §1). */
interface Ring {
  color: string;
  sides: HighlightSides;
  /** The line each side steps over. A single cell's ring takes the
   *  cell's own four edges; a set's takes one per straight run. */
  edges: RingEdges;
  bends: RingBend[];
}

/**
 * How far a ring segment steps in from the cell's edge on one side.
 *
 * **The gap is measured from the grid line, not from the cell**
 * (specs/cell-states.md §2). An interior line belongs to the cell below
 * or to the right of it, so along a cell's top and left the line lies
 * inside the cell and the ring steps over it first; along the right and
 * bottom it lies in the neighbour, and the ring steps in by the gap
 * alone. `borders.bottom` / `borders.right` are set only on the board
 * frame, which is exactly the case where the line is inside this cell,
 * so one rule covers all four sides.
 *
 * Measure from the cell instead and the visible gap comes out 1px on two
 * sides and three times that on the other two, which was defect 11.
 */
function ringInset(edge: CellEdge): string {
  if (edge === 'cage') {
    return 'calc(var(--border-cage-width) + var(--ring-gap))';
  }
  if (edge === 'inner') {
    return 'calc(var(--border-inner-width) + var(--ring-gap))';
  }
  return 'var(--ring-gap)';
}

/** A ring side's offset from the cell's edge. A side shared with a cell
 *  in the same set is not drawn and its box reaches the boundary, so the
 *  two cells' bands overlap there and the outline runs on unbroken. */
function sideInset(drawn: boolean, edge: CellEdge): string {
  return drawn ? ringInset(edge) : '0px';
}

/** The ring as four insets of one box, so its corners are that box's
 *  corners: the same vertices an offset path would have. */
function ringShadow({ color, sides }: Ring): string {
  const w = 'var(--ring-width)';
  // A var() cannot be negated by a leading minus; the whole declaration
  // would be dropped as invalid and the ring would vanish.
  const neg = 'calc(-1 * var(--ring-width))';
  return [
    sides.top ? `inset 0 ${w} 0 0 ${color}` : null,
    sides.left ? `inset ${w} 0 0 0 ${color}` : null,
    sides.right ? `inset ${neg} 0 0 0 ${color}` : null,
    sides.bottom ? `inset 0 ${neg} 0 0 ${color}` : null,
  ]
    .filter(Boolean)
    .join(', ');
}

/**
 * The two legs that close a concave corner of a set's outline.
 *
 * At such a corner the cell draws neither of the two sides that meet
 * there, because both are shared with a cell in the set, and neither
 * neighbour's band reaches round the turn: the cell above draws its side
 * down to this cell's edge and stops, the cell beside draws its side up
 * to the same point from the other direction. The legs are the L between
 * them, each placed where that neighbour's own band sits, so the outline
 * keeps one thickness and one distance from the grid through the turn
 * (criterion 7).
 */
function bendLegs(
  bend: RingBend,
  color: string,
): { key: string; style: CSSProperties }[] {
  const arm = ringInset(bend.vertical);
  const leg = ringInset(bend.horizontal);
  const w = 'var(--ring-width)';
  const atTop = bend.corner === 'tl' || bend.corner === 'tr';
  const atLeft = bend.corner === 'tl' || bend.corner === 'bl';
  const y = (d: string): CSSProperties => (atTop ? { top: d } : { bottom: d });
  const x = (d: string): CSSProperties => (atLeft ? { left: d } : { right: d });
  const base: CSSProperties = {
    position: 'absolute',
    background: color,
    pointerEvents: 'none',
    animation: 'cell-ring-in var(--motion-fast)',
  };
  return [
    {
      key: `${bend.corner}-arm`,
      style: { ...base, ...y('0px'), ...x(arm), width: w, height: leg },
    },
    {
      key: `${bend.corner}-leg`,
      style: {
        ...base,
        ...y(leg),
        ...x('0px'),
        width: `calc(${arm} + ${w})`,
        height: w,
      },
    },
  ];
}

/** Round one board corner. The cell rounds it by the board's radius; a
 *  ring sits inside the frame, so it rounds by that much less. */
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
 * A ring is a separate child layer that fades in (`cell-ring-in`). Four
 * things ring a cell (a hint step's highlight, the hint's subject, a
 * constrained region, the selection) and a cell draws at most one of
 * them, by the precedence in specs/cell-states.md §1. A ring is the
 * outline of its region, laid `--ring-gap` inside the grid line on every
 * segment and never reaching outside its own cell: see `ringInset` for
 * why the inset differs per side, and `bendLegs` for a set's corners.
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
  highlightEdges,
  regionEdges,
  highlightBends,
  cornerInSet,
  inStep,
  hintOpen,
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
  // The dim is a token, because a named cell's lines have to match it.
  const dimStyle = isDimmed ? { opacity: 'var(--dim-opacity)' } : {};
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
  //
  // The one boundary on the board with no grid line is one between two
  // cells of the same highlight set (specs/cell-states.md §2): the set
  // is one region and one claim while the step lasts, so it has one
  // outline and nothing inside it. Every other line is drawn in full,
  // whatever rings sit beside it.
  //
  // While a step owns the board, a cell it does not name fades whole,
  // lines and all. A cell it does name keeps its fill, so it draws its
  // own lines at the same strength instead: otherwise a named cell
  // stands out with two dark sides (its own top and left) and two faint
  // ones (its neighbours'), which is not a border anyone drew.
  const dimLines = inStep && !isDimmed;
  const cageLine = dimLines ? 'var(--border-cage-dim)' : 'var(--border-cage)';
  const innerLine = dimLines ? 'var(--cell-inner-dim)' : 'var(--cell-inner)';
  const setSides = cellHighlight ? (highlightSides ?? ALL_SIDES) : ALL_SIDES;
  const shadows: string[] = [];
  const cage: string[] = [];
  const inner: string[] = [];
  if (setSides.top) {
    if (borders.top === 'cage') {
      cage.push(`inset 0 var(--border-cage-width) 0 0 ${cageLine}`);
    } else if (borders.top === 'inner') {
      inner.push(`inset 0 var(--border-inner-width) 0 0 ${innerLine}`);
    }
  }
  if (setSides.left) {
    if (borders.left === 'cage') {
      cage.push(`inset var(--border-cage-width) 0 0 0 ${cageLine}`);
    } else if (borders.left === 'inner') {
      inner.push(`inset var(--border-inner-width) 0 0 0 ${innerLine}`);
    }
  }
  if (borders.bottom === 'cage') {
    cage.push(`inset 0 calc(-1 * var(--border-cage-width)) 0 0 ${cageLine}`);
  }
  if (borders.right === 'cage') {
    cage.push(`inset calc(-1 * var(--border-cage-width)) 0 0 0 ${cageLine}`);
  }
  shadows.push(...cage, ...inner);

  // A notes hint rings its target cell (ADR-0015): conclusion green when
  // the answer is settled, assumption amber for a bare candidate list.
  const hintSettled =
    !!hintNotes &&
    (hintNotes.kind === 'answer' ||
      (hintNotes.kind === 'grid' && hintNotes.survivor !== undefined));

  // Exactly one ring, by the precedence in specs/cell-states.md §1:
  // highlight, then hint, then region, then selection. A louder claim
  // replaces a quieter one rather than stacking on it, which is what
  // used to bury a target cell's green under a step's amber. The brand
  // colour is a fallback for the rare selected-while-hinted cell, where
  // the amber state fill means there is no `--cell-sel-ring`.
  //
  // The selection ring is drawn only while a hint is open. On a plain
  // board the tint is the only mark on the grid, so it carries the
  // cursor by itself and a ring around it is one line too many. Once a
  // hint puts other rings on the board the cursor needs one of its own
  // to be read as a mark rather than as a shade of the cage.
  const cellEdges: RingEdges = {
    top: borders.top,
    right: borders.right,
    bottom: borders.bottom,
    left: borders.left,
  };
  const ring: Ring | null = cellHighlight
    ? {
        color: HIGHLIGHT_COLOR[cellHighlight],
        sides: setSides,
        edges: highlightEdges ?? cellEdges,
        bends: highlightBends,
      }
    : hintNotes
      ? {
          color: hintSettled
            ? HIGHLIGHT_COLOR.conclusion
            : HIGHLIGHT_COLOR.assumption,
          sides: ALL_SIDES,
          edges: cellEdges,
          bends: [],
        }
      : isRegionCell
        ? {
            color: 'var(--cell-deduction)',
            sides: ALL_SIDES,
            edges: regionEdges ?? cellEdges,
            bends: [],
          }
        : isSelected && hintOpen
          ? {
              color: 'var(--cell-sel-ring, var(--brand-600))',
              sides: ALL_SIDES,
              edges: cellEdges,
              bends: [],
            }
          : null;

  // A board-corner cell rounds that corner, so its frame box-shadow
  // follows the board's radius. A ring sits inside the frame by the line
  // and the gap, so it rounds by that much less and stays concentric.
  const cellCorner = cornerRadius(borders.boardCorner, 'var(--radius-card)');
  const ringCorner = cornerRadius(
    borders.boardCorner,
    'calc(var(--radius-card) - var(--border-cage-width) - var(--ring-gap))',
  );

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
        ${cageClass} ${stateBgClass} ${selectedTint ? 'cell-selected' : ''}`}
      style={{
        aspectRatio: '1',
        containerType: 'inline-size',
        transition:
          'background-color var(--motion-fast), opacity var(--motion-fast)',
        ...cellCorner,
        ...dimStyle,
        ...(background ? { background } : {}),
        ...(shadows.length ? { boxShadow: shadows.join(', ') } : {}),
        // No z-index: nothing a cell draws reaches outside its own box
        // any more, so stacking decides nothing (specs/cell-states.md
        // §4). Cells used to be raised against each other because a
        // ring reached into its neighbour to land on the shared grid
        // line, and whichever cell sat higher won the overlap.
      }}
      onClick={onClick}
    >
      {/* Cage-corner patch: closes a cage L whose corner falls in this
          cell but is reached by neither of its own edges. Drawn even
          when the cell is ringed, since no ring covers a grid line any
          more; skipped only where the corner itself is inside a
          highlight set, which carries no lines at all. A shared top or
          left alone is not enough: the cage can still turn its L at a
          point the set only touches. */}
      {!cornerInSet && borders.cornerTL && (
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
      {/* The ring: four insets of one box, so its corners are the box's
          corners and there is nothing to notch. Each side steps in from
          the grid line rather than from the cell (`ringInset`), so the
          gap reads the same the whole way round. A side shared with a
          cell in the same set is not drawn, and the box reaches the
          boundary there, so the outline runs on into the neighbour. */}
      {ring && (
        <>
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: sideInset(ring.sides.top, ring.edges.top),
              left: sideInset(ring.sides.left, ring.edges.left),
              right: sideInset(ring.sides.right, ring.edges.right),
              bottom: sideInset(ring.sides.bottom, ring.edges.bottom),
              pointerEvents: 'none',
              ...ringCorner,
              boxShadow: ringShadow(ring),
              animation: 'cell-ring-in var(--motion-fast)',
            }}
          />
          {ring.bends
            .flatMap((bend) => bendLegs(bend, ring.color))
            .map(({ key, style }) => (
              <span key={key} aria-hidden="true" style={style} />
            ))}
        </>
      )}
      {/* Content sits in one box, inset `--cell-content-inset` from the
          cell's edge: the widest grid line, the gap, a ring and a
          margin. The same box in every cell, ringed or not, so a hint
          appearing or going cannot shift a digit by a pixel. */}
      <div
        style={{
          position: 'absolute',
          inset: 'var(--cell-content-inset)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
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
