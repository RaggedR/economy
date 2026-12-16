// bankloan_test.ts — the bank AUTHORS its underwriting (phase 3). The model
// chooses principal/installment/term on the collateral the scripted policy
// picked; requestLoanGate disposes; no client or a refused proposal falls back
// to the scripted loanAsk; and a recorded authored loan replays identically.

import { assert, assertEquals, assertThrows } from "jsr:@std/assert@1";
import { openRig } from "./rig.ts";
import { runIgnition } from "./ignition.ts";
import { fixedClock, seededIds } from "../log/ids.ts";
import { metropolisSeed } from "../world/metropolis.ts";
import { loadWorld, saveWorld } from "../world/store.ts";
import { applyEffect } from "../world/world.ts";
import { planMineDeposits } from "../world/equity.ts";
import { depositMineGate } from "../world/gates.ts";
import { loanAsk } from "../world/policy.ts";
import { recordingClient, scriptedClient } from "../model/record.ts";
import type { ModelClient } from "../model/client.ts";
import type { HarnessCtx } from "./harness.ts";
import { decodeUnderwrite, loanAskLive } from "./bankloan.ts";

/** A world where loanAsk is non-null: a mine deposited at bank a opens the
 *  leverage ceiling, and an un-mortgaged entrepreneur owns an eligible house. */
async function setup(client?: ModelClient) {
  const dir = Deno.makeTempDirSync({ prefix: "econ-bankloan-" });
  const base = openRig(dir, metropolisSeed(), seededIds("bankloan-test"), fixedClock());
  const ctx: HarnessCtx = client ? { ...base, client } : base;
  await runIgnition(ctx, 1, { spend: true });

  let w = loadWorld(ctx.worldPath);
  const rentier = Object.keys(w.people).filter((id) => {
    const owns = Object.values(w.firms).some((f) => f.owner === id);
    const shop = Object.values(w.firms).some((f) =>
      f.owner === id && ["supermarket", "luxury", "nightclub"].includes(f.kind)
    );
    return owns && !shop;
  }).sort()[0];
  w.mines["m-seed"] = {
    id: "m-seed",
    material: "common",
    stock: 500,
    owner: rentier,
    depositedAt: null,
    lien: null,
  } as never;
  saveWorld(ctx.worldPath, w);

  w = loadWorld(ctx.worldPath);
  for (const d of planMineDeposits(w)) {
    const g = depositMineGate(w, d.mine, "a", d.shares);
    if (g.ok) w = applyEffect(w, g.effect);
  }
  saveWorld(ctx.worldPath, w);

  w = loadWorld(ctx.worldPath);
  const entre = Object.values(w.firms).find((f) =>
    ["supermarket", "luxury", "nightclub"].includes(f.kind) && !!w.people[f.owner]
  )!.owner;
  return { ctx, world: w, entre, dir };
}

Deno.test("decodeUnderwrite requires three positive integers", () => {
  assertEquals(decodeUnderwrite('{"amount":300,"installment":150,"months":2}'), {
    amount: 300,
    installment: 150,
    months: 2,
  });
  assertThrows(() => decodeUnderwrite('{"amount":300,"installment":150}'), Error, "months");
  assertThrows(() => decodeUnderwrite('{"amount":0,"installment":1,"months":1}'), Error, "amount");
  assertThrows(() => decodeUnderwrite('{"amount":1.5,"installment":1,"months":1}'), Error, "amount");
  assertThrows(() => decodeUnderwrite("no json"), Error, "no JSON");
});

Deno.test("no client: loanAskLive is exactly the scripted loanAsk", async () => {
  const { ctx, world, entre, dir } = await setup();
  try {
    const got = await loanAskLive(ctx, world, entre, "a");
    assertEquals(got, loanAsk(world, entre, "a")); // identical object, so scripted goldens never move
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test("the bank AUTHORS the loan within the gate's limits", async () => {
  // LTV limit is 500; 300 principal over 2 months of 150 covers it.
  const client = scriptedClient(['{"amount":300,"installment":150,"months":2}']);
  const { ctx, world, entre, dir } = await setup(client);
  try {
    const got = await loanAskLive(ctx, world, entre, "a");
    assert(got !== null);
    assertEquals(got!.amount, 300);
    assertEquals(got!.installment, 150);
    assertEquals(got!.months, 2);
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test("an authored loan over the LTV limit is refused by the gate, and we fall back", async () => {
  const client = scriptedClient(['{"amount":9999,"installment":9999,"months":1}']);
  const { ctx, world, entre, dir } = await setup(client);
  try {
    const got = await loanAskLive(ctx, world, entre, "a");
    assertEquals(got, loanAsk(world, entre, "a")); // over-LTV proposal → scripted fallback
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test("a recorded authored loan replays byte-identically", async () => {
  const emitted = '{"amount":250,"installment":50,"months":5}';
  const recorded: string[] = [];
  const fakeLive: ModelClient = { name: "fake-live", complete: () => Promise.resolve(emitted) };

  const live = await setup(recordingClient(fakeLive, (r) => recorded.push(r)));
  let liveAsk;
  try {
    liveAsk = await loanAskLive(live.ctx, live.world, live.entre, "a");
  } finally {
    Deno.removeSync(live.dir, { recursive: true });
  }
  assertEquals(recorded, [emitted]);

  const replay = await setup(scriptedClient(recorded));
  try {
    const replayAsk = await loanAskLive(replay.ctx, replay.world, replay.entre, "a");
    assertEquals(replayAsk, liveAsk);
  } finally {
    Deno.removeSync(replay.dir, { recursive: true });
  }
});
