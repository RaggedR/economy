// gates_test.ts — an illegal effect cannot be held. ok: false is the position.
// The reducer is not called.

import { assertEquals } from "jsr:@std/assert@1";
import {
  acceptDebtGate,
  assessTaxGate,
  depositMineGate,
  dividendGate,
  type GateResult,
  issueDebtGate,
  lendGate,
  payGate,
  postMaterialGate,
  repayGate,
  requestLoanGate,
  sellCapitalGate,
  setLoanRateGate,
  transferGate,
  transferPrivateGate,
  writeOffGate,
} from "./gates.ts";
import { monthSeed, purseSeed, storySeed } from "./seed.ts";
import { metropolisSeed } from "./metropolis.ts";
import { collateralValue, markedMineBase } from "./world.ts";
import type { World } from "./types.ts";

function why(g: GateResult): string {
  if (g.ok) throw new Error("expected a refusal");
  return g.reason;
}

function mineOwnedByAda(w: World): World {
  return {
    ...w,
    mines: {
      ...w.mines,
      m: {
        id: "m",
        material: "common",
        stock: 10,
        owner: "ada",
        depositedAt: null,
        lien: null,
      },
    },
  };
}

Deno.test("acceptDebt under the savings threshold cannot be held", () => {
  const gated = acceptDebtGate(purseSeed(), "cleo", "gov", 10, 10, 1, "government");
  assertEquals(gated.ok, false);
  if (gated.ok) return;
  assertEquals(gated.reason.includes("savings threshold"), true);
});

Deno.test("schedule, funds, and the same party cannot be held", () => {
  const w = storySeed();
  assertEquals(payGate(w, "ada", "ada", 10, "wages").ok, false);
  assertEquals(why(payGate(w, "ada", "ben", 0, "wages")).includes("positive"), true);
  assertEquals(why(payGate(w, "ada", "ben", 5000, "wages")).includes("short"), true);
  assertEquals(why(payGate(w, "a", "ben", 10, "wages")).includes("bank"), true);
  assertEquals(lendGate(w, "a", "ada", 100, "note", 9, 10).ok, false);
  assertEquals(lendGate(w, "a", "ada", 100, "note", 10, 10).ok, true);
  assertEquals(issueDebtGate(w, "gov", "ada", 10, 2, 3, "government").ok, false);
  assertEquals(issueDebtGate(w, "gov", "ada", 10, 5, 2, "government").ok, true);
  assertEquals(repayGate(w, "missing", 1).ok, false);
  assertEquals(writeOffGate(w, "missing").ok, false);
  assertEquals(transferPrivateGate(w, "missing", "ada", "ben", 1).ok, false);
});

Deno.test("a lien blocks deposit and a sale, and an empty mine does not deposit", () => {
  const w = mineOwnedByAda(storySeed());
  assertEquals(depositMineGate(w, "m", "a", 4).ok, true);
  const liened = { ...w, mines: { m: { ...w.mines.m, lien: "loan-9" } } };
  assertEquals(why(depositMineGate(liened, "m", "a", 4)).includes("lien"), true);
  const deposited = {
    ...w,
    mines: { m: { ...w.mines.m, depositedAt: "a" as const, owner: "a" } },
  };
  assertEquals(depositMineGate(deposited, "m", "b", 4).ok, false);
});

Deno.test("sellCapital requires distress, and a zero base is not a full book", () => {
  const month = monthSeed();
  month.banks.a.equity = -1; // distress: genesis is now solvent, so force equity < 0
  assertEquals(sellCapitalGate(month, "a", "m1", 15).ok, true);
  assertEquals(why(sellCapitalGate(month, "a", "m1", 0)).includes("positive"), true);

  let calm = storySeed();
  calm = mineOwnedByAda(calm);
  // Pay ada's whole deposit to her own bank. Equity and the liability both reach 0.
  calm = {
    ...calm,
    people: { ...calm.people, ada: { ...calm.people.ada, deposits: { a: 0, b: 0 } } },
    banks: {
      ...calm.banks,
      a: { ...calm.banks.a, equity: 0, depositLiability: 0 },
    },
  };
  const deposited = {
    ...calm,
    mines: { m: { ...calm.mines.m, owner: "a", depositedAt: "a" as const } },
    banks: { ...calm.banks, a: { ...calm.banks.a, sharesOutstanding: 1 } },
    shares: { s: { id: "s", bank: "a" as const, holder: "ada", units: 1 } },
  };
  assertEquals(sellCapitalGate(deposited, "a", "m", 10).ok, false);
  const over = {
    ...deposited,
    banks: { ...deposited.banks, a: { ...deposited.banks.a, loansOutstanding: 1001 } },
  };
  assertEquals(sellCapitalGate(over, "a", "m", 10).ok, true);
});

Deno.test("requestLoan judges LTV and the ceiling, and the bank is not asked", () => {
  const w = monthSeed();
  assertEquals(collateralValue(w, "h-ada"), 1000);
  assertEquals(markedMineBase(w, "a"), 1000);
  assertEquals(requestLoanGate(w, "a", "ada", 500, "h-ada", 50, 10).ok, true);
  assertEquals(
    why(requestLoanGate(w, "a", "ben", 501, "h-ben", 51, 10)).includes("LTV"),
    true,
  );
  assertEquals(
    why(requestLoanGate(w, "a", "ada", 500, "h-ben", 50, 10)).includes("own"),
    true,
  );
  const liened = {
    ...w,
    houses: { ...w.houses, "h-ada": { ...w.houses["h-ada"], lien: "loan-1" } },
  };
  assertEquals(
    why(requestLoanGate(liened, "a", "ada", 100, "h-ada", 10, 10)).includes("lien"),
    true,
  );

  const rich = mineOwnedByAda(w);
  rich.mines.m.stock = 100_000;
  const leverage = requestLoanGate(rich, "a", "ada", 20_000, "m", 20_000, 1);
  assertEquals(why(leverage).includes("leverage"), true);
});

Deno.test("a rate is an integer and may be negative; a dividend needs equity and shares", () => {
  const w = storySeed();
  assertEquals(setLoanRateGate(w, "a", -3).ok, true);
  assertEquals(setLoanRateGate(w, "a", 0).ok, true);
  assertEquals(setLoanRateGate(w, "a", 1.5).ok, false);
  assertEquals(dividendGate(w, "a").ok, false);
  const broke = monthSeed();
  broke.banks.a.sharesOutstanding = 0;
  broke.shares = {};
  broke.banks.a.equity = 10;
  broke.banks.a.depositLiability = 0;
  assertEquals(why(dividendGate(broke, "a")).includes("shares"), true);
});

Deno.test("the dividend payout is bounded: at most equity, never negative, default pays all", () => {
  const w = monthSeed();
  w.banks.a.equity = 100;
  w.banks.a.sharesOutstanding = 2;
  w.shares = { s1: { id: "s1", bank: "a", holder: "ada", units: 2 } };

  // No amount → the whole equity is distributed (the scripted default; this is
  // why every two-arg caller stays byte-identical).
  const full = dividendGate(w, "a");
  assertEquals(full.ok && full.effect.tag === "dividend" && full.effect.amount, 100);

  // A partial payout the bank can afford is a genuine, accepted decision.
  const partial = dividendGate(w, "a", 40);
  assertEquals(
    partial.ok && partial.effect.tag === "dividend" && partial.effect.amount,
    40,
  );

  // Zero is legal — the bank may retain everything.
  assertEquals(dividendGate(w, "a", 0).ok, true);

  // More than equity would drive the bank insolvent: a refusal position.
  assertEquals(dividendGate(w, "a", 101).ok, false);
  assertEquals(why(dividendGate(w, "a", 101)).includes("exceeds"), true);

  // A negative payout is refused.
  assertEquals(dividendGate(w, "a", -1).ok, false);
});

Deno.test("a government transfer is bounded by the budget: affordable ok, over-budget and negative refused", () => {
  const w = monthSeed();
  w.government.deposits = { a: 100, b: 0 };
  const living = Object.values(w.people).filter((p) => p.alive).length;
  const perHead = Math.floor(100 / living);

  // Affordable — the whole stimulus (perHead × living) fits the 100 budget.
  assertEquals(transferGate(w, perHead).ok, true);
  // Zero is legal: no stimulus this period.
  assertEquals(transferGate(w, 0).ok, true);
  // A per-head amount whose total blows the budget is refused — a position.
  assertEquals(transferGate(w, perHead + 100).ok, false);
  assertEquals(why(transferGate(w, perHead + 100)).includes("exceeds"), true);
  // Negative is refused.
  assertEquals(transferGate(w, -1).ok, false);
});

Deno.test("a tax assessment scales with sales; a folded firm and a negative rate are refused", () => {
  const w = metropolisSeed();
  const firmId = Object.keys(w.firms).sort()[0];
  w.firms[firmId].salesLastMonth = 10;

  // amount = rate × sales
  const g = assessTaxGate(w, firmId, 3);
  assertEquals(g.ok && g.effect.tag === "assessTax" && g.effect.amount, 30);

  // zero sales → a legal no-op (amount 0)
  w.firms[firmId].salesLastMonth = 0;
  const z = assessTaxGate(w, firmId, 3);
  assertEquals(z.ok && z.effect.tag === "assessTax" && z.effect.amount, 0);

  // a negative rate is refused
  assertEquals(assessTaxGate(w, firmId, -1).ok, false);

  // a folded firm is not assessed
  w.firms[firmId].folded = true;
  assertEquals(assessTaxGate(w, firmId, 3).ok, false);
  assertEquals(why(assessTaxGate(w, firmId, 3)).includes("folded"), true);
});

Deno.test("ore cannot be posted beyond the stock or from a mine the bank does not hold", () => {
  const w = monthSeed();
  assertEquals(postMaterialGate(w, "a", "m1", 12, 100).ok, true);
  assertEquals(postMaterialGate(w, "a", "m1", 12, 101).ok, false);
  assertEquals(postMaterialGate(w, "b", "m1", 12, 1).ok, false);
});
