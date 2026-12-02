"use client";

import { useEffect, useState } from "react";
import { formatUsd } from "../lib/format";
import type { GuardReport } from "../lib/types";
import { ReportView, VerdictStamp } from "./report-view";

type Activity = {
  attribution: string;
  entries: {
    id: string;
    at: string;
    channel: string;
    symbol: string | null;
    outputMint: string;
    amountUsd: number;
    verdict: "ALLOW" | "WARN" | "BLOCK";
    avoidedLossUsd: number | null;
    sources: string[];
    payment: { status: string; transaction: string | null } | null;
  }[];
  totals: {
    calls: number;
    blocked: number;
    warned: number;
    allowed: number;
    paymentsSettled: number;
    paymentsUsd: number | null;
    avoidedLossUsd: number | null;
    notionalRefusedUsd: number;
  };
  x402: { enforced: boolean; price: string; network: string; payTo: string | null; facilitator: string; experimental: string };
};

const PRESETS = [
  { symbol: "BRS", mint: "BRSxQRUaGswjLs7ewcH7uXj3r7SgmfKSSLLXyCKHZtUo", pool: "RWj6uM5PEhpyLcDQrjRwYxo4HZcBSsmPZ6oA5Y1efdv" },
  { symbol: "WEIRDCAT", mint: "9QdxtSg9wd3HFMmyvaxM2t1jJ7bEW7tVxnPVhnhBpump", pool: "BXTtAHyv5rtbEswv63jRYpYELfn29eQaACv3K3r1A3Jh" },
  { symbol: "SOL", mint: "So11111111111111111111111111111111111111112", pool: "" },
];

export function Dashboard() {
  const [activity, setActivity] = useState<Activity | null>(null);
  const [preset, setPreset] = useState(PRESETS[0].symbol);
  const [amount, setAmount] = useState("50");
  const [report, setReport] = useState<GuardReport | null>(null);
  const [gate, setGate] = useState<string>("The paid route has not been called from this page yet.");
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    const response = await fetch("/api/v1/activity", { cache: "no-store" });
    if (response.ok) setActivity((await response.json()) as Activity);
  }

  useEffect(() => {
    const timer = setInterval(() => void refresh(), 4000);
    void refresh();
    return () => clearInterval(timer);
  }, []);

  const selected = PRESETS.find((item) => item.symbol === preset) ?? PRESETS[0];

  async function callGuard() {
    setError(null);
    const response = await fetch("/api/v1/guard", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        outputMint: selected.mint,
        amountUsd: Number(amount),
        poolAddress: selected.pool || null,
        symbol: selected.symbol,
      }),
    });
    const body = await response.text();
    if (response.status === 402) {
      setReport(null);
      setGate(`HTTP 402 from /api/v1/guard. ${body}`);
      return;
    }
    if (!response.ok) {
      setError(body);
      setGate(`HTTP ${response.status}. ${body}`);
      return;
    }
    setReport(JSON.parse(body) as GuardReport);
    setGate(`HTTP ${response.status}. Payment header: ${response.headers.get("x-geckoguard-payment") ?? "see ledger"}.`);
    void refresh();
  }

  const totals = activity?.totals;
  return (
    <div>
      <div className="lede">
        <h1>Is this quote fair, and can the pool take it?</h1>
        <p>
          GeckoGuard is a pay-per-call check for trading agents. It compares a Solana order with a CoinGecko fair price, onchain pool reserves, and a Jupiter route, then answers ALLOW, WARN, or BLOCK.
        </p>
      </div>
      <div className="attr">
        <strong>{activity?.attribution ?? "Data by CoinGecko API"}</strong>
        <span>{activity?.x402.enforced ? `x402 on ${activity.x402.price}` : "x402 gate open until X402_PAY_TO is set"}</span>
      </div>
      <section className="grid stats">
        <article className="card">
          <div className="k">Calls</div>
          <div className="v">{totals ? totals.calls : "—"}</div>
          <div className="s">Ledger rows from this process. Zero means none yet.</div>
        </article>
        <article className="card">
          <div className="k">x402 settled</div>
          <div className="v">{totals ? totals.paymentsSettled : "—"}</div>
          <div className="s">
            {totals?.paymentsUsd == null ? "No settled amount in the ledger." : `${formatUsd(totals.paymentsUsd)} parsed from receipts.`}
          </div>
        </article>
        <article className="card">
          <div className="k">Trades blocked</div>
          <div className="v">{totals ? totals.blocked : "—"}</div>
          <div className="s">
            Blocked order notional {totals ? formatUsd(totals.notionalRefusedUsd) : "—"}. That is the order size, not a measured loss.
          </div>
        </article>
        <article className="card">
          <div className="k">Value gap avoided</div>
          <div className="v">{totals?.avoidedLossUsd == null ? "—" : formatUsd(totals.avoidedLossUsd)}</div>
          <div className="s">Sum of Jupiter inUsd minus outUsd, only when that route itself was blocked.</div>
        </article>
      </section>
      <section className="grid split">
        <article className="card">
          <div className="k">Live ledger</div>
          <div className="feed">
            {activity && activity.entries.length === 0 ? <p className="muted">No calls yet. Run the demo agent or send a guard request.</p> : null}
            {activity?.entries.map((entry) => (
              <div key={entry.id} className="row">
                <div>
                  <VerdictStamp verdict={entry.verdict} /> {entry.symbol ?? entry.outputMint.slice(0, 4)} · {formatUsd(entry.amountUsd)}
                  <div className="mono muted">
                    {entry.at} · {entry.channel} · {entry.payment?.status ?? "no payment"} · gap {entry.avoidedLossUsd == null ? "—" : formatUsd(entry.avoidedLossUsd)}
                  </div>
                </div>
                <div className="mono muted">{entry.sources[0] ?? ""}</div>
              </div>
            ))}
          </div>
        </article>
        <article className="card">
          <div className="k">x402 gate</div>
          <p>{activity?.x402.experimental}</p>
          <p className="mono">
            {activity?.x402.network}
            <br />
            payTo {activity?.x402.payTo ?? "unset"}
            <br />
            {activity?.x402.facilitator}
          </p>
          <p>{gate}</p>
          <form
            className="stack"
            onSubmit={(event) => {
              event.preventDefault();
              void callGuard();
            }}
          >
            <label>
              Order
              <select value={preset} onChange={(event) => setPreset(event.target.value)}>
                {PRESETS.map((item) => (
                  <option key={item.symbol}>{item.symbol}</option>
                ))}
              </select>
            </label>
            <label>
              USDC notional
              <input value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="decimal" />
            </label>
            <button className="go" type="submit">
              Call /api/v1/guard
            </button>
          </form>
          {error ? <p className="error">{error}</p> : null}
        </article>
      </section>
      {report ? (
        <article className="card" style={{ marginTop: 14 }}>
          <div className="attr">
            <strong>Data by CoinGecko API</strong>
            <span>This card uses the guard response, including any fixture fallback noted below.</span>
          </div>
          <ReportView report={report} />
        </article>
      ) : null}
    </div>
  );
}
