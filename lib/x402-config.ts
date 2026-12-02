import { x402Network } from "./cluster";

export function x402Price(): string {
  return process.env.X402_PRICE?.trim() || "$0.01";
}

export function x402PayTo(): string | null {
  const value = process.env.X402_PAY_TO?.trim();
  return value ? value : null;
}

export function x402FacilitatorUrl(): string {
  return process.env.X402_FACILITATOR_URL?.trim() || "https://x402.org/facilitator";
}

export function x402Enforced(): boolean {
  return Boolean(x402PayTo());
}

export function x402PublicConfig() {
  return {
    enforced: x402Enforced(),
    price: x402Price(),
    network: x402Network(),
    payTo: x402PayTo(),
    facilitator: x402FacilitatorUrl(),
    experimental: "x402 V2 on Solana via @x402/next and @x402/svm. The public facilitator at x402.org is testnet-only.",
  };
}
