# Design tokens

> Canonical visual values. Source of truth for both `src/index.css` and any Open Design brief.

**Last updated:** 2026-08-23

When changing a token:
1. Update the value in `src/index.css` (both light and dark mode).
2. Update the value in this file.
3. Update any Open Design brief that references it.

No hardcoded hex colors in `src/`. No arbitrary pixel sizes. Semantic tokens over palette tokens (`hint-evidence`, not `bg-amber-400`).

---

## 1. Color — brand

The product feels like a cool, focused puzzle space — not a warm consumer app. The brand color is a calm blue-green that reads as "thinking", not "marketing".

| Token | Light | Dark |
|-------|-------|------|
| `brand-50` | `#ecfeff` | `#0e2a30` |
| `brand-100` | `#cffafe` | `#155057` |
| `brand-500` | `#06b6d4` | `#22d3ee` |
| `brand-600` | `#0891b2` ← primary brand | `#06b6d4` ← primary brand (dark) |
| `brand-700` | `#0e7490` | `#0e7490` |

## 2. Color — surfaces

| Token | Light | Dark |
|-------|-------|------|
| `surface` | `#fafafa` | `#0a0a0a` |
| `surface-elevated` | `#ffffff` | `#171717` |
| `surface-board` | `#ffffff` | `#0f1419` |
| `surface-cell` | `#ffffff` | `#1a1f24` |
| `surface-cell-clue` | `#f5f5f5` | `#262626` |
| `surface-cell-selected` | `#e0f7fa` | `#164e5b` |
| `border` | `#e5e5e5` | `#2a2a2a` |
| `surface-active` | `#e5e5e5` | `#2a2a2a` |
| `surface-pressed` | `#404040` | `#e5e5e5` |
| `surface-track` | `#d4d4d4` | `#050505` |

> `border-cage` is defined under §2a (the board palette) — it is an OKLCH neutral.
>
> `surface-active` / `surface-pressed` are the Solving-screen control states (variant-11 graduation): `surface-active` is the toggle-on tint for a toolbar button (e.g. Notes on); `surface-pressed` is the negative momentary press fill (dark in light mode, light in dark mode), paired with `text-on-pressed`.
>
> The Hint button is the exception to `surface-active`: while its card is open it fills with `brand-600`, because it is then the card's close button rather than a mode that is on ([ADR-0031](../docs/decisions/ADR-0031-number-keys-stay-under-a-hint.md)).
>
> `surface-track` is the recessed track behind a segmented control (the grid-size toggle in the New-puzzle sheet). Light: a clear darker gray so the white "elevated" active pill stands out. Dark: a notch darker than `surface`, so the active `surface-elevated` pill still reads as raised.

## 2a. Board & cage colors

Finalized 2026-05-15 from Open Design palette exploration. The board's cells are tinted by **cage** — each cage (cell group) gets one of five fills, graph-coloured so no two adjacent cages share a colour. Values are OKLCH; dark mode is derived by **lightness −60, chroma ×0.7**. Bound in [`src/index.css`](../src/index.css); board cells set them per-cell via the `.cage-1`…`.cage-5` classes.

### Cage fills

| Token | Light | Dark |
|-------|-------|------|
| `cage-1` | `oklch(96.5% 0.074 88)` | `oklch(36.5% 0.052 88)` |
| `cage-2` | `oklch(92% 0.036 0)` | `oklch(32% 0.025 0)` |
| `cage-3` | `oklch(88% 0.038 256)` | `oklch(28% 0.027 256)` |
| `cage-4` | `oklch(88.5% 0.048 180)` | `oklch(28.5% 0.034 180)` |
| `cage-5` | `oklch(96.5% 0.006 83)` | `oklch(36.5% 0.004 83)` |

A cell's cage fill supersedes `surface-cell` on the board. `surface-cell` remains the cell background for non-board contexts (share-artifact thumbnails, etc.).

### Borders

| Token | Value | Usage |
|-------|-------|-------|
| `border-cage` | `oklch(54% 0 0)` | The 2px line between two different cages. Neutral — same in both modes. |
| `border-cage-width` | `2px` | Cage-boundary line width |
| `border-inner-width` | `1px` | Within-cage cell-to-cell line width |
| `border-inner-target-l` | `0.66` | Lightness the inner border is pulled toward |
| `border-inner-blend` | `0.40` | How far to pull (0 = invisible, 1 = full shift) |
| `cage-N-inner` | derived | `cage-N` with lightness blended toward `border-inner-target-l` by `border-inner-blend`; hue + chroma preserved. Computed in CSS via relative color syntax, so it re-resolves per light/dark. |
| `cage-N-player` | derived | `cage-N` taken to a fixed contrasting lightness (`0.42` light / `0.85` dark) with chroma doubled, hue preserved — the ink for player-entered values. Exposed per cell as `--cell-player` by the `.cage-N` class. |
| `cage-N-note` | derived | `cage-N` taken to a soft tint (`0.66` light / `0.70` dark) with chroma ×1.5, hue preserved — the ink for candidate notes (pencil marks). Lighter than `cage-N-player`, so a note reads as tentative against a placed value. Exposed per cell as `--cell-note` by the `.cage-N` class. (Prototype `2026-05-19-note-tint`, "tint · light".) |

The board container paints the outer frame; each cell paints only its top + left edge, so every internal line is drawn exactly once at the intended width.

### Fills that say what a cell is

The board carries no rings. The cursor and a hint say what they are with the cell's
**fill**, and exactly one of them owns it at a time. The hint's own colours are in §4. See [`cell-states.md`](cell-states.md) for the precedence and the
success criteria.

| Token | Value | Usage |
|-------|-------|-------|
| `cell-cursor` | `#fbd24e` / `oklch(64% 0.12 85)` | The cursor's fill, the same gold on every cage. Light mode separates by saturation (the cages are pale pastels, so luminance contrast is only 1.0-1.3:1); dark mode separates by lightness and is at least 3.1:1 from every cage |
| `cell-cursor-ink` | `oklch(28% 0.06 80)` / `oklch(25% 0.05 85)` | Value ink on the cursor's fill |
| `cell-cursor-mark` | `oklch(25% 0 0)` / `oklch(97% 0 0)` | Hairline round the gold dot the cursor shrinks to while a hint is open. Never on the current cell or the cell the hint is for |
| `cell-content-inset` | derived | `border-cage-width + 3px` (5px). The content box of every cell, so a hint appearing cannot shift a digit. |

`Board` halves the two line widths in `compact` mode (board thumbnails) and pulls the
content inset in with them.

### Cell value text

| Token | Light | Dark |
|-------|-------|------|
| `cell-text` | `oklch(4% 0 0)` | `oklch(96% 0 0)` |

Clue values use `cell-text` (bold). Player-entered values use `cell-player` — a darker, more saturated shade of that cell's own cage fill (`cage-N-player`, §2) — at medium weight, so given numbers and the player's own entries read clearly apart on any cage colour. Error values override to the danger colour. Candidate notes (pencil marks) use `cell-note` — a soft, lighter tint of the same cage fill (`cage-N-note`, §2) — so a note belongs to its cell yet stays quieter than a placed value.

### Selected cell

The active cell is **gold, the same on every cage** (`cell-cursor`, with `cell-cursor-ink`
for its value), as the `.cell-selected` / `.cell-selected-ink` rules in `src/index.css`.
It replaced a darker tint of the cell's own cage (the "Soft tint" from
`prototypes/2026-05-17-selected-cell-tint`) when the rings went: with no ring to carry the
cursor, the fill is the only mark it has, and a tint that changes with the cage under it
is too quiet to be that mark. Where a hint has already taken the fill, the cursor shrinks
to a gold dot ringed in `cell-cursor-mark`. `surface-cell-selected` / `text-cell-selected`
(§2/§3) are retained but superseded for the board.

## 3. Color — text

| Token | Light | Dark |
|-------|-------|------|
| `text-primary` | `#0a0a0a` | `#fafafa` |
| `text-secondary` | `#525252` | `#a3a3a3` |
| `text-tertiary` | `#a3a3a3` | `#737373` |
| `text-on-brand` | `#ffffff` | `#0a0a0a` |
| `text-cell-clue` | `#525252` | `#a3a3a3` |
| `text-cell-error` | `#dc2626` | `#f87171` |
| `text-ghost-value` | `#a3a3a3` | `#737373` |
| `text-on-pressed` | `#ffffff` | `#0a0a0a` |
| `text-cell-selected` | `oklch(42% 0.076 256)` | `oklch(85% 0.054 256)` |

`text-cell-selected` is the ink for the **selected (active) cell's value** — a darker blue, so the active cell reads clearly however it is tinted by its cage. `text-on-pressed` is the value/label colour on a pressed control (see `surface-pressed`, §2).

## 4. Color: hint

Used while a hint is open, when the cage colours are off
([ADR-0035](../docs/decisions/ADR-0035-one-meaning-per-hint-colour.md)). Each colour has one
meaning; do not use one for anything else. What each role is and when it applies is in
[`cell-states.md`](cell-states.md) §1.

| Token | Light | Dark | Used for |
|-------|-------|------|----------|
| `hint-cell` | `#ffffff` | `#1a1f24` | A cell with no part in the step |
| `hint-inner-line` | `#e4e4e4` | `#2c3339` | Inner grid lines |
| `hint-cage-line` | `border-cage` | `#8a949c` | Cage lines |
| `hint-idle-ink` | `#b4b4b4` | `#7d868d` | A filled cell with no part in the step |
| `hint-blocker-ink` | `#171717` | `#fafafa` | A filled cell that rules a number out, and the goal's `?` |
| `hint-now` / `hint-now-ink` | `#171717` / `#ffffff` | `#fafafa` / `#0a0a0a` | The cell this step is about, and its number in the card's row |
| `hint-now-pretend-ink` | `#ffc46b` | `#a34a00` | A pretend number on the current cell |
| `hint-now-out-ink` | `#b8b8b8` | `#5c5c5c` | A number already out on the current cell |
| `hint-cut` | `#ff8a65` | `#e0431b` | The slash on the current cell |
| `hint-evidence` / `hint-evidence-ink` | `#cffafe` / `#0e7490` | `#155057` / `#a5f3fc` | Where the number can go; the ink also outlines an earlier result in use |
| `hint-on-evidence-ink` | `#ffffff` | `#083038` | Text on a fill of `hint-evidence-ink` |
| `hint-rest` / `hint-rest-ink` | `#ecfeff` / `#6f8084` | `#0e2a30` / `#7f9ba0` | The rest of the cage being searched |
| `hint-past` / `hint-past-ink` | `#f0f0f0` / `#6b6b6b` | `#2e2e2e` / `#b0b0b0` | An earlier result this step does not use |
| `hint-past-chip` / `hint-past-chip-ink` | `#d2d2d2` / `#404040` | `#4a4a4a` / `#f0f0f0` | Its step number |
| `hint-pretend` / `hint-pretend-ink` | `#fff7e6` / `#a34a00` | `#33240c` / `#fbbf24` | A number a test only pretends |

## 5. Color — status

| Token | Light | Dark | Usage |
|-------|-------|------|-------|
| `success` | `#10b981` | `#34d399` | Solve, mastery achieved |
| `warning` | `#f59e0b` | `#fbbf24` | Hints remaining low |
| `danger` | `#dc2626` | `#f87171` | Errors only |
| `info` | `#3b82f6` | `#60a5fa` | Neutral info |

## 6. Typography

- **Font family:** `Inter` (variable) for UI; `JetBrains Mono` for the numerals inside cells.
- **Numerals must be tabular** — `font-variant-numeric: tabular-nums` on every cell value.
- **Scale:**

| Token | Size | Usage |
|-------|------|-------|
| `text-display` | 32px / 36px line | App title, victory screen |
| `text-heading` | 24px / 30px | Page titles |
| `text-subheading` | 18px / 24px | Section headings |
| `text-body` | 16px / 24px | Default body |
| `text-small` | 14px / 20px | Secondary text |
| `text-caption` | 12px / 16px | Chips, labels |
| `text-cell` | 42cqw / 1 | Cell value — proportional (`cqw`) since the board grew to the screen width (variant-11 graduation); the cell is a query container |
| `text-cell-note` | 16cqw / 1 | Pencil mark |

- **Weights:** 400 / 500 / 600. No 700 — it reads as marketing-loud.

## 7. Radius

| Token | Value | Usage |
|-------|-------|-------|
| `radius-cell` | 4px | Individual cells |
| `radius-button` | 8px | Buttons, inputs |
| `radius-chip` | 999px | Mastery chips, status pills |
| `radius-card` | 12px | Cards (settings, stats sections) |
| `radius-board` | 16px | Outer board container |
| `radius-modal` | 20px | Paywall, stage-up cards |

## 8. Spacing

4px base. Tokens: `space-1` (4px), `space-2` (8px), `space-3` (12px), `space-4` (16px), `space-6` (24px), `space-8` (32px), `space-12` (48px), `space-16` (64px).

## 9. Elevation

| Token | Value | Usage |
|-------|-------|-------|
| `shadow-cell` | `0 1px 2px rgba(0,0,0,0.04)` | Cell at rest |
| `shadow-cell-selected` | `0 2px 6px rgba(8,145,178,0.20)` | Selected cell |
| `shadow-card` | `0 2px 8px rgba(0,0,0,0.06)` | Cards |
| `shadow-modal` | `0 12px 40px rgba(0,0,0,0.18)` | Paywall, stage-up |
| `shadow-fab` | `0 4px 16px rgba(0,0,0,0.16)` | Floating action button (if used) |
| `shadow-glass` | light: `0 16px 42px rgba(8,20,24,0.12), 0 1px 0 rgba(255,255,255,0.86) inset`; dark: `0 18px 48px rgba(0,0,0,0.38), 0 2px 10px rgba(0,0,0,0.26)` | Floating liquid-glass global nav |

## 9a. Glass

Used only for floating navigation chrome. Keep it constrained so the puzzle surface remains calm.

| Token | Light | Dark |
|-------|-------|------|
| `glass-surface` | `rgba(255,255,255,0.88)` | `rgba(23,23,23,0.88)` |
| `glass-border` | `rgba(255,255,255,0.82)` | `rgba(255,255,255,0.12)` |
| `glass-blur` | `20px` | `36px` |
| `glass-saturation` | `1.15` | `1.4` |

## 9b. Layers

One scale for everything that stacks. Use the token, never a bare number: the
bottom sheets and the nav were both hardcoded to `50`, and because the nav renders
later in the document it won the tie and painted over an open sheet. That made
PauseSheet's **Abandon puzzle** button visible but unclickable (backlog I11).

| Token | Value | Usage |
|-------|-------|-------|
| `z-status` | `40` | The status-bar safe-area strip at the top of the app |
| `z-nav` | `50` | The floating liquid-glass global nav (`TabBar`) |
| `z-overlay` | `60` | Anything modal: bottom sheets, alerts, the paywall |

**The rule: a modal outranks the nav.** An overlay with a dimming backdrop must
cover the nav, not sit under it. If a new surface needs to stack, give it a token
here rather than picking a number at the call site.

## 10. Motion

Durations are categorical, not arbitrary.

| Token | Value | Usage |
|-------|-------|-------|
| `motion-fast` | 120ms ease-out | Cell selection, button press |
| `motion-base` | 200ms ease-out | Most transitions |
| `motion-slow` | 400ms cubic-bezier(0.2, 0.8, 0.2, 1) | Chain stepper transitions, stage-up reveal |
| `motion-chain-cascade` | 180ms stagger | Ghost values cascading through a contradiction chain |

**No bouncy springs.** Adult, focused brand voice. No overshoot.

## 11. Reserved tokens (planned, not yet bound)

- `theme-premium-*` — premium theme pack tokens (ADR-pending)
- `cell-haptic-pattern-*` — iOS haptic intensity by event type

---

## 12. What this token set is NOT

- Not a Tailwind config replacement. Tailwind utility classes are still used; tokens are CSS custom properties consumed by both inline styles and arbitrary Tailwind values where unavoidable.
- Not a runtime theming system. Themes (when they ship) swap by mounting a new root class that overrides the CSS variable values.
- Not exhaustive. New tokens are added as needed and audited via a planned `scripts/token-audit.mjs` (modeled on diet-app's).
