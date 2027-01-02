/**
 * What a hint draws, step by step (ADR-0035). `hints.ts` says what each
 * step argues; this file says what every cell of the board is to that
 * step, and the component layer only paints it.
 *
 * Pure TypeScript: no React, no DOM, no colours.
 */
import { cellLabel } from './hints';
import type { Hint, HintNotes, HintStep } from './hints';
import type { PuzzleLayout } from './types';
import { posKey } from './types';

/**
 * What a cell is to the step being read.
 *
 * - `now`: the cell the step is about
 * - `evidence`: where the number can still go, or what the cell can hold
 * - `rest`: the other cells of the cage being searched
 * - `blocker`: a filled cell that rules the number out
 * - `used`: an earlier result this step rests on
 * - `past`: an earlier result it does not
 * - `pretend`: a number a test has put there for now
 * - `tested`: the cell whose number the test just ruled out
 * - `goal`: the cell the hint is for, not settled yet
 * - `idle`: no part in the step
 */
export type HintCellRole =
  | 'now'
  | 'evidence'
  | 'rest'
  | 'blocker'
  | 'used'
  | 'past'
  | 'pretend'
  | 'tested'
  | 'goal'
  | 'idle';

/** A step number in a cell's corner. */
export interface HintChip {
  step: number;
  /** Whether the step being read rests on it. */
  used: boolean;
}

/** A number that is out for a cell. */
export interface HintCancelled {
  number: number;
  /** The step being read is the one that rules it out. */
  now: boolean;
}

export interface HintCellView {
  role: HintCellRole;
  /** The numbers to draw, large. Empty draws none. */
  numbers: number[];
  /** The numbers already out, drawn small and crossed under `numbers`.
   *  Filled where the argument counts what is left: on the cell being
   *  solved, and on a cell whose options the step names. */
  cancelled: HintCancelled[];
  /** The numbers are crossed out. */
  struck: boolean;
  /** A `now` number that is only pretended, or a `pretend` cell. */
  pretend: boolean;
  /** For `pretend`: the step being read rests on it. */
  used: boolean;
  chips: HintChip[];
  /** The role in words, for a screen reader. */
  label: string;
}

/** A set of numbers drawn once across a run of cells: "these cells hold
 *  1, 2, 3 and 4 between them". */
export interface HintSpan {
  row: number;
  col: number;
  rows: number;
  cols: number;
  numbers: number[];
}

export interface HintBoardView {
  /** Cells missing here are drawn as they are without a hint. */
  cells: Map<string, HintCellView>;
  span: HintSpan | null;
  /** The cell the hint is about. */
  goal: string;
}

/** A step number in the card's row. */
export interface HintRailStep {
  step: number;
  state: 'now' | 'used' | 'past' | 'ahead';
}

export interface HintCardStep {
  /** The title's strong part, then the quiet part after it. */
  title: string;
  subtitle: string;
  lead: string;
  so: string;
  /** Empty for a one-step hint. */
  rail: HintRailStep[];
  /** The step plays a pretend number out, so its links are amber. */
  pretend: boolean;
}

const TITLE: Record<Hint['type'], string> = {
  naked_single: 'Only number left',
  hidden_single: 'Only place in the cage',
  domination: 'Forced move',
  pair_elimination: 'Cells that share numbers',
  contradiction: 'Test a number',
  reveal: 'Revealed cell',
  candidates: 'What fits here',
  check: 'Error check',
  why_not: 'Why not?',
};

/** Whether a walkthrough plays a pretend number out. */
function isTest(notes: HintNotes): boolean {
  return notes.steps.some((s) => s.pretend !== undefined);
}

/** The card's words, one entry per step. */
export function hintCardSteps(hint: Hint): HintCardStep[] {
  const { notes, type } = hint;
  if (!notes) {
    return [{
      title: TITLE[type],
      subtitle: '',
      lead: hint.reason,
      so: '',
      rail: [],
      pretend: false,
    }];
  }
  const { steps } = notes;
  const at = hint.row >= 0 ? cellLabel(hint.row, hint.col) : '';
  const rules = steps.some((s) => s.crossed.length > 0);
  const asked = rules ? `Why is ${at} not ${hint.value}?` : `Can ${at} be ${hint.value}?`;
  return steps.map((step, i) => {
    const count = `Step ${i + 1} of ${steps.length}`;
    const many = steps.length > 1;
    const title = type === 'why_not' ? asked : many ? count : TITLE[type];
    // The question leaves less room, so its count is the short one.
    const subtitle = !many
      ? ''
      : type === 'why_not'
        ? `${i + 1} of ${steps.length}`
        : `to solve ${at}`;
    return {
      title,
      subtitle,
      lead: step.lead,
      so: step.so,
      rail: many
        ? steps.map((_, j) => ({
            step: j + 1,
            state:
              j === i ? 'now' : step.uses.includes(j) ? 'used' : j < i ? 'past' : 'ahead',
          }))
        : [],
      pretend: isTest(notes),
    };
  });
}

/** What an earlier step did to its cell: struck numbers off it, or put a
 *  pretend one in it. */
interface Mark {
  step: number;
  numbers: number[];
  pretend: boolean;
}

function marksBefore(notes: HintNotes, index: number): Map<string, Mark[]> {
  const marks = new Map<string, Mark[]>();
  notes.steps.slice(0, index).forEach((step, i) => {
    const target = step.cells.find((c) => c.role === 'target');
    // An opening step only reads what filled cells have already taken.
    if (!target || step.left) return;
    const pretend = step.pretend !== undefined;
    const numbers = pretend
      ? [step.pretend as number]
      : (target.crossedCandidates ?? step.crossed);
    if (numbers.length === 0) return;
    const key = posKey(target.row, target.col);
    marks.set(key, [...(marks.get(key) ?? []), { step: i, numbers, pretend }]);
  });
  return marks;
}

/** The longest straight run of `open` cells, to draw a cage's numbers
 *  across. A run across wins over one as long down. */
function longestRun(open: { row: number; col: number }[]): Omit<HintSpan, 'numbers'> | null {
  const has = new Set(open.map(({ row, col }) => posKey(row, col)));
  let best: Omit<HintSpan, 'numbers'> | null = null;
  const length = (dr: number, dc: number, row: number, col: number): number => {
    let n = 1;
    while (has.has(posKey(row + n * dr, col + n * dc))) n++;
    return n;
  };
  for (const [dr, dc] of [[0, 1], [1, 0]]) {
    for (const { row, col } of open) {
      const n = length(dr, dc, row, col);
      if (n > (best ? Math.max(best.rows, best.cols) : 1)) {
        best = { row, col, rows: dr ? n : 1, cols: dc ? n : 1 };
      }
    }
  }
  return best;
}

/** Every number of a cage of `size` that is not one of `left`. */
function without(left: number[], size: number, now: number[] = []): HintCancelled[] {
  return Array.from({ length: size }, (_, i) => i + 1)
    .filter((n) => !left.includes(n))
    .map((n) => ({ number: n, now: now.includes(n) }));
}

/**
 * The cell being solved, as step `index` leaves it: what it can still be
 * and what is out. Null until a step has said something about it, and for
 * hints that do not get there by counting what is left.
 */
function goalTally(
  hint: Hint,
  notes: HintNotes,
  index: number,
): { left: number[]; cancelled: HintCancelled[] } | null {
  if (hint.type === 'why_not' || isTest(notes)) return null;
  const all = Array.from({ length: notes.cageSize }, (_, i) => i + 1);
  const out = new Set<number>();
  let now: number[] = [];
  for (const step of notes.steps.slice(0, index + 1)) {
    // "Only place in the cage" settles it whatever else it could be.
    if (step.settles !== undefined && step.homesOf === step.settles) return null;
    now = [];
    const fresh = all.filter(
      (n) => !out.has(n) && (step.settles !== undefined ? n !== step.settles : step.crossed.includes(n)),
    );
    for (const n of fresh) out.add(n);
    now.push(...fresh);
  }
  if (out.size === 0) return null;
  const left = all.filter((n) => !out.has(n));
  return { left, cancelled: without(left, notes.cageSize, now) };
}

/** What the cell of a step shows once the step is made. */
function nowView(step: HintStep, index: number, many: boolean, size: number): HintCellView {
  const chips = many ? [{ step: index + 1, used: false }] : [];
  const base = { role: 'now' as const, used: false, chips, pretend: false, cancelled: [] };
  const dead = step.cells.find((c) => c.role === 'conflict');
  if (dead) {
    const numbers = dead.candidates ?? [];
    return {
      ...base,
      numbers,
      struck: true,
      cancelled: numbers.length > 0 ? without(numbers, size) : [],
      label: 'no number left',
    };
  }
  if (step.pretend !== undefined) {
    const could = step.cells.find((c) => c.role === 'target')?.candidates;
    return {
      ...base,
      numbers: [step.pretend],
      struck: false,
      pretend: true,
      cancelled: could ? without([step.pretend], size, could) : [],
      label: `pretend ${step.pretend}`,
    };
  }
  if (step.settles !== undefined) {
    return { ...base, numbers: [step.settles], struck: false, label: `is ${step.settles}` };
  }
  if (step.left) {
    return {
      ...base,
      numbers: step.left,
      struck: false,
      label: `can be ${step.left.join(' or ')}`,
    };
  }
  const target = step.cells.find((c) => c.role === 'target');
  const numbers = target?.crossedCandidates ?? step.crossed;
  return { ...base, numbers, struck: true, label: `not ${numbers.join(' or ')}` };
}

/**
 * What every cell of the board is to step `index` of a hint. A hint that
 * argues nothing (a prompt, a revealed cell, a cell's candidates) marks
 * its own cell and leaves the rest of the board as the player has it.
 */
export function hintBoardView(
  hint: Hint,
  index: number,
  grid: number[][],
  layout: PuzzleLayout,
): HintBoardView | null {
  const { notes } = hint;
  if (!notes) {
    if (hint.row < 0) return null;
    const value = grid[hint.row][hint.col];
    const numbers = value ? [value] : (hint.candidates ?? []);
    return {
      cells: new Map([[posKey(hint.row, hint.col), {
        role: 'now',
        numbers,
        struck: false,
        pretend: false,
        used: false,
        chips: [],
        cancelled: [],
        label: value || numbers.length === 0 ? 'this hint' : `can be ${numbers.join(' or ')}`,
      }]]),
      span: null,
      goal: posKey(hint.row, hint.col),
    };
  }
  const i = Math.max(0, Math.min(index, notes.steps.length - 1));
  const step = notes.steps[i];
  const many = notes.steps.length > 1;
  const marks = marksBefore(notes, i);
  const goalKey = posKey(hint.row, hint.col);
  const named = new Map<string, HintStep['cells'][number]>();
  for (const cell of step.cells) {
    const key = posKey(cell.row, cell.col);
    if (!named.has(key)) named.set(key, cell);
  }
  // A cell that runs out of numbers is what its step is about.
  const hasDead = step.cells.some((c) => c.role === 'conflict');

  // The cage searched for one number: that of its homes, or of the cells
  // that cannot take it, or of the only home left.
  const searched = new Set<string>();
  if (step.homesOf !== undefined) {
    const seed =
      step.cells.find((c) => c.role === 'support') ??
      step.cells.find((c) => c.role === 'out') ??
      step.cells.find((c) => c.role === 'target');
    if (seed) {
      const cage = layout.groups[layout.cellGroup[seed.row][seed.col]];
      for (const { row, col } of cage.cells) searched.add(posKey(row, col));
    }
  }

  // A whole cage's numbers, less the ones its filled cells already show.
  const cage = step.cageSet ? step.cells.filter((c) => c.role === 'support') : [];
  const taken = new Set(cage.map(({ row, col }) => grid[row][col]));
  const cageNumbers = (step.cageSet ?? []).filter((v) => !taken.has(v));
  const run = longestRun(cage.filter(({ row, col }) => grid[row][col] === 0));
  const span: HintSpan | null = run ? { ...run, numbers: cageNumbers } : null;

  const tally = goalTally(hint, notes, i);
  const tallyLabel = tally
    ? `${tally.left.length > 1 ? 'can be' : 'is'} ${tally.left.join(' or ')}, not ${tally.cancelled.map((c) => c.number).join(' or ')}`
    : '';
  const sizeOf = (row: number, col: number): number =>
    layout.groups[layout.cellGroup[row][col]].cells.length;

  const view = (row: number, col: number): HintCellView => {
    const key = posKey(row, col);
    const value = grid[row][col];
    const cell = named.get(key);
    const mine = marks.get(key) ?? [];
    const used = mine.filter((m) => step.uses.includes(m.step));
    const plain: HintCellView = {
      role: 'idle',
      numbers: value ? [value] : [],
      struck: false,
      pretend: false,
      used: false,
      chips: [],
      cancelled: [],
      label: '',
    };

    if (cell?.role === 'conflict' || (cell?.role === 'target' && !hasDead)) {
      const now = nowView(step, i, many, sizeOf(row, col));
      // The card says which step this is, so the count gets the room.
      if (key === goalKey && tally) {
        return {
          ...now,
          numbers: tally.left,
          struck: false,
          cancelled: tally.cancelled,
          chips: [],
          label: tallyLabel,
        };
      }
      return now.cancelled.length > 0 ? { ...now, chips: [] } : now;
    }
    if (cell?.crossedCandidates && cell.role === 'blocker') {
      const numbers = cell.crossedCandidates;
      return { ...plain, role: 'tested', numbers, struck: true, label: `not ${numbers.join(' or ')}` };
    }
    if (cell?.ghost !== undefined) {
      const from = mine.filter((m) => m.pretend).at(-1);
      const on = from !== undefined && step.uses.includes(from.step);
      return {
        ...plain,
        role: 'pretend',
        numbers: [cell.ghost],
        pretend: true,
        used: on,
        chips: from ? [{ step: from.step + 1, used: on }] : [],
        label: `pretend ${cell.ghost}`,
      };
    }
    if (cell?.role === 'support' && value === 0) {
      const numbers =
        step.homesOf !== undefined
          ? [step.homesOf]
          : step.cageSet
            ? (span ? [] : cageNumbers)
            : (cell.candidates ?? []);
      return {
        ...plain,
        role: 'evidence',
        numbers,
        // A group is a count of what each cell can be.
        cancelled:
          step.homesOf === undefined && !step.cageSet && numbers.length > 0
            ? without(numbers, sizeOf(row, col))
            : [],
        chips: used.slice(0, 2).map((m) => ({ step: m.step + 1, used: true })),
        label: step.cageSet
          ? `one of ${cageNumbers.join(', ')}`
          : numbers.length > 0
            ? `can be ${numbers.join(' or ')}`
            : 'part of this step',
      };
    }
    if (cell?.role === 'blocker') {
      return { ...plain, role: 'blocker', label: 'rules numbers out' };
    }
    if (mine.length > 0 && key !== goalKey) {
      // A cell struck in several steps shows what this step rests on.
      const shown = used.length > 0 ? used : mine;
      const numbers = [...new Set(shown.flatMap((m) => m.numbers))].sort((a, b) => a - b);
      return {
        ...plain,
        role: used.length > 0 ? 'used' : 'past',
        numbers,
        struck: true,
        chips: shown.slice(0, 2).map((m) => ({ step: m.step + 1, used: used.length > 0 })),
        label: `not ${numbers.join(' or ')}`,
      };
    }
    if (cell?.role === 'out' && step.homesOf !== undefined) {
      return {
        ...plain,
        role: 'rest',
        numbers: [step.homesOf],
        struck: true,
        label: `not ${step.homesOf}`,
      };
    }
    if (cell?.role === 'support' || (searched.has(key) && value !== 0)) {
      return { ...plain, role: 'rest', label: 'in this cage' };
    }
    if (key === goalKey && value === 0) {
      return tally
        ? {
            ...plain,
            role: 'goal',
            numbers: tally.left,
            cancelled: tally.cancelled.map((c) => ({ ...c, now: false })),
            label: `the cell to solve, ${tallyLabel}`,
          }
        : { ...plain, role: 'goal', label: 'the cell to solve' };
    }
    return plain;
  };

  const cells = new Map<string, HintCellView>();
  for (let row = 0; row < layout.rows; row++) {
    for (let col = 0; col < layout.cols; col++) {
      cells.set(posKey(row, col), view(row, col));
    }
  }
  return { cells, span, goal: goalKey };
}
