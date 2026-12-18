import type { ReactNode } from 'react';
import { HintText } from './HintText';

export interface HintCardStep {
  text: string;
  /** The step's role colour. A contradiction chain colours its track and
   *  its cell references by role; every other hint stays on the brand. */
  accent?: string;
}

interface HintCardProps {
  /** Technique label, e.g. "Pair elimination". */
  badge: string;
  /** One entry per step; a plain message is a single step. */
  steps: HintCardStep[];
  stepIndex: number;
  onStep: (delta: number) => void;
  onJump: (index: number) => void;
  /** Marks the tapped cell reference on the board. */
  onCellRef: (row: number, col: number) => void;
  /** The move this hint settles, offered on its last step. */
  place?: { label: string; onPlace: () => void } | null;
  /** The card has the keypad's slot to itself: it fills the slot, keeps its
   *  controls on one fixed line and points at the Hint button. Otherwise it
   *  is a short message, sized to its text, above the keypad. */
  fillsSlot: boolean;
}

function StepButton({
  label,
  path,
  primary = false,
  disabled,
  onClick,
}: {
  label: string;
  path: string;
  primary?: boolean;
  disabled: boolean;
  onClick: () => void;
}): ReactNode {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className={`hint-step${primary ? ' is-primary' : ''}`}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={path} />
      </svg>
    </button>
  );
}

/**
 * The one hint card: a plain message, a candidate walkthrough (ADR-0015)
 * and a contradiction chain all read the same way. It has no close button
 * of its own, because the Hint button it sits above opens and closes it
 * (ADR-0030).
 */
export function HintCard({
  badge,
  steps,
  stepIndex,
  onStep,
  onJump,
  onCellRef,
  place = null,
  fillsSlot,
}: HintCardProps) {
  const step = steps[stepIndex];
  const stepped = steps.length > 1;
  const atEnd = stepIndex >= steps.length - 1;

  return (
    <section
      aria-label="Hint"
      className={`hint-card${fillsSlot ? ' fills-slot' : ''}`}
    >
      <div className="flex shrink-0 items-center justify-between gap-2">
        <span
          className="inline-block text-xs font-semibold"
          style={{
            color: 'var(--text-on-brand)',
            background: 'var(--brand-600)',
            borderRadius: 'var(--radius-chip)',
            padding: '2px 10px',
          }}
        >
          {badge}
        </span>
        {stepped && (
          <span
            className="text-xs font-semibold"
            style={{ color: 'var(--text-secondary)' }}
          >
            {stepIndex + 1} of {steps.length}
          </span>
        )}
      </div>

      {/* Keyed by step so a long step's scroll position does not carry over
          to the next one. */}
      <p
        key={stepIndex}
        aria-live="polite"
        className="min-h-0 flex-1 overflow-y-auto text-sm font-medium"
        style={{ color: 'var(--text-secondary)' }}
      >
        <HintText text={step.text} accent={step.accent} onCellRef={onCellRef} />
      </p>

      {(stepped || place) && (
        <div className="flex shrink-0 items-center gap-3">
          {stepped && (
            <>
              <StepButton
                label="Previous step"
                path="M15 18l-6-6 6-6"
                disabled={stepIndex <= 0}
                onClick={() => onStep(-1)}
              />
              <div className="flex flex-1 gap-1.5">
                {steps.map((s, i) => (
                  <button
                    // biome-ignore lint/suspicious/noArrayIndexKey: step track, position is the step number
                    key={i}
                    type="button"
                    onClick={() => onJump(i)}
                    aria-label={`Go to step ${i + 1}`}
                    aria-current={i === stepIndex ? 'step' : undefined}
                    className="hint-track"
                  >
                    <span
                      style={{
                        background:
                          i <= stepIndex
                            ? (s.accent ?? 'var(--brand-600)')
                            : 'var(--border)',
                      }}
                    />
                  </button>
                ))}
              </div>
            </>
          )}
          {atEnd && place ? (
            <button type="button" onClick={place.onPlace} className="hint-place">
              {place.label}
            </button>
          ) : (
            <StepButton
              label="Next step"
              path="M9 18l6-6-6-6"
              primary
              disabled={atEnd}
              onClick={() => onStep(1)}
            />
          )}
        </div>
      )}
    </section>
  );
}
