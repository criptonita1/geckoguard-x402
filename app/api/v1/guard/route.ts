import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { runGuard } from "../../../../lib/guard";
import { attachPayment, recordReport, type PaymentRecord } from "../../../../lib/ledger";
import { x402Network } from "../../../../lib/cluster";
import { protect, x402Enforced, x402PayTo } from "../../../../lib/x402-gate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const bodySchema = z.object({
  outputMint: z.string().min(32).max(44),
  amountUsd: z.number().positive().max(1_000_000),
  poolAddress: z.string().min(32).max(44).nullable().optional(),
  symbol: z.string().min(1).max(20).nullable().optional(),
});

async function readInput(request: NextRequest): Promise<z.infer<typeof bodySchema>> {
  if (request.method === "GET") {
    const params = request.nextUrl.searchParams;
    return bodySchema.parse({
      outputMint: params.get("outputMint"),
      amountUsd: Number(params.get("amountUsd")),
      poolAddress: params.get("poolAddress"),
      symbol: params.get("symbol"),
    });
  }
  return bodySchema.parse(await request.json());
}

async function handler(request: NextRequest): Promise<NextResponse> {
  try {
    const input = await readInput(request);
    const report = await runGuard({
      outputMint: input.outputMint,
      amountUsd: input.amountUsd,
      poolAddress: input.poolAddress,
      symbol: input.symbol,
    });
    const entry = recordReport({
      channel: "api",
      report,
      payment: x402Enforced()
        ? {
            status: request.headers.get("payment-signature") || request.headers.get("PAYMENT-SIGNATURE") ? "signature_present" : "not_enforced",
            network: x402Network(),
            amount: null,
            transaction: null,
          }
        : { status: "not_enforced", network: null, amount: null, transaction: null },
    });
    return NextResponse.json(report, { headers: { "x-geckoguard-entry": entry.id } });
  } catch (error) {
    const message = error instanceof z.ZodError ? "Invalid guard request. Send outputMint and amountUsd." : error instanceof Error ? error.message : "Guard failed.";
    return NextResponse.json({ error: message, attribution: "Data by CoinGecko API" }, { status: 400 });
  }
}

function paymentFromHeader(header: string): PaymentRecord {
  try {
    const decoded = JSON.parse(Buffer.from(header, "base64").toString("utf8")) as Record<string, unknown>;
    const transaction = [decoded.transaction, decoded.txHash, decoded.signature].find((value) => typeof value === "string") as string | undefined;
    const amount = [decoded.amount, decoded.value].find((value) => typeof value === "string" || typeof value === "number");
    return {
      status: "settled",
      network: typeof decoded.network === "string" ? decoded.network : x402Network(),
      amount: amount == null ? null : String(amount),
      transaction: transaction ?? null,
    };
  } catch {
    return { status: "settled", network: x402Network(), amount: null, transaction: null };
  }
}

let wrapped: ((request: NextRequest) => Promise<NextResponse>) | null = null;

async function settle(request: NextRequest): Promise<NextResponse> {
  if (!wrapped) wrapped = protect(handler);
  const response = await wrapped(request);
  const header = response.headers.get("payment-response") ?? response.headers.get("PAYMENT-RESPONSE");
  const id = response.headers.get("x-geckoguard-entry");
  if (header && id) attachPayment(id, paymentFromHeader(header));
  if (!x402PayTo() && response.status === 200) {
    response.headers.set("x-geckoguard-payment", "not_enforced");
  }
  return response;
}

export const GET = settle;
export const POST = settle;
