/**
 * Renders hint text with cell references — "A3", "B4" — pulled out as
 * clickable tokens. Tapping one marks that cell on the board, so a
 * player can follow a hint without hunting for the coordinate.
 *
 * Used by the hint card and the tutorials.
 */

/** Column letter + 1-based row, e.g. "C3" or "D12" — matched as a whole
 *  word. Rows run to 12 on the 6×12 board. */
const CELL_REF = /\b([A-H](?:1[0-2]|[1-9]))\b/g;
const IS_CELL_REF = /^[A-H](?:1[0-2]|[1-9])$/;
const CELL_REF_OR_VALUE = /\b([A-H](?:1[0-2]|[1-9])|[1-8])\b/g;
const IS_VALUE = /^[1-8]$/;
/** Punctuation that must not be orphaned onto the next line when the
 *  reference before it sits at a line break. */
const TRAILING_PUNCT = /^[,.;:!?]+/;

interface HintTextProps {
  text: string;
  /** Colour for the cell-reference tokens. */
  accent?: string;
  /** References take the font and weight of the sentence, so its one
   *  strong part stays the conclusion (ADR-0035). */
  quiet?: boolean;
  /** Bold standalone values, used by tutorial copy. */
  emphasizeValues?: boolean;
  /** Called with the 0-based row/col when a reference is tapped. */
  onCellRef: (row: number, col: number) => void;
}

export function HintText({
  text,
  accent = 'var(--brand-600)',
  quiet = false,
  emphasizeValues = false,
  onCellRef,
}: HintTextProps) {
  const splitter = emphasizeValues ? CELL_REF_OR_VALUE : CELL_REF;
  const parts = text.split(splitter);
  return (
    <>
      {parts.map((part, i) => {
        if (IS_VALUE.test(part) && emphasizeValues) {
          return (
            <strong
              // biome-ignore lint/suspicious/noArrayIndexKey: segments of one split string, position is the identity
              key={i}
              style={{
                color: 'var(--text-primary)',
                fontFamily: 'var(--font-mono)',
                fontWeight: 700,
              }}
            >
              {part}
            </strong>
          );
        }
        if (!IS_CELL_REF.test(part)) {
          // Punctuation that follows a reference is drawn with it, so
          // it is dropped here — see the reference branch below.
          const afterRef = i > 0 && IS_CELL_REF.test(parts[i - 1]);
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: segments of one split string, position is the identity
            <span key={i}>{afterRef ? part.replace(TRAILING_PUNCT, '') : part}</span>
          );
        }
        const col = part.charCodeAt(0) - 65;
        const row = Number(part.slice(1)) - 1;
        // The reference and the punctuation after it travel as one
        // unbreakable token, so a line never starts with a comma.
        const trailing = TRAILING_PUNCT.exec(parts[i + 1] ?? '')?.[0] ?? '';
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: segments of one split string, position is the identity
          <span key={`ref${i}`} style={{ whiteSpace: 'nowrap' }}>
            <button
              type="button"
              onClick={() => onCellRef(row, col)}
              className="cursor-pointer"
              style={{
                display: 'inline',
                padding: 0,
                border: 'none',
                background: 'none',
                font: 'inherit',
                color: quiet ? 'inherit' : accent,
                textDecoration: 'underline',
                ...(quiet
                  ? { textUnderlineOffset: 3, textDecorationThickness: 1 }
                  : { fontWeight: 700, fontFamily: 'var(--font-mono)' }),
              }}
            >
              {part}
            </button>
            {trailing}
          </span>
        );
      })}
    </>
  );
}
