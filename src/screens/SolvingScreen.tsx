import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BOARD_GUTTER, Board } from '../components/Board';
import type { CellOverlay } from '../components/Board';
import { Keypad } from '../components/Keypad';
import { HintCard } from '../components/HintCard';
import type { HintCardStep } from '../components/HintCard';
import { HintMenu } from '../components/HintMenu';
import { PauseSheet } from '../components/PauseSheet';
import { AbandonAlert } from '../components/AbandonAlert';
import { ClearPuzzleAlert } from '../components/ClearPuzzleAlert';
import { SolvedScreen } from './SolvedScreen';
import { useGame } from '../hooks/useGame';
import { analytics } from '../lib/analytics';
import { useProfile } from '../lib/profileContext';
import { usePaywall } from '../lib/paywallContext';
import { isPremium, isDeveloper } from '../lib/profile';
import { useEffectiveDeveloper } from '../lib/devViewContext';
import {
  removeUnresolvedPuzzle,
  upsertUnresolvedPuzzle,
} from '../lib/unresolvedPuzzles';
import { columnLetter } from '../engine/hints';
import { posKey } from '../engine/types';
import type { Difficulty, GridSize } from '../engine/types';
import type { HintChainEntry, HintNotes, HintStepCell } from '../engine/hints';
import type { CellHighlight } from '../components/Cell';

/** How a step's cell roles paint on the board (ADR-0023). The ring
 *  colours are the chain's own semantic tokens, so both walkthroughs
 *  read the same way: green for the cell in question, blue for the
 *  cells that force it, amber for the filled cells in the way. */
const STEP_HIGHLIGHT: Record<HintStepCell['role'], CellHighlight> = {
  target: 'conclusion',
  support: 'deduction',
  blocker: 'assumption',
  conflict: 'contradiction',
};

/** Hint-chain role → its reserved colour token, for the card's step track. */
const CHAIN_ACCENT: Record<HintChainEntry['role'], string> = {
  target: 'var(--cell-assumption)',
  assumption: 'var(--cell-assumption)',
  deduction: 'var(--cell-deduction)',
  contradiction: 'var(--cell-contradiction)',
  conclusion: 'var(--cell-conclusion)',
  info: 'var(--cell-conclusion)',
};

const TECHNIQUE_LABEL: Record<string, string> = {
  naked_single: 'Naked single',
  hidden_single: 'Hidden single',
  domination: 'Forced move',
  pair_elimination: 'Pair elimination',
  contradiction: 'Contradiction chain',
  reveal: 'Revealed cell',
  candidates: 'Candidates',
  check: 'Error check',
  why_not: 'Why not?',
};

const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
  expert: 'Expert',
};

interface SolvingScreenProps {
  puzzleId: string;
  initialDifficulty: Difficulty;
  initialGridSize: GridSize;
  /** Deterministic seed — set when this is the daily puzzle. */
  seed?: number;
  /** Encoded unfinished game state, used by Home's Resume surface. */
  resumeEncodedState?: string;
  /** Timer carry-over when resuming an unfinished game. */
  initialElapsedSeconds?: number;
  /** Whether this session is the daily puzzle (recorded on the solve). */
  isDaily?: boolean;
  onExit: () => void;
}

/**
 * The Solving screen — v1 Phase 1, backlog item 7. iOS-native chrome
 * around the engine: nav bar, the board, a slot that holds the keypad or
 * the hint card (ADR-0030), a Notes/Hint/Clear toolbar, and the pause +
 * abandon overlays. Game logic stays in
 * useGame(); this screen is presentation + the solve timer.
 */
export function SolvingScreen({
  puzzleId,
  initialDifficulty,
  initialGridSize,
  seed,
  resumeEncodedState,
  initialElapsedSeconds = 0,
  isDaily = false,
  onExit,
}: SolvingScreenProps) {
  const { profile } = useProfile();
  // The View-as-guest toggle (ADR-0017) flips this off without losing
  // the underlying developer role, so the dev can preview the player
  // surface without signing out.
  const developer = useEffectiveDeveloper(isDeveloper(profile));
  const { openPaywall } = usePaywall();
  // Contradiction-chain hints are premium — gate them at the hint engine.
  const hintGate = useMemo(
    () => ({
      contradictionHintsAllowed: isPremium(profile),
      onContradictionBlocked: () => openPaywall('contradiction_hint'),
    }),
    [profile, openPaywall],
  );

  const {
    gameState,
    difficulty,
    gridSize,
    selectedCell,
    hint,
    notesMode,
    isGenerating,
    techniquesUsed,
    selfAppliedMoves,
    canUndo,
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
    toggleNotes,
    getShareUrl,
    getHintedCells,
    recordValidation,
    getErrorsValidated,
    undo,
    redo,
  } = useGame(
    {
      difficulty: initialDifficulty,
      gridSize: initialGridSize,
      seed,
      resumeEncodedState,
    },
    hintGate,
  );

  const [chainStepIndex, setChainStepIndex] = useState(0);
  const [linkCopied, setLinkCopied] = useState(false);
  const chain = hint?.chain ?? null;
  const chainLength = chain?.length ?? 0;
  // A pair-elimination hint walks through candidate-note steps
  // (ADR-0015); one step index drives it and the contradiction chain.
  const noteSteps = hint?.notes?.kind === 'steps' ? hint.notes : null;
  const stepCount = chainLength || noteSteps?.steps.length || 0;

  // Reset the stepper when a new hint arrives (adjust-during-render).
  const [hintForStepper, setHintForStepper] = useState(hint);
  if (hint !== hintForStepper) {
    setHintForStepper(hint);
    setChainStepIndex(0);
  }

  const clampStep = useCallback(
    (i: number) => Math.max(0, Math.min(i, stepCount - 1)),
    [stepCount],
  );
  const handleChainStep = useCallback(
    (delta: number) => setChainStepIndex((p) => clampStep(p + delta)),
    [clampStep],
  );
  const jumpToStep = useCallback(
    (i: number) => setChainStepIndex(clampStep(i)),
    [clampStep],
  );

  const cardSteps = useMemo((): HintCardStep[] => {
    if (!hint) return [];
    if (hint.chain && hint.chain.length > 0) {
      return hint.chain.map((e) => ({ text: e.text, accent: CHAIN_ACCENT[e.role] }));
    }
    if (hint.notes?.kind === 'steps') {
      return hint.notes.steps.map((s) => ({ text: s.reason }));
    }
    return [{ text: hint.reason }];
  }, [hint]);
  // A hint with something to walk through, or a move to place, takes the
  // keypad's slot. A short message leaves the keypad up, because the next
  // thing the player does is type: an armed "Why not?" is answered on it.
  const hintTakesKeypad = stepCount > 0 || placeable !== null;

  // On a phone too short for the whole screen, opening a card brings its
  // controls clear of the tab bar. Where it already fits nothing moves.
  const slotRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (hint) slotRef.current?.scrollIntoView({ block: 'nearest' });
  }, [hint]);

  const cellOverlays = useMemo((): Map<string, CellOverlay> | null => {
    // A stepped elimination dims the board down to the cells the
    // argument has reached (ADR-0023). Only the step being read wears
    // its role fills; the cells of the steps before it keep their notes
    // and go back to their cage, so the player can see what the
    // walkthrough has settled so far instead of re-deriving it from a
    // board that forgets each step as it leaves it
    // (amended 2026-12-10).
    if (noteSteps) {
      const upto = Math.min(chainStepIndex, noteSteps.steps.length - 1);
      if (upto < 0) return null;
      const overlays = new Map<string, CellOverlay>();
      for (let i = 0; i <= upto; i++) {
        const current = i === upto;
        for (const {
          row,
          col,
          role,
          ghost,
          candidates,
          crossedCandidates,
        } of noteSteps.steps[i].cells) {
          const key = posKey(row, col);
          const prev = overlays.get(key);
          // A cell can carry notes in more than one step. It keeps every
          // candidate it has been shown with, and strikes the ones that
          // have gone since, whether a step struck them in so many words
          // or a later step simply no longer lists them.
          const present = new Set([
            ...(prev?.candidates ?? []),
            ...(candidates ?? []),
          ]);
          const crossed = new Set([
            ...(prev?.crossedCandidates ?? []),
            ...(crossedCandidates ?? []),
          ]);
          if (candidates) {
            for (const v of present) if (!candidates.includes(v)) crossed.add(v);
          }
          overlays.set(key, {
            highlight: current ? STEP_HIGHLIGHT[role] : null,
            ghostValue: ghost ?? prev?.ghostValue ?? 0,
            candidates: present.size > 0 ? [...present].sort((a, b) => a - b) : null,
            crossedCandidates: crossed.size > 0 ? [...crossed].sort((a, b) => a - b) : null,
          });
        }
      }
      return overlays.size > 0 ? overlays : null;
    }
    if (!chain || chainLength === 0) return null;
    const overlays = new Map<string, CellOverlay>();
    for (let i = 0; i <= chainStepIndex; i++) {
      const entry = chain[i];
      const key = posKey(entry.row, entry.col);
      const highlight =
        i === chainStepIndex
          ? entry.role === 'info'
            ? 'conclusion'
            : entry.role === 'target'
              ? 'assumption'
              : entry.role
          : null;
      const prev = overlays.get(key);
      overlays.set(key, {
        highlight: highlight ?? prev?.highlight ?? null,
        ghostValue:
          entry.value > 0 && entry.role !== 'target'
            ? entry.value
            : (prev?.ghostValue ?? 0),
      });
    }
    return overlays;
  }, [chain, chainStepIndex, chainLength, noteSteps]);

  // The candidate-note frame for the hint's target cell (ADR-0015).
  // A stepped pair-elimination hint accumulates crossings up to the
  // current step; the answer turns green on the last step.
  const hintNotes = useMemo((): HintNotes | null => {
    const n = hint?.notes;
    if (!n) return null;
    if (n.kind !== 'steps') return n;
    const crossed: number[] = [];
    for (let i = 0; i <= chainStepIndex && i < n.steps.length; i++) {
      crossed.push(...n.steps[i].crossed);
    }
    return {
      kind: 'grid',
      cageSize: n.cageSize,
      crossed,
      survivor: chainStepIndex >= n.steps.length - 1 ? n.survivor : undefined,
    };
  }, [hint, chainStepIndex]);

  const maxNumber = gameState
    ? Math.max(...gameState.puzzle.layout.groups.map((g) => g.cells.length))
    : 5;

  const solved = gameState?.isSolved ?? false;
  const [paused, setPaused] = useState(false);
  const [abandonOpen, setAbandonOpen] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const [hintMenuOpen, setHintMenuOpen] = useState(false);
  const [elapsed, setElapsed] = useState(initialElapsedSeconds);

  // Validation is explicit — wrong entries surface in red only for a
  // few seconds after the player taps Validate, never live.
  const [showErrors, setShowErrors] = useState(false);
  const [validateNonce, setValidateNonce] = useState(0);
  // Validate success feedback (I3): green flash when no errors found.
  const [validateOk, setValidateOk] = useState(false);
  const [validateFade, setValidateFade] = useState(false);
  // Track whether the last validate tap found errors (set synchronously
  // in the callback so the effect only schedules timers).
  const [validateHadErrors, setValidateHadErrors] = useState(false);
  const cellsLeft = gameState
    ? gameState.grid.flat().filter((v) => v === 0).length
    : 0;
  const boardFilled = gameState !== null && cellsLeft === 0;
  const validate = useCallback(() => {
    const errorsNow = gameState
      ? gameState.errors.some((row) => row.some(Boolean))
      : false;
    setValidateHadErrors(errorsNow);
    setShowErrors(true);
    if (!errorsNow) {
      setValidateOk(true);
      setValidateFade(false);
    } else {
      // Record each currently-wrong cell against the solve's quality
      // score (ADR-0018). Deduplicated per cell across the solve.
      recordValidation();
    }
    setValidateNonce((n) => n + 1);
  }, [gameState, recordValidation]);
  const hasErrors = gameState
    ? gameState.errors.some((row) => row.some(Boolean))
    : false;

  useEffect(() => {
    if (!boardFilled || !hasErrors || showErrors) return;
    const id = window.setTimeout(() => {
      setValidateHadErrors(true);
      setValidateOk(false);
      setValidateFade(false);
      setShowErrors(true);
      recordValidation();
      setValidateNonce((n) => n + 1);
    }, 0);
    return () => clearTimeout(id);
  }, [boardFilled, hasErrors, recordValidation, showErrors]);

  useEffect(() => {
    if (validateNonce === 0) return;
    if (!validateHadErrors) {
      // No errors — run the green flash → fade-back sequence, then
      // drop `showErrors` so the class doesn't fall through to
      // `is-active` (which would leave the button in the darker
      // surface-active state instead of the default).
      const t1 = window.setTimeout(() => {
        setValidateFade(true);
        setValidateOk(false);
      }, 800);
      const t2 = window.setTimeout(() => {
        setValidateFade(false);
        setShowErrors(false);
      }, 2800);
      return () => { clearTimeout(t1); clearTimeout(t2); };
    }
    if (boardFilled) return;
    const id = window.setTimeout(() => setShowErrors(false), 6000);
    return () => clearTimeout(id);
  }, [boardFilled, validateNonce, validateHadErrors]);

  // True while Validate is surfacing real mistakes — the toolbar's
  // Validate control becomes "Remove" so the player can clear them.
  const showingErrors = showErrors && hasErrors;
  const handleRemoveErrors = useCallback(() => {
    removeErrors();
    setShowErrors(false);
  }, [removeErrors]);

  // Solve timer — runs while a puzzle is live, unsolved, and not paused.
  useEffect(() => {
    if (!gameState || solved || paused || abandonOpen || clearOpen) return;
    const id = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(id);
  }, [gameState, solved, paused, abandonOpen, clearOpen]);

  useEffect(() => {
    if (!gameState) return;
    if (solved) {
      removeUnresolvedPuzzle(puzzleId);
      return;
    }
    upsertUnresolvedPuzzle({
      id: puzzleId,
      gameState,
      difficulty,
      gridSize,
      isDailyPuzzle: isDaily,
      elapsedSeconds: elapsed,
    });
  }, [difficulty, elapsed, gameState, gridSize, isDaily, puzzleId, solved]);

  // Keyboard play — number entry, delete, notes, hint, arrow navigation.
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (!gameState || paused || abandonOpen || clearOpen || solved) return;

      if ((e.metaKey || e.ctrlKey) && (e.key === 'z' || e.key === 'Z')) {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }

      if (!selectedCell) return;

      const num = parseInt(e.key, 10);
      if (num >= 1 && num <= maxNumber) {
        handleNumberInput(num);
        return;
      }
      if (e.key === 'Backspace' || e.key === 'Delete') {
        handleClear();
        return;
      }
      if (e.key === 'n' || e.key === 'N') {
        toggleNotes();
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        handleHint();
        return;
      }

      const [r, c] = selectedCell;
      const { rows, cols } = gameState.puzzle.layout;
      let newR = r;
      let newC = c;
      if (e.key === 'ArrowUp') newR = Math.max(0, r - 1);
      else if (e.key === 'ArrowDown') newR = Math.min(rows - 1, r + 1);
      else if (e.key === 'ArrowLeft') newC = Math.max(0, c - 1);
      else if (e.key === 'ArrowRight') newC = Math.min(cols - 1, c + 1);
      if (newR !== r || newC !== c) {
        e.preventDefault();
        handleCellClick(newR, newC);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    gameState,
    selectedCell,
    maxNumber,
    paused,
    abandonOpen,
    clearOpen,
    solved,
    handleNumberInput,
    handleClear,
    toggleNotes,
    handleHint,
    handleCellClick,
    undo,
    redo,
  ]);

  const playing = gameState !== null && !isGenerating && !solved;

  const timeStr = `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, '0')}`;
  // The puzzle in play, not the one this screen was mounted for. A share
  // link replaces both while the screen stays up, so reading the props
  // here made an 8×8 Expert board announce itself as the daily 5×5 it
  // was opened from, and filed its result under that grade. The props
  // are the fallback only while the first puzzle is still generating,
  // before `useGame` holds anything (I13).
  const shownDifficulty = gameState ? difficulty : initialDifficulty;
  const shownGridSize = gameState ? gridSize : initialGridSize;
  const title = `${DIFFICULTY_LABEL[shownDifficulty]} · ${shownGridSize === '5x5' ? '5×5' : '8×8'}`;

  const navIconBtn: React.CSSProperties = {
    width: 40,
    height: 40,
    display: 'grid',
    placeItems: 'center',
    cursor: 'pointer',
    color: 'var(--brand-600)',
  };

  return (
    <div className={`flex flex-col${playing ? ' solve-screen' : ''}`}>
      {/* nav bar — the timer sits under the title, so the board starts
          high enough to leave a hint card room below it */}
      <div className="relative flex h-11 shrink-0 items-center justify-between px-1">
        <button type="button" onClick={onExit} aria-label="Back to Home" style={navIconBtn}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 18l-6-6 6-6" />
          </svg>
        </button>
        <div className="absolute left-1/2 flex -translate-x-1/2 flex-col items-center whitespace-nowrap">
          <span className="text-base leading-5 font-semibold" style={{ color: 'var(--text-primary)' }}>
            {title}
          </span>
          {playing && (
            <span
              className="text-xs"
              style={{
                color: 'var(--text-tertiary)',
                fontFamily: 'var(--font-mono)',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {timeStr} · {cellsLeft} left
            </span>
          )}
        </div>
        <div className="flex items-center">
          {/* Developer tool — copy a shareable link to this exact puzzle
              state, so a questionable hint can be reproduced (ADR-0014). */}
          {developer && playing && (
            <button
              type="button"
              onClick={async () => {
                const url = getShareUrl();
                if (!url) return;
                try {
                  await navigator.clipboard.writeText(url);
                  setLinkCopied(true);
                  setTimeout(() => setLinkCopied(false), 1600);
                } catch {
                  // clipboard blocked — nothing actionable here
                }
              }}
              aria-label="Copy puzzle link"
              className="cursor-pointer"
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '11px',
                padding: '3px 8px',
                borderRadius: 'var(--radius-chip)',
                border: '1px solid var(--border)',
                background: 'var(--surface-elevated)',
                color: linkCopied
                  ? 'var(--cell-conclusion)'
                  : 'var(--text-tertiary)',
              }}
            >
              {linkCopied ? 'Copied' : 'DEV'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setPaused(true)}
            aria-label="Pause"
            disabled={solved || isGenerating}
            style={{ ...navIconBtn, opacity: solved || isGenerating ? 0.3 : 1 }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <rect x="6" y="5" width="4" height="14" rx="1" />
              <rect x="14" y="5" width="4" height="14" rx="1" />
            </svg>
          </button>
        </div>
      </div>

      {isGenerating || !gameState ? (
        <div className="flex items-center justify-center" style={{ height: 320 }}>
          <p className="text-lg" style={{ color: 'var(--text-tertiary)' }}>
            Generating puzzle…
          </p>
        </div>
      ) : solved ? (
        <SolvedScreen
          gameState={gameState}
          elapsedSeconds={elapsed}
          difficulty={shownDifficulty}
          gridSize={shownGridSize}
          techniquesUsed={techniquesUsed}
          selfAppliedMoves={selfAppliedMoves}
          errorsValidated={getErrorsValidated()}
          isDaily={isDaily}
          getShareUrl={getShareUrl}
          getHintedCells={getHintedCells}
          onExit={onExit}
        />
      ) : (
        <div className="flex flex-1 flex-col items-center gap-3 px-4">
          {/* The coordinate letters come and go with the hint. Their room
              stays, so the board does not drop when one opens. */}
          <div className="w-full" style={{ paddingTop: hint ? 0 : BOARD_GUTTER }}>
            <Board
              gameState={gameState}
              selectedCell={selectedCell}
              hint={hint}
              cellOverlays={cellOverlays}
              onCellClick={handleCellClick}
              showErrors={showErrors}
              showCoordinates={hint !== null}
              hintNotes={hintNotes}
              interactive
            />
          </div>

          {/* the keypad's slot, which a hint card can take over */}
          <div
            ref={slotRef}
            className={`solve-slot${hint && hintTakesKeypad ? ' has-card' : ''}`}
          >
            {hint && (
              <HintCard
                badge={TECHNIQUE_LABEL[hint.type] ?? 'Hint'}
                steps={cardSteps}
                stepIndex={Math.min(chainStepIndex, cardSteps.length - 1)}
                onStep={handleChainStep}
                onJump={jumpToStep}
                onCellRef={handleCellClick}
                fillsSlot={hintTakesKeypad}
                place={
                  placeable && {
                    label: `Place ${placeable.value} in ${columnLetter(placeable.col)}${placeable.row + 1}`,
                    onPlace: placeHint,
                  }
                }
              />
            )}
            {!(hint && hintTakesKeypad) && (
              <Keypad maxNumber={maxNumber} onNumber={handleNumberInput} />
            )}
          </div>

          {/* toolbar — Notes / Hint / Check / Clear, then a round Undo */}
          <div className="flex w-full gap-2">
            <button
              type="button"
              onClick={toggleNotes}
              className={`solve-tool${notesMode ? ' is-active' : ''}`}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 1 1 3.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
              Notes
            </button>
            <button
              type="button"
              onClick={() => (hint ? clearHint() : setHintMenuOpen(true))}
              aria-label={hint ? 'Close hint' : undefined}
              className={`solve-tool${hint ? ' is-open' : ''}`}
            >
              {hint ? (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
              ) : (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><circle cx="12" cy="17" r=".5" /></svg>
              )}
              Hint
            </button>
            {showingErrors ? (
              <button
                type="button"
                onClick={handleRemoveErrors}
                className="solve-tool is-danger"
              >
                Remove
              </button>
            ) : (
              <button
                type="button"
                onClick={validate}
                className={`solve-tool${
                  validateOk ? ' is-valid' : validateFade ? ' is-valid-fade' : showErrors ? ' is-active' : ''
                }`}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" /></svg>
                Check
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (hasPlayerProgress()) setClearOpen(true);
              }}
              disabled={!hasPlayerProgress()}
              className="solve-tool"
              style={{ opacity: hasPlayerProgress() ? 1 : 0.5 }}
            >
              <svg width="16" height="16" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M216,207.833H130.344l34.729-34.73.017-.014.015-.017,56.553-56.553a24.03,24.03,0,0,0,0-33.941L176.403,37.323a24,24,0,0,0-33.941,0L85.903,93.882l-.01.01-.01.01L29.324,150.461a24,24,0,0,0,0,33.941l37.089,37.088a8,8,0,0,0,5.657,2.343H216a8,8,0,0,0,0-16ZM153.776,48.638a8,8,0,0,1,11.313,0l45.255,45.255a8.009,8.009,0,0,1,0,11.313l-50.911,50.911L102.865,99.549Z" /></svg>
              Clear
            </button>
            <button
              type="button"
              onClick={undo}
              disabled={!canUndo}
              aria-label="Undo"
              className="solve-undo"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path transform="rotate(90 12 12)" fillRule="evenodd" clipRule="evenodd" d="M15 3.75A5.25 5.25 0 0 0 9.75 9v10.19l4.72-4.72a.75.75 0 1 1 1.06 1.06l-6 6a.75.75 0 0 1-1.06 0l-6-6a.75.75 0 1 1 1.06-1.06l4.72 4.72V9a6.75 6.75 0 0 1 13.5 0v3a.75.75 0 0 1-1.5 0V9c0-2.9-2.35-5.25-5.25-5.25Z" />
              </svg>
            </button>
          </div>
        </div>
      )}

      <HintMenu
        open={hintMenuOpen}
        onClose={() => setHintMenuOpen(false)}
        onPick={(mode) => {
          analytics.hintUsed(mode);
          handleHint(mode);
        }}
      />
      <PauseSheet
        open={paused}
        onResume={() => setPaused(false)}
        onAbandon={() => {
          setPaused(false);
          setAbandonOpen(true);
        }}
      />
      <AbandonAlert
        open={abandonOpen}
        onAbandon={() => {
          removeUnresolvedPuzzle(puzzleId);
          onExit();
        }}
        onKeepSolving={() => setAbandonOpen(false)}
      />
      <ClearPuzzleAlert
        open={clearOpen}
        onClear={() => {
          clearAll();
          setClearOpen(false);
        }}
        onCancel={() => setClearOpen(false)}
      />
    </div>
  );
}
