import { ATTRIBUTION, type FairView, type GuardInput, type GuardReport, type PoolView, type QuoteView, type Reason, type Verdict } from "./types";
import { POLICY, USDC_MINT, deviationBps } from "./policy";

export type DecisionSnapshot = {
  mint: string;
  symbol: string | null;
  decimals: number | null;
  fair: FairView;
  onchainPrice: GuardReport["onchainPrice"];
  pools: PoolView[];
  quote: QuoteView | null;
  safety: {
    holders: number | null;
    top10Pct: number | null;
    honeypot: string | null;
    gtScore: number | null;
  } | null;
  notes: string[];
  sources: string[];
};

function severityRank(verdict: Verdict): number {
  if (verdict === "BLOCK") return 2;
  if (verdict === "WARN") return 1;
  return 0;
}

export function combineVerdict(reasons: Reason[]): Verdict {
  let verdict: Verdict = "ALLOW";
  for (const reason of reasons) {
    if (reason.severity === "INFO") continue;
    if (severityRank(reason.severity) > severityRank(verdict)) verdict = reason.severity;
  }
  return verdict;
}

function tokenReasons(safety: DecisionSnapshot["safety"]): Reason[] {
  if (!safety) return [];
  const reasons: Reason[] = [];
  if (safety.honeypot === "true") {
    reasons.push({
      code: "honeypot",
      severity: "BLOCK",
      detail: "GeckoTerminal is_honeypot is true.",
      evidence: { isHoneypot: safety.honeypot },
    });
  } else if (safety.honeypot === "unknown") {
    reasons.push({
      code: "honeypot_unknown",
      severity: "INFO",
      detail: "GeckoTerminal is_honeypot is unknown. No honeypot block was applied.",
      evidence: { isHoneypot: safety.honeypot },
    });
  } else if (safety.honeypot === "false") {
    reasons.push({
      code: "honeypot_clear",
      severity: "INFO",
      detail: "GeckoTerminal is_honeypot is false.",
      evidence: { isHoneypot: safety.honeypot },
    });
  }
  if (safety.holders != null && safety.top10Pct != null) {
    const concentrated = safety.top10Pct >= POLICY.holderTop10WarnPct;
    reasons.push({
      code: concentrated ? "holder_concentration" : "holders",
      severity: concentrated ? "WARN" : "INFO",
      detail: concentrated
        ? "Top 10 wallets hold at least the configured share of supply."
        : "Holder distribution is below the concentration warning.",
      evidence: { holders: safety.holders, top10Pct: safety.top10Pct, warnAtPct: POLICY.holderTop10WarnPct },
    });
  }
  if (safety.gtScore != null) {
    reasons.push({
      code: "gt_score",
      severity: "INFO",
      detail: "GeckoTerminal gt_score is reported and does not change the verdict by itself.",
      evidence: { gtScore: safety.gtScore },
    });
  }
  return reasons;
}

function deviationReason(bps: number | null): Reason | null {
  if (bps == null) return null;
  const abs = Math.abs(bps);
  const severity = abs >= POLICY.blockDeviationBps ? "BLOCK" : abs >= POLICY.warnDeviationBps ? "WARN" : "INFO";
  const side = bps > 0 ? "above" : bps < 0 ? "below" : "at";
  return {
    code: "price_deviation",
    severity,
    detail: `Execution price is ${side} the fair price.`,
    evidence: {
      deviationBps: bps,
      warnBps: POLICY.warnDeviationBps,
      blockBps: POLICY.blockDeviationBps,
    },
  };
}

function poolCapacityReasons(pool: PoolView, orderUsd: number): Reason[] {
  if (pool.reserveUsd == null) {
    return [
      {
        code: "reserve_unknown",
        severity: "WARN",
        detail: "The pool has no reserve_in_usd, so capacity was not checked.",
        evidence: { reserveUsd: null, orderUsd },
      },
    ];
  }
  const blockAt = orderUsd * POLICY.blockReserveMultiple;
  const warnAt = orderUsd * POLICY.warnReserveMultiple;
  if (pool.reserveUsd < blockAt) {
    return [
      {
        code: "thin_pool",
        severity: "BLOCK",
        detail: "Pool reserve is below 2× the order, so this pool cannot take the size.",
        evidence: { reserveUsd: pool.reserveUsd, orderUsd, minimumReserveUsd: blockAt },
      },
    ];
  }
  if (pool.reserveUsd < warnAt) {
    return [
      {
        code: "thin_pool",
        severity: "WARN",
        detail: "Pool reserve is below 10× the order.",
        evidence: { reserveUsd: pool.reserveUsd, orderUsd, warnReserveUsd: warnAt },
      },
    ];
  }
  return [
    {
      code: "pool_capacity",
      severity: "INFO",
      detail: "Pool reserve covers 10× the order.",
      evidence: { reserveUsd: pool.reserveUsd, orderUsd },
    },
  ];
}

function stalePoolReason(pool: PoolView): Reason | null {
  if (pool.h24Trades == null) return null;
  if (pool.h24Trades > 0) {
    return {
      code: "pool_activity",
      severity: "INFO",
      detail: "The pool recorded buys and sells over 24 hours.",
      evidence: { h24Trades: pool.h24Trades },
    };
  }
  return {
    code: "stale_pool",
    severity: "WARN",
    detail: "The pool recorded 0 buys and 0 sells over 24 hours.",
    evidence: { h24Trades: 0 },
  };
}

function stalePriceReason(fair: FairView, nowUnix: number): Reason | null {
  if (fair.lastUpdatedUnix == null || fair.priceUsd == null) return null;
  const age = nowUnix - fair.lastUpdatedUnix;
  if (age < 0) return null;
  if (age >= POLICY.staleBlockSeconds) {
    return {
      code: "stale_price",
      severity: "BLOCK",
      detail: "Fair price last_updated_at is at least 60 minutes old.",
      evidence: { ageSeconds: age, lastUpdatedUnix: fair.lastUpdatedUnix },
    };
  }
  if (age >= POLICY.staleWarnSeconds) {
    return {
      code: "stale_price",
      severity: "WARN",
      detail: "Fair price last_updated_at is at least 10 minutes old.",
      evidence: { ageSeconds: age, lastUpdatedUnix: fair.lastUpdatedUnix },
    };
  }
  return {
    code: "price_fresh",
    severity: "INFO",
    detail: "Fair price last_updated_at is inside 10 minutes.",
    evidence: { ageSeconds: age, lastUpdatedUnix: fair.lastUpdatedUnix },
  };
}

function executionPrice(quote: QuoteView, decimals: number | null): number | null {
  if (quote.inUsd == null || decimals == null) return null;
  const out = Number(quote.outAmountRaw);
  if (!Number.isFinite(out) || out <= 0) return null;
  const tokens = out / 10 ** decimals;
  if (!(tokens > 0)) return null;
  return quote.inUsd / tokens;
}

function assessQuote(snapshot: DecisionSnapshot, quote: QuoteView): { verdict: Verdict; reasons: Reason[]; quote: QuoteView } {
  const reasons: Reason[] = [...tokenReasons(snapshot.safety)];
  const price = executionPrice(quote, snapshot.decimals);
  const bps = snapshot.fair.priceUsd != null && price != null ? deviationBps(price, snapshot.fair.priceUsd) : null;
  const priced: QuoteView = { ...quote, executionPriceUsd: price, deviationBps: bps };
  const deviation = deviationReason(bps);
  if (deviation) reasons.push(deviation);
  if (price == null && snapshot.fair.priceUsd != null) {
    reasons.push({
      code: "execution_price_missing",
      severity: "WARN",
      detail: "The quote is missing inUsd or token decimals, so deviation was not computed.",
      evidence: { inUsd: quote.inUsd, decimals: snapshot.decimals },
    });
  }
  for (const leg of quote.legs) {
    if (!leg.ammKey || quote.inUsd == null) continue;
    const pool = snapshot.pools.find((item) => item.address === leg.ammKey);
    if (!pool) continue;
    reasons.push(...poolCapacityReasons(pool, quote.inUsd));
  }
  return { verdict: combineVerdict(reasons), reasons, quote: priced };
}

function disagreement(snapshot: DecisionSnapshot): Reason | null {
  const fair = snapshot.fair.priceUsd;
  const onchain = snapshot.onchainPrice?.priceUsd ?? null;
  if (fair == null || onchain == null) return null;
  if (snapshot.fair.provider === "geckoterminal") return null;
  const bps = deviationBps(onchain, fair);
  if (bps == null) return null;
  const severity = Math.abs(bps) >= POLICY.disagreementWarnBps ? "WARN" : "INFO";
  return {
    code: severity === "WARN" ? "fair_price_disagreement" : "onchain_reference",
    severity,
    detail:
      severity === "WARN"
        ? "GeckoTerminal token price and the CoinGecko fair price differ by at least 200 bps."
        : "GeckoTerminal token price is shown next to the CoinGecko fair price.",
    evidence: { coingeckoUsd: fair, geckoterminalUsd: onchain, deviationBps: bps },
  };
}

export function decide(input: GuardInput & { amountRaw: string }, snapshot: DecisionSnapshot, nowUnix: number): GuardReport {
  const pool = input.poolAddress ? snapshot.pools.find((item) => item.address === input.poolAddress) ?? null : null;
  const notes = [...snapshot.notes];
  const missingPool = Boolean(input.poolAddress) && !pool;

  const shared: Reason[] = [];
  const fresh = stalePriceReason(snapshot.fair, nowUnix);
  if (fresh) shared.push(fresh);
  const gap = disagreement(snapshot);
  if (gap) shared.push(gap);
  if (snapshot.fair.priceUsd == null) {
    shared.push({
      code: "fair_price_missing",
      severity: "WARN",
      detail: "No fair price was loaded from CoinGecko or GeckoTerminal.",
      evidence: { fairPriceUsd: null },
    });
  }

  let primaryReasons: Reason[];
  let quote: QuoteView | null = null;
  let alternative: GuardReport["alternative"] = null;

  if (missingPool) {
    primaryReasons = [
      ...shared,
      ...tokenReasons(snapshot.safety),
      {
        code: "pool_not_found",
        severity: "WARN",
        detail: "The pool address was not in the pools returned for this mint, so capacity was not checked.",
        evidence: { poolAddress: input.poolAddress ?? null },
      },
    ];
    if (snapshot.quote) {
      const judged = assessQuote(snapshot, snapshot.quote);
      alternative = { verdict: judged.verdict, reasons: [...shared, ...judged.reasons], quote: judged.quote };
    }
  } else if (pool) {
    primaryReasons = [...shared, ...tokenReasons(snapshot.safety), ...poolCapacityReasons(pool, input.amountUsd)];
    const stale = stalePoolReason(pool);
    if (stale) primaryReasons.push(stale);
    if (pool.spotPriceUsd != null && snapshot.fair.priceUsd != null) {
      const bps = deviationBps(pool.spotPriceUsd, snapshot.fair.priceUsd);
      primaryReasons.push({
        code: "spot_vs_fair",
        severity: "INFO",
        detail: "Pool spot versus fair price. This is not an execution quote.",
        evidence: { spotPriceUsd: pool.spotPriceUsd, fairPriceUsd: snapshot.fair.priceUsd, deviationBps: bps },
      });
    }
    primaryReasons.push({
      code: "no_execution_quote",
      severity: "INFO",
      detail: "No fill amount was supplied for this pool. Capacity is judged from reserve_in_usd. The Jupiter order is the alternative route.",
      evidence: { poolAddress: pool.address },
    });
    if (snapshot.quote) {
      const judged = assessQuote(snapshot, snapshot.quote);
      alternative = { verdict: judged.verdict, reasons: [...shared, ...judged.reasons], quote: judged.quote };
    } else {
      primaryReasons.push({
        code: "jupiter_unavailable",
        severity: "WARN",
        detail: "Jupiter did not return an order, so there is no alternative route.",
        evidence: { quote: null },
      });
    }
  } else if (snapshot.quote) {
    const judged = assessQuote(snapshot, snapshot.quote);
    quote = judged.quote;
    primaryReasons = [...shared, ...judged.reasons];
  } else {
    primaryReasons = [
      ...shared,
      ...tokenReasons(snapshot.safety),
      {
        code: "jupiter_unavailable",
        severity: "WARN",
        detail: "Jupiter did not return an order and no pool was selected.",
        evidence: { quote: null },
      },
    ];
  }

  const verdict = combineVerdict(primaryReasons);
  const jupiterVerdict = pool ? alternative?.verdict ?? null : verdict;
  const jupiterQuote = pool ? alternative?.quote ?? null : quote;
  let avoidedLossUsd: number | null = null;
  let formula: string | null = null;
  if (
    verdict === "BLOCK" &&
    jupiterVerdict === "BLOCK" &&
    jupiterQuote?.inUsd != null &&
    jupiterQuote.outUsd != null &&
    jupiterQuote.inUsd > jupiterQuote.outUsd
  ) {
    avoidedLossUsd = jupiterQuote.inUsd - jupiterQuote.outUsd;
    formula = "Jupiter inUsdValue minus outUsdValue on the blocked route. The agent did not trade that route.";
  }

  return {
    attribution: ATTRIBUTION,
    verdict,
    reasons: primaryReasons,
    input: {
      inputMint: USDC_MINT,
      outputMint: input.outputMint,
      symbol: snapshot.symbol ?? input.symbol ?? null,
      amountUsd: input.amountUsd,
      amountRaw: input.amountRaw,
      poolAddress: input.poolAddress ?? null,
    },
    fair: snapshot.fair,
    onchainPrice: snapshot.onchainPrice,
    pool,
    quote,
    alternative,
    money: { orderUsd: input.amountUsd, avoidedLossUsd, formula },
    sources: snapshot.sources,
    notes,
  };
}
