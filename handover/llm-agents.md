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
| 3 | bank AUTHORS its underwriting (`bridge/bankloan.ts`) through `requestLoanGate` | **branch `bank-llm-lending`** (NOT merged) |

Full suite 211/0 on the lending branch; `verify.sh` byte-identical throughout.

### Live-verified behaviours (qwen2.5:14b)
- Rate: cut bank a 100→95; banks a/b chose 95 vs 96 (differentiation).
- A `--live` month: vetoed one household, **refused another with the collateral
  reason**, authored both bank rates.
- Underwriting: where the script lends the LTV max (500) as a one-month lump, qwen
  lent **250 over 25 months at 10/month** — a conservative, amortised loan the gate
  approved. Real underwriting judgment.

## ⚠️ FIRST THING TO DO: rebase the stale lending branch

`bank-llm-lending` was stacked on `bank-llm-policy`, which merged to `main` via
**rebase** (new SHAs). So the branch is stale — it shows 4 commits vs `main` (the
lending commit + 3 now-duplicated). Rebase it onto `main` before PRing:

```bash
git checkout bank-llm-lending
git rebase origin/main     # git should drop the 3 already-merged commits by patch-id,
                           # leaving only 244254d (the lending commit) on top of main
deno test -A && ./verify.sh   # confirm 211/0 + byte-identical
git push -f origin bank-llm-lending   # then open a PR -> main
```

## Key files

- `src/model/record.ts` — the determinism keystone. `scriptedClient` / `recordingClient`.
- `src/model/author.ts` — generic untyped-oracle→typed-decision decoder, three-strike.
- `src/model/wire.ts` — OpenAI-compatible client; `openLiveClient({baseUrl, apiKey, model})`.
- `src/model/brain.ts` — the veto brain (`modelBrain`, `answerWithBrain`). Unchanged.
- `src/bridge/harness.ts` — `HarnessCtx.client?` (the raw seam) + `brain?`, both `--live` only.
- `src/bridge/bankrate.ts` — authored loan rate. `runBankRates(ctx)` loops the banks.
- `src/bridge/bankloan.ts` — authored underwriting. `loanAskLive(ctx, world, borrower, bank)`.

### The two monthly drivers — do not confuse them
- **`scheduler.ts:runMonth(ctx)`** — one month; what the `--live` demo (`demo.ts:runLive`) runs. **Rate-setting is wired here**, end of month before the auditor.
- **`ignition.ts:runIgnition(ctx, months, opts)`** — the batch/living-town loop; what `ignite.ts` and the welfare `sweep.ts` run. **Equity-day lending is wired here** (`runEquityDay`, now async on the lending branch).
- `--live` currently runs `runMonth`, so authored *rates* fire live but authored *lending* (equity day) only fires through `runIgnition` with `ctx.client`. A unified `--live` living-town run is not built yet (see Next).

## How to run live

Kerry tunnel must be up (like `wa status` — check first, or the sim silently
can't author):
```bash
nc -z 127.0.0.1 11435 || ssh -f -N -L 11435:127.0.0.1:11434 kerry   # see ~/git/kerry/local-llm/SETUP.md
```
Then a live client is `openLiveClient({ baseUrl: "http://127.0.0.1:11435/v1", apiKey: "ollama", model: "qwen2.5:14b" })`. Latency ~7–9s/call; record once, replay free.

## Gotchas

- **`loanRate` feeds no money flow** — interest uses a fixed divisor (`equityInterestDivisor`), not the rate. So authoring the rate moves only the rate field and its two reconciled `post-rate` lines/month; no balance changes. That is why wiring it on moved almost no goldens.
- **Fallback == scripted, exactly.** `bankrate` falls back to `nextLoanRate`, `bankloan` to `loanAsk`. On a scripted run (no `ctx.client`) behaviour is byte-identical to before — that is how the goldens stayed frozen. Keep it that way: never let the authored path change the no-client behaviour.
- **Golden re-pins are only legal after verifying semantics.** Phase 2 moved `scheduler_test`/`demo_test` (recon matched 1→3, two `setLoanRate` journal entries, two `--live` calls) — each verified to follow from "both banks post a reconciled rate each month." Never paste an actual to go green (Robin's rule).
- **The authored shape is validated before the gate AND the gate is the backstop.** Decoder rejects non-integers / out-of-band; the gate rejects LTV/leverage/schedule violations. Both layers matter.

## Next steps (in reuse-order)

1. **Rebase + PR the lending branch** (above).
2. **Phase 4 — bank dividend.** The last bank decision: how much to distribute. Gate: `dividendGate` (equity>0 + shares outstanding). Seam: `commitDividends` in `ignition.ts`. Same author-or-fallback pattern.
3. **Government.** Robin's named next agent. Fiscal policy — tax/transfers. There is a `government` holder (`world.government`) and `bridge/spend.ts` already references it. No fiscal gates yet; this is the most greenfield (gates may need building first). `model/author.ts` carries over unchanged.
4. **Entrepreneurs.** Invest/hire/price — higher call volume (several firms), so stage last; watch latency. Seams: `invest.ts`, `tech.ts` (`runTech` is already async + brain-wired as a veto; upgrade to author).
5. **A unified `--live` living-town run** so authored *lending* fires live, not just rate (point `runLive` at an `ignition`-style loop with `ctx.client`, or wire `runBankRates`+equity into one driver).

## The payoff that ties back to the comonadic conjecture

You cannot golden-pin an LLM's output, but the **recorded decision trace is
replayable and deterministic**, so you can sweep it for *policy invariants* with
the same `extend` machinery as `conservation_test.ts`: did the bank ever go
insolvent? ever propose a gate-refused action? did government respect a budget
across every step? The live trace can't host the comonad; the recording can. The
auditor of the model's judgment is the comonadic test layer.
