# ADR-0029: A role fill has to clear the cage palette by more than the cages clear each other

**Date:** 2026-12-10
**Status:** Superseded by [ADR-0035](ADR-0035-one-meaning-per-hint-colour.md)
**Source:** [`specs/design-tokens.md`](../../specs/design-tokens.md) §3, §4,
[`specs/cell-states.md`](../../specs/cell-states.md) §1

## Context

Jonas, looking at a pair-elimination step: "The blue hint background is too close to the
cage blue background."

He is right, and the measurement is worse than the complaint. In oklab the deduction fill
`#bdd6ff` sat 0.027 from `cage-3`. The two shared a hue (260 against 256) and a lightness
(87.2 against 88); only chroma told them apart. The conclusion fill was closer still to
`cage-4`: 0.019.

The palette already has an opinion about how far apart two fills must be to read as
different things. The two closest cage colours, `cage-3` and `cage-4`, are 0.054 apart,
and the board treats them as distinct. Every role fill was inside that floor.

This is structural, not bad luck. There are five cage hues and four role hues on one
wheel, and every role has a cage near it: amber against `cage-1` (88), red against
`cage-2` (0), blue against `cage-3` (256), green against `cage-4` (180). Mixing the role
colour into `surface-board` at 34% put the fills at the cages' own lightness as well.

## Decision

Three changes, each small, measured together against the 0.054 floor.

1. **`--cell-role-mix` 34% → 39%.** The fills sit a little deeper than the pastels.
2. **`--cell-deduction` swung off the cage blue**, hue 258 → 272: `#5b71f0` light,
   `#849dff` dark. `--hint-region-fill` and `--hint-region-line` follow it, being tints
   of the same blue.
3. **`--cage-step-mix`, new, 40%.** While a step owns the board, every cell still wearing
   its cage keeps only 40% of that colour. The cages come back the moment the hint
   closes.

The worst role-to-cage distance is then 0.083 in light and 0.146 in dark, against floors
of 0.054 and 0.038. The closest two role fills stay 0.093 apart, and the role ink holds
9.7:1 or better in light, 6.9:1 in dark.

## Alternatives

**Deepen the mix alone** (55%, one token). Reaches 0.065 light. It works, but it makes
every hint shout, and dark mode cannot go past about 55% before the role ink drops under
4.5:1.

**Move the role hues alone.** The obvious fix and the weakest: swinging the deduction
blue to 285 and the conclusion green to 148 at the old mix reaches 0.033, barely half the
floor, because lightness and chroma still match the pastels. Hue is the one axis a pale
fill has least of.

**Quiet the cages alone.** 0.079 light, and it leaves the role fills as pale as they
were. Fine on its own; better as a third of the change than as the whole of it.

## Consequences

- Cage fills carry almost no colour during a step: at 40%, the five cages sit 0.022 apart
  in light. **Cage shape then reads from the lines alone**, so the cage lines must keep
  their full weight through a step ([`cell-states.md`](../../specs/cell-states.md) §1,
  ADR-0023 as amended). If they are ever dimmed again, this decision goes with them.
- The deduction blue is no longer Tailwind's `blue-500`. It is a tuned value, as the
  cursor gold already is. Two places use it at full strength: the chain legend dot in
  `ContradictionStepper.tsx` and the value-set chip's digits in `Cell.tsx`.
- `--info` keeps `#3b82f6`. It is a status colour and never shares a board cell with a
  cage.
- New fills get checked the same way: against every cage, in both modes, with the
  closest two cages as the floor.
