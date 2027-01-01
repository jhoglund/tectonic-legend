import type { Puzzle, PuzzleLayout, Group, Difficulty, GridSize } from './types';
import { posKey } from './types';
import { buildNeighborCache, buildCellGroupMap } from './validator';

const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard', 'expert'];

/** The grid each header (version and grid-type bit) stands for. Version 1 knew
 *  only the square grids; version 2 adds 4×8 and 6×12 (ADR-0033, 0034). A build that predates
 *  a version turns its links away instead of reading them as another shape. */
const GRID_BY_HEADER: { version: number; gridType: number; size: GridSize; rows: number; cols: number }[] = [
  { version: 1, gridType: 0, size: '5x5', rows: 5, cols: 5 },
  { version: 1, gridType: 1, size: '8x8', rows: 8, cols: 8 },
  { version: 2, gridType: 0, size: '4x8', rows: 8, cols: 4 },
  { version: 2, gridType: 1, size: '6x12', rows: 12, cols: 6 },
];

class BitWriter {
  private bytes: number[] = [];
  private current = 0;
  private bitPos = 0;

  write(value: number, bits: number): void {
    for (let i = bits - 1; i >= 0; i--) {
      if (value & (1 << i)) {
        this.current |= 1 << (7 - this.bitPos);
      }
      this.bitPos++;
      if (this.bitPos === 8) {
        this.bytes.push(this.current);
        this.current = 0;
        this.bitPos = 0;
      }
    }
  }

  finish(): Uint8Array {
    if (this.bitPos > 0) {
      this.bytes.push(this.current);
    }
    return new Uint8Array(this.bytes);
  }
}

class BitReader {
  private bytes: Uint8Array;
  private bytePos = 0;
  private bitPos = 0;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
  }

  read(bits: number): number {
    let value = 0;
    for (let i = 0; i < bits; i++) {
      value <<= 1;
      if (this.bytePos < this.bytes.length) {
        if (this.bytes[this.bytePos] & (1 << (7 - this.bitPos))) {
          value |= 1;
        }
        this.bitPos++;
        if (this.bitPos === 8) {
          this.bytePos++;
          this.bitPos = 0;
        }
      }
    }
    return value;
  }
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function rebuildLayout(rows: number, cols: number, cellGroupIds: number[][]): PuzzleLayout {
  const groupMap = new Map<number, { row: number; col: number }[]>();
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const gid = cellGroupIds[r][c];
      if (!groupMap.has(gid)) groupMap.set(gid, []);
      groupMap.get(gid)!.push({ row: r, col: c });
    }
  }

  const groups: Group[] = [];
  for (const [id, cells] of groupMap) {
    groups.push({ id, cells });
  }
  groups.sort((a, b) => a.id - b.id);

  const cellToGroup = new Map<string, number>();
  for (const group of groups) {
    for (const { row, col } of group.cells) {
      cellToGroup.set(posKey(row, col), group.id);
    }
  }

  return {
    rows,
    cols,
    groups,
    cellToGroup,
    neighbors: buildNeighborCache(rows, cols),
    cellGroup: buildCellGroupMap(rows, cols, groups),
  };
}

export interface EncodedState {
  puzzle: Puzzle;
  grid: number[][];
  difficulty: Difficulty;
  gridSize: GridSize;
}

export function encodeState(
  puzzle: Puzzle,
  grid: number[][],
  difficulty: Difficulty
): string {
  const { rows, cols, cellGroup } = puzzle.layout;
  const w = new BitWriter();

  // Byte 0: version(4) | gridType(1) | difficulty(2) | reserved(1)
  const header = GRID_BY_HEADER.find((h) => h.rows === rows && h.cols === cols);
  if (!header) throw new Error(`No share format for a ${cols}×${rows} grid`);
  const diffIdx = DIFFICULTIES.indexOf(difficulty);
  w.write(header.version, 4);
  w.write(header.gridType, 1);
  w.write(diffIdx, 2);
  w.write(0, 1);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      w.write(cellGroup[r][c], 5);
      w.write(puzzle.clues[r][c], 3);
      w.write(puzzle.solution[r][c], 3);
      w.write(grid[r][c], 3);
    }
  }

  return toBase64Url(w.finish());
}

export function decodeState(encoded: string): EncodedState | null {
  try {
    const bytes = fromBase64Url(encoded);
    const rd = new BitReader(bytes);

    const version = rd.read(4);
    const gridType = rd.read(1);
    const diffIdx = rd.read(2);
    rd.read(1); // reserved

    const header = GRID_BY_HEADER.find((h) => h.version === version && h.gridType === gridType);
    if (!header) return null;
    const { rows, cols, size: gridSize } = header;
    const difficulty = DIFFICULTIES[diffIdx];

    const cellGroupIds: number[][] = Array.from({ length: rows }, () => Array(cols).fill(0));
    const clues: number[][] = Array.from({ length: rows }, () => Array(cols).fill(0));
    const solution: number[][] = Array.from({ length: rows }, () => Array(cols).fill(0));
    const grid: number[][] = Array.from({ length: rows }, () => Array(cols).fill(0));

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        cellGroupIds[r][c] = rd.read(5);
        clues[r][c] = rd.read(3);
        solution[r][c] = rd.read(3);
        grid[r][c] = rd.read(3);
      }
    }

    const layout = rebuildLayout(rows, cols, cellGroupIds);
    const puzzle: Puzzle = { layout, clues, solution };

    return { puzzle, grid, difficulty, gridSize };
  } catch {
    return null;
  }
}
