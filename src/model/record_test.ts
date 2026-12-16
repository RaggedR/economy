// record_test.ts — the record/replay keystone. A live run's replies, captured
// once, replay with no network and the same bytes, so a live sim is replayable
// as a deterministic function of its recorded reply-trace.

import { assertEquals, assertThrows } from "jsr:@std/assert@1";
import type { ChatMessage, ModelClient } from "./client.ts";
import { recordingClient, scriptedClient } from "./record.ts";
import { modelBrain } from "./brain.ts";

/** A stand-in for a live model: hands back a fixed list of replies in order,
 *  one per call. (On a real run these bytes are whatever qwen emitted.) */
function fakeLive(replies: string[]): ModelClient {
  let i = 0;
  return {
    name: "fake-live",
    complete(_m: readonly ChatMessage[]): Promise<string> {
      return Promise.resolve(replies[i++]);
    },
  };
}

const MSG: ChatMessage[] = [{ role: "user", text: "anything" }];

Deno.test("scriptedClient replays replies in call order", async () => {
  const c = scriptedClient(['{"tag":"commit"}', '{"tag":"refused","reason":"no"}']);
  assertEquals(await c.complete(MSG), '{"tag":"commit"}');
  assertEquals(await c.complete(MSG), '{"tag":"refused","reason":"no"}');
});

Deno.test("scriptedClient repeats the last reply when the script is exhausted", async () => {
  const c = scriptedClient(["only"]);
  assertEquals(await c.complete(MSG), "only");
  assertEquals(await c.complete(MSG), "only");
});

Deno.test("an empty script is an error, not a silent empty reply", () => {
  assertThrows(() => scriptedClient([]), Error, "no replies");
});

Deno.test("recordingClient is transparent and captures every reply in order", async () => {
  const log: string[] = [];
  const live = recordingClient(fakeLive(["a", "b", "c"]), (r) => log.push(r));
  assertEquals(await live.complete(MSG), "a");
  assertEquals(await live.complete(MSG), "b");
  assertEquals(await live.complete(MSG), "c");
  assertEquals(log, ["a", "b", "c"]); // the recording a replay will feed back
});

Deno.test("THE KEYSTONE: a recorded live session replays byte-identically", async () => {
  // A live session emits some replies (here, whatever a model would have said).
  const emitted = [
    '{"tag":"commit"}',
    '{"tag":"refused","reason":"books are stressed"}',
    '{"tag":"commit"}',
  ];

  // Live pass: run through the recording wrapper, capturing the trace.
  const recorded: string[] = [];
  const liveClient = recordingClient(fakeLive([...emitted]), (r) => recorded.push(r));
  const liveOut: string[] = [];
  for (let k = 0; k < emitted.length; k++) liveOut.push(await liveClient.complete(MSG));

  // Replay pass: no network, driven by the recording.
  const replayClient = scriptedClient(recorded);
  const replayOut: string[] = [];
  for (let k = 0; k < emitted.length; k++) replayOut.push(await replayClient.complete(MSG));

  assertEquals(recorded, emitted); // the trace is exactly what the model emitted
  assertEquals(replayOut, liveOut); // and replay reproduces it byte-for-byte
});

Deno.test("the keystone holds through the brain: identical decisions live vs replay", async () => {
  const emitted = ['{"tag":"commit"}', '{"tag":"refused","reason":"no collateral"}'];

  const recorded: string[] = [];
  const liveBrain = modelBrain(recordingClient(fakeLive([...emitted]), (r) => recorded.push(r)));
  const liveReplies = [
    await liveBrain.reply("bank-a", { tag: "postLoanRate", bank: "a", rate: 5 }),
    await liveBrain.reply("bank-a", { tag: "postLoanRate", bank: "a", rate: 6 }),
  ];

  const replayBrain = modelBrain(scriptedClient(recorded));
  const replayReplies = [
    await replayBrain.reply("bank-a", { tag: "postLoanRate", bank: "a", rate: 5 }),
    await replayBrain.reply("bank-a", { tag: "postLoanRate", bank: "a", rate: 6 }),
  ];

  assertEquals(replayReplies, liveReplies); // same parsed decisions, no network on replay
});
