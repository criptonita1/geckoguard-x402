import type { GuardReport, Reason, Verdict } from "../lib/types";
import { formatBps, formatUsd } from "../lib/format";

function evidenceValue(value: string | number | null): string {
  if (value == null) return "—";
  if (typeof value === "number") {
    if (Number.isInteger(value)) return String(value);
    const abs = Math.abs(value);
    return abs >= 1
      ? value.toLocaleString("en-US", { maximumFractionDigits: 4 })
      : value.toPrecision(4);
  }
  return value;
}

export function VerdictStamp({ verdict }: { verdict: Verdict }) {
  return <span className={`stamp ${verdict}`}>{verdict}</span>;
}

function ReasonList({ reasons }: { reasons: Reason[] }) {
  const material = reasons.filter((reason) => reason.severity !== "INFO");
  const notes = reasons.filter((reason) => reason.severity === "INFO");
  return (
    <div className="reasons">
      {material.map((reason) => (
        <div key={`${reason.code}-${reason.severity}`} className="reason">
          <strong>{reason.severity}</strong> <span className="mono">{reason.code}</span>
          <div>{reason.detail}</div>
          <div className="evidence">
            {Object.entries(reason.evidence).map(([key, value]) => (
              <span key={key} className="mono">
                {key} {evidenceValue(value)}
              </span>
            ))}
          </div>
        </div>
      ))}
      {notes.length ? (
        <p className="muted">
          {notes.map((reason) => `${reason.code}`).join(" · ")}
        </p>
      ) : null}
    </div>
  );
}

export function ReportView({ report }: { report: GuardReport }) {
  const quote = report.quote ?? report.alternative?.quote ?? null;
  return (
    <div>
      <div className="outcome-head">
        <div>
          <div className="k">Verdict</div>
          <h3>
            {report.input.symbol ?? "Token"} · {formatUsd(report.input.amountUsd)}
          </h3>
        </div>
        <VerdictStamp verdict={report.verdict} />
      </div>
      <p className="muted">
        Fair {formatUsd(report.fair.priceUsd)} · {report.fair.provider} · {report.fair.origin}
        {report.fair.provider === "coingecko" && report.onchainPrice?.priceUsd != null
          ? ` · onchain ${formatUsd(report.onchainPrice.priceUsd)} (${report.onchainPrice.origin})`
          : ""}
      </p>
      {report.pool ? (
        <p>
          Pool {report.pool.name ?? report.pool.address} · reserve {report.pool.reserveText ?? formatUsd(report.pool.reserveUsd)} · 24h trades{" "}
          {report.pool.h24Trades ?? "—"} · {report.pool.dex ?? "dex unknown"} · {report.pool.origin}
        </p>
      ) : null}
      {quote ? (
        <p className="mono">
          Jupiter {quote.origin} in {formatUsd(quote.inUsd)} → out {formatUsd(quote.outUsd)} · deviation {formatBps(quote.deviationBps)} · impact{" "}
          {quote.priceImpactPercent == null ? "—" : `${quote.priceImpactPercent.toFixed(2)}%`} · {quote.router ?? "router unknown"}
        </p>
      ) : null}
      {report.alternative ? (
        <p>
          Alternative route <VerdictStamp verdict={report.alternative.verdict} />
        </p>
      ) : null}
      <p>
        Value gap avoided: {report.money.avoidedLossUsd == null ? "—" : formatUsd(report.money.avoidedLossUsd)}
        {report.money.formula ? ` · ${report.money.formula}` : ""}
      </p>
      <ReasonList reasons={report.reasons} />
      {report.alternative ? (
        <>
          <p className="k">Alternative reasons</p>
          <ReasonList reasons={report.alternative.reasons.filter((reason) => reason.severity !== "INFO" || reason.code === "price_deviation")} />
        </>
      ) : null}
      {report.notes.length ? <p className="muted">{report.notes.join(" ")}</p> : null}
      <p className="mono muted">{report.sources.join(" · ")}</p>
    </div>
  );
}
