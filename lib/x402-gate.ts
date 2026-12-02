import { HTTPFacilitatorClient, x402ResourceServer } from "@x402/core/server";
import type { Network } from "@x402/core/types";
import { withX402 } from "@x402/next";
import { ExactSvmScheme } from "@x402/svm/exact/server";
import type { NextRequest, NextResponse } from "next/server";
import { assertX402NetworkAllowed, x402Network } from "./cluster";
import { x402FacilitatorUrl, x402PayTo, x402Price } from "./x402-config";

export { x402Enforced, x402FacilitatorUrl, x402PayTo, x402Price } from "./x402-config";

let server: x402ResourceServer | null = null;

function resourceServer(): x402ResourceServer {
  assertX402NetworkAllowed();
  if (!server) {
    const facilitator = new HTTPFacilitatorClient({ url: x402FacilitatorUrl() });
    server = new x402ResourceServer(facilitator).register(x402Network() as Network, new ExactSvmScheme());
  }
  return server;
}

export function protect<T>(
  handler: (request: NextRequest) => Promise<NextResponse<T>>,
): (request: NextRequest) => Promise<NextResponse<T>> {
  const payTo = x402PayTo();
  if (!payTo) return handler;
  return withX402(
    handler,
    {
      "/api/v1/guard": {
        accepts: {
          scheme: "exact",
          price: x402Price(),
          network: x402Network() as Network,
          payTo,
        },
        description: "GeckoGuard pre-trade check for one Solana swap quote",
        mimeType: "application/json",
        unpaidResponseBody: () => ({
          contentType: "application/json",
          body: {
            error: "payment_required",
            product: "GeckoGuard",
            price: x402Price(),
            network: x402Network(),
            facilitator: x402FacilitatorUrl(),
            note: "Retry with an x402 v2 PAYMENT-SIGNATURE. This demo settles on Solana devnet USDC when the facilitator is the public testnet facilitator.",
          },
        }),
      },
    },
    resourceServer(),
  );
}
