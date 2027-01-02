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
function cellLabel(row: number, col: number): string {
  return `${columnLetter(col)}${row + 1}`;
}

export interface HintChainEntry {
  row: number;
  col: number;
  value: number;
  role: 'target' | 'assumption' | 'deduction' | 'contradiction' | 'conclusion' | 'info';
  text: string;
}

/**
 * A cell one hint step leans on, and the part it plays there
 * (ADR-0023). The board rings these and dims every other cell while
 * the step is on screen, so the sentence and the picture agree.
 *
 * `target` is the cell being struck, `support` an empty cell whose
 * candidates carry the argument, `blocker` a filled cell whose value
 * rules something out (or, inside a "why not?" trial, a cell already
 * standing on the assumption), and `conflict` the cell a trial strands
 * with nothing left (ADR-0024).
 *
 * `ghost` paints a value faintly into an empty cell, so a trial can
 * show what each move would put there without touching the board.
 *
 * `candidates` are the values a support cell still holds at the moment
 * the step is made. A step that claims "these cells can only hold 1, 2
 * and 3 between them" has to show them, or the player is taking it on
 * trust (I13).
 */
export interface HintStepCell {
  row: number;
  col: number;
  role: 'target' | 'support' | 'blocker' | 'conflict';
  ghost?: number;
  candidates?: number[];
  /** Candidates this step strikes off *this* cell, drawn struck through
   *  in its own note grid. Only a prerequisite step uses it: the step
   *  argues about a cell other than the hint's target, so the crossing
   *  cannot go in the target's grid (I16). */
  crossedCandidates?: number[];
}

/** One frame of a stepped walkthrough: what it strikes off the target
 *  cell, why, and which cells it points at. */
export interface HintStep {
  crossed: number[];
  reason: string;
  cells: HintStepCell[];
}

/**
 * The on-board reasoning a deductive hint draws in its target cell
 * (ADR-0015). `grid` paints the cell's candidate notes — `crossed`
 * values struck through, `survivor` in the answer colour, anything not
 * in `present` left blank. `answer` just states the value, for a
 * hidden single (where the deduction is "this is its only home", not a
 * per-cell elimination).
 */
export type HintNotes =
  | {
      kind: 'grid';
      cageSize: number;
      present?: number[];
      crossed?: number[];
      survivor?: number;
    }
  | { kind: 'answer'; value: number }
  | {
      /** A pair-elimination walkthrough — each step strikes candidates
       *  off the cell with a reason; the board crosses them off
       *  cumulatively as the player steps. */
      kind: 'steps';
      cageSize: number;
      steps: HintStep[];
      survivor: number;
    };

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
  chain?: HintChainEntry[];
  /** Candidate-note reasoning drawn in the target cell (ADR-0015). */
  notes?: HintNotes;
  /** Constrained regions of empty cells the hint leans on — each a set
   *  of cells that collectively hold a known value-set. Drawn on the
   *  board as a blue value-set chip, distinct from the candidate-note
   *  grid (ADR-0016). The Forced move emits its dominating cage here. */
  regions?: HintRegion[];
}

/** A region of empty cells constrained to a known value-set. */
export interface HintRegion {
  cells: { row: number; col: number }[];
  set: number[];
}

/** A `grid` notes script: the cell's cage values, all but `survivor`
 *  struck through. Used by naked single, forced move, pair elimination. */
function answerGrid(
  layout: PuzzleLayout,
  row: number,
  col: number,
  survivor: number,
): HintNotes {
  const cageSize = layout.groups[layout.cellGroup[row][col]].cells.length;
  const crossed: number[] = [];
  for (let v = 1; v <= cageSize; v++) if (v !== survivor) crossed.push(v);
  return { kind: 'grid', cageSize, crossed, survivor };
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
        const reason = buildNakedSingleReason(r, c, value, grid, layout);
        return {
          row: r, col: c, value, reason, type: 'naked_single',
          notes: answerGrid(layout, r, c, value),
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
        const reason = buildHiddenSingleReason(row, col, v, group, grid, layout, candidates);
        return {
          row, col, value: v, reason, type: 'hidden_single',
          notes: { kind: 'answer', value: v },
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

function buildDominationReason(value: number, cageSize: number): string {
  const set = Array.from({ length: cageSize }, (_, i) => i + 1).join(', ');
  return (
    `This cell touches every cell of a ${cageSize}-cell cage, which must ` +
    `hold ${set} — so it can't be any of them. It must be ${value}.`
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
        return {
          row: r,
          col: c,
          value: dom.value,
          reason: buildDominationReason(dom.value, dom.cageSize),
          type: 'domination',
          notes: answerGrid(layout, r, c, dom.value),
          // The dominating cage, drawn as a value-set chip (ADR-0016).
          regions: [{
            cells: dom.cage,
            set: Array.from({ length: dom.cageSize }, (_, i) => i + 1),
          }],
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

/** One candidate to strike, with a sentence describing why and the
 *  cells that sentence names (ADR-0023). */
interface Elimination {
  row: number;
  col: number;
  value: number;
  detail: string;
  cells: HintStepCell[];
  /** The candidate sets `detail` quantifies over: every cell whose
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
): HintStepCell[] {
  const out: HintStepCell[] = [
    { row: struck.row, col: struck.col, role: 'target' },
  ];
  const seen = new Set([`${struck.row},${struck.col}`]);
  const add = (
    cells: { row: number; col: number }[],
    role: 'support' | 'blocker',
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
            const names = combo.map(({ row: r, col: c }) => cellLabel(r, c));
            const vals = [...union].sort((a, b) => a - b).map(String);
            return {
              row,
              col,
              value: v,
              detail: `Cells ${nameList(names)} can only hold ${nameList(vals)} between them.`,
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
              detail: `In one cage, ${nameList(vals)} can only go in cells ${nameList(names)}.`,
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
  const all = cells.length === 1 ? 'it' : cells.length === 2 ? 'both' : 'all of them';
  if (cells.every(touching)) return `touches ${all}`;
  if (cells.every(sameCage)) return `shares a cage with ${all}`;
  const names = (list: { row: number; col: number }[]): string =>
    nameList(list.map(({ row, col }) => cellLabel(row, col)));
  return (
    `shares a cage with ${names(cells.filter(sameCage))} and ` +
    `touches ${names(cells.filter((c) => !sameCage(c)))}`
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
  type Pos = { row: number; col: number };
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
  return `${link}, so they must be ${nameList(vals)} in some order.`;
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
            detail:
              `${groupClaim(combo, union, cellGroup)} The ${v} can only be in ` +
              `${orList(homeNames)}, and ${cellLabel(target.row, target.col)} ` +
              `${connectionPhrase(target, homes, cellGroup)}.`,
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
        const names = spots.map(({ row, col }) => cellLabel(row, col));
        return {
          row: nr,
          col: nc,
          value: v,
          detail: `In one cage, ${v} can only go in ${nameList(names)}, and each of those touches ${cellLabel(nr, nc)}.`,
          cells: stepCells({ row: nr, col: nc }, spots, [], cands),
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
      const earlier = log[j];
      const quoted = log[i].reads.some(
        ({ row, col, values }) =>
          row === earlier.row &&
          col === earlier.col &&
          (values === undefined || values.includes(earlier.value)),
      );
      if (!quoted) continue;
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
    // The filled cells doing the ruling out, so the first step can show
    // the player where each struck value already lives.
    const taken = new Set(initial);
    const blockers = [
      ...group.cells,
      ...layout.neighbors[tr][tc].map(([row, col]) => ({ row, col })),
    ].filter(({ row, col }) => taken.has(grid[row][col]));
    steps.push({
      crossed: initial,
      reason:
        `${cellLabel(tr, tc)} starts open to 1–${cageSize}. ` +
        `${nameList(initial.map(String))} ${verb} already taken by a filled ` +
        `cell in the cage or next to it.`,
      cells: stepCells({ row: tr, col: tc }, [], blockers),
    });
  }

  // One step per strike of the argument, in the order it was made. The
  // log is replayed in full so every strike can show the cell it lands
  // on as it stood one strike earlier.
  const live = candidates.map((row) => row.map((set) => new Set(set)));
  const inArgument = new Set(shown);
  const last = conclusion ? -1 : shown[shown.length - 1];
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
    steps.push({
      crossed: onTarget ? [s.value] : [],
      reason:
        i === last
          ? `${s.detail} That leaves ${cellLabel(tr, tc)} with only ${placed}.`
          : onTarget
            ? s.detail
            : `${s.detail} So ${cellLabel(s.row, s.col)} cannot be ${s.value}.`,
      cells,
    });
  }

  if (conclusion) steps.push(conclusion);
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

  // The cage as the walkthrough leaves it: only the strikes it showed.
  const argued = candidates.map((row) => row.map((set) => new Set(set)));
  for (const i of shown) argued[log[i].row][log[i].col].delete(log[i].value);

  const others = cage.cells.filter(
    ({ row, col }) =>
      grid[row][col] === 0 && !(row === home.row && col === home.col),
  );
  const label = cellLabel(home.row, home.col);
  const reason =
    `${nameList(others.map(({ row, col }) => cellLabel(row, col)))} cannot be ` +
    `${value}. That makes ${label} the only home for ${value} in its cage.`;
  const crossed: number[] = [];
  for (let v = 1; v <= cage.cells.length; v++) if (v !== value) crossed.push(v);

  return {
    row: home.row,
    col: home.col,
    value,
    reason,
    type: 'pair_elimination',
    notes: elimSteps(
      grid, layout, candidates, log, shown, home.row, home.col, value,
      { crossed, reason, cells: stepCells(home, others, [], argued) },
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
      const reason =
        `${groupClaim(combo, union, cellGroup)} ${label} ` +
        `${connectionPhrase(target, combo, cellGroup)}, so it cannot be ` +
        `${orList(struck.map(String))}. That leaves ${label} with only ${placed}.`;
      // With no strikes to replay, this is just the opening step, when
      // filled cells have already taken some of the cage's values.
      const notes = elimSteps(grid, layout, candidates, [], [], row, col, placed);
      if (notes.kind !== 'steps') return null;
      notes.steps.push({
        crossed: struck,
        reason,
        cells: stepCells(target, combo, [], candidates),
      });
      return { reason, notes };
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

    const { row, col, value, detail } = strike;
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
        reason: `${detail} That leaves ${cellLabel(row, col)} with only ${placed}.`,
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
    text: `Assume ${cellLabel(trialRow, trialCol)} is ${trialValue}.`,
  });

  const relevantSteps = trimStepsToContradiction(result);
  const stepsToShow = relevantSteps.slice(0, 4);
  for (const step of stepsToShow) {
    const reason = step.technique === 'naked_single' ? 'only candidate' : 'only spot in cage';
    texts.push(`→ ${cellLabel(step.row, step.col)} is forced to ${step.value} (${reason})`);
    chainEntries.push({
      row: step.row, col: step.col, value: step.value,
      role: 'deduction',
      text: `${cellLabel(step.row, step.col)} is then forced to ${step.value} — ${reason}.`,
    });
  }
  if (relevantSteps.length > 4) {
    const extra = relevantSteps.slice(4);
    texts.push(`→ ...${extra.length} more forced moves...`);
    for (const step of extra) {
      const reason = step.technique === 'naked_single' ? 'only candidate' : 'only spot in cage';
      chainEntries.push({
        row: step.row, col: step.col, value: step.value,
        role: 'deduction',
        text: `${cellLabel(step.row, step.col)} is then forced to ${step.value} — ${reason}.`,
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
    text: `Contradiction — ${result.contradictionReason!}.`,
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
          text: `Assume ${cellLabel(cellR, cellC)} is ${v}.`,
        }];
        const relevantSteps = trimStepsToContradiction(result);
        if (relevantSteps.length > 0) {
          texts.push(`→ ...after ${relevantSteps.length} forced move${relevantSteps.length > 1 ? 's' : ''}, a deeper contradiction is reached`);
          for (const step of relevantSteps) {
            const reason = step.technique === 'naked_single' ? 'only candidate' : 'only spot in cage';
            chainEntries.push({
              row: step.row, col: step.col, value: step.value, role: 'deduction',
              text: `${cellLabel(step.row, step.col)} is then forced to ${step.value} — ${reason}.`,
            });
          }
        } else {
          texts.push(`→ After further analysis, this leads to a contradiction`);
        }
        chainEntries.push({
          row: cellR, col: cellC, value: v, role: 'contradiction',
          text: `Contradiction — assuming ${cellLabel(cellR, cellC)} = ${v} breaks the board.`,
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
                text: `Assume ${cellLabel(cellR, cellC)} is ${v}.`,
              }];
              const relevantSteps = trimStepsToContradiction(result);
              if (relevantSteps.length > 0) {
                texts.push(`→ ...${relevantSteps.length} forced move${relevantSteps.length > 1 ? 's' : ''} follow`);
                for (const step of relevantSteps) {
                  const reason = step.technique === 'naked_single' ? 'only candidate' : 'only spot in cage';
                  chainEntries.push({
                    row: step.row, col: step.col, value: step.value, role: 'deduction',
                    text: `${cellLabel(step.row, step.col)} is then forced to ${step.value} — ${reason}.`,
                  });
                }
              }
              texts.push(`→ Then cell ${cellLabel(sr, sc)} has candidates ${[...simCands[sr][sc]].join(', ')}, but every option leads to a contradiction`);
              chainEntries.push({
                row: sr, col: sc, value: 0, role: 'contradiction',
                text: `Contradiction — every value for ${cellLabel(sr, sc)} fails.`,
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
      text: `${cellLabel(cellR, cellC)} could be ${vals.join(' or ')}.`,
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
        text: `Therefore ${cellLabel(cellR, cellC)} must be ${answer}.`,
      });
      return {
        row: cellR, col: cellC, value: answer,
        reason: hintSteps.join('\n'), type: 'contradiction',
        steps: hintSteps, chain,
      };
    }

    hintSteps.push(`This eliminates ${eliminated.join(', ')}, leaving ${remaining.join(', ')} as possibilities.`);
    chain.push({
      row: cellR, col: cellC, value: 0, role: 'info',
      text: `${cellLabel(cellR, cellC)} can't be ${eliminated.join(' or ')} — only ${remaining.join(' or ')} remain.`,
    });
    return {
      row: cellR, col: cellC, value: 0,
      reason: hintSteps.join('\n'), type: 'contradiction',
      steps: hintSteps, chain,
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

function buildNakedSingleReason(
  r: number,
  c: number,
  value: number,
  grid: number[][],
  layout: PuzzleLayout
): string {
  const { groups, cellGroup, neighbors } = layout;
  const groupId = cellGroup[r][c];
  const group = groups[groupId];
  const groupSize = group.cells.length;

  const eliminatedBy: string[] = [];

  for (let v = 1; v <= groupSize; v++) {
    if (v === value) continue;

    const inGroup = group.cells.find(
      ({ row, col }) => grid[row][col] === v
    );
    if (inGroup) {
      eliminatedBy.push(`${v} is already in this cage`);
      continue;
    }

    const blockingNeighbor = neighbors[r][c].find(
      ([nr, nc]) => grid[nr][nc] === v
    );
    if (blockingNeighbor) {
      eliminatedBy.push(`${v} is in an adjacent cell`);
    }
  }

  if (eliminatedBy.length <= 3) {
    return `This cell must be ${value} — ${eliminatedBy.join(', ')}.`;
  }
  return `This cell must be ${value} — all other values are eliminated by neighbours or cage-mates.`;
}

function buildHiddenSingleReason(
  r: number,
  c: number,
  value: number,
  group: { id: number; cells: { row: number; col: number }[] },
  grid: number[][],
  layout: PuzzleLayout,
  candidates: Set<number>[][]
): string {
  const { neighbors } = layout;
  const otherCells = group.cells.filter(
    ({ row, col }) =>
      !(row === r && col === c) && grid[row][col] === 0
  );

  const reasons: string[] = [];
  for (const { row, col } of otherCells) {
    if (!candidates[row][col].has(value)) {
      const blockingNeighbor = neighbors[row][col].find(
        ([nr, nc]) => grid[nr][nc] === value
      );
      if (blockingNeighbor) {
        reasons.push(`${cellLabel(row, col)} can't be ${value} — blocked by adjacent ${value}`);
      }
    }
  }

  const groupCellCount = group.cells.length;
  if (reasons.length <= 2) {
    return `${value} must go here — it's the only cell in this ${groupCellCount}-cell cage where ${value} can fit. ${reasons.join('. ')}.`;
  }
  return `${value} must go here — every other cell in this ${groupCellCount}-cell cage is blocked from being ${value} by adjacent cells.`;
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

/** One frame's worth of what a trial has already assumed: the asked
 *  cell plus every forced move shown so far, each ghosting its value. */
function trialSoFar(
  row: number,
  col: number,
  value: number,
  shown: DeductionStep[],
): HintStepCell[] {
  return [
    { row, col, role: 'blocker', ghost: value },
    ...shown.map((s) => ({
      row: s.row,
      col: s.col,
      role: 'blocker' as const,
      ghost: s.value,
    })),
  ];
}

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
  const one = (reason: string, cells: HintStepCell[], crossed = [value]): Hint => ({
    row,
    col,
    value,
    reason,
    type: 'why_not',
    notes: {
      kind: 'steps',
      cageSize,
      survivor: 0,
      steps: [{ crossed, reason, cells }],
    },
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
    return one(
      `${label} is in a cage of ${cageSize} cells, so it only ever holds 1 to ${cageSize}.`,
      [{ row, col, role: 'target' }],
      [],
    );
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
    const names = blockers.map(({ row: r, col: c }) => cellLabel(r, c));
    const reason =
      inCage.length > 0 && touching.length === 0
        ? `${label}'s cage already has its ${value}, at ${nameList(names)}.`
        : inCage.length === 0
          ? `${nameList(names)} already ${names.length > 1 ? 'hold' : 'holds'} a ${value}, and ${names.length > 1 ? 'they touch' : 'it touches'} ${label}.`
          : `A ${value} already sits at ${nameList(names)} — in ${label}'s cage or touching it.`;
    return one(reason, stepCells({ row, col }, [], blockers));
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
  if (strike) return one(strike.detail, strike.cells);

  // 3. Nothing rules it out. Say so, point at a cell that can be
  //    settled, and offer the trial only if there is one to offer.
  const next = findHint(grid, layout);
  const here = !!next && next.row === row && next.col === col;
  const elsewhere = next && !here ? next : null;
  const redirect = elsewhere
    ? ` ${cellLabel(elsewhere.row, elsewhere.col)} is the cell you can settle right now.`
    : here
      ? ` ${label} is in fact the cell you can settle right now — take a logic hint on it.`
      : '';
  const trial = simulateTrial(grid, layout, candidates, row, col, value);
  const forced = trial.contradiction ? trimStepsToContradiction(trial) : [];
  const shown = forced.slice(0, TRIAL_STEP_CAP);

  const opening = trial.contradiction
    ? `Nothing on the board rules ${value} out of ${label}. It only breaks once you play it out` +
      `${forced.length > 0 ? `, ${forced.length} forced move${forced.length === 1 ? '' : 's'} on` : ''}.` +
      `${redirect} Step on to walk it through.`
    : `Nothing rules ${value} out of ${label} — it is still a live candidate, and it may well be right.${redirect}`;

  const steps: HintStep[] = [
    {
      crossed: [],
      reason: opening,
      cells: [
        { row, col, role: 'target' },
        ...(elsewhere
          ? [{ row: elsewhere.row, col: elsewhere.col, role: 'support' as const }]
          : []),
      ],
    },
  ];

  shown.forEach((s, i) => {
    const how =
      s.technique === 'naked_single'
        ? 'nothing else fits'
        : 'it is the only home left for that value in its cage';
    steps.push({
      crossed: [],
      reason: `${cellLabel(s.row, s.col)} is then forced to ${s.value} — ${how}.`,
      cells: [
        ...trialSoFar(row, col, value, shown.slice(0, i)),
        { row: s.row, col: s.col, role: 'support', ghost: s.value },
      ],
    });
  });

  if (trial.contradiction) {
    const extra = forced.length - shown.length;
    const more =
      extra > 0
        ? `${extra} more forced move${extra === 1 ? ' follows' : 's follow'}, and then `
        : '';
    const cc = trial.conflictCell;
    // The asked cell drops its ghost here: the trial is over, so the
    // card shows the value struck off its candidates instead of still
    // sitting in the cell (I13).
    const [, ...assumed] = trialSoFar(row, col, value, shown);
    steps.push({
      crossed: [value],
      reason: `${more}it dead-ends: ${trial.contradictionReason}. So ${label} can't be ${value}.`,
      cells: [
        { row, col, role: 'blocker' as const },
        ...assumed,
        ...(cc ? [{ row: cc.row, col: cc.col, role: 'conflict' as const }] : []),
      ],
    });
  }

  return {
    row,
    col,
    value,
    reason: trial.contradiction
      ? `Nothing rules ${value} out of ${label} yet, but it dead-ends if you play it out.`
      : `Nothing rules ${value} out of ${label} — it is still a live candidate.`,
    type: 'why_not',
    notes: { kind: 'steps', cageSize, survivor: 0, steps },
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
    return { row, col, value: 0, reason: 'No valid candidates — there may be an error on the board.', type: 'candidates', candidates: [] };
  }
  return {
    row,
    col,
    value: 0,
    reason: `Possible values: ${vals.join(', ')}`,
    type: 'candidates',
    candidates: vals,
    notes: {
      kind: 'grid',
      cageSize: layout.groups[layout.cellGroup[row][col]].cells.length,
      present: vals,
    },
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
