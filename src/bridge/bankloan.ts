// bankloan.ts — the bank AUTHORS its underwriting (phase 3).
//
// The scripted `loanAsk` lends the loan-to-value maximum on the first eligible
// collateral, one installment, one month. On --live the bank instead chooses the
// principal, the installment, and the term itself — on the SAME collateral the
// scripted policy picked, so collateral selection is not duplicated. Whatever it
// proposes passes through `requestLoanGate` (LTV, leverage ceiling, and the
// installment-schedule floor); a proposal the gate refuses, or a decode failure,
// or no live client, all fall back to the scripted `loanAsk`. The model proposes;
// the gate disposes. Determinism holds: the reply is recorded and replays.

import type { ChatMessage } from "../model/client.ts";
import { author, firstJson } from "../model/author.ts";
import { loanAsk, type LoanAsk } from "../world/policy.ts";
import { requestLoanGate } from "../world/gates.ts";
import type { BankId, Id, World } from "../world/types.ts";
import type { HarnessCtx } from "./harness.ts";

type Underwrite = { amount: number; installment: number; months: number };

/** The bank's order: three positive integers. Anything else throws, so the
 *  author retries and then falls back. */
export function decodeUnderwrite(raw: string): Underwrite {
  const o = firstJson(raw);
  for (const k of ["amount", "installment", "months"] as const) {
    const v = o[k];
    if (typeof v !== "number" || !Number.isInteger(v) || v < 1) {
      throw new Error(`\`${k}\` must be a positive integer`);
    }
  }
  return {
    amount: o.amount as number,
    installment: o.installment as number,
    months: o.months as number,
  };
}

/** The bank's case: the applicant, the collateral and its LTV limit, and the
 *  bank's own book. Read-only. */
export function underwritePrompt(world: World, bank: BankId, scripted: LoanAsk): ChatMessage[] {
  const b = world.banks[bank];
  const system = [
    `You are bank ${bank}, underwriting a secured loan in a simulated economy.`,
    "You choose the principal, the monthly installment, and the term in months.",
    "The clearing system enforces the rules: installment times months must cover",
    "the principal; the principal may not exceed the collateral's loan-to-value",
    "limit; and it may not breach your leverage ceiling. A proposal that breaks a",
    "rule is refused and the scripted policy is used instead, so stay in bounds.",
    'Reply with ONLY {"amount": <int>, "installment": <int>, "months": <int>}.',
  ].join(" ");
  const user = [
    `Applicant: ${scripted.borrower}. Collateral: ${scripted.collateral}.`,
    `Loan-to-value limit on this collateral: ${scripted.amount}.`,
    `Your equity: ${b.equity}. Loans outstanding: ${b.loansOutstanding}. Losses: ${b.losses}.`,
    "Underwrite the loan.",
  ].join(" ");
  return [{ role: "system", text: system }, { role: "user", text: user }];
}

/** The loan to request against `borrower`: authored by the bank on --live, else
 *  the scripted `loanAsk`. requestLoanGate is the backstop — an authored
 *  proposal it refuses falls back to the scripted ask. Returns null when the
 *  borrower has no eligible collateral (same as `loanAsk`). */
export async function loanAskLive(
  ctx: HarnessCtx,
  world: World,
  borrower: Id,
  bank: BankId,
): Promise<LoanAsk | null> {
  const scripted = loanAsk(world, borrower, bank);
  if (!scripted || !ctx.client) return scripted;

  const authored = await author(ctx.client, underwritePrompt(world, bank, scripted), decodeUnderwrite);
  if (!authored) return scripted;

  const candidate: LoanAsk = {
    ...scripted,
    amount: authored.amount,
    installment: authored.installment,
    months: authored.months,
  };
  const gate = requestLoanGate(
    world,
    candidate.bank,
    candidate.borrower,
    candidate.amount,
    candidate.collateral,
    candidate.installment,
    candidate.months,
  );
  return gate.ok ? candidate : scripted; // the gate disposes
}
