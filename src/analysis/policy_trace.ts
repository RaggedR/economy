// policy_trace.ts — the conjecture-hunting instrument.
//
// Phase 8 built a comonadic auditor that CHECKS a known invariant across a
// decision trace. This generalises the trace generator so we can HUNT for an
// unknown one: run a deterministic multi-lever economy under a chosen policy,
// snapshot the world every month, and tabulate candidate aggregate quantities.
// Lead with the computation (CLAUDE.md experimental-math): generate the numbers,
// look for a law the trace insists on, then try to falsify it.
//
// A `policyClient` stands in for the model: it reads the current world and the
// asking prompt and returns a decodable reply encoding a fixed policy. Because it
// is a pure function of (world, prompt), the run is deterministic and replayable
// — the same property that lets the recording host the comonad. Swap the policy
// to probe a different regime (and, later, an adversarial one that tries to break
// a candidate invariant).

import type { ChatMessage, ModelClient } from "../model/client.ts";
import { openRig } from "../bridge/rig.ts";
import { runIgnition } from "../bridge/ignition.ts";
import { fixedClock, seededIds } from "../log/ids.ts";
import { metropolisSeed } from "../world/metropolis.ts";
import { loadWorld } from "../world/store.ts";
import { moneySupply } from "../world/world.ts";
import type { World } from "../world/types.ts";

/** A fixed policy: what rate/tax/transfer the agents choose, as functions of the
 *  state the prompt exposes. `transfer` is capped at the affordable maximum the
 *  prompt states, so it is always gate-valid. */
export type Policy = {
  taxRate: number;
  loanRate: number;
  /** Desired per-household transfer; the client caps it at the affordable max. */
  transfer: number;
};

/** The model stand-in: branch on the asking prompt, answer the chosen policy. */
export function policyClient(p: Policy): ModelClient {
  return {
    name: "policy",
    complete(messages: readonly ChatMessage[]): Promise<string> {
      const sys = messages.find((m) => m.role === "system")?.text ?? "";
      const user = messages.find((m) => m.role === "user")?.text ?? "";
      if (sys.includes("sales tax")) return Promise.resolve(`{"rate": ${p.taxRate}}`);
      if (sys.includes("loan interest rate")) return Promise.resolve(`{"rate": ${p.loanRate}}`);
      if (sys.includes("fiscal transfer")) {
        const m = user.match(/most you may set per household is (\d+)/);
        const maxAff = m ? parseInt(m[1], 10) : 0;
        return Promise.resolve(`{"transfer": ${Math.min(p.transfer, maxAff)}}`);
      }
      return Promise.resolve('{"mode": "stay"}'); // any firm strategy: hold
    },
  };
}

export type Row = {
  month: number;
  salesLast: number;
  taxOwed: number;
  taxLast: number;
  treasury: number;
  money: number;
  loans: number;
  publicNetWorth: number;
  living: number;
  solventFirms: number;
  householdCash: number;
  firmCash: number;
  gini: number;
};

const treasury = (w: World) => w.government.deposits.a + w.government.deposits.b;
const bankLoans = (w: World) => w.banks.a.loansOutstanding + w.banks.b.loansOutstanding;
const wealthOf = (d: { a: number; b: number }) => d.a + d.b;

/** Gini of living-household deposits — a dispersion probe. 0 = equal, →1 = concentrated. */
function gini(w: World): number {
  const xs = Object.values(w.people).filter((p) => p.alive).map((p) => wealthOf(p.deposits)).sort((a, b) => a - b);
  const n = xs.length;
  const sum = xs.reduce((s, x) => s + x, 0);
  if (n === 0 || sum === 0) return 0;
  let cum = 0;
  for (let i = 0; i < n; i++) cum += (i + 1) * xs[i];
  return (2 * cum) / (n * sum) - (n + 1) / n;
}

function rowOf(w: World): Row {
  const people = Object.values(w.people).filter((p) => p.alive);
  const firms = Object.values(w.firms).filter((f) => !f.folded);
  return {
    month: w.month,
    salesLast: Object.values(w.firms).reduce((s, f) => s + (f.salesLastMonth ?? 0), 0),
    taxOwed: Object.values(w.firms).reduce((s, f) => s + (f.taxOwed ?? 0), 0),
    taxLast: w.government.taxLastMonth ?? 0,
    treasury: treasury(w),
    money: moneySupply(w),
    loans: bankLoans(w),
    publicNetWorth: moneySupply(w) - bankLoans(w),
    living: people.length,
    solventFirms: firms.length,
    householdCash: people.reduce((s, p) => s + wealthOf(p.deposits), 0),
    firmCash: firms.reduce((s, f) => s + wealthOf(f.deposits), 0),
    gini: Math.round(gini(w) * 1000) / 1000,
  };
}

/** Run a deterministic multi-lever economy month by month under `policy`,
 *  snapshotting the world after each month. Government tax + transfer, both bank
 *  rates, and the household spend pass are on; invest/strategy/special days are
 *  off, so the trace is tracker-free and single-month calls chain cleanly (N
 *  single-month calls == one N-month run for this pure client). */
export async function runPolicyTrace(
  months: number,
  policy: Policy,
  rngSeed = 1,
  prep?: (w: World) => World,
  targetedTransfer = false,
): Promise<Row[]> {
  const dir = Deno.makeTempDirSync({ prefix: "econ-hunt-" });
  // Perturb the economy's stochastic draws (sellout lotteries etc.) by the rng
  // seed — metropolisSeed fixes rng to {seed:1}, so this is what varies the
  // trajectory across robustness runs. seededIds only names ids; it does not.
  // `prep` is an optional structural transform of the seed world (e.g. set the
  // saver fraction) applied before the run is persisted.
  let world: World = { ...metropolisSeed(), rng: { seed: rngSeed, stream: 0 } };
  if (prep) world = prep(world);
  const ctx = { ...openRig(dir, world, seededIds(`hunt-${rngSeed}`), fixedClock()), client: policyClient(policy) };
  const rows: Row[] = [rowOf(loadWorld(ctx.worldPath))]; // month 0 (genesis)
  for (let i = 0; i < months; i++) {
    await runIgnition(ctx, 1, { spend: true, tax: true, transfer: true, rates: true, targetedTransfer });
    rows.push(rowOf(loadWorld(ctx.worldPath)));
  }
  Deno.removeSync(dir, { recursive: true });
  return rows;
}

if (import.meta.main) {
  // The hunt, with a WORKING tax lever. Does recycling (tax firms → transfer to
  // households) differ from laissez-faire? Grid of (tax, transfer), same seed,
  // 18 months. Report firm survival AND cumulative throughput (demand met =
  // Σ monthly sales) — the demand-gap proxy — plus concentration.
  // STRUCTURAL falsification: is the inverted-U the MECHANISM or the CALIBRATION?
  // The mechanism claims the tax liquefies the firm's frozen working-capital
  // reserve (firmReserveMonths). Sharp prediction: the demand BUMP (peak cumSales
  // − laissez-faire) should SCALE with firmReserveMonths — a bigger frozen stock
  // gives a bigger gain; at a hand-to-mouth reserve (1 month) there is almost
  // nothing to liquefy and the bump should vanish. If the bump is independent of
  // the reserve, the mechanism story is wrong. params is the quarantined ambient
  // cell (sweep.ts discipline): snapshot, assign, run, restore. 18 months, seed 1.
  // The headline: the Demand Laffer Curve. Fine tax resolution at full recycling,
  // 18 months — cumSales (demand met) is single-peaked, rising from laissez-faire
  // to τ*≈4 then falling as the tax destroys the firms. Falsification sweeps —
  // horizon, firmReserveMonths, demandBudgetFraction, saver-share (`prep`), and
  // flat-vs-targeted transfer (`targetedTransfer`) — are in this file's git
  // history; see demand-laffer-conjecture.md for the verdicts.
  const MONTHS = 18;
  const taxes = [0, 1, 2, 3, 4, 6, 8, 12, 16, 20];
  console.log(`months=${MONTHS}, transfer=max (recycle), seed=1`);
  console.log("tax\tfirms\tliving\tcumSales\tgini\thhCash\tfirmCash");
  for (const taxRate of taxes) {
    const rows = await runPolicyTrace(MONTHS, { taxRate, loanRate: 95, transfer: 9999 }, 1);
    const e = rows[rows.length - 1];
    const cumSales = rows.reduce((s, r) => s + r.salesLast, 0);
    console.log(`${taxRate}\t${e.solventFirms}\t${e.living}\t${cumSales}\t${e.gini}\t${e.householdCash}\t${e.firmCash}`);
  }
}
