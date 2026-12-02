import { NextResponse } from "next/server";
import { runDemoSession } from "../../../../../lib/agent";
import { ATTRIBUTION } from "../../../../../lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST() {
  try {
    const session = await runDemoSession();
    return NextResponse.json(session);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Demo failed.";
    return NextResponse.json({ error: message, attribution: ATTRIBUTION }, { status: 500 });
  }
}
