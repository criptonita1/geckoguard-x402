export {};

const secret = process.env.AGENT_SOLANA_PRIVATE_KEY?.trim();
const payTo = process.env.X402_PAY_TO?.trim();
if (!secret || !payTo) {
  console.log("Set AGENT_SOLANA_PRIVATE_KEY and X402_PAY_TO to attempt a devnet x402 payment. Nothing was sent.");
  process.exit(0);
}

const { base58 } = await import("@scure/base");
const { createKeyPairSignerFromBytes } = await import("@solana/kit");
const { x402Client, wrapFetchWithPayment } = await import("@x402/fetch");
const { ExactSvmScheme } = await import("@x402/svm/exact/client");
const { DEVNET_USDC_MINT, SOLANA_DEVNET_CAIP2 } = await import("../lib/policy");

const bytes = secret.startsWith("[") ? new Uint8Array(JSON.parse(secret) as number[]) : base58.decode(secret);
const signer = await createKeyPairSignerFromBytes(bytes);
const client = new x402Client();
client.registerPolicy((_version, requirements) =>
  requirements.filter((item) => item.network === SOLANA_DEVNET_CAIP2 && item.asset === DEVNET_USDC_MINT && BigInt(item.amount) <= 100_000n),
);
client.register(SOLANA_DEVNET_CAIP2, new ExactSvmScheme(signer));
const call = wrapFetchWithPayment(fetch, client);
const base = (process.env.GECKOGUARD_URL ?? "http://127.0.0.1:3000").replace(/\/$/, "");
const response = await call(`${base}/api/v1/guard`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    outputMint: "So11111111111111111111111111111111111111112",
    amountUsd: 50,
    symbol: "SOL",
  }),
});
console.log(response.status);
console.log(response.headers.get("payment-response") ?? response.headers.get("PAYMENT-RESPONSE"));
console.log(await response.text());
