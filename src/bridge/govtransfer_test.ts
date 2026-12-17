// govtransfer_test.ts — the GOVERNMENT AUTHORS its fiscal transfer (phase 5).
// The treasury names a per-household amount; transferGate disposes. No live
// client, a decode failure after three strikes, or a payout beyond the budget
// all fall back (decideTransfer returns null) to no transfer. And a transfer
// authored on --live actually fires through the month loop, landing in the
// journal.

import { assert, assertEquals, assertThrows } from "jsr:@std/assert@1";
import { openRig } from "./rig.ts";
import { runIgnition } from "./ignition.ts";
import { fixedClock, seededIds } from "../log/ids.ts";
import { metropolisSeed } from "../world/metropolis.ts";
import { loadWorld, saveWorld } from "../world/store.ts";
import { applyEffect } from "../world/world.ts";
import { type GateResult, payGate } from "../world/gates.ts";
import { scriptedClient } from "../model/record.ts";
import type { ModelClient } from "../model/client.ts";
import type { Effect, World } from "../world/types.ts";
import type { HarnessCtx } from "./harness.ts";
import { decideTransfer, decodeTransfer } from "./govtransfer.ts";

function held(g: GateResult): Effect {
  if (!g.ok) throw new Error(`expected ok, got: ${g.reason}`);
  return g.effect;
}

/** A town whose treasury holds a budget. decideTransfer only reads the world and
 *  the gate (no applyEffect), so setting deposits directly is sound here. */
function funded(budget = 1000): World {
  const w = metropolisSeed();
  w.government.deposits = { a: budget, b: 0 };
  return w;
}

function ctxWith(client?: ModelClient): HarnessCtx {
  const dir = Deno.makeTempDirSync({ prefix: "econ-govxfer-" });
  const base = openRig(dir, metropolisSeed(), seededIds("govxfer-test"), fixedClock());
  return client ? { ...base, client } : base;
}

Deno.test("decodeTransfer: a non-negative integer, or it throws", () => {
  assertEquals(decodeTransfer('{"transfer": 7}'), 7);
  assertEquals(decodeTransfer('{"transfer": 0}'), 0);
  assertThrows(() => decodeTransfer('{"transfer": -1}'));
  assertThrows(() => decodeTransfer('{"transfer": 2.5}'));
  assertThrows(() => decodeTransfer('{"nope": 1}'));
});

Deno.test("decideTransfer: no live client falls back (null)", async () => {
  assertEquals(await decideTransfer(ctxWith(), funded()), null);
});

Deno.test("decideTransfer: an affordable authored amount is accepted", async () => {
  const ctx = ctxWith(scriptedClient(['{"transfer": 3}']));
  assertEquals(await decideTransfer(ctx, funded()), 3);
});

Deno.test("decideTransfer: an amount beyond the budget is refused by the gate → fallback (null)", async () => {
  const ctx = ctxWith(scriptedClient(['{"transfer": 100000}']));
  assertEquals(await decideTransfer(ctx, funded(10)), null);
});

Deno.test("decideTransfer: three undecodable replies exhaust the strikes → fallback (null)", async () => {
  const ctx = ctxWith(scriptedClient(["nope", "still nope", "nope again"]));
  assertEquals(await decideTransfer(ctx, funded()), null);
});

Deno.test("an authored transfer fires through the month loop and lands in the journal", async () => {
  // Fund the treasury legally (a household pays tax) so the starting world
  // reconciles, then run one --live month with the government authoring a
  // per-head transfer of 1.
  const ctx = ctxWith(scriptedClient(['{"transfer": 1}']));
  let w = loadWorld(ctx.worldPath);
  const living = Object.keys(w.people).filter((id) => w.people[id].alive).sort();
  // Pick the richest household to pay `living` into the treasury — enough for a
  // per-head transfer of 1 to everyone.
  const payer =
    living.slice().sort((a, b) =>
      (w.people[b].deposits.a + w.people[b].deposits.b) -
      (w.people[a].deposits.a + w.people[a].deposits.b)
    )[0];
  w = applyEffect(w, held(payGate(w, payer, w.government.id, living.length, "tax")));
  saveWorld(ctx.worldPath, w);
  const govBefore = w.government.deposits.a + w.government.deposits.b;

  await runIgnition(ctx, 1, { transfer: true });

  const journal = Deno.readTextFileSync(ctx.journalPath)
    .split("\n").filter(Boolean).map((l) => JSON.parse(l));
  assert(
    journal.some((e) => e.effect === "transfer"),
    "a transfer effect was committed to the journal",
  );
  // The government funded exactly the stimulus (living × 1); nothing else in a
  // transfer-only month touches the treasury.
  const after = loadWorld(ctx.worldPath);
  const govAfter = after.government.deposits.a + after.government.deposits.b;
  assertEquals(govBefore - govAfter, living.length);
});
