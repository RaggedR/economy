# Fixing the bank balance sheet — the dividend fires, but the leak re-absorbs it

Follows `handover/the-bank.md`. That arc's top live direction was: **"Fix the
bank balance sheet so the dividend can fire at scale (reserve asset backing
deposits → genesis equity ≈ 0). Measure dividends + mortgages together, 48–60
months."** This arc did exactly that — and found that the credit sector now
fires at the right magnitude but the town's saving leak re-freezes most of the
money before it becomes demand. **All 193 tests pass; the byte-identical replay
holds.**

**NOT yet committed or pushed.** The working tree has the fix staged as
unstaged edits on branch `price-discovery`. 12 files, +82/−29. Open a PR off
`price-discovery` (RaggedR/economy, not a fork) if shipping.

## The fix (why the bank was born bankrupt, and the honest repair)

Genesis bank equity was `-(all deposits)` (old `seed.ts:54`): deposits were
booked as a liability with **no asset on the other side**, so equity was pinned
at ≈ −26,600 and `dividendGate` (equity ≤ 0 ⇒ refuse) could never open. A year
of interest (~1k) was a rounding error against that hole.

The repair is a **base-money reserve asset**. Four conceptual edits:
1. `types.ts` — `Bank` gains `reserve: Money` (the outside-money asset backing
   deposits; set once at genesis, never moved by a runtime effect).
2. `seed.ts` — `bank()` sets `reserve = deposits`, `equity = 0`; `placeFirm`
   books a firm's genesis deposit against `reserve`, not an equity hit.
   `metropolis-invest.ts`'s landed top-up does the same (`reserve += delta`).
3. `world.ts` invariant — the per-bank identity becomes
   `equity = reserve + loans + depositLiability + interbank`.
4. `world.ts` `nfa()` — a bank's **net financial** assets = `equity − reserve`.
   This was the load-bearing insight: the cross-world zero-sum tracks *inside
   money* (claims between agents, which must net to zero). The reserve is
   *outside money* — net wealth with no modeled counterparty, exactly like the
   houses and mines, which are also excluded from NFA. Without this edit 80 of
   101 test failures were `nfa sums to …`; with it they vanished at once.

`books.ts` now surfaces `reserve` in the balance-sheet report. The reserve is
**never distributed**: `dividendGate` only releases *positive* equity, and
genesis equity is exactly 0, so the dividend pays out earnings only — it does
not gift the reserve. (This is the answer to the obvious objection that the fix
conjures ~26k of free demand: it does not.)

Test churn was mechanical: genesis-equity assertions flipped (−deposits → 0);
hand-built synthetic bank sheets got `reserve = 0` (they were pure inside money);
`specialSeed` keeps its exact old scenario by zeroing the reserve shell now
grants (a bank holding only a loan + deposits, no base money); two `sellCapital`
distress tests now inject explicit distress because a solvent genesis bank
rightly refuses to fire-sale. `bridge/equity_test.ts` was **rewritten** from
"structural insolvency keeps the dividend unreachable" to its inversion: the
gate now opens on a solvent, earning bank. (That test is the headline, mechanised.)

## The measurement (A/B, 48 months, landed + MINED metropolis)

Harness not committed — reference copy + raw output in the session scratchpad
(`dividend-compare.ts.reference`, `dividend-compare-48mo-results.txt`). It seeds
a mine on every non-shop firm owner (34 mines, so equity day spreads dividends
broadly, not onto one owner like the ore channel did), then runs 60→48 months
two ways: baseline `{spend,invest,births}` vs treatment `+{equity,dividend}`.

| month 47 | baseline | treatment | Δ |
|---|---|---|---|
| householdCash | 40,356 | **52,275** | **+11,919 (+30%)** |
| firmCash | 7,955 | 17,678 | +9,723 |
| fed | 65 | 69 | +4 |
| folded | 23 | 21 | −2 |
| nightclub open/cap | 7 / 370 | **8 / 440** | +1 firm, +70 (+19%) |
| luxury open/cap | 0 / 0 | 0 / 0 | — |
| bank equity/shares/loans | 0/0/0 | 1,322 / 6,800 / 21 | live |

**The credit sector fires at scale.** 6,800 shares (34 mines × 200), 21
mortgages, and standing equity 1,322 (below the ~2,350 it primes each year ⇒
dividends are paying out and cycling). It mobilised **~+12k into household
hands — about half the ~26k money supply**, the magnitude the handover demanded.

**But the injection mostly re-freezes.** Household cash rose +12k while real
demand barely moved; firm hoards are even *larger* in treatment. The ¾ saving
propensity + `demandBudgetFraction` 1/4 cap + the ~20% savings-objective cohort
(empty spend chain, `policy.ts:364`) re-absorb the money as household savings.
The marginal demand that survived (nightclub +19%) is the fraction that escaped
the saving propensity. Luxury collapses to 0 in **both** arms — a births/horizon
effect (population 75→97 strains staples first), not a credit effect.

## The finding that should steer the next instance

**Un-leaking a frozen stock into household hands is necessary but NOT
sufficient — the receiving households must have the propensity to spend it.**
The credit sector did its half (money moved firm→household, at the right
magnitude); the saving leak defeated it downstream. This is the paradox of
thrift again, now shown to survive a correctly-built, at-scale credit injection.

Every prior arc (lend, ore, dividend) has now bottomed out on the **same root
cause: the leak**. The handover before this one named it; this arc proves even
the biggest, best-targeted injection can't beat it from the supply/credit side.

## Live directions (pick one)
- **Attack the leak directly — this is now clearly THE lever.** Model a lower
  savings propensity (raise `demandBudgetFraction`), make the `savings`-objective
  cohort consume something, or have the dividend/mortgage recipients spend a
  higher fraction. Measure demand against the same 48-month A/B. Everything else
  is downstream of this.
- **Separate the births confound.** Luxury collapsed in both arms from the
  population strain. Re-run the A/B with `births:false` to isolate the pure
  credit-vs-no-credit demand effect without the demographic overlay.
- **Switch tech to monthly building** (turns.pdf §4.1) — still open from last arc.
- **Build the missing markets** — real estate, rental, mining-land/ore trade,
  government debt (turns.pdf).

## Housekeeping
- `reserve` is immutable after genesis by design. If a future lever needs the
  central bank to inject/withdraw base money, that is the one place `reserve`
  should change — and it would need a modeled counterparty if you want it inside
  the zero-sum (today it is outside money, like houses).
- `metropolis-invest.ts` runs `{spend,invest,births,dividend}` but **not**
  `equity` — so it mints no shares and the dividend never pays there. Add
  `equity:true` (and seed mines) to see the credit sector in that demo.
- Repo already ships ~42 unformatted + ~49 lint-flagged files (pre-existing,
  e.g. `policy.ts`); `deno fmt`/`lint` are not clean repo-wide. My edited files
  are clean. Don't mass-reformat — it balloons the diff.
- The two untracked `real-estate-credit-creates-demands.{tex,pdf}` predate this
  session (left by the previous instance); I did not touch them.
