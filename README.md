# GeckoGuard

Pay-per-call pre-trade safety for AI trading agents on Solana. Before an agent swaps, it asks GeckoGuard whether the quote is fair and whether the pool can take the size. The answer is **ALLOW**, **WARN**, or **BLOCK**, with the numbers that produced it. The HTTP route is an [x402](https://www.x402.org) resource: an unpaid call gets `402 Payment Required` and a Solana devnet USDC price. A passing route can be anchored with a devnet memo. Jupiter `POST /swap/v2/execute` is never called.

This repository is a new product. It does not share code with any other project.

## What works end to end

Checked against the public facilitator and live market data on 2 December 2026:

- `POST /api/v1/guard` with `X402_PAY_TO` set returns **HTTP 402**, header `PAYMENT-REQUIRED`, x402 version 2, network `solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1`, asset devnet USDC `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`, amount `10000` (0.01 USDC). The public facilitator `https://x402.org/facilitator` supplied the fee payer. No devnet USDC was available in this environment, so a settled payment was not produced. `npm run paid-call` completes one when `AGENT_SOLANA_PRIVATE_KEY` holds devnet USDC.
- The demo agent loaded **live** CoinGecko, GeckoTerminal, and Jupiter quotes for three orders:
  - **WEIRDCAT** on its Pump.fun pool: **BLOCK**. Pool reserve about $45, under 2× a $50 order. The Jupiter route uses that pool and is also **BLOCK** (execution far above the GeckoTerminal price). Value gap avoided is Jupiter `inUsdValue − outUsdValue` (about $22 on that run). Nothing was signed.
  - **BRS** on the thin BRS/SOL pool (reserve about $54, 0 trades in 24h): **BLOCK**. Jupiter’s Meteora route was about +29 bps versus the CoinGecko price, inside the allow band, but top-10 holders were about 96.9% of 133 holders, so the alternative is **WARN**. The agent does not sign a WARN.
  - **SOL** via Jupiter: **ALLOW** versus the CoinGecko SOL price. The agent selects that route and does not submit it unless `AGENT_SOLANA_PRIVATE_KEY` is set. Even then the transaction is a devnet memo, not a swap.
- The dashboard reads the on-disk ledger: calls, settled x402 receipts, blocked orders, and the summed value gap. Empty fields stay empty. Counts of zero are real zeros.

## What is recorded, not live

`fixtures/raw/` holds responses captured on 2 December 2026 from the keyless CoinGecko API, GeckoTerminal, and Jupiter `GET /swap/v2/order` for 50 USDC. If a live call fails, that field falls back to the fixture and the report says so. The 50 USDC Jupiter fixture is not reused for any other size. CoinGecko had no price for the WEIRDCAT mint in the recording or in the live recheck, so that fair price is the GeckoTerminal token price and is labelled as such.

Set `GECKOGUARD_DATA_MODE=fixture` to skip the network and use only those files.

## What is experimental

- **x402 V2** via `@x402/next@2.33.0`, `@x402/core@2.33.0`, `@x402/svm@2.33.0`, and `@x402/fetch@2.33.0`, on Next.js 16.4.6. Solana devnet `exact` scheme. The public facilitator is testnet-only. Treat the integration as something to re-verify before any production use. V1 headers such as `X-PAYMENT` are not used.
- **CoinGecko’s own x402 endpoints** (`https://pro-api.coingecko.com/api/v3/x402/...`) are experimental. CoinGecko’s docs price them at $0.005 USDC per request and say pricing and availability can change; an older Coinbase write-up said $0.01. Confirm the price from the `402` body. This app does **not** pay those endpoints. `COINGECKO_USE_X402=1` only probes one URL and records the HTTP status. Paying it can settle on mainnet, which this demo refuses to do. Fair prices come from the normal API.

## Setup

```bash
npm ci
cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000` for the dashboard and `http://localhost:3000/demo` for the agent. With `X402_PAY_TO` unset, `/api/v1/guard` answers without payment and labels the call `not_enforced`. Set `X402_PAY_TO` to a Solana address to require devnet USDC.

```bash
npm test
npm run typecheck
npm run build
npm run agent          # same three-order session, stdout
npm run mcp            # stdio MCP server
npm run paid-call      # one paid guard call, if a devnet key is set
```

## How CoinGecko API is used

Server-side only. No key is required for the demo.

| Variable | Role |
| --- | --- |
| `COINGECKO_API_KEY` | Unset: keyless public API. Set: sent on the header below. |
| `COINGECKO_BASE_URL` | Default with a key: `https://pro-api.coingecko.com/api/v3`. Ignored when no key is set, so a Pro URL is not called unauthenticated. |
| `COINGECKO_KEY_HEADER` | Default `x-cg-pro-api-key` when the base URL is the Pro host, otherwise `x-cg-demo-api-key`. |

Calls:

- `GET /simple/token_price/solana?contract_addresses={mint}&vs_currencies=usd&include_last_updated_at=true` for SPL mints. That `last_updated_at` drives the stale-price rule (warn at 10 minutes, block at 60).
- `GET /simple/price?ids=solana&vs_currencies=usd&include_last_updated_at=true` for wrapped SOL.
- If CoinGecko has no price, the fair price is GeckoTerminal `GET /simple/networks/solana/token_price/{mint}` and the report says so. GeckoTerminal also supplies pools (`reserve_in_usd`, 24h buys and sells, spot) and token info (`is_honeypot`, holder count, top-10 share, `gt_score`). `gt_score` is shown and does not change the verdict by itself. `is_honeypot: true` blocks. `unknown` does not.

Every screen that shows these figures includes **Data by CoinGecko API**.

Policy, not market data: block when execution is at least 500 bps from the fair price, warn at 200 bps, block when pool `reserve_in_usd` is under 2× the order, warn under 10×, warn when the top 10 wallets hold at least 90% and a holder count is present.

## How Solana is used

- **x402** charges `$0.01` (override with `X402_PRICE`) in devnet USDC for `GET` or `POST /api/v1/guard`. Network CAIP-2 `solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1`. `SOLANA_CLUSTER` defaults to `devnet`. Advertising mainnet requires `GECKOGUARD_ALLOW_MAINNET=1` and still does not send a mainnet transaction.
- **Jupiter Swap API v2** is read-only: `GET https://api.jup.ag/swap/v2/order` with USDC in and the output mint. No API key is required at Jupiter’s low public rate. The response’s `inUsdValue`, `outUsdValue`, and route plan are what the guard scores. `POST /swap/v2/execute` is mainnet settlement and is not called.
- **Devnet memo.** If the chosen route is ALLOW and `AGENT_SOLANA_PRIVATE_KEY` is a base58 or JSON secret, the agent checks `getGenesisHash` and refuses the mainnet hash `5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d`. A matching devnet RPC can then submit a Memo transaction. That signature is not a swap. Without the key, the receipt is `not_submitted`.

USDC order size is converted 1:1 into 6-decimal base units. That is the order the caller sent, not a market price.

## Dashboard

![Dashboard with live ledger](docs/screenshots/dashboard.png)

Three live checks on the ledger: SOL allowed, BRS blocked, WEIRDCAT blocked, value gap taken from the blocked Jupiter quote. Settled x402 payments are zero because none were settled.

![402 from the guard route](docs/screenshots/payment-required.png)

Calling the route from the page without a payment signature returns the facilitator’s requirements.

![Demo agent session](docs/screenshots/demo-agent.png)

The agent refuses the blocked long-tail routes and will sign only an ALLOW route, as a devnet memo when a key exists.

## Environment variables for Vercel

Copy from `.env.example`. On Vercel the ledger file is `/tmp/geckoguard-ledger.json` because the project disk is read-only. That store dies with the instance. For a durable ledger, point `GECKOGUARD_LEDGER_PATH` at a mounted volume or replace `lib/ledger.ts`.

```
COINGECKO_API_KEY=
COINGECKO_BASE_URL=https://pro-api.coingecko.com/api/v3
COINGECKO_KEY_HEADER=x-cg-pro-api-key
COINGECKO_USE_X402=0
X402_FACILITATOR_URL=https://x402.org/facilitator
X402_PAY_TO=
X402_PRICE=$0.01
X402_NETWORK=solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1
SOLANA_CLUSTER=devnet
GECKOGUARD_ALLOW_MAINNET=0
AGENT_SOLANA_PRIVATE_KEY=
SOLANA_RPC_URL=https://api.devnet.solana.com
JUPITER_API_KEY=
JUPITER_BASE_URL=https://api.jup.ag
GECKOGUARD_DATA_MODE=live
```

Do not put a mainnet key in `AGENT_SOLANA_PRIVATE_KEY`. The send path rejects a mainnet genesis hash anyway.

`npm run build` then deploy the Next.js app. Node 22.

## MCP server

The tool is `geckoguard_check` (`outputMint`, `amountUsd`, optional `poolAddress` and `symbol`).

Paid mode calls `GECKOGUARD_URL` (default `http://127.0.0.1:3000`) and, when `AGENT_SOLANA_PRIVATE_KEY` is set, signs an x402 payment with `@x402/fetch`. The client only accepts Solana devnet USDC up to 0.1 USDC per call.

`GECKOGUARD_DIRECT=1` runs the same decision function in-process and does not pay. Use that for local Cursor or Claude Desktop while the HTTP gate is what you are selling.

```json
{
  "mcpServers": {
    "geckoguard": {
      "command": "npx",
      "args": ["tsx", "mcp/server.ts"],
      "env": {
        "GECKOGUARD_URL": "http://127.0.0.1:3000",
        "AGENT_SOLANA_PRIVATE_KEY": "",
        "GECKOGUARD_DIRECT": "1"
      }
    }
  }
}
```

Run it from this directory so `npx tsx` resolves. Stdout is the protocol. Logs go to stderr.

## Decisions the agent will not paper over

- No safe route means no signature. A WARN alternative is shown and not executed.
- Missing fair price, missing Jupiter quote, or a pool address that was not in the pool list cannot come back ALLOW.
- Value gap is only `inUsdValue − outUsdValue` when the Jupiter route itself is BLOCK. Other blocks report the order notional separately and leave the gap blank.
- Honeypot `unknown` and a missing holder count add no block.

## Open risks

- CoinGecko x402 coverage, price, and networks are experimental and are not on the default path.
- The public x402 facilitator is testnet-only. Mainnet needs another facilitator and `GECKOGUARD_ALLOW_MAINNET=1`, and this build still will not send a mainnet transaction.
- Devnet USDC and a funded devnet key are required before a judge can see a settled receipt or a memo signature. The 402 challenge itself does not need them.
- Keyless CoinGecko and GeckoTerminal rate-limit hard. A miss falls back to the 2 December 2026 fixtures, which then age into the stale-price rule.
- Jupiter quotes are mainnet market data. They describe a route. They are not submitted.
- The ledger is a JSON file. Serverless replicas will not share it.
- Holder concentration and pool reserve are heuristics. They are not a full honeypot or liquidity simulation. A pool reserve under 2× the order blocks even when a constant-product fill was not computed, because the reserve amounts in token units were not in the pool payload.

## License

MIT. See [LICENSE](LICENSE).
