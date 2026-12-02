import manifest from "../fixtures/manifest.json";
import brsInfo from "../fixtures/raw/brs-info.json";
import brsPools from "../fixtures/raw/brs-pools.json";
import cgBrs from "../fixtures/raw/coingecko-brs.json";
import cgCat from "../fixtures/raw/coingecko-weirdcat.json";
import cgSol from "../fixtures/raw/coingecko-sol.json";
import gtBrsSol from "../fixtures/raw/geckoterminal-price-brs-sol.json";
import gtCat from "../fixtures/raw/geckoterminal-price-weirdcat.json";
import jupBrs from "../fixtures/raw/jup-brs-50.json";
import jupCat from "../fixtures/raw/jup-weirdcat-50.json";
import jupSol from "../fixtures/raw/jup-sol-50.json";
import catInfo from "../fixtures/raw/weirdcat-info.json";
import catPool from "../fixtures/raw/weirdcat-pool.json";
import type { DecisionSnapshot } from "./decision";
import {
  parseCoinGeckoCoinPrice,
  parseCoinGeckoTokenPrice,
  parseGeckoTerminalPrice,
  parseJupiterOrder,
  parsePoolPayload,
  parseTokenInfo,
} from "./parse-market";
import { FIXTURE_USDC_RAW, SOL_MINT, USDC_MINT, finiteNumber } from "./policy";
import type { FairView, Origin, QuoteView } from "./types";

export const BRS_MINT = "BRSxQRUaGswjLs7ewcH7uXj3r7SgmfKSSLLXyCKHZtUo";
export const WEIRDCAT_MINT = "9QdxtSg9wd3HFMmyvaxM2t1jJ7bEW7tVxnPVhnhBpump";
export const BRS_THIN_POOL = "RWj6uM5PEhpyLcDQrjRwYxo4HZcBSsmPZ6oA5Y1efdv";
export const WEIRDCAT_POOL = "BXTtAHyv5rtbEswv63jRYpYELfn29eQaACv3K3r1A3Jh";

const RECORDED_ON = manifest.recordedOn;

type Bundle = {
  cgToken: unknown | null;
  cgCoinId: string | null;
  cgCoin: unknown | null;
  gtPrice: unknown;
  pools: unknown[];
  info: unknown | null;
  jupiter: unknown;
};

const BUNDLES: Record<string, Bundle> = {
  [BRS_MINT]: {
    cgToken: cgBrs,
    cgCoinId: null,
    cgCoin: null,
    gtPrice: gtBrsSol,
    pools: [brsPools],
    info: brsInfo,
    jupiter: jupBrs,
  },
  [WEIRDCAT_MINT]: {
    cgToken: cgCat,
    cgCoinId: null,
    cgCoin: null,
    gtPrice: gtCat,
    pools: [catPool],
    info: catInfo,
    jupiter: jupCat,
  },
  [SOL_MINT]: {
    cgToken: null,
    cgCoinId: "solana",
    cgCoin: cgSol,
    gtPrice: gtBrsSol,
    pools: [brsPools],
    info: null,
    jupiter: jupSol,
  },
};

function decimalsFromPools(payloads: unknown[], mint: string): number | null {
  for (const payload of payloads) {
    const included = (payload as { included?: unknown[] }).included ?? [];
    for (const item of included) {
      const attributes = (item as { attributes?: { address?: string; decimals?: unknown } }).attributes;
      if (attributes?.address === mint) {
        const decimals = finiteNumber(attributes.decimals);
        if (decimals != null) return decimals;
      }
    }
  }
  return null;
}

function toQuote(parsed: NonNullable<ReturnType<typeof parseJupiterOrder>>, origin: Origin): QuoteView {
  return {
    venue: "jupiter",
    inAmountRaw: parsed.inAmount,
    outAmountRaw: parsed.outAmount,
    inUsd: parsed.inUsd,
    outUsd: parsed.outUsd,
    executionPriceUsd: null,
    deviationBps: null,
    priceImpactPercent: parsed.priceImpactPercent,
    router: parsed.router,
    requestId: parsed.requestId,
    legs: parsed.legs,
    origin,
  };
}

export function fixtureSnapshot(mint: string, amountRaw: string): DecisionSnapshot {
  const bundle = BUNDLES[mint];
  const notes: string[] = [];
  const sources: string[] = [];
  if (!bundle) {
    return {
      mint,
      symbol: null,
      decimals: null,
      fair: { priceUsd: null, priceText: null, lastUpdatedUnix: null, provider: "none", origin: "fixture" },
      onchainPrice: null,
      pools: [],
      quote: null,
      safety: null,
      notes: ["No recorded fixture for this mint."],
      sources: [],
    };
  }

  const info = bundle.info ? parseTokenInfo(bundle.info) : null;
  const pools = bundle.pools.flatMap((payload) => parsePoolPayload(payload, "fixture"));
  const usedPools = mint === SOL_MINT ? [] : pools;

  let fair: FairView = { priceUsd: null, priceText: null, lastUpdatedUnix: null, provider: "none", origin: "fixture" };
  if (bundle.cgToken) {
    const parsed = parseCoinGeckoTokenPrice(bundle.cgToken, mint);
    if (parsed) {
      fair = {
        priceUsd: parsed.usd,
        priceText: String(parsed.usd),
        lastUpdatedUnix: parsed.lastUpdatedUnix,
        provider: "coingecko",
        origin: "fixture",
      };
      sources.push(`fixture coingecko token_price recorded ${RECORDED_ON}`);
    }
  }
  if (fair.priceUsd == null && bundle.cgCoin && bundle.cgCoinId) {
    const parsed = parseCoinGeckoCoinPrice(bundle.cgCoin, bundle.cgCoinId);
    if (parsed) {
      fair = {
        priceUsd: parsed.usd,
        priceText: String(parsed.usd),
        lastUpdatedUnix: parsed.lastUpdatedUnix,
        provider: "coingecko",
        origin: "fixture",
      };
      sources.push(`fixture coingecko simple/price id=${bundle.cgCoinId} recorded ${RECORDED_ON}`);
    }
  }

  const gt = parseGeckoTerminalPrice(bundle.gtPrice, mint);
  let onchainPrice: DecisionSnapshot["onchainPrice"] = null;
  if (gt) {
    onchainPrice = { priceUsd: gt.usd, priceText: gt.text, origin: "fixture" };
    sources.push(`fixture geckoterminal token_price recorded ${RECORDED_ON}`);
    if (fair.priceUsd == null) {
      fair = {
        priceUsd: gt.usd,
        priceText: gt.text,
        lastUpdatedUnix: null,
        provider: "geckoterminal",
        origin: "fixture",
      };
      notes.push("CoinGecko had no price for this mint in the recording. Fair price is the GeckoTerminal token price.");
    }
  }

  let quote: QuoteView | null = null;
  if (amountRaw === FIXTURE_USDC_RAW) {
    const parsed = parseJupiterOrder(bundle.jupiter);
    if (parsed) {
      quote = toQuote(parsed, "fixture");
      sources.push(`fixture jupiter /swap/v2/order 50 USDC recorded ${RECORDED_ON}`);
    }
  } else {
    notes.push("The recorded Jupiter quote is for 50 USDC only, so it was not reused for this amount.");
  }

  if (usedPools.length) sources.push(`fixture geckoterminal pools recorded ${RECORDED_ON}`);
  if (info) sources.push(`fixture geckoterminal token info recorded ${RECORDED_ON}`);
  notes.push("One or more figures came from the recorded fixture, not a live call.");

  const decimals = info?.decimals ?? decimalsFromPools(bundle.pools, mint);
  return {
    mint,
    symbol: info?.symbol ?? (mint === SOL_MINT ? "SOL" : null),
    decimals,
    fair,
    onchainPrice,
    pools: usedPools,
    quote,
    safety: info
      ? {
          holders: info.holders,
          top10Pct: info.top10Pct,
          honeypot: info.honeypot,
          gtScore: info.gtScore,
        }
      : null,
    notes,
    sources,
  };
}

function coinGeckoConfig(): { base: string; headers: Record<string, string>; mode: "public" | "keyed" } {
  const key = process.env.COINGECKO_API_KEY?.trim();
  if (!key) return { base: "https://api.coingecko.com/api/v3", headers: {}, mode: "public" };
  const base = (process.env.COINGECKO_BASE_URL ?? "https://pro-api.coingecko.com/api/v3").replace(/\/$/, "");
  const header = process.env.COINGECKO_KEY_HEADER ?? (base.includes("pro-api") ? "x-cg-pro-api-key" : "x-cg-demo-api-key");
  return { base, headers: { [header]: key }, mode: "keyed" };
}

async function getJson(url: string, headers: Record<string, string> = {}): Promise<unknown> {
  const response = await fetch(url, {
    headers: { accept: "application/json", "user-agent": "GeckoGuard/0.1", ...headers },
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  return response.json();
}

export async function probeCoinGeckoX402(mint: string): Promise<string | null> {
  if (process.env.COINGECKO_USE_X402 !== "1") return null;
  const url = `https://pro-api.coingecko.com/api/v3/x402/onchain/simple/networks/solana/token_price/${mint}`;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(8_000) });
    return `CoinGecko x402 probe returned HTTP ${response.status}. This demo does not pay that endpoint, because settlement can be mainnet USDC. The fair price was not taken from it.`;
  } catch (error) {
    const message = error instanceof Error ? error.message : "request failed";
    return `CoinGecko x402 probe failed (${message}). The fair price was not taken from it.`;
  }
}

export async function loadSnapshot(mint: string, amountRaw: string): Promise<DecisionSnapshot> {
  const fallback = fixtureSnapshot(mint, amountRaw);
  if ((process.env.GECKOGUARD_DATA_MODE ?? "live") === "fixture") return fallback;

  const live: DecisionSnapshot = {
    ...fallback,
    fair: { ...fallback.fair },
    onchainPrice: fallback.onchainPrice ? { ...fallback.onchainPrice } : null,
    pools: [...fallback.pools],
    quote: fallback.quote ? { ...fallback.quote } : null,
    notes: [],
    sources: [],
  };

  const cg = coinGeckoConfig();
  const gtHeaders = { accept: "application/json;version=20230203" };
  const jupiterBase = (process.env.JUPITER_BASE_URL ?? "https://api.jup.ag").replace(/\/$/, "");
  const jupiterHeaders: Record<string, string> = {};
  if (process.env.JUPITER_API_KEY?.trim()) jupiterHeaders["x-api-key"] = process.env.JUPITER_API_KEY.trim();

  async function attempt<T>(run: () => Promise<T>): Promise<T | null> {
    try {
      return await run();
    } catch {
      return null;
    }
  }

  const [cgToken, cgCoin, gtPrice, pools, info, jupiter] = await Promise.all([
    mint === SOL_MINT
      ? Promise.resolve(null)
      : attempt(async () => {
          const payload = await getJson(
            `${cg.base}/simple/token_price/solana?contract_addresses=${mint}&vs_currencies=usd&include_last_updated_at=true`,
            cg.headers,
          );
          const parsed = parseCoinGeckoTokenPrice(payload, mint);
          if (!parsed) throw new Error("empty token price");
          return parsed;
        }),
    mint === SOL_MINT
      ? attempt(async () => {
          const payload = await getJson(`${cg.base}/simple/price?ids=solana&vs_currencies=usd&include_last_updated_at=true`, cg.headers);
          const parsed = parseCoinGeckoCoinPrice(payload, "solana");
          if (!parsed) throw new Error("empty sol price");
          return parsed;
        })
      : Promise.resolve(null),
    attempt(async () => {
      const payload = await getJson(`https://api.geckoterminal.com/api/v2/simple/networks/solana/token_price/${mint}`, gtHeaders);
      const parsed = parseGeckoTerminalPrice(payload, mint);
      if (!parsed) throw new Error("empty gt price");
      return parsed;
    }),
    mint === SOL_MINT
      ? Promise.resolve(null)
      : attempt(async () => {
          const payload = await getJson(`https://api.geckoterminal.com/api/v2/networks/solana/tokens/${mint}/pools?page=1`, gtHeaders);
          const parsed = parsePoolPayload(payload, "live");
          if (!parsed.length) throw new Error("no pools");
          return parsed;
        }),
    attempt(async () => {
      const payload = await getJson(`https://api.geckoterminal.com/api/v2/networks/solana/tokens/${mint}/info`, gtHeaders);
      const parsed = parseTokenInfo(payload);
      if (!parsed) throw new Error("no info");
      return parsed;
    }),
    attempt(async () => {
      const params = new URLSearchParams({ inputMint: USDC_MINT, outputMint: mint, amount: amountRaw });
      const payload = await getJson(`${jupiterBase}/swap/v2/order?${params.toString()}`, jupiterHeaders);
      const parsed = parseJupiterOrder(payload);
      if (!parsed) throw new Error("no order");
      return parsed;
    }),
  ]);

  const cgPrice = cgToken ?? cgCoin;
  if (cgPrice) {
    live.fair = {
      priceUsd: cgPrice.usd,
      priceText: String(cgPrice.usd),
      lastUpdatedUnix: cgPrice.lastUpdatedUnix,
      provider: "coingecko",
      origin: "live",
    };
    live.sources.push(cg.mode === "keyed" ? "live coingecko keyed price" : "live coingecko public price");
  } else if (gtPrice) {
    live.fair = {
      priceUsd: gtPrice.usd,
      priceText: gtPrice.text,
      lastUpdatedUnix: null,
      provider: "geckoterminal",
      origin: "live",
    };
    live.notes.push("CoinGecko had no price for this mint. Fair price is the live GeckoTerminal token price.");
  } else if (live.fair.origin === "fixture" && live.fair.priceUsd != null) {
    live.notes.push("Live price calls failed. Fair price is the recorded fixture.");
  }

  if (gtPrice) {
    live.onchainPrice = { priceUsd: gtPrice.usd, priceText: gtPrice.text, origin: "live" };
    live.sources.push("live geckoterminal token_price");
  } else if (live.onchainPrice?.origin === "fixture") {
    live.notes.push("Live GeckoTerminal token_price failed. Onchain price is the recorded fixture.");
  }

  if (pools) {
    live.pools = pools;
    live.sources.push("live geckoterminal pools");
  } else if (mint !== SOL_MINT && live.pools.some((pool) => pool.origin === "fixture")) {
    live.notes.push("Live GeckoTerminal pools failed. Pools are the recorded fixture.");
  }

  if (info) {
    live.symbol = info.symbol ?? live.symbol;
    live.decimals = info.decimals ?? live.decimals;
    live.safety = { holders: info.holders, top10Pct: info.top10Pct, honeypot: info.honeypot, gtScore: info.gtScore };
    live.sources.push("live geckoterminal token info");
  } else if (live.safety) {
    live.notes.push("Live GeckoTerminal token info failed. Holder and honeypot fields are the recorded fixture.");
  }

  if (jupiter) {
    live.quote = toQuote(jupiter, "live");
    live.sources.push("live jupiter /swap/v2/order");
  } else if (amountRaw === FIXTURE_USDC_RAW && live.quote?.origin === "fixture") {
    live.notes.push("Live Jupiter order failed. The quote is the recorded 50 USDC fixture.");
  } else {
    live.quote = null;
    live.notes.push("Live Jupiter order failed, and there is no recorded quote for this amount.");
  }

  const probe = await probeCoinGeckoX402(mint);
  if (probe) live.notes.push(probe);
  if (!live.sources.length) live.sources.push(...fallback.sources);
  return live;
}
