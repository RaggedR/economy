// bankdividend_test.ts — the bank AUTHORS its dividend payout (phase 4). The
// model names a payout; dividendGate disposes. No live client, a decode failure
// after three strikes, or a payout beyond equity all fall back — decidePayout
// returns null, the signal for the caller to pay the full-equity default.

import { assertEquals, assertThrows } from "jsr:@std/assert@1";
import { openRig } from "./rig.ts";
import { fixedClock, seededIds } from "../log/ids.ts";
import { monthSeed } from "../world/seed.ts";
import { scriptedClient } from "../model/record.ts";
import type { ModelClient } from "../model/client.ts";
import type { HarnessCtx } from "./harness.ts";
import type { World } from "../world/types.ts";
import { decidePayout, decodePayout } from "./bankdividend.ts";

/** A bank a that is solvent (equity 100) and share-held (2 shares) — so the
 *  dividend gate is open and a payout up to 100 is affordable. */
function solvent(): World {
  const w = monthSeed();
  w.banks.a.equity = 100;
  w.banks.a.sharesOutstanding = 2;
  w.shares = { s1: { id: "s1", bank: "a", holder: "ada", units: 2 } };
  return w;
}

/** decidePayout reads only ctx.client (the world is passed in), so a bare rig is
 *  enough; the client is what each case varies. */
function ctxWith(client?: ModelClient): HarnessCtx {
  const dir = Deno.makeTempDirSync({ prefix: "econ-bankdiv-" });
  const base = openRig(dir, monthSeed(), seededIds("bankdiv-test"), fixedClock());
  return client ? { ...base, client } : base;
}

Deno.test("decodePayout: a non-negative integer, or it throws", () => {
  assertEquals(decodePayout('{"payout": 40}'), 40);
  assertEquals(decodePayout('{"payout": 0}'), 0);
  assertThrows(() => decodePayout('{"payout": -1}'));
  assertThrows(() => decodePayout('{"payout": 1.5}'));
  assertThrows(() => decodePayout('{"nope": 1}'));
});

Deno.test("decidePayout: no live client falls back (null)", async () => {
  assertEquals(await decidePayout(ctxWith(), solvent(), "a"), null);
});

Deno.test("decidePayout: an affordable authored payout is accepted", async () => {
  const ctx = ctxWith(scriptedClient(['{"payout": 40}']));
  assertEquals(await decidePayout(ctx, solvent(), "a"), 40);
});

Deno.test("decidePayout: a payout beyond equity is refused by the gate → fallback (null)", async () => {
  const ctx = ctxWith(scriptedClient(['{"payout": 999}']));
  assertEquals(await decidePayout(ctx, solvent(), "a"), null);
});

Deno.test("decidePayout: three undecodable replies exhaust the strikes → fallback (null)", async () => {
  const ctx = ctxWith(scriptedClient(["nope", "still nope", "nope again"]));
  assertEquals(await decidePayout(ctx, solvent(), "a"), null);
});
