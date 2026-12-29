import { useState } from 'react';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { describePlayLayout, usePlayLayout } from '../lib/playLayout';
import { PlayLayoutPicker } from './PlayLayoutPicker';

interface PauseSheetProps {
  open: boolean;
  onResume: () => void;
  onAbandon: () => void;
}

/** Pause overlay: a bottom sheet with Resume, Play layout and Abandon. */
export function PauseSheet({ open, ...props }: PauseSheetProps) {
  // Mounted only while open, so every pause starts with the picker closed.
  return open ? <OpenPauseSheet {...props} /> : null;
}

function OpenPauseSheet({ onResume, onAbandon }: Omit<PauseSheetProps, 'open'>) {
  const [layoutOpen, setLayoutOpen] = useState(false);
  const playLayout = usePlayLayout();
  useEscapeKey(onResume, true);

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: backdrop is a mouse affordance; the keyboard path is Escape via useEscapeKey
    <div
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onResume();
      }}
      className="fixed inset-0 flex items-end justify-center"
      style={{ background: 'rgba(0,0,0,0.4)', zIndex: 'var(--z-overlay)' }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Paused"
        className="flex w-full flex-col"
        style={{
          maxWidth: '430px',
          background: 'var(--surface-elevated)',
          borderTopLeftRadius: 'var(--radius-modal)',
          borderTopRightRadius: 'var(--radius-modal)',
          padding: 'var(--space-4)',
          paddingBottom: 'calc(env(safe-area-inset-bottom) + var(--space-4))',
        }}
      >
        <div
          className="mx-auto mb-4"
          style={{ width: 36, height: 5, borderRadius: 999, background: 'var(--border)' }}
        />
        <h2 className="mb-4 text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>
          Paused
        </h2>

        <button
          type="button"
          onClick={onResume}
          className="mb-2 cursor-pointer py-3.5 text-base font-semibold"
          style={{
            background: 'var(--brand-600)',
            color: 'var(--text-on-brand)',
            borderRadius: 'var(--radius-button)',
          }}
        >
          Resume
        </button>
        <button
          type="button"
          onClick={() => setLayoutOpen((v) => !v)}
          aria-expanded={layoutOpen}
          className="mb-2 flex cursor-pointer items-center gap-2 px-4 py-3.5 text-base font-medium"
          style={{
            color: 'var(--text-primary)',
            borderRadius: 'var(--radius-button)',
            border: '1px solid var(--border)',
          }}
        >
          <span className="mr-auto">Play layout</span>
          <span className="text-sm" style={{ color: 'var(--text-secondary)' }}>
            {describePlayLayout(playLayout)}
          </span>
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            style={{
              color: 'var(--text-secondary)',
              transform: layoutOpen ? 'rotate(180deg)' : 'none',
              transition: 'transform var(--motion-base)',
            }}
          >
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
        {layoutOpen && (
          <div className="px-1 pt-1 pb-4">
            <PlayLayoutPicker />
          </div>
        )}
        <button
          type="button"
          onClick={onAbandon}
          className="cursor-pointer py-3.5 text-base font-medium"
          style={{
            color: 'var(--danger)',
            borderRadius: 'var(--radius-button)',
            border: '1px solid var(--border)',
          }}
        >
          Abandon puzzle
        </button>
      </div>
    </div>
  );
}
