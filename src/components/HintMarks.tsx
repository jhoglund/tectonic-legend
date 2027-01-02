import type { CSSProperties } from 'react';
import type { HintCellView, HintSpan } from '../engine/hintView';

/** A cell's fill while a hint is open (ADR-0035). */
export function hintFill({ role }: HintCellView): string {
  switch (role) {
    case 'now':
      return 'var(--hint-now)';
    case 'evidence':
      return 'var(--hint-evidence)';
    case 'rest':
      return 'var(--hint-rest)';
    case 'past':
      return 'var(--hint-past)';
    case 'pretend':
      return 'var(--hint-pretend)';
    default:
      return 'var(--hint-cell)';
  }
}

function hintInk({ role, pretend }: HintCellView): string {
  switch (role) {
    case 'now':
      return pretend ? 'var(--hint-now-pretend-ink)' : 'var(--hint-now-ink)';
    case 'evidence':
    case 'used':
      return 'var(--hint-evidence-ink)';
    case 'rest':
      return 'var(--hint-rest-ink)';
    case 'past':
      return 'var(--hint-past-ink)';
    case 'pretend':
    case 'tested':
      return 'var(--hint-pretend-ink)';
    case 'goal':
    case 'blocker':
      return 'var(--hint-blocker-ink)';
    default:
      return 'var(--hint-idle-ink)';
  }
}

/** Type size of the numbers, as a share of the cell. */
function numberSize(view: HintCellView): number {
  const n = Math.max(1, view.numbers.length);
  if (n > 3) return 32;
  if (n === 3) return 34;
  if (n === 2) return 41;
  switch (view.role) {
    case 'now':
      return 64;
    case 'evidence':
    case 'pretend':
      return 58;
    case 'blocker':
      return 50;
    case 'idle':
      return 44;
    default:
      return 54;
  }
}

/** An outline drawn inside the cell, clear of its grid lines. */
function outline(view: HintCellView): CSSProperties | null {
  if (view.role === 'used') {
    return { border: 'clamp(2px, 7cqw, 4px) solid var(--hint-evidence-ink)' };
  }
  if (view.role === 'pretend' && view.used) {
    return { border: 'clamp(2px, 7cqw, 4px) solid var(--hint-pretend-ink)' };
  }
  if (view.role === 'pretend' || view.role === 'tested') {
    return { border: '2px dashed var(--hint-pretend-ink)' };
  }
  return null;
}

/** The step number in a cell's corner, as it stands in the card's row. */
function chipStyle(view: HintCellView, used: boolean): CSSProperties {
  if (view.role === 'now') {
    return { background: 'var(--hint-now)', color: 'var(--hint-now-ink)' };
  }
  if (view.role === 'pretend') {
    return { background: 'var(--hint-pretend-ink)', color: 'var(--hint-pretend)' };
  }
  return used
    ? { background: 'var(--hint-evidence-ink)', color: 'var(--hint-on-evidence-ink)' }
    : { background: 'var(--hint-past-chip)', color: 'var(--hint-past-chip-ink)' };
}

/**
 * Everything a hint prints in one cell: its numbers, crossed out or not,
 * the outline that ties it to the step being read, and the number of the
 * step it came from. Sized from the cell, which is a query container.
 */
export function HintMarks({ view }: { view: HintCellView }) {
  return view.cancelled.length > 0 ? <CountMarks view={view} /> : <NumberMarks view={view} />;
}

/** A line through a number, `width` long. */
function Cut({ width, height, color }: { width: string; height: string; color: string }) {
  return (
    <span
      aria-hidden="true"
      style={{
        position: 'absolute',
        left: '50%',
        top: '50%',
        width,
        height,
        borderRadius: 2,
        background: color,
        transform: 'translate(-50%, -50%) rotate(-45deg)',
      }}
    />
  );
}

/** What a cell can still be, large, over the numbers that are out. */
function CountMarks({ view }: { view: HintCellView }) {
  const { numbers, struck, chips, role, cancelled } = view;
  const ink = hintInk(view);
  const out =
    role === 'now'
      ? 'var(--hint-now-out-ink)'
      : role === 'evidence'
        ? 'var(--hint-evidence-ink)'
        : 'var(--hint-past-ink)';
  const ring = outline(view);
  const room = chips.length > 0;
  const size = [56, 42, 33, 27][Math.min(numbers.length, 4) - 1] - (room ? 6 : 0);
  return (
    <>
      {ring && (
        <span
          aria-hidden="true"
          style={{ position: 'absolute', inset: 'var(--border-cage-width)', ...ring }}
        />
      )}
      <span
        style={{
          position: 'absolute',
          inset: 'var(--border-cage-width)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '5cqw',
          lineHeight: 1,
          fontWeight: 700,
        }}
      >
        <span
          style={{
            display: 'flex',
            // Two numbers stand well apart, so 1 and 4 never read as 14.
            gap: numbers.length === 2 ? (room ? '11cqw' : '16cqw') : room ? '5cqw' : '8cqw',
            paddingLeft: room ? 'max(22cqw, 9px)' : 0,
            fontSize: `${size}cqw`,
            lineHeight: 0.85,
            color: ink,
          }}
        >
          {numbers.map((n) => (
            <span key={n} style={{ position: 'relative' }}>
              {n}
              {struck && <Cut width="1.05em" height="clamp(1.5px, 4cqw, 3px)" color="var(--hint-cut)" />}
            </span>
          ))}
        </span>
        <span
          style={{
            display: 'flex',
            gap: cancelled.length > 3 ? '6cqw' : '9cqw',
            fontSize: 'clamp(9px, 26cqw, 16px)',
            lineHeight: 0.85,
            color: out,
          }}
        >
          {cancelled.map(({ number, now }) => (
            <span key={number} style={{ position: 'relative' }}>
              {number}
              <Cut
                width="1.15em"
                height="1px"
                color={now && role === 'now' ? 'var(--hint-cut)' : out}
              />
            </span>
          ))}
        </span>
      </span>
      <Chips view={view} />
    </>
  );
}

function NumberMarks({ view }: { view: HintCellView }) {
  const { numbers, struck, chips, role } = view;
  const ring = outline(view);
  const one = numbers.length === 1;
  const columns = numbers.length > 3 ? Math.ceil(numbers.length / 2) : numbers.length;
  const ink = hintInk(view);
  const cut = role === 'now' || role === 'tested' ? 'var(--hint-cut)' : ink;
  const asks = numbers.length === 0 && (role === 'now' || role === 'goal');
  return (
    <>
      {ring && (
        <span
          aria-hidden="true"
          style={{ position: 'absolute', inset: 'var(--border-cage-width)', ...ring }}
        />
      )}
      <span
        style={{
          position: 'absolute',
          inset: 'var(--border-cage-width)',
          display: 'grid',
          gridTemplateColumns: `repeat(${Math.max(1, columns)}, auto)`,
          alignContent: 'center',
          justifyContent: 'center',
          justifyItems: 'center',
          // Wide enough that 1 and 2 never read as 12.
          columnGap: numbers.length === 2 ? '12cqw' : '7cqw',
          rowGap: '4cqw',
          // The numbers make room for a step number in the corner.
          paddingTop: chips.length === 0 ? 0 : one ? '8cqw' : '18cqw',
          paddingLeft: chips.length === 1 && one ? '10cqw' : 0,
          fontSize: `${numberSize(view)}cqw`,
          fontWeight: role === 'idle' || (role === 'rest' && !struck) ? 500 : 700,
          lineHeight: 1,
          color: ink,
        }}
      >
        {asks && '?'}
        {numbers.map((n) => (
          <span key={n} style={{ position: 'relative' }}>
            {n}
            {struck && (
              <Cut
                width={one ? '72cqw' : '1.05em'}
                height={one ? 'clamp(2px, 5.5cqw, 4px)' : 'clamp(1.5px, 3.5cqw, 3px)'}
                color={cut}
              />
            )}
          </span>
        ))}
      </span>
      <Chips view={view} />
    </>
  );
}

/** The numbers of the steps a cell's marks came from. */
function Chips({ view }: { view: HintCellView }) {
  return (
    <>
      {view.chips.map(({ step, used }, i) => (
        <span
          key={step}
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: 'var(--border-cage-width)',
            [i === 0 ? 'left' : 'right']: 'var(--border-cage-width)',
            minWidth: '1.35em',
            padding: '0 0.2em',
            borderRadius: i === 0 ? '0 0 5px 0' : '0 0 0 5px',
            fontSize: 'clamp(9px, 25cqw, 13px)',
            fontWeight: 700,
            lineHeight: 1.35,
            textAlign: 'center',
            ...chipStyle(view, used),
          }}
        >
          {step}
        </span>
      ))}
    </>
  );
}

/**
 * The numbers a whole cage holds, drawn once across a run of its cells.
 * In every cell apart they would read as each cell's own options.
 */
export function HintSpanMark({
  span,
  rows,
  cols,
}: {
  span: HintSpan;
  rows: number;
  cols: number;
}) {
  const down = span.rows > span.cols;
  const run = Math.max(span.rows, span.cols);
  // Cell lengths each number may take, so a long set still fits the run.
  const each = Math.min(0.5, (run - 0.2) / span.numbers.length);
  return (
    <div
      aria-hidden="true"
      style={{
        position: 'absolute',
        left: `${(span.col / cols) * 100}%`,
        top: `${(span.row / rows) * 100}%`,
        width: `${(span.cols / cols) * 100}%`,
        height: `${(span.rows / rows) * 100}%`,
        display: 'grid',
        placeItems: 'center',
        pointerEvents: 'none',
        containerType: 'size',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: down ? 'column' : 'row',
          alignItems: 'center',
          justifyContent: 'space-around',
          width: down ? '62cqw' : `${(each * span.numbers.length * 100) / run}cqw`,
          height: down ? `${(each * span.numbers.length * 100) / run}cqh` : '62cqh',
          borderRadius: 'var(--radius-button)',
          background: 'var(--hint-evidence-ink)',
          color: 'var(--hint-on-evidence-ink)',
          fontSize: down ? '44cqw' : '44cqh',
          fontWeight: 700,
          lineHeight: 1,
        }}
      >
        {span.numbers.map((n) => (
          <span key={n}>{n}</span>
        ))}
      </div>
    </div>
  );
}
