# Handover — LLM agents in the economy (bank first)

**Date:** 17 December 2026. **Model:** qwen2.5:14b on kerry (Ollama).

## The goal

Replace the deterministic *policy* scripts of the strategic agents with a local
LLM. Robin's call on scope: **bank and government, maybe entrepreneurs; workers
stay scripted.** The principle that justifies the split — LLM where the decision
is strategic, few, and heterogeneous; script where it is mechanical, many, and
homogeneous.

## The one invariant — read this before touching anything

**The LLM is a policy, not the dynamics. The model proposes; the gate disposes.**
The model chooses *what action* to take; the deterministic core applies it; the
existing gates enforce every rule regardless of what the model emits. A reckless
or jailbroken proposal is *refused and logged*, never applied. Live-verified: qwen
proposed an over-LTV loan and the gate refused it; the scripted fallback was used.

**Determinism is sacred.** The sim's whole value — `verify.sh` byte-identical
replay, the welfare Store-comonad sweep (`sweep.ts`), the conservation test
(`src/bridge/conservation_test.ts`) — rests on the run being a deterministic
function of its seed. A live model is not a function. So it is **quarantined by
record/replay** (`src/model/record.ts`):

- **live:** wrap the wire client in `recordingClient` — every reply is captured.
- **replay/test/sweep:** feed the recording through `scriptedClient` — no network,
  same bytes.

The sim stays deterministic in *(seed, recorded-reply-trace)*. Never call the
model on a path that must replay without also recording it. (This is the same
"one impure cell, quarantined" discipline `sweep.ts` uses for `params`, and it is
why an LLM-agent sim can host the comonad at all — see the comonadic-conjecture
sibling repo: nondeterministic traces cannot.)

## Architecture / the seam

```
raw wire client (model/wire.ts)      ← OpenAI-compatible, baseUrl switches host
  └─ recordingClient (model/record.ts)   ← captures replies  [--live only]
       └─ ctx.client (bridge/harness.ts) ← the raw seam a POLICY authors over
       └─ modelBrain (model/brain.ts)    ← the VETO brain existing leaves use
```

Two kinds of model call share one recorded client:
- **veto** (`answerWithBrain`): confirms/refuses a *pre-chosen* shape. Unchanged.
- **author** (`model/author.ts`): the model emits structured fields, decoded
  against a strict contract with three-strike retry; exhaustion returns `null`
  and the caller falls back to its scripted policy. This is the generic,
  domain-agnostic core — reuse it for government and entrepreneurs verbatim.

## What is DONE

| phase | what | where |
|---|---|---|
| 1 | record/replay clients (`scriptedClient`, `recordingClient`) | **on `main`** |
| 2 | bank AUTHORS its loan rate (`bridge/bankrate.ts`), wired into the monthly turn | **on `main`** (PR #7, merged) |
| 3 | bank AUTHORS its underwriting (`bridge/bankloan.ts`) through `requestLoanGate` | **on `main`** (PR #8, squash-merged `948d28e`, 17 Dec 2026) |
| 4 | bank AUTHORS its dividend payout (`bridge/bankdividend.ts`) through `dividendGate` | **on `main`** (PR #9, squash-merged `2cb2b42`, 17 Dec 2026) |
| 5 | GOVERNMENT AUTHORS a fiscal transfer (`bridge/govtransfer.ts`) through `transferGate` | **on `main`** (PR #10, `82c6026`) |
| 5½ | unified `--live` living town (`demo.ts:runLiveTown`, `--live --town`) — rates+tax+transfer authored in one live run | **on `main`** (PR #11, `19cd860`) |
| 6 | GOVERNMENT AUTHORS a sales tax rate (`bridge/govtax.ts`) through `assessTaxGate` | **on `main`** (PR #12, `2dbd2b1`) |
| 6½ | `--spend` living town: a brain veto during spend is the household declining, not an abort (`spend.ts`) | **on `main`** (PR #13, `f18bca7`) |
| 7 | ENTREPRENEUR (tech firm) AUTHORS its product-line strategy (`bridge/techstrategy.ts`) through `strategyGate` | **on `main`** (PR #14, `875b948`) |
| 7½ | the entrepreneur reads DOWNSTREAM DEMAND (`producerHeat`) and expands only into unmet demand | **on `main`** (PR #15, `7edb3ae`) |
| 8 | the COMONADIC AUDITOR: sweep the decision trace with `extend` to prove the gate is a firewall (`bridge/policy_sweep_test.ts`) | **on `main`** (PR #16, `740a253`) |
| fix | the tax base was orphaned — `salesLastMonth` wired to real sales (`world.ts` fill + `fold.ts` roll) | **on `main`** (PR #17, `156d0a3`) |
| 🔭 | **Claude Conjecture — the Demand Laffer Curve** (`demand-laffer-conjecture.md`, instrument `src/analysis/policy_trace.ts`): firm→household fiscal recycling makes aggregate demand single-peaked in the tax rate; inverted-U pinned to liquefaction of the firm's frozen reserve (vanishes at reserve=1); survives horizon (τ* 5→4→3, gain +4→+11→+19%) + structural falsification | **on `main`** (PRs #18–#20) |

Full suite **245/0** on `main`; `verify.sh` byte-identical throughout.
**Everything through phase 6½ is MERGED to `main`** — the stale "Next steps 0"
below (PR the transfer branch) is already done; ignore it. Phase 7 is the first
FIRM decision — the third strategic agent class after bank and government.
Phases 1–4 complete and merged — the bank is a fully LLM-authored strategic
agent; every decision it has is a `model/author.ts` proposal a smart-constructor
gate disposes. **The bank is done.** The **government** now has TWO authored
levers: a per-household fiscal **transfer** (phase 5, merged) and a per-unit
sales **tax rate** (phase 6, this branch). Tax fills the treasury the transfer
spends — assessed at month top (`assessTax`: taxOwed += rate × sales, an accrual
that moves no money and needs no flow row), collected by the fold, then available
to the transfer the same month. All `--live`-only behind their opts
(`opts.tax`/`opts.transfer`) in `runIgnition`, so scripted fixtures are untouched.
Remaining government work: richer transfer targeting (means-tested); see Next.

### Live-verified behaviours (qwen2.5:14b)
- Rate: cut bank a 100→95; banks a/b chose 95 vs 96 (differentiation).
- A `--live` month: vetoed one household, **refused another with the collateral
  reason**, authored both bank rates.
- Underwriting: where the script lends the LTV max (500) as a one-month lump, qwen
  lent **250 over 25 months at 10/month** — a conservative, amortised loan the gate
  approved. Real underwriting judgment.
- **Unified live town** (`demo.ts:runLiveTown`, 1 month, metropolis, 79 model calls):
  the government authored a **tax rate of 2**; banks differentiated **95 vs 96**;
  the government authored **transfer 0** reading its empty treasury (the model
  declining, not just the gate refusing); 75 households fed; the brain confirmed
  all 75 staple purchases; **reconciliation OK, 0 alarms**. The authored path (tax,
  rates, transfer) and the veto path (staple confirms) ran side by side in one live
  month, all 79 replies recorded. Note: on a fresh town firms have no sales, so the
  tax of 2 assessed 0 — the decision fires live, the collection waits on sales
  (needs `spend`; the scripted end-to-end `govtax_test` seeds sales and shows the
  treasury funded).
- **Strategy (phase 7)**: a tech firm given one delivered line, pointed at qwen,
  authored a valid gate-approved mode every call. **Prompt-sensitivity finding**:
  the original prompt gave only the *downside* of growth ("expanding commits you to
  wages you must fund") and qwen held (`stay`) regardless of its book — because the
  firm's own book exposes only its sales, never demand it could not meet.
- **Strategy demand signal (phase 7½, DONE this session)**: a tech firm sells no
  shelf good, so it has NO own-sellout signal (`producerOf("tech")` is null). The
  right demand signal is *downstream*: are the producers its machines supply selling
  out? Added `producerHeat(tracker, window)` (`bridge/invest.ts`) = total recent
  producer sellouts, threaded through `commitStrategy → decideStrategy →
  strategyPrompt` as an optional `heat`. Available only when the invest tracker is
  live (`opts.invest && opts.spend`); at month-top it holds the PRIOR months'
  sellouts. **Second finding**: qwen reacts to the *presence* of the growth framing,
  not its magnitude — with the demand line shown it expanded even at heat=0 (into
  zero demand, the over-expansion the demand paper warns of). Fix = present the
  upside line **only when `heat > 0`** (there is genuinely unmet demand); at heat=0
  the firm sees the plain conservative case. NOT a wording trick — claiming demand
  that does not exist is simply false. Live-verified it now discriminates:
  heat none/0 → `stay`, heat 2/8 → `expand`. The flip rides on the real sellout
  data, not the phrasing. **Refinement left**: scope heat per machine-type (retail
  machines → shops, hospitality → clubs) instead of town-wide; and align the
  heat>0 bar with `params.investTriggerSellouts` (the scripted invest trigger's bar).
  On a fresh town no firm has a delivered line, so the lever is a recorded no-op
  until a generation is in play — same "fires live, bites later" shape as transfer/tax.

## ✅ DONE: lending branch merged (was: rebase + PR)

The feared stale-branch rebase never bit — `bank-llm-lending` landed cleanly as
`main` + one commit, so PR #8 was squash-merged to `main` on 17 Dec 2026
(`948d28e`). Nothing stacked remains; start new work off `main`. The next
decision to author is the bank dividend (Next step 1 below).

## Key files

- `src/model/record.ts` — the determinism keystone. `scriptedClient` / `recordingClient`.
- `src/model/author.ts` — generic untyped-oracle→typed-decision decoder, three-strike.
- `src/model/wire.ts` — OpenAI-compatible client; `openLiveClient({baseUrl, apiKey, model})`.
- `src/model/brain.ts` — the veto brain (`modelBrain`, `answerWithBrain`). Unchanged.
- `src/bridge/harness.ts` — `HarnessCtx.client?` (the raw seam) + `brain?`, both `--live` only.
- `src/bridge/bankrate.ts` — authored loan rate. `runBankRates(ctx)` loops the banks.
- `src/bridge/bankloan.ts` — authored underwriting. `loanAskLive(ctx, world, borrower, bank)`.
- `src/bridge/govtransfer.ts` — authored fiscal transfer. `decideTransfer(ctx, world)`; the template the firm strategy copied.
- `src/bridge/techstrategy.ts` — authored firm strategy (phase 7). `decideStrategy(ctx, world, firm)` → `strategyGate`; `commitStrategy` lives in `ignition.ts`.

### The three live drivers — do not confuse them
- **`scheduler.ts:runMonth(ctx)`** — one month; what `demo.ts:runLive` runs. Rate-setting is wired here too (end of month). The original single-month `--live`.
- **`ignition.ts:runIgnition(ctx, months, opts)`** — the batch/living-town loop; what `ignite.ts` and the welfare `sweep.ts` run. **Equity-day lending** (`runEquityDay`), **dividend** (`commitDividends`), **authored rates** (`opts.rates`) and the **government transfer** (`opts.transfer`) are all wired here — the last two at the top of each month, `--live`-only.
- **`demo.ts:runLiveTown(opts, months, spend)`** — the unified `--live` living town (`--live --town [--months N] [--spend]`). Runs `runIgnition` with a live client; `{rates, tax, transfer}` always (the levers that fire every month), plus `spend` behind the `--spend` flag (the household brain-veto purchase pass — many more calls). The special-day levers (dividend at month 12/24, equity-day lending) are still not in the opt set; raise `--months` past 12 and widen it to reach them. **This is what to grow for the fuller live town.**

## How to run live

Kerry tunnel must be up (like `wa status` — check first, or the sim silently
can't author):
```bash
nc -z 127.0.0.1 11435 || ssh -f -N -L 11435:127.0.0.1:11434 kerry   # see ~/git/kerry/local-llm/SETUP.md
```
Then a live client is `openLiveClient({ baseUrl: "http://127.0.0.1:11435/v1", apiKey: "ollama", model: "qwen2.5:14b" })`. Latency ~7–9s/call; record once, replay free.

Two live entry points (env vars feed `liveOptsFromEnv`):
```bash
# single scheduler month (rates authored, household veto):
ECONOMY_API_KEY=ollama ECONOMY_BASE_URL=http://127.0.0.1:11435/v1 ECONOMY_MODEL=qwen2.5:14b \
  deno task live
# unified living town (rates + government transfer authored; add --months N):
ECONOMY_API_KEY=ollama ECONOMY_BASE_URL=http://127.0.0.1:11435/v1 ECONOMY_MODEL=qwen2.5:14b \
  deno run -A src/demo.ts --live --town --months 1
```
A town month is ~78 calls (2 rates + 1 transfer + one brain confirm per household),
so ~10 min at this latency; the recorded trace lands in `demo-out/live-town/decisions.json`.

## Gotchas

- **`loanRate` feeds no money flow** — interest uses a fixed divisor (`equityInterestDivisor`), not the rate. So authoring the rate moves only the rate field and its two reconciled `post-rate` lines/month; no balance changes. That is why wiring it on moved almost no goldens.
- **Fallback == scripted, exactly.** `bankrate` falls back to `nextLoanRate`, `bankloan` to `loanAsk`. On a scripted run (no `ctx.client`) behaviour is byte-identical to before — that is how the goldens stayed frozen. Keep it that way: never let the authored path change the no-client behaviour.
- **Golden re-pins are only legal after verifying semantics.** Phase 2 moved `scheduler_test`/`demo_test` (recon matched 1→3, two `setLoanRate` journal entries, two `--live` calls) — each verified to follow from "both banks post a reconciled rate each month." Never paste an actual to go green (Robin's rule).
- **The authored shape is validated before the gate AND the gate is the backstop.** Decoder rejects non-integers / out-of-band; the gate rejects LTV/leverage/schedule violations. Both layers matter.
- **Adding a decision knob without moving goldens (phase 4's trick — reuse it for government).** The dividend amount was *implicit* (the effect paid all equity). To let the model author it: (a) widen the effect with the new field (`{tag:"dividend",bank,amount}`); (b) make the gate arg **optional, defaulting to the old implicit value** (`dividendGate(w,bank,amount?)`, `amount ?? b.equity`), so every existing two-arg caller is byte-identical; (c) the journal logs only `effect.tag` (`cli/econ.ts:commitEngine`), so a new effect field moves **zero** logged bytes. The only hard check: adding the field broke one raw-literal test (`special_test.ts`) — fix those to pass the explicit old value.

## Next steps (in reuse-order)

0. **DONE — ignore.** The transfer branch (phase 5) and the tax branch (phase 6)
   were both merged to `main` (#10, #12); the spend-veto fix landed too (#13). This
   step is stale. **Phase 7 (entrepreneur strategy) is in the working tree, tested
   241/0, byte-identical, NOT yet committed** — commit + PR → `main` mirroring the
   phase-3/4 flow is the one open loop.
1. **More government levers.** The transfer (phase 5), sales tax (phase 6), and now
   a **means-tested (targeted) transfer** are done — `{tag:"transfer",amount,targeted?}`
   pays only non-saver households through `transferGate(world,amount,targeted)`,
   behind `opts.targetedTransfer` (`--live` only, flat path byte-identical). It was
   built to test the Demand Laffer Curve's *reach* clause and confirmed it (the bump
   198→354 at a saver-heavy town). Remaining: let the government AUTHOR *whether* to
   target (currently the opt decides, not the model); and wealth-means-testing
   (poorest-first) as a distinct variant from the MPC-targeting built here. `taxOwed`
   is an accrual (not in NFA), so `assessTax` moves no money and stays byte-identical
   behind `opts.tax`; the same accrual trick fits any future levy. `model/author.ts`
   carries over unchanged; only the prompt/decoder/gate are new each time.
2. **Entrepreneurs — STARTED (phase 7).** The tech firm now AUTHORS its strategy mode (stay/expand/upgrade) via `bridge/techstrategy.ts` → `strategyGate`, wired into `runIgnition` behind `opts.strategy` and into `runLiveTown`'s opt set. It mirrors the transfer pattern exactly (author → gate → `commitEngine(effect)`, no brain, cannot throw). **Remaining entrepreneur work**: (a) add an unmet-demand/sellout signal to `strategyPrompt` so the firm expands when warranted (see the prompt-sensitivity finding above); (b) the fuller invest/hire/price surface in `invest.ts` / `world/invest.ts` (`decideInvestment`) — higher call volume, several firms, watch latency; (c) a live town run where a tech firm actually has a delivered line, so the lever bites rather than no-ops.
3. **Grow the unified `--live` living town.** The driver exists (`demo.ts:runLiveTown`, `--live --town`) and is live-verified for the every-month levers (rates + tax + transfer). `spend` is now unblocked too — `--live --town --spend` runs the household brain-veto *purchase* leaves; a declined buy is skipped, not an abort (the fix: a brain veto during spend is the household declining, `spend.ts`; without a brain a refusal still throws, so scripted is byte-identical). What remains: (a) a longer `--spend` run (≥2 months) to show the FULL loop land live — month 1's sales become month 2's tax base, which funds the treasury, which lets month 2's transfer actually pay out (on month 1 everything is 0 for want of prior sales); it is ~150–300 model calls/month at ~8s, so budget ~20–40 min; (b) raise `--months` past 12 and widen the opt set to `{dividend, equity, lend, invest, births}` so the special day fires and authored lending/dividend run live too.

## The payoff that ties back to the comonadic conjecture

You cannot golden-pin an LLM's output, but the **recorded decision trace is
replayable and deterministic**, so you can sweep it for *policy invariants* with
the same `extend` machinery as `conservation_test.ts`: did the bank ever go
insolvent? ever propose a gate-refused action? did government respect a budget
across every step? The live trace can't host the comonad; the recording can. The
auditor of the model's judgment is the comonadic test layer.

**This is now REALISED (phase 8, `bridge/policy_sweep_test.ts`).** A scripted
client stands in for the model's recorded judgment — a sequence of government
transfer proposals that includes a reckless one (an amount far beyond the
treasury). The REAL policy (`decideTransfer`) and the REAL gate (`transferGate`)
run over it; the world after each step is a `Store<step, Step>`; and `extend`
(peeking one position back, so it is `extend` not `map`) proves three transition
laws across the whole trace:
- **FIREWALL** — on every step the gate refused, the treasury is unchanged. The
  reckless proposal moved nothing. This is *the* one invariant of the whole design.
- **BUDGET** — the treasury never goes negative at any step.
- **FAITHFUL** — an accepted transfer drops the treasury by exactly amount ×
  living households; the gate's effect is applied as stated, no more, no less.

**Extensions (same pattern, new kernel):** sweep the bank's loan trace for an
over-LTV commit (there should be none — the gate refuses them); sweep the firm
strategy trace to prove no `expand`/`upgrade` was ever committed at heat 0 (phase
7½'s invariant); fold more levers into one multi-lever trace so a single sweep
audits the whole government + bank + firm policy at once. The trace-builder in
`policy_sweep_test.ts` (`decisionTrace`) is the seam to generalise.
