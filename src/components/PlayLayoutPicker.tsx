import {
  type PlayHand,
  type PlayLayout,
  PLAY_LAYOUT_LABEL,
  setPlayLayout,
  usePlayLayout,
} from '../lib/playLayout';

const HANDS: { id: PlayHand; label: string }[] = [
  { id: 'left', label: 'Left' },
  { id: 'right', label: 'Right' },
];

const LAYOUTS: { id: PlayLayout; blurb: string }[] = [
  { id: 'standard', blurb: 'Board at the top, keys under it' },
  { id: 'side', blurb: 'Lower board, keys beside it' },
];

/** The layout in miniature: board, buttons and number keys. */
function LayoutPicture({ layout, hand }: { layout: PlayLayout; hand: PlayHand }) {
  const side = layout === 'side';
  const boardX = side && hand === 'left' ? 16 : 6;
  const board = side ? { y: 66, size: 50 } : { y: 14, size: 60 };
  const cell = board.size / 5;
  return (
    <svg
      viewBox="0 0 72 122"
      aria-hidden="true"
      className="mx-auto block"
      style={{ height: 112 }}
    >
      <rect
        x="0.5"
        y="0.5"
        width="71"
        height="121"
        rx="9"
        fill="var(--surface)"
        stroke="var(--border)"
      />
      <rect x={boardX} y={board.y} width={board.size} height={board.size} rx="2" fill="var(--cage-3)" />
      {[1, 2, 3, 4].map((i) => (
        <path
          key={i}
          d={`M${boardX + i * cell} ${board.y}v${board.size}M${boardX} ${board.y + i * cell}h${board.size}`}
          stroke="var(--surface-elevated)"
          strokeWidth="1"
        />
      ))}
      <rect x="6" y={side ? 55 : 90} width="60" height="7" rx="2" fill="var(--text-tertiary)" />
      {[0, 1, 2, 3, 4].map((i) =>
        side ? (
          <rect
            key={i}
            x={hand === 'left' ? 6 : 58}
            y={66 + i * 10.4}
            width="8"
            height="8.4"
            rx="2"
            fill="var(--brand-600)"
          />
        ) : (
          <rect key={i} x={6 + i * 12.4} y="77" width="10.4" height="9" rx="2" fill="var(--brand-600)" />
        ),
      )}
    </svg>
  );
}

/**
 * Picks the solving-screen layout and the hand it is built for (ADR-0032).
 * Settings shows it, and so does the pause sheet, so a player can switch
 * without leaving the puzzle.
 */
export function PlayLayoutPicker() {
  const { layout, hand } = usePlayLayout();

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <span
          id="playing-hand"
          className="text-sm font-medium"
          style={{ color: 'var(--text-primary)' }}
        >
          Playing hand
        </span>
        {/* biome-ignore lint/a11y/useSemanticElements: a two-button toggle, not a form fieldset */}
        <div
          role="group"
          aria-labelledby="playing-hand"
          className="flex w-1/2 gap-1 p-1"
          style={{ background: 'var(--surface-track)', borderRadius: 'var(--radius-button)' }}
        >
          {HANDS.map((h) => {
            const active = hand === h.id;
            return (
              <button
                key={h.id}
                type="button"
                aria-pressed={active}
                onClick={() => setPlayLayout({ hand: h.id })}
                className="min-h-11 flex-1 cursor-pointer text-sm font-medium"
                style={{
                  borderRadius: 'calc(var(--radius-button) - 2px)',
                  background: active ? 'var(--surface-elevated)' : 'transparent',
                  color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                  boxShadow: active ? 'var(--shadow-cell)' : 'none',
                }}
              >
                {h.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {LAYOUTS.map((l) => {
          const active = layout === l.id;
          return (
            <button
              key={l.id}
              type="button"
              aria-pressed={active}
              onClick={() => setPlayLayout({ layout: l.id })}
              className="flex min-w-0 cursor-pointer flex-col p-3 text-left"
              style={{
                background: 'var(--surface-elevated)',
                borderRadius: 'var(--radius-card)',
                border: `1px solid ${active ? 'var(--brand-600)' : 'var(--border)'}`,
                boxShadow: active ? 'inset 0 0 0 1px var(--brand-600)' : 'none',
              }}
            >
              <LayoutPicture layout={l.id} hand={hand} />
              <span
                className="mt-2 text-sm font-medium"
                style={{ color: 'var(--text-primary)' }}
              >
                {PLAY_LAYOUT_LABEL[l.id]}
              </span>
              <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                {l.blurb}
              </span>
            </button>
          );
        })}
      </div>

      <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
        {layout === 'standard'
          ? 'Standard is the same for both hands.'
          : 'The number keys and Notes sit by your playing thumb.'}
      </p>
    </div>
  );
}
