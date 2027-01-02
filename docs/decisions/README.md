# Decisions (ADRs)

Architecture, product, and business decisions that shape this app. Each ADR captures *why* a decision was made so future-Jonas can tell whether the rationale still holds.

## Format

Lightweight MADR variant. Each ADR is a short markdown file:

```markdown
# ADR-NNNN: Title

**Date:** YYYY-MM-DD
**Status:** Accepted | Proposed | Superseded by ADR-XXXX
**Source:** path/to/spec.md (if the decision is restated from a longer doc)

## Context
Why this decision came up. 2–4 sentences.

## Decision
The decision itself. 1–3 sentences.

## Consequences
- Enables: …
- Precludes: …
- Implies: …
```

## Conventions

- **Numbering:** zero-padded, monotonic. Never reuse a number, even for superseded ADRs.
- **Status:** start as `Accepted` for things already decided; `Proposed` for things under discussion. When superseded, update the old ADR's status — don't delete it.
- **Source:** if the decision is documented in more depth elsewhere (e.g. `docs/market-research.md`, `specs/progression.md`), link to it instead of restating.
- **Scope:** ADRs are for decisions with consequences beyond a single PR. Routine implementation choices belong in commit messages or PR descriptions.

## Index

| # | Title | Status |
|---|-------|--------|
| [0001](ADR-0001-difficulty-progression-as-differentiator.md) | Difficulty progression as the primary differentiator | Accepted |
| [0002](ADR-0002-freemium-plus-subscription.md) | Freemium + subscription monetization | Accepted |
| [0003](ADR-0003-phased-launch-rollout.md) | Phased launch — NZ/CA → US/UK/AU → EU/JP → global | Accepted |
| [0004](ADR-0004-tier-0-viral-before-backend.md) | Tier-0 viral mechanics before any backend | Accepted |
| [0005](ADR-0005-open-design-for-ux-iteration.md) | Open Design is the UX iteration surface | Accepted |
| [0006](ADR-0006-app-name.md) | App name | Proposed |
| [0007](ADR-0007-free-premium-feature-split.md) | Free vs premium feature split | Proposed |
| [0008](ADR-0008-subscription-vs-one-time.md) | Subscription vs one-time unlock | Proposed |
| [0009](ADR-0009-multiplayer-scope-v1.md) | Multiplayer scope for v1 | Proposed |
| [0010](ADR-0010-daily-puzzle-design.md) | Daily puzzle system design | Proposed |
| [0011](ADR-0011-v1-scope-triage.md) | v1 scope — prototype triaged against the PRD | Accepted |
| [0012](ADR-0012-difficulty-is-player-choice.md) | Difficulty is player-choice — stage gating disabled | Accepted |
| [0013](ADR-0013-supabase-as-the-backend.md) | Supabase as the backend platform | Superseded by ADR-0020 |
| [0014](ADR-0014-developer-role-and-debug-panel.md) | Developer role and in-app debug panel | Accepted |
| [0015](ADR-0015-notes-as-hint-visual-language.md) | Candidate notes as the hint visual language | Superseded by ADR-0035 |
| [0016](ADR-0016-value-set-chip-for-constrained-regions.md) | Value-set chip for constrained regions | Superseded by ADR-0035 |
| [0017](ADR-0017-anonymous-by-default-auth.md) | Anonymous-by-default auth | Superseded by ADR-0020 |
| [0018](ADR-0018-legend-stage-and-mastery-depth.md) | Legend stage and mastery depth | Accepted |
| [0019](ADR-0019-legend-tiers-and-leaderboard.md) | Legend tiers and leaderboard | Accepted |
| [0020](ADR-0020-sync-off-supabase-cloudflare-worker.md) | Profile sync off Supabase to a Cloudflare Worker + KV | Accepted |
| [0021](ADR-0021-expert-is-deductive-not-search.md) | Every difficulty is deductive; Expert means advanced deduction, not search | Accepted |
| [0022](ADR-0022-legend-gate-drops-contradiction-chain.md) | Drop `contradiction-chain` from the Legend gate | Accepted |
| [0023](ADR-0023-hint-steps-dim-the-board.md) | A hint step dims the board | Accepted, drawing replaced by ADR-0035 |
| [0024](ADR-0024-why-not-answers-short-first.md) | "Why not?" answers short first | Accepted |
| [0025](ADR-0025-one-ring-geometry.md) | Every ring on the board is drawn the same way | Superseded by ADR-0026 |
| [0026](ADR-0026-ring-is-an-outline-measured-from-the-line.md) | A ring is the outline of its region, measured from the grid line | Superseded by ADR-0027 |
| [0027](ADR-0027-the-fill-says-it-no-rings.md) | The fill says it. The board draws no rings | Accepted, drawing replaced by ADR-0035 |
| [0028](ADR-0028-a-hint-shows-the-strikes-it-quotes.md) | A hint shows every strike it quotes | Accepted, drawing replaced by ADR-0035 |
| [0029](ADR-0029-role-fills-clear-the-cage-palette.md) | A role fill has to clear the cage palette by more than the cages clear each other | Superseded by ADR-0035 |
| [0030](ADR-0030-hint-card-takes-the-keypads-place.md) | The hint card takes the keypad's place | Superseded by ADR-0031 |
| [0031](ADR-0031-number-keys-stay-under-a-hint.md) | The number keys stay while a hint is open | Accepted |
| [0032](ADR-0032-side-keys-and-playing-hand.md) | A Side keys layout, for either hand | Accepted |
| [0033](ADR-0033-4x8-grid.md) | A 4×8 grid | Accepted |
| [0034](ADR-0034-6x12-grid.md) | A 6×12 grid | Accepted |
| [0035](ADR-0035-one-meaning-per-hint-colour.md) | While a hint is open, every colour on the board means one thing | Accepted |
