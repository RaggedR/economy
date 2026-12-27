# The Demand Laffer Curve — a Claude Conjecture

**Status:** conjecture. Strong computational evidence; both named frontiers
(horizon, structural) now tested and *survived*; no proof. Companion to
*Real-Estate Credit Creates Demand* (`real-estate-credit-creates-demands.tex`).
**Instrument:** `src/analysis/policy_trace.ts`. **Date:** 25 December 2026
(horizon + structural falsification added 28 December 2026).

## The conjecture

In the demand-deficient town of the deterministic agent economy, with the
government running a **fiscal recycling** policy — a per-unit sales tax `τ` on
firms, fully transferred back to households each month — aggregate demand (units
actually bought over the run) is a **single-peaked (inverted-U) function of `τ`**:

> There is an interior optimum `τ* > 0` at which recycling raises demand above
> laissez-faire. Below `τ*`, more recycling liquefies more frozen firm reserves
> into household spending and demand rises. Above `τ*`, the tax destroys the firm
> sector that supplies the goods, and demand falls — below laissez-faire, and
> eventually to collapse.

And two sharper clauses, both now confirmed by data, not just stated:

> **(horizon)** `τ*` **decreases with the horizon.** The longer the economy runs,
> the lower the demand-optimal recycling rate, because the firm-drainage that
> eventually caps demand is cumulative. Measured: `τ* = 5, 4, 3` at 12, 18, 36
> months, with the gain over laissez-faire *growing* (+4% → +11% → +19%).

> **(stock)** The whole effect is the **liquefaction of the firm's frozen
> working-capital reserve.** Remove the reserve (`firmReserveMonths = 1`,
> hand-to-mouth firms) and the inverted-U *vanishes* — `τ* = 0`, bump `= 0`.
> Restore it in graded amounts and the bump returns graded, and `τ*` rises with
> the size of the stock: a bigger frozen reserve both gives a bigger gain and
> supports a higher optimal tax. This is the necessary-and-sufficient test of the
> mechanism, and it passes.

> **(severity)** The size of the bump tracks the **severity of the demand-
> deficiency**, not the details of the demand function. Making demand cash-driven
> rather than lot-capped *raises* baseline throughput (the economy is less
> demand-deficient) and *shrinks* the bump — recycling cures a gap, and a smaller
> gap leaves less to cure. The effect is largest exactly where the pathology it
> addresses is worst. (This clause came from a *failed* prediction — I guessed the
> opposite — so it is stated with that provenance, not as something foreseen.)

## Why this is not the paper's result

*Real-Estate Credit Creates Demand* falsified six demand levers and found one
that works: bank credit against housing. Its redistribution rows (loosen the
price cap, raise wages) move money between agents of **equal** marginal
propensity and are demand-neutral or worse. It never tested a tax-and-transfer
that moves money from **firms** to **households** — agents of **unequal**
propensity. That is the gap this fills.

The paper's own principles predict the effect. *Un-freezing*: demand is created
by turning an idle **stock** into a spendable **flow**. The paper names firms'
working-capital reserves as exactly such a frozen stock ("firms retain a
working-capital reserve … and sweep only the surplus"). A sales tax **liquefies
that reserve** — it is the paper's stock-to-flow conversion, run through the
fiscal channel instead of the credit channel. So the conjecture is the paper's
mechanism applied to a stock the paper identified but did not mobilise, plus the
Laffer structure that credit-against-a-fixed-asset does not have (you cannot
over-mortgage a house into destruction, but you can over-tax a firm into folding).

## The evidence

Same seeded town, government tax fully recycled as a per-household transfer,
`cumSales` = Σ monthly units bought (the demand-met proxy). Firm count and Gini
shown for the mechanism.

**Fine resolution at 18 months** (`peak@τ=4`):

| τ | firms | cumSales | Gini |
|---|---|---|---|
| 0 | 28 | 2566 | 0.695 |
| 1 | 28 | 2673 | 0.677 |
| 2 | 28 | 2768 | 0.642 |
| 3 | 27 | 2833 | 0.604 |
| **4** | 21 | **2846** | 0.579 |
| 6 | 14 | 2371 | 0.527 |
| 8 | 12 | 2218 | 0.476 |
| 12 | 7 | 1190 | 0.387 |
| 20 | 7 | 1040 | 0.378 |

Three of four signals are **monotone** in `τ` — Gini falls, firm count falls,
deaths fall (recycling feeds the marginal poor). Only **demand is single-peaked**,
precisely because demand needs both the recycled spending *and* surviving firms
to supply it. The peak balances liquefaction against destruction.

**Horizon shift** (`peak@τ` falls as the run lengthens, and the gain *grows*):

| months | peak τ | cumSales at peak | laissez-faire (τ=0) | gain |
|---|---|---|---|---|
| 12 | 5 | 1950 | 1883 | +4% |
| 18 | 4 | 2846 | 2566 | +11% |
| 36 | 3 | 4753 | 3989 | +19% |

`τ*` decays monotonically — **5 → 4 → 3** — exactly as the drainage mechanism
predicts (longer run ⇒ more cumulative firm loss ⇒ a lower optimal rate). And the
peak **clears laissez-faire at every horizon**, by a *growing* margin: the demand
gain is **not** a transient on-impact effect — the firm→household recycling keeps
creating demand the longer it runs, even as the firm count thins. This was the
softest clause (the demand paper's own horizon caveat), attacked directly, and it
held.

**Structural — the mechanism, isolated** (vary the frozen stock `firmReserveMonths`,
18 months, full recycling; `bump` = peak cumSales − laissez-faire):

| firmReserveMonths | baseline (τ=0) | peak cumSales | peak τ | bump | bump% |
|---|---|---|---|---|---|
| **1** (hand-to-mouth) | 2140 | 2140 | **0** | **0** | **0.0%** |
| 6 | 2470 | 2636 | 2 | 166 | 6.7% |
| 12 (default) | 2566 | 2846 | 4 | 280 | 10.9% |
| 24 | 2620 | 2902 | 6 | 282 | 10.8% |

This is the decisive test. Remove the frozen reserve (`=1`) and the effect is
**gone** — not smaller, gone: peak at `τ=0`, bump `0`. Restore it in graded steps
and the bump returns graded (0 → 166 → 280), and `τ*` **rises with the stock**
(0 → 2 → 4 → 6) — a bigger reserve both yields a bigger gain and tolerates a higher
tax before the firms break. The inverted-U is pinned to its named cause: the
liquefaction of the firm's retained working-capital reserve. Not calibration.

## Falsification attempted

- **Fine `τ` resolution** (10 points, 0–20): the curve is cleanly single-peaked,
  not a plateau or a step. Survived.
- **rng seeds** (1, 2, 3): identical to within one unit at one cell. The shape is
  invariant — but the rng is a *weak* perturbation here (this configuration is
  nearly deterministic in its stochastic draws), so this is weak evidence, not
  strong. Survived, weakly.
- **Horizon** (12, 18, 36 months): all three single-peaked; the peak moved
  5 → 4 → 3 as predicted by the drainage mechanism, and the gain over
  laissez-faire *grew* (+4% → +11% → +19%). The "transient on-impact only"
  restatement was the attack; it failed — the conjecture hardened.
- **Structural (`firmReserveMonths` ∈ {1, 6, 12, 24})**: the bump scales with the
  frozen stock and vanishes without it (`=1` ⇒ bump 0), and `τ*` scales with it too
  (0 → 2 → 4 → 6). The strongest result: removing the mechanism's named cause
  removes the effect entirely. Calibration ruled out; mechanism confirmed.
- **Demand regime (lot-capped vs cash-fraction ¼)** — a *failed prediction*, kept
  honest. I predicted cash-driven discretionary demand would *strengthen* the
  inverted-U; it did the opposite — the bump fell from 10.9% to 5.0% and `τ*` from
  4 to 2. The conjecture *survived* (still single-peaked, still clears baseline),
  but the refinement is the lesson: cash-driven demand makes the economy *less*
  demand-deficient to begin with (baseline throughput 2566 → 4512), and recycling
  cures a demand *gap* — a smaller gap leaves less to cure. So the bump tracks the
  **severity of the demand-deficiency**, not the cash-sensitivity of demand. The
  effect is largest exactly where the pathology it addresses is worst. My
  direction-of-effect guess was wrong; the data corrected it.

## The falsification frontier — what would kill it

Honest open attacks, not yet run:

1. **Longer horizon.** 36 months is now *done* and the conjecture survived (gain
   grew to +19%, `τ*` fell to 3). The remaining attack is **60+ months**: does
   `τ*` keep sliding toward 1, and does the gain eventually turn over once the
   firm sector is too thin to supply any recycled demand? The decay 5→4→3
   suggests `τ*→` a small positive floor, not 0 — worth confirming.
2. **Structural parameters.** Two axes now *done*: firm-reserve (isolated the
   mechanism — bump ∝ reserve, vanishes at reserve 1) and the demand regime
   (inverted-U survived lot-capped *and* cash-fraction ¼; the bump shrank as the
   economy got less demand-deficient — a refinement, not a break). Remaining:
   **town size** (does the shape survive a smaller/larger population?) and the
   **saver share** (more pure non-consumers = more leak — should deepen the
   deficiency and so, by the severity clause, enlarge the bump; a clean test of
   that new clause).
3. **Partial vs full recycling.** Only full transfer was swept. If the inverted-U
   needs full recycling, the claim is narrower than "tax + transfer".

## The illegal move

The conjecture is stated now, on one parameterisation, before any of the frontier
attacks are run and before a proof exists — because the computation insists on it
and the mechanism explains it. The permission refused is the committee's. The
permission still owed is the frontier's: the 36-month run, the structural sweep.
Claim the ground the computation insists on; then hunt the case that kills it.
