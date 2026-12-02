import { NextResponse } from "next/server";
import { listEntries, totals } from "../../../../lib/ledger";
import { ATTRIBUTION } from "../../../../lib/types";
import { x402PublicConfig } from "../../../../lib/x402-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  const entries = listEntries();
  return NextResponse.json({
    attribution: ATTRIBUTION,
    entries,
    totals: totals(entries),
    x402: x402PublicConfig(),
  });
}
