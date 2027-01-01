import type { ReactNode } from 'react';

interface KeypadProps {
  maxNumber: number;
  onNumber: (n: number) => void;
  /** Stack the keys in a column beside the board (ADR-0032). */
  vertical?: boolean;
  /** Buttons that stand over the numbers in that column. */
  children?: ReactNode;
}

/**
 * The number-entry keypad, 1..maxNumber: one row of equal rectangular
 * keys across the board's width. They lose some height while a hint card
 * is open (`.solve-slot` in index.css) and keep their shape. Undo lives in
 * the toolbar, and so does Clear. In the Side keys layout they are a column
 * as tall as the board.
 */
export function Keypad({ maxNumber, onNumber, vertical = false, children }: KeypadProps) {
  return (
    <div className={vertical ? 'solve-keys-side' : 'flex w-full shrink-0 gap-2'}>
      {children}
      {Array.from({ length: maxNumber }, (_, i) => i + 1).map((n) => (
        <button
          key={n}
          type="button"
          onClick={() => onNumber(n)}
          className="solve-key"
        >
          {n}
        </button>
      ))}
    </div>
  );
}
