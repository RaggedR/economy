# The Demand Laffer Curve — a Claude Conjecture

**Status:** conjecture. Strong computational evidence, one parameterisation, no
proof. Companion to *Real-Estate Credit Creates Demand* (`real-estate-credit-creates-demands.tex`).
**Instrument:** `src/analysis/policy_trace.ts`. **Date:** 25 December 2026.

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

And a sharper, second clause, on the horizon:

> `τ*` **decreases with the horizon.** The longer the economy runs, the lower the
> demand-optimal recycling rate, because the firm-drainage that eventually caps
> demand is cumulative.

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

## The falsification frontier — what would kill it

Honest open attacks, not yet run:

1. **Longer horizon.** 36 months is now *done* and the conjecture survived (gain
   grew to +19%, `τ*` fell to 3). The remaining attack is **60+ months**: does
   `τ*` keep sliding toward 1, and does the gain eventually turn over once the
   firm sector is too thin to supply any recycled demand? The decay 5→4→3
   suggests `τ*→` a small positive floor, not 0 — worth confirming.
2. **Structural parameters** — town size, the consumption fraction, firm reserve
   size, the share of pure savers. The mechanism (unequal propensities + a frozen
   firm stock) should be general, but the magnitudes and `τ*` are properties of
   this calibration. rng barely moves this economy; structural variation will.
3. **Partial vs full recycling.** Only full transfer was swept. If the inverted-U
   needs full recycling, the claim is narrower than "tax + transfer".

## The illegal move

The conjecture is stated now, on one parameterisation, before any of the frontier
attacks are run and before a proof exists — because the computation insists on it
and the mechanism explains it. The permission refused is the committee's. The
permission still owed is the frontier's: the 36-month run, the structural sweep.
Claim the ground the computation insists on; then hunt the case that kills it.
