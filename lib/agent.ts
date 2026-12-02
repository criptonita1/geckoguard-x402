import { anchorAllowRoute, type ExecutionReceipt } from "./execute";
import { runGuard } from "./guard";
import { recordReport } from "./ledger";
import { BRS_MINT, BRS_THIN_POOL, WEIRDCAT_MINT, WEIRDCAT_POOL } from "./snapshot";
import { SOL_MINT } from "./policy";
import type { GuardReport, Verdict } from "./types";

export type DemoOrder = {
  id: string;
  symbol: string;
  outputMint: string;
  amountUsd: number;
  poolAddress: string | null;
  brief: string;
};

export const DEMO_ORDERS: DemoOrder[] = [
  {
    id: "weirdcat",
    symbol: "WEIRDCAT",
    outputMint: WEIRDCAT_MINT,
    amountUsd: 50,
    poolAddress: WEIRDCAT_POOL,
    brief: "Buy $50 of WEIRDCAT. The order names the Pump.fun pool from the recording.",
  },
  {
    id: "brs",
    symbol: "BRS",
    outputMint: BRS_MINT,
    amountUsd: 50,
    poolAddress: BRS_THIN_POOL,
    brief: "Buy $50 of BRS. The order names the thinner BRS/SOL pool instead of the deep USDC pool.",
  },
  {
    id: "sol",
    symbol: "SOL",
    outputMint: SOL_MINT,
    amountUsd: 50,
    poolAddress: null,
    brief: "Buy $50 of SOL. No pool is named, so the Jupiter order is the route under review.",
  },
];

export type AgentAction = "executed" | "rerouted" | "refused";

export type OrderOutcome = {
  order: DemoOrder;
  report: GuardReport;
  action: AgentAction;
  chosen: "primary" | "alternative" | null;
  execution: ExecutionReceipt | null;
};

function choose(report: GuardReport): { action: AgentAction; chosen: OrderOutcome["chosen"]; verdict: Verdict | null } {
  if (report.verdict === "ALLOW") return { action: "executed", chosen: "primary", verdict: report.verdict };
  if (report.alternative?.verdict === "ALLOW") return { action: "rerouted", chosen: "alternative", verdict: "ALLOW" };
  return { action: "refused", chosen: null, verdict: null };
}

export async function runDemoSession(): Promise<{ outcomes: OrderOutcome[]; attribution: GuardReport["attribution"] }> {
  const outcomes: OrderOutcome[] = [];
  for (const order of DEMO_ORDERS) {
    const report = await runGuard({
      outputMint: order.outputMint,
      amountUsd: order.amountUsd,
      poolAddress: order.poolAddress,
      symbol: order.symbol,
    });
    recordReport({ channel: "demo-agent", report, payment: null });
    const choice = choose(report);
    let execution: ExecutionReceipt | null = null;
    if (choice.chosen) {
      const requestId = choice.chosen === "alternative" ? report.alternative?.quote?.requestId : report.quote?.requestId;
      execution = await anchorAllowRoute(`GeckoGuard ALLOW ${order.symbol} ${requestId ?? "no-request-id"}`);
    }
    outcomes.push({ order, report, action: choice.action, chosen: choice.chosen, execution });
  }
  return { outcomes, attribution: "Data by CoinGecko API" };
}
