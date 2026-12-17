// govtransfer.ts — the GOVERNMENT AUTHORS its fiscal transfer (phase 5).
//
// The first decision the government makes rather than the bank. Each period on
// --live the government reads its own book — its deposits, how many households
// are alive, last period's tax take — and chooses a per-household transfer: a
// demand injection (stimulus) into the living town. Whatever it names passes
// through `transferGate`, which refuses a negative amount or one whose whole
// stimulus (amount × living households) exceeds the government's deposits —
// spending money it does not have. A refused proposal, a decode failure, or no
// live client all fall back to NO transfer (null → zero). The government
// proposes; the gate disposes. Determinism holds: the reply is recorded and
// replays with no network (see model/record.ts).
//
// This is the same generic author-or-fallback pattern as the bank's three
// decisions (bankrate/bankloan/bankdividend); only the prompt, the decoder, and
// the gate are new. model/author.ts carries over unchanged.

import type { ChatMessage } from "../model/client.ts";
import { author, firstJson } from "../model/author.ts";
import { transferGate } from "../world/gates.ts";
import type { Money, World } from "../world/types.ts";
import type { HarnessCtx } from "./harness.ts";

/** The government's order: a single non-negative integer per-household transfer.
 *  Anything else throws, so the author retries and then falls back. */
export function decodeTransfer(raw: string): number {
  const o = firstJson(raw);
  const v = o.transfer;
  if (typeof v !== "number" || !Number.isInteger(v) || v < 0) {
    throw new Error("`transfer` must be a non-negative integer");
  }
  return v;
}

/** The government's case: its budget, the number of households it would pay, and
 *  last period's tax take. Read-only — it never sees a handle it could mutate. */
export function transferPrompt(world: World): ChatMessage[] {
  const purse = world.government.deposits;
  const budget = purse.a + purse.b;
  const living = Object.values(world.people).filter((p) => p.alive).length;
  const system = [
    "You are the government's treasury in a simulated monetary economy.",
    "Each period you choose a fiscal transfer: a non-negative integer amount",
    "paid to EVERY living household, from your deposits — a demand injection.",
    "You do not move the money yourself; the clearing system pays each household",
    "and enforces the budget. A transfer whose total (amount × households)",
    "exceeds your deposits is refused and no transfer is made, so stay in budget.",
    'Reply with ONLY a JSON object {"transfer": <integer>} and no other text.',
  ].join(" ");
  const user = [
    `Your deposits (the budget for the whole stimulus): ${budget}.`,
    `Living households (each receives the amount): ${living}.`,
    `So the most you may set per household is ${
      living > 0 ? Math.floor(budget / living) : 0
    }.`,
    `Last period's tax revenue: ${world.government.taxLastMonth}.`,
    "Choose your per-household transfer.",
  ].join(" ");
  return [{ role: "system", text: system }, { role: "user", text: user }];
}

/** The per-household transfer to pay: authored by the government on --live,
 *  bounded by `transferGate`. Returns null when there is no live client, the
 *  model cannot produce a valid one, or the gate refuses the proposal — the
 *  signal for the caller to make no transfer. */
export async function decideTransfer(
  ctx: HarnessCtx,
  world: World,
): Promise<Money | null> {
  if (!ctx.client) return null;
  const authored = await author(ctx.client, transferPrompt(world), decodeTransfer);
  if (authored === null) return null;
  const gate = transferGate(world, authored); // the gate disposes
  return gate.ok ? authored : null;
}
