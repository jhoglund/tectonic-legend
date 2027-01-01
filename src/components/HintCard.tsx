import { HintText } from './HintText';

export interface HintCardStep {
  text: string;
  /** The step's role colour. A contradiction chain colours its cell
   *  references by role; every other hint stays on the brand. */
  accent?: string;
}

interface HintCardProps {
  /** Technique label, e.g. "Pair elimination". */
  badge: string;
  /** One entry per step; a plain message is a single step. */
  steps: HintCardStep[];
  stepIndex: number;
  onStep: (delta: number) => void;
  /** Marks the tapped cell reference on the board. */
  onCellRef: (row: number, col: number) => void;
  /** Gives the card its own close button, for where it covers the toolbar and
   *  with it the Hint button that would close it (ADR-0034). */
  onClose?: () => void;
}

/**
 * The one hint card: a plain message, a candidate walkthrough (ADR-0015)
 * and a contradiction chain all read the same way. It sits between the
 * number keys and the toolbar and points at the Hint button, which opens
 * and closes it, so it has no close button of its own (ADR-0031).
 */
export function HintCard({
  badge,
  steps,
  stepIndex,
  onStep,
  onCellRef,
  onClose,
}: HintCardProps) {
  const step = steps[stepIndex];

  return (
    <section aria-label="Hint" className={`hint-card${onClose ? ' has-close' : ''}`}>
      <div className="hint-card-body">
        <div className="flex min-h-8 shrink-0 items-center gap-2">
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
          {steps.length > 1 && (
            <>
              <span
                className="mr-auto text-xs font-semibold"
                style={{ color: 'var(--text-secondary)' }}
              >
                {stepIndex + 1} of {steps.length}
              </span>
              <button
                type="button"
                onClick={() => onStep(-1)}
                disabled={stepIndex <= 0}
                aria-label="Previous step"
                className="hint-step"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
              </button>
              <button
                type="button"
                onClick={() => onStep(1)}
                disabled={stepIndex >= steps.length - 1}
                aria-label="Next step"
                className="hint-step is-primary"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6" /></svg>
              </button>
            </>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close hint"
              className={`hint-step${steps.length > 1 ? '' : ' ml-auto'}`}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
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
      </div>
    </section>
  );
}
