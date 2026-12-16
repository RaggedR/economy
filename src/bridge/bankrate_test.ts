// bankrate_test.ts — the first AUTHORED decision. The model chooses the bank's
// loan rate; the gate disciplines it; the scripted policy is the fallback; and a
// recorded authored rate replays byte-identically.

import { assert, assertEquals, assertThrows } from "jsr:@std/assert@1";
import { fixedClock, seededIds } from "../log/ids.ts";
import { storySeed } from "../world/seed.ts";
import { loadWorld } from "../world/store.ts";
import { nextLoanRate } from "../world/policy.ts";
import { recordingClient, scriptedClient } from "../model/record.ts";
import type { ModelClient } from "../model/client.ts";
import type { HarnessCtx } from "./harness.ts";
import { openRig } from "./rig.ts";
import { decodeRate, runBankRate } from "./bankrate.ts";

function rig(client?: ModelClient): { ctx: HarnessCtx; dir: string } {
  const dir = Deno.makeTempDirSync({ prefix: "econ-rate-" });
  const base = openRig(dir, storySeed(), seededIds("rate"), fixedClock());
  return { ctx: client ? { ...base, client } : base, dir };
}

Deno.test("decodeRate accepts an integer rate and rejects everything else", () => {
  assertEquals(decodeRate('{"rate": 7}'), 7);
  assertEquals(decodeRate('here you go: {"rate": 0} thanks'), 0); // prose around the object is ignored
  assertThrows(() => decodeRate('{"rate": 5.5}'), Error, "integer");
  assertThrows(() => decodeRate('{"rate": -1}'), Error, "outside");
  assertThrows(() => decodeRate("no json here"), Error, "no JSON");
});

Deno.test("the model AUTHORS the rate and the gate applies it", async () => {
  const { ctx, dir } = rig(scriptedClient(['{"rate": 7}']));
  try {
    const out = await runBankRate(ctx, "a");
    assertEquals(out.authored, true);
    assertEquals(out.rate, 7);
    assertEquals(out.outcome.ok, true);
    assertEquals(loadWorld(ctx.worldPath).banks.a.loanRate, 7); // the world actually moved
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test("no client: the scripted policy is the fallback", async () => {
  const { ctx, dir } = rig(); // no ctx.client
  try {
    const expected = nextLoanRate(loadWorld(ctx.worldPath), "a");
    const out = await runBankRate(ctx, "a");
    assertEquals(out.authored, false);
    assertEquals(out.rate, expected);
    assertEquals(out.outcome.ok, true);
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test("a malformed reply falls back after three strikes", async () => {
  const { ctx, dir } = rig(scriptedClient(["not json at all"]));
  try {
    const expected = nextLoanRate(loadWorld(ctx.worldPath), "a");
    const out = await runBankRate(ctx, "a");
    assertEquals(out.authored, false); // the model never produced a valid order
    assertEquals(out.rate, expected);
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test("an out-of-contract rate is refused by the decoder, and we fall back", async () => {
  const { ctx, dir } = rig(scriptedClient(['{"rate": 99999}']));
  try {
    const expected = nextLoanRate(loadWorld(ctx.worldPath), "a");
    const out = await runBankRate(ctx, "a");
    assertEquals(out.authored, false); // 99999 is outside the band → decode throws → fallback
    assertEquals(out.rate, expected);
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test("a recorded authored rate replays byte-identically (determinism preserved)", async () => {
  // Live pass: a recording wrapper captures whatever the model said.
  const recorded: string[] = [];
  const fakeLive: ModelClient = {
    name: "fake-live",
    complete: () => Promise.resolve('{"rate": 9}'),
  };
  const live = rig(recordingClient(fakeLive, (r) => recorded.push(r)));
  let liveRate: number, liveWorldRate: number;
  try {
    const out = await runBankRate(live.ctx, "a");
    liveRate = out.rate;
    liveWorldRate = loadWorld(live.ctx.worldPath).banks.a.loanRate;
    assertEquals(out.authored, true);
  } finally {
    Deno.removeSync(live.dir, { recursive: true });
  }

  assertEquals(recorded, ['{"rate": 9}']); // the trace a replay will feed back

  // Replay pass: no network, driven by the recording.
  const replay = rig(scriptedClient(recorded));
  try {
    const out = await runBankRate(replay.ctx, "a");
    assertEquals(out.rate, liveRate);
    assertEquals(loadWorld(replay.ctx.worldPath).banks.a.loanRate, liveWorldRate);
  } finally {
    Deno.removeSync(replay.dir, { recursive: true });
  }
});
