interface KeypadProps {
  maxNumber: number;
  onNumber: (n: number) => void;
}

/**
 * The number-entry keypad, 1..maxNumber: one row of equal rectangular
 * keys across the board's width. They lose some height while a hint card
 * is open (`.solve-slot` in index.css) and keep their shape. Undo lives in
 * the toolbar, and so does Clear.
 */
export function Keypad({ maxNumber, onNumber }: KeypadProps) {
  return (
    <div className="flex w-full shrink-0 gap-2">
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
