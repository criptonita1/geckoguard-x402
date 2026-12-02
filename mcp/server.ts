import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { z } from "zod";
import { runGuard } from "../lib/guard";

const inputSchema = z.object({
  outputMint: z.string().min(32).max(44).describe("Solana mint the agent wants to buy"),
  amountUsd: z.number().positive().max(1_000_000).describe("Order size in USDC, treated 1:1 as USDC base units"),
  poolAddress: z.string().min(32).max(44).optional().describe("Pool the agent is about to use. Omit to judge the Jupiter order."),
  symbol: z.string().min(1).max(20).optional(),
});

async function paidFetch(): Promise<typeof fetch> {
  const secret = process.env.AGENT_SOLANA_PRIVATE_KEY?.trim();
  if (!secret) return fetch;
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
  return wrapFetchWithPayment(fetch, client);
}

export function createGuardServer(): McpServer {
  const server = new McpServer({ name: "geckoguard", version: "0.1.0" });
  server.registerTool(
    "geckoguard_check",
    {
      title: "GeckoGuard pre-trade check",
      description:
        "Ask if a Solana buy is fair and if the named pool can take it. Returns ALLOW, WARN, or BLOCK. Pays the GeckoGuard HTTP API with x402 on Solana devnet when GECKOGUARD_DIRECT is not 1 and AGENT_SOLANA_PRIVATE_KEY is set.",
      inputSchema,
    },
    async (args) => {
      try {
        if (process.env.GECKOGUARD_DIRECT === "1") {
          const report = await runGuard(args);
          return { content: [{ type: "text", text: JSON.stringify(report, null, 2) }] };
        }
        const base = (process.env.GECKOGUARD_URL ?? "http://127.0.0.1:3000").replace(/\/$/, "");
        const call = await paidFetch();
        const response = await call(`${base}/api/v1/guard`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(args),
        });
        const text = await response.text();
        return {
          content: [{ type: "text", text }],
          isError: !response.ok,
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : "guard failed";
        return { content: [{ type: "text", text: message }], isError: true };
      }
    },
  );
  return server;
}

if (process.argv[1]?.includes("mcp/server")) {
  void serveStdio(createGuardServer);
  console.error("GeckoGuard MCP server listening on stdio");
}
