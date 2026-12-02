import { NextResponse } from "next/server";
import { clusterName } from "../../../lib/cluster";

export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({
    ok: true,
    product: "GeckoGuard",
    cluster: clusterName(),
    mainnetSends: false,
  });
}
