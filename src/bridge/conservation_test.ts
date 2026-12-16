// conservation_test.ts — the `extend` half of the harness.
//
// harness_test.ts sweeps a POINTWISE invariant over the story trace:
// `instrumentSums(world) === 0` says each state's books balance. That is a
// `map` — it reads one world and nothing around it. A conservation law is
// different in kind: it relates a world to its PREDECESSOR, so it is `extend`,
// not `map`. The sweep harness (sweep.ts) already learned this distinction for
// tuning — `map` is blind to the neighbourhood, `extend` is defined by it. Here
// we turn the same comonad on the test trace.
//
//   publicNetWorth(w) = moneySupply(w) − bankLoans(w)
//
// Two transition laws, swept over every adjacent pair of the story:
//   (1) Credit is net-worth-neutral. A step that changes bank loans outstanding
//       leaves publicNetWorth unchanged — a loan is a deposit AND an equal debt.
//   (2) The only leak is interest. publicNetWorth never rises, and over the
//       whole story it falls by exactly the interest paid to the banks.
//
// Neither follows from `instrumentSums === 0`, which holds at every step here no
// matter what the transition between steps did. A future change that let lending
// mint net worth (a deposit with no matching debt), or that leaked base money
// upward, would pass the pointwise sweep and fail this one.

import { assert, assertEquals } from "jsr:@std/assert@1";
import { fixedClock, seededIds } from "../log/ids.ts";
import { storySeed } from "../world/seed.ts";
import { loadWorld } from "../world/store.ts";
import { moneySupply } from "../world/world.ts";
import type { World } from "../world/types.ts";
import { openRig } from "./rig.ts";
import { playStory, story } from "./story.ts";
import { extend, experiment, extract, peek, type Store, store } from "../analysis/store.ts";

function bankLoans(w: World): number {
  return w.banks.a.loansOutstanding + w.banks.b.loansOutstanding;
}

/** The public sector's net financial worth: deposits it holds, less the bank
 *  debt it owes. Pure payments move it between holders; credit creation adds a
 *  deposit and an equal debt; only interest paid to a bank removes it. */
function publicNetWorth(w: World): number {
  return moneySupply(w) - bankLoans(w);
}

/** The whole trace as a list: the genesis world (index 0) then the world after
 *  each of the five story steps (indices 1..5). Deterministic — seeded RNG and
 *  a fixed clock — which is exactly what makes the Store readout a function. */
function trace(): World[] {
  const dir = Deno.makeTempDirSync({ prefix: "econ-cons-" });
  try {
    const ctx = openRig(dir, storySeed(), seededIds("economy"), fixedClock());
    const worlds: World[] = [loadWorld(ctx.worldPath)];
    playStory(ctx, (w) => worlds.push(w));
    return worlds;
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
}

Deno.test("conservation sweep: publicNetWorth across the trace is an `extend`, not a `map`", () => {
  const worlds = trace();
  assertEquals(worlds.length, 6); // genesis + 5 steps

  // The trace as a Store over step indices. The readout is a total function
  // (clamped array lookup), so `peek` is deterministic and the comonad laws
  // hold — the same hinge the tuning sweep turns on.
  const at = (i: number) => worlds[Math.max(0, Math.min(worlds.length - 1, i))];
  const w: Store<number, World> = store<number, World>(at, 0);

  // The kernel reads the change across the step ENDING at the focus: it peeks
  // one position back. Needing the neighbour is precisely why this is `extend`
  // and could not be `map`, which sees a single world.
  type Delta = { at: number; dNet: number; dLoan: number };
  const delta = (v: Store<number, World>): Delta => ({
    at: v.pos,
    dNet: publicNetWorth(extract(v)) - publicNetWorth(peek(v.pos - 1, v)),
    dLoan: bankLoans(extract(v)) - bankLoans(peek(v.pos - 1, v)),
  });

  // Sweep the kernel over every adjacent pair (the five transitions 1..5).
  const deltas = experiment((_) => [1, 2, 3, 4, 5], extend(delta, w));

  for (const d of deltas) {
    // (1) Credit is net-worth-neutral: when bank loans move, net worth does not.
    if (d.dLoan !== 0) {
      assertEquals(d.dNet, 0, `credit transition at index ${d.at} changed net worth by ${d.dNet}`);
    }
    // (2) The only leak is interest: net worth never rises across a step.
    assert(d.dNet <= 0, `net worth rose at index ${d.at} by ${d.dNet}`);
  }

  // Closing identity: over the whole story, public net worth falls by exactly
  // the interest paid to the banks — cross-bank 100, then home 40.
  const start = publicNetWorth(worlds[0]);
  const end = publicNetWorth(worlds[worlds.length - 1]);
  assertEquals(start - end, story.crossInterest + story.interest);
});
