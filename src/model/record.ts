// record.ts — the determinism keystone for a live (LLM-driven) run.
//
// A live model is not a function: the same prompt need not give the same reply,
// and even at temperature 0 it is not byte-reproducible across runs or hosts. The
// economy's whole test and tuning apparatus — verify.sh's byte-identical replay,
// the conservation sweep, the welfare Store comonad — rests on the run being a
// deterministic function of its seed. So we quarantine the model the same way the
// sweep quarantines its one impure cell: we RECORD every reply on the live run,
// and REPLAY the recording with no network. The sim then becomes a deterministic
// function of (seed, recorded-reply-trace).
//
//   live:    recordingClient(wireClient, sink)  — call the model, append each reply
//   replay:  scriptedClient(recordedReplies)    — no network, same bytes
//
// Both are ModelClient, so the brain and every leaf are unchanged by the choice.

import type { ChatMessage, ModelClient } from "./client.ts";

/** A deterministic model double: the recorded replies, returned in call order.
 *  When the script is exhausted it repeats the last reply (a live run makes
 *  exactly as many calls as were recorded, so this only bites if the call
 *  sequence changed — which a divergent replay should surface, not hide). An
 *  empty script is an error: a replay with nothing to replay is a bug. */
export function scriptedClient(
  replies: readonly string[],
  name = "scripted",
): ModelClient {
  if (replies.length === 0) throw new Error("scriptedClient: no replies to replay");
  let i = 0;
  return {
    name,
    complete(_messages: readonly ChatMessage[]): Promise<string> {
      const reply = replies[Math.min(i, replies.length - 1)];
      i++;
      return Promise.resolve(reply);
    },
  };
}

/** Wrap any client so every reply is appended to `sink` in call order. The
 *  prompt is passed through untouched; only the reply is captured, because the
 *  reply is all a replay needs. Transparent: the wrapped client's behaviour is
 *  unchanged, so a live run is identical whether or not it is being recorded. */
export function recordingClient(
  inner: ModelClient,
  sink: (reply: string) => void,
): ModelClient {
  return {
    name: `recording:${inner.name}`,
    async complete(messages: readonly ChatMessage[]): Promise<string> {
      const reply = await inner.complete(messages);
      sink(reply);
      return reply;
    },
  };
}
