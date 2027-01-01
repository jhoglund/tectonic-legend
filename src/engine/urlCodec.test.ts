import { describe, expect, it } from 'vitest';
import { gridSizeDimensions } from '../lib/gameState';
import { generatePuzzle } from './generator';
import { GRID_SIZES } from './types';
import { decodeState, encodeState } from './urlCodec';

/** The version number a link opens with: the top four bits of its first byte. */
function versionOf(encoded: string): number {
  return atob(encoded.slice(0, 4).replace(/-/g, '+').replace(/_/g, '/')).charCodeAt(0) >> 4;
}

describe('urlCodec', () => {
  for (const size of GRID_SIZES) {
    it(`carries a ${size} game there and back`, () => {
      const [rows, cols] = gridSizeDimensions(size);
      const puzzle = generatePuzzle(rows, cols, 'easy', 77);
      const grid = puzzle.clues.map((row) => [...row]);
      grid[rows - 1][cols - 1] = puzzle.solution[rows - 1][cols - 1];

      const decoded = decodeState(encodeState(puzzle, grid, 'easy'));
      expect(decoded?.gridSize).toBe(size);
      expect(decoded?.difficulty).toBe('easy');
      expect(decoded?.grid).toEqual(grid);
      expect(decoded?.puzzle.clues).toEqual(puzzle.clues);
      expect(decoded?.puzzle.solution).toEqual(puzzle.solution);
      expect(decoded?.puzzle.layout.cellGroup).toEqual(puzzle.layout.cellGroup);
    }, 30000);
  }

  it('keeps square links on version 1, so links already shared still open', () => {
    const version = (rows: number, cols: number) => {
      const p = generatePuzzle(rows, cols, 'easy', 77);
      return versionOf(encodeState(p, p.clues, 'easy'));
    };
    expect(version(5, 5)).toBe(1);
    expect(version(8, 8)).toBe(1);
    // Builds from before 4×8 turn away any version but 1.
    expect(version(8, 4)).toBe(2);
    expect(version(12, 6)).toBe(2);
  }, 30000);
});
