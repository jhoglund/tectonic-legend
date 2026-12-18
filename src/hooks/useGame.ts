import { useState, useCallback, useEffect, useRef } from 'react';
import type { GameState, Difficulty, GridSize, HintMode } from '../engine/types';
import { posKey } from '../engine/types';
import { findErrors, isSolved } from '../engine/validator';
import { generatePuzzle } from '../engine/generator';
import {
  findHint,
  findCandidatesHint,
  findRevealHint,
  findCheckHint,
  classifyMove,
  columnLetter,
  explainWhyNot,
} from '../engine/hints';
import type { Hint } from '../engine/hints';
import { encodeState, decodeState } from '../engine/urlCodec';
import { createGameState, gridSizeDimensions } from '../lib/gameState';

/** Hints that prove a move, as opposed to answering a question about one. */
const DEDUCTIVE_HINTS: ReadonlySet<Hint['type']> = new Set<Hint['type']>([
  'naked_single',
  'hidden_single',
  'domination',
  'pair_elimination',
  'contradiction',
]);

export function useGame(
  initial?: {
    difficulty: Difficulty;
    gridSize: GridSize;
    /** Deterministic generator seed — set for the daily puzzle. */
    seed?: number;
    /** Encoded unfinished game state, used by Home's Resume surface. */
    resumeEncodedState?: string;
  },
  /** Premium gate for contradiction-chain hints (the paywall trigger). */
  gate?: {
    contradictionHintsAllowed: boolean;
    onContradictionBlocked: () => void;
  },
) {
  const [difficulty, setDifficulty] = useState<Difficulty>('easy');
  const [gridSize, setGridSize] = useState<GridSize>('5x5');
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [selectedCell, setSelectedCell] = useState<[number, number] | null>(null);
  const [notesMode, setNotesMode] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [hint, setHint] = useState<Hint | null>(null);
  const [hintMode, setHintMode] = useState<HintMode>('logic');
  // "Why not?" needs two taps: pick the mode, then name the value
  // (ADR-0024). While armed, the keypad asks instead of entering.
  const [whyNotArmed, setWhyNotArmed] = useState(false);
  // Logic-hint techniques surfaced this game, keyed by Hint.type. Reset
  // per game; the Solved screen reads it for the per-solve breakdown.
  const [techniquesUsed, setTechniquesUsed] = useState<Record<string, number>>({});
  // Unaided correct moves that a basic technique justifies — keyed by
  // Hint.type, the self-applied tally for technique mastery (§3).
  const [selfAppliedMoves, setSelfAppliedMoves] = useState<Record<string, number>>({});
  // Cells the hint engine has surfaced this game; a later fill in one
  // is assisted, never self-applied. A ref — touched only in callbacks.
  const hintedCells = useRef<Set<string>>(new Set());
  // Distinct cells the player has tapped Validate on while wrong — the
  // depth score's QUALITY term reads this (ADR-0018). A cell counted
  // once per puzzle even if validated again after a correction.
  const validatedErrorCells = useRef<Set<string>>(new Set());
  // Undo / redo — full move history, no cap. `past` holds states before
  // the current one; `future` holds states undone away from.
  const [past, setPast] = useState<GameState[]>([]);
  const [future, setFuture] = useState<GameState[]>([]);

  /** Apply a board-changing state, pushing the current one onto history. */
  const commit = useCallback(
    (next: GameState) => {
      setPast((p) => (gameState ? [...p, gameState] : p));
      setGameState(next);
      setFuture([]);
    },
    [gameState],
  );

  const startNewGame = useCallback((diff: Difficulty, size?: GridSize, seed?: number) => {
    const actualSize = size ?? gridSize;
    setIsGenerating(true);
    setDifficulty(diff);
    if (size) setGridSize(size);
    setSelectedCell(null);
    setNotesMode(false);
    setHint(null);
    setTechniquesUsed({});
    setSelfAppliedMoves({});
    hintedCells.current = new Set();
    validatedErrorCells.current = new Set();

    setTimeout(() => {
      const [rows, cols] = gridSizeDimensions(actualSize);
      const puzzle = generatePuzzle(rows, cols, diff, seed);
      setGameState(createGameState(puzzle));
      setPast([]);
      setFuture([]);
      setIsGenerating(false);
    }, 50);
  }, [gridSize]);

  const loadEncodedState = useCallback((encoded: string) => {
    const decoded = decodeState(encoded);
    if (!decoded) return false;

    const { puzzle, grid, difficulty: diff, gridSize: size } = decoded;
    setDifficulty(diff);
    setGridSize(size);

    const state = createGameState(puzzle, grid);
    setGameState(state);
    setPast([]);
    setFuture([]);
    return true;
  }, []);

  // Mount-only bootstrap. Listing initial / startNewGame as deps would
  // restart the game whenever the caller passes a new `initial` object,
  // which is the opposite of what this effect is for.
  // biome-ignore lint/correctness/useExhaustiveDependencies: mount-only, see above
  useEffect(() => {
    // Mount bootstrap, deferred to a macrotask so it doesn't call
    // setState synchronously within the effect (which would cascade an
    // extra render). A shared link arrives as `resumeEncodedState` like
    // any other saved game, read off the location by HomeTab; this hook
    // does not touch the URL. Otherwise generate a fresh Easy 5x5.
    const t = setTimeout(() => {
      if (!(initial?.resumeEncodedState && loadEncodedState(initial.resumeEncodedState))) {
        startNewGame(
          initial?.difficulty ?? 'easy',
          initial?.gridSize ?? '5x5',
          initial?.seed,
        );
      }
    }, 0);
    return () => clearTimeout(t);
  }, []);

  const handleCellClick = useCallback(
    (row: number, col: number) => {
      if (!gameState) return;
      setSelectedCell([row, col]);
      // An armed "Why not?" follows the selection, so the prompt names
      // the cell the next keypad tap will actually ask about.
      if (whyNotArmed) {
        setHint({
          row,
          col,
          value: 0,
          reason: `Tap the value you think can\u2019t go in ${columnLetter(col)}${row + 1}.`,
          type: 'why_not',
        });
      }
    },
    [gameState, whyNotArmed]
  );

  const handleNumberInput = useCallback(
    (num: number) => {
      if (!gameState || !selectedCell) return;
      const [r, c] = selectedCell;
      // An armed "Why not?" turns the next tap into a question about
      // that value, so nothing is entered on the board.
      if (whyNotArmed) {
        setWhyNotArmed(false);
        setHint(explainWhyNot(gameState.grid, gameState.puzzle.layout, r, c, num));
        return;
      }
      if (gameState.isClue[r][c]) return;
      setHint(null);

      const newGrid = gameState.grid.map((row) => [...row]);
      const newNotes = gameState.notes.map((row) => row.map((s) => new Set(s)));

      if (notesMode) {
        if (newNotes[r][c].has(num)) {
          newNotes[r][c].delete(num);
        } else {
          newNotes[r][c].add(num);
        }
        newGrid[r][c] = 0;
      } else {
        const wasEmpty = gameState.grid[r][c] === 0;
        newGrid[r][c] = newGrid[r][c] === num ? 0 : num;
        newNotes[r][c].clear();
        // Self-applied: an unaided, correct fill of a previously empty
        // cell that a naked / hidden single justifies (progression.md §3).
        if (
          wasEmpty &&
          newGrid[r][c] === num &&
          num === gameState.puzzle.solution[r][c] &&
          !hintedCells.current.has(posKey(r, c))
        ) {
          const tech = classifyMove(
            gameState.grid,
            gameState.puzzle.layout,
            r,
            c,
            num,
          );
          if (tech) {
            setSelfAppliedMoves((prev) => ({
              ...prev,
              [tech]: (prev[tech] ?? 0) + 1,
            }));
          }
        }
      }

      const newErrors = findErrors(newGrid, gameState.puzzle.layout, gameState.puzzle.solution, gameState.isClue);
      const solved = isSolved(newGrid, gameState.puzzle.layout, newErrors);

      commit({ ...gameState, grid: newGrid, notes: newNotes, errors: newErrors, isSolved: solved });
    },
    [gameState, selectedCell, notesMode, commit, whyNotArmed]
  );

  const clearHint = useCallback(() => {
    setHint(null);
    setWhyNotArmed(false);
  }, []);

  /** The value the open hint settles and the cell it belongs in, or null
   *  when the hint proves no move, or its cell is already filled. */
  const placeable =
    gameState &&
    hint &&
    hint.value > 0 &&
    DEDUCTIVE_HINTS.has(hint.type) &&
    gameState.grid[hint.row][hint.col] === 0
      ? { row: hint.row, col: hint.col, value: hint.value }
      : null;

  /** Play the move the open hint has argued for. The cell was marked as
   *  hinted when the hint opened, so this never counts as self-applied. */
  const placeHint = useCallback(() => {
    if (!gameState || !placeable) return;
    const { row, col, value } = placeable;
    const newGrid = gameState.grid.map((r) => [...r]);
    const newNotes = gameState.notes.map((r) => r.map((s) => new Set(s)));
    newGrid[row][col] = value;
    newNotes[row][col].clear();
    const newErrors = findErrors(newGrid, gameState.puzzle.layout, gameState.puzzle.solution, gameState.isClue);
    const solved = isSolved(newGrid, gameState.puzzle.layout, newErrors);
    clearHint();
    setSelectedCell([row, col]);
    commit({ ...gameState, grid: newGrid, notes: newNotes, errors: newErrors, isSolved: solved });
  }, [gameState, placeable, clearHint, commit]);

  const handleClear = useCallback(() => {
    if (!gameState || !selectedCell) return;
    const [r, c] = selectedCell;
    if (gameState.isClue[r][c]) return;

    const newGrid = gameState.grid.map((row) => [...row]);
    const newNotes = gameState.notes.map((row) => row.map((s) => new Set(s)));
    newGrid[r][c] = 0;
    newNotes[r][c].clear();
    const newErrors = findErrors(newGrid, gameState.puzzle.layout, gameState.puzzle.solution, gameState.isClue);

    commit({ ...gameState, grid: newGrid, notes: newNotes, errors: newErrors, isSolved: false });
    // The hint argued from a board that is gone.
    clearHint();
  }, [gameState, selectedCell, clearHint, commit]);

  /** True when any player-entered value or note is on the board — the
   *  Clear-puzzle action has something to clear. */
  const hasPlayerProgress = useCallback(() => {
    if (!gameState) return false;
    const { rows, cols } = gameState.puzzle.layout;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (gameState.isClue[r][c]) continue;
        if (gameState.grid[r][c] !== 0) return true;
        if (gameState.notes[r][c].size > 0) return true;
      }
    }
    return false;
  }, [gameState]);

  /** Wipe every non-clue cell and all notes. Undoable. */
  const clearAll = useCallback(() => {
    if (!gameState) return;
    const { rows, cols } = gameState.puzzle.layout;
    const newGrid = gameState.grid.map((row, r) =>
      row.map((v, c) => (gameState.isClue[r][c] ? v : 0)),
    );
    const newNotes = Array.from({ length: rows }, () =>
      Array.from({ length: cols }, () => new Set<number>()),
    );
    const newErrors = findErrors(
      newGrid,
      gameState.puzzle.layout,
      gameState.puzzle.solution,
      gameState.isClue,
    );
    commit({ ...gameState, grid: newGrid, notes: newNotes, errors: newErrors, isSolved: false });
    // The hint argued from a board that is gone.
    clearHint();
  }, [gameState, clearHint, commit]);

  /** Clear every cell currently flagged as an error (wrong entries). */
  const removeErrors = useCallback(() => {
    if (!gameState) return;
    const { rows, cols } = gameState.puzzle.layout;
    const newGrid = gameState.grid.map((row) => [...row]);
    const newNotes = gameState.notes.map((row) => row.map((s) => new Set(s)));
    let removed = false;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (
          gameState.errors[r][c] &&
          !gameState.isClue[r][c] &&
          newGrid[r][c] !== 0 &&
          newGrid[r][c] !== gameState.puzzle.solution[r][c]
        ) {
          newGrid[r][c] = 0;
          newNotes[r][c].clear();
          removed = true;
        }
      }
    }
    if (!removed) return;
    const newErrors = findErrors(newGrid, gameState.puzzle.layout, gameState.puzzle.solution, gameState.isClue);
    commit({ ...gameState, grid: newGrid, notes: newNotes, errors: newErrors, isSolved: false });
    // The hint argued from a board that is gone.
    clearHint();
  }, [gameState, clearHint, commit]);

  /** Step back one move. */
  const undo = useCallback(() => {
    if (past.length === 0 || !gameState) return;
    const prevState = past[past.length - 1];
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [gameState, ...f]);
    setGameState(prevState);
    setHint(null);
  }, [past, gameState]);

  /** Step forward one undone move. */
  const redo = useCallback(() => {
    if (future.length === 0 || !gameState) return;
    const nextState = future[0];
    setFuture((f) => f.slice(1));
    setPast((p) => [...p, gameState]);
    setGameState(nextState);
    setHint(null);
  }, [future, gameState]);

  const handleHint = useCallback((mode?: HintMode) => {
    if (!gameState) return;
    const activeMode = mode ?? hintMode;

    if (activeMode === 'logic') {
      const h = findHint(gameState.grid, gameState.puzzle.layout);
      if (h) {
        // Contradiction-chain hints are premium (soft-launch plan §3) —
        // a free player here hits the primary paywall trigger.
        if (
          h.type === 'contradiction' &&
          gate &&
          !gate.contradictionHintsAllowed
        ) {
          gate.onContradictionBlocked();
          return;
        }
        setHint(h);
        setSelectedCell([h.row, h.col]);
        setTechniquesUsed((prev) => ({ ...prev, [h.type]: (prev[h.type] ?? 0) + 1 }));
        hintedCells.current.add(posKey(h.row, h.col));
      } else {
        // No logic deduction found — fall back to revealing a cell
        const { rows, cols } = gameState.puzzle.layout;
        let targetR = -1;
        let targetC = -1;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            if (gameState.grid[r][c] === 0 && !gameState.isClue[r][c]) {
              targetR = r;
              targetC = c;
              break;
            }
          }
          if (targetR !== -1) break;
        }
        if (targetR === -1) {
          setHint({ row: -1, col: -1, value: 0, reason: 'No empty cells remaining.', type: 'reveal' });
        } else {
          const val = gameState.puzzle.solution[targetR][targetC];
          setHint({ row: targetR, col: targetC, value: val, reason: `No simple logic deduction found — revealing this cell. The answer is ${val}.`, type: 'reveal' });
          setSelectedCell([targetR, targetC]);
          hintedCells.current.add(posKey(targetR, targetC));
          const newGrid = gameState.grid.map((row) => [...row]);
          const newNotes = gameState.notes.map((row) => row.map((s) => new Set(s)));
          newGrid[targetR][targetC] = val;
          newNotes[targetR][targetC].clear();
          const newErrors = findErrors(newGrid, gameState.puzzle.layout, gameState.puzzle.solution, gameState.isClue);
          const solved = isSolved(newGrid, gameState.puzzle.layout);
          commit({ ...gameState, grid: newGrid, notes: newNotes, errors: newErrors, isSolved: solved });
        }
      }
    } else if (activeMode === 'candidates') {
      if (!selectedCell) {
        setHint({ row: -1, col: -1, value: 0, reason: 'Select a cell first to see its candidates.', type: 'candidates' });
        return;
      }
      const [r, c] = selectedCell;
      const h = findCandidatesHint(gameState.grid, gameState.puzzle.layout, r, c);
      setHint(h);
      hintedCells.current.add(posKey(r, c));
    } else if (activeMode === 'reveal') {
      if (!selectedCell) {
        setHint({ row: -1, col: -1, value: 0, reason: 'Select a cell first to reveal its answer.', type: 'reveal' });
        return;
      }
      const [r, c] = selectedCell;
      const h = findRevealHint(gameState.puzzle.solution, gameState.grid, r, c);
      setHint(h);
      hintedCells.current.add(posKey(r, c));
      if (h.value && gameState.grid[r][c] !== h.value && !gameState.isClue[r][c]) {
        const newGrid = gameState.grid.map((row) => [...row]);
        const newNotes = gameState.notes.map((row) => row.map((s) => new Set(s)));
        newGrid[r][c] = h.value;
        newNotes[r][c].clear();
        const newErrors = findErrors(newGrid, gameState.puzzle.layout, gameState.puzzle.solution, gameState.isClue);
        const solved = isSolved(newGrid, gameState.puzzle.layout);
        commit({ ...gameState, grid: newGrid, notes: newNotes, errors: newErrors, isSolved: solved });
      }
    } else if (activeMode === 'why_not') {
      if (!selectedCell) {
        setHint({ row: -1, col: -1, value: 0, reason: 'Select a cell first, then tap the value you are asking about.', type: 'why_not' });
        return;
      }
      const [r, c] = selectedCell;
      setWhyNotArmed(true);
      setHint({
        row: r,
        col: c,
        value: 0,
        reason: `Tap the value you think can\u2019t go in ${columnLetter(c)}${r + 1}.`,
        type: 'why_not',
      });
    } else if (activeMode === 'check') {
      const h = findCheckHint(gameState.grid, gameState.puzzle.layout, gameState.puzzle.solution, gameState.isClue);
      setHint(h);
    }
  }, [gameState, selectedCell, hintMode, commit, gate]);


  const toggleNotes = useCallback(() => {
    setNotesMode((prev) => !prev);
  }, []);

  const getShareUrl = useCallback(() => {
    if (!gameState) return null;
    const encoded = encodeState(gameState.puzzle, gameState.grid, difficulty);
    return `${window.location.origin}${window.location.pathname}#${encoded}`;
  }, [gameState, difficulty]);

  /** Snapshot of the cells the hint engine surfaced this game — read by
   *  the Solved screen to colour the shareable solve artifact. */
  const getHintedCells = useCallback(() => new Set(hintedCells.current), []);

  /** Record that the player tapped Validate — each currently-wrong cell
   *  becomes a distinct error against this solve's QUALITY (ADR-0018).
   *  A cell already counted this solve is not double-counted. */
  const recordValidation = useCallback(() => {
    if (!gameState) return;
    const { errors } = gameState;
    for (let r = 0; r < errors.length; r++) {
      for (let c = 0; c < errors[r].length; c++) {
        if (
          errors[r][c] &&
          !gameState.isClue[r][c] &&
          gameState.grid[r][c] !== 0 &&
          gameState.grid[r][c] !== gameState.puzzle.solution[r][c]
        ) {
          validatedErrorCells.current.add(posKey(r, c));
        }
      }
    }
  }, [gameState]);

  /** How many distinct wrong cells the player has tapped Validate on
   *  this solve — passed into recordSolve at completion. */
  const getErrorsValidated = useCallback(
    () => validatedErrorCells.current.size,
    [],
  );

  return {
    gameState,
    difficulty,
    gridSize,
    selectedCell,
    notesMode,
    isGenerating,
    hint,
    hintMode,
    whyNotArmed,
    techniquesUsed,
    selfAppliedMoves,
    canUndo: past.length > 0,
    canRedo: future.length > 0,
    startNewGame,
    handleCellClick,
    handleNumberInput,
    handleClear,
    hasPlayerProgress,
    clearAll,
    removeErrors,
    handleHint,
    clearHint,
    placeable,
    placeHint,
    setHintMode,
    toggleNotes,
    getShareUrl,
    getHintedCells,
    recordValidation,
    getErrorsValidated,
    undo,
    redo,
  };
}
