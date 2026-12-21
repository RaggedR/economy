// techstrategy_test.ts — the ENTREPRENEUR AUTHORS its strategy (phase 7).
// A tech firm names one of stay/expand/upgrade; strategyGate disposes. No live
// client, a non-tech or folded firm, a firm with no delivered line (nothing to
// decide), a decode failure after three strikes, or a gate refusal all fall
// back (decideStrategy returns null) to no strategy. And a strategy authored on
// --live actually fires through the month loop, posting the firm's offers and
// landing in the journal.

import { assert, assertEquals, assertThrows } from "jsr:@std/assert@1";
import { openRig } from "./rig.ts";
import { runIgnition } from "./ignition.ts";
import { fixedClock, seededIds } from "../log/ids.ts";
import { metropolisSeed } from "../world/metropolis.ts";
import { loadWorld, saveWorld } from "../world/store.ts";
import { scriptedClient } from "../model/record.ts";
import type { ModelClient } from "../model/client.ts";
import type { Id, World } from "../world/types.ts";
import type { HarnessCtx } from "./harness.ts";
import { producerHeat } from "./invest.ts";
import { decideStrategy, decodeStrategy, strategyPrompt } from "./techstrategy.ts";

/** A client that fails if the model is ever consulted — a sentinel for the
 *  short-circuit paths (no line, not a tech firm) that must not spend a call.
 *  `scriptedClient([])` cannot serve: an empty script throws at construction. */
const neverCalled: ModelClient = {
  name: "never-called",
  complete() {
    throw new Error("the model was consulted when it should not have been");
  },
};

function ctxWith(client?: ModelClient): HarnessCtx {
  const dir = Deno.makeTempDirSync({ prefix: "econ-techstrat-" });
  const base = openRig(dir, metropolisSeed(), seededIds("techstrat-test"), fixedClock());
  return client ? { ...base, client } : base;
}

function firstTechFirm(w: World): Id {
  return Object.values(w.firms).filter((f) => f.kind === "tech").map((f) => f.id).sort()[0];
}

function firstNonTechFirm(w: World): Id {
  return Object.values(w.firms).filter((f) => f.kind !== "tech").map((f) => f.id).sort()[0];
}

/** Give a firm a delivered line by placing one generation-0 machine it built,
 *  the only thing `currentLine` reads. Mutates and returns the world. */
function giveLine(w: World, firm: Id): World {
  const id = `m-${firm}-seed`;
  w.machines[id] = { id, type: "retail", generation: 0, owner: firm, builder: firm };
  return w;
}

Deno.test("producerHeat: sums each producer's recent sellouts within the window", () => {
  const tracker = { history: { "shop-01": [1, 0, 1, 1], "club-01": [0, 1] } };
  // window 2: shop's last two (1+1) + club's last two (0+1) = 3.
  assertEquals(producerHeat(tracker, 2), 3);
  // window 10 (longer than history): everything — shop 3 + club 1 = 4.
  assertEquals(producerHeat(tracker, 10), 4);
  assertEquals(producerHeat({ history: {} }, 3), 0);
});

Deno.test("strategyPrompt: the demand line appears only when heat is supplied", () => {
  const w = giveLine(metropolisSeed(), firstTechFirm(metropolisSeed()));
  const firm = firstTechFirm(w);
  const withHeat = strategyPrompt(w, firm, 5)[1].text;
  const withoutHeat = strategyPrompt(w, firm)[1].text;
  const zeroHeat = strategyPrompt(w, firm, 0)[1].text;
  assert(withHeat.includes("sold out 5 times"), "the demand signal names the heat");
  assert(!withoutHeat.includes("sold out"), "no demand line without a tracker");
  // Zero downstream demand is not an upside to present — the firm sees the plain
  // case, not a (false) claim of unmet demand.
  assert(!zeroHeat.includes("sold out"), "no demand line when heat is zero");
  // The cost caveat lives in the system prompt and is always present.
  assert(strategyPrompt(w, firm)[0].text.includes("must be able to fund"));
});

Deno.test("decodeStrategy: one of the three words, or it throws", () => {
  assertEquals(decodeStrategy('{"mode": "stay"}'), "stay");
  assertEquals(decodeStrategy('{"mode": "expand"}'), "expand");
  assertEquals(decodeStrategy('{"mode": "upgrade"}'), "upgrade");
  assertThrows(() => decodeStrategy('{"mode": "grow"}'));
  assertThrows(() => decodeStrategy('{"mode": 1}'));
  assertThrows(() => decodeStrategy('{"nope": "stay"}'));
});

Deno.test("decideStrategy: no live client falls back (null)", async () => {
  const w = giveLine(metropolisSeed(), firstTechFirm(metropolisSeed()));
  assertEquals(await decideStrategy(ctxWith(), w, firstTechFirm(w)), null);
});

Deno.test("decideStrategy: a non-tech firm falls back (null), no model call", async () => {
  // neverCalled throws if the model is reached, so null proves no call was made.
  const w = metropolisSeed();
  const ctx = ctxWith(neverCalled);
  assertEquals(await decideStrategy(ctx, w, firstNonTechFirm(w)), null);
});

Deno.test("decideStrategy: a tech firm with no delivered line falls back (null), no model call", async () => {
  const w = metropolisSeed(); // fresh town: every machine is indigenous-built
  const ctx = ctxWith(neverCalled);
  assertEquals(await decideStrategy(ctx, w, firstTechFirm(w)), null);
});

Deno.test("decideStrategy: a lined tech firm's authored mode is accepted", async () => {
  const w = giveLine(metropolisSeed(), firstTechFirm(metropolisSeed()));
  const ctx = ctxWith(scriptedClient(['{"mode": "upgrade"}']));
  assertEquals(await decideStrategy(ctx, w, firstTechFirm(w)), "upgrade");
});

Deno.test("decideStrategy: three undecodable replies exhaust the strikes → fallback (null)", async () => {
  const w = giveLine(metropolisSeed(), firstTechFirm(metropolisSeed()));
  const ctx = ctxWith(scriptedClient(["nope", "still nope", "nope again"]));
  assertEquals(await decideStrategy(ctx, w, firstTechFirm(w)), null);
});

Deno.test("an authored strategy fires through the month loop and lands in the journal", async () => {
  // Give exactly one tech firm a line, so commitStrategy makes exactly one model
  // call (the five line-less tech firms short-circuit to null with no call).
  const ctx = ctxWith(scriptedClient(['{"mode": "expand"}']));
  const firm = firstTechFirm(loadWorld(ctx.worldPath));
  saveWorld(ctx.worldPath, giveLine(loadWorld(ctx.worldPath), firm));
  const before = loadWorld(ctx.worldPath).listings.filter((l) => l.seller === firm).length;

  await runIgnition(ctx, 1, { strategy: true });

  const journal = Deno.readTextFileSync(ctx.journalPath)
    .split("\n").filter(Boolean).map((l) => JSON.parse(l));
  assert(
    journal.some((e) => e.effect === "strategy"),
    "a strategy effect was committed to the journal",
  );
  // `expand` posts a new job listing for the firm, so its listing count grows.
  const after = loadWorld(ctx.worldPath).listings.filter((l) => l.seller === firm).length;
  assert(after > before, `the firm posted a new offer (${before} → ${after})`);
});
