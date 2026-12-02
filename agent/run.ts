import { runDemoSession } from "../lib/agent";

const session = await runDemoSession();
for (const outcome of session.outcomes) {
  console.log(
    [
      outcome.order.symbol,
      outcome.report.verdict,
      outcome.action,
      outcome.report.money.avoidedLossUsd == null ? "gap —" : `gap ${outcome.report.money.avoidedLossUsd}`,
      outcome.execution?.status ?? "no-signature",
    ].join(" | "),
  );
}
console.log("Data by CoinGecko API");
