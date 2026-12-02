import { decide, type DecisionSnapshot } from "./decision";
import { usdcRaw } from "./policy";
import { loadSnapshot } from "./snapshot";
import type { GuardInput, GuardReport } from "./types";

export async function runGuard(input: GuardInput, now: Date = new Date()): Promise<GuardReport> {
  const amountRaw = usdcRaw(input.amountUsd);
  const snapshot: DecisionSnapshot = await loadSnapshot(input.outputMint, amountRaw);
  if (input.symbol && !snapshot.symbol) snapshot.symbol = input.symbol;
  return decide({ ...input, amountRaw }, snapshot, Math.floor(now.getTime() / 1000));
}
