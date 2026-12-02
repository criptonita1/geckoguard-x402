export type Verdict = "ALLOW" | "WARN" | "BLOCK";

export type Severity = "INFO" | "WARN" | "BLOCK";

export type Provider = "coingecko" | "geckoterminal" | "jupiter" | "none";

export type Origin = "live" | "fixture";

export type Reason = {
  code: string;
  severity: Severity;
  detail: string;
  evidence: Record<string, string | number | null>;
};

export type PoolView = {
  address: string;
  name: string | null;
  dex: string | null;
  reserveUsd: number | null;
  reserveText: string | null;
  spotPriceUsd: number | null;
  spotPriceText: string | null;
  h24Trades: number | null;
  origin: Origin;
};

export type QuoteView = {
  venue: "jupiter";
  inAmountRaw: string;
  outAmountRaw: string;
  inUsd: number | null;
  outUsd: number | null;
  executionPriceUsd: number | null;
  deviationBps: number | null;
  priceImpactPercent: number | null;
  router: string | null;
  requestId: string | null;
  legs: { label: string | null; ammKey: string | null }[];
  origin: Origin;
};

export type FairView = {
  priceUsd: number | null;
  priceText: string | null;
  lastUpdatedUnix: number | null;
  provider: Provider;
  origin: Origin;
};

export type GuardReport = {
  attribution: "Data by CoinGecko API";
  verdict: Verdict;
  reasons: Reason[];
  input: {
    inputMint: string;
    outputMint: string;
    symbol: string | null;
    amountUsd: number;
    amountRaw: string;
    poolAddress: string | null;
  };
  fair: FairView;
  onchainPrice: { priceUsd: number | null; priceText: string | null; origin: Origin } | null;
  pool: PoolView | null;
  quote: QuoteView | null;
  alternative: {
    verdict: Verdict;
    reasons: Reason[];
    quote: QuoteView | null;
  } | null;
  money: {
    orderUsd: number;
    avoidedLossUsd: number | null;
    formula: string | null;
  };
  sources: string[];
  notes: string[];
};

export type GuardInput = {
  outputMint: string;
  amountUsd: number;
  poolAddress?: string | null;
  symbol?: string | null;
};

export const ATTRIBUTION = "Data by CoinGecko API" as const;
