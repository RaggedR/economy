// author.ts — turn an untyped oracle into a typed decision, or nothing.
//
// The veto brain (brain.ts) only confirms a pre-chosen shape. A policy that
// AUTHORS terms — the bank choosing its own loan rate — needs the model to emit
// structured fields, which must then be decoded against a strict contract. A
// reply that does not decode is retried with a complaint; after `strikes` the
// author returns null, and the caller falls back to its deterministic policy.
// Never default an unchecked value into a checked-looking one: decode throws,
// the loop retries, and exhaustion is an explicit null, not a guess.
//
// This is the generic core (no economics). A domain policy supplies the prompt
// and the decoder; the gate downstream remains the real discipline — the model
// proposes, the gate disposes.

import type { ChatMessage, ModelClient } from "./client.ts";

/** A decoder turns a raw reply into T, or THROWS with a usable message. */
export type Decoder<T> = (raw: string) => T;

/** The first balanced JSON object in a reply, parsed. Prose around it is
 *  ignored. Throws if there is no object or it does not parse — the decoder's
 *  first line of defence. */
export function firstJson(raw: string): Record<string, unknown> {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("no JSON object in the reply");
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.slice(start, end + 1));
  } catch {
    throw new Error("the JSON object did not parse");
  }
  if (typeof parsed !== "object" || parsed === null) throw new Error("reply is not an object");
  return parsed as Record<string, unknown>;
}

/** Ask the model, decode, and on a decode failure retry with a complaint, up to
 *  `strikes` attempts. Returns the decoded decision, or null when the model
 *  cannot produce a valid one — the signal for the caller to fall back. Each
 *  attempt is one `complete` call, so each is recorded (and so replays). */
export async function author<T>(
  client: ModelClient,
  messages: readonly ChatMessage[],
  decode: Decoder<T>,
  strikes = 3,
): Promise<T | null> {
  let convo = [...messages];
  for (let attempt = 0; attempt < strikes; attempt++) {
    const raw = await client.complete(convo);
    try {
      return decode(raw);
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      // Roles are system|user only, so the complaint is a user turn; the model
      // does not see its own prior reply echoed, only what was wrong with it.
      convo = [
        ...convo,
        { role: "user", text: `Your last reply could not be used: ${why}. Reply with ONLY the required JSON object.` },
      ];
    }
  }
  return null;
}
