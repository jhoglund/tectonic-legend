import type { HintCardStep } from '../engine/hintView';
import { HintText } from './HintText';

interface HintCardProps {
  /** One entry per step; a plain message is a single step. */
  steps: HintCardStep[];
  stepIndex: number;
  onStep: (index: number) => void;
  /** Marks the tapped cell reference on the board. */
  onCellRef: (row: number, col: number) => void;
  /** Gives the card its own close button, for where it covers the toolbar and
   *  with it the Hint button that would close it (ADR-0034). */
  onClose?: () => void;
}

/**
 * The one hint card: a plain message, a one-step hint and a walkthrough
 * all read the same way. Each step says what to look at, then what
 * follows from it in bold (ADR-0035). The card sits between the
 * number keys and the toolbar and points at the Hint button, which opens
 * and closes it, so it has no close button of its own (ADR-0031).
 */
export function HintCard({
  steps,
  stepIndex,
  onStep,
  onCellRef,
  onClose,
}: HintCardProps) {
  const step = steps[stepIndex];
  const many = steps.length > 1;

  return (
    <section aria-label="Hint" className={`hint-card${onClose ? ' has-close' : ''}`}>
      <div className={`hint-card-body${many ? ' has-rail' : ''}`}>
        <div className="flex min-h-8 shrink-0 items-center gap-1.5">
          <h2
            className={`min-w-0 flex-1 font-bold ${many ? 'text-sm' : 'text-base leading-5'}`}
            style={{ color: 'var(--text-primary)' }}
          >
            {step.title}
            {step.subtitle && (
              <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                {' '}
                {step.subtitle}
              </span>
            )}
          </h2>
          {many && (
            <>
              <button
                type="button"
                onClick={() => onStep(stepIndex - 1)}
                disabled={stepIndex <= 0}
                aria-label="Previous step"
                className="hint-step"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
              </button>
              <button
                type="button"
                onClick={() => onStep(stepIndex + 1)}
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
              className="hint-step"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          )}
        </div>

        {many && (
          <div className={`hint-rail${step.pretend ? ' is-pretend' : ''}`}>
            {step.rail.map(({ step: n, state }) => (
              <button
                key={n}
                type="button"
                onClick={() => onStep(n - 1)}
                aria-label={`Step ${n}${state === 'used' ? ', used here' : ''}`}
                aria-current={state === 'now' ? 'step' : undefined}
                className={`hint-rail-step is-${state}`}
              >
                {n}
              </button>
            ))}
          </div>
        )}

        {/* Keyed by step so a long step's scroll position does not carry over
            to the next one. */}
        <p
          key={stepIndex}
          aria-live="polite"
          className={`min-h-0 flex-1 overflow-y-auto ${many ? 'text-sm leading-[18px]' : 'text-base leading-[22px]'}`}
          style={{ color: 'var(--text-secondary)' }}
        >
          <HintText text={step.lead} quiet onCellRef={onCellRef} />
          {step.so && (
            <strong className="font-bold" style={{ color: 'var(--text-primary)' }}>
              {' '}
              <HintText text={step.so} quiet onCellRef={onCellRef} />
            </strong>
          )}
        </p>
      </div>
    </section>
  );
}
