// techstrategy.ts — the ENTREPRENEUR AUTHORS its strategy (phase 7).
//
// The first decision a FIRM makes rather than the bank or the government — the
// third strategic agent class. Each period on --live a tech firm reads its own
// book — its product line, its cash, last month's sales — and chooses a
// strategy: `stay` (re-post the current machine line), `expand` (post a job and
// hire more crew), or `upgrade` (post a next-generation job and machine at a
// premium). Whatever it names passes through `strategyGate`, which refuses a
// folded firm, a non-tech firm, or one that has not yet delivered a generation
// (there is no line to build on). A refused proposal, a decode failure, or no
// live client all fall back to NO strategy (null) — the firm holds its hand.
// The entrepreneur proposes; the gate disposes. Determinism holds: the reply is
// recorded and replays with no network (see model/record.ts).
//
// This is the same generic author-or-fallback pattern as the bank's three
// decisions and the government's two; only the prompt, the decoder, and the
// gate are new. model/author.ts carries over unchanged.

import type { ChatMessage } from "../model/client.ts";
import { author, firstJson } from "../model/author.ts";
import { strategyGate } from "../world/gates.ts";
import { params } from "../world/params.ts";
import { currentLine, isStrategyMode, type StrategyMode } from "../world/tech.ts";
import type { Id, World } from "../world/types.ts";
import type { HarnessCtx } from "./harness.ts";

/** The firm's order: one of the three strategy words. Anything else throws, so
 *  the author retries and then falls back. */
export function decodeStrategy(raw: string): StrategyMode {
  const o = firstJson(raw);
  const v = o.mode;
  if (typeof v !== "string" || !isStrategyMode(v)) {
    throw new Error('`mode` must be "stay", "expand", or "upgrade"');
  }
  return v;
}

/** The firm's case: the line it stands on, the cash it holds, last month's sales,
 *  and — when a tracker is live — the downstream demand its machines could meet
 *  (`heat`: total recent producer sellouts). The caveat and the demand signal are
 *  given together so the firm weighs the cost of growth against its upside; a
 *  prompt that gave only the cost biased the model toward holding. Read-only — it
 *  never sees a handle it could mutate. The caller only reaches this for a tech
 *  firm with a delivered line, so `currentLine` is set. */
export function strategyPrompt(world: World, firmId: Id, heat?: number): ChatMessage[] {
  const firm = world.firms[firmId];
  const line = currentLine(world, firmId);
  const purse = firm.deposits;
  const cash = purse.a + purse.b;
  const system = [
    "You are the owner of a tech firm in a simulated monetary economy.",
    "Each period you choose a strategy — one word — for your product line:",
    '"stay" re-posts your current machine at its generation and volume (hold);',
    '"expand" posts a job to hire more crew on the current generation (grow output);',
    '"upgrade" posts a next-generation job and machine at a premium (leap ahead).',
    "You do not move money yourself; the market and the gates enforce every rule.",
    "Expanding and upgrading commit you to wages and spend you must be able to fund,",
    "but holding when demand for capacity is unmet leaves growth on the table.",
    'Reply with ONLY a JSON object {"mode": "stay"|"expand"|"upgrade"} and no other text.',
  ].join(" ");
  const user = [
    `Your current line: generation ${line!.generation}, ${line!.type} machines,`,
    `volume ${line!.volume} units/month.`,
    `Your cash: ${cash}.`,
    `Your sales last month: ${firm.salesLastMonth}.`,
    // The growth signal is presented only when demand is genuinely unmet. At
    // zero downstream sellouts there is nothing to grow into, so the firm sees
    // the plain, conservative case — telling it otherwise would be a falsehood.
    heat !== undefined && heat > 0
      ? `Downstream, the producers your machines supply sold out ${heat} times in ` +
        `the last ${params.investWindow} months — unmet consumer demand that more ` +
        `or better machines would help meet.`
      : "",
    "Choose your strategy.",
  ].filter(Boolean).join(" ");
  return [{ role: "system", text: system }, { role: "user", text: user }];
}

/** The strategy to post: authored by the firm on --live, bounded by
 *  `strategyGate`. Returns null when there is no live client, the firm is not a
 *  tech firm in good standing, it has no delivered line to build on (nothing to
 *  decide), the model cannot produce a valid word, or the gate refuses — the
 *  signal for the caller to post no strategy this period. */
export async function decideStrategy(
  ctx: HarnessCtx,
  world: World,
  firmId: Id,
  heat?: number,
): Promise<StrategyMode | null> {
  if (!ctx.client) return null;
  const firm = world.firms[firmId];
  if (!firm || firm.folded || firm.kind !== "tech") return null;
  // No delivered generation: strategyGate would refuse every mode, so there is
  // nothing to author. Skip before the model call rather than waste it.
  if (!currentLine(world, firmId)) return null;
  const authored = await author(ctx.client, strategyPrompt(world, firmId, heat), decodeStrategy);
  if (authored === null) return null;
  const gate = strategyGate(world, firmId, authored); // the gate disposes
  return gate.ok ? authored : null;
}
