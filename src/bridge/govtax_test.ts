// govtax_test.ts — the GOVERNMENT AUTHORS its sales tax rate (phase 6). The
// treasury names a per-unit rate; the per-firm assessTaxGate disposes each
// assessment. No live client, a decode failure after three strikes, or a rate
// out of band all fall back (decideTaxRate returns null) to no assessment. And a
// rate authored on --live actually fires through the month loop, assessing firms
// with sales and funding the treasury via the fold.

import { assert, assertEquals, assertThrows } from "jsr:@std/assert@1";
import { openRig } from "./rig.ts";
import { runIgnition } from "./ignition.ts";
import { fixedClock, seededIds } from "../log/ids.ts";
import { metropolisSeed } from "../world/metropolis.ts";
import { loadWorld, saveWorld } from "../world/store.ts";
import { scriptedClient } from "../model/record.ts";
import type { ModelClient } from "../model/client.ts";
import type { HarnessCtx } from "./harness.ts";
import type { World } from "../world/types.ts";
import { decideTaxRate, decodeTaxRate } from "./govtax.ts";

function ctxWith(client?: ModelClient): HarnessCtx {
  const dir = Deno.makeTempDirSync({ prefix: "econ-govtax-" });
  const base = openRig(dir, metropolisSeed(), seededIds("govtax-test"), fixedClock());
  return client ? { ...base, client } : base;
}

const town: World = metropolisSeed();

Deno.test("decodeTaxRate: a non-negative integer in band, or it throws", () => {
  assertEquals(decodeTaxRate('{"rate": 4}'), 4);
  assertEquals(decodeTaxRate('{"rate": 0}'), 0);
  assertThrows(() => decodeTaxRate('{"rate": -1}'));
  assertThrows(() => decodeTaxRate('{"rate": 1.5}'));
  assertThrows(() => decodeTaxRate('{"rate": 101}')); // out of the 0..100 band
  assertThrows(() => decodeTaxRate('{"nope": 1}'));
});

Deno.test("decideTaxRate: no live client falls back (null)", async () => {
  assertEquals(await decideTaxRate(ctxWith(), town), null);
});

Deno.test("decideTaxRate: an in-band authored rate is accepted", async () => {
  const ctx = ctxWith(scriptedClient(['{"rate": 2}']));
  assertEquals(await decideTaxRate(ctx, town), 2);
});

Deno.test("decideTaxRate: three out-of-band replies exhaust the strikes → fallback (null)", async () => {
  const ctx = ctxWith(
    scriptedClient(['{"rate": 500}', '{"rate": 500}', '{"rate": 500}']),
  );
  assertEquals(await decideTaxRate(ctx, town), null);
});

Deno.test("an authored tax rate fires through the month loop, funding the treasury", async () => {
  const ctx = ctxWith(scriptedClient(['{"rate": 2}']));
  const w = loadWorld(ctx.worldPath);
  // Give one firm sales so there is something to tax; the rest sold nothing and
  // are a quiet skip (amount 0).
  const firmId = Object.keys(w.firms).sort().find((id) => !w.firms[id].folded)!;
  w.firms[firmId].salesLastMonth = 3;
  saveWorld(ctx.worldPath, w);
  const govBefore = w.government.deposits.a + w.government.deposits.b;

  await runIgnition(ctx, 1, { tax: true });

  const journal = Deno.readTextFileSync(ctx.journalPath)
    .split("\n").filter(Boolean).map((l) => JSON.parse(l));
  assert(
    journal.some((e) => e.effect === "assessTax"),
    "a tax assessment was committed to the journal",
  );
  // The fold collected the freshly assessed tax to the treasury this same month.
  const after = loadWorld(ctx.worldPath);
  assert(
    (after.government.deposits.a + after.government.deposits.b) > govBefore,
    "the treasury was funded by the authored tax",
  );
});
