// bankdividend.ts — the bank AUTHORS its dividend payout (phase 4).
//
// The last of the bank's decisions. The scripted default distributes ALL of
// equity (the pro-rata floor, leaving the rounding dust). On --live the bank
// instead chooses HOW MUCH to pay out — a smaller payout retains earnings as a
// buffer; a larger one rewards shareholders. Whatever it names passes through
// `dividendGate`, which refuses a negative payout or one that exceeds equity
// (paying out more than you own is insolvency). A refused amount, a decode
// failure, or no live client all fall back to the full-equity default. The model
// proposes; the gate disposes. Determinism holds: the reply is recorded (via the
// recording client on --live) and replays with no network.

import type { ChatMessage } from "../model/client.ts";
import { author, firstJson } from "../model/author.ts";
import { dividendGate } from "../world/gates.ts";
import type { BankId, Money, World } from "../world/types.ts";
import type { HarnessCtx } from "./harness.ts";

/** The bank's order: a single non-negative integer payout. Anything else throws,
 *  so the author retries and then falls back. */
export function decodePayout(raw: string): number {
  const o = firstJson(raw);
  const v = o.payout;
  if (typeof v !== "number" || !Number.isInteger(v) || v < 0) {
    throw new Error("`payout` must be a non-negative integer");
  }
  return v;
}

/** The bank's case: its equity (the ceiling), its shares outstanding, and its
 *  book. Read-only — the model never sees a handle it could mutate. */
export function payoutPrompt(world: World, bank: BankId): ChatMessage[] {
  const b = world.banks[bank];
  const system = [
    `You are bank ${bank} in a simulated monetary economy.`,
    "This period you decide your dividend: how much of your equity to distribute",
    "to shareholders, as a non-negative integer. The rest is retained as a buffer.",
    "You do not move the money yourself; the clearing system distributes it",
    "pro-rata and enforces legality. A payout above your equity is refused (it",
    "would make you insolvent) and the full-equity default is used instead.",
    'Reply with ONLY a JSON object {"payout": <integer>} and no other text.',
  ].join(" ");
  const user = [
    `Your equity (the most you may distribute): ${b.equity}.`,
    `Your shares outstanding: ${b.sharesOutstanding}.`,
    `Your loans outstanding: ${b.loansOutstanding}. Your losses: ${b.losses}.`,
    "Choose your dividend payout.",
  ].join(" ");
  return [{ role: "system", text: system }, { role: "user", text: user }];
}

/** The payout to distribute: authored by the bank on --live, bounded by
 *  `dividendGate`. Returns null when there is no live client, the model cannot
 *  produce a valid one, or the gate refuses the proposal — the signal for the
 *  caller to use the full-equity default. */
export async function decidePayout(
  ctx: HarnessCtx,
  world: World,
  bank: BankId,
): Promise<Money | null> {
  if (!ctx.client) return null;
  const authored = await author(ctx.client, payoutPrompt(world, bank), decodePayout);
  if (authored === null) return null;
  const gate = dividendGate(world, bank, authored); // the gate disposes
  return gate.ok ? authored : null;
}
