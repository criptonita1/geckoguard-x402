"use client";

import { useState } from "react";
import type { GuardReport } from "../lib/types";
import { ReportView } from "./report-view";

type Outcome = {
  order: { id: string; symbol: string; brief: string; amountUsd: number; poolAddress: string | null };
  report: GuardReport;
  action: "executed" | "rerouted" | "refused";
  chosen: "primary" | "alternative" | null;
  execution: { status: string; cluster: string; detail: string; signature: string | null; jupiterExecute: string } | null;
};

export function DemoClient() {
  const [outcomes, setOutcomes] = useState<Outcome[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/v1/demo/run", { method: "POST" });
      const body = (await response.json()) as { outcomes?: Outcome[]; error?: string };
      if (!response.ok || !body.outcomes) throw new Error(body.error ?? `HTTP ${response.status}`);
      setOutcomes(body.outcomes);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Demo failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="lede">
        <h1>Buy $50. Ask first.</h1>
        <p>
          The demo agent walks three orders. It executes a signature only when the chosen route is ALLOW, and only as a devnet memo. Jupiter <span className="mono">/execute</span> is mainnet settlement, so it is never called.
        </p>
      </div>
      <div className="attr">
        <strong>Data by CoinGecko API</strong>
        <span>Live calls first. Recorded fixtures fill gaps and are labelled in each report.</span>
      </div>
      <button className="go" type="button" onClick={() => void run()} disabled={busy}>
        {busy ? "Checking routes…" : "Run the demo agent"}
      </button>
      {error ? <p className="error">{error}</p> : null}
      <div className="outcomes">
        {outcomes?.map((outcome) => (
          <article key={outcome.order.id} className={outcome.order.id === "brs" ? "ticket" : "card"}>
            <p className="k">{outcome.order.brief}</p>
            <p>
              Action <strong>{outcome.action}</strong>
              {outcome.chosen ? ` · signed route ${outcome.chosen}` : " · nothing signed"}
            </p>
            {outcome.execution ? (
              <p>
                {outcome.execution.status} · {outcome.execution.cluster} · {outcome.execution.jupiterExecute}
                <br />
                {outcome.execution.detail}
                {outcome.execution.signature ? <span className="mono"> {outcome.execution.signature}</span> : null}
              </p>
            ) : (
              <p>No signature. The route under review was not ALLOW, and neither was the Jupiter alternative.</p>
            )}
            <ReportView report={outcome.report} />
          </article>
        ))}
      </div>
    </div>
  );
}
