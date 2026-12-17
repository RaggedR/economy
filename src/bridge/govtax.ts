// govtax.ts — the GOVERNMENT AUTHORS its tax rate (phase 6).
//
// The government's second lever, and the one that fills the treasury its transfer
// (govtransfer.ts) spends. Each --live month the government reads its book — last
// period's tax take, its deposits, the number of firms — and chooses a single
// per-unit sales tax rate. The rate is then applied to every solvent firm at the
// top of the month (assessTaxGate: taxOwed += rate × salesLastMonth), and the
// fold collects that taxOwed to the treasury the same month. The government
// proposes the rate; the per-firm gate disposes each assessment.
//
// No live client or a decode failure after three strikes falls back to NO
// assessment (null) — the scripted taxOwed fixture is left untouched, so the
// scripted town and the byte-identical replay are unchanged. Determinism holds:
// the reply is recorded and replays.
//
// Same generic author-or-fallback pattern as the bank's three levers and the
// government's transfer. model/author.ts carries over unchanged.

import type { ChatMessage } from "../model/client.ts";
import { author, firstJson } from "../model/author.ts";
import type { Money, World } from "../world/types.ts";
import type { HarnessCtx } from "./harness.ts";

const MAX_RATE = 100; // a sanity band; the gate only requires a non-negative integer

/** The government's order: a single non-negative integer per-unit tax rate.
 *  Anything else throws, so the author retries and then falls back. */
export function decodeTaxRate(raw: string): number {
  const o = firstJson(raw);
  const v = o.rate;
  if (typeof v !== "number" || !Number.isInteger(v) || v < 0) {
    throw new Error("`rate` must be a non-negative integer");
  }
  if (v > MAX_RATE) throw new Error(`rate ${v} is outside 0..${MAX_RATE}`);
  return v;
}

/** The government's case: last period's tax take, its deposits, and how many
 *  firms it would tax. Read-only — it never sees a handle it could mutate. */
export function taxRatePrompt(world: World): ChatMessage[] {
  const purse = world.government.deposits;
  const firms = Object.values(world.firms).filter((f) => !f.folded).length;
  const system = [
    "You are the government's treasury in a simulated monetary economy.",
    "Each period you set a sales tax rate: a non-negative integer charged per",
    "unit a firm sold last month. The clearing system assesses every firm",
    "(tax = rate × its sales) and collects it to your deposits, which fund your",
    "transfers. A higher rate raises more revenue but burdens the firms.",
    'Reply with ONLY a JSON object {"rate": <integer>} and no other text.',
  ].join(" ");
  const user = [
    `Your current deposits: ${purse.a + purse.b}.`,
    `Last period's tax revenue: ${world.government.taxLastMonth}.`,
    `Firms you would tax: ${firms}.`,
    "Choose your per-unit sales tax rate.",
  ].join(" ");
  return [{ role: "system", text: system }, { role: "user", text: user }];
}

/** The tax rate to assess this period: authored by the government on --live,
 *  else null — the signal for the caller to assess nothing (leave taxOwed as is).
 *  The rate band is checked in the decoder; the per-firm assessTaxGate is the
 *  backstop when the rate is applied. */
export async function decideTaxRate(
  ctx: HarnessCtx,
  world: World,
): Promise<Money | null> {
  if (!ctx.client) return null;
  return await author(ctx.client, taxRatePrompt(world), decodeTaxRate);
}
