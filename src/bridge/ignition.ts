// ignition.ts — twelve months of the town, and nothing else.
//
// The month prefix still pays Ada and refuses Ben. This is the other entry.
// The opening pays from cash already in the firm. Then each supermarket bakes
// and posts, then each living person bids for one staple, then the remainder
// draw. No disease, no special day, no discretionary spend. Each firm starts
// with one wage. A supermarket also holds this month's maintenance on its one
// oven. The draw leaves that wage and that maintenance, and gives the owner
// the rest. The shelf is the oven. The post is last month's price, cut when
// bread was left and raised when that listing sold out, then capped by a
// cheaper shop. A bid against an empty book still counts as a zero fill. A
// deposit is liquid, and the distress sale is not built, so savings block death.
//
// With { spend: true } the loop also runs the living town: after the bake, each
// producing firm makes and posts its good (luxury, nightclub); after staple,
// households buy down their objective chains; then consumption becomes wellbeing
// — a nightclub is happiness, luxury food is health — which decays each month,
// so a sustained level needs sustained spending. Still no special day, no tech
// orders, and no hiring; those markets are built but not driven here.

import { commitEngine } from "../cli/econ.ts";
import { commitDeath, runSpecialBirths } from "./kin.ts";
import { commitOpening } from "./scheduler.ts";
import { runStaple, type StapleBid } from "./staple.ts";
import type { HarnessCtx } from "./harness.ts";
import {
  assessTaxGate,
  dividendGate,
  postGoodGate,
  postInventoryGate,
  postTuitionGate,
  strategyGate,
  transferGate,
} from "../world/gates.ts";
import { markStarvation, starvationDeaths } from "../world/market.ts";
import { params } from "../world/params.ts";
import {
  archiveCareer,
  householdSpend,
  nextPostPrice,
  nextStaplePrice,
} from "../world/policy.ts";
import { runSpend } from "./spend.ts";
import { type InvestTracker, newInvestTracker, observeSellouts, producerHeat, runInvestDay } from "./invest.ts";
import { runLending } from "./lend.ts";
import { runEquityDay } from "./equity.ts";
import { decidePayout } from "./bankdividend.ts";
import { decideTransfer } from "./govtransfer.ts";
import { decideTaxRate } from "./govtax.ts";
import { runBankRates } from "./bankrate.ts";
import { decideStrategy } from "./techstrategy.ts";
import { remainderDraws } from "../world/purses.ts";
import { loadWorld, saveWorld } from "../world/store.ts";
import { bakeStaple, firmOutput, stapleOutput, tuitionOutput } from "../world/tech.ts";
import { type Good, goodOf, type World } from "../world/types.ts";

export type MonthLine = {
  month: number;
  alive: number;
  fed: number;
  dead: number;
  folded: number;
  stapleLeft: number;
  cashMin: number;
  cashMax: number;
  householdCash: number;
  firmCash: number;
};

function stapleLeft(world: World): number {
  let n = 0;
  for (const firm of Object.values(world.firms)) n += firm.inventory.staple ?? 0;
  return n;
}

function postedStaple(world: World): boolean {
  return world.listings.some((listing) =>
    listing.kind === "good" && goodOf(listing.payload) === "staple" && listing.qty > 0
  );
}

function bids(world: World): StapleBid[] {
  const out: StapleBid[] = [];
  for (const id of Object.keys(world.people).sort()) {
    const person = world.people[id];
    if (!person.alive) continue;
    out.push({ buyer: id, qty: 1, reason: `${id} buys one staple` });
  }
  return out;
}

function lineOf(world: World): MonthLine {
  let alive = 0;
  let fed = 0;
  let dead = 0;
  let cashMin = 0;
  let cashMax = 0;
  let householdCash = 0;
  let seen = false;
  for (const person of Object.values(world.people)) {
    if (!person.alive) {
      dead += 1;
      continue;
    }
    alive += 1;
    if (person.starvation === 0) fed += 1;
    const cash = person.deposits.a + person.deposits.b;
    householdCash += cash;
    if (!seen || cash < cashMin) cashMin = cash;
    if (!seen || cash > cashMax) cashMax = cash;
    seen = true;
  }
  let folded = 0;
  let firmCash = 0;
  for (const firm of Object.values(world.firms)) {
    if (firm.folded) folded += 1;
    firmCash += firm.deposits.a + firm.deposits.b;
  }
  return {
    month: world.month,
    alive,
    fed,
    dead,
    folded,
    stapleLeft: stapleLeft(world),
    cashMin,
    cashMax,
    householdCash,
    firmCash,
  };
}

function commitRemainder(ctx: HarnessCtx): void {
  for (const effect of remainderDraws(loadWorld(ctx.worldPath))) {
    commitEngine(
      { world: ctx.worldPath, journal: ctx.journalPath },
      effect,
      ctx.ids,
      ctx.clock,
    );
  }
}

/** The posted price of a continuously produced good. The param price, the same
 *  one stockShelves opened at. Discretionary price discovery is a later market. */
function priceOf(good: Good): number {
  switch (good) {
    case "luxuryFood":
      return params.luxuryPrice;
    case "nightclub":
      return params.nightclubPrice;
    default:
      return params.stapleReservePrice;
  }
}

/** Produce and post the continuous non-staple goods — luxury food and the
 *  nightclub — the way commitBake does staple. A firm with the machine and the
 *  worker refills its shelf each month, so the discretionary market does not run
 *  dry after the opening stock. Staple stays with commitBake. */
function commitProduce(ctx: HarnessCtx): void {
  const firmIds = Object.keys(loadWorld(ctx.worldPath).firms).sort();
  for (const id of firmIds) {
    const world = loadWorld(ctx.worldPath);
    const out = firmOutput(world, id);
    if (!out || out.good === "staple") continue;
    const firm = world.firms[id];
    // Fixed param price (the frozen market), or the reprice rule discovering a
    // level from the last shelf — cut on a leftover, raise on a sellout, capped
    // by a cheaper rival — opening at the param price the fixed market posts.
    // Read before any expiry, so the signal is the prior shelf's leftover.
    const price = params.discretionaryDiscovery
      ? nextPostPrice(world, id, out.good, priceOf(out.good))
      : priceOf(out.good);
    // Perishable: last month's unsold shelf of this good is discarded — its
    // listings drop and its stock resets — so supply is this month's make, not a
    // pile. Durable (the default) accumulates, as before.
    const listings = params.perishable
      ? world.listings.filter((l) =>
        !(l.seller === id && l.kind === "good" && goodOf(l.payload) === out.good)
      )
      : world.listings;
    const have = params.perishable ? 0 : (firm.inventory[out.good] ?? 0);
    saveWorld(ctx.worldPath, {
      ...world,
      listings,
      firms: {
        ...world.firms,
        [id]: { ...firm, inventory: { ...firm.inventory, [out.good]: have + out.qty } },
      },
    });
    const posted = loadWorld(ctx.worldPath);
    const gated = postInventoryGate(posted, id, out.good, price, out.qty);
    if (!gated.ok) throw new Error(gated.reason);
    commitEngine(
      { world: ctx.worldPath, journal: ctx.journalPath },
      gated.effect,
      ctx.ids,
      ctx.clock,
    );
  }
  // The private university trains toward the archive career, continuously, so
  // education ratchets up instead of stopping after the opening listing. Tuition
  // is a service: its capacity is this month's teacher output, posted directly.
  const career = archiveCareer(loadWorld(ctx.worldPath))?.career;
  if (!career) return;
  for (const id of firmIds) {
    const world = loadWorld(ctx.worldPath);
    const n = tuitionOutput(world, id);
    if (n <= 0) continue;
    const gated = postTuitionGate(world, id, career, params.tuitionPrice, n);
    if (!gated.ok) throw new Error(gated.reason);
    commitEngine(
      { world: ctx.worldPath, journal: ctx.journalPath },
      gated.effect,
      ctx.ids,
      ctx.clock,
    );
  }
}

/** Consumption becomes wellbeing, then wellbeing decays. A nightclub bought this
 *  month is one happiness; luxury food is one health; both erode by
 *  params.wellbeingDecay toward zero, so a level must be maintained by spending.
 *  Derived from the month's flows, so the market reducers stay untouched. */
function commitWellbeing(ctx: HarnessCtx): void {
  const world = loadWorld(ctx.worldPath);
  const happy: Record<string, number> = {};
  const healthy: Record<string, number> = {};
  for (const flow of world.flows) {
    if (flow.month !== world.month || flow.amount >= 0) continue;
    if (flow.row === "nightclub") {
      happy[flow.holder] = (happy[flow.holder] ?? 0) +
        -flow.amount / params.nightclubPrice;
    } else if (flow.row === "luxuryFood") {
      healthy[flow.holder] = (healthy[flow.holder] ?? 0) +
        -flow.amount / params.luxuryPrice;
    }
  }
  // Decay last month's stock first, then add this month's consumption. So a
  // person who buys one unit a month converges to a steady level of one, not to
  // zero — the steady state is the sustained consumption rate.
  const decay = params.wellbeingDecay;
  const people = { ...world.people };
  for (const id of Object.keys(people)) {
    const person = people[id];
    if (!person.alive) continue;
    people[id] = {
      ...person,
      happiness: Math.max(0, person.happiness - decay) + (happy[id] ?? 0),
      health: Math.max(0, person.health - decay) + (healthy[id] ?? 0),
    };
  }
  saveWorld(ctx.worldPath, { ...world, people });
}

/** Bake, then post exactly that bake. Older listings stay on the book. */
function commitBake(ctx: HarnessCtx): void {
  saveWorld(ctx.worldPath, bakeStaple(loadWorld(ctx.worldPath)));
  const firmIds = Object.keys(loadWorld(ctx.worldPath).firms).sort();
  for (const id of firmIds) {
    const world = loadWorld(ctx.worldPath);
    const n = stapleOutput(world, id);
    if (n <= 0) continue;
    const gated = postGoodGate(world, id, nextStaplePrice(world, id), n);
    if (!gated.ok) throw new Error(gated.reason);
    commitEngine(
      { world: ctx.worldPath, journal: ctx.journalPath },
      gated.effect,
      ctx.ids,
      ctx.clock,
    );
  }
}

/** Options on the opening loop. `spend` runs the objective chain after staple,
 *  the way the full scheduler does, so the non-staple firms get a customer. Off
 *  by default: the milestone ignition is staple-only. `invest` adds the
 *  restricted annual invest day (machines + hiring only) on top of `spend`;
 *  off by default, so every milestone fixture and the byte-identical replay are
 *  the staple/living loop they always were. */
export type IgnitionOpts = {
  spend?: boolean;
  invest?: boolean;
  births?: boolean;
  dividend?: boolean;
  /** Tax day: on --live the government authors a per-unit sales tax rate and
   *  every solvent firm is assessed before the opening fold, so the fold collects
   *  it to the treasury this month. --live only and off by default, so the
   *  scripted taxOwed fixture and the byte-identical replay are untouched. */
  tax?: boolean;
  /** Bank rate day: on --live each bank authors its loan rate at the top of the
   *  month (as the scheduler's monthly turn does). --live only and off by
   *  default, so scripted fixtures and the byte-identical replay are untouched. */
  rates?: boolean;
  /** Fiscal transfer: on --live the government authors a per-household stimulus
   *  at the top of each month, bounded by its budget. --live only and off by
   *  default, so every scripted fixture and the byte-identical replay are
   *  untouched — like the authored dividend, it never fires without a client. */
  transfer?: boolean;
  /** Means-test the transfer: pay only non-saver (consuming) households, so the
   *  stimulus reaches hands that spend it rather than leaking to hoarders. Rides
   *  on `transfer`; --live only, off by default (the flat transfer is unchanged). */
  targetedTransfer?: boolean;
  /** Strategy day: on --live each tech firm authors its product-line strategy
   *  (stay / expand / upgrade) at the top of the month, bounded by `strategyGate`
   *  (a firm with no delivered line, or a folded one, posts nothing). --live only
   *  and off by default, so every scripted fixture and the byte-identical replay
   *  are untouched — like the other authored levers, it never fires without a
   *  client. */
  strategy?: boolean;
  /** Lending day: wealthy savers lend idle cash to the cash-short firms that
   *  invest day would otherwise leave stranded. Rides on `invest` (it reads the
   *  same sellout tracker and funds firms up to invest's floor), which rides on
   *  `spend`. Off by default. */
  lend?: boolean;
  /** Equity day: the propertied class deposits mines for shares, entrepreneurs
   *  mortgage their houses and pay interest, and the bank's earned profit is
   *  then paid out as a dividend (pair with `dividend`). The credit sector that
   *  turns idle wealth into a household income flow. Off by default. */
  equity?: boolean;
};

/** Each solvent, share-held bank pays its dividend to the shareholders. Refused
 *  — negative equity or no shares outstanding — is a quiet skip, not an error.
 *  A bank with no earned profit (no loans, no interest) never pays. On --live the
 *  bank AUTHORS the payout (bounded by the gate); off --live, or on a refused or
 *  undecodable proposal, `decidePayout` returns null and the full-equity default
 *  is paid — byte-identical to before. */
async function commitDividends(ctx: HarnessCtx): Promise<void> {
  for (const bank of ["a", "b"] as const) {
    const world = loadWorld(ctx.worldPath);
    const payout = await decidePayout(ctx, world, bank);
    const gate = dividendGate(world, bank, payout ?? undefined);
    if (!gate.ok) continue;
    commitEngine(
      { world: ctx.worldPath, journal: ctx.journalPath },
      gate.effect,
      ctx.ids,
      ctx.clock,
    );
  }
}

/** On --live the GOVERNMENT AUTHORS a per-unit sales tax rate, then every solvent
 *  firm is assessed (taxOwed += rate × sales) before the opening fold, so the
 *  fold collects it to the treasury this same month. Off --live, or on a refused
 *  or undecodable rate, `decideTaxRate` returns null and no assessment is made —
 *  byte-identical to before. A firm with no sales (amount 0) is a quiet skip. */
async function commitTax(ctx: HarnessCtx): Promise<void> {
  const rate = await decideTaxRate(ctx, loadWorld(ctx.worldPath));
  if (rate === null) return;
  for (const firmId of Object.keys(loadWorld(ctx.worldPath).firms).sort()) {
    const gate = assessTaxGate(loadWorld(ctx.worldPath), firmId, rate);
    if (!gate.ok) continue;
    if (gate.effect.tag === "assessTax" && gate.effect.amount === 0) continue;
    commitEngine(
      { world: ctx.worldPath, journal: ctx.journalPath },
      gate.effect,
      ctx.ids,
      ctx.clock,
    );
  }
}

/** On --live the GOVERNMENT AUTHORS a fiscal transfer to every living household,
 *  bounded by `transferGate` (the whole stimulus must fit the budget). Off
 *  --live, or on a refused, undecodable, or zero proposal, `decideTransfer`
 *  returns null / 0 and no transfer is made — byte-identical to before. Fired at
 *  the top of the month so the stimulus reaches households before they bid. */
async function commitTransfer(ctx: HarnessCtx, targeted: boolean): Promise<void> {
  const world = loadWorld(ctx.worldPath);
  const amount = await decideTransfer(ctx, world);
  if (amount === null || amount === 0) return;
  // `decideTransfer` pre-checked against the FLAT gate (conservative — targeted
  // pays fewer people, so it costs no more). The commit gate honours targeting.
  const gate = transferGate(world, amount, targeted);
  if (!gate.ok) return;
  commitEngine(
    { world: ctx.worldPath, journal: ctx.journalPath },
    gate.effect,
    ctx.ids,
    ctx.clock,
  );
}

/** On --live each tech firm AUTHORS its product-line strategy and the gate-ok
 *  posts are committed — the entrepreneur's lever, mirroring the government's
 *  transfer. Firms are swept in id order so the recorded trace is deterministic.
 *  When an invest tracker is live, the firm is told the downstream demand its
 *  machines could meet (recent producer sellouts) so it can weigh growth's upside
 *  against its cost. Off --live, a refused, undecodable, or line-less proposal
 *  yields null and the firm posts nothing — byte-identical to before. Fired at
 *  the top of the month, so the offers stand before the invest/delivery pass, and
 *  the tracker holds the PRIOR months' sellouts (this month's are observed later). */
async function commitStrategy(ctx: HarnessCtx, tracker: InvestTracker | null): Promise<void> {
  const heat = tracker ? producerHeat(tracker, params.investWindow) : undefined;
  const firms = Object.values(loadWorld(ctx.worldPath).firms)
    .filter((f) => f.kind === "tech")
    .map((f) => f.id)
    .sort();
  for (const firm of firms) {
    const world = loadWorld(ctx.worldPath);
    const mode = await decideStrategy(ctx, world, firm, heat);
    if (mode === null) continue;
    const gate = strategyGate(world, firm, mode);
    if (!gate.ok) continue;
    commitEngine(
      { world: ctx.worldPath, journal: ctx.journalPath },
      gate.effect,
      ctx.ids,
      ctx.clock,
    );
  }
}

/** `months` openings. Each one bakes before the bids, then draws. The month
 *  counter advances after the draw, so line 0 is the first opening. With
 *  `spend`, a discretionary pass sits between the staple fills and the draw —
 *  the same seam the scheduler uses: householdSpend names the lots, runSpend
 *  commits them, and the firm's take reaches its owner on the remainder draw. */
export async function runIgnition(
  ctx: HarnessCtx,
  months: number,
  opts: IgnitionOpts = {},
): Promise<MonthLine[]> {
  if (!Number.isInteger(months) || months < 1) {
    throw new Error("months must be a positive integer");
  }
  const lines: MonthLine[] = [];
  // Invest day rides on spend: nightclubs only sell, and so only sell out, when
  // the discretionary pass runs. The tracker spans the whole call.
  const invest = !!(opts.invest && opts.spend);
  const tracker = invest ? newInvestTracker() : null;
  for (let i = 0; i < months; i++) {
    // --live only: the government assesses tax BEFORE the opening fold, so the
    // fold collects this month's assessment to the treasury (which the transfer
    // can then spend). Skipped without a client, so the scripted town and the
    // byte-identical replay are untouched.
    if (ctx.client && opts.tax) await commitTax(ctx);
    commitOpening(ctx);
    // --live only: the bank authors its rate and the government its transfer at
    // the top of the month. Both are skipped without a client, so the scripted
    // town and the byte-identical replay are untouched.
    if (ctx.client && opts.rates) await runBankRates(ctx);
    if (ctx.client && opts.transfer) await commitTransfer(ctx, !!opts.targetedTransfer);
    if (ctx.client && opts.strategy) await commitStrategy(ctx, tracker);
    commitBake(ctx);
    if (opts.spend) commitProduce(ctx);
    const world = loadWorld(ctx.worldPath);
    const asked = bids(world);
    if (postedStaple(world)) {
      await runStaple(ctx, asked);
    } else {
      const rows = asked.map((bid) => ({ person: bid.buyer, filled: 0 }));
      const marked = markStarvation(world, rows);
      saveWorld(ctx.worldPath, marked);
      for (const person of starvationDeaths(loadWorld(ctx.worldPath), rows)) {
        commitDeath(ctx, person);
      }
    }
    if (opts.spend) {
      await runSpend(ctx, householdSpend(loadWorld(ctx.worldPath)));
      commitWellbeing(ctx);
    }
    if (tracker) observeSellouts(loadWorld(ctx.worldPath), tracker);
    commitRemainder(ctx);
    const settled = loadWorld(ctx.worldPath);
    lines.push(lineOf(settled));
    const advanced = settled.month + 1;
    saveWorld(ctx.worldPath, { ...settled, month: advanced });
    // The special month, in the canonical order:
    //   1. bank dividend  — distributes the bank's standing (prior-period)
    //      earnings, so a household has income in hand before step 2;
    //   2. children       — the dividend first suspends the need to liquidate
    //      assets to fund a child;
    //   3. capital market — equity (mines → shares, and the interest that will
    //      fund NEXT period's dividend), then private debt (lending to the
    //      cash-short firms); government debt is not yet built;
    //   4. real estate    — not yet built;
    //   5. jobs & machines — invest day (a firm buys a machine, then hires);
    //   6. rental         — not yet built.
    // Then the usual turn resumes next month, starting with the opening bill.
    const special = advanced > 0 && advanced % 12 === 0;
    if (special && opts.dividend) await commitDividends(ctx);
    if (special && opts.births) runSpecialBirths(ctx);
    if (special && opts.equity) await runEquityDay(ctx);
    if (special && opts.lend && tracker) await runLending(ctx, tracker);
    if (special && tracker) runInvestDay(ctx, tracker);
  }
  return lines;
}
