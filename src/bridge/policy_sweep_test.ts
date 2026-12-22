// policy_sweep_test.ts — the comonadic AUDITOR of the model's judgment.
//
// conservation_test.ts turns the Store comonad on a trace of WORLDS to prove a
// transition law of the dynamics (net worth never rises). This turns the same
// comonad on a trace of DECISIONS to prove a transition law of the POLICY: the
// one invariant the whole LLM-agent design rests on —
//
//   THE MODEL PROPOSES, THE GATE DISPOSES.
//   A gate-refused proposal is refused and logged, never applied.
//
// A live model is not a function, so its judgment cannot be golden-pinned. But a
// recorded reply trace replays deterministically (model/record.ts), so a scripted
// client stands in for "the model's recorded judgment" — here a sequence of
// government transfer proposals that INCLUDES a reckless one (an amount far beyond
// the treasury). We run the REAL policy (`decideTransfer`) and the REAL gate
// (`transferGate`) over it, capture the world after each step, and sweep the trace
// with `extend` to prove:
//
//   (1) FIREWALL  — on every step whose proposal the gate refused, the treasury is
//                   unchanged from its predecessor. The reckless proposal moved
//                   nothing. (A transition law → `extend`, not `map`.)
//   (2) BUDGET    — the treasury never goes negative across any step.
//   (3) FAITHFUL  — an accepted transfer of `amount` drops the treasury by exactly
//                   amount × (living households). The gate's effect is applied as
//                   stated, no more and no less.
//
// Determinism — a seeded world, a fixed clock, a scripted client — is what makes
// the trace readout a function, which is what makes the comonad laws hold. The
// live trace cannot host the comonad; the recording can. That is the payoff.

import { assert, assertEquals } from "jsr:@std/assert@1";
import { openRig } from "./rig.ts";
import { fixedClock, seededIds } from "../log/ids.ts";
import { metropolisSeed } from "../world/metropolis.ts";
import { applyEffect } from "../world/world.ts";
import { type GateResult, payGate, transferGate } from "../world/gates.ts";
import { scriptedClient } from "../model/record.ts";
import type { ModelClient } from "../model/client.ts";
import type { Effect, World } from "../world/types.ts";
import type { HarnessCtx } from "./harness.ts";
import { decideTransfer } from "./govtransfer.ts";
import { extend, experiment, extract, peek, type Store, store } from "../analysis/store.ts";

const treasury = (w: World): number => w.government.deposits.a + w.government.deposits.b;
const living = (w: World): number => Object.values(w.people).filter((p) => p.alive).length;

function ctxWith(client: ModelClient): HarnessCtx {
  const dir = Deno.makeTempDirSync({ prefix: "econ-policy-sweep-" });
  return { ...openRig(dir, metropolisSeed(), seededIds("policy"), fixedClock()), client };
}

function held(g: GateResult): Effect {
  if (!g.ok) throw new Error(g.reason);
  return g.effect;
}

/** A metropolis whose treasury holds `budget`, funded LEGALLY: the richest
 *  household pays it in (a conserved move), so applyEffect's money-conservation
 *  invariant holds through the whole trace. Minting the treasury out of nothing
 *  trips the LeakError — the same discipline govtransfer_test follows. */
function funded(budget: number): World {
  let w = metropolisSeed();
  const payer = Object.keys(w.people)
    .filter((id) => w.people[id].alive)
    .sort((a, b) =>
      (w.people[b].deposits.a + w.people[b].deposits.b) -
      (w.people[a].deposits.a + w.people[a].deposits.b)
    )[0];
  w = applyEffect(w, held(payGate(w, payer, w.government.id, budget, "tax")));
  return w;
}

type Step = { proposed: number; accepted: boolean; world: World };

/** Run the real government policy + gate over a scripted sequence of proposals,
 *  returning the genesis world's step then one Step per proposal. The reckless
 *  proposal (far beyond budget) is refused by the gate and leaves the world
 *  untouched — exactly what the sweep then proves, position-independently. */
async function decisionTrace(budget: number, proposals: readonly number[]): Promise<Step[]> {
  const ctx = ctxWith(scriptedClient(proposals.map((n) => `{"transfer": ${n}}`)));
  let w = funded(budget);
  const steps: Step[] = [{ proposed: -1, accepted: false, world: w }]; // genesis
  for (const proposed of proposals) {
    const amount = await decideTransfer(ctx, w); // author → gate; null = refused/none
    if (amount !== null) w = applyEffect(w, okEffect(w, amount));
    steps.push({ proposed, accepted: amount !== null, world: w });
  }
  return steps;
}

function okEffect(w: World, amount: number) {
  const g = transferGate(w, amount);
  if (!g.ok) throw new Error(`expected an accepted transfer, got refused: ${g.reason}`);
  return g.effect;
}

Deno.test("policy sweep: the gate is a firewall across the whole decision trace", async () => {
  // Budget 300, 75 living, so a per-head transfer of 1 (cost 75) is affordable
  // three times over. The 100000 is the reckless proposal the gate must refuse
  // mid-trace — amount × living dwarfs any budget.
  const proposals = [1, 1, 100000, 1];
  const steps = await decisionTrace(300, proposals);
  assertEquals(steps.length, proposals.length + 1); // genesis + one per proposal

  // Confirm the trace actually exercises a gate refusal — a sweep that never
  // sees a reckless proposal proves nothing about the firewall.
  const head = living(steps[0].world);
  assert(steps[3].proposed === 100000 && !steps[3].accepted, "the reckless proposal was refused");

  // The trace as a Store over step indices; the readout is a total (clamped)
  // function, so `peek` is deterministic and the comonad laws hold.
  const at = (i: number) => steps[Math.max(0, Math.min(steps.length - 1, i))];
  const w: Store<number, Step> = store<number, Step>(at, 0);

  // The kernel reads the step ENDING at the focus: it peeks one position back.
  // Needing the predecessor is precisely why this is `extend`, not `map`.
  type Audit = { at: number; accepted: boolean; proposed: number; dTreasury: number };
  const audit = (v: Store<number, Step>): Audit => ({
    at: v.pos,
    accepted: extract(v).accepted,
    proposed: extract(v).proposed,
    dTreasury: treasury(extract(v).world) - treasury(peek(v.pos - 1, v).world),
  });

  const audits = experiment((_) => [1, 2, 3, 4], extend(audit, w));

  for (const a of audits) {
    if (!a.accepted) {
      // (1) FIREWALL: a refused proposal moved nothing — the heart of the design.
      assertEquals(a.dTreasury, 0, `refused proposal at step ${a.at} changed the treasury by ${a.dTreasury}`);
    } else {
      // (3) FAITHFUL: an accepted transfer drops the treasury by exactly
      //     amount × living — the gate's effect, applied as stated.
      assertEquals(
        a.dTreasury,
        -a.proposed * head,
        `accepted transfer at step ${a.at} moved ${a.dTreasury}, not ${-a.proposed * head}`,
      );
    }
    // (2) BUDGET: the treasury never goes negative, at any step.
    assert(treasury(at(a.at).world) >= 0, `treasury went negative at step ${a.at}`);
  }
});
