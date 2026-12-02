import { finiteNumber } from "./policy";
import type { Origin, PoolView } from "./types";

type Json = Record<string, unknown>;

function asRecord(value: unknown): Json | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : null;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function h24Trades(transactions: unknown): number | null {
  const bag = asRecord(transactions);
  const day = asRecord(bag?.h24);
  if (!day) return null;
  const buys = finiteNumber(day.buys);
  const sells = finiteNumber(day.sells);
  if (buys == null || sells == null) return null;
  return buys + sells;
}

function dexName(included: unknown[], dexId: string | null): string | null {
  if (!dexId) return null;
  for (const item of included) {
    const row = asRecord(item);
    if (!row || row.id !== dexId) continue;
    const attributes = asRecord(row.attributes);
    const name = attributes?.name;
    return typeof name === "string" ? name : dexId;
  }
  return dexId;
}

export function parsePool(entry: unknown, included: unknown[], origin: Origin): PoolView | null {
  const row = asRecord(entry);
  const attributes = asRecord(row?.attributes);
  if (!attributes) return null;
  const address = attributes.address;
  if (typeof address !== "string" || address.length < 32) return null;
  const relationships = asRecord(row?.relationships);
  const dexRel = asRecord(asRecord(relationships?.dex)?.data);
  const dexId = typeof dexRel?.id === "string" ? dexRel.id : null;
  const reserveText = typeof attributes.reserve_in_usd === "string" ? attributes.reserve_in_usd : null;
  const spotText = typeof attributes.base_token_price_usd === "string" ? attributes.base_token_price_usd : null;
  const name = typeof attributes.name === "string" ? attributes.name : null;
  return {
    address,
    name,
    dex: dexName(included, dexId),
    reserveUsd: finiteNumber(attributes.reserve_in_usd),
    reserveText,
    spotPriceUsd: finiteNumber(attributes.base_token_price_usd),
    spotPriceText: spotText,
    h24Trades: h24Trades(attributes.transactions),
    origin,
  };
}

export function parsePoolPayload(payload: unknown, origin: Origin): PoolView[] {
  const root = asRecord(payload);
  if (!root) return [];
  const included = asArray(root.included);
  const data = root.data;
  if (Array.isArray(data)) {
    return data.map((entry) => parsePool(entry, included, origin)).filter((pool): pool is PoolView => pool != null);
  }
  const single = parsePool(data, included, origin);
  return single ? [single] : [];
}

export type ParsedToken = {
  symbol: string | null;
  name: string | null;
  decimals: number | null;
  holders: number | null;
  top10Pct: number | null;
  holdersUpdatedAt: string | null;
  honeypot: string | null;
  gtScore: number | null;
};

export function parseTokenInfo(payload: unknown): ParsedToken | null {
  const attributes = asRecord(asRecord(asRecord(payload)?.data)?.attributes);
  if (!attributes) return null;
  const holders = asRecord(attributes.holders);
  const distribution = asRecord(holders?.distribution_percentage);
  const honeypot = attributes.is_honeypot;
  return {
    symbol: typeof attributes.symbol === "string" ? attributes.symbol : null,
    name: typeof attributes.name === "string" ? attributes.name : null,
    decimals: finiteNumber(attributes.decimals),
    holders: finiteNumber(holders?.count),
    top10Pct: finiteNumber(distribution?.top_10),
    holdersUpdatedAt: typeof holders?.last_updated === "string" ? holders.last_updated : null,
    honeypot: typeof honeypot === "string" || typeof honeypot === "boolean" ? String(honeypot) : null,
    gtScore: finiteNumber(attributes.gt_score),
  };
}

export function parseGeckoTerminalPrice(payload: unknown, mint: string): { text: string; usd: number } | null {
  const prices = asRecord(asRecord(asRecord(asRecord(payload)?.data)?.attributes)?.token_prices);
  const text = prices?.[mint];
  if (typeof text !== "string") return null;
  const usd = finiteNumber(text);
  if (usd == null) return null;
  return { text, usd };
}

export function parseCoinGeckoTokenPrice(payload: unknown, mint: string): { usd: number; lastUpdatedUnix: number | null } | null {
  const root = asRecord(payload);
  const row = asRecord(root?.[mint]);
  const usd = finiteNumber(row?.usd);
  if (usd == null) return null;
  return { usd, lastUpdatedUnix: finiteNumber(row?.last_updated_at) };
}

export function parseCoinGeckoCoinPrice(payload: unknown, id: string): { usd: number; lastUpdatedUnix: number | null } | null {
  const row = asRecord(asRecord(payload)?.[id]);
  const usd = finiteNumber(row?.usd);
  if (usd == null) return null;
  return { usd, lastUpdatedUnix: finiteNumber(row?.last_updated_at) };
}

export type ParsedJupiter = {
  inAmount: string;
  outAmount: string;
  inUsd: number | null;
  outUsd: number | null;
  priceImpactPercent: number | null;
  router: string | null;
  requestId: string | null;
  legs: { label: string | null; ammKey: string | null }[];
};

export function parseJupiterOrder(payload: unknown): ParsedJupiter | null {
  const root = asRecord(payload);
  if (!root) return null;
  if (typeof root.inAmount !== "string" || typeof root.outAmount !== "string") return null;
  const legs = asArray(root.routePlan).map((leg) => {
    const info = asRecord(asRecord(leg)?.swapInfo);
    return {
      label: typeof info?.label === "string" ? info.label : null,
      ammKey: typeof info?.ammKey === "string" ? info.ammKey : null,
    };
  });
  return {
    inAmount: root.inAmount,
    outAmount: root.outAmount,
    inUsd: finiteNumber(root.inUsdValue),
    outUsd: finiteNumber(root.outUsdValue),
    priceImpactPercent: finiteNumber(root.priceImpact),
    router: typeof root.router === "string" ? root.router : null,
    requestId: typeof root.requestId === "string" ? root.requestId : null,
    legs,
  };
}
