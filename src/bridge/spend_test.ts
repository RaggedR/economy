// spend_test.ts — a brain veto during the discretionary spend pass is the
// household DECLINING to buy: it is skipped (and logged in the intent log), not
// thrown, so a live town does not abort when a household chooses not to spend.
// Without a brain a refusal is a gate refusal and still throws, so scripted runs
// are byte-identical. (The live --town run surfaced this: qwen refused a buy and
// the whole month aborted.)

import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import { openRig } from "./rig.ts";
import { runSpend } from "./spend.ts";
import { fixedClock, seededIds } from "../log/ids.ts";
import { metropolisSeed } from "../world/metropolis.ts";
import { modelBrain } from "../model/brain.ts";
import { scriptedClient } from "../model/record.ts";
import type { SpendOrder } from "../world/policy.ts";

function firstLiving(): string {
  const w = metropolisSeed();
  return Object.keys(w.people).filter((id) => w.people[id].alive).sort()[0];
}

/** A buy order the gate would refuse (no such listing). With a brain the model
 *  vetoes before the gate is ever reached; without one the gate refuses it. */
function order(person: string): SpendOrder {
  return {
    tag: "good",
    person,
    good: "luxuryFood",
    listing: "no-such-listing",
    qty: 1,
    reason: "buy luxury",
  };
}

Deno.test("runSpend: a brain veto is the household declining — skipped, not thrown", async () => {
  const dir = Deno.makeTempDirSync({ prefix: "econ-spend-" });
  const base = openRig(dir, metropolisSeed(), seededIds("spend-veto"), fixedClock());
  // A brain that refuses every shape: the household declines to buy.
  const brain = modelBrain(scriptedClient(['{"tag":"refused","reason":"not today"}']));
  const ctx = { ...base, brain };
  const acts = await runSpend(ctx, [order(firstLiving())]);
  assertEquals(acts.length, 0); // the declined order was skipped; the run did not throw
});

Deno.test("runSpend: without a brain, a gate refusal still throws (scripted byte-identical)", async () => {
  const dir = Deno.makeTempDirSync({ prefix: "econ-spend-" });
  const ctx = openRig(dir, metropolisSeed(), seededIds("spend-gate"), fixedClock());
  // No brain: the scripted path runs the fill against a non-existent listing,
  // the gate refuses, and runSpend throws — the policy ordered something illegal.
  await assertRejects(() => runSpend(ctx, [order(firstLiving())]));
});
