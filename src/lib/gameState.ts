import type { GameState, GridSize, Puzzle } from '../engine/types';
import { findErrors, isSolved } from '../engine/validator';

/** `[rows, cols]` for a size, which is itself written columns first. */
export function gridSizeDimensions(size: GridSize): [number, number] {
  const [cols, rows] = size.split('x').map(Number);
  return [rows, cols];
}

/** A size as the player reads it, e.g. "4×8". */
export function gridSizeLabel(size: GridSize): string {
  return size.replace('x', '×');
}

export function createGameState(
  puzzle: Puzzle,
  grid: number[][] = puzzle.clues,
): GameState {
  const { rows, cols } = puzzle.layout;
  const clonedGrid = grid.map((row) => [...row]);
  const isClue = puzzle.clues.map((row) => row.map((value) => value !== 0));
  const errors = findErrors(clonedGrid, puzzle.layout, puzzle.solution, isClue);

  return {
    puzzle,
    grid: clonedGrid,
    isClue,
    notes: Array.from({ length: rows }, () =>
      Array.from({ length: cols }, () => new Set<number>()),
    ),
    errors,
    isSolved: isSolved(clonedGrid, puzzle.layout, errors),
  };
}
