import type { PuzzleLayout, Difficulty } from './types';
import { findErrors } from './validator';

/** Column letter for a 0-based column — 0 → A, 1 → B … (chess / A1 style). */
export function columnLetter(col: number): string {
  return String.fromCharCode(65 + col);
}

/** A cell's player-facing label: column letter + 1-based row — e.g.
 *  row 2, col 2 → "C3". Used in every hint so the text lines up with
 *  the board's coordinate gutter; the hint UI renders these as
 *  clickable tokens (HintText). */
export function cellLabel(row: number, col: number): string {
  return `${columnLetter(col)}${row + 1}`;
}

/** One card of a contradiction trial, before it becomes a `HintStep`. */
interface HintChainEntry {
  row: number;
  col: number;
  value: number;
  role: 'target' | 'assumption' | 'deduction' | 'contradiction' | 'conclusion' | 'info';
  text: string;
}

/**
 * A cell one hint step leans on, and the part it plays there.
 *
 * `target` is the cell the step is about, `support` an empty cell whose
 * candidates carry the argument, `out` an empty cell of the cage in
 * question that cannot take its number, `blocker` a filled cell whose
 * value rules something out (or, with a `ghost`, a cell a trial pretends
 * is filled), and `conflict` the cell a trial leaves with nothing
 * (ADR-0024).
 *
 * `candidates` are the values a cell still holds at the moment the step
 * is made. A step that claims "these cells are 1, 2 and 3 between them"
 * has to show them, or the player is taking it on trust (I13).
 */
export interface HintStepCell {
  row: number;
  col: number;
  role: 'target' | 'support' | 'out' | 'blocker' | 'conflict';
  ghost?: number;
  candidates?: number[];
  /** Candidates this step strikes off *this* cell. Only a prerequisite
   *  step uses it: it argues about a cell other than the hint's own. */
  crossedCandidates?: number[];
}

/**
 * One step of a hint (ADR-0035): what the player should look at, what
 * follows from it, and the facts the board draws it from.
 * `hintView.ts` turns these into cell states.
 */
export interface HintStep {
  /** The evidence, as a sentence. */
  lead: string;
  /** What follows from it. */
  so: string;
  /** Both together. */
  reason: string;
  /** Values struck off the hint's own cell. */
  crossed: number[];
  cells: HintStepCell[];
  /** Earlier steps this one rests on, as indices into the walkthrough. */
  uses: number[];
  /** The one number a cage is being searched for: its possible homes
   *  then show that number alone. */
  homesOf?: number;
  /** The supports are a whole cage holding exactly these values. */
  cageSet?: number[];
  /** What the step leaves in its target, when it strikes nothing. */
  left?: number[];
  /** The step settles its target on this value. */
  settles?: number;
  /** The step only pretends its target is this value. */
  pretend?: number;
}

/** A hint's walkthrough, one step or many. `survivor` is the value it
 *  places, or 0 when it places none. */
export interface HintNotes {
  kind: 'steps';
  cageSize: number;
  steps: HintStep[];
  survivor: number;
}

export interface Hint {
  row: number;
  col: number;
  value: number;
  reason: string;
  type:
    | 'naked_single'
    | 'hidden_single'
    | 'domination'
    | 'pair_elimination'
    | 'contradiction'
    | 'candidates'
    | 'reveal'
    | 'check'
    | 'why_not';
  candidates?: number[];
  errorCount?: number;
  steps?: string[];
  /** The walkthrough the card and the board show (ADR-0035). */
  notes?: HintNotes;
}

type Pos = { row: number; col: number };

/** Assemble a step, keeping `reason` in line with its two halves. */
function makeStep(
  lead: string,
  so: string,
  cells: HintStepCell[],
  rest: Partial<Omit<HintStep, 'lead' | 'so' | 'reason' | 'cells'>> = {},
): HintStep {
  return { lead, so, reason: `${lead} ${so}`.trim(), cells, crossed: [], uses: [], ...rest };
}

/** A walkthrough for the cell at (row, col). */
function walkthrough(
  layout: PuzzleLayout,
  row: number,
  col: number,
  survivor: number,
  steps: HintStep[],
): HintNotes {
  const cageSize = layout.groups[layout.cellGroup[row][col]].cells.length;
  return { kind: 'steps', cageSize, steps, survivor };
}

const COUNT = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

/** "both", "all three": every one of `n` cells just named. */
function allOf(n: number): string {
  return n === 1 ? 'it' : n === 2 ? 'both' : `all ${COUNT[n] ?? 'of them'}`;
}

function computeCandidates(
  grid: number[][],
  layout: PuzzleLayout
): Set<number>[][] {
  const { rows, cols, groups, cellGroup, neighbors } = layout;

  const candidates: Set<number>[][] = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => new Set<number>())
  );

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (grid[r][c] !== 0) continue;

      const groupId = cellGroup[r][c];
      const groupSize = groups[groupId].cells.length;

      for (let v = 1; v <= groupSize; v++) {
        candidates[r][c].add(v);
      }

      for (const cell of groups[groupId].cells) {
        if (grid[cell.row][cell.col] !== 0) {
          candidates[r][c].delete(grid[cell.row][cell.col]);
        }
      }

      for (const [nr, nc] of neighbors[r][c]) {
        if (grid[nr][nc] !== 0) {
          candidates[r][c].delete(grid[nr][nc]);
        }
      }
    }
  }

  return candidates;
}

export function findHint(
  grid: number[][],
  layout: PuzzleLayout
): Hint | null {
  const { rows, cols, groups } = layout;
  const candidates = computeCandidates(grid, layout);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (grid[r][c] !== 0) continue;
      if (candidates[r][c].size === 1) {
        const value = candidates[r][c].values().next().value!;
        const step = nakedSingleStep(r, c, value, grid, layout);
        return {
          row: r, col: c, value, reason: step.reason, type: 'naked_single',
          notes: walkthrough(layout, r, c, value, [step]),
        };
      }
    }
  }

  for (const group of groups) {
    const size = group.cells.length;
    for (let v = 1; v <= size; v++) {
      const alreadyPlaced = group.cells.some(
        ({ row, col }) => grid[row][col] === v
      );
      if (alreadyPlaced) continue;

      const possibleCells = group.cells.filter(
        ({ row, col }) => grid[row][col] === 0 && candidates[row][col].has(v)
      );

      if (possibleCells.length === 1) {
        const { row, col } = possibleCells[0];
        const step = hiddenSingleStep(row, col, v, group, grid, layout);
        return {
          row, col, value: v, reason: step.reason, type: 'hidden_single',
          notes: walkthrough(layout, row, col, v, [step]),
        };
      }
    }
  }

  const domination = findDominationHint(grid, layout, candidates);
  if (domination) return domination;

  const deductive = findDeductiveHint(grid, layout, candidates);
  if (deductive) return deductive;

  return findContradictionHint(grid, layout, candidates);
}

/**
 * Cage domination — specs/solving-techniques.md §4. When an empty cell
 * is king-adjacent to *every* cell of some other cage of size N, that
 * cage is guaranteed to hold the whole set 1..N, so the cell cannot be
 * any of them. Returns the forced value and the dominating cage's size
 * when that elimination leaves exactly one candidate; otherwise null.
 *
 * This is pure geometry: it needs no filled-in numbers, only the cage
 * shapes — which is why it is favoured over a backtracking trial.
 */
function dominationFor(
  layout: PuzzleLayout,
  candidates: Set<number>[][],
  r: number,
  c: number,
): { value: number; cageSize: number; cage: { row: number; col: number }[] } | null {
  const { cols, groups, cellGroup, neighbors } = layout;
  const cands = candidates[r][c];
  if (cands.size < 2) return null;

  const ring = new Set(neighbors[r][c].map(([nr, nc]) => nr * cols + nc));
  const ownGroup = cellGroup[r][c];

  for (const group of groups) {
    if (group.id === ownGroup) continue;
    const n = group.cells.length;
    if (n > ring.size) continue; // cage too large to fit the cell's ring
    const dominated = group.cells.every(({ row, col }) =>
      ring.has(row * cols + col),
    );
    if (!dominated) continue;

    // The cage holds 1..n and this cell sees all of them — rule them out.
    const remaining = [...cands].filter((v) => v > n);
    if (remaining.length === 1) {
      return {
        value: remaining[0],
        cageSize: n,
        cage: group.cells.map(({ row, col }) => ({ row, col })),
      };
    }
  }
  return null;
}

function dominationStep(
  row: number,
  col: number,
  value: number,
  cage: Pos[],
  grid: number[][],
  layout: PuzzleLayout,
): HintStep {
  const label = cellLabel(row, col);
  const n = cage.length;
  const set = Array.from({ length: n }, (_, i) => i + 1);
  // Values past the cage's own are only out because a filled cell has
  // them, so the sentence has to say so.
  const cageSize = layout.groups[layout.cellGroup[row][col]].cells.length;
  const beyond: number[] = [];
  for (let v = n + 1; v <= cageSize; v++) if (v !== value) beyond.push(v);
  const { inCage, touching } = filledAround(row, col, grid, layout);
  const blockers = [...inCage, ...touching].filter((p) => beyond.includes(grid[p.row][p.col]));
  const taken =
    beyond.length > 0
      ? ` ${nameList(beyond.map(String))} ${beyond.length > 1 ? 'are' : 'is'} already used in its cage or next to it.`
      : '';
  return makeStep(
    `The cage beside ${label} has ${COUNT[n] ?? n} cells, so it holds ${nameList(set.map(String))}. ` +
      `${label} touches ${allOf(n)}.${taken}`,
    `${beyond.length > 0 ? `That leaves ${value}` : `${label} is none of those`}, so ${label} is ${value}.`,
    stepCells({ row, col }, cage, firstPerValue(blockers, grid)),
    { settles: value, cageSet: set },
  );
}

/** Scan for the first cell a cage domination solves outright. */
function findDominationHint(
  grid: number[][],
  layout: PuzzleLayout,
  candidates: Set<number>[][],
): Hint | null {
  const { rows, cols } = layout;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (grid[r][c] !== 0) continue;
      const dom = dominationFor(layout, candidates, r, c);
      if (dom) {
        const step = dominationStep(r, c, dom.value, dom.cage, grid, layout);
        return {
          row: r,
          col: c,
          value: dom.value,
          reason: step.reason,
          type: 'domination',
          notes: walkthrough(layout, r, c, dom.value, [step]),
        };
      }
    }
  }
  return null;
}

/* ------------------------------------------------------------------ *
 * Deductive eliminations — specs/solving-techniques.md §6–§7.
 *
 * Naked/hidden subsets and locked candidates ("sibling pairs") don't
 * place a value on their own; they strike candidates. findDeductiveHint
 * runs a candidate-elimination loop — it applies one sound strike at a
 * time and stops the instant a strike leaves a cell with one candidate,
 * or a value with one home in its cage. That is the placement surfaced.
 * ------------------------------------------------------------------ */

/** One candidate to strike, with the evidence for it, what follows, and
 *  the cells both name (ADR-0023). */
interface Elimination {
  row: number;
  col: number;
  value: number;
  lead: string;
  so: string;
  homesOf?: number;
  cells: HintStepCell[];
  /** The candidate sets `lead` quantifies over: every cell whose
   *  candidates the sentence reads, and which values of that cell
   *  matter to it (all of them when `values` is absent).
   *
   *  The loop below strikes candidates cumulatively, so a late sentence
   *  such as "4 can only go in F1 and G3" can be true of the narrowed
   *  position and plainly false of the board the player sees. Walking
   *  `reads` finds the earlier strikes that narrowed it, so the hint can
   *  show them first instead of asking the player to take the sentence
   *  on trust (I16). */
  reads: { row: number; col: number; values?: number[] }[];
}

/**
 * Narrows a strike producer to one candidate the caller cares about
 * (ADR-0024). Without it a producer returns the first strike it finds
 * anywhere on the board; with it, it answers "can you strike *this*,
 * right now, from the position as it stands".
 */
interface StrikeFilter {
  row: number;
  col: number;
  value: number;
}

function wanted(
  only: StrikeFilter | undefined,
  row: number,
  col: number,
  value: number,
): boolean {
  return !only || (only.row === row && only.col === col && only.value === value);
}

/** All k-sized combinations of `items` (k is small — 2 or 3). */
function combinations<T>(items: T[], k: number): T[][] {
  const out: T[][] = [];
  const pick = (start: number, combo: T[]): void => {
    if (combo.length === k) {
      out.push([...combo]);
      return;
    }
    for (let i = start; i < items.length; i++) {
      combo.push(items[i]);
      pick(i + 1, combo);
      combo.pop();
    }
  };
  pick(0, []);
  return out;
}

// (cell labels use the shared cellLabel helper defined near the top)

/** Join names as "A and B" / "A, B and C". */
function nameList(parts: string[]): string {
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/** Cell labels in board order, column by column. */
function cellLabels(cells: Pos[]): string[] {
  return [...cells]
    .sort((a, b) => a.col - b.col || a.row - b.row)
    .map(({ row, col }) => cellLabel(row, col));
}

/** "A1, A2 and B2". */
function cellNames(cells: Pos[]): string {
  return nameList(cellLabels(cells));
}

/** One filled cell for each value: a second one proves nothing more. */
function firstPerValue(cells: Pos[], grid: number[][]): Pos[] {
  const at = ({ row, col }: Pos): number => grid[row][col];
  return cells.filter((p, i) => cells.findIndex((q) => at(q) === at(p)) === i);
}

/** Same as `nameList`, but for alternatives: "C3 or D3". */
function orList(parts: string[]): string {
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} or ${parts[parts.length - 1]}`;
}

/**
 * The cell set one step names (ADR-0023): the cell being struck, the
 * empty cells whose candidates carry the argument, and any filled
 * cells doing the blocking. First role wins, so a cell never draws
 * two rings.
 */
function stepCells(
  struck: { row: number; col: number },
  support: { row: number; col: number }[],
  blockers: { row: number; col: number }[] = [],
  cands?: Set<number>[][],
  outs: { row: number; col: number }[] = [],
): HintStepCell[] {
  const out: HintStepCell[] = [
    { row: struck.row, col: struck.col, role: 'target' },
  ];
  const seen = new Set([`${struck.row},${struck.col}`]);
  const add = (
    cells: { row: number; col: number }[],
    role: 'support' | 'blocker' | 'out',
  ): void => {
    for (const { row, col } of cells) {
      const key = `${row},${col}`;
      if (seen.has(key)) continue;
      seen.add(key);
      // A support cell carries the candidates the sentence is about,
      // so the board can draw the evidence (I13). A blocker is filled
      // and shows its value already.
      const candidates =
        role === 'support' && cands
          ? [...cands[row][col]].sort((a, b) => a - b)
          : undefined;
      out.push({ row, col, role, candidates });
    }
  };
  add(support, 'support');
  add(blockers, 'blocker');
  add(outs, 'out');
  return out;
}

/**
 * First strike justified by a naked subset (§6): k empty cells of a
 * cage whose candidates together span exactly k values — those values
 * are used up there, so every other cell of the cage loses them.
 */
function nakedSubsetElimination(
  grid: number[][],
  layout: PuzzleLayout,
  cands: Set<number>[][],
  only?: StrikeFilter,
): Elimination | null {
  for (const group of layout.groups) {
    const open = group.cells.filter(
      ({ row, col }) => grid[row][col] === 0 && cands[row][col].size >= 2,
    );
    for (const k of [2, 3]) {
      if (open.length <= k) continue;
      const sized = open.filter(({ row, col }) => cands[row][col].size <= k);
      for (const combo of combinations(sized, k)) {
        const union = new Set<number>();
        for (const { row, col } of combo) {
          for (const v of cands[row][col]) union.add(v);
        }
        if (union.size !== k) continue;
        const inCombo = new Set(combo.map(({ row, col }) => `${row},${col}`));
        for (const { row, col } of open) {
          if (inCombo.has(`${row},${col}`)) continue;
          for (const v of union) {
            if (!cands[row][col].has(v)) continue;
            if (!wanted(only, row, col, v)) continue;
            return {
              row,
              col,
              value: v,
              lead: groupClaim(combo, union, layout.cellGroup),
              so: struckLine({ row, col }, combo, [v], layout.cellGroup),
              cells: stepCells({ row, col }, combo, [], cands),
              // Any value leaving a combo cell is what made the union
              // small enough to claim.
              reads: combo.map(({ row: r, col: c }) => ({ row: r, col: c })),
            };
          }
        }
      }
    }
  }
  return null;
}

/**
 * First strike justified by a hidden subset (§6): k values of a cage
 * that can land only in the same k cells — those cells are pinned to
 * those values and shed every other candidate.
 */
function hiddenSubsetElimination(
  grid: number[][],
  layout: PuzzleLayout,
  cands: Set<number>[][],
  only?: StrikeFilter,
): Elimination | null {
  for (const group of layout.groups) {
    const size = group.cells.length;
    const open = group.cells.filter(({ row, col }) => grid[row][col] === 0);
    const spotsByValue = new Map<number, string[]>();
    for (let v = 1; v <= size; v++) {
      if (group.cells.some(({ row, col }) => grid[row][col] === v)) continue;
      const spots = open
        .filter(({ row, col }) => cands[row][col].has(v))
        .map(({ row, col }) => `${row},${col}`);
      if (spots.length >= 2) spotsByValue.set(v, spots);
    }
    const values = [...spotsByValue.keys()];
    for (const k of [2, 3]) {
      for (const combo of combinations(values, k)) {
        const cellSet = new Set<string>();
        for (const v of combo) {
          for (const key of spotsByValue.get(v)!) cellSet.add(key);
        }
        if (cellSet.size !== k) continue;
        const comboValues = new Set(combo);
        const members = [...cellSet].map((kk) => {
          const [rr, cc] = kk.split(',').map(Number);
          return { row: rr, col: cc };
        });
        for (const key of cellSet) {
          const [r, c] = key.split(',').map(Number);
          for (const v of cands[r][c]) {
            if (comboValues.has(v)) continue;
            if (!wanted(only, r, c, v)) continue;
            const names = members.map(({ row, col }) => cellLabel(row, col));
            const vals = combo.slice().sort((a, b) => a - b).map(String);
            return {
              row: r,
              col: c,
              value: v,
              lead: `In this cage, ${nameList(vals)} only fit in ${nameList(names)}, so they fill those ${COUNT[k]} cells.`,
              so: `So ${cellLabel(r, c)} is not ${v}.`,
              cells: stepCells({ row: r, col: c }, members, [], cands),
              // The claim quantifies over the whole cage: it holds only
              // because no other open cell can take one of these values.
              reads: open.map(({ row: rr, col: cc }) => ({
                row: rr,
                col: cc,
                values: combo,
              })),
            };
          }
        }
      }
    }
  }
  return null;
}

/**
 * First strike justified by a locked candidate / sibling pair (§7): a
 * value confined to a set of cells within a cage, with an outside cell
 * king-adjacent to all of them — that outside cell cannot hold it.
 */
/**
 * Two cells are **connected** when they can never hold the same value:
 * either they share a cage, or they are king-adjacent. This is the
 * relation the whole group rule below is built on (solving-techniques §6a).
 */
function connected(
  a: { row: number; col: number },
  b: { row: number; col: number },
  cellGroup: number[][],
): boolean {
  if (a.row === b.row && a.col === b.col) return false;
  if (cellGroup[a.row][a.col] === cellGroup[b.row][b.col]) return true;
  return Math.abs(a.row - b.row) <= 1 && Math.abs(a.col - b.col) <= 1;
}

/**
 * How `target` is connected to every one of `cells`, in words the board
 * bears out: "touches both", "shares a cage with both", or the two
 * named apart when neither covers them all. Being connected is not
 * touching: a cage reaches further than one cell.
 */
function connectionPhrase(
  target: { row: number; col: number },
  cells: { row: number; col: number }[],
  cellGroup: number[][],
): string {
  const touching = ({ row, col }: { row: number; col: number }): boolean =>
    Math.abs(row - target.row) <= 1 && Math.abs(col - target.col) <= 1;
  const sameCage = ({ row, col }: { row: number; col: number }): boolean =>
    cellGroup[row][col] === cellGroup[target.row][target.col];
  const all = allOf(cells.length);
  if (cells.every(touching)) return `touches ${all}`;
  if (cells.every(sameCage)) return `shares a cage with ${all}`;
  const names = (list: { row: number; col: number }[]): string =>
    nameList(list.map(({ row, col }) => cellLabel(row, col)));
  return (
    `shares a cage with ${names(cells.filter(sameCage))} and ` +
    `touches ${names(cells.filter((c) => !sameCage(c)))}`
  );
}

/** "D2 touches all three, so D2 is not 3." */
function struckLine(
  target: Pos,
  cells: Pos[],
  values: number[],
  cellGroup: number[][],
): string {
  const label = cellLabel(target.row, target.col);
  return (
    `${label} ${connectionPhrase(target, cells, cellGroup)}, ` +
    `so ${label} is not ${orList(values.map(String))}.`
  );
}

/**
 * Opens a group's argument (§6a): how its cells are connected, and the
 * values that uses up. Two cells are connected by touching or by sharing
 * a cage, and the sentence says which. "See each other" named neither,
 * and read as false for two cells a row apart.
 *
 * Sharing a cage carries over from cell to cell, so a group of three that
 * is neither all touching nor all in one cage is always two cells of one
 * cage and a third that touches both.
 */
function groupClaim(
  cells: { row: number; col: number }[],
  values: Iterable<number>,
  cellGroup: number[][],
): string {
  const touching = (a: Pos, b: Pos): boolean =>
    Math.abs(a.row - b.row) <= 1 && Math.abs(a.col - b.col) <= 1;
  const sameCage = (a: Pos, b: Pos): boolean =>
    cellGroup[a.row][a.col] === cellGroup[b.row][b.col];
  const names = (list: Pos[]): string =>
    nameList(list.map(({ row, col }) => cellLabel(row, col)));

  const outsider = cells.find(
    (a) => !cells.some((b) => b !== a && sameCage(a, b)),
  );
  let link: string;
  if (cells.every((a) => cells.every((b) => touching(a, b)))) {
    link = `${names(cells)} ${cells.length > 2 ? 'all ' : ''}touch each other`;
  } else if (!outsider) {
    link = `${names(cells)} share a cage`;
  } else {
    const pair = cells.filter((c) => c !== outsider);
    link = `${names(pair)} share a cage and ${names([outsider])} touches both`;
  }
  const vals = [...values].sort((a, b) => a - b).map(String);
  return `${link}, so they are ${nameList(vals)} in some order.`;
}

/**
 * First strike justified by a **connected group** (§6a) — the general
 * form of the subset rule, and the one technique that reads across cage
 * boundaries.
 *
 * A group is `k` pairwise-connected cells whose candidates together span
 * exactly `k` values: those k values are used up among those k cells.
 * Crucially the cells need not share a cage, because adjacency connects
 * cells across cage lines. `nakedSubsetElimination` above is the special
 * case where every member happens to sit in one cage.
 *
 * Two eliminations follow, and the second subsumes the first:
 *
 * - A cell connected to **every** member cannot hold any group value.
 * - A cell connected to **some** members cannot hold a group value that
 *   is absent from the members it is *not* connected to, because that
 *   value has nowhere else in the group to live.
 *
 * The partial case is the generalisation; the full case is just the
 * partial case with an empty disconnected set.
 */
function connectedGroupElimination(
  grid: number[][],
  layout: PuzzleLayout,
  cands: Set<number>[][],
  only?: StrikeFilter,
): Elimination | null {
  const { rows, cols, cellGroup } = layout;

  const open: { row: number; col: number }[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (grid[r][c] === 0 && cands[r][c].size >= 2) open.push({ row: r, col: c });
    }
  }

  for (const k of [2, 3]) {
    const sized = open.filter(({ row, col }) => cands[row][col].size <= k);
    for (const combo of combinations(sized, k)) {
      // Pairwise connected, or it is not a group.
      let ok = true;
      for (let i = 0; ok && i < combo.length; i++) {
        for (let j = i + 1; j < combo.length; j++) {
          if (!connected(combo[i], combo[j], cellGroup)) {
            ok = false;
            break;
          }
        }
      }
      if (!ok) continue;

      const union = new Set<number>();
      for (const { row, col } of combo) {
        for (const v of cands[row][col]) union.add(v);
      }
      if (union.size !== k) continue;

      // A cage-local group is already handled by nakedSubsetElimination;
      // skipping it here keeps existing hint wording stable.
      const spansCages = combo.some(
        ({ row, col }) => cellGroup[row][col] !== cellGroup[combo[0].row][combo[0].col],
      );
      if (!spansCages) continue;

      const inCombo = new Set(combo.map(({ row, col }) => `${row},${col}`));
      for (const target of open) {
        if (inCombo.has(`${target.row},${target.col}`)) continue;

        const disconnected = combo.filter((m) => !connected(target, m, cellGroup));
        if (disconnected.length === combo.length) continue; // sees none of them

        // Values that still have a home among the members this cell cannot see.
        const elsewhere = new Set<number>();
        for (const { row, col } of disconnected) {
          for (const v of cands[row][col]) elsewhere.add(v);
        }

        for (const v of union) {
          if (elsewhere.has(v)) continue;
          if (!cands[target.row][target.col].has(v)) continue;
          if (!wanted(only, target.row, target.col, v)) continue;
          // Where `v` can still live inside the group. Every one of them
          // is connected to the target — that is precisely why the strike is
          // sound — and naming them is what makes the step followable.
          // Without this clause the sentence reads as a leap, because
          // the target need not see every member of the group.
          const homes = combo.filter(({ row: r, col: c }) => cands[r][c].has(v));
          const homeNames = homes.map(({ row: r, col: c }) => cellLabel(r, c));
          return {
            row: target.row,
            col: target.col,
            value: v,
            // Nothing to add when any member could hold it.
            lead:
              groupClaim(combo, union, cellGroup) +
              (homes.length < combo.length ? ` The ${v} is in ${orList(homeNames)}.` : ''),
            so: struckLine(target, homes, [v], cellGroup),
            cells: stepCells(target, combo, [], cands),
            // The group's own candidates carry the first half of the
            // sentence; the cells outside the target's reach carry the
            // "can only be in" half.
            reads: [
              ...combo.map(({ row: r, col: c }) => ({ row: r, col: c })),
              ...disconnected.map(({ row: r, col: c }) => ({
                row: r,
                col: c,
                values: [...union],
              })),
            ],
          };
        }
      }
    }
  }
  return null;
}

function lockedCandidateElimination(
  grid: number[][],
  layout: PuzzleLayout,
  cands: Set<number>[][],
  only?: StrikeFilter,
): Elimination | null {
  const { groups, neighbors, cellGroup } = layout;
  for (const group of groups) {
    const size = group.cells.length;
    for (let v = 1; v <= size; v++) {
      if (group.cells.some(({ row, col }) => grid[row][col] === v)) continue;
      const spots = group.cells.filter(
        ({ row, col }) => grid[row][col] === 0 && cands[row][col].has(v),
      );
      if (spots.length < 2) continue; // one spot is a hidden single
      for (const [nr, nc] of neighbors[spots[0].row][spots[0].col]) {
        if (grid[nr][nc] !== 0) continue;
        if (cellGroup[nr][nc] === group.id) continue;
        if (!cands[nr][nc].has(v)) continue;
        const seesAll = spots.every(
          ({ row, col }) => Math.abs(row - nr) <= 1 && Math.abs(col - nc) <= 1,
        );
        if (!seesAll) continue;
        if (!wanted(only, nr, nc, v)) continue;
        const names = cellLabels(spots);
        const outs = group.cells.filter((p) => grid[p.row][p.col] === 0 && !spots.includes(p));
        return {
          row: nr,
          col: nc,
          value: v,
          lead: `In this cage, ${v} only fits in ${orList(names)}.`,
          so: struckLine({ row: nr, col: nc }, spots, [v], cellGroup),
          homesOf: v,
          cells: stepCells({ row: nr, col: nc }, spots, blockersOf(v, outs, grid, layout), cands, outs),
          // "Only go in" is a claim about every open cell of the cage,
          // so every strike that took this value off one of them is part
          // of the argument.
          reads: group.cells
            .filter(({ row, col }) => grid[row][col] === 0)
            .map(({ row, col }) => ({ row, col, values: [v] })),
        };
      }
    }
  }
  return null;
}

/** Whether `later`'s sentence quotes a cell `earlier` took a value off. */
function restsOn(later: Elimination, earlier: Elimination): boolean {
  return later.reads.some(
    ({ row, col, values }) =>
      row === earlier.row &&
      col === earlier.col &&
      (values === undefined || values.includes(earlier.value)),
  );
}

/**
 * The strikes a set of shown strikes rests on, transitively: an earlier
 * strike counts when it took a value off a cell one of their sentences
 * quantifies over (`Elimination.reads`).
 *
 * A sentence is only followable when the board backs it, so a hint has
 * to show these before the strike that quotes them. Returns log indices
 * in chronological order, the shown strikes included.
 */
function strikeArgument(log: Elimination[], shown: number[]): number[] {
  const need = new Set(shown);
  const queue = [...shown];
  while (queue.length > 0) {
    const i = queue.pop()!;
    for (let j = i - 1; j >= 0; j--) {
      if (need.has(j)) continue;
      if (!restsOn(log[i], log[j])) continue;
      need.add(j);
      queue.push(j);
    }
  }
  return [...need].sort((a, b) => a - b);
}

/**
 * A `steps` notes script for a pair-elimination placement — replays the
 * argument that landed on cell (tr,tc), one strike at a time, ending on
 * `placed` (specs/solving-techniques.md §7, ADR-0015).
 *
 * `shown` is the whole argument, not just the strikes on the target: a
 * strike on another cell crosses its value in *that* cell's note grid
 * and leaves the target's grid alone, because what it settles is that
 * other cell (I16).
 *
 * `conclusion` closes an argument made wholly about other cells: a value
 * left with one home in its cage. Every strike is then a prerequisite,
 * and the conclusion is a step of its own.
 */
function elimSteps(
  grid: number[][],
  layout: PuzzleLayout,
  candidates: Set<number>[][],
  log: Elimination[],
  shown: number[],
  tr: number,
  tc: number,
  placed: number,
  conclusion?: HintStep,
): HintNotes {
  const group = layout.groups[layout.cellGroup[tr][tc]];
  const cageSize = group.cells.length;
  const steps: HintStep[] = [];

  // Values already ruled out by filled cells before any deduction.
  const initial: number[] = [];
  for (let v = 1; v <= cageSize; v++) {
    if (!candidates[tr][tc].has(v)) initial.push(v);
  }
  if (initial.length > 0 && !conclusion) {
    const verb = initial.length > 1 ? 'are' : 'is';
    const label = cellLabel(tr, tc);
    const left = [...candidates[tr][tc]].sort((a, b) => a - b);
    // The filled cells doing the ruling out, so the first step can show
    // the player where each struck value already lives.
    const taken = new Set(initial);
    const blockers = [
      ...group.cells,
      ...layout.neighbors[tr][tc].map(([row, col]) => ({ row, col })),
    ].filter(({ row, col }) => taken.has(grid[row][col]));
    steps.push(makeStep(
      `${nameList(initial.map(String))} ${verb} already used in ${label}'s cage or next to it.`,
      `${label} is ${orList(left.map(String))}.`,
      stepCells({ row: tr, col: tc }, [], firstPerValue(blockers, grid)),
      { crossed: initial, left },
    ));
  }

  // One step per strike of the argument, in the order it was made. The
  // log is replayed in full so every strike can show the cell it lands
  // on as it stood one strike earlier.
  const live = candidates.map((row) => row.map((set) => new Set(set)));
  const inArgument = new Set(shown);
  const last = conclusion ? -1 : shown[shown.length - 1];
  /** Step index of each strike shown so far. */
  const stepOf = new Map<number, number>();
  /** Steps that have taken something off the target, the opening one
   *  included: the last step rests on all of them. */
  const onGoal = steps.map((_, i) => i);
  for (let i = 0; i < log.length; i++) {
    const s = log[i];
    const before = [...live[s.row][s.col]].sort((a, b) => a - b);
    live[s.row][s.col].delete(s.value);
    if (!inArgument.has(i)) continue;

    const onTarget = s.row === tr && s.col === tc;
    // A strike away from the target draws its own crossing, so the
    // player sees the candidate go where the sentence says it goes.
    const cells = onTarget
      ? s.cells
      : s.cells.map((cell) =>
          cell.row === s.row && cell.col === s.col
            ? { ...cell, candidates: before, crossedCandidates: [s.value] }
            : cell,
        );
    const uses = [...stepOf].filter(([j]) => restsOn(s, log[j])).map(([, step]) => step);
    let so = s.so;
    if (i === last) {
      // Values that went in steps the player has already left.
      const gone = onGoal.flatMap((step) => steps[step].crossed).sort((a, b) => a - b);
      if (onGoal.length > (initial.length > 0 ? 1 : 0)) {
        const where = onGoal.map((step) => String(step + 1));
        so += ` ${nameList(gone.map(String))} went in step${where.length > 1 ? 's' : ''} ${nameList(where)}.`;
      }
      so += ` That leaves ${placed}.`;
      uses.push(...onGoal);
    }
    steps.push(makeStep(s.lead, so, cells, {
      crossed: onTarget ? [s.value] : [],
      uses: [...new Set(uses)].sort((a, b) => a - b),
      homesOf: s.homesOf,
      settles: i === last ? placed : undefined,
    }));
    stepOf.set(i, steps.length - 1);
    if (onTarget) onGoal.push(steps.length - 1);
  }

  if (conclusion) {
    const inCage = new Set(group.cells.map(({ row, col }) => `${row},${col}`));
    steps.push({
      ...conclusion,
      uses: [...stepOf]
        .filter(([j]) => log[j].value === placed && inCage.has(`${log[j].row},${log[j].col}`))
        .map(([, step]) => step),
    });
  }
  return { kind: 'steps', cageSize, steps, survivor: placed };
}

/**
 * A placement made because `value` has one home left in its cage. The
 * claim is about every open cell of the cage, so the walkthrough shows
 * each strike that took the value off one of them, not only the strike
 * that left the last home standing (ADR-0028).
 */
function onlyHomeHint(
  grid: number[][],
  layout: PuzzleLayout,
  candidates: Set<number>[][],
  log: Elimination[],
  home: { row: number; col: number },
  value: number,
): Hint {
  const { groups, cellGroup } = layout;
  const cageId = cellGroup[home.row][home.col];
  const cage = groups[cageId];
  const shown = strikeArgument(
    log,
    log.flatMap((s, i) =>
      s.value === value && cellGroup[s.row][s.col] === cageId ? [i] : [],
    ),
  );

  const others = cage.cells.filter(
    ({ row, col }) =>
      grid[row][col] === 0 && !(row === home.row && col === home.col),
  );
  const label = cellLabel(home.row, home.col);
  const names = cellNames(others);
  const conclusion = makeStep(
    `This cage needs a ${value}. ${names} cannot be ${value}.`,
    `Only ${label} is left, so ${label} is ${value}.`,
    stepCells(home, [], blockersOf(value, others, grid, layout), undefined, others),
    { settles: value, homesOf: value },
  );
  for (let v = 1; v <= cage.cells.length; v++) if (v !== value) conclusion.crossed.push(v);

  return {
    row: home.row,
    col: home.col,
    value,
    reason: conclusion.reason,
    type: 'pair_elimination',
    notes: elimSteps(
      grid, layout, candidates, log, shown, home.row, home.col, value, conclusion,
    ),
  };
}

/**
 * The whole placement in one claim, when one group makes it: a group of
 * cells (§6a) that the cell sees in full and that uses up every
 * candidate but one. Reads `candidates` as the board shows them, before
 * any strike, so nothing has to be argued first (ADR-0028).
 *
 * Returns null when no single group does it, and the strikes then have
 * to be walked through one by one.
 */
function oneGroupPlacement(
  grid: number[][],
  layout: PuzzleLayout,
  candidates: Set<number>[][],
  row: number,
  col: number,
  placed: number,
): { reason: string; notes: HintNotes } | null {
  const { cellGroup, rows, cols } = layout;
  const target = { row, col };
  const seen: { row: number; col: number }[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (grid[r][c] === 0 && connected(target, { row: r, col: c }, cellGroup)) {
        seen.push({ row: r, col: c });
      }
    }
  }
  const struck = [...candidates[row][col]]
    .filter((v) => v !== placed)
    .sort((a, b) => a - b);

  for (const k of [2, 3]) {
    const sized = seen.filter(({ row: r, col: c }) => candidates[r][c].size <= k);
    for (const combo of combinations(sized, k)) {
      const pairwise = combo.every((a, i) =>
        combo.slice(i + 1).every((b) => connected(a, b, cellGroup)),
      );
      if (!pairwise) continue;
      const union = new Set(combo.flatMap(({ row: r, col: c }) => [...candidates[r][c]]));
      if (union.size !== k || !struck.every((v) => union.has(v))) continue;

      const label = cellLabel(row, col);
      const step = makeStep(
        `${groupClaim(combo, union, cellGroup)} ${label} ${connectionPhrase(target, combo, cellGroup)}.`,
        `So ${label} is not ${orList(struck.map(String))}. That leaves ${placed}.`,
        stepCells(target, combo, [], candidates),
        { crossed: struck, settles: placed },
      );
      // With no strikes to replay, this is just the opening step, when
      // filled cells have already taken some of the cage's values.
      const notes = elimSteps(grid, layout, candidates, [], [], row, col, placed);
      step.uses = notes.steps.map((_, n) => n);
      notes.steps.push(step);
      return { reason: step.reason, notes };
    }
  }
  return null;
}

/**
 * Candidate-elimination loop over the deductive techniques (§6–§7).
 * Applies one sound strike at a time and returns the moment a strike
 * leaves a cell with one candidate, or a value with one home in its
 * cage. Returns null when no technique can strike further — the puzzle
 * is then left to the contradiction fallback.
 */
function findDeductiveHint(
  grid: number[][],
  layout: PuzzleLayout,
  candidates: Set<number>[][],
): Hint | null {
  const { groups, cellGroup } = layout;
  const cands = candidates.map((row) => row.map((s) => new Set(s)));
  // Every strike is recorded so the placement can replay, step by
  // step, the eliminations that landed on the cell it solves (§7).
  const log: Elimination[] = [];

  // Every pass strikes one candidate, so this bounds the loop well
  // above any real board's total candidate count.
  for (let guard = 0; guard < 4000; guard++) {
    const strike =
      nakedSubsetElimination(grid, layout, cands) ??
      hiddenSubsetElimination(grid, layout, cands) ??
      lockedCandidateElimination(grid, layout, cands) ??
      connectedGroupElimination(grid, layout, cands);
    if (!strike) return null;

    const { row, col, value, lead, so } = strike;
    log.push(strike);
    cands[row][col].delete(value);
    if (cands[row][col].size === 0) return null; // board already inconsistent

    // The struck cell may now be a naked single.
    if (cands[row][col].size === 1) {
      const placed = [...cands[row][col]][0];
      const direct = oneGroupPlacement(grid, layout, candidates, row, col, placed);
      if (direct) {
        return { row, col, value: placed, type: 'pair_elimination', ...direct };
      }
      // Everything the strikes on this cell quote, in the order it was
      // argued: the sentences the player is shown, nothing left on
      // trust (I16).
      const hits = log
        .map((_, i) => i)
        .filter((i) => log[i].row === row && log[i].col === col);
      return {
        row,
        col,
        value: placed,
        reason: `${lead} ${so} That leaves ${placed}.`,
        type: 'pair_elimination',
        notes: elimSteps(
          grid,
          layout,
          candidates,
          log,
          strikeArgument(log, hits),
          row,
          col,
          placed,
        ),
      };
    }

    // Or the struck value may now have a single home in its cage.
    const group = groups[cellGroup[row][col]];
    if (!group.cells.some(({ row: r, col: c }) => grid[r][c] === value)) {
      const homes = group.cells.filter(
        ({ row: r, col: c }) => grid[r][c] === 0 && cands[r][c].has(value),
      );
      if (homes.length === 0) return null; // inconsistent — leave it be
      if (homes.length === 1) {
        return onlyHomeHint(grid, layout, candidates, log, homes[0], value);
      }
    }
  }
  return null;
}

interface DeductionStep {
  id: number;
  row: number;
  col: number;
  value: number;
  technique: 'naked_single' | 'hidden_single';
  deps: number[];
}

interface TrialResult {
  contradiction: boolean;
  steps: DeductionStep[];
  contradictionReason?: string;
  /** The empty cell the contradiction strands with no value — so the
   *  hint can point the board highlight and the text at the same cell.
   *  Absent when the contradiction is a value with nowhere to go. */
  conflictCell?: { row: number; col: number };
  contradictionDeps?: number[];
  /** The value with nowhere to go, and the cage that needs it. */
  stuck?: { value: number; cells: Pos[] };
}

type CandidateCauses = Map<number, number>[][];

function uniquePositiveIds(ids: Iterable<number | undefined>): number[] {
  return [...new Set([...ids].filter((id): id is number => id !== undefined && id >= 0))];
}

export function trimStepsToContradiction(result: TrialResult): DeductionStep[] {
  const needed = new Set(result.contradictionDeps ?? []);

  const byId = new Map(result.steps.map((step) => [step.id, step]));
  const stack = [...needed];
  while (stack.length > 0) {
    const id = stack.pop()!;
    const step = byId.get(id);
    if (!step) continue;
    for (const dep of step.deps) {
      if (!needed.has(dep)) {
        needed.add(dep);
        stack.push(dep);
      }
    }
  }

  return result.steps.filter((step) => needed.has(step.id));
}

function simulateTrial(
  grid: number[][],
  layout: PuzzleLayout,
  baseCandidates: Set<number>[][],
  trialRow: number,
  trialCol: number,
  trialValue: number
): TrialResult {
  const { rows, cols, groups, cellGroup, neighbors } = layout;
  const simGrid = grid.map((row) => [...row]);
  const simCands: Set<number>[][] = baseCandidates.map((row) =>
    row.map((s) => new Set(s))
  );
  const causes: CandidateCauses = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => new Map<number, number>())
  );
  const steps: DeductionStep[] = [];
  let nextStepId = 1;
  // The empty cell a failed assignment strips of its last candidate —
  // simAssign records it so the contradiction can name the cell.
  let conflict: { row: number; col: number } | null = null;
  let conflictDeps: number[] = [];

  function candidateCause(r: number, c: number, val: number): number | undefined {
    return causes[r][c].get(val);
  }

  function recordRemoval(r: number, c: number, val: number, causeId: number): void {
    if (simGrid[r][c] !== 0 || !simCands[r][c].has(val)) return;
    simCands[r][c].delete(val);
    causes[r][c].set(val, causeId);
  }

  function noValueDeps(r: number, c: number): number[] {
    const groupSize = groups[cellGroup[r][c]].cells.length;
    return uniquePositiveIds(
      Array.from({ length: groupSize }, (_, i) => candidateCause(r, c, i + 1)),
    );
  }

  function nakedDeps(r: number, c: number, val: number): number[] {
    const groupSize = groups[cellGroup[r][c]].cells.length;
    return uniquePositiveIds(
      Array.from({ length: groupSize }, (_, i) => i + 1)
        .filter((candidate) => candidate !== val && !simCands[r][c].has(candidate))
        .map((candidate) => candidateCause(r, c, candidate)),
    );
  }

  function hiddenDeps(group: { cells: { row: number; col: number }[] }, val: number): number[] {
    return uniquePositiveIds(
      group.cells
        .filter(({ row, col }) => simGrid[row][col] === 0 && !simCands[row][col].has(val))
        .map(({ row, col }) => candidateCause(row, col, val)),
    );
  }

  function valueNowhereDeps(group: { cells: { row: number; col: number }[] }, val: number): number[] {
    return uniquePositiveIds(
      group.cells
        .filter(({ row, col }) => simGrid[row][col] === 0)
        .map(({ row, col }) => candidateCause(row, col, val)),
    );
  }

  function simAssign(r: number, c: number, val: number, causeId: number): boolean {
    simGrid[r][c] = val;
    simCands[r][c].clear();
    for (const [nr, nc] of neighbors[r][c]) {
      recordRemoval(nr, nc, val, causeId);
      if (simGrid[nr][nc] === 0 && simCands[nr][nc].size === 0) {
        conflict = { row: nr, col: nc };
        conflictDeps = noValueDeps(nr, nc);
        return false;
      }
    }
    for (const cell of groups[cellGroup[r][c]].cells) {
      if (cell.row === r && cell.col === c) continue;
      recordRemoval(cell.row, cell.col, val, causeId);
      if (simGrid[cell.row][cell.col] === 0 && simCands[cell.row][cell.col].size === 0) {
        conflict = { row: cell.row, col: cell.col };
        conflictDeps = noValueDeps(cell.row, cell.col);
        return false;
      }
    }
    return true;
  }

  /** Build the contradiction result for the cell stranded in `conflict`. */
  function cellConflict(): TrialResult {
    const cc = conflict!;
    return {
      contradiction: true,
      steps,
      conflictCell: cc,
      contradictionDeps: conflictDeps,
      contradictionReason: `${cellLabel(cc.row, cc.col)} has no value left`,
    };
  }

  if (!simAssign(trialRow, trialCol, trialValue, 0)) {
    return cellConflict();
  }

  let changed = true;
  while (changed) {
    changed = false;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (simGrid[r][c] !== 0) continue;
        if (simCands[r][c].size === 0) {
          conflict = { row: r, col: c };
          conflictDeps = noValueDeps(r, c);
          return cellConflict();
        }
        if (simCands[r][c].size === 1) {
          const val = simCands[r][c].values().next().value!;
          const id = nextStepId++;
          steps.push({ id, row: r, col: c, value: val, technique: 'naked_single', deps: nakedDeps(r, c, val) });
          if (!simAssign(r, c, val, id)) {
            return cellConflict();
          }
          changed = true;
        }
      }
    }

    for (const group of groups) {
      const size = group.cells.length;
      for (let v = 1; v <= size; v++) {
        let count = 0;
        let lastR = -1;
        let lastC = -1;
        let placed = false;
        for (const { row, col } of group.cells) {
          if (simGrid[row][col] === v) { placed = true; break; }
          if (simGrid[row][col] === 0 && simCands[row][col].has(v)) {
            count++;
            lastR = row;
            lastC = col;
          }
        }
        if (placed) continue;
        if (count === 0) {
          return {
            contradiction: true,
            steps,
            contradictionDeps: valueNowhereDeps(group, v),
            contradictionReason: `${v} has nowhere left to go in its cage`,
            stuck: { value: v, cells: group.cells },
          };
        }
        if (count === 1) {
          const id = nextStepId++;
          steps.push({ id, row: lastR, col: lastC, value: v, technique: 'hidden_single', deps: hiddenDeps(group, v) });
          if (!simAssign(lastR, lastC, v, id)) {
            return cellConflict();
          }
          changed = true;
        }
      }
    }
  }

  return { contradiction: false, steps };
}

interface TrialExplanation {
  texts: string[];
  chainEntries: HintChainEntry[];
}

function formatTrialExplanation(
  trialRow: number,
  trialCol: number,
  trialValue: number,
  result: TrialResult
): TrialExplanation {
  const texts: string[] = [];
  const chainEntries: HintChainEntry[] = [];

  texts.push(`Assume ${cellLabel(trialRow, trialCol)} = ${trialValue}`);
  chainEntries.push({
    row: trialRow, col: trialCol, value: trialValue,
    role: 'assumption',
    text: `Pretend ${cellLabel(trialRow, trialCol)} is ${trialValue}.`,
  });

  const relevantSteps = trimStepsToContradiction(result);
  const stepsToShow = relevantSteps.slice(0, 4);
  for (const step of stepsToShow) {
    const reason = step.technique === 'naked_single' ? 'only number left' : 'only place in the cage';
    texts.push(`→ ${cellLabel(step.row, step.col)} is forced to ${step.value} (${reason})`);
    chainEntries.push({
      row: step.row, col: step.col, value: step.value,
      role: 'deduction',
      text: `${cellLabel(step.row, step.col)} would then be ${step.value}, its ${reason}.`,
    });
  }
  if (relevantSteps.length > 4) {
    const extra = relevantSteps.slice(4);
    texts.push(`→ ...${extra.length} more forced moves...`);
    for (const step of extra) {
      const reason = step.technique === 'naked_single' ? 'only number left' : 'only place in the cage';
      chainEntries.push({
        row: step.row, col: step.col, value: step.value,
        role: 'deduction',
        text: `${cellLabel(step.row, step.col)} would then be ${step.value}, its ${reason}.`,
      });
    }
  }

  texts.push(`→ Contradiction — ${result.contradictionReason!}`);
  const cc = result.conflictCell;
  chainEntries.push({
    row: cc ? cc.row : trialRow,
    col: cc ? cc.col : trialCol,
    value: 0,
    role: 'contradiction',
    text: `That fails: ${result.contradictionReason!}.`,
  });

  texts.push(`So ${cellLabel(trialRow, trialCol)} cannot be ${trialValue}.`);

  return { texts, chainEntries };
}

function tryEliminationsForCell(
  grid: number[][],
  layout: PuzzleLayout,
  candidates: Set<number>[][],
  cellR: number,
  cellC: number,
  maxDepth: number
): { eliminated: number[]; explanations: Map<number, TrialExplanation> } {
  const vals = [...candidates[cellR][cellC]];
  const eliminated: number[] = [];
  const explanations: Map<number, TrialExplanation> = new Map();

  for (const v of vals) {
    const result = simulateTrial(grid, layout, candidates, cellR, cellC, v);
    if (result.contradiction) {
      eliminated.push(v);
      explanations.set(v, formatTrialExplanation(cellR, cellC, v, result));
      continue;
    }

    if (maxDepth >= 2) {
      const { rows, cols } = layout;
      const simGrid = grid.map((row) => [...row]);
      const simCands: Set<number>[][] = candidates.map((row) => row.map((s) => new Set(s)));
      simGrid[cellR][cellC] = v;
      simCands[cellR][cellC] = new Set();
      for (const [nr, nc] of layout.neighbors[cellR][cellC]) {
        simCands[nr][nc].delete(v);
      }
      for (const cell of layout.groups[layout.cellGroup[cellR][cellC]].cells) {
        simCands[cell.row][cell.col].delete(v);
      }

      let propagated = true;
      let propChanged = true;
      while (propChanged) {
        propChanged = false;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            if (simGrid[r][c] !== 0 || simCands[r][c].size !== 1) continue;
            const sv = simCands[r][c].values().next().value!;
            simGrid[r][c] = sv;
            simCands[r][c].clear();
            for (const [nr, nc] of layout.neighbors[r][c]) {
              simCands[nr][nc].delete(sv);
              if (simGrid[nr][nc] === 0 && simCands[nr][nc].size === 0) { propagated = false; break; }
            }
            if (!propagated) break;
            for (const cell of layout.groups[layout.cellGroup[r][c]].cells) {
              if (cell.row === r && cell.col === c) continue;
              simCands[cell.row][cell.col].delete(sv);
              if (simGrid[cell.row][cell.col] === 0 && simCands[cell.row][cell.col].size === 0) { propagated = false; break; }
            }
            if (!propagated) break;
            propChanged = true;
          }
          if (!propagated) break;
        }
        if (!propagated) break;
      }

      if (!propagated) {
        eliminated.push(v);
        const texts = [`Assume ${cellLabel(cellR, cellC)} = ${v}`];
        const chainEntries: HintChainEntry[] = [{
          row: cellR, col: cellC, value: v, role: 'assumption',
          text: `Pretend ${cellLabel(cellR, cellC)} is ${v}.`,
        }];
        const relevantSteps = trimStepsToContradiction(result);
        if (relevantSteps.length > 0) {
          texts.push(`→ ...after ${relevantSteps.length} forced move${relevantSteps.length > 1 ? 's' : ''}, a deeper contradiction is reached`);
          for (const step of relevantSteps) {
            const reason = step.technique === 'naked_single' ? 'only number left' : 'only place in the cage';
            chainEntries.push({
              row: step.row, col: step.col, value: step.value, role: 'deduction',
              text: `${cellLabel(step.row, step.col)} would then be ${step.value}, its ${reason}.`,
            });
          }
        } else {
          texts.push(`→ After further analysis, this leads to a contradiction`);
        }
        chainEntries.push({
          row: cellR, col: cellC, value: v, role: 'contradiction',
          text: `That fails: with ${v} in ${cellLabel(cellR, cellC)}, some cell has no number left.`,
        });
        texts.push(`So ${cellLabel(cellR, cellC)} cannot be ${v}.`);
        explanations.set(v, { texts, chainEntries });
        continue;
      }

      const subCells: [number, number, number][] = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (simGrid[r][c] === 0 && simCands[r][c].size >= 2) {
            subCells.push([r, c, simCands[r][c].size]);
          }
        }
      }
      subCells.sort((a, b) => a[2] - b[2]);

      let foundDeep = false;
      for (const [sr, sc] of subCells.slice(0, 8)) {
        for (const sv of simCands[sr][sc]) {
          const subResult = simulateTrial(simGrid, layout, simCands, sr, sc, sv);
          if (subResult.contradiction) {
            const allSubContradict = [...simCands[sr][sc]].every((sv2) => {
              if (sv2 === sv) return true;
              return simulateTrial(simGrid, layout, simCands, sr, sc, sv2).contradiction;
            });
            if (allSubContradict) {
              eliminated.push(v);
              const texts = [`Assume ${cellLabel(cellR, cellC)} = ${v}`];
              const chainEntries: HintChainEntry[] = [{
                row: cellR, col: cellC, value: v, role: 'assumption',
                text: `Pretend ${cellLabel(cellR, cellC)} is ${v}.`,
              }];
              const relevantSteps = trimStepsToContradiction(result);
              if (relevantSteps.length > 0) {
                texts.push(`→ ...${relevantSteps.length} forced move${relevantSteps.length > 1 ? 's' : ''} follow`);
                for (const step of relevantSteps) {
                  const reason = step.technique === 'naked_single' ? 'only number left' : 'only place in the cage';
                  chainEntries.push({
                    row: step.row, col: step.col, value: step.value, role: 'deduction',
                    text: `${cellLabel(step.row, step.col)} would then be ${step.value}, its ${reason}.`,
                  });
                }
              }
              texts.push(`→ Then cell ${cellLabel(sr, sc)} has candidates ${[...simCands[sr][sc]].join(', ')}, but every option leads to a contradiction`);
              chainEntries.push({
                row: sr, col: sc, value: 0, role: 'contradiction',
                text: `That fails: no number works in ${cellLabel(sr, sc)}.`,
              });
              texts.push(`So ${cellLabel(cellR, cellC)} cannot be ${v}.`);
              explanations.set(v, { texts, chainEntries });
              foundDeep = true;
              break;
            }
          }
        }
        if (foundDeep) break;
      }
    }
  }

  return { eliminated, explanations };
}

/** A contradiction hint's cards as steps: the cell in question, each
 *  trial played out from its own pretend number, and what is left. */
function chainSteps(
  chain: HintChainEntry[],
  left: number[],
  candidates: Set<number>[][],
): HintStep[] {
  const steps: HintStep[] = [];
  // The pretend numbers of the trial being played, the tested one first.
  let trial: HintStepCell[] = [];
  let tested = 0;
  for (const { row, col, value, role, text } of chain) {
    const target: HintStepCell = { row, col, role: 'target' };
    const uses = steps.length > 0 ? [steps.length - 1] : [];
    if (role === 'assumption') {
      trial = [];
      tested = value;
    }
    if (role === 'assumption' || role === 'deduction') {
      steps.push(makeStep('', text, [target, ...trial], {
        pretend: value,
        uses: role === 'deduction' ? uses : [],
      }));
      trial = [...trial, { row, col, role: 'blocker', ghost: value }];
    } else if (role === 'contradiction') {
      const [asked, ...rest] = trial;
      const dead = row !== asked.row || col !== asked.col;
      steps.push(makeStep('', text, dead
        ? [
            {
              row,
              col,
              role: 'conflict',
              candidates: [...candidates[row][col]].sort((a, b) => a - b),
            },
            { row: asked.row, col: asked.col, role: 'blocker', crossedCandidates: [tested] },
            ...rest,
          ]
        : [target, ...rest], { crossed: [tested], uses }));
      trial = [];
    } else {
      steps.push(makeStep('', text, [target],
        role === 'conclusion' ? { settles: value } : { left },
      ));
    }
  }
  return steps;
}

function findContradictionHint(
  grid: number[][],
  layout: PuzzleLayout,
  candidates: Set<number>[][]
): Hint | null {
  const { rows, cols } = layout;

  const cells: [number, number, number][] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (grid[r][c] !== 0) continue;
      const sz = candidates[r][c].size;
      if (sz > 1) cells.push([r, c, sz]);
    }
  }
  if (cells.length === 0) return null;
  cells.sort((a, b) => a[2] - b[2]);

  function buildResult(
    cellR: number,
    cellC: number,
    eliminated: number[],
    explanations: Map<number, TrialExplanation>
  ): Hint {
    const vals = [...candidates[cellR][cellC]];
    const remaining = vals.filter((v) => !eliminated.includes(v));

    const hintSteps: string[] = [];
    const chain: HintChainEntry[] = [];

    hintSteps.push(`Cell ${cellLabel(cellR, cellC)} could be ${vals.join(', ')}.`);
    chain.push({
      row: cellR, col: cellC, value: 0, role: 'target',
      text: `${cellLabel(cellR, cellC)} could be ${orList(vals.map(String))}.`,
    });

    for (const v of eliminated) {
      const exp = explanations.get(v)!;
      hintSteps.push(...exp.texts);
      chain.push(...exp.chainEntries);
    }

    if (remaining.length === 1) {
      const answer = remaining[0];
      hintSteps.push(`Therefore ${cellLabel(cellR, cellC)} must be ${answer}.`);
      chain.push({
        row: cellR, col: cellC, value: answer, role: 'conclusion',
        text: `So ${cellLabel(cellR, cellC)} is ${answer}.`,
      });
      return {
        row: cellR, col: cellC, value: answer,
        reason: hintSteps.join('\n'), type: 'contradiction',
        steps: hintSteps,
        notes: walkthrough(layout, cellR, cellC, answer, chainSteps(chain, vals, candidates)),
      };
    }

    hintSteps.push(`This eliminates ${eliminated.join(', ')}, leaving ${remaining.join(', ')} as possibilities.`);
    chain.push({
      row: cellR, col: cellC, value: 0, role: 'info',
      text: `${cellLabel(cellR, cellC)} is not ${orList(eliminated.map(String))}. ${orList(remaining.map(String))} could still fit.`,
    });
    return {
      row: cellR, col: cellC, value: 0,
      reason: hintSteps.join('\n'), type: 'contradiction',
      steps: hintSteps,
      notes: walkthrough(layout, cellR, cellC, 0, chainSteps(chain, remaining, candidates)),
    };
  }

  let bestPartial: Hint | null = null;

  for (const maxDepth of [1, 2]) {
    for (const [cellR, cellC] of cells) {
      const { eliminated, explanations } = tryEliminationsForCell(
        grid, layout, candidates, cellR, cellC, maxDepth
      );
      if (eliminated.length === 0) continue;

      const vals = [...candidates[cellR][cellC]];
      const remaining = vals.filter((v) => !eliminated.includes(v));

      if (remaining.length === 1) {
        return buildResult(cellR, cellC, eliminated, explanations);
      }

      if (!bestPartial) {
        bestPartial = buildResult(cellR, cellC, eliminated, explanations);
      }
    }
  }

  return bestPartial;
}

/** The filled cells in `row`/`col`'s cage, and those outside it that
 *  touch it. */
function filledAround(
  row: number,
  col: number,
  grid: number[][],
  layout: PuzzleLayout,
): { inCage: Pos[]; touching: Pos[] } {
  const cageId = layout.cellGroup[row][col];
  const filled = ({ row: r, col: c }: Pos): boolean => grid[r][c] !== 0;
  return {
    inCage: layout.groups[cageId].cells.filter(filled),
    touching: layout.neighbors[row][col]
      .map(([r, c]) => ({ row: r, col: c }))
      .filter((p) => filled(p) && layout.cellGroup[p.row][p.col] !== cageId),
  };
}

function nakedSingleStep(
  row: number,
  col: number,
  value: number,
  grid: number[][],
  layout: PuzzleLayout,
): HintStep {
  const label = cellLabel(row, col);
  const cageSize = layout.groups[layout.cellGroup[row][col]].cells.length;
  const { inCage, touching } = filledAround(row, col, grid, layout);
  const at = ({ row: r, col: c }: Pos): number => grid[r][c];
  const caged = new Set(inCage.map(at));
  const beside = touching.filter((p) => !caged.has(at(p)) && at(p) <= cageSize);
  const list = (values: number[]): string =>
    nameList([...new Set(values)].sort((a, b) => a - b).map(String));

  const lead: string[] = [];
  if (caged.size > 0) {
    lead.push(`${list([...caged])} ${caged.size > 1 ? 'are' : 'is'} already in ${label}'s cage.`);
  }
  if (beside.length > 0) {
    const verb = new Set(beside.map(at)).size > 1 ? 'are' : 'is';
    lead.push(`${list(beside.map(at))} ${verb} next to ${caged.size > 0 ? 'it' : label}.`);
  }
  if (lead.length === 0) lead.push(`${label} is alone in its cage.`);
  return makeStep(
    lead.join(' '),
    `Only ${value} is left, so ${label} is ${value}.`,
    stepCells({ row, col }, [], firstPerValue([...inCage, ...beside], grid)),
    { settles: value },
  );
}

/** As few filled cells as it takes to rule `value` out of `cells`. A
 *  cell no filled one reaches (an earlier step struck it) is left out. */
function blockersOf(
  value: number,
  cells: Pos[],
  grid: number[][],
  layout: PuzzleLayout,
): Pos[] {
  const blockers: Pos[] = [];
  let open = cells;
  while (open.length > 0) {
    const reach = new Map<string, { at: Pos; n: number }>();
    for (const p of open) {
      for (const [r, c] of layout.neighbors[p.row][p.col]) {
        if (grid[r][c] !== value) continue;
        const key = `${r},${c}`;
        reach.set(key, { at: { row: r, col: c }, n: (reach.get(key)?.n ?? 0) + 1 });
      }
    }
    if (reach.size === 0) break;
    const { at } = [...reach.values()].reduce((a, b) => (b.n > a.n ? b : a));
    blockers.push(at);
    open = open.filter(
      (p) => Math.abs(p.row - at.row) > 1 || Math.abs(p.col - at.col) > 1,
    );
  }
  return blockers;
}

function hiddenSingleStep(
  row: number,
  col: number,
  value: number,
  group: { cells: Pos[] },
  grid: number[][],
  layout: PuzzleLayout,
): HintStep {
  const label = cellLabel(row, col);
  const others = group.cells.filter(
    (p) => grid[p.row][p.col] === 0 && !(p.row === row && p.col === col),
  );
  const blockers = blockersOf(value, others, grid, layout);
  const names = cellNames(blockers);
  const rest = others.length > 1 ? 'every other open cell' : 'the other open cell';
  const why =
    blockers.length === 1
      ? ` ${names} is a ${value}, and it touches ${rest} in it.`
      : blockers.length > 1
        ? ` ${names} are ${value}s, and they touch ${rest} in it.`
        : '';
  return makeStep(
    `This cage needs a ${value}.${why}`,
    `Only ${label} is left, so ${label} is ${value}.`,
    stepCells({ row, col }, [], blockers, undefined, others),
    { settles: value, homesOf: value },
  );
}

/**
 * Classify a just-made move for self-applied mastery tracking
 * (progression.md §3). Given the grid *before* the move, was placing
 * `value` at (row, col) justified by a naked single (the cell's only
 * candidate), a hidden single (`value` fits only this cell of its
 * group), or a cage domination (the cell sees a whole cage's values)?
 * Returns null for moves no basic technique pins down — guesses,
 * contradiction reasoning, or the subset / locked-candidate techniques
 * (which are emitted as hints but not yet self-credited).
 */
export function classifyMove(
  grid: number[][],
  layout: PuzzleLayout,
  row: number,
  col: number,
  value: number,
): 'naked_single' | 'hidden_single' | 'domination' | 'pair_elimination' | null {
  if (grid[row][col] !== 0) return null;
  const candidates = computeCandidates(grid, layout);
  const cands = candidates[row][col];
  if (!cands.has(value)) return null;
  if (cands.size === 1) return 'naked_single';

  const group = layout.groups[layout.cellGroup[row][col]];
  let fits = 0;
  for (const cell of group.cells) {
    if (
      grid[cell.row][cell.col] === 0 &&
      candidates[cell.row][cell.col].has(value)
    ) {
      fits++;
    }
  }
  if (fits === 1) return 'hidden_single';

  const dom = dominationFor(layout, candidates, row, col);
  if (dom && dom.value === value) return 'domination';

  // Pair-elimination self-credit (ADR-0018 / solving-techniques §11).
  // We rerun the deductive pass on the pre-move grid and check whether
  // its first placement pins this cell with this value. This catches
  // the common case (the deductive loop's first hit lands here) and is
  // honest about its limit — when the loop happens to pin a different
  // cell first, this move stays uncredited even if the same strikes
  // would also have pinned this cell. Refining is a follow-up; this is
  // the gating dependency for the pair-elimination chip ever reaching
  // `mastered` (and Legend stage 5).
  const deductive = findDeductiveHint(grid, layout, candidates);
  if (
    deductive &&
    deductive.row === row &&
    deductive.col === col &&
    deductive.value === value
  ) {
    return 'pair_elimination';
  }

  return null;
}

/* ------------------------------------------------------------------ *
 * "Why not?" — answering a question about one candidate (ADR-0024).
 *
 * The player points at a cell, names a value, and asks why it cannot
 * go there. Most of the time the answer is one sentence, and the whole
 * point of this entry point is to give that one sentence rather than a
 * trial: either the value is already taken nearby, or a single
 * deduction crowds it out, or nothing rules it out at all — in which
 * case the honest answer is "nothing yet", plus the cell that *can* be
 * settled instead.
 *
 * Only when none of those hold, and playing the value out really does
 * dead-end, does a trial follow. It rides on the same stepper, so it
 * costs the player one more tap and never arrives uninvited.
 * ------------------------------------------------------------------ */

/** Forced moves a trial will spell out before summarising the rest.
 *  A trial that runs long is the reason this feature was cut back, so
 *  the cap is deliberately tight. */
const TRIAL_STEP_CAP = 3;

export function explainWhyNot(
  grid: number[][],
  layout: PuzzleLayout,
  row: number,
  col: number,
  value: number,
): Hint {
  const label = cellLabel(row, col);
  const group = layout.groups[layout.cellGroup[row][col]];
  const cageSize = group.cells.length;
  const one = (step: HintStep): Hint => ({
    row,
    col,
    value,
    reason: step.reason,
    type: 'why_not',
    notes: walkthrough(layout, row, col, 0, [step]),
  });

  if (grid[row][col] !== 0) {
    return {
      row,
      col,
      value,
      reason: `${label} already holds a ${grid[row][col]}. Clear it first, then ask again.`,
      type: 'why_not',
    };
  }

  if (value > cageSize) {
    return one(makeStep(
      `${label}'s cage has ${cageSize} cell${cageSize === 1 ? '' : 's'}, so it only holds ${cageSize === 1 ? '1' : `1 to ${cageSize}`}.`,
      `${label} is not ${value}.`,
      stepCells({ row, col }, group.cells),
      { crossed: [value] },
    ));
  }

  const candidates = computeCandidates(grid, layout);

  // 1. Taken already — a filled cell in the cage or against the side.
  if (!candidates[row][col].has(value)) {
    const inCage = group.cells.filter(({ row: r, col: c }) => grid[r][c] === value);
    const touching = layout.neighbors[row][col]
      .map(([r, c]) => ({ row: r, col: c }))
      .filter(
        ({ row: r, col: c }) =>
          grid[r][c] === value && layout.cellGroup[r][c] !== group.id,
      );
    const blockers = [...inCage, ...touching];
    const names = cellLabels(blockers);
    const lead =
      inCage.length > 0 && touching.length === 0
        ? `${label}'s cage already has its ${value}, in ${nameList(names)}.`
        : inCage.length === 0
          ? `${nameList(names)} ${names.length > 1 ? `are ${value}s, and they touch` : `is a ${value}, and it touches`} ${label}.`
          : `There is already a ${value} in ${label}'s cage and next to it, in ${nameList(names)}.`;
    return one(makeStep(
      lead,
      `So ${label} is not ${value}.`,
      stepCells({ row, col }, [], blockers),
      { crossed: [value] },
    ));
  }

  // 2. Crowded out — one deduction, available right now, kills it. The
  //    filter is what makes this honest: the strike has to be about
  //    this cell and this value, not merely the next strike anywhere.
  const only: StrikeFilter = { row, col, value };
  const cands = candidates.map((r) => r.map((s) => new Set(s)));
  const strike =
    nakedSubsetElimination(grid, layout, cands, only) ??
    hiddenSubsetElimination(grid, layout, cands, only) ??
    lockedCandidateElimination(grid, layout, cands, only) ??
    connectedGroupElimination(grid, layout, cands, only);
  if (strike) {
    return one(makeStep(strike.lead, strike.so, strike.cells, {
      crossed: [value],
      homesOf: strike.homesOf,
    }));
  }

  // 3. Nothing rules it out, and playing it out does not fail either.
  //    Say so, and point at a cell that can be settled.
  const trial = simulateTrial(grid, layout, candidates, row, col, value);
  if (!trial.contradiction) {
    const next = findHint(grid, layout);
    const here = !!next && next.row === row && next.col === col;
    const elsewhere = next && !here ? [{ row: next.row, col: next.col }] : [];
    const redirect = elsewhere.length > 0
      ? ` ${cellLabel(elsewhere[0].row, elsewhere[0].col)} is the cell you can settle right now.`
      : here
        ? ` ${label} is the cell you can settle right now, so take a logic hint on it.`
        : '';
    return one(makeStep(
      `No cell rules out ${value} in ${label} yet.`,
      `It may be right.${redirect}`,
      stepCells({ row, col }, elsewhere),
      { left: [value] },
    ));
  }

  // 4. It fails only when played out: one step for the pretend number,
  //    one per forced move, one for the cell or cage that runs out.
  const forced = trimStepsToContradiction(trial);
  const shown = forced.slice(0, TRIAL_STEP_CAP);
  const extra = forced.length - shown.length;
  const played: Pos[] = [{ row, col }, ...shown];
  /** Steps that placed the pretend numbers with these ids. */
  const stepsFor = (ids: number[]): number[] =>
    [0, ...shown.map((s) => s.id)].flatMap((id, i) => (ids.includes(id) ? [i] : []));
  const ghosts: HintStepCell[] = [{ row, col, role: 'blocker', ghost: value }];
  /** "B2 can only be 1 or 2, and it touches A2." */
  const squeezed = (cell: Pos, uses: number[]): string => {
    const could = orList([...candidates[cell.row][cell.col]].sort((a, b) => a - b).map(String));
    const own = layout.cellGroup[cell.row][cell.col];
    const by = uses.map((i) => played[i]);
    const touches = (p: Pos): boolean =>
      Math.abs(p.row - cell.row) <= 1 && Math.abs(p.col - cell.col) <= 1;
    const touched = by.filter(touches);
    const caged = by.filter((p) => !touches(p) && layout.cellGroup[p.row][p.col] === own);
    const parts = [
      ...(touched.length > 0 ? [`touches ${cellNames(touched)}`] : []),
      ...(caged.length > 0 ? [`shares a cage with ${cellNames(caged)}`] : []),
    ];
    const link = parts.length > 0 ? `, and it ${parts.join(' and ')}` : '';
    return `${cellLabel(cell.row, cell.col)} can only be ${could}${link}.`;
  };
  /** The open cells of a cage that cannot take a value the trial needs. */
  const shutOut = (cells: Pos[], except: Pos): Pos[] =>
    cells.filter(
      (p) =>
        grid[p.row][p.col] === 0 &&
        ![except, ...ghosts].some((q) => q.row === p.row && q.col === p.col),
    );

  const steps: HintStep[] = [
    makeStep(
      `No cell rules out ${value} in ${label} yet, so test it.`,
      `Pretend ${label} is ${value}.`,
      [{ row, col, role: 'target' }],
      { pretend: value },
    ),
  ];

  for (const s of shown) {
    const name = cellLabel(s.row, s.col);
    const uses = stepsFor(s.deps);
    const cage = layout.groups[layout.cellGroup[s.row][s.col]].cells;
    const others = s.technique === 'hidden_single' ? shutOut(cage, s) : [];
    const lead = s.technique === 'naked_single'
      ? squeezed(s, uses)
      : `This cage needs a ${s.value}, and no other cell in it can take it now.`;
    steps.push(makeStep(
      lead,
      `So ${name} would be ${s.value}.`,
      [
        {
          row: s.row,
          col: s.col,
          role: 'target',
          // The sentence counts what the cell can be, so the board does too.
          candidates: s.technique === 'naked_single'
            ? [...candidates[s.row][s.col]].sort((a, b) => a - b)
            : undefined,
        },
        ...ghosts,
        ...stepCells(s, [], blockersOf(s.value, others, grid, layout), undefined, others).slice(1),
      ],
      {
        pretend: s.value,
        uses,
        homesOf: s.technique === 'hidden_single' ? s.value : undefined,
      },
    ));
    ghosts.push({ row: s.row, col: s.col, role: 'blocker', ghost: s.value });
  }

  const more = extra > 0
    ? `${extra} more forced move${extra === 1 ? ' follows' : 's follow'}. `
    : '';
  const uses = stepsFor(trial.contradictionDeps ?? []);
  const end = `The test fails, so ${label} is not ${value}.`;
  // The asked cell drops its pretend number: the trial is over, so it
  // shows the number struck instead of still sitting there (I13).
  const assumed = ghosts.slice(1);
  const cc = trial.conflictCell;
  if (cc) {
    const name = cellLabel(cc.row, cc.col);
    steps.push(makeStep(
      extra > 0
        ? `${more}Then no number is left for ${name}.`
        : `${squeezed(cc, uses)} No number is left for it.`,
      end,
      [
        {
          row: cc.row,
          col: cc.col,
          role: 'conflict',
          candidates: [...candidates[cc.row][cc.col]].sort((a, b) => a - b),
        },
        { row, col, role: 'blocker', crossedCandidates: [value] },
        ...assumed,
      ],
      { crossed: [value], uses },
    ));
  } else {
    const stuck = trial.stuck!;
    const outs = shutOut(stuck.cells, { row, col });
    steps.push(makeStep(
      `${more}This cage needs a ${stuck.value}, and no cell in it can take it now.`,
      end,
      [
        { row, col, role: 'target' },
        ...assumed,
        ...stepCells({ row, col }, [], blockersOf(stuck.value, outs, grid, layout), undefined, outs).slice(1),
      ],
      { crossed: [value], uses, homesOf: stuck.value },
    ));
  }

  return {
    row,
    col,
    value,
    reason: `No cell rules out ${value} in ${label} yet, but it fails if you play it out.`,
    type: 'why_not',
    notes: walkthrough(layout, row, col, 0, steps),
  };
}

export function findCandidatesHint(
  grid: number[][],
  layout: PuzzleLayout,
  row: number,
  col: number
): Hint | null {
  if (grid[row][col] !== 0) {
    return { row, col, value: 0, reason: 'This cell already has a value.', type: 'candidates' };
  }
  const candidates = computeCandidates(grid, layout);
  const vals = [...candidates[row][col]].sort();
  if (vals.length === 0) {
    return { row, col, value: 0, reason: 'No number fits here, so something on the board is wrong.', type: 'candidates', candidates: [] };
  }
  return {
    row,
    col,
    value: 0,
    reason: `${cellLabel(row, col)} can be ${orList(vals.map(String))}.`,
    type: 'candidates',
    candidates: vals,
  };
}

export function findRevealHint(
  solution: number[][],
  grid: number[][],
  row: number,
  col: number
): Hint {
  const value = solution[row][col];
  if (grid[row][col] === value) {
    return { row, col, value, reason: 'This cell already has the correct value.', type: 'reveal' };
  }
  return { row, col, value, reason: `The answer for this cell is ${value}.`, type: 'reveal' };
}

export function findCheckHint(
  grid: number[][],
  layout: PuzzleLayout,
  solution?: number[][],
  isClue?: boolean[][]
): Hint | null {
  const errors = findErrors(grid, layout, solution, isClue);
  let errorCount = 0;
  for (let r = 0; r < errors.length; r++) {
    for (let c = 0; c < errors[r].length; c++) {
      if (errors[r][c]) errorCount++;
    }
  }
  if (errorCount === 0) {
    return { row: -1, col: -1, value: 0, reason: 'No errors found — looking good!', type: 'check', errorCount: 0 };
  }
  return { row: -1, col: -1, value: 0, reason: `Found ${errorCount} cell${errorCount > 1 ? 's' : ''} with errors.`, type: 'check', errorCount };
}

/** Hint technique → difficulty tier (1 easiest). The hardest tier a
 *  puzzle forces is its grade — specs/solving-techniques.md §3. */
const HINT_TIER: Record<Hint['type'], number> = {
  naked_single: 1,
  hidden_single: 2,
  domination: 3,
  pair_elimination: 4,
  // Tier 5 has no difficulty label on purpose: a puzzle that needs a
  // search is not graded, it is rejected (ADR-0021).
  contradiction: 5,
  // Player-requested hint modes, never returned by the logic search that
  // gradeDifficulty walks. Mapped above the ladder so a stray one is
  // rejected rather than silently graded.
  candidates: 5,
  reveal: 5,
  check: 5,
  why_not: 5,
};

/** Tier (1-4) → difficulty label; index 0 is an unused placeholder.
 *  Tier 5 is deliberately absent: see `gradeDifficulty`. */
const TIER_DIFFICULTY: Difficulty[] = ['easy', 'easy', 'medium', 'hard', 'expert'];

/**
 * Grade a puzzle by the hardest technique the hint engine needs to solve
 * it (progression.md §2). Every tier is deductive:
 *
 *   Easy    naked singles only
 *   Medium  adds hidden singles
 *   Hard    adds cage domination (the forced move)
 *   Expert  adds subset / locked-candidate / cross-cage group elimination
 *
 * Returns `null` when the puzzle needs a contradiction trial or defeats
 * the engine entirely. That is not a difficulty, it is a rejection: the
 * generator discards the candidate and carves another. Expert means
 * "needs the advanced deductive tier", never "you will have to guess"
 * (ADR-0021).
 *
 * The generator calls this instead of counting backtracks, so a
 * difficulty label means "needs this technique", not "stumped a weak
 * solver". Deterministic — `findHint` uses no randomness.
 */
export function gradeDifficulty(
  layout: PuzzleLayout,
  clues: number[][],
): Difficulty | null {
  const { rows, cols } = layout;
  const grid = clues.map((row) => [...row]);
  let remaining = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (grid[r][c] === 0) remaining++;
    }
  }

  let hardest = 1;
  while (remaining > 0) {
    const hint = findHint(grid, layout);
    // The engine ran out of ideas: not gradeable, so not shippable.
    if (!hint || hint.value === 0) return null;
    hardest = Math.max(hardest, HINT_TIER[hint.type]);
    // Needed a contradiction trial. Every difficulty is deductive now,
    // so this puzzle has no tier and the caller must discard it.
    if (hardest >= 5) return null;
    grid[hint.row][hint.col] = hint.value;
    remaining--;
  }
  return TIER_DIFFICULTY[hardest];
}
