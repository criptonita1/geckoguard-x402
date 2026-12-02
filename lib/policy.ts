export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const USDC_DECIMALS = 6;
export const SOL_MINT = "So11111111111111111111111111111111111111112";
export const DEVNET_USDC_MINT = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";

export const SOLANA_DEVNET_CAIP2 = "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1";
export const SOLANA_MAINNET_CAIP2 = "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp";
export const SOLANA_MAINNET_GENESIS = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";

export const POLICY = {
  blockDeviationBps: 500,
  warnDeviationBps: 200,
  blockReserveMultiple: 2,
  warnReserveMultiple: 10,
  staleWarnSeconds: 600,
  staleBlockSeconds: 3600,
  holderTop10WarnPct: 90,
  disagreementWarnBps: 200,
} as const;

export const FIXTURE_USDC_RAW = "50000000";

export function usdcRaw(amountUsd: number): string {
  if (!Number.isFinite(amountUsd) || amountUsd <= 0) {
    throw new Error("amountUsd must be a positive finite number");
  }
  return String(Math.round(amountUsd * 10 ** USDC_DECIMALS));
}

export function deviationBps(execution: number, fair: number): number | null {
  if (!(fair > 0) || !(execution > 0) || !Number.isFinite(fair) || !Number.isFinite(execution)) {
    return null;
  }
  return Math.round(((execution - fair) / fair) * 10_000);
}

export function finiteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}
