import { describe, it, expect } from 'vitest';
import { generatePuzzle } from '../engine/generator';
import { encodeState } from '../engine/urlCodec';
import { sharedPuzzleFromHash } from './sharedLink';

describe('sharedPuzzleFromHash', () => {
  it('reads a puzzle a share link carries', () => {
    const puzzle = generatePuzzle(5, 5, 'medium', 404);
    const grid = puzzle.clues.map((row) => [...row]);
    grid[0][0] = grid[0][0] === 0 ? puzzle.solution[0][0] : grid[0][0];
    const encodedState = encodeState(puzzle, grid, 'medium');

    const shared = sharedPuzzleFromHash(`#${encodedState}`);
    expect(shared).toEqual({
      encodedState,
      difficulty: 'medium',
      gridSize: '5x5',
    });
    // The leading hash is optional: window.location.hash carries it,
    // a hash read from anywhere else may not.
    expect(sharedPuzzleFromHash(encodedState)).toEqual(shared);
  });

  it('gives nothing for a hash with no puzzle in it', () => {
    expect(sharedPuzzleFromHash('')).toBeNull();
    expect(sharedPuzzleFromHash('#')).toBeNull();
    expect(sharedPuzzleFromHash('#not-a-puzzle')).toBeNull();
  });
});
