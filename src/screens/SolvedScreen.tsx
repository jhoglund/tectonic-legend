import { useEffect, useRef, useState } from 'react';
import { MasteryChip } from '../components/MasteryChip';
import {
  IconButton,
  PrimaryButton,
  SecondaryButton,
  SectionLabel,
  TonalCard,
} from '../components/MaterialSurfaces';
import type { GameState, Difficulty, GridSize } from '../engine/types';
import { gridSizeLabel } from '../lib/gameState';
import { useProfile } from '../lib/profileContext';
import { analytics } from '../lib/analytics';
import { buildShareText, shareGrid } from '../lib/shareArtifact';
import type { SolveTechniqueTally } from '../lib/profile';
import { TECHNIQUE_NAMES, type TechniqueName } from '../lib/progression';

const TECHNIQUE_LABEL: Record<string, string> = {
  naked_single: 'Naked single',
  hidden_single: 'Hidden single',
  domination: 'Forced move',
  pair_elimination: 'Pair elimination',
  contradiction: 'Contradiction chain',
  reveal: 'Revealed cell',
};

/** Hint.type → progression TechniqueName. 'reveal' is not a technique. */
const HINT_TO_TECHNIQUE: Record<string, TechniqueName> = {
  naked_single: 'naked-single',
  hidden_single: 'hidden-single',
  domination: 'forced-move',
  pair_elimination: 'pair-elimination',
  contradiction: 'contradiction-chain',
};

const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
  expert: 'Expert',
};

interface SolvedScreenProps {
  gameState: GameState;
  elapsedSeconds: number;
  difficulty: Difficulty;
  gridSize: GridSize;
  /** Logic-hint techniques surfaced this solve, keyed by Hint.type. */
  techniquesUsed: Record<string, number>;
  /** Unaided technique applications this solve, keyed by Hint.type. */
  selfAppliedMoves: Record<string, number>;
  /** Distinct wrong cells the player Validated this solve (ADR-0018). */
  errorsValidated: number;
  /** Whether this solve was the daily puzzle. */
  isDaily: boolean;
  getShareUrl: () => string | null;
  /** Snapshot of cells the hint engine surfaced — colours the artifact. */
  getHintedCells: () => Set<string>;
  onExit: () => void;
}

/**
 * The post-solve summary — solve time, the per-solve hint breakdown,
 * technique-mastery chips, and the shareable solve artifact (ADR-0004).
 * Cohort/percentile is deliberately absent (ADR-0011 — needs a backend).
 */
export function SolvedScreen({
  gameState,
  elapsedSeconds,
  difficulty,
  gridSize,
  techniquesUsed,
  selfAppliedMoves,
  errorsValidated,
  isDaily,
  getShareUrl,
  getHintedCells,
  onExit,
}: SolvedScreenProps) {
  const [copied, setCopied] = useState(false);
  const { profile, recordSolve } = useProfile();
  // One-time snapshot at mount — the game is over, so it is stable.
  const [hintedCells] = useState(getHintedCells);

  const timeStr = `${Math.floor(elapsedSeconds / 60)}:${String(elapsedSeconds % 60).padStart(2, '0')}`;
  const techniqueRows = Object.entries(techniquesUsed).filter(([, n]) => n > 0);
  const hintCount = Object.values(techniquesUsed).reduce((a, b) => a + b, 0);
  const recentComparable = profile.solveHistory
    .filter((s) => s.difficulty === difficulty && s.gridSize === gridSize)
    .slice(-7);
  const avgComparable =
    recentComparable.length > 0
      ? recentComparable.reduce((sum, s) => sum + s.timeMs, 0) / recentComparable.length
      : null;
  const maxTechniqueCount = Math.max(1, ...techniqueRows.map(([, n]) => n));
  const resultTitle =
    errorsValidated === 0
      ? hintCount === 0
        ? 'Clean solve'
        : 'Steady solve'
      : 'Solved';

  function formatMs(ms: number) {
    const seconds = Math.round(ms / 1000);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  }

  function comparisonLine() {
    if (avgComparable == null) return 'First recorded solve at this level.';
    const deltaSeconds = Math.round((elapsedSeconds * 1000 - avgComparable) / 1000);
    if (deltaSeconds === 0) return 'Right on your recent average.';
    const abs = Math.abs(deltaSeconds);
    const label = `${Math.floor(abs / 60)}:${String(abs % 60).padStart(2, '0')}`;
    return deltaSeconds < 0 ? `${label} faster than avg` : `${label} slower than avg`;
  }

  // Techniques the player has any history with — their mastery chips
  // reflect the profile *after* this solve has been recorded.
  const masteryTechniques = TECHNIQUE_NAMES.filter(
    (t) => profile.techniques[t].usedCount > 0,
  );

  // Record the finished solve into the profile exactly once. The ref
  // guard keeps it idempotent under StrictMode's double-invoke.
  const recorded = useRef(false);
  // Mount-once. The solve inputs are captured at the moment the puzzle was
  // finished and never change; the ref guard above keeps it idempotent under
  // StrictMode's double-invoke.
  // biome-ignore lint/correctness/useExhaustiveDependencies: mount-once, see above
  useEffect(() => {
    if (recorded.current) return;
    recorded.current = true;
    // Merge assisted (hint) and self-applied counts per technique:
    // used = assisted + selfApplied, selfApplied = the unaided subset.
    const types = new Set([
      ...Object.keys(techniquesUsed),
      ...Object.keys(selfAppliedMoves),
    ]);
    const techniques: SolveTechniqueTally[] = [...types]
      .map((type) => {
        const technique = HINT_TO_TECHNIQUE[type];
        if (!technique) return null;
        const self = selfAppliedMoves[type] ?? 0;
        const assisted = techniquesUsed[type] ?? 0;
        return { technique, used: assisted + self, selfApplied: self };
      })
      .filter((t): t is SolveTechniqueTally => t !== null);
    recordSolve({
      difficulty,
      gridSize,
      timeMs: elapsedSeconds * 1000,
      isDailyPuzzle: isDaily,
      techniques,
      errorsValidated,
    });

    const sum = (r: Record<string, number>) =>
      Object.values(r).reduce((a, b) => a + b, 0);
    analytics.puzzleSolved({
      difficulty,
      gridSize,
      timeMs: elapsedSeconds * 1000,
      hintCount: sum(techniquesUsed),
      selfAppliedCount: sum(selfAppliedMoves),
    });
  }, []);

  async function handleShare() {
    const text = buildShareText({
      gameState,
      difficulty,
      elapsedSeconds,
      hintCount,
      hintedCells,
      isDaily,
      url: getShareUrl(),
      solverStage: profile.stage,
    });
    analytics.puzzleShared(difficulty, gridSize);
    // Native share sheet on iOS; clipboard everywhere else.
    if (navigator.share) {
      try {
        await navigator.share({ text });
      } catch {
        // player dismissed the share sheet — nothing to do
      }
    } else {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }

  return (
    <div className="flex min-h-screen flex-col">
      <header
        style={{
          background: 'var(--brand-600)',
          color: 'var(--text-on-brand)',
          paddingTop: 'env(safe-area-inset-top)',
        }}
      >
        <div className="grid items-center px-1" style={{ gridTemplateColumns: '48px 1fr 48px', minHeight: 56 }}>
          <IconButton label="Close" onClick={onExit} inverse>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </IconButton>
          <p className="text-center text-sm font-medium">Solved</p>
          <IconButton label="Share" onClick={handleShare} inverse>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M16 6l-4-4-4 4M12 2v14" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </IconButton>
        </div>
        <div className="px-6 pb-8 pt-2">
          <p className="text-xs font-medium uppercase" style={{ letterSpacing: '0.06em', opacity: 0.8 }}>
            {DIFFICULTY_LABEL[difficulty]} · {gridSizeLabel(gridSize)}
          </p>
          <h1 className="mt-2 text-3xl font-semibold">{resultTitle}</h1>
          <p className="mt-1 text-sm" style={{ opacity: 0.86 }}>
            {hintCount === 0
              ? 'No hints used.'
              : `${hintCount} ${hintCount === 1 ? 'hint' : 'hints'} used.`}{' '}
            {comparisonLine()}
          </p>
        </div>
      </header>

      <main className="flex flex-1 flex-col gap-4 px-4 pb-6" style={{ marginTop: 'calc(var(--space-4) * -1)' }}>
        <TonalCard accent={false} className="grid grid-cols-3 gap-3" style={{ zIndex: 1 }}>
          {[
            ['Time', timeStr, avgComparable == null ? 'new' : `avg ${formatMs(avgComparable)}`],
            ['Hints', String(hintCount), hintCount === 0 ? 'clean' : 'assisted'],
            ['Errors', String(errorsValidated), errorsValidated === 0 ? 'none' : 'validated'],
          ].map(([label, value, sub]) => (
            <div key={label}>
              <p className="text-xs font-medium uppercase" style={{ color: 'var(--text-secondary)', letterSpacing: '0.04em' }}>
                {label}
              </p>
              <p
                className="mt-1 text-2xl font-medium"
                style={{
                  color: 'var(--text-primary)',
                  fontFamily: 'var(--font-mono)',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {value}
              </p>
              <p className="text-xs font-medium" style={{ color: label === 'Errors' && errorsValidated === 0 ? 'var(--success)' : 'var(--text-tertiary)' }}>
                {sub}
              </p>
            </div>
          ))}
        </TonalCard>

        <SectionLabel>Techniques used</SectionLabel>
        <TonalCard accent={false}>
          {techniqueRows.length === 0 ? (
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              No hints used. You solved this one yourself.
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              {techniqueRows.map(([type, count]) => (
                <div key={type} className="grid items-center gap-3" style={{ gridTemplateColumns: 'minmax(96px, 1.1fr) 1fr 32px' }}>
                  <span className="text-sm" style={{ color: 'var(--text-primary)' }}>
                    {TECHNIQUE_LABEL[type] ?? type}
                  </span>
                  <span
                    className="h-2 overflow-hidden rounded-full"
                    style={{ background: 'var(--brand-50)' }}
                  >
                    <span
                      className="block h-full rounded-full"
                      style={{
                        width: `${(count / maxTechniqueCount) * 100}%`,
                        background: 'var(--brand-600)',
                      }}
                    />
                  </span>
                  <span
                    className="text-right text-sm font-medium"
                    style={{ color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)' }}
                  >
                    {count}
                  </span>
                </div>
              ))}
            </div>
          )}
        </TonalCard>

      {/* technique mastery — recognition of where the player stands */}
      {masteryTechniques.length > 0 && (
        <>
          <SectionLabel>Mastery</SectionLabel>
          <TonalCard accent={false}>
          <div className="flex flex-col gap-3">
            {masteryTechniques.map((t) => (
              <MasteryChip
                key={t}
                mastery={profile.techniques[t]}
                solveHistory={profile.solveHistory}
              />
            ))}
          </div>
          </TonalCard>
        </>
      )}

      {/* shareable solve artifact — a spoiler-free brag (ADR-0004) */}
      <SectionLabel>Share</SectionLabel>
      <TonalCard accent={false}>
        <div className="flex flex-col items-center gap-3">
        <div
          style={{
            whiteSpace: 'pre',
            lineHeight: 1.05,
            fontSize: '1.5rem',
            textAlign: 'center',
          }}
        >
          {shareGrid(gameState, hintedCells)}
        </div>
        <SecondaryButton onClick={handleShare}>
          {copied ? 'Copied' : 'Share result'}
        </SecondaryButton>
        </div>
      </TonalCard>

      <div className="mt-auto grid grid-cols-2 gap-3 pt-2">
        <SecondaryButton onClick={handleShare}>Share</SecondaryButton>
        <PrimaryButton onClick={onExit}>Next puzzle</PrimaryButton>
      </div>
      </main>
    </div>
  );
}
