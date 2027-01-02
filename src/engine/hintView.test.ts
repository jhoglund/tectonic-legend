import { beforeAll, describe, expect, it } from 'vitest';
import { generatePuzzle } from './generator';
import { explainWhyNot, findHint } from './hints';
import type { Hint } from './hints';
import { hintBoardView, hintCardSteps } from './hintView';
import type { HintCellView } from './hintView';
import type { PuzzleLayout } from './types';
import { posKey } from './types';
import { decodeState } from './urlCodec';

interface Given {
  hint: Hint;
  grid: number[][];
  layout: PuzzleLayout;
  solution: number[][];
}

/** Every hint of a few whole solves, with the board it was given for.
 *  Made once: generating the boards is the slow part. */
const given: Given[] = [];

beforeAll(() => {
  for (const [rows, cols, seeds] of [[5, 5, 12], [8, 4, 4], [8, 8, 1], [12, 6, 2]]) {
    for (let seed = 1; seed <= seeds; seed++) {
      const { layout, clues, solution } = generatePuzzle(rows, cols, 'expert', seed * 77);
      const grid = clues.map((row) => [...row]);
      for (;;) {
        const hint = findHint(grid, layout);
        if (!hint || hint.value === 0) break;
        given.push({ hint, grid: grid.map((row) => [...row]), layout, solution });
        grid[hint.row][hint.col] = hint.value;
      }
    }
  }
}, 60_000);

const at = (key: string): [number, number] => key.split(',').map(Number) as [number, number];

/** A cell of a step, by its A1 label. */
function look(hint: Hint, step: number, grid: number[][], layout: PuzzleLayout) {
  const { cells } = hintBoardView(hint, step, grid, layout)!;
  return (label: string): HintCellView =>
    cells.get(posKey(Number(label.slice(1)) - 1, label.charCodeAt(0) - 65))!;
}

describe('hintBoardView', () => {
  it('never crosses out a right number or settles a wrong one', () => {
    let struck = 0;
    for (const { hint, grid, layout, solution } of given) {
      hint.notes!.steps.forEach((step, i) => {
        const { cells } = hintBoardView(hint, i, grid, layout)!;
        let homes = 0;
        for (const [key, view] of cells) {
          const [r, c] = at(key);
          if (view.struck) {
            expect(view.numbers).not.toContain(solution[r][c]);
            struck++;
          } else if (view.role === 'now') {
            expect(view.numbers).toContain(solution[r][c]);
          } else if (view.role === 'evidence' && step.homesOf === undefined && !step.cageSet) {
            expect(view.numbers).toContain(solution[r][c]);
          }
          if (view.role === 'evidence' && solution[r][c] === step.homesOf) homes++;
        }
        // "In this cage, 3 only fits in ...": one of them is where it goes.
        if (step.homesOf !== undefined && step.settles !== step.homesOf) expect(homes).toBe(1);
      });
    }
    expect(struck).toBeGreaterThan(0);
  });

  it('shows why every crossed cell of a searched cage is out', () => {
    // Each one touches a filled cell drawn in strong ink, or wears the
    // number of the earlier step that ruled it out.
    let checked = 0;
    for (const { hint, grid, layout } of given) {
      hint.notes!.steps.forEach((step, i) => {
        if (step.homesOf === undefined) return;
        const { cells } = hintBoardView(hint, i, grid, layout)!;
        for (const [key, view] of cells) {
          if (view.role !== 'rest' || !view.struck) continue;
          const [r, c] = at(key);
          const shown = layout.neighbors[r][c].some(
            ([nr, nc]) =>
              grid[nr][nc] === step.homesOf && cells.get(posKey(nr, nc))!.role === 'blocker',
          );
          expect(shown).toBe(true);
          checked++;
        }
      });
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('has one current cell a step, and the card and the board agree on the rest', () => {
    for (const { hint, grid, layout } of given) {
      const cards = hintCardSteps(hint);
      expect(cards).toHaveLength(hint.notes!.steps.length);
      cards.forEach((card, i) => {
        const views = [...hintBoardView(hint, i, grid, layout)!.cells.values()];
        expect(views.filter((v) => v.role === 'now')).toHaveLength(1);
        // A step number drawn as used on the board is used in the row.
        const used = card.rail.filter((s) => s.state === 'used').map((s) => s.step);
        for (const chip of views.flatMap((v) => v.chips)) {
          if (chip.used) expect(used).toContain(chip.step);
        }
        expect(`${card.lead} ${card.so}`).toBe(hint.notes!.steps[i].reason);
      });
      // Only a walkthrough numbers its steps.
      if (cards.length === 1) expect(cards[0].rail).toEqual([]);
    }
  });

  it('ties a step to the earlier results it rests on', () => {
    // The board from hints.test.ts where E1 and F3 have to lose their 4
    // before "4 only fits in F1 or G3" is true.
    const { grid, puzzle } = decodeState(
      'HgggKSGGBggAYAEFElQgC2w20IgGEBiAFtUGFBAwkIEiBtIISGAAgAgYKDBsgJOJEi1Ig' +
        'SEGBhgQMkjC04SOCVhhYIWKGCBokMCTtsogKKFhAQYYSWttooQEEAgoYWIBCgQgaEGgh' +
        'AYQIChAoIEEBAg',
    )!;
    const { layout } = puzzle;
    const hint = findHint(grid, layout)!;
    const last = hint.notes!.steps.length - 1;
    const cell = look(hint, last, grid, layout);
    expect(cell('G2')).toMatchObject({ role: 'now', numbers: [3], struck: false });
    expect(cell('F1')).toMatchObject({ role: 'evidence', numbers: [4] });
    expect(cell('G3')).toMatchObject({ role: 'evidence', numbers: [4] });
    expect(cell('E1')).toMatchObject({ role: 'used', numbers: [4], struck: true });
    expect(cell('F3')).toMatchObject({ role: 'used', numbers: [4], struck: true });
    // Before that the cell to solve keeps what is left of it.
    const before = hint.notes!.steps.findIndex((s) => !s.left && s.crossed.length === 0);
    expect(look(hint, before, grid, layout)('G2')).toMatchObject({ role: 'goal', numbers: expect.arrayContaining([3]) });
  });

  it('accounts for every number of a cell it counts down', () => {
    let goals = 0;
    let groups = 0;
    for (const { hint, grid, layout, solution } of given) {
      const goal = posKey(hint.row, hint.col);
      let out = 0;
      hint.notes!.steps.forEach((_, i) => {
        for (const [key, v] of hintBoardView(hint, i, grid, layout)!.cells) {
          if (v.cancelled.length === 0) continue;
          const [r, c] = at(key);
          const size = layout.groups[layout.cellGroup[r][c]].cells.length;
          const gone = v.cancelled.map((x) => x.number);
          expect([...v.numbers, ...gone].sort()).toEqual(
            Array.from({ length: size }, (_, n) => n + 1),
          );
          expect(gone).not.toContain(solution[r][c]);
          if (key !== goal) {
            groups++;
          } else if (v.role === 'now' || v.role === 'goal') {
            // Once out, a number stays out.
            expect(gone.length).toBeGreaterThanOrEqual(out);
            out = gone.length;
            goals++;
          }
        }
      });
      const last = hint.notes!.steps.at(-1)!;
      if (last.homesOf !== last.settles) {
        const end = hintBoardView(hint, hint.notes!.steps.length - 1, grid, layout)!;
        expect(end.cells.get(goal)!.numbers).toEqual([hint.value]);
      }
    }
    expect(goals).toBeGreaterThan(0);
    expect(groups).toBeGreaterThan(0);
  });

  it("draws a forced move's cage as one set, not as options per cell", () => {
    let spans = 0;
    for (const { hint, grid, layout } of given) {
      if (hint.type !== 'domination') continue;
      const { cells, span } = hintBoardView(hint, 0, grid, layout)!;
      const evidence = [...cells.values()].filter((v) => v.role === 'evidence');
      if (!span) continue;
      expect(evidence.every((v) => v.numbers.length === 0)).toBe(true);
      // It lies on open cells of that cage, and shows only what they hold.
      expect(span.numbers).toHaveLength(evidence.length);
      for (let r = 0; r < span.rows; r++) {
        for (let c = 0; c < span.cols; c++) {
          expect(cells.get(posKey(span.row + r, span.col + c))!.role).toBe('evidence');
        }
      }
      spans++;
    }
    expect(spans).toBeGreaterThan(0);
  });

  it('keeps pretend numbers apart from real ones, and clears the tested one', () => {
    let tests = 0;
    for (let seed = 2001; seed <= 2012; seed++) {
      const { layout, clues, solution } = generatePuzzle(5, 5, 'expert', seed);
      for (let r = 0; r < 5; r++) {
        for (let c = 0; c < 5; c++) {
          for (let v = 1; v <= 5; v++) {
            if (clues[r][c] !== 0) continue;
            const hint = explainWhyNot(clues, layout, r, c, v);
            const steps = hint.notes!.steps;
            if (steps.length < 2) continue;
            expect(solution[r][c]).not.toBe(v);
            steps.forEach((step, i) => {
              const view = hintBoardView(hint, i, clues, layout)!;
              const all = [...view.cells.values()];
              expect(all.filter((x) => x.role === 'now')).toHaveLength(1);
              const pretended = all.filter((x) => x.pretend).length;
              // The last step takes the tested number back.
              expect(pretended).toBe(step.pretend === undefined ? i - 1 : i + 1);
            });
            const asked = hintBoardView(hint, steps.length - 1, clues, layout)!.cells.get(
              posKey(r, c),
            )!;
            expect(asked).toMatchObject({ numbers: [v], struck: true });
            tests++;
          }
        }
      }
    }
    expect(tests).toBeGreaterThan(0);
  });

  it('plays a contradiction hint out the same way', () => {
    // No puzzle we ship needs one (ADR-0021), so take clues away until
    // the logic runs dry.
    let found = 0;
    for (let seed = 1; seed <= 40 && found < 5; seed++) {
      const { layout, clues } = generatePuzzle(5, 5, 'expert', seed);
      const grid = clues.map((row) => [...row]);
      for (let i = 0; i < 25 && found < 5; i++) {
        const cell = (i * 7 + seed) % 25;
        grid[Math.floor(cell / 5)][cell % 5] = 0;
        const hint = findHint(grid, layout);
        if (hint?.type !== 'contradiction') continue;
        hint.notes!.steps.forEach((step, n) => {
          const view = hintBoardView(hint, n, grid, layout)!;
          expect([...view.cells.values()].filter((v) => v.role === 'now')).toHaveLength(1);
          expect(step.reason).not.toMatch(/undefined|\u2014/);
        });
        expect(hint.notes!.steps.some((s) => s.pretend !== undefined)).toBe(true);
        found++;
      }
    }
    expect(found).toBeGreaterThan(0);
  });

  it('leaves the board alone for a hint that argues nothing', () => {
    const { layout, clues } = generatePuzzle(5, 5, 'easy', 1);
    const check: Hint = { row: -1, col: -1, value: 0, reason: 'No errors.', type: 'check' };
    expect(hintBoardView(check, 0, clues, layout)).toBeNull();
    const options: Hint = { ...check, row: 0, col: 0, type: 'candidates', candidates: [1, 2] };
    const grid = clues.map((row) => [...row]);
    grid[0][0] = 0;
    const view = hintBoardView(options, 0, grid, layout)!;
    expect(view.cells.size).toBe(1);
    expect(view.cells.get('0,0')).toMatchObject({ role: 'now', numbers: [1, 2] });
  });
});
