import { decodeState } from '../engine/urlCodec';
import type { Difficulty, GridSize } from '../engine/types';

/** A playable puzzle carried in a link's hash. */
export interface SharedPuzzle {
  /** The hash itself, to hand straight to the game as resume state. */
  encodedState: string;
  difficulty: Difficulty;
  gridSize: GridSize;
}

/**
 * Read a shared puzzle out of a location hash.
 *
 * `getShareUrl` writes the whole game state there (`src/engine/urlCodec.ts`),
 * and this is the only thing in the app that reads the location back, so a
 * pasted link has one route in: HomeTab opens the board with it. Pure, so
 * the caller passes `window.location.hash` rather than this reaching for it.
 *
 * Returns null for an empty or unreadable hash, which is the common case:
 * the app is normally opened without one.
 */
export function sharedPuzzleFromHash(hash: string): SharedPuzzle | null {
  const encodedState = hash.replace(/^#/, '');
  if (!encodedState) return null;
  const decoded = decodeState(encodedState);
  if (!decoded) return null;
  return {
    encodedState,
    difficulty: decoded.difficulty,
    gridSize: decoded.gridSize,
  };
}
