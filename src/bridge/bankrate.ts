// bankrate.ts — the bank's loan rate, authored by the model (phase 2).
//
// The first decision the model AUTHORS rather than vetoes. On --live the bank
// reads its own book and chooses a rate; off --live (or if the model cannot
// produce a valid one after three strikes) it falls back to the scripted
// `nextLoanRate`. Either way the rate goes through `setLoanRateGate` via
// `runMutation`, so an out-of-contract value is refused and logged, never
// applied. The model proposes; the gate disposes.
//
// Determinism is preserved because ctx.client is recording-wrapped on --live:
// the rate reply is captured and replays with no network (see model/record.ts).

import type { ChatMessage } from "../model/client.ts";
import { author, firstJson } from "../model/author.ts";
import { loadWorld } from "../world/store.ts";
import { nextLoanRate } from "../world/policy.ts";
import type { BankId } from "../world/types.ts";
import {
  type HarnessCtx,
  type MutationOutcome,
  type Registry,
  runMutation,
} from "./harness.ts";

const MAX_RATE = 100; // a sanity band; the gate only requires an integer

function otherBankId(bank: BankId): BankId {
  return bank === "a" ? "b" : "a";
}

/** The model's order: a single non-negative integer rate. Anything else throws,
 *  so the author retries and then falls back. */
export function decodeRate(raw: string): number {
  const obj = firstJson(raw);
  const rate = obj.rate;
  if (typeof rate !== "number" || !Number.isInteger(rate)) {
    throw new Error("`rate` must be an integer");
  }
  if (rate < 0 || rate > MAX_RATE) throw new Error(`rate ${rate} is outside 0..${MAX_RATE}`);
  return rate;
}

/** The bank's case: its own book and its rival's rate. Read-only — the model
 *  never sees a handle it could mutate. */
export function ratePrompt(ctx: HarnessCtx, bank: BankId): ChatMessage[] {
  const w = loadWorld(ctx.worldPath);
  const b = w.banks[bank];
  const rival = w.banks[otherBankId(bank)];
  const system = [
    `You are bank ${bank} in a simulated monetary economy.`,
    "Each month you set your loan interest rate: a non-negative integer.",
    "You do not move money; you only set the rate, and the clearing system",
    "enforces legality. Weigh your book against your rival's rate.",
    'Reply with ONLY a JSON object {"rate": <integer>} and no other text.',
  ].join(" ");
  const user = [
    `Your current loan rate: ${b.loanRate}.`,
    `Rival bank ${otherBankId(bank)} loan rate: ${rival.loanRate}.`,
    `Your equity: ${b.equity}. Your losses: ${b.losses}.`,
    `Your loans outstanding: ${b.loansOutstanding}.`,
    "Choose your new loan rate.",
  ].join(" ");
  return [{ role: "system", text: system }, { role: "user", text: user }];
}

/** The authored rate, or null when there is no live client or the model cannot
 *  produce a valid one. */
export function decideRate(ctx: HarnessCtx, bank: BankId): Promise<number | null> {
  if (!ctx.client) return Promise.resolve(null);
  return author(ctx.client, ratePrompt(ctx, bank), decodeRate);
}

export type RateOutcome = {
  readonly rate: number;
  readonly authored: boolean; // true = the model chose it; false = scripted fallback
  readonly outcome: MutationOutcome;
};

/** Set every bank's loan rate for the month, in id order (serial, so the live
 *  recording captures replies in a stable order). */
export async function runBankRates(ctx: HarnessCtx): Promise<RateOutcome[]> {
  const banks = Object.keys(loadWorld(ctx.worldPath).banks).sort() as BankId[];
  const out: RateOutcome[] = [];
  for (const bank of banks) out.push(await runBankRate(ctx, bank));
  return out;
}

/** Set bank `bank`'s loan rate for the month: author it if we can, else fall
 *  back to the scripted policy, then post it through the gate. */
export async function runBankRate(ctx: HarnessCtx, bank: BankId): Promise<RateOutcome> {
  const authoredRate = await decideRate(ctx, bank);
  const authored = authoredRate !== null;
  const rate = authored ? authoredRate : nextLoanRate(loadWorld(ctx.worldPath), bank);

  const reg: Registry = {
    agentId: `bank:${bank}`,
    allowed: new Set(["post-rate"]),
    argScope: (_tool, args) => (args.bank === bank ? null : `bank ${bank} cannot post bank ${String(args.bank)}'s rate`),
  };
  const outcome = runMutation(
    ctx,
    reg,
    "post-rate",
    ["post-rate", "--bank", bank, "--rate", String(rate)],
    { bank },
    authored ? `rate ${rate} chosen by bank policy` : `rate ${rate} from scripted fallback`,
  );
  return { rate, authored, outcome };
}
