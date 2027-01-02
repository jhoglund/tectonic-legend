import { describe, it, expect } from 'vitest';
import { generatePuzzle } from './generator';
import {
  findHint,
  classifyMove,
  trimStepsToContradiction,
  explainWhyNot,
} from './hints';
import { decodeState } from './urlCodec';
import type { PuzzleLayout, Group, Position } from './types';

/**
 * Build a deterministic layout from a grid of cage ids (0-based,
 * contiguous). The random generator can't be relied on to produce a
 * specific cage shape, so the domination tests pin one by hand.
 */
function makeLayout(cageIds: number[][]): PuzzleLayout {
  const rows = cageIds.length;
  const cols = cageIds[0].length;

  const byId = new Map<number, Position[]>();
  const cellToGroup = new Map<string, number>();
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const id = cageIds[r][c];
      let cells = byId.get(id);
      if (!cells) {
        cells = [];
        byId.set(id, cells);
      }
      cells.push({ row: r, col: c });
      cellToGroup.set(`${r},${c}`, id);
    }
  }
  const groups: Group[] = [...byId.entries()]
    .sort(([a], [b]) => a - b)
    .map(([id, cells]) => ({ id, cells }));

  const neighbors: [number, number][][][] = [];
  for (let r = 0; r < rows; r++) {
    const row: [number, number][][] = [];
    for (let c = 0; c < cols; c++) {
      const n: [number, number][] = [];
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) n.push([nr, nc]);
        }
      }
      row.push(n);
    }
    neighbors.push(row);
  }

  return {
    rows,
    cols,
    groups,
    cellToGroup,
    neighbors,
    cellGroup: cageIds.map((row) => [...row]),
  };
}

/** An all-empty grid of the given size. */
function empty(rows: number, cols: number): number[][] {
  return Array.from({ length: rows }, () => Array(cols).fill(0));
}

describe('classifyMove', () => {
  it('credits a forced single — a lone empty cell on a solved grid', () => {
    for (let n = 0; n < 5; n++) {
      const { layout, solution } = generatePuzzle(5, 5, 'easy');
      const grid = solution.map((row) => [...row]);
      grid[2][2] = 0;
      // With every other cell filled, the gap has exactly one candidate.
      expect(classifyMove(grid, layout, 2, 2, solution[2][2])).not.toBeNull();
    }
  });

  it('gives no credit for a value that is not even a candidate', () => {
    const { layout, solution } = generatePuzzle(5, 5, 'easy');
    const grid = solution.map((row) => [...row]);
    grid[1][1] = 0;
    const wrong = solution[1][1] === 1 ? 2 : 1;
    expect(classifyMove(grid, layout, 1, 1, wrong)).toBeNull();
  });

  it('gives no credit for a cell that already has a value', () => {
    const { layout, solution } = generatePuzzle(5, 5, 'easy');
    expect(classifyMove(solution, layout, 0, 0, solution[0][0])).toBeNull();
  });
});

describe('findHint — cage domination', () => {
  it('forces the inner corner of a 4-cell L to 5 (in a 5-cell cage)', () => {
    // g0 is an L-tetromino; g1 (size 5) wraps its inner corner (1,1),
    // which is king-adjacent to all four of g0 — so it can't be 1–4.
    const layout = makeLayout([
      [0, 1, 1],
      [0, 1, 1],
      [0, 0, 1],
    ]);
    const hint = findHint(empty(3, 3), layout);
    expect(hint).toMatchObject({
      row: 1,
      col: 1,
      value: 5,
      type: 'domination',
      // ADR-0015: the hint carries its candidate-note reasoning.
      notes: { kind: 'grid', survivor: 5, crossed: [1, 2, 3, 4] },
    });
  });

  it('forces the inner corner of a 3-cell L to 4 (in a 4-cell cage)', () => {
    // g0 is an L-tromino; g1 (size 4) holds its inner corner (0,1).
    const layout = makeLayout([
      [0, 1, 1],
      [0, 0, 1],
      [2, 2, 1],
    ]);
    const hint = findHint(empty(3, 3), layout);
    expect(hint).toMatchObject({
      row: 0,
      col: 1,
      value: 4,
      type: 'domination',
    });
  });

  it('reaches domination before any backtracking trial', () => {
    const layout = makeLayout([
      [0, 1, 1],
      [0, 1, 1],
      [0, 0, 1],
    ]);
    // A purely geometric deduction — never a contradiction-type hint.
    expect(findHint(empty(3, 3), layout)!.type).toBe('domination');
  });

  it('carries the dominating cage as a value-set region (ADR-0016)', () => {
    // g0 is the 4-cell L; the cell at (1,1) sees all of it, so g0 is
    // the dominating cage — emitted as the hint's region, set 1–4.
    const layout = makeLayout([
      [0, 1, 1],
      [0, 1, 1],
      [0, 0, 1],
    ]);
    const hint = findHint(empty(3, 3), layout)!;
    expect(hint.type).toBe('domination');
    expect(hint.regions).toHaveLength(1);
    expect(hint.regions![0].set).toEqual([1, 2, 3, 4]);
    expect(hint.regions![0].cells).toHaveLength(4);
    expect(hint.regions![0].cells).toEqual(
      expect.arrayContaining([
        { row: 0, col: 0 },
        { row: 1, col: 0 },
        { row: 2, col: 0 },
        { row: 2, col: 1 },
      ]),
    );
  });
});

describe('classifyMove — domination', () => {
  const layout = makeLayout([
    [0, 1, 1],
    [0, 1, 1],
    [0, 0, 1],
  ]);

  it('credits a domination move (the forced 5)', () => {
    expect(classifyMove(empty(3, 3), layout, 1, 1, 5)).toBe('domination');
  });

  it('gives no credit for a non-forced value in the same cell', () => {
    // 4 is a candidate of (1,1) but domination does not pin it down.
    expect(classifyMove(empty(3, 3), layout, 1, 1, 4)).toBeNull();
  });
});

describe('findHint — never suggests a wrong value', () => {
  it('solves easy and medium puzzles with correct hints only', () => {
    // 5×5 keeps the suite fast; the technique logic is size-independent.
    for (const size of [5] as const) {
      for (const diff of ['easy', 'medium'] as const) {
        const { layout, clues, solution } = generatePuzzle(size, size, diff);
        const grid = clues.map((row) => [...row]);
        const total = size * size;
        let placed = grid.flat().filter((v) => v !== 0).length;

        for (let step = 0; placed < total && step < total + 20; step++) {
          const hint = findHint(grid, layout);
          expect(hint).not.toBeNull();
          // Naked/hidden singles always pin a cell on these tiers.
          expect(hint!.value).toBe(solution[hint!.row][hint!.col]);
          grid[hint!.row][hint!.col] = hint!.value;
          placed++;
        }
        expect(placed).toBe(total);
      }
    }
  });

  it('only ever pins correct values on hard / expert puzzles', () => {
    // Exercises the domination, deductive and contradiction tiers —
    // every placement they surface must match the solution.
    for (const diff of ['hard', 'expert'] as const) {
      for (let attempt = 0; attempt < 3; attempt++) {
        const { layout, clues, solution } = generatePuzzle(5, 5, diff);
        const grid = clues.map((row) => [...row]);
        let placed = grid.flat().filter((v) => v !== 0).length;

        for (let step = 0; placed < 25 && step < 45; step++) {
          const hint = findHint(grid, layout);
          if (!hint || hint.value === 0) break; // can't auto-place further
          expect(grid[hint.row][hint.col]).toBe(0);
          expect(hint.value).toBe(solution[hint.row][hint.col]);
          // ADR-0015 notes script: a pair-elimination hint carries a
          // stepped walkthrough; the single-cell deductions a grid.
          if (hint.type === 'pair_elimination') {
            expect(hint.notes?.kind).toMatch(/steps|answer/);
          } else if (hint.type === 'naked_single' || hint.type === 'domination') {
            expect(hint.notes?.kind).toBe('grid');
          }
          grid[hint.row][hint.col] = hint.value;
          placed++;
        }
      }
    }
  });
});

describe('contradiction chains', () => {
  it('omits forced moves that are not needed for the contradiction', () => {
    const trimmed = trimStepsToContradiction({
      contradiction: true,
      contradictionDeps: [3],
      steps: [
        // An unrelated forced branch, like D5 / E5 in the screenshot.
        { id: 1, row: 4, col: 3, value: 1, technique: 'naked_single', deps: [0] },
        { id: 2, row: 4, col: 4, value: 2, technique: 'hidden_single', deps: [1] },
        // The actual causal path to the contradiction.
        { id: 3, row: 0, col: 1, value: 4, technique: 'hidden_single', deps: [0] },
      ],
      contradictionReason: 'B1 has no value left',
      conflictCell: { row: 0, col: 1 },
    });

    expect(trimmed.map((step) => step.id)).toEqual([3]);
  });
});

describe('connected groups (cross-cage, solving-techniques §6a)', () => {
  // The rule that reads across cage lines: k pairwise-connected cells
  // whose candidates span exactly k values use those values up, so a
  // cell seeing them loses them. Its hint text is distinctive, which is
  // what lets us assert the technique actually fires rather than just
  // that the board solved.
  const CROSS_CAGE = 'so they must be ';

  it('fires on real Expert boards and never leaves one unsolved', () => {
    let boardsWhereItFired = 0;
    for (let seed = 1001; seed <= 1003; seed++) {
      const puzzle = generatePuzzle(5, 5, 'expert', seed);
      const grid = puzzle.clues.map((row) => [...row]);
      let fired = false;

      for (let step = 0; step < 300; step++) {
        const hint = findHint(grid, puzzle.layout);
        if (!hint || hint.value === 0) break;
        if (hint.reason.includes(CROSS_CAGE)) fired = true;
        grid[hint.row][hint.col] = hint.value;
        if (grid.every((row) => row.every((v) => v !== 0))) break;
      }

      // Solved, and solved correctly.
      expect(grid).toEqual(puzzle.solution);
      if (fired) boardsWhereItFired++;
    }
    expect(boardsWhereItFired).toBeGreaterThan(0);
  });

  it('names where the value can still live, not just the group', () => {
    // The refinement (§6a) strikes a value because every cell that
    // could still hold it touches the target. A sentence that stops at
    // "the group holds 1, 2 and 3" asks the player to accept a claim
    // about cells the target cannot see, so the explanation must name
    // the homes and say the target touches them (ADR-0023).
    let checked = 0;
    for (let seed = 1001; seed <= 1006; seed++) {
      const puzzle = generatePuzzle(5, 5, 'expert', seed);
      const grid = puzzle.clues.map((row) => [...row]);

      for (let step = 0; step < 300; step++) {
        const hint = findHint(grid, puzzle.layout);
        if (!hint || hint.value === 0) break;
        if (hint.reason.includes(CROSS_CAGE)) {
          // A cell that sees the whole group needs no homes named: no
          // value of the group is left for it.
          expect(hint.reason).toMatch(/The \d+ can only be in |, so it cannot be /);
          expect(hint.reason).toMatch(/touches |shares a cage with /);
          checked++;
        }
        grid[hint.row][hint.col] = hint.value;
        if (grid.every((row) => row.every((v) => v !== 0))) break;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('gives every walkthrough step the cells it argues about', () => {
    // The board dims to these cells, so a step without them would dim
    // the whole board (ADR-0023).
    let checked = 0;
    let prerequisites = 0;
    for (let seed = 1001; seed <= 1006; seed++) {
      const puzzle = generatePuzzle(5, 5, 'expert', seed);
      const grid = puzzle.clues.map((row) => [...row]);

      for (let step = 0; step < 300; step++) {
        const hint = findHint(grid, puzzle.layout);
        if (!hint || hint.value === 0) break;
        if (hint.notes?.kind === 'steps') {
          const frames = hint.notes.steps;
          frames.forEach((frame, i) => {
            const targets = frame.cells.filter((c) => c.role === 'target');
            expect(targets).toHaveLength(1);
            const [target] = targets;
            const onHintCell =
              target.row === hint.row && target.col === hint.col;
            if (onHintCell) {
              // The hint's own cell is the one whose note grid the step
              // crosses, so it carries no per-cell crossing.
              expect(target.crossedCandidates).toBeUndefined();
            } else {
              // A prerequisite step settles another cell: it must cross
              // the candidate there and leave the hint cell's grid alone
              // (I16), and it can never be the step that concludes.
              expect(target.crossedCandidates).toHaveLength(1);
              expect(target.candidates).toContain(
                target.crossedCandidates![0],
              );
              expect(frame.crossed).toEqual([]);
              expect(i).toBeLessThan(frames.length - 1);
              prerequisites++;
            }
            // One fill per cell, or two would fight over the same cell.
            const keys = frame.cells.map((c) => `${c.row},${c.col}`);
            expect(new Set(keys).size).toBe(keys.length);
            checked++;
          });
          // The walkthrough ends on the cell the hint places.
          const lastCells = frames[frames.length - 1].cells;
          expect(lastCells).toContainEqual(
            expect.objectContaining({
              row: hint.row,
              col: hint.col,
              role: 'target',
            }),
          );
        }
        grid[hint.row][hint.col] = hint.value;
        if (grid.every((row) => row.every((v) => v !== 0))) break;
      }
    }
    expect(checked).toBeGreaterThan(0);
    expect(prerequisites).toBeGreaterThan(0);
  });

  it('shows the strikes a late sentence quotes, before it quotes them', () => {
    // The G2 board Jonas got stuck on, 2026-12-10. Its last step says
    // "4 can only go in F1 and G3" about the cage E1/F1/F2/F3/G3, which
    // is true only once 4 has gone from E1 and F3. Before I16 the
    // walkthrough jumped straight to that sentence, so the player was
    // looking at a cage with four homes for 4 (ADR-0028).
    const state = decodeState(
      'HgggKSGGBggAYAEFElQgC2w20IgGEBiAFtUGFBAwkIEiBtIISGAAgAgYKDBsgJOJEi1Ig' +
        'SEGBhgQMkjC04SOCVhhYIWKGCBokMCTtsogKKFhAQYYSWttooQEEAgoYWIBCgQgaEGgh' +
        'AYQIChAoIEEBAg',
    );
    expect(state).not.toBeNull();
    const hint = findHint(state!.grid, state!.puzzle.layout);
    expect(hint).not.toBeNull();
    expect([hint!.row, hint!.col, hint!.value]).toEqual([1, 6, 3]);
    expect(hint!.notes?.kind).toBe('steps');
    const notes = hint!.notes;
    const steps = notes && notes.kind === 'steps' ? notes.steps : [];
    const reasons = steps.map((s) => s.reason);

    const concludes = reasons.findIndex((r) =>
      r.includes('4 can only go in F1 and G3'),
    );
    expect(concludes).toBe(reasons.length - 1);
    const losesE1 = reasons.findIndex((r) => r.includes('E1 cannot be 4'));
    const losesF3 = reasons.findIndex((r) => r.includes('F3 cannot be 4'));
    expect(losesE1).toBeGreaterThanOrEqual(0);
    expect(losesF3).toBeGreaterThanOrEqual(0);
    expect(losesE1).toBeLessThan(concludes);
    expect(losesF3).toBeLessThan(concludes);
  });

  it('makes the placement in one step when one group does it', () => {
    // Jonas's 6x12 board, 2027-01-01. A3 shares a cage with A1 and A2
    // and touches B2, and those three use up 1, 2 and 4. The hint took
    // four steps over it, the first about another cell, and said A3
    // touches A1, which is two rows away.
    const state = decodeState(
      'LjghbbWIChgogKSTiBYQILSBAooKEDhhYIIGCAgkkCCDhAAgAEBCgQQCKGBgBJAGBAgIYCIG' +
        'BB4geEBCBooCEGAl4YeCRBhoIaGGCBIQUIFBAwoaEEklIYUKFBgwIaIEiAYQUCDCAwQMGBgg' +
        'YYGLUBhwIcIBiBAQQCECBwQcGA',
    );
    expect(state).not.toBeNull();
    const hint = findHint(state!.grid, state!.puzzle.layout)!;
    expect([hint.row, hint.col, hint.value]).toEqual([2, 0, 3]);
    const steps = hint.notes?.kind === 'steps' ? hint.notes.steps : [];
    expect(steps).toHaveLength(1);
    expect(steps[0].crossed).toEqual([1, 2, 4]);
    expect(steps[0].reason).toBe(
      'A1, A2 and B2 all touch each other, so they must be 1, 2 and 4 in some order. ' +
        'A3 shares a cage with A1 and A2 and touches B2, so it cannot be 1, 2 or 4. ' +
        'That leaves A3 with only 3.',
    );
  });

  it('says why every other cell of the cage is out before naming the only home', () => {
    // Jonas's 6x12 board, 2027-01-01. 1 goes in F1 because C1, D1 and E1
    // are all out. The hint argued C1 alone and jumped to "the only
    // home", so he asked why 1 could not go in E1.
    const state = decodeState(
      'LmJIskKKChgoQKCGAk4bOEFAhQgIGGCRgtOJFC0gQJbRghgbOCFNshJIIBiB4QeIFBAQoEEB' +
        'hswIeG3ggQYECBhAwoNJDBAQgWEAAgwbCCEhhYIWGABAIgCEEiBYtWIABsIoCG0ghIQcGGyR' +
        'oIQEEi1wgcSWhBoYRJEAhAYcEA',
    );
    expect(state).not.toBeNull();
    const hint = findHint(state!.grid, state!.puzzle.layout)!;
    expect([hint.row, hint.col, hint.value]).toEqual([0, 5, 1]);
    const steps = hint.notes?.kind === 'steps' ? hint.notes.steps : [];
    expect(steps.map((s) => s.reason)).toEqual([
      'In one cage, 1 can only go in D2 and E2, and each of those touches D1. So D1 cannot be 1.',
      'In one cage, 1 can only go in D2 and E2, and each of those touches E1. So E1 cannot be 1.',
      'C2 and D2 touch each other, so they must be 1 and 2 in some order. ' +
        'The 1 can only be in C2 or D2, and C1 touches both. So C1 cannot be 1.',
      'C1, D1 and E1 cannot be 1. That makes F1 the only home for 1 in its cage.',
    ]);
  });

  it('never claims an only home the walkthrough has not shown', () => {
    let checked = 0;
    for (let seed = 1001; seed <= 1012; seed++) {
      const puzzle = generatePuzzle(5, 5, 'expert', seed);
      const { groups, cellGroup, neighbors } = puzzle.layout;
      const grid = puzzle.clues.map((row) => [...row]);
      for (let step = 0; step < 300; step++) {
        const hint = findHint(grid, puzzle.layout);
        if (!hint || hint.value === 0) break;
        if (hint.type === 'pair_elimination' && hint.reason.includes('the only home for')) {
          const steps = hint.notes?.kind === 'steps' ? hint.notes.steps : [];
          const cage = groups[cellGroup[hint.row][hint.col]].cells;
          for (const { row, col } of cage) {
            if (grid[row][col] !== 0 || (row === hint.row && col === hint.col)) continue;
            const filled = neighbors[row][col].some(([r, c]) => grid[r][c] === hint.value);
            const struck = steps.some((s) =>
              s.cells.some(
                (c) =>
                  c.row === row && c.col === col && c.crossedCandidates?.includes(hint.value),
              ),
            );
            expect(filled || struck).toBe(true);
          }
          checked++;
        }
        grid[hint.row][hint.col] = hint.value;
        if (grid.every((row) => row.every((v) => v !== 0))) break;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('only says a cell touches cells that are next to it', () => {
    const at = (label: string) => [Number(label.slice(1)) - 1, label.charCodeAt(0) - 65];
    const labels = (text: string) => text.match(/[A-Z]\d+/g) ?? [];
    let checked = 0;
    let shared = 0;
    for (let seed = 1001; seed <= 1012; seed++) {
      const puzzle = generatePuzzle(5, 5, 'expert', seed);
      const grid = puzzle.clues.map((row) => [...row]);
      for (let step = 0; step < 300; step++) {
        const hint = findHint(grid, puzzle.layout);
        if (!hint || hint.value === 0) break;
        for (const { reason } of hint.notes?.kind === 'steps' ? hint.notes.steps : []) {
          if (!reason.includes(CROSS_CAGE)) continue;
          const group = labels(reason.split(', so they must be ')[0]);
          const homes = reason.match(/can only be in ([^.]*?), and [A-Z]\d+ (?:touches|shares)/);
          const all = homes ? labels(homes[1]) : group;
          const link = reason.slice(reason.indexOf('in some order. ')).match(
            /([A-Z]\d+) (?:shares a cage with (.*?))?(?: and )?(?:touches (.*?))?(?:, so it|\.)/g,
          )!.find((m) => /touches|shares/.test(m))!;
          const target = labels(link)[0]!;
          const [r, c] = at(target);
          const named = (part: string | undefined) =>
            part === undefined ? [] : labels(part).length > 0 ? labels(part) : all;
          const touches = named(link.match(/touches (.*)/)?.[1]);
          const cage = named(link.match(/shares a cage with (.*?)(?= and touches|$)/)?.[1]);
          expect([...touches, ...cage].sort()).toEqual([...all].sort());
          for (const label of touches) {
            const [tr, tc] = at(label);
            expect(Math.max(Math.abs(tr - r), Math.abs(tc - c))).toBe(1);
          }
          for (const label of cage) {
            const [tr, tc] = at(label);
            expect(puzzle.layout.cellGroup[tr][tc]).toBe(puzzle.layout.cellGroup[r][c]);
            shared++;
          }
          checked++;
        }
        grid[hint.row][hint.col] = hint.value;
        if (grid.every((row) => row.every((v) => v !== 0))) break;
      }
    }
    expect(checked).toBeGreaterThan(0);
    expect(shared).toBeGreaterThan(0);
  });

  it('says how the cells of a group are connected', () => {
    // Jonas's 6x12 board, 2027-01-02. "D2, C3 and D4 see each other" left
    // him asking what "see" meant: D2 and D4 are two rows apart and only
    // share a cage, and C3 touches both from the next cage.
    const state = decodeState(
      'Lhhg4gOGDgg4QWSRggYQOKCCBYYWIByQoYKCCBJYoWEBigoQILSBhIgSCGNtgIYICAhKSSGHBBgo' +
        'YEBBgQgECHBtwIMIDAgwtEEnCBoQeGzBAwbRJGhtotfJEChAIQEGgh4QeCFBhQkQG2iQIbAIAChQ' +
        'SVbQhIJJAEgAgAYUCA',
    );
    expect(state).not.toBeNull();
    const hint = findHint(state!.grid, state!.puzzle.layout)!;
    const steps = hint.notes?.kind === 'steps' ? hint.notes.steps : [];
    expect(steps.map((s) => s.reason)).toContain(
      'D2 and D4 share a cage and C3 touches both, so they must be 1, 3 and 4 in some order. ' +
        'The 4 can only be in D2 or D4, and D5 shares a cage with both. So D5 cannot be 4.',
    );
  });

  it('only groups a cell with cells it truly sees', () => {
    // Two cells in different cages that are NOT king-adjacent are not
    // connected, so they can never form a group. A 1x5 strip of 1-cell
    // cages: every cell must be 1, but no two adjacent ones can both be
    // 1, so nothing here is a legal group and the engine must not claim
    // a cross-cage deduction.
    const layout = makeLayout([[0, 1, 2, 3, 4]]);
    const hint = findHint(empty(1, 5), layout);
    if (hint) expect(hint.reason).not.toContain(CROSS_CAGE);
  });
});

describe('explainWhyNot (ADR-0024)', () => {
  /** A partly solved expert board, plus its solution. */
  function board(seed: number) {
    const { layout, clues, solution } = generatePuzzle(5, 5, 'expert', seed);
    const grid = clues.map((row) => [...row]);
    // Fill a few cells the logic search is sure of, so the board has
    // the half-solved shape a player actually asks questions from.
    for (let i = 0; i < 6; i++) {
      const hint = findHint(grid, layout);
      if (!hint || hint.value === 0) break;
      grid[hint.row][hint.col] = hint.value;
    }
    return { layout, grid, solution };
  }

  it('never claims the right value is impossible', () => {
    // The soundness test. Asked about the value that actually belongs
    // in a cell, the answer may say "nothing rules it out" but must
    // never cross it off.
    for (let seed = 2001; seed <= 2006; seed++) {
      const { layout, grid, solution } = board(seed);
      for (let r = 0; r < layout.rows; r++) {
        for (let c = 0; c < layout.cols; c++) {
          if (grid[r][c] !== 0) continue;
          const hint = explainWhyNot(grid, layout, r, c, solution[r][c]);
          const notes = hint.notes?.kind === 'steps' ? hint.notes : null;
          const crossed = (notes?.steps ?? []).flatMap((step) => step.crossed);
          expect(crossed).not.toContain(solution[r][c]);
        }
      }
    }
  });

  it('stays short — the whole point of the redesign', () => {
    // A trial is capped at one opening card, three forced moves and
    // one dead end; everything else is a single card.
    for (let seed = 2001; seed <= 2006; seed++) {
      const { layout, grid } = board(seed);
      for (let r = 0; r < layout.rows; r++) {
        for (let c = 0; c < layout.cols; c++) {
          if (grid[r][c] !== 0) continue;
          const cage = layout.groups[layout.cellGroup[r][c]].cells.length;
          for (let v = 1; v <= cage; v++) {
            const hint = explainWhyNot(grid, layout, r, c, v);
            const notes = hint.notes?.kind === 'steps' ? hint.notes : null;
            expect(notes?.steps.length ?? 0).toBeLessThanOrEqual(5);
          }
        }
      }
    }
  });

  it('answers a value already taken nearby in one card', () => {
    for (let seed = 2001; seed <= 2006; seed++) {
      const { layout, grid } = board(seed);
      let checked = 0;
      for (let r = 0; r < layout.rows && checked < 3; r++) {
        for (let c = 0; c < layout.cols && checked < 3; c++) {
          if (grid[r][c] !== 0) continue;
          const group = layout.groups[layout.cellGroup[r][c]];
          const taken = group.cells
            .map(({ row, col }) => grid[row][col])
            .find((v) => v !== 0);
          if (!taken) continue;
          const hint = explainWhyNot(grid, layout, r, c, taken);
          const notes = hint.notes?.kind === 'steps' ? hint.notes : null;
          expect(notes?.steps).toHaveLength(1);
          expect(notes!.steps[0].crossed).toContain(taken);
          // It names the cell holding the value, so the board can
          // ring it (ADR-0023).
          expect(notes!.steps[0].cells.length).toBeGreaterThan(1);
          checked++;
        }
      }
    }
  });

  it('refuses a cell that already has a value, and a value past the cage', () => {
    const { layout, grid } = board(2001);
    let filled: [number, number] | null = null;
    for (let r = 0; r < layout.rows && !filled; r++) {
      for (let c = 0; c < layout.cols && !filled; c++) {
        if (grid[r][c] !== 0) filled = [r, c];
      }
    }
    const [fr, fc] = filled!;
    expect(explainWhyNot(grid, layout, fr, fc, 1).reason).toMatch(/already holds/);

    let empty: [number, number] | null = null;
    for (let r = 0; r < layout.rows && !empty; r++) {
      for (let c = 0; c < layout.cols && !empty; c++) {
        if (grid[r][c] === 0) empty = [r, c];
      }
    }
    const [er, ec] = empty!;
    const cage = layout.groups[layout.cellGroup[er][ec]].cells.length;
    const hint = explainWhyNot(grid, layout, er, ec, cage + 1);
    expect(hint.reason).toMatch(new RegExp(`1 to ${cage}`));
  });

  it('points at a decidable cell when nothing rules the value out', () => {
    for (let seed = 2001; seed <= 2006; seed++) {
      const { layout, grid } = board(seed);
      const next = findHint(grid, layout);
      if (!next || next.value === 0) continue;
      // Ask about the decidable cell's own answer: nothing can rule it
      // out, so the card must redirect rather than cross anything off.
      const hint = explainWhyNot(grid, layout, next.row, next.col, next.value);
      const notes = hint.notes?.kind === 'steps' ? hint.notes : null;
      expect(notes!.steps[0].crossed).toHaveLength(0);
      expect(notes!.steps[0].reason).toMatch(/settle right now/);
    }
  });
});
